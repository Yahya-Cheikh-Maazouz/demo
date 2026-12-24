// The student's usual week for driving lessons: indicative local time ranges ({ day, from, to },
// "HH:MM"), never dates. Pure: shared by the student's page, the staff pages and the mock backend.

import { parisMinutes, weekdayOf } from "./paris-time";
import type { Availability, LessonPreference } from "./types";

export type Day = Availability["day"];

/** Monday first. */
export const DAYS: Day[] = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"];

/** Bounds and step of the week, in minutes: 07:00 to 21:00, every half hour. */
export const DAY_START = 7 * 60;
export const DAY_END = 21 * 60;
export const STEP = 30;

/** More ranges than the grid can hold is not a real week. */
export const MAX_RANGES = (DAYS.length * (DAY_END - DAY_START)) / STEP;

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

export const toMinutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
export const toTime = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

/** "8h", "14h30". */
export const hourLabel = (minutes: number) => `${Math.floor(minutes / 60)}h${minutes % 60 ? String(minutes % 60).padStart(2, "0") : ""}`;
/** "8h – 12h". */
export const rangeLabel = (start: number, end: number) => `${hourLabel(start)} – ${hourLabel(end)}`;
/** "0 plage", "1 plage", "2 plages". */
export const rangeCount = (count: number) => `${count} plage${count > 1 ? "s" : ""}`;

export const sortRanges = (ranges: Availability[]) =>
  [...ranges].sort((a, b) => DAYS.indexOf(a.day) - DAYS.indexOf(b.day) || a.from.localeCompare(b.from));

export const sameRanges = (a: Availability[], b: Availability[]) => {
  const key = (ranges: Availability[]) => sortRanges(ranges).map((r) => `${r.day} ${r.from} ${r.to}`).join("|");
  return key(a) === key(b);
};

/** « Lundi » → « 8h – 12h », « 17h – 19h »; days without a range left out. */
export function rangesByDay(ranges: Availability[]): Array<{ day: Day; labels: string[] }> {
  const sorted = sortRanges(ranges);
  return DAYS.map((day) => ({
    day,
    labels: sorted.filter((r) => r.day === day).map((r) => rangeLabel(toMinutes(r.from), toMinutes(r.to))),
  })).filter((d) => d.labels.length > 0);
}

/**
 * Why a week cannot be saved, or null. Ranges that touch (8h – 10h, 10h – 12h) are allowed and stay
 * apart. A range already in `recorded` keeps its hours even off the grid (older files).
 */
export function weekError(ranges: Availability[], recorded: Availability[] = []): string | null {
  if (ranges.length > MAX_RANGES) return "Cette semaine contient trop de plages.";
  for (const r of ranges) {
    if (!DAYS.includes(r.day) || !TIME.test(r.from) || !TIME.test(r.to)) return "Ces disponibilités ne sont pas valides.";
    if (r.from >= r.to) return "La fin d'une plage doit être après son début.";
    const onGrid = [r.from, r.to].every((time) => toMinutes(time) % STEP === 0 && toMinutes(time) >= DAY_START && toMinutes(time) <= DAY_END);
    if (!onGrid && !recorded.some((x) => x.day === r.day && x.from === r.from && x.to === r.to)) {
      return "Les horaires vont de 7 h à 21 h, par pas de 30 minutes.";
    }
  }
  const sorted = sortRanges(ranges);
  const overlap = sorted.find((r, i) => i > 0 && sorted[i - 1].day === r.day && r.from < sorted[i - 1].to);
  return overlap ? `Deux plages se chevauchent le ${overlap.day.toLowerCase()}.` : null;
}

/**
 * Does the usual week cover a lesson from start to end? Its Paris day and hours are compared; ranges
 * that touch cover it together, a gap between two ranges never does. Indicative: it blocks nothing.
 */
export function lessonPreference(ranges: Availability[], date: string, startIso: string, durationMinutes: number): LessonPreference {
  const day = DAYS[(weekdayOf(date) + 6) % 7];
  const ofDay = sortRanges(ranges.filter((r) => r.day === day));
  const start = parisMinutes(startIso);
  let covered = start;
  for (const r of ofDay) if (toMinutes(r.from) <= covered) covered = Math.max(covered, toMinutes(r.to));
  return {
    status: ranges.length === 0 ? "non_renseigne" : covered >= start + durationMinutes ? "couvert" : "hors_plage",
    day,
    ranges: ofDay.map((r) => rangeLabel(toMinutes(r.from), toMinutes(r.to))),
  };
}
