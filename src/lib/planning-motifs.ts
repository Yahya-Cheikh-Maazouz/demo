// Motifs, statuses and unavailability vocabulary of the staff planning (spec of 2 Dec 2026).
// Pure: shared by the mock API (rules engine) and the UI (labels, form). Colours and icons belong
// to the UI (src/features/planning/agenda/motif-meta.ts).

import type {
  AdminTopic,
  Lesson,
  LessonStatus,
  LessonType,
  PlanningAlertKind,
  StaffCancelReason,
  UnavailabilityMotif,
  UnavailabilityResource,
  UnavailabilityTemporality,
} from "@/lib/types";

/** Order of the legend and of the « Formation et examens » cards. */
export const PLANNING_MOTIFS: readonly LessonType[] = [
  "evaluation",
  "conduite",
  "code",
  "examen",
  "examen_blanc",
  "rdv_pedagogique",
  "administration",
];

/** Labels of the staff planning (legend, cards, form). The student space keeps its own (lesson-meta.ts). */
export const MOTIF_LABELS: Record<LessonType, string> = {
  evaluation: "Évaluation",
  conduite: "Conduite",
  code: "Code de la route",
  examen: "Examen",
  examen_blanc: "Examen blanc",
  rdv_pedagogique: "Rendez-vous pédagogique",
  administration: "Administration",
};

/**
 * What a motif needs. `vehicle`: a vehicle of the licence category (and an instructor qualified
 * for it). `driving`: counts in the daily driving cap (R04) and a financial alert blocks it (unless
 * the exception is granted); for the other motifs a financial alert is only a warning.
 * `countsHours`: consumes the hours of the student's package (the balance). Code alone needs
 * nothing but the student's slot (« En Salle »), and never consumes driving hours.
 */
export const MOTIF_NEEDS: Record<LessonType, { instructor: boolean; vehicle: boolean; driving: boolean; countsHours: boolean }> = {
  evaluation: { instructor: true, vehicle: true, driving: false, countsHours: false },
  conduite: { instructor: true, vehicle: true, driving: true, countsHours: true },
  code: { instructor: false, vehicle: false, driving: false, countsHours: false },
  examen: { instructor: true, vehicle: true, driving: false, countsHours: false },
  examen_blanc: { instructor: true, vehicle: true, driving: true, countsHours: true },
  rdv_pedagogique: { instructor: true, vehicle: false, driving: false, countsHours: false },
  administration: { instructor: true, vehicle: false, driving: false, countsHours: false },
};

/** Every motif of a lesson, principal first (old lessons only have `type`). */
export function motifsOf(lesson: Pick<Lesson, "type" | "motifs">): LessonType[] {
  return lesson.motifs && lesson.motifs.length > 0 ? lesson.motifs : [lesson.type];
}

/** Needs of a set of motifs: Code combined with a driving motif keeps the driving resources (V07). */
export function motifNeeds(motifs: readonly LessonType[]): { instructor: boolean; vehicle: boolean; driving: boolean; countsHours: boolean } {
  return {
    instructor: motifs.some((m) => MOTIF_NEEDS[m].instructor),
    vehicle: motifs.some((m) => MOTIF_NEEDS[m].vehicle),
    driving: motifs.some((m) => MOTIF_NEEDS[m].driving),
    countsHours: motifs.some((m) => MOTIF_NEEDS[m].countsHours),
  };
}

/**
 * The motifs with the principal first (Lesson.type: the card's colour, and what every other space
 * reads first): a motif that consumes the driving package (Conduite, Examen blanc) leads, Code never
 * leads another motif (Code alone is « En Salle »); otherwise the order chosen. Stable.
 */
export function orderMotifs(motifs: readonly LessonType[]): LessonType[] {
  const rank = (m: LessonType) => (MOTIF_NEEDS[m].countsHours ? 0 : m === "code" ? 2 : 1);
  return [...motifs].sort((a, b) => rank(a) - rank(b));
}

/**
 * Consumes hours of the driving package (the balance's rule): a motif Conduite or Examen blanc,
 * with or without Code. Code alone, Évaluation, Examen, Rendez-vous pédagogique and Administration
 * never do. Every space reads this one rule (balance, cancellations, « heures réalisées »).
 */
export function countsHours(lesson: Pick<Lesson, "type" | "motifs">): boolean {
  return motifNeeds(motifsOf(lesson)).countsHours;
}

/** A driving lesson: counts in the daily driving cap (R04) and in the instructor's driving hours. */
export function isDriving(lesson: Pick<Lesson, "type" | "motifs">): boolean {
  return motifNeeds(motifsOf(lesson)).driving;
}

/** « Conduite · Code de la route ». */
export function motifsLabel(lesson: Pick<Lesson, "type" | "motifs">): string {
  return motifsOf(lesson)
    .map((m) => MOTIF_LABELS[m])
    .join(" · ");
}

/** Variants of « Administration » (form group « Accueil et gestion »). */
export const ADMIN_TOPIC_LABELS: Record<AdminTopic, string> = {
  reglement: "Règlement, facturation ou administration",
  accueil: "Accueil, inscription ou dossier",
};

/** « Règlement, facturation ou administration » / « Accueil, inscription ou dossier »; null when not an Administration appointment. */
export function adminTopicLabel(lesson: Pick<Lesson, "type" | "motifs" | "adminTopic">): string | null {
  if (!motifsOf(lesson).includes("administration")) return null;
  return ADMIN_TOPIC_LABELS[lesson.adminTopic ?? "reglement"];
}

