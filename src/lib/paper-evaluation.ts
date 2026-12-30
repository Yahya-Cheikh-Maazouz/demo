// « Reporter un compte rendu papier »: the starting evaluation done on paper, copied once into the
// student's file. Pure: the same checks in the browser and on the server.

import { parseQuantity } from "@/lib/billing-amounts";
import { EVALUATION_SUPPORT_LABELS, EVALUATION_SUPPORTS } from "@/lib/contract-rules";
import { formatDateShort } from "@/lib/format";
import { isDay } from "@/lib/quote-rules";
import type { EvaluationSupport } from "@/lib/types";

export const EVALUATOR_ROLES = ["moniteur", "gerant"] as const;
export type EvaluatorRole = (typeof EVALUATOR_ROLES)[number];
export const EVALUATOR_ROLE_LABELS: Record<EvaluatorRole, string> = { moniteur: "Moniteur", gerant: "Gérant" };

export type PaperEvaluation = {
  /** Day of the evaluation, "YYYY-MM-DD". */
  date: string;
  hours: number;
  evaluator: string;
  role: EvaluatorRole;
  support: EvaluationSupport;
  /** Who copied it into the file, and when. */
  by: string;
  at: string;
};

/** As typed in the form. */
export type PaperEvaluationInput = Record<"date" | "hours" | "evaluator" | "role" | "support", string> & { confirmed: boolean };
export type PaperEvaluationErrors = Partial<Record<keyof PaperEvaluationInput, string>>;

export function checkPaperEvaluation(input: PaperEvaluationInput, today: string): { value: Omit<PaperEvaluation, "by" | "at">; errors: PaperEvaluationErrors } {
  const errors: PaperEvaluationErrors = {};
  const hours = parseQuantity(input.hours) ?? 0;
  const evaluator = input.evaluator.trim().replace(/\s+/g, " ").slice(0, 120);
  const role = EVALUATOR_ROLES.find((r) => r === input.role);
  const support = EVALUATION_SUPPORTS.find((s) => s === input.support);
  if (!isDay(input.date)) errors.date = "Indiquez la date de l’évaluation.";
  else if (input.date > today) errors.date = "La date de l’évaluation ne peut pas être dans le futur.";
  if (hours <= 0) errors.hours = "Indiquez le nombre d’heures estimé, supérieur à 0.";
  else if (hours > 200) errors.hours = "Vérifiez le volume : 200 h au maximum.";
  if (!role) errors.role = "Choisissez la fonction de l’évaluateur.";
  if (evaluator.length < 2) errors.evaluator = "Indiquez le nom de l’évaluateur.";
  if (!support) errors.support = "Choisissez le moyen utilisé.";
  if (!input.confirmed) errors.confirmed = "Confirmez que vous avez le compte rendu papier.";
  return { value: { date: input.date, hours, evaluator, role: role ?? "moniteur", support: support ?? "voiture" }, errors };
}

/** « 26/12/2026 · Claire Dupont (Gérant) · Tablette ». */
export const paperEvaluationLine = (e: Omit<PaperEvaluation, "by" | "at">) =>
  `${formatDateShort(e.date)} · ${e.evaluator} (${EVALUATOR_ROLE_LABELS[e.role]}) · ${EVALUATION_SUPPORT_LABELS[e.support]}`;
