// Wording of the training profiles (client's PDF « Profils de l'élève : formation B traditionnelle
// & formation AAC/CS »). Pure: usable from server and client components.

import { Car, Route, type LucideIcon } from "lucide-react";
import { formatHours } from "@/lib/format";
import type { AffiReadiness, AffiRequirement, ParcoursLessonKind, TrainingGearbox, TrainingHours, TrainingPhase, TrainingProfile } from "@/lib/types";

export const TRAINING_PROFILE_META: Record<TrainingProfile, { short: string; label: string; full: string; hint: string; icon: LucideIcon }> = {
  B: {
    short: "B",
    label: "Formation traditionnelle",
    full: "Formation traditionnelle (B)",
    hint: "Permis B classique : livret REMC, suivi du code et planning de conduite.",
    icon: Car,
  },
  AAC: {
    short: "AAC",
    label: "Conduite accompagnée",
    full: "Conduite accompagnée (AAC)",
    hint: "Dès 15 ans. Après la formation initiale et l'AFFI, l'élève conduit avec ses accompagnateurs.",
    icon: Route,
  },
  CS: {
    short: "CS",
    label: "Conduite supervisée",
    full: "Conduite supervisée (CS)",
    hint: "Dès 18 ans. Après la formation initiale et l'AFFI, l'élève conduit avec ses accompagnateurs.",
    icon: Route,
  },
};

export const TRAINING_PROFILES: TrainingProfile[] = ["B", "AAC", "CS"];
export const TRAINING_GEARBOXES: TrainingGearbox[] = ["manuelle", "automatique"];

export const GEARBOX_META: Record<TrainingGearbox, { short: string; label: string; hint: string }> = {
  manuelle: { short: "BM", label: "Boîte manuelle", hint: "20 h minimum, dont 15 h sur voies ouvertes à la circulation." },
  automatique: { short: "BA", label: "Boîte automatique", hint: "13 h minimum de formation pratique." },
};

/** "Formation initiale", then "Conduite accompagnée" (AAC) or "Conduite supervisée" (CS). */
export function phaseLabel(profile: TrainingProfile, phase: TrainingPhase): string {
  if (profile === "B" || phase === "formation_initiale") return "Formation initiale";
  return profile === "AAC" ? "Conduite accompagnée" : "Conduite supervisée";
}

/** "Suivi des 20 h obligatoires" (BM) or "Suivi des 13 h obligatoires" (BA). */
export function minimumHoursTitle(hours: TrainingHours): string {
  return `Suivi des ${formatHours(hours.required)} obligatoires`;
}

/** The minimum hours are met (total, and on open roads for BM). */
export function minimumHoursMet(hours: TrainingHours): boolean {
  return hours.done >= hours.required && (hours.requiredOpenRoad === null || (hours.openRoad ?? 0) >= hours.requiredOpenRoad);
}

/** Titles of the "Mes parcours / Mes trajets" table (client's PDF, section 5). */
export const LESSON_KIND_LABEL: Record<ParcoursLessonKind, string> = {
  conduite: "Leçon de conduite",
  conduite_accompagnateur: "Leçon de conduite avec accompagnateur",
  conduite_supplementaire: "Leçon de conduite supplémentaire",
  examen_blanc: "Examen blanc",
  rdv_prealable: "Rendez-vous préalable",
  rdv_pedagogique: "Rendez-vous pédagogique",
};

export const REQUIREMENT_LABEL: Record<AffiRequirement, string> = {
  code: "Code de la route (ETG)",
  competences: "Compétences C1 à C4",
  heures: "Heures de conduite",
  voies_ouvertes: "Heures sur voies ouvertes",
};

/**
 * What is still missing before the AFFI, one short line each: "Code de la route (ETG) à obtenir",
 * "C4 à valider au livret", "2 h de conduite à faire (18 h sur 20 h)".
 */
export function missingLines(readiness: AffiReadiness): string[] {
  const { hours } = readiness;
  return readiness.missing.map((key) => {
    switch (key) {
      case "code":
        return "Code de la route (ETG) à obtenir";
      case "competences": {
        const codes = readiness.competences.filter((c) => c.status !== "acquis").map((c) => c.code);
        if (codes.length === 0) return "Compétences C1 à C4 à valider au livret";
        return `${codes.join(", ")} à valider au livret`;
      }
      case "heures":
        return `${formatHours(hours.required - hours.done)} de conduite à faire (${formatHours(hours.done)} sur ${formatHours(hours.required)})`;
      case "voies_ouvertes": {
        const done = hours.openRoad ?? 0;
        const required = hours.requiredOpenRoad ?? 0;
        return `${formatHours(required - done)} sur voies ouvertes à faire (${formatHours(done)} sur ${formatHours(required)})`;
      }
    }
  });
}
