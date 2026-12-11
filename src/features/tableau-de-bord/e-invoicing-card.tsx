import Link from "next/link";
import { Building2, FileText, PlugZap, ReceiptEuro } from "lucide-react";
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
      {/* The four counters take the height the card is given by its row. */}
      <div className="grid flex-1 auto-rows-fr grid-cols-2 gap-1 px-3 pt-1.5">
        <Counter value={data.issuedThisMonth} label="émises ce mois" href={monthInvoices} srAction="ouvrir les factures du mois" />
        <Counter value={data.awaitingResponse} label="en attente de réponse" />
        <Counter value={data.rejected} label="rejetées ou refusées" />
        <Counter
          value={data.received === null ? <NotAvailable label="non disponible tant que la plateforme n'est pas connectée" /> : data.received}
          label="reçues à traiter"
        />
      </div>
      <div className="px-3 pt-1">
        <EReporting sales={data.eReportingSales} href={monthInvoices} />
      </div>
      <p className="flex items-start gap-2 px-3 py-1 text-xs text-ink-muted">
        <Building2 className="mt-0.5 size-4 shrink-0 text-ink-subtle" aria-hidden />
        {plural(data.proInvoicesReady, "facture professionnelle prête à émettre", "factures professionnelles prêtes à émettre")}
      </p>
      <p className="flex items-center gap-2 border-t border-line px-3 py-1 text-xs text-ink-muted">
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
      <span className="text-2xl leading-7 font-extrabold tracking-[-0.02em] text-ink tabular-nums">{value}</span>
      <span className="text-xs leading-tight font-semibold text-ink-muted">{label}</span>
    </>
  );
  const box = "flex flex-col justify-center gap-0.5 rounded-lg border border-line bg-subtle/50 px-2.5 py-1.5";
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
  const box = "flex items-center gap-1.5 rounded-lg border border-line bg-subtle/50 px-2 py-1 text-xs text-ink-muted";
  return href && sales > 0 ? (
    <Link href={href} className={`${box} group transition-colors hover:border-brand/40 hover:bg-brand-soft`}>
      {body}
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
      <div className="grid grid-cols-2 gap-1 px-3 pt-1.5">
        {[0, 1, 2, 3].map((counter) => (
          <Skeleton key={counter} className="h-7 rounded-xl" />
        ))}
      </div>
      <Skeleton className="mx-3 mt-2 h-8 rounded-lg" />
      <Skeleton className="mx-3 mt-1.5 mb-3 h-4 w-60 max-w-full" />
      <div className="mt-auto border-t border-line px-3 py-1.5">
        <Skeleton className="h-4 w-52" />
      </div>
    </DashboardCardSkeleton>
  );
}
