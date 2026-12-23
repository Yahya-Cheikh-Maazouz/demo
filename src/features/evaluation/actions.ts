"use server";

import { refresh } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { recordStartingEvaluationSheetEvent, saveStartingEvaluationDraft, signStartingEvaluation, submitStartingEvaluation } from "@/lib/api/evaluation";
import type { EvaluationDraft } from "@/lib/types";
import { ANSWER_PREFIX, type EvaluationSignState, type EvaluationSubmitState } from "./action-state";

const SUBMIT_NETWORK_ERROR =
  "Le serveur n'a pas répondu. Vos réponses n'ont pas été envoyées : elles sont conservées, vérifiez votre connexion puis réessayez.";
const SIGN_NETWORK_ERROR = "Le serveur n'a pas répondu. Votre fiche n'a pas été signée : vérifiez votre connexion puis réessayez.";

/** Saves the answers given so far; false when they could not be (the runner keeps them and tries again). */
export async function saveEvaluationDraftAction(draft: EvaluationDraft): Promise<boolean> {
  const result = await saveStartingEvaluationDraft(draft);
  // Submitted in another tab: show the locked result.
  if (!result.ok && result.code === "deja_terminee") refresh();
  return result.ok;
}

/**
 * « Calculer mon estimation »: irreversible, one attempt. The API checks that every criterion is
 * answered, locks the answers and computes the result; the page is then refreshed and shows it.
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
    return { status: "error", message: SUBMIT_NETWORK_ERROR, attempt };
  }

  if (!result.ok) {
    // Already submitted (e.g. in another tab): show the locked result.
    if (result.code === "deja_terminee") refresh();
    return { status: "error", code: result.code, message: result.error, fieldErrors: result.fieldErrors, attempt };
  }

  refresh();
  return { status: "success", attempt };
}

/**
 * « Signer et valider » the evaluation sheet: the typed full name and the acknowledgement,
 * timestamped by the API. The contract is then unlocked and the sheet printable.
 */
export async function signEvaluationAction(prev: EvaluationSignState, formData: FormData): Promise<EvaluationSignState> {
  const attempt = (prev.attempt ?? 0) + 1;
  const fullNameValue = formData.get("fullName");
  const fullName = typeof fullNameValue === "string" ? fullNameValue : "";
  const acknowledged = formData.get("acknowledged") === "1";
  const values = { fullName, acknowledged };

  let result: Awaited<ReturnType<typeof signStartingEvaluation>>;
  try {
    result = await signStartingEvaluation({ fullName, acknowledged });
  } catch (error) {
    unstable_rethrow(error);
    return { status: "error", message: SIGN_NETWORK_ERROR, values, attempt };
  }

  if (!result.ok) {
    // Signed in another tab, or the evaluation changed (reset by the school): show the current state.
    if (result.code === "deja_signee" || result.code === "etat") refresh();
    return { status: "error", code: result.code, message: result.error, fieldErrors: result.fieldErrors, values, attempt };
  }

  refresh();
  return { status: "success", attempt };
}

/** The student opened their sheet: « Consultée » for the school. */
export async function recordSheetViewAction(): Promise<void> {
  try {
    await recordStartingEvaluationSheetEvent("vue");
  } catch (error) {
    // A lost trace must not break the sheet: it only feeds the school's follow-up.
    unstable_rethrow(error);
  }
}
