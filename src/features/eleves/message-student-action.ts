"use server";

import { refresh } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { sendInternalStudentMessage } from "@/lib/api/gestion";
import type { StudentFileActionState } from "./action-state";

function read(formData: FormData, key: string) {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
}

export async function messageStudentAction(
  previous: StudentFileActionState,
  formData: FormData,
): Promise<StudentFileActionState> {
  const attempt = (previous.attempt ?? 0) + 1;
  const studentId = read(formData, "studentId");
  const subject = read(formData, "subject").replace(/\s+/g, " ");
  const body = read(formData, "body").replace(/\r\n?/g, "\n");
  if (!/^[\w-]{1,64}$/.test(studentId)) return { status: "error", code: "invalide", message: "Élève introuvable.", attempt };
  if (!subject || subject.length > 120) return { status: "error", code: "invalide", message: "L'objet doit contenir de 1 à 120 caractères.", attempt };
  if (!body || body.length > 2000) return { status: "error", code: "invalide", message: "Le message doit contenir de 1 à 2 000 caractères.", attempt };
  try {
    const result = await sendInternalStudentMessage(studentId, { subject, body });
    if (!result.ok) return { status: "error", code: result.code, message: result.error, attempt };
    refresh();
    return { status: "success", message: "Message ajouté à la messagerie de l’élève. Aucun e-mail ni SMS n’a été envoyé.", attempt };
  } catch (error) {
    unstable_rethrow(error);
    return { status: "error", code: "reseau", message: "Le message n’a pas pu être enregistré. Réessayez.", attempt };
  }
}
