"use client";

import { useActionState, useId, useRef, useState } from "react";
import { CalendarCheck2, CircleAlert } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { TextField } from "@/components/ui/field";
import { refreshOfflineCopy } from "@/components/moniteur/service-worker";
import { cn } from "@/lib/cn";
import type { Accompagnateur } from "@/lib/types";
import { INITIAL_PARCOURS_STATE, OTHER_ACCOMPAGNATEUR, type ParcoursActionState } from "@/features/parcours/action-state";
import { recordRdvPrealableAction } from "@/features/parcours/actions";
import { useFocusFirstInvalid } from "@/features/parcours/use-focus-invalid";
import { useInstructorFeedback } from "./feedback";
import { bigButton } from "./lesson-card";
import { guardNetwork } from "./network-guard";
import { OnlineSubmitButton } from "./online-submit-button";

type RdvPrealableFormProps = {
  lessonId: string;
  studentFirstName: string;
  accompagnateurs: Array<Pick<Accompagnateur, "id" | "name" | "relationship">>;
};

/**
 * "Rendez-vous préalable effectué": the instructor picks the accompagnateur who was in the car
 * (or types another name) and records it on this lesson. Disabled offline.
 */
export function RdvPrealableForm({ lessonId, studentFirstName, accompagnateurs }: RdvPrealableFormProps) {
  // Outside the keyed form: survives the reset React does after every action.
  const [choice, setChoice] = useState("");
  const [other, setOther] = useState("");
  const formRef = useRef<HTMLFormElement>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  const legendId = useId();
  const choiceErrorId = useId();
  const { announce } = useInstructorFeedback();

  const [state, formAction] = useActionState(
    guardNetwork(async (prev: ParcoursActionState, formData: FormData) => {
      const next = await recordRdvPrealableAction(prev, formData);
      if (next.status === "success") {
        announce(next.message ?? "Rendez-vous préalable enregistré.");
        refreshOfflineCopy();
      }
      return next;
    }),
    INITIAL_PARCOURS_STATE,
  );
  useFocusFirstInvalid(formRef, state, errorRef);

  const choiceError = state.fieldErrors?.accompagnateur;
  const otherError = state.fieldErrors?.accompagnateurAutre;
  const options = [
    ...accompagnateurs.map((a) => ({ value: a.name, label: a.name, hint: a.relationship })),
    { value: OTHER_ACCOMPAGNATEUR, label: "Une autre personne", hint: "Écrivez son nom" },
  ];

  return (
    <form key={state.attempt ?? 0} ref={formRef} action={formAction} className="space-y-4">
      <input type="hidden" name="lessonId" value={lessonId} />
      <fieldset aria-describedby={choiceError ? choiceErrorId : undefined} data-invalid={choiceError ? true : undefined}>
        <legend id={legendId} className="text-sm font-semibold text-ink">
          Accompagnateur présent avec {studentFirstName}
        </legend>
        <div className="mt-2 space-y-2">
          {options.map((option) => {
            const checked = choice === option.value;
            return (
              <label
                key={option.value}
                className={cn(
                  "flex min-h-14 cursor-pointer items-center gap-3 rounded-2xl border px-4 py-3 transition-colors",
                  checked ? "border-brand bg-brand-soft" : "border-line-strong bg-surface hover:bg-subtle",
                  "has-[:focus-visible]:ring-4 has-[:focus-visible]:ring-brand/20",
                )}
              >
                <input
                  type="radio"
                  name="accompagnateur"
                  value={option.value}
                  checked={checked}
                  onChange={() => setChoice(option.value)}
                  className="size-5 shrink-0 accent-brand"
                />
                <span className="min-w-0">
                  <span className="block font-semibold text-ink">{option.label}</span>
                  <span className="block text-sm text-ink-muted">{option.hint}</span>
                </span>
              </label>
            );
          })}
        </div>
        {choiceError && (
          <p id={choiceErrorId} className="mt-2 flex items-start gap-1.5 text-sm font-medium text-danger">
            <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
            {choiceError}
          </p>
        )}
      </fieldset>

      {choice === OTHER_ACCOMPAGNATEUR && (
        <TextField
          label="Prénom et nom de l'accompagnateur"
          name="accompagnateurAutre"
          value={other}
          onChange={(event) => setOther(event.target.value)}
          maxLength={80}
          autoComplete="off"
          required
          error={otherError}
        />
      )}

      {state.status === "error" && !choiceError && !otherError && (
        <div ref={errorRef} tabIndex={-1} className="rounded-2xl outline-none">
          <Alert key={state.attempt} tone="danger" role="alert" title="Le rendez-vous n'a pas été enregistré">
            {state.message}
          </Alert>
        </div>
      )}

      <OnlineSubmitButton
        size="lg"
        fullWidth
        className={bigButton}
        icon={<CalendarCheck2 className="size-5" aria-hidden />}
        pendingLabel="Enregistrement…"
      >
        Enregistrer le rendez-vous préalable
      </OnlineSubmitButton>
    </form>
  );
}
