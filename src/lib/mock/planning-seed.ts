// Demo of the staff planning (spec of 2 Dec 2026), seeded at the very end of each demo school's
// state (store.ts seedTenant), relative to `now`, so everything seeded before stays the same:
// - a lesson for each new motif (Évaluation, Rendez-vous pédagogique, Administration ×2, Examen),
//   code alone « En Salle », a weekly series;
// - « Effectué · signé », « Absent », a lesson started today still to declare;
// - an overdue instalment (« Échéance en retard ») with an upcoming driving lesson;
// - unavailability rules: the vehicle maintenance that displaced one lesson to « À replanifier »,
//   a weekly training of the second instructor, an agency closure « Sous conditions »;
// - a forced overlap (« Conflit »), as left by an instructor's sync or old data.
// The second instructor's leave (« Congés, RTT ou repos ») is seeded first, in seedTenant.
//
// Never touches the students with a login, the children followed by a parent account, nor the
// students and hours the instructor space's fixtures use (12:00–14:00, Sarah, Camille, Nina, Adam
// Lambert, Nathan Gauthier): their e2e suites rely on them. Fictitious people of our own seed.

import { dayKey } from "@/lib/format";
import { addDays, mondayOf, parisDateTime, weekdayOf } from "@/lib/paris-time";
import { motifNeeds } from "@/lib/planning-motifs";
import type { AdminTopic, Lesson, LessonType, Vehicle } from "@/lib/types";
import {
  findUserById,
  freeVehicle,
  gearboxOf,
  isActive,
  licenceCategoryOf,
  newLesson,
  agencyReservation,
  occupies,
  overlaps,
  resourceIssues,
  type TenantState,
} from "./store";
import { seedRdvPermisExams } from "./rdvpermis";
import { seedRule, vehicleUnavailable, type UnavailabilityRuleData } from "./unavailability";

const HOUR_MS = 3_600_000;
/** Students of the instructor space's fixtures (Sarah, Camille, Nina, Adam Lambert, Nathan Gauthier): never used here. */
const INSTRUCTOR_FIXTURE_STUDENTS = new Set(["s-sarah", "s-camille", "s-nina", "s-dupont-1", "s-dupont-7"]);

/** Start hours the seed may use: never 12:00 or 13:00 (the instructor space's fixtures). */
const HOURS = [10, 8, 15, 17, 9, 11, 16, 14, 18];

type Plan = {
  /** The second instructor: most new appointments are his. */
  focus: string;
  evaluation: string;
  pedagogique: string;
  adminReglement: string;
  adminAccueil: string;
  examen: string;
  code: string[];
  absent: string;
  started: string;
  conflict: string;
  series: string;
  overdue: { studentId: string; amount: number; hours: number; dueDaysAgo: number };
  maintenance: { vehicleId: string; motif: "entretien" | "controle_technique"; detail: string };
  weekly: { weekday: number; motif: "formation"; detail: string };
  /** Agency closure with the places that stay allowed (« Sous conditions »). */
  closure: { detail: string; places: string[] };
  /** Assistante (or gérant) who forced the overlap. */
  forcedBy: string;
};

const PLANS: Record<string, Plan> = {
  dupont: {
    focus: "i-karim",
    evaluation: "s-dupont-6",
    pedagogique: "s-mehdi",
    adminReglement: "s-dupont-4",
    adminAccueil: "s-dupont-2",
    examen: "s-tom",
    code: ["s-dupont-5", "s-dupont-3"],
    absent: "s-dupont-8",
    started: "s-dupont-6",
    conflict: "s-dupont-8",
    series: "s-dupont-2",
    overdue: { studentId: "s-dupont-4", amount: 360, hours: 6, dueDaysAgo: 9 },
    maintenance: { vehicleId: "v-208-paris", motif: "entretien", detail: "vidange et pneus" },
    weekly: { weekday: 3, motif: "formation", detail: "formation de formateur AAC" },
    closure: { detail: "réunion d'équipe", places: ["Métro Oberkampf, sortie 1", "Gare de Vincennes, parvis nord"] },
    forcedBy: "u-assistante-dupont",
  },
  "conduite-plus": {
    focus: "i-amina",
    evaluation: "s-cp-2",
    pedagogique: "s-yanis",
    adminReglement: "s-cp-4",
    adminAccueil: "s-theo",
    examen: "s-theo",
    code: ["s-cp-3"],
    absent: "s-cp-2",
    started: "s-yanis",
    conflict: "s-cp-4",
    series: "s-yanis",
    overdue: { studentId: "s-cp-4", amount: 420, hours: 7, dueDaysAgo: 6 },
    maintenance: { vehicleId: "v-polo", motif: "controle_technique", detail: "contrôle périodique" },
    weekly: { weekday: 2, motif: "formation", detail: "formation continue sécurité routière" },
    closure: { detail: "réunion d'équipe", places: ["Métro Part-Dieu, sortie Vivier Merle"] },
    forcedBy: "u-gerant-cp",
  },
};

