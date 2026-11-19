import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/ui/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { ParcoursEyebrow, ParcoursOverview, ParcoursOverviewSkeleton } from "@/features/parcours/parcours-overview";

export const metadata: Metadata = {
  title: "Mon parcours",
};

/**
 * "Mon parcours / Mes trajets" (client's PDF, 4.B and 5): AAC and CS students only. The API answers
 * null for a B student, and the page "not found" (the nav hides the entry).
 */
export default function ParcoursPage() {
  return (
    <>
      <PageHeader
        eyebrow={
          <Suspense fallback={<Skeleton inline className="h-[0.8em] w-56 rounded-md" />}>
            <ParcoursEyebrow />
          </Suspense>
        }
        title="Mon parcours"
        description="Vos étapes avant de conduire avec vos accompagnateurs, puis toutes vos leçons avec l'auto-école."
      />
      <Suspense fallback={<ParcoursOverviewSkeleton />}>
        <ParcoursOverview />
      </Suspense>
    </>
  );
}
