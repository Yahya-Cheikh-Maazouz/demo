export const reminderReasons = ["impaye", "heures", "pieces", "contrat"] as const;
export type ReminderReason = typeof reminderReasons[number];
export const reminderLabels: Record<ReminderReason, string> = {
  impaye: "Impayé échu",
  heures: "Forfait bientôt épuisé",
  pieces: "Pièces manquantes ou à remplacer",
  contrat: "Contrat à créer ou à signer",
};
export type ReminderChannel = "E-mail" | "SMS";
export type ReminderRule = { automatic: boolean; days: number; channel: ReminderChannel };
export type ReminderRules = Record<ReminderReason, ReminderRule>;
export function defaultReminderRules(): ReminderRules {
  const rule: ReminderRule = { automatic: false, days: 7, channel: "E-mail" };
  return { impaye: { ...rule }, heures: { ...rule }, pieces: { ...rule }, contrat: { ...rule } };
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
  label: string;
  channel: string;
  author: string;
  result: string;
  message: string;
  nextDate?: string;
};
export type StudentFollowUp = { options: ReminderOption[]; last: JournalEntry | null };
