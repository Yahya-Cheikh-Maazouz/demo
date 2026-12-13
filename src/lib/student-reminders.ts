export const reminderReasons = ["impaye", "echeance", "heures", "pieces", "neph", "contrat", "inactivite"] as const;
export type ReminderReason = typeof reminderReasons[number];
export const reminderLabels: Record<ReminderReason, string> = {
  impaye: "Impayé échu",
  echeance: "Échéance à venir",
  heures: "Forfait bientôt épuisé",
  pieces: "Pièces manquantes ou à remplacer",
  neph: "NEPH manquant",
  contrat: "Contrat à créer ou à signer",
  inactivite: "Inactivité prolongée",
};
export type ReminderChannel = "E-mail" | "SMS";
export type ReminderRule = { automatic: boolean; days: number; channel: ReminderChannel };
export type ReminderRules = Record<ReminderReason, ReminderRule> & { enabled: boolean; inactivityDays: number };
export function defaultReminderRules(): ReminderRules {
  const rule: ReminderRule = { automatic: false, days: 7, channel: "E-mail" };
  return {
    enabled: false,
    inactivityDays: 28,
    impaye: { ...rule },
    echeance: { ...rule },
    heures: { ...rule },
    pieces: { ...rule },
    neph: { ...rule },
    contrat: { ...rule },
    inactivite: { ...rule },
  };
}

export type ReminderOption = {
  reason: ReminderReason;
  label: string;
  channel: ReminderChannel;
  message: string;
  blocked: string | null;
  nextDate: string | null;
};

export type JournalEntry = {
  id: string;
  date: string;
  category: "Relance" | "Lien de paiement" | "Paiement reçu" | "Contact" | "Dossier";
  reason?: ReminderReason;
  origin?: "manuelle" | "automatique";
  label: string;
  channel: string;
  author: string;
  result: string;
  message: string;
  comment?: string;
  nextDate?: string;
  /** Seeded or replayed demonstration entry; never represents a real message delivery. */
  simulation?: boolean;
};
export type StudentFollowUp = { options: ReminderOption[]; last: JournalEntry | null };
