import type { Metadata } from "next";
import { Suspense } from "react";
import { EvaluationSection, EvaluationSectionSkeleton } from "@/features/evaluation/evaluation-section";

export const metadata: Metadata = {
  title: "Évaluation de départ",
};

/**
 * Starting evaluation (article R. 213-3 du Code de la route), after the client's prototype of
 * 22 Nov 2026: the introduction, the questionnaire in 4 steps (5 for AAC / CS), taken once, then
 * the recommended path and the evaluation sheet the student signs (contract unlocked), and the
 * printable sheet. Each screen carries its own eyebrow and <h1>, as in the prototype.
 */
export default function EvaluationPage() {
  return (
    <div className="mx-auto max-w-5xl pt-2 lg:pt-4">
      <Suspense fallback={<EvaluationSectionSkeleton />}>
        <EvaluationSection />
      </Suspense>
    </div>
  );
}
