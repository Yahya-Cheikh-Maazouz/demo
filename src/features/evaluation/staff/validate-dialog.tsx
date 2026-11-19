"use client";

import { useActionState, useId, useRef, useState } from "react";
import { PenLine } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, inputStyles, TextField } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { useFocusAfterError } from "@/components/ui/use-focus-after-error";
import { cn } from "@/lib/cn";
import { formatHours } from "@/lib/format";
import { INITIAL_STAFF_EVALUATION_STATE } from "./action-state";
import { validateEvaluationAction } from "./actions";

type PracticalId = "habiletes" | "emotivite";

export type PracticalRubric = { id: PracticalId; label: string; description: string; max: number };

type ValidateEvaluationButtonProps = {
  studentId: string;
  firstName: string;
  /** Recommended by the questionnaire: the retained hours start from it. */
  estimatedHours: number;
  legalMinimumHours: number | null;
  hoursBounds: { min: number; max: number };
  /** « Habiletés » and « Émotivité », scored now by the instructor. */
  practical: PracticalRubric[];
};

const COMMENT_MAX = 1000;

/**
 * « Valider et signer »: the instructor scores the two practical rubrics, keeps or adjusts the
 * hours, comments, and signs. The API checks every bound; on success the page refreshes, the
 * evaluation is "validee" and this button (and its dialog) unmounts.
 */
export function ValidateEvaluationButton({
  studentId,
  firstName,
  estimatedHours,
  legalMinimumHours,
  hoursBounds,
  practical,
}: ValidateEvaluationButtonProps) {
  const [open, setOpen] = useState(false);
  const [state, formAction] = useActionState(validateEvaluationAction, INITIAL_STAFF_EVALUATION_STATE);
  const [scores, setScores] = useState<Record<PracticalId, string>>({ habiletes: "", emotivite: "" });
  const [hours, setHours] = useState(String(estimatedHours));
  const [comment, setComment] = useState("");
  const formRef = useRef<HTMLFormElement>(null);
  const alertRef = useRef<HTMLDivElement>(null);
  useFocusAfterError(formRef, state, undefined, alertRef);

  const errors = state.status === "error" ? state.fieldErrors : undefined;
  const generalError = state.status === "error" && state.message && state.code !== "invalide" ? state.message : null;
  const typedHours = hours.trim() === "" ? null : Number(hours);
  const hoursDiffer = typedHours !== null && typedHours !== estimatedHours;

  const boundsText =
    legalMinimumHours === null
      ? `de ${formatHours(hoursBounds.min)} à ${formatHours(hoursBounds.max)}`
      : `de ${formatHours(hoursBounds.min)} (minimum légal) à ${formatHours(hoursBounds.max)}`;

  return (
    <>
      <Button icon={<PenLine className="size-4" aria-hidden />} onClick={() => setOpen(true)} aria-haspopup="dialog">
        Valider et signer
      </Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={`Valider l'évaluation de ${firstName}`}
        description="Notez la mise en situation, vérifiez le volume d'heures, puis signez le bilan."
      >
        <form ref={formRef} key={state.attempt ?? 0} action={formAction} noValidate className="space-y-5">
          <input type="hidden" name="studentId" value={studentId} />

          {generalError && (
            <div ref={alertRef} tabIndex={-1} className="outline-none">
              <Alert tone="danger" role="alert">
                {generalError}
              </Alert>
            </div>
          )}
          {state.status === "error" && state.code === "invalide" && (
            <Alert tone="danger" role="alert">
              {state.message}
            </Alert>
          )}

          {practical.map((rubric) => (
            <PracticalScoreField
              key={rubric.id}
              rubric={rubric}
              value={scores[rubric.id]}
              onChange={(value) => setScores((current) => ({ ...current, [rubric.id]: value }))}
              error={errors?.[`practical.${rubric.id}`]}
            />
          ))}

          <TextField
            label="Heures de conduite retenues"
            name="finalHours"
            type="number"
            inputMode="numeric"
            min={hoursBounds.min}
            max={hoursBounds.max}
            step={1}
            required
            value={hours}
            onChange={(event) => setHours(event.target.value)}
            error={errors?.finalHours}
            hint={`Estimation du questionnaire : ${formatHours(estimatedHours)}. Heures entières, ${boundsText}. Ce volume sert de base au devis et au contrat.`}
          />

          <Field
            label={
              <>
                Commentaire{" "}
                <span className="font-normal text-ink-subtle">
                  {hoursDiffer ? "(obligatoire : le volume diffère de l'estimation)" : "(facultatif, visible sur le bilan)"}
                </span>
              </>
            }
            required={hoursDiffer}
            error={errors?.comment}
            hint={`${comment.length} / ${COMMENT_MAX} caractères`}
          >
            {({ id, describedBy, invalid }) => (
              <textarea
                id={id}
                name="comment"
                rows={3}
                maxLength={COMMENT_MAX}
                required={hoursDiffer}
                value={comment}
                onChange={(event) => setComment(event.target.value)}
                aria-describedby={describedBy}
                aria-invalid={invalid || undefined}
                placeholder="Par exemple : bonne coordination au volant, appréhension en circulation dense."
                className={cn(inputStyles, "h-auto py-2.5")}
              />
            )}
          </Field>

          <Alert tone="info" title="Signature électronique">
            Le bilan est signé à votre nom, avec la date et l&apos;heure. {firstName} pourra le télécharger depuis son
            espace, et l&apos;évaluation ne pourra plus être modifiée (seul le gérant peut la réinitialiser).
          </Alert>

          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="secondary" onClick={() => setOpen(false)}>
              Annuler
            </Button>
            <SubmitButton icon={<PenLine className="size-4" aria-hidden />} pendingLabel="Signature…">
              Valider et signer
            </SubmitButton>
          </div>
        </form>
      </Dialog>
    </>
  );
}

