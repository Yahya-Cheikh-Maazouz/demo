// Code sessions (« cours de code en salle ») in the mock of the backend: created by the staff
// (/gestion/cours-code), joined by the students (/eleve/planning, section 2), attendance sheet
// (émargement) filled in by the staff once the session has started. Pages go through
// src/lib/api/*, never this file.
//
// - The sessions of a school live next to its state: a WeakMap keyed by the TenantState (like the
//   instructor demo seeds), so a school whose state is created again starts from its seed.
//   store.ts seeds them once, after the scripted lessons and before the generated timetable,
//   which then avoids them (ensureCodeSessions); a state that existed before this module (dev
//   server) is seeded on its first read.
// - An instructor teaching a session is busy, and so is a student registered to one: store.ts's
//   findConflicts adds codeSessionConflicts(), so the student booking, the slot engine, the staff
//   planning (creation, move) and « Trouver un créneau » never put a driving lesson on it.
// - Code sessions do not use the driving-hours credit.
//
// Import cycle: this file and store.ts import each other. Nothing here runs a store.ts export at
// module load (and store.ts runs none of this file's), which ES modules allow.

import { formatDateLong, formatTime, formatTimeRange } from "@/lib/format";
import { parisTime, parisWeekday } from "@/lib/paris-time";
import type {
  ActionResult,
  CodeSession,
  CodeSessionAttendance,
  CodeSessionInput,
  CodeSessionsAdmin,
  Instructor,
  PlanningCodeSession,
  StaffCodeSession,
  StudentCodeSession,
  StudentCodeSessions,
  StudentTheoryHistory,
  TheoryHistoryEntry,
} from "@/lib/types";
import { USERS } from "./data";
import { trainingSuspension } from "./guardian";
import { findTenantBySlug, fullName, logAudit, nextId, studentContext, tenantState, type TenantState } from "./store";
import { instructorUnavailable } from "./unavailability";

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

/** Official themes of the code exam (ETG), the client's examples first. */
export const CODE_THEMES: readonly string[] = [
  "Priorités et intersections",
  "Signalisation",
  "Mécanique et sécurité",
  "Conduite responsable",
  "Circulation et vitesse",
  "Croisements et dépassements",
  "Autoroute",
  "Conduite de nuit et météo",
  "Premiers secours",
  "Les autres usagers",
  "Environnement et éco-conduite",
];

/** Durations offered by « Nouvelle séance »: 1 h, 1 h 30, 2 h. */
export const CODE_SESSION_DURATIONS: readonly number[] = [1, 1.5, 2];
export const DEFAULT_CODE_ROOM = "Salle de code";
export const DEFAULT_CODE_CAPACITY = 15;
const MAX_CAPACITY = 60;
const ROOM_MAX = 60;

type Registration = { studentId: string; registeredAt: string; attendance: CodeSessionAttendance | null };

type SessionRecord = {
  id: string;
  start: string;
  end: string;
  durationHours: number;
  theme: string;
  instructorId: string;
  office: string;
  room: string;
  capacity: number;
  registrations: Registration[];
  /** Places taken at the agency by people without a student account (seed only). */
  unlisted: number;
};

type CodeSessionGlobals = { __aeCodeSessions?: WeakMap<TenantState, SessionRecord[]> };
const g = globalThis as unknown as CodeSessionGlobals;
const sessionsByTenant = (g.__aeCodeSessions ??= new WeakMap<TenantState, SessionRecord[]>());

function overlaps(item: { start: string; end: string }, start: number, end: number): boolean {
  return Date.parse(item.start) < end && Date.parse(item.end) > start;
}

/** The school's sessions, seeded on first access (store.ts seeds them with the school's state). */
function sessionsOf(t: TenantState, now: Date): SessionRecord[] {
  let sessions = sessionsByTenant.get(t);
  if (!sessions) {
    sessions = seedSessions(t, now);
    sessionsByTenant.set(t, sessions);
  }
  return sessions;
}

/** Seeds the school's code sessions once. Called by store.ts at the end of the school's seed. */
export function ensureCodeSessions(t: TenantState, now: Date): void {
  sessionsOf(t, now);
}

