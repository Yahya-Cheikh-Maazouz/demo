// State returned by the « Mes réservations » Server Actions to useActionState. Kept out of
// actions.ts because a "use server" file may only export async functions.

export type ReservationField = "reason" | "comment" | "proof";

export type ReservationActionState = {
  status: "idle" | "success" | "error";
  /** API error code, e.g. "justificatif_requis", "delai_depasse", "invalide". */
  code?: string;
  /** Ready-to-display message (success or error). */
  message?: string;
  /** Late cancellation form only (code "invalide"). */
  fieldErrors?: Partial<Record<ReservationField, string>>;
  /** Incremented on every submit: key of the form, and lets the UI react to a repeated identical error. */
  attempt?: number;
};

export const INITIAL_RESERVATION_STATE: ReservationActionState = { status: "idle" };
