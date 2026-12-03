// State returned by the Server Actions of the contract settings (Conformité, Tarifs hors forfait)
// and of the manual booking unblock. Kept out of the "use server" files, which may only export
// async functions.

export type SettingsActionState = {
  status: "idle" | "success" | "error";
  code?: string;
  message?: string;
  /** Keyed like the API: "insurancePolicyNumber", "unitPrices.heure_conduite", "durationMonths"… */
  fieldErrors?: Record<string, string>;
  /** Incremented on every submit (key of the form: React resets its DOM after an action). */
  attempt?: number;
};

export const INITIAL_SETTINGS_STATE: SettingsActionState = { status: "idle" };

export const NETWORK_ERROR = "Le serveur n'a pas répondu. Vérifiez votre connexion puis réessayez.";
