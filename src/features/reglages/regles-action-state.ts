// State returned by the Server Action of the school's rules. Kept out of regles-actions.ts
// because a "use server" file may only export async functions.

export type RulesActionState = {
  status: "idle" | "success" | "error";
  code?: string;
  message?: string;
  /** Keyed like the API and the form's field names: "booking.minNoticeHours", "lowBalanceThresholdHours"… */
  fieldErrors?: Record<string, string>;
  /** Incremented on every submit (key of the form: React resets its DOM after an action). */
  attempt?: number;
};

export const INITIAL_RULES_STATE: RulesActionState = { status: "idle" };
