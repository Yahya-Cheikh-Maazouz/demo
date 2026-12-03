// State returned by the staff planning Server Actions. Kept out of actions.ts because a
// "use server" file may only export async functions.

import type { FreeSlotResult, LessonDraftCheck, LessonIcsFile, LessonSmsReminder, PlanningIssue, SavedLessons } from "@/lib/types";

export type AgendaActionState = {
  status: "idle" | "success" | "error";
  /**
   * API error code: "invalide", "interdit", "lecture_seule", "introuvable", "non_modifiable",
   * "reseau", or the kind of the first blocking issue ("conflit", "indisponibilite", "plafond",
   * "qualification", "financiere"), "formation_suspendue", "pas_commence", "a_confirmer"…
   */
  code?: string;
  /** Ready-to-display message (success or error). */
  message?: string;
  /** The blocking issues' messages (kept for the old move dialog; new UI: use `issues`). */
  conflicts?: string[];
  /** Structured findings of a refusal (rules engine). */
  issues?: PlanningIssue[];
  /** Keyed by the form's field names. */
  fieldErrors?: Record<string, string>;
  /** Hours debited (> 0) or re-credited (< 0) by a presence declaration. */
  chargedHours?: number;
  /** Incremented on every submit: lets the UI react to a repeated identical result. */
  attempt?: number;
};

export const INITIAL_AGENDA_STATE: AgendaActionState = { status: "idle" };

/**
 * « Enregistrer le RDV » / « Enregistrer les modifications » / « Replanifier ». On success `saved`
 * carries what LessonFormDialog's `onSaved` needs (message, lessonId, start, instructorId, motifs).
 * `fieldErrors` is keyed by LessonDraft's names (studentId, motifs, date, startTime,
 * durationMinutes, instructorId, vehicle, meetingPoint, office, licence, series). The cancel
 * form's keys are `reason` and `comment`.
 */
export type LessonFormState = AgendaActionState & { saved?: SavedLessons };

export const INITIAL_LESSON_FORM_STATE: LessonFormState = { status: "idle" };

/** Answer of checkLessonDraftAction (a read the form calls on every change). */
export type LessonDraftCheckState =
  | { status: "success"; check: LessonDraftCheck }
  | { status: "error"; code: string; message: string; fieldErrors?: Record<string, string> };

/** « Préparer un rappel SMS » / « Exporter vers l'agenda ». */
export type LessonSmsState = { status: "success"; reminder: LessonSmsReminder } | { status: "error"; code: string; message: string };
export type LessonIcsState = { status: "success"; file: LessonIcsFile } | { status: "error"; code: string; message: string };

/** "Trouver un créneau": the last search and its free slots, or why it could not run. */
export type SlotFinderState = {
  status: "idle" | "success" | "error";
  code?: string;
  message?: string;
  /** Keyed by the form's field names (du, au…). */
  fieldErrors?: Record<string, string>;
  result?: FreeSlotResult;
  attempt?: number;
};

export const INITIAL_SLOT_FINDER_STATE: SlotFinderState = { status: "idle" };
