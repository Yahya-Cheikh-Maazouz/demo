// Live result of the practical part of the starting evaluation (M13): the 5 criteria out of 10
// give a total out of 50 and, for licences with the rule, the preconised hours (preconisedHours of
// src/lib/pedagogy.ts, the same function the API applies). Pure: safe on the client and the server.

import { formatHours } from "@/lib/format";
import { PRACTICAL_MAX, preconisedHours } from "@/lib/pedagogy";
import type { EvaluationPracticalId, TrainingGearbox } from "@/lib/types";

/** A criterion as the API sends it (InstructorEvaluation.validationForm.practical, StaffEvaluation.practical). */
export type PracticalCriterion = { id: EvaluationPracticalId; label: string; description: string; max: number };

/** Scores being entered: a whole number per criterion, missing while not chosen. */
export type PracticalScores = Partial<Record<EvaluationPracticalId, number>>;

export type PracticalSummary = {
  total: number;
  max: number;
  scoredCount: number;
  complete: boolean;
  /** Once the 5 criteria are scored, for a licence with the rule; null otherwise. */
  preconised: number | null;
};

const isScore = (value: unknown, max: number): value is number => typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= max;

export function practicalSummary(scores: PracticalScores, criteria: ReadonlyArray<PracticalCriterion>, gearbox: TrainingGearbox | null): PracticalSummary {
  const valid = criteria.filter((c) => isScore(scores[c.id], c.max));
  const total = valid.reduce((sum, c) => sum + (scores[c.id] as number), 0);
  const max = criteria.reduce((sum, c) => sum + c.max, 0) || PRACTICAL_MAX;
  const complete = criteria.length > 0 && valid.length === criteria.length;
  return { total, max, scoredCount: valid.length, complete, preconised: gearbox && complete ? preconisedHours(total, gearbox) : null };
}

export const GEARBOX_WORDS: Record<TrainingGearbox, string> = { manuelle: "boîte manuelle", automatique: "boîte automatique" };

/** « De 25 à 40 h selon le score » for the gearbox's rule. */
export function preconisationRule(gearbox: TrainingGearbox): string {
  return `Règle de l'auto-école, ${GEARBOX_WORDS[gearbox]} : de ${preconisedHours(PRACTICAL_MAX, gearbox)} à ${formatHours(preconisedHours(0, gearbox))} selon le score.`;
}

/** Keeps only valid whole scores (a draft read back from the device may be anything). */
export function cleanScores(value: unknown, criteria: ReadonlyArray<PracticalCriterion>): PracticalScores {
  if (typeof value !== "object" || value === null) return {};
  const source = value as Record<string, unknown>;
  const out: PracticalScores = {};
  for (const c of criteria) if (isScore(source[c.id], c.max)) out[c.id] = source[c.id] as number;
  return out;
}
