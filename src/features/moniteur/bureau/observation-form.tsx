"use client";

import { useActionState, useEffect, useId, useRef, useState } from "react";
import { Check, Plus } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Field, inputStyles } from "@/components/ui/field";
import { useFocusAfterError } from "@/components/ui/use-focus-after-error";
import { guardNetwork } from "@/features/moniteur/network-guard";
import { OnlineSubmitButton } from "@/features/moniteur/online-submit-button";
import { cn } from "@/lib/cn";
import { OBSERVATION_LIMITS, OBSERVATION_TAGS } from "@/lib/pedagogy";
import { INITIAL_OBSERVATION_STATE, type ObservationActionState } from "./action-state";
import { saveObservationAction } from "./actions";

type Draft = { tags: string[]; freeTag: string; text: string; visible: boolean };
const EMPTY: Draft = { tags: [], freeTag: "", text: "", visible: false };

/**
 * « Ajouter une observation » from the Bureau (source « Bureau »): quick tags, free tags, a comment
 * and whether the student sees it in their « Suivi pédagogique ». Key it by the student.
 */
export function ObservationForm({ studentId, firstName }: { studentId: string; firstName: string }) {
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const formRef = useRef<HTMLFormElement>(null);
  const alertRef = useRef<HTMLDivElement>(null);
  const successRef = useRef<HTMLDivElement>(null);
  const uid = useId();
  const tagsHintId = `${uid}-mots-cles-aide`;
  const tagsErrorId = `${uid}-mots-cles-erreur`;
  const textCounterId = `${uid}-compteur`;

  const [state, formAction] = useActionState(
    guardNetwork(async (prev: ObservationActionState, formData: FormData): Promise<ObservationActionState> => {
      const next = await saveObservationAction({ status: prev.status, attempt: prev.attempt }, formData);
      if (next.status === "success") setDraft(EMPTY);
      return next;
    }),
    INITIAL_OBSERVATION_STATE,
  );
  useFocusAfterError(formRef, state, undefined, alertRef);
  useEffect(() => {
    if (state.status === "success") successRef.current?.focus();
  }, [state]);

  const errors = state.status === "error" ? state.fieldErrors : undefined;
  const toggle = (tag: string) =>
    setDraft((d) => ({ ...d, tags: d.tags.includes(tag) ? d.tags.filter((t) => t !== tag) : [...d.tags, tag] }));

  return (
    // Remounted on every result: React resets a form's DOM after an action, even controlled fields.
    <form key={state.attempt ?? 0} ref={formRef} action={formAction} noValidate className="space-y-4">
      <input type="hidden" name="studentId" value={studentId} />

      {state.status === "success" && state.message && (
        <div ref={successRef} tabIndex={-1} className="rounded-2xl outline-none">
          <Alert tone="success">{state.message}</Alert>
        </div>
      )}

      <fieldset aria-describedby={[errors?.tags ? tagsErrorId : null, tagsHintId].filter(Boolean).join(" ")}>
        <legend className="text-sm font-semibold text-ink">Mots-clés rapides</legend>
        <p id={tagsHintId} className="mt-0.5 text-sm text-ink-subtle">
          {OBSERVATION_LIMITS.tagsMax} mots-clés au plus, ceux de la liste ou les vôtres.
        </p>
        <ul className="mt-2 flex flex-wrap gap-2">
          {OBSERVATION_TAGS.map((tag) => {
            const checked = draft.tags.includes(tag);
            return (
              <li key={tag}>
                <label
                  className={cn(
                    "inline-flex min-h-(--button-height) cursor-pointer items-center gap-1.5 rounded-full border px-3.5 text-sm font-semibold transition-colors",
                    "has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-brand",
                    checked ? "border-brand bg-brand-soft text-brand" : "border-line-strong bg-surface text-ink hover:bg-subtle",
                  )}
                >
                  <input type="checkbox" name="tags" value={tag} checked={checked} onChange={() => toggle(tag)} className="sr-only" />
                  {checked ? <Check className="size-4" aria-hidden /> : <Plus className="size-4 text-ink-subtle" aria-hidden />}
                  {tag}
                </label>
              </li>
            );
          })}
        </ul>
        <div className="mt-3">
          <label htmlFor={`${uid}-autre`} className="text-sm font-semibold text-ink">
            Autres mots-clés <span className="font-normal text-ink-subtle">(séparés par des virgules)</span>
          </label>
          <input
            id={`${uid}-autre`}
            name="freeTag"
            autoComplete="off"
            aria-invalid={errors?.tags ? true : undefined}
            aria-describedby={errors?.tags ? tagsErrorId : undefined}
            placeholder="Ex. : Insertion A16, Tunnel"
            className={cn(inputStyles, "mt-1.5")}
            value={draft.freeTag}
            onChange={(event) => setDraft((d) => ({ ...d, freeTag: event.target.value }))}
          />
        </div>
        {errors?.tags && (
          <p id={tagsErrorId} className="mt-1.5 text-sm font-medium text-danger">
            {errors.tags}
          </p>
        )}
      </fieldset>

      <Field
        label="Commentaire pédagogique"
        error={errors?.text}
        labelAside={
          <span id={textCounterId} className={cn("text-xs tabular-nums", draft.text.length > OBSERVATION_LIMITS.textMax ? "font-semibold text-danger" : "text-ink-subtle")}>
            {draft.text.length} / {OBSERVATION_LIMITS.textMax}
            <span className="sr-only"> caractères</span>
          </span>
        }
      >
        {({ id, describedBy, invalid }) => (
          <textarea
            id={id}
            name="text"
            rows={4}
            aria-describedby={[describedBy, textCounterId].filter(Boolean).join(" ")}
            aria-invalid={invalid || undefined}
            placeholder="Ce qui a été travaillé, les progrès, ce qu'il reste à consolider…"
            className={cn(inputStyles, "h-auto min-h-24 resize-y py-3 leading-relaxed")}
            value={draft.text}
            onChange={(event) => setDraft((d) => ({ ...d, text: event.target.value }))}
          />
        )}
      </Field>

      <label className="flex min-h-12 cursor-pointer items-start gap-3 rounded-xl px-1 py-2 text-sm text-ink">
        <input
          type="checkbox"
          name="visibleToStudent"
          value="1"
          checked={draft.visible}
          onChange={(event) => setDraft((d) => ({ ...d, visible: event.target.checked }))}
          className="mt-0.5 size-5 shrink-0 accent-brand"
        />
        <span>
          <span className="font-semibold">Visible par {firstName}</span>
          <span className="block text-ink-subtle">Dans son suivi pédagogique. Sinon, l&apos;observation reste entre vous et l&apos;auto-école.</span>
        </span>
      </label>

      {state.status === "error" && !state.fieldErrors && (
        <div ref={alertRef} tabIndex={-1} className="rounded-2xl outline-none">
          <Alert key={state.attempt} tone="danger" role="alert" title="L'observation n'a pas été enregistrée">
            {state.message}
          </Alert>
        </div>
      )}

      <OnlineSubmitButton fullWidth pendingLabel="Enregistrement…">
        Ajouter à l&apos;historique
      </OnlineSubmitButton>
    </form>
  );
}
