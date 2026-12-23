"use client";

import { useActionState, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { CircleCheck, FilePen, LockKeyhole, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { SubmitButton } from "@/components/ui/submit-button";
import type { EvaluationDraft, EvaluationLevelId, StartingEvaluation } from "@/lib/types";
import { ANSWER_PREFIX, INITIAL_EVALUATION_STATE } from "./action-state";
import { saveEvaluationDraftAction, submitEvaluationAction } from "./actions";
import { isStepComplete, parseDraft, readDraft, settleDraft, subscribeDraft, writeDraft } from "./draft-store";
import { IntroCard } from "./intro-card";
import { answersSavedLabel } from "./meta";
import { levelInputId, QuestionStep } from "./question-step";

const NO_ANSWERS: Record<string, EvaluationLevelId> = {};
const NO_DRAFT: EvaluationDraft = { step: 0, reached: 0, answers: NO_ANSWERS };
const NO_FLAGS: ReadonlySet<string> = new Set();
const SAVE_DELAY_MS = 500;
const RETRY_DELAY_MS = 5000;
const UNSAVED = "Vos dernières réponses ne sont pas encore enregistrées. Gardez cet onglet ouvert : un nouvel essai est en cours.";

/**
 * « À réaliser »: the introduction, then one screen per step (4 dimensions of 7 criteria, plus
 * « Accompagnement » for AAC / CS), then « Calculer mon estimation » (confirmation dialog, one
 * attempt). The draft (answers, step, furthest step reached) is saved by the API shortly after each
 * change, so the student resumes where they were on any device; draft-store keeps what is not saved
 * yet. It is removed once the answers are locked. The title of every new step takes the focus; a step cannot be left with unanswered
 * criteria: they are flagged and the first one takes the focus.
 */
export function EvaluationRunner({ evaluation, storageKey }: { evaluation: StartingEvaluation; storageKey: string }) {
  const { steps, levels } = evaluation;
  const total = steps.reduce((sum, s) => sum + s.criteria.length, 0);

  const local = useSyncExternalStore(subscribeDraft, () => readDraft(storageKey), () => null);
  const savedByApi = evaluation.draft ? JSON.stringify(evaluation.draft) : null;
  const raw = local ?? savedByApi;
  const draft = useMemo(() => parseDraft(raw, steps, levels), [raw, steps, levels]);

  // The latest draft the API holds, then the failed tries since: the message below stays until one succeeds.
  const savedRaw = useRef(savedByApi);
  const [failures, setFailures] = useState(0);
  useEffect(() => {
    if (raw === null || draft === null) return;
    if (raw === savedRaw.current) {
      if (local === null) settleDraft(storageKey, raw);
      return;
    }
    const timer = setTimeout(
      async () => {
        const saved = await saveEvaluationDraftAction(draft).catch(() => false);
        if (saved) {
          savedRaw.current = raw;
          settleDraft(storageKey, raw);
        }
        setFailures((count) => (saved ? 0 : count + 1));
      },
      failures === 0 ? SAVE_DELAY_MS : RETRY_DELAY_MS,
    );
    return () => clearTimeout(timer);
  }, [raw, local, draft, failures, storageKey]);

  const [state, formAction] = useActionState(submitEvaluationAction, INITIAL_EVALUATION_STATE);
  const attempt = state.attempt ?? 0;
  // The dialog belongs to the attempt it was opened for: it closes by itself when the action answers.
  const [confirmFor, setConfirmFor] = useState<number | null>(null);
  const confirmOpen = confirmFor === attempt;
  // Criteria flagged by « Étape suivante » pressed too early (the API's refusal adds its own below).
  const [flagged, setFlagged] = useState<ReadonlySet<string>>(NO_FLAGS);
  /** Criterion whose first level takes the focus as soon as it is on screen. */
  const pendingFocus = useRef<string | null>(null);

  const headingRef = useRef<HTMLHeadingElement>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  /** Set by the handlers that change the screen: the next screen's title takes the focus. */
  const navigated = useRef(false);

  const answers = draft?.answers ?? NO_ANSWERS;
  const index = draft?.step ?? 0;
  const reached = draft?.reached ?? 0;
  const answered = steps.reduce((sum, s) => sum + s.criteria.filter((c) => Object.hasOwn(answers, c.id)).length, 0);
  const screen = draft === null ? "intro" : `etape:${index}`;

  // "incomplet": the criteria the API found unanswered (another tab may have changed the draft).
  const refusedIds = useMemo(
    () => (state.status === "error" && state.code === "incomplet" && state.fieldErrors ? Object.keys(state.fieldErrors) : []),
    [state],
  );
  const allFlagged = useMemo(
    () => (refusedIds.length === 0 ? flagged : new Set([...flagged, ...refusedIds])),
    [flagged, refusedIds],
  );

  useEffect(() => {
    if (!navigated.current) return;
    navigated.current = false;
    headingRef.current?.focus();
  }, [screen]);

  // After a failed submit (the dialog has closed): to the step of the first criterion the API
  // found unanswered, or to the error message.
  useEffect(() => {
    if (state.status !== "error") return;
    const stepIndex = steps.findIndex((s) => s.criteria.some((c) => refusedIds.includes(c.id)));
    if (stepIndex === -1) {
      errorRef.current?.focus();
      return;
    }
    pendingFocus.current = steps[stepIndex].criteria.find((c) => refusedIds.includes(c.id))?.id ?? null;
    const stored = parseDraft(readDraft(storageKey), steps, levels) ?? NO_DRAFT;
    if (stored.step !== stepIndex) writeDraft(storageKey, { ...stored, step: Math.min(stepIndex, stored.reached) });
  }, [state, refusedIds, steps, levels, storageKey]);

  // Declared after the effect above, so that it sees a focus asked for in the same commit; when
  // the criterion is on another step, it waits for the render of that step.
  useEffect(() => {
    const criterionId = pendingFocus.current;
    if (!criterionId || levels.length === 0) return;
    const input = document.getElementById(levelInputId(criterionId, levels[0].id));
    if (!input) return;
    pendingFocus.current = null;
    input.focus();
  });

  const current = (): EvaluationDraft => draft ?? NO_DRAFT;

  function goTo(target: number) {
    const d = current();
    if (target < 0 || target > d.reached || target === d.step) return;
    navigated.current = true;
    writeDraft(storageKey, { ...d, step: target });
  }

  function start() {
    navigated.current = true;
    writeDraft(storageKey, NO_DRAFT);
  }

  function choose(criterionId: string, levelId: EvaluationLevelId) {
    const d = current();
    writeDraft(storageKey, { ...d, answers: { ...d.answers, [criterionId]: levelId } });
  }

  function next() {
    const d = current();
    const step = steps[d.step];
    const missing = step.criteria.filter((c) => !Object.hasOwn(d.answers, c.id));
    if (missing.length > 0) {
      // A new set on every press: the render that follows moves the focus again.
      setFlagged(new Set(missing.map((c) => c.id)));
      pendingFocus.current = missing[0].id;
      return;
    }
    if (d.step < steps.length - 1) {
      navigated.current = true;
      writeDraft(storageKey, { ...d, step: d.step + 1, reached: Math.max(d.reached, d.step + 1) });
      return;
    }
    // Last step: every step must be complete (they are, a step is only passed once complete).
    const incomplete = steps.findIndex((s) => !isStepComplete(s, d.answers));
    if (incomplete !== -1) {
      const unanswered = steps[incomplete].criteria.filter((c) => !Object.hasOwn(d.answers, c.id));
      setFlagged(new Set(unanswered.map((c) => c.id)));
      pendingFocus.current = unanswered[0]?.id ?? null;
      goTo(incomplete);
      return;
    }
    setConfirmFor(attempt);
  }

  if (state.status === "success") {
    // The refreshed page shows the locked result right after; this only covers the transition.
    return (
      <p role="status" className="flex items-center gap-2 rounded-3xl border border-success/25 bg-success-soft p-5 font-semibold text-success">
        <CircleCheck className="size-5 shrink-0" aria-hidden />
        Réponses enregistrées. Calcul de votre estimation…
      </p>
    );
  }

  if (draft === null) return <IntroCard evaluation={evaluation} headingRef={headingRef} onStart={start} />;

  const error = state.status === "error" && state.code !== "incomplet" && state.message ? state.message : null;
  // The API's « Répondez encore à 2 questions (questions 15 et 19). », while one of them is left.
  const notice = refusedIds.some((id) => !Object.hasOwn(answers, id)) ? (state.message ?? null) : failures > 0 ? UNSAVED : null;

  return (
    <div>
      <QuestionStep
        steps={steps}
        index={index}
        reached={reached}
        levels={levels}
        answers={answers}
        flagged={allFlagged}
        error={error}
        notice={notice}
        errorRef={errorRef}
        headingRef={headingRef}
        onChoose={choose}
        onGoTo={goTo}
        onNext={next}
      />

      {/* The answers travel as hidden fields; the confirmation dialog holds the submit button. */}
      <form key={attempt} action={formAction}>
        {Object.entries(answers).map(([criterionId, levelId]) => (
          <input key={criterionId} type="hidden" name={`${ANSWER_PREFIX}${criterionId}`} value={levelId} />
        ))}
        <Dialog
          open={confirmOpen}
          onClose={() => setConfirmFor(null)}
          title="Calculer mon estimation ?"
          description="Vos réponses seront verrouillées : vous ne pourrez plus les modifier."
          footer={
            <>
              <Button variant="secondary" onClick={() => setConfirmFor(null)} className="w-full sm:w-auto">
                Revoir mes réponses
              </Button>
              <SubmitButton pendingLabel="Calcul en cours…" icon={<Send className="size-4" aria-hidden />} className="w-full sm:w-auto">
                Calculer mon estimation
              </SubmitButton>
            </>
          }
        >
          <ul className="space-y-2.5 text-sm text-ink">
            <li className="flex items-start gap-2.5">
              <CircleCheck className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
              {answersSavedLabel(answered, total)}.
            </li>
            <li className="flex items-start gap-2.5">
              <LockKeyhole className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
              Une seule tentative : seule votre auto-école peut réinitialiser l&apos;évaluation.
            </li>
            <li className="flex items-start gap-2.5">
              <FilePen className="mt-0.5 size-4 shrink-0 text-brand" aria-hidden />
              Vous signerez ensuite votre fiche d&apos;évaluation : votre contrat sera alors déverrouillé.
            </li>
          </ul>
        </Dialog>
      </form>
    </div>
  );
}
