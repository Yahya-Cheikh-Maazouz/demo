import type { Metadata } from "next";
import { Suspense } from "react";
import { parseStudentsQuery, type BureauSearchParams } from "@/features/moniteur/bureau/params";
import { StudentsTab, StudentsTabSkeleton } from "@/features/moniteur/bureau/students-tab";
import { PlanningAccess } from "@/features/moniteur/planning-access";

export const metadata: Metadata = {
  title: "Mes élèves · Vue Bureau",
};

type Props = { searchParams: Promise<BureauSearchParams> };

async function Students({ searchParams }: Props) {
  return <StudentsTab query={parseStudentsQuery(await searchParams)} />;
}

/** Tab 2 (M6), ?q=<search>&eleve=<id>. The frame shows the access notice. */
export default function BureauStudentsPage({ searchParams }: Props) {
  return (
    <Suspense fallback={<StudentsTabSkeleton />}>
      <PlanningAccess denied={null}>
        <Students searchParams={searchParams} />
      </PlanningAccess>
    </Suspense>
  );
}
