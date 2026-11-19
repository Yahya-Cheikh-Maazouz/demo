// States returned by the code-session Server Actions (« cours de code en salle ») to useActionState.
// Kept out of the actions files because a "use server" file may only export async functions.

/** Student: « S'inscrire » / « Se désinscrire ». */
export type CodeSessionActionState = {
  status: "idle" | "success" | "error";
  /** API error code ("complet", "delai_depasse"…), or the intent that succeeded ("inscrire", "desinscrire"). */
  code?: string;
  /** Ready-to-display message (success or error). */
  message?: string;
  /** Incremented on every submit: lets the UI react to a repeated identical result. */
  attempt?: number;
};

export const INITIAL_CODE_SESSION_STATE: CodeSessionActionState = { status: "idle" };

/** Fields of the « Nouvelle séance » form (the API's `start` error is shown under `date`). */
export type CodeSessionField = "date" | "time" | "durationHours" | "theme" | "instructorId" | "office" | "room" | "capacity";

/** Staff: « Nouvelle séance ». The values sent come back so the form keeps them after an error. */
export type NewCodeSessionState = {
  status: "idle" | "success" | "error";
  /** API error code: "invalide", "conflit", "interdit", "lecture_seule"… */
  code?: string;
  message?: string;
  fieldErrors?: Partial<Record<CodeSessionField, string>>;
  values?: Partial<Record<CodeSessionField, string>>;
  /** Id of the session just created, for the link to its attendance sheet. */
  sessionId?: string;
  attempt?: number;
};

export const INITIAL_NEW_CODE_SESSION_STATE: NewCodeSessionState = { status: "idle" };

/** Staff: one line of the attendance sheet (émargement). */
export type CodeAttendanceState = {
  status: "idle" | "success" | "error";
  code?: string;
  message?: string;
  attempt?: number;
};

export const INITIAL_CODE_ATTENDANCE_STATE: CodeAttendanceState = { status: "idle" };

/**
 * What the action cell of a session offers the student, computed on the server from the API's
 * `now` (never from the device clock):
 * - "inscrire": « S'inscrire »
 * - "complet": « Complet » (disabled)
 * - "commencee": the session has started, it can no longer be joined
 * - "indisponible": read-only space, not registered (no button)
 * - "inscrit": « Inscrit » + « Se désinscrire » (before unregisterUntil)
 * - "inscrit_clos": « Inscrit » + « Désinscription close »
 * - "inscrit_lecture_seule": « Inscrit » only (read-only space)
 */
export type CodeSessionActionKind =
  | "inscrire"
  | "complet"
  | "commencee"
  | "indisponible"
  | "inscrit"
  | "inscrit_clos"
  | "inscrit_lecture_seule";
