import type { Metadata } from "next";
import { Suspense } from "react";
import { PlanningAccess } from "@/features/moniteur/planning-access";
import { TerrainLessonRoute } from "@/features/moniteur/terrain/lesson-route";
import { LessonSheetSkeleton } from "@/features/moniteur/terrain/lesson-sheet-skeleton";

export const metadata: Metadata = {
  title: "Fiche de séance",
};

/**
 * « Fiche de séance » of the Terrain view (client feedback of 23 Nov 2026, M11): student card,
 * session goal, 1. Séance & livret REMC, 2. Schémas, 3. Évaluation & examen blanc, 4. Clôturer &
 * signer. Works offline from the tablet's local copy. Own lessons only (404 otherwise).
 */
export default function InstructorLessonPage({ params }: PageProps<"/moniteur/lecons/[id]">) {
  return (
    <Suspense fallback={<LessonSheetSkeleton />}>
      <PlanningAccess>
        <TerrainLessonRoute id={params.then((p) => p.id)} />
      </PlanningAccess>
    </Suspense>
  );
}
