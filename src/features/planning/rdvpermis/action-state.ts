// State returned by the RdvPermis Server Actions. Kept out of actions.ts because a "use server"
// file may only export async functions.

import type { RdvPermisValidation } from "@/lib/rdvpermis-types";

export type RdvPermisActionState = {
  status: "idle" | "success" | "error";
  /** API error code: "interdit", "complet", "panier_plein", "moniteur", "eleve"… */
  code?: string;
  /** Ready-to-display message. */
  message?: string;
  /** Keyed by the form's field names (emails). */
  fieldErrors?: Record<string, string>;
  /** « Valider les places »: one line per place. */
  results?: RdvPermisValidation["results"];
  /** Incremented on every submit: lets the UI react to a repeated identical result. */
  attempt?: number;
};

export const INITIAL_RDVPERMIS_STATE: RdvPermisActionState = { status: "idle" };

export const NETWORK_ERROR = "Le serveur n'a pas répondu. Vérifiez votre connexion puis réessayez.";
