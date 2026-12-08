// Unavailability rules of the resources (« + Indisponibilité », planning spec of 2 Dec 2026, I01–I04),
// in the mock of the backend. Pages go through src/lib/api/*, never this file.
//
// - A rule blocks an instructor, a vehicle, both, or an office (agence) over a day, a continuous
//   period or a weekly repetition. Its occurrences are cut per Paris day for the grid.
// - The instructors' own leaves (Leave, declared from the instructor space or by the Bureau) stay
//   in TenantState.leaves: they block like a rule and show in the planning with `ruleId: null`.
//   The instructor space sees the instructors' rules as leaves (instructorRuleLeaves).
// - Saving a rule moves the future active lessons it hits to « À replanifier » (after the staff
//   confirmed the list); done and cancelled lessons are never touched. Deactivating or deleting a
//   rule frees the capacity; lessons already « À replanifier » stay so until the staff decides.
//
// Import cycle: store.ts imports this file and this file imports store.ts; nothing runs at module
// load, which ES modules allow.

import { dayKey, formatDateLong, formatTime } from "@/lib/format";
import { addDays, parisDateTime, weekdayOf } from "@/lib/paris-time";
import { instructorLabel, UNAVAILABILITY_MOTIF_LABELS, UNAVAILABILITY_MOTIFS, UNAVAILABILITY_RESOURCE_LABELS } from "@/lib/planning-motifs";
import type {
  ActionResult,
  ImpactedLesson,
  Leave,
  Lesson,
  PlanningIssue,
  PlanningResult,
  PlanningUnavailability,
  UnavailabilityPreview,
  UnavailabilityResource,
  UnavailabilityRule,
  UnavailabilityRuleInput,
  UnavailabilityTemporality,
  User,
} from "@/lib/types";
import { fullName, licenceCategoryOf, logAudit, nextId, tenantState, type TenantState } from "./store";
import { notifyStudent } from "./student-space";

const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^(([01]\d|2[0-3]):[0-5]\d|24:00)$/;
const RESOURCES: UnavailabilityResource[] = ["moniteur", "vehicule", "moniteur_vehicule", "agence"];
const TEMPORALITIES: UnavailabilityTemporality[] = ["ponctuelle", "periode", "hebdomadaire"];
const DETAIL_MAX = 200;
const MAX_SPAN_DAYS = 366;

/** Rules of the school (the state of a school seeded before this module gets an empty list). */
export function rulesOf(t: TenantState): UnavailabilityRule[] {
  return (t.unavailabilityRules ??= []);
}

const isRealDay = (value: unknown): value is string => typeof value === "string" && DAY_KEY.test(value) && addDays(value, 0) === value;

/** "HH:MM" → minutes after midnight ("24:00" → 1440). */
function minutesOf(time: string): number {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
}

const at = (day: string, minutes: number) =>
  minutes >= 1440 ? parisDateTime(addDays(day, 1)).getTime() : parisDateTime(day, Math.floor(minutes / 60), minutes % 60).getTime();

/** Paris weekday 1 = Monday … 7 = Sunday. */
const isoWeekday = (day: string) => weekdayOf(day) || 7;

type Segment = { day: string; start: number; end: number; allDay: boolean };

/**
 * Occurrences of a rule overlapping [fromMs, toMs), one segment per Paris day (a continuous period
 * is cut at midnight). Inactive rules have occurrences too: the caller filters on `active`.
 */
export function ruleSegments(rule: UnavailabilityRule, fromMs: number, toMs: number): Segment[] {
  if (toMs <= fromMs) return [];
  const firstDay = dayKey(new Date(fromMs).toISOString());
  const lastDay = dayKey(new Date(toMs - 1).toISOString());
  const startMin = rule.allDay ? 0 : minutesOf(rule.startTime);
  const endMin = rule.allDay ? 1440 : minutesOf(rule.endTime);
  const segments: Segment[] = [];
  const push = (day: string, start: number, end: number) => {
    if (end <= start || end <= fromMs || start >= toMs) return;
    const dayStart = parisDateTime(day).getTime();
    const dayEnd = parisDateTime(addDays(day, 1)).getTime();
    segments.push({ day, start, end, allDay: start <= dayStart && end >= dayEnd });
  };

  if (rule.temporality === "periode") {
    const last = rule.to ?? rule.from;
    const periodStart = at(rule.from, startMin);
    const periodEnd = at(last, endMin);
    const from = rule.from > firstDay ? rule.from : firstDay;
    const to = last < lastDay ? last : lastDay;
    for (let day = from; day <= to; day = addDays(day, 1)) {
      const dayStart = parisDateTime(day).getTime();
      const dayEnd = parisDateTime(addDays(day, 1)).getTime();
      push(day, Math.max(periodStart, dayStart), Math.min(periodEnd, dayEnd));
    }
    return segments;
  }
  if (rule.temporality === "ponctuelle") {
    push(rule.from, at(rule.from, startMin), at(rule.from, endMin));
    return segments;
  }
  const from = rule.from > firstDay ? rule.from : firstDay;
  const to = rule.to !== null && rule.to < lastDay ? rule.to : lastDay;
  for (let day = from; day <= to; day = addDays(day, 1)) {
    if (rule.weekdays.includes(isoWeekday(day))) push(day, at(day, startMin), at(day, endMin));
  }
  return segments;
}