function instructorOf(t: TenantState, id: string): Instructor {
  return t.staff.instructors.find((i) => i.id === id) ?? { id, firstName: "Moniteur", lastName: "" };
}

const registeredCount = (r: SessionRecord) => r.registrations.length + r.unlisted;

// ---------------------------------------------------------------------------
// Conflicts (used by store.ts's findConflicts) and the staff agenda

/**
 * Ready-to-display reasons why a driving lesson cannot take place on [start, end): the instructor
 * teaches a code session then, or the student is registered to one. Empty when nothing overlaps.
 * Reads the sessions already seeded only (no `now` here): store.ts seeds them with the school.
 */
export function codeSessionConflicts(
  t: TenantState,
  c: { start: number; end: number; instructorId: string; studentId: string },
): string[] {
  const messages: string[] = [];
  for (const r of sessionsByTenant.get(t) ?? []) {
    if (!overlaps(r, c.start, c.end)) continue;
    const range = formatTimeRange(r.start, r.end);
    if (r.instructorId === c.instructorId) {
      messages.push(`${fullName(instructorOf(t, r.instructorId))} anime le cours de code « ${r.theme} » de ${range}.`);
    }
    if (c.studentId && r.registrations.some((reg) => reg.studentId === c.studentId)) {
      const student = t.students.get(c.studentId)?.profile;
      messages.push(`${student ? fullName(student) : "L'élève"} a un cours de code de ${range}.`);
    }
  }
  return messages;
}

/** Sessions overlapping [from, to), soonest first, as busy blocks of the staff agenda. */
export function planningCodeSessions(t: TenantState, now: Date, from: number, to: number): PlanningCodeSession[] {
  return sessionsOf(t, now)
    .filter((r) => overlaps(r, from, to))
    .sort((a, b) => a.start.localeCompare(b.start))
    .map((r) => ({
      id: r.id,
      start: r.start,
      end: r.end,
      instructorId: r.instructorId,
      theme: r.theme,
      room: r.room,
      registeredCount: registeredCount(r),
      capacity: r.capacity,
    }));
}

/** The sessions an instructor teaches, overlapping [from, to): their personal calendar. */
export function instructorCodeSessions(t: TenantState, instructorId: string, now: Date, from: number, to: number): CodeSession[] {
  return sessionsOf(t, now)
    .filter((r) => r.instructorId === instructorId && overlaps(r, from, to))
    .map((r) => baseView(t, r));
}

// ---------------------------------------------------------------------------
// Views

function baseView(t: TenantState, r: SessionRecord): CodeSession {
  return {
    id: r.id,
    start: r.start,
    end: r.end,
    durationHours: r.durationHours,
    theme: r.theme,
    instructor: instructorOf(t, r.instructorId),
    office: r.office,
    room: r.room,
    capacity: r.capacity,
    registeredCount: registeredCount(r),
  };
}

function studentView(t: TenantState, r: SessionRecord, studentId: string): StudentCodeSession {
  const registration = r.registrations.find((reg) => reg.studentId === studentId);
  const unregisterHours = t.settings.rules.booking.codeUnregisterHours;
  return {
    ...baseView(t, r),
    registered: Boolean(registration),
    attendance: registration?.attendance ?? null,
    unregisterUntil: new Date(Date.parse(r.start) - unregisterHours * HOUR_MS).toISOString(),
    full: registeredCount(r) >= r.capacity,
  };
}

function staffView(t: TenantState, r: SessionRecord): StaffCodeSession {
  const attendees = r.registrations
    .map((reg) => {
      const p = t.students.get(reg.studentId)?.profile;
      return {
        studentId: reg.studentId,
        name: p ? fullName(p) : "Élève",
        lastName: p?.lastName ?? "",
        registeredAt: reg.registeredAt,
        attendance: reg.attendance,
      };
    })
    .sort((a, b) => a.lastName.localeCompare(b.lastName, "fr") || a.name.localeCompare(b.name, "fr"))
    .map(({ studentId, name, registeredAt, attendance }) => ({ studentId, name, registeredAt, attendance }));
  return { ...baseView(t, r), attendees, unlistedCount: r.unlisted };
}

