// States returned by the Server Actions of quotes and invoices. Kept out of actions.ts because a
// "use server" file may only export async functions.

export type DocumentFormState = {
  status: "idle" | "error";
  code?: string;
  message?: string;
  /** Keyed like the API: "client.name", "issuedOn", "lines.0.unitPriceHt"… */
  fieldErrors?: Record<string, string>;
  /** Incremented on every submit (key of the form: React resets its DOM after an action). */
  attempt?: number;
};

export const INITIAL_DOCUMENT_FORM_STATE: DocumentFormState = { status: "idle" };

export type OperationState = {
  status: "idle" | "success" | "error";
  /** The operation that produced this state. */
  op?: string;
  code?: string;
  message?: string;
  fieldErrors?: Partial<Record<"reason" | "method" | "amount", string>>;
  attempt?: number;
};

/** « Brouillon » of the quote editor, or why nothing was saved (`field`: id of the control to fix). */
export type SaveQuoteResult = { ok: true; number: string } | { ok: false; message: string; field?: string };

export const INITIAL_OPERATION_STATE: OperationState = { status: "idle" };
