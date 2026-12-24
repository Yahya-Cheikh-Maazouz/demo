"use server";

import { refresh } from "next/cache";
import { redirect, unstable_rethrow } from "next/navigation";
import { updateStudent } from "@/lib/api/gestion";
import type { StudentInput } from "@/lib/types";
import type { NewStudentActionState } from "./action-state";
import { readPhoto, readStudentForm } from "./student-form-data";

export async function updateStudentAction(previous: NewStudentActionState, formData: FormData): Promise<NewStudentActionState> {
  const attempt = (previous.attempt ?? 0) + 1;
  const { values, input } = readStudentForm(formData);
  const id = values.studentId ?? "";
  if (!/^[\w-]{1,64}$/.test(id)) return { status: "error", code: "invalide", message: "Élève introuvable.", values, attempt };
  try {
    const result = await updateStudent(id, { ...input, nephStatus: values.nephStatus as StudentInput["nephStatus"], photo: await readPhoto(formData) });
    if (!result.ok) return { status: "error", code: result.code, message: result.error, fieldErrors: result.fieldErrors, values, attempt };
    refresh();
    redirect(`/gestion/eleves/${id}?updated=1`);
  } catch (error) {
    unstable_rethrow(error);
    return { status: "error", code: "reseau", message: "La fiche n’a pas pu être enregistrée. Réessayez.", values, attempt };
  }
}
