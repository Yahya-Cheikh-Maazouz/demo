"use client";

import { useActionState, useId, useRef, useState } from "react";
import { BadgeCheck, Gauge, RotateCcw } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, inputStyles, TextField } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { useFocusAfterError } from "@/components/ui/use-focus-after-error";
import { cn } from "@/lib/cn";
import { formatHours } from "@/lib/format";
import { PRACTICAL_MAX, preconisedHours } from "@/lib/pedagogy";
import type { EvaluationPracticalId, StaffEvaluation, TrainingGearbox } from "@/lib/types";
import { INITIAL_STAFF_EVALUATION_STATE } from "./action-state";
import { validateEvaluationAction } from "./actions";
import { rangeLabel } from "../meta";

type PracticalRubric = StaffEvaluation["practical"][number];

const GEARBOX_WORDS: Record<TrainingGearbox, string> = { manuelle: "boîte manuelle", automatique: "boîte automatique" };

type ValidateEvaluationButtonProps = {
  /**
   * The student file (gérant / assistante), the instructor's lesson with this student (lesson
   * sheet), or one of the instructor's active students (Bureau « Mes élèves »,
   * validateAssignedStudentEvaluation).
   */
  target: { studentId: string } | { lessonId: string } | { assignedStudentId: string };
  firstName: string;
  /** Estimated range of the signed sheet (« 30–35 h »), shown next to the preconised hours. */
  range: { min: number; max: number };
  /** « Forfait 35 h pré-sélectionné »: the proposal of a licence without the preconised-hours rule. */
  packageHours: number;
  legalMinimumHours: number | null;
  hoursBounds: { min: number; max: number };
  /** The 5 practical criteria out of 10 (M13), scored now after the practical part (mise en situation). */
  practical: PracticalRubric[];
  /**
   * Gearbox of the preconised-hours rule (preconisedHours of src/lib/pedagogy.ts): the retained
   * hours are proposed from the score, and a comment is required to retain other hours. Null for a
   * licence without the rule (moto, BE / C / D): the package is proposed, and a comment is required
   * outside the estimated range.
   */
  preconisationGearbox: TrainingGearbox | null;
};

const COMMENT_MAX = 1000;
const BUTTON_LABEL = "Valider après le bilan pratique";

/** A score as kept by the form ("" while not chosen), as a number or null. */
const scoreOf = (value: string | undefined) => (value !== undefined && /^\d{1,2}$/.test(value) ? Number(value) : null);

/**
 * « Valider après le bilan pratique » ("eleves.gerer", once the student signed), from the student
 * file or from the lesson sheet of an instructor the gérant granted that right: the 5 practical
 * criteria out of 10 (50 points) give, live, the preconised hours (client's rule, M13: 33 / 50 in a
 * manual car → 29 h), which become the proposed retained hours; they stay editable, with a comment
 * required to retain other hours. Validated in the caller's name. The API checks every bound; on
 * success the page refreshes, the evaluation is "validee" and this button (and its dialog) unmounts.
 */
