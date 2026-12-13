"use server";

import { refresh } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { prepareStudentReminder } from "@/lib/api/gestion";
import { reminderReasons, type ReminderChannel, type ReminderReason } from "@/lib/student-reminders";
import type { StudentFileActionState } from "./action-state";

function read(formData: FormData, key: string) {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
}

export async function prepareStudentReminderAction(
  previous: StudentFileActionState,
  formData: FormData,
): Promise<StudentFileActionState> {
  const attempt = (previous.attempt ?? 0) + 1;
  const studentId = read(formData, "studentId");
  const reason = read(formData, "reason");
  const channel = read(formData, "channel");
  if (!/^[\w-]{1,64}$/.test(studentId)) return { status: "error", code: "invalide", message: "Élève introuvable.", attempt };
  if (!reminderReasons.includes(reason as ReminderReason)) return { status: "error", code: "invalide", message: "Choisissez un motif de relance.", attempt };
  if (channel !== "E-mail" && channel !== "SMS") return { status: "error", code: "invalide", message: "Choisissez un canal disponible.", attempt };

  try {
    const result = await prepareStudentReminder(studentId, {
      reason: reason as ReminderReason,
      channel: channel as ReminderChannel,
      message: read(formData, "message"),
      comment: read(formData, "comment"),
    });
    if (!result.ok) return { status: "error", code: result.code, message: result.error, attempt };
    refresh();
    return { status: "success", message: "Relance enregistrée comme préparée. L’envoi reste à confirmer dans votre messagerie.", attempt };
  } catch (error) {
    unstable_rethrow(error);
    return { status: "error", code: "reseau", message: "La relance n’a pas pu être enregistrée. Réessayez.", attempt };
  }
}
