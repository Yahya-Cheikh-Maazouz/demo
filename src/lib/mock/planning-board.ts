// The staff planning board (gérant / assistante, spec of 2 Dec 2026) in the mock of the backend:
// what the agenda needs for a period (lessons with their student summary, unavailabilities,
// indicators K01–K02, alerts K03, places, rules) and the students of the booking form with their
// balance pill (R02). Pages go through src/lib/api/*, never this file.
//
// Import cycle: store.ts imports unavailability.ts, which imports store.ts; this file imports
// both. Besides the API layer, only dashboard.ts (the staff dashboard) imports it, for occupancyOf.

import { dayKey, formatCurrency, formatDate, formatTime } from "@/lib/format";
import { addDays, mondayOf, parisDateTime, weekdayOf } from "@/lib/paris-time";
import { DRAFT_DURATIONS, instructorLabel, motifsOf, PLANNING_ALERT_LABELS, shownStatus } from "@/lib/planning-motifs";
import type {
  Lesson,
  Planning,
  PlanningAlert,
  PlanningAlertKind,
  PlanningIndicators,
  PlanningInstructor,
  PlanningLesson,
  PlanningPlace,
  PlanningSettings,
  PlanningStudent,
  PlanningVehicle,
  StudentSummary,
  UnavailabilityResource,
} from "@/lib/types";
import { planningCodeSessions } from "./code-sessions";
import { fileReferenceOf } from "./contracts";
import { examResultOfLesson } from "./exam-results";
import {
  amountDueOf,
  balancePillOf,
  computeBalance,
  creditLabelOf,
  fullName,
  isActive,
  isDriving,
  licenceCategoryOf,
  maxDrivingHoursPerDay,
  officeMeetingPoint,
  OPENING,
  overlaps,
  tenantState,
  vehicleCategoryOf,
  type StudentRecord,
  type TenantState,
} from "./store";
import { readRemcGrid } from "./student-space";
import {
  instructorRuleLeaves,
  impactedOf,
  impactedView,
  motifText,
  readUnavailabilityRules,
  ruleHitsLesson,
  rulesOf,
  ruleSegments,
  unavailabilitiesInRange,
  unsharedAssignedVehicleId,
} from "./unavailability";

const MINUTE_MS = 60_000;
/** Longest period a read returns (a month view spans at most 6 weeks). */
const MAX_RANGE_DAYS = 62;

// ---------------------------------------------------------------------------
// Resources and places

export function planningInstructors(t: TenantState): PlanningInstructor[] {
  return t.staff.instructors.map((i) => ({ ...i, categories: i.categories ?? ["B", "B78"], vehicleId: i.vehicleId ?? null, tags: i.tags ?? [] }));
}

export function planningVehicles(t: TenantState): PlanningVehicle[] {
  return t.staff.vehicles.map((v) => {
    const assigned = t.staff.instructors.find((i) => i.vehicleId === v.id) ?? null;
    return {
      ...v,
      category: vehicleCategoryOf(v),
      assignedInstructorId: assigned?.id ?? null,
      shared: !(assigned && unsharedAssignedVehicleId(t, assigned.id) === v.id),
    };
  });
}

/** Each office's agency (the default, not deletable), then the school's saved meeting places. */
export function planningPlaces(t: TenantState): PlanningPlace[] {
  return [
    ...t.settings.offices.map((office) => ({
      id: `agence:${office}`,
      label: officeMeetingPoint(t, office),
      kind: "agence" as const,
      office,
      address: null,
    })),
    ...(t.settings.meetingPlaces ?? []).map((p) => ({ id: p.id, label: p.label, kind: "lieu" as const, office: p.office, address: p.address })),
  ];
}

/** Réglages → Lieux de rendez-vous: the agency of each office (the default place, not deletable). */
export function readAgencyPlaces(tenantSlug: string, now: Date): PlanningPlace[] {
  return planningPlaces(tenantState(tenantSlug, now)).filter((p) => p.kind === "agence");
}

