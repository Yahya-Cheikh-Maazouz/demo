// What a quote prints besides its lines: the evaluation and the funding it relies on, the schedule,
// who signs (with the proof of each signature) and the seal. Server-safe, also used by the preview.

import { BadgeCheck, CircleX, FilePenLine, Fingerprint, ShieldAlert } from "lucide-react";
import { SignatureDrawing } from "@/features/contrats/signature/signature-drawing";
import { toEuros } from "@/lib/billing-amounts";
import { CONTRACT_PAYMENT_METHOD_LABELS, EVALUATION_SUPPORT_LABELS, SPLIT_LABELS } from "@/lib/contract-rules";
import { formatCurrency, formatDate, formatDateShort, formatHours, formatTime, formatUtc } from "@/lib/format";
import { isDay, QUOTE_FUNDING_LABELS, QUOTE_SIGNER_LABELS } from "@/lib/quote-rules";
import type { ClientBillingDocument, QuoteDetails, QuoteSignature } from "@/lib/types";

/** The preview and a draft can have a date not typed yet. */
const shortDay = (day: string) => (isDay(day) ? formatDateShort(`${day}T12:00:00Z`) : "date à renseigner");

/** Next to the student: the evaluation the quote relies on, then the funding and the companion. */
export function QuoteTraining({ doc, quote, titleId }: { doc: ClientBillingDocument; quote: QuoteDetails; titleId: string }) {
  const e = quote.evaluation;
  const funding = [QUOTE_FUNDING_LABELS[quote.funding], quote.funder, doc.cpfValidated && `validé le ${formatDateShort(doc.cpfValidated.at)}`].filter(Boolean).join(" · ");
  return (
    <section aria-labelledby={`${titleId}-evaluation`} className="border-line-strong p-4 leading-5 text-ink-muted max-sm:border-t sm:border-l print:border-t-0 print:border-l print:p-3">
      <h2 id={`${titleId}-evaluation`} className="text-xs font-bold tracking-[0.08em] text-ink-subtle uppercase">
        Évaluation préalable
      </h2>
      <p className="mt-1.5 text-[15px] font-bold text-ink">{e ? `${formatHours(e.hours)} ${e.estimated ? "estimées" : "retenues"}` : "Heures à évaluer"}</p>
      {e && (
        <p>
          {[`Réalisée le ${shortDay(e.date)}${e.evaluator ? ` par ${e.evaluator}` : ""}`, e.source === "papier" ? "report d'une fiche papier" : null, e.support && EVALUATION_SUPPORT_LABELS[e.support].toLowerCase()]
            .filter(Boolean)
            .join(", ")}
        </p>
      )}
      <p>
        Financement : <span className="font-semibold text-ink">{funding}</span>
      </p>
      {quote.company && (
        <p>
          {[quote.company.siret && `SIRET ${quote.company.siret}`, quote.company.address, quote.company.contact && `représentée par ${quote.company.contact}`].filter(Boolean).join(", ")}
        </p>
      )}
      {quote.companion && (
        <p>
          Accompagnateur : <span className="font-semibold text-ink">{quote.companion}</span>
        </p>
      )}
    </section>
  );
}

/** « Échéancier »: what is planned, neither an invoice nor a payment. */
export function QuoteSchedule({ quote }: { quote: QuoteDetails }) {
  const { split, method, instalments } = quote.payment;
  return (
    <div className="@container">
      <p className="font-semibold">
        Échéancier prévu : {SPLIT_LABELS[split]}
        {method && `, ${CONTRACT_PAYMENT_METHOD_LABELS[method].toLowerCase()}`}
      </p>
      <ol className="mt-1 grid gap-x-6 gap-y-0.5 tabular-nums @sm:grid-cols-2 print:grid-cols-2">
        {instalments.map((i, index) => (
          <li key={index} className="flex justify-between gap-2 border-b border-line py-0.5">
            <span className="text-ink-muted">{shortDay(i.dueDate)}</span>
            <span className="font-semibold">{formatCurrency(toEuros(i.amount))}</span>
          </li>
        ))}
      </ol>
      {quote.remoteSale && <p className="mt-2 text-ink-muted">Vente à distance : le mode de conclusion et la rétractation sont précisés au contrat.</p>}
    </div>
  );
}

