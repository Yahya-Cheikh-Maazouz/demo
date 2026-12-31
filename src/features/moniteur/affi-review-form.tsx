"use client";

import { useActionState, useId, useRef, useState } from "react";
import { CircleAlert, ClipboardCheck } from "lucide-react";
import { refreshOfflineCopy } from "@/components/moniteur/service-worker";
import { Alert } from "@/components/ui/alert";
import { DictationField } from "./dictation-field";
import { inputStyles } from "@/components/ui/field";
import { INITIAL_PARCOURS_STATE, type ParcoursActionState } from "@/features/parcours/action-state";
import { recordReviewAction } from "@/features/parcours/actions";
import { useFocusFirstInvalid } from "@/features/parcours/use-focus-invalid";
import { cn } from "@/lib/cn";
import { useInstructorFeedback } from "./feedback";
import { bigButton } from "./lesson-card";
import { guardNetwork } from "./network-guard";
import { OnlineSubmitButton } from "./online-submit-button";

const CHOICES = [
  { value: "favorable", label: "Favorable" },
  { value: "defavorable", label: "Défavorable" },
];

/** « Bilan de fin de formation »: an explicit decision (none is preselected), then a free comment. */
export function TrainingReviewForm({ lessonId }: { lessonId: string }) {
  // Outside the keyed form: survives the reset React does after every action.
  const [choice, setChoice] = useState("");
  const [comment, setComment] = useState("");
  const formRef = useRef<HTMLFormElement>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  const errorId = useId();
  const commentId = useId();
  const { announce } = useInstructorFeedback();
  const [state, formAction] = useActionState(
    guardNetwork(async (prev: ParcoursActionState, formData: FormData) => {
      const next = await recordReviewAction(prev, formData);
      if (next.status === "success") {
        announce(next.message ?? "Bilan enregistré.");
        refreshOfflineCopy();
      }
      return next;
    }),
    INITIAL_PARCOURS_STATE,
  );
  useFocusFirstInvalid(formRef, state, errorRef);
  const error = state.fieldErrors?.avis ?? state.fieldErrors?.comment;

  return (
    <form key={state.attempt ?? 0} ref={formRef} action={formAction} className="space-y-3">
      <input type="hidden" name="lessonId" value={lessonId} />
      <fieldset aria-describedby={error ? errorId : undefined} data-invalid={error ? true : undefined}>
        <legend className="text-sm font-semibold text-ink">Votre avis</legend>
        <div className="mt-2 grid grid-cols-2 gap-2">
          {CHOICES.map((option) => (
            <label
              key={option.value}
              className={cn(
                "flex min-h-12 cursor-pointer items-center gap-2.5 rounded-2xl border px-4 py-2.5 font-semibold text-ink transition-colors pc:text-sm",
                choice === option.value ? "border-brand bg-brand-soft" : "border-line-strong bg-surface hover:bg-subtle",
                "has-[:focus-visible]:ring-4 has-[:focus-visible]:ring-brand/20",
              )}
            >
              <input type="radio" name="avis" value={option.value} checked={choice === option.value} onChange={() => setChoice(option.value)} className="size-5 shrink-0 accent-brand" />
              {option.label}
            </label>
          ))}
        </div>
      </fieldset>
      <div>
        <label htmlFor={commentId} className="text-sm font-semibold text-ink">
          Commentaire pour l&apos;équipe (facultatif)
        </label>
        <textarea id={commentId} name="comment" value={comment} onChange={(event) => setComment(event.target.value)} maxLength={1000} rows={3} className={cn(inputStyles, "mt-1.5 h-auto min-h-20 resize-y py-3 leading-relaxed")} />
        <DictationField targetId={commentId} field="Bilan" value={comment} maxLength={1000} onChange={setComment} />
      </div>
      {error ? (
        <p id={errorId} className="flex items-start gap-1.5 text-sm font-medium text-danger">
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          {error}
        </p>
      ) : (
        state.status === "error" && (
          <div ref={errorRef} tabIndex={-1} className="rounded-2xl outline-none">
            <Alert key={state.attempt} tone="danger" role="alert" title="Le bilan n'a pas été enregistré">
              {state.message}
            </Alert>
          </div>
        )
      )}
      <OnlineSubmitButton fullWidth className={bigButton} icon={<ClipboardCheck className="size-5" aria-hidden />} pendingLabel="Enregistrement…">
        Enregistrer le bilan
      </OnlineSubmitButton>
    </form>
  );
}
