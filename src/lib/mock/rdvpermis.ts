// Mock of the RdvPermis module (planning P8, client feedback of 2 Dec 2026), demo mode only:
// fictitious departments' exam centres and convocation slots generated from `now`, the basket of
// places « Réservations en cours » (≤ 12), the exam drafts created by « Valider les places » (each
// one also books an « Examen » RDV on the planning through the staff planning's rules engine,
// planning-staff createLessonsIn: qualification, vehicle, conflicts, author and history), the NEPH
// correspondences and the convocation slips. Nothing is ever sent anywhere: the real connector
// needs the school's editor access, still pending.
//
// Per school state, in memory (reset when the dev server restarts). Rights are checked by
// src/lib/api/rdvpermis.ts. Demo: the « Examen » RDV of one validated slot of the school's
// department are booked with the school's seed (seedRdvPermisExams, called by planning-seed.ts), so
// every space sees the same planning whatever is opened first; their RdvPermis drafts (local to
// this module) are created on its first read.

import { dayKey, formatTime } from "@/lib/format";
import { addDays, mondayOf, parisDateTime, weekdayOf } from "@/lib/paris-time";
import {
  BLANK_SLIP_ID,
  type NephCorrespondence,
  type NephCorrespondenceState,
  type RdvPermisBooking,
  type RdvPermisBookingQuery,
  type RdvPermisCentre,
  type RdvPermisDay,
  type RdvPermisDepartment,
  type RdvPermisExams,
  type RdvPermisPlace,
  type RdvPermisSlip,
  type RdvPermisSlipSummary,
  type RdvPermisStudentChoice,
  type RdvPermisUpcomingExam,
  type RdvPermisValidation,
} from "@/lib/rdvpermis-types";
import { motifsOf } from "@/lib/planning-motifs";
import { EXAM_BLOCKED, examBlockersOf } from "@/lib/student-dossier";
import type { ActionResult, Lesson, StudentProfile } from "@/lib/types";
import { createLessonsIn } from "./planning-staff";
import { readSchoolIdentity } from "./school-identity";
import * as store from "./store";
import { normalizeEmail } from "./validators";

// ---------------------------------------------------------------------------
// Référentiel (fictitious centres; the departments are real, their préfecture too)

export const MAX_PLACES = 12;
const EXAM_MINUTES = 30;
/** Weeks offered by « Semaine du », the current one included. */
const WEEKS_AHEAD = 12;
/** A fictitious slot can be added until 24 h before the convocation. */
const MIN_NOTICE_MS = 24 * 3_600_000;
const MAX_CC_EMAILS = 10;
const SLIP_ROWS = 15;

const PERMIS_OPTIONS = [
  { value: "B", label: "B · voiture" },
  { value: "A2", label: "A2 · moto" },
  { value: "BE", label: "BE · remorque" },
];

const DEPARTMENTS: RdvPermisDepartment[] = [
  { code: "01", name: "Ain", prefecture: "Ain (Bourg-en-Bresse)" },
  { code: "38", name: "Isère", prefecture: "Isère (Grenoble)" },
  { code: "69", name: "Rhône", prefecture: "Rhône (Lyon)" },
  { code: "75", name: "Paris", prefecture: "Paris" },
  { code: "92", name: "Hauts-de-Seine", prefecture: "Hauts-de-Seine (Nanterre)" },
  { code: "93", name: "Seine-Saint-Denis", prefecture: "Seine-Saint-Denis (Bobigny)" },
  { code: "94", name: "Val-de-Marne", prefecture: "Val-de-Marne (Créteil)" },
];

/** Two fictitious centres per department. */
const CENTRES: RdvPermisCentre[] = DEPARTMENTS.flatMap((d) =>
  (["Nord", "Sud"] as const).map((side) => ({
    id: `c${d.code}-${side.toLowerCase()}`,
    departmentCode: d.code,
    name: `Centre fictif ${d.name} ${side}`,
  })),
);

/** Convocation times a centre may open (Paris time). */
const TIMES: Array<[number, number]> = [
  [8, 0],
  [8, 30],
  [9, 0],
  [9, 30],
  [10, 0],
  [10, 30],
  [11, 0],
  [13, 30],
  [14, 0],
  [14, 30],
  [15, 0],
  [15, 30],
];

const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/;
const HHMM = /^([01]\d|2[0-3])([0-5]\d)$/;

const centreById = (id: string) => CENTRES.find((c) => c.id === id) ?? null;
const departmentOf = (centre: RdvPermisCentre) => DEPARTMENTS.find((d) => d.code === centre.departmentCode)!;

/** FNV-1a: the same centre, licence and day always give the same fictitious slots. */
function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

const pad = (n: number) => String(n).padStart(2, "0");
const slotIdOf = (centreId: string, permis: string, day: string, hour: number, minute: number) =>
  `${centreId}_${permis}_${day}_${pad(hour)}${pad(minute)}`;
const slipIdOf = (centreId: string, permis: string, day: string) => `${centreId}_${permis}_${day}`;

