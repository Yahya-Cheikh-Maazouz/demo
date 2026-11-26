"use client";

// « Évaluation de départ (bilan pratique) » inline (client feedback of 23 Nov 2026, M11 tab 3 and
// M13): after the mise en situation au volant, the 5 criteria out of 10 give, live, the total out
// of 50 and the preconised hours (preconisedHours of src/lib/pedagogy.ts, the API's own rule: 33 / 50
// in a manual car → 29 h), proposed as the retained hours; they stay editable, with a comment
// required to retain other hours. « Valider et fixer 29 h au dossier » validates the signed sheet in
// the caller's name (Server Action validateEvaluationAction, the same as the staff dialog): the
// tablet's lesson sheet (`lessonId`), the Bureau (`assignedStudentId`) or the student file
// (`studentId`). Online only by default: offline, the scores stay on the device (controlled `draft`)
// and the button says why it waits. The tablet passes its own `submit` (EVALUATION_PRACTICAL_VALIDATE
// in the offline queue): the fields are checked here as the API does, and it works offline.
//
// The pieces are exported for other screens: PracticalScoreField (segmented 0–10), PracticalResult
// (live result) and practicalSummary (pure).

import { useActionState, useId, useRef, useState } from "react";
import { unstable_rethrow } from "next/navigation";
import { BadgeCheck, CloudOff, Minus, Plus, RotateCcw } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, inputStyles } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { useFocusAfterError } from "@/components/ui/use-focus-after-error";
import { useOnline } from "@/components/moniteur/use-online";
import { rangeLabel } from "@/features/evaluation/meta";
import { INITIAL_STAFF_EVALUATION_STATE, type StaffEvaluationActionState } from "@/features/evaluation/staff/action-state";
import { validateEvaluationAction } from "@/features/evaluation/staff/actions";
import { cn } from "@/lib/cn";
import { formatHours } from "@/lib/format";
import type { EvaluationPracticalId, EvaluationValidationInput, TrainingGearbox } from "@/lib/types";
import { practicalSummary, type PracticalCriterion, type PracticalScores } from "./practical-model";
import { PracticalResult } from "./practical-result";
import { PracticalScoreField } from "./practical-score-field";

export type PracticalEvaluationTarget = { studentId: string } | { lessonId: string } | { assignedStudentId: string };

/** What is being entered: the scores, the retained hours as typed (null: follow the proposal), the comment. */
export type PracticalDraft = { scores: PracticalScores; hours: string | null; comment: string };

export const EMPTY_PRACTICAL_DRAFT: PracticalDraft = { scores: {}, hours: null, comment: "" };

const COMMENT_MAX = 1000;
const NETWORK_ERROR = "Le serveur n'a pas répondu. Rien n'a été enregistré : vérifiez votre connexion puis réessayez.";

type PracticalEvaluationFormProps = {
  target: PracticalEvaluationTarget;
  firstName: string;
  /** The 5 criteria (validationForm.practical). */
  criteria: ReadonlyArray<PracticalCriterion>;
  /** Gearbox of the preconised-hours rule; null for a licence without the rule (the package is proposed). */
  preconisationGearbox: TrainingGearbox | null;
  /** Estimated range of the signed sheet (« 30–35 h »). */
  range: { min: number; max: number };
  packageHours: number;
  legalMinimumHours: number | null;
  hoursBounds: { min: number; max: number };
  /** Controlled draft (the tablet keeps it on the device); internal state when omitted. */
  draft?: PracticalDraft;
  onDraftChange?: (draft: PracticalDraft) => void;
  /** After a successful validation (the page refreshes with the validated sheet). */
  onValidated?: () => void;
  /**
   * Replaces the Server Action (the tablet queues the validation and answers at once, even offline).
   * The fields are checked before it is called, with the API's rules.
   */
  submit?: (input: EvaluationValidationInput) => Promise<{ ok: true; message: string } | { ok: false; message: string }>;
  className?: string;
};

