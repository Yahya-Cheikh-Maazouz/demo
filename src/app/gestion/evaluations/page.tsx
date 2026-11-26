import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/ui/page-header";
import { EvaluationsOverviewContent, EvaluationsOverviewSkeleton } from "@/features/evaluation/staff/evaluations-overview";

export const metadata: Metadata = { title: "Évaluations de départ" };

/**
 * Starting evaluations of the school (v3): à réaliser, terminées (the student's signature
 * expected), signées (to validate after the practical part), validées, and the read-only library of
 * templates per licence category. Validation, reset and « Préparer le devis » happen in the
 * student file (the quote also from here).
 */
export default function EvaluationsPage() {
  return (
    <>
      <PageHeader
        eyebrow="Formation"
        title="Évaluations de départ"
        description="Le questionnaire que chaque élève passe puis signe avant sa formation : sa signature déverrouille le contrat et permet de préparer le devis, vous validez la fiche après le bilan pratique."
      />
      <Suspense fallback={<EvaluationsOverviewSkeleton />}>
        <EvaluationsOverviewContent />
      </Suspense>
    </>
  );
}
