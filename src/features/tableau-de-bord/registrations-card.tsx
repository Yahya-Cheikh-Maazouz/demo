import { UserPlus } from "lucide-react";
import { LoadingLabel, Skeleton } from "@/components/ui/skeleton";
import { getDashboardRegistrations } from "@/lib/api/tableau-de-bord";
import { DashboardCard, DashboardCardHeader, DashboardCardHeaderSkeleton, DashboardCardSkeleton } from "./card-header";
import { PLOT_HEIGHT } from "./chart-parts";
import { RegistrationsChart } from "./registrations-chart";

const HEADING_ID = "tdb-inscriptions";

/**
 * « Inscriptions par mois » (D12, "eleves.voir"): the files opened each month of the current year;
 * a click on a month lists its students. Render inside <Suspense fallback={<RegistrationsCardSkeleton />}>.
 */
export async function RegistrationsCard() {
  const data = await getDashboardRegistrations();
  if (!data) return null;
  return (
    <DashboardCard labelledBy={HEADING_ID}>
      <DashboardCardHeader id={HEADING_ID} icon={UserPlus} title="Inscriptions par mois" chip={data.year} chipLabel="(année en cours)" />
      <RegistrationsChart year={data.year} months={data.months} />
    </DashboardCard>
  );
}

export function RegistrationsCardSkeleton() {
  return (
    <DashboardCardSkeleton>
      <LoadingLabel>Chargement des inscriptions par mois…</LoadingLabel>
      <DashboardCardHeaderSkeleton titleWidth="w-48" chip />
      <div className="px-5 pt-5 pb-5 sm:px-6">
        <Skeleton className={`${PLOT_HEIGHT} w-full rounded-xl`} />
        <Skeleton className="mt-2 h-3 w-full" />
      </div>
    </DashboardCardSkeleton>
  );
}