type GeneratedSlot = { id: string; start: string; capacity: number };

/** Fictitious convocation times of a centre on a day: none on weekends, 0 to 3 on weekdays, 2 to 4 places each. */
function generatedSlots(centreId: string, permis: string, day: string): GeneratedSlot[] {
  const weekday = weekdayOf(day);
  if (weekday === 0 || weekday === 6) return [];
  const seed = hash(`${centreId}|${permis}|${day}`);
  const count = seed % 4;
  const picked = new Set<number>();
  for (let i = 0, x = seed; picked.size < count && i < 24; i++) {
    x = hash(`${x}`);
    picked.add(x % TIMES.length);
  }
  return [...picked]
    .sort((a, b) => a - b)
    .map((index) => {
      const [hour, minute] = TIMES[index];
      return {
        id: slotIdOf(centreId, permis, day, hour, minute),
        start: parisDateTime(day, hour, minute).toISOString(),
        capacity: 2 + (hash(`${centreId}|${permis}|${day}|${index}`) % 3),
      };
    });
}

/** The slot behind an id, or null when it is not (or no longer) one of the generated ones. */
function findSlot(slotId: string): { slot: GeneratedSlot; centre: RdvPermisCentre; permis: string; day: string } | null {
  const [centreId, permis, day, hhmm, extra] = slotId.split("_");
  if (extra !== undefined || !centreId || !permis || !day || !hhmm) return null;
  const centre = centreById(centreId);
  if (!centre || !PERMIS_OPTIONS.some((o) => o.value === permis) || !DAY_KEY.test(day) || !HHMM.test(hhmm)) return null;
  const slot = generatedSlots(centreId, permis, day).find((s) => s.id === slotId);
  return slot ? { slot, centre, permis, day } : null;
}

// ---------------------------------------------------------------------------
// State

type PlaceRecord = {
  id: string;
  slotId: string;
  centreId: string;
  permis: string;
  start: string;
  durationMinutes: number;
  studentId: string | null;
  error: string | null;
};

type DraftRecord = {
  id: string;
  studentId: string;
  centreId: string;
  permis: string;
  /** Convocation time of the slot. */
  convocation: string;
  /** The candidate's passage = start of the « Examen » RDV. */
  start: string;
  durationMinutes: number;
  instructorId: string;
  lessonId: string;
  ccEmails: string[];
  createdAt: string;
  createdBy: string;
};

type RdvPermisState = {
  favourites: string[];
  notifyNewPlaces: boolean;
  ccEmails: string[];
  places: PlaceRecord[];
  instructorId: string | null;
  drafts: DraftRecord[];
  lastConnectorTest: string | null;
  seq: number;
};

/** An exam booked by the school's seed: its RdvPermis draft is created on the module's first read. */
type ExamSeed = Omit<DraftRecord, "id">;

type RdvPermisGlobals = {
  __aeRdvPermisV2?: WeakMap<store.TenantState, RdvPermisState>;
  __aeRdvPermisSeeds?: WeakMap<store.TenantState, ExamSeed[]>;
};
const g = globalThis as unknown as RdvPermisGlobals;
// Keyed by the school's state: a school seeded again (reset) starts a new RdvPermis state too.
const states = (g.__aeRdvPermisV2 ??= new WeakMap());
const examSeeds = (g.__aeRdvPermisSeeds ??= new WeakMap());

function stateOf(slug: string, now: Date): RdvPermisState {
  const t = store.tenantState(slug, now);
  let state = states.get(t);
  if (!state) {
    state = {
      favourites: [],
      notifyNewPlaces: true,
      ccEmails: [],
      places: [],
      instructorId: null,
      drafts: [],
      lastConnectorTest: null,
      seq: 0,
    };
    states.set(t, state);
    seedDrafts(t, state, now);
  }
  return state;
}

const nextId = (s: RdvPermisState, prefix: string) => `${prefix}-${++s.seq}`;

// ---------------------------------------------------------------------------
// Students and NEPH

/** Groupe de permis of the students: every training of the schools (B, AAC, CS) leads to the B licence. */
const STUDENT_PERMIS = "B";

/** « 2026-0004 »: enrolment year and rank in the school (same rule as the contracts). */
function fileReferenceOf(t: store.TenantState, studentId: string): string {
  const ordered = [...t.students.values()].sort(
    (a, b) => a.profile.enrolledAt.localeCompare(b.profile.enrolledAt) || a.profile.id.localeCompare(b.profile.id),
  );
  const index = ordered.findIndex((s) => s.profile.id === studentId);
  const enrolledAt = t.students.get(studentId)?.profile.enrolledAt;
  return `${enrolledAt ? dayKey(enrolledAt).slice(0, 4) : "0000"}-${String(index + 1).padStart(4, "0")}`;
}

const activeProfiles = (t: store.TenantState) => [...t.students.values()].map((s) => s.profile).filter((p) => !p.archived);

