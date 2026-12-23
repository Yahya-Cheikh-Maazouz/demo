"use server";

import { refresh } from "next/cache";
import { redirect, unstable_rethrow } from "next/navigation";
import { DOCUMENT_NUMBER_PATTERN, staffDocumentHref } from "@/features/administratif/devis/meta";
import { attachQuoteToStudent, createStudent, reviewDocument, setStudentArchived } from "@/lib/api/gestion";
import type { NewStudentInput, StudentProfile, TrainingGearbox, TrainingProfile } from "@/lib/types";
import type { NewStudentActionState, StudentFileActionState } from "./action-state";

const ID = /^[\w:.-]{1,160}$/;
const MAX_REASON = 300;
const NETWORK_ERROR = "Le serveur n'a pas répondu. Vérifiez votre connexion puis réessayez.";

function read(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value.trim() : "";
}

/** decision=valide, or decision=refuse with a reason the student will read. */
export async function reviewDocumentAction(
  prev: StudentFileActionState,
  formData: FormData,
): Promise<StudentFileActionState> {
  const attempt = (prev.attempt ?? 0) + 1;
  const studentId = read(formData, "studentId");
  const documentId = read(formData, "documentId");
  const decision = read(formData, "decision");
  const reason = read(formData, "reason");
  if (!ID.test(studentId) || !ID.test(documentId) || (decision !== "valide" && decision !== "refuse")) {
    return { status: "error", code: "invalide", message: "Action impossible sur cette pièce.", attempt };
  }
  if (decision === "refuse" && reason.length < 5) {
    return { status: "error", code: "motif", message: "Indiquez le motif du refus : l'élève le verra.", attempt };
  }

  try {
    const result = await reviewDocument(studentId, documentId, decision, reason.slice(0, MAX_REASON));
    if (!result.ok) return { status: "error", code: result.code, message: result.error, attempt };
    refresh();
    return {
      status: "success",
      message: decision === "valide" ? "Pièce validée." : "Pièce refusée. L'élève est invité à en envoyer une nouvelle.",
      attempt,
    };
  } catch (error) {
    unstable_rethrow(error);
    return { status: "error", code: "reseau", message: NETWORK_ERROR, attempt };
  }
}

/** archived=1 archives the student (they no longer appear in the lists), archived=0 restores them. */
export async function archiveStudentAction(
  prev: StudentFileActionState,
  formData: FormData,
): Promise<StudentFileActionState> {
  const attempt = (prev.attempt ?? 0) + 1;
  const studentId = read(formData, "studentId");
  const archived = read(formData, "archived") === "1";
  if (!ID.test(studentId)) return { status: "error", code: "invalide", message: "Élève introuvable.", attempt };

  try {
    const result = await setStudentArchived(studentId, archived);
    if (!result.ok) return { status: "error", code: result.code, message: result.error, attempt };
    refresh();
    return { status: "success", message: archived ? "Élève archivé." : "Élève réactivé.", attempt };
  } catch (error) {
    unstable_rethrow(error);
    return { status: "error", code: "reseau", message: NETWORK_ERROR, attempt };
  }
}

/** Fields of the enrolment form, by their name in the form (dotted like the API's fieldErrors). */
const NEW_STUDENT_FIELDS = [
  "firstName",
  "lastName",
  "birthDate",
  "birthPlace",
  "gender",
  "neph",
  "email",
  "phone",
  "phoneSecondary",
  "address.line1",
  "address.postalCode",
  "address.city",
  "training",
  "gearbox",
  "packageId",
  "office",
  "studentType",
  "financer",
  "referentInstructorId",
  "legalGuardian.name",
  "legalGuardian.phone",
  "legalGuardian.email",
] as const;

/**
 * Enrols a student (formation B, AAC or CS chosen here, client's PDF 4.A), then opens their file.
 * The API validates every field; its messages come back by field name.
 */
export async function createStudentAction(prev: NewStudentActionState, formData: FormData): Promise<NewStudentActionState> {
  const attempt = (prev.attempt ?? 0) + 1;
  const values = Object.fromEntries(NEW_STUDENT_FIELDS.map((name) => [name, read(formData, name)])) as Record<
    (typeof NEW_STUDENT_FIELDS)[number],
    string
  >;
  const accelerated = read(formData, "accelerated") === "1";
  const restrictedToReferent = read(formData, "restrictedToReferent") === "1";
  const kept = { ...values, accelerated: accelerated ? "1" : "", restrictedToReferent: restrictedToReferent ? "1" : "" };
  const guardianGiven = Boolean(values["legalGuardian.name"] || values["legalGuardian.phone"] || values["legalGuardian.email"]);

  const input: NewStudentInput = {
    firstName: values.firstName,
    lastName: values.lastName,
    birthDate: values.birthDate,
    birthPlace: values.birthPlace || null,
    gender: values.gender as StudentProfile["gender"],
    neph: values.neph || null,
    email: values.email,
    phone: values.phone,
    phoneSecondary: values.phoneSecondary || null,
    address: { line1: values["address.line1"], postalCode: values["address.postalCode"], city: values["address.city"] },
    office: values.office,
    training: values.training as TrainingProfile,
    gearbox: values.gearbox as TrainingGearbox,
    studentType: values.studentType as StudentProfile["studentType"],
    financer: values.financer,
    accelerated,
    legalGuardian: guardianGiven
      ? { name: values["legalGuardian.name"], phone: values["legalGuardian.phone"], email: values["legalGuardian.email"] }
      : null,
    referentInstructorId: values.referentInstructorId,
    restrictedToReferent,
    availabilities: [],
    packageId: values.packageId,
  };

  let result: Awaited<ReturnType<typeof createStudent>>;
  try {
    const prospect = read(formData, "prospect");
    result = await createStudent(input, ID.test(prospect) ? prospect : undefined);
  } catch (error) {
    unstable_rethrow(error);
    return { status: "error", code: "reseau", message: NETWORK_ERROR, values: kept, attempt };
  }
  if (!result.ok) {
    return { status: "error", code: result.code, message: result.error, fieldErrors: result.fieldErrors, values: kept, attempt };
  }
  // « Inscrire puis créer le contrat »: back to the quote, now the student's. If it could not be
  // attached (already another student's), the enrolment stands and the file opens as usual.
  const quote = read(formData, "quote");
  if (DOCUMENT_NUMBER_PATTERN.test(quote)) {
    const attached = await attachQuoteToStudent(quote, result.data.studentId).catch((error: unknown) => {
      unstable_rethrow(error);
      return { ok: false };
    });
    if (attached.ok) redirect(`${staffDocumentHref(quote)}?inscrit=1`);
  }
  // The file opens with « Élève inscrit · étape suivante : créer son contrat » (C2).
  redirect(`/gestion/eleves/${result.data.studentId}?inscrit=1`);
}
