// Mock of the backend for the instructor space (PWA moniteur). Pages go through
// src/lib/api/moniteur.ts, never this file.
//
// The instructor works on the school's shared timetable (store.ts): confirming a request, the
// émargement or a declared leave are seen at once by the student, the parent and the staff.
// The instructor never sees a balance: only a light telling whether the lesson can take place.

import { dayKey, formatDateLong, formatTimeRange } from "@/lib/format";
import { addDays, parisDateTime, parisWeekKey, weekdayOf } from "@/lib/paris-time";
import { isDriving, shownStatus, staffStatusLabel } from "@/lib/planning-motifs";
import type {
  ActionResult,
  InstructorDay,
  InstructorHours,
  InstructorLeave,
  InstructorLesson,
  InstructorLessonDetail,
  InstructorStudent,
  Leave,
  LeaveConflict,
  LeaveInput,
  LeaveReason,
  LeaveResult,
  Lesson,
  LessonStatus,
  Livret,
  PersonalCalendarEvent,
} from "@/lib/types";
import {
  findUserById,
  fullName,
  nextId,
  tenantState,
  writeLessonStatus,
  writeReviewLessonRequest,
  type StudentRecord,
  type TenantState,
} from "./store";
import { instructorCodeSessions } from "./code-sessions";
import { guardianConsent } from "./guardian";
import { instructorRuleLeaves, instructorUnavailable } from "./unavailability";
import { readLivretFor, writeLivretUpdate } from "./student-space";

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

/** Started lessons older than this are left to the agency. */
const TO_CLOSE_DAYS = 14;
/** The signature is a small PNG drawn on the phone. */
export const SIGNATURE_MAX_BYTES = 200 * 1024;
export const LEAVE_REASONS: LeaveReason[] = ["Congés", "Maladie", "Formation", "Autre"];
const LEAVE_MAX_DAYS = 60;
/** The lessons whose progress goes into the livret (REMC): driving ones (Conduite, Examen blanc, with or without Code). */
const isLivretLesson = (lesson: Lesson) => isDriving(lesson);

type Signature = { dataUrl: string; signedAt: string };

type InstructorGlobals = {
  __aeSignatures?: Map<string, Signature>;
  __aeInstructorLeaves?: Set<string>;
  __aeInstructorDemo?: WeakMap<TenantState, Set<string>>;
};
const g = globalThis as unknown as InstructorGlobals;
/** Émargements, by `${tenant}:${lessonId}`. */
const signatures = (g.__aeSignatures ??= new Map());
/** Leaves declared by the instructors themselves, by `${tenant}:${leaveId}`. */
const declaredLeaves = (g.__aeInstructorLeaves ??= new Set());
/** Instructors whose demo lessons to sign were already added, per school state. */
const demoSeeds = (g.__aeInstructorDemo ??= new WeakMap());

const key = (t: TenantState, id: string) => `${t.slug}:${id}`;

function overlaps(item: { start: string; end: string }, start: number, end: number): boolean {
  return Date.parse(item.start) < end && Date.parse(item.end) > start;
}

/** Booked and not done yet (a request holds the slot too). */
const isActive = (l: Lesson) => l.status === "a_confirmer" || l.status === "confirme" || l.status === "attente_paiement";
/** Confirmed: it will take place, or it took place and is still to sign. */
const isConfirmed = (l: Lesson) => l.status === "confirme" || l.status === "attente_paiement";

/**
 * How the instructor reaches the student. A minor is called directly only when the legal guardian
 * gave the "contact_telephone" consent (parent space: « Sans cet accord, l'application ne lui donne
 * pas le numéro … il vous appelle à la place »). Otherwise the student's number is not sent at all
 * (neither in the HTML nor in the RSC payload) and the instructor gets the legal guardian's contact
 * instead, or nothing ("passez par l'accueil") when no guardian is on file.
 */
function contactOf(record: StudentRecord | undefined): Pick<InstructorStudent, "isMinor" | "phone" | "guardianContact"> {
  if (!record) return { isMinor: false, phone: null, guardianContact: null };
  const { profile } = record;
  if (!profile.isMinor) return { isMinor: false, phone: profile.phone || null, guardianContact: null };
  // Only an authorisation that was given applies: refused, withdrawn or never decided → no number.
  if (guardianConsent(record, "contact_telephone") === true) {
    return { isMinor: true, phone: profile.phone || null, guardianContact: null };
  }
  const guardian = profile.legalGuardian;
  return { isMinor: true, phone: null, guardianContact: guardian ? { name: guardian.name, phone: guardian.phone } : null };
}