/** « Le coût total réaliste »: only when the training needs something this quote leaves out. */
export function QuoteRealisticCost({ total, extras }: { total: number; extras: NonNullable<QuoteDetails["extras"]> }) {
  if (extras.length === 0) return null;
  const euros = (cents: number) => formatCurrency(toEuros(cents));
  const priced = extras.every((e) => e.amount !== null);
  const rows = [{ label: "Ce devis", amount: total as number | null }, ...extras];
  return (
    <section aria-label="Le coût total réaliste" className="mt-6 break-inside-avoid rounded-lg bg-brand-soft p-4 text-sm print:mt-4 print:p-3 print:[print-color-adjust:exact]">
      <h2 className="font-bold">Le coût total réaliste</h2>
      <dl className="mt-1.5 space-y-0.5">
        {rows.map((row) => (
          <div key={row.label} className="flex items-baseline justify-between gap-4">
            <dt className="min-w-0">{row.label}</dt>
            <dd className="shrink-0 font-semibold tabular-nums">{row.amount === null ? "tarif à préciser" : euros(row.amount)}</dd>
          </div>
        ))}
        {priced && (
          <div className="flex items-baseline justify-between gap-4 border-t border-line-strong pt-1 font-bold">
            <dt>Total estimé</dt>
            <dd className="shrink-0 tabular-nums">{euros(rows.reduce((sum, row) => sum + (row.amount ?? 0), 0))}</dd>
          </div>
        )}
      </dl>
      <p className="mt-1.5 text-xs text-ink-muted">Estimation donnée pour information. Seul le total de ce devis vous engage.</p>
    </section>
  );
}

function proof(signature: QuoteSignature): string {
  const how = signature.method === "en_ligne" ? "en ligne, code reçu par SMS" : signature.method === "tablette" ? "sur l'appareil de l'auto-école" : "sur papier, à l'agence";
  return [`Signé le ${formatDate(signature.signedAt)} à ${formatTime(signature.signedAt)}`, how, signature.device].filter(Boolean).join(" · ");
}

/** « Bon pour accord »: one box per signer, then the seal once everybody signed. */
export function QuoteAcceptance({ doc, titleId }: { doc: ClientBillingDocument; titleId: string }) {
  const { signature, seal, refusal } = doc;
  const declared = signature?.method === "agence";
  const signers = doc.signers ?? [{ role: "eleve" as const, name: signature?.signedBy ?? doc.client.name, phone: null, signature }];
  return (
    <section aria-labelledby={`${titleId}-accord`} className="mt-6 break-inside-avoid rounded-2xl border border-line-strong p-4">
      <h2 id={`${titleId}-accord`} className="font-bold">
        Bon pour accord
      </h2>
      {refusal && (
        <p className="mt-2 flex items-start gap-2 text-sm font-semibold text-danger">
          <CircleX className="mt-0.5 size-4 shrink-0" aria-hidden />
          Refusé le {formatDate(refusal.at)}
          {refusal.reason && `. Motif : ${refusal.reason}`}
        </p>
      )}
      {declared ? (
        <p className="mt-2 flex items-start gap-2 text-sm">
          <FilePenLine className="mt-0.5 size-4 shrink-0 text-ink-subtle" aria-hidden />
          <span>
            <strong className="font-semibold">
              Déclaré signé sur papier le {formatDate(signature.signedAt)} par {signature.signedBy}
            </strong>
            {signature.declaredBy && `, enregistré par ${signature.declaredBy}`}. Ce n&apos;est pas une signature électronique : l&apos;original papier fait foi.
          </span>
        </p>
      ) : (
        <ul className={`mt-3 grid gap-4 text-sm sm:grid-cols-2 ${signers.length > 2 ? "print:grid-cols-3" : "print:grid-cols-2"}`}>
          {signers.map((s) => (
            <li key={s.role} className="break-inside-avoid">
              <p className="font-semibold">
                <span className="font-normal text-ink-muted">{QUOTE_SIGNER_LABELS[s.role]} : </span>
                {s.name}
              </p>
              {s.signature ? (
                <>
                  {s.signature.drawing && <SignatureDrawing drawing={s.signature.drawing} label={`Signature de ${s.name}`} className="mt-1 max-h-20 max-w-56" />}
                  <p className="mt-1 flex items-start gap-1.5 text-xs text-success">
                    <BadgeCheck className="mt-px size-3.5 shrink-0" aria-hidden />
                    {proof(s.signature)}
                  </p>
                </>
              ) : (
                <p className="mt-1 text-ink-muted">
                  Date et signature, « Bon pour accord » :
                  <span className="mt-10 block border-b border-dashed border-line-strong" aria-hidden />
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
      {seal && (
        <div className={`mt-3 border-t border-line pt-2 text-xs ${seal.verified ? "text-ink-muted" : "font-semibold text-danger"}`}>
          <p className="flex items-start gap-1.5">
            {seal.verified ? <Fingerprint className="mt-px size-3.5 shrink-0" aria-hidden /> : <ShieldAlert className="mt-px size-3.5 shrink-0" aria-hidden />}
            <span>
              Scellé le {formatDate(seal.sealedAt)} à {formatTime(seal.sealedAt)} (Paris), {formatUtc(seal.sealedAt)}.{" "}
              {seal.verified ? "Le contenu est identique à celui qui a été signé." : "Le contenu ne correspond plus à celui qui a été signé."}
            </span>
          </p>
          <p className="mt-0.5 font-mono text-[0.6875rem] break-all">SHA-256 {seal.sha256}</p>
        </div>
      )}
    </section>
  );
}
