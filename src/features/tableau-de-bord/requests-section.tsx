import { Suspense, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import {
  EvaluationsToValidateCard,
  EvaluationsToValidateCardSkeleton,
} from "@/features/evaluation/staff/evaluations-to-validate";
import { SyncConflictsCard, SyncConflictsCardSkeleton } from "@/features/moniteur/staff/conflicts-card";
import { FieldCancellationsCard, FieldCancellationsCardSkeleton } from "@/features/moniteur/staff/field-cancellations-card";
import { InstructorRequestsCard, InstructorRequestsCardSkeleton } from "@/features/moniteur/staff/requests-card";
import {
  LateCancellationsCard,
  LateCancellationsCardSkeleton,
  RecentNoShowsCard,
  RecentNoShowsCardSkeleton,
} from "@/features/planning/staff/todo-cards";

/**
 * Anchors of « Demandes à traiter » that the « Alertes à traiter » rows link to (D2, D8). A card
 * the person may not see renders nothing: its anchor collapses (`empty:hidden`).
 */
export const REQUEST_ANCHORS = {
  lateCancellations: "annulations-tardives",
  fieldCancellations: "annulations-terrain",
  instructorRequests: "demandes-moniteurs",
  syncConflicts: "conflits-synchro",
  evaluations: "evaluations-a-valider",
  noShows: "absences-recentes",
} as const;

function Anchor({ id, children }: { id: string; children: ReactNode }) {
  return (
    <div id={id} className="flex h-full min-w-0 flex-col scroll-mt-20 empty:hidden lg:scroll-mt-6">
      {children}
    </div>
  );
}

function RequestsTitle() {
  return (
    <div>
      <h2 id="demandes-a-traiter" className="text-xl leading-tight font-extrabold tracking-[-0.02em] text-ink sm:text-2xl">
        Demandes à traiter
      </h2>
      <p className="mt-1 text-sm text-ink-muted">Les demandes des élèves et des moniteurs qui attendent une décision de l&apos;agence.</p>
    </div>
  );
}

/**
 * « Demandes à traiter » (D2): the decisions the agency owes, the home's cards of before, unchanged
 * inside and in the same order, each in its own <Suspense> and under its anchor.
 */
export function RequestsSection() {
  return (
    <section aria-labelledby="demandes-a-traiter">
      {/* Folded by default so the dashboard reads in one screen; an alert's link opens it on its card. */}
      <details className="group/requests">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-4 rounded-2xl py-2 [&::-webkit-details-marker]:hidden">
          <RequestsTitle />
          <span className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-xl px-3 text-sm font-bold text-brand hover:bg-brand-soft">
            <span className="group-open/requests:hidden">Afficher</span>
            <span className="hidden group-open/requests:inline">Masquer</span>
            <ChevronDown className="size-4 transition-transform group-open/requests:rotate-180 motion-reduce:transition-none" aria-hidden />
          </span>
        </summary>
        <div className="mt-3 grid items-stretch gap-4 xl:grid-cols-2 xl:[&>div:has(details[open])]:col-span-full">
            <Anchor id={REQUEST_ANCHORS.lateCancellations}>
              <Suspense fallback={<LateCancellationsCardSkeleton />}>
                <LateCancellationsCard />
              </Suspense>
            </Anchor>
            {/* Cancellations and absences reported from the tablets: the slot to free or reschedule. */}
            <Anchor id={REQUEST_ANCHORS.fieldCancellations}>
              <Suspense fallback={<FieldCancellationsCardSkeleton />}>
                <FieldCancellationsCard />
              </Suspense>
            </Anchor>
            {/* Instructors' Bureau and tablets (M8, M12): requests to the secretariat, sync conflicts. */}
            <Anchor id={REQUEST_ANCHORS.instructorRequests}>
              <Suspense fallback={<InstructorRequestsCardSkeleton />}>
                <InstructorRequestsCard />
              </Suspense>
            </Anchor>
            <Anchor id={REQUEST_ANCHORS.syncConflicts}>
              <Suspense fallback={<SyncConflictsCardSkeleton />}>
                <SyncConflictsCard />
              </Suspense>
            </Anchor>
            <Anchor id={REQUEST_ANCHORS.evaluations}>
              <Suspense fallback={<EvaluationsToValidateCardSkeleton />}>
                <EvaluationsToValidateCard />
              </Suspense>
            </Anchor>
            <Anchor id={REQUEST_ANCHORS.noShows}>
              <Suspense fallback={<RecentNoShowsCardSkeleton />}>
                <RecentNoShowsCard />
              </Suspense>
            </Anchor>
        </div>
      </details>
    </section>
  );
}

export function RequestsSectionSkeleton() {
  return (
    <div className="py-2">
      <RequestsTitle />
    </div>
  );
}