type Spec = {
  studentId: string;
  instructorId: string | null;
  motifs: LessonType[];
  hours: number;
  /** Day offsets from today, in order of preference. */
  days: number[];
  starts?: number[];
  status?: Lesson["status"];
  adminTopic?: AdminTopic;
  /** Past lessons allowed (done, absent). */
  past?: boolean;
  /** Before now and ends after now (« started »). */
  started?: boolean;
};

function vehicleFor(t: TenantState, studentId: string, instructorId: string | null, start: number, end: number): Vehicle | null {
  const s = t.students.get(studentId);
  if (!s) return null;
  const gearbox = gearboxOf(s.profile);
  const instructor = t.staff.instructors.find((i) => i.id === instructorId);
  const assigned = t.staff.vehicles.find((v) => v.id === instructor?.vehicleId && v.gearbox === gearbox);
  const assignedFree =
    assigned &&
    !t.lessons.some((l) => occupies(l) && l.vehicle?.id === assigned.id && overlaps(l, start, end)) &&
    !vehicleUnavailable(t, assigned.id, start, end);
  return assignedFree ? assigned : freeVehicle(t, gearbox, start, end);
}

/** First free slot of the spec (every rule of the engine checked); null when none. */
function place(t: TenantState, spec: Spec, now: Date): Lesson | null {
  const s = t.students.get(spec.studentId);
  if (!s || s.profile.archived) return null;
  const today = dayKey(now.toISOString());
  const needs = motifNeeds(spec.motifs);
  for (const offset of spec.days) {
    const day = addDays(today, offset);
    const weekday = weekdayOf(day);
    if (weekday === 0) continue;
    for (const hour of spec.starts ?? HOURS) {
      const start = parisDateTime(day, Math.floor(hour), Math.round((hour % 1) * 60)).getTime();
      const end = start + spec.hours * HOUR_MS;
      if (hour + spec.hours > (weekday === 6 ? 13 : 20)) continue;
      if (hour < 14 && hour + spec.hours > 12) continue;
      if (spec.started ? !(start < now.getTime() && end > now.getTime()) : spec.past ? end > now.getTime() : start <= now.getTime() + HOUR_MS) continue;
      const vehicle = needs.vehicle ? vehicleFor(t, spec.studentId, spec.instructorId, start, end) : null;
      if (needs.vehicle && !vehicle) continue;
      const issues = resourceIssues(t, {
        start,
        end,
        instructorId: spec.instructorId,
        vehicleId: vehicle?.id ?? null,
        studentId: spec.studentId,
        office: s.profile.office,
        licence: licenceCategoryOf(s.profile),
        driving: needs.driving,
      });
      if (issues.some((i) => i.blocking)) continue;
      const instructor = spec.instructorId ? (t.staff.instructors.find((i) => i.id === spec.instructorId) ?? null) : null;
      if (spec.instructorId && !instructor) return null;
      const lesson = newLesson(t, {
        studentId: spec.studentId,
        type: spec.motifs[0],
        status: spec.status ?? "confirme",
        start: new Date(start),
        hours: spec.hours,
        instructor,
        vehicle,
        meetingPoint: needs.vehicle ? undefined : t.staff.agency,
      });
      lesson.motifs = [...spec.motifs];
      if (spec.adminTopic) lesson.adminTopic = spec.adminTopic;
      lesson.office = s.profile.office;
      lesson.licence = licenceCategoryOf(s.profile);
      t.lessons.push(lesson);
      return lesson;
    }
  }
  return null;
}