function view(t: TenantState, lesson: Lesson): InstructorLesson {
  const record = t.students.get(lesson.studentId);
  const profile = record?.profile;
  return {
    id: lesson.id,
    studentId: lesson.studentId,
    type: lesson.type,
    // Every motif (principal first): the shared rules (countsHours, isDriving) read them.
    motifs: lesson.motifs,
    status: lesson.status,
    start: lesson.start,
    end: lesson.end,
    durationHours: lesson.durationHours,
    instructor: lesson.instructor,
    vehicle: lesson.vehicle,
    meetingPoint: lesson.meetingPoint,
    freeCancellationUntil: lesson.freeCancellationUntil,
    noShow: lesson.noShow,
    // The motif stays at the office.
    excused: lesson.excused && { at: lesson.excused.at, by: lesson.excused.by },
    studentReadyAt: lesson.studentReadyAt,
    // The session's pedagogical instruction; never the cancellation's proof (gérant only).
    objective: lesson.objective,
    student: {
      id: lesson.studentId,
      firstName: profile?.firstName ?? "Élève",
      lastName: profile?.lastName ?? "",
      ...contactOf(record),
      neph: profile?.neph ?? null,
      licence: profile?.licence ?? "",
    },
    light: isConfirmed(lesson) ? (lesson.status === "attente_paiement" ? "rouge" : "vert") : null,
    signedAt: signatures.get(key(t, lesson.id))?.signedAt ?? null,
  };
}

/** The instructor's view of a lesson (contact rule of minors, light, émargement), for instructor-office.ts and instructor-sync.ts. */
export function instructorLessonView(t: TenantState, lesson: Lesson): InstructorLesson {
  return view(t, lesson);
}

/** How the instructor reaches a student (same consent rule as the lessons' view). */
export function instructorContactOf(record: StudentRecord | undefined): Pick<InstructorStudent, "isMinor" | "phone" | "guardianContact"> {
  return contactOf(record);
}

/** The émargement of the former PWA flow (student's signature only), or null. */
export function emargementOf(t: TenantState, lessonId: string): Signature | null {
  return signatures.get(key(t, lessonId)) ?? null;
}

function leaveView(t: TenantState, leave: Leave): InstructorLeave {
  return { ...leave, declaredByInstructor: declaredLeaves.has(key(t, leave.id)) };
}

function ownLesson(t: TenantState, instructorId: string, lessonId: string): Lesson | null {
  return t.lessons.find((l) => l.id === lessonId && l.instructor?.id === instructorId) ?? null;
}

type Failure = { ok: false; code: string; error: string };

const NOT_FOUND: Failure = { ok: false, code: "introuvable", error: "Cette leçon est introuvable dans votre planning." };

// ---------------------------------------------------------------------------
// Demo fixtures of the instructor space

/** Hours left free by the generated timetable (lessons start at 8, 10, 14, 16 and 18). */
const DEMO_HOURS = [12, 13];
/** Days ahead of the agency's demo leave: after the week a test leave may cover. */
const DEMO_LEAVE_DAYS = 9;

/** `day`, or the next day when it is a Sunday (the school is closed). */
const workdayFrom = (day: string) => (weekdayOf(day) === 0 ? addDays(day, 1) : day);

/** Today once both demo lessons have started, otherwise the previous working day. */
function demoDay(now: Date): string {
  const today = dayKey(now.toISOString());
  let day = now.getTime() >= parisDateTime(today, 13, 30).getTime() ? today : addDays(today, -1);
  if (weekdayOf(day) === 0) day = addDays(day, -1);
  return day;
}

const manualGearbox = (s: StudentRecord) => s.profile.gearbox === "manuelle";

