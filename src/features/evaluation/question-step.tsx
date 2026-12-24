import { ArrowLeft, ArrowRight, Check, CircleAlert } from "lucide-react";
import type { Ref } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import type { EvaluationCriterion, EvaluationLevel, EvaluationLevelId, EvaluationStep } from "@/lib/types";
import { isStepComplete } from "./draft-store";
import { answersSavedLabel, criterionNumber, remainingLabel } from "./meta";

export const STEP_TITLE_ID = "evaluation-etape-titre";

/** Id of a level's radio: the runner focuses the first one of a criterion left unanswered. */
export const levelInputId = (criterionId: string, levelId: string) => `evaluation-${criterionId}-${levelId}`;

/** French typography: a no-break space before « ? », « ! », « : » and « ; », so a phone never wraps them alone on a line. */
const keepPunctuationAttached = (text: string) => text.replace(/ ([?!:;])/g, " $1");

type StepScreenProps = {
  steps: EvaluationStep[];
  /** Index of the step on screen. */
  index: number;
  /** Furthest step reached: the stepper reopens any step up to it. */
  reached: number;
  levels: EvaluationLevel[];
  answers: Record<string, EvaluationLevelId>;
  /** Criteria flagged as unanswered (« Étape suivante » pressed too early, or refused by the API). */
  flagged: ReadonlySet<string>;
  /** Error of the last submit that is not about a missing answer (network, read-only school…). */
  error: string | null;
  /** The API's refusal for missing answers, which names them across the steps. */
  notice: string | null;
  errorRef: Ref<HTMLDivElement>;
  /** Focused on every new step. */
  headingRef: Ref<HTMLHeadingElement>;
  onChoose: (criterionId: string, levelId: EvaluationLevelId) => void;
  onGoTo: (index: number) => void;
  onNext: () => void;
};

/**
 * One step of the questionnaire (client's prototype, screen 2): the step title and progress ring,
 * the stepper, the step's numbered criteria (one radio group of the 4 levels each), then
 * « Précédent » · « x réponses sur N enregistrées » · « Étape suivante » (« Calculer mon estimation »
 * on the last step). Rendered by EvaluationRunner (client).
 */
export function QuestionStep(props: StepScreenProps) {
  const { steps, index, levels, answers, flagged, error, notice, errorRef, headingRef, onChoose, onGoTo, onNext } = props;
  const step = steps[index];
  const total = steps.reduce((sum, s) => sum + s.criteria.length, 0);
  const answered = steps.reduce((sum, s) => sum + s.criteria.filter((c) => Object.hasOwn(answers, c.id)).length, 0);
  const percent = total > 0 ? Math.round((answered / total) * 100) : 0;
  const isLast = index === steps.length - 1;
  const missing = step.criteria.filter((c) => flagged.has(c.id) && !Object.hasOwn(answers, c.id)).length;

  return (
    <section aria-labelledby={STEP_TITLE_ID} className="overflow-hidden rounded-3xl border border-line/80 bg-surface shadow-card">
      <div className="flex items-start justify-between gap-4 px-5 pt-6 pb-5 sm:px-8 sm:pt-8">
        <div className="min-w-0">
          <p className="eyebrow">Évaluation de départ</p>
          <h1
            id={STEP_TITLE_ID}
            ref={headingRef}
            tabIndex={-1}
            className="mt-2 scroll-mt-24 text-2xl leading-tight font-extrabold tracking-[-0.03em] text-ink outline-none sm:text-[2rem]"
          >
            {step.stepTitle}
          </h1>
          <p className="mt-2 text-sm text-ink-muted">
            Étape {index + 1} sur {steps.length} · choisissez la réponse qui vous correspond aujourd&apos;hui.
          </p>
          {!step.scored && (
            <p className="mt-1 text-sm text-ink-muted">
              Ce volet prépare votre conduite accompagnée ou supervisée : il n&apos;entre pas dans le calcul de vos heures.
            </p>
          )}
        </div>
        <ProgressRing percent={percent} />
      </div>

      <Stepper {...props} />

      <ol aria-label={`Questions de l'étape ${index + 1}`} className="divide-y divide-line">
        {step.criteria.map((criterion) => (
          <CriterionItem
            key={criterion.id}
            criterion={criterion}
            levels={levels}
            value={Object.hasOwn(answers, criterion.id) ? answers[criterion.id] : undefined}
            missing={flagged.has(criterion.id) && !Object.hasOwn(answers, criterion.id)}
            onChoose={onChoose}
          />
        ))}
      </ol>

      <div className="border-t border-line bg-subtle/50 px-5 py-4 sm:px-8">
        {error && (
          <div ref={errorRef} tabIndex={-1} className="mb-3 rounded-2xl outline-none">
            <Alert tone="danger" role="alert" title={error} />
          </div>
        )}
        {notice && <Alert tone="warning" title={notice} className="mb-3" />}
        {/* Always in the page (empty, without height), so that the message is announced when it appears. */}
        <div role="status" className="flex justify-center">
          {missing > 0 && (
            <p className="mb-3 inline-flex items-center gap-2 rounded-xl bg-ink px-3.5 py-2 text-sm font-semibold text-surface shadow-raised">
              <CircleAlert className="size-4 shrink-0" aria-hidden />
              {remainingLabel(missing)}
            </p>
          )}
        </div>
        <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center sm:justify-between sm:gap-4">
          <Button
            variant="secondary"
            onClick={() => onGoTo(index - 1)}
            disabled={index === 0}
            icon={<ArrowLeft className="size-4" aria-hidden />}
            className="sm:min-w-32"
          >
            Précédent
          </Button>
          <p className="order-first col-span-2 text-center text-sm text-ink-muted tabular-nums sm:order-none">
            {answersSavedLabel(answered, total)}
          </p>
          <Button onClick={onNext} className="sm:min-w-44">
            {isLast ? "Calculer mon estimation" : "Étape suivante"}
            <ArrowRight className="size-4" aria-hidden />
          </Button>
        </div>
      </div>
    </section>
  );
}

