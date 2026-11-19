"use server";

import { refresh } from "next/cache";
import { redirect, unstable_rethrow } from "next/navigation";
import { cancelLesson, confirmReady, requestLesson } from "@/lib/api/eleve";
import { formatHours } from "@/lib/format";
import type { PlanningActionState } from "./action-state";
import { parsePlanningQuery, planningParams } from "./booking-query";

// Lesson and slot ids are opaque to the UI: only check they look like ids before calling the API.
const ID_PATTERN = /^[\w:.-]{1,160}$/;

const NETWORK_ERROR = "Le serveur n'a pas répondu. Vérifiez votre connexion puis réessayez.";

function readText(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
}

/** Cancels one of the student's lessons. The API decides whether it is late and what is charged. */
export async function cancelLessonAction(
  prev: PlanningActionState,
  formData: FormData,
): Promise<PlanningActionState> {
  const attempt = (prev.attempt ?? 0) + 1;
  const lessonId = readText(formData, "lessonId");
  if (!ID_PATTERN.test(lessonId)) {
    return { status: "error", code: "introuvable", message: "Cette leçon est introuvable.", attempt };
  }

  let result: Awaited<ReturnType<typeof cancelLesson>>;
  try {
    result = await cancelLesson(lessonId);
  } catch (error) {
    unstable_rethrow(error);
    return { status: "error", code: "reseau", message: NETWORK_ERROR, attempt };
  }
  if (!result.ok) return { status: "error", code: result.code, message: result.error, attempt };

  refresh();
  const { late, chargedHours, request } = result.data;
  return {
    status: "success",
    message: request
      ? "Demande annulée. Le créneau est libéré."
      : chargedHours > 0
        ? `Leçon annulée. Annulation tardive : ${formatHours(chargedHours)} ${chargedHours > 1 ? "ont été décomptées" : "a été décomptée"} de votre solde.`
        : late
          ? "Leçon annulée. Aucune heure n'a été décomptée de votre solde."
          : "Leçon annulée sans frais. Le créneau est libéré.",
    attempt,
  };
}

/** Form fields carrying the page's URL (booking-query.ts), so the student comes back to the same screen. */
const RETURN_PARAMS = ["mois", "jour", "moniteur", "agence", "vue"] as const;

/**
 * « Réserver ce créneau » (section 1): a 1-hour driving lesson with the instructor shown (the
 * referent by default), at the chosen office (meeting point). The API checks everything again at
 * once and reserves the credit; the lesson is « En attente du moniteur » or « Confirmé » depending
 * on the school's rule. No « pay later » for students any more: without credit the API refuses
 * (solde_insuffisant). The real API runs its checks and the insert in one transaction that locks
 * the instructor's, the vehicles' and the student's rows (SELECT … FOR UPDATE): two students cannot
 * get the same last slot. On success, back to the planning with the same params and the
 * confirmation banner (?demande=<lesson id>).
 */
export async function requestLessonAction(prev: PlanningActionState, formData: FormData): Promise<PlanningActionState> {
  const attempt = (prev.attempt ?? 0) + 1;
  const start = readText(formData, "start");
  const instructorId = readText(formData, "instructorId");
  const office = readText(formData, "office").trim();
  if (Number.isNaN(Date.parse(start))) {
    return { status: "error", code: "invalide", message: "Choisissez un créneau dans la liste des horaires disponibles.", attempt };
  }
  if ((instructorId !== "" && !ID_PATTERN.test(instructorId)) || office.length > 120) {
    return { status: "error", code: "invalide", message: "Cette demande n'est pas valide. Rechargez la page puis réessayez.", attempt };
  }

  let result: Awaited<ReturnType<typeof requestLesson>>;
  try {
    result = await requestLesson({
      type: "conduite",
      start,
      durationHours: 1,
      ...(instructorId ? { instructorId } : {}),
      ...(office ? { office } : {}),
    });
  } catch (error) {
    unstable_rethrow(error);
    return { status: "error", code: "reseau", message: NETWORK_ERROR, attempt };
  }

  if (!result.ok) {
    // The agenda (or the clock) moved under the student's feet: re-render the calendar and the slots with fresh data.
    if (result.code === "creneau_indisponible" || result.code === "delai") refresh();
    return { status: "error", code: result.code, message: result.error, attempt };
  }

  // Same calendar, instructor, office and tab as before the booking, plus the confirmation banner.
  const query = parsePlanningQuery(
    Object.fromEntries(RETURN_PARAMS.map((name): [string, string | undefined] => [name, readText(formData, name) || undefined])),
  );
  const params = planningParams(query);
  params.set("demande", result.data.lesson.id);
  redirect(`/eleve/planning?${params.toString()}#mes-rendez-vous`);
}

/** "Je suis prêt(e)": tells the instructor the student will be there. */
export async function readyForLessonAction(prev: PlanningActionState, formData: FormData): Promise<PlanningActionState> {
  const attempt = (prev.attempt ?? 0) + 1;
  const lessonId = readText(formData, "lessonId");
  if (!ID_PATTERN.test(lessonId)) {
    return { status: "error", code: "introuvable", message: "Cette leçon est introuvable.", attempt };
  }
  try {
    const result = await confirmReady(lessonId);
    if (!result.ok) return { status: "error", code: result.code, message: result.error, attempt };
  } catch (error) {
    unstable_rethrow(error);
    return { status: "error", code: "reseau", message: NETWORK_ERROR, attempt };
  }
  refresh();
  return { status: "success", message: "C'est noté : votre moniteur sait que vous serez là.", attempt };
}
