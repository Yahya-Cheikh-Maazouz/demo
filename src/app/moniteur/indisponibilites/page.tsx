import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/ui/page-header";
import { UnavailabilityRequests, UnavailabilityRequestsSkeleton } from "@/features/moniteur/bureau/unavailability-requests";
import { InstructorFeedbackProvider, InstructorFeedbackRegion } from "@/features/moniteur/feedback";
import { LeavesList, LeavesListSkeleton } from "@/features/moniteur/leaves-section";
import { PlanningAccess } from "@/features/moniteur/planning-access";

export const metadata: Metadata = {
  title: "Indisponibilités",
};

/**
 * Leaves of the instructor (client feedback of 23 Nov 2026, M8): a request to the secretariat,
 * which validates it and blocks the period; my requests; then the leaves on the planning (the
 * ones the instructor declared directly before can still be deleted until they start).
 */
export default function InstructorLeavesPage() {
  return (
    <>
      <PageHeader
        eyebrow="Indisponibilités"
        title="Mes indisponibilités"
        description="Congés, rendez-vous, formation : demandez au secrétariat de bloquer la période. Une fois validée, les élèves ne peuvent plus la réserver."
      />
      <div className="space-y-8">
        <Suspense fallback={<UnavailabilityRequestsSkeleton />}>
          <PlanningAccess>
            <UnavailabilityRequests />
          </PlanningAccess>
        </Suspense>

        <section aria-labelledby="indispos-a-venir">
          <h2 id="indispos-a-venir" className="mb-3 text-lg font-extrabold tracking-[-0.02em] text-ink">
            Sur mon planning
          </h2>
          <InstructorFeedbackProvider>
            <InstructorFeedbackRegion />
            <Suspense fallback={<LeavesListSkeleton />}>
              <PlanningAccess denied={null}>
                <LeavesList />
              </PlanningAccess>
            </Suspense>
          </InstructorFeedbackProvider>
        </section>
      </div>
    </>
  );
}
