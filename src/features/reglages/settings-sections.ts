import type { Permission } from "@/lib/types";

export const SETTINGS_SECTIONS = ["reservations", "lieux", "identite", "conformite", "tarifs", "formules", "droits"] as const;
export type SettingsSection = (typeof SETTINGS_SECTIONS)[number];

export const SECTION_TITLES: Record<SettingsSection, string> = {
  reservations: "Réservations et annulations",
  lieux: "Lieux de rendez-vous",
  identite: "Identité de l’auto-école",
  conformite: "Conformité des contrats",
  tarifs: "Tarifs hors forfait et contrat",
  formules: "Catalogue des formules",
  droits: "Rôles et permissions",
};

export const SECTION_LABELS: Record<SettingsSection, string> = {
  reservations: "Réservations",
  lieux: "Lieux",
  identite: "Identité",
  conformite: "Conformité",
  tarifs: "Tarifs",
  formules: "Formules",
  droits: "Rôles",
};

export const SECTION_PERMISSIONS: Record<SettingsSection, Permission> = {
  reservations: "regles.gerer",
  lieux: "regles.gerer",
  identite: "identite.gerer",
  conformite: "identite.gerer",
  tarifs: "tarifs.gerer",
  formules: "tarifs.gerer",
  droits: "equipe.gerer",
};

export function isSettingsSection(value: string | string[] | undefined): value is SettingsSection {
  return typeof value === "string" && SETTINGS_SECTIONS.includes(value as SettingsSection);
}
