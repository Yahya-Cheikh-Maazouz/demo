import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, CircleAlert, FileText, Landmark, WalletCards } from "lucide-react";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { AccountingChart, AccountingCards, AccountingTitle, NoAssignmentNotice, PeriodPicker } from "@/features/comptabilite/accounting-ui";
import { getAccountingSnapshot } from "@/lib/api/comptabilite";
import { getGestionUser } from "@/lib/api/gestion";
import { formatCurrency, formatDateShort } from "@/lib/format";

export const metadata: Metadata = { title: "Comptabilité" };

type Search = Promise<{ office?: string | string[]; period?: string | string[]; from?: string | string[]; to?: string | string[] }>;
const one = (value: string | string[] | undefined) => typeof value === "string" ? value : null;
const dateParis = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
const euros = (amount: number) => formatCurrency(amount / 100);

async function Dashboard({ searchParams }: { searchParams: Search }) {
  const query = await searchParams;
  const [user, snapshot] = await Promise.all([
    getGestionUser(),
    getAccountingSnapshot({ office: one(query.office), period: one(query.period), from: one(query.from), to: one(query.to) }),
  ]);
  const { scope, totals, previous, alerts, months, range } = snapshot;
  const period = one(query.period) ?? "mois";
  const from = dateParis(range.from);
  const to = dateParis(new Date(Date.parse(range.to) - 1).toISOString());
  const dateParams = `&period=personnalise&from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`;
  const requestedOffice = one(query.office);
  const officeForLinks = requestedOffice && requestedOffice !== "toutes" ? requestedOffice : scope.selectedOffice;
  const officeParams = officeForLinks ? `&office=${encodeURIComponent(officeForLinks)}` : "";
  const delta = (current: number, prior: number) => prior === 0 ? "Aucune base de comparaison" : `${current - prior >= 0 ? "+" : "−"}${euros(Math.abs(current - prior))} vs période équivalente`;
  const overdueCount = alerts.overdue.length;
  const rejectedCount = alerts.rejected.length;

  return (
    <div className="space-y-4">
      <AccountingTitle title="Comptabilité" description={`${user.firstName} ${user.lastName}${user.cabinet ? ` · ${user.cabinet}` : ""} · Données financières de l’agence autorisée`} scope={scope} office={officeForLinks} searchable />
      {scope.noAssignment ? <NoAssignmentNotice /> : <>
        <PeriodPicker office={officeForLinks} period={period} from={one(query.from) ?? undefined} to={one(query.to) ?? undefined} />
        {scope.invalidSelection && <p role="alert" className="rounded-xl border border-danger/30 bg-danger/5 px-3 py-2 text-sm text-danger">Cette agence ne fait pas partie du périmètre autorisé. Aucune donnée n’est affichée pour cette sélection.</p>}
        <AccountingCards cards={[
          { label: "Facturé net", value: totals.billed, note: delta(totals.billed, previous.billed), href: `/gestion/comptabilite/documents?tab=factures${dateParams}${officeParams}` },
          { label: "Encaissé", value: totals.collected, note: delta(totals.collected, previous.collected), href: `/gestion/comptabilite/documents?tab=paiements${dateParams}${officeParams}` },
          { label: "À encaisser · non échu", value: totals.notDue, note: `Situation au ${formatDateShort(snapshot.now)}`, href: `/gestion/comptabilite/documents?tab=echeancier&status=non_echu${officeParams}`, tone: "warning" },
          { label: "En retard", value: totals.overdue, note: `${overdueCount} échéance${overdueCount === 1 ? "" : "s"} en retard · au ${formatDateShort(snapshot.now)}`, href: `/gestion/comptabilite/documents?tab=echeancier&status=en_retard${officeParams}`, tone: "danger" },
        ]} />
        <div className="grid gap-3 xl:grid-cols-[minmax(0,1.35fr)_minmax(18rem,0.65fr)]">
          <AccountingChart months={months} />
          <Card>
            <CardHeader title="À vérifier aujourd’hui" description="Consultation uniquement. Aucun rappel n’est envoyé depuis cet espace." icon={<CircleAlert className="size-5" aria-hidden />} />
            <CardBody className="space-y-3">
              <div className="flex items-center justify-between rounded-xl bg-subtle px-3 py-2.5"><span className="text-sm font-medium">Devis refusés</span><span className="font-bold tabular-nums">{rejectedCount}</span></div>
              <div className="flex items-center justify-between rounded-xl bg-subtle px-3 py-2.5"><span className="text-sm font-medium">Factures fournisseurs en attente</span><span className="text-xs font-semibold text-ink-muted">Non connecté</span></div>
              <div className="flex items-center justify-between rounded-xl bg-danger/5 px-3 py-2.5"><span className="text-sm font-medium">Impayés</span><span className="font-bold tabular-nums">{euros(totals.overdue)}</span></div>
              {alerts.rejected.slice(0, 3).map((row) => <div key={row.id} className="flex items-center justify-between gap-3 border-b border-line pb-2 text-sm"><span className="min-w-0 truncate">{row.reference} · {row.client}</span><span className="shrink-0 font-semibold tabular-nums">{euros(row.total)}</span></div>)}
              {alerts.overdue.slice(0, 3).map((row) => <div key={row.id} className="flex items-center justify-between gap-3 border-b border-line pb-2 text-sm"><span className="min-w-0 truncate">{row.reference} · {row.client}</span><span className="shrink-0 font-semibold tabular-nums">{euros(row.left)}</span></div>)}
              <Link href={`/gestion/comptabilite/documents?tab=echeancier&status=en_retard${officeParams}`} className="inline-flex min-h-9 items-center gap-2 text-sm font-semibold text-brand">Voir les impayés <ArrowRight className="size-4" aria-hidden /></Link>
              {alerts.overdue[0]?.documentNumber && <Link href={`/gestion/comptabilite/documents/${encodeURIComponent(alerts.overdue[0].documentNumber)}${scope.selectedOffice ? `?office=${encodeURIComponent(scope.selectedOffice)}` : ""}`} className="block text-sm font-semibold text-brand">Consulter la facture {alerts.overdue[0].reference}</Link>}
            </CardBody>
          </Card>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Link href={`/gestion/comptabilite/documents${scope.selectedOffice ? `?office=${encodeURIComponent(scope.selectedOffice)}` : ""}`} className="flex min-h-20 items-center gap-3 rounded-2xl border border-line bg-surface p-4 shadow-card hover:border-brand/40"><FileText className="size-5 text-brand" aria-hidden /><span className="flex-1"><strong className="block">Facturation</strong><small className="text-ink-muted">Factures, devis, avoirs, paiements et échéancier</small></span><ArrowRight className="size-4 text-brand" aria-hidden /></Link>
          <Link href={`/gestion/comptabilite/finances${scope.selectedOffice ? `?office=${encodeURIComponent(scope.selectedOffice)}` : ""}`} className="flex min-h-20 items-center gap-3 rounded-2xl border border-line bg-surface p-4 shadow-card hover:border-brand/40"><WalletCards className="size-5 text-brand" aria-hidden /><span className="flex-1"><strong className="block">Finances</strong><small className="text-ink-muted">Flux, encaissements prévus et ventilation des soldes</small></span><ArrowRight className="size-4 text-brand" aria-hidden /></Link>
        </div>
        <div className="grid gap-3 lg:grid-cols-2">
          <details className="rounded-2xl border border-line bg-surface p-4 shadow-card"><summary className="cursor-pointer font-semibold text-ink">Facturation électronique</summary><p className="mt-3 text-sm text-ink-muted">E-reporting : non connecté. AutoZen ne simule aucune transmission.</p></details>
          <details className="rounded-2xl border border-line bg-surface p-4 shadow-card"><summary className="cursor-pointer font-semibold text-ink">Activité financière récente</summary><ul className="mt-3 space-y-2 text-sm">{snapshot.documents.filter((doc) => doc.kind === "facture").sort((a, b) => b.issuedAt.localeCompare(a.issuedAt)).slice(0, 4).map((doc) => <li key={doc.id} className="flex justify-between gap-3"><span className="truncate">{doc.number} · {doc.clientName}</span><span className="font-semibold tabular-nums">{euros(doc.totals.totalTtc)}</span></li>)}</ul></details>
        </div>
        {user.cabinet && <p className="text-xs text-ink-subtle"><Landmark className="mr-1 inline size-3.5" aria-hidden />{user.cabinet}</p>}
      </>}
    </div>
  );
}

export default function AccountingDashboardPage({ searchParams }: { searchParams: Search }) {
  return <Dashboard searchParams={searchParams} />;
}

