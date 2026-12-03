// State returned by the Server Actions of Réglages → Rôles et permissions (planning) and
// Réglages → Lieux de rendez-vous. Kept out of permissions-actions.ts because a "use server" file
// may only export async functions.

import type { MeetingPlace, PlanningRoleMatrix } from "@/lib/types";

export type RolePermissionsState = {
  status: "idle" | "success" | "error";
  /** "invalide", "interdit", "lecture_seule", "reseau". */
  code?: string;
  /** « Droits du planning enregistrés. » */
  message?: string;
  /** "gerant.planning.voir": the gérant keeps « Voir le planning »; "form": the form could not be read. */
  fieldErrors?: Record<string, string>;
  /** Success: the matrix as stored (rows with gerant/assistante, updatedBy, updatedAt). */
  matrix?: PlanningRoleMatrix;
  /** Incremented on every submit (key of the form: React resets its DOM after an action). */
  attempt?: number;
};

export const INITIAL_ROLE_PERMISSIONS_STATE: RolePermissionsState = { status: "idle" };

export type MeetingPlacesState = {
  status: "idle" | "success" | "error";
  code?: string;
  /** « Lieux de rendez-vous enregistrés. » */
  message?: string;
  /** "places.<i>.label", "places.<i>.address", "places.<i>.office", "places". */
  fieldErrors?: Record<string, string>;
  /** Success: the saved places (agencies are not in the list: they are always offered). */
  places?: MeetingPlace[];
  attempt?: number;
};

export const INITIAL_MEETING_PLACES_STATE: MeetingPlacesState = { status: "idle" };
