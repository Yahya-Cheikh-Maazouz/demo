import { ChevronLeft, ChevronRight, FileSpreadsheet, FileText, ReceiptText } from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { buttonStyles } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { LoadingLabel, Skeleton } from "@/components/ui/skeleton";
import { toEuros } from "@/lib/billing-amounts";
import { cn } from "@/lib/cn";
import { dayKey, formatCurrency, formatDateShort } from "@/lib/format";
import type { BillingList, BillingListQuery, BillingPeriodUnit, BillingSummary } from "@/lib/types";
import { DocumentActions } from "./document-actions";
import { ListFilters } from "./list-filters";
import { actionTarget, exportFileName, KIND_LABEL, LIST_PATH, listHref, listSearch, periodLabel, shiftPeriod, STATUS_META, staffDocumentHref, UNIT_LABEL } from "./meta";

const UNITS: BillingPeriodUnit[] = ["jour", "mois", "annee"];
const PREVIOUS: Record<BillingPeriodUnit, string> = { jour: "Jour précédent", mois: "Mois précédent", annee: "Année précédente" };
const NEXT: Record<BillingPeriodUnit, string> = { jour: "Jour suivant", mois: "Mois suivant", annee: "Année suivante" };

const chip = (active: boolean) =>
  cn(
    "inline-flex h-11 items-center rounded-xl px-3.5 text-sm font-semibold transition-colors",
    active ? "bg-ink text-surface" : "text-ink-muted hover:bg-subtle hover:text-ink",
  );

