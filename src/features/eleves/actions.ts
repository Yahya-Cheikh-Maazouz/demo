"use server";

import { refresh } from "next/cache";
import { redirect, unstable_rethrow } from "next/navigation";
import { DOCUMENT_NUMBER_PATTERN, staffDocumentHref } from "@/features/administratif/devis/meta";
import { attachQuoteToStudent, createStudent, setStudentArchived } from "@/lib/api/gestion";
import type { NewStudentInput } from "@/lib/types";
import type { NewStudentActionState, StudentFileActionState } from "./action-state";
import { readPhoto, readStudentForm } from "./student-form-data";

const ID = /^[\w:.-]{1,160}$/;
const NETWORK_ERROR = "Le serveur n'a pas répondu. Vérifiez votre connexion puis réessayez.";

function read(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value.trim() : "";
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

/**
 * Enrols a student (formation B, AAC or CS chosen here, client's PDF 4.A), then says « Création terminée ».
 * The API validates every field; its messages come back by field name.
 */
export async function createStudentAction(prev: NewStudentActionState, formData: FormData): Promise<NewStudentActionState> {
  const attempt = (prev.attempt ?? 0) + 1;
  const { values, input } = readStudentForm(formData);

  let result: Awaited<ReturnType<typeof createStudent>>;
  try {
    const prospect = read(formData, "prospect");
    result = await createStudent({
      ...input, availabilities: [], enrolledOn: read(formData, "enrolledOn"), lodged: read(formData, "lodged") === "1",
      initialState: read(formData, "initialState") as NewStudentInput["initialState"], photo: await readPhoto(formData),
    }, ID.test(prospect) ? prospect : undefined);
  } catch (error) {
    unstable_rethrow(error);
    return { status: "error", code: "reseau", message: NETWORK_ERROR, values, attempt };
  }
  if (!result.ok) {
    return { status: "error", code: result.code, message: result.error, fieldErrors: result.fieldErrors, values, attempt };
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
  // « Création terminée »: the staff chooses where to go on.
  redirect(`/gestion/eleves/nouveau?cree=${encodeURIComponent(result.data.studentId)}`);
}