const ended = (r: SessionRecord, now: Date) => Date.parse(r.end) <= now.getTime();
const started = (r: SessionRecord, now: Date) => Date.parse(r.start) <= now.getTime();
const bySoonest = (a: SessionRecord, b: SessionRecord) => a.start.localeCompare(b.start);
const byLatest = (a: SessionRecord, b: SessionRecord) => b.start.localeCompare(a.start);

/** The student's driving lessons (not cancelled) and other code sessions overlapping the session. */
function studentBusy(t: TenantState, sessions: SessionRecord[], studentId: string, r: SessionRecord): string | null {
  const start = Date.parse(r.start);
  const end = Date.parse(r.end);
  const lesson = t.lessons.find((l) => l.studentId === studentId && l.status !== "annule" && overlaps(l, start, end));
  if (lesson) return `une leçon de ${formatTimeRange(lesson.start, lesson.end)}`;
  const other = sessions.find((s) => s.id !== r.id && s.registrations.some((reg) => reg.studentId === studentId) && overlaps(s, start, end));
  return other ? `un cours de code de ${formatTimeRange(other.start, other.end)}` : null;
}

// ---------------------------------------------------------------------------
// Student

/** Section 2 « Cours de code en salle » and the code sessions of « Mes réservations ». The staff also reads it, for students without a login. */
export function readStudentCodeSessions(tenantSlug: string, userId: string, now: Date): StudentCodeSessions {
  const t = tenantState(tenantSlug, now);
  const sessions = sessionsOf(t, now);
  return {
    now: now.toISOString(),
    upcoming: sessions
      .filter((r) => !ended(r, now))
      .sort(bySoonest)
      .map((r) => studentView(t, r, userId)),
    history: sessions
      .filter((r) => ended(r, now) && r.registrations.some((reg) => reg.studentId === userId))
      .sort(byLatest)
      .map((r) => studentView(t, r, userId)),
    unregisterHours: t.settings.rules.booking.codeUnregisterHours,
  };
}

/** « S'inscrire ». Codes: "introuvable", "passe", "deja_inscrit", "complet", "conflit", "formation_suspendue". */
export function writeRegisterCodeSession(userId: string, sessionId: string, now: Date): ActionResult<{ session: StudentCodeSession }> {
  const { t, s } = studentContext(userId, now);
  const suspended = trainingSuspension(s);
  if (suspended) return suspended;
  const sessions = sessionsOf(t, now);
  const r = sessions.find((x) => x.id === sessionId);
  if (!r) return { ok: false, code: "introuvable", error: "Cette séance n'existe plus." };
  if (started(r, now)) return { ok: false, code: "passe", error: "Cette séance a déjà commencé : choisissez-en une autre." };
  if (r.registrations.some((reg) => reg.studentId === userId)) {
    return { ok: false, code: "deja_inscrit", error: "Votre inscription à cette séance est déjà enregistrée." };
  }
  if (registeredCount(r) >= r.capacity) {
    return { ok: false, code: "complet", error: "Cette séance est complète. Choisissez une autre date." };
  }
  const busy = studentBusy(t, sessions, userId, r);
  if (busy) return { ok: false, code: "conflit", error: `Vous avez déjà ${busy} ce jour-là : choisissez une autre séance.` };
  r.registrations.push({ studentId: userId, registeredAt: now.toISOString(), attendance: null });
  return { ok: true, data: { session: studentView(t, r, userId) } };
}

/**
 * « Se désinscrire », until codeUnregisterHours before the start (school rule). Codes:
 * "introuvable", "non_inscrit", "passe", "delai_depasse" (the message names the deadline and the agency's phone).
 */
