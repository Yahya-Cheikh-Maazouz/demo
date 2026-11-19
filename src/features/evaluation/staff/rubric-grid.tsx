import { Hourglass } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { formatPercent } from "@/lib/format";
import type { EvaluationRubric, StaffEvaluation } from "@/lib/types";
import { scoreRatio, SOURCE_LABEL } from "./meta";

export type RubricGridRow = {
  id: EvaluationRubric["id"];
  label: string;
  description: string;
  source: EvaluationRubric["source"];
  /** Null: practical rubric not scored yet (before « Valider et signer »). */
  score: { score: number; max: number } | null;
  /** Max of a practical rubric not scored yet. */
  max: number;
  comment?: string;
};

/**
 * Rows of the regulatory grid for one evaluation, in the template's order: the questionnaire
 * rubrics of the student's path (with the AAC / CS block when part of it), and the two practical
 * rubrics, scored at validation.
 */
export function rubricGridRows(evaluation: StaffEvaluation): RubricGridRow[] {
  const { template, result, validation, practicalMax } = evaluation;
  return template.rubrics.flatMap((rubric): RubricGridRow[] => {
    const base = { id: rubric.id, label: rubric.label, description: rubric.description, source: rubric.source };
    if (rubric.id === "habiletes" || rubric.id === "emotivite") {
      const scored = validation?.practicalScores.find((s) => s.rubricId === rubric.id);
      return [
        {
          ...base,
          score: scored ? { score: scored.score, max: scored.max } : null,
          max: scored?.max ?? practicalMax[rubric.id],
          ...(scored?.comment ? { comment: scored.comment } : {}),
        },
      ];
    }
    const scored = result?.rubricScores.find((s) => s.rubricId === rubric.id);
    if (!scored) return [];
    return [{ ...base, score: { score: scored.score, max: scored.max }, max: scored.max, ...(scored.comment ? { comment: scored.comment } : {}) }];
  });
}

/**
 * The grid as labelled rows: rubric, source, score written as text ("6 / 8 · 75 %") and a bar that
 * only illustrates it. Pure: safe on client and server.
 */
export function RubricGrid({ rows }: { rows: RubricGridRow[] }) {
  return (
    <ul className="divide-y divide-line">
      {rows.map((row) => {
        const percent = row.score ? scoreRatio(row.score.score, row.score.max) : 0;
        return (
          <li key={row.id} className="py-3 first:pt-0 last:pb-0">
            <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-ink">{row.label}</p>
                <p className="text-xs text-ink-subtle">
                  {SOURCE_LABEL[row.source]}
                  {row.id === "accompagnement" && " · hors calcul des heures"}
                </p>
              </div>
              {row.score ? (
                <p className="shrink-0 text-sm font-bold text-ink tabular-nums">
                  {row.score.score} / {row.score.max}
                  <span className="sr-only"> points</span>
                  <span className="font-semibold text-ink-muted"> · {formatPercent(percent)}</span>
                </p>
              ) : (
                <Badge tone="neutral" icon={Hourglass}>
                  À noter à la validation (sur {row.max})
                </Badge>
              )}
            </div>
            <div aria-hidden className="mt-2 h-2 overflow-hidden rounded-full bg-subtle">
              {row.score && <div className="h-full rounded-full bg-brand" style={{ width: `${percent}%` }} />}
            </div>
            {row.comment && <p className="mt-1.5 text-sm text-ink-muted">{row.comment}</p>}
          </li>
        );
      })}
    </ul>
  );
}