const nameOf = (userId: string) => {
  const u = findUserById(userId);
  return u ? `${u.firstName} ${u.lastName}` : "";
};

/** Called last by seedTenant for a demo school (not for a school created at runtime). */
export function seedPlanningDemo(t: TenantState, gerantName: string, now: Date): void {
  const plan = PLANS[t.slug];
  if (!plan || !t.staff.instructors.some((i) => i.id === plan.focus)) return;
  const today = dayKey(now.toISOString());
  const at = (offset: number, hour: number, minute = 0) => parisDateTime(addDays(today, offset), hour, minute);
  const created = (offset: number, hour: number) => new Date(Math.min(at(offset, hour).getTime(), now.getTime() - HOUR_MS));
  const history = (lesson: Lesson, by: string, offset: number, hour: number) => {
    lesson.createdBy = by;
    lesson.reservedBy = agencyReservation(t, by);
    lesson.history = [{ at: created(offset, hour).toISOString(), by, action: "creation", detail: "Rendez-vous créé." }];
  };
  const secretary = nameOf(plan.forcedBy) || gerantName;
  const office = t.settings.offices[0];

  // Rules first, so the appointments below avoid them.
  // A weekly training of the second instructor (Wednesday or Tuesday, 12:00–14:00, without end).
  const monday = mondayOf(today);
  seedRule(
    t,
    {
      resource: "moniteur",
      instructorId: plan.focus,
      vehicleId: null,
      office: null,
      blockAssignedVehicle: false,
      motif: plan.weekly.motif,
      detail: plan.weekly.detail,
      temporality: "hebdomadaire",
      from: addDays(monday, -7),
      to: null,
      allDay: false,
      startTime: "12:00",
      endTime: "14:00",
      weekdays: [plan.weekly.weekday],
      exceptions: null,
    } satisfies UnavailabilityRuleData,
    { id: `indispo-${t.slug}-formation`, by: gerantName, at: at(-8, 17) },
    now,
  );
  // The agency closed one lunchtime next week, except departures from the outside places.
  if (office) {
    let closureDay = addDays(today, 7);
    if (weekdayOf(closureDay) === 0 || weekdayOf(closureDay) === 6) closureDay = addDays(mondayOf(closureDay), 7 + 1);
    seedRule(
      t,
      {
        resource: "agence",
        instructorId: null,
        vehicleId: null,
        office,
        blockAssignedVehicle: false,
        motif: "fermeture",
        detail: plan.closure.detail,
        temporality: "ponctuelle",
        from: closureDay,
        to: closureDay,
        allDay: false,
        startTime: "12:00",
        endTime: "14:00",
        weekdays: [],
        exceptions: { places: plan.closure.places, categories: [] },
      },
      { id: `indispo-${t.slug}-fermeture`, by: gerantName, at: at(-3, 9) },
      now,
    );
  }

  // The vehicle maintenance: one future driving lesson of the vehicle (not of a student with a
  // login or followed by a parent) moves to « À replanifier ».
  const protectedStudent = (id: string) => Boolean(findUserById(id)) || Boolean(t.students.get(id)?.guardian);
  const candidates = t.lessons
    .filter(
      (l) =>
        l.vehicle?.id === plan.maintenance.vehicleId &&
        isActive(l) &&
        Date.parse(l.start) > now.getTime() + 20 * HOUR_MS &&
        !protectedStudent(l.studentId),
    )
    .sort((a, b) => Number(b.instructor?.id === plan.focus) - Number(a.instructor?.id === plan.focus) || a.start.localeCompare(b.start));
  const target = candidates[0];
  if (target) {
    const day = dayKey(target.start);
    const time = (iso: string) => new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris" }).format(new Date(iso));
    seedRule(
      t,
      {
        resource: "vehicule",
        instructorId: null,
        vehicleId: plan.maintenance.vehicleId,
        office: null,
        blockAssignedVehicle: false,
        motif: plan.maintenance.motif,
        detail: plan.maintenance.detail,
        temporality: "ponctuelle",
        from: day,
        to: day,
        allDay: false,
        startTime: time(target.start),
        endTime: time(target.end),
        weekdays: [],
        exceptions: null,
      },
      { id: `indispo-${t.slug}-vehicule`, by: gerantName, at: created(-1, 16) },
      now,
    );
  }

  // The overdue instalment (« 360 € à payer »), and a driving lesson of that student this week.
  const late = t.students.get(plan.overdue.studentId);
  if (late) {
    late.installments.push({
      id: `ech-${plan.overdue.studentId}-retard`,
      label: "2ᵉ versement",
      amount: plan.overdue.amount,
      hours: plan.overdue.hours,
      dueAt: at(-plan.overdue.dueDaysAgo, 10).toISOString(),
      status: "en_retard",
    });
    const soon = t.lessons.some((l) => l.studentId === late.profile.id && isActive(l) && l.start > now.toISOString() && Date.parse(l.start) < now.getTime() + 6 * 24 * HOUR_MS);
    if (!soon) {
      const l = place(t, { studentId: late.profile.id, instructorId: plan.focus, motifs: ["conduite"], hours: 1, days: [1, 2, 6, 7] }, now);
      if (l) history(l, secretary, -4, 11);
    }
  }

  // A lesson for each new motif, mostly with the second instructor.
  const evaluation = place(t, { studentId: plan.evaluation, instructorId: plan.focus, motifs: ["evaluation"], hours: 1, days: [1, 2, 6] }, now);
  if (evaluation) history(evaluation, secretary, -2, 10);
  const pedagogique = place(t, { studentId: plan.pedagogique, instructorId: plan.focus, motifs: ["rdv_pedagogique"], hours: 0.5, days: [2, 1, 6], starts: [17.5, 11, 9.5] }, now);
  if (pedagogique) history(pedagogique, gerantName, -3, 15);
  const reglement = place(
    t,
    { studentId: plan.adminReglement, instructorId: plan.focus, motifs: ["administration"], adminTopic: "reglement", hours: 0.5, days: [1, 2, 6], starts: [11.5, 17.5, 9] },
    now,
  );
  if (reglement) history(reglement, secretary, -1, 9);
  const accueil = place(
    t,
    { studentId: plan.adminAccueil, instructorId: plan.focus, motifs: ["administration"], adminTopic: "accueil", hours: 0.5, days: [6, 7, 8], starts: [9, 11.5, 17.5] },
    now,
  );
  if (accueil) history(accueil, secretary, -1, 14);
  const exam = place(t, { studentId: plan.examen, instructorId: plan.focus, motifs: ["examen"], hours: 0.5, days: [6, 7, 2, 8], starts: [9, 9.5, 10, 15] }, now);
  if (exam) {
    exam.meetingPoint = "Centre d'examen du permis de conduire";
    history(exam, gerantName, -10, 11);
  }
  // Code alone in the classroom (« En Salle »), and one combined with driving.
  for (const [i, studentId] of plan.code.entries()) {
    const code = place(t, { studentId, instructorId: null, motifs: ["code"], hours: 1, days: [1, 2, 6], starts: [10, 15, 17] }, now);
    if (code) history(code, secretary, -2, 9 + i);
  }
  const combined = place(t, { studentId: plan.adminAccueil, instructorId: plan.focus, motifs: ["conduite", "code"], hours: 1.5, days: [7, 8, 9], starts: [8, 15, 16] }, now);
  if (combined) history(combined, secretary, -1, 15);

  // A weekly series (3 weeks) of 1 h driving lessons.
  const first = place(t, { studentId: plan.series, instructorId: plan.focus, motifs: ["conduite"], hours: 1, days: [8, 9, 10], starts: [18, 17, 9] }, now);
  if (first) {
    const seriesId = `serie-${t.slug}-demo`;
    first.seriesId = seriesId;
    history(first, secretary, -1, 10);
    const hour = new Date(first.start);
    const h = Number(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hourCycle: "h23", timeZone: "Europe/Paris" }).format(hour));
    for (const week of [1, 2]) {
      const offset = Math.round((parisDateTime(dayKey(first.start)).getTime() - parisDateTime(today).getTime()) / (24 * HOUR_MS)) + 7 * week;
      const next = place(t, { studentId: plan.series, instructorId: plan.focus, motifs: ["conduite"], hours: 1, days: [offset], starts: [h] }, now);
      if (next) {
        next.seriesId = seriesId;
        history(next, secretary, -1, 10);
      }
    }
  }

  // « Effectué · signé »: the done lessons of the second instructor over the last three days.
  for (const l of t.lessons) {
    if (l.instructor?.id !== plan.focus || l.status !== "effectue" || protectedStudent(l.studentId)) continue;
    if (Date.parse(l.end) < now.getTime() - 3 * 24 * HOUR_MS) continue;
    l.presence = { kind: "signee", declaredBy: secretary, declaredAt: new Date(Math.min(Date.parse(l.end) + 15 * 60_000, now.getTime())).toISOString() };
  }
  // « Absent »: yesterday or the day before, debited.
  const absent = place(t, { studentId: plan.absent, instructorId: plan.focus, motifs: ["conduite"], hours: 1, days: [-1, -2, -3], past: true }, now);
  if (absent) {
    absent.status = "annule";
    absent.noShow = true;
    absent.chargedHours = absent.durationHours;
    absent.history = [{ at: absent.end, by: secretary, action: "absence", detail: "Élève absent : 1 h débitée." }];
  }
  // Started today and not declared yet (« Confirmer la séance signée » / « Marquer absent »).
  const started = place(t, { studentId: plan.started, instructorId: plan.focus, motifs: ["conduite"], hours: 1.5, days: [0], starts: [8, 8.5, 9, 9.5, 10, 10.5, 11, 14, 14.5, 15, 15.5, 16, 16.5, 17, 17.5, 18, 18.5], started: true }, now);
  if (started) history(started, secretary, -5, 16);

  // A forced overlap (« Conflit »): an appointment on top of another one of the second instructor.
  const host = t.lessons
    .filter((l) => l.instructor?.id === plan.focus && isActive(l) && l.status !== "a_confirmer" && Date.parse(l.start) > now.getTime() + 24 * HOUR_MS && l.durationHours >= 1.5)
    .sort((a, b) => a.start.localeCompare(b.start))[0];
  const guest = t.students.get(plan.conflict);
  if (host && guest && host.studentId !== guest.profile.id) {
    const start = Date.parse(host.start) + 30 * 60_000;
    const vehicle = freeVehicle(t, gearboxOf(guest.profile), start, start + HOUR_MS);
    const forced = newLesson(t, {
      studentId: guest.profile.id,
      type: "conduite",
      status: "confirme",
      start: new Date(start),
      hours: 1,
      instructor: host.instructor,
      vehicle,
    });
    forced.motifs = ["conduite"];
    forced.office = guest.profile.office;
    forced.licence = licenceCategoryOf(guest.profile);
    forced.createdBy = secretary;
    forced.reservedBy = agencyReservation(t, secretary);
    forced.history = [
      {
        at: created(-1, 18).toISOString(),
        by: secretary,
        action: "creation",
        detail: "Rendez-vous créé depuis la tablette du moniteur (synchronisation), en conflit avec un autre rendez-vous.",
      },
    ];
    t.lessons.push(forced);
  }

  // RdvPermis (P8): the « Examen » RDV of one validated slot of the school's department, booked here
  // with the rest of the demo (not on the module's first read) so every space sees the same planning.
  seedRdvPermisExams(
    t,
    { by: secretary, at: created(-2, 11), allowed: (id) => !protectedStudent(id) && !INSTRUCTOR_FIXTURE_STUDENTS.has(id) },
    now,
  );
}
