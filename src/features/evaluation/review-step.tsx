import { ChevronDown, ChevronLeft, ChevronRight, CircleDashed, LockKeyhole, Send } from "lucide-react";
import type { Ref } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import type { EvaluationQuestion } from "@/lib/types";

export const REVIEW_TITLE_ID = "evaluation-recapitulatif";

type ReviewStepProps = {
  questions: EvaluationQuestion[];
  answers: Record<string, string>;
  headingRef: Ref<HTMLHeadingElement>;
  /** The block of the questions left unanswered (focused when « Terminer » is pressed too early). */
  missingRef: Ref<HTMLDivElement>;
  /** « Terminer » was pressed with questions left unanswered. */
  blocked: boolean;
  /** Error of the last submit (API or network), with the questions it names. */
  error: { message: string; questionIndexes: number[] } | null;
  errorRef: Ref<HTMLDivElement>;
  onGoTo: (index: number) => void;
  onBack: () => void;
  onFinish: () => void;
};

const jumpButton =
  "flex min-h-11 w-full items-center gap-3 rounded-xl bg-surface px-3 py-2 text-left text-sm font-semibold text-ink transition-colors hover:bg-subtle";

/**
 * Last screen before « Terminer mon évaluation »: answered count, the questions left unanswered
 * (each one a way back), every answer, and the single-attempt warning. Rendered by EvaluationRunner.
 */
