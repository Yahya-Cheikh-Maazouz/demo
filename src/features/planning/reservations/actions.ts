"use server";

import { refresh } from "next/cache";
import { redirect, unstable_rethrow } from "next/navigation";
import { cleanFileName, sniffFileKind } from "@/features/documents/file-rules";
import { acknowledgeReschedule, cancelLesson, getLessons, unregisterCodeSession } from "@/lib/api/eleve";
import { formatHours } from "@/lib/format";
import type { LateCancellationJustificationInput } from "@/lib/types";
import type { ReservationActionState, ReservationField } from "./action-state";
import { RESERVATION_ID_PATTERN } from "./model";
import { checkProof, isProofReason, PROOF_COMMENT_MAX } from "./proof-rules";

const NETWORK_ERROR = "Le serveur n'a pas répondu. Vérifiez votre connexion puis réessayez.";

/** The lesson changed meanwhile (deadline passed, cancelled elsewhere…): show its real state. */
const STALE_CODES = new Set(["introuvable", "deja_annulee", "delai_depasse", "justificatif_requis", "a_replanifier"]);

function readText(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
}

/** Reads and checks the late-cancellation form (reason, comment, proof file), like the API does. */
async function readJustification(
  formData: FormData,
): Promise<{ ok: true; value: LateCancellationJustificationInput } | { ok: false; fieldErrors: Partial<Record<ReservationField, string>> }> {
  const reason = readText(formData, "reason");
  const comment = readText(formData, "comment").trim();
  const file = formData.get("proof");
  const fieldErrors: Partial<Record<ReservationField, string>> = {};

  if (!isProofReason(reason)) fieldErrors.reason = "Choisissez le motif de votre absence.";
  if (comment.length > PROOF_COMMENT_MAX) fieldErrors.comment = `Le commentaire fait ${PROOF_COMMENT_MAX} caractères au plus.`;
  else if (reason === "autre" && !comment) fieldErrors.comment = "Précisez le motif de votre absence.";

  // An empty file input still sends a nameless File.
  if (!(file instanceof File) || !file.name) {
    fieldErrors.proof = "Joignez votre justificatif : un fichier PDF, JPG ou PNG de 5 Mo au plus.";
  } else {
    const problem = checkProof(file);
    if (problem) fieldErrors.proof = problem;
    else {
      // The first bytes must really be a PDF, JPG or PNG, whatever the name says.
      const head = new Uint8Array(await file.slice(0, 1024).arrayBuffer());
      if (!sniffFileKind(head)) {
        fieldErrors.proof = "Ce fichier n'est pas lisible comme un PDF, un JPG ou un PNG. Exportez-le de nouveau puis réessayez.";
      }
    }
  }

  if (Object.keys(fieldErrors).length > 0 || !isProofReason(reason) || !(file instanceof File)) return { ok: false, fieldErrors };
  // The backend stores the file (antivirus first) and shows it to the gérant; the mock keeps its name.
  return { ok: true, value: { reason, comment, fileName: cleanFileName(file.name) } };
}

/**
 * « Annuler la leçon » / « Retirer ma demande » / « Envoyer ma demande d'annulation ».
 * `withProof=1`: late cancellation with a proof (reason, comment, file "proof": PDF, JPG or PNG,
 * 5 Mo max, checked here). The API decides whether it is late and applies the school's rule.
 */
export async function cancelReservationAction(
  prev: ReservationActionState,
  formData: FormData,
): Promise<ReservationActionState> {
  const attempt = (prev.attempt ?? 0) + 1;
  const lessonId = readText(formData, "lessonId");
  if (!RESERVATION_ID_PATTERN.test(lessonId)) {
    return { status: "error", code: "introuvable", message: "Cette leçon est introuvable.", attempt };
  }

  let justification: LateCancellationJustificationInput | undefined;
  if (readText(formData, "withProof") === "1") {
    const read = await readJustification(formData);
    if (!read.ok) {
      return { status: "error", code: "invalide", message: "Vérifiez les champs signalés.", fieldErrors: read.fieldErrors, attempt };
    }
    justification = read.value;
  }

  let result: Awaited<ReturnType<typeof cancelLesson>>;
  try {
    result = await cancelLesson(lessonId, justification);
  } catch (error) {
    unstable_rethrow(error);
    return { status: "error", code: "reseau", message: NETWORK_ERROR, attempt };
  }

  if (!result.ok) {
    if (STALE_CODES.has(result.code)) refresh();
    const fieldErrors: Partial<Record<ReservationField, string>> | undefined = result.fieldErrors
      ? { reason: result.fieldErrors.reason, comment: result.fieldErrors.comment, proof: result.fieldErrors.fileName }
      : undefined;
    return { status: "error", code: result.code, message: result.error, fieldErrors, attempt };
  }

  refresh();
  const { late, chargedHours, request, pendingReview } = result.data;
  const due = `${formatHours(chargedHours)} ${chargedHours > 1 ? "restent dues" : "reste due"}`;
  return {
    status: "success",
    message: request
      ? "Demande retirée : votre crédit a été restitué et le créneau est libéré."
      : pendingReview
        ? `Demande d'annulation envoyée. La leçon est annulée et votre moniteur a été prévenu. ${due} tant que l'auto-école n'a pas accepté votre justificatif.`
        : chargedHours > 0
          ? `Leçon annulée hors délai : ${due}. Votre moniteur a été prévenu.`
          : late
            ? "Leçon annulée sans frais. Votre moniteur a été prévenu."
            : "Leçon annulée, votre crédit a été restitué. Votre moniteur a été prévenu.",
    attempt,
  };
}

