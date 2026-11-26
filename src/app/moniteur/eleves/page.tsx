import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/ui/page-header";
import { PlanningAccess } from "@/features/moniteur/planning-access";
import { TerrainStudents, TerrainStudentsSkeleton } from "@/features/moniteur/terrain/terrain-students";

export const metadata: Metadata = {
  title: "Mes élèves",
};

/**
 * « Vue Terrain · Mes élèves »: the students of the tablet's copy (yesterday to J+7), offline too:
 * balance light, hours réalisées / évaluées, REMC, last schemas, the next lesson's sheet. The full
 * file is the Bureau's « Mes élèves » (online).
 */
export default function InstructorTerrainStudentsPage() {
  return (
    // data-terrain-wide: the shell gives the Terrain screens the width of a tablet.
    <div data-terrain="" data-terrain-wide="" className="@container">
      <PageHeader
        eyebrow="Vue Terrain"
        title="Mes élèves"
        description="Vos élèves de la semaine, enregistrés sur la tablette : consultables même sans réseau."
      />
      <Suspense fallback={<TerrainStudentsSkeleton />}>
        <PlanningAccess>
          <TerrainStudents />
        </PlanningAccess>
      </Suspense>
    </div>
  );
}