/** A 1 h driving lesson of the instructor, when the instructor, the student and a manual car are free. */
function addDemoLesson(
  t: TenantState,
  instructorId: string,
  student: StudentRecord | undefined,
  day: string,
  hour: number,
  status: LessonStatus,
  extra: Partial<Lesson> = {},
) {
  const instructor = t.staff.instructors.find((i) => i.id === instructorId);
  if (!instructor || !student) return;
  const start = parisDateTime(day, hour).getTime();
  const end = start + HOUR_MS;
  const busy = t.lessons.some(
    (l) => l.status !== "annule" && overlaps(l, start, end) && (l.instructor?.id === instructorId || l.studentId === student.profile.id),
  );
  const onLeave = instructorUnavailable(t, instructorId, start, end);
  const vehicle = t.staff.vehicles.find(
    (v) => v.gearbox === "manuelle" && !t.lessons.some((l) => l.status !== "annule" && l.vehicle?.id === v.id && overlaps(l, start, end)),
  );
  if (busy || onLeave || !vehicle) return;
  t.lessons.push({
    id: `l-${t.slug}-${++t.lessonSeq}`,
    studentId: student.profile.id,
    type: "conduite",
    status,
    start: new Date(start).toISOString(),
    end: new Date(end).toISOString(),
    durationHours: 1,
    instructor,
    vehicle,
    meetingPoint: t.staff.meetingPoints[instructorId] ?? t.staff.agency,
    freeCancellationUntil: new Date(start - t.settings.rules.booking.freeCancellationHours * HOUR_MS).toISOString(),
    ...extra,
  });
}

/**
 * Demo only, once per instructor and school state, so every screen of the space can be shown:
 * - the student with a login (scripted story) and another adult student each get a 1 h lesson
 *   that has started and still waits for the émargement;
 * - on the next working day, a lesson waiting for a payment (red light) and one whose student
 *   confirmed their presence;
 * - a short leave entered by the agency, a week later.
 * The real API has none of this. It runs on the instructor's day, lesson, hours and leaves reads
 * and on mutations, never on the request count shown by every page of the shell.
 */
function ensureDemoFixtures(t: TenantState, instructorId: string, now: Date) {
  const seeded = demoSeeds.get(t) ?? new Set<string>();
  demoSeeds.set(t, seeded);
  if (seeded.has(instructorId)) return;
  seeded.add(instructorId);

  const candidates = [...t.students.values()].filter(
    (s) => s.profile.referentInstructor.id === instructorId && !s.profile.isMinor && !s.profile.archived && manualGearbox(s),
  );
  const withLogin = candidates.find((s) => findUserById(s.profile.id)?.role === "eleve");
  const withoutLogin = candidates.filter((s) => s !== withLogin && !findUserById(s.profile.id));
  const [other, unpaid = other, ready = other] = withoutLogin;

  const signDay = demoDay(now);
  addDemoLesson(t, instructorId, withLogin, signDay, DEMO_HOURS[0], "confirme");
  addDemoLesson(t, instructorId, other, signDay, DEMO_HOURS[1], "confirme");

  const today = dayKey(now.toISOString());
  const nextDay = workdayFrom(addDays(today, 1));
  addDemoLesson(t, instructorId, unpaid, nextDay, DEMO_HOURS[0], "attente_paiement");
  addDemoLesson(t, instructorId, ready, nextDay, DEMO_HOURS[1], "confirme", { studentReadyAt: now.toISOString() });

  const leaveDay = workdayFrom(addDays(today, DEMO_LEAVE_DAYS));
  const leaveStart = parisDateTime(leaveDay, DEMO_HOURS[0]).getTime();
  const leaveEnd = leaveStart + 2 * HOUR_MS;
  const free =
    !instructorUnavailable(t, instructorId, leaveStart, leaveEnd) &&
    !t.lessons.some((l) => l.instructor?.id === instructorId && isActive(l) && overlaps(l, leaveStart, leaveEnd));
  if (free) {
    t.leaves.push({
      id: nextId(t, "indispo"),
      instructorId,
      start: new Date(leaveStart).toISOString(),
      end: new Date(leaveEnd).toISOString(),
      reason: "Formation",
    });
  }
}

/** The school's state, with the demo fixtures of the instructor. */
function instructorState(tenantSlug: string, instructorId: string, now: Date): TenantState {
  const t = tenantState(tenantSlug, now);
  ensureDemoFixtures(t, instructorId, now);
  return t;
}

/**
 * Demo only: the same one-time fixtures for the Bureau reads and the tablet snapshot, so the
 * Bureau week shows them even when it is opened before the Terrain view.
 */
export function ensureInstructorDemoFixtures(tenantSlug: string, instructorId: string, now: Date): void {
  instructorState(tenantSlug, instructorId, now);
}

// ---------------------------------------------------------------------------
// Reads

