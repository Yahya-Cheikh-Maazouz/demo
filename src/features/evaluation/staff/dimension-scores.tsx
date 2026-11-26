import { formatPercent } from "@/lib/format";
import type { EvaluationResult } from "@/lib/types";
import { DimensionBars } from "../dimension-bars";

/**
 * « Synthèse des aptitudes », staff side: the global profile (x / 84, %) and the 4 dimensions
 * with their points (« Expérience · 11 / 21 · 52 % »), drawn by the same bars as the student's
 * result. Every number comes from the API. Pure: safe on client and server.
 */
export function DimensionScores({ result, headingId }: { result: EvaluationResult; headingId: string }) {
  return (
    <section aria-labelledby={headingId} className="rounded-2xl border border-line p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="eyebrow">Synthèse des aptitudes</p>
          <h3 id={headingId} className="mt-1 text-lg font-extrabold tracking-[-0.01em] text-ink">
            Profil global · {formatPercent(result.percent)}
          </h3>
        </div>
        <p className="shrink-0 rounded-lg bg-brand-soft px-2.5 py-1 text-sm font-bold text-brand tabular-nums">
          {result.points} / {result.maxPoints}
          <span className="sr-only"> points</span>
        </p>
      </div>
      <DimensionBars scores={result.dimensions} showPoints className="mt-4" />
    </section>
  );
}