/** The véhicule attitré of an instructor, when no other instructor has it (« non partagé »). */
export function unsharedAssignedVehicleId(t: TenantState, instructorId: string): string | null {
  const instructor = t.staff.instructors.find((i) => i.id === instructorId);
  const vehicleId = instructor?.vehicleId ?? null;
  if (!vehicleId) return null;
  return t.staff.instructors.some((i) => i.id !== instructorId && i.vehicleId === vehicleId) ? null : vehicleId;
}

/** Instructor and vehicle a rule blocks (an instructor rule may block the unshared véhicule attitré too). */
function ruleTargets(t: TenantState, rule: UnavailabilityRule): { instructorId: string | null; vehicleId: string | null; office: string | null } {
  switch (rule.resource) {
    case "moniteur":
      return {
        instructorId: rule.instructorId,
        vehicleId: rule.blockAssignedVehicle && rule.instructorId ? unsharedAssignedVehicleId(t, rule.instructorId) : null,
        office: null,
      };
    case "vehicule":
      return { instructorId: null, vehicleId: rule.vehicleId, office: null };
    case "moniteur_vehicule":
      return { instructorId: rule.instructorId, vehicleId: rule.vehicleId, office: null };
    case "agence":
      return { instructorId: null, vehicleId: null, office: rule.office };
  }
}

export function motifText(rule: Pick<UnavailabilityRule, "motif" | "detail">): string {
  const label = UNAVAILABILITY_MOTIF_LABELS[rule.motif];
  return rule.detail ? `${label} : ${rule.detail}` : label;
}

/** What a booking brings to the rules: its resources and the attributes the exceptions test. */
export type RuleCandidate = {
  start: number;
  end: number;
  instructorId: string | null;
  vehicleId: string | null;
  office: string | null;
  meetingPoint: string | null;
  licence: string | null;
};

/** The booking matches an exception of the rule (« Lieu autorisé », « Permis autorisé »): the rule does not apply. */
function excepted(rule: UnavailabilityRule, c: RuleCandidate): boolean {
  const e = rule.exceptions;
  if (!e) return false;
  if (c.meetingPoint && e.places.includes(c.meetingPoint)) return true;
  if (c.office && e.places.includes(c.office)) return true;
  return Boolean(c.licence && e.categories.includes(c.licence));
}

/** « de 14:00 à 17:00 », « toute la journée », « à partir de 14:00 », « jusqu'à 12:00 ». */
function rangeText(start: number, end: number, day: string): string {
  const dayStart = parisDateTime(day).getTime();
  const dayEnd = parisDateTime(addDays(day, 1)).getTime();
  const from = new Date(start).toISOString();
  const to = new Date(end).toISOString();
  if (start <= dayStart && end >= dayEnd) return "toute la journée";
  if (end >= dayEnd) return `à partir de ${formatTime(from)}`;
  if (start <= dayStart) return `jusqu'à ${formatTime(to)}`;
  return `de ${formatTime(from)} à ${formatTime(to)}`;
}

function vehicleName(t: TenantState, vehicleId: string): string {
  const v = t.staff.vehicles.find((x) => x.id === vehicleId);
  return v ? `Le véhicule ${v.label}` : "Le véhicule";
}

function instructorName(t: TenantState, instructorId: string): string {
  const i = t.staff.instructors.find((x) => x.id === instructorId);
  return i ? fullName(i) : "Le moniteur";
}

/** The Paris-day segment of [start, end) that overlaps the booking, for the message. */
function clipToBooking(start: number, end: number, c: RuleCandidate): { start: number; end: number; day: string } {
  const day = dayKey(new Date(Math.max(start, c.start)).toISOString());
  const dayStart = parisDateTime(day).getTime();
  const dayEnd = parisDateTime(addDays(day, 1)).getTime();
  return { start: Math.max(start, dayStart), end: Math.min(end, dayEnd), day };
}

/**
 * Blocking findings of the unavailabilities for a booking: the instructors' leaves and the active
 * rules on its instructor, its vehicle or its office, unless an exception of the rule matches.
 * « Karim Benali est indisponible (Congés, RTT ou repos) toute la journée. »
 */
