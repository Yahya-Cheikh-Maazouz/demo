import { ChevronLeft, ChevronRight, Eye, ListChecks, ListTodo, Timer } from "lucide-react";
import type { Ref } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import type { EvaluationQuestion } from "@/lib/types";
import { KIND_HINT, RUBRIC_LABEL } from "./meta";

/** Screen of a question: a memory question first shows its instructions, then its list, then the question. */
export type QuestionPhase = "consigne" | "memorisation" | "question";

export const QUESTION_TITLE_ID = "evaluation-question-titre";
const HINT_ID = "evaluation-question-aide";

type QuestionStepProps = {
  question: EvaluationQuestion;
  index: number;
  total: number;
  answeredCount: number;
  value: string | undefined;
  phase: QuestionPhase;
  /** "memorisation" only: whole seconds left before the list disappears. */
  remainingSeconds: number;
  /** Focused on every step (the heading of the current screen). */
  headingRef: Ref<HTMLHeadingElement>;
  onChoose: (optionId: string) => void;
  onPrevious: () => void;
  onNext: () => void;
  onReview: () => void;
  onReady: () => void;
  onMemorized: () => void;
};

/**
 * One screen of the stepper: progress, the question (radio cards in a fieldset whose legend holds
 * the title) or, for a memory question, its instructions then its list with a countdown. Rendered
 * by EvaluationRunner (client).
 */
export function QuestionStep(props: QuestionStepProps) {
  const { index, total, answeredCount, phase, onPrevious, onNext, onReview, onReady, onMemorized } = props;
  const isLast = index === total - 1;

  return (
    <section aria-labelledby={QUESTION_TITLE_ID} className="rounded-3xl border border-line/80 bg-surface shadow-card">
      <div className="border-b border-line px-5 pt-3 pb-4 sm:px-8 sm:pt-4">
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm text-ink-muted">
            <span className="font-bold text-ink tabular-nums">
              Question {index + 1} sur {total}
            </span>
            <span aria-hidden> · </span>
            <span className="tabular-nums">
              {answeredCount} {answeredCount > 1 ? "réponses" : "réponse"}
            </span>
          </p>
          {phase !== "memorisation" && (
            <button
              type="button"
              onClick={onReview}
              className="-mr-2 inline-flex h-11 shrink-0 items-center gap-1.5 rounded-lg px-2 text-sm font-semibold text-brand transition-colors hover:bg-brand-soft"
            >
              <ListTodo className="size-4" aria-hidden />
              Récapitulatif
            </button>
          )}
        </div>
        <div
          role="progressbar"
          aria-label="Progression de l'évaluation"
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={index + 1}
          aria-valuetext={`Question ${index + 1} sur ${total}`}
          className="mt-1 h-2 overflow-hidden rounded-full bg-subtle"
        >
          <div className="h-full rounded-full bg-brand transition-[width] duration-300" style={{ width: `${((index + 1) / total) * 100}%` }} />
        </div>
      </div>

      <div className="px-5 py-6 sm:px-8 sm:py-8">
        {phase === "consigne" ? (
          <MemoryInstructions {...props} />
        ) : phase === "memorisation" ? (
          <MemoryList {...props} />
        ) : (
          <Choices {...props} />
        )}
      </div>

      <div className="flex items-center gap-2 border-t border-line px-5 py-4 sm:justify-between sm:px-8">
        {phase !== "memorisation" && (
          <Button
            variant="secondary"
            onClick={onPrevious}
            disabled={index === 0}
            icon={<ChevronLeft className="size-4" aria-hidden />}
            className="flex-1 sm:flex-none"
          >
            Précédent
          </Button>
        )}
        {phase === "consigne" && (
          <Button onClick={onReady} icon={<Eye className="size-4" aria-hidden />} className="flex-1 sm:flex-none">
            Je suis prêt(e)
          </Button>
        )}
        {phase === "memorisation" && (
          <Button onClick={onMemorized} icon={<ListChecks className="size-4" aria-hidden />} className="flex-1 sm:ml-auto sm:flex-none">
            J&apos;ai mémorisé, voir la question
          </Button>
        )}
        {phase === "question" && (
          <Button onClick={onNext} className="flex-1 sm:flex-none">
            {isLast ? (
              <>
                <span className="sm:hidden">Récapitulatif</span>
                <span className="hidden sm:inline">Vérifier mes réponses</span>
              </>
            ) : (
              "Suivant"
            )}
            <ChevronRight className="size-4" aria-hidden />
          </Button>
        )}
      </div>
    </section>
  );
}

/** Eyebrow + title of the screen. The title is focused on every step; "Question n sur N" is read before it. */
function StepTitle({
  eyebrow,
  index,
  total,
  headingRef,
  children,
}: {
  eyebrow: string;
  index: number;
  total: number;
  headingRef: Ref<HTMLHeadingElement>;
  children: string;
}) {
  return (
    <>
      <span className="eyebrow block">{eyebrow}</span>
      <h2
        id={QUESTION_TITLE_ID}
        ref={headingRef}
        tabIndex={-1}
        className="mt-2 text-xl leading-snug font-extrabold tracking-[-0.02em] text-ink outline-none sm:text-2xl"
      >
        <span className="sr-only">
          Question {index + 1} sur {total} :{" "}
        </span>
        {children}
      </h2>
    </>
  );
}