/** "Ma journée": lessons and leaves of one Paris day, plus the started lessons still to close. */
export function readInstructorDay(tenantSlug: string, instructorId: string, dateKey: string, now: Date): InstructorDay {
  const t = instructorState(tenantSlug, instructorId, now);
  const dayStart = parisDateTime(dateKey, 0).getTime();
  const dayEnd = parisDateTime(addDays(dateKey, 1), 0).getTime();
  const nowIso = now.toISOString();
  const since = new Date(now.getTime() - TO_CLOSE_DAYS * DAY_MS).toISOString();
  const mine = t.lessons.filter((l) => l.instructor?.id === instructorId).sort((a, b) => a.start.localeCompare(b.start));
  return {
    now: nowIso,
    date: dateKey,
    today: dayKey(nowIso),
    lessons: mine.filter((l) => dayKey(l.start) === dateKey).map((l) => view(t, l)),
    // The instructor's leaves and the planning's unavailability rules on them (managed by the agency).
    leaves: [...t.leaves.filter((l) => l.instructorId === instructorId && overlaps(l, dayStart, dayEnd)), ...instructorRuleLeaves(t, instructorId, dayStart, dayEnd)]
      .sort((a, b) => a.start.localeCompare(b.start))
      .map((l) => leaveView(t, l)),
    toClose: mine
      .filter((l) => isConfirmed(l) && l.start <= nowIso && l.start >= since && dayKey(l.start) !== dateKey)
      .map((l) => view(t, l)),
  };
}

/** The words of the staff planning's cards; « facturé » stays out: charged hours are not for the instructor. */
function calendarStatus(lesson: Lesson, now: Date): string {
  const status = shownStatus(lesson, now);
  return status === "effectue" && !lesson.presence ? "À signer" : staffStatusLabel({ ...lesson, status });
}

/** Personal calendar events only: lessons and code sessions of this instructor, and their own unavailable time. */
export function readInstructorCalendar(
  tenantSlug: string,
  instructorId: string,
  fromIso: string,
  toIso: string,
  now: Date,
): PersonalCalendarEvent[] {
  const t = instructorState(tenantSlug, instructorId, now);
  const from = Date.parse(fromIso);
  const to = Date.parse(toIso);
  if (!Number.isFinite(from) || !Number.isFinite(to) || to <= from) return [];
  const intersects = (item: { start: string; end: string }) => Date.parse(item.start) < to && Date.parse(item.end) > from;
  const lessons: PersonalCalendarEvent[] = t.lessons
    .filter((lesson) => lesson.instructor?.id === instructorId && intersects(lesson))
    .map((lesson) => {
      const safe = view(t, lesson);
      return {
        id: safe.id,
        kind: safe.type,
        status: safe.status,
        statusLabel: calendarStatus(lesson, now),
        start: safe.start,
        end: safe.end,
        durationHours: safe.durationHours,
        instructorName: safe.instructor ? `${safe.instructor.firstName} ${safe.instructor.lastName}` : null,
        studentName: `${safe.student.firstName} ${safe.student.lastName}`.trim(),
        vehicleLabel: safe.vehicle?.label ?? null,
        meetingPoint: safe.meetingPoint || null,
        instructions: safe.objective ?? null,
      };
    });
  const sessions = instructorCodeSessions(t, instructorId, now, from, to).map((session): PersonalCalendarEvent => ({
    id: `cours-code:${session.id}`,
    kind: "cours_code",
    status: null,
    start: session.start,
    end: session.end,
    durationHours: session.durationHours,
    instructorName: null,
    studentName: null,
    vehicleLabel: null,
    meetingPoint: `${session.office} · ${session.room}`,
    instructions: session.theme,
  }));
  const leaves: PersonalCalendarEvent[] = [
    ...t.leaves.filter((leave) => leave.instructorId === instructorId && intersects(leave)),
    ...instructorRuleLeaves(t, instructorId, from, to),
  ].map((leave) => ({
    id: `indisponibilite:${leave.id}`,
    kind: "indisponibilite",
    status: null,
    start: leave.start,
    end: leave.end,
    durationHours: null,
    instructorName: null,
    studentName: null,
    vehicleLabel: null,
    meetingPoint: null,
    instructions: leave.reason,
  }));
  return [...lessons, ...sessions, ...leaves].sort((a, b) => a.start.localeCompare(b.start) || a.id.localeCompare(b.id));
}

