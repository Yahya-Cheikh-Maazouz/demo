import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, FileText, LockKeyhole } from "lucide-react";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { ButtonLink } from "@/components/ui/button";
import { AccountingTitle } from "@/features/comptabilite/accounting-ui";
import { getAccountingDocument } from "@/lib/api/comptabilite";
import { formatCurrency, formatDateShort, formatTime } from "@/lib/format";
import { getAccountingSnapshot } from "@/lib/api/comptabilite";

export const metadata: Metadata = { title: "Pièce comptable" };
const money = (amount: number) => formatCurrency(amount / 100);
const statusLabel: Record<string, string> = { brouillon: "Brouillon", a_signer: "Envoyé", signe: "Signé", refuse: "Refusé", expire: "Expiré", a_payer: "À payer", payee: "Soldée", annulee: "Annulée", emis: "Émise" };

export default async function AccountingDocumentPage({ params, searchParams }: { params: Promise<{ number: string }>; searchParams: Promise<{ office?: string | string[]; tab?: string | string[]; period?: string | string[]; sort?: string | string[]; from?: string | string[]; to?: string | string[]; q?: string | string[]; status?: string | string[] }> }) {
  const [{ number }, query] = await Promise.all([params, searchParams]);
  const office = typeof query.office === "string" ? query.office : null;
  const [doc, snapshot] = await Promise.all([getAccountingDocument(number, office), getAccountingSnapshot({ office })]);
  if (!doc) notFound();
  const selectedOffice = snapshot.scope.selectedOffice;
  const back = new URLSearchParams({
    tab: typeof query.tab === "string" ? query.tab : doc.kind === "facture" ? "factures" : doc.kind === "devis" ? "devis" : "avoirs",
    period: typeof query.period === "string" ? query.period : "mois",
    sort: typeof query.sort === "string" ? query.sort : "date-desc",
    from: typeof query.from === "string" ? query.from : "",
    to: typeof query.to === "string" ? query.to : "",
    q: typeof query.q === "string" ? query.q : "",
    status: typeof query.status === "string" ? query.status : "tous",
  });
  if (selectedOffice) back.set("office", selectedOffice);
  return (
    <div className="space-y-4">
      <AccountingTitle title={doc.kind === "facture" ? "Facture" : doc.kind === "devis" ? "Devis" : "Avoir"} description="Détail comptable · données personnelles réduites au payeur et au bénéficiaire" scope={snapshot.scope} office={selectedOffice} />
      <ButtonLink href={`/gestion/comptabilite/documents?${back}`} variant="secondary" icon={<ArrowLeft className="size-4" aria-hidden />}>Retour aux pièces</ButtonLink>
      <Card>
        <CardHeader title={`${doc.number} · ${doc.title}`} description={`${formatDateShort(doc.issuedAt)} · ${statusLabel[doc.status] ?? doc.status}`} icon={<FileText className="size-5" aria-hidden />} />
        <CardBody className="grid gap-5 lg:grid-cols-[1.4fr_0.8fr]">
          <div className="min-w-0">
            <div className="mb-3 rounded-xl bg-subtle p-3 text-sm"><p><strong>Payeur :</strong> {doc.clientName}</p>{doc.beneficiaryName && <p className="mt-1"><strong>Élève bénéficiaire :</strong> {doc.beneficiaryName}</p>}</div>
            <div className="overflow-x-auto rounded-xl border border-line"><table className="az-stack w-full text-sm"><thead className="bg-subtle text-xs uppercase text-ink-muted"><tr><th className="px-3 py-2 text-left">Ligne</th><th className="px-3 py-2 text-right">HT</th><th className="px-3 py-2 text-right">TVA</th><th className="px-3 py-2 text-right">TTC</th></tr></thead><tbody className="divide-y divide-line">{doc.lines.map((line, index) => <tr key={`${line.label}-${index}`}><td className="px-3 py-2.5"><span>{line.label}<span className="block text-xs text-ink-muted">Quantité {line.quantity} · TVA {line.vatRate / 100}%</span></span></td><td data-label="HT" className="px-3 py-2.5 text-right tabular-nums">{money(line.totalHt)}</td><td data-label="TVA" className="px-3 py-2.5 text-right tabular-nums">{money(line.vat)}</td><td data-label="TTC" className="px-3 py-2.5 text-right font-semibold tabular-nums">{money(line.totalTtc)}</td></tr>)}</tbody><tfoot className="border-t border-line bg-subtle/50 font-semibold"><tr><td className="px-3 py-2">Total</td><td data-label="HT" className="px-3 py-2 text-right tabular-nums">{money(doc.totals.totalHt)}</td><td data-label="TVA" className="px-3 py-2 text-right tabular-nums">{money(doc.totals.vat)}</td><td data-label="TTC" className="px-3 py-2 text-right tabular-nums">{money(doc.totals.totalTtc)}</td></tr></tfoot></table></div>
          </div>
          <div className="space-y-3">
            <div className="rounded-xl border border-line p-3"><h2 className="font-semibold">Situation financière</h2><dl className="mt-2 grid grid-cols-2 gap-y-2 text-sm"><dt className="text-ink-muted">Montant TTC</dt><dd className="text-right font-semibold tabular-nums">{money(doc.totals.totalTtc)}</dd><dt className="text-ink-muted">Reste dû</dt><dd className="text-right font-semibold tabular-nums">{money(doc.left)}</dd><dt className="text-ink-muted">Échéance</dt><dd className="text-right">{doc.dueAt ? formatDateShort(doc.dueAt) : "—"}</dd><dt className="text-ink-muted">Mode de règlement</dt><dd className="text-right">{doc.paymentMethod ?? "—"}</dd></dl></div>
            <div className="rounded-xl border border-line p-3"><h2 className="font-semibold">Liens et historique financier</h2><div className="mt-2 space-y-2 text-sm">{doc.quoteNumber && <p>Devis lié : <Link className="font-semibold text-brand underline" href={`/gestion/comptabilite/documents/${encodeURIComponent(doc.quoteNumber)}${selectedOffice ? `?office=${encodeURIComponent(selectedOffice)}` : ""}`}>{doc.quoteNumber}</Link></p>}{doc.invoiceNumber && <p>Facture liée : <Link className="font-semibold text-brand underline" href={`/gestion/comptabilite/documents/${encodeURIComponent(doc.invoiceNumber)}${selectedOffice ? `?office=${encodeURIComponent(selectedOffice)}` : ""}`}>{doc.invoiceNumber}</Link></p>}{doc.creditNoteNumber && <p>Avoir lié : <Link className="font-semibold text-brand underline" href={`/gestion/comptabilite/documents/${encodeURIComponent(doc.creditNoteNumber)}${selectedOffice ? `?office=${encodeURIComponent(selectedOffice)}` : ""}`}>{doc.creditNoteNumber}</Link></p>}{doc.payments.length ? doc.payments.map((payment) => <p key={payment.id} className="flex justify-between gap-2 border-t border-line pt-2"><span>{formatDateShort(payment.at)} · {payment.method} · {formatTime(payment.at)}</span><strong className="tabular-nums">{money(payment.amount)}</strong></p>) : <p className="text-ink-muted">Aucun règlement affecté.</p>}</div></div>
            <p className="flex items-start gap-2 rounded-xl bg-subtle px-3 py-2 text-xs text-ink-muted"><LockKeyhole className="mt-0.5 size-3.5 shrink-0" aria-hidden />Aperçu et téléchargement du justificatif indisponibles pour ce compte. Les montants détaillés restent consultables.</p>
          </div>
        </CardBody>
      </Card>
    </div>
  );
}

