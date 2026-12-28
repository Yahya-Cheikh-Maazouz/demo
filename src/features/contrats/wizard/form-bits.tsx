"use client";

// Pieces shared by the forms of the wizard: the footer (« Retour », « Enregistrer le
// brouillon », « Enregistrer et continuer »), the result of the last action, radio cards, and the
// focus moved to the first invalid field after an error.

import { useEffect, useId, useRef, type ReactNode, type RefObject } from "react";
import { ChevronLeft } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { ButtonLink } from "@/components/ui/button";
import { SubmitButton } from "@/components/ui/submit-button";
import { cn } from "@/lib/cn";
import type { ContractStepId } from "@/lib/types";
import type { ContractActionState } from "../action-state";

/** « ← Retour », the same in every step. */
export function StepLink({ href }: { href: string | null }) {
  if (!href) return null;
  return (
    <ButtonLink href={href} variant="secondary" icon={<ChevronLeft className="size-4" aria-hidden />}>
      Retour
    </ButtonLink>
  );
}

export function StepActions({
  previousHref,
  next,
  disabled = false,
  saveLabel = next ? "Enregistrer" : "Enregistrer le brouillon",
}: {
  previousHref: string | null;
  /** Step opened by « Enregistrer et continuer »; null on the last editable step. */
  next: ContractStepId | null;
  disabled?: boolean;
  saveLabel?: string;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4">
      <StepLink href={previousHref} />
      <div className="ml-auto flex flex-wrap justify-end gap-2">
        <SubmitButton name="intent" value="enregistrer" variant="secondary" disabled={disabled}>
          {saveLabel}
        </SubmitButton>
        {next && (
          <SubmitButton name="intent" value="continuer" disabled={disabled} className={next === "validation" ? "bg-vif! hover:bg-brand!" : undefined}>
            Continuer
            <span className="sr-only"> : enregistrer et passer à l&apos;étape suivante</span>
          </SubmitButton>
        )}
      </div>
      {next && <input type="hidden" name="next" value={next} />}
    </div>
  );
}

/** Result of the last action: a confirmation (polite) or an error (interrupts). */
export function ActionMessage({ state, className, alertRef }: { state: ContractActionState; className?: string; alertRef?: RefObject<HTMLDivElement | null> }) {
  if (state.status === "idle" || !state.message) return null;
  return (
    <div ref={alertRef} tabIndex={-1} className={cn("outline-none", className)}>
      {state.status === "success" ? (
        <Alert tone="success" role="status">
          {state.message}
        </Alert>
      ) : (
        <Alert tone="danger" role="alert" title={state.message} />
      )}
    </div>
  );
}

/**
 * After a failed submit: focus on the first invalid field, else on the error message (the submit
 * button was disabled while pending, so the focus would fall back to the top of the page).
 */
export function useFocusOnError(state: ContractActionState) {
  const formRef = useRef<HTMLFormElement>(null);
  const alertRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (state.status !== "error") return;
    const invalid = formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
    (invalid ?? alertRef.current)?.focus();
  }, [state]);
  return { formRef, alertRef };
}

export type ChoiceOption<T extends string> = {
  value: T;
  label: ReactNode;
  hint?: ReactNode;
  icon?: ReactNode;
  disabled?: boolean;
  /** Short reason shown when disabled. */
  disabledReason?: string;
  badge?: ReactNode;
};

/**
 * Radio buttons presented as cards (a fieldset + legend), 1 column on a phone. `required` only
 * marks the legend: a draft may be saved incomplete, the completeness says what is missing.
 */
export function ChoiceCards<T extends string>({
  name,
  legend,
  description,
  options,
  value,
  onChange,
  error,
  required,
  disabled,
  columns = 2,
  filled = false,
}: {
  name: string;
  legend: string;
  description?: ReactNode;
  options: Array<ChoiceOption<T>>;
  value: T | null;
  onChange: (value: T) => void;
  error?: string;
  required?: boolean;
  disabled?: boolean;
  columns?: 2 | 3 | 4;
  /** The selected card is plain gold instead of outlined. */
  filled?: boolean;
}) {
  const uid = useId();
  const errorId = `${uid}-erreur`;
  const descriptionId = `${uid}-aide`;
  const describedBy = [description ? descriptionId : null, error ? errorId : null].filter(Boolean).join(" ") || undefined;
  return (
    <fieldset aria-describedby={describedBy} disabled={disabled} className="min-w-0">
      <legend className="text-sm font-semibold text-ink">
        {legend}
        {required && (
          <span className="text-danger" aria-hidden>
            {" "}
            *
          </span>
        )}
      </legend>
      {description && (
        <p id={descriptionId} className="mt-0.5 text-sm text-ink-subtle">
          {description}
        </p>
      )}
      <div className="@container mt-2">
      <div
        className={cn(
          "grid gap-2",
          columns === 2 && "@md:grid-cols-2",
          columns === 3 && "@lg:grid-cols-3",
          columns === 4 && "@xs:grid-cols-2 @2xl:grid-cols-4",
        )}
      >
        {options.map((option, index) => {
          const checked = value === option.value;
          const off = disabled || option.disabled;
          return (
            <label
              key={option.value}
              className={cn(
                "relative flex min-h-14 items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-sm transition-colors",
                checked ? cn("border-gold ring-1 ring-gold", filled ? "bg-gold" : "bg-gold-soft") : "border-line-strong bg-surface",
                off ? "cursor-not-allowed opacity-60" : cn("cursor-pointer", !checked && "hover:bg-subtle"),
                error && !value && "border-danger/60",
              )}
            >
              <input
                type="radio"
                name={name}
                value={option.value}
                checked={checked}
                disabled={off}
                onChange={() => onChange(option.value)}
                aria-invalid={error && index === 0 ? true : undefined}
                className={cn("mt-1 size-4.5 shrink-0", filled ? "accent-ink" : "accent-gold-strong")}
              />
              <span className="min-w-0 flex-1">
                <span className="flex items-start gap-2 font-semibold text-ink">
                  {option.icon && <span className="mt-0.5 shrink-0">{option.icon}</span>}
                  <span className="min-w-0">
                    {option.label}
                    {option.badge && <span className="ml-2 inline-flex align-middle">{option.badge}</span>}
                  </span>
                </span>
                {option.hint && <span className={cn("mt-0.5 block text-[13px]", checked && filled ? "text-ink" : "text-ink-muted")}>{option.hint}</span>}
                {option.disabled && option.disabledReason && <span className="mt-0.5 block text-sm font-medium text-ink-subtle">{option.disabledReason}</span>}
              </span>
            </label>
          );
        })}
      </div>
      </div>
      {error && (
        <p id={errorId} className="mt-1.5 text-sm font-semibold text-danger">
          {error}
        </p>
      )}
    </fieldset>
  );
}
