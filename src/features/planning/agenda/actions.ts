"use server";

import { refresh } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import {
  cancelLessonByStaff,
  checkLessonDraft,
  createLesson,
  createLessons,
  declarePresence,
  deleteLesson,
  findFreeSlots,
  getPlanning,
  getLessonIcs,
  getLessonSmsText,
  getStaffNow,
  getStaffUser,
  moveLesson,
  reviewLessonRequest,
  updateLesson,
} from "@/lib/api/gestion";
import { recordExamResult } from "@/lib/api/tableau-de-bord";
import { dayKey, formatDateLong, formatTime } from "@/lib/format";
import { addDays, parisDateTime } from "@/lib/paris-time";
import { can } from "@/lib/permissions";
import { STAFF_CANCEL_REASONS } from "@/lib/planning-motifs";
import type { ActionResult, DayMoment, LessonDraft, LessonType, PlanningResult, StaffCancelReason } from "@/lib/types";
import type {
  AgendaActionState,
  LessonDraftCheckState,
  LessonFormState,
  LessonIcsState,
  LessonSmsState,
  SlotFinderState,
} from "./agenda-state";

// Ids are opaque to the UI: only check they look like ids before calling the API.
const ID = /^[\w:.-]{1,160}$/;
const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;
const TYPES: LessonType[] = ["conduite", "code", "examen_blanc", "examen"];
const DURATIONS = [1, 1.5, 2];

const NETWORK_ERROR = "Le serveur n'a pas répondu. Vérifiez votre connexion puis réessayez.";

/** Finds the next (or most recent) appointment for the planning toolbar's student search. */
export async function findStudentLessonAction(query: string, includeCancelled = false): Promise<{ date: string; lessonId: string } | null> {
  const normalized = query.trim().toLocaleLowerCase("fr");
  if (normalized.length < 2 || normalized.length > 120) return null;

  try {
    const nowIso = await getStaffNow();
    const now = Date.parse(nowIso);
    const planning = await getPlanning(
      new Date(now - 62 * 24 * 60 * 60 * 1000).toISOString(),
      new Date(now + 62 * 24 * 60 * 60 * 1000).toISOString(),
    );
    const matches = planning.lessons
      .filter((lesson) => (includeCancelled || lesson.status !== "annule" || lesson.noShow) && `${lesson.student.firstName} ${lesson.student.lastName}`.toLocaleLowerCase("fr").includes(normalized))
      .sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
    if (matches.length === 0) return null;
    const next = matches.find((lesson) => Date.parse(lesson.start) >= now) ?? matches[matches.length - 1];
    return { date: next.start.slice(0, 10), lessonId: next.id };
  } catch {
    return null;
  }
}

function read(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
}

type Failure = Extract<ActionResult<unknown>, { ok: false }> & Partial<Extract<PlanningResult, { ok: false }>>;

/**
 * D03: a right withdrawn while the page was open. The API refused the action (`interdit`): re-render
 * the page so it reads the rights again and hides the controls that no longer apply; the caller keeps
 * the explanation in its state. Same for a lesson deleted meanwhile in another session
 * (`introuvable`): its card and sheet go away.
 */
function refreshIfRefused(code: string | undefined): void {
  if (code === "interdit" || code === "introuvable") refresh();
}

/** Error state of a refused mutation (refreshes the page when the refusal is a missing right). */
function failure(result: Failure, attempt: number): AgendaActionState {
  refreshIfRefused(result.code);
  const issues = result.issues;
  if (issues && issues.length > 0) {
    const conflicts = issues.filter((issue) => issue.blocking).map((issue) => issue.message);
    return { status: "error", code: result.code, message: result.error, issues, conflicts, fieldErrors: result.fieldErrors, attempt };
  }
  // The old creation form: one conflict per line.
  if (result.code === "conflit") {
    return { status: "error", code: "conflit", message: "Ce créneau est en conflit.", conflicts: result.error.split("\n"), attempt };
  }
  return { status: "error", code: result.code, message: result.error, fieldErrors: result.fieldErrors, attempt };
}