/** Share of the path answered, as a ring (« 25 % complété »); the value is also given as text. */
function ProgressRing({ percent }: { percent: number }) {
  const radius = 25;
  const circumference = 2 * Math.PI * radius;
  return (
    <div
      role="progressbar"
      aria-label="Réponses enregistrées"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent}
      aria-valuetext={`${percent} % complété`}
      className="relative size-17 shrink-0 sm:size-20"
    >
      <svg viewBox="0 0 64 64" className="size-full -rotate-90" aria-hidden>
        <circle cx="32" cy="32" r={radius} fill="none" strokeWidth="9" className="stroke-brand-soft" />
        <circle
          cx="32"
          cy="32"
          r={radius}
          fill="none"
          strokeWidth="9"
          strokeLinecap={percent > 0 && percent < 100 ? "round" : "butt"}
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - percent / 100)}
          className="stroke-brand transition-[stroke-dashoffset] duration-500 ease-out"
        />
      </svg>
      <span aria-hidden className="absolute inset-0 flex flex-col items-center justify-center leading-none">
        <span className="text-base font-extrabold text-ink tabular-nums sm:text-lg">
          {percent}
          <span className="text-[0.625rem] font-bold">%</span>
        </span>
        <span className="mt-0.5 text-[0.5625rem] font-semibold text-ink-subtle">complété</span>
      </span>
    </div>
  );
}

/**
 * The steps of the path: done ones checked, the current one highlighted; any step already
 * reached reopens with a click. Labels are shown from `md` with 4 steps. With 5 steps (AAC / CS),
 * the current step's label from `lg` and every label from `xl`: a 1024 px laptop has no room for
 * the five of them. Below, only the numbered circles, the labels staying readable by screen readers.
 */
