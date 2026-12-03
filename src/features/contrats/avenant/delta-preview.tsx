// « Aperçu de l'avenant » (C10): what the avenant changes — driving hours and total TTC before /
// after for added hours or free lines, what is left to pay for a new schedule — and its schedule.
// Server-safe: the form shows it live, the screen shows it frozen once the avenant is to sign.

import { ArrowRight } from "lucide-react";
import { cn } from "@/lib/cn";
import { offsetLabel } from "@/lib/contract-rules";
import { formatCurrency, formatHours } from "@/lib/format";
import type { ContractAmendmentKind } from "@/lib/types";
import { formatDay } from "../meta";
import type { AmendmentBase } from "./meta";

export type PreviewInstalment = { index: number; dueDate: string; offsetDays: number | null; amount: number; hours: number };

const euros = (cents: number) => formatCurrency(cents / 100);

function Change({ label, before, after, delta }: { label: string; before: string; after: string; delta: string | null }) {
  return (
    <div className="rounded-2xl border border-line bg-surface p-4">
      <dt className="text-xs font-semibold tracking-wide text-ink-subtle uppercase">{label}</dt>
      <dd className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="text-ink-muted tabular-nums">
          <span className="sr-only">Avant : </span>
          {before}
        </span>
        <ArrowRight className="size-4 shrink-0 text-ink-subtle" aria-hidden />
        <span className="text-xl font-extrabold tracking-[-0.02em] text-ink tabular-nums">
          <span className="sr-only">Après : </span>
          {after}
        </span>
        {delta && <span className="rounded-full bg-brand-soft px-2 py-0.5 text-sm font-bold text-brand tabular-nums">{delta}</span>}
      </dd>
    </div>
  );
}

export function DeltaPreview({
  kind,
  base,
  addHours,
  addTotal,
  schedule,
  className,
}: {
  kind: ContractAmendmentKind;
  base: AmendmentBase;
  /** Driving hours the avenant adds to the package. */
  addHours: number;
  /** Total TTC of the avenant's lines, cents (0 for a new schedule). */
  addTotal: number;
  schedule: PreviewInstalment[];
  className?: string;
}) {
  const scheduleTotal = schedule.reduce((sum, i) => sum + i.amount, 0);
  return (
    <div className={cn("space-y-4", className)}>
      {kind === "echeancier" ? (
        <dl className="grid gap-3 sm:grid-cols-2">
          <Change
            label="Reste à payer"
            before={`${base.remaining.count} échéance${base.remaining.count > 1 ? "s" : ""}`}
            after={`${schedule.length} échéance${schedule.length > 1 ? "s" : ""}`}
            delta={null}
          />
          <div className="rounded-2xl border border-line bg-surface p-4">
            <dt className="text-xs font-semibold tracking-wide text-ink-subtle uppercase">Montant réparti</dt>
            <dd className="mt-1.5 text-xl font-extrabold tracking-[-0.02em] text-ink tabular-nums">
              {euros(base.remaining.amount)}
              <span className="ml-2 text-sm font-semibold text-ink-muted">inchangé · {formatHours(base.remaining.hours)} financées</span>
            </dd>
          </div>
        </dl>
      ) : (
        <dl className="grid gap-3 sm:grid-cols-2">
          <Change
            label="Heures de conduite du forfait"
            before={formatHours(base.hours)}
            after={formatHours(Math.round((base.hours + addHours) * 100) / 100)}
            delta={addHours > 0 ? `+ ${formatHours(addHours)}` : null}
          />
          <Change label="Total du contrat TTC" before={euros(base.total)} after={euros(base.total + addTotal)} delta={addTotal > 0 ? `+ ${euros(addTotal)}` : null} />
        </dl>
      )}

      <div>
        <p className="text-sm font-semibold text-ink">{kind === "echeancier" ? "Nouvel échéancier du reste à payer" : "Échéancier de l'avenant"}</p>
        {schedule.length === 0 ? (
          <p className="mt-2 rounded-2xl border border-dashed border-line-strong px-4 py-4 text-sm text-ink-muted">
            {kind === "echeancier" ? "Il ne reste rien à payer sur ce contrat." : "Renseignez les prestations pour calculer l'échéancier."}
          </p>
        ) : (
          <ol className="mt-2 divide-y divide-line rounded-2xl border border-line">
            {schedule.map((item) => (
              <li key={item.index} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 px-4 py-2.5 text-sm">
                <span className="min-w-0">
                  <span className="font-bold text-ink tabular-nums">
                    {item.index} / {schedule.length}
                  </span>
                  <span className="text-ink-muted">
                    {" "}
                    · {offsetLabel(item.offsetDays) ?? "Le"} ({formatDay(item.dueDate)})
                  </span>
                </span>
                <span className="font-semibold text-ink tabular-nums">
                  {euros(item.amount)} <span className="font-normal text-ink-muted">· {formatHours(item.hours)}</span>
                </span>
              </li>
            ))}
            <li className="flex items-baseline justify-between gap-4 bg-subtle/60 px-4 py-2.5 text-sm font-bold">
              <span>Total</span>
              <span className="tabular-nums">{euros(scheduleTotal)}</span>
            </li>
          </ol>
        )}
        <p className="mt-2 text-sm text-ink-subtle">Les dates suivent le jour de la dernière signature, comme pour le contrat.</p>
      </div>
    </div>
  );
}
