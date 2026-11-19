import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/cn";
import { STEP_STATE_META, type ParcoursStep } from "./steps";

/**
 * The 5 steps of the formation initiale as an ordered list: number (or check), title, state badge
 * (text + icon), detail and, for the hours and the competences, a bar. Presentational.
 */
export function ParcoursChecklist({ steps, className }: { steps: ParcoursStep[]; className?: string }) {
  return (
    <ol className={cn("relative", className)}>
      {steps.map((step, index) => {
        const meta = STEP_STATE_META[step.state];
        const done = step.state === "valide";
        const last = index === steps.length - 1;
        return (
          <li key={step.key} className="relative flex gap-4 pb-6 last:pb-0">
            {!last && (
              <span
                aria-hidden
                className={cn("absolute top-10 bottom-1 left-[1.1875rem] w-0.5 rounded-full", done ? "bg-success/40" : "bg-line")}
              />
            )}
            <span
              aria-hidden
              className={cn(
                "relative flex size-10 shrink-0 items-center justify-center rounded-2xl text-sm font-extrabold tabular-nums",
                done ? "bg-success-soft text-success" : step.state === "a_faire" ? "bg-subtle text-ink-subtle" : "bg-brand-soft text-brand",
              )}
            >
              {done ? <meta.icon className="size-5" strokeWidth={2.4} /> : index + 1}
            </span>
            <div className="min-w-0 flex-1 pt-1.5">
              <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1.5">
                <h3 className="min-w-0 font-bold text-ink">
                  <span className="sr-only">Étape {index + 1} : </span>
                  {step.title}
                </h3>
                <Badge tone={meta.tone} icon={meta.icon}>
                  {meta.label}
                </Badge>
              </div>
              <p className="mt-1 text-sm text-ink-muted">{step.detail}</p>
              {step.progress && (
                // The detail above carries the values.
                <div aria-hidden className="mt-2.5 h-2 overflow-hidden rounded-full bg-subtle">
                  <div
                    className={cn("h-full rounded-full", done ? "bg-success" : "bg-linear-to-r from-brand-strong to-brand")}
                    style={{ width: `${Math.min(100, Math.round((step.progress.value / Math.max(1, step.progress.max)) * 100))}%` }}
                  />
                </div>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
