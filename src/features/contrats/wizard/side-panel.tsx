// Permanent side panel of the wizard (server-safe): completeness in % over the 7 rubriques with a
// « Compléter » link to the step, the recap (student, formula, total TTC, status), « Aperçu du
// contrat », the traceability note with the contract's journal, and « Abandonner ce contrat ».

import { CircleCheck, CircleDashed, Eye, History, MinusCircle, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { toEuros } from "@/lib/billing-amounts";
import { cn } from "@/lib/cn";
import { formatCurrency, formatDateShort, formatHours, formatTime } from "@/lib/format";
import type { ContractDetail } from "@/lib/types";
import { contractDocumentHref, contractHref, CONTRACT_STATUS_META, rubricAnchor } from "../meta";
import { CancelContractButton } from "./cancel-contract";

export function SidePanel({ detail }: { detail: ContractDetail }) {
  const { contract, history, can } = detail;
  const { completeness } = contract;
  const status = CONTRACT_STATUS_META[contract.status];
  const draft = contract.status === "brouillon";
  const percentLabel = `${completeness.percent} %`;

  return (
    <aside aria-label="Suivi du contrat" className="min-w-0 space-y-4 lg:sticky lg:top-6 lg:self-start">
      <Card className="p-5">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-base font-bold text-ink">Complétude</h2>
          <p className="text-2xl font-extrabold tracking-[-0.03em] text-ink tabular-nums">{percentLabel}</p>
        </div>
        <div
          role="progressbar"
          aria-label="Complétude du contrat"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={completeness.percent}
          className="mt-2 h-2.5 overflow-hidden rounded-full bg-subtle"
        >
          <div className={cn("h-full rounded-full", completeness.complete ? "bg-success" : "bg-brand")} style={{ width: `${completeness.percent}%` }} />
        </div>
        <p className="mt-2 text-sm text-ink-muted">
          {completeness.complete ? "Tout est prêt pour la signature." : "La signature s'ouvre à 100 %."}
        </p>
        <ul className="mt-4 space-y-2.5">
          {completeness.rubrics.map((r) => (
            <li key={r.id} className="flex items-start gap-2.5">
              {!r.applicable ? (
                <MinusCircle className="mt-0.5 size-4.5 shrink-0 text-ink-subtle" aria-hidden />
              ) : r.complete ? (
                <CircleCheck className="mt-0.5 size-4.5 shrink-0 text-success" aria-hidden />
              ) : (
                <CircleDashed className="mt-0.5 size-4.5 shrink-0 text-warning" aria-hidden />
              )}
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-baseline justify-between gap-x-2">
                  <p className={cn("text-sm font-semibold", r.applicable ? "text-ink" : "text-ink-subtle")}>
                    {r.label}
                    <span className="sr-only"> : {!r.applicable ? "non concerné" : r.complete ? "complet" : "à compléter"}</span>
                  </p>
                  {r.applicable && !r.complete && draft && (
                    <Link href={contractHref(contract.id, r.step, rubricAnchor(r.id))} className="text-sm font-semibold text-brand underline-offset-2 hover:underline">
                      Compléter<span className="sr-only"> : {r.label}</span>
                    </Link>
                  )}
                </div>
                {!r.applicable && <p className="text-xs text-ink-subtle">Non concerné : élève majeur</p>}
                {r.applicable && !r.complete && r.missing.length > 0 && (
                  <p className="text-xs text-ink-muted">
                    {r.missing.slice(0, 2).join(" · ")}
                    {r.missing.length > 2 && ` · +${r.missing.length - 2}`}
                  </p>
                )}
              </div>
            </li>
          ))}
        </ul>
      </Card>

      <Card className="p-5">
        <h2 className="text-base font-bold text-ink">Récapitulatif</h2>
        <dl className="mt-3 space-y-3 text-sm">
          <div>
            <dt className="text-xs font-semibold tracking-wide text-ink-subtle uppercase">Élève</dt>
            <dd className="mt-0.5 font-semibold text-ink">
              <Link href={`/gestion/eleves/${contract.student.id}`} className="underline-offset-2 hover:underline">
                {contract.student.firstName} {contract.student.lastName}
              </Link>
              <span className="font-medium text-ink-muted">
                {" "}
                · {contract.student.age} ans{contract.student.isMinor ? ", mineur·e" : ""}
              </span>
            </dd>
          </div>
          <div>
            <dt className="text-xs font-semibold tracking-wide text-ink-subtle uppercase">Formule</dt>
            <dd className="mt-0.5 font-semibold text-ink">
              {contract.formula ? (
                <>
                  {contract.formula.name}
                  <span className="block font-medium text-ink-muted">{formatHours(contract.formula.drivingHours)} de conduite</span>
                </>
              ) : (
                <span className="font-medium text-ink-subtle italic">Aucune formule retenue</span>
              )}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-semibold tracking-wide text-ink-subtle uppercase">Total TTC</dt>
            <dd className="mt-0.5 text-2xl font-extrabold tracking-[-0.03em] text-ink tabular-nums">
              {formatCurrency(toEuros(contract.formula?.totals.totalTtc ?? 0))}
            </dd>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <dt className="sr-only">Statut</dt>
            <dd>
              <Badge tone={status.tone} icon={status.icon}>
                {status.label}
              </Badge>
            </dd>
            <dd className="text-sm font-semibold text-ink-muted tabular-nums">{contract.reference}</dd>
          </div>
        </dl>
        <ButtonLink href={contractDocumentHref(contract.id)} variant="secondary" fullWidth className="mt-4" icon={<Eye className="size-4" aria-hidden />}>
          Aperçu du contrat
        </ButtonLink>
      </Card>

      <Card className="p-5">
        <h2 className="flex items-center gap-2 text-base font-bold text-ink">
          <ShieldCheck className="size-4.5 text-brand" aria-hidden />
          Traçabilité
        </h2>
        <p className="mt-1 text-sm text-ink-muted">Chaque modification est enregistrée. La version signée est horodatée et scellée (SHA-256).</p>
        {history.length > 0 && (
          <details className="group mt-3">
            <summary className="flex min-h-11 cursor-pointer items-center gap-2 rounded-xl text-sm font-semibold text-brand">
              <History className="size-4" aria-hidden />
              Journal du contrat ({history.length})
            </summary>
            <ol className="mt-2 space-y-2.5 border-l-2 border-line pl-3">
              {history.slice(0, 12).map((event, i) => (
                <li key={`${event.at}-${i}`} className="text-sm">
                  <p className="text-ink">{event.summary}</p>
                  <p className="text-xs text-ink-subtle">
                    <time dateTime={event.at}>
                      {formatDateShort(event.at)} à {formatTime(event.at)}
                    </time>{" "}
                    · {event.actor}
                  </p>
                </li>
              ))}
            </ol>
          </details>
        )}
      </Card>

      {can.cancel && <CancelContractButton contractId={contract.id} reference={contract.reference} />}
    </aside>
  );
}