/** Text of the « En Salle » mention (code alone, no instructor). */
export const IN_ROOM_LABEL = "En Salle";

/** The instructor's full name, or « En Salle » for a code lesson without instructor. */
export function instructorLabel(lesson: Pick<Lesson, "instructor">): string {
  return lesson.instructor ? `${lesson.instructor.firstName} ${lesson.instructor.lastName}` : IN_ROOM_LABEL;
}

/** Student-facing: « avec Sophie Laurent », or « en salle » for a code lesson without instructor. */
export function withInstructorLabel(lesson: Pick<Lesson, "instructor">): string {
  return lesson.instructor ? `avec ${lesson.instructor.firstName} ${lesson.instructor.lastName}` : "en salle";
}

/** Durations of the form, minutes: 1 h by default, 30 min when the only motif is Examen. */
export const DRAFT_DURATIONS: readonly number[] = [30, 60, 90, 120, 150, 180];

/** Start time the « Nouveau RDV » form proposes when no slot was clicked. */
export const DEFAULT_START_TIME = "08:30";

export function defaultDurationMinutes(motifs: readonly LessonType[]): number {
  return motifs.length === 1 && motifs[0] === "examen" ? 30 : 60;
}

/**
 * Status labels of the staff planning (U02). `annule` with `noShow` reads « Absent » and
 * `effectue` with `presence` « Effectué · signé »: use staffStatusLabel().
 */
export const STAFF_STATUS_LABELS: Record<LessonStatus, string> = {
  a_confirmer: "À confirmer",
  confirme: "Confirmé",
  effectue: "Effectué",
  annule: "Annulé",
  attente_paiement: "En attente de paiement",
  a_replanifier: "À replanifier",
};

/** Status shown once the lesson is over: still "confirme" but past, it is done and waits for its signature. */
export const shownStatus = (lesson: Pick<Lesson, "status" | "presence" | "end">, now: Date): LessonStatus =>
  lesson.status === "confirme" && !lesson.presence && Date.parse(lesson.end) <= now.getTime() ? "effectue" : lesson.status;

/** The absence decided for a lesson, null when there is none. */
export const absenceOf = (lesson: Pick<Lesson, "status" | "noShow" | "excused">): "absent" | "excusee" | null =>
  lesson.status !== "annule" ? null : lesson.excused ? "excusee" : lesson.noShow ? "absent" : null;

/** Longest « Motif » of an absence. */
export const ABSENCE_REASON_MAX = 300;

/** Badge of a lesson in the staff planning: « Absent » for a no-show, « Effectué · signé » once declared. */
export function staffStatusLabel(lesson: Pick<Lesson, "status" | "noShow" | "excused" | "presence">): string {
  if (lesson.status === "annule" && lesson.excused) return "Absence excusée";
  if (lesson.status === "annule" && lesson.noShow) return "Absent";
  if (lesson.status === "effectue" && lesson.presence?.kind === "signee") return "Effectué · signé";
  if (lesson.status === "effectue") return "Effectué · signature en attente";
  return STAFF_STATUS_LABELS[lesson.status];
}

export const PLANNING_ALERT_LABELS: Record<PlanningAlertKind, string> = {
  conflit: "Conflit",
  a_replanifier: "À replanifier",
  echeance: "Échéance en retard",
  solde_faible: "Solde faible",
  demande: "Demande à confirmer",
};

/** Motifs of « Annuler la séance » (staff), in this order. */
export const STAFF_CANCEL_REASONS: readonly StaffCancelReason[] = ["vehicule", "moniteur", "eleve", "meteo", "autre"];

export const STAFF_CANCEL_REASON_LABELS: Record<StaffCancelReason, string> = {
  vehicule: "Véhicule indisponible",
  moniteur: "Moniteur absent",
  eleve: "Demande de l'élève",
  meteo: "Intempéries",
  autre: "Autre",
};

// ---------------------------------------------------------------------------
// Unavailability rules

export const UNAVAILABILITY_MOTIFS: readonly UnavailabilityMotif[] = [
  "conges",
  "formation",
  "examens",
  "entretien",
  "controle_technique",
  "reparation",
  "fermeture",
  "autre",
];

export const UNAVAILABILITY_MOTIF_LABELS: Record<UnavailabilityMotif, string> = {
  conges: "Congés, RTT ou repos",
  formation: "Formation continue",
  examens: "Accompagnement aux examens",
  entretien: "Entretien courant",
  controle_technique: "Contrôle technique",
  reparation: "Atelier mécanique",
  fermeture: "Fermeture de l'agence",
  autre: "Autre",
};

export const UNAVAILABILITY_RESOURCE_LABELS: Record<UnavailabilityResource, string> = {
  moniteur: "Moniteur",
  vehicule: "Véhicule",
  moniteur_vehicule: "Moniteur et véhicule",
  agence: "Agence",
};

export const UNAVAILABILITY_TEMPORALITY_LABELS: Record<UnavailabilityTemporality, string> = {
  ponctuelle: "Ponctuelle",
  periode: "Période continue",
  hebdomadaire: "Répétition hebdomadaire",
};

/** Paris weekdays of a weekly series or rule: 1 = Monday … 7 = Sunday. */
export const ISO_WEEKDAY_LABELS: Record<number, string> = {
  1: "lundi",
  2: "mardi",
  3: "mercredi",
  4: "jeudi",
  5: "vendredi",
  6: "samedi",
  7: "dimanche",
};
