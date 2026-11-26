"use server";

// Online-only actions of the Terrain view (M10, M11): the instructor's free slots for one of their
// active students, and the booking of one of them (« + RDV », « + Ajouter » on a free gap,
// « Planifier la prochaine leçon »). Everything else on the tablet goes through the offline queue
// (src/lib/offline). Called from code, not from forms.

import { refresh } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { bookLessonForStudent, getNextLessonSlots } from "@/lib/api/moniteur";
import { FIELD_DURATIONS } from "@/lib/pedagogy";
import type { BookingResult, SlotsResult } from "./types";

const ID = /^[\w:.-]{1,160}$/;
const MEETING_POINT_MAX = 120;
const SLOTS_ERROR = "Les créneaux libres n'ont pas pu être chargés. Réessayez dans un instant.";
const BOOKING_ERROR = "Le serveur n'a pas pu réserver ce créneau. Rien n'a été enregistré : réessayez.";

const durationOf = (value: unknown) => (typeof value === "number" && FIELD_DURATIONS.includes(value) ? value : 1);

/** Free slots of the instructor for one active student, today and the next 14 days. */
export async function nextLessonSlotsAction(studentId: string, durationHours: number): Promise<SlotsResult> {
  if (typeof studentId !== "string" || !ID.test(studentId)) return { ok: false, code: "introuvable", error: "Choisissez un élève." };
  try {
    const slots = await getNextLessonSlots(studentId, durationOf(durationHours));
    if (!slots) return { ok: false, code: "introuvable", error: "Cet élève ne fait plus partie de vos élèves actifs." };
    return { ok: true, data: slots };
  } catch (error) {
    unstable_rethrow(error);
    return { ok: false, code: "erreur", error: SLOTS_ERROR };
  }
}

/**
 * Books one of those slots (a driving lesson with the instructor, confirmed or waiting for a
 * payment). `meetingPoint`: « Lieu de rendez-vous », the usual one when empty.
 */
export async function bookLessonAction(input: { studentId: string; start: string; durationHours: number; meetingPoint: string }): Promise<BookingResult> {
  const studentId = typeof input?.studentId === "string" ? input.studentId : "";
  if (!ID.test(studentId)) return { ok: false, code: "introuvable", error: "Choisissez un élève." };
  const start = typeof input?.start === "string" ? input.start : "";
  const meetingPoint = typeof input?.meetingPoint === "string" ? input.meetingPoint.replace(/\s+/g, " ").trim() : "";
  if (meetingPoint.length > MEETING_POINT_MAX) {
    return {
      ok: false,
      code: "invalide",
      error: "Vérifiez les champs signalés.",
      fieldErrors: { meetingPoint: `Lieu de rendez-vous : ${MEETING_POINT_MAX} caractères au plus.` },
    };
  }
  try {
    const result = await bookLessonForStudent({ studentId, start, durationHours: durationOf(input?.durationHours), meetingPoint });
    // A slot taken meanwhile: the planning changed, the day shows it as it is now.
    if (result.ok || result.code === "conflit") refresh();
    return result;
  } catch (error) {
    unstable_rethrow(error);
    return { ok: false, code: "erreur", error: BOOKING_ERROR };
  }
}
