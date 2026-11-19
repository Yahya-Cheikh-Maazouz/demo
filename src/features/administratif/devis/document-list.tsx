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
import type { BillingList, BillingListQuery, BillingPeriodUnit } from "@/lib/types";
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
    <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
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

/**
 * Quotes, invoices and credit notes of the period, filtered like the URL says, with the "…"
 * menu of each one, the count and the CSV export of exactly this list.
 */
export function DocumentList({ list, readOnly = false }: { list: BillingList; readOnly?: boolean }) {
  const { query, documents } = list;
  const today = dayKey(list.now);
  const count = documents.length;
  const word = query.type === "devis" ? "devis" : query.type === "factures" ? (count > 1 ? "factures et avoirs" : "facture ou avoir") : count > 1 ? "documents" : "document";

  return (
    <Card>
      <div className="space-y-5 border-b border-line p-5 sm:p-6">
        <PeriodNav query={query} today={today} />
        <div key={listSearch(query)}>
          <ListFilters query={query} />
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-4 sm:px-6">
        <p role="status" className="text-sm font-semibold text-ink-muted">
          {count === 0 ? `Aucun ${query.type === "devis" ? "devis" : "document"} trouvé` : `${count} ${word} trouvé${count > 1 && query.type !== "devis" ? "s" : ""}`}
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
        <ul className="divide-y divide-line px-5 pb-2 sm:px-6" aria-label="Documents de la période, du plus récent au plus ancien">
          {documents.map((doc) => {
            const status = STATUS_META[doc.status];
            const cancelled = doc.status === "annulee";
            return (
              <li
                key={doc.id}
                data-document={doc.number}
                className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 gap-y-2 py-4 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-center sm:gap-x-4"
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
    </Card>
  );
}

export function DocumentListSkeleton() {
  return (
    <Card>
      <LoadingLabel>Chargement des devis et factures…</LoadingLabel>
      <div className="space-y-5 border-b border-line p-5 sm:p-6">
        <div className="flex flex-col gap-3 lg:flex-row lg:justify-between">
          <Skeleton className="h-11 w-full max-w-72 rounded-xl" />
          <Skeleton className="h-11 w-full max-w-md rounded-xl" />
        </div>
        <Skeleton className="h-[4.75rem] w-full rounded-xl" />
      </div>
      <div className="flex justify-between px-5 pt-4 sm:px-6">
        <Skeleton className="h-5 w-40" />
        <Skeleton className="h-11 w-28 rounded-xl" />
      </div>
      <div className="divide-y divide-line px-5 sm:px-6">
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className="flex items-center gap-4 py-4">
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
