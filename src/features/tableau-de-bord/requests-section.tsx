import { Ban, Check, ClipboardCheck, FileClock, Inbox, MessageSquareShare, RefreshCcwDot, UserX, type LucideIcon } from "lucide-react";
import { Suspense, type ComponentType } from "react";
import { LoadingLabel, Skeleton } from "@/components/ui/skeleton";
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
import { getStaffUser } from "@/lib/api/gestion";
import { getDashboardAlerts } from "@/lib/api/tableau-de-bord";
import { can } from "@/lib/permissions";
import { DashboardCard, DashboardCardHeader, DashboardCardHeaderSkeleton, DashboardCardSkeleton } from "./card-header";
import { RequestsBrowser, type RequestEntry } from "./requests-browser";

/** Anchors of « Demandes à traiter » that the « Alertes à traiter » rows link to (D2, D8). */
export const REQUEST_ANCHORS = {
  lateCancellations: "annulations-tardives",
  fieldCancellations: "annulations-terrain",
  instructorRequests: "demandes-moniteurs",
  syncConflicts: "conflits-synchro",
  evaluations: "evaluations-a-valider",
  noShows: "absences-recentes",
} as const;

const HEADING_ID = "demandes-a-traiter";

type Kind = {
  id: string;
  title: string;
  icon: LucideIcon;
  /** The right its card asks before rendering anything. */
  right: Parameters<typeof can>[1];
  Card: ComponentType;
  Fallback: ComponentType;
  /** The card renders nothing when nothing waits: leave the kind out of the menu then. */
  hiddenWhenClear?: boolean;
  /** What the card's own header said beyond the count (the detail shows it under the title). */
  note?: string;
};

/** The kinds of request in the order of before; each card is unchanged inside. */
const KINDS: Kind[] = [
  { id: REQUEST_ANCHORS.lateCancellations, title: "Justificatifs d'annulation tardive", icon: FileClock, right: "eleves.voir", Card: LateCancellationsCard, Fallback: LateCancellationsCardSkeleton },
  // Cancellations and absences reported from the tablets: the slot to free or reschedule.
  { id: REQUEST_ANCHORS.fieldCancellations, title: "Annulations terrain", icon: Ban, right: "planning.voir", Card: FieldCancellationsCard, Fallback: FieldCancellationsCardSkeleton },
  // Instructors' Bureau and tablets (M8, M12): requests to the secretariat, sync conflicts.
  { id: REQUEST_ANCHORS.instructorRequests, title: "Demandes des moniteurs", icon: MessageSquareShare, right: "planning.voir", Card: InstructorRequestsCard, Fallback: InstructorRequestsCardSkeleton },
  { id: REQUEST_ANCHORS.syncConflicts, title: "Conflits de synchronisation", icon: RefreshCcwDot, right: "planning.voir", Card: SyncConflictsCard, Fallback: SyncConflictsCardSkeleton },
  { id: REQUEST_ANCHORS.evaluations, title: "Évaluations de départ", icon: ClipboardCheck, right: "eleves.voir", Card: EvaluationsToValidateCard, Fallback: EvaluationsToValidateCardSkeleton, hiddenWhenClear: true },
  { id: REQUEST_ANCHORS.noShows, title: "Absences non justifiées", icon: UserX, right: "eleves.voir", Card: RecentNoShowsCard, Fallback: RecentNoShowsCardSkeleton, note: "Heures décomptées." },
];

/**
 * « Demandes à traiter » (D2): the decisions the agency owes. A menu of the kinds the person may
 * see, each with the summary and count of its « Alertes à traiter » row, and the selected kind's
 * card beside it. Reads the session: render inside <Suspense fallback={<RequestsSectionSkeleton />}>.
 */
export async function RequestsSection() {
  const [user, alerts] = await Promise.all([getStaffUser(), getDashboardAlerts()]);
  const entries: RequestEntry[] = KINDS.filter((kind) => can(user, kind.right)).flatMap(({ id, title, icon: Icon, Card, Fallback, hiddenWhenClear, note }) => {
    const alert = alerts.items.find((item) => item.href === `#${id}`);
    if (hiddenWhenClear && !alert) return [];
    return [{
      id,
      title,
      icon: <Icon className="size-3.5" strokeWidth={2.25} />,
      summary: alert?.label ?? null,
      note: note ?? null,
      count: alert?.count ?? 0,
      panel: <Suspense fallback={<Fallback />}><Card /></Suspense>,
    }];
  });
  if (entries.length === 0) return null;
  const waiting = entries.reduce((sum, entry) => sum + entry.count, 0);

  return (
    <DashboardCard labelledBy={HEADING_ID}>
      <DashboardCardHeader
        id={HEADING_ID}
        icon={Inbox}
        title="Demandes à traiter"
        chip={waiting > 0 ? `${waiting} en attente` : undefined}
        action={waiting === 0 && (
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-success">
            <Check aria-hidden className="size-3.5" strokeWidth={2.5} />
            Tout est traité
          </span>
        )}
      />
      <RequestsBrowser entries={entries} labelledBy={HEADING_ID} />
    </DashboardCard>
  );
}

export function RequestsSectionSkeleton() {
  return (
    <DashboardCardSkeleton>
      <LoadingLabel>Chargement des demandes…</LoadingLabel>
      <DashboardCardHeaderSkeleton titleWidth="w-40" chip />
      <div className="grid lg:grid-cols-[17rem_minmax(0,1fr)]">
        <div className="flex flex-col gap-1 border-b border-line bg-subtle/40 p-2 lg:rounded-bl-[11px] lg:border-r lg:border-b-0">
          {[0, 1, 2].map((row) => <Skeleton key={row} className="h-(--button-height) rounded-md" />)}
        </div>
        <div className="p-3">
          <Skeleton className="h-32 rounded-md" />
        </div>
      </div>
    </DashboardCardSkeleton>
  );
}
