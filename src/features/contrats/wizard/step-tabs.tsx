// The 6 steps of the wizard as links (free navigation). A step is ticked only when every rubric it
// completes is complete (Validation: once sent for signature; Signature: once sealed), never
// because it comes before the current one. The first tab covers two screens: it opens the one
// still incomplete.

import { Check } from "lucide-react";
import Link from "next/link";
import { cn } from "@/lib/cn";
import { CONTRACT_STEPS } from "@/lib/contract-rules";
import type { ContractStepId, ContractStepState } from "@/lib/types";
import { contractHref } from "../meta";

export function StepTabs({ contractId, steps, current }: { contractId: string; steps: ContractStepState[]; current: ContractStepId }) {
  const numbers = [...new Set(CONTRACT_STEPS.map((s) => s.number))];
  return (
    <nav aria-label="Étapes du contrat">
      <ol className="relative -mx-3 flex gap-1.5 overflow-x-auto px-3 pb-1 sm:-mx-4 sm:px-4 lg:mx-0 lg:flex-wrap lg:overflow-visible lg:px-0 lg:pb-0">
        {numbers.map((number) => {
          const ids = CONTRACT_STEPS.filter((s) => s.number === number).map((s) => s.id);
          const screens = steps.filter((s) => ids.includes(s.id));
          const complete = screens.every((s) => s.complete);
          const active = ids.includes(current);
          return (
            <li key={number} className={cn("shrink-0", active && "[scroll-initial-target:nearest]")}>
              <Link
                href={contractHref(contractId, (screens.find((s) => !s.complete) ?? screens[0]).id)}
                aria-current={active ? "step" : undefined}
                className={cn(
                  "flex min-h-11 items-center gap-2 rounded-full border px-2.5 text-[13px] font-semibold whitespace-nowrap transition-colors lg:min-h-8",
                  active ? "border-brand bg-brand text-on-brand" : "border-line bg-surface text-ink hover:bg-subtle",
                )}
              >
                <span
                  className={cn(
                    "flex size-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold tabular-nums",
                    active ? "bg-surface text-brand" : complete ? "text-success" : "bg-subtle text-ink-muted",
                  )}
                  aria-hidden
                >
                  {complete ? <Check className="size-3.5" strokeWidth={3} /> : number}
                </span>
                {number}. {screens[0].label}
                <span className="sr-only">{complete ? " : complète" : " : à compléter"}</span>
              </Link>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
