// States returned by the student's evaluation actions to useActionState. Kept out of actions.ts
// because a "use server" file may only export async functions.

/** Hidden inputs of the questionnaire form are named "reponse:<criterion id>". */
export const ANSWER_PREFIX = "reponse:";

/** « Calculer mon estimation »: the answers are submitted and locked. */
export type EvaluationSubmitState = {
  status: "idle" | "success" | "error";
  /** API error code: "incomplet", "deja_terminee", "lecture_seule"… */
  code?: string;
  /** Ready to display. */
  message?: string;
  /** "incomplet": keyed by the missing criterion ids. */
  fieldErrors?: Record<string, string>;
  /** Incremented on every submit: keys the form and closes the confirmation dialog. */
  attempt?: number;
};

export const INITIAL_EVALUATION_STATE: EvaluationSubmitState = { status: "idle" };

/** « Signer et valider »: the typed full name and the acknowledgement. */
export type EvaluationSignState = {
  status: "idle" | "success" | "error";
  /** API error code: "invalide", "etat", "deja_signee", "lecture_seule"… */
  code?: string;
  message?: string;
  /** "invalide": keyed "fullName" and "acknowledged". */
  fieldErrors?: Record<string, string>;
  /** What was submitted, to fill the form again after an error. */
  values?: { fullName: string; acknowledged: boolean };
  /** Incremented on every submit: keys the form (React resets it after each action). */
  attempt?: number;
};

export const INITIAL_SIGN_STATE: EvaluationSignState = { status: "idle" };
