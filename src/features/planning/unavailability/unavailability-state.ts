// State returned by the unavailability Server Actions. Kept out of actions.ts because a
// "use server" file may only export async functions.

import type { ImpactedLesson, UnavailabilityPreview, UnavailabilityRule } from "@/lib/types";

export type UnavailabilityActionState = {
  status: "idle" | "success" | "error";
  /**
   * "invalide" (see `fieldErrors`), "confirmation_requise" (see `impacted`: show them, then submit
   * again with confirm=1), "introuvable", "interdit", "lecture_seule", "reseau".
   */
  code?: string;
  /** « Indisponibilité enregistrée. 1 RDV à replanifier. », « Règle supprimée. »… */
  message?: string;
  /**
   * Keyed by UnavailabilityRuleInput's names (resource, instructorId, vehicleId, office, motif,
   * detail, temporality, from, to, startTime, endTime, weekdays, exceptions.places,
   * exceptions.categories).
   */
  fieldErrors?: Record<string, string>;
  /** Code "confirmation_requise": the future active lessons the rule would move to « À replanifier ». */
  impacted?: ImpactedLesson[];
  /**
   * Code "confirmation_requise" in answer to a confirmation: a lesson was booked (or moved) into the
   * rule since the list was shown. Nothing was saved: show the new list and ask again.
   */
  listChanged?: boolean;
  /** Success: the lessons moved to « À replanifier ». */
  displaced?: ImpactedLesson[];
  /** Success of a save or of an activation change: the rule as stored. */
  rule?: UnavailabilityRule;
  /** Incremented on every submit (key of the form: React resets its DOM after an action). */
  attempt?: number;
};

export const INITIAL_UNAVAILABILITY_STATE: UnavailabilityActionState = { status: "idle" };

/** Answer of previewUnavailabilityAction (a read: the summary sentence and the impacted lessons). */
export type UnavailabilityPreviewState =
  | { status: "success"; preview: UnavailabilityPreview }
  | { status: "error"; code: string; message: string; fieldErrors?: Record<string, string> };
