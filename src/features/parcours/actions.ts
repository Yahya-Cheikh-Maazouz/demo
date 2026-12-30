"use server";

import { refresh } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { addAccompagnateur, removeAccompagnateur, requestTrainingReview, updateStudentTraining, updateStudentTrainingStepDate } from "@/lib/api/gestion";
import { recordRdvPrealable, recordTrainingReview, setLessonKind, validateAffi } from "@/lib/api/moniteur";
import type { ActionResult, LessonKindChoice, TrainingGearbox, TrainingProfile, TrainingStepId } from "@/lib/types";
import { OTHER_ACCOMPAGNATEUR, type ParcoursActionState } from "./action-state";

// Ids are opaque to the UI: only check they look like ids before calling the API.
const ID = /^[\w:.-]{1,160}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const PROFILES: TrainingProfile[] = ["B", "AAC", "CS"];
const GEARBOXES: TrainingGearbox[] = ["manuelle", "automatique"];
const LESSON_KINDS: LessonKindChoice[] = ["conduite", "conduite_accompagnateur", "rdv_pedagogique"];
const TRAINING_STEPS: TrainingStepId[] = ["evaluation_initiale", "code", "conduite", "rdv_pedagogique", "livret_remc", "examen_code", "affi", "rdv_prealable"];
const KIND_LABELS: Record<LessonKindChoice, string> = {
  conduite: "leçon de conduite",
  conduite_accompagnateur: "leçon de conduite avec accompagnateur",
  rdv_pedagogique: "rendez-vous pédagogique",
};
/** Data URL of the drawn signature: 200 Ko once decoded, about 4/3 of that in base64. */
const SIGNATURE_MAX_CHARS = Math.ceil((200 * 1024 * 4) / 3) + 64;

const NETWORK_ERROR = "Le serveur n'a pas répondu. Vérifiez votre connexion puis réessayez.";
const PROFILE_NAMES: Record<TrainingProfile, string> = {
  B: "formation traditionnelle (B)",
  AAC: "conduite accompagnée (AAC)",
  CS: "conduite supervisée (CS)",
};

function read(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value.trim() : "";
}

const invalid = (fieldErrors: Record<string, string>, attempt: number): ParcoursActionState => {
  const count = Object.keys(fieldErrors).length;
  return {
    status: "error",
    code: "invalide",
    message: count > 1 ? `${count} champs sont à corriger.` : "Un champ est à corriger.",
    fieldErrors,
    attempt,
  };
};

// ---------------------------------------------------------------------------
// Gestion (gérant / assistante): the student's file

/** Profile (B / AAC / CS), gearbox and code (ETG) of a student. */
export async function updateTrainingAction(prev: ParcoursActionState, formData: FormData): Promise<ParcoursActionState> {
  const attempt = (prev.attempt ?? 0) + 1;
  const studentId = read(formData, "studentId");
  const profile = read(formData, "profile") as TrainingProfile;
  const gearbox = read(formData, "gearbox") as TrainingGearbox;
  const codeObtained = read(formData, "codeObtained") === "1";
  const codeDay = read(formData, "codeObtainedAt");
  if (!ID.test(studentId)) return { status: "error", code: "introuvable", message: "Élève introuvable.", attempt };

  const fieldErrors: Record<string, string> = {};
  if (!PROFILES.includes(profile)) fieldErrors.profile = "Choisissez le profil de formation : B, AAC ou CS.";
  if (!GEARBOXES.includes(gearbox)) fieldErrors.gearbox = "Choisissez la boîte de vitesses : manuelle ou automatique.";
  if (codeObtained && !DAY.test(codeDay)) fieldErrors.codeObtainedAt = "Indiquez la date d'obtention du code.";
  if (Object.keys(fieldErrors).length > 0) return invalid(fieldErrors, attempt);

  let result: Awaited<ReturnType<typeof updateStudentTraining>>;
  try {
    result = await updateStudentTraining(studentId, { profile, gearbox, codeObtainedAt: codeObtained ? codeDay : null });
  } catch (error) {
    unstable_rethrow(error);
    return { status: "error", code: "reseau", message: NETWORK_ERROR, attempt };
  }
  if (!result.ok) return { status: "error", code: result.code, message: result.error, fieldErrors: result.fieldErrors, attempt };
  if (!result.data.changed) return { status: "info", message: "Aucun changement : la formation est déjà celle-ci.", attempt };
  refresh();
  return { status: "success", message: `Formation enregistrée : ${PROFILE_NAMES[result.data.track.profile]}.`, attempt };
}

