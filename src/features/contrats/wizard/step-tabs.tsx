// The 6 steps of the wizard as links (free navigation). A step is ticked only when every rubric it
// completes is complete (Signatures: once sealed), never because it comes before the current one.

import { Check } from "lucide-react";
import Link from "next/link";
import { cn } from "@/lib/cn";
import type { ContractStepId, ContractStepState } from "@/lib/types";
import { contractHref } from "../meta";

export function StepTabs({ contractId, steps, current }: { contractId: string; steps: ContractStepState[]; current: ContractStepId }) {
  return (
    <nav aria-label="Étapes du contrat" className="mb-6">
      <ol className="relative -mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:grid sm:grid-cols-3 sm:overflow-visible sm:px-0 sm:pb-0 xl:grid-cols-6">
        {steps.map((step, i) => {
          const active = step.id === current;
          return (
            <li key={step.id} className="shrink-0">
              <Link
                href={contractHref(contractId, step.id)}
                aria-current={active ? "step" : undefined}
                className={cn(
                  "flex h-full min-h-14 items-center gap-2.5 rounded-2xl border px-3 py-2 transition-colors",
                  active ? "border-brand bg-brand-soft ring-1 ring-brand" : "border-line bg-surface hover:bg-subtle",
                )}
              >
                <span
                  className={cn(
                    "flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-bold tabular-nums",
                    step.complete ? "bg-success text-white" : active ? "bg-brand text-on-brand" : "bg-subtle text-ink-muted",
                  )}
                  aria-hidden
                >
                  {step.complete ? <Check className="size-4" strokeWidth={3} /> : i + 1}
                </span>
                <span className="min-w-0 pr-1">
                  <span className="block text-[0.6875rem] font-bold tracking-[0.1em] text-ink-subtle uppercase">Étape {i + 1}</span>
                  <span className="block text-sm font-bold whitespace-nowrap text-ink">{step.label}</span>
                  <span className="sr-only">{step.complete ? " : complète" : " : à compléter"}</span>
                </span>
              </Link>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