export function planningSettings(t: TenantState): PlanningSettings {
  const minutes = (range: { from: number; to: number }) => ({ from: range.from * 60, to: range.to * 60 });
  const categories = new Set<string>(["B", "B78"]);
  for (const i of t.staff.instructors) for (const c of i.categories ?? []) categories.add(c);
  for (const v of t.staff.vehicles) categories.add(vehicleCategoryOf(v));
  return {
    dayStartMinutes: OPENING.weekday.from * 60,
    dayEndMinutes: OPENING.weekday.to * 60,
    opening: [null, ...Array.from({ length: 5 }, () => minutes(OPENING.weekday)), minutes(OPENING.saturday)],
    maxDrivingHoursPerDay: maxDrivingHoursPerDay(t),
    durations: [...DRAFT_DURATIONS],
    stepMinutes: 15,
    seriesWeeks: { min: 1, max: 12 },
    licenceCategories: [...categories].sort((a, b) => a.localeCompare(b, "fr")),
  };
}

// ---------------------------------------------------------------------------
// Students

/** REMC sub-competencies acquired (level 3) out of the student's grid; null when nothing is assessed yet. */
function progressOf(t: TenantState, s: StudentRecord, now: Date): StudentSummary["progress"] {
  const skills = readRemcGrid(t, s, now).competences.flatMap((c) => c.skills);
  if (skills.length === 0 || skills.every((k) => k.level === 0)) return null;
  return { acquired: skills.filter((k) => k.level === 3).length, total: skills.length };
}

export function studentSummaryOf(t: TenantState, studentId: string, now: Date): StudentSummary {
  const s = t.students.get(studentId)!;
  const p = s.profile;
  const balance = computeBalance(t, studentId, now);
  return {
    id: p.id,
    firstName: p.firstName,
    lastName: p.lastName,
    phone: p.phone,
    neph: p.neph,
    balanceState: balance.state,
    afterReservationsHours: balance.afterReservationsHours,
    office: p.office,
    balance: balancePillOf(t, s, now, balance),
    creditLabel: creditLabelOf(s, balance),
    progress: progressOf(t, s, now),
    amountDue: amountDueOf(s, now).amount,
  };
}

/** An instalment is past due or the booked hours are not covered: a driving motif needs the exception. */
export function financialAlertOf(t: TenantState, s: StudentRecord, now: Date): boolean {
  return amountDueOf(s, now).amount > 0 || computeBalance(t, s.profile.id, now).afterReservationsHours < 0;
}

