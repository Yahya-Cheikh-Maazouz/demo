import type { Metadata } from "next";
import { Suspense } from "react";
import { parseWeekQuery, type BureauSearchParams } from "@/features/moniteur/bureau/params";
import { WeekPlanning, WeekPlanningSkeleton } from "@/features/moniteur/bureau/week-planning";
import { PlanningAccess } from "@/features/moniteur/planning-access";

export const metadata: Metadata = {
  title: "Planning & préparation · Vue Bureau",
};

type Props = { searchParams: Promise<BureauSearchParams> };

async function Week({ searchParams }: Props) {
  return <WeekPlanning query={parseWeekQuery(await searchParams)} />;
}

/** Tab 1 (M5), ?semaine=YYYY-MM-DD&filtre=a-preparer|cloturees&lecon=<id>. The frame shows the access notice. */
export default function BureauPlanningPage({ searchParams }: Props) {
  return (
    <Suspense fallback={<WeekPlanningSkeleton />}>
      <PlanningAccess denied={null}>
        <Week searchParams={searchParams} />
      </PlanningAccess>
    </Suspense>
  );
}
