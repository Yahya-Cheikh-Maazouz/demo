// Frame of a wizard step (server-safe): « Étape 2 — title », description, then the
// step's sections. `SubSection` gives each part an h3 and an anchor (« Compléter » links).

import type { ReactNode } from "react";
import { ButtonLink } from "@/components/ui/button";
import { ChevronRight } from "lucide-react";
import { CONTRACT_STEPS } from "@/lib/contract-rules";
import { cn } from "@/lib/cn";
import type { ContractStepId } from "@/lib/types";
import { StepLink } from "./form-bits";

export const STEP_TITLE_ID = "contrat-etape-titre";

export function StepFrame({
  step,
  eyebrow,
  title,
  description,
  notice,
  children,
}: {
  step: ContractStepId;
  /** Above the title: « Volume évalué de référence : 20 h ». */
  eyebrow?: string;
  title: string;
  description: ReactNode;
  /** Status notice (frozen, signed, read-only…) shown under the title. */
  notice?: ReactNode;
  children: ReactNode;
}) {
  const number = CONTRACT_STEPS.find((s) => s.id === step)?.number;
  return (
    <section aria-labelledby={STEP_TITLE_ID} className="rounded-2xl border border-line/80 bg-surface shadow-card">
      <header className="px-4 pt-4 sm:px-5">
        {eyebrow && <p className="text-xs font-bold tracking-wide text-gold-strong uppercase">{eyebrow}</p>}
        <h2 id={STEP_TITLE_ID} className="mt-0.5 text-lg leading-snug font-bold tracking-[-0.01em] text-ink">
          Étape {number} — {title}
        </h2>
        <p className="mt-1 text-sm text-ink-muted">{description}</p>
        {notice && <div className="mt-3 empty:hidden">{notice}</div>}
      </header>
      <div className="space-y-6 px-4 py-4 sm:px-5">{children}</div>
    </section>
  );
}

export function SubSection({
  id,
  title,
  description,
  aside,
  children,
  className,
}: {
  id?: string;
  title: string;
  description?: ReactNode;
  /** Right of the title (a link, a badge). */
  aside?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  const headingId = id ? `${id}-titre` : undefined;
  return (
    <section id={id} aria-labelledby={headingId} className={cn("@container scroll-mt-24 space-y-3", className)}>
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <h3 id={headingId} className="text-base font-bold tracking-[-0.01em] text-ink">
            {title}
          </h3>
          {description && <p className="mt-0.5 text-sm text-ink-muted">{description}</p>}
        </div>
        {aside}
      </div>
      {children}
    </section>
  );
}

/** Footer of a step that is not edited here (frozen, signed, read-only): links only. */
export function StepLinks({ previousHref, nextHref, nextLabel = "Continuer" }: { previousHref: string | null; nextHref: string | null; nextLabel?: string }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4">
      <StepLink href={previousHref} />
      {nextHref && (
        <ButtonLink href={nextHref} className="ml-auto" icon={<ChevronRight className="size-4" aria-hidden />}>
          {nextLabel}
        </ButtonLink>
      )}
    </div>
  );
}

/** Read-only value list, 2 columns when its container allows it. */
export function ValueList({ items, className }: { items: Array<{ label: string; value: ReactNode; wide?: boolean }>; className?: string }) {
  return (
    <dl className={cn("grid gap-x-4 gap-y-2.5 rounded-xl border border-line bg-subtle/40 p-3.5 @xs:grid-cols-2", className)}>
      {items.map((item) => (
        <div key={item.label} className={cn("min-w-0", item.wide && "@xs:col-span-2")}>
          <dt className="text-xs font-semibold tracking-wide text-ink-subtle uppercase">{item.label}</dt>
          <dd className="mt-0.5 text-sm font-semibold break-words text-ink">{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}