/** One lesson of the instructor (null when it is not theirs), with the student's livret. */
export function readInstructorLesson(
  tenantSlug: string,
  instructorId: string,
  lessonId: string,
  now: Date,
): InstructorLessonDetail | null {
  const t = instructorState(tenantSlug, instructorId, now);
  const lesson = ownLesson(t, instructorId, lessonId);
  if (!lesson) return null;
  const livret: Livret | null = isLivretLesson(lesson) ? readLivretFor(tenantSlug, lesson.studentId, now) : null;
  const signature = signatures.get(key(t, lesson.id)) ?? null;
  return { now: now.toISOString(), lesson: view(t, lesson), livret, signature };
}

/** Requests sent by the students, still to confirm, soonest first. */
export function readInstructorRequests(tenantSlug: string, instructorId: string, now: Date): InstructorLesson[] {
  // Read on every page (count of the "Demandes" tab): no demo fixture from here.
  const t = tenantState(tenantSlug, now);
  const nowIso = now.toISOString();
  return t.lessons
    .filter((l) => l.instructor?.id === instructorId && l.status === "a_confirmer" && l.start > nowIso)
    .sort((a, b) => a.start.localeCompare(b.start))
    .map((l) => view(t, l));
}

/** Upcoming and current leaves of the instructor (agency's ones included), soonest first. */
export function readInstructorLeaves(tenantSlug: string, instructorId: string, now: Date): InstructorLeave[] {
  const t = instructorState(tenantSlug, instructorId, now);
  const nowIso = now.toISOString();
  // The planning's unavailability rules show as leaves entered by the agency (next 90 days).
  const ruleLeaves = instructorRuleLeaves(t, instructorId, now.getTime(), now.getTime() + 90 * DAY_MS);
  return [...t.leaves.filter((l) => l.instructorId === instructorId && l.end > nowIso), ...ruleLeaves]
    .sort((a, b) => a.start.localeCompare(b.start))
    .map((l) => leaveView(t, l));
}

export function readInstructorHours(tenantSlug: string, instructorId: string, now: Date): InstructorHours {
  const t = instructorState(tenantSlug, instructorId, now);
  const nowMs = now.getTime();
  const monday = parisWeekKey(now);
  const weekStart = parisDateTime(monday, 0).getTime();
  const weekEnd = parisDateTime(addDays(monday, 7), 0).getTime();
  const today = dayKey(now.toISOString());
  const monthKey = `${today.slice(0, 8)}01`;
  const [year, month] = today.split("-").map(Number);
  const nextMonthKey = month === 12 ? `${year + 1}-01-01` : `${year}-${String(month + 1).padStart(2, "0")}-01`;
  const monthStart = parisDateTime(monthKey, 0).getTime();
  const monthEnd = parisDateTime(nextMonthKey, 0).getTime();

  const mine = t.lessons.filter((l) => l.instructor?.id === instructorId);
  const within = (l: Lesson, from: number, to: number) => {
    const start = Date.parse(l.start);
    return start >= from && start < to;
  };
  const hours = (lessons: Lesson[]) => lessons.reduce((sum, l) => sum + l.durationHours, 0);
  const doneWeek = mine.filter((l) => l.status === "effectue" && within(l, weekStart, weekEnd));
  const doneMonth = mine.filter((l) => l.status === "effectue" && within(l, monthStart, monthEnd));
  const planned = mine.filter((l) => isConfirmed(l) && within(l, nowMs + 1, weekEnd));
  const toSign = mine.filter((l) => isConfirmed(l) && within(l, weekStart, nowMs + 1));
  const requested = mine.filter((l) => l.status === "a_confirmer" && within(l, nowMs, weekEnd));
  return {
    now: now.toISOString(),
    week: {
      start: monday,
      doneLessons: doneWeek.length,
      doneHours: hours(doneWeek),
      plannedLessons: planned.length,
      plannedHours: hours(planned),
      toSignLessons: toSign.length,
      toSignHours: hours(toSign),
      requestedHours: hours(requested),
    },
    month: {
      start: monthKey,
      doneLessons: doneMonth.length,
      doneHours: hours(doneMonth),
      noShows: mine.filter((l) => l.status === "annule" && l.noShow && within(l, monthStart, Math.min(monthEnd, nowMs + 1))).length,
    },
  };
}

// ---------------------------------------------------------------------------
// Mutations

