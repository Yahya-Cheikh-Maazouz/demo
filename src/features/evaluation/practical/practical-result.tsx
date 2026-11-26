// « Résultat du bilan pratique », computed live (M13): total out of 50 and, once the 5 criteria are
// scored, « 29 heures préconisées » with the rule of the gearbox. Announced politely as the scores
// change. Server-safe (no hooks).

import { Gauge } from "lucide-react";
import { cn } from "@/lib/cn";
import { formatHours } from "@/lib/format";
import type { TrainingGearbox } from "@/lib/types";
import { GEARBOX_WORDS, preconisationRule, type PracticalSummary } from "./practical-model";

type PracticalResultProps = {
  summary: PracticalSummary;
  criteriaCount: number;
  /** Null: no preconised-hours rule for this licence (moto, BE / C / D). */
  gearbox: TrainingGearbox | null;
  /** Estimated range of the signed sheet, for a licence without the rule. */
  rangeText?: string;
  className?: string;
};

export function PracticalResult({ summary, criteriaCount, gearbox, rangeText, className }: PracticalResultProps) {
  const { total, max, scoredCount, complete, preconised } = summary;
  return (
    <section aria-live="polite" aria-atomic="true" className={cn("rounded-3xl bg-sidebar p-5 text-white", className)}>
      <p className="flex items-center gap-2 text-[0.6875rem] font-bold tracking-[0.14em] text-brand-bright uppercase">
        <Gauge className="size-4 shrink-0" aria-hidden />
        Résultat du bilan pratique
      </p>
      {gearbox ? (
        preconised !== null ? (
          <p className="mt-2 text-3xl leading-tight font-extrabold tracking-[-0.03em] tabular-nums">{formatHours(preconised)} préconisées</p>
        ) : (
          <p className="mt-2 text-lg font-bold">Notez les {criteriaCount} critères pour obtenir le volume préconisé.</p>
        )
      ) : (
        <p className="mt-2 text-lg font-bold">Pas de volume préconisé pour ce permis.</p>
      )}
      <p className="mt-2 text-sm text-white/80 tabular-nums">
        Score total : <span className="font-bold text-white">{total} / {max} points</span>
        {gearbox ? ` (${GEARBOX_WORDS[gearbox]})` : ""}
        {!complete && ` · ${scoredCount} ${scoredCount > 1 ? "critères notés" : "critère noté"} sur ${criteriaCount}`}
      </p>
      <p className="mt-1 text-sm text-white/70">
        {gearbox ? preconisationRule(gearbox) : `Fixez le volume à partir de la fourchette estimée${rangeText ? ` (${rangeText})` : ""}.`}
      </p>
    </section>
  );
}
