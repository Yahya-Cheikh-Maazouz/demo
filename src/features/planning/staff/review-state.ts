// State returned by the Server Action that decides on a late-cancellation proof. Kept out of
// actions.ts because a "use server" file may only export async functions.

export type ReviewActionState = {
  status: "idle" | "success" | "error";
  /** API error code: "interdit", "introuvable", "deja_traitee", "lecture_seule"… */
  code?: string;
  message?: string;
  /** Incremented on every submit: lets the UI tell a new result from the previous one. */
  attempt?: number;
};

export const INITIAL_REVIEW_STATE: ReviewActionState = { status: "idle" };