/** Selecting a calendar date immediately marks a student-livret milestone as planned. */
export async function setJourneyStepDateAction(prev: ParcoursActionState, formData: FormData): Promise<ParcoursActionState> {
  const attempt = (prev.attempt ?? 0) + 1;
  const studentId = read(formData, "studentId");
  const stepId = read(formData, "stepId") as TrainingStepId;
  const targetDate = read(formData, "targetDate");
  if (!ID.test(studentId)) return { status: "error", code: "introuvable", message: "Élève introuvable.", attempt };
  if (!TRAINING_STEPS.includes(stepId)) return { status: "error", code: "etape", message: "Cette étape ne peut pas être planifiée.", attempt };
  if (targetDate && !DAY.test(targetDate)) return { status: "error", code: "date", message: "Choisissez une date valide dans le calendrier.", attempt };

  try {
    const result = await updateStudentTrainingStepDate(studentId, stepId, targetDate || null);
    if (!result.ok) return { status: "error", code: result.code, message: result.error, attempt };
    if (!result.data.changed) return { status: "info", message: "Cette date est déjà enregistrée.", attempt };
    refresh();
    return {
      status: "success",
      message: targetDate ? "Étape planifiée." : "Date cible retirée.",
      attempt,
    };
  } catch (error) {
    unstable_rethrow(error);
    return { status: "error", code: "reseau", message: NETWORK_ERROR, attempt };
  }
}

export async function addAccompagnateurAction(prev: ParcoursActionState, formData: FormData): Promise<ParcoursActionState> {
  const attempt = (prev.attempt ?? 0) + 1;
  const studentId = read(formData, "studentId");
  const name = read(formData, "name");
  const relationship = read(formData, "relationship");
  const phone = read(formData, "phone");
  if (!ID.test(studentId)) return { status: "error", code: "introuvable", message: "Élève introuvable.", attempt };

  const fieldErrors: Record<string, string> = {};
  if (name.length < 2 || name.length > 80) fieldErrors.name = name ? "Entre 2 et 80 caractères." : "Indiquez le prénom et le nom.";
  if (!relationship) fieldErrors.relationship = "Choisissez le lien avec l'élève.";
  if (!phone) fieldErrors.phone = "Indiquez le numéro de téléphone.";
  if (Object.keys(fieldErrors).length > 0) return invalid(fieldErrors, attempt);

  let result: Awaited<ReturnType<typeof addAccompagnateur>>;
  try {
    result = await addAccompagnateur(studentId, { name, relationship, phone });
  } catch (error) {
    unstable_rethrow(error);
    return { status: "error", code: "reseau", message: NETWORK_ERROR, attempt };
  }
  if (!result.ok) return { status: "error", code: result.code, message: result.error, fieldErrors: result.fieldErrors, attempt };
  refresh();
  return { status: "success", message: `${name} ajouté·e aux accompagnateurs.`, attempt };
}

export async function removeAccompagnateurAction(prev: ParcoursActionState, formData: FormData): Promise<ParcoursActionState> {
  const attempt = (prev.attempt ?? 0) + 1;
  const studentId = read(formData, "studentId");
  const accompagnateurId = read(formData, "accompagnateurId");
  const name = read(formData, "name").slice(0, 80);
  if (!ID.test(studentId) || !ID.test(accompagnateurId)) {
    return { status: "error", code: "introuvable", message: "Cet accompagnateur n'est plus dans la liste.", attempt };
  }
  let result: Awaited<ReturnType<typeof removeAccompagnateur>>;
  try {
    result = await removeAccompagnateur(studentId, accompagnateurId);
  } catch (error) {
    unstable_rethrow(error);
    return { status: "error", code: "reseau", message: NETWORK_ERROR, attempt };
  }
  if (!result.ok) {
    if (result.code === "introuvable") refresh();
    return { status: "error", code: result.code, message: result.error, attempt };
  }
  refresh();
  return { status: "success", message: name ? `${name} retiré·e des accompagnateurs.` : "Accompagnateur retiré.", attempt };
}

/** « Demander un bilan » in the student's file. */
export async function requestReviewAction(studentId: string): Promise<ActionResult> {
  if (!ID.test(studentId)) return { ok: false, code: "introuvable", error: "Élève introuvable." };
  const result = await requestTrainingReview(studentId);
  if (result.ok || result.code === "deja") refresh();
  return result;
}

// ---------------------------------------------------------------------------
// Instructor (PWA moniteur): AFFI and rendez-vous préalable, from a lesson of the student

/** « Bilan de fin de formation »: the instructor picks favourable or not, nothing is picked for them. */
export async function recordReviewAction(prev: ParcoursActionState, formData: FormData): Promise<ParcoursActionState> {
  const attempt = (prev.attempt ?? 0) + 1;
  const lessonId = read(formData, "lessonId");
  const avis = read(formData, "avis");
  if (!ID.test(lessonId)) return { status: "error", code: "introuvable", message: "Cette leçon est introuvable.", attempt };
  let result: Awaited<ReturnType<typeof recordTrainingReview>>;
  try {
    result = await recordTrainingReview(lessonId, { favorable: avis === "favorable" ? true : avis === "defavorable" ? false : null, comment: read(formData, "comment") });
  } catch (error) {
    unstable_rethrow(error);
    return { status: "error", code: "reseau", message: NETWORK_ERROR, attempt };
  }
  if (!result.ok) {
    if (result.fieldErrors) return invalid(result.fieldErrors, attempt);
    if (result.code === "deja_validee") refresh();
    return { status: "error", code: result.code, message: result.error, attempt };
  }
  refresh();
  return { status: "success", message: `Bilan de ${result.data.studentName} enregistré : avis ${avis === "favorable" ? "favorable" : "défavorable"}.`, attempt };
}