/**
 * « Reporter »: cancels the lesson (only while it is free: a request, or before the free
 * cancellation deadline), then goes back to section 1 with the same instructor.
 */
export async function reportLessonAction(prev: ReservationActionState, formData: FormData): Promise<ReservationActionState> {
  const attempt = (prev.attempt ?? 0) + 1;
  const lessonId = readText(formData, "lessonId");
  if (!RESERVATION_ID_PATTERN.test(lessonId)) {
    return { status: "error", code: "introuvable", message: "Cette leçon est introuvable.", attempt };
  }

  let instructorId: string | null;
  try {
    // The instructor comes from the API, never from the form.
    const { now, upcoming } = await getLessons();
    const lesson = upcoming.find((l) => l.id === lessonId);
    if (!lesson) {
      refresh();
      return { status: "error", code: "introuvable", message: "Cette leçon ne peut plus être reportée.", attempt };
    }
    if (lesson.status !== "a_confirmer" && Date.parse(now) >= Date.parse(lesson.freeCancellationUntil)) {
      refresh();
      return {
        status: "error",
        code: "delai_depasse",
        message: "Le délai d'annulation gratuite est dépassé : cette leçon ne peut plus être reportée en ligne.",
        attempt,
      };
    }
    instructorId = lesson.instructor?.id ?? null;

    const result = await cancelLesson(lessonId);
    if (!result.ok) {
      if (STALE_CODES.has(result.code)) refresh();
      return { status: "error", code: result.code, message: result.error, attempt };
    }
  } catch (error) {
    unstable_rethrow(error);
    return { status: "error", code: "reseau", message: NETWORK_ERROR, attempt };
  }

  redirect(instructorId ? `/eleve/planning?${new URLSearchParams({ moniteur: instructorId }).toString()}#reserver` : "/eleve/planning#reserver");
}

/** « Je confirme ce nouvel horaire » on a lesson the agency moved (« Déplacé »). */
export async function acknowledgeRescheduleAction(
  prev: ReservationActionState,
  formData: FormData,
): Promise<ReservationActionState> {
  const attempt = (prev.attempt ?? 0) + 1;
  const lessonId = readText(formData, "lessonId");
  if (!RESERVATION_ID_PATTERN.test(lessonId)) {
    return { status: "error", code: "introuvable", message: "Cette leçon est introuvable.", attempt };
  }
  try {
    const result = await acknowledgeReschedule(lessonId);
    if (!result.ok) {
      if (result.code === "introuvable") refresh();
      return { status: "error", code: result.code, message: result.error, attempt };
    }
  } catch (error) {
    unstable_rethrow(error);
    return { status: "error", code: "reseau", message: NETWORK_ERROR, attempt };
  }
  refresh();
  return { status: "success", message: "Nouvel horaire confirmé. Votre moniteur est prévenu.", attempt };
}

/** « Se désinscrire » of a code session, until the school's deadline (codeUnregisterHours before). */
export async function unregisterCodeSessionAction(
  prev: ReservationActionState,
  formData: FormData,
): Promise<ReservationActionState> {
  const attempt = (prev.attempt ?? 0) + 1;
  const sessionId = readText(formData, "sessionId");
  if (!RESERVATION_ID_PATTERN.test(sessionId)) {
    return { status: "error", code: "introuvable", message: "Cette séance est introuvable.", attempt };
  }
  try {
    const result = await unregisterCodeSession(sessionId);
    if (!result.ok) {
      if (result.code !== "lecture_seule") refresh();
      return { status: "error", code: result.code, message: result.error, attempt };
    }
  } catch (error) {
    unstable_rethrow(error);
    return { status: "error", code: "reseau", message: NETWORK_ERROR, attempt };
  }
  refresh();
  return { status: "success", message: "Désinscription enregistrée : votre place est libérée pour un autre élève.", attempt };
}