export function unavailabilityIssues(t: TenantState, c: RuleCandidate): PlanningIssue[] {
  const issues: PlanningIssue[] = [];
  const seen = new Set<string>();
  const add = (issue: PlanningIssue) => {
    if (seen.has(issue.message)) return;
    seen.add(issue.message);
    issues.push(issue);
  };

  if (c.instructorId) {
    for (const leave of t.leaves) {
      if (leave.instructorId !== c.instructorId || Date.parse(leave.start) >= c.end || Date.parse(leave.end) <= c.start) continue;
      const clip = clipToBooking(Date.parse(leave.start), Date.parse(leave.end), c);
      add({
        kind: "indisponibilite",
        blocking: true,
        message: `${instructorName(t, c.instructorId)} est indisponible (${leave.reason}) ${rangeText(clip.start, clip.end, clip.day)}.`,
        resource: { kind: "moniteur", id: c.instructorId },
        resolution: "moniteur",
      });
    }
  }

  for (const rule of rulesOf(t)) {
    if (!rule.active) continue;
    const targets = ruleTargets(t, rule);
    const onInstructor = c.instructorId !== null && targets.instructorId === c.instructorId;
    const onVehicle = c.vehicleId !== null && targets.vehicleId === c.vehicleId;
    const onOffice = c.office !== null && targets.office === c.office;
    if (!onInstructor && !onVehicle && !onOffice) continue;
    const segment = ruleSegments(rule, c.start, c.end)[0];
    if (!segment || excepted(rule, c)) continue;
    const clip = clipToBooking(segment.start, segment.end, c);
    const when = rangeText(clip.start, clip.end, clip.day);
    const motif = motifText(rule);
    if (onInstructor && c.instructorId) {
      add({
        kind: "indisponibilite",
        blocking: true,
        message: `${instructorName(t, c.instructorId)} est indisponible (${motif}) ${when}.`,
        resource: { kind: "moniteur", id: c.instructorId },
        resolution: "moniteur",
      });
    }
    if (onVehicle && c.vehicleId) {
      add({
        kind: "indisponibilite",
        blocking: true,
        message: `${vehicleName(t, c.vehicleId)} est indisponible (${motif}) ${when}.`,
        resource: { kind: "vehicule", id: c.vehicleId },
        resolution: "vehicule",
      });
    }
    if (onOffice && c.office) {
      add({
        kind: "indisponibilite",
        blocking: true,
        message: `L'agence ${c.office} est indisponible (${motif}) ${when}.`,
        resource: { kind: "agence", id: c.office },
        resolution: "horaire",
      });
    }
  }
  return issues;
}

/** The instructor is on leave or blocked by an active rule (exceptions ignored): seeds and the instructor space. */
export function instructorUnavailable(t: TenantState, instructorId: string, start: number, end: number): boolean {
  if (t.leaves.some((l) => l.instructorId === instructorId && Date.parse(l.start) < end && Date.parse(l.end) > start)) return true;
  return rulesOf(t).some((r) => r.active && ruleTargets(t, r).instructorId === instructorId && ruleSegments(r, start, end).length > 0);
}

/** The vehicle is blocked by an active rule (exceptions ignored). */
export function vehicleUnavailable(t: TenantState, vehicleId: string, start: number, end: number): boolean {
  return rulesOf(t).some((r) => r.active && ruleTargets(t, r).vehicleId === vehicleId && ruleSegments(r, start, end).length > 0);
}

/**
 * The instructors' leaves and the occurrences of the active rules overlapping [fromMs, toMs),
 * cut per Paris day, in time order: what the grid draws.
 */
export function unavailabilitiesInRange(t: TenantState, fromMs: number, toMs: number): PlanningUnavailability[] {
  const items: PlanningUnavailability[] = [];
  for (const rule of rulesOf(t)) {
    if (!rule.active) continue;
    const targets = ruleTargets(t, rule);
    for (const s of ruleSegments(rule, fromMs, toMs)) {
      items.push({
        id: `${rule.id}:${s.day}`,
        ruleId: rule.id,
        start: new Date(s.start).toISOString(),
        end: new Date(s.end).toISOString(),
        allDay: s.allDay,
        resource: rule.resource,
        instructorId: targets.instructorId,
        vehicleId: targets.vehicleId,
        office: targets.office,
        motifLabel: UNAVAILABILITY_MOTIF_LABELS[rule.motif],
        detail: rule.detail,
        conditional: rule.exceptions !== null,
      });
    }
  }
  for (const leave of t.leaves) {
    const start = Math.max(Date.parse(leave.start), fromMs);
    const end = Math.min(Date.parse(leave.end), toMs);
    if (end <= start) continue;
    for (let day = dayKey(new Date(start).toISOString()); day <= dayKey(new Date(end - 1).toISOString()); day = addDays(day, 1)) {
      const dayStart = parisDateTime(day).getTime();
      const dayEnd = parisDateTime(addDays(day, 1)).getTime();
      const s = Math.max(start, dayStart);
      const e = Math.min(end, dayEnd);
      if (e <= s) continue;
      items.push({
        id: `conge:${leave.id}:${day}`,
        ruleId: null,
        start: new Date(s).toISOString(),
        end: new Date(e).toISOString(),
        allDay: s <= dayStart && e >= dayEnd,
        resource: "moniteur",
        instructorId: leave.instructorId,
        vehicleId: null,
        office: null,
        motifLabel: leave.reason,
        detail: null,
        conditional: false,
      });
    }
  }
  return items.sort((a, b) => a.start.localeCompare(b.start) || a.id.localeCompare(b.id));
}

