"use server";

import { refresh } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { createCodeSession, setCodeAttendance } from "@/lib/api/gestion";
import { formatDateLong, formatTime } from "@/lib/format";
import { parisDateTime } from "@/lib/paris-time";
import type { CodeAttendanceState, CodeSessionField, NewCodeSessionState } from "./action-state";

const ID = /^[\w-]{1,80}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;
const DURATIONS = [1, 1.5, 2];
const FIELDS: CodeSessionField[] = ["date", "time", "durationHours", "theme", "instructorId", "office", "room", "capacity"];
const NETWORK_ERROR = "Le serveur n'a pas répondu. Vérifiez votre connexion puis réessayez.";

function read(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value.trim() : "";
}

/** « Nouvelle séance »: date and start time in Paris, duration, theme, instructor, office, room, capacity. */
export async function createCodeSessionAction(prev: NewCodeSessionState, formData: FormData): Promise<NewCodeSessionState> {
  const attempt = (prev.attempt ?? 0) + 1;
  const values = Object.fromEntries(FIELDS.map((name) => [name, read(formData, name).slice(0, 120)])) as Record<CodeSessionField, string>;
  const durationHours = Number(values.durationHours);
  const capacity = Number(values.capacity);

  const fieldErrors: NewCodeSessionState["fieldErrors"] = {};
  if (!DATE.test(values.date)) fieldErrors.date = "Choisissez la date de la séance.";
  const time = TIME.exec(values.time);
  if (!time) fieldErrors.time = "Indiquez l'heure de début, par exemple 18:00.";
  if (!DURATIONS.includes(durationHours)) fieldErrors.durationHours = "Choisissez une durée : 1 h, 1 h 30 ou 2 h.";
  if (!values.theme) fieldErrors.theme = "Choisissez un thème.";
  if (!ID.test(values.instructorId)) fieldErrors.instructorId = "Choisissez le moniteur qui anime la séance.";
  if (!values.office) fieldErrors.office = "Choisissez une agence.";
  if (!values.room) fieldErrors.room = "Indiquez la salle.";
  if (!Number.isInteger(capacity) || capacity < 1 || capacity > 60) fieldErrors.capacity = "Indiquez un nombre de places entre 1 et 60.";
  if (Object.keys(fieldErrors).length > 0 || !time) {
    return { status: "error", code: "champs", message: "Vérifiez les champs signalés.", fieldErrors, values, attempt };
  }

  const start = parisDateTime(values.date, Number(time[1]), Number(time[2])).toISOString();
  try {
    const result = await createCodeSession({
      start,
      durationHours,
      theme: values.theme,
      instructorId: values.instructorId,
      office: values.office,
      room: values.room,
      capacity,
    });
    if (!result.ok) {
      // The API keys its errors by CodeSessionInput names: its `start` goes under the date.
      const apiErrors = result.fieldErrors ?? {};
      const mapped: NewCodeSessionState["fieldErrors"] = {};
      for (const [key, message] of Object.entries(apiErrors)) {
        if (key === "start") mapped.date = message;
        else if ((FIELDS as string[]).includes(key)) mapped[key as CodeSessionField] = message;
      }
      return { status: "error", code: result.code, message: result.error, fieldErrors: mapped, values, attempt };
    }
    refresh();
    const { session } = result.data;
    return {
      status: "success",
      message: `Séance « ${session.theme} » créée pour le ${formatDateLong(session.start).toLowerCase()} à ${formatTime(session.start)}. Elle est ouverte aux inscriptions des élèves.`,
      sessionId: session.id,
      attempt,
    };
  } catch (error) {
    unstable_rethrow(error);
    return { status: "error", code: "reseau", message: NETWORK_ERROR, values, attempt };
  }
}

/** Émargement: attendance=present|absent for one registered student of the session. */
export async function setCodeAttendanceAction(prev: CodeAttendanceState, formData: FormData): Promise<CodeAttendanceState> {
  const attempt = (prev.attempt ?? 0) + 1;
  const sessionId = read(formData, "sessionId");
  const studentId = read(formData, "studentId");
  const attendance = read(formData, "attendance");
  if (!ID.test(sessionId) || !ID.test(studentId) || (attendance !== "present" && attendance !== "absent")) {
    return { status: "error", code: "invalide", message: "Indiquez « Présent » ou « Absent ».", attempt };
  }
  try {
    const result = await setCodeAttendance(sessionId, studentId, attendance);
    if (!result.ok) return { status: "error", code: result.code, message: result.error, attempt };
    refresh();
    return { status: "success", code: attendance, message: attendance === "present" ? "Présence enregistrée." : "Absence enregistrée.", attempt };
  } catch (error) {
    unstable_rethrow(error);
    return { status: "error", code: "reseau", message: NETWORK_ERROR, attempt };
  }
}
