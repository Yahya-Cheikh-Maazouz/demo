"use server";

import { refresh } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { decideSecretariatRequest, handleFieldCancellation, resolveSyncConflict } from "@/lib/api/gestion";
import { formatDateLong, formatTimeRange } from "@/lib/format";
import type { SecretariatDecisionResult, SyncConflict } from "@/lib/types";
import type { ConflictDecisionState, FieldCancellationState, RequestDecisionState, RequestOutcome } from "./action-state";

// Ids are opaque to the UI: only check they look like ids before calling the API.
const ID = /^[\w:.-]{1,160}$/;
const NETWORK_ERROR = "Le serveur n'a pas répondu. Rien n'a été enregistré : vérifiez votre connexion puis réessayez.";
/** Codes after which the list shown is out of date (decided in another tab, removed…): reload it. */
const STALE_CODES = new Set(["deja_traitee", "introuvable"]);

function read(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value.trim() : "";
}

const fullName = (person: { firstName: string; lastName: string }) => `${person.firstName} ${person.lastName}`.trim();
const when = (slot: { start: string; end: string }) => `le ${formatDateLong(slot.start).toLowerCase()} de ${formatTimeRange(slot.start, slot.end).replace(" – ", " à ")}`;

function outcomeOf(result: SecretariatDecisionResult, forced: boolean): RequestOutcome {
  const { request, lesson, leave, lessonsToMove } = result;
  const instructor = request.instructor;
  let message: string;
  if (request.status === "refusee") {
    message = `Demande de ${fullName(instructor)} refusée. ${instructor.firstName} lit votre commentaire dans le suivi de ses demandes.`;
  } else if (request.kind === "creneau_eleve") {
    const student = request.student ? fullName(request.student) : "l'élève";
    const slot = lesson ?? request;
    message = `Créneau validé : leçon de conduite de ${student} avec ${fullName(instructor)} ajoutée au planning ${when(slot)}${forced ? ", malgré le conflit signalé" : ""}.`;
  } else {
    const count = lessonsToMove.length;
    message = `Indisponibilité de ${fullName(instructor)} enregistrée ${when(leave ?? request)}.${
      count === 0 ? " Aucune leçon à déplacer." : ` ${count > 1 ? `${count} leçons sont` : "1 leçon est"} à déplacer :`
    }`;
  }
  return {
    requestId: request.id,
    decision: request.status === "refusee" ? "refusee" : "validee",
    kind: request.kind,
    instructor: { id: instructor.id, firstName: instructor.firstName, lastName: instructor.lastName },
    message,
    lesson: lesson ? { id: lesson.id, start: lesson.start, end: lesson.end } : null,
    leave: leave ? { start: leave.start, end: leave.end } : null,
    lessonsToMove,
  };
}

/**
 * « Valider » / « Refuser » an instructor's request (gestion « À traiter »). A comment is required
 * to refuse. A validated slot creates the driving lesson (code "conflit": the conflicts, one per
 * line; `force=1` saves anyway, "planning.forcer" only); a validated unavailability creates the
 * leave and returns the lessons to move. The API checks the rights and logs the decision.
 */
export async function decideRequestAction(prev: RequestDecisionState, formData: FormData): Promise<RequestDecisionState> {
  const attempt = (prev.attempt ?? 0) + 1;
  const requestId = read(formData, "requestId");
  const decision = read(formData, "decision");
  const force = read(formData, "force") === "1";
  if (!ID.test(requestId)) return { status: "error", code: "introuvable", message: "Cette demande est introuvable. Rechargez la page.", attempt };
  if (decision !== "validee" && decision !== "refusee") {
    return { status: "error", code: "invalide", message: "Choisissez de valider ou de refuser la demande.", attempt };
  }

  try {
    const result = await decideSecretariatRequest(requestId, { decision, comment: read(formData, "comment"), force });
    if (!result.ok) {
      if (STALE_CODES.has(result.code)) refresh();
      if (result.code === "conflit") {
        return {
          status: "error",
          code: "conflit",
          message: "Ce créneau est en conflit avec le planning :",
          conflicts: result.error.split("\n").filter(Boolean),
          attempt,
        };
      }
      return { status: "error", code: result.code, message: result.error, fieldErrors: result.fieldErrors, attempt };
    }
    refresh();
    const outcome = outcomeOf(result.data, force);
    return { status: "success", message: outcome.message, outcome, attempt };
  } catch (error) {
    unstable_rethrow(error);
    return { status: "error", code: "reseau", message: NETWORK_ERROR, attempt };
  }
}

function conflictMessage(conflict: SyncConflict, decision: "garder_bureau" | "accepter_tablette"): string {
  const instructor = fullName(conflict.instructor);
  const about = conflict.lesson
    ? ` sur la leçon ${conflict.student ? `de ${fullName(conflict.student)} ` : ""}du ${formatDateLong(conflict.lesson.start).toLowerCase()}`
    : conflict.student
      ? ` pour ${fullName(conflict.student)}`
      : "";
  return decision === "garder_bureau"
    ? `Version du bureau conservée${about} : la saisie de la tablette de ${instructor} est écartée. C'est inscrit au journal de l'auto-école.`
    : `Version de la tablette de ${instructor} appliquée${about}. C'est inscrit au journal de l'auto-école.`;
}

/**
 * « Garder la version du bureau » / « Accepter la version de la tablette » for a sync conflict of
 * an instructor's tablet. Accepting re-applies the tablet's operation (real duration and proof of a
 * closing, a field cancellation and its hour rule, REMC levels). Logged in the audit journal.
 */
export async function resolveConflictAction(prev: ConflictDecisionState, formData: FormData): Promise<ConflictDecisionState> {
  const attempt = (prev.attempt ?? 0) + 1;
  const conflictId = read(formData, "conflictId");
  const decision = read(formData, "decision");
  if (!ID.test(conflictId)) return { status: "error", code: "introuvable", message: "Ce conflit est introuvable. Rechargez la page.", attempt };
  if (decision !== "garder_bureau" && decision !== "accepter_tablette") {
    return { status: "error", code: "invalide", message: "Choisissez la version à garder.", attempt };
  }

  try {
    const result = await resolveSyncConflict(conflictId, decision);
    if (!result.ok) {
      if (STALE_CODES.has(result.code)) refresh();
      return { status: "error", code: result.code, message: result.error, attempt };
    }
    refresh();
    const message = conflictMessage(result.data.conflict, decision);
    return { status: "success", message, outcome: { conflictId, decision, message }, attempt };
  } catch (error) {
    unstable_rethrow(error);
    return { status: "error", code: "reseau", message: NETWORK_ERROR, attempt };
  }
}

/** « Marquer comme traitée » a field cancellation (gestion « Annulations terrain »). */
export async function handleFieldCancellationAction(prev: FieldCancellationState, formData: FormData): Promise<FieldCancellationState> {
  const attempt = (prev.attempt ?? 0) + 1;
  const lessonId = read(formData, "lessonId");
  if (!ID.test(lessonId)) return { status: "error", code: "introuvable", message: "Cette annulation est introuvable. Rechargez la page.", attempt };
  try {
    const result = await handleFieldCancellation(lessonId);
    if (!result.ok) {
      if (STALE_CODES.has(result.code)) refresh();
      return { status: "error", code: result.code, message: result.error, attempt };
    }
    refresh();
    const { student } = result.data.notice;
    return { status: "success", message: `Annulation de ${fullName(student)} marquée comme traitée.`, attempt };
  } catch (error) {
    unstable_rethrow(error);
    return { status: "error", code: "reseau", message: NETWORK_ERROR, attempt };
  }
}
