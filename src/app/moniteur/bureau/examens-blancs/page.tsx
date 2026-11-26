import type { Metadata } from "next";
import { Suspense } from "react";
import { ExamsTab, ExamsTabSkeleton } from "@/features/moniteur/bureau/exams-tab";
import { parseExamsQuery, type BureauSearchParams } from "@/features/moniteur/bureau/params";
import { PlanningAccess } from "@/features/moniteur/planning-access";

export const metadata: Metadata = {
  title: "Examens blancs · Vue Bureau",
};

type Props = { searchParams: Promise<BureauSearchParams> };

async function Exams({ searchParams }: Props) {
  return <ExamsTab studentId={parseExamsQuery(await searchParams).studentId} />;
}

/** Tab 3 (M7), ?eleve=<id> (preselected from « Rédiger un examen blanc »). The frame shows the access notice. */
export default function BureauExamsPage({ searchParams }: Props) {
  return (
    <Suspense fallback={<ExamsTabSkeleton />}>
      <PlanningAccess denied={null}>
        <Exams searchParams={searchParams} />
      </PlanningAccess>
    </Suspense>
  );
}
