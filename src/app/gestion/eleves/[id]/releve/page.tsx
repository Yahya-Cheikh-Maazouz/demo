import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AccessDenied } from "@/components/gestion/access-denied";
import { BackLink } from "@/components/ui/back-link";
import { PrintButton } from "@/components/ui/print-button";
import { PrintStyle } from "@/components/ui/print-style";
import { AutoPrint } from "@/features/administratif/devis/auto-print";
import { BillingDocumentSkeleton } from "@/features/administratif/devis/document-view";
import { KIND_LABEL, legalFooter, PRINT_CSS, STATUS_META } from "@/features/administratif/devis/meta";
import { accountOf, accountPayments, isLate } from "@/features/eleves/student-account";
import { PAYMENT_METHOD_META } from "@/features/paiements/payment-meta";
import { getStaffUser, getStatementIssuer, getStudentBillingDocuments, getStudentDue, getStudentFile } from "@/lib/api/gestion";
import { formatCurrency, formatDate, formatDateShort } from "@/lib/format";
import { can } from "@/lib/permissions";
import { addressLines } from "@/lib/student-contact";

export const metadata: Metadata = { title: "Relevé de compte" };

const ID = /^[\w-]{1,64}$/;
const money = (cents: number) => formatCurrency(cents / 100);
type Props = PageProps<"/gestion/eleves/[id]/releve">;

async function Statement({ params }: Pick<Props, "params">) {
  const { id } = await params;
  const user = await getStaffUser();
  if (!can(user, "eleves.voir") || !can(user, "finances.voir")) return <AccessDenied what="aux finances de l’élève" />;
  if (!ID.test(id)) notFound();
  const [file, documents, due, school] = await Promise.all([getStudentFile(id), getStudentBillingDocuments(id), getStudentDue(id), getStatementIssuer()]);
  if (!file) notFound();
  const { profile, now } = file;
  const name = `${profile.firstName} ${profile.lastName}`;
  const account = accountOf(documents, due);
  // Quotes are offers, not amounts owed.
  const billed = documents.filter((d) => d.kind !== "devis").reverse();
  const payments = accountPayments(documents, file.payments).reverse();
  const totals = [["Total facturé TTC", account.billed], ["Encaissé", account.received], ["Reste à payer", account.left], ["Dont en retard", account.overdue]] as const;
  const stateOf = (d: (typeof billed)[number]) => (isLate(d, now) ? "En retard" : d.status === "payee" ? "Réglée" : STATUS_META[d.status].label);
  const fileName = `Relevé ${name} ${formatDateShort(now)}`;
  const head = (labels: string[]) => <thead className="border-y border-line text-left text-xs text-ink-muted"><tr>{labels.map((label, i) => <th key={label} scope="col" className={i === labels.length - 1 ? "py-1.5 text-right font-semibold" : "py-1.5 pr-3 font-semibold"}>{label}</th>)}</tr></thead>;
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-2 print:hidden">
        <BackLink href={`/gestion/eleves/${encodeURIComponent(id)}?onglet=finances`}>Finances de {name}</BackLink>
        <PrintButton fileName={fileName} label="Imprimer le relevé" />
      </div>
      <AutoPrint fileName={fileName} />
      <article aria-labelledby="releve-titre" className="rounded-2xl border border-line bg-surface p-5 text-sm text-ink shadow-card sm:p-8 print:rounded-none print:border-0 print:p-0 print:text-[12px] print:shadow-none">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 id="releve-titre" className="text-2xl font-extrabold tracking-tight">Relevé de compte</h1>
            <p className="text-ink-muted">Arrêté au {formatDate(now)}</p>
          </div>
          <address className="text-right leading-5 not-italic"><span className="block font-bold">{school.legalName}</span><span className="block text-ink-muted">{school.address.line1}</span><span className="block text-ink-muted">{school.address.postalCode} {school.address.city}</span></address>
        </div>
        <address className="mt-5 leading-5 not-italic"><span className="block font-bold">{name}</span>{addressLines(profile.address).map((line) => <span key={line} className="block">{line}</span>)}</address>

        <dl className="mt-5 grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line sm:grid-cols-4 print:grid-cols-4">
          {totals.map(([label, value]) => <div key={label} className="bg-surface px-3 py-2"><dt className="text-xs text-ink-muted">{label}</dt><dd className="text-base font-bold tabular-nums">{money(value)}</dd></div>)}
        </dl>
        {account.notInvoiced > 0 && <p className="mt-1.5 text-xs text-ink-muted">Le reste à payer comprend {money(account.notInvoiced)} d’échéances qui ne sont pas encore facturées.</p>}

        <h2 className="mt-6 mb-2 text-base font-bold">Factures et avoirs</h2>
        {billed.length === 0 ? <p className="text-ink-muted">Aucune facture.</p> : (
          // On a phone the date and the state go under the name of the document.
          <table className="w-full max-sm:[&_:is(td,th):is(:nth-child(1),:nth-child(3))]:hidden">
            {head(["Date", "Document", "État", "Montant TTC", "Reste"])}
            <tbody className="divide-y divide-line">
              {billed.map((d) => (
                <tr key={d.id} className="break-inside-avoid align-top">
                  <td className="py-1.5 pr-3 whitespace-nowrap">{formatDateShort(d.issuedAt)}</td>
                  <th scope="row" className="py-1.5 pr-3 text-left font-normal"><span className="font-semibold">{d.title}</span><span className="block text-xs text-ink-muted">{KIND_LABEL[d.kind]} {d.number}<span className="sm:hidden"> · {formatDateShort(d.issuedAt)} · {stateOf(d)}</span></span></th>
                  <td className="py-1.5 pr-3">{stateOf(d)}</td>
                  <td className="py-1.5 pr-3 whitespace-nowrap tabular-nums">{money(d.totals.totalTtc)}</td>
                  <td className="py-1.5 text-right font-semibold whitespace-nowrap tabular-nums">{money(d.left ?? 0)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        <h2 className="mt-6 mb-2 text-base font-bold">Règlements reçus</h2>
        {payments.length === 0 ? <p className="text-ink-muted">Aucun règlement.</p> : (
          <table className="w-full max-sm:[&_:is(td,th):nth-child(3)]:hidden">
            {head(["Date", "Moyen", "Facture", "Montant"])}
            <tbody className="divide-y divide-line">
              {payments.map((p) => (
                <tr key={p.id} className="break-inside-avoid">
                  <td className="py-1.5 pr-3 whitespace-nowrap">{formatDateShort(p.at)}</td>
                  <td className="py-1.5 pr-3">{PAYMENT_METHOD_META[p.method].label}<span className="block text-xs text-ink-muted sm:hidden">{p.number}</span></td>
                  <td className="py-1.5 pr-3">{p.number}</td>
                  <td className="py-1.5 text-right font-semibold whitespace-nowrap tabular-nums">{money(p.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <footer className="mt-8 border-t border-line pt-3 text-center text-xs text-ink-subtle">{legalFooter(school).map((line) => <p key={line}>{line}</p>)}</footer>
      </article>
    </>
  );
}

export default function StudentStatementPage({ params }: Props) {
  return (
    <div data-billing-page className="mx-auto w-full max-w-7xl">
      <PrintStyle css={PRINT_CSS} />
      <Suspense fallback={<BillingDocumentSkeleton />}><Statement params={params} /></Suspense>
    </div>
  );
}
