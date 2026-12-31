import type { Metadata } from "next";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { AccountingTitle, AccountingYearChart, ExportControl, InvalidOfficeNotice, NoAssignmentNotice } from "@/features/comptabilite/accounting-ui";
import { getAccountingYear } from "@/lib/api/comptabilite";
import { formatCurrency } from "@/lib/format";
import { getGestionUser } from "@/lib/api/gestion";
import { can } from "@/lib/permissions";

export const metadata: Metadata = { title: "Statistiques · Comptabilité" };
type Search = Promise<{ office?: string | string[] }>;
const euros = (amount: number) => formatCurrency(amount / 100);
const one = (value: string | string[] | undefined) => typeof value === "string" ? value : null;

async function Statistics({ searchParams }: { searchParams: Search }) {
  const params = await searchParams;
  const office = one(params.office);
  const [user, data] = await Promise.all([getGestionUser(), getAccountingYear(office)]);
  const reportQuery = new URLSearchParams({ type: "statistiques" });
  const requestedOffice = office ?? data.scope.selectedOffice;
  if (requestedOffice) reportQuery.set("office", requestedOffice);
  return (
    <div className="space-y-4">
      <AccountingTitle title="Statistiques sur 12 mois" description="Agrégats par mois · situations d’impayés calculées à la clôture de chaque mois" scope={data.scope} office={data.scope.selectedOffice} />
      {data.scope.noAssignment ? <NoAssignmentNotice /> : <>{data.scope.invalidSelection && <InvalidOfficeNotice />}<div className="flex justify-end"><ExportControl enabled={can(user, "comptabilite.exporter") && !data.scope.invalidSelection} href={`/gestion/comptabilite/rapports?${reportQuery}`} /></div><AccountingYearChart months={data.months} /><Card><CardHeader title="Activité mensuelle" description="Les résultats d’examen restent agrégés. Les données absentes sont indiquées sans estimation." /><CardBody><div className="overflow-x-auto rounded-xl border border-line"><table className="az-stack w-full min-w-[880px] border-collapse text-sm"><thead className="bg-subtle text-left text-xs font-bold uppercase tracking-wide text-ink-muted"><tr><th className="px-3 py-2.5">Mois</th><th className="px-3 py-2.5 text-right">Inscriptions</th><th className="px-3 py-2.5 text-right">Heures réalisées</th><th className="px-3 py-2.5 text-right">Facturé net</th><th className="px-3 py-2.5 text-right">Encaissé</th><th className="px-3 py-2.5 text-right">Impayés fin de mois</th><th className="px-3 py-2.5 text-right">Réussite examen</th></tr></thead><tbody className="divide-y divide-line">{data.months.map((month) => <tr key={month.key}><th scope="row" className="px-3 py-2.5 text-left font-semibold capitalize">{month.label} {month.key.slice(0, 4)}</th><td data-label="Inscriptions" className="px-3 py-2.5 text-right tabular-nums">{month.registrations}</td><td data-label="Heures réalisées" className="px-3 py-2.5 text-right tabular-nums">{month.realizedHours.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} h</td><td data-label="Facturé net" className="px-3 py-2.5 text-right tabular-nums">{euros(month.billed)}</td><td data-label="Encaissé" className="px-3 py-2.5 text-right tabular-nums">{euros(month.collected)}</td><td data-label="Impayés fin de mois" className="px-3 py-2.5 text-right tabular-nums">{euros(month.overdueAtClose)}</td><td data-label="Réussite examen" className="px-3 py-2.5 text-right tabular-nums">{month.successRate === null ? <span className="text-xs text-ink-muted">Données insuffisantes</span> : `${month.successRate} %`}</td></tr>)}</tbody></table></div></CardBody></Card></>}
    </div>
  );
}

export default function AccountingStatisticsPage({ searchParams }: { searchParams: Search }) {
  return <Statistics searchParams={searchParams} />;
}