/** Confirms ("Planifié" for the student) or refuses a request. */
export function writeReviewRequest(
  tenantSlug: string,
  instructorId: string,
  lessonId: string,
  decision: "accepte" | "refuse",
  now: Date,
): ActionResult<{ lesson: InstructorLesson }> {
  const t = instructorState(tenantSlug, instructorId, now);
  const lesson = ownLesson(t, instructorId, lessonId);
  if (!lesson) return NOT_FOUND;
  if (lesson.status !== "a_confirmer") return { ok: false, code: "deja_traitee", error: "Cette demande a déjà été traitée." };
  if (lesson.start <= now.toISOString()) {
    return { ok: false, code: "expiree", error: "L'heure de cette demande est passée : voyez avec l'accueil." };
  }
  const result = writeReviewLessonRequest(tenantSlug, lessonId, decision, now);
  if (!result.ok) return result;
  return { ok: true, data: { lesson: view(t, result.data.lesson) } };
}

function startedAndConfirmed(lesson: Lesson, now: Date): Failure | null {
  if (!isConfirmed(lesson)) {
    return {
      ok: false,
      code: lesson.status === "a_confirmer" ? "a_confirmer" : "deja_cloturee",
      error: lesson.status === "a_confirmer" ? "Confirmez d'abord la demande de l'élève." : "Cette leçon est déjà clôturée.",
    };
  }
  if (lesson.start > now.toISOString()) {
    return { ok: false, code: "pas_commence", error: "La leçon n'a pas encore commencé." };
  }
  return null;
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/** Null when `dataUrl` is a PNG data URL of at most SIGNATURE_MAX_BYTES, otherwise the error (also used for the AFFI, parcours.ts). */
export function checkSignature(dataUrl: string): Failure | null {
  const prefix = "data:image/png;base64,";
  const invalid: Failure = { ok: false, code: "signature_invalide", error: "La signature n'a pas pu être lue. Faites signer l'élève à nouveau." };
  if (!dataUrl.startsWith(prefix)) return invalid;
  const base64 = dataUrl.slice(prefix.length);
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) return invalid;
  const bytes = Buffer.from(base64, "base64");
  if (bytes.length > SIGNATURE_MAX_BYTES) {
    return { ok: false, code: "signature_trop_lourde", error: "La signature est trop lourde (200 Ko au plus). Effacez-la et recommencez." };
  }
  if (bytes.length < 100 || PNG_SIGNATURE.some((byte, i) => bytes[i] !== byte)) return invalid;
  return null;
}

/** Émargement: keeps the student's signature and marks the lesson done (hours consumed). */
export function writeSignAndComplete(
  tenantSlug: string,
  instructorId: string,
  lessonId: string,
  signatureDataUrl: string,
  now: Date,
): ActionResult<{ lesson: InstructorLesson }> {
  const t = instructorState(tenantSlug, instructorId, now);
  const lesson = ownLesson(t, instructorId, lessonId);
  if (!lesson) return NOT_FOUND;
  const blocked = startedAndConfirmed(lesson, now) ?? checkSignature(signatureDataUrl);
  if (blocked) return blocked;
  const result = writeLessonStatus(tenantSlug, lessonId, "effectue", now);
  if (!result.ok) return result;
  signatures.set(key(t, lesson.id), { dataUrl: signatureDataUrl, signedAt: now.toISOString() });
  // Signed by the student on the instructor's phone: « Effectué · signé » in the staff planning.
  const by = lesson.instructor ? fullName(lesson.instructor) : "Moniteur";
  lesson.presence = { kind: "signee", declaredBy: by, declaredAt: now.toISOString() };
  (lesson.history ??= []).push({ at: now.toISOString(), by, action: "presence", detail: "Séance effectuée, émargée par l'élève." });
  return { ok: true, data: { lesson: view(t, lesson) } };
}

/** The lesson took place, without the student's signature yet: the report is signed by each one from their own space. */
export function writeLessonDone(tenantSlug: string, instructorId: string, lessonId: string, now: Date): ActionResult {
  const t = instructorState(tenantSlug, instructorId, now);
  const lesson = ownLesson(t, instructorId, lessonId);
  if (!lesson) return NOT_FOUND;
  const blocked = startedAndConfirmed(lesson, now);
  if (blocked) return blocked;
  const result = writeLessonStatus(tenantSlug, lessonId, "effectue", now);
  if (!result.ok) return result;
  const by = lesson.instructor ? fullName(lesson.instructor) : "Moniteur";
  (lesson.history ??= []).push({ at: now.toISOString(), by, action: "presence", detail: "Séance réalisée, signatures en attente." });
  return { ok: true };
}