export function ValidateEvaluationButton({
  target,
  firstName,
  range,
  packageHours,
  legalMinimumHours,
  hoursBounds,
  practical,
  preconisationGearbox,
}: ValidateEvaluationButtonProps) {
  const [open, setOpen] = useState(false);
  const [state, formAction] = useActionState(validateEvaluationAction, INITIAL_STAFF_EVALUATION_STATE);
  const [scores, setScores] = useState<Partial<Record<EvaluationPracticalId, string>>>({});
  // null: the field follows the proposal (the preconised hours, or the package without the rule);
  // a string once the person typed their own volume.
  const [typedHoursInput, setTypedHoursInput] = useState<string | null>(null);
  const [comment, setComment] = useState("");
  const formRef = useRef<HTMLFormElement>(null);
  const alertRef = useRef<HTMLDivElement>(null);
  useFocusAfterError(formRef, state, undefined, alertRef);

  const errors = state.status === "error" ? state.fieldErrors : undefined;
  // A refusal tied to fields is shown next to them (focus goes to the first one); anything else
  // (state changed in another tab, rights, read-only school, network) in the alert.
  const generalError = state.status === "error" && state.message && !(state.code === "invalide" && errors) ? state.message : null;

  // Live result of the practical part: total out of 50 and, once the 5 criteria are scored, the
  // preconised hours (the API applies the same rule from the same file).
  const scored = practical.map((p) => scoreOf(scores[p.id]));
  const scoredCount = scored.filter((s) => s !== null).length;
  const allScored = scoredCount === practical.length;
  const total = scored.reduce<number>((sum, s) => sum + (s ?? 0), 0);
  const maxPoints = practical.reduce((sum, p) => sum + p.max, 0) || PRACTICAL_MAX;
  const preconised = preconisationGearbox && allScored ? preconisedHours(total, preconisationGearbox) : null;
  const proposal = preconisationGearbox ? preconised : packageHours;
  const hours = typedHoursInput ?? (proposal === null ? "" : String(proposal));

  const typedHours = /^\d{1,3}$/.test(hours.trim()) ? Number(hours.trim()) : null;
  const outsideRange = typedHours !== null && (typedHours < range.min || typedHours > range.max);
  const differsFromPreconised = preconised !== null && typedHours !== null && typedHours !== preconised;
  const differsFromPackage = typedHours !== null && typedHours !== packageHours;
  // Same rule as the API: with the preconised-hours rule, another volume needs a comment;
  // without it, a volume outside the estimated range does.
  const commentRequired = preconisationGearbox ? differsFromPreconised : outsideRange;

  const boundsText =
    legalMinimumHours === null
      ? `de ${formatHours(hoursBounds.min)} à ${formatHours(hoursBounds.max)}`
      : `de ${formatHours(hoursBounds.min)} (minimum légal) à ${formatHours(hoursBounds.max)}`;
  const hoursHint = preconisationGearbox
    ? preconised === null
      ? `Proposé automatiquement dès que les ${practical.length} critères sont notés (heures préconisées). Estimation de la fiche signée : ${rangeLabel(range)}. Heures entières, ${boundsText}.`
      : `Proposé : les ${formatHours(preconised)} préconisées par le bilan pratique (estimation de la fiche signée : ${rangeLabel(range)}). Heures entières, ${boundsText}. Ce volume sert de base au devis et au contrat.`
    : `Estimation de la fiche signée : ${rangeLabel(range)}, forfait ${formatHours(packageHours)} pré-sélectionné. Heures entières, ${boundsText}. Ce volume sert de base au devis et au contrat.`;
  const commentNote = commentRequired
    ? preconisationGearbox && preconised !== null
      ? `(obligatoire : le volume retenu diffère des ${formatHours(preconised)} préconisées)`
      : `(obligatoire : hors de la fourchette ${rangeLabel(range)})`
    : !preconisationGearbox && differsFromPackage
      ? "(conseillé : le volume diffère du forfait pré-sélectionné)"
      : "(facultatif, imprimé sur la fiche)";

  return (
    <>
      <Button icon={<BadgeCheck className="size-4" aria-hidden />} onClick={() => setOpen(true)} aria-haspopup="dialog">
        {BUTTON_LABEL}
      </Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={`Valider la fiche de ${firstName}`}
        description={`Après la mise en situation au volant : notez les ${practical.length} critères sur 10, puis confirmez le volume retenu.`}
      >
        <form ref={formRef} key={state.attempt ?? 0} action={formAction} noValidate className="space-y-5">
          {"lessonId" in target ? (
            <input type="hidden" name="lessonId" value={target.lessonId} />
          ) : "assignedStudentId" in target ? (
            <input type="hidden" name="assignedStudentId" value={target.assignedStudentId} />
          ) : (
            <input type="hidden" name="studentId" value={target.studentId} />
          )}

          {generalError && (
            <div ref={alertRef} tabIndex={-1} className="outline-none">
              <Alert tone="danger" role="alert">
                {generalError}
              </Alert>
            </div>
          )}
          {state.status === "error" && state.code === "invalide" && errors && (
            <Alert tone="danger" role="alert">
              {state.message}
            </Alert>
          )}

          {practical.map((rubric, index) => (
            <PracticalScoreField
              key={rubric.id}
              rubric={rubric}
              number={index + 1}
              value={scores[rubric.id] ?? ""}
              onChange={(value) => setScores((current) => ({ ...current, [rubric.id]: value }))}
              error={errors?.[`practical.${rubric.id}`]}
            />
          ))}

          {/* Live result, announced politely: the total and, once complete, the preconised hours. */}
          <div aria-live="polite" className="flex items-start gap-3 rounded-2xl bg-sidebar p-4 text-white">
            <Gauge className="mt-0.5 size-5 shrink-0 text-brand-bright" aria-hidden />
            <div className="min-w-0">
              <p className="text-[0.6875rem] font-bold tracking-[0.14em] text-brand-bright uppercase">Résultat du bilan pratique</p>
              <p className="mt-1 text-lg font-extrabold tracking-[-0.02em] tabular-nums">
                {total} / {maxPoints} points
                {!allScored && (
                  <span className="text-sm font-semibold text-white/75">
                    {" "}
                    · {scoredCount} {scoredCount > 1 ? "critères notés" : "critère noté"} sur {practical.length}
                  </span>
                )}
              </p>
              {preconisationGearbox ? (
                preconised !== null ? (
                  <p className="mt-0.5 text-2xl font-extrabold tracking-[-0.03em] tabular-nums">
                    {formatHours(preconised)} préconisées
                    <span className="block text-sm font-semibold tracking-normal text-white/75">
                      Règle de l&apos;auto-école, {GEARBOX_WORDS[preconisationGearbox]} : de{" "}
                      {preconisedHours(PRACTICAL_MAX, preconisationGearbox)} à {formatHours(preconisedHours(0, preconisationGearbox))} selon le
                      score.
                    </span>
                  </p>
                ) : (
                  <p className="mt-0.5 text-sm text-white/75">Notez les {practical.length} critères pour obtenir le volume préconisé.</p>
                )
              ) : (
                <p className="mt-0.5 text-sm text-white/75">
                  Pas de volume préconisé pour ce permis : fixez le volume à partir de la fourchette estimée ({rangeLabel(range)}).
                </p>
              )}
            </div>
          </div>

          <TextField
            label="Volume retenu (heures de conduite)"
            name="finalHours"
            type="number"
            inputMode="numeric"
            min={hoursBounds.min}
            max={hoursBounds.max}
            step={1}
            required
            value={hours}
            onChange={(event) => setTypedHoursInput(event.target.value)}
            error={errors?.finalHours}
            hint={hoursHint}
          />
          {typedHoursInput !== null && proposal !== null && typedHours !== proposal && (
            <Button
              variant="ghost"
              size="sm"
              className="-mt-3"
              icon={<RotateCcw className="size-4" aria-hidden />}
              onClick={() => setTypedHoursInput(null)}
            >
              Reprendre {preconisationGearbox ? `les ${formatHours(proposal)} préconisées` : `le forfait de ${formatHours(proposal)}`}
            </Button>
          )}

          <Field
            label={
              <>
                Commentaire <span className="font-normal text-ink-subtle">{commentNote}</span>
              </>
            }
            required={commentRequired}
            error={errors?.comment}
            hint={`${comment.length} / ${COMMENT_MAX} caractères`}
          >
            {({ id, describedBy, invalid }) => (
              <textarea
                id={id}
                name="comment"
                rows={3}
                maxLength={COMMENT_MAX}
                required={commentRequired}
                value={comment}
                onChange={(event) => setComment(event.target.value)}
                aria-describedby={describedBy}
                aria-invalid={invalid || undefined}
                placeholder="Par exemple : bonne coordination au volant, appréhension en circulation dense."
                className={cn(inputStyles, "h-auto py-2.5")}
              />
            )}
          </Field>

          <Alert tone="info" title="Validation à votre nom">
            La fiche est validée à votre nom, avec la date et l&apos;heure, et enregistrée dans le journal d&apos;activité.
            {` ${firstName}`} la retrouve dans son espace. Elle ne peut plus être modifiée ensuite : seul le gérant peut
            réinitialiser l&apos;évaluation.
          </Alert>

          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="secondary" onClick={() => setOpen(false)}>
              Annuler
            </Button>
            <SubmitButton icon={<BadgeCheck className="size-4" aria-hidden />} pendingLabel="Validation…">
              Valider la fiche
            </SubmitButton>
          </div>
        </form>
      </Dialog>
    </>
  );
}

