import { cache } from "react";
import { planningPermissions, type PlanningPermissions } from "@/features/planning/agenda/planning-permissions";
import { getPlanning, getPlanningStudents, getStaffNow, getStaffUser } from "@/lib/api/gestion";
import { dayKey } from "@/lib/format";
import { addDays, parisDateTime } from "@/lib/paris-time";
import { can } from "@/lib/permissions";
import type { Planning, PlanningStudent } from "@/lib/types";
import { EXAM_WINDOW_DAYS } from "./labels";

/** What the dashboard's planning blocks share: the board's own data, as the planning page reads it. */
export type DashboardPlanning = {
  /** Today (Paris) to the end of today + 7 days, every instructor (getPlanning). */
  planning: Planning;
  /** The booking form's students (empty without planning.gerer / planning.modifier). */
  students: PlanningStudent[];
  permissions: PlanningPermissions;
  /** Paris day of `planning.now`, "2026-12-06". */
  todayKey: string;
};

/**
 * One planning read for the header (« Nouveau RDV »), « Leçons du jour » and « Examens à venir »
 * (D6–D7): the planning page's `getPlanning` over today and the next seven days, and the booking
 * form's students when the person may book or edit. React's `cache` makes it one call per request
 * whichever block asks first. Null without "planning.voir" (the blocks are left out).
 * Reads the session: render the callers inside <Suspense>.
 */
export const readDashboardPlanning = cache(async (): Promise<DashboardPlanning | null> => {
  const user = await getStaffUser();
  const permissions = planningPermissions(user);
  if (!permissions.canView) return null;
  const todayKey = dayKey(await getStaffNow());
  const from = parisDateTime(todayKey).toISOString();
  const to = parisDateTime(addDays(todayKey, EXAM_WINDOW_DAYS + 1)).toISOString();
  const loadStudents = can(user, "planning.gerer") || can(user, "planning.modifier");
  const [planning, students] = await Promise.all([getPlanning(from, to), loadStudents ? getPlanningStudents() : Promise.resolve([])]);
  return { planning, students, permissions, todayKey };
});