/**
 * Basic format check of a NEPH before it is matched with the official service: 12 digits, not a
 * single digit repeated, and not the NEPH of another student. Null when it looks right.
 */
function nephIssue(neph: string, sharedWith: string | null): string | null {
  if (!/^\d{12}$/.test(neph)) return "Le NEPH doit compter 12 chiffres.";
  if (/^(\d)\1{11}$/.test(neph)) return "Le NEPH répète le même chiffre : vérifiez la saisie.";
  if (sharedWith) return `Même NEPH que ${sharedWith} : l'un des deux dossiers est à corriger.`;
  return null;
}

function correspondencesOf(t: store.TenantState): NephCorrespondence[] {
  const profiles = activeProfiles(t);
  const byNeph = new Map<string, StudentProfile[]>();
  for (const p of profiles) if (p.neph) byNeph.set(p.neph, [...(byNeph.get(p.neph) ?? []), p]);
  return profiles.map((p) => {
    const name = store.fullName(p);
    const fileReference = fileReferenceOf(t, p.id);
    if (!p.neph) {
      return {
        studentId: p.id,
        name,
        fileReference,
        neph: null,
        permis: STUDENT_PERMIS,
        state: "neph_manquant" as const,
        reason: p.nephStatus === "a_demander" ? "NEPH à demander à l'ANTS." : "Enregistrement ANTS en cours.",
      };
    }
    const other = (byNeph.get(p.neph) ?? []).find((x) => x.id !== p.id);
    const reason = nephIssue(p.neph, other ? store.fullName(other) : null);
    return { studentId: p.id, name, fileReference, neph: p.neph, permis: STUDENT_PERMIS, state: reason ? ("a_controler" as const) : ("prete" as const), reason };
  });
}

const STATE_ORDER: Record<NephCorrespondenceState, number> = { a_controler: 0, neph_manquant: 1, prete: 2 };

/** Students who can take a place: NEPH correspondence ready. */
function eligibleStudents(t: store.TenantState): RdvPermisStudentChoice[] {
  return correspondencesOf(t)
    .filter((c) => c.state === "prete")
    .map((c) => {
      const p = t.students.get(c.studentId)!.profile;
      return { id: p.id, name: c.name, fileReference: c.fileReference, permis: c.permis, training: p.training, lastName: p.lastName, firstName: p.firstName };
    })
    .sort((a, b) => a.lastName.localeCompare(b.lastName, "fr") || a.firstName.localeCompare(b.firstName, "fr"))
    .map(({ id, name, fileReference, permis, training }) => ({ id, name, fileReference, permis, training }));
}

// ---------------------------------------------------------------------------
// Planning helpers

const ACTIVE_STATUSES: Lesson["status"][] = ["a_confirmer", "confirme", "attente_paiement"];
const MINUTE_MS = 60_000;

/** True when the instructor or the student already has a lesson overlapping [start, end). */
function busy(t: store.TenantState, instructorId: string, studentId: string, start: number, end: number): boolean {
  return t.lessons.some(
    (l) =>
      l.status !== "annule" &&
      l.status !== "a_replanifier" &&
      Date.parse(l.start) < end &&
      start < Date.parse(l.end) &&
      (l.instructor?.id === instructorId || l.studentId === studentId),
  );
}

/** Places of a slot already validated (their candidates pass one after the other). */
const draftsAtSlot = (s: RdvPermisState, centreId: string, permis: string, convocation: string) =>
  s.drafts.filter((d) => d.centreId === centreId && d.permis === permis && d.convocation === convocation).length;

function remainingOf(s: RdvPermisState, slot: GeneratedSlot, centreId: string, permis: string): { remaining: number; inBasket: number } {
  const inBasket = s.places.filter((p) => p.slotId === slot.id).length;
  return { remaining: Math.max(0, slot.capacity - inBasket - draftsAtSlot(s, centreId, permis, slot.start)), inBasket };
}

/**
 * Books the « Examen » RDV of a candidate through the staff planning's rules (P9: overlaps,
 * unavailabilities, the accompanying instructor's category, a compatible vehicle), with its author
 * and history; the planning's error sentence on refusal. `seededAt`: booked by the demo seed.
 */
function bookExam(
  t: store.TenantState,
  actorName: string,
  now: Date,
  input: { studentId: string; instructorId: string; start: string; durationMinutes: number },
  seededAt?: Date,
): ActionResult<{ lessonId: string }> {
  const result = createLessonsIn(
    t,
    actorName,
    {
      studentId: input.studentId,
      motifs: ["examen"],
      adminTopic: null,
      date: dayKey(input.start),
      startTime: formatTime(input.start),
      durationMinutes: input.durationMinutes,
      status: "confirme",
      instructorId: input.instructorId,
      vehicle: "auto",
      // The candidate leaves from the agency with the accompanying instructor; category and gearbox: the student's.
      meetingPoint: "",
      office: "",
      licence: "",
      gearbox: null,
      series: null,
      financialException: false,
    },
    { allowException: false, seededAt },
    now,
  );
  if (!result.ok) return { ok: false, code: result.code, error: result.error };
  return { ok: true, data: { lessonId: result.data.lessonId } };
}