/**
 * Segmented choice 0 → max (radio buttons): one tap, the score is always written. The group
 * itself is the radiogroup, required, and carries the error (aria-invalid is not allowed on a
 * radio): after a refused submit the focus lands on it.
 */
function PracticalScoreField({
  rubric,
  number,
  value,
  onChange,
  error,
}: {
  rubric: PracticalRubric;
  /** 1 to 5, as on the client's grid (« 1. Expérience préalable de la conduite / route »). */
  number: number;
  value: string;
  onChange: (value: string) => void;
  error?: string;
}) {
  const baseId = useId();
  const legendId = `${baseId}-legend`;
  const hintId = `${baseId}-hint`;
  const errorId = `${baseId}-error`;
  const choices = Array.from({ length: rubric.max + 1 }, (_, score) => score);
  return (
    <fieldset
      role="radiogroup"
      aria-labelledby={legendId}
      aria-required
      aria-invalid={error ? true : undefined}
      aria-describedby={[error ? errorId : null, hintId].filter(Boolean).join(" ")}
      tabIndex={-1}
      className="space-y-1.5 rounded-xl outline-none focus-visible:ring-4 focus-visible:ring-danger/20"
    >
      <legend id={legendId} className="text-sm font-semibold text-ink">
        {number}. {rubric.label} <span className="font-normal text-ink-subtle">(note de 0 à {rubric.max})</span>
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