/** Active students of the booking form, sorted by « Nom Prénom ». */
export function readPlanningStudents(tenantSlug: string, now: Date): PlanningStudent[] {
  const t = tenantState(tenantSlug, now);
  return [...t.students.values()]
    .filter((s) => !s.profile.archived)
    .map((s) => {
      const p = s.profile;
      const balance = computeBalance(t, p.id, now);
      const fileReference = fileReferenceOf(t, p.id);
      const birthYear = p.birthDate ? Number(p.birthDate.slice(0, 4)) : null;
      const born = p.gender === "Femme" ? "née" : "né";
      const due = amountDueOf(s, now).amount;
      return {
        id: p.id,
        firstName: p.firstName,
        lastName: p.lastName,
        name: `${p.lastName} ${p.firstName}`,
        disambiguation: [`Dossier ${fileReference}`, birthYear ? `${born} en ${birthYear}` : null, p.office].filter(Boolean).join(" · "),
        fileReference,
        birthYear,
        office: p.office,
        referentInstructorId: p.referentInstructor?.id ?? null,
        gearbox: p.gearbox,
        licence: licenceCategoryOf(p),
        training: p.training,
        balance: balancePillOf(t, s, now, balance),
        financialAlert: due > 0 || balance.afterReservationsHours < 0,
        amountDue: due,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name, "fr"));
}

// ---------------------------------------------------------------------------
// Indicators (K01–K02)

type Interval = [number, number];

function merge(intervals: Interval[]): Interval[] {
  const sorted = intervals.filter(([a, b]) => b > a).sort((x, y) => x[0] - y[0]);
  const out: Interval[] = [];
  for (const [a, b] of sorted) {
    const last = out.at(-1);
    if (last && a <= last[1]) last[1] = Math.max(last[1], b);
    else out.push([a, b]);
  }
  return out;
}

function subtract(base: Interval[], cuts: Interval[]): Interval[] {
  let result = base;
  for (const [ca, cb] of merge(cuts)) {
    result = result.flatMap(([a, b]): Interval[] => {
      if (cb <= a || ca >= b) return [[a, b]];
      const parts: Interval[] = [];
      if (ca > a) parts.push([a, ca]);
      if (cb < b) parts.push([cb, b]);
      return parts;
    });
  }
  return result;
}

function intersectLength(a: Interval[], b: Interval[]): number {
  let total = 0;
  for (const [a1, a2] of a) for (const [b1, b2] of b) total += Math.max(0, Math.min(a2, b2) - Math.max(a1, b1));
  return total;
}

const length = (intervals: Interval[]) => intervals.reduce((sum, [a, b]) => sum + (b - a), 0);

/** Opening hours of [from, to) minus the instructor's unavailabilities (conditional rules do not reduce it). */
function availableIntervals(t: TenantState, instructorId: string, from: number, to: number): Interval[] {
  const open: Interval[] = [];
  for (let day = dayKey(new Date(from).toISOString()); parisDateTime(day).getTime() < to; day = addDays(day, 1)) {
    const weekday = weekdayOf(day);
    if (weekday === 0) continue;
    const hours = weekday === 6 ? OPENING.saturday : OPENING.weekday;
    open.push([Math.max(from, parisDateTime(day, hours.from).getTime()), Math.min(to, parisDateTime(day, hours.to).getTime())]);
  }
  const singleOffice = t.settings.offices.length === 1 ? t.settings.offices[0] : null;
  const cuts = unavailabilitiesInRange(t, from, to)
    .filter((u) => !u.conditional && (u.instructorId === instructorId || (singleOffice !== null && u.office === singleOffice)))
    .map((u): Interval => [Date.parse(u.start), Date.parse(u.end)]);
  return subtract(merge(open), cuts);
}

/** Lessons and code sessions that occupy the instructor (confirmed, waiting for payment, done). */
function busyIntervals(t: TenantState, instructorId: string, from: number, to: number, now: Date): Interval[] {
  const lessons = t.lessons
    .filter(
      (l) =>
        l.instructor?.id === instructorId &&
        (l.status === "confirme" || l.status === "attente_paiement" || l.status === "effectue") &&
        overlaps(l, from, to),
    )
    .map((l): Interval => [Date.parse(l.start), Date.parse(l.end)]);
  const sessions = planningCodeSessions(t, now, from, to)
    .filter((c) => c.instructorId === instructorId)
    .map((c): Interval => [Date.parse(c.start), Date.parse(c.end)]);
  return merge([...lessons, ...sessions].map(([a, b]): Interval => [Math.max(a, from), Math.min(b, to)]));
}

const plannedStatus = (l: Lesson) => l.status === "confirme" || l.status === "attente_paiement" || l.status === "effectue";
const inRange = (l: Lesson, from: number, to: number) => {
  const start = Date.parse(l.start);
  return start >= from && start < to;
};

/** One instructor over [from, to): available time (opening − unavailabilities) and the part of it occupied, in ms. */
function instructorOccupancy(t: TenantState, instructorId: string, from: number, to: number, now: Date): { available: number; busy: number } {
  const available = availableIntervals(t, instructorId, from, to);
  return { available: length(available), busy: intersectLength(busyIntervals(t, instructorId, from, to, now), available) };
}

/** Whole % occupied (capped at 100), null when nothing is available. */
const occupancyPercent = (busy: number, available: number) => (available > 0 ? Math.min(100, Math.round((busy / available) * 100)) : null);

const toHours = (ms: number) => Math.round((ms / (60 * MINUTE_MS)) * 100) / 100;

/**
 * Occupancy of the whole agency over [fromIso, toIso) (K01, « Remplissage du planning » of the
 * dashboard, D19), the same figure as the board's indicator: for every instructor, the opening hours
 * minus their unavailabilities (conditional rules do not reduce it), and the part of that time taken
 * by lessons (confirmed, waiting for payment, done) and code sessions. Hours rounded to 0.01 h;
 * `freeHours` = available − booked; `percent` null when nothing is available (no instructor, closed).
 */
export function occupancyOf(
  t: TenantState,
  fromIso: string,
  toIso: string,
  now: Date,
): { availableHours: number; bookedHours: number; freeHours: number; percent: number | null } {
  const from = Date.parse(fromIso);
  const to = Date.parse(toIso);
  let available = 0;
  let busy = 0;
  if (!Number.isNaN(from) && !Number.isNaN(to) && to > from) {
    for (const i of t.staff.instructors) {
      const one = instructorOccupancy(t, i.id, from, to, now);
      available += one.available;
      busy += one.busy;
    }
  }
  return { availableHours: toHours(available), bookedHours: toHours(busy), freeHours: toHours(available - busy), percent: occupancyPercent(busy, available) };
}

function indicatorsOf(t: TenantState, from: number, to: number, instructorId: string | null, alerts: number, now: Date): PlanningIndicators {
  const agency = occupancyOf(t, new Date(from).toISOString(), new Date(to).toISOString(), now);
  const planned = t.lessons.filter((l) => l.instructor !== null && plannedStatus(l) && inRange(l, from, to));
  const instructor = instructorId ? t.staff.instructors.find((i) => i.id === instructorId) : undefined;
  const one = instructor ? instructorOccupancy(t, instructor.id, from, to, now) : null;
  return {
    occupancy: { agency: agency.percent, instructor: one ? occupancyPercent(one.busy, one.available) : null },
    plannedHours: {
      agency: planned.reduce((sum, l) => sum + l.durationHours, 0),
      instructor: instructor ? planned.filter((l) => l.instructor?.id === instructor.id).reduce((sum, l) => sum + l.durationHours, 0) : null,
    },
    exams: t.lessons.filter((l) => motifsOf(l).includes("examen") && (isActive(l) || l.status === "effectue") && inRange(l, from, to)).length,
    alerts,
    instructorShortName: instructor ? `${instructor.firstName} ${instructor.lastName.charAt(0)}.` : null,
  };
}

// ---------------------------------------------------------------------------
// Alerts (K03): the whole agency, whatever the instructor filter

/** Badge and alert of a lesson hit by an unavailability left « à traiter plus tard ». */
const conflictLabel = (resource?: UnavailabilityResource) => (resource === "vehicule" ? "Véhicule indisponible" : "Moniteur indisponible");

function alertsOf(t: TenantState, from: number, to: number, now: Date): PlanningAlert[] {
  const nowIso = now.toISOString();
  const alerts = new Map<string, PlanningAlert>();
  const studentName = (id: string) => {
    const p = t.students.get(id)?.profile;
    return p ? fullName(p) : "Élève";
  };
  const add = (kind: PlanningAlertKind, l: Lesson, detail: string, ruleId?: string) => {
    const id = `${kind}:${l.id}${ruleId ? `:${ruleId}` : ""}`;
    if (alerts.has(id)) return;
    alerts.set(id, {
      id,
      kind,
      label: ruleId ? conflictLabel(rulesOf(t).find((r) => r.id === ruleId)?.resource) : PLANNING_ALERT_LABELS[kind],
      unavailabilityRuleId: ruleId,
      lessonId: l.id,
      studentId: l.studentId,
      studentName: studentName(l.studentId),
      start: l.start,
      end: l.end,
      instructorId: l.instructor?.id ?? null,
      instructorLabel: instructorLabel(l),
      detail,
    });
  };
  const range = (l: { start: string; end: string }) => `${formatTime(l.start)} – ${formatTime(l.end)}`;
  const inPeriod = t.lessons.filter((l) => overlaps(l, from, to));

  // « Conflit »: two active lessons on one resource (the later one carries it), or a lesson over an unavailability.
  const active = t.lessons.filter((l) => isActive(l)).sort((a, b) => a.start.localeCompare(b.start) || a.id.localeCompare(b.id));
  for (const l of inPeriod.filter(isActive)) {
    const start = Date.parse(l.start);
    const end = Date.parse(l.end);
    for (const other of active) {
      if (other.id === l.id || !overlaps(other, start, end)) continue;
      const earlier = other.start < l.start || (other.start === l.start && other.id < l.id);
      if (!earlier) continue;
      if (l.instructor && other.instructor?.id === l.instructor.id) {
        add("conflit", l, `Même moniteur que le RDV de ${studentName(other.studentId)} (${range(other)})`);
      } else if (l.vehicle && other.vehicle?.id === l.vehicle.id) {
        add("conflit", l, `Même véhicule (${l.vehicle.label}) que le RDV de ${studentName(other.studentId)} (${range(other)})`);
      } else if (other.studentId === l.studentId) {
        add("conflit", l, `L'élève a déjà un RDV de ${range(other)}`);
      }
    }
    for (const rule of rulesOf(t)) {
      if (!rule.active || !ruleHitsLesson(t, rule, l)) continue;
      const segment = ruleSegments(rule, start, end)[0];
      const when = segment ? ` (${range({ start: new Date(segment.start).toISOString(), end: new Date(segment.end).toISOString() })})` : "";
      add("conflit", l, `Sur une indisponibilité « ${motifText(rule)} »${when}`,
        l.start >= nowIso && rule.resource !== "agence" ? rule.id : undefined);
    }
    if (l.instructor) {
      const instructorId = l.instructor.id;
      const leave = t.leaves.find((x) => x.instructorId === instructorId && overlaps(x, start, end));
      if (leave) add("conflit", l, `Pendant un congé du moniteur (${leave.reason})`);
    }
  }

  // « À replanifier »: displaced by a rule.
  for (const l of inPeriod.filter((x) => x.status === "a_replanifier")) {
    add("a_replanifier", l, l.replan ? `Indisponibilité : ${l.replan.reason}` : "À replanifier");
  }

  // « Échéance en retard » and « Solde faible »: one alert per upcoming driving lesson of a student
  // concerned (each occurrence of a series has its own, video §2.2). It depends on the lesson and
  // the student only, never on the period displayed: a card reads the same in day, week and month.
  const upcoming = inPeriod.filter((l) => isActive(l) && l.start > nowIso && isDriving(l));
  const financial = new Map<string, { echeance: string | null; soldeFaible: string | null }>();
  const financialOf = (studentId: string) => {
    let f = financial.get(studentId);
    if (!f) {
      const s = t.students.get(studentId);
      if (s) {
        const due = amountDueOf(s, now);
        const balance = computeBalance(t, studentId, now);
        f = {
          echeance: due.amount > 0 ? `${formatCurrency(due.amount, { round: true })} à payer${due.oldestDueAt ? ` (échéance du ${formatDate(due.oldestDueAt)})` : ""}` : null,
          soldeFaible: balance.afterReservationsHours <= balance.lowThresholdHours ? creditLabelOf(s, balance) : null,
        };
      } else {
        f = { echeance: null, soldeFaible: null };
      }
      financial.set(studentId, f);
    }
    return f;
  };
  for (const l of upcoming) {
    const f = financialOf(l.studentId);
    if (f.echeance) add("echeance", l, f.echeance);
    if (f.soldeFaible) add("solde_faible", l, f.soldeFaible);
  }

  // « Demande à confirmer »: student requests waiting.
  for (const l of inPeriod.filter((x) => x.status === "a_confirmer" && x.start > nowIso)) {
    add("demande", l, "Demande de l'élève à confirmer ou refuser");
  }

  const order: PlanningAlertKind[] = ["conflit", "a_replanifier", "echeance", "solde_faible", "demande"];
  return [...alerts.values()].sort((a, b) => a.start.localeCompare(b.start) || order.indexOf(a.kind) - order.indexOf(b.kind));
}

// ---------------------------------------------------------------------------
// The board

/** [from, to) checked: an invalid range reads the current week, a too long one is cut. */
function clampRange(fromIso: string, toIso: string, now: Date): { from: number; to: number } {
  let from = Date.parse(fromIso);
  let to = Date.parse(toIso);
  if (Number.isNaN(from) || Number.isNaN(to) || to <= from) {
    const monday = mondayOf(dayKey(now.toISOString()));
    from = parisDateTime(monday).getTime();
    to = parisDateTime(addDays(monday, 7)).getTime();
  }
  const max = from + MAX_RANGE_DAYS * 24 * 60 * MINUTE_MS;
  return { from, to: Math.min(to, max) };
}

export function readPlanningBoard(
  tenantSlug: string,
  now: Date,
  fromIso: string,
  toIso: string,
  options: { instructorId: string | null } = { instructorId: null },
): Planning {
  const t = tenantState(tenantSlug, now);
  const { from, to } = clampRange(fromIso, toIso, now);
  const instructorId = t.staff.instructors.some((i) => i.id === options.instructorId) ? options.instructorId : null;

  const alerts = alertsOf(t, from, to, now);
  const kindsByLesson = new Map<string, PlanningAlertKind[]>();
  for (const a of alerts) kindsByLesson.set(a.lessonId, [...(kindsByLesson.get(a.lessonId) ?? []), a.kind]);
  const summaries = new Map<string, StudentSummary>();
  const summary = (studentId: string) => {
    let s = summaries.get(studentId);
    if (!s) {
      s = studentSummaryOf(t, studentId, now);
      summaries.set(studentId, s);
    }
    return s;
  };
  const unavailabilityConflicts = rulesOf(t)
    .filter((r) => r.active && r.resource !== "agence")
    .map((r) => ({ ruleId: r.id, label: conflictLabel(r.resource), lessons: impactedOf(t, r, now).map((l) => impactedView(t, l)) }))
    .filter((group) => group.lessons.length > 0);
  const view = (l: Lesson): PlanningLesson => ({
    ...structuredClone(l),
    displayStatus: shownStatus(l, now),
    student: summary(l.studentId),
    unavailableRuleIds: unavailabilityConflicts.filter((g) => g.lessons.some((x) => x.lessonId === l.id)).map((g) => g.ruleId),
    unavailableLabel: unavailabilityConflicts.find((g) => g.lessons.some((x) => x.lessonId === l.id))?.label,
    alerts: kindsByLesson.get(l.id) ?? [],
    // « Résultat de l'examen » of the sheet (D16): exam-motif lessons only.
    ...(motifsOf(l).includes("examen") ? { examResult: examResultOfLesson(t, l.id) } : {}),
  });

  const lessons = t.lessons
    // An excused absence is not billed: it leaves the planning (client's review §10) and stays in the student file.
    .filter((l) => overlaps(l, from, to) && t.students.has(l.studentId) && !l.excused)
    .sort((a, b) => a.start.localeCompare(b.start) || a.id.localeCompare(b.id))
    .map(view);
  const toReplan = t.lessons
    .filter((l) => l.status === "a_replanifier" && t.students.has(l.studentId))
    .sort((a, b) => a.start.localeCompare(b.start))
    .map(view);
  const leaves = [
    ...t.leaves.filter((l) => overlaps(l, from, to)),
    ...t.staff.instructors.flatMap((i) => instructorRuleLeaves(t, i.id, from, to)),
  ].sort((a, b) => a.start.localeCompare(b.start));

  return {
    now: now.toISOString(),
    from: new Date(from).toISOString(),
    to: new Date(to).toISOString(),
    instructorId,
    instructors: planningInstructors(t),
    vehicles: planningVehicles(t),
    lessons,
    toReplan,
    leaves,
    codeSessions: planningCodeSessions(t, now, from, to),
    unavailabilities: unavailabilitiesInRange(t, from, to),
    unavailabilityRules: readUnavailabilityRules(tenantSlug, now),
    unavailabilityConflicts,
    indicators: indicatorsOf(t, from, to, instructorId, alerts.length, now),
    alerts,
    places: planningPlaces(t),
    offices: [...t.settings.offices],
    settings: planningSettings(t),
  };
}
