"use server";

import { refresh } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import {
  resetStudentEvaluation,
  validateAssignedStudentEvaluation,
  validateLessonStudentEvaluation,
  validateStudentEvaluation,
} from "@/lib/api/evaluation";
import { PRACTICAL_CRITERIA } from "@/lib/pedagogy";
import type { EvaluationPracticalId } from "@/lib/types";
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
 * « Valider après le bilan pratique » (once the student signed the sheet): the 5 practical
 * criteria out of 10 (fields "practical.<id>"), the retained hours and the comment. The API checks
 * the bounds (whole scores 0 to 10, hours from the legal minimum to 80 h, comment required when the
 * hours differ from the preconised ones, or outside the estimated range for a licence without the
 * rule) and validates with the caller's name. From the student file (`studentId`, gérant /
 * assistante), from the instructor's lesson sheet (`lessonId`) or from the instructor's Bureau
 * (`assignedStudentId`, one of their active students).
 */
export async function validateEvaluationAction(
  prev: StaffEvaluationActionState,
  formData: FormData,
): Promise<StaffEvaluationActionState> {
  const attempt = (prev.attempt ?? 0) + 1;
  const lessonId = read(formData, "lessonId");
  const assignedStudentId = read(formData, "assignedStudentId");
  const studentId = read(formData, "studentId");
  if (!ID.test(lessonId || assignedStudentId || studentId)) {
    return { status: "error", code: "introuvable", message: lessonId ? "Leçon introuvable." : "Élève introuvable.", attempt };
  }

  try {
    const practical = {} as Record<EvaluationPracticalId, number>;
    for (const criterion of PRACTICAL_CRITERIA) practical[criterion.id] = readInteger(formData, `practical.${criterion.id}`);
    const input = {
      practical,
      finalHours: readInteger(formData, "finalHours"),
      comment: read(formData, "comment"),
    };
    const result = lessonId
      ? await validateLessonStudentEvaluation(lessonId, input)
      : assignedStudentId
        ? await validateAssignedStudentEvaluation(assignedStudentId, input)
        : await validateStudentEvaluation(studentId, input);
    if (!result.ok) {
      // Already validated, reset, or not signed by the student any more (another tab): show the current state.
      if (result.code === "etat") refresh();
      return { status: "error", code: result.code, message: result.error, fieldErrors: result.fieldErrors, attempt };
    }
    refresh();
    return { status: "success", message: "Fiche d'évaluation validée.", attempt };
  } catch (error) {
    unstable_rethrow(error);
    return { status: "error", code: "reseau", message: NETWORK_ERROR, attempt };
  }
}

/**
 * « Réinitialiser l'évaluation » (from "terminee", "signee" or "validee"): the reason is mandatory
 * and logged in the audit journal; the cancelled attempt stays visible to the staff, the contract
 * locks again and the student takes the evaluation again.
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