/**
 * The active rules of an instructor as leaves (one per occurrence), for the instructor space and
 * the old planning grid: they cannot be deleted from there.
 */
export function instructorRuleLeaves(t: TenantState, instructorId: string, fromMs: number, toMs: number): Leave[] {
  const leaves: Leave[] = [];
  for (const rule of rulesOf(t)) {
    if (!rule.active || ruleTargets(t, rule).instructorId !== instructorId) continue;
    for (const s of ruleSegments(rule, fromMs, toMs)) {
      leaves.push({
        id: `${rule.id}:${s.day}`,
        instructorId,
        start: new Date(s.start).toISOString(),
        end: new Date(s.end).toISOString(),
        reason: motifText(rule),
      });
    }
  }
  return leaves;
}

// ---------------------------------------------------------------------------
// Impacted lessons

const isActive = (l: Lesson) => l.status === "a_confirmer" || l.status === "confirme" || l.status === "attente_paiement";

/** What the exceptions of a rule test on an existing lesson. */
export function lessonRuleCandidate(t: TenantState, l: Lesson): RuleCandidate {
  const profile = t.students.get(l.studentId)?.profile;
  return {
    start: Date.parse(l.start),
    end: Date.parse(l.end),
    instructorId: l.instructor?.id ?? null,
    vehicleId: l.vehicle?.id ?? null,
    office: l.office ?? profile?.office ?? null,
    meetingPoint: l.meetingPoint,
    licence: l.licence ?? (profile ? licenceCategoryOf(profile) : null),
  };
}

/** The rule applies to this lesson (resource, time and exceptions). */
export function ruleHitsLesson(t: TenantState, rule: UnavailabilityRule, l: Lesson): boolean {
  const c = lessonRuleCandidate(t, l);
  const targets = ruleTargets(t, rule);
  const hit =
    (c.instructorId !== null && targets.instructorId === c.instructorId) ||
    (c.vehicleId !== null && targets.vehicleId === c.vehicleId) ||
    (c.office !== null && targets.office === c.office);
  return hit && !excepted(rule, c) && ruleSegments(rule, c.start, c.end).length > 0;
}

export function impactedOf(t: TenantState, rule: UnavailabilityRule, now: Date): Lesson[] {
  const nowIso = now.toISOString();
  return t.lessons
    .filter((l) => isActive(l) && l.start > nowIso && ruleHitsLesson(t, rule, l))
    .sort((a, b) => a.start.localeCompare(b.start));
}

export function impactedView(t: TenantState, l: Lesson): ImpactedLesson {
  const p = t.students.get(l.studentId)?.profile;
  return {
    lessonId: l.id,
    studentId: l.studentId,
    studentName: p ? fullName(p) : "Élève",
    start: l.start,
    end: l.end,
    type: l.type,
    instructorLabel: instructorLabel(l),
  };
}

/** Moves the lessons a rule hits to « À replanifier » (original time kept in `replan`). */
export function displaceLessons(t: TenantState, rule: UnavailabilityRule, lessons: Lesson[], actorName: string, now: Date): void {
  const reason = motifText(rule);
  for (const l of lessons) {
    l.status = "a_replanifier";
    l.replan = { ruleId: rule.id, previousStart: l.start, previousEnd: l.end, reason, at: now.toISOString() };
    l.studentReadyAt = undefined;
    (l.history ??= []).push({
      at: now.toISOString(),
      by: actorName,
      action: "a_replanifier",
      detail: `À replanifier : indisponibilité « ${reason} » (${resourceText(t, rule)}).`,
    });
    notifyStudent(t, l.studentId, "Leçon à replanifier",
      `Bonjour, votre leçon du ${formatDateLong(l.start).toLowerCase()} à ${formatTime(l.start)} ne peut pas avoir lieu (${reason}). L'auto-école vous propose une nouvelle date au plus vite. Aucune heure ne vous est décomptée.`, now);
  }
}

// ---------------------------------------------------------------------------
// Validation, summary, writes

function resourceText(t: TenantState, rule: Pick<UnavailabilityRule, "resource" | "instructorId" | "vehicleId" | "office">): string {
  const instructor = rule.instructorId ? instructorName(t, rule.instructorId) : "";
  const vehicle = rule.vehicleId ? (t.staff.vehicles.find((v) => v.id === rule.vehicleId)?.label ?? "Véhicule") : "";
  switch (rule.resource) {
    case "moniteur":
      return instructor;
    case "vehicule":
      return vehicle;
    case "moniteur_vehicule":
      return `${instructor} et ${vehicle}`;
    case "agence":
      return `Agence ${rule.office ?? ""}`.trim();
  }
}

