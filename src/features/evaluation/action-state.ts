// State returned by « Terminer mon évaluation » to useActionState. Kept out of actions.ts because
// a "use server" file may only export async functions.

/** Hidden inputs of the final form are named "reponse:<question id>". */
export const ANSWER_PREFIX = "reponse:";

export type EvaluationSubmitState = {
  status: "idle" | "success" | "error";
  /** API error code: "incomplet", "deja_terminee", "lecture_seule"… */
  code?: string;
  /** Ready to display. */
  message?: string;
  /** "incomplet": keyed by question id. */
  fieldErrors?: Record<string, string>;
  /** Incremented on every submit: keys the form and closes the confirmation dialog. */
  attempt?: number;
};

export const INITIAL_EVALUATION_STATE: EvaluationSubmitState = { status: "idle" };
