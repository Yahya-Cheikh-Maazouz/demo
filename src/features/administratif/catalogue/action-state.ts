// State returned by the Server Actions of the formula catalogue. Kept out of actions.ts because a
// "use server" file may only export async functions.

export type FormulaActionState = {
  status: "idle" | "success" | "error";
  code?: string;
  message?: string;
  /** Keyed like the API: "name", "packageId", "lines", "lines.0.label"… */
  fieldErrors?: Record<string, string>;
  /** Id of the saved formula. */
  formulaId?: string;
  attempt?: number;
};

export const INITIAL_FORMULA_STATE: FormulaActionState = { status: "idle" };
