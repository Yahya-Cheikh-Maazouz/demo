import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/cn";
import { formatPercent } from "@/lib/format";
import type { EvaluationAnswer, EvaluationLevel, EvaluationResult, EvaluationStep } from "@/lib/types";
import { criterionNumber } from "../meta";
import { criteriaLabel, pointsLabel } from "./meta";

type AnswersDetailProps = {
  /** The student's path (4 steps, then « Accompagnement » for AAC / CS). */
  steps: EvaluationStep[];
  answers: EvaluationAnswer[];
  /** The 4-level scale (for the « x / 3 » of each answer). */
  levels: EvaluationLevel[];
  result: EvaluationResult;
  /** Prefix of the headings' ids (unique in the page). */
  idPrefix: string;
};

/**
 * « Voir les réponses »: every criterion of the student's path with the level chosen, grouped by
 * step, with the step's score. A native disclosure, closed by default, so the card stays short.
 * Pure: safe on client and server.
 */
export function AnswersDetail({ steps, answers, levels, result, idPrefix }: AnswersDetailProps) {
  const byCriterion = new Map(answers.map((answer) => [answer.criterionId, answer]));
  const maxLevel = Math.max(0, ...levels.map((level) => level.points));
  const scored = steps.filter((step) => step.scored).reduce((sum, step) => sum + step.criteria.length, 0);
  const extra = answers.length - scored;

  return (
    <details className="group rounded-2xl border border-line">
      <summary className="flex min-h-(--button-height) cursor-pointer list-none items-center justify-between gap-3 rounded-2xl px-4 py-2 font-semibold text-ink hover:bg-subtle [&::-webkit-details-marker]:hidden">
        <span>
          Voir les réponses <span className="font-normal text-ink-muted">({answers.length})</span>
          <span className="block text-sm font-normal text-ink-muted">
            {criteriaLabel(Math.max(0, scored))} en {steps.filter((s) => s.scored).length} étapes
            {extra > 0 && `, plus ${criteriaLabel(extra)} sur le cadre de l'accompagnement (hors score)`}
          </span>
        </span>
        <ChevronDown className="size-5 shrink-0 text-ink-subtle transition-transform group-open:rotate-180" aria-hidden />
      </summary>
      <div className="divide-y divide-line border-t border-line">
        {steps.map((step, index) => {
          const headingId = `${idPrefix}-etape-${step.id}`;
          const score = step.scored ? result.dimensions.find((d) => d.id === step.id) : null;
          const accompaniment = !step.scored ? result.accompaniment : null;
          return (
            <section key={step.id} aria-labelledby={headingId} className="px-4 py-4">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                <h4 id={headingId} className="text-sm font-bold text-ink">
                  <span className="text-ink-subtle">Étape {index + 1} · </span>
                  {step.stepTitle}
                </h4>
                {score && (
                  <p className="text-sm text-ink-muted tabular-nums">
                    {score.points} / {score.maxPoints}
                    <span className="sr-only"> points</span> · <span className="font-bold text-ink">{formatPercent(score.percent)}</span>
                  </p>
                )}
                {accompaniment && (
                  <p className="text-sm text-ink-muted tabular-nums">
                    {accompaniment.points} / {accompaniment.maxPoints}
                    <span className="sr-only"> points</span> · <span className="font-bold text-ink">{formatPercent(accompaniment.percent)}</span>{" "}
                    · hors score
                  </p>
                )}
              </div>
              <ol className="mt-2 space-y-2.5">
                {step.criteria.map((criterion) => {
                  const answer = byCriterion.get(criterion.id);
                  return (
                    <li key={criterion.id} className="flex gap-3 text-sm">
                      <span className="w-6 shrink-0 pt-0.5 text-xs font-bold text-ink-subtle tabular-nums" aria-hidden>
                        {criterionNumber(criterion.number)}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-ink">
                          <span className="sr-only">Critère {criterion.number} : </span>
                          {criterion.label}
                        </p>
                        {answer ? (
                          <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                            <LevelMeter points={answer.points} max={maxLevel} />
                            <span className="font-semibold text-ink">{answer.levelLabel}</span>
                            <span className="text-ink-muted tabular-nums">
                              ({pointsLabel(answer.points)} sur {maxLevel})
                            </span>
                          </p>
                        ) : (
                          <p className="mt-1 text-ink-muted">Sans réponse</p>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ol>
            </section>
          );
        })}
      </div>
    </details>
  );
}

/** 3 small segments, as many filled as the points: it only illustrates the written level. */
function LevelMeter({ points, max }: { points: number; max: number }) {
  return (
    <span aria-hidden className="inline-flex gap-0.5">
      {Array.from({ length: max }, (_, i) => (
        <span key={i} className={cn("h-2 w-3 rounded-full", i < points ? "bg-brand" : "bg-line")} />
      ))}
    </span>
  );
}