// ---------------------------------------------------------------------------
// Seed: one validated slot of the school's department, a week ahead or more

/**
 * Called by the school's demo seed (planning-seed.ts, while the state is being built): books the
 * « Examen » RDV of 2–3 candidates on one slot of the school's department, 6 days ahead or more, out
 * of 12:00–14:00, with the accompanying instructor of the first one. `allowed`: the students the
 * demo may use (never those with a login, followed by a parent, or used by other spaces' fixtures).
 * The drafts themselves are created on the module's first read (seedDrafts).
 */
export function seedRdvPermisExams(
  t: store.TenantState,
  options: { by: string; at: Date; allowed: (studentId: string) => boolean },
  now: Date,
): void {
  const postalCode = readSchoolIdentity(t.slug, now).address.postalCode;
  const department = DEPARTMENTS.find((d) => postalCode.startsWith(d.code)) ?? DEPARTMENTS.find((d) => d.code === "75")!;
  const centre = CENTRES.find((c) => c.departmentCode === department.code)!;

  // AAC and CS first (filières CA and CS on the slip), then the files with a place of birth; never a
  // student who already has an exam to come.
  const rank = (p: StudentProfile) => (p.training === "AAC" ? 0 : p.training === "CS" ? 1 : p.birthPlace ? 2 : 3);
  const ready = new Set(eligibleStudents(t).map((c) => c.id));
  const examToCome = new Set(
    t.lessons.filter((l) => motifsOf(l).includes("examen") && ACTIVE_STATUSES.includes(l.status) && isUpcoming(l.start, now)).map((l) => l.studentId),
  );
  const candidates = activeProfiles(t)
    .filter((p) => ready.has(p.id) && options.allowed(p.id) && !examToCome.has(p.id))
    .sort((a, b) => rank(a) - rank(b) || a.lastName.localeCompare(b.lastName, "fr"))
    .slice(0, 3);
  const instructorId = candidates[0]?.referentInstructor.id;
  if (!instructorId || !t.staff.instructors.some((i) => i.id === instructorId)) return;

  const seeds: ExamSeed[] = [];
  const currentWeek = mondayOf(dayKey(now.toISOString()));
  for (let week = 1; week <= 4; week++) {
    for (let d = 0; d < 5; d++) {
      const day = addDays(currentWeek, week * 7 + d);
      const lunch = { start: parisDateTime(day, 12).getTime(), end: parisDateTime(day, 14).getTime() };
      for (const slot of generatedSlots(centre.id, "B", day)) {
        const convocation = Date.parse(slot.start);
        if (convocation - now.getTime() < 6 * 24 * 3_600_000) continue;
        const group = candidates.slice(0, Math.min(slot.capacity, candidates.length));
        if (group.length < Math.min(2, candidates.length)) continue;
        const passages = group.map((p, k) => ({ studentId: p.id, start: convocation + k * EXAM_MINUTES * MINUTE_MS }));
        const free = passages.every(
          ({ studentId, start }) =>
            !busy(t, instructorId, studentId, start, start + EXAM_MINUTES * MINUTE_MS) && !(start < lunch.end && start + EXAM_MINUTES * MINUTE_MS > lunch.start),
        );
        if (!free) continue;
        // The whole group or none (a refusal of the rules engine): the next slot is tried then.
        for (const { studentId, start } of passages) {
          const iso = new Date(start).toISOString();
          const booked = bookExam(t, options.by, now, { studentId, instructorId, start: iso, durationMinutes: EXAM_MINUTES }, options.at);
          if (!booked.ok) {
            for (const seed of seeds.splice(0)) {
              const index = t.lessons.findIndex((l) => l.id === seed.lessonId);
              if (index >= 0) t.lessons.splice(index, 1);
            }
            break;
          }
          seeds.push({
            studentId,
            centreId: centre.id,
            permis: "B",
            convocation: slot.start,
            start: iso,
            durationMinutes: EXAM_MINUTES,
            instructorId,
            lessonId: booked.data.lessonId,
            ccEmails: [],
            createdAt: options.at.toISOString(),
            createdBy: options.by,
          });
        }
        if (seeds.length > 0) {
          examSeeds.set(t, seeds);
          return;
        }
      }
    }
  }
}

/** First read of the module for a school: the favourite centre and the drafts of the seeded exams. */
function seedDrafts(t: store.TenantState, s: RdvPermisState, now: Date): void {
  const postalCode = readSchoolIdentity(t.slug, now).address.postalCode;
  const department = DEPARTMENTS.find((d) => postalCode.startsWith(d.code)) ?? DEPARTMENTS.find((d) => d.code === "75")!;
  const centre = CENTRES.find((c) => c.departmentCode === department.code)!;
  s.favourites = [centre.id];
  for (const seed of examSeeds.get(t) ?? []) s.drafts.push({ id: nextId(s, "examen"), ...seed });
}

// ---------------------------------------------------------------------------
// Reads

