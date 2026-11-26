// « Préparer le devis » (brief D8): what the quote form starts from when it is opened from a
// student's signed starting evaluation (?type=devis&eleve=<id>&depuis=evaluation). Server only:
// it reads the API. The form itself (features/administratif/devis/document-form.tsx) owns the type.

import type { EvaluationPrefill } from "@/features/administratif/devis/document-form";
import { getEvaluationQuoteSuggestion, getStudentEvaluation } from "@/lib/api/evaluation";
import { formatDate, formatDateShort, formatHours } from "@/lib/format";
import type { EvaluationQuoteSuggestion, StaffEvaluation } from "@/lib/types";
import { rangeLabel } from "../meta";

/**
 * The evaluation prefill of a student's quote: the suggested catalogue formula (licence + gearbox
 * + package hours), the title « Formation au permis B — forfait 35 h (évaluation de départ du …) »
 * and the text of the info alert. Undefined when the student has not signed the sheet (or does
 * not exist): the form then only preselects the student. The caller checks "administratif.gerer"
 * (the suggestion) and "eleves.voir" (the evaluation) first: both reads throw without them.
 */
export async function evaluationQuotePrefill(studentId: string): Promise<EvaluationPrefill | undefined> {
  const [evaluation, suggestion] = await Promise.all([getStudentEvaluation(studentId), getEvaluationQuoteSuggestion(studentId)]);
  return buildPrefill(evaluation, suggestion);
}

const GEARBOX: Record<StaffEvaluation["templateId"], EvaluationPrefill["gearbox"]> = {
  permis_b: "manuelle",
  permis_bea: "automatique",
  moto_a1_a2: null,
  remorque_poids_lourds: null,
};

function buildPrefill(evaluation: StaffEvaluation | null, suggestion: EvaluationQuoteSuggestion | null): EvaluationPrefill | undefined {
  if (!evaluation) return undefined;
  const { result, studentSignature: signature, validation, student } = evaluation;
  if (!result || !signature) return undefined;

  const hours = suggestion?.packageHours ?? validation?.finalHours ?? result.packageHours;
  const estimate = `volume prévisionnel ${rangeLabel(result.range)}, forfait ${formatHours(result.packageHours)} pré-sélectionné`;
  const practical = validation
    ? `, ${formatHours(validation.finalHours)} retenues au bilan pratique du ${formatDate(validation.validatedAt)}`
    : " (bilan pratique à venir)";
  const formula = suggestion
    ? suggestion.exact
      ? `La formule « ${suggestion.formulaName} » du catalogue est pré-sélectionnée : vous pouvez en choisir une autre.`
      : `Aucune formule du catalogue ne correspond exactement (permis, formation, boîte et ${formatHours(hours)}) : la plus proche, « ${suggestion.formulaName} », est pré-sélectionnée. Vous pouvez en choisir une autre.`
    : `Le catalogue n'a aucune formule avec des leçons de conduite : une ligne de ${formatHours(hours)} de conduite est préremplie au tarif horaire.`;

  return {
    licence: evaluation.template.categories.join(" / "),
    evaluatedOn: formatDateShort(result.submittedAt),
    // The API titles a minor's quote after the formula and the student (the payer may be the guardian).
    titleSuffix: suggestion && suggestion.title !== suggestion.formulaName ? ` — ${student.firstName} ${student.lastName}` : "",
    hours,
    summary: `${signature.name} a signé sa fiche d'évaluation le ${formatDate(signature.signedAt)} : ${estimate}${practical}. ${formula}`,
    formula: suggestion ? { id: suggestion.formulaId, hours: suggestion.formulaHours, exact: suggestion.exact } : null,
    matchingFormulaIds: suggestion?.matchingFormulaIds ?? [],
    legalMinimumFormulaIds: suggestion?.legalMinimumFormulaIds ?? [],
    gearbox: GEARBOX[evaluation.templateId],
  };
}