/** The student did not come: cancelled and charged like a no-show recorded at the agency. */
export function writeNoShow(
  tenantSlug: string,
  instructorId: string,
  lessonId: string,
  now: Date,
): ActionResult<{ lesson: InstructorLesson }> {
  const t = instructorState(tenantSlug, instructorId, now);
  const lesson = ownLesson(t, instructorId, lessonId);
  if (!lesson) return NOT_FOUND;
  const blocked = startedAndConfirmed(lesson, now);
  if (blocked) return blocked;
  const result = writeLessonStatus(tenantSlug, lessonId, "annule", now, { noShow: true });
  if (!result.ok) return result;
  return { ok: true, data: { lesson: view(t, lesson) } };
}

const LIVRET_CODES = ["C1", "C2", "C3", "C4"] as const;

const validLevels = (levels: number[]) =>
  levels.length === LIVRET_CODES.length && levels.every((p) => Number.isInteger(p) && p >= 0 && p <= 100);

/**
 * Livret after a lesson: the 4 REMC competences (0–100) and an optional comment, signed with the
 * instructor's name. Only for the instructor's driving lessons and mock exams that took place or will.
 *
 * `baseline` holds the levels the instructor's screen started from. Only the competences that
 * differ from it are written, so two instructors of the same student never undo each other's
 * changes; "modifie" when one of those competences was changed meanwhile by someone else.
 * Codes: "introuvable", "interdit", "invalide", "inchange", "modifie".
 */
export function writeInstructorLivret(
  tenantSlug: string,
  instructorId: string,
  author: string,
  lessonId: string,
  input: { progress: number[]; baseline: number[]; note: string | null },
  now: Date,
): ActionResult<{ livret: Livret }> {
  const t = instructorState(tenantSlug, instructorId, now);
  const lesson = ownLesson(t, instructorId, lessonId);
  if (!lesson) return NOT_FOUND;
  if (!isLivretLesson(lesson) || lesson.status === "a_confirmer" || lesson.status === "annule" || lesson.status === "a_replanifier") {
    return { ok: false, code: "interdit", error: "Le livret se remplit pour une leçon de conduite confirmée ou effectuée." };
  }
  if (!validLevels(input.progress) || !validLevels(input.baseline)) {
    return { ok: false, code: "invalide", error: "Les niveaux vont de 0 à 100 %." };
  }
  const note = input.note?.trim() || null;
  const changed = LIVRET_CODES.map((_, i) => input.progress[i] !== input.baseline[i]);
  if (!note && !changed.some(Boolean)) {
    return { ok: false, code: "inchange", error: "Aucun niveau n'a changé et aucun retour n'est écrit : rien à enregistrer." };
  }
  const competences = readLivretFor(tenantSlug, lesson.studentId, now)?.competences ?? [];
  const stored = LIVRET_CODES.map((code) => competences.find((c) => c.code === code)?.progress ?? 0);
  const moved = LIVRET_CODES.filter((_, i) => changed[i] && stored[i] !== input.baseline[i]);
  if (moved.length > 0) {
    return {
      ok: false,
      code: "modifie",
      error: `${moved.join(", ")} ${moved.length > 1 ? "ont été modifiées" : "a été modifiée"} entre-temps par un autre moniteur : vérifiez les niveaux affichés puis enregistrez à nouveau.`,
    };
  }
  const progress = LIVRET_CODES.map((_, i) => (changed[i] ? input.progress[i] : stored[i]));
  const result = writeLivretUpdate(tenantSlug, lesson.studentId, author, { progress, note }, now);
  if (result.ok) {
    // Compte-rendu pédagogique of this lesson (the student reads it in « Mes réservations »): the
    // competences worked on it so far and the instructor's latest comment.
    const worked = LIVRET_CODES.filter((_, i) => changed[i]);
    const kept = (lesson.report?.competences ?? []).filter((c) => !worked.includes(c.code));
    lesson.report = {
      competences: [
        ...kept,
        ...worked.map((code) => ({ code, label: competences.find((c) => c.code === code)?.label ?? code })),
      ].sort((a, b) => a.code.localeCompare(b.code)),
      observations: note ?? lesson.report?.observations ?? "",
      author,
      at: now.toISOString(),
    };
  }
  return result;
}

function conflictOf(t: TenantState, lesson: Lesson): LeaveConflict {
  const profile = t.students.get(lesson.studentId)?.profile;
  return {
    lessonId: lesson.id,
    start: lesson.start,
    end: lesson.end,
    type: lesson.type,
    studentName: profile ? fullName(profile) : "Élève",
  };
}

