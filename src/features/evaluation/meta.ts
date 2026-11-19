// Labels and wording of the starting evaluation (« évaluation de départ »). Pure: safe on client and server.

import { CircleCheck, ClipboardList, Hourglass, type LucideIcon } from "lucide-react";
import type { Tone } from "@/components/ui/tone";
import type { EvaluationQuestion, EvaluationRubricId, EvaluationStatus } from "@/lib/types";

type StatusMeta = { label: string; tone: Tone; icon: LucideIcon };

/** Every status carries a word and an icon, never only a color. */
export const EVALUATION_STATUS_META: Record<EvaluationStatus, StatusMeta> = {
  a_realiser: { label: "À réaliser", tone: "warning", icon: ClipboardList },
  terminee: { label: "En attente de validation", tone: "info", icon: Hourglass },
  validee: { label: "Validée et signée", tone: "success", icon: CircleCheck },
};

/** Eyebrow of a question: the rubric of the regulatory grid it scores. */
export const RUBRIC_LABEL: Record<EvaluationRubricId, string> = {
  experience: "Expérience de la conduite",
  vehicule: "Connaissance du véhicule",
  apprentissage: "Attitudes face à l'apprentissage",
  securite: "Attitudes face à la sécurité",
  comprehension: "Compréhension et mémoire",
  perception: "Perception et observation",
  habiletes: "Habiletés",
  emotivite: "Émotivité",
  accompagnement: "Cadre de l'accompagnement",
};

/** How to answer, under the question. */
export const KIND_HINT: Record<EvaluationQuestion["kind"], string> = {
  connaissance: "Une seule réponse possible.",
  experience: "Pas de bonne ou de mauvaise réponse : répondez sincèrement.",
  memoire: "Question de mémoire : répondez sans revoir la liste.",
};

/** "28 heures", "1 heure". */
export const hoursWord = (hours: number) => (hours > 1 ? "heures" : "heure");

/** "22 questions", "1 question". */
export const questionsLabel = (count: number) => `${count} ${count > 1 ? "questions" : "question"}`;

/** Draft answers of a student (sessionStorage), per template path: a reload does not lose them. */
export function draftKey(userId: string, templateId: string, withAccompaniment: boolean): string {
  return `ae:evaluation-depart:${userId}:${templateId}${withAccompaniment ? ":accompagnement" : ""}`;
}
