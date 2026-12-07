// Staff planning: which days a view shows and how it is encoded in the URL
// (/gestion/planning?vue=semaine&date=2026-11-02&moniteur=i-sophie&motif=conduite&rdv=l-12).
// Pure: client and server.

import { formatDateMediumWithWeekday, formatDayMonthShort, formatDayMonthShortYear, formatMonthYear } from "@/lib/format";
import { addDays, mondayOf, parisDateTime } from "@/lib/paris-time";
import type { LessonType } from "@/lib/types";

export type AgendaView = "jour" | "semaine" | "mois";
/** The tabs of the planning: the three agenda views and RdvPermis (its own page content). */
export type AgendaTab = AgendaView | "rdvpermis";

/** Tabs in the spec's order (A01): Semaine is the default view. */
export const AGENDA_TABS: ReadonlyArray<{ tab: AgendaTab; label: string }> = [
  { tab: "semaine", label: "Semaine" },
  { tab: "jour", label: "Journée" },
  { tab: "mois", label: "Mois" },
  { tab: "rdvpermis", label: "RDV permis" },
];

const VIEWS: readonly AgendaView[] = ["semaine", "jour", "mois"];

export const ALL_INSTRUCTORS = "tous";

/** A category of the legend filter (A03): a motif, or the unavailability blocks. */
export type LegendCategory = LessonType | "indisponibilite";

/** Order of the legend. */
export const LEGEND_CATEGORIES: readonly LegendCategory[] = [
  "evaluation",
  "conduite",
  "code",
  "examen",
  "examen_blanc",
  "rdv_pedagogique",
  "administration",
  "indisponibilite",
];

export function isLegendCategory(value: unknown): value is LegendCategory {
  return typeof value === "string" && (LEGEND_CATEGORIES as readonly string[]).includes(value);
}

export type AgendaQuery = {
  view: AgendaView;
  /** Paris calendar day, "2026-11-02": the pivot date, kept across views. */
  date: string;
  /** Instructor id, or "tous". */
  instructor: string;
  /** Legend filter (one category at a time); null or absent: everything. */
  motif?: LegendCategory | null;
  /** Lesson to outline (« Voir sur le planning », after a save). */
  rdv?: string | null;
};

const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/;
const ID = /^[\w-]{1,64}$/;
const LESSON_ID = /^[\w:.-]{1,160}$/;

type SearchParams = Record<string, string | string[] | undefined>;

export function parseAgendaQuery(params: SearchParams, todayKey: string): AgendaQuery {
  const one = (name: string) => (typeof params[name] === "string" ? (params[name] as string) : undefined);
  const vue = one("vue");
  const view = VIEWS.includes(vue as AgendaView) ? (vue as AgendaView) : "semaine";
  const date = one("date") && DAY_KEY.test(one("date")!) ? one("date")! : todayKey;
  const instructor = one("moniteur") && ID.test(one("moniteur")!) ? one("moniteur")! : ALL_INSTRUCTORS;
  return { view, date, instructor, motif: parseMotif(one("motif")), rdv: parseLessonRef(one("rdv")) };
}

export const parseMotif = (value: string | null | undefined): LegendCategory | null => (isLegendCategory(value) ? value : null);

export const parseLessonRef = (value: string | null | undefined): string | null => (value && LESSON_ID.test(value) ? value : null);

export function agendaHref(query: AgendaQuery): string {
  const params = new URLSearchParams({ vue: query.view, date: query.date });
  if (query.instructor !== ALL_INSTRUCTORS) params.set("moniteur", query.instructor);
  if (query.motif) params.set("motif", query.motif);
  if (query.rdv) params.set("rdv", query.rdv);
  return `/gestion/planning?${params}`;
}

/** Monday → Sunday (A01: the seven days in one piece). */
export function weekDays(dateKey: string): string[] {
  const monday = mondayOf(dateKey);
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
}

const firstOfMonth = (dateKey: string) => `${dateKey.slice(0, 7)}-01`;

