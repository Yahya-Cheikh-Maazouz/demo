// Administratif > Contrats (server-safe): status chips with their counts, search and period, the
// CSV export of exactly this list, and one row per contract (reference, student, formula, total
// TTC, status with its progress: completeness of a draft, signatures to collect, seal).

import { ChevronLeft, ChevronRight, FileSignature, FileSpreadsheet, Lock, PenLine, SearchX } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { buttonStyles } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { LoadingLabel, Skeleton } from "@/components/ui/skeleton";
import { toEuros } from "@/lib/billing-amounts";
import { cn } from "@/lib/cn";
import { formatCurrency, formatDateShort } from "@/lib/format";
import type { ContractList as ContractListData, ContractListRow } from "@/lib/types";
import {
  contractHref,
  contractListHref,
  contractListSearch,
  CONTRACT_STATUS_META,
  CONTRACTS_PATH,
  periodLabel,
  shiftPeriod,
  STATUS_FILTERS,
} from "../meta";
import { ContractListFilters } from "./list-filters";

const chip = (active: boolean) =>
  cn(
    "inline-flex h-10 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-colors",
    active ? "bg-brand text-on-brand shadow-sm" : "border border-line bg-surface text-ink-muted hover:bg-subtle hover:text-ink",
  );

const chipCount = (active: boolean) => cn("rounded-full px-1.5 text-xs tabular-nums", active ? "bg-on-brand/20 text-on-brand" : "bg-subtle text-ink-subtle");

function Progress({ row }: { row: ContractListRow }) {
  if (row.status === "brouillon") {
    return (
      <span className="flex items-center gap-2 text-sm text-ink-muted">
        <span className="h-1.5 w-16 overflow-hidden rounded-full bg-subtle" aria-hidden>
          <span className="block h-full rounded-full bg-brand" style={{ width: `${row.completeness}%` }} />
        </span>
        <span className="tabular-nums">Complet à {row.completeness} %</span>
      </span>
    );
  }
  if (row.status === "a_signer") {
    return (
      <span className="inline-flex items-center gap-1.5 text-sm text-ink-muted">
        <PenLine className="size-3.5" aria-hidden />
        <span className="tabular-nums">
          {row.signatures.given}/{row.signatures.required} signatures
        </span>
      </span>
    );
  }
  if (row.status === "signe_verrouille" && row.sealedAt) {
    return (
      <span className="inline-flex items-center gap-1.5 text-sm text-ink-muted">
        <Lock className="size-3.5" aria-hidden />
        Scellé le <time dateTime={row.sealedAt}>{formatDateShort(row.sealedAt)}</time>
      </span>
    );
  }
  return null;
}

function PeriodNav({ list }: { list: ContractListData }) {
  const { query } = list;
  if (query.period === "tout") return null;
  const at = (date: string) => contractListHref({ ...query, date });
  const unit = query.period === "annee" ? "Année" : "Mois";
  return (
    <div className="flex items-center gap-1">
      <Link
        href={at(shiftPeriod(query.period, query.date, -1))}
        aria-label={`${unit} précédent${query.period === "annee" ? "e" : ""}`}
        className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-line-strong bg-surface text-ink hover:bg-subtle"
      >
        <ChevronLeft className="size-5" aria-hidden />
      </Link>
      <h2 className="min-w-0 flex-1 px-2 text-center text-lg font-extrabold tracking-[-0.02em] text-ink sm:flex-none" aria-live="polite">
        {periodLabel(query.period, query.date)}
      </h2>
      <Link
        href={at(shiftPeriod(query.period, query.date, 1))}
        aria-label={`${unit} suivant${query.period === "annee" ? "e" : ""}`}
        className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-line-strong bg-surface text-ink hover:bg-subtle"
      >
        <ChevronRight className="size-5" aria-hidden />
      </Link>
    </div>
  );
}

