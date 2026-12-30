"use client";

// « Rédiger un bilan d'examen blanc » (M7): the official permis B grid out of 31 points (half points),
// the eliminating error (E), the pedagogical report, the result computed live (FAVORABLE from 20
// points without E) and « Publier le bilan dans le dossier élève ».
//
// Shared by the Bureau (tab 3, Server Action by default) and the tablet's lesson sheet, which passes
// its own `submit` (MOCK_EXAM_SAVE in the offline queue): see MockExamFormProps.

import { useActionState, useEffect, useId, useRef, useState } from "react";
import { ClipboardCheck, Minus, Plus, TriangleAlert } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { DictationField } from "@/features/moniteur/dictation-field";
import { Field, inputStyles } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { TONE_BORDER, TONE_SOFT } from "@/components/ui/tone";
import { useFocusAfterError } from "@/components/ui/use-focus-after-error";
import { guardNetwork } from "@/features/moniteur/network-guard";
import { OnlineSubmitButton } from "@/features/moniteur/online-submit-button";
import { cn } from "@/lib/cn";
import { dayKey, formatTime as timeKey } from "@/lib/format";
import { FILIERE_LABELS, MOCK_EXAM_REPORT_MAX, isMockExamScore, mockExamFavorable } from "@/lib/pedagogy";
import type { Filiere, MockExam, MockExamCriterionId, MockExamInput } from "@/lib/types";
import { INITIAL_MOCK_EXAM_STATE, type MockExamActionState, type MockExamSubmitResult } from "./action-state";
import { publishMockExamAction } from "./actions";
import { MOCK_EXAM_GRID, MOCK_EXAM_MAX, MOCK_EXAM_STEP, PASS_RULE, formatPoints, formatTotal, parseScore, readMockExamForm, scoreField, verdictOf } from "./meta";

export type MockExamStudentOption = { id: string; firstName: string; lastName: string; filiere?: Filiere };

export type MockExamFormProps = {
  /**
   * Students the exam may be written for: the Bureau passes the instructor's active students, the
   * tablet the lesson's student. With a single student, no select is shown.
   */
  students: MockExamStudentOption[];
  /** Preselected student (« Rédiger un examen blanc » from a student's file); none when omitted. */
  defaultStudentId?: string | null;
  /** The lesson the exam was taken in (tablet); null or omitted from the Bureau. */
  lessonId?: string | null;
  /** Corrects this exam instead of adding one (Bureau). Give the form a `key`: the draft starts from it. */
  editing?: MockExam | null;
  /** The select changed (the Bureau shows that student's archive). */
  onStudentChange?: (studentId: string | null) => void;
  /** After a successful publication; `exam` is null when a custom `submit` did not return one. */
  onPublished?: (published: { input: MockExamInput; exam: MockExam | null }) => void;
  /**
   * Replaces the default Server Action (publishMockExamAction). The tablet queues a MOCK_EXAM_SAVE
   * operation and answers at once; the submit button then stays enabled offline.
   */
  submit?: (input: MockExamInput) => Promise<MockExamSubmitResult>;
  /** Default « Publier le bilan dans le dossier élève ». */
  submitLabel?: string;
  className?: string;
};

type Draft = { scores: Record<MockExamCriterionId, string>; eliminating: "non" | "oui"; report: string; takenAt: string };

const emptyDraft = (): Draft => ({
  scores: Object.fromEntries(MOCK_EXAM_GRID.map((c) => [c.id, ""])) as Record<MockExamCriterionId, string>,
  eliminating: "non",
  report: "",
  takenAt: "",
});

const draftOf = (exam: MockExam): Draft => ({
  scores: Object.fromEntries(MOCK_EXAM_GRID.map((c) => [c.id, formatPoints(exam.scores[c.id])])) as Record<MockExamCriterionId, string>,
  eliminating: exam.eliminatingError ? "oui" : "non",
  report: exam.report,
  takenAt: `${dayKey(exam.date)}T${timeKey(exam.date)}`,
});

