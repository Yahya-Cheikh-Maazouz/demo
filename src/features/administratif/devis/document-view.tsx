import { Ban, BadgeCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { LoadingLabel, Skeleton } from "@/components/ui/skeleton";
import { PAYMENT_METHOD_META } from "@/features/paiements/payment-meta";
import { SignatureDrawing } from "@/features/contrats/signature/signature-drawing";
import { formatVatRate, QUOTE_LICENCE_LABELS, toEuros } from "@/lib/billing-amounts";
import { formatCurrency, formatDate, formatDateShort } from "@/lib/format";
import type { ClientBillingDocument } from "@/lib/types";
import { TotalsSummary } from "../totals";
import { KIND_LABEL, legalFooter, STATUS_META } from "./meta";

const amount = (cents: number) => formatCurrency(toEuros(cents));
const quantity = new Intl.NumberFormat("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

type DocumentViewProps = {
  doc: ClientBillingDocument;
  /** Commercial name shown in the header (the legal name is in the footer). */
  schoolName: string;
  /** Letters of the logo square when the school has no logo. */
  initials: string;
};

/**
 * Printable quote, invoice or credit note. Everything about the school comes from the document's
 * issuer (the identity of the settings, frozen when it was issued): nothing is typed again.
 * On screen a paper-like card; in print the page hides the app shell and the card loses its frame.
 */
export function BillingDocumentView({ doc, schoolName, initials }: DocumentViewProps) {
  const { issuer } = doc;
  const isQuote = doc.kind === "devis";
  const status = STATUS_META[doc.status];
  const titleId = `document-${doc.number}`;
  const exempt = doc.totals.vat === 0 && !issuer.vatNumber;

  return (
    <article
      aria-labelledby={titleId}
      className="rounded-3xl border border-line bg-surface p-5 text-ink shadow-card sm:p-10 print:rounded-none print:border-0 print:p-0 print:text-[12px] print:shadow-none"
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

      <header className="flex flex-col-reverse gap-6 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-xs font-bold tracking-[0.14em] text-ink-subtle uppercase">{KIND_LABEL[doc.kind]}</p>
          <h1 id={titleId} className="mt-1 text-3xl font-extrabold tracking-[-0.03em] tabular-nums sm:text-4xl">
            <span className="sr-only">{KIND_LABEL[doc.kind]} </span>
            {doc.number}
          </h1>
          <div className="mt-3">
            <Badge tone={status.tone} icon={status.icon}>
              <span className="sr-only">Statut : </span>
              {status.label}
            </Badge>
          </div>
        </div>
        <div className="flex items-start gap-3 sm:flex-row-reverse sm:text-right">
          {issuer.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- served by the school's own route, any size
            <img src={issuer.logoUrl} alt={`Logo de ${schoolName}`} className="h-14 w-auto max-w-40 shrink-0 object-contain" />
          ) : (
            <span
              aria-hidden
              className="flex size-14 shrink-0 items-center justify-center rounded-2xl bg-brand text-lg font-extrabold text-on-brand [print-color-adjust:exact]"
            >
              {initials}
            </span>
          )}
          <address className="min-w-0 text-sm leading-6 not-italic">
            <span className="block text-base font-bold">{schoolName}</span>
            <span className="block text-ink-muted">{issuer.address.line1}</span>
            <span className="block text-ink-muted">
              {issuer.address.postalCode} {issuer.address.city}
            </span>
            <span className="block break-all text-ink-muted">{issuer.email}</span>
            <span className="block text-ink-muted tabular-nums">{issuer.phone}</span>
          </address>
        </div>
      </header>

      <div className="mt-8 grid gap-6 rounded-2xl bg-subtle/70 p-4 sm:grid-cols-2 sm:p-5 print:bg-transparent print:p-0">
        <dl className="grid grid-cols-[auto_1fr] content-start gap-x-4 gap-y-1 text-sm">
          <dt className="text-ink-muted">Référence</dt>
          <dd className="font-semibold tabular-nums">{doc.number}</dd>
          <dt className="text-ink-muted">Date d&apos;émission</dt>
          <dd className="font-semibold">
            <time dateTime={doc.issuedAt}>{formatDateShort(doc.issuedAt)}</time>
          </dd>
          {isQuote && doc.validUntil && (
            <>
              <dt className="text-ink-muted">Valable jusqu&apos;au</dt>
              <dd className="font-semibold">
                <time dateTime={doc.validUntil}>{formatDateShort(doc.validUntil)}</time>
              </dd>
            </>
          )}
          {doc.kind === "facture" && doc.dueAt && (
            <>
              <dt className="text-ink-muted">Échéance</dt>
              <dd className="font-semibold">
                <time dateTime={doc.dueAt}>{formatDateShort(doc.dueAt)}</time>
              </dd>
            </>
          )}
          {doc.quoteNumber && (
            <>
              <dt className="text-ink-muted">Devis accepté</dt>
              <dd className="font-semibold tabular-nums">{doc.quoteNumber}</dd>
            </>
          )}
          {doc.kind === "avoir" && doc.invoiceNumber && (
            <>
              <dt className="text-ink-muted">Facture annulée</dt>
              <dd className="font-semibold tabular-nums">{doc.invoiceNumber}</dd>
            </>
          )}
        </dl>
        <section aria-labelledby={`${titleId}-client`}>
          <h2 id={`${titleId}-client`} className="text-xs font-bold tracking-[0.14em] text-ink-subtle uppercase">
            Client
          </h2>
          <address className="mt-1.5 text-sm leading-6 not-italic">
            <span className="block font-semibold">{doc.client.name}</span>
            {doc.client.address.split("\n").map((line, i) => (
              <span key={i} className="block">
                {line}
              </span>
            ))}
            {doc.client.email && <span className="block break-all text-ink-muted">{doc.client.email}</span>}
            {doc.client.phone && <span className="block text-ink-muted tabular-nums">{doc.client.phone}</span>}
            {isQuote && doc.client.birthDate && <span className="block text-ink-muted">Date de naissance : {formatDateShort(`${doc.client.birthDate}T12:00:00Z`)}</span>}
            {isQuote && doc.client.licence && <span className="block text-ink-muted">Permis envisagé : {QUOTE_LICENCE_LABELS[doc.client.licence]}</span>}
          </address>
        </section>
      </div>

      <h2 className="mt-8 text-xl font-extrabold tracking-[-0.02em]">{doc.title}</h2>

      {/* Phone: one card per line. The table takes over from `sm`, and always on paper. */}
      <ul aria-label={`Lignes ${isQuote ? "du devis" : doc.kind === "avoir" ? "de l'avoir" : "de la facture"}`} className="mt-4 space-y-2 sm:hidden print:hidden">
        {doc.lines.map((line, i) => (
          <li key={i} className="rounded-2xl border border-line p-3.5 text-sm">
            <div className="flex items-start justify-between gap-3">
              <p className="min-w-0 font-semibold">{line.label}</p>
              <p className="shrink-0 font-bold tabular-nums">
                <span className="sr-only">Montant TTC : </span>
                {amount(line.totalTtc)}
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

      <div className="mt-4 hidden overflow-x-auto sm:block print:block print:overflow-visible">
        <table className="w-full text-sm">
          <caption className="sr-only">
            Lignes {isQuote ? "du devis" : doc.kind === "avoir" ? "de l'avoir" : "de la facture"} {doc.number}
          </caption>
          <thead>
            <tr className="bg-brand text-left text-xs font-semibold text-on-brand [print-color-adjust:exact]">
              <th scope="col" className="rounded-l-xl py-2.5 pr-3 pl-3 font-semibold">
                Désignations
              </th>
              <th scope="col" className="px-3 py-2.5 text-right font-semibold">
                Quantité
              </th>
              <th scope="col" className="px-3 py-2.5 text-right font-semibold">
                Prix unit. HT
              </th>
              <th scope="col" className="px-3 py-2.5 text-right font-semibold">
                Montant HT
              </th>
              <th scope="col" className="px-3 py-2.5 text-right font-semibold">
                TVA
              </th>
              <th scope="col" className="rounded-r-xl py-2.5 pr-3 pl-3 text-right font-semibold">
                Montant TTC
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {doc.lines.map((line, i) => (
              <tr key={i} className="break-inside-avoid">
                <th scope="row" className="py-2.5 pr-3 pl-3 text-left font-medium">
                  {line.label}
                </th>
                <td className="px-3 py-2.5 text-right tabular-nums">{quantity.format(line.quantity)}</td>
                <td className="px-3 py-2.5 text-right tabular-nums">{amount(line.unitPriceHt)}</td>
                <td className="px-3 py-2.5 text-right tabular-nums">{amount(line.totalHt)}</td>
                <td className="px-3 py-2.5 text-right tabular-nums">
                  {amount(line.vat)}
                  <span className="block text-xs text-ink-subtle">{formatVatRate(line.vatRate)}</span>
                </td>
                <td className="py-2.5 pr-3 pl-3 text-right font-semibold tabular-nums">{amount(line.totalTtc)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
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

      <div className="mt-6 grid gap-6 sm:grid-cols-[minmax(0,1fr)_17rem] print:grid-cols-[minmax(0,1fr)_17rem]">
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
          {isQuote && doc.validityDays !== null && <p>Devis valable {doc.validityDays} jours.</p>}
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

      {isQuote && (
        <section aria-labelledby={`${titleId}-accord`} className="mt-8 break-inside-avoid rounded-2xl border border-line-strong p-4 sm:p-5">
          <h2 id={`${titleId}-accord`} className="font-bold">
            Bon pour accord
          </h2>
          {doc.signature ? (
            <>
              <p className="mt-2 flex items-start gap-2 text-sm font-semibold text-success">
                <BadgeCheck className="mt-0.5 size-4 shrink-0" aria-hidden />
                Signé le {formatDate(doc.signature.signedAt)} par {doc.signature.signedBy}
                {doc.signature.method === "agence" ? " (à l'agence)" : " (en ligne)"}.
              </p>
              {doc.signature.drawing && <SignatureDrawing drawing={doc.signature.drawing} label={`Signature de ${doc.signature.signedBy}`} className="mt-3 max-w-64" />}
            </>
          ) : (
            <div className="mt-3 grid gap-4 text-sm text-ink-muted sm:grid-cols-2">
              <p>
                Date :<span className="mt-6 block border-b border-dashed border-line-strong" aria-hidden />
              </p>
              <p>
                Signature du client, précédée de la mention « Bon pour accord » :
                <span className="mt-6 block border-b border-dashed border-line-strong" aria-hidden />
              </p>
            </div>
          )}
        </section>
      )}

      <footer className="mt-10 border-t border-line pt-5 text-center text-xs leading-5 text-ink-subtle print:break-inside-avoid">
        {issuer.certifications.length > 0 && (
          <ul aria-label="Labels et certifications" className="mb-4 flex flex-wrap items-center justify-center gap-2">
            {issuer.certifications.map((c) =>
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
        {issuer.footerText && <p className="mb-2 whitespace-pre-line text-ink-muted">{issuer.footerText}</p>}
        {legalFooter(issuer).map((line) => (
          <p key={line}>{line}</p>
        ))}
        <p>
          {issuer.email} · {issuer.phone}
        </p>
      </footer>
    </article>
  );
}

export function BillingDocumentSkeleton() {
  return (
    <div className="rounded-3xl border border-line bg-surface p-5 shadow-card sm:p-10">
      <LoadingLabel>Chargement du document…</LoadingLabel>
      <div className="flex flex-col-reverse gap-6 sm:flex-row sm:justify-between">
        <div className="space-y-3">
          <Skeleton className="h-3 w-16" />
          <Skeleton className="h-(--button-height) w-56" />
          <Skeleton className="h-6 w-24 rounded-full" />
        </div>
        <div className="flex gap-3">
          <Skeleton className="size-14 rounded-2xl" />
          <div className="space-y-2">
            <Skeleton className="h-5 w-40" />
            <Skeleton className="h-4 w-36" />
            <Skeleton className="h-4 w-28" />
            <Skeleton className="h-4 w-44" />
          </div>
        </div>
      </div>
      <Skeleton className="mt-8 h-32 w-full rounded-2xl" />
      <Skeleton className="mt-8 h-7 w-72" />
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