function Stepper({ steps, index, reached, answers, onGoTo }: StepScreenProps) {
  const labelClassOf = (current: boolean) =>
    steps.length <= 4 ? "sr-only md:not-sr-only" : current ? "sr-only lg:not-sr-only" : "sr-only xl:not-sr-only";
  return (
    <nav aria-label="Étapes de l'évaluation" className="border-y border-line bg-subtle/60 px-3 py-1.5 sm:px-6">
      <ol className="flex items-center">
        {steps.map((step, i) => {
          const current = i === index;
          const done = !current && isStepComplete(step, answers);
          const reachable = !current && i <= reached;
          const content = (
            <>
              <span
                aria-hidden
                className={cn(
                  "flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-bold tabular-nums",
                  current || done ? "bg-brand text-on-brand" : "border border-line-strong bg-surface text-ink-subtle",
                  current && "ring-4 ring-brand/20",
                )}
              >
                {done ? <Check className="size-4" strokeWidth={3} /> : i + 1}
              </span>
              <span className="sr-only">Étape {i + 1} : </span>
              {/* Outer span: hidden below the breakpoint; inner span: ellipsis when the row is short. */}
              <span className={cn("min-w-0 text-sm font-bold", labelClassOf(current), current || done ? "text-ink" : "text-ink-subtle")}>
                <span className="block truncate">{step.label}</span>
              </span>
              {(current || done) && <span className="sr-only">{current ? " (en cours)" : " (terminée)"}</span>}
            </>
          );
          return (
            <li
              key={step.id}
              // Between lg and xl, the current step of 5 sizes to its label first (the others only show their number).
              className={cn("flex min-w-0 items-center", i < steps.length - 1 && "flex-1", current && steps.length > 4 && "lg:max-xl:flex-auto")}
            >
              {reachable ? (
                <button
                  type="button"
                  onClick={() => onGoTo(i)}
                  className="flex min-h-(--button-height) min-w-0 items-center gap-2 rounded-xl px-2 transition-colors hover:bg-brand-soft"
                >
                  {content}
                </button>
              ) : (
                <span aria-current={current ? "step" : undefined} className="flex min-h-11 min-w-0 items-center gap-2 px-2">
                  {content}
                </span>
              )}
              {i < steps.length - 1 && (
                <span aria-hidden className={cn("mx-1 h-0.5 min-w-3 flex-1 rounded-full", i < reached ? "bg-brand/40" : "bg-line-strong/70")} />
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

type CriterionItemProps = {
  criterion: EvaluationCriterion;
  levels: EvaluationLevel[];
  value: EvaluationLevelId | undefined;
  missing: boolean;
  onChoose: (criterionId: string, levelId: EvaluationLevelId) => void;
};

/**
 * A numbered criterion and its 4 levels: native radios (arrow keys move between them) drawn as
 * buttons. Phones and tablets: the number and the question, then the levels. From `xl`, the
 * prototype's row: the number above the levels on the left, the question in a wide column on the
 * right (the DOM keeps the question before the levels, for screen readers).
 */
function CriterionItem({ criterion, levels, value, missing, onChoose }: CriterionItemProps) {
  const questionId = `evaluation-question-${criterion.id}`;
  const errorId = `evaluation-question-${criterion.id}-erreur`;
  return (
    <li
      className={cn(
        "px-5 py-5 sm:px-8 xl:grid xl:grid-cols-[auto_minmax(0,1fr)] xl:items-start xl:gap-x-12",
        missing && "bg-danger-soft/50",
      )}
    >
      <div className="flex items-start gap-3 xl:contents">
        <span
          aria-hidden
          className={cn(
            "flex h-7 min-w-9 shrink-0 items-center justify-center rounded-lg px-1.5 text-xs font-bold tabular-nums xl:col-start-1 xl:row-start-1 xl:justify-self-start",
            missing ? "bg-danger-soft text-danger ring-1 ring-danger/30" : "bg-brand-soft text-brand",
          )}
        >
          {criterionNumber(criterion.number)}
        </span>
        <p id={questionId} className="min-w-0 pt-0.5 font-semibold text-ink xl:col-start-2 xl:row-span-3 xl:row-start-1">
          <span className="sr-only">Question {criterion.number} : </span>
          {keepPunctuationAttached(criterion.label)}
        </p>
      </div>
      <div
        role="radiogroup"
        aria-labelledby={questionId}
        aria-describedby={missing ? errorId : undefined}
        aria-invalid={missing || undefined}
        className="mt-3 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap xl:col-start-1 xl:row-start-2 xl:flex-nowrap"
      >
        {levels.map((level) => {
          const checked = value === level.id;
          return (
            <label
              key={level.id}
              className={cn(
                "relative flex min-h-(--button-height) cursor-pointer items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-center text-sm leading-tight font-semibold transition-colors duration-150 sm:w-34",
                "has-focus-visible:ring-4 has-focus-visible:ring-brand/25",
                checked
                  ? "border-brand bg-brand-soft text-brand ring-1 ring-brand"
                  : "border-line-strong/80 bg-surface text-ink-muted hover:border-brand/50 hover:bg-subtle hover:text-ink",
              )}
            >
              <input
                type="radio"
                id={levelInputId(criterion.id, level.id)}
                name={`evaluation-${criterion.id}`}
                value={level.id}
                checked={checked}
                onChange={() => onChoose(criterion.id, level.id)}
                className="sr-only"
              />
              {/* In a corner badge, so that choosing a level never reflows its label (and the row). */}
              {checked && (
                <span
                  aria-hidden
                  className="absolute -top-1.5 -right-1.5 flex size-5 items-center justify-center rounded-full bg-brand text-on-brand shadow-card"
                >
                  <Check className="size-3" strokeWidth={3.5} />
                </span>
              )}
              {level.label}
            </label>
          );
        })}
      </div>
      {missing && (
        <p id={errorId} className="mt-2 flex items-center gap-1.5 text-sm font-semibold text-danger xl:col-start-1 xl:row-start-3">
          <CircleAlert className="size-4 shrink-0" aria-hidden />
          Choisissez une réponse.
        </p>
      )}
    </li>
  );
}
