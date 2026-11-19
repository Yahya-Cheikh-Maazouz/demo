// State returned by the staff evaluation Server Actions (actions.ts) to useActionState. Kept out
// of actions.ts because a "use server" file may only export async functions.

export type StaffEvaluationActionState = {
  status: "idle" | "success" | "error";
  /** API error code: "interdit", "introuvable", "etat", "invalide", "lecture_seule"… */
  code?: string;
  message?: string;
  /** Keyed by the form's field names, which follow the API's keys ("practical.habiletes", "finalHours", "comment", "reason"). */
  fieldErrors?: Record<string, string>;
  /** Incremented on every submit: keys the controlled forms (React resets them after an action) and the notices. */
  attempt?: number;
};

export const INITIAL_STAFF_EVALUATION_STATE: StaffEvaluationActionState = { status: "idle" };
