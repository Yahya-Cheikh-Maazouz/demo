"use server";

import { refresh } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { createLesson, findFreeSlots, getStaffNow, getStaffUser, moveLesson, reviewLessonRequest, setLessonStatus } from "@/lib/api/gestion";
import { dayKey, formatDateLong, formatHours, formatTime } from "@/lib/format";
import { addDays, parisDateTime } from "@/lib/paris-time";
import { can } from "@/lib/permissions";
import type { ActionResult, DayMoment, Lesson, LessonType } from "@/lib/types";
import type { AgendaActionState, SlotFinderState } from "./agenda-state";

// Ids are opaque to the UI: only check they look like ids before calling the API.
const ID = /^[\w:.-]{1,160}$/;
const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;
const TYPES: LessonType[] = ["conduite", "code", "examen_blanc", "examen"];
const DURATIONS = [1, 1.5, 2];

const NETWORK_ERROR = "Le serveur n'a pas répondu. Vérifiez votre connexion puis réessayez.";

function read(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
}

function failure<T>(result: Extract<ActionResult<T>, { ok: false }>, attempt: number): AgendaActionState {
  if (result.code === "conflit") {
    return { status: "error", code: "conflit", message: "Ce créneau est en conflit.", conflicts: result.error.split("\n"), attempt };
  }
  return { status: "error", code: result.code, message: result.error, attempt };
}

/** "le lundi 2 novembre à 18:00" */
const when = (iso: string) => `le ${formatDateLong(iso).toLowerCase()} à ${formatTime(iso)}`;

/** A moved confirmed lesson shows « Déplacé » to the student until they acknowledge the new time. */
function movedMessage(lesson: Lesson): string {
  const unseen = lesson.rescheduled && lesson.rescheduled.acknowledgedAt === null;
  return `RDV déplacé ${when(lesson.start)}.${unseen ? " L'élève voit « Déplacé » jusqu'à ce qu'il confirme le nouvel horaire." : ""}`;
}

/**
 * Creates a lesson, or moves it when `lessonId` is set. The "Forcer" submit button sends force=1
 * (the API only accepts it from someone with "planning.forcer").
 */
export async function saveLessonAction(prev: AgendaActionState, formData: FormData): Promise<AgendaActionState> {
  const attempt = (prev.attempt ?? 0) + 1;
  const lessonId = read(formData, "lessonId");
  const date = read(formData, "date");
  const time = read(formData, "time");
  const instructorId = read(formData, "instructorId");
  const force = read(formData, "force") === "1";

  if (!DAY_KEY.test(date) || !TIME.test(time)) {
    return { status: "error", code: "date_invalide", message: "Choisissez une date et une heure.", attempt };
  }
  if (!ID.test(instructorId)) {
    return { status: "error", code: "moniteur", message: "Choisissez un moniteur.", attempt };
  }
  const [hour, minute] = time.split(":").map(Number);
  const start = parisDateTime(date, hour, minute).toISOString();

  try {
    if (lessonId) {
      if (!ID.test(lessonId)) return { status: "error", code: "introuvable", message: "Ce RDV est introuvable.", attempt };
      const result = await moveLesson(lessonId, { start, instructorId }, { force });
      if (!result.ok) return failure(result, attempt);
      refresh();
      return { status: "success", message: movedMessage(result.data.lesson), attempt };
    }

    const studentId = read(formData, "studentId");
    const type = read(formData, "type") as LessonType;
    const vehicle = read(formData, "vehicleId");
    const duration = Number(read(formData, "duration"));
    if (!ID.test(studentId)) return { status: "error", code: "eleve", message: "Choisissez un élève.", attempt };
    if (!TYPES.includes(type)) return { status: "error", code: "type", message: "Choisissez le type de RDV.", attempt };
    if (!DURATIONS.includes(duration)) return { status: "error", code: "duree", message: "Choisissez une durée.", attempt };
    if (vehicle !== "auto" && vehicle !== "aucun" && !ID.test(vehicle)) {
      return { status: "error", code: "vehicule", message: "Choisissez un véhicule.", attempt };
    }

    const result = await createLesson(
      {
        studentId,
        type,
        instructorId,
        vehicleId: vehicle === "aucun" ? null : vehicle,
        start,
        durationHours: duration,
      },
      { force },
    );
    if (!result.ok) return failure(result, attempt);
    refresh();
    return {
      status: "success",
      message: result.data.pendingPayment
        ? `RDV enregistré ${when(start)}. L'élève n'a pas assez d'heures payées : il est en attente de paiement.`
        : `RDV enregistré ${when(start)}.`,
      attempt,
    };
  } catch (error) {
    unstable_rethrow(error);
    return { status: "error", code: "reseau", message: NETWORK_ERROR, attempt };
  }
}

/** Drag and drop: moves a lesson to `start` (ISO) with `instructorId`. */
export async function moveLessonAction(
  lessonId: string,
  start: string,
  instructorId: string,
  force: boolean,
): Promise<AgendaActionState> {
  if (!ID.test(lessonId) || !ID.test(instructorId) || Number.isNaN(Date.parse(start))) {
    return { status: "error", code: "invalide", message: "Ce déplacement n'est pas possible." };
  }
  try {
    const result = await moveLesson(lessonId, { start, instructorId }, { force: force === true });
    if (!result.ok) return failure(result, 1);
    refresh();
    return { status: "success", message: movedMessage(result.data.lesson) };
  } catch (error) {
    unstable_rethrow(error);
    return { status: "error", code: "reseau", message: NETWORK_ERROR };
  }
}

