// The teaching file of a driving lesson (student file, tab « Livret »): skills assessed, report,
// schemas, the two signatures. Pure: shared by the mock API, the screens and the PDF.

import type { FieldSchema, RemcCode, SchemaTemplateId } from "@/lib/types";

/** `percent` null: prepared for a coming lesson, or worked without an assessment. */
export type LessonSkill = { code: RemcCode; label: string; percent: number | null };

export type LessonSignature = {
  name: string;
  role: string;
  at: string;
  /** Where it was drawn: the tablet, the signer's own space, or the émargement on the instructor's phone. */
  source: "tablette" | "espace" | "emargement";
};

export type LessonSheet = {
  id: string;
  studentId: string;
  studentName: string;
  start: string;
  end: string;
  durationHours: number;
  title: string;
  instructor: string;
  vehicle: string | null;
  done: boolean;
  statusLabel: string;
  skills: LessonSkill[];
  /** « Consigne pédagogique » prepared before the lesson. */
  instruction: string;
  comment: string;
  author: string | null;
  nextGoal: string;
  /** `afterSignature`: linked once the report was signed, so not part of the signed version. */
  schemas: Array<FieldSchema & { afterSignature: boolean }>;
  signatures: { instructor: LessonSignature | null; student: LessonSignature | null };
  /** « Demander la signature »: when the student was asked. */
  requestedAt: string | null;
  /** Both signatures: the signed version is in the student's space. */
  publishedAt: string | null;
  /** Signed at least once: the report no longer changes, dated additions only. */
  locked: boolean;
  additions: Array<{ at: string; by: string; text: string }>;
  /** The office must first settle a disagreement with the tablet. */
  underReview: boolean;
  /** The instructor's tablet still has actions to send: a signature may be on its way. */
  tabletPending: boolean;
};

export type LessonReportInput = { skills: LessonSkill[]; comment: string; nextGoal: string };
export type LessonPlanInput = { skills: Array<Pick<LessonSkill, "code" | "label">>; instruction: string };

export const LESSON_LIMITS = { skills: 12, label: 80, comment: 2000, nextGoal: 300, instruction: 300, addition: 1000 } as const;

export type Appreciation = { label: string; tone: "success" | "warning" | "danger" };

export function appreciationOf(percent: number): Appreciation {
  if (percent >= 80) return { label: "Acquis", tone: "success" };
  if (percent >= 60) return { label: "En progression", tone: "warning" };
  return { label: "À consolider", tone: "danger" };
}

/** « Choisir un schéma »: how the library presents the templates, and the title proposed for the report. */
export const SCHEMA_LIBRARY: ReadonlyArray<{ id: SchemaTemplateId; label: string; caption: string; title: string }> = [
  { id: "giratoire-2-voies", label: "Giratoire", caption: "Trajectoires et contrôles", title: "Trajectoire dans le giratoire" },
  { id: "carrefour-feux", label: "Intersection", caption: "Priorités et observation", title: "Priorités à l'intersection" },
  { id: "rangement-bataille-creneau", label: "Stationnement", caption: "Repères de manœuvre", title: "Repères de stationnement" },
  { id: "insertion-voie-rapide", label: "Voie rapide", caption: "Insertion et angles morts", title: "Insertion sur voie rapide" },
  { id: "priorite-droite", label: "Priorité à droite", caption: "Observation et allure", title: "Priorité à droite" },
  { id: "stop", label: "Stop", caption: "Arrêt et redémarrage", title: "Marquer le stop" },
  { id: "cedez-passage", label: "Cédez le passage", caption: "Choix de l'intervalle", title: "Cédez le passage" },
  { id: "tourne-gauche", label: "Tourne-à-gauche", caption: "Placement et véhicules en face", title: "Tourner à gauche" },
  { id: "passage-pieton", label: "Passage piéton", caption: "Repérage et arrêt", title: "Passage piéton" },
  { id: "sas-velo", label: "Sas vélo", caption: "Arrêt au feu et cyclistes", title: "Arrêt au feu avec sas vélo" },
  { id: "passage-niveau", label: "Passage à niveau", caption: "Feu rouge et dégagement", title: "Franchir un passage à niveau" },
  { id: "zone-30", label: "Zone 30", caption: "Double sens cyclable", title: "Circuler en zone 30" },
  { id: "depassement", label: "Dépassement", caption: "Distance et rabattement", title: "Dépasser un cycliste" },
  { id: "sortie-voie-rapide", label: "Sortie", caption: "Voie de décélération", title: "Sortie de voie rapide" },
  { id: "corridor-securite", label: "Corridor de sécurité", caption: "Véhicule arrêté", title: "Corridor de sécurité" },
  { id: "rangement-epi", label: "Rangement en épi", caption: "Entrée dans la place", title: "Rangement en épi" },
  { id: "demi-tour", label: "Demi-tour", caption: "Marche arrière", title: "Demi-tour par marche arrière" },
];
