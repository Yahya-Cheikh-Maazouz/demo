// States returned by the Server Actions of the school's identity. Kept out of identite-actions.ts
// because a "use server" file may only export async functions.

export type IdentityActionState = {
  status: "idle" | "success" | "error";
  code?: string;
  message?: string;
  /** Keyed like the API: "legalName", "siret", "address.postalCode"… ("logo", "label", "image" for the images). */
  fieldErrors?: Record<string, string>;
  /** Incremented on every submit (key of the form: React resets its DOM after an action). */
  attempt?: number;
};

export const INITIAL_IDENTITY_STATE: IdentityActionState = { status: "idle" };
