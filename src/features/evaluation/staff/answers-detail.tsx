import { ChevronDown, CircleCheck, CircleX, MessageSquareText } from "lucide-react";
import { RUBRIC_LABEL } from "@/features/evaluation/meta";
import { cn } from "@/lib/cn";
import type { EvaluationAnswer } from "@/lib/types";
import { KIND_LABEL, pointsLabel } from "./meta";

/** How each answer is marked: always an icon and a word, never only a color. */
function verdictOf(answer: EvaluationAnswer) {
  if (answer.isCorrect === null) return { icon: MessageSquareText, label: "Auto-évaluation", className: "text-ink-muted" };
  return answer.isCorrect
    ? { icon: CircleCheck, label: "Bonne réponse", className: "text-success" }
    : { icon: CircleX, label: "Réponse fausse", className: "text-danger" };
}

/**
 * « Voir les réponses »: every question of the student's path with the answer chosen, the correct
 * one and the points (staff only: the student never sees the key). A native disclosure, closed by
 * default, so the card stays short.
 */
export function AnswersDetail({ answers }: { answers: EvaluationAnswer[] }) {
  const graded = answers.filter((a) => a.isCorrect !== null);
  const correct = graded.filter((a) => a.isCorrect === true).length;
  return (
    <details className="group rounded-2xl border border-line">
      <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 rounded-2xl px-4 py-2 font-semibold text-ink hover:bg-subtle [&::-webkit-details-marker]:hidden">
        <span>
          Voir les réponses <span className="font-normal text-ink-muted">({answers.length})</span>
          <span className="block text-sm font-normal text-ink-muted">
            {correct} bonne{correct > 1 ? "s" : ""} réponse{correct > 1 ? "s" : ""} sur {graded.length} question
            {graded.length > 1 ? "s" : ""} à réponse unique, {answers.length - graded.length} auto-évaluation
            {answers.length - graded.length > 1 ? "s" : ""}
          </span>
        </span>
        <ChevronDown className="size-5 shrink-0 text-ink-subtle transition-transform group-open:rotate-180" aria-hidden />
      </summary>
      <ol className="divide-y divide-line border-t border-line">
        {answers.map((answer, index) => {
          const verdict = verdictOf(answer);
          return (
            <li key={answer.questionId} className="px-4 py-3">
              <p className="text-xs font-semibold text-ink-subtle">
                Question {index + 1} · {RUBRIC_LABEL[answer.rubricId]} · {KIND_LABEL[answer.kind]}
                {answer.block === "aac_cs" && " · Volet AAC / CS"}
              </p>
              <p className="mt-0.5 font-semibold text-ink">{answer.label}</p>
              <dl className="mt-2 space-y-1 text-sm">
                <div className="flex flex-wrap items-start gap-x-2">
                  <dt className="text-ink-muted">Réponse de l&apos;élève :</dt>
                  <dd className={cn("flex min-w-0 items-start gap-1.5 font-semibold", verdict.className)}>
                    <verdict.icon className="mt-0.5 size-4 shrink-0" aria-hidden />
                    <span className="text-ink">
                      {answer.chosenLabel} <span className={cn("font-normal", verdict.className)}>({verdict.label})</span>
                    </span>
                  </dd>
                </div>
                {answer.isCorrect === false && answer.correctLabel && (
                  <div className="flex flex-wrap gap-x-2">
                    <dt className="text-ink-muted">Réponse attendue :</dt>
                    <dd className="font-semibold text-ink">{answer.correctLabel}</dd>
                  </div>
                )}
                <div className="flex flex-wrap gap-x-2">
                  <dt className="text-ink-muted">Points :</dt>
                  <dd className="font-semibold text-ink tabular-nums">
                    {answer.points} / {pointsLabel(answer.maxPoints)}
                  </dd>
                </div>
              </dl>
            </li>
          );
        })}
      </ol>
    </details>
  );
}