const longDay = (day: string) => formatDateLong(parisDateTime(day, 12).toISOString()).toLowerCase();
const WEEKDAY_NAMES = ["", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"];

/** « Karim Benali indisponible du jeudi 3 décembre au samedi 5 décembre, toute la journée (Congés, RTT ou repos). » */
export function ruleSummary(t: TenantState, rule: Omit<UnavailabilityRule, "id" | "active" | "createdBy" | "createdAt" | "updatedBy" | "updatedAt">): string {
  const who = resourceText(t, rule);
  const hours = rule.allDay ? "toute la journée" : `de ${rule.startTime} à ${rule.endTime}`;
  let when: string;
  if (rule.temporality === "ponctuelle") when = `le ${longDay(rule.from)}, ${hours}`;
  else if (rule.temporality === "periode") {
    when = rule.allDay
      ? `du ${longDay(rule.from)} au ${longDay(rule.to ?? rule.from)}, toute la journée`
      : `du ${longDay(rule.from)} à ${rule.startTime} au ${longDay(rule.to ?? rule.from)} à ${rule.endTime}`;
  } else {
    const days = [...rule.weekdays].sort((a, b) => a - b).map((d) => WEEKDAY_NAMES[d]);
    const list = days.length > 1 ? `${days.slice(0, -1).join(", ")} et ${days.at(-1)}` : (days[0] ?? "");
    when = `chaque ${list}, ${hours}, à partir du ${longDay(rule.from)}${rule.to ? ` jusqu'au ${longDay(rule.to)}` : ", sans date de fin"}`;
  }
  const conditions = rule.exceptions
    ? ` Sous conditions : ${[...rule.exceptions.places.map((p) => `départ de « ${p} »`), ...rule.exceptions.categories.map((c) => `permis ${c}`)].join(", ")} restent possibles.`
    : "";
  return `${who} indisponible ${when} (${motifText(rule)}).${conditions}`;
}

type Normalized = Omit<UnavailabilityRule, "id" | "active" | "createdBy" | "createdAt" | "updatedBy" | "updatedAt">;


/** Checks and normalizes the form (code "invalide" with fieldErrors keyed by the input's names). */
function normalize(t: TenantState, input: UnavailabilityRuleInput): { ok: true; rule: Normalized } | { ok: false; code: string; error: string; fieldErrors: Record<string, string> } {
  const fieldErrors: Record<string, string> = {};
  const resource = RESOURCES.includes(input?.resource) ? input.resource : null;
  if (!resource) fieldErrors.resource = "Choisissez la ressource concernée.";
  const needsInstructor = resource === "moniteur" || resource === "moniteur_vehicule";
  const needsVehicle = resource === "vehicule" || resource === "moniteur_vehicule";
  const instructorId = needsInstructor ? input.instructorId : null;
  const vehicleId = needsVehicle ? input.vehicleId : null;
  const office = resource === "agence" ? input.office : null;
  if (needsInstructor && !t.staff.instructors.some((i) => i.id === instructorId)) fieldErrors.instructorId = "Choisissez le moniteur.";
  if (needsVehicle && !t.staff.vehicles.some((v) => v.id === vehicleId)) fieldErrors.vehicleId = "Choisissez le véhicule.";
  if (resource === "agence" && (typeof office !== "string" || !t.settings.offices.includes(office))) fieldErrors.office = "Choisissez l'agence.";
  if (!UNAVAILABILITY_MOTIFS.includes(input?.motif)) fieldErrors.motif = "Choisissez un motif.";
  const detail = typeof input?.detail === "string" ? input.detail.replace(/\s+/g, " ").trim() : "";
  if (detail.length > DETAIL_MAX) fieldErrors.detail = `La précision fait ${DETAIL_MAX} caractères au plus.`;

  const temporality = TEMPORALITIES.includes(input?.temporality) ? input.temporality : null;
  if (!temporality) fieldErrors.temporality = "Choisissez la temporalité.";
  const allDay = input?.allDay === true;
  const startTime = allDay ? "00:00" : input?.startTime;
  const endTime = allDay ? "24:00" : input?.endTime;
  if (!allDay && (typeof startTime !== "string" || !TIME.test(startTime) || startTime === "24:00")) fieldErrors.startTime = "Indiquez l'heure de début.";
  if (!allDay && (typeof endTime !== "string" || !TIME.test(endTime))) fieldErrors.endTime = "Indiquez l'heure de fin.";
  if (!isRealDay(input?.from)) fieldErrors.from = "Indiquez la date.";
  let to: string | null = input?.to ?? null;
  if (temporality === "ponctuelle") to = isRealDay(input?.from) ? input.from : null;
  else if (temporality === "periode" && !isRealDay(to)) fieldErrors.to = "Indiquez le dernier jour.";
  else if (temporality === "hebdomadaire" && to !== null && to !== "" && !isRealDay(to)) fieldErrors.to = "Indiquez une date de fin valide, ou aucune.";
  if (to === "") to = null;
  if (isRealDay(input?.from) && to !== null && isRealDay(to)) {
    if (to < input.from) fieldErrors.to = "La fin doit suivre le début.";
    else if (temporality === "periode" && addDays(input.from, MAX_SPAN_DAYS) < to) fieldErrors.to = `Une période dure ${MAX_SPAN_DAYS} jours au plus.`;
  }
  const timesValid = !fieldErrors.startTime && !fieldErrors.endTime && typeof startTime === "string" && typeof endTime === "string";
  if (timesValid && !allDay && (temporality !== "periode" || input.from === to) && minutesOf(endTime) <= minutesOf(startTime)) {
    fieldErrors.endTime = "L'heure de fin doit suivre l'heure de début.";
  }
  const weekdays = temporality === "hebdomadaire" ? [...new Set(Array.isArray(input?.weekdays) ? input.weekdays : [])].filter((d) => Number.isInteger(d) && d >= 1 && d <= 7) : [];
  if (temporality === "hebdomadaire" && weekdays.length === 0) fieldErrors.weekdays = "Cochez au moins un jour.";

  let exceptions: UnavailabilityRule["exceptions"] = null;
  if (input?.exceptions) {
    const knownPlaces = new Set([...(t.settings.meetingPlaces ?? []).map((p) => p.label), ...t.settings.offices, ...placeLabelsOfOffices(t)]);
    const places = [...new Set((input.exceptions.places ?? []).filter((p): p is string => typeof p === "string"))];
    const categories = [...new Set((input.exceptions.categories ?? []).filter((c): c is string => typeof c === "string"))];
    const unknown = places.filter((p) => !knownPlaces.has(p));
    if (unknown.length > 0) {
      fieldErrors["exceptions.places"] =
        unknown.length === 1
          ? `« ${unknown[0]} » ne fait plus partie des lieux enregistrés : décochez-le.`
          : `${unknown.map((p) => `« ${p} »`).join(", ")} ne font plus partie des lieux enregistrés : décochez-les.`;
    }
    if (categories.some((c) => !/^[A-Z][A-Z0-9]{0,3}$/.test(c))) fieldErrors["exceptions.categories"] = "Choisissez des catégories de permis de la liste.";
    if (places.length === 0 && categories.length === 0) fieldErrors.exceptions = "Indiquez au moins un lieu ou un permis autorisé, ou décochez la limitation.";
    exceptions = { places, categories };
  }
  if (Object.keys(fieldErrors).length > 0 || !resource || !temporality) {
    return { ok: false, code: "invalide", error: "Vérifiez les champs signalés.", fieldErrors };
  }
  return {
    ok: true,
    rule: {
      resource,
      instructorId: instructorId ?? null,
      vehicleId: vehicleId ?? null,
      office: office ?? null,
      blockAssignedVehicle: resource === "moniteur" && input.blockAssignedVehicle === true,
      motif: input.motif,
      detail: detail || null,
      temporality,
      from: input.from,
      to,
      allDay,
      startTime: startTime as string,
      endTime: endTime as string,
      weekdays: weekdays.sort((a, b) => a - b),
      exceptions,
    },
  };
}

/** Agency places (the main office's address). */
function placeLabelsOfOffices(t: TenantState): string[] {
  return t.settings.offices.map((office, index) => (index === 0 && t.staff.agency ? t.staff.agency : `Agence ${office}`));
}

/** A draft rule, to compute what it would hit. */
function draftRule(rule: Normalized, id: string): UnavailabilityRule {
  return { ...rule, id, active: true, createdBy: "", createdAt: "", updatedBy: "", updatedAt: "" };
}

/** Every rule of the school, newest first. */
export function readUnavailabilityRules(tenantSlug: string, now: Date): UnavailabilityRule[] {
  return [...rulesOf(tenantState(tenantSlug, now))].sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id));
}

