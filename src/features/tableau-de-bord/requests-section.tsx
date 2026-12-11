import { ChevronDown } from "lucide-react";
import { Suspense, type ReactNode } from "react";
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
    <div id={id} className="flex min-w-0 flex-col scroll-mt-20 *:flex-1 empty:hidden lg:scroll-mt-6">
      {children}
    </div>
  );
}

function RequestsTitle() {
  return (
    <h2 id="demandes-a-traiter" className="text-base leading-tight font-semibold tracking-[-0.02em] text-ink">
      Demandes à traiter
    </h2>
  );
}

/**
 * « Demandes à traiter » (D2): the decisions the agency owes, the home's cards of before, unchanged
 * inside and in the same order, each in its own <Suspense> and under its anchor.
 */
export function RequestsSection() {
  return (
    // shortcut: the « Alertes à traiter » rows (#fragment links) open this fold through the browser's native auto-expand of <details>; add a hashchange opener if a browser without it is reported.
    <details className="group rounded-2xl border border-line/80 bg-surface shadow-card">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 rounded-2xl px-3 py-2 focus-visible:outline-2 focus-visible:outline-brand [&::-webkit-details-marker]:hidden">
        <RequestsTitle />
        <span className="flex items-center gap-1 text-sm font-semibold text-brand">
          <span className="group-open:hidden">Afficher</span>
          <span className="hidden group-open:inline">Masquer</span>
          <ChevronDown className="size-4 transition-transform duration-150 ease-out group-open:rotate-180" aria-hidden />
        </span>
      </summary>
      {/* Rows of aligned cards, as on the rest of the dashboard. */}
      <div className="grid gap-2 px-2 pb-2 lg:grid-cols-3">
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
  );
}

export function RequestsSectionSkeleton() {
  return (
    <div className="flex min-h-11 items-center rounded-2xl border border-line/80 bg-surface px-3 py-2 shadow-card">
      <RequestsTitle />
    </div>
  );
}