export function ReviewStep({ questions, answers, headingRef, missingRef, blocked, error, errorRef, onGoTo, onBack, onFinish }: ReviewStepProps) {
  const total = questions.length;
  const answered = questions.filter((q) => Object.hasOwn(answers, q.id)).length;
  const missing = questions.flatMap((q, i) => (Object.hasOwn(answers, q.id) ? [] : [i]));
  const labelOf = (question: EvaluationQuestion) =>
    Object.hasOwn(answers, question.id) ? question.options.find((o) => o.id === answers[question.id])?.label : undefined;

  return (
    <section aria-labelledby={REVIEW_TITLE_ID} className="rounded-3xl border border-line/80 bg-surface shadow-card">
      <div className="px-5 pt-6 sm:px-8 sm:pt-8">
        <span className="eyebrow block">Dernière étape</span>
        <h2
          id={REVIEW_TITLE_ID}
          ref={headingRef}
          tabIndex={-1}
          className="mt-2 text-2xl leading-tight font-extrabold tracking-[-0.03em] text-ink outline-none sm:text-3xl"
        >
          Vérifiez avant de terminer
        </h2>
        <p className="mt-3 text-base text-ink">
          <span className="font-bold tabular-nums">{answered}</span> {answered > 1 ? "questions répondues" : "question répondue"} sur{" "}
          <span className="tabular-nums">{total}</span>
        </p>
        <div
          role="progressbar"
          aria-label="Questions répondues"
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={answered}
          aria-valuetext={`${answered} sur ${total}`}
          className="mt-2 h-2 overflow-hidden rounded-full bg-subtle"
        >
          <div className="h-full rounded-full bg-brand" style={{ width: `${total > 0 ? (answered / total) * 100 : 0}%` }} />
        </div>
      </div>

      <div className="space-y-4 px-5 py-6 sm:px-8">
        {error && (
          <div ref={errorRef} tabIndex={-1} className="rounded-2xl outline-none">
            <Alert tone="danger" role="alert" title={error.message}>
              {error.questionIndexes.length > 0 && (
                <ul className="mt-2 space-y-1.5">
                  {error.questionIndexes.map((i) => (
                    <li key={questions[i].id}>
                      <button type="button" onClick={() => onGoTo(i)} className={jumpButton}>
                        <span className="shrink-0 rounded-lg bg-danger-soft px-2 py-0.5 text-xs font-bold text-danger tabular-nums" aria-hidden>
                          Q{i + 1}
                        </span>
                        <span className="sr-only">Répondre à la question {i + 1} : </span>
                        <span className="min-w-0 flex-1 truncate">{questions[i].label}</span>
                        <ChevronRight className="size-4 shrink-0 text-ink-subtle" aria-hidden />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </Alert>
          </div>
        )}

        {missing.length > 0 ? (
          <div ref={missingRef} tabIndex={-1} className="rounded-2xl border border-warning/30 bg-warning-soft p-4 outline-none">
            <p className="flex items-center gap-2 font-semibold text-warning">
              <CircleDashed className="size-5 shrink-0" aria-hidden />
              {missing.length} {missing.length > 1 ? "questions sans réponse" : "question sans réponse"}
            </p>
            {blocked ? (
              <p role="alert" className="mt-1 text-sm font-semibold text-ink">
                Répondez à toutes les questions pour pouvoir terminer votre évaluation.
              </p>
            ) : (
              <p className="mt-1 text-sm text-ink-muted">Répondez à toutes les questions pour pouvoir terminer votre évaluation.</p>
            )}
            <ul className="mt-3 space-y-1.5">
              {missing.map((i) => (
                <li key={questions[i].id}>
                  <button type="button" onClick={() => onGoTo(i)} className={jumpButton}>
                    <span className="shrink-0 rounded-lg bg-warning-soft px-2 py-0.5 text-xs font-bold text-warning tabular-nums" aria-hidden>
                      Q{i + 1}
                    </span>
                    <span className="sr-only">Répondre à la question {i + 1} : </span>
                    <span className="min-w-0 flex-1 truncate">{questions[i].label}</span>
                    <ChevronRight className="size-4 shrink-0 text-ink-subtle" aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <Alert tone="success" title="Toutes les questions ont une réponse.">
            Vous pouvez encore revenir sur une réponse avant de terminer.
          </Alert>
        )}

        <details className="group rounded-2xl border border-line">
          <summary className="flex min-h-12 list-none items-center justify-between gap-3 rounded-2xl px-4 py-3 font-semibold text-ink hover:bg-subtle [&::-webkit-details-marker]:hidden">
            Revoir toutes mes réponses
            <ChevronDown className="size-4 shrink-0 text-ink-subtle transition-transform group-open:rotate-180" aria-hidden />
          </summary>
          <ol className="divide-y divide-line border-t border-line">
            {questions.map((question, i) => {
              const label = labelOf(question);
              return (
                <li key={question.id} className="flex items-start gap-3 px-4 py-3">
                  <span className="w-6 shrink-0 pt-0.5 text-xs font-bold text-ink-subtle tabular-nums" aria-hidden>
                    {i + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-ink">
                      <span className="sr-only">Question {i + 1} : </span>
                      {question.label}
                    </p>
                    <p className="mt-0.5 text-sm text-ink-muted">
                      {label ?? (
                        <span className="inline-flex items-center gap-1 font-semibold text-warning">
                          <CircleDashed className="size-3.5 shrink-0" aria-hidden />
                          Sans réponse
                        </span>
                      )}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onGoTo(i)}
                    className="-my-1 inline-flex h-11 shrink-0 items-center rounded-lg px-2 text-sm font-semibold text-brand transition-colors hover:bg-brand-soft"
                  >
                    {label ? "Modifier" : "Répondre"}
                    <span className="sr-only"> : question {i + 1}</span>
                  </button>
                </li>
              );
            })}
          </ol>
        </details>

        <Alert tone="warning" icon={LockKeyhole} title="Une seule tentative">
          Une fois terminée, l&apos;évaluation est verrouillée : vous ne pourrez plus modifier vos réponses.
        </Alert>
      </div>

      <div className="flex flex-col-reverse gap-2 border-t border-line px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-8">
        <Button variant="secondary" onClick={onBack} icon={<ChevronLeft className="size-4" aria-hidden />} className="w-full sm:w-auto">
          Retour aux questions
        </Button>
        <Button size="lg" onClick={onFinish} icon={<Send className="size-5" aria-hidden />} className="w-full sm:w-auto">
          Terminer mon évaluation
        </Button>
      </div>
    </section>
  );
}
