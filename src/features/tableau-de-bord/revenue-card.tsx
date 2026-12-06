import Link from "next/link";
import { ArrowRight, Landmark } from "lucide-react";
import { LoadingLabel, Skeleton } from "@/components/ui/skeleton";
import { getStaffUser } from "@/lib/api/gestion";
import { getDashboardRevenue6Months } from "@/lib/api/tableau-de-bord";
import { formatCurrency } from "@/lib/format";
import { can } from "@/lib/permissions";
import { LIST_PATH, listHref } from "../administratif/devis/meta";
import { DashboardCard, DashboardCardHeader, DashboardCardHeaderSkeleton, DashboardCardSkeleton } from "./card-header";
import { PLOT_HEIGHT } from "./chart-parts";
import { RevenueChart } from "./revenue-chart";

const HEADING_ID = "tdb-chiffre-affaires";

/**
 * « Chiffre d'affaires · 6 mois » (D12, "finances.voir"): invoiced TTC and collected, the current
 * month and the five before; a month opens its invoices and payments. « Finances → » goes to
 * Devis et factures (no finance page yet), with "administratif.gerer" like the invoice links.
 * Render inside <Suspense fallback={<RevenueCardSkeleton />}>.
 */
export async function RevenueCard() {
  const [data, user] = await Promise.all([getDashboardRevenue6Months(), getStaffUser()]);
  if (!data) return null;
  const canOpenDocuments = can(user, "administratif.gerer");
  const monthListHrefs = canOpenDocuments
    ? Object.fromEntries(
        data.months.map((m) => [m.month, listHref({ unit: "mois", date: `${m.month}-01`, q: "", type: "factures", showCancelled: false })]),
      )
    : null;
  const current = data.months.at(-1);

  return (
    <DashboardCard labelledBy={HEADING_ID}>
      <DashboardCardHeader
        id={HEADING_ID}
        icon={Landmark}
        title="Chiffre d'affaires · 6 mois"
        action={
          canOpenDocuments ? (
            <Link
              href={LIST_PATH}
              className="inline-flex h-11 items-center gap-1.5 rounded-xl px-3 text-sm font-bold text-brand transition-colors hover:bg-brand-soft"
            >
              Finances<span className="sr-only"> : devis et factures</span>
              <ArrowRight className="size-4" aria-hidden />
            </Link>
          ) : undefined
        }
      />
      {current && (
        <p className="px-5 pt-1.5 text-sm text-ink-muted sm:pl-18">
          {current.label.charAt(0).toUpperCase() + current.label.slice(1)} : <strong className="font-bold text-ink">{formatCurrency(current.invoicedTtc)}</strong>{" "}
          facturés TTC · <strong className="font-bold text-ink">{formatCurrency(current.collected)}</strong> encaissés
        </p>
      )}
      <RevenueChart months={data.months} monthListHrefs={monthListHrefs} />
    </DashboardCard>
  );
}

export function RevenueCardSkeleton() {
  return (
    <DashboardCardSkeleton>
      <LoadingLabel>Chargement du chiffre d&apos;affaires…</LoadingLabel>
      <DashboardCardHeaderSkeleton titleWidth="w-60" />
      <Skeleton className="mx-5 mt-2 h-4 w-72 max-w-[calc(100%-2.5rem)] sm:ml-18" />
      <div className="px-5 pt-5 pb-5 sm:px-6">
        <Skeleton className={`${PLOT_HEIGHT} w-full rounded-xl`} />
        <Skeleton className="mt-2 h-3 w-full" />
        <Skeleton className="mt-4 h-4 w-48" />
      </div>
    </DashboardCardSkeleton>
  );
}
