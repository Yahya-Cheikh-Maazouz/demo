"use client";

import { useActionState, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { CircleCheck, LockKeyhole, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { SubmitButton } from "@/components/ui/submit-button";
import type { StartingEvaluation } from "@/lib/types";
import { ANSWER_PREFIX, INITIAL_EVALUATION_STATE } from "./action-state";
import { submitEvaluationAction } from "./actions";
import { parseDraft, readDraft, subscribeDraft, writeDraft, type EvaluationDraft } from "./draft-store";
import { IntroCard } from "./intro-card";
import { questionsLabel } from "./meta";
import { QuestionStep, type QuestionPhase } from "./question-step";
import { ReviewStep } from "./review-step";

const NO_ANSWERS: Record<string, string> = {};
const NO_DRAFT: EvaluationDraft = { step: "question", index: 0, answers: NO_ANSWERS, seen: [] };

type MemoryDisplay = { questionId: string; seconds: number; endsAt: number };

/**
 * « À réaliser »: the introduction, then one question per screen, then the review and
 * « Terminer mon évaluation » (confirmation dialog, one attempt). The draft (answers, step, memory
 * lists already shown) lives in sessionStorage through draft-store, so a reload resumes where the
 * student was; it is removed once the evaluation is locked. Focus goes to the title of every new
 * screen. Correct answers never reach the browser.
 */
export function EvaluationRunner({ evaluation, storageKey }: { evaluation: StartingEvaluation; storageKey: string }) {
  const { questions } = evaluation;
  const total = questions.length;

  const raw = useSyncExternalStore(subscribeDraft, () => readDraft(storageKey), () => null);
  const draft = useMemo(() => parseDraft(raw, questions), [raw, questions]);

  const [state, formAction] = useActionState(submitEvaluationAction, INITIAL_EVALUATION_STATE);
  const attempt = state.attempt ?? 0;
  // The dialog belongs to the attempt it was opened for: it closes by itself when the action answers.
  const [confirmFor, setConfirmFor] = useState<number | null>(null);
  const confirmOpen = confirmFor === attempt;
  const [blocked, setBlocked] = useState(false);
  // Memory list on screen, with its countdown (performance.now() values, read in handlers only).
  const [display, setDisplay] = useState<MemoryDisplay | null>(null);
  const [clock, setClock] = useState(0);

  const headingRef = useRef<HTMLHeadingElement>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  const missingRef = useRef<HTMLDivElement>(null);
  /** Set by the handlers that change the screen: the next screen's title takes the focus. */
  const navigated = useRef(false);

  const answers = draft?.answers ?? NO_ANSWERS;
  const index = draft?.index ?? 0;
  const question = questions[index];
  const answeredCount = questions.filter((q) => Object.hasOwn(answers, q.id)).length;
  const missingCount = total - answeredCount;

  const phase: QuestionPhase =
    display && display.questionId === question.id
      ? "memorisation"
      : question.kind === "memoire" && question.memory && !(draft?.seen ?? []).includes(question.id)
        ? "consigne"
        : "question";
  const screen = draft === null ? "intro" : draft.step === "review" ? "recapitulatif" : `${phase}:${index}`;

  useEffect(() => {
    if (!navigated.current) return;
    navigated.current = false;
    headingRef.current?.focus();
  }, [screen]);

  // Countdown of the memory list; the question replaces it when the time is up.
  useEffect(() => {
    if (!display) return;
    const timer = window.setInterval(() => {
      const now = performance.now();
      if (now >= display.endsAt) {
        navigated.current = true;
        setDisplay(null);
      } else {
        setClock(now);
      }
    }, 250);
    return () => window.clearInterval(timer);
  }, [display]);

  // After a failed submit, to the error message (the dialog has closed).
  useEffect(() => {
    if (state.status === "error") errorRef.current?.focus();
  }, [state]);

  const current = (): EvaluationDraft => draft ?? NO_DRAFT;

  function navigate(next: Partial<EvaluationDraft>) {
    navigated.current = true;
    writeDraft(storageKey, { ...current(), ...next });
  }

  function goTo(target: number) {
    setBlocked(false);
    setDisplay(null);
    navigate({ step: "question", index: target });
  }

  function choose(optionId: string) {
    const d = current();
    writeDraft(storageKey, { ...d, answers: { ...d.answers, [question.id]: optionId } });
  }

  function ready() {
    if (!question.memory) return;
    const now = performance.now();
    const { seconds } = question.memory;
    navigated.current = true;
    setClock(now);
    setDisplay({ questionId: question.id, seconds, endsAt: now + seconds * 1000 });
    // Marked as shown at once: a reload never shows the list again.
    const d = current();
    writeDraft(storageKey, { ...d, step: "question", seen: d.seen.includes(question.id) ? d.seen : [...d.seen, question.id] });
  }

  function memorized() {
    navigated.current = true;
    setDisplay(null);
  }

  function finish() {
    if (missingCount > 0) {
      setBlocked(true);
      missingRef.current?.focus();
      return;
    }
    setConfirmFor(attempt);
  }

  if (state.status === "success") {
    // The refreshed page shows the locked synthesis right after; this only covers the transition.
    return (
      <p role="status" className="flex items-center gap-2 rounded-3xl border border-success/25 bg-success-soft p-5 font-semibold text-success">
        <CircleCheck className="size-5 shrink-0" aria-hidden />
        Évaluation terminée. Chargement de votre synthèse…
      </p>
    );
  }

  if (draft === null) return <IntroCard evaluation={evaluation} onStart={() => navigate({ step: "question", index: 0 })} />;

  const remainingSeconds = display ? Math.max(0, Math.ceil((display.endsAt - clock) / 1000)) : 0;
  const error =
    state.status === "error" && state.message
      ? {
          message: state.message,
          questionIndexes: questions.flatMap((q, i) => (state.fieldErrors && Object.hasOwn(state.fieldErrors, q.id) ? [i] : [])),
        }
      : null;

  return (
    <div>
      {draft.step === "review" ? (
        <ReviewStep
          questions={questions}
          answers={answers}
          headingRef={headingRef}
          missingRef={missingRef}
          blocked={blocked}
          error={error}
          errorRef={errorRef}
          onGoTo={goTo}
          onBack={() => goTo(total - 1)}
          onFinish={finish}
        />
      ) : (
        <QuestionStep
          question={question}
          index={index}
          total={total}
          answeredCount={answeredCount}
          value={Object.hasOwn(answers, question.id) ? answers[question.id] : undefined}
          phase={phase}
          remainingSeconds={remainingSeconds}
          headingRef={headingRef}
          onChoose={choose}
          onPrevious={() => goTo(Math.max(0, index - 1))}
          onNext={() => (index < total - 1 ? goTo(index + 1) : navigate({ step: "review" }))}
          onReview={() => {
            setBlocked(false);
            navigate({ step: "review" });
          }}
          onReady={ready}
          onMemorized={memorized}
        />
      )}

      {/* The answers travel as hidden fields; the confirmation dialog holds the submit button. */}
      <form key={attempt} action={formAction}>
        {questions.map((q) =>
          Object.hasOwn(answers, q.id) ? <input key={q.id} type="hidden" name={`${ANSWER_PREFIX}${q.id}`} value={answers[q.id]} /> : null,
        )}
        <Dialog
          open={confirmOpen}
          onClose={() => setConfirmFor(null)}
          title="Terminer mon évaluation ?"
          description="Après validation, vous ne pourrez plus modifier vos réponses."
          footer={
            <>
              <Button variant="secondary" onClick={() => setConfirmFor(null)} className="w-full sm:w-auto">
                Revenir à mes réponses
              </Button>
              <SubmitButton pendingLabel="Envoi…" icon={<Send className="size-4" aria-hidden />} className="w-full sm:w-auto">
                Terminer définitivement
              </SubmitButton>
            </>
          }
        >
          <ul className="space-y-2.5 text-sm text-ink">
            <li className="flex items-start gap-2.5">
              <CircleCheck className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
              {questionsLabel(answeredCount)} sur {total} avec une réponse.
            </li>
            <li className="flex items-start gap-2.5">
              <LockKeyhole className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
              L&apos;évaluation sera verrouillée : une seule tentative est possible.
            </li>
            <li className="flex items-start gap-2.5">
              <Send className="mt-0.5 size-4 shrink-0 text-brand" aria-hidden />
              Votre auto-école recevra vos résultats et les validera après une courte mise en situation au volant.
            </li>
          </ul>
        </Dialog>
      </form>
    </div>
  );
}
