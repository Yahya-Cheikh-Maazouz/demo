// State returned by the Server Actions of the training contracts. Kept out of actions.ts because a
// "use server" file may only export async functions.

export type ContractActionState = {
  status: "idle" | "success" | "error";
  code?: string;
  message?: string;
  /** Keyed like the API: "birthPlace", "legalGuardian.quality", "lines.0.unitPriceHt", "payment.split"… */
  fieldErrors?: Record<string, string>;
  /** Incremented on every submit (key of the form: React resets its DOM after an action). */
  attempt?: number;
};

export const INITIAL_CONTRACT_STATE: ContractActionState = { status: "idle" };
