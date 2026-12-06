import Link from "next/link";
import { Building2, ChevronRight, FileText, PlugZap, ReceiptEuro } from "lucide-react";
import type { ReactNode } from "react";
import { LoadingLabel, Skeleton } from "@/components/ui/skeleton";
import { getStaffUser } from "@/lib/api/gestion";
import { getDashboardEInvoicing } from "@/lib/api/tableau-de-bord";
import { dayKey } from "@/lib/format";
import { can } from "@/lib/permissions";
import { listHref } from "../administratif/devis/meta";
import { DashboardCard, DashboardCardHeader, DashboardCardHeaderSkeleton, DashboardCardSkeleton, NotAvailable } from "./card-header";
import { EInvoicingHelp } from "./e-invoicing-help";
import { plural } from "./links";

const HEADING_ID = "tdb-facturation-electronique";

/**
 * « Facturation électronique » (D9, "finances.voir"): an honest placeholder until the connector to
 * SUPER PDP exists (V2). Local counters only — nothing is sent or received; « ? » explains what
 * they will do once connected. The counters about this month's invoices open Devis et factures
 * (with "administratif.gerer"). Render inside <Suspense fallback={<EInvoicingCardSkeleton />}>.
 */
export async function EInvoicingCard() {
  const [data, user] = await Promise.all([getDashboardEInvoicing(), getStaffUser()]);
  if (!data) return null;
  const monthInvoices = can(user, "administratif.gerer")
    ? listHref({ unit: "mois", date: dayKey(data.now), q: "", type: "factures", showCancelled: false })
    : null;

  return (
    <DashboardCard labelledBy={HEADING_ID}>
      <DashboardCardHeader id={HEADING_ID} icon={ReceiptEuro} title="Facturation électronique" action={<EInvoicingHelp />} />
      <div className="grid grid-cols-2 gap-2 px-5 pt-4 sm:px-6">
        <Counter value={data.issuedThisMonth} label="émises ce mois" href={monthInvoices} srAction="ouvrir les factures du mois" />
        <Counter value={data.awaitingResponse} label="en attente de réponse" />
        <Counter value={data.rejected} label="rejetées ou refusées" />
        <Counter
          value={data.received === null ? <NotAvailable label="non disponible tant que la plateforme n'est pas connectée" /> : data.received}
          label="reçues à traiter"
        />
      </div>
      <div className="px-5 pt-2 sm:px-6">
        <EReporting sales={data.eReportingSales} href={monthInvoices} />
      </div>
      <p className="flex items-start gap-2 px-5 pt-3 pb-4 text-sm text-ink-muted sm:px-6">
        <Building2 className="mt-0.5 size-4 shrink-0 text-ink-subtle" aria-hidden />
        {plural(data.proInvoicesReady, "facture professionnelle prête à émettre", "factures professionnelles prêtes à émettre")}
      </p>
      <p className="mt-auto flex items-center gap-2 border-t border-line px-5 py-3.5 text-sm text-ink-muted sm:px-6">
        <PlugZap className="size-4 shrink-0 text-ink-subtle" aria-hidden />
        <span>
          <span className="font-semibold text-ink">SUPER PDP à connecter</span> · suivi local
        </span>
      </p>
    </DashboardCard>
  );
}

function Counter({ value, label, href, srAction }: { value: ReactNode; label: string; href?: string | null; srAction?: string }) {
  const body = (
    <>
      <span className="block text-2xl leading-tight font-extrabold text-ink tabular-nums">{value}</span>
      <span className="mt-0.5 block text-xs font-semibold text-ink-muted">{label}</span>
    </>
  );
  const box = "block min-h-[4.5rem] rounded-2xl border border-line bg-subtle/50 px-3 py-2.5";
  return href ? (
    <Link href={href} className={`${box} transition-colors hover:border-brand/40 hover:bg-brand-soft`}>
      {body}
      {srAction && <span className="sr-only"> : {srAction}</span>}
    </Link>
  ) : (
    <p className={box}>{body}</p>
  );
}

/** « E-reporting · … »: the month's sales to private persons, to check before transmission (nothing is sent). */
function EReporting({ sales, href }: { sales: number; href: string | null }) {
  const text =
    sales === 0 ? (
      "aucune vente à transmettre"
    ) : (
      <>{plural(sales, "vente aux particuliers à vérifier", "ventes aux particuliers à vérifier")}</>
    );
  const body = (
    <>
      <FileText className="size-4 shrink-0 text-ink-subtle" aria-hidden />
      <span className="min-w-0 flex-1">
        <span className="font-bold text-ink">E-reporting</span> · {text}
      </span>
    </>
  );
  const box = "flex min-h-11 items-center gap-2 rounded-2xl border border-line bg-subtle/50 px-3 py-2 text-sm text-ink-muted";
  return href && sales > 0 ? (
    <Link href={href} className={`${box} group transition-colors hover:border-brand/40 hover:bg-brand-soft`}>
      {body}
      <ChevronRight className="size-4 shrink-0 text-ink-subtle group-hover:text-ink" aria-hidden />
      <span className="sr-only"> : ouvrir les factures du mois</span>
    </Link>
  ) : (
    <p className={box}>{body}</p>
  );
}

export function EInvoicingCardSkeleton() {
  return (
    <DashboardCardSkeleton>
      <LoadingLabel>Chargement de la facturation électronique…</LoadingLabel>
      <DashboardCardHeaderSkeleton titleWidth="w-52" />
      <div className="grid grid-cols-2 gap-2 px-5 pt-4 sm:px-6">
        {[0, 1, 2, 3].map((counter) => (
          <Skeleton key={counter} className="h-[4.5rem] rounded-2xl" />
        ))}
      </div>
      <Skeleton className="mx-5 mt-2 h-11 rounded-2xl sm:mx-6" />
      <Skeleton className="mx-5 mt-3 mb-4 h-4 w-60 max-w-full sm:mx-6" />
      <div className="mt-auto border-t border-line px-5 py-4 sm:px-6">
        <Skeleton className="h-4 w-52" />
      </div>
    </DashboardCardSkeleton>
  );
}
