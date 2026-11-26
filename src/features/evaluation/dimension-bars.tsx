import { cn } from "@/lib/cn";
import { formatPercent } from "@/lib/format";

type Score = { id: string; label: string; points: number; maxPoints: number; percent: number };

/**
 * Scores as labelled bars (« Synthèse des aptitudes »): the label, the % written out and the
 * points for screen readers; the bar only illustrates the value. `showPoints` also writes
 * "11 / 21". Pure: safe on client and server, and printable.
 */
export function DimensionBars({ scores, showPoints = false, className }: { scores: Score[]; showPoints?: boolean; className?: string }) {
  return (
    <ul className={cn("space-y-4", className)}>
      {scores.map((score) => (
        <li key={score.id} className="break-inside-avoid">
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="min-w-0 font-semibold text-ink">{score.label}</span>
            <span className="shrink-0 font-bold text-brand tabular-nums">
              {showPoints && (
                <span className="font-semibold text-ink-muted">
                  {score.points} / {score.maxPoints}
                  <span aria-hidden> · </span>
                </span>
              )}
              {formatPercent(score.percent)}
              {!showPoints && (
                <span className="sr-only">
                  {" "}
                  ({score.points} points sur {score.maxPoints})
                </span>
              )}
            </span>
          </div>
          <div aria-hidden className="mt-1.5 h-2 overflow-hidden rounded-full bg-subtle print:border print:border-line">
            <div
              className="h-full rounded-full bg-brand [print-color-adjust:exact]"
              style={{ width: `${Math.min(100, Math.max(0, score.percent))}%` }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}