export function PracticalEvaluationForm({
  target,
  firstName,
  criteria,
  preconisationGearbox: gearbox,
  range,
  packageHours,
  legalMinimumHours,
  hoursBounds,
  draft: controlled,
  onDraftChange,
  onValidated,
  submit,
  className,
}: PracticalEvaluationFormProps) {
  const uid = useId();
  const online = useOnline();
  const [internal, setInternal] = useState<PracticalDraft>(EMPTY_PRACTICAL_DRAFT);
  const draft = controlled ?? internal;
  const setDraft = (next: PracticalDraft) => {
    if (onDraftChange) onDraftChange(next);
    if (!controlled) setInternal(next);
  };

  const formRef = useRef<HTMLFormElement>(null);
  const alertRef = useRef<HTMLDivElement>(null);
  const [state, formAction] = useActionState(async (prev: StaffEvaluationActionState, formData: FormData): Promise<StaffEvaluationActionState> => {
    const attempt = (prev.attempt ?? 0) + 1;
    // Every criterion first: said next to each one, without a round trip.
    const missing: Record<string, string> = {};
    for (const c of criteria) {
      const raw = formData.get(`practical.${c.id}`);
      if (typeof raw !== "string" || raw === "") missing[`practical.${c.id}`] = `Choisissez une note de 0 à ${c.max}.`;
    }
    if (Object.keys(missing).length > 0) {
      return { status: "error", code: "invalide", message: `Notez les ${criteria.length} critères avant de valider.`, fieldErrors: missing, attempt };
    }
    if (submit) {
      const input = readValidation(formData, criteria);
      const fieldErrors = checkValidation(input, criteria, gearbox, range, hoursBounds, legalMinimumHours);
      if (Object.keys(fieldErrors).length > 0) return { status: "error", code: "invalide", message: "Vérifiez les champs signalés.", fieldErrors, attempt };
      const result = await submit(input);
      if (!result.ok) return { status: "error", code: "appareil", message: result.message, attempt };
      onValidated?.();
      return { status: "success", message: result.message, attempt };
    }
    try {
      // The previous state travels to the server: only its status and counter are needed there.
      const next = await validateEvaluationAction({ status: prev.status, attempt: prev.attempt }, formData);
      if (next.status === "success") onValidated?.();
      return next;
    } catch (error) {
      unstable_rethrow(error);
      return { status: "error", code: "reseau", message: NETWORK_ERROR, attempt };
    }
  }, INITIAL_STAFF_EVALUATION_STATE);
  useFocusAfterError(formRef, state, undefined, alertRef);

  const errors = state.status === "error" ? state.fieldErrors : undefined;
  const generalError = state.status === "error" && state.message && !(state.code === "invalide" && errors) ? state.message : null;

  const summary = practicalSummary(draft.scores, criteria, gearbox);
  const proposal = gearbox ? summary.preconised : packageHours;
  const hours = draft.hours ?? (proposal === null ? "" : String(proposal));
  const typedHours = /^\d{1,3}$/.test(hours.trim()) ? Number(hours.trim()) : null;
  const outsideRange = typedHours !== null && (typedHours < range.min || typedHours > range.max);
  const differsFromPreconised = summary.preconised !== null && typedHours !== null && typedHours !== summary.preconised;
  // Same rule as the API: with the preconised-hours rule, another volume needs a comment; without
  // it, a volume outside the estimated range does.
  const commentRequired = gearbox ? differsFromPreconised : outsideRange;

  const boundsText =
    legalMinimumHours === null
      ? `de ${formatHours(hoursBounds.min)} à ${formatHours(hoursBounds.max)}`
      : `de ${formatHours(hoursBounds.min)} (minimum légal) à ${formatHours(hoursBounds.max)}`;
  const hoursHint = gearbox
    ? summary.preconised === null
      ? `Proposé dès que les ${criteria.length} critères sont notés. Estimation de la fiche signée : ${rangeLabel(range)}. Heures entières, ${boundsText}.`
      : `Proposé : les ${formatHours(summary.preconised)} préconisées (estimation de la fiche signée : ${rangeLabel(range)}). Heures entières, ${boundsText}.`
    : `Estimation de la fiche signée : ${rangeLabel(range)}, forfait ${formatHours(packageHours)} proposé. Heures entières, ${boundsText}.`;
  const commentNote = commentRequired
    ? gearbox && summary.preconised !== null
      ? `(obligatoire : le volume diffère des ${formatHours(summary.preconised)} préconisées)`
      : `(obligatoire : hors de la fourchette ${rangeLabel(range)})`
    : "(facultatif, imprimé sur la fiche)";

  const step = (direction: 1 | -1) => {
    const base = typedHours ?? proposal ?? range.min;
    const next = Math.min(hoursBounds.max, Math.max(hoursBounds.min, base + direction));
    setDraft({ ...draft, hours: String(next) });
  };

  const submitLabel = typedHours !== null ? `Valider et fixer ${formatHours(typedHours)} au dossier` : "Valider et fixer le volume au dossier";

  return (
    // Remounted after every result: React resets a form's DOM after an action, even controlled fields.
    <form key={state.attempt ?? 0} ref={formRef} action={formAction} noValidate className={cn("@container", className)}>
      {"lessonId" in target ? (
        <input type="hidden" name="lessonId" value={target.lessonId} />
      ) : "assignedStudentId" in target ? (
        <input type="hidden" name="assignedStudentId" value={target.assignedStudentId} />
      ) : (
        <input type="hidden" name="studentId" value={target.studentId} />
      )}

      <div className="grid gap-5 @3xl:grid-cols-[minmax(0,1fr)_minmax(0,19rem)] @3xl:items-start">
        <div className="space-y-3">
          {state.status === "error" && state.code === "invalide" && errors && (
            <Alert tone="danger" role="alert">
              {state.message}
            </Alert>
          )}
          {criteria.map((criterion, index) => (
            <PracticalScoreField
              key={criterion.id}
              criterion={criterion}
              number={index + 1}
              value={draft.scores[criterion.id] ?? null}
              onChange={(score) => setDraft({ ...draft, scores: { ...draft.scores, [criterion.id]: score } })}
              error={errors?.[`practical.${criterion.id}`]}
            />
          ))}
        </div>

        <div className="space-y-4 @3xl:sticky @3xl:top-24">
          <PracticalResult summary={summary} criteriaCount={criteria.length} gearbox={gearbox} rangeText={rangeLabel(range)} />

          <div className="space-y-1.5">
            <label htmlFor={`${uid}-heures`} className="text-sm font-semibold text-ink">
              Volume retenu (heures de conduite)
              <span className="text-danger" aria-hidden>
                {" "}
                *
              </span>
            </label>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => step(-1)}
                disabled={typedHours !== null && typedHours <= hoursBounds.min}
                aria-label="Une heure de moins"
                className="flex size-12 shrink-0 items-center justify-center rounded-xl border border-line-strong bg-surface text-ink hover:bg-subtle disabled:opacity-40"
              >
                <Minus className="size-5" aria-hidden />
              </button>
              <input
                id={`${uid}-heures`}
                name="finalHours"
                type="number"
                inputMode="numeric"
                min={hoursBounds.min}
                max={hoursBounds.max}
                step={1}
                required
                value={hours}
                aria-invalid={errors?.finalHours ? true : undefined}
                aria-describedby={[errors?.finalHours ? `${uid}-heures-erreur` : null, `${uid}-heures-aide`].filter(Boolean).join(" ")}
                onChange={(event) => setDraft({ ...draft, hours: event.target.value })}
                className={cn(inputStyles, "text-center text-lg font-bold tabular-nums")}
              />
              <button
                type="button"
                onClick={() => step(1)}
                disabled={typedHours !== null && typedHours >= hoursBounds.max}
                aria-label="Une heure de plus"
                className="flex size-12 shrink-0 items-center justify-center rounded-xl border border-line-strong bg-surface text-ink hover:bg-subtle disabled:opacity-40"
              >
                <Plus className="size-5" aria-hidden />
              </button>
            </div>
            {errors?.finalHours && (
              <p id={`${uid}-heures-erreur`} className="text-sm font-medium text-danger">
                {errors.finalHours}
              </p>
            )}
            <p id={`${uid}-heures-aide`} className="text-sm text-ink-subtle">
              {hoursHint}
            </p>
            {draft.hours !== null && proposal !== null && typedHours !== proposal && (
              <Button variant="ghost" size="md" icon={<RotateCcw className="size-4" aria-hidden />} onClick={() => setDraft({ ...draft, hours: null })}>
                Reprendre {gearbox ? `les ${formatHours(proposal)} préconisées` : `le forfait de ${formatHours(proposal)}`}
              </Button>
            )}
          </div>

          <Field
            label={
              <>
                Commentaire <span className="font-normal text-ink-subtle">{commentNote}</span>
              </>
            }
            required={commentRequired}
            error={errors?.comment}
            hint={`${draft.comment.length} / ${COMMENT_MAX} caractères`}
          >
            {({ id, describedBy, invalid }) => (
              <textarea
                id={id}
                name="comment"
                rows={3}
                maxLength={COMMENT_MAX}
                required={commentRequired}
                value={draft.comment}
                onChange={(event) => setDraft({ ...draft, comment: event.target.value })}
                aria-describedby={describedBy}
                aria-invalid={invalid || undefined}
                placeholder="Par exemple : bonne coordination au volant, appréhension en circulation dense."
                className={cn(inputStyles, "h-auto py-2.5")}
              />
            )}
          </Field>

          {generalError && (
            <div ref={alertRef} tabIndex={-1} className="rounded-2xl outline-none">
              <Alert tone="danger" role="alert" title="La fiche n'a pas été validée">
                {generalError}
              </Alert>
            </div>
          )}
          {state.status === "success" && (
            <Alert tone="success" title={submit ? "Validation enregistrée" : "Fiche validée"}>
              {submit && state.message ? state.message : `Le volume retenu est fixé au dossier de ${firstName}.`}
            </Alert>
          )}

          <SubmitButton
            size="lg"
            fullWidth
            className="min-h-14 py-2"
            icon={<BadgeCheck className="size-5 shrink-0" aria-hidden />}
            pendingLabel="Validation…"
            disabled={!online && !submit}
            aria-describedby={`${uid}-validation`}
          >
            {/* The label may wrap in a narrow column (the button itself never wraps). */}
            <span className="text-center leading-tight whitespace-normal">{submitLabel}</span>
          </SubmitButton>
          <p id={`${uid}-validation`} className="flex items-start gap-2 text-sm text-ink-muted">
            {online ? (
              <>Validée à votre nom, avec la date et l&apos;heure. {firstName} la retrouve dans son espace ; seul le gérant peut ensuite réinitialiser l&apos;évaluation.</>
            ) : submit ? (
              <>
                <CloudOff className="mt-0.5 size-4 shrink-0" aria-hidden />
                Hors connexion : la validation reste sur la tablette et part au dossier de {firstName} au retour du réseau.
              </>
            ) : (
              <>
                <CloudOff className="mt-0.5 size-4 shrink-0" aria-hidden />
                Hors connexion : vos notes restent sur cet appareil. La validation se fait dès le retour du réseau.
              </>
            )}
          </p>
        </div>
      </div>
    </form>
  );
}

