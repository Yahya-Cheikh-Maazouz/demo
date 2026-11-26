// States returned by the Bureau's Server Actions to useActionState, and the limits the forms show.
// Kept out of actions.ts because a "use server" file may only export async functions.

import type { InstructorActionState } from "@/features/moniteur/action-state";

export type PreparationField = "objective" | "notes";
export type PreparationActionState = InstructorActionState & { fieldErrors?: Partial<Record<PreparationField, string>> };
export const INITIAL_PREPARATION_STATE: PreparationActionState = { status: "idle" };

export type RequestField = "kind" | "studentId" | "date" | "startTime" | "endTime" | "object" | "details";
export type RequestActionState = InstructorActionState & { fieldErrors?: Partial<Record<RequestField, string>> };
export const INITIAL_REQUEST_STATE: RequestActionState = { status: "idle" };

export type ObservationField = "tags" | "text";
export type ObservationActionState = InstructorActionState & { fieldErrors?: Partial<Record<ObservationField, string>> };
export const INITIAL_OBSERVATION_STATE: ObservationActionState = { status: "idle" };

/** Limits checked by the API (src/lib/mock/instructor-office.ts), shown as counters. */
export const OBJECTIVE_MAX = 300;
export const NOTES_MAX = 2000;
export const REQUEST_OBJECT_MAX = 120;
export const REQUEST_DETAILS_MAX = 1000;

/** Half hours offered by the request form, as the API accepts them (06:00 to 22:00). */
export const HALF_HOURS: string[] = Array.from({ length: 33 }, (_, i) => {
  const minutes = 6 * 60 + i * 30;
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
});
