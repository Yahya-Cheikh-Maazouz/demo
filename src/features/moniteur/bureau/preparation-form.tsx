"use client";

import { useActionState, useEffect, useId, useRef, useState } from "react";
import { Save, TabletSmartphone } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Field, inputStyles } from "@/components/ui/field";
import { useFocusAfterError } from "@/components/ui/use-focus-after-error";
import { guardNetwork } from "@/features/moniteur/network-guard";
import { OnlineSubmitButton } from "@/features/moniteur/online-submit-button";
import { cn } from "@/lib/cn";
import { INITIAL_PREPARATION_STATE, NOTES_MAX, OBJECTIVE_MAX, type PreparationActionState } from "./action-state";
import { savePreparationAction } from "./actions";

const textareaStyles = cn(inputStyles, "h-auto min-h-24 resize-y py-3 leading-relaxed");

function Counter({ id, length, max }: { id: string; length: number; max: number }) {
  return (
    <span id={id} className={cn("text-xs tabular-nums", length > max ? "font-semibold text-danger" : "text-ink-subtle")}>
      {length} / {max}
      <span className="sr-only"> caractères</span>
    </span>
  );
}

/**
 * « Objectif pédagogique de la séance (affiché sur la tablette) » and « Notes de préparation
 * personnelles », then « Enregistrer » or « Enregistrer et envoyer vers ma tablette » (M5). Key it
 * by the lesson: switching lessons starts from that lesson's saved preparation.
 */
export function PreparationForm({
  lessonId,
  objective,
  notes,
  ready,
}: {
  lessonId: string;
  objective: string;
  notes: string;
  /** Already « Prête pour la tablette ». */
  ready: boolean;
}) {
  const [draft, setDraft] = useState({ objective, notes });
  const formRef = useRef<HTMLFormElement>(null);
  const alertRef = useRef<HTMLDivElement>(null);
  const successRef = useRef<HTMLDivElement>(null);
  const objectiveCounterId = useId();
  const notesCounterId = useId();

  const [state, formAction] = useActionState(
    guardNetwork((prev: PreparationActionState, formData: FormData) => savePreparationAction({ status: prev.status, attempt: prev.attempt }, formData)),
    INITIAL_PREPARATION_STATE,
  );
  useFocusAfterError(formRef, state, undefined, alertRef);
  useEffect(() => {
    if (state.status === "success") successRef.current?.focus();
  }, [state]);

  const errors = state.status === "error" ? state.fieldErrors : undefined;

  return (
    // Remounted on every result: React resets a form's DOM after an action, even controlled fields.
    <form key={state.attempt ?? 0} ref={formRef} action={formAction} noValidate className="space-y-4">
      <input type="hidden" name="lessonId" value={lessonId} />

      <Field
        label="Objectif pédagogique de la séance"
        hint="Affiché sur votre tablette dans la voiture, et dans l'espace de l'élève comme consigne de la leçon."
        error={errors?.objective}
        labelAside={<Counter id={objectiveCounterId} length={draft.objective.length} max={OBJECTIVE_MAX} />}
      >
        {({ id, describedBy, invalid }) => (
          <textarea
            id={id}
            name="objective"
            rows={3}
            aria-describedby={[describedBy, objectiveCounterId].filter(Boolean).join(" ")}
            aria-invalid={invalid || undefined}
            placeholder="Ex. : Parcours examen blanc secteur nord, puis rangement en bataille arrière."
            className={textareaStyles}
            value={draft.objective}
            onChange={(event) => setDraft((d) => ({ ...d, objective: event.target.value }))}
          />
        )}
      </Field>

      <Field
        label="Notes de préparation personnelles"
        hint="Itinéraire, points de vigilance… Visibles par vous seul, sur le PC et la tablette."
        error={errors?.notes}
        labelAside={<Counter id={notesCounterId} length={draft.notes.length} max={NOTES_MAX} />}
      >
        {({ id, describedBy, invalid }) => (
          <textarea
            id={id}
            name="notes"
            rows={4}
            aria-describedby={[describedBy, notesCounterId].filter(Boolean).join(" ")}
            aria-invalid={invalid || undefined}
            placeholder="Ex. : Départ par la D922, travailler les giratoires à plusieurs voies."
            className={textareaStyles}
            value={draft.notes}
            onChange={(event) => setDraft((d) => ({ ...d, notes: event.target.value }))}
          />
        )}
      </Field>

      <div aria-live="polite" className="empty:hidden">
        {state.status === "success" && state.message && (
          <div ref={successRef} tabIndex={-1} className="rounded-2xl outline-none">
            <Alert tone="success">{state.message}</Alert>
          </div>
        )}
      </div>
      {state.status === "error" && !state.fieldErrors && (
        <div ref={alertRef} tabIndex={-1} className="rounded-2xl outline-none">
          <Alert key={state.attempt} tone="danger" role="alert" title="La préparation n'a pas été enregistrée">
            {state.message}
          </Alert>
        </div>
      )}

      {/* Stacked: the panel is narrow even on a large screen. */}
      <div className="flex flex-col gap-2">
        <OnlineSubmitButton
          name="intent"
          value="envoyer"
          fullWidth
          icon={<TabletSmartphone className="size-5" aria-hidden />}
          pendingLabel="Envoi vers la tablette…"
        >
          {ready ? "Enregistrer et renvoyer vers ma tablette" : "Enregistrer et envoyer vers ma tablette"}
        </OnlineSubmitButton>
        <OnlineSubmitButton
          name="intent"
          value="enregistrer"
          variant="secondary"
          fullWidth
          icon={<Save className="size-4" aria-hidden />}
          pendingLabel="Enregistrement…"
        >
          Enregistrer sans envoyer
        </OnlineSubmitButton>
      </div>
    </form>
  );
}
