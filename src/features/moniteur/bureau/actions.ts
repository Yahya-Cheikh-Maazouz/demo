"use server";

// Server Actions of the « Vue Bureau »: lesson preparation (M5), observation written at the office
// (M6), request to the secretariat (M8). The API checks the rights, the subscription state and
// that the lesson or student is the instructor's; these actions only shape the form data.

import { refresh } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { saveLessonPreparation, saveOfficeObservation, sendSecretariatRequest } from "@/lib/api/moniteur";
import { formatDateLong, formatTime, formatTimeRange } from "@/lib/format";
import { OBSERVATION_LIMITS } from "@/lib/pedagogy";
import type { SecretariatRequestKind } from "@/lib/types";
import type {
  ObservationActionState,
  ObservationField,
  PreparationActionState,
  PreparationField,
  RequestActionState,
  RequestField,
} from "./action-state";

const ID_PATTERN = /^[\w:.-]{1,160}$/;
const NETWORK_ERROR = "Le serveur n'a pas répondu. Vérifiez votre connexion puis réessayez.";

function readText(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
}

/** The API's field errors, narrowed to the fields of the form. */
function pick<F extends string>(fieldErrors: Record<string, string> | undefined, fields: readonly F[]): Partial<Record<F, string>> | undefined {
  if (!fieldErrors) return undefined;
  const picked: Partial<Record<F, string>> = {};
  for (const field of fields) if (fieldErrors[field]) picked[field] = fieldErrors[field];
  return Object.keys(picked).length > 0 ? picked : undefined;
}

const PREPARATION_FIELDS: readonly PreparationField[] = ["objective", "notes"];

/** « Enregistrer » / « Enregistrer et envoyer vers ma tablette » (intent=envoyer). */
export async function savePreparationAction(prev: PreparationActionState, formData: FormData): Promise<PreparationActionState> {
  const attempt = (prev.attempt ?? 0) + 1;
  const lessonId = readText(formData, "lessonId");
  const sendToTablet = readText(formData, "intent") === "envoyer";
  if (!ID_PATTERN.test(lessonId)) return { status: "error", code: "introuvable", message: "Cette leçon est introuvable.", attempt };
  let result: Awaited<ReturnType<typeof saveLessonPreparation>>;
  try {
    result = await saveLessonPreparation(lessonId, {
      objective: readText(formData, "objective"),
      notes: readText(formData, "notes"),
      sendToTablet,
    });
  } catch (error) {
    unstable_rethrow(error);
    return { status: "error", code: "reseau", message: NETWORK_ERROR, attempt };
  }
  if (!result.ok) {
    // Closed or cancelled meanwhile (tablet, office): show the lesson as it is now.
    if (result.code === "cloturee" || result.code === "introuvable") refresh();
    return { status: "error", code: result.code, message: result.error, fieldErrors: pick(result.fieldErrors, PREPARATION_FIELDS), attempt };
  }
  refresh();
  const { lesson } = result.data.preparation;
  const when = `${formatDateLong(lesson.start).toLowerCase()} à ${formatTime(lesson.start)}`;
  const name = `${lesson.student.firstName} ${lesson.student.lastName}`;
  return {
    status: "success",
    message: sendToTablet
      ? `Séance du ${when} avec ${name} prête : votre tablette la recevra à sa prochaine synchronisation.`
      : `Préparation enregistrée pour la séance du ${when} avec ${name}.`,
    attempt,
  };
}

const OBSERVATION_FIELDS: readonly ObservationField[] = ["tags", "text"];

/** « Ajouter une observation » from a student's file (source « Bureau »). */
export async function saveObservationAction(prev: ObservationActionState, formData: FormData): Promise<ObservationActionState> {
  const attempt = (prev.attempt ?? 0) + 1;
  const studentId = readText(formData, "studentId");
  if (!ID_PATTERN.test(studentId)) return { status: "error", code: "introuvable", message: "Cet élève est introuvable.", attempt };
  const tags = [
    ...formData.getAll("tags").filter((t): t is string => typeof t === "string"),
    ...readText(formData, "freeTag")
      .split(",")
      .map((t) => t.trim()),
  ]
    .filter((t) => t.length > 0)
    .filter((t, i, all) => all.indexOf(t) === i);
  if (tags.length > OBSERVATION_LIMITS.tagsMax) {
    return { status: "error", code: "invalide", message: "Vérifiez les champs signalés.", fieldErrors: { tags: `${OBSERVATION_LIMITS.tagsMax} mots-clés au plus.` }, attempt };
  }
  let result: Awaited<ReturnType<typeof saveOfficeObservation>>;
  try {
    result = await saveOfficeObservation({
      studentId,
      lessonId: null,
      tags,
      text: readText(formData, "text").trim(),
      visibleToStudent: readText(formData, "visibleToStudent") === "1",
    });
  } catch (error) {
    unstable_rethrow(error);
    return { status: "error", code: "reseau", message: NETWORK_ERROR, attempt };
  }
  if (!result.ok) {
    return { status: "error", code: result.code, message: result.error, fieldErrors: pick(result.fieldErrors, OBSERVATION_FIELDS), attempt };
  }
  refresh();
  return {
    status: "success",
    message: result.data.observation.visibleToStudent
      ? "Observation ajoutée à l'historique. L'élève la voit dans son suivi pédagogique."
      : "Observation ajoutée à l'historique (privée : l'élève ne la voit pas).",
    attempt,
  };
}

const REQUEST_FIELDS: readonly RequestField[] = ["kind", "studentId", "date", "startTime", "endTime", "object", "details"];

/** « Envoyer au secrétariat »: a slot for a student, or an unavailability (M8). */
export async function sendRequestAction(prev: RequestActionState, formData: FormData): Promise<RequestActionState> {
  const attempt = (prev.attempt ?? 0) + 1;
  const kindValue = readText(formData, "kind");
  const kind: SecretariatRequestKind | null = kindValue === "creneau_eleve" || kindValue === "indisponibilite" ? kindValue : null;
  if (!kind) {
    return { status: "error", code: "invalide", message: "Vérifiez les champs signalés.", fieldErrors: { kind: "Choisissez le type de demande." }, attempt };
  }
  const studentId = readText(formData, "studentId");
  let result: Awaited<ReturnType<typeof sendSecretariatRequest>>;
  try {
    result = await sendSecretariatRequest({
      kind,
      studentId: kind === "creneau_eleve" && studentId ? studentId : null,
      date: readText(formData, "date"),
      startTime: readText(formData, "startTime"),
      endTime: readText(formData, "endTime"),
      object: readText(formData, "object"),
      details: readText(formData, "details"),
    });
  } catch (error) {
    unstable_rethrow(error);
    return { status: "error", code: "reseau", message: NETWORK_ERROR, attempt };
  }
  if (!result.ok) {
    return { status: "error", code: result.code, message: result.error, fieldErrors: pick(result.fieldErrors, REQUEST_FIELDS), attempt };
  }
  refresh();
  const { request } = result.data;
  const when = `${formatDateLong(request.start).toLowerCase()}, ${formatTimeRange(request.start, request.end)}`;
  return {
    status: "success",
    message:
      request.kind === "creneau_eleve" && request.student
        ? `Créneau proposé pour ${request.student.firstName} ${request.student.lastName} le ${when} : le secrétariat va le valider ou vous répondre.`
        : `Indisponibilité du ${when} envoyée : le secrétariat la valide puis libère votre planning.`,
    attempt,
  };
}