export function replacementRule(t: TenantState, input: UnavailabilityRuleInput): ActionResult<UnavailabilityRule> {
  if (input.id && !rulesOf(t).some((rule) => rule.id === input.id)) {
    return { ok: false, code: "introuvable", error: "Cette indisponibilité n'existe plus." };
  }
  const normalized = normalize(t, input);
  return normalized.ok ? { ok: true, data: draftRule(normalized.rule, input.id ?? "apercu") } : normalized;
}

/** The summary sentence and the future active lessons the rule would move to « À replanifier ». */
export function previewUnavailabilityRule(tenantSlug: string, input: UnavailabilityRuleInput, now: Date): ActionResult<UnavailabilityPreview> {
  const t = tenantState(tenantSlug, now);
  const normalized = normalize(t, input);
  if (!normalized.ok) return normalized;
  const rule = draftRule(normalized.rule, input.id ?? "apercu");
  return { ok: true, data: { summary: ruleSummary(t, rule), impacted: impactedOf(t, rule, now).map((l) => impactedView(t, l)) } };
}

/**
 * What the person confirmed. `confirmedIds`: the lessons listed to them (the API always sends it
 * with `confirm`; seeds and scripts may leave it out to accept whatever the rule hits).
 */
export type RuleConfirmation = { confirm: boolean; confirmedIds?: readonly string[]; defer?: boolean };