function Choices({ question, index, total, value, headingRef, onChoose }: QuestionStepProps) {
  const help = question.kind !== "memoire" && question.help ? `${question.help} ` : "";
  return (
    <fieldset className="min-w-0" aria-describedby={HINT_ID}>
      {/* Floated so the legend lays out like a block inside the card instead of on its border. */}
      <legend className="float-left w-full p-0">
        <StepTitle eyebrow={RUBRIC_LABEL[question.rubricId]} index={index} total={total} headingRef={headingRef}>
          {question.label}
        </StepTitle>
      </legend>
      <div className="clear-left pt-2">
        <p id={HINT_ID} className="text-sm text-ink-muted">
          {help}
          {KIND_HINT[question.kind]}
        </p>
        <div className="mt-5 grid gap-2.5">
          {question.options.map((option) => {
            const checked = value === option.id;
            return (
              <label
                key={option.id}
                className={cn(
                  "flex min-h-14 cursor-pointer items-center gap-3 rounded-2xl border px-4 py-3 text-base font-semibold text-ink transition-colors",
                  "has-focus-visible:ring-4 has-focus-visible:ring-brand/20",
                  checked ? "border-brand bg-brand-soft" : "border-line-strong/70 hover:bg-subtle",
                )}
              >
                <input
                  type="radio"
                  name={`question-${question.id}`}
                  value={option.id}
                  checked={checked}
                  onChange={() => onChoose(option.id)}
                  className="size-5 shrink-0 appearance-none rounded-full border-2 border-line-strong bg-surface transition-[border-width,border-color] duration-150 checked:border-[6px] checked:border-brand"
                />
                <span className="min-w-0">{option.label}</span>
              </label>
            );
          })}
        </div>
      </div>
    </fieldset>
  );
}

function MemoryInstructions({ question, index, total, headingRef }: QuestionStepProps) {
  const seconds = question.memory?.seconds ?? 0;
  return (
    <div>
      <StepTitle eyebrow={`${RUBRIC_LABEL[question.rubricId]} · Mémoire`} index={index} total={total} headingRef={headingRef}>
        Exercice de mémoire
      </StepTitle>
      <p className="mt-2 text-base text-ink-muted">
        {question.help ?? `Une liste va s'afficher pendant ${seconds} secondes, puis disparaître.`}
      </p>
      <ul className="mt-5 space-y-2.5 rounded-2xl bg-subtle/70 p-4 text-sm text-ink">
        <li className="flex items-start gap-2.5">
          <Eye className="mt-0.5 size-4 shrink-0 text-brand" aria-hidden />
          La liste s&apos;affiche une seule fois, pendant {seconds} secondes.
        </li>
        <li className="flex items-start gap-2.5">
          <Timer className="mt-0.5 size-4 shrink-0 text-brand" aria-hidden />
          Un compte à rebours indique le temps restant.
        </li>
        <li className="flex items-start gap-2.5">
          <ListChecks className="mt-0.5 size-4 shrink-0 text-brand" aria-hidden />
          La question apparaît ensuite : vous ne pourrez plus revoir la liste.
        </li>
      </ul>
      <p className="mt-4 text-sm font-semibold text-ink">Appuyez sur « Je suis prêt(e) » quand vous êtes prêt(e) à mémoriser.</p>
    </div>
  );
}

function MemoryList({ question, index, total, remainingSeconds, headingRef }: QuestionStepProps) {
  const seconds = question.memory?.seconds ?? 0;
  const items = question.memory?.items ?? [];
  const left = seconds > 0 ? Math.min(100, Math.max(0, (remainingSeconds / seconds) * 100)) : 0;
  return (
    <div>
      <StepTitle eyebrow="Mémorisez" index={index} total={total} headingRef={headingRef}>
        Mémorisez cette liste
      </StepTitle>
      <p className="sr-only">
        La liste s&apos;affiche {seconds} secondes, puis la question apparaît. Vous ne pourrez plus la revoir.
      </p>
      <div className="mt-4 flex items-center gap-4 rounded-2xl bg-brand-soft px-4 py-3">
        <p role="timer" className="shrink-0 text-ink">
          <span className="text-3xl font-extrabold tracking-tight tabular-nums">{remainingSeconds}</span>
          <span className="text-base font-bold"> s</span>
          <span className="sr-only"> restantes</span>
        </p>
        <div aria-hidden className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-surface">
          <div className="h-full rounded-full bg-brand transition-[width] duration-300 ease-linear" style={{ width: `${left}%` }} />
        </div>
      </div>
      <ol className="mt-5 grid gap-2.5 sm:grid-cols-2">
        {items.map((item, i) => (
          <li
            key={`${i}-${item}`}
            className="flex min-h-14 items-center gap-3 rounded-2xl border border-line-strong/70 px-4 py-3 text-lg font-bold text-ink"
          >
            <span
              aria-hidden
              className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-brand-soft text-sm font-bold text-brand tabular-nums"
            >
              {i + 1}
            </span>
            {item}
          </li>
        ))}
      </ol>
    </div>
  );
}
