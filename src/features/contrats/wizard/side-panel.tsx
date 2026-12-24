// « Suivi du contrat », folded under the step (server-safe): completeness in % over the 7 rubriques
// with a « Compléter » link to the step, the contract's journal, and « Abandonner ce contrat ».

import { CircleCheck, CircleDashed, Eye, MinusCircle } from "lucide-react";
import Link from "next/link";
import { ButtonLink } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { formatDateShort, formatTime } from "@/lib/format";
import type { ContractDetail } from "@/lib/types";
import { contractDocumentHref, contractHref, rubricAnchor } from "../meta";
import { CancelContractButton } from "./cancel-contract";

export function SidePanel({ detail }: { detail: ContractDetail }) {
  const { contract, history, can } = detail;
  const { completeness } = contract;
  const draft = contract.status === "brouillon";
  return (
    <details className="group rounded-2xl border border-line/80 bg-surface shadow-card">
      <summary className="flex min-h-(--button-height) cursor-pointer items-center gap-2 px-4 text-[13px] font-semibold text-ink sm:px-5">
        <span aria-hidden className="text-ink-subtle transition-transform group-open:rotate-90">
          ›
        </span>
        Suivi du contrat · complet à {completeness.percent} %
      </summary>
      <div className="space-y-5 border-t border-line px-4 py-4 sm:px-5">
        <ul className="space-y-2">
          {completeness.rubrics.map((r) => (
            <li key={r.id} className="flex items-start gap-2.5 text-[13px]">
              {!r.applicable ? (
                <MinusCircle className="mt-0.5 size-4 shrink-0 text-ink-subtle" aria-hidden />
              ) : r.complete ? (
                <CircleCheck className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
              ) : (
                <CircleDashed className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
              )}
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-baseline justify-between gap-x-2">
                  <p className={cn("font-semibold", r.applicable ? "text-ink" : "text-ink-subtle")}>
                    {r.label}
                    <span className="sr-only"> : {!r.applicable ? "non concerné" : r.complete ? "complet" : "à compléter"}</span>
                  </p>
                  {r.applicable && !r.complete && draft && (
                    <Link href={contractHref(contract.id, r.step, rubricAnchor(r.id))} className="font-semibold text-brand underline-offset-2 hover:underline">
                      Compléter<span className="sr-only"> : {r.label}</span>
                    </Link>
                  )}
                </div>
                {!r.applicable && <p className="text-xs text-ink-subtle">Non concerné : élève majeur</p>}
                {r.applicable && !r.complete && <p className="text-xs text-ink-muted">{r.missing.join(" · ")}</p>}
              </div>
            </li>
          ))}
        </ul>
        {history.length > 0 && (
          <section aria-labelledby="contrat-journal">
            <h3 id="contrat-journal" className="text-sm font-bold text-ink">
              Journal du contrat ({history.length})
            </h3>
            <ol className="mt-2 space-y-2 border-l-2 border-line pl-3">
              {history.slice(0, 12).map((event, i) => (
                <li key={`${event.at}-${i}`} className="text-[13px]">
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
          </section>
        )}
        <div className="flex flex-wrap gap-2">
          <ButtonLink href={contractDocumentHref(contract.id)} variant="secondary" icon={<Eye className="size-4" aria-hidden />}>
            Ouvrir le document
          </ButtonLink>
          {can.cancel && <CancelContractButton contractId={contract.id} reference={contract.reference} />}
        </div>
      </div>
    </details>
  );
}