/** "le lundi 2 novembre à 18:00" */
const when = (iso: string) => `le ${formatDateLong(iso).toLowerCase()} à ${formatTime(iso)}`;

/** Light shape check of a draft coming from the client; the API validates every field. */
function isDraft(value: unknown): value is LessonDraft {
  if (typeof value !== "object" || value === null) return false;
  const draft = value as Partial<LessonDraft>;
  return Array.isArray(draft.motifs) && typeof draft.date === "string" && typeof draft.startTime === "string";
}

function parseDraft(raw: string): LessonDraft | null {
  if (!raw || raw.length > 4000) return null;
  try {
    const value: unknown = JSON.parse(raw);
    return isDraft(value) ? value : null;
  } catch {
    return null;
  }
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
      const result = await moveLesson(lessonId, { start, instructorId });
      if (!result.ok) return failure(result, attempt);
      refresh();
      return { status: "success", message: result.data.message, attempt };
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

/**
 * Drag and drop: moves a lesson to `start` (ISO) and, when `instructorId` is given (day view
 * column), to that instructor (null: « En Salle »). No forcing: on a refusal (`issues`), the UI
 * offers « Modifier le rendez-vous ».
 */
export async function moveLessonAction(lessonId: string, start: string, instructorId?: string | null): Promise<AgendaActionState> {
  if (!ID.test(lessonId) || Number.isNaN(Date.parse(start)) || (instructorId != null && !ID.test(instructorId))) {
    return { status: "error", code: "invalide", message: "Ce déplacement n'est pas possible." };
  }
  try {
    const result = await moveLesson(lessonId, instructorId === undefined ? { start } : { start, instructorId });
    if (!result.ok) return failure(result, 1);
    refresh();
    return { status: "success", message: result.data.message };
  } catch (error) {
    unstable_rethrow(error);
    return { status: "error", code: "reseau", message: NETWORK_ERROR };
  }
}

/** Redimensionne rapidement un rendez-vous depuis sa poignée de grille. */
export async function resizeLessonAction(lessonId: string, draft: LessonDraft): Promise<AgendaActionState> {
  if (!ID.test(lessonId) || !isDraft(draft) || !Number.isInteger(draft.durationMinutes)) {
    return { status: "error", code: "invalide", message: "Ce redimensionnement n'est pas possible." };
  }
  try {
    const result = await updateLesson(lessonId, draft);
    if (!result.ok) return failure(result, 1);
    refresh();
    return { status: "success", message: result.data.message };
  } catch (error) {
    unstable_rethrow(error);
    return { status: "error", code: "reseau", message: NETWORK_ERROR };
  }
}

/**
 * « Vérifier la disponibilité »: a read the booking form calls on every change (nothing is
 * written; the page is only refreshed when a right was withdrawn, D03). `lessonId`: the lesson
 * being edited or replanned.
 */
export async function checkLessonDraftAction(draft: LessonDraft, lessonId?: string): Promise<LessonDraftCheckState> {
  if (!isDraft(draft) || (lessonId !== undefined && !ID.test(lessonId))) {
    return { status: "error", code: "invalide", message: "Complétez le formulaire." };
  }
  try {
    const result = await checkLessonDraft(draft, lessonId ? { lessonId } : {});
    if (!result.ok) {
      refreshIfRefused(result.code);
      return { status: "error", code: result.code, message: result.error, fieldErrors: result.fieldErrors };
    }
    return { status: "success", check: result.data };
  } catch (error) {
    unstable_rethrow(error);
    return { status: "error", code: "reseau", message: NETWORK_ERROR };
  }
}

/**
 * The booking form (useActionState). Fields: `draft` (JSON of LessonDraft), `lessonId` (empty:
 * creation, single or weekly series) and `mode` ("edit" | "replan", ignored on a creation).
 */
export async function saveLessonFormAction(prev: LessonFormState, formData: FormData): Promise<LessonFormState> {
  const attempt = (prev.attempt ?? 0) + 1;
  const draft = parseDraft(read(formData, "draft"));
  const lessonId = read(formData, "lessonId");
  if (!draft) return { status: "error", code: "invalide", message: "Complétez le formulaire.", attempt };
  if (lessonId && !ID.test(lessonId)) return { status: "error", code: "introuvable", message: "Ce rendez-vous n'existe plus.", attempt };
  try {
    const result = lessonId ? await updateLesson(lessonId, draft) : await createLessons(draft);
    if (!result.ok) return failure(result, attempt);
    refresh();
    return { status: "success", message: result.data.message, saved: result.data, attempt };
  } catch (error) {
    unstable_rethrow(error);
    return { status: "error", code: "reseau", message: NETWORK_ERROR, attempt };
  }
}

/** « Annuler la séance »: fields `lessonId`, `reason` (vehicule | moniteur | eleve | meteo | autre), `comment`. */
export async function cancelLessonAction(prev: AgendaActionState, formData: FormData): Promise<AgendaActionState> {
  const attempt = (prev.attempt ?? 0) + 1;
  const lessonId = read(formData, "lessonId");
  const kind = read(formData, "reason") as StaffCancelReason;
  const comment = read(formData, "comment");
  if (!ID.test(lessonId)) return { status: "error", code: "introuvable", message: "Ce rendez-vous n'existe plus.", attempt };
  if (!STAFF_CANCEL_REASONS.includes(kind)) {
    return { status: "error", code: "invalide", message: "Vérifiez les champs signalés.", fieldErrors: { reason: "Choisissez un motif d'annulation." }, attempt };
  }
  try {
    const result = await cancelLessonByStaff(lessonId, { kind, comment });
    if (!result.ok) return failure(result, attempt);
    refresh();
    return { status: "success", message: result.data.message, attempt };
  } catch (error) {
    unstable_rethrow(error);
    return { status: "error", code: "reseau", message: NETWORK_ERROR, attempt };
  }
}

/** « Supprimer » (erreur de saisie, after a confirmation): field `lessonId`. */
export async function deleteLessonAction(prev: AgendaActionState, formData: FormData): Promise<AgendaActionState> {
  const attempt = (prev.attempt ?? 0) + 1;
  const lessonId = read(formData, "lessonId");
  if (!ID.test(lessonId)) return { status: "error", code: "introuvable", message: "Ce rendez-vous n'existe plus.", attempt };
  try {
    const result = await deleteLesson(lessonId);
    if (!result.ok) return failure(result, attempt);
    refresh();
    return { status: "success", message: result.data.message, attempt };
  } catch (error) {
    unstable_rethrow(error);
    return { status: "error", code: "reseau", message: NETWORK_ERROR, attempt };
  }
}

const PRESENCES = ["signee", "absent", "corriger", "excusee"] as const;

/**
 * « Confirmer la séance signée » / « Marquer absent » / « Absence excusée » / « Corriger : présent »:
 * fields `lessonId`, `presence`, and for an absence `reason` and `seen` (the status shown).
 * `chargedHours` in the state.
 */
export async function declarePresenceAction(prev: AgendaActionState, formData: FormData): Promise<AgendaActionState> {
  const attempt = (prev.attempt ?? 0) + 1;
  const lessonId = read(formData, "lessonId");
  const presence = read(formData, "presence") as (typeof PRESENCES)[number];
  if (!ID.test(lessonId) || !PRESENCES.includes(presence)) {
    return { status: "error", code: "invalide", message: "Action impossible sur ce rendez-vous.", attempt };
  }
  try {
    const result = await declarePresence(lessonId, presence, { reason: read(formData, "reason"), seen: read(formData, "seen") || undefined });
    if (!result.ok) return failure(result, attempt);
    refresh();
    return { status: "success", message: result.data.message, chargedHours: result.data.chargedHours, attempt };
  } catch (error) {
    unstable_rethrow(error);
    return { status: "error", code: "reseau", message: NETWORK_ERROR, attempt };
  }
}

const EXAM_RESULTS = ["admis", "ajourne"] as const;

/**
 * « Résultat de l'examen » of an « Examen » RDV (D16): `result` "admis" or "ajourne" (also to
 * « Corriger » the recorded one). Needs "planning.presence".
 */
export async function recordExamResultAction(prev: AgendaActionState, formData: FormData): Promise<AgendaActionState> {
  const attempt = (prev.attempt ?? 0) + 1;
  const lessonId = read(formData, "lessonId");
  const result = read(formData, "result") as (typeof EXAM_RESULTS)[number];
  if (!ID.test(lessonId) || !EXAM_RESULTS.includes(result)) {
    return { status: "error", code: "invalide", message: "Choisissez « Admis » ou « Ajourné ».", attempt };
  }
  try {
    const recorded = await recordExamResult(lessonId, result);
    if (!recorded.ok) return failure(recorded, attempt);
    refresh();
    const label = result === "admis" ? "Admis" : "Ajourné";
    return { status: "success", message: `Résultat de l'examen enregistré : ${label}.`, attempt };
  } catch (error) {
    unstable_rethrow(error);
    return { status: "error", code: "reseau", message: NETWORK_ERROR, attempt };
  }
}

/** « Préparer un rappel SMS » (read; nothing is sent). */
export async function lessonSmsAction(lessonId: string): Promise<LessonSmsState> {
  if (!ID.test(lessonId)) return { status: "error", code: "introuvable", message: "Ce rendez-vous n'existe plus." };
  try {
    if (!can(await getStaffUser(), "planning.exporter")) {
      refreshIfRefused("interdit");
      return { status: "error", code: "interdit", message: "Vous n'avez pas le droit de préparer un rappel SMS." };
    }
    const reminder = await getLessonSmsText(lessonId);
    if (!reminder) {
      refreshIfRefused("introuvable");
      return { status: "error", code: "introuvable", message: "Ce rendez-vous n'existe plus." };
    }
    return { status: "success", reminder };
  } catch (error) {
    unstable_rethrow(error);
    return { status: "error", code: "reseau", message: NETWORK_ERROR };
  }
}

/** « Exporter vers l'agenda » (read): the .ics content; the client saves it as a file. */
export async function lessonIcsAction(lessonId: string): Promise<LessonIcsState> {
  if (!ID.test(lessonId)) return { status: "error", code: "introuvable", message: "Ce rendez-vous n'existe plus." };
  try {
    if (!can(await getStaffUser(), "planning.exporter")) {
      refreshIfRefused("interdit");
      return { status: "error", code: "interdit", message: "Vous n'avez pas le droit d'exporter un rendez-vous." };
    }
    const file = await getLessonIcs(lessonId);
    if (!file) {
      refreshIfRefused("introuvable");
      return { status: "error", code: "introuvable", message: "Ce rendez-vous n'existe plus." };
    }
    return { status: "success", file };
  } catch (error) {
    unstable_rethrow(error);
    return { status: "error", code: "reseau", message: NETWORK_ERROR };
  }
}

/**
 * A request « À confirmer » (fields `lessonId`, `status` = "accepte" | "refuse"): confirm it, as the
 * instructor would, or refuse it. Nothing else: a Server Action is a public endpoint, and the staff
 * cancels through cancelLessonAction (motif, never charged, P1 / V-3) and declares a presence
 * through declarePresenceAction (once the lesson has started, F-6). Any other status: "invalide".
 */
export async function lessonStatusAction(prev: AgendaActionState, formData: FormData): Promise<AgendaActionState> {
  const attempt = (prev.attempt ?? 0) + 1;
  const lessonId = read(formData, "lessonId");
  const status = read(formData, "status");
  if (!ID.test(lessonId) || (status !== "accepte" && status !== "refuse")) {
    return { status: "error", code: "invalide", message: "Action impossible sur ce RDV.", attempt };
  }

  try {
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
      refreshIfRefused("interdit");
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
