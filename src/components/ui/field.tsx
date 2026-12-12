import { useId, type ComponentProps, type ReactNode } from "react";
import { CircleAlert } from "lucide-react";
import { cn } from "@/lib/cn";

/**
 * 44px high (touch target), 40px on a desktop in the staff space; 16px text on phones so iOS does not
 * zoom on focus, 14px from `sm`. At most 42rem wide by default; settings forms may use their full column.
 */
export const inputStyles = cn(
  "flex h-11 w-full max-w-2xl items-center rounded-xl border border-line-strong bg-surface px-3.5 text-base text-ink sm:text-sm staff:lg:[&:not(textarea)]:h-10",
  "placeholder:text-ink-subtle transition-[border-color,box-shadow] duration-150",
  "focus:border-brand focus:outline-none focus:ring-4 focus:ring-brand/15",
  "disabled:cursor-not-allowed disabled:bg-subtle disabled:text-ink-subtle",
  "aria-invalid:border-danger aria-invalid:focus:ring-danger/15",
);

type FieldProps = {
  label: ReactNode;
  /** Persistent help text under the input. */
  hint?: ReactNode;
  error?: string;
  required?: boolean;
  /** Extra element aligned right of the label (e.g. "Mot de passe oublié ?"). */
  labelAside?: ReactNode;
  className?: string;
  /**
   * Renders the control. `required` mirrors the prop: the asterisk is only visual (aria-hidden),
   * so put `aria-required={required || undefined}` (or `required`) on the control.
   */
  children: (ids: { id: string; describedBy: string | undefined; invalid: boolean; required: boolean }) => ReactNode;
};

/** Label + control + hint/error, wired with ids and aria attributes. */
export function Field({ label, hint, error, required, labelAside, className, children }: FieldProps) {
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [errorId, hintId].filter(Boolean).join(" ") || undefined;

  return (
    <div className={cn("space-y-1.5 staff:lg:space-y-1", className)}>
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={id} className="text-sm font-semibold text-ink">
          {label}
          {required && (
            <span className="text-danger" aria-hidden>
              {" "}
              *
            </span>
          )}
        </label>
        {labelAside}
      </div>
      {children({ id, describedBy, invalid: Boolean(error), required: Boolean(required) })}
      {error && (
        <p id={errorId} className="flex items-start gap-1.5 text-sm font-medium text-danger">
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          {error}
        </p>
      )}
      {hint && (
        <p id={hintId} className="text-sm text-ink-subtle">
          {hint}
        </p>
      )}
    </div>
  );
}

type TextFieldProps = Omit<ComponentProps<"input">, "children"> &
  Pick<FieldProps, "label" | "hint" | "error" | "labelAside">;

export function TextField({ label, hint, error, labelAside, required, className, ...props }: TextFieldProps) {
  return (
    <Field label={label} hint={hint} error={error} required={required} labelAside={labelAside} className={className}>
      {({ id, describedBy, invalid }) => (
        <input
          id={id}
          aria-describedby={describedBy}
          aria-invalid={invalid || undefined}
          required={required}
          className={inputStyles}
          {...props}
        />
      )}
    </Field>
  );
}