function weekWindow(now: Date, requested: string | undefined) {
  const current = mondayOf(dayKey(now.toISOString()));
  const last = addDays(current, 7 * (WEEKS_AHEAD - 1));
  let start = requested && DAY_KEY.test(requested) ? mondayOf(requested) : current;
  if (start < current) start = current;
  if (start > last) start = last;
  return { start, current, previous: start > current ? addDays(start, -7) : null, next: start < last ? addDays(start, 7) : null };
}

function publicPlace(p: PlaceRecord): RdvPermisPlace {
  return {
    id: p.id,
    slotId: p.slotId,
    centre: centreById(p.centreId)!,
    permis: p.permis,
    start: p.start,
    durationMinutes: p.durationMinutes,
    studentId: p.studentId,
    error: p.error,
  };
}

export function readBooking(
  slug: string,
  now: Date,
  query: RdvPermisBookingQuery,
  options: { withStudents: boolean; canValidate: boolean },
): RdvPermisBooking {
  const s = stateOf(slug, now);
  const t = store.tenantState(slug, now);
  const permis = PERMIS_OPTIONS.some((o) => o.value === query.permis) ? query.permis! : "B";
  // A centre (e.g. chosen among the favourites) brings its department.
  const centre = query.centre ? centreById(query.centre) : null;
  const department = centre ? departmentOf(centre) : (DEPARTMENTS.find((d) => d.code === query.departement) ?? null);
  const week = weekWindow(now, query.semaine);

  let days: RdvPermisDay[] | null = null;
  if (centre) {
    days = Array.from({ length: 5 }, (_, i) => {
      const day = addDays(week.start, i);
      const slots = generatedSlots(centre.id, permis, day)
        .filter((slot) => Date.parse(slot.start) - now.getTime() >= MIN_NOTICE_MS)
        .map((slot) => ({ id: slot.id, start: slot.start, durationMinutes: EXAM_MINUTES, capacity: slot.capacity, ...remainingOf(s, slot, centre.id, permis) }));
      return { dayKey: day, date: parisDateTime(day, 12).toISOString(), slots };
    });
  }

  return {
    now: now.toISOString(),
    permisOptions: PERMIS_OPTIONS.map((o) => ({ ...o })),
    departments: DEPARTMENTS.map((d) => ({ ...d })),
    centres: department ? CENTRES.filter((c) => c.departmentCode === department.code).map((c) => ({ ...c })) : [],
    favourites: s.favourites.map(centreById).filter((c): c is RdvPermisCentre => c !== null).map((c) => ({ ...c })),
    notifyNewPlaces: s.notifyNewPlaces,
    ccEmails: [...s.ccEmails],
    selection: { permis, departmentCode: department?.code ?? null, centreId: centre?.id ?? null },
    week,
    days,
    basket: {
      places: [...s.places].sort((a, b) => a.start.localeCompare(b.start) || a.id.localeCompare(b.id)).map(publicPlace),
      instructorId: s.instructorId,
      max: MAX_PLACES,
    },
    students: options.withStudents ? eligibleStudents(t) : [],
    instructors: t.staff.instructors.map((i) => ({ id: i.id, name: store.fullName(i) })),
    canSeeStudents: options.withStudents,
    canValidate: options.canValidate,
  };
}

const isUpcoming = (iso: string, now: Date) => Date.parse(iso) >= now.getTime();

export function readExams(slug: string, now: Date, options: { withStudents: boolean }): RdvPermisExams {
  const s = stateOf(slug, now);
  const t = store.tenantState(slug, now);
  const correspondences = correspondencesOf(t);
  const lessonById = new Map(t.lessons.map((l) => [l.id, l]));
  const studentName = (id: string) => {
    const p = t.students.get(id)?.profile;
    return p ? store.fullName(p) : "Élève supprimé";
  };
  const instructorName = (id: string | null | undefined) => {
    const i = id ? t.staff.instructors.find((x) => x.id === id) : undefined;
    return i ? store.fullName(i) : null;
  };

  const drafts = s.drafts.filter((d) => isUpcoming(d.start, now));
  const linked = new Set(s.drafts.map((d) => d.lessonId));
  // Every RDV with the motif Examen (P1: a multi-motif RDV lists it in `motifs`, not always first).
  const plannedLessons = t.lessons.filter((l) => motifsOf(l).includes("examen") && ACTIVE_STATUSES.includes(l.status) && isUpcoming(l.start, now));

  const upcoming: RdvPermisUpcomingExam[] = [
    ...drafts.map((d) => {
      const lesson = lessonById.get(d.lessonId);
      return {
        id: d.id,
        kind: "brouillon" as const,
        studentId: d.studentId,
        studentName: studentName(d.studentId),
        permis: d.permis,
        start: d.start,
        convocation: d.convocation,
        centreName: centreById(d.centreId)?.name ?? null,
        instructorName: instructorName(d.instructorId),
        lessonId: lesson ? lesson.id : null,
        onPlanning: Boolean(lesson && ACTIVE_STATUSES.includes(lesson.status)),
      };
    }),
    ...plannedLessons
      .filter((l) => !linked.has(l.id))
      .map((l) => ({
        id: l.id,
        kind: "planning" as const,
        studentId: l.studentId,
        studentName: studentName(l.studentId),
        permis: l.licence ?? "B",
        start: l.start,
        convocation: null,
        centreName: null,
        instructorName: instructorName(l.instructor?.id),
        lessonId: l.id,
        onPlanning: true,
      })),
  ].sort((a, b) => a.start.localeCompare(b.start));

  return {
    now: now.toISOString(),
    kpis: {
      studentsWithNeph: correspondences.filter((c) => c.neph !== null).length,
      studentsTotal: correspondences.length,
      readyCorrespondences: correspondences.filter((c) => c.state === "prete").length,
      plannedExams: plannedLessons.length,
      localDrafts: drafts.length,
    },
    apiAccess: "en_attente",
    lastConnectorTest: s.lastConnectorTest,
    correspondences: options.withStudents
      ? [...correspondences].sort((a, b) => STATE_ORDER[a.state] - STATE_ORDER[b.state] || a.name.localeCompare(b.name, "fr"))
      : null,
    upcoming: options.withStudents ? upcoming : upcoming.map((u) => ({ ...u, studentName: "Élève" })),
  };
}

