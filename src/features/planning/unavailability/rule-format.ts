// Display helpers of the unavailability rules (dialog, rules list, rule dialog). Pure functions:
// every date is a Paris day key ("YYYY-MM-DD") formatted through src/lib/format.

import { formatDateLong, formatDayOfMonth, formatMonthShort, formatTime, formatWeekdayShort } from "@/lib/format";
import { addDays, parisDateTime, weekdayOf } from "@/lib/paris-time";
import { ISO_WEEKDAY_LABELS, UNAVAILABILITY_MOTIF_LABELS } from "@/lib/planning-motifs";
import type { Planning, PlanningInstructor, PlanningVehicle, UnavailabilityRule, UnavailabilityRuleInput } from "@/lib/types";

type Resources = Pick<Planning, "instructors" | "vehicles">;

/** Noon in Paris of a day key, as an ISO string (the formatters take instants). */
export function dayIso(day: string): string {
  return parisDateTime(day, 12).toISOString();
}

/** Paris weekday of a day key: 1 = Monday … 7 = Sunday. */
export function isoWeekday(day: string): number {
  return weekdayOf(day) || 7;
}

/** « Mardi 8 décembre 2026 » (`lower`: « mardi 8 décembre 2026 », inside a sentence). */
export function longDay(day: string, lower = false): string {
  const text = `${formatDateLong(dayIso(day))} ${day.slice(0, 4)}`;
  return lower ? text.charAt(0).toLowerCase() + text.slice(1) : text;
}

/** « mar. 8 déc. » */
export function shortDay(iso: string): string {
  return `${formatWeekdayShort(iso)} ${formatDayOfMonth(iso)} ${formatMonthShort(iso)}`;
}

/** « 14:00–16:00 » between two instants. */
export function timeRange(startIso: string, endIso: string): string {
  return `${formatTime(startIso)}–${formatTime(endIso)}`;
}

export function instructorName(instructor: Pick<PlanningInstructor, "firstName" | "lastName">): string {
  return `${instructor.firstName} ${instructor.lastName}`;
}

/** « Agence Paris République » (an office name that already says « Agence » is kept). */
export function officeLabel(office: string): string {
  return /^agence\b/i.test(office) ? office : `Agence ${office}`;
}

/** The véhicule attitré of an instructor that no one else uses (blocked with « Bloquer aussi le véhicule attitré »). */
export function unsharedVehicleOf(instructorId: string | null, vehicles: PlanningVehicle[]): PlanningVehicle | null {
  if (!instructorId) return null;
  return vehicles.find((v) => v.assignedInstructorId === instructorId && !v.shared) ?? null;
}

/** The véhicule attitré of an instructor, shared or not. */
export function assignedVehicleOf(instructorId: string | null, vehicles: PlanningVehicle[]): PlanningVehicle | null {
  if (!instructorId) return null;
  return vehicles.find((v) => v.assignedInstructorId === instructorId) ?? null;
}

type RuleShape = Pick<
  UnavailabilityRule,
  "resource" | "instructorId" | "vehicleId" | "office" | "blockAssignedVehicle" | "motif" | "detail" | "temporality" | "from" | "to" | "allDay" | "startTime" | "endTime" | "weekdays" | "exceptions"
>;

/** The blocked resources: « Karim Benali », « Karim Benali et Peugeot 208 », « Agence Paris République ». */
export function ruleResources(rule: Pick<RuleShape, "resource" | "instructorId" | "vehicleId" | "office" | "blockAssignedVehicle">, planning: Resources): string {
  const instructor = rule.instructorId ? planning.instructors.find((i) => i.id === rule.instructorId) : undefined;
  const who = instructor ? instructorName(instructor) : "Moniteur supprimé";
  const vehicle = rule.vehicleId ? planning.vehicles.find((v) => v.id === rule.vehicleId) : undefined;
  const what = vehicle?.label ?? "Véhicule supprimé";
  switch (rule.resource) {
    case "moniteur": {
      const attitre = rule.blockAssignedVehicle ? unsharedVehicleOf(rule.instructorId, planning.vehicles) : null;
      return attitre ? `${who} et ${attitre.label}` : who;
    }
    case "vehicule":
      return what;
    case "moniteur_vehicule":
      return `${who} et ${what}`;
    case "agence":
      return rule.office ? officeLabel(rule.office) : "Agence";
  }
}

/** « Congés, RTT ou repos · semaine au ski » */
export function ruleMotif(rule: Pick<RuleShape, "motif" | "detail">): string {
  const label = UNAVAILABILITY_MOTIF_LABELS[rule.motif];
  return rule.detail ? `${label} · ${rule.detail}` : label;
}

/** « 14:00–16:00 » or « toute la journée » ("24:00" stays as is: it is not an instant). */
export function ruleHours(rule: Pick<RuleShape, "allDay" | "startTime" | "endTime">): string {
  return rule.allDay ? "toute la journée" : `${rule.startTime}–${rule.endTime}`;
}

/** « mercredi », « samedi et dimanche », « lundi, mardi et jeudi ». */
export function weekdaysText(weekdays: number[]): string {
  const names = [...weekdays].sort((a, b) => a - b).map((d) => ISO_WEEKDAY_LABELS[d]);
  return names.length > 1 ? `${names.slice(0, -1).join(", ")} et ${names.at(-1)}` : (names[0] ?? "");
}

/**
 * When the rule applies, in one line:
 * « Le mardi 8 décembre 2026, toute la journée »,
 * « Du jeudi 3 décembre 2026 à 14:00 au samedi 5 décembre 2026 à 18:00 »,
 * « Chaque mercredi, 12:00–14:00, depuis le mercredi 2 décembre 2026 (sans date de fin) ».
 */
