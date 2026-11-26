"use client";

// One practical criterion of the starting evaluation, scored 0 to 10 with one tap (M13): a
// segmented control made of native radio buttons (arrow keys move between scores), 44 px targets,
// 6 per row in a narrow column, the 11 on one row when the room allows. The group is the radiogroup and carries
// the error (aria-invalid is not allowed on a radio): after a refused submit the focus lands on it.

import { useId } from "react";
import { cn } from "@/lib/cn";
import type { PracticalCriterion } from "./practical-model";

type PracticalScoreFieldProps = {
  criterion: PracticalCriterion;
  /** 1 to 5, as on the client's grid (« 1. Expérience préalable de la conduite / route »). */
  number: number;
  value: number | null;
  onChange: (score: number) => void;
  error?: string;
  /** Name of the radios in the form; « practical.<id> » (what the Server Action reads) by default. */
  name?: string;
  disabled?: boolean;
};

export function PracticalScoreField({ criterion, number, value, onChange, error, name, disabled = false }: PracticalScoreFieldProps) {
  const baseId = useId();
  const legendId = `${baseId}-legend`;
  const hintId = `${baseId}-hint`;
  const errorId = `${baseId}-error`;
  const choices = Array.from({ length: criterion.max + 1 }, (_, score) => score);
  return (
    <fieldset
      role="radiogroup"
      aria-labelledby={legendId}
      aria-required
      aria-invalid={error ? true : undefined}
      aria-describedby={[error ? errorId : null, hintId].filter(Boolean).join(" ")}
      tabIndex={-1}
      disabled={disabled}
      className={cn("rounded-2xl border bg-surface p-3.5 outline-none focus-visible:ring-4 focus-visible:ring-danger/20 sm:p-4", error ? "border-danger/40" : "border-line")}
    >
      <legend id={legendId} className="float-left flex w-full items-baseline justify-between gap-3 text-sm font-semibold text-ink">
        <span className="min-w-0">
          {number}. {criterion.label}
          <span className="text-danger" aria-hidden>
            {" "}
            *
          </span>
        </span>
        <span className="shrink-0 text-base font-extrabold text-ink tabular-nums">
          {value === null ? "–" : value} / {criterion.max}
          <span className="sr-only"> points</span>
        </span>
      </legend>
      <p id={hintId} className="clear-both pt-1 text-sm text-ink-subtle">
        {criterion.description}
      </p>
      {/* 11 on one row only when each target keeps 44 px (container ≥ 36rem), else rows of 6. */}
      <div className="@container mt-3">
        <div className="grid grid-cols-6 gap-1.5 @xl:grid-cols-11">
          {choices.map((score) => {
            const checked = value === score;
            return (
              <label
                key={score}
                className={cn(
                  "flex h-11 cursor-pointer items-center justify-center rounded-xl border text-base font-bold tabular-nums transition-colors has-focus-visible:ring-4 has-focus-visible:ring-brand/20",
                  checked
                    ? "border-brand bg-brand text-on-brand"
                    : cn("bg-surface text-ink hover:bg-subtle", error ? "border-danger/50" : "border-line-strong"),
                  disabled && "cursor-not-allowed opacity-50",
                )}
              >
                <input
                  type="radio"
                  name={name ?? `practical.${criterion.id}`}
                  value={score}
                  checked={checked}
                  onChange={() => onChange(score)}
                  className="sr-only"
                />
                {score}
                <span className="sr-only"> sur {criterion.max}</span>
              </label>
            );
          })}
        </div>
      </div>
      {error && (
        <p id={errorId} className="mt-2 text-sm font-medium text-danger">
          {error}
        </p>
      )}
    </fieldset>
  );
}
