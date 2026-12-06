import { UsersRound } from "lucide-react";
import { LoadingLabel, Skeleton } from "@/components/ui/skeleton";
import { getDashboardStudentStatuses } from "@/lib/api/tableau-de-bord";
import { DashboardCard, DashboardCardHeader, DashboardCardHeaderSkeleton, DashboardCardSkeleton } from "./card-header";
import { StudentStatusesBreakdown } from "./student-statuses-breakdown";

const HEADING_ID = "tdb-eleves-statuts";

/**
 * « Élèves en cours par statut » (D11, "eleves.voir"): one status per active file (the API's
 * pipeline rule), a segmented bar and its legend; a status opens the list of its students. Footer
 * « Permis obtenus sur 12 mois ». Render inside <Suspense fallback={<StudentStatusesCardSkeleton />}>.
 */
export async function StudentStatusesCard() {
  const data = await getDashboardStudentStatuses();
  if (!data) return null;
  return (
    <DashboardCard labelledBy={HEADING_ID}>
      <DashboardCardHeader id={HEADING_ID} icon={UsersRound} title="Élèves en cours par statut" />
      <p className="flex items-baseline gap-2 px-5 pt-4 sm:px-6">
        <span className="text-4xl leading-none font-extrabold tracking-[-0.03em] text-ink">{data.total}</span>
        <span className="text-sm text-ink-muted">{data.total > 1 ? "élèves et prospects" : "élève ou prospect"}</span>
      </p>
      <StudentStatusesBreakdown statuses={data.statuses} total={data.total} />
      <p className="mt-auto flex items-center justify-between gap-3 border-t border-line px-5 py-3.5 text-sm sm:px-6">
        <span className="text-ink-muted">Permis obtenus sur 12 mois</span>
        <span className="font-bold text-ink tabular-nums">{data.licencesLast12Months}</span>
      </p>
    </DashboardCard>
  );
}

export function StudentStatusesCardSkeleton() {
  return (
    <DashboardCardSkeleton>
      <LoadingLabel>Chargement des élèves par statut…</LoadingLabel>
      <DashboardCardHeaderSkeleton titleWidth="w-56" />
      <div className="px-5 pt-4 sm:px-6">
        <Skeleton className="h-9 w-48" />
        <Skeleton className="mt-3 h-2 w-full rounded-full" />
        <div className="mt-4 grid gap-x-6 sm:grid-cols-2">
          {[0, 1, 2, 3, 4].map((row) => (
            <div key={row} className="flex min-h-11 items-center gap-2.5">
              <Skeleton className="size-2.5 rounded-full" />
              <Skeleton className="h-4 flex-1" />
              <Skeleton className="h-4 w-5" />
            </div>
          ))}
        </div>
      </div>
      <div className="mt-auto border-t border-line px-5 py-4 sm:px-6">
        <Skeleton className="h-4 w-48" />
      </div>
    </DashboardCardSkeleton>
  );
}