type RuleSaved = { rule: UnavailabilityRule; displaced: ImpactedLesson[]; message: string };

/**
 * The confirmation step (I03): null when the rule may be applied, else the refusal
 * "confirmation_requise" with the lessons to list. A confirmation covers the lessons it listed:
 * one the person never saw (booked meanwhile in another session) asks again, with the new list;
 * a listed one that is no longer hit (cancelled, moved meanwhile) simply stays as it is.
 */
function confirmationStep(
  t: TenantState,
  impacted: Lesson[],
  options: RuleConfirmation,
  action: string,
): Extract<PlanningResult<RuleSaved>, { ok: false }> | null {
  if (impacted.length === 0) return null;
  const count = impacted.length;
  const what = `${count} rendez-vous ${count > 1 ? "passeront" : "passera"} « À replanifier »`;
  const list = impacted.map((l) => impactedView(t, l));
  if (!options.confirm) {
    return { ok: false, code: "confirmation_requise", error: `${what}. Confirmez pour ${action}.`, impacted: list };
  }
  if (options.confirmedIds && impacted.some((l) => !options.confirmedIds!.includes(l.id))) {
    return {
      ok: false,
      code: "confirmation_requise",
      error: `La liste des rendez-vous concernés a changé depuis votre vérification : ${what}. Vérifiez-la, puis confirmez pour ${action}.`,
      impacted: list,
    };
  }
  return null;
}

/**
 * Creates (no `id`) or updates a rule. When future active lessons are hit and `confirm` is false:
 * code "confirmation_requise" with `impacted` (the UI lists them). Confirmed with the ids listed,
 * they move to « À replanifier » (see confirmationStep). Logged (category "planning"). Codes:
 * "invalide", "introuvable", "confirmation_requise".
 */
export function writeUnavailabilityRule(
  tenantSlug: string,
  actor: User,
  input: UnavailabilityRuleInput,
  options: RuleConfirmation,
  now: Date,
): PlanningResult<RuleSaved> {
  const t = tenantState(tenantSlug, now);
  const existing = input?.id ? rulesOf(t).find((r) => r.id === input.id) : undefined;
  if (input?.id && !existing) return { ok: false, code: "introuvable", error: "Cette règle d'indisponibilité n'existe plus." };
  const normalized = normalize(t, input);
  if (!normalized.ok) return normalized;
  const candidate = draftRule(normalized.rule, existing?.id ?? "nouvelle");
  const impacted = existing && !existing.active ? [] : impactedOf(t, candidate, now);
  const refusal = confirmationStep(t, impacted, options, "enregistrer l'indisponibilité");
  if (refusal) return refusal;
  const actorName = fullName(actor);
  const nowIso = now.toISOString();
  let rule: UnavailabilityRule;
  if (existing) {
    Object.assign(existing, normalized.rule, { updatedBy: actorName, updatedAt: nowIso });
    rule = existing;
  } else {
    rule = { ...normalized.rule, id: nextId(t, "indispo-regle"), active: true, createdBy: actorName, createdAt: nowIso, updatedBy: actorName, updatedAt: nowIso };
    rulesOf(t).push(rule);
  }
  const deferred = options.defer === true && rule.resource !== "agence";
  if (!deferred) displaceLessons(t, rule, impacted, actorName, now);
  const count = impacted.length;
  const outcome = count > 0 ? ` ${count} RDV ${deferred ? "à traiter plus tard, conservés à leur horaire" : "à replanifier"}.` : "";
  logAudit(
    t,
    actorName,
    "planning",
    `Indisponibilité ${existing ? "modifiée" : "créée"} : ${ruleSummary(t, rule)}${outcome}`,
    now,
  );
  return {
    ok: true,
    data: {
      rule: structuredClone(rule),
      displaced: deferred ? [] : impacted.map((l) => impactedView(t, l)),
      message: `Indisponibilité enregistrée.${outcome}`,
    },
  };
}

/**
 * « Désactiver » frees the capacity to come (lessons already « À replanifier » stay so);
 * « Réactiver » hits the future active lessons again, after confirmation like a creation.
 */