/** Day / month / year switch, previous and next period, and the shortcuts to the current one. */
function PeriodNav({ query, today }: { query: BillingListQuery; today: string }) {
  const at = (patch: Partial<BillingListQuery>) => listHref({ ...query, ...patch });
  const shortcuts: Array<{ unit: BillingPeriodUnit; label: string }> = [
    { unit: "jour", label: "Aujourd'hui" },
    { unit: "mois", label: "Ce mois-ci" },
    { unit: "annee", label: "Cette année" },
  ];
  const isCurrent = (unit: BillingPeriodUnit) =>
    query.unit === unit && (unit === "jour" ? query.date === today : unit === "mois" ? query.date.slice(0, 7) === today.slice(0, 7) : query.date.slice(0, 4) === today.slice(0, 4));

  return (
    <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
      <div className="flex items-center gap-1">
        <Link href={at({ date: shiftPeriod(query.unit, query.date, -1) })} aria-label={PREVIOUS[query.unit]} className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-line-strong bg-surface text-ink hover:bg-subtle">
          <ChevronLeft className="size-5" aria-hidden />
        </Link>
        <h2 className="min-w-0 flex-1 px-2 text-center text-lg font-extrabold tracking-[-0.02em] text-ink first-letter:uppercase sm:flex-none sm:text-xl" aria-live="polite">
          {periodLabel(query.unit, query.date)}
        </h2>
        <Link href={at({ date: shiftPeriod(query.unit, query.date, 1) })} aria-label={NEXT[query.unit]} className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-line-strong bg-surface text-ink hover:bg-subtle">
          <ChevronRight className="size-5" aria-hidden />
        </Link>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <ul aria-label="Unité de la période" className="flex rounded-2xl bg-subtle p-1">
          {UNITS.map((unit) => (
            <li key={unit}>
              <Link href={at({ unit })} aria-current={query.unit === unit ? "true" : undefined} className={chip(query.unit === unit)}>
                {UNIT_LABEL[unit]}
              </Link>
            </li>
          ))}
        </ul>
        <ul aria-label="Raccourcis" className="flex flex-wrap gap-1">
          {shortcuts.map(({ unit, label }) => (
            <li key={unit}>
              <Link
                href={at({ unit, date: today })}
                aria-current={isCurrent(unit) ? "true" : undefined}
                className={cn("inline-flex h-11 items-center rounded-xl px-3 text-sm font-semibold text-brand hover:bg-brand-soft", isCurrent(unit) && "bg-brand-soft")}
              >
                {label}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/** « Vue d'ensemble »: the money of every invoice, whatever the period shown below. */
export function BillingOverview({ summary }: { summary: BillingSummary }) {
  const tiles = [
    { label: "Total facturé", cents: summary.invoiced },
    { label: "Encaissé", cents: summary.collected },
    { label: "Reste à encaisser", cents: summary.remaining },
    { label: "Dont en retard", cents: summary.overdue, late: summary.overdue > 0 },
  ];
  return (
    <Card className="mb-4">
      <section aria-labelledby="suivi-factures" className="p-3">
        <p className="eyebrow">Suivi des factures</p>
        <h2 id="suivi-factures" className="mt-1 text-lg font-extrabold tracking-[-0.02em] text-ink">
          Vue d&apos;ensemble
        </h2>
        <p className="text-sm text-ink-muted">Toutes les factures enregistrées, toutes périodes confondues.</p>
        <dl className="mt-3 grid grid-cols-2 gap-2 xl:grid-cols-4">
          {tiles.map(({ label, cents, late }) => (
            <div key={label} className="rounded-xl border border-line bg-surface px-3 py-2">
              <dt className="text-xs font-semibold text-ink-muted">{label}</dt>
              <dd className={cn("text-xl leading-tight font-extrabold tracking-tight tabular-nums", late ? "text-danger" : "text-ink")}>{formatCurrency(toEuros(cents))}</dd>
            </div>
          ))}
        </dl>
      </section>
    </Card>
  );
}

/**
 * Quotes, invoices and credit notes of the period, filtered like the URL says, with the "…"
 * menu of each one, the count and the CSV export of exactly this list.
 */
export function DocumentList({ list, readOnly = false }: { list: BillingList; readOnly?: boolean }) {
  const { query, documents } = list;
  const today = dayKey(list.now);
  const count = list.totalCount ?? documents.length;
  const page = query.page ?? 1;
  const pageCount = Math.max(1, Math.ceil(count / 20));
  const firstShown = count === 0 ? 0 : (page - 1) * 20 + 1;
  const lastShown = Math.min(page * 20, count);
  const word = query.type === "devis" ? "devis" : query.type === "factures" ? (count > 1 ? "factures et avoirs" : "facture ou avoir") : count > 1 ? "documents" : "document";

  return (
    <Card>
      <div className="space-y-3 border-b border-line p-3">
        <PeriodNav query={query} today={today} />
        {query.unit === "annee" && <nav aria-label="Filtrer par mois" className="flex flex-wrap gap-1.5">
          <Link href={listHref({ ...query, month: undefined, page: 1 })} aria-current={!query.month ? "true" : undefined} className={cn("inline-flex min-h-9 items-center gap-1.5 rounded-full px-3 text-xs font-semibold", !query.month ? "bg-brand text-on-brand" : "bg-subtle text-ink-muted hover:bg-brand-soft hover:text-brand")}>Toute l’année <span className={!query.month ? "text-on-brand/80" : "text-ink-subtle"}>{list.monthCounts?.reduce((sum, value) => sum + value, 0) ?? count}</span></Link>
          {Array.from({ length: 12 }, (_, index) => {
            const month = index + 1;
            const label = new Intl.DateTimeFormat("fr-FR", { month: "short", timeZone: "UTC" }).format(new Date(Date.UTC(2020, index, 1))).replace(".", "");
            const active = query.month === month;
            return <Link key={month} href={listHref({ ...query, month, page: 1 })} aria-current={active ? "true" : undefined} className={cn("inline-flex min-h-9 items-center gap-1.5 rounded-full px-3 text-xs font-semibold capitalize", active ? "bg-brand text-on-brand" : "bg-subtle text-ink-muted hover:bg-brand-soft hover:text-brand")}>
              {label}<span className={active ? "text-on-brand/80" : "text-ink-subtle"}>{list.monthCounts?.[index] ?? 0}</span>
            </Link>;
          })}
        </nav>}
        <div key={listSearch(query)}>
          <ListFilters query={query} />
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 px-3 pt-3">
        <p role="status" className="text-sm font-semibold text-ink-muted">
          {count === 0 ? `Aucun ${query.type === "devis" ? "devis" : "document"} trouvé` : `${firstShown}–${lastShown} sur ${count} ${word}`}
        </p>
        <a
          href={`${LIST_PATH}/export${listSearch(query)}`}
          download={exportFileName(query.unit, query.date)}
          className={buttonStyles({ variant: "secondary" })}
        >
          <FileSpreadsheet className="size-4" aria-hidden />
          Exporter
          <span className="sr-only"> la liste de la période (CSV)</span>
        </a>
      </div>

      {count === 0 ? (
        <EmptyState
          icon={FileText}
          title="Rien sur cette période"
          description={query.q ? "Aucun document ne correspond à cette recherche. Essayez une autre période ou effacez la recherche." : "Changez de période, ou créez un devis ou une facture."}
        />
      ) : (
        <ul className="grid gap-1.5 p-2 xl:grid-cols-2" aria-label="Documents de la période, du plus récent au plus ancien">
          {documents.map((doc) => {
            const status = STATUS_META[doc.status];
            const cancelled = doc.status === "annulee";
            return (
              <li
                key={doc.id}
                data-document={doc.number}
                className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-2 gap-y-1.5 rounded-lg border border-line p-2.5 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-center sm:gap-x-3"
              >
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-x-2 text-sm text-ink-muted">
                    <time dateTime={doc.issuedAt} className="tabular-nums">
                      {formatDateShort(doc.issuedAt)}
                    </time>
                    <span aria-hidden>·</span>
                    <span className="inline-flex items-center gap-1 font-semibold text-ink-muted">
                      {doc.kind === "devis" ? <FileText className="size-3.5" aria-hidden /> : <ReceiptText className="size-3.5" aria-hidden />}
                      {KIND_LABEL[doc.kind]}
                    </span>
                    {doc.origin === "paiement" && <span className="text-ink-subtle">· paiement</span>}
                  </p>
                  <p className="mt-0.5 truncate font-bold text-ink">
                    <Link href={staffDocumentHref(doc.number)} className="hover:underline hover:underline-offset-2">
                      {doc.client.name}
                    </Link>
                  </p>
                  <p className="text-sm text-ink-muted sm:truncate">
                    <span className="block truncate sm:inline">{doc.title}</span>
                    <span className="hidden sm:inline"> · </span>
                    <span className="tabular-nums">{doc.number}</span>
                  </p>
                </div>
                {/* Phone: amount and status under the text, the "…" menu top right. From `sm`, one row. */}
                <div className="col-start-1 row-start-2 flex items-center gap-3 sm:col-start-2 sm:row-start-1">
                  <p className={cn("font-bold text-ink tabular-nums sm:text-right", cancelled && "text-ink-subtle line-through")}>
                    <span className="sr-only">Montant TTC : </span>
                    {formatCurrency(toEuros(doc.totals.totalTtc))}
                    {doc.payments && !!doc.left && <span className="block text-xs font-semibold text-warning">Reste {formatCurrency(toEuros(doc.left))}</span>}
                  </p>
                  <Badge tone={status.tone} icon={status.icon} className="sm:w-26 sm:justify-center">
                    {status.label}
                  </Badge>
                </div>
                <DocumentActions doc={actionTarget(doc)} variant="menu" readOnly={readOnly} />
              </li>
            );
          })}
        </ul>
      )}
      {count > 20 && <nav aria-label="Pages de documents" className="flex items-center justify-between border-t border-line px-3 py-2.5">
        <p className="text-xs font-medium text-ink-muted">Page {page} sur {pageCount}</p>
        <div className="flex gap-2">
          <Link aria-disabled={page <= 1} tabIndex={page <= 1 ? -1 : undefined} href={listHref({ ...query, page: Math.max(1, page - 1) })} className={cn("inline-flex min-h-9 items-center rounded-lg border border-line px-3 text-xs font-semibold", page <= 1 ? "pointer-events-none opacity-40" : "hover:bg-subtle")}>Précédent</Link>
          <Link aria-disabled={page >= pageCount} tabIndex={page >= pageCount ? -1 : undefined} href={listHref({ ...query, page: Math.min(pageCount, page + 1) })} className={cn("inline-flex min-h-9 items-center rounded-lg border border-line px-3 text-xs font-semibold", page >= pageCount ? "pointer-events-none opacity-40" : "hover:bg-subtle")}>Suivant</Link>
        </div>
      </nav>}
    </Card>
  );
}

export function DocumentListSkeleton() {
  return (
    <Card>
      <LoadingLabel>Chargement des devis et factures…</LoadingLabel>
      <div className="space-y-3 border-b border-line p-3">
        <div className="flex flex-col gap-3 lg:flex-row lg:justify-between">
          <Skeleton className="h-11 w-full max-w-72 rounded-xl" />
          <Skeleton className="h-11 w-full max-w-md rounded-xl" />
        </div>
        <Skeleton className="h-[4.75rem] w-full rounded-xl" />
      </div>
      <div className="flex justify-between px-3 pt-3">
        <Skeleton className="h-5 w-40" />
        <Skeleton className="h-11 w-28 rounded-xl" />
      </div>
      <div className="divide-y divide-line px-3">
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className="flex items-center gap-3 py-3">
            <div className="flex-1 space-y-2">
              <Skeleton className="h-4 w-32" />
              <Skeleton className="h-5 w-44" />
              <Skeleton className="h-4 w-64 max-w-full" />
            </div>
            <Skeleton className="h-6 w-24" />
            <Skeleton className="size-11 rounded-xl" />
          </div>
        ))}
      </div>
    </Card>
  );
}