export function writeUnregisterCodeSession(userId: string, sessionId: string, now: Date): ActionResult<{ session: StudentCodeSession }> {
  const { t } = studentContext(userId, now);
  const r = sessionsOf(t, now).find((x) => x.id === sessionId);
  if (!r) return { ok: false, code: "introuvable", error: "Cette séance n'existe plus." };
  const index = r.registrations.findIndex((reg) => reg.studentId === userId);
  if (index < 0) return { ok: false, code: "non_inscrit", error: "Vous n'avez pas d'inscription à cette séance." };
  if (started(r, now)) return { ok: false, code: "passe", error: "Cette séance a déjà commencé." };
  const hours = t.settings.rules.booking.codeUnregisterHours;
  const until = Date.parse(r.start) - hours * HOUR_MS;
  if (now.getTime() >= until) {
    const deadline = new Date(until).toISOString();
    const phone = findTenantBySlug(t.slug)?.phone;
    return {
      ok: false,
      code: "delai_depasse",
      error: `La désinscription est close depuis le ${formatDateLong(deadline).toLowerCase()} à ${formatTime(deadline)} (${hours} h avant la séance) : contactez l'agence${phone ? ` au ${phone}` : ""}.`,
    };
  }
  r.registrations.splice(index, 1);
  return { ok: true, data: { session: studentView(t, r, userId) } };
}

// ---------------------------------------------------------------------------
// Staff

/** /gestion/cours-code: upcoming sessions (soonest first), past ones (latest first) and the form's choices. */
export function readCodeSessionsAdmin(tenantSlug: string, now: Date): CodeSessionsAdmin {
  const t = tenantState(tenantSlug, now);
  const sessions = sessionsOf(t, now);
  return {
    now: now.toISOString(),
    upcoming: sessions
      .filter((r) => !ended(r, now))
      .sort(bySoonest)
      .map((r) => staffView(t, r)),
    past: sessions
      .filter((r) => ended(r, now))
      .sort(byLatest)
      .map((r) => staffView(t, r)),
    instructors: t.staff.instructors,
    offices: t.settings.offices,
    themes: [...CODE_THEMES],
  };
}

/**
 * « Nouvelle séance ». Code "invalide" with fieldErrors keyed by the input's names (start,
 * durationHours, theme, instructorId, office, room, capacity); code "conflit" (one reason per
 * line) when the instructor has a lesson, a leave or another session then, or the room is taken.
 * Logged in the audit journal.
 */
export function writeCreateCodeSession(
  tenantSlug: string,
  input: CodeSessionInput,
  actorName: string,
  now: Date,
): ActionResult<{ session: StaffCodeSession }> {
  const t = tenantState(tenantSlug, now);
  const sessions = sessionsOf(t, now);
  const fieldErrors: Record<string, string> = {};
  const start = typeof input.start === "string" ? Date.parse(input.start) : Number.NaN;
  if (Number.isNaN(start)) fieldErrors.start = "Indiquez la date et l'heure de début.";
  else if (start <= now.getTime()) fieldErrors.start = "Cette date est déjà passée.";
  else if (start > now.getTime() + 365 * DAY_MS) fieldErrors.start = "Planifiez la séance dans l'année qui vient.";
  if (!CODE_SESSION_DURATIONS.includes(input.durationHours)) fieldErrors.durationHours = "Choisissez une durée : 1 h, 1 h 30 ou 2 h.";
  if (!CODE_THEMES.includes(input.theme)) fieldErrors.theme = "Choisissez un thème de la liste.";
  const instructor = t.staff.instructors.find((i) => i.id === input.instructorId);
  if (!instructor) fieldErrors.instructorId = "Choisissez le moniteur qui anime la séance.";
  if (!t.settings.offices.includes(input.office)) fieldErrors.office = "Choisissez une agence.";
  const room = typeof input.room === "string" ? input.room.trim().replace(/\s+/g, " ") : "";
  if (!room) fieldErrors.room = "Indiquez la salle.";
  else if (room.length > ROOM_MAX) fieldErrors.room = `Le nom de la salle fait ${ROOM_MAX} caractères au plus.`;
  if (!Number.isInteger(input.capacity) || input.capacity < 1 || input.capacity > MAX_CAPACITY) {
    fieldErrors.capacity = `Indiquez un nombre de places entre 1 et ${MAX_CAPACITY}.`;
  }
  if (Object.keys(fieldErrors).length > 0 || !instructor) {
    return { ok: false, code: "invalide", error: "Vérifiez les champs signalés.", fieldErrors };
  }

  const end = start + input.durationHours * HOUR_MS;
  const name = fullName(instructor);
  const conflicts = new Set<string>();
  if (instructorUnavailable(t, instructor.id, start, end)) {
    conflicts.add(`${name} est en congé ou indisponible sur ce créneau.`);
  }
  for (const l of t.lessons) {
    if (l.instructor?.id !== instructor.id || l.status === "annule" || l.status === "a_replanifier" || !overlaps(l, start, end)) continue;
    conflicts.add(`${name} a déjà une leçon de ${formatTimeRange(l.start, l.end)}.`);
  }
  for (const other of sessions) {
    if (!overlaps(other, start, end)) continue;
    const range = formatTimeRange(other.start, other.end);
    if (other.instructorId === instructor.id) conflicts.add(`${name} anime déjà le cours « ${other.theme} » de ${range}.`);
    else if (other.office === input.office && other.room.toLowerCase() === room.toLowerCase()) {
      conflicts.add(`La salle « ${room} » est déjà occupée de ${range} (cours « ${other.theme} »).`);
    }
  }
  if (conflicts.size > 0) return { ok: false, code: "conflit", error: [...conflicts].join("\n") };

  const startIso = new Date(start).toISOString();
  const record: SessionRecord = {
    id: nextId(t, "cs"),
    start: startIso,
    end: new Date(end).toISOString(),
    durationHours: input.durationHours,
    theme: input.theme,
    instructorId: instructor.id,
    office: input.office,
    room,
    capacity: input.capacity,
    registrations: [],
    unlisted: 0,
  };
  sessions.push(record);
  logAudit(
    t,
    actorName,
    "planning",
    `Cours de code « ${record.theme} » créé : ${formatDateLong(startIso).toLowerCase()} à ${formatTime(startIso)}, avec ${name}, ${room} (${record.office}), ${record.capacity} places`,
    now,
  );
  return { ok: true, data: { session: staffView(t, record) } };
}