/** First day of the month `direction` months after the month of `dateKey`. */
function shiftMonth(dateKey: string, direction: number): string {
  const [year, month] = dateKey.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1 + direction, 1)).toISOString().slice(0, 10);
}

/** The full weeks (Monday to Sunday) that contain the month of `dateKey`: 4 to 6 rows. */
export function monthDays(dateKey: string): string[] {
  const first = mondayOf(firstOfMonth(dateKey));
  const last = addDays(shiftMonth(dateKey, 1), -1);
  const end = addDays(mondayOf(last), 6);
  const days: string[] = [];
  for (let day = first; day <= end; day = addDays(day, 1)) days.push(day);
  return days;
}

export function agendaDays(query: Pick<AgendaQuery, "view" | "date">): string[] {
  if (query.view === "jour") return [query.date];
  if (query.view === "semaine") return weekDays(query.date);
  return monthDays(query.date);
}

/** Days whose data the view loads (the month view greys the days of the other months and loads none of them). */
export function periodDays(query: Pick<AgendaQuery, "view" | "date">): string[] {
  const days = agendaDays(query);
  return query.view === "mois" ? days.filter((d) => d.startsWith(query.date.slice(0, 7))) : days;
}

/** [from, to) instants of the displayed period: the day, the week, or the calendar month (indicators follow it). */
export function agendaRange(query: Pick<AgendaQuery, "view" | "date">): { from: string; to: string } {
  const days = periodDays(query);
  return {
    from: parisDateTime(days[0]).toISOString(),
    to: parisDateTime(addDays(days[days.length - 1], 1)).toISOString(),
  };
}

/** Previous (-1) or next (1) day, week or month. */
export function shiftedDate(query: Pick<AgendaQuery, "view" | "date">, direction: -1 | 1): string {
  if (query.view === "jour") return addDays(query.date, direction);
  if (query.view === "semaine") return addDays(mondayOf(query.date), 7 * direction);
  return shiftMonth(query.date, direction);
}

/** An instant inside the day (noon), to feed the format.ts helpers. */
export const noonOf = (key: string) => parisDateTime(key, 12).toISOString();

/** "08:30" from minutes after midnight. */
export const hhmm = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

/** ISO 8601 week number of a Monday (« Semaine 49 »): a week belongs to the year of its Thursday. */
export function isoWeek(monday: string): number {
  const thursday = addDays(monday, 3);
  const dayOfYear = (Date.parse(`${thursday}T00:00:00Z`) - Date.parse(`${thursday.slice(0, 4)}-01-01T00:00:00Z`)) / 86_400_000;
  return Math.floor(dayOfYear / 7) + 1;
}

/**
 * Period of the toolbar, always with its year (client's review): « Mardi 1 déc. 2026 »,
 * « Semaine 50 · 7 – 13 déc. 2026 », « Semaine 49 · 30 nov. – 6 déc. 2026 »,
 * « Semaine 53 · 28 déc. 2026 – 3 janv. 2027 », « Décembre 2026 ». A day key is not an instant:
 * the format.ts helpers read noon of that day.
 */
export function periodLabel(query: Pick<AgendaQuery, "view" | "date">): string {
  if (query.view === "jour") return formatDateMediumWithWeekday(noonOf(query.date));
  if (query.view === "mois") return formatMonthYear(noonOf(query.date));
  const days = weekDays(query.date);
  const first = noonOf(days[0]);
  const last = formatDayMonthShortYear(noonOf(days[6]));
  const from =
    days[0].slice(0, 7) === days[6].slice(0, 7)
      ? String(Number(days[0].slice(8)))
      : days[0].slice(0, 4) === days[6].slice(0, 4)
        ? formatDayMonthShort(first)
        : formatDayMonthShortYear(first);
  return `Semaine ${isoWeek(days[0])} · ${from} – ${last}`;
}

/** The displayed period holds today: « Aujourd'hui » would change nothing. */
export const isCurrentPeriod = (query: Pick<AgendaQuery, "view" | "date">, todayKey: string) =>
  periodLabel(query) === periodLabel({ view: query.view, date: todayKey });
