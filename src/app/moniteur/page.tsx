import type { Metadata } from "next";
import { Suspense } from "react";
import { PlanningAccess } from "@/features/moniteur/planning-access";
import { parseDayParam } from "@/features/moniteur/terrain/model";
import { TerrainDaySkeleton } from "@/features/moniteur/terrain/terrain-day";
import { TerrainDayRoute } from "@/features/moniteur/terrain/terrain-day-route";

export const metadata: Metadata = {
  // A layout's title template only applies to its child segments, not to its own page.
  title: { absolute: "Ma journée · Espace moniteur" },
};

/**
 * « Vue Terrain · Ma journée » (?date=YYYY-MM-DD), the PWA's start page on the tablet or the phone:
 * ‹ Hier · Aujourd'hui (N h de conduite) · Demain ›, « + RDV », the lessons in big cards and the free
 * gaps. Works from the tablet's local copy when offline (client feedback of 23 Nov 2026, M10).
 */
export default function InstructorDayPage({ searchParams }: PageProps<"/moniteur">) {
  return (
    <Suspense fallback={<TerrainDaySkeleton />}>
      <PlanningAccess>
        <TerrainDayRoute date={searchParams.then(parseDayParam)} />
      </PlanningAccess>
    </Suspense>
  );
}