/** The form's fields as the API reads them (a missing or unreadable number gives NaN). */
function readValidation(formData: FormData, criteria: ReadonlyArray<PracticalCriterion>): EvaluationValidationInput {
  const number = (name: string) => {
    const raw = formData.get(name);
    return typeof raw === "string" && /^\d{1,3}$/.test(raw.trim()) ? Number(raw.trim()) : Number.NaN;
  };
  const practical = {} as Record<EvaluationPracticalId, number>;
  for (const c of criteria) practical[c.id] = number(`practical.${c.id}`);
  const comment = formData.get("comment");
  return { practical, finalHours: number("finalHours"), comment: typeof comment === "string" ? comment.trim() : "" };
}

/** The API's rules (writeValidateEvaluation), checked on the device before queueing. */
function checkValidation(
  input: EvaluationValidationInput,
  criteria: ReadonlyArray<PracticalCriterion>,
  gearbox: TrainingGearbox | null,
  range: { min: number; max: number },
  bounds: { min: number; max: number },
  legalMinimumHours: number | null,
): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const c of criteria) {
    const v = input.practical[c.id];
    if (!Number.isInteger(v) || v < 0 || v > c.max) errors[`practical.${c.id}`] = `Choisissez une note de 0 à ${c.max}.`;
  }
  const hours = input.finalHours;
  const hoursValid = Number.isInteger(hours) && hours >= bounds.min && hours <= bounds.max;
  if (!hoursValid) {
    errors.finalHours =
      legalMinimumHours === null
        ? `Indiquez un nombre d'heures entier, de ${bounds.min} à ${bounds.max} h.`
        : `Indiquez un nombre d'heures entier, de ${bounds.min} h (minimum légal) à ${bounds.max} h.`;
  }
  const summary = practicalSummary(input.practical, criteria, gearbox);
  if (input.comment.length > COMMENT_MAX) errors.comment = "1 000 caractères au maximum.";
  else if (!input.comment && hoursValid && summary.preconised !== null && hours !== summary.preconised) {
    errors.comment = `Expliquez pourquoi vous retenez un autre volume que les ${formatHours(summary.preconised)} préconisées.`;
  } else if (!input.comment && hoursValid && gearbox === null && (hours < range.min || hours > range.max)) {
    errors.comment = `Expliquez pourquoi le volume retenu sort de la fourchette estimée (${rangeLabel(range)}).`;
  }
  return errors;
}
