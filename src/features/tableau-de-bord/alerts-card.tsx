import Link from "next/link";
import { BellRing } from "lucide-react";
import { LoadingLabel, Skeleton } from "@/components/ui/skeleton";
import { getStaffUser } from "@/lib/api/gestion";
import { getDashboardAlerts } from "@/lib/api/tableau-de-bord";
import { AlertRows } from "./alerts-list";
import { DashboardCard, DashboardCardHeader, DashboardCardHeaderSkeleton, DashboardCardSkeleton } from "./card-header";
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
        action={alerts.todayAppointments !== null && (
          <Link href={alerts.todayHref} className="inline-flex min-h-6 items-center rounded-sm text-xs font-semibold text-brand underline-offset-2 hover:underline focus-visible:underline">
            Rendez-vous du jour · {alerts.todayAppointments}<span className="sr-only"> : ouvrir le planning du jour</span>
          </Link>
        )}
        chipLabel={items.length > 1 ? "alertes" : "alerte"}
      />
      <AlertRows items={items} />
    </DashboardCard>
  );
}

export function AlertsCardSkeleton() {
  return (
    <DashboardCardSkeleton>
      <LoadingLabel>Chargement des alertes…</LoadingLabel>
      <DashboardCardHeaderSkeleton titleWidth="w-40" chip />
      <div className="mt-1.5 divide-y divide-line">
        {[0, 1, 2, 3, 4].map((row) => (
          <div key={row} className="flex items-center gap-2 px-3 py-1">
            <Skeleton className="h-6 w-24 shrink-0 rounded-md" />
            <Skeleton className="h-4 flex-1" />
          </div>
        ))}
      </div>
    </DashboardCardSkeleton>
  );
}
