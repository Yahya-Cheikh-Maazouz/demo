import { Ban, BadgeCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { LoadingLabel, Skeleton } from "@/components/ui/skeleton";
import { PAYMENT_METHOD_META } from "@/features/paiements/payment-meta";
import { formatVatRate, QUOTE_LICENCE_LABELS, toEuros } from "@/lib/billing-amounts";
import { cn } from "@/lib/cn";
import { formatCurrency, formatDate, formatDateShort } from "@/lib/format";
import type { ClientBillingDocument } from "@/lib/types";
import { DEMO_DOCUMENT, hasQualiopi } from "@/lib/quote-rules";
import { TotalsSummary } from "../totals";
import { KIND_LABEL, legalFooter, statusMetaOf } from "./meta";
import { QuoteAcceptance, QuoteRealisticCost, QuoteSchedule, QuoteTraining } from "./quote-parts";

const amount = (cents: number) => formatCurrency(toEuros(cents));
const quantity = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 });

type DocumentViewProps = {
  doc: ClientBillingDocument;
  /** Commercial name shown in the header (the legal name is in the footer); a signed quote keeps its own. */
  schoolName: string;
  /** Letters of the logo square when the school has no logo. */
  initials: string;
  /** Beside the editor: not the page's main heading. */
  preview?: boolean;
};

/**
 * Printable quote, invoice or credit note. Everything about the school comes from the document's
 * issuer (the identity of the settings, frozen when it was issued): nothing is typed again.
 * On screen a paper-like card; in print the page hides the app shell and the card loses its frame.
 */
