"use server";

import { refresh } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { resetStudentEvaluation, validateStudentEvaluation } from "@/lib/api/evaluation";
import type { StaffEvaluationActionState } from "./action-state";

const ID = /^[\w:.-]{1,160}$/;
const NETWORK_ERROR = "Le serveur n'a pas répondu. Rien n'a été enregistré : vérifiez votre connexion puis réessayez.";

function read(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value.trim() : "";
}

/** A whole number as typed; anything else becomes NaN, which the API refuses with its own message. */
function readInteger(formData: FormData, name: string): number {
  const raw = read(formData, name);
  return /^\d{1,3}$/.test(raw) ? Number(raw) : Number.NaN;
}

/**
 * « Valider et signer »: the two practical rubrics, the retained hours and the comment. The API
 * checks the bounds (scores 0 to their max, hours from the legal minimum to 80 h, comment required
 * when the hours differ from the estimate) and signs with the caller's name.
 */
export async function validateEvaluationAction(
  prev: StaffEvaluationActionState,
  formData: FormData,
): Promise<StaffEvaluationActionState> {
  const attempt = (prev.attempt ?? 0) + 1;
  const studentId = read(formData, "studentId");
  if (!ID.test(studentId)) return { status: "error", code: "introuvable", message: "Élève introuvable.", attempt };

  try {
    const result = await validateStudentEvaluation(studentId, {
      practical: {
        habiletes: readInteger(formData, "practical.habiletes"),
        emotivite: readInteger(formData, "practical.emotivite"),
      },
      finalHours: readInteger(formData, "finalHours"),
      comment: read(formData, "comment"),
    });
    if (!result.ok) {
      // Already validated or reset in another tab: show the current state.
      if (result.code === "etat") refresh();
      return { status: "error", code: result.code, message: result.error, fieldErrors: result.fieldErrors, attempt };
    }
    refresh();
    return { status: "success", message: "Évaluation validée et signée.", attempt };
  } catch (error) {
    unstable_rethrow(error);
    return { status: "error", code: "reseau", message: NETWORK_ERROR, attempt };
  }
}

/**
 * « Réinitialiser l'évaluation »: the reason is mandatory and logged in the audit journal; the
 * cancelled attempt stays visible to the staff and the student takes the evaluation again.
 */
export async function resetEvaluationAction(
  prev: StaffEvaluationActionState,
  formData: FormData,
): Promise<StaffEvaluationActionState> {
  const attempt = (prev.attempt ?? 0) + 1;
  const studentId = read(formData, "studentId");
  if (!ID.test(studentId)) return { status: "error", code: "introuvable", message: "Élève introuvable.", attempt };

  try {
    const result = await resetStudentEvaluation(studentId, read(formData, "reason"));
    if (!result.ok) {
      if (result.code === "etat") refresh();
      return { status: "error", code: result.code, message: result.error, fieldErrors: result.fieldErrors, attempt };
    }
    refresh();
    return { status: "success", message: "Évaluation réinitialisée : l'élève peut la repasser.", attempt };
  } catch (error) {
    unstable_rethrow(error);
    return { status: "error", code: "reseau", message: NETWORK_ERROR, attempt };
  }
}