/**
 * Émargement: presence of one registered student, once the session has started (it can be
 * corrected afterwards). Codes: "introuvable", "pas_commence", "invalide".
 */
export function writeCodeAttendance(
  tenantSlug: string,
  sessionId: string,
  studentId: string,
  attendance: CodeSessionAttendance,
  now: Date,
): ActionResult<{ session: StaffCodeSession }> {
  const t = tenantState(tenantSlug, now);
  if (attendance !== "present" && attendance !== "absent") {
    return { ok: false, code: "invalide", error: "Indiquez « Présent » ou « Absent »." };
  }
  const r = sessionsOf(t, now).find((x) => x.id === sessionId);
  if (!r) return { ok: false, code: "introuvable", error: "Cette séance est introuvable." };
  if (!started(r, now)) {
    return { ok: false, code: "pas_commence", error: "La feuille d'émargement s'ouvre au début de la séance." };
  }
  const registration = r.registrations.find((reg) => reg.studentId === studentId);
  if (!registration) return { ok: false, code: "introuvable", error: "Cet élève n'est pas inscrit à cette séance." };
  registration.attendance = attendance;
  return { ok: true, data: { session: staffView(t, r) } };
}

/** « Formation théorique » of a student (staff): every session they registered to, latest first. Null for an unknown student. */
export function readStudentTheoryHistory(tenantSlug: string, studentId: string, now: Date): StudentTheoryHistory | null {
  const t = tenantState(tenantSlug, now);
  if (!t.students.has(studentId)) return null;
  const entries: TheoryHistoryEntry[] = sessionsOf(t, now)
    .flatMap((r) => {
      const registration = r.registrations.find((reg) => reg.studentId === studentId);
      return registration
        ? [{ sessionId: r.id, start: r.start, theme: r.theme, instructor: instructorOf(t, r.instructorId), attendance: registration.attendance }]
        : [];
    })
    .sort((a, b) => b.start.localeCompare(a.start));
  return { now: now.toISOString(), entries, themes: [...CODE_THEMES] };
}

// ---------------------------------------------------------------------------
// Seed