export function ContractList({ list, createAction }: { list: ContractListData; createAction?: ReactNode }) {
  const { query, rows, counts } = list;
  const total = Object.values(counts).reduce((s, n) => s + n, 0);
  const count = list.totalCount ?? rows.length;
  const page = query.page ?? 1;
  const pageCount = Math.max(1, Math.ceil(count / 20));
  const filtered = query.q !== "" || query.status !== "tous" || query.period !== "tout";

  return (
    <Card>
      <div className="space-y-3 border-b border-line p-3">
        <nav aria-label="Statut des contrats" className="-mx-5 overflow-x-auto px-5 sm:mx-0 sm:px-0">
          <ul className="flex w-max gap-2">
            {STATUS_FILTERS.map(({ key, label }) => {
              const active = query.status === key;
              const count = key === "tous" ? total : counts[key];
              return (
                <li key={key}>
                  <Link href={contractListHref({ ...query, status: key, page: 1 })} aria-current={active ? "true" : undefined} className={chip(active)}>
                    {label}
                    <span className={chipCount(active)}>{count}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
        <div key={contractListSearch(query)}>
          <ContractListFilters query={query} />
        </div>
        <PeriodNav list={list} />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 px-3 pt-3">
        <p role="status" className="text-sm font-semibold text-ink-muted">
          {count === 0 ? "Aucun contrat trouvé" : `${(page - 1) * 20 + 1}–${Math.min(page * 20, count)} sur ${count} contrats`}
        </p>
        {rows.length > 0 && (
          <a href={`${CONTRACTS_PATH}/export${contractListSearch(query)}`} download className={buttonStyles({ variant: "secondary" })}>
            <FileSpreadsheet className="size-4" aria-hidden />
            Exporter
            <span className="sr-only"> cette liste de contrats (CSV)</span>
          </a>
        )}
      </div>

      {rows.length === 0 ? (
        total === 0 ? (
          <EmptyState
            icon={FileSignature}
            title="Aucun contrat pour l'instant"
            description="Créez le contrat d'enseignement d'un élève inscrit : 6 étapes guidées, puis la signature sur place ou à distance."
            action={createAction}
          />
        ) : (
          <EmptyState
            icon={SearchX}
            title="Aucun contrat ne correspond"
            description={filtered ? "Changez de statut ou de période, ou effacez la recherche." : undefined}
            action={
              filtered ? (
                <Link href={CONTRACTS_PATH} className={buttonStyles({ variant: "secondary" })}>
                  Voir tous les contrats
                </Link>
              ) : undefined
            }
          />
        )
      ) : (
        <ul className="divide-y divide-line px-3 pb-1" aria-label="Contrats, du plus récent au plus ancien">
          {rows.map((row) => {
            const status = CONTRACT_STATUS_META[row.status];
            return (
              <li key={row.id} data-contract={row.reference} className="relative grid gap-x-3 gap-y-1.5 py-2.5 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-x-2 text-sm text-ink-muted">
                    <span className="font-semibold text-ink tabular-nums">{row.reference}</span>
                    <span aria-hidden>·</span>
                    <span>
                      Créé le <time dateTime={row.createdAt}>{formatDateShort(row.createdAt)}</time>
                    </span>
                  </p>
                  <p className="mt-0.5 flex flex-wrap items-center gap-2 font-bold text-ink">
                    <Link href={contractHref(row.id)} className="after:absolute after:inset-0 hover:underline hover:underline-offset-2">
                      {row.studentName}
                    </Link>
                    {row.isMinor && <Badge tone="brand">Mineur</Badge>}
                  </p>
                  <p className="truncate text-sm text-ink-muted">{row.formulaName ?? <span className="italic">Formule à choisir</span>}</p>
                  {row.amendments.length > 0 && (
                    <p className="mt-1 flex flex-wrap gap-1.5">
                      {row.amendments.map((a) => (
                        <span key={a.reference} className="rounded-md bg-subtle px-1.5 py-0.5 text-xs font-semibold text-ink-muted tabular-nums">
                          Avenant {a.reference.split("-").pop()} · {CONTRACT_STATUS_META[a.status].label}
                        </span>
                      ))}
                    </p>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2 sm:flex-col sm:items-end sm:gap-1.5">
                  <div className="flex items-center gap-3">
                    <p className="font-bold text-ink tabular-nums">
                      <span className="sr-only">Montant TTC : </span>
                      {row.totalTtc === null ? "—" : formatCurrency(toEuros(row.totalTtc))}
                    </p>
                    <Badge tone={status.tone} icon={status.icon} className="sm:w-36 sm:justify-center">
                      {status.label}
                    </Badge>
                  </div>
                  <Progress row={row} />
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {count > 20 && <nav aria-label="Pages de contrats" className="flex items-center justify-between border-t border-line px-3 py-2.5">
        <p className="text-xs font-medium text-ink-muted">Page {page} sur {pageCount}</p>
        <div className="flex gap-2">
          <Link aria-disabled={page <= 1} tabIndex={page <= 1 ? -1 : undefined} href={contractListHref({ ...query, page: Math.max(1, page - 1) })} className={cn("inline-flex min-h-9 items-center rounded-lg border border-line px-3 text-xs font-semibold", page <= 1 ? "pointer-events-none opacity-40" : "hover:bg-subtle")}>Précédent</Link>
          <Link aria-disabled={page >= pageCount} tabIndex={page >= pageCount ? -1 : undefined} href={contractListHref({ ...query, page: Math.min(pageCount, page + 1) })} className={cn("inline-flex min-h-9 items-center rounded-lg border border-line px-3 text-xs font-semibold", page >= pageCount ? "pointer-events-none opacity-40" : "hover:bg-subtle")}>Suivant</Link>
        </div>
      </nav>}
    </Card>
  );
}

export function ContractListSkeleton() {
  return (
    <Card>
      <LoadingLabel>Chargement des contrats…</LoadingLabel>
      <div className="space-y-3 border-b border-line p-3">
        <div className="flex gap-2">
          {[0, 1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-11 w-24 rounded-xl" />
          ))}
        </div>
        <Skeleton className="h-[4.75rem] w-full rounded-xl" />
      </div>
      <div className="flex justify-between px-3 pt-3">
        <Skeleton className="h-5 w-32" />
        <Skeleton className="h-11 w-28 rounded-xl" />
      </div>
      <div className="divide-y divide-line px-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex items-center gap-3 py-3">
            <div className="flex-1 space-y-2">
              <Skeleton className="h-4 w-40" />
              <Skeleton className="h-5 w-48" />
              <Skeleton className="h-4 w-56 max-w-full" />
            </div>
            <Skeleton className="h-6 w-36" />
          </div>
        ))}
      </div>
    </Card>
  );
}
