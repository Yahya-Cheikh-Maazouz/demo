// States returned by the parcours Server Actions (actions.ts) to useActionState. Kept out of
// actions.ts because a "use server" file may only export async functions.

export type ParcoursActionState = {
  status: "idle" | "success" | "info" | "error";
  /** API error code, e.g. "prerequis", "invalide", "lecture_seule". */
  code?: string;
  message?: string;
  /** Keyed by the form's field names. */
  fieldErrors?: Record<string, string>;
  /** Incremented on every submit: keys controlled forms (React resets them after an action) and alerts. */
  attempt?: number;
};

export const INITIAL_PARCOURS_STATE: ParcoursActionState = { status: "idle" };

/** Value of "Autre" in the list of accompagnateurs of the rendez-vous préalable: the name is typed. */
export const OTHER_ACCOMPAGNATEUR = "__autre__";
