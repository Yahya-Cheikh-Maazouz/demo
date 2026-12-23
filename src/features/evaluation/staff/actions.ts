"use server";

import { refresh } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import {
  eraseStudentEvaluationGridDraft,
  inviteStudentEvaluation,
  resetStudentEvaluation,
  saveStudentEvaluationGridDraft,
  sendStudentEvaluationSheet,
  validateStudentEvaluation,
} from "@/lib/api/evaluation";
import type { SchoolGrid } from "@/lib/types";
import type { StaffEvaluationActionState } from "./action-state";

const ID = /^[\w:.-]{1,160}$/;
const NETWORK_ERROR = "Le serveur n'a pas répondu. Rien n'a été enregistré : vérifiez votre connexion puis réessayez.";

function read(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value.trim() : "";
}

/**
 * « Valider et verrouiller » the school's grid from the student's file (the tablet queues it
 * instead). The API checks the whole grid (checkGrid) and signs it with the caller's name.
 */
export async function validateEvaluationAction(studentId: string, grid: SchoolGrid): Promise<StaffEvaluationActionState> {
  if (typeof studentId !== "string" || !ID.test(studentId)) return { status: "error", code: "introuvable", message: "Élève introuvable." };
  try {
    const result = await validateStudentEvaluation(studentId, grid);
    if (!result.ok) {
      // Already validated, reset, or not signed by the student any more (another tab): show the current state.
      if (result.code === "etat") refresh();
      return { status: "error", code: result.code, message: result.error, fieldErrors: result.fieldErrors };
    }
    refresh();
    return { status: "success", message: "Évaluation validée et verrouillée." };
  } catch (error) {
    unstable_rethrow(error);
    return { status: "error", code: "reseau", message: NETWORK_ERROR };
  }
}

/** « Brouillon enregistré »: the grid as typed so far. False when it could not be saved. */
export async function saveGridDraftAction(studentId: string, grid: SchoolGrid): Promise<boolean> {
  if (typeof studentId !== "string" || !ID.test(studentId)) return false;
  return (await saveStudentEvaluationGridDraft(studentId, grid)).ok;
}

/** « Effacer le brouillon »: what was typed in the school's grid is lost; locked grids are not concerned. */
export async function eraseGridDraftAction(prev: StaffEvaluationActionState, formData: FormData): Promise<StaffEvaluationActionState> {
  const attempt = (prev.attempt ?? 0) + 1;
  const studentId = read(formData, "studentId");
  if (!ID.test(studentId)) return { status: "error", code: "introuvable", message: "Élève introuvable.", attempt };
  try {
    const result = await eraseStudentEvaluationGridDraft(studentId);
    if (!result.ok) {
      if (result.code === "etat") refresh();
      return { status: "error", code: result.code, message: result.error, attempt };
    }
    refresh();
    return { status: "success", message: "Brouillon effacé.", attempt };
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

/**
 * « Envoyer le questionnaire » / « Relancer » ("a_realiser"), or « Envoyer à l'élève » /
 * « Renvoyer à l'élève » ("validee"), by `kind`: a message in the student's mailbox.
 */
export async function sendEvaluationAction(prev: StaffEvaluationActionState, formData: FormData): Promise<StaffEvaluationActionState> {
  const attempt = (prev.attempt ?? 0) + 1;
  const studentId = read(formData, "studentId");
  const kind = read(formData, "kind");
  if (!ID.test(studentId)) return { status: "error", code: "introuvable", message: "Élève introuvable.", attempt };

  try {
    if (kind === "questionnaire") {
      const result = await inviteStudentEvaluation(studentId);
      if (!result.ok) {
        if (result.code === "etat") refresh();
        return { status: "error", code: result.code, message: result.error, attempt };
      }
      refresh();
      return { status: "success", message: result.data.reminded ? "Relance envoyée à l'élève." : "Questionnaire envoyé à l'élève.", attempt };
    }
    const result = await sendStudentEvaluationSheet(studentId);
    if (!result.ok) {
      if (result.code === "etat") refresh();
      return { status: "error", code: result.code, message: result.error, attempt };
    }
    refresh();
    return { status: "success", message: result.data.resent ? "Fiche renvoyée à l'élève." : "Fiche envoyée à l'élève.", attempt };
  } catch (error) {
    unstable_rethrow(error);
    return { status: "error", code: "reseau", message: NETWORK_ERROR, attempt };
  }
}