/** The instructor signs the AFFI on the phone. The API checks the prerequisites again. */
export async function validateAffiAction(prev: ParcoursActionState, formData: FormData): Promise<ParcoursActionState> {
  const attempt = (prev.attempt ?? 0) + 1;
  const lessonId = read(formData, "lessonId");
  const signature = read(formData, "signature");
  if (!ID.test(lessonId)) return { status: "error", code: "introuvable", message: "Cette leçon est introuvable.", attempt };
  if (!signature.startsWith("data:image/png;base64,")) {
    return { status: "error", code: "signature_manquante", message: "Signez dans le cadre avant de générer l'AFFI.", attempt };
  }
  if (signature.length > SIGNATURE_MAX_CHARS) {
    return {
      status: "error",
      code: "signature_trop_lourde",
      message: "La signature est trop lourde (200 Ko au plus). Effacez-la et recommencez.",
      attempt,
    };
  }
  let result: Awaited<ReturnType<typeof validateAffi>>;
  try {
    result = await validateAffi(lessonId, signature);
  } catch (error) {
    unstable_rethrow(error);
    return { status: "error", code: "reseau", message: NETWORK_ERROR, attempt };
  }
  if (!result.ok) {
    // What the screen showed is out of date (validated elsewhere, a prerequisite changed): show it as it is now.
    if (result.code === "deja_validee" || result.code === "prerequis") refresh();
    return { status: "error", code: result.code, message: result.error, attempt };
  }
  refresh();
  return {
    status: "success",
    message: `AFFI de ${result.data.studentName} générée. Son carnet de bord est ouvert.`,
    attempt,
  };
}

/** The 2-hour rendez-vous préalable took place on this lesson, with this accompagnateur. */
export async function recordRdvPrealableAction(prev: ParcoursActionState, formData: FormData): Promise<ParcoursActionState> {
  const attempt = (prev.attempt ?? 0) + 1;
  const lessonId = read(formData, "lessonId");
  const choice = read(formData, "accompagnateur");
  const other = read(formData, "accompagnateurAutre");
  if (!ID.test(lessonId)) return { status: "error", code: "introuvable", message: "Cette leçon est introuvable.", attempt };
  if (!choice) return invalid({ accompagnateur: "Choisissez l'accompagnateur présent dans la voiture." }, attempt);
  const name = choice === OTHER_ACCOMPAGNATEUR ? other : choice;
  if (choice === OTHER_ACCOMPAGNATEUR && (name.length < 2 || name.length > 80)) {
    return invalid({ accompagnateurAutre: name ? "Entre 2 et 80 caractères." : "Écrivez le prénom et le nom de l'accompagnateur." }, attempt);
  }
  let result: Awaited<ReturnType<typeof recordRdvPrealable>>;
  try {
    result = await recordRdvPrealable(lessonId, name);
  } catch (error) {
    unstable_rethrow(error);
    return { status: "error", code: "reseau", message: NETWORK_ERROR, attempt };
  }
  if (!result.ok) {
    if (result.code === "deja") refresh();
    const fieldErrors = result.fieldErrors?.accompagnateur
      ? { [choice === OTHER_ACCOMPAGNATEUR ? "accompagnateurAutre" : "accompagnateur"]: result.fieldErrors.accompagnateur }
      : undefined;
    return { status: "error", code: result.code, message: result.error, fieldErrors, attempt };
  }
  refresh();
  return {
    status: "success",
    message: `Rendez-vous préalable de ${result.data.studentName} enregistré, avec ${result.data.rdvPrealable.accompagnateur}.`,
    attempt,
  };
}

/** Nature of the lesson in the student's "Mes parcours / Mes trajets" table. */
export async function setLessonKindAction(prev: ParcoursActionState, formData: FormData): Promise<ParcoursActionState> {
  const attempt = (prev.attempt ?? 0) + 1;
  const lessonId = read(formData, "lessonId");
  const kind = read(formData, "kind") as LessonKindChoice;
  if (!ID.test(lessonId)) return { status: "error", code: "introuvable", message: "Cette leçon est introuvable.", attempt };
  if (!LESSON_KINDS.includes(kind)) return invalid({ kind: "Choisissez la nature de la leçon." }, attempt);
  let result: Awaited<ReturnType<typeof setLessonKind>>;
  try {
    result = await setLessonKind(lessonId, kind);
  } catch (error) {
    unstable_rethrow(error);
    return { status: "error", code: "reseau", message: NETWORK_ERROR, attempt };
  }
  if (!result.ok) {
    // The lesson changed elsewhere (cancelled, became the rendez-vous préalable): show it as it is now.
    if (result.code === "lecon" || result.code === "rdv_prealable") refresh();
    return { status: "error", code: result.code, message: result.error, fieldErrors: result.fieldErrors, attempt };
  }
  if (!result.data.changed) return { status: "info", message: "Aucun changement : la leçon est déjà enregistrée ainsi.", attempt };
  refresh();
  return { status: "success", message: `Leçon de ${result.data.studentName} enregistrée comme ${KIND_LABELS[kind]}.`, attempt };
}
