import { cache } from "react";
import { getBalance, getBookingRules, getBookingWeek, searchBookingWeek } from "@/lib/api/eleve";
import type { DayMoment, LessonRequestInput } from "@/lib/types";

/**
 * Several Suspense boundaries of the same page need the balance or the rules:
 * memoized for the request so the API is called once.
 */
export const getPlanningBalance = cache(getBalance);
export const getPlanningRules = cache(getBookingRules);
export const getPlanningWeek = cache(getBookingWeek);

/** The filtered booking grid, memoized on its primitive arguments (cache() compares them by identity). */
export const getPlanningSearch = cache(
  (week: string | null, type: LessonRequestInput["type"], instructorId: string | null, moment: DayMoment | null, durationHours: number | null) =>
    searchBookingWeek(week, type, { instructorId, moment, durationHours }),
);
