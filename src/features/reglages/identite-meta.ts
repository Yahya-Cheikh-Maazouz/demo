// Choices of the identity form (Réglages > Identité de l'auto-école). The API validates them again.

import type { SchoolQuality } from "@/lib/types";

export const LEGAL_FORMS: Array<{ value: string; label: string }> = [
  { value: "EI", label: "EI — entreprise individuelle" },
  { value: "EURL", label: "EURL" },
  { value: "SARL", label: "SARL" },
  { value: "SASU", label: "SASU" },
  { value: "SAS", label: "SAS" },
  { value: "SA", label: "SA" },
  { value: "SNC", label: "SNC" },
  { value: "Association", label: "Association" },
];

/** Forms that print their share capital on their documents. */
export const FORMS_WITH_CAPITAL = new Set(["EURL", "SARL", "SASU", "SAS", "SA", "SNC"]);

export const QUALITIES: Array<{ value: SchoolQuality; label: string; hint: string }> = [
  { value: "aucune", label: "Aucune", hint: "L'exploitant est propriétaire du fonds." },
  { value: "locataire_gerant", label: "Locataire-gérant", hint: "Location-gérance du fonds de commerce." },
  { value: "gerant_mandataire", label: "Gérant-mandataire", hint: "Gestion pour le compte du propriétaire." },
  { value: "franchise", label: "Franchisé", hint: "Membre d'un réseau de franchise." },
];

/** Suggestions for « Fonction du responsable » (free text: the list only helps typing). */
export const REPRESENTATIVE_ROLES = [
  "Gérant",
  "Gérante",
  "Gérant et directeur pédagogique",
  "Gérante et directrice pédagogique",
  "Président",
  "Présidente",
  "Directeur pédagogique",
  "Directrice pédagogique",
  "Exploitant",
  "Exploitante",
];

export const LOGO_TYPES = ["image/png", "image/jpeg", "image/webp"];
export const LOGO_MAX_BYTES = 512 * 1024;
export const LABEL_IMAGE_MAX_BYTES = 300 * 1024;