type SlipGroup = { id: string; centre: RdvPermisCentre; permis: string; day: string; drafts: DraftRecord[] };

function slipGroups(s: RdvPermisState): SlipGroup[] {
  const groups = new Map<string, SlipGroup>();
  for (const d of s.drafts) {
    const day = dayKey(d.convocation);
    const id = slipIdOf(d.centreId, d.permis, day);
    const centre = centreById(d.centreId);
    if (!centre) continue;
    const group = groups.get(id) ?? { id, centre, permis: d.permis, day, drafts: [] };
    group.drafts.push(d);
    groups.set(id, group);
  }
  for (const group of groups.values()) group.drafts.sort((a, b) => a.start.localeCompare(b.start) || a.id.localeCompare(b.id));
  return [...groups.values()];
}

const firstConvocation = (drafts: DraftRecord[]) => drafts.map((d) => d.convocation).sort()[0];

/** Slips of today and later, the soonest first. */
export function readSlips(slug: string, now: Date): RdvPermisSlipSummary[] {
  const s = stateOf(slug, now);
  const today = dayKey(now.toISOString());
  return slipGroups(s)
    .filter((group) => group.day >= today)
    .map((group) => ({
      id: group.id,
      centre: { ...group.centre },
      department: { ...departmentOf(group.centre) },
      permis: group.permis,
      convocation: firstConvocation(group.drafts),
      candidates: group.drafts.length,
      pages: 3 * Math.ceil(group.drafts.length / SLIP_ROWS),
    }))
    .sort((a, b) => a.convocation.localeCompare(b.convocation));
}

export function readSlip(slug: string, id: string, now: Date): RdvPermisSlip | null {
  const s = stateOf(slug, now);
  const t = store.tenantState(slug, now);
  const group = slipGroups(s).find((g) => g.id === id);
  if (!group) return null;
  const candidates = group.drafts.flatMap((d) => {
    const p = t.students.get(d.studentId)?.profile;
    if (!p) return [];
    return [
      {
        neph: p.neph,
        birthName: p.lastName.toLocaleUpperCase("fr-FR"),
        firstName: p.firstName,
        birthDate: p.birthDate,
        birthPlace: p.birthPlace,
        filiere: p.training === "AAC" ? ("CA" as const) : p.training === "CS" ? ("CS" as const) : null,
      },
    ];
  });
  return {
    id: group.id,
    blank: false,
    prefecture: departmentOf(group.centre).prefecture,
    centreName: group.centre.name,
    permis: group.permis,
    convocation: firstConvocation(group.drafts),
    units: candidates.length,
    ...establishmentOf(slug, now),
    candidates,
  };
}

/** The establishment box of every slip, from Réglages → Identité (never another company's). */
function establishmentOf(slug: string, now: Date): Pick<RdvPermisSlip, "school" | "identityComplete"> {
  const identity = readSchoolIdentity(slug, now);
  const { address } = identity;
  return {
    school: {
      legalName: identity.legalName,
      approvalNumber: identity.approvalNumber,
      addressLines: [address.line1, `${address.postalCode} ${address.city}`.trim()].filter((l) => l.trim() !== ""),
      siret: identity.siret,
      vatNumber: identity.vatNumber,
      phone: identity.phone,
      email: identity.email,
    },
    identityComplete: [identity.legalName, identity.approvalNumber, identity.siret, address.line1, address.postalCode, address.city].every((v) => v.trim() !== ""),
  };
}

/** The blank slip, always available: our establishment box, everything else to fill in by hand. */
export function readBlankSlip(slug: string, now: Date): RdvPermisSlip {
  return {
    id: BLANK_SLIP_ID,
    blank: true,
    prefecture: "",
    centreName: "",
    permis: "",
    convocation: null,
    units: null,
    ...establishmentOf(slug, now),
    candidates: [],
  };
}

