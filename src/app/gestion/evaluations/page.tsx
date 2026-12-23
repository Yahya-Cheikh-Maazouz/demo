import type { Metadata } from "next";
import { Suspense } from "react";
import { EvaluationsOverviewContent, EvaluationsOverviewSkeleton } from "@/features/evaluation/staff/evaluations-overview";

export const metadata: Metadata = { title: "Évaluations de départ" };

/**
 * « Évaluation de départ » of the gérant's menu: start an evaluation, consult and send the saved ones,
 * follow the students who still have to answer or sign, and the read-only library of templates.
 * `?q=&etat=&permis=` searches both lists.
 */
export default function EvaluationsPage({ searchParams }: PageProps<"/gestion/evaluations">) {
  return (
    <Suspense fallback={<EvaluationsOverviewSkeleton />}>
      <EvaluationsOverviewContent searchParams={searchParams} />
    </Suspense>
  );
}
