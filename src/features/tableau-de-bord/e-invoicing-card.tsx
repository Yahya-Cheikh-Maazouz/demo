import Link from "next/link";
import { ArrowRight, Building2, FileText, PlugZap, ReceiptEuro } from "lucide-react";
import type { ReactNode } from "react";
import { LoadingLabel, Skeleton } from "@/components/ui/skeleton";
import { getStaffUser } from "@/lib/api/gestion";
import { getDashboardEInvoicing } from "@/lib/api/tableau-de-bord";
import { dayKey } from "@/lib/format";
import { can } from "@/lib/permissions";
import { listHref } from "../administratif/devis/meta";
import { DashboardCard, DashboardCardHeader, DashboardCardHeaderSkeleton, DashboardCardSkeleton } from "./card-header";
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
      <div className="grid flex-1 content-start gap-2 px-3 py-2">
        <InvoiceSummary count={data.issuedThisMonth} href={monthInvoices} />
        <dl className="grid grid-cols-3 divide-x divide-line border-y border-line py-2">
          <StatusMetric label="En attente" value={data.awaitingResponse} />
          <StatusMetric label="Refusées" value={data.rejected} />
          <StatusMetric label="Réception" value={data.received === null ? "À connecter" : data.received} />
        </dl>
        <EReporting sales={data.eReportingSales} href={monthInvoices} />
      </div>
      <div className="mt-auto flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-line px-3 py-1.5 text-xs text-ink-muted">
        <p className="inline-flex items-center gap-1.5">
          <PlugZap className="size-3.5 shrink-0 text-warning" aria-hidden />
          <span><strong className="font-semibold text-ink">SUPER PDP</strong> · À connecter</span>
        </p>
        <p className="inline-flex items-center gap-1.5">
          <Building2 className="size-3.5 shrink-0 text-ink-subtle" aria-hidden />
          {plural(data.proInvoicesReady, "facture pro prête", "factures pro prêtes")}
        </p>
      </div>
    </DashboardCard>
  );
}

function InvoiceSummary({ count, href }: { count: number; href: string | null }) {
  const content = (
    <>
      <span className="min-w-0">
        <span className="block text-xs font-semibold text-ink-muted">Factures émises ce mois</span>
        <span className="mt-0.5 block text-2xl leading-7 font-extrabold tracking-[-0.02em] text-ink tabular-nums">{count}</span>
      </span>
      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-subtle px-2 py-1 text-[11px] font-semibold text-ink-muted">Données locales</span>
      {href && <ArrowRight className="size-4 shrink-0 text-brand" aria-hidden />}
      {href && <span className="sr-only"> : ouvrir les factures du mois</span>}
    </>
  );
  const className = "flex min-w-0 items-center justify-between gap-2 rounded-lg border border-line bg-surface px-2.5 py-2 transition-colors";
  return href ? (
    <Link href={href} className={`${className} hover:border-brand/40 hover:bg-brand-soft focus-visible:outline-2 focus-visible:outline-brand`}>
      {content}
    </Link>
  ) : (
    <div className={className}>{content}</div>
  );
}

function StatusMetric({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="min-w-0 px-2 first:pl-0 last:pr-0">
      <dt className="text-[11px] leading-tight text-ink-muted">{label}</dt>
      <dd className="mt-0.5 text-sm font-bold leading-tight text-ink tabular-nums">{value}</dd>
    </div>
  );
}

/** « E-reporting · … »: the month's sales to private persons, to check before transmission (nothing is sent). */
function EReporting({ sales, href }: { sales: number; href: string | null }) {
  const text =
    sales === 0 ? (
      "Aucune vente à vérifier"
    ) : (
      <>{plural(sales, "vente aux particuliers à vérifier", "ventes aux particuliers à vérifier")}</>
    );
  const body = (
    <div className="flex min-w-0 items-center gap-2">
      <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-brand-soft text-brand">
        <FileText className="size-3.5" aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-xs font-semibold text-ink">E-reporting</span>
        <span className="block text-xs leading-tight text-ink-muted">{text}</span>
      </span>
      {href && sales > 0 ? (
        <ArrowRight className="size-4 shrink-0 text-brand transition-transform group-hover:translate-x-0.5" aria-hidden />
      ) : null}
    </div>
  );
  const box = "rounded-lg border border-brand/20 bg-brand-soft/35 px-2.5 py-2 text-xs text-ink-muted";
  return href && sales > 0 ? (
    <Link href={href} className={`${box} group block transition-colors hover:border-brand/40 hover:bg-brand-soft focus-visible:outline-2 focus-visible:outline-brand`}>
      {body}
      <span className="sr-only"> : ouvrir les factures du mois</span>
    </Link>
  ) : (
    <div className={box}>{body}</div>
  );
}

export function EInvoicingCardSkeleton() {
  return (
    <DashboardCardSkeleton>
      <LoadingLabel>Chargement de la facturation électronique…</LoadingLabel>
      <DashboardCardHeaderSkeleton titleWidth="w-52" />
      <div className="grid gap-2 px-3 py-2">
        <Skeleton className="h-14 rounded-lg" />
        <Skeleton className="h-(--button-height) rounded-lg" />
        <Skeleton className="h-(--button-height) rounded-lg" />
      </div>
      <div className="mt-auto border-t border-line px-3 py-1.5">
        <Skeleton className="h-4 w-52 max-w-full" />
      </div>
    </DashboardCardSkeleton>
  );
}
