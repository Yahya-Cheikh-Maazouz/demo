import type { Metadata } from "next";
import { Suspense } from "react";
import { AccountingFilterForm, AccountingRowsTable, AccountingTabs, AccountingTitle, ExportControl, InvalidOfficeNotice, NoAssignmentNotice, NonConnectedNotice } from "@/features/comptabilite/accounting-ui";
import { getAccountingRows } from "@/lib/api/comptabilite";
import { getGestionUser } from "@/lib/api/gestion";
import { can } from "@/lib/permissions";
import { rangeOf, type AccountingRangeKey, type AccountingTab } from "@/lib/mock/comptable";

export const metadata: Metadata = { title: "Factures et devis · Comptabilité" };
type Params = Promise<{ office?: string | string[]; tab?: string | string[]; q?: string | string[]; status?: string | string[]; page?: string | string[]; period?: string | string[]; sort?: string | string[]; from?: string | string[]; to?: string | string[] }>;
const one = (value: string | string[] | undefined) => typeof value === "string" ? value : null;
const safeTab = (value: string | null): AccountingTab => ["factures", "devis", "avoirs", "paiements", "echeancier", "factures-recues", "e-reporting"].includes(value ?? "") ? value as AccountingTab : "factures";
const safePeriod = (value: string | null, from: string | null, to: string | null): AccountingRangeKey => ["mois", "precedent", "trois-mois", "douze-mois", "personnalise"].includes(value ?? "") ? value as AccountingRangeKey : from && to ? "personnalise" : "mois";
const safeSort = (value: string | null) => ["date-desc", "date-asc", "montant-desc", "reference-asc"].includes(value ?? "") ? value! : "date-desc";
const parisDate = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));

async function Documents({ searchParams }: { searchParams: Params }) {
  const params = await searchParams;
  const tab = safeTab(one(params.tab));
  const office = one(params.office);
  const q = one(params.q) ?? "";
  const status = one(params.status) ?? "tous";
  const requestedFrom = one(params.from);
  const requestedTo = one(params.to);
  const period = safePeriod(one(params.period), requestedFrom, requestedTo);
  const sort = safeSort(one(params.sort));
  const range = rangeOf(period, requestedFrom, requestedTo, new Date());
  const from = parisDate(range.from);
  const to = parisDate(new Date(Date.parse(range.to) - 1).toISOString());
  const page = Number(one(params.page) ?? "1");
  const [user, result] = await Promise.all([
    getGestionUser(),
    getAccountingRows({ office, tab, q, status, page, from, to, sort }),
  ]);
  const exportQuery = new URLSearchParams({ tab, q, status, period, sort, from, to });
  if (office) exportQuery.set("office", office);
  else if (result.scope.selectedOffice) exportQuery.set("office", result.scope.selectedOffice);
  const exportHref = `/gestion/comptabilite/export?${exportQuery}`;
  return (
    <div className="space-y-3">
      <AccountingTitle title="Factures et devis" description="Consultation des pièces financières autorisées · aucun dossier élève complet" scope={result.scope} office={result.scope.selectedOffice} />
      {result.scope.noAssignment ? <NoAssignmentNotice /> : <>
        {result.scope.invalidSelection && <InvalidOfficeNotice />}
        <div className="flex flex-wrap items-center justify-between gap-2"><AccountingTabs active={tab} office={office && office !== "toutes" ? office : result.scope.selectedOffice} period={period} sort={sort} from={from} to={to} q={q} status={status} /><ExportControl enabled={can(user, "comptabilite.exporter")} href={exportHref} /></div>
        {result.dependency ? <NonConnectedNotice text={result.dependency} /> : <>
          <AccountingFilterForm office={office && office !== "toutes" ? office : result.scope.selectedOffice} tab={tab} q={q} status={status} period={period} sort={sort} from={from} to={to} />
          <AccountingRowsTable rows={result.rows} total={result.total} page={result.page} pageCount={result.pageCount} office={office && office !== "toutes" ? office : result.scope.selectedOffice} tab={tab} q={q} status={status} period={period} sort={sort} from={from} to={to} />
        </>}
        {!can(user, "comptabilite.exporter") && <p className="text-xs text-ink-muted">Le téléchargement est désactivé. Une personne habilitée à gérer l’équipe peut accorder l’autorisation d’export.</p>}
      </>}
    </div>
  );
}

function Loading() { return <div className="h-96 animate-pulse rounded-2xl border border-line bg-surface" aria-label="Chargement des pièces comptables" />; }

export default function AccountingDocumentsPage({ searchParams }: { searchParams: Params }) {
  return <Suspense fallback={<Loading />}><Documents searchParams={searchParams} /></Suspense>;
}

