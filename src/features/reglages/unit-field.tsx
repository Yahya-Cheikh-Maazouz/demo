import type { ComponentProps } from "react";
import { Field, inputStyles } from "@/components/ui/field";
import { cn } from "@/lib/cn";

/** A number with its unit inside the box, on the right. */
export function UnitField({ label, unit, hint, error, required, className, ...props }: Omit<ComponentProps<"input">, "children"> & { label: string; unit: string; hint?: string; error?: string }) {
  return (
    <Field label={label} hint={hint} error={error} required={required} className={className}>
      {({ id, describedBy, invalid }) => (
        <span className="relative block">
          <input id={id} aria-describedby={describedBy} aria-invalid={invalid || undefined} required={required} className={cn(inputStyles, "pr-9 tabular-nums")} {...props} />
          <span aria-hidden className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm font-semibold text-ink-muted">{unit}</span>
        </span>
      )}
    </Field>
  );
}