// ---------------------------------------------------------------------------
// Writes

const NOT_FOUND_PLACE = { ok: false as const, code: "introuvable", error: "Cette place n'est plus dans le panier. Actualisez la page." };

export function writeAddPlace(slug: string, slotId: string, now: Date): ActionResult<{ place: RdvPermisPlace; count: number }> {
  const s = stateOf(slug, now);
  const found = findSlot(slotId);
  if (!found) return { ok: false, code: "introuvable", error: "Ce créneau n'existe plus. Actualisez la semaine." };
  const { slot, centre, permis } = found;
  if (Date.parse(slot.start) - now.getTime() < MIN_NOTICE_MS) {
    return { ok: false, code: "date_passee", error: "Ce créneau n'est plus réservable : il commence dans moins de 24 h." };
  }
  if (s.places.length >= MAX_PLACES) {
    return { ok: false, code: "panier_plein", error: `Le panier contient déjà ${MAX_PLACES} places : validez-les ou retirez-en une.` };
  }
  if (remainingOf(s, slot, centre.id, permis).remaining <= 0) {
    return { ok: false, code: "complet", error: "Plus aucune place libre sur ce créneau." };
  }
  const place: PlaceRecord = {
    id: nextId(s, "place"),
    slotId: slot.id,
    centreId: centre.id,
    permis,
    start: slot.start,
    durationMinutes: EXAM_MINUTES,
    studentId: null,
    error: null,
  };
  s.places.push(place);
  return { ok: true, data: { place: publicPlace(place), count: s.places.length } };
}

export function writeRemovePlace(slug: string, placeId: string, now: Date): ActionResult<{ place: RdvPermisPlace }> {
  const s = stateOf(slug, now);
  const index = s.places.findIndex((p) => p.id === placeId);
  if (index < 0) return NOT_FOUND_PLACE;
  const [place] = s.places.splice(index, 1);
  return { ok: true, data: { place: publicPlace(place) } };
}

export function writeAssignStudent(slug: string, placeId: string, studentId: string | null, now: Date): ActionResult<{ studentName: string | null }> {
  const s = stateOf(slug, now);
  const t = store.tenantState(slug, now);
  const place = s.places.find((p) => p.id === placeId);
  if (!place) return NOT_FOUND_PLACE;
  if (studentId === null) {
    place.studentId = null;
    place.error = null;
    return { ok: true, data: { studentName: null } };
  }
  const choice = eligibleStudents(t).find((c) => c.id === studentId);
  if (!choice) {
    return { ok: false, code: "neph", error: "Cet élève ne peut pas prendre de place : son NEPH manque ou est à contrôler (onglet « Mes examens »)." };
  }
  const blockers = examBlockersOf(t.students.get(studentId)!);
  if (blockers.length > 0) return EXAM_BLOCKED(blockers);
  if (choice.permis !== place.permis) {
    return { ok: false, code: "permis", error: `${choice.name} est inscrit(e) au permis ${choice.permis}, pas au permis ${place.permis}.` };
  }
  const other = s.places.find((p) => p.id !== placeId && p.studentId === studentId);
  if (other) return { ok: false, code: "doublon", error: `${choice.name} occupe déjà une autre place du panier.` };
  place.studentId = studentId;
  place.error = null;
  return { ok: true, data: { studentName: choice.name } };
}

export function writeBasketInstructor(slug: string, instructorId: string | null, now: Date): ActionResult<{ instructorName: string | null }> {
  const s = stateOf(slug, now);
  const t = store.tenantState(slug, now);
  if (instructorId === null) {
    s.instructorId = null;
    return { ok: true, data: { instructorName: null } };
  }
  const instructor = t.staff.instructors.find((i) => i.id === instructorId);
  if (!instructor) return { ok: false, code: "introuvable", error: "Moniteur introuvable." };
  s.instructorId = instructor.id;
  return { ok: true, data: { instructorName: store.fullName(instructor) } };
}

export function writeClearBasket(slug: string, now: Date): ActionResult<{ removed: number }> {
  const s = stateOf(slug, now);
  const removed = s.places.length;
  s.places = [];
  return { ok: true, data: { removed } };
}

/**
 * « Valider les places »: for each place, an exam draft and an « Examen » RDV on the planning of
 * the accompanying instructor. Candidates of one slot pass one after the other (convocation + n ×
 * 30 min). A refused place (conflict, past…) stays in the basket with the reason; the others are
 * validated.
 */