type SessionFixture = {
  /** Days from today; a Sunday moves to the Monday (future) or to the Saturday (past). */
  day: number;
  /** Preferred start on a weekday, and on a Saturday (the school closes at 13:00). */
  weekday: [number, number];
  saturday: [number, number];
  durationHours: number;
  theme: string;
  /** Preferred instructor (index in Staff.instructors); the other one when busy. */
  instructor: 0 | 1;
  /** Registrations wanted, the scripted student's included (capped at the capacity). */
  registered: number;
  /** Past session whose attendance sheet was filled in. */
  attendanceTaken?: boolean;
  /** The scripted student (who has a login) is registered: their presence, or "inscrit" (none recorded). */
  scripted?: CodeSessionAttendance | "inscrit";
};

/** The student of each school's scripted story (store.ts), who has a login. */
const SCRIPTED_STUDENT: Record<string, string> = { dupont: "u-jules", "conduite-plus": "u-ines" };

const SESSION_FIXTURES: Record<string, SessionFixture[]> = {
  dupont: [
    // Past: the attendance taken twice (Jules present, then absent); the last one still to sign.
    { day: -12, weekday: [18, 0], saturday: [10, 30], durationHours: 1.5, theme: "Les autres usagers", instructor: 0, registered: 11, attendanceTaken: true, scripted: "present" },
    { day: -5, weekday: [18, 0], saturday: [10, 30], durationHours: 1.5, theme: "Circulation et vitesse", instructor: 1, registered: 9, attendanceTaken: true, scripted: "absent" },
    { day: -1, weekday: [18, 0], saturday: [10, 30], durationHours: 1.5, theme: "Croisements et dépassements", instructor: 0, registered: 8, scripted: "inscrit" },
    // Upcoming over three weeks (the client's table first): one full, Jules registered to one.
    { day: 1, weekday: [18, 0], saturday: [10, 30], durationHours: 1.5, theme: "Priorités et intersections", instructor: 0, registered: 7 },
    { day: 3, weekday: [18, 0], saturday: [10, 30], durationHours: 1.5, theme: "Signalisation", instructor: 1, registered: 3 },
    { day: 5, weekday: [18, 0], saturday: [9, 30], durationHours: 1.5, theme: "Conduite responsable", instructor: 1, registered: 10, scripted: "inscrit" },
    { day: 6, weekday: [17, 0], saturday: [10, 30], durationHours: 1.5, theme: "Mécanique et sécurité", instructor: 0, registered: 15 },
    { day: 9, weekday: [18, 0], saturday: [10, 30], durationHours: 1, theme: "Autoroute", instructor: 0, registered: 6 },
    { day: 12, weekday: [18, 0], saturday: [10, 0], durationHours: 2, theme: "Premiers secours", instructor: 1, registered: 4 },
    { day: 15, weekday: [18, 0], saturday: [10, 30], durationHours: 1.5, theme: "Conduite de nuit et météo", instructor: 0, registered: 9 },
    { day: 19, weekday: [18, 0], saturday: [10, 30], durationHours: 1.5, theme: "Environnement et éco-conduite", instructor: 1, registered: 2 },
  ],
  "conduite-plus": [
    { day: -6, weekday: [18, 0], saturday: [10, 30], durationHours: 1.5, theme: "Mécanique et sécurité", instructor: 0, registered: 5, attendanceTaken: true },
    { day: 2, weekday: [18, 0], saturday: [10, 30], durationHours: 1.5, theme: "Priorités et intersections", instructor: 0, registered: 6 },
    { day: 8, weekday: [18, 0], saturday: [10, 30], durationHours: 1.5, theme: "Signalisation", instructor: 1, registered: 4, scripted: "inscrit" },
  ],
};

/** Small deterministic hash, so the seed is the same on every restart. */
const mix = (a: number, b: number) => ((a + 7) * 31 + (b + 3) * 17) % 11;

/**
 * Sessions of the demo schools, each at the first start (preferred one, then fallbacks) where an
 * instructor (the preferred one first) has no lesson, leave or session and the room is free. The
 * fallbacks avoid 12:00–14:00 around today, where the instructor space adds its demo lessons.
 */