export function writeUnavailabilityRuleActive(
  tenantSlug: string,
  actor: User,
  ruleId: string,
  active: boolean,
  options: RuleConfirmation,
  now: Date,
): PlanningResult<RuleSaved> {
  const t = tenantState(tenantSlug, now);
  const rule = rulesOf(t).find((r) => r.id === ruleId);
  if (!rule) return { ok: false, code: "introuvable", error: "Cette règle d'indisponibilité n'existe plus." };
  if (rule.active === active) {
    return { ok: true, data: { rule: structuredClone(rule), displaced: [], message: active ? "Cette règle est déjà active." : "Cette règle est déjà désactivée." } };
  }
  const actorName = fullName(actor);
  const impacted = active ? impactedOf(t, { ...rule, active: true }, now) : [];
  const refusal = confirmationStep(t, impacted, options, "réactiver la règle");
  if (refusal) return refusal;
  rule.active = active;
  rule.updatedBy = actorName;
  rule.updatedAt = now.toISOString();
  displaceLessons(t, rule, impacted, actorName, now);
  logAudit(t, actorName, "planning", `Indisponibilité ${active ? "réactivée" : "désactivée"} : ${ruleSummary(t, rule)}`, now);
  const count = impacted.length;
  return {
    ok: true,
    data: {
      rule: structuredClone(rule),
      displaced: impacted.map((l) => impactedView(t, l)),
      message: active ? `Règle réactivée.${count > 0 ? ` ${count} RDV à replanifier.` : ""}` : "Règle désactivée : les créneaux sont de nouveau disponibles.",
    },
  };
}

/** « Supprimer la règle »: logged; lessons it displaced stay « À replanifier » until the staff decides. */
export function writeDeleteUnavailabilityRule(tenantSlug: string, actor: User, ruleId: string, now: Date): ActionResult<{ message: string }> {
  const t = tenantState(tenantSlug, now);
  const rules = rulesOf(t);
  const index = rules.findIndex((r) => r.id === ruleId);
  if (index < 0) return { ok: false, code: "introuvable", error: "Cette règle d'indisponibilité n'existe plus." };
  const [rule] = rules.splice(index, 1);
  logAudit(t, fullName(actor), "planning", `Indisponibilité supprimée : ${ruleSummary(t, rule)}`, now);
  return { ok: true, data: { message: "Règle supprimée." } };
}

/**
 * Réglages → Lieux de rendez-vous renamed or removed saved places. The rules' « Lieu autorisé »
 * name places by their label: `relabel` maps an old label to the new one (renamed) or to null
 * (removed). Applied to every rule at once (two places may swap names); a rule left without any
 * condition blocks everything again. Each changed rule is logged (category "planning"). Returns
 * how many rules changed.
 */
export function relabelRulePlaces(t: TenantState, relabel: ReadonlyMap<string, string | null>, actorName: string, now: Date): number {
  let changed = 0;
  for (const rule of rulesOf(t)) {
    const places = rule.exceptions?.places ?? [];
    if (!rule.exceptions || !places.some((label) => relabel.has(label))) continue;
    const next = [...new Set(places.flatMap((label) => (relabel.has(label) ? (relabel.get(label) ?? []) : [label])))];
    const notes = places
      .filter((label) => relabel.has(label))
      .map((label) => {
        const to = relabel.get(label);
        return to ? `« ${label} » renommé « ${to} »` : `« ${label} » retiré (lieu supprimé)`;
      });
    rule.exceptions = next.length > 0 || rule.exceptions.categories.length > 0 ? { places: next, categories: rule.exceptions.categories } : null;
    rule.updatedBy = actorName;
    rule.updatedAt = now.toISOString();
    changed += 1;
    logAudit(
      t,
      actorName,
      "planning",
      `Lieux autorisés d'une indisponibilité mis à jour (${notes.join(", ")})${rule.exceptions ? "" : " : la règle n'a plus de condition"} — ${ruleSummary(t, rule)}`,
      now,
    );
  }
  return changed;
}

/** Label of the rule's resource kind (« Moniteur et véhicule »). */
export function resourceKindLabel(rule: Pick<UnavailabilityRule, "resource">): string {
  return UNAVAILABILITY_RESOURCE_LABELS[rule.resource];
}

/**
 * Seed helper: adds a rule as the gérant would (fixed id, so the seed does not move the runtime
 * ids), displacing the future active lessons it hits to « À replanifier ». Not logged.
 */
export function seedRule(
  t: TenantState,
  rule: Normalized,
  meta: { id: string; by: string; at: Date; active?: boolean },
  now: Date,
): UnavailabilityRule {
  const saved: UnavailabilityRule = {
    ...rule,
    id: meta.id,
    active: meta.active ?? true,
    createdBy: meta.by,
    createdAt: meta.at.toISOString(),
    updatedBy: meta.by,
    updatedAt: meta.at.toISOString(),
  };
  rulesOf(t).push(saved);
  if (saved.active) displaceLessons(t, saved, impactedOf(t, saved, now), meta.by, meta.at);
  return saved;
}

/** What a rule seeded or saved holds besides its id, state and authors. */
export type UnavailabilityRuleData = Normalized;
