import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/ui/page-header";
import { EvaluationSection, EvaluationSectionSkeleton } from "@/features/evaluation/evaluation-section";

export const metadata: Metadata = {
  title: "Évaluation de départ",
};

/**
 * Starting evaluation (article R. 213-3 du Code de la route): the questionnaire of the student's
 * licence, taken once from this space, then the locked synthesis and, once the school has validated
 * and signed it, the printable bilan.
 */
export default function EvaluationPage() {
  return (
    <div className="max-w-5xl">
      <PageHeader
        eyebrow="Mon espace"
        title="Évaluation de départ"
        description="Un questionnaire pour estimer le volume de formation dont vous aurez besoin."
      />

      <Suspense fallback={<EvaluationSectionSkeleton />}>
        <EvaluationSection />
      </Suspense>
    </div>
  );
}
