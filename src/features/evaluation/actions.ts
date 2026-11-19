"use server";

import { refresh } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { submitStartingEvaluation } from "@/lib/api/evaluation";
import { ANSWER_PREFIX, type EvaluationSubmitState } from "./action-state";

const NETWORK_ERROR =
  "Le serveur n'a pas répondu. Votre évaluation n'a pas été envoyée : vos réponses sont conservées, vérifiez votre connexion puis réessayez.";

/**
 * « Terminer mon évaluation »: irreversible, one attempt. The API checks that every question is
 * answered and locks the evaluation; the page is then refreshed and shows the read-only synthesis.
 */
export async function submitEvaluationAction(prev: EvaluationSubmitState, formData: FormData): Promise<EvaluationSubmitState> {
  const attempt = (prev.attempt ?? 0) + 1;
  const answers: Record<string, string> = {};
  for (const [name, value] of formData) {
    if (name.startsWith(ANSWER_PREFIX) && typeof value === "string") answers[name.slice(ANSWER_PREFIX.length)] = value;
  }

  let result: Awaited<ReturnType<typeof submitStartingEvaluation>>;
  try {
    result = await submitStartingEvaluation(answers);
  } catch (error) {
    unstable_rethrow(error);
    return { status: "error", message: NETWORK_ERROR, attempt };
  }

  if (!result.ok) {
    // Already completed (e.g. in another tab): show the locked synthesis.
    if (result.code === "deja_terminee") refresh();
    return { status: "error", code: result.code, message: result.error, fieldErrors: result.fieldErrors, attempt };
  }

  refresh();
  return { status: "success", attempt };
}
