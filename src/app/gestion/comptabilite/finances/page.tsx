import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { Banknote, ChartNoAxesCombined, CircleHelp } from "lucide-react";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { AccountingChart, AccountingTitle, ExportControl, InvalidOfficeNotice, NoAssignmentNotice } from "@/features/comptabilite/accounting-ui";
import { getAccountingFinance } from "@/lib/api/comptabilite";
import { getGestionUser } from "@/lib/api/gestion";
import { formatCurrency } from "@/lib/format";
import { can } from "@/lib/permissions";

export const metadata: Metadata = { title: "Finances · Comptabilité" };
type Search = Promise<{ office?: string | string[]; basis?: string | string[] }>;
const euros = (amount: number) => formatCurrency(amount / 100);
const one = (value: string | string[] | undefined) => typeof value === "string" ? value : null;

async function Finance({ searchParams }: { searchParams: Search }) {
  const params = await searchParams;
  const office = one(params.office);
  const basis = one(params.basis) === "ht" ? "ht" : "ttc";
  const [user, data] = await Promise.all([getGestionUser(), getAccountingFinance(office)]);
  const agingLabels = ["1 à 30 jours", "31 à 60 jours", "Plus de 60 jours"];
  const billedTotal = data.months.reduce((sum, month) => sum + month.billed, 0);
  const collectedTotal = data.months.reduce((sum, month) => sum + month.collected, 0);
  const href = (nextBasis: string) => `/gestion/comptabilite/finances?basis=${nextBasis}${data.scope.selectedOffice ? `&office=${encodeURIComponent(data.scope.selectedOffice)}` : ""}`;
  const reportQuery = new URLSearchParams({ type: "finances" });
  const requestedOffice = office ?? data.scope.selectedOffice;
  if (requestedOffice) reportQuery.set("office", requestedOffice);
  return (
    <div className="space-y-4">
      <AccountingTitle title="Finances" description={`Douze mois glissants · ${user.cabinet ? `${user.cabinet} · ` : ""}montants calculés depuis les pièces et règlements disponibles`} scope={data.scope} office={data.scope.selectedOffice} />
      {data.scope.noAssignment ? <NoAssignmentNotice /> : <>{data.scope.invalidSelection && <InvalidOfficeNotice />}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-gradient-to-r from-[#e7f5ef] to-white p-3 shadow-card">
          <div><p className="text-xs font-bold uppercase tracking-wide text-ink-muted">Présentation des factures</p><p className="text-sm text-ink-muted">Les encaissements sont affichés TTC, selon les règlements confirmés.</p></div>
          <div className="flex flex-wrap items-center gap-2"><div className="flex rounded-xl border border-line bg-surface p-1 text-sm font-semibold"><Link href={href("ht")} aria-current={basis === "ht" ? "true" : undefined} className={`rounded-lg px-3 py-1.5 ${basis === "ht" ? "bg-brand text-on-brand" : "text-ink-muted"}`}>HT</Link><Link href={href("ttc")} aria-current={basis === "ttc" ? "true" : undefined} className={`rounded-lg px-3 py-1.5 ${basis === "ttc" ? "bg-brand text-on-brand" : "text-ink-muted"}`}>TTC</Link></div><ExportControl enabled={can(user, "comptabilite.exporter") && !data.scope.invalidSelection} href={`/gestion/comptabilite/rapports?${reportQuery}`} /></div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Metric title={`Facturé net · ${basis.toUpperCase()}`} value={euros(basis === "ht" ? data.months.reduce((sum, month) => sum + month.billedHt, 0) : billedTotal)} icon={<ChartNoAxesCombined className="size-5" aria-hidden />} />
          <Metric title="Encaissements confirmés" value={euros(collectedTotal)} icon={<Banknote className="size-5" aria-hidden />} />
          <Metric title="Charges" value="Données insuffisantes" icon={<CircleHelp className="size-5" aria-hidden />} />
          <Metric title="Objectif mensuel" value="Données insuffisantes" icon={<CircleHelp className="size-5" aria-hidden />} />
        </div>
        <div className="grid gap-3 xl:grid-cols-[1.2fr_0.8fr]">
          <AccountingChart months={data.months.slice(-6)} />
          <Card><CardHeader title="Échéances à venir · trois mois" description="Solde prévu à partir des échéances non réglées." /><CardBody><p className="text-2xl font-bold tabular-nums">{euros(data.nextThreeMonths)}</p><p className="mt-1 text-xs text-ink-muted">État calculé au jour de consultation.</p></CardBody></Card>
        </div>
        <div className="grid gap-3 lg:grid-cols-2">
          <Card><CardHeader title="Impayés par ancienneté" description="Reste dû par date d’échéance, au jour de consultation." /><CardBody className="space-y-2">{data.aging.map((amount, index) => <div key={agingLabels[index]} className="flex items-center justify-between rounded-xl bg-subtle px-3 py-2.5 text-sm"><span>{agingLabels[index]}</span><strong className="tabular-nums">{euros(amount)}</strong></div>)}</CardBody></Card>
          <Card><CardHeader title="Ventes par formule" description="Regroupement des lignes de facture telles qu’elles sont nommées dans les pièces." /><CardBody>{data.sales.length ? <ul className="space-y-2">{data.sales.slice(0, 8).map((item) => <li key={item.label} className="flex justify-between gap-3 text-sm"><span className="truncate">{item.label}</span><strong className="tabular-nums">{euros(basis === "ht" ? item.amountHt : item.amount)}</strong></li>)}</ul> : <p className="text-sm text-ink-muted">Données insuffisantes.</p>}<p className="mt-3 border-t border-line pt-3 text-xs text-ink-muted">Heures vendues et réalisées : données insuffisantes, les pièces ne portent pas une mesure homogène d’heures.</p><p className="mt-1 text-xs text-ink-muted">Marge mensuelle : données insuffisantes, aucun coût fiable n’est disponible.</p></CardBody></Card>
        </div>
        <Card><CardHeader title="TVA disponible dans les factures" description="Taux et montants issus des lignes enregistrées. Aucun taux n’est déduit." /><CardBody>{data.vat.length ? <div className="overflow-x-auto"><table className="w-full min-w-96 text-sm"><thead><tr className="border-b border-line text-left text-xs uppercase text-ink-muted"><th className="pb-2">Taux enregistré</th><th className="pb-2 text-right">Base HT</th><th className="pb-2 text-right">TVA</th></tr></thead><tbody>{data.vat.map((row) => <tr key={row.rate} className="border-b border-line"><td className="py-2">{row.rate / 100}%</td><td className="py-2 text-right tabular-nums">{euros(row.base)}</td><td className="py-2 text-right tabular-nums">{euros(row.amount)}</td></tr>)}</tbody></table></div> : <p className="text-sm text-ink-muted">Données insuffisantes.</p>}</CardBody></Card>
      </>}
    </div>
  );
}

function Metric({ title, value, icon }: { title: string; value: string; icon: ReactNode }) {
  return <Card><CardBody><div className="flex items-center gap-2 text-sm font-semibold text-ink-muted">{icon}{title}</div><p className="mt-2 text-xl font-bold tabular-nums text-ink">{value}</p></CardBody></Card>;
}

export default function AccountingFinancePage({ searchParams }: { searchParams: Search }) {
  return <Finance searchParams={searchParams} />;
}