export function writeValidatePlaces(slug: string, actorName: string, now: Date): ActionResult<RdvPermisValidation> {
  const s = stateOf(slug, now);
  const t = store.tenantState(slug, now);
  if (s.places.length === 0) return { ok: false, code: "vide", error: "Le panier est vide : ajoutez d'abord une place depuis les créneaux." };
  const instructor = s.instructorId ? t.staff.instructors.find((i) => i.id === s.instructorId) : undefined;
  if (!instructor) return { ok: false, code: "moniteur", error: "Choisissez le moniteur qui accompagne les candidats (« Assigner au moniteur »)." };
  const unassigned = s.places.filter((p) => p.studentId === null).length;
  if (unassigned > 0) {
    return {
      ok: false,
      code: "eleve",
      error: unassigned === 1 ? "Une place n'a pas encore d'élève : choisissez-le ou retirez la place." : `${unassigned} places n'ont pas encore d'élève : choisissez-les ou retirez ces places.`,
    };
  }

  const ready = new Set(eligibleStudents(t).map((c) => c.id));
  const results: RdvPermisValidation["results"] = [];
  const kept: PlaceRecord[] = [];
  for (const place of [...s.places].sort((a, b) => a.start.localeCompare(b.start) || a.id.localeCompare(b.id))) {
    const studentId = place.studentId!;
    const profile = t.students.get(studentId)?.profile;
    const studentName = profile ? store.fullName(profile) : "Élève";
    const refuse = (message: string) => {
      place.error = message;
      kept.push(place);
      results.push({ placeId: place.id, studentName, start: place.start, ok: false, message });
    };
    if (!profile || profile.archived) {
      refuse("Ce dossier n'est plus actif.");
      continue;
    }
    if (!ready.has(studentId)) {
      refuse("Son NEPH manque ou est à contrôler (onglet « Mes examens »).");
      continue;
    }
    if (Date.parse(place.start) - now.getTime() < MIN_NOTICE_MS) {
      refuse("Ce créneau n'est plus réservable : il commence dans moins de 24 h.");
      continue;
    }
    const order = draftsAtSlot(s, place.centreId, place.permis, place.start);
    const start = new Date(Date.parse(place.start) + order * place.durationMinutes * MINUTE_MS).toISOString();
    const booked = bookExam(t, actorName, now, { studentId, instructorId: instructor.id, start, durationMinutes: place.durationMinutes });
    if (!booked.ok) {
      refuse(booked.error);
      continue;
    }
    s.drafts.push({
      id: nextId(s, "examen"),
      studentId,
      centreId: place.centreId,
      permis: place.permis,
      convocation: place.start,
      start,
      durationMinutes: place.durationMinutes,
      instructorId: instructor.id,
      lessonId: booked.data.lessonId,
      ccEmails: [...s.ccEmails],
      createdAt: now.toISOString(),
      createdBy: actorName,
    });
    results.push({ placeId: place.id, studentName, start, ok: true, message: `Examen ajouté au planning de ${store.fullName(instructor)}.` });
  }
  s.places = kept;
  const failed = results.filter((r) => !r.ok).length;
  return { ok: true, data: { results, validated: results.length - failed, failed } };
}

export function writeFavourite(slug: string, centreId: string, favourite: boolean, now: Date): ActionResult<{ centre: RdvPermisCentre }> {
  const s = stateOf(slug, now);
  const centre = centreById(centreId);
  if (!centre) return { ok: false, code: "introuvable", error: "Centre d'examen introuvable." };
  s.favourites = s.favourites.filter((id) => id !== centre.id);
  if (favourite) s.favourites.push(centre.id);
  return { ok: true, data: { centre: { ...centre } } };
}

export function writeNotify(slug: string, notify: boolean, now: Date): ActionResult {
  stateOf(slug, now).notifyNewPlaces = notify;
  return { ok: true };
}

/** « Emails en copie »: addresses separated by spaces, commas or semicolons; empty clears the list. */
export function writeCcEmails(slug: string, raw: string, now: Date): ActionResult<{ emails: string[] }> {
  const s = stateOf(slug, now);
  const parts = raw.split(/[\s,;]+/).filter(Boolean);
  const invalid = parts.filter((p) => normalizeEmail(p) === null);
  if (invalid.length > 0) {
    return {
      ok: false,
      code: "invalide",
      error: invalid.length === 1 ? `Adresse e-mail invalide : ${invalid[0]}` : `Adresses e-mail invalides : ${invalid.join(", ")}`,
      fieldErrors: { emails: "Vérifiez les adresses, séparées par une virgule ou une espace." },
    };
  }
  const emails = [...new Set(parts.map((p) => normalizeEmail(p)!))];
  if (emails.length > MAX_CC_EMAILS) {
    return { ok: false, code: "invalide", error: `${MAX_CC_EMAILS} adresses au plus.`, fieldErrors: { emails: `${MAX_CC_EMAILS} adresses au plus.` } };
  }
  s.ccEmails = emails;
  return { ok: true, data: { emails: [...emails] } };
}

/** « Tester le connecteur »: the demo connector answers, the official access stays pending. */
export function writeTestConnector(slug: string, now: Date): ActionResult<{ testedAt: string }> {
  const s = stateOf(slug, now);
  s.lastConnectorTest = now.toISOString();
  return { ok: true, data: { testedAt: s.lastConnectorTest } };
}