/** Milliseconds of an ISO instant in UTC ("2026-11-12T07:00:00.000Z") naming a real calendar day, else NaN. */
function isoInstant(value: string): number {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?Z$/.test(value)) return Number.NaN;
  const ms = Date.parse(value);
  // Date.parse rolls "2026-02-31" over to 3 March: the day must survive the round trip.
  return !Number.isNaN(ms) && new Date(ms).toISOString().slice(0, 10) === value.slice(0, 10) ? ms : Number.NaN;
}

/**
 * Declares a leave. Codes: "invalide" (fieldErrors start, end, reason), "chevauchement" (another
 * leave on the period), "conflit" (active lessons on the period, listed in `conflicts`).
 */
export function writeLeave(tenantSlug: string, instructorId: string, input: LeaveInput, now: Date): LeaveResult {
  const t = instructorState(tenantSlug, instructorId, now);
  const fieldErrors: Record<string, string> = {};
  const start = isoInstant(input.start);
  const end = isoInstant(input.end);
  const todayStart = parisDateTime(dayKey(now.toISOString()), 0).getTime();
  if (Number.isNaN(start)) fieldErrors.start = "Indiquez la date et l'heure de début.";
  else if (start < todayStart) fieldErrors.start = "Le début ne peut pas être avant aujourd'hui.";
  if (Number.isNaN(end)) fieldErrors.end = "Indiquez la date et l'heure de fin.";
  else if (!Number.isNaN(start) && end <= start) fieldErrors.end = "La fin doit être après le début.";
  else if (end <= now.getTime()) fieldErrors.end = "Cette période est déjà passée.";
  else if (!Number.isNaN(start) && end - start > LEAVE_MAX_DAYS * DAY_MS) {
    fieldErrors.end = `Une indisponibilité dure ${LEAVE_MAX_DAYS} jours au plus : au-delà, voyez avec l'accueil.`;
  }
  if (!LEAVE_REASONS.includes(input.reason)) fieldErrors.reason = "Choisissez un motif.";
  if (Object.keys(fieldErrors).length > 0) {
    return { ok: false, code: "invalide", error: "Vérifiez les champs signalés.", fieldErrors };
  }

  if (instructorUnavailable(t, instructorId, start, end)) {
    return { ok: false, code: "chevauchement", error: "Vous avez déjà une indisponibilité sur cette période." };
  }
  const blocking = t.lessons
    .filter((l) => l.instructor?.id === instructorId && isActive(l) && overlaps(l, start, end))
    .sort((a, b) => a.start.localeCompare(b.start));
  if (blocking.length > 0) {
    return {
      ok: false,
      code: "conflit",
      error:
        blocking.length > 1
          ? `${blocking.length} leçons sont prévues sur cette période.`
          : `Une leçon est prévue sur cette période (${formatDateLong(blocking[0].start).toLowerCase()}, ${formatTimeRange(blocking[0].start, blocking[0].end)}).`,
      conflicts: blocking.map((l) => conflictOf(t, l)),
    };
  }

  const leave: Leave = {
    id: nextId(t, "indispo"),
    instructorId,
    start: new Date(start).toISOString(),
    end: new Date(end).toISOString(),
    reason: input.reason,
  };
  t.leaves.push(leave);
  declaredLeaves.add(key(t, leave.id));
  return { ok: true, data: { leave: leaveView(t, leave) } };
}

/** Deletes a leave the instructor declared, until it starts (afterwards the agency handles it). */
export function deleteLeave(tenantSlug: string, instructorId: string, leaveId: string, now: Date): ActionResult {
  const t = instructorState(tenantSlug, instructorId, now);
  const index = t.leaves.findIndex((l) => l.id === leaveId && l.instructorId === instructorId);
  if (index < 0) return { ok: false, code: "introuvable", error: "Cette indisponibilité n'existe plus." };
  const leave = t.leaves[index];
  if (!declaredLeaves.has(key(t, leave.id))) {
    return { ok: false, code: "interdit", error: "Cette indisponibilité a été saisie par l'accueil : voyez avec lui pour la retirer." };
  }
  if (leave.start <= now.toISOString()) {
    return { ok: false, code: "commencee", error: "Cette indisponibilité a commencé : voyez avec l'accueil pour la modifier." };
  }
  t.leaves.splice(index, 1);
  declaredLeaves.delete(key(t, leave.id));
  return { ok: true };
}
