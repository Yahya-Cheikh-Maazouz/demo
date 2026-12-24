import { ChevronRight, FilePen, FileText } from "lucide-react";
import Link from "next/link";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { LoadingLabel, Skeleton } from "@/components/ui/skeleton";
import { toEuros } from "@/lib/billing-amounts";
import { cn } from "@/lib/cn";
import { formatCurrency, formatDate, formatDateShort } from "@/lib/format";
import type { ClientBillingDocument } from "@/lib/types";
import { KIND_LABEL, STATUS_META } from "./meta";

type Audience = { kind: "eleve" } | { kind: "parent"; firstName: string };

const toSign = (documents: ClientBillingDocument[]) => documents.filter((d) => d.kind === "devis" && d.status === "a_signer");

/** Call to action at the top of the payments page when a quote waits for a signature. */
export function QuoteToSignBanner({ documents, hrefOf, audience }: { documents: ClientBillingDocument[]; hrefOf: (number: string) => string; audience: Audience }) {
  const pending = toSign(documents);
  if (pending.length === 0) return null;
  const first = pending[0];
  const whose = audience.kind === "parent" ? `de ${audience.firstName} ` : "";
  return (
    <Alert
      tone="warning"
      icon={FilePen}
      title={pending.length > 1 ? `${pending.length} devis ${whose}attendent votre signature` : `Un devis ${whose}attend votre signature`}
      action={
        <ButtonLink href={hrefOf(first.number)} icon={<FilePen className="size-4" aria-hidden />}>
          Lire et signer le devis
        </ButtonLink>
      }
      className="mb-6"
    >
      {first.title} · {formatCurrency(toEuros(first.totals.totalTtc))} TTC
      {first.validUntil ? `, valable jusqu'au ${formatDate(first.validUntil)}` : ""}.
    </Alert>
  );
}

/**
 * Quotes, invoices and credit notes the school made out to the student (or to their parent for
 * them), latest first. A quote to sign stands out with its call to action.
 */
export function ClientDocumentsCard({
  documents,
  hrefOf,
  audience,
  className,
}: {
  documents: ClientBillingDocument[];
  hrefOf: (number: string) => string;
  audience: Audience;
  className?: string;
}) {
  return (
    <Card id="devis-factures" className={className}>
      <CardHeader
        title="Devis et factures de l'auto-école"
        description={audience.kind === "parent" ? `Établis par l'auto-école pour ${audience.firstName}.` : "Établis par votre auto-école : devis à signer, factures et avoirs."}
        icon={<FileText className="size-5" aria-hidden />}
      />
      {documents.length === 0 ? (
        <CardBody>
          <EmptyState icon={FileText} title="Aucun devis ni facture pour le moment" className="py-6" />
        </CardBody>
      ) : (
        <CardBody className="pt-3">
          <ul className="divide-y divide-line" aria-label="Devis et factures, du plus récent au plus ancien">
            {documents.map((doc) => {
              const status = STATUS_META[doc.status];
              const pending = doc.kind === "devis" && doc.status === "a_signer";
              return (
                <li
                  key={doc.id}
                  className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-4 gap-y-2 py-4 sm:grid-cols-[minmax(0,1fr)_auto_auto_auto] sm:items-center"
                >
                  <div className="min-w-0">
                    <p className="text-sm text-ink-muted">
                      {KIND_LABEL[doc.kind]} <span className="tabular-nums">{doc.number}</span>
                      <span aria-hidden> · </span>
                      <span className="sr-only">, émis le </span>
                      <time dateTime={doc.issuedAt} className="tabular-nums">
                        {formatDateShort(doc.issuedAt)}
                      </time>
                    </p>
                    <p className="mt-0.5 font-semibold text-ink">{doc.title}</p>
                  </div>
                  <p className={cn("text-right font-bold text-ink tabular-nums", doc.status === "annulee" && "text-ink-subtle line-through")}>
                    <span className="sr-only">Montant TTC : </span>
                    {formatCurrency(toEuros(doc.totals.totalTtc))}
                    {doc.payments && !!doc.left && <span className="block text-xs font-semibold text-warning">Reste {formatCurrency(toEuros(doc.left))}</span>}
                  </p>
                  {/* Phone: status and action on their own row. From `sm`, cells of the row. */}
                  <div className="col-span-2 flex flex-wrap items-center justify-between gap-2 sm:contents">
                    <Badge tone={status.tone} icon={status.icon}>
                      {status.label}
                    </Badge>
                    {pending ? (
                      <ButtonLink href={hrefOf(doc.number)} size="md" className="w-full sm:w-auto" icon={<FilePen className="size-4" aria-hidden />}>
                        Lire et signer<span className="sr-only"> le devis {doc.number}</span>
                      </ButtonLink>
                    ) : (
                      <Link
                        href={hrefOf(doc.number)}
                        className="inline-flex h-11 items-center gap-1 rounded-xl px-3 text-sm font-semibold text-brand hover:bg-brand-soft sm:justify-self-end"
                      >
                        Voir<span className="sr-only">{` ${doc.kind === "devis" ? "le devis" : doc.kind === "facture" ? "la facture" : "l'avoir"} ${doc.number}`}</span>
                        <ChevronRight className="size-4" aria-hidden />
                      </Link>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </CardBody>
      )}
    </Card>
  );
}

export function ClientDocumentsSkeleton({ className }: { className?: string }) {
  return (
    <Card className={`p-5 ${className ?? ""}`}>
      <LoadingLabel>Chargement des devis et factures…</LoadingLabel>
      <Skeleton className="h-6 w-64" />
      <Skeleton className="mt-2 h-4 w-80 max-w-full" />
      <div className="mt-6 space-y-4">
        {[0, 1].map((i) => (
          <Skeleton key={i} className="h-14 w-full" />
        ))}
      </div>
    </Card>
  );
}