export function BillingDocumentView({ doc, schoolName, initials, preview = false }: DocumentViewProps) {
  const { issuer, quote } = doc;
  const school = doc.school ?? { name: schoolName, initials };
  const Heading = preview ? "p" : "h1";
  // The label is an option of the quote; hidden, never added when the school does not hold it.
  const certifications = quote && !quote.qualiopi ? issuer.certifications.filter((c) => !hasQualiopi({ certifications: [c] })) : issuer.certifications;
  const isQuote = doc.kind === "devis";
  const status = statusMetaOf(doc);
  const titleId = `document-${doc.id}`;
  const exempt = doc.totals.vat === 0 && !issuer.vatNumber;
  const facts: Array<[string, string]> = [["Émis le", formatDateShort(doc.issuedAt)]];
  if (isQuote && doc.validUntil) facts.push(["Valable jusqu'au", `${formatDateShort(doc.validUntil)}${doc.validityDays === null ? "" : ` (${doc.validityDays} jours)`}`]);
  if (doc.kind === "facture" && doc.dueAt) facts.push(["Échéance", formatDateShort(doc.dueAt)]);
  if (doc.quoteNumber) facts.push(["Devis accepté", doc.quoteNumber]);
  if (doc.kind === "avoir" && doc.invoiceNumber) facts.push(["Facture annulée", doc.invoiceNumber]);

  return (
    <article
      aria-labelledby={titleId}
      // A quote made with the editor prints more (schedule, signatures, seal): smaller, it holds on one page.
      className={cn("rounded-lg border border-t-[5px] border-line border-t-brand bg-surface p-5 text-ink shadow-card sm:p-8 print:rounded-none print:border-x-0 print:border-b-0 print:p-0 print:pt-4! print:text-[12px] print:shadow-none", isQuote && "az-acte print:[zoom:0.76] print:[&_address]:leading-5")}
    >
      {doc.status === "annulee" && doc.cancellation && (
        <p className="mb-6 flex items-start gap-2 rounded-2xl border border-danger/25 bg-danger-soft p-4 text-sm font-semibold text-danger print:bg-transparent">
          <Ban className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>
            Facture annulée le {formatDate(doc.cancellation.at)}
            {doc.creditNoteNumber ? ` par l'avoir ${doc.creditNoteNumber}` : ""}. Motif : {doc.cancellation.reason}
          </span>
        </p>
      )}

      <header>
        <div className="flex flex-col gap-4 border-b border-line-strong pb-4 sm:flex-row sm:items-start sm:justify-between print:flex-row print:justify-between print:pb-3">
          <div className="flex min-w-0 items-center gap-3">
            {issuer.logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element -- served by the school's own route, any size
              <img src={issuer.logoUrl} alt={`Logo de ${school.name}`} className="h-12 w-auto max-w-40 shrink-0 object-contain" />
            ) : (
              <span
                aria-hidden
                className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-brand text-base font-extrabold text-on-brand [print-color-adjust:exact]"
              >
                {school.initials}
              </span>
            )}
            <div className="min-w-0">
              <p className="text-xl leading-tight font-extrabold tracking-[-0.02em] text-brand">{school.name}</p>
              {issuer.legalName !== school.name && <p className="text-sm text-ink-muted">{issuer.legalName}</p>}
            </div>
          </div>
          <address className="min-w-0 text-[13px] leading-5 text-ink-muted not-italic sm:text-right print:text-right">
            <span className="block font-bold text-ink">{issuer.legalName}</span>
            <span className="block">
              {issuer.address.line1}, {issuer.address.postalCode} {issuer.address.city}
            </span>
            <span className="block wrap-break-word">
              Tél. : <span className="whitespace-nowrap tabular-nums">{issuer.phone}</span> · {issuer.email}
            </span>
            <span className="block font-bold text-ink">Agrément préfectoral : {issuer.approvalNumber}</span>
          </address>
        </div>
        <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between print:mt-3 print:flex-row print:justify-between">
          <Heading id={titleId} className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
            <span className="text-2xl leading-none font-extrabold tracking-[-0.01em] text-brand uppercase">{KIND_LABEL[doc.kind]}</span>
            <Badge tone={status.tone} icon={status.icon}>
              <span className="sr-only">Statut : </span>
              {status.label}
            </Badge>
            <span className="basis-full text-sm font-semibold tabular-nums">N° {doc.number}</span>
          </Heading>
          <dl className="text-sm sm:text-right print:text-right">
            {facts.map(([label, value]) => (
              <div key={label}>
                <dt className="inline text-ink-muted">{label} : </dt>
                <dd className="inline font-semibold tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>
        </div>
      </header>

      <div className={cn("mt-4 rounded-lg border border-line-strong bg-subtle/40 text-sm print:mt-3 print:bg-transparent", quote && "sm:grid sm:grid-cols-2 print:grid print:grid-cols-2")}>
        <section aria-labelledby={`${titleId}-client`} className="p-4 print:p-3">
          <h2 id={`${titleId}-client`} className="text-xs font-bold tracking-[0.08em] text-ink-subtle uppercase">
            {isQuote ? "Élève / bénéficiaire" : "Client"}
          </h2>
          <address className="mt-1.5 leading-5 text-ink-muted not-italic">
            <span className="block text-[15px] font-bold text-ink">{doc.client.name}</span>
            {isQuote && doc.client.licence && <span className="block">Permis envisagé : {QUOTE_LICENCE_LABELS[doc.client.licence]}</span>}
            {isQuote && doc.client.birthDate && <span className="block">Date de naissance : {formatDateShort(`${doc.client.birthDate}T12:00:00Z`)}</span>}
            {doc.client.address.split("\n").map((line, i) => (
              <span key={i} className="block">
                {line}
              </span>
            ))}
            {doc.client.email && <span className="block break-all">{doc.client.email}</span>}
            {doc.client.phone && <span className="block tabular-nums">{doc.client.phone}</span>}
            {quote && <span className="block">NEPH : {quote.neph ?? "Dossier ANTS à faire"}</span>}
          </address>
        </section>
        {quote && <QuoteTraining doc={doc} quote={quote} titleId={titleId} />}
      </div>

      <h2 className="mt-5 text-lg font-bold tracking-[-0.01em]">{doc.title}</h2>

      {/* Narrow document (phone, « Signer sur place »): one card per line. The table takes over when it fits, and always on paper. */}
      <div className="@container">
      <ul aria-label={`Lignes ${isQuote ? "du devis" : doc.kind === "avoir" ? "de l'avoir" : "de la facture"}`} className="mt-4 space-y-2 @xl:hidden print:hidden">
        {doc.lines.map((line, i) => (
          <li key={i} className="rounded-2xl border border-line p-3.5 text-sm">
            <div className="flex items-start justify-between gap-3">
              <p className="min-w-0 font-semibold">{line.label}</p>
              <p className="shrink-0 font-bold tabular-nums">
                <span className="sr-only">Montant TTC : </span>
                {line.offered ? "Offert" : amount(line.totalTtc)}
              </p>
            </div>
            <p className="mt-1 text-ink-muted tabular-nums">
              {quantity.format(line.quantity)} × {amount(line.unitPriceHt)} HT = {amount(line.totalHt)} HT
            </p>
            <p className="text-ink-muted tabular-nums">
              TVA {formatVatRate(line.vatRate)} : {amount(line.vat)}
            </p>
          </li>
        ))}
      </ul>

      <div className="mt-4 hidden overflow-x-auto @xl:block print:block print:overflow-visible">
        <table className="w-full text-sm">
          <caption className="sr-only">
            Lignes {isQuote ? "du devis" : doc.kind === "avoir" ? "de l'avoir" : "de la facture"} {doc.number}
          </caption>
          <thead>
            <tr className="bg-brand text-left text-xs font-bold tracking-wide text-on-brand uppercase [print-color-adjust:exact]">
              <th scope="col" className="rounded-tl-md px-3 py-2">
                Désignation
              </th>
              <th scope="col" className="px-3 py-2 text-right">
                Qté
              </th>
              <th scope="col" className="px-3 py-2 text-right">
                PU HT
              </th>
              <th scope="col" className="px-3 py-2 text-right">
                Total HT
              </th>
              <th scope="col" className="px-3 py-2 text-right">
                TVA
              </th>
              <th scope="col" className="rounded-tr-md px-3 py-2 text-right">
                Total TTC
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {doc.lines.map((line, i) => (
              <tr key={i} className={cn("break-inside-avoid", quote && "print:[&>*]:py-1.5")}>
                <th scope="row" className="py-2.5 pr-3 pl-3 text-left font-medium">
                  {line.label}
                  {line.added && <span className="ml-1.5 text-xs font-normal text-ink-subtle">supplément</span>}
                </th>
                <td className="px-3 py-2.5 text-right tabular-nums">{quantity.format(line.quantity)}</td>
                <td className="px-3 py-2.5 text-right tabular-nums">{amount(line.unitPriceHt)}</td>
                <td className="px-3 py-2.5 text-right tabular-nums">{amount(line.totalHt)}</td>
                <td className="px-3 py-2.5 text-right tabular-nums">
                  {amount(line.vat)}
                  <span className="ml-1 text-xs whitespace-nowrap text-ink-subtle">{formatVatRate(line.vatRate)}</span>
                </td>
                <td className="py-2.5 pr-3 pl-3 text-right font-semibold tabular-nums">{line.offered ? "Offert" : amount(line.totalTtc)}</td>
              </tr>
            ))}
          </tbody>
          {/* On paper a table footer repeats on every page: the total only comes after the last line. */}
          <tfoot className="print:table-row-group">
            <tr className="border-t-2 border-line-strong font-bold">
              <th scope="row" colSpan={3} className="py-3 pr-3 pl-3 text-left">
                Total
              </th>
              <td className="px-3 py-3 text-right tabular-nums">{amount(doc.totals.totalHt)}</td>
              <td className="px-3 py-3 text-right tabular-nums">{amount(doc.totals.vat)}</td>
              <td className="py-3 pr-3 pl-3 text-right tabular-nums">{amount(doc.totals.totalTtc)}</td>
            </tr>
          </tfoot>
        </table>
      </div>

      <div className="mt-6 grid gap-6 @xl:grid-cols-[minmax(0,1fr)_17rem] print:mt-4 print:break-inside-avoid print:grid-cols-[minmax(0,1fr)_17rem]">
        <div className="space-y-2 text-sm">
          <p>
            <span className="text-ink-muted">Statut : </span>
            <span className="font-semibold">{status.label}</span>
            {doc.payment && (
              <span className="text-ink-muted">
                {" "}
                le {formatDate(doc.payment.at)} {PAYMENT_METHOD_META[doc.payment.method].phrase}
              </span>
            )}
          </p>
          {(doc.left || (doc.payments?.length ?? 0) > 1) && doc.payments?.map((p) => (
            <p key={p.id} className="text-ink-muted">Règlement de {amount(p.amount)} le {formatDate(p.at)} {PAYMENT_METHOD_META[p.method].phrase}</p>
          ))}
          {doc.payments && !!doc.left && <p className="font-semibold">Reste à payer : {amount(doc.left)}</p>}
          {quote && <QuoteSchedule quote={quote} />}
          {doc.kind === "avoir" && doc.invoiceNumber && (
            <p>
              Avoir annulant la facture {doc.invoiceNumber}
              {doc.note ? ` — motif : ${doc.note}` : ""}.
            </p>
          )}
          {doc.note && doc.kind !== "avoir" && <p className="whitespace-pre-line text-ink-muted">{doc.note}</p>}
          {exempt && <p className="text-ink-muted">TVA non applicable, article 293 B du Code général des impôts.</p>}
        </div>
        <TotalsSummary totals={doc.totals} />
      </div>
      </div>

      {quote?.extras && <QuoteRealisticCost total={doc.totals.totalTtc} extras={quote.extras} />}
      {isQuote && <QuoteAcceptance doc={doc} titleId={titleId} />}

      <footer className="mt-10 border-t border-line pt-5 print:mt-4 print:pt-3 text-center text-xs leading-5 text-ink-subtle print:leading-4 print:break-inside-avoid">
        {certifications.length > 0 && (
          <ul aria-label="Labels et certifications" className="mb-4 flex flex-wrap items-center justify-center gap-2 print:mb-2">
            {certifications.map((c) =>
              c.imageUrl ? (
                <li key={c.id}>
                  {/* eslint-disable-next-line @next/next/no-img-element -- served by the school's own route */}
                  <img src={c.imageUrl} alt={c.label} className="h-10 w-auto max-w-32 object-contain" />
                </li>
              ) : (
                <li
                  key={c.id}
                  className="inline-flex items-center gap-1 rounded-full border border-line-strong px-2.5 py-1 font-semibold text-ink-muted"
                >
                  <BadgeCheck className="size-3.5 shrink-0 text-brand" aria-hidden />
                  {c.label}
                </li>
              ),
            )}
          </ul>
        )}
        {quote?.mentions && (
          <div className="mb-2 text-ink-muted">
            {/* One after the other on paper, to hold on one page. */}
            {quote.mentions.map((line) => (
              <p key={line} className="print:inline">
                {line}{" "}
              </p>
            ))}
          </div>
        )}
        {issuer.footerText && <p className="mb-2 whitespace-pre-line text-ink-muted">{issuer.footerText}</p>}
        {legalFooter(issuer).map((line) => (
          <p key={line}>{line}</p>
        ))}
        <p>
          {issuer.email} · {issuer.phone}
        </p>
        {doc.kind === "devis" && <p className="font-semibold">{DEMO_DOCUMENT}</p>}
      </footer>
    </article>
  );
}

export function BillingDocumentSkeleton() {
  return (
    <div className="rounded-lg border border-line bg-surface p-5 shadow-card sm:p-8">
      <LoadingLabel>Chargement du document…</LoadingLabel>
      <div className="flex flex-col gap-4 sm:flex-row sm:justify-between">
        <div className="flex items-center gap-3">
          <Skeleton className="size-12 rounded-xl" />
          <Skeleton className="h-6 w-44" />
        </div>
        <div className="space-y-2">
          <Skeleton className="h-4 w-56" />
          <Skeleton className="h-4 w-56" />
          <Skeleton className="h-4 w-56" />
        </div>
      </div>
      <Skeleton className="mt-8 h-7 w-48" />
      <Skeleton className="mt-4 h-36 w-full rounded-lg" />
      <Skeleton className="mt-5 h-7 w-72" />
      <Skeleton className="mt-4 h-(--button-height) w-full rounded-xl" />
      {[0, 1, 2, 3, 4].map((i) => (
        <Skeleton key={i} className="mt-3 h-8 w-full" />
      ))}
      <Skeleton className="mt-6 ml-auto h-28 w-64" />
      <Skeleton className="mt-8 h-24 w-full rounded-2xl" />
      <Skeleton className="mt-10 h-16 w-full" />
    </div>
  );
}
