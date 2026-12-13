"use server";

import { refresh } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { addStudentInternalNote } from "@/lib/api/gestion";
import type { StudentFileActionState } from "./action-state";

export async function addStudentNoteAction(
  previous: StudentFileActionState,
  formData: FormData,
): Promise<StudentFileActionState> {
  const attempt = (previous.attempt ?? 0) + 1;
  const studentId = formData.get("studentId");
  const body = formData.get("body");
  if (typeof studentId !== "string" || !/^[\w-]{1,64}$/.test(studentId) || typeof body !== "string") {
    return { status: "error", code: "invalide", message: "Vérifiez les champs de la note.", attempt };
  }
  try {
    const result = await addStudentInternalNote(studentId, { body });
    if (!result.ok) return { status: "error", code: result.code, message: result.error, attempt };
    refresh();
    return { status: "success", message: "Note privée ajoutée à l’historique de l’équipe.", attempt };
  } catch (error) {
    unstable_rethrow(error);
    return { status: "error", code: "reseau", message: "La note n’a pas pu être enregistrée. Réessayez.", attempt };
  }
}
