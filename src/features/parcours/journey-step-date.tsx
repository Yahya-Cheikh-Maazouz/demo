"use client";

import { useActionState, useId, useRef } from "react";
import { Plus, X } from "lucide-react";
import { formatDateShort } from "@/lib/format";
import type { TrainingStepId } from "@/lib/types";
import { INITIAL_PARCOURS_STATE } from "./action-state";
import { setJourneyStepDateAction } from "./actions";

/** Compact calendar action: choosing a date saves it immediately and marks the milestone planned. */
export function JourneyStepDate({
  studentId,
  stepId,
  label,
  date,
  minDate,
  empty = "Planifier une date",
  change,
}: {
  studentId: string;
  stepId: TrainingStepId;
  label: string;
  date: string | null;
  minDate: string;
  empty?: string;
  /** Text once a date is set, when the date is shown elsewhere. */
  change?: string;
}) {
  const id = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const dateRef = useRef<HTMLInputElement>(null);
  const [state, formAction, pending] = useActionState(setJourneyStepDateAction, INITIAL_PARCOURS_STATE);

  function clearDate() {
    if (!dateRef.current || !formRef.current) return;
    dateRef.current.value = "";
    formRef.current.requestSubmit();
  }

  return (
    <form ref={formRef} action={formAction} aria-busy={pending} className="flex min-w-0 flex-wrap items-center gap-1">
      <input type="hidden" name="studentId" value={studentId} />
      <input type="hidden" name="stepId" value={stepId} />
      <label className="relative inline-flex min-h-[23px] cursor-pointer items-center gap-1 rounded-md border border-line-strong bg-surface px-1.5 text-[13px] text-ink-muted transition-colors hover:border-brand/40 focus-within:border-brand focus-within:ring-2 focus-within:ring-brand/15 max-lg:min-h-10">
        {!date && <Plus className="size-3" aria-hidden />}
        <span className="whitespace-nowrap">{date ? (change ?? formatDateShort(date)) : empty}</span>
        <input
          ref={dateRef}
          id={id}
          name="targetDate"
          type="date"
          defaultValue={date ?? ""}
          min={minDate}
          disabled={pending}
          aria-label={`${date ? "Modifier la date cible" : "Planifier une date"} · ${label}`}
          onChange={() => formRef.current?.requestSubmit()}
          className="absolute inset-0 size-full cursor-pointer opacity-0 disabled:cursor-wait"
        />
      </label>
      {date && (
        <button
          type="button"
          onClick={clearDate}
          disabled={pending}
          aria-label={`Retirer la date cible pour ${label}`}
          title="Retirer la date cible"
          className="inline-flex size-10 shrink-0 items-center justify-center rounded-md text-ink-subtle transition-colors hover:bg-danger-soft hover:text-danger focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50 lg:size-6"
        >
          <X className="size-3.5" aria-hidden />
        </button>
      )}
      {state.status === "error" && <span role="alert" className="basis-full text-xs leading-tight text-danger">{state.message}</span>}
      {state.status !== "idle" && state.status !== "error" && <span role="status" className="sr-only">{state.message}</span>}
    </form>
  );
}
