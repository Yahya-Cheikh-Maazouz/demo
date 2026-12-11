import { LoadingLabel, Skeleton } from "@/components/ui/skeleton";
import { agendaHref, ALL_INSTRUCTORS } from "@/features/planning/agenda/agenda-range";
import { getStaffUser } from "@/lib/api/gestion";
import {
  getDashboardFirstAttempts,
  getDashboardKpis,
  getDashboardMonthInvoices,
  getDashboardOverdueInvoices,
  getDashboardPendingCollections,
} from "@/lib/api/tableau-de-bord";
import { dayKey } from "@/lib/format";
import { can } from "@/lib/permissions";
import { SURFACE } from "./card-header";
import { KpiGrid } from "./kpi-dialogs";
import { KPI_GRID } from "./labels";

/**
 * The six indicators of the dashboard (D5): Chiffre d'affaires du mois, Réussite au premier
 * passage, Remplissage du planning, Encaissements en attente, Élèves actifs, Impayés. A tile whose
 * part is null (right missing) is left out and the grid reflows. The lists of the four dialogs are
 * read with the figures, so a tile opens at once. Reads the session: render inside <Suspense>.
 */
export async function KpiTiles() {
  const [kpis, user] = await Promise.all([getDashboardKpis(), getStaffUser()]);
  const [monthInvoices, firstAttempts, pendingCollections, overdueInvoices] = await Promise.all([
    kpis.revenueMonth ? getDashboardMonthInvoices() : Promise.resolve(null),
    kpis.firstAttempt ? getDashboardFirstAttempts() : Promise.resolve(null),
    kpis.pendingCollections ? getDashboardPendingCollections() : Promise.resolve(null),
    kpis.overdue ? getDashboardOverdueInvoices() : Promise.resolve(null),
  ]);
  const shown = [kpis.revenueMonth, kpis.firstAttempt, kpis.planningFill, kpis.pendingCollections, kpis.activeStudents, kpis.overdue];
  if (shown.every((part) => part === null)) return null;

  return (
    <KpiGrid
      kpis={kpis}
      lists={{ monthInvoices, firstAttempts, pendingCollections, overdueInvoices }}
      weekHref={agendaHref({ view: "semaine", date: dayKey(kpis.now), instructor: ALL_INSTRUCTORS, motif: null, rdv: null })}
      // The rows link to pages the person may open only.
      rights={{ documents: can(user, "administratif.gerer"), students: can(user, "eleves.voir"), planning: can(user, "planning.voir") }}
    />
  );
}

/** Six tiles of the real size (two columns on a phone, three from `sm`, one row from `xl`). */
export function KpiTilesSkeleton() {
  return (
    <div className={KPI_GRID}>
      <LoadingLabel>Chargement des indicateurs…</LoadingLabel>
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className={`${SURFACE} flex min-w-0 flex-col border-l-[3px] px-3 py-2`}>
          <Skeleton className="h-4 w-28 max-w-full" />
          <Skeleton className="my-1 h-6 w-20" />
          <Skeleton className="mt-auto h-4 w-32 max-w-full" />
        </div>
      ))}
    </div>
  );
}
