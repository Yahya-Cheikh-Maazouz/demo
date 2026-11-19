import { formatPercent } from "@/lib/format";
import type { RubricScore } from "@/lib/types";

const SOURCE_LABEL: Record<RubricScore["source"], string> = {
  questionnaire: "Questionnaire",
  pratique: "Mise en situation, notée par le moniteur",
};

/** Bar width of a score: a display ratio only, the scores themselves come from the API. */
const ratio = (score: RubricScore) => (score.max > 0 ? Math.round((score.score / score.max) * 100) : 0);

/**
 * Scores of the regulatory grid as labelled bars. The value is always written ("6 / 8 · 75 %"):
 * the bar only illustrates it. `showSource: false` when a heading already names the source.
 * Pure: safe on client and server.
 */
export function RubricScoreList({ scores, showSource = true }: { scores: RubricScore[]; showSource?: boolean }) {
  return (
    <ul className="space-y-4">
      {scores.map((score) => {
        const percent = ratio(score);
        return (
          <li key={score.rubricId}>
            <div className="flex items-baseline justify-between gap-3">
              <span className="min-w-0 font-semibold text-ink">{score.label}</span>
              <span className="shrink-0 text-sm font-bold text-ink tabular-nums">
                {score.score} / {score.max}
                <span className="sr-only"> points</span>
                <span className="font-semibold text-ink-muted"> · {formatPercent(percent)}</span>
              </span>
            </div>
            <div aria-hidden className="mt-1.5 h-2 overflow-hidden rounded-full bg-subtle print:border print:border-line">
              <div className="h-full rounded-full bg-brand [print-color-adjust:exact]" style={{ width: `${percent}%` }} />
            </div>
            {(showSource || score.rubricId === "accompagnement") && (
              <p className="mt-1 text-xs text-ink-subtle">
                {showSource && SOURCE_LABEL[score.source]}
                {showSource && score.rubricId === "accompagnement" && " · "}
                {score.rubricId === "accompagnement" && "Volet conduite accompagnée ou supervisée, hors calcul des heures"}
              </p>
            )}
            {score.comment && <p className="mt-1 text-sm text-ink-muted">{score.comment}</p>}
          </li>
        );
      })}
    </ul>
  );
}
