import type { Permission } from "@/lib/types";

/** In the order of « Dans cette page ». */
export const SETTINGS_SECTIONS = ["reservations", "identite", "messagerie", "conformite", "facturation", "image", "lieux", "droits"] as const;
export type SettingsSection = (typeof SETTINGS_SECTIONS)[number];

export const SECTION_LABELS: Record<SettingsSection, { title: string; subtitle: string }> = {
  reservations: { title: "Réservations", subtitle: "Seuil, alertes et blocage" },
  identite: { title: "Identité", subtitle: "Société et coordonnées" },
  messagerie: { title: "Messagerie", subtitle: "Adresse d’envoi de l’école" },
  conformite: { title: "Conformité", subtitle: "Agrément, assurance, médiateur" },
  facturation: { title: "Facturation", subtitle: "Tarifs et formules" },
  image: { title: "Image & labels", subtitle: "Logo et certifications" },
  lieux: { title: "Lieux de rendez-vous", subtitle: "Bureaux et points de départ" },
  droits: { title: "Rôles et permissions", subtitle: "Droits de l’équipe" },
};

export const SECTION_PERMISSIONS: Record<SettingsSection, Permission> = {
  reservations: "regles.gerer",
  identite: "identite.gerer",
  messagerie: "eleves.gerer",
  conformite: "identite.gerer",
  facturation: "tarifs.gerer",
  image: "identite.gerer",
  lieux: "regles.gerer",
  droits: "equipe.gerer",
};

/** The section of ?section=, former names included; null: none asked for. */
export function settingsSectionOf(value: string | string[] | undefined): SettingsSection | null {
  if (value === "tarifs" || value === "formules") return "facturation";
  return SETTINGS_SECTIONS.find((section) => section === value) ?? null;
}
