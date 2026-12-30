// « Devis » card of the staff student file, above the contract: the quote that counts, its state,
// its amounts, its fingerprint once signed, and the student's other quotes. Needs
// "administratif.gerer". Reads the session: render it inside <Suspense>.

import { CircleCheck, Clock, Eye, FileText, Fingerprint, PenLine, Send, ShieldAlert, Signature } from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Summary } from "@/features/contrats/student/contract-card";
import { getStudentQuotes } from "@/lib/api/gestion";
import { formatCurrency, formatDate, formatDateShort, formatTime } from "@/lib/format";
import { drivingDetail, QUOTE_EVALUATION_REQUIRED, QUOTE_SIGNER_LABELS, quoteDrivingHours } from "@/lib/quote-rules";
import { currentQuote } from "@/lib/student-dossier";
import type { BillingDocument } from "@/lib/types";
import { newQuoteHref, quoteSendHref, quoteSignHref, staffDocumentHref, statusMetaOf } from "./meta";
import { QuotePdfLink } from "./quote-parts";

function StatusBadge({ quote }: { quote: BillingDocument }) {
  const { tone, icon, label } = statusMetaOf(quote);
  return <Badge tone={tone} icon={icon}>{label}</Badge>;
}

export async function StudentQuoteCard({ studentId, contractSigned, canWrite }: { studentId: string; contractSigned: boolean; canWrite: boolean }) {
  const quotes = await getStudentQuotes(studentId);
  const quote = currentQuote(quotes);
  const others = quotes.filter((q) => q !== quote).reverse();
  const href = quote && staffDocumentHref(quote.number);
  const next = !canWrite || !quote ? null
    : quote.status === "brouillon" ? <ButtonLink href={newQuoteHref({ devis: quote.number })} icon={<PenLine className="size-4" aria-hidden />}>Reprendre le devis</ButtonLink>
    : quote.status === "a_signer" ? <ButtonLink href={quoteSignHref(quote.number)} icon={<Signature className="size-4" aria-hidden />}>Signer sur place</ButtonLink>
    : null;

  return (
    <Card id="devis" className="scroll-mt-24 rounded-2xl">
      <CardHeader compact
        title="Devis de formation"
        icon={<FileText className="size-5" aria-hidden />}
        description={quote ? `Proposition commerciale · ${quote.number}` : "Proposition commerciale"}
        action={quote && <StatusBadge quote={quote} />}
      />
      <CardBody className="space-y-3 px-3 py-3 staff:lg:px-3 staff:lg:py-3">
        {!quote || !href ? (
          <p className="rounded-xl border border-dashed border-line-strong p-3 text-sm text-ink-muted">
            {contractSigned ? "Le contrat a été signé sans devis." : "Aucun devis pour l'instant."}
          </p>
        ) : (
          <>
            {quote.status === "signe" && quote.signature && (
              <p className="text-sm text-ink-muted">
                {quote.signature.method === "agence" ? "Déclaré signé sur papier le" : "Signé et verrouillé le"}{" "}
                <time dateTime={quote.signature.signedAt} className="font-semibold text-ink">
                  {formatDate(quote.signature.signedAt)} à {formatTime(quote.signature.signedAt)}
                </time>
                . Il ne se modifie plus.
              </p>
            )}
            {quote.evaluationMissing ? (
              <p className="rounded-xl border border-warning/30 bg-warning-soft p-3 text-sm text-ink">{QUOTE_EVALUATION_REQUIRED}</p>
            ) : (
              <Summary formula={quote.quote?.formula?.name ?? quote.title} hours={quoteDrivingHours(quote.lines) > 0 ? drivingDetail(quote.lines) : null} total={quote.totals.totalTtc} />
            )}
            {quote.status === "a_signer" && quote.signers && (
              <ul className="space-y-1.5" aria-label="Signatures du devis">
                {quote.signers.map((s) => (
                  <li key={s.role} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-subtle px-3 py-2 text-sm">
                    <span>
                      <span className="font-semibold text-ink">{QUOTE_SIGNER_LABELS[s.role]}</span>
                      <span className="text-ink-muted"> · {s.name}</span>
                    </span>
                    {s.signature ? <Badge tone="success" icon={CircleCheck}>Signé</Badge> : <Badge tone="warning" icon={Clock}>En attente</Badge>}
                  </li>
                ))}
              </ul>
            )}
            {quote.status === "signe" && (
              <p className="flex items-center gap-2 text-sm text-ink-muted">
                {quote.seal?.verified === false ? <ShieldAlert className="size-4 shrink-0 text-danger" aria-hidden /> : <Fingerprint className="size-4 shrink-0 text-ink-subtle" aria-hidden />}
                {quote.seal ? (
                  <span>
                    Empreinte SHA-256 <span className="font-mono text-xs text-ink">{quote.seal.sha256.slice(0, 16)}…</span>
                    {quote.seal.verified ? " · vérifiée" : " · ne correspond plus"}
                  </span>
                ) : "Signature sans empreinte électronique."}
              </p>
            )}
            <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
              {next}
              {canWrite && quote.status === "a_signer" && <ButtonLink href={quoteSendHref(quote.number)} variant="secondary" icon={<Send className="size-4" aria-hidden />}>Envoyer pour signature</ButtonLink>}
              <ButtonLink href={href} variant={next ? "secondary" : undefined} icon={<Eye className="size-4" aria-hidden />}>Voir le devis</ButtonLink>
              {quote.status !== "brouillon" && <QuotePdfLink href={`${href}/pdf`} />}
            </div>
          </>
        )}
        {others.length > 0 && (
          <div>
            <h3 id="autres-devis" className="mb-1.5 text-sm! font-semibold text-ink">Autres devis</h3>
            <ul className="space-y-1.5" aria-labelledby="autres-devis">
              {others.map((q) => (
                <li key={q.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-subtle px-3 py-2 text-sm">
                  <span className="min-w-0">
                    <Link href={staffDocumentHref(q.number)} className="font-semibold text-ink tabular-nums hover:text-brand hover:underline">{q.number}</Link>
                    <span className="text-ink-muted"> · {formatDateShort(q.issuedAt)} · {formatCurrency(q.totals.totalTtc / 100)}</span>
                  </span>
                  <StatusBadge quote={q} />
                </li>
              ))}
            </ul>
          </div>
        )}
      </CardBody>
    </Card>
  );
}