export function ruleWhen(rule: Pick<RuleShape, "temporality" | "from" | "to" | "allDay" | "startTime" | "endTime" | "weekdays">): string {
  if (rule.temporality === "ponctuelle") return `Le ${longDay(rule.from, true)}, ${ruleHours(rule)}`;
  if (rule.temporality === "periode") {
    const to = rule.to ?? rule.from;
    return rule.allDay
      ? `Du ${longDay(rule.from, true)} au ${longDay(to, true)}, journées entières`
      : `Du ${longDay(rule.from, true)} à ${rule.startTime} au ${longDay(to, true)} à ${rule.endTime}`;
  }
  const end = rule.to ? `jusqu'au ${longDay(rule.to, true)}` : "sans date de fin";
  return `Chaque ${weekdaysText(rule.weekdays)}, ${ruleHours(rule)}, à partir du ${longDay(rule.from, true)}, ${end}`;
}

/**
 * What stays allowed despite the rule, to end « Les rendez-vous … restent autorisés. »: « au départ
 * de « Gare de Vincennes » ou de « Métro Oberkampf », ou en permis B78 » (null: no condition).
 */
export function ruleConditions(rule: Pick<RuleShape, "exceptions">): string | null {
  if (!rule.exceptions) return null;
  const { places, categories } = rule.exceptions;
  const parts = [
    places.length > 0 ? `au départ ${places.map((p) => `de «\u00a0${p}\u00a0»`).join(" ou ")}` : null,
    categories.length > 0 ? `en permis ${categories.join(" ou ")}` : null,
  ].filter((part): part is string => part !== null);
  return parts.length > 0 ? parts.join(", ou ") : null;
}

/** Last day the rule applies (null: weekly rule without end). */
export function ruleLastDay(rule: Pick<RuleShape, "temporality" | "from" | "to">): string | null {
  if (rule.temporality === "ponctuelle") return rule.from;
  return rule.to;
}

/** The rule's last day is before `today` (a Paris day key). */
export function ruleEnded(rule: Pick<RuleShape, "temporality" | "from" | "to">, today: string): boolean {
  const last = ruleLastDay(rule);
  return last !== null && last < today;
}

/** First day on or after `since` the rule blocks; null when it has no occurrence from then on. */
function occurrenceFrom(rule: Pick<UnavailabilityRuleInput, "temporality" | "from" | "to" | "weekdays">, since: string): string | null {
  const last = rule.temporality === "ponctuelle" ? rule.from : rule.to;
  const start = since > rule.from ? since : rule.from;
  if (last && start > last) return null;
  if (rule.temporality !== "hebdomadaire") return start;
  for (let i = 0; i < 7; i += 1) {
    const day = addDays(start, i);
    if (last && day > last) return null;
    if (rule.weekdays.includes(isoWeekday(day))) return day;
  }
  return null;
}

/**
 * Where the rule takes effect, for the board to jump to that week after saving (F-8): its next
 * occurrence from `today` (a Paris day key, from the API's now), else — a rule entirely in the
 * past — its first one.
 */
export function nextOccurrenceDay(rule: Pick<UnavailabilityRuleInput, "temporality" | "from" | "to" | "weekdays">, today: string): string {
  return occurrenceFrom(rule, today) ?? occurrenceFrom(rule, rule.from) ?? rule.from;
}

const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/;
const DETAIL_MAX = 200;

const minutesOf = (time: string) => {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
};

/**
 * The checks the form can make before asking the server (same messages, same keys as the API's
 * fieldErrors). `bounds` are shown as soon as they appear; `required` after a first « Enregistrer ».
 */
export function checkRuleInput(input: UnavailabilityRuleInput): { bounds: Record<string, string>; required: Record<string, string> } {
  const bounds: Record<string, string> = {};
  const required: Record<string, string> = {};
  if ((input.resource === "moniteur" || input.resource === "moniteur_vehicule") && !input.instructorId) required.instructorId = "Choisissez le moniteur.";
  if ((input.resource === "vehicule" || input.resource === "moniteur_vehicule") && !input.vehicleId) required.vehicleId = "Choisissez le véhicule.";
  if (input.resource === "agence" && !input.office) required.office = "Choisissez l'agence.";
  if ((input.detail ?? "").length > DETAIL_MAX) bounds.detail = `La précision fait ${DETAIL_MAX} caractères au plus.`;

  const fromValid = DAY_KEY.test(input.from);
  if (!fromValid) required.from = input.temporality === "ponctuelle" ? "Indiquez la date." : "Indiquez le premier jour.";
  if (input.temporality === "periode" && !input.to) required.to = "Indiquez le dernier jour.";
  if (input.to && !DAY_KEY.test(input.to)) bounds.to = "Indiquez une date valide.";
  if (fromValid && input.to && DAY_KEY.test(input.to) && input.temporality !== "ponctuelle" && input.to < input.from) {
    bounds.to = input.temporality === "periode" ? "Le dernier jour doit suivre le premier." : "La date de fin doit suivre la date de début.";
  }
  if (input.temporality === "hebdomadaire" && input.weekdays.length === 0) bounds.weekdays = "Cochez au moins un jour.";

  const sameDay = input.temporality !== "periode" || !input.to || input.to === input.from;
  if (!input.allDay && sameDay && minutesOf(input.endTime) <= minutesOf(input.startTime)) {
    bounds.endTime = "L'heure de fin doit suivre l'heure de début.";
  }
  return { bounds, required };
}