/** status=effectue, status=annule, or status=absent (no-show: cancelled and charged). */
export async function lessonStatusAction(prev: AgendaActionState, formData: FormData): Promise<AgendaActionState> {
  const attempt = (prev.attempt ?? 0) + 1;
  const lessonId = read(formData, "lessonId");
  const status = read(formData, "status");
  if (!ID.test(lessonId) || !["effectue", "annule", "absent", "accepte", "refuse"].includes(status)) {
    return { status: "error", code: "invalide", message: "Action impossible sur ce RDV.", attempt };
  }

  try {
    // A student's request: confirm it (as the instructor would) or refuse it.
    if (status === "accepte" || status === "refuse") {
      const result = await reviewLessonRequest(lessonId, status);
      if (!result.ok) return failure(result, attempt);
      refresh();
      const message =
        status === "refuse"
          ? "Demande refusée. Le créneau est libéré et l'élève prévenu."
          : result.data.lesson.status === "attente_paiement"
            ? "Demande confirmée. Le solde de l'élève ne la couvre pas : elle attend son paiement."
            : "Demande confirmée. L'élève est prévenu.";
      return { status: "success", message, attempt };
    }

    const result = await setLessonStatus(lessonId, status === "effectue" ? "effectue" : "annule", {
      noShow: status === "absent",
    });
    if (!result.ok) return failure(result, attempt);
    refresh();
    const charged = result.data.chargedHours;
    const message =
      status === "effectue"
        ? "Leçon marquée comme effectuée."
        : status === "absent"
          ? `Absence enregistrée : ${formatHours(charged)} ${charged > 1 ? "décomptées" : "décomptée"} du solde de l'élève.`
          : charged > 0
            ? `RDV annulé (annulation tardive) : ${formatHours(charged)} ${charged > 1 ? "décomptées" : "décomptée"} du solde.`
            : "RDV annulé. Le créneau est libéré.";
    return { status: "success", message, attempt };
  } catch (error) {
    unstable_rethrow(error);
    return { status: "error", code: "reseau", message: NETWORK_ERROR, attempt };
  }
}

const MOMENTS: DayMoment[] = ["matin", "apres-midi", "soir"];
/** Longest search: 31 days, both included. */
const MAX_SEARCH_DAYS = 31;

/**
 * "Trouver un créneau": free slots of the instructors for the criteria of the form (moniteur, du,
 * au, duree, vehicule, moment, eleve). A read: nothing is booked here, "Réserver" opens the
 * creation form prefilled.
 */
export async function findFreeSlotsAction(prev: SlotFinderState, formData: FormData): Promise<SlotFinderState> {
  const attempt = (prev.attempt ?? 0) + 1;
  const instructor = read(formData, "moniteur");
  const from = read(formData, "du");
  const to = read(formData, "au");
  const duration = Number(read(formData, "duree"));
  const vehicle = read(formData, "vehicule");
  const moment = read(formData, "moment");
  const student = read(formData, "eleve");

  try {
    const [user, now] = await Promise.all([getStaffUser(), getStaffNow()]);
    if (!can(user, "planning.voir")) {
      return { status: "error", code: "interdit", message: "Vous n'avez pas accès au planning.", attempt };
    }
    const today = dayKey(now);
    const fieldErrors: Record<string, string> = {};
    if (!DAY_KEY.test(from)) fieldErrors.du = "Choisissez le premier jour.";
    if (!DAY_KEY.test(to)) fieldErrors.au = "Choisissez le dernier jour.";
    else if (to < today) fieldErrors.au = "Cette période est passée : choisissez des jours à venir.";
    else if (DAY_KEY.test(from) && to < from) fieldErrors.au = "Le dernier jour doit suivre le premier.";
    else if (DAY_KEY.test(from) && to > addDays(from < today ? today : from, MAX_SEARCH_DAYS - 1)) {
      fieldErrors.au = `Cherchez sur ${MAX_SEARCH_DAYS} jours au plus.`;
    }
    if (!DURATIONS.includes(duration)) fieldErrors.duree = "Choisissez une durée.";
    if (instructor !== "tous" && !ID.test(instructor)) fieldErrors.moniteur = "Choisissez un moniteur.";
    if (vehicle !== "tous" && !ID.test(vehicle)) fieldErrors.vehicule = "Choisissez un véhicule.";
    if (moment !== "tous" && !MOMENTS.includes(moment as DayMoment)) fieldErrors.moment = "Choisissez un moment de la journée.";
    if (student !== "" && !ID.test(student)) fieldErrors.eleve = "Choisissez un élève.";
    if (Object.keys(fieldErrors).length > 0) {
      return { status: "error", code: "invalide", message: "Vérifiez les critères de la recherche.", fieldErrors, attempt };
    }

    const result = await findFreeSlots({
      instructorId: instructor === "tous" ? null : instructor,
      from,
      to,
      durationHours: duration,
      vehicle,
      moment: moment === "tous" ? null : (moment as DayMoment),
      studentId: student || null,
    });
    return { status: "success", result, attempt };
  } catch (error) {
    unstable_rethrow(error);
    return { status: "error", code: "reseau", message: NETWORK_ERROR, attempt };
  }
}
