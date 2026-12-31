"use client";

import { useActionState, useId, useRef, useState } from "react";
import { CircleAlert, Save } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { refreshOfflineCopy } from "@/components/moniteur/service-worker";
import { cn } from "@/lib/cn";
import type { LessonKindChoice, ParcoursLessonKind } from "@/lib/types";
import { INITIAL_PARCOURS_STATE, type ParcoursActionState } from "@/features/parcours/action-state";
import { setLessonKindAction } from "@/features/parcours/actions";
import { useFocusFirstInvalid } from "@/features/parcours/use-focus-invalid";
import { useInstructorFeedback } from "./feedback";
import { bigButton } from "./lesson-card";
import { guardNetwork } from "./network-guard";
import { OnlineSubmitButton } from "./online-submit-button";

type LessonKindFormProps = {
  lessonId: string;
  studentFirstName: string;
  /** As the student's table shows it now. */
  current: ParcoursLessonKind;
  afterAffi: boolean;
  /** What the API allows on this lesson ("rdv_pedagogique" only after the AFFI). */
  choices: LessonKindChoice[];
};

const OPTIONS: LessonKindChoice[] = ["conduite", "conduite_accompagnateur", "rdv_pedagogique"];

function optionText(kind: LessonKindChoice, afterAffi: boolean): { label: string; hint: string } {
  switch (kind) {
    case "conduite":
      return afterAffi
        ? { label: "Leçon de conduite supplémentaire", hint: "Une leçon en plus, pendant la conduite avec les accompagnateurs." }
        : { label: "Leçon de conduite", hint: "Une leçon de la formation initiale." };
    case "conduite_accompagnateur":
      return { label: "Leçon de conduite avec accompagnateur", hint: "Un accompagnateur était dans la voiture." };
    case "rdv_pedagogique":
      return afterAffi
        ? { label: "Rendez-vous pédagogique", hint: "Le point d'étape avec l'élève et son accompagnateur." }
        : { label: "Rendez-vous pédagogique", hint: "Après l'AFFI seulement." };
  }
}

/** The recorded choice behind what the table shows ("conduite_supplementaire" is a plain lesson after the AFFI). */
const choiceOf = (kind: ParcoursLessonKind): LessonKindChoice =>
  kind === "conduite_accompagnateur" || kind === "rdv_pedagogique" ? kind : "conduite";

/**
 * "Nature de la leçon" of an AAC / CS student: how the lesson reads in their « Mes parcours / Mes
 * trajets » table. Big radio cards, one tap and "Enregistrer"; disabled offline (the API decides).
 */
export function LessonKindForm({ lessonId, studentFirstName, current, afterAffi, choices }: LessonKindFormProps) {
  // Outside the keyed form: survives the reset React does after every action.
  const [choice, setChoice] = useState<LessonKindChoice>(choiceOf(current));
  const formRef = useRef<HTMLFormElement>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  const legendId = useId();
  const errorId = useId();
  const { announce } = useInstructorFeedback();

  const [state, formAction] = useActionState(
    guardNetwork(async (prev: ParcoursActionState, formData: FormData) => {
      const next = await setLessonKindAction(prev, formData);
      if (next.status === "success") {
        announce(next.message ?? "Leçon enregistrée.");
        refreshOfflineCopy();
      }
      return next;
    }),
    INITIAL_PARCOURS_STATE,
  );
  useFocusFirstInvalid(formRef, state, errorRef);
  const kindError = state.fieldErrors?.kind;

  return (
    <form key={state.attempt ?? 0} ref={formRef} action={formAction} className="space-y-4">
      <input type="hidden" name="lessonId" value={lessonId} />
      <fieldset aria-describedby={kindError ? errorId : undefined} data-invalid={kindError ? true : undefined}>
        <legend id={legendId} className="text-sm text-ink-muted">
          Comment cette leçon apparaît dans « Mes parcours / Mes trajets » de {studentFirstName}.
        </legend>
        <div className="mt-3 grid gap-2 @3xl:grid-cols-3">
          {OPTIONS.map((kind) => {
            const { label, hint } = optionText(kind, afterAffi);
            const disabled = !choices.includes(kind);
            const checked = choice === kind;
            return (
              <label
                key={kind}
                className={cn(
                  "flex min-h-14 items-center gap-3 rounded-2xl border px-4 py-3 transition-colors pc:text-sm",
                  disabled ? "cursor-not-allowed border-line bg-subtle/60" : "cursor-pointer",
                  !disabled && (checked ? "border-brand bg-brand-soft" : "border-line-strong bg-surface hover:bg-subtle"),
                  "has-[:focus-visible]:ring-4 has-[:focus-visible]:ring-brand/20",
                )}
              >
                <input
                  type="radio"
                  name="kind"
                  value={kind}
                  checked={checked}
                  disabled={disabled}
                  onChange={() => setChoice(kind)}
                  className="size-5 shrink-0 accent-brand"
                />
                <span className="min-w-0">
                  <span className={cn("block font-semibold", disabled ? "text-ink-subtle" : "text-ink")}>{label}</span>
                  <span className="block text-sm text-ink-muted">{hint}</span>
                </span>
              </label>
            );
          })}
        </div>
        {kindError && (
          <p id={errorId} className="mt-2 flex items-start gap-1.5 text-sm font-medium text-danger">
            <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
            {kindError}
          </p>
        )}
      </fieldset>

      {state.status === "info" && (
        <Alert key={state.attempt} tone="info" role="status">
          {state.message}
        </Alert>
      )}
      {state.status === "error" && !kindError && (
        <div ref={errorRef} tabIndex={-1} className="rounded-2xl outline-none">
          <Alert key={state.attempt} tone="danger" role="alert" title="La leçon n'a pas été modifiée">
            {state.message}
          </Alert>
        </div>
      )}

      <OnlineSubmitButton
        variant="secondary"
        fullWidth
        className={cn(bigButton, "@3xl:w-auto")}
        icon={<Save className="size-5" aria-hidden />}
        pendingLabel="Enregistrement…"
      >
        Enregistrer la nature de la leçon
      </OnlineSubmitButton>
    </form>
  );
}