/** Segmented choice 0 → max (radio buttons): one tap in the car, the score is always written. */
function PracticalScoreField({
  rubric,
  value,
  onChange,
  error,
}: {
  rubric: PracticalRubric;
  value: string;
  onChange: (value: string) => void;
  error?: string;
}) {
  const baseId = useId();
  const hintId = `${baseId}-hint`;
  const errorId = `${baseId}-error`;
  const choices = Array.from({ length: rubric.max + 1 }, (_, score) => score);
  return (
    <fieldset aria-describedby={[error ? errorId : null, hintId].filter(Boolean).join(" ")} className="space-y-1.5">
      <legend className="text-sm font-semibold text-ink">
        {rubric.label}{" "}
        <span className="font-normal text-ink-subtle">(note de 0 à {rubric.max})</span>
        <span className="text-danger" aria-hidden>
          {" "}
          *
        </span>
      </legend>
      <p id={hintId} className="text-sm text-ink-subtle">
        {rubric.description}
      </p>
      <div className="grid grid-cols-6 gap-1.5 pt-1 sm:grid-cols-11">
        {choices.map((score) => {
          const checked = value === String(score);
          return (
            <label
              key={score}
              className={cn(
                "flex h-11 cursor-pointer items-center justify-center rounded-xl border text-sm font-bold tabular-nums transition-colors has-focus-visible:ring-4 has-focus-visible:ring-brand/20",
                checked ? "border-brand bg-brand text-on-brand" : "border-line-strong bg-surface text-ink hover:bg-subtle",
                error && !checked && "border-danger/50",
              )}
            >
              <input
                type="radio"
                name={`practical.${rubric.id}`}
                value={score}
                checked={checked}
                onChange={() => onChange(String(score))}
                aria-invalid={error ? true : undefined}
                className="sr-only"
              />
              {score}
              <span className="sr-only"> sur {rubric.max}</span>
            </label>
          );
        })}
      </div>
      {error && (
        <p id={errorId} className="text-sm font-medium text-danger">
          {error}
        </p>
      )}
    </fieldset>
  );
}
