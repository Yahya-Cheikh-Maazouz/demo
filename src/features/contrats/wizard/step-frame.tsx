// Frame of a wizard step (server-safe): eyebrow « Étape 2 sur 6 », title, description, then the
// step's sections. `SubSection` gives each part an h3 and an anchor (« Compléter » links).

import type { ReactNode } from "react";
import { ButtonLink } from "@/components/ui/button";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { CONTRACT_STEPS } from "@/lib/contract-rules";
import { cn } from "@/lib/cn";
import type { ContractStepId } from "@/lib/types";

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
  eyebrow: string;
  title: string;
  description: ReactNode;
  /** Status notice (frozen, signed, read-only…) shown under the title. */
  notice?: ReactNode;
  children: ReactNode;
}) {
  const number = CONTRACT_STEPS.findIndex((s) => s.id === step) + 1;
  return (
    <section aria-labelledby={STEP_TITLE_ID} className="rounded-3xl border border-line/80 bg-surface shadow-card">
      <header className="border-b border-line px-5 pt-5 pb-5 sm:px-7 sm:pt-6">
        <p className="eyebrow">
          {eyebrow} · Étape {number} sur {CONTRACT_STEPS.length}
        </p>
        <h2 id={STEP_TITLE_ID} className="mt-2 text-2xl leading-tight font-extrabold tracking-[-0.03em] text-ink sm:text-[1.75rem]">
          {title}
        </h2>
        <p className="mt-1.5 text-ink-muted">{description}</p>
        {notice && <div className="mt-4">{notice}</div>}
      </header>
      <div className="space-y-8 px-5 py-6 sm:px-7 sm:py-7">{children}</div>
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
    <section id={id} aria-labelledby={headingId} className={cn("scroll-mt-24 space-y-4", className)}>
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <h3 id={headingId} className="text-lg font-bold tracking-[-0.01em] text-ink">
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
    <div className="flex flex-col-reverse gap-3 border-t border-line pt-5 sm:flex-row sm:items-center sm:justify-between">
      {previousHref ? (
        <ButtonLink href={previousHref} variant="ghost" icon={<ChevronLeft className="size-4" aria-hidden />}>
          Étape précédente
        </ButtonLink>
      ) : (
        <span className="hidden sm:block" />
      )}
      {nextHref && (
        <ButtonLink href={nextHref} icon={<ChevronRight className="size-4" aria-hidden />}>
          {nextLabel}
        </ButtonLink>
      )}
    </div>
  );
}

/** Read-only value list (2 columns from `sm`). */
export function ValueList({ items, className }: { items: Array<{ label: string; value: ReactNode; wide?: boolean }>; className?: string }) {
  return (
    <dl className={cn("grid gap-x-6 gap-y-3 rounded-2xl border border-line bg-subtle/40 p-4 sm:grid-cols-2 sm:p-5", className)}>
      {items.map((item) => (
        <div key={item.label} className={cn("min-w-0", item.wide && "sm:col-span-2")}>
          <dt className="text-xs font-semibold tracking-wide text-ink-subtle uppercase">{item.label}</dt>
          <dd className="mt-0.5 text-sm font-semibold break-words text-ink">{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}
