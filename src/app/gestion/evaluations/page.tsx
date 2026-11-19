import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/ui/page-header";
import { EvaluationsOverviewContent, EvaluationsOverviewSkeleton } from "@/features/evaluation/staff/evaluations-overview";

export const metadata: Metadata = { title: "Évaluations de départ" };

/**
 * Starting evaluations of the school: to validate, to take, validated, and the read-only library
 * of questionnaire templates per licence category. Validation and reset happen in the student file.
 */
export default function EvaluationsPage() {
  return (
    <>
      <PageHeader
        eyebrow="Formation"
        title="Évaluations de départ"
        description="Le questionnaire que chaque élève passe avant sa formation : vous le validez et le signez, puis il sert de base au devis et au contrat."
      />
      <Suspense fallback={<EvaluationsOverviewSkeleton />}>
        <EvaluationsOverviewContent />
      </Suspense>
    </>
  );
}