const studentName = (s: MockExamStudentOption) => `${s.firstName} ${s.lastName}`;

export function MockExamForm({
  students,
  defaultStudentId = null,
  lessonId = null,
  editing = null,
  onStudentChange,
  onPublished,
  submit,
  submitLabel = editing ? "Enregistrer la correction" : "Publier le bilan dans le dossier élève",
  className,
}: MockExamFormProps) {
  const single = students.length === 1 ? students[0] : null;
  const known = (id: string | null): id is string => id !== null && students.some((s) => s.id === id);
  const [studentId, setStudentId] = useState(() => single?.id ?? (known(defaultStudentId) ? defaultStudentId : ""));
  // The page's preselection changed (browser back, another « Rédiger un examen blanc »): follow it,
  // and keep the scores already typed.
  const [shownDefault, setShownDefault] = useState(defaultStudentId);
  if (defaultStudentId !== shownDefault) {
    setShownDefault(defaultStudentId);
    if (known(defaultStudentId)) setStudentId(defaultStudentId);
  }
  const [draft, setDraft] = useState<Draft>(() => (editing ? draftOf(editing) : emptyDraft()));
  const formRef = useRef<HTMLFormElement>(null);
  const alertRef = useRef<HTMLDivElement>(null);
  const successRef = useRef<HTMLDivElement>(null);
  const uid = useId();
  const ids = {
    grid: `${uid}-grille`,
    result: `${uid}-resultat`,
    eliminating: `${uid}-e`,
    eliminatingError: `${uid}-e-erreur`,
    reportCounter: `${uid}-compteur`,
  };

  const [state, formAction] = useActionState(
    guardNetwork(async (prev: MockExamActionState, formData: FormData): Promise<MockExamActionState> => {
      const attempt = (prev.attempt ?? 0) + 1;
      let next: MockExamActionState;
      if (submit) {
        const input = readMockExamForm(formData);
        if (!input.studentId) {
          next = { status: "error", code: "invalide", message: "Vérifiez les champs signalés.", fieldErrors: { studentId: "Choisissez l'élève." }, attempt };
        } else {
          const result = await submit(input);
          next = result.ok
            ? { status: "success", message: result.message ?? `Bilan enregistré : ${formatTotal(mockTotalOf(input))}.`, exam: result.exam ?? null, attempt }
            : { status: "error", code: result.code, message: result.message, fieldErrors: result.fieldErrors, attempt };
        }
        if (next.status === "success") onPublished?.({ input, exam: next.exam ?? null });
      } else {
        // The previous state travels to the server: only its status and counter are needed there.
        next = await publishMockExamAction({ status: prev.status, attempt: prev.attempt }, formData);
        if (next.status === "success") onPublished?.({ input: readMockExamForm(formData), exam: next.exam ?? null });
      }
      if (next.status === "success" && !editing) setDraft(emptyDraft());
      return next;
    }),
    INITIAL_MOCK_EXAM_STATE,
  );

  useFocusAfterError(formRef, state, undefined, alertRef);
  useEffect(() => {
    if (state.status === "success") successRef.current?.focus();
  }, [state]);

  const errors = state.status === "error" ? state.fieldErrors : undefined;
  const eliminating = draft.eliminating === "oui";
  const values = MOCK_EXAM_GRID.map((c) => ({ c, raw: draft.scores[c.id], value: parseScore(draft.scores[c.id]) }));
  const valid = values.filter(({ c, value }) => isMockExamScore(value, c.max));
  const total = valid.reduce((sum, { value }) => sum + value, 0);
  const missing = MOCK_EXAM_GRID.length - valid.length;
  const final = eliminating || missing === 0;
  const verdict = verdictOf(mockExamFavorable(total, eliminating));

  const setScore = (id: MockExamCriterionId, raw: string) => setDraft((d) => ({ ...d, scores: { ...d.scores, [id]: raw } }));
  const step = (id: MockExamCriterionId, max: number, direction: 1 | -1) => {
    const current = parseScore(draft.scores[id]);
    const base = Number.isNaN(current) ? 0 : current;
    const next = Math.min(max, Math.max(0, Math.round((base + direction * MOCK_EXAM_STEP) / MOCK_EXAM_STEP) * MOCK_EXAM_STEP));
    setScore(id, formatPoints(next));
  };

  return (
    // Remounted on every result: React resets a form's DOM after an action, even controlled fields.
    <form key={state.attempt ?? 0} ref={formRef} action={formAction} noValidate className={cn("space-y-5", className)}>
      {lessonId && <input type="hidden" name="lessonId" value={lessonId} />}
      {editing && <input type="hidden" name="examId" value={editing.id} />}

      {state.status === "success" && state.message && (
        <div ref={successRef} tabIndex={-1} className="rounded-2xl outline-none">
          <Alert tone="success" title={editing ? "Correction enregistrée" : "Bilan d'examen blanc publié"}>
            {state.message}
          </Alert>
        </div>
      )}

      {single ? (
        <p className="text-sm text-ink-muted">
          <input type="hidden" name="studentId" value={single.id} />
          Élève : <span className="font-semibold text-ink">{studentName(single)}</span>
          {single.filiere && <span> · {FILIERE_LABELS[single.filiere]}</span>}
        </p>
      ) : (
        <Field label="Élève" required error={errors?.studentId}>
          {({ id, describedBy, invalid }) => (
            <select
              id={id}
              name="studentId"
              aria-describedby={describedBy}
              aria-invalid={invalid || undefined}
              className={inputStyles}
              value={studentId}
              onChange={(event) => {
                setStudentId(event.target.value);
                onStudentChange?.(event.target.value || null);
              }}
            >
              <option value="">Choisissez un élève</option>
              {students.map((s) => (
                <option key={s.id} value={s.id}>
                  {studentName(s)}
                  {s.filiere ? ` (${s.filiere})` : ""}
                </option>
              ))}
            </select>
          )}
        </Field>
      )}

      {/* The tablet dates the exam from the lesson under way. */}
      {!submit && (
        <Field label="Date et heure du passage" hint={editing ? undefined : "Laissez vide si l'examen vient d'avoir lieu."} error={errors?.takenAt}>
          {({ id, describedBy, invalid }) => (
            <input
              id={id}
              type="datetime-local"
              name="takenAt"
              aria-describedby={describedBy}
              aria-invalid={invalid || undefined}
              className={inputStyles}
              value={draft.takenAt}
              onChange={(event) => setDraft((d) => ({ ...d, takenAt: event.target.value }))}
            />
          )}
        </Field>
      )}

      <fieldset aria-describedby={`${ids.grid}-aide`}>
        <legend className="text-base font-bold text-ink">Grille officielle du permis B ({MOCK_EXAM_MAX} points)</legend>
        <p id={`${ids.grid}-aide`} className="mt-0.5 text-sm text-ink-muted">
          Demi-points possibles (« 7,5 »). Les boutons − et + changent la note d&apos;un demi-point.
        </p>
        <ol className="mt-3 space-y-2">
          {values.map(({ c, raw, value }) => {
            const inputId = `${uid}-${c.id}`;
            const hintId = `${inputId}-sur`;
            const errorId = `${inputId}-erreur`;
            const serverError = errors?.[`scores.${c.id}`];
            const typedWrong = raw.trim() !== "" && !isMockExamScore(value, c.max);
            const error = serverError ?? (typedWrong ? `Une note de 0 à ${c.max}, par demi-points.` : undefined);
            return (
              // A container: the row follows the card's width (a narrow Bureau column, a tablet sheet), not the screen's.
              <li key={c.id} className={cn("@container rounded-2xl border bg-surface p-3 sm:p-3.5", error ? "border-danger/40" : "border-line")}>
                <div className="flex flex-col gap-2 @lg:flex-row @lg:items-center @lg:justify-between @lg:gap-4">
                  <label htmlFor={inputId} className="text-sm font-semibold text-ink">
                    {c.number}. {c.label}
                  </label>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => step(c.id, c.max, -1)}
                      disabled={Number.isNaN(value) || value <= 0}
                      aria-label={`Retirer un demi-point : ${c.label}`}
                      className="az-btn-icon shrink-0 border border-line-strong text-ink hover:bg-subtle disabled:opacity-40"
                    >
                      <Minus className="size-4" aria-hidden />
                    </button>
                    <input
                      id={inputId}
                      name={scoreField(c.id)}
                      inputMode="decimal"
                      autoComplete="off"
                      aria-describedby={[error ? errorId : null, hintId].filter(Boolean).join(" ")}
                      aria-invalid={error ? true : undefined}
                      // « w-20! »: inputStyles carries « w-full », and cn() does not merge classes.
                      className={cn(inputStyles, "w-20! shrink-0 text-center font-bold tabular-nums")}
                      value={raw}
                      placeholder="–"
                      onChange={(event) => setScore(c.id, event.target.value)}
                    />
                    <button
                      type="button"
                      onClick={() => step(c.id, c.max, 1)}
                      disabled={!Number.isNaN(value) && value >= c.max}
                      aria-label={`Ajouter un demi-point : ${c.label}`}
                      className="az-btn-icon shrink-0 border border-line-strong text-ink hover:bg-subtle disabled:opacity-40"
                    >
                      <Plus className="size-4" aria-hidden />
                    </button>
                    <span id={hintId} className="w-14 shrink-0 text-sm whitespace-nowrap text-ink-muted">
                      / {c.max} pts
                    </span>
                  </div>
                </div>
                {error && (
                  <p id={errorId} className="mt-1.5 text-sm font-medium text-danger">
                    {error}
                  </p>
                )}
              </li>
            );
          })}
        </ol>
      </fieldset>

      <fieldset
        role="radiogroup"
        aria-invalid={errors?.eliminatingError ? true : undefined}
        aria-describedby={errors?.eliminatingError ? ids.eliminatingError : undefined}
        className={cn("rounded-2xl border p-3.5", eliminating ? cn(TONE_SOFT.danger, TONE_BORDER.danger) : "border-line bg-surface")}
      >
        <legend id={ids.eliminating} className="sr-only">
          Erreur éliminatoire (E) relevée pendant l&apos;épreuve ?
        </legend>
        <p aria-hidden className="flex items-center gap-2 text-sm font-bold text-ink">
          <TriangleAlert className="size-4 text-danger" />
          Erreur éliminatoire (E) relevée pendant l&apos;épreuve ?
        </p>
        {/* Side by side only when the card is wide enough (« Oui — erreur éliminatoire » on one line). */}
        <div className="mt-2.5 @container">
          <div className="grid gap-2 @md:grid-cols-2">
            {(
              [
                { value: "non", label: "Non — aucune erreur E" },
                { value: "oui", label: "Oui — erreur éliminatoire" },
              ] as const
            ).map((option) => {
              const checked = draft.eliminating === option.value;
              return (
                <label
                  key={option.value}
                  className={cn(
                    "flex min-h-(--button-height) cursor-pointer items-center gap-3 rounded-xl border px-3.5 text-sm font-semibold transition-colors has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-brand",
                    checked
                      ? option.value === "oui"
                        ? "border-danger bg-surface text-danger"
                        : "border-brand bg-brand-soft text-brand"
                      : "border-line-strong bg-surface text-ink hover:bg-subtle",
                  )}
                >
                  <input
                    type="radio"
                    name="eliminatingError"
                    value={option.value}
                    checked={checked}
                    onChange={() => setDraft((d) => ({ ...d, eliminating: option.value }))}
                    className="size-5 accent-brand"
                  />
                  {option.label}
                </label>
              );
            })}
          </div>
        </div>
        {errors?.eliminatingError && (
          <p id={ids.eliminatingError} className="mt-1.5 text-sm font-medium text-danger">
            {errors.eliminatingError}
          </p>
        )}
      </fieldset>

      <Field
        label="Compte-rendu pédagogique détaillé"
        hint="Visible au bureau et dans l'espace de l'élève."
        required
        error={errors?.report}
        labelAside={
          <span id={ids.reportCounter} className={cn("text-xs tabular-nums", draft.report.length > MOCK_EXAM_REPORT_MAX ? "font-semibold text-danger" : "text-ink-subtle")}>
            {draft.report.length} / {MOCK_EXAM_REPORT_MAX}
            <span className="sr-only"> caractères</span>
          </span>
        }
      >
        {({ id, describedBy, invalid }) => (
          <>
          <textarea
            id={id}
            name="report"
            rows={5}
            aria-describedby={[describedBy, ids.reportCounter].filter(Boolean).join(" ")}
            aria-invalid={invalid || undefined}
            placeholder="Points forts, points à travailler avant l'examen, conseils pour la suite…"
            className={cn(inputStyles, "h-auto min-h-32 resize-y py-3 leading-relaxed")}
            value={draft.report}
            onChange={(event) => setDraft((d) => ({ ...d, report: event.target.value }))}
          />
          <DictationField key={studentId} targetId={id} field="Bilan" value={draft.report} maxLength={MOCK_EXAM_REPORT_MAX} onChange={(report) => setDraft((d) => ({ ...d, report }))} />
          </>
        )}
      </Field>

      <section
        aria-labelledby={ids.result}
        className={cn(
          "rounded-2xl border p-4",
          final ? cn(TONE_SOFT[verdict.tone], TONE_BORDER[verdict.tone]) : "border-line bg-subtle/60 text-ink",
        )}
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <h3 id={ids.result} className="eyebrow">
            Résultat calculé en direct
          </h3>
          {final ? (
            <Badge tone={verdict.tone} icon={verdict.icon} className="text-sm uppercase">
              {verdict.label}
            </Badge>
          ) : (
            <Badge tone="neutral">
              {missing} {missing > 1 ? "critères" : "critère"} à noter
            </Badge>
          )}
        </div>
        <p className="mt-1.5 text-3xl font-extrabold tracking-[-0.02em] text-ink tabular-nums">{formatTotal(total)}</p>
        <p className="mt-1 text-sm text-ink-muted">
          {eliminating ? "Erreur éliminatoire relevée : le résultat est défavorable, quelle que soit la note. " : ""}
          {PASS_RULE}
        </p>
        {/* Announced politely as the scores change: the total, and the verdict once it is known. */}
        <p className="sr-only" aria-live="polite" aria-atomic="true">
          {`Total ${formatTotal(total)}${final ? `, ${verdict.label.toLowerCase()}` : ""}.`}
        </p>
      </section>

      {state.status === "error" && (!state.fieldErrors || state.code !== "invalide") && (
        <div ref={alertRef} tabIndex={-1} className="rounded-2xl outline-none">
          <Alert key={state.attempt} tone="danger" role="alert" title="Le bilan n'a pas été publié">
            {state.message}
          </Alert>
        </div>
      )}

      {submit ? (
        <SubmitButton fullWidth icon={<ClipboardCheck className="size-5" aria-hidden />} pendingLabel="Enregistrement…">
          {submitLabel}
        </SubmitButton>
      ) : (
        <OnlineSubmitButton fullWidth icon={<ClipboardCheck className="size-5" aria-hidden />} pendingLabel="Publication…">
          {submitLabel}
        </OnlineSubmitButton>
      )}
    </form>
  );
}

/** Total of a submitted input (for the default message of a custom submitter). */
function mockTotalOf(input: MockExamInput): number {
  return MOCK_EXAM_GRID.reduce((sum, c) => sum + (isMockExamScore(input.scores[c.id], c.max) ? input.scores[c.id] : 0), 0);
}
