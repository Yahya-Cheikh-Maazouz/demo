import { BellRing } from "lucide-react";
import { LoadingLabel, Skeleton } from "@/components/ui/skeleton";
import { getStaffUser } from "@/lib/api/gestion";
import { getDashboardAlerts } from "@/lib/api/tableau-de-bord";
import { AlertRows } from "./alerts-list";
import { CardFooterLink, DashboardCard, DashboardCardHeader, DashboardCardHeaderSkeleton, DashboardCardSkeleton } from "./card-header";
import { openableHref } from "./links";

const HEADING_ID = "tdb-alertes";

/**
 * « Alertes à traiter » (D8): what the agency should look at today — files with an overdue
 * amount, students without a lesson for 4 weeks, technical inspections, free hours next week,
 * students ready without an exam, and one row per non-empty « Demandes à traiter » card (link to
 * its anchor on the page). Rows with people or vehicles behind them open a dialog listing them.
 * Each row has its own right (the API leaves out the others); footer « Rendez-vous du jour (N) »
 * with "planning.voir". Render inside <Suspense fallback={<AlertsCardSkeleton />}>.
 */
export async function AlertsCard() {
  const [alerts, user] = await Promise.all([getDashboardAlerts(), getStaffUser()]);
  if (!alerts) return null;
  const items = alerts.items.map((item) => ({
    ...item,
    details: item.details.map((detail) => ({ ...detail, href: openableHref(user, detail.href) })),
  }));

  return (
    <DashboardCard labelledBy={HEADING_ID}>
      <DashboardCardHeader
        id={HEADING_ID}
        icon={BellRing}
        title="Alertes à traiter"
        chip={items.length > 0 ? items.length : undefined}
        chipLabel={items.length > 1 ? "alertes" : "alerte"}
      />
      <AlertRows items={items} />
      {alerts.todayAppointments !== null && (
        <CardFooterLink href={alerts.todayHref} srSuffix=": ouvrir le planning du jour">
          Rendez-vous du jour ({alerts.todayAppointments})
        </CardFooterLink>
      )}
    </DashboardCard>
  );
}

export function AlertsCardSkeleton() {
  return (
    <DashboardCardSkeleton>
      <LoadingLabel>Chargement des alertes…</LoadingLabel>
      <DashboardCardHeaderSkeleton titleWidth="w-40" chip />
      <div className="mt-3 divide-y divide-line">
        {[0, 1, 2, 3, 4].map((row) => (
          <div key={row} className="flex min-h-12 items-center gap-3 px-5 py-2.5 sm:px-6">
            <Skeleton className="h-6 w-24 shrink-0 rounded-md" />
            <Skeleton className="h-4 flex-1" />
            <Skeleton className="size-4 shrink-0" />
          </div>
        ))}
      </div>
      <div className="mt-auto border-t border-line px-5 py-4 sm:px-6">
        <Skeleton className="h-4 w-44" />
      </div>
    </DashboardCardSkeleton>
  );
}