function seedSessions(t: TenantState, now: Date): SessionRecord[] {
  const sessions: SessionRecord[] = [];
  const office = t.settings.offices[0];
  const fixtures = Object.hasOwn(SESSION_FIXTURES, t.slug) ? SESSION_FIXTURES[t.slug] : [];
  if (!office || t.staff.instructors.length === 0) return sessions;

  fixtures.forEach((f, index) => {
    const day = parisWeekday(now, f.day) === 0 ? f.day + (f.day >= 0 ? 1 : -1) : f.day;
    const saturday = parisWeekday(now, day) === 6;
    const nearToday = Math.abs(day) <= 1;
    const fallbacks: Array<[number, number]> = saturday
      ? [[9, 0], [8, 0], ...(nearToday ? [] : [[12, 0] as [number, number]]), [13, 30]]
      : [[20, 0], ...(nearToday ? [] : [[12, 15] as [number, number]])];
    const starts = [saturday ? f.saturday : f.weekday, ...fallbacks];
    const preferred = t.staff.instructors[f.instructor];
    const instructors = [...(preferred ? [preferred] : []), ...t.staff.instructors.filter((i) => i !== preferred)];

    for (const [hour, minute] of starts) {
      const start = parisTime(now, day, hour, minute).getTime();
      const end = start + f.durationHours * HOUR_MS;
      if (sessions.some((s) => s.office === office && s.room === DEFAULT_CODE_ROOM && overlaps(s, start, end))) continue;
      const instructor = instructors.find(
        (i) =>
          !instructorUnavailable(t, i.id, start, end) &&
          !t.lessons.some((l) => l.instructor?.id === i.id && l.status !== "annule" && l.status !== "a_replanifier" && overlaps(l, start, end)) &&
          !sessions.some((s) => s.instructorId === i.id && overlaps(s, start, end)),
      );
      if (!instructor) continue;
      const record: SessionRecord = {
        id: `cs-seed-${t.slug}-${String(index + 1).padStart(2, "0")}`,
        start: new Date(start).toISOString(),
        end: new Date(end).toISOString(),
        durationHours: f.durationHours,
        theme: f.theme,
        instructorId: instructor.id,
        office,
        room: DEFAULT_CODE_ROOM,
        capacity: DEFAULT_CODE_CAPACITY,
        registrations: [],
        unlisted: 0,
      };
      seedRegistrations(t, sessions, record, f, index, now);
      sessions.push(record);
      return;
    }
  });
  return sessions;
}

/**
 * The scripted student when the fixture says so, then students without a login (no demo account
 * shows them), in a stable rotating order, free at that time; the rest of `registered` are places
 * taken at the agency (`unlisted`).
 */
function seedRegistrations(t: TenantState, sessions: SessionRecord[], record: SessionRecord, f: SessionFixture, index: number, now: Date) {
  const start = Date.parse(record.start);
  const target = Math.min(f.registered, record.capacity);
  const registeredAt = (k: number) =>
    new Date(Math.min(start - (2 + (k % 6)) * DAY_MS - (k % 5) * HOUR_MS, now.getTime() - (k + 1) * 40 * 60_000)).toISOString();
  const add = (studentId: string, attendance: CodeSessionAttendance | null) =>
    record.registrations.push({ studentId, registeredAt: registeredAt(record.registrations.length), attendance });

  const scripted = SCRIPTED_STUDENT[t.slug];
  if (f.scripted && scripted && t.students.has(scripted) && !studentBusy(t, sessions, scripted, record)) {
    add(scripted, f.scripted === "inscrit" ? null : f.scripted);
  }
  const pool = [...t.students.values()]
    .filter((s) => !s.profile.archived && !USERS.some((u) => u.id === s.profile.id))
    .map((s) => s.profile.id);
  for (let k = 0; k < pool.length && record.registrations.length < target; k++) {
    const studentId = pool[(k + index * 5) % pool.length];
    if (studentBusy(t, sessions, studentId, record)) continue;
    add(studentId, f.attendanceTaken ? (mix(index, k) === 0 ? "absent" : "present") : null);
  }
  record.unlisted = Math.max(0, target - record.registrations.length);
}
