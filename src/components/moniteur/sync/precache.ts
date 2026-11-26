// Pages kept for offline use after each snapshot download: the day screen and the sheets of the
// lessons of today and tomorrow, so the instructor can open them in the car even when they were
// not visited online. Only instructor screens (the service worker refuses anything else).

import { dayKey } from "@/lib/format";
import { addDays } from "@/lib/paris-time";
import type { FieldSnapshot } from "@/lib/types";

/** The service worker keeps 40 pages: leave room for the screens the instructor opens. */
const MAX_LESSON_PAGES = 12;

export function fieldPagesToPrecache(snapshot: FieldSnapshot): string[] {
  const today = dayKey(snapshot.now);
  const days = new Set([today, addDays(today, 1)]);
  const lessons = snapshot.lessons
    .filter((l) => days.has(dayKey(l.start)) && l.status !== "annule" && l.status !== "a_confirmer")
    .slice(0, MAX_LESSON_PAGES)
    .map((l) => `/moniteur/lecons/${encodeURIComponent(l.id)}`);
  return ["/moniteur", "/moniteur/eleves", ...lessons];
}
