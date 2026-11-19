// Labels and links of the staff side of the starting evaluation (« évaluation de départ »):
// student file card, « À traiter » block, /gestion/evaluations. Pure: safe on client and server.

import { BadgeCheck, ClipboardList, Hourglass, type LucideIcon } from "lucide-react";
import type { Tone } from "@/components/ui/tone";
import type { EvaluationQuestion, EvaluationRubric, EvaluationStatus, EvaluationTemplateId } from "@/lib/types";

type StatusMeta = { label: string; tone: Tone; icon: LucideIcon };

/**
 * The staff's reading of each status: "terminee" is the one the school must act on. Every status
 * carries a word and an icon, never only a color.
 */
export const STAFF_STATUS_META: Record<EvaluationStatus, StatusMeta> = {
  a_realiser: { label: "À réaliser", tone: "neutral", icon: ClipboardList },
  terminee: { label: "Terminée · à valider", tone: "warning", icon: Hourglass },
  validee: { label: "Validée et signée", tone: "success", icon: BadgeCheck },
};

export const SOURCE_LABEL: Record<EvaluationRubric["source"], string> = {
  questionnaire: "Questionnaire de l'élève",
  pratique: "Mise en situation, notée à la validation",
};

export const KIND_LABEL: Record<EvaluationQuestion["kind"], string> = {
  connaissance: "Connaissance",
  experience: "Auto-évaluation",
  memoire: "Mémoire",
};

/** Short name of the complementary block « Cadre de l'accompagnement » (AAC and CS students). */
export const ACCOMPANIMENT_LABEL = "Volet AAC / CS";

/** Short name of each template, for narrow places (badges, phone cards). */
export const TEMPLATE_SHORT: Record<EvaluationTemplateId, string> = {
  permis_b: "B manuelle",
  permis_bea: "B automatique",
  moto_a1_a2: "Moto A1 / A2",
  remorque_poids_lourds: "BE, C, D",
};

/** Anchor of the card in the student file: links from the « À traiter » block and /gestion/evaluations land on it. */
export const EVALUATION_ANCHOR = "evaluation-depart";

export const studentEvaluationHref = (studentId: string) => `/gestion/eleves/${encodeURIComponent(studentId)}#${EVALUATION_ANCHOR}`;

/**
 * The quote form, with the student preselected and a driving-lessons line of `hours` hours (the
 * catalogue's lesson price; automatic gearbox for the BEA template).
 */
export const quoteHref = (studentId: string, hours: number, templateId: EvaluationTemplateId) =>
  `/gestion/administratif/devis-factures/nouveau?type=devis&eleve=${encodeURIComponent(studentId)}&heures=${hours}${
    templateId === "permis_bea" ? "&boite=automatique" : templateId === "permis_b" ? "&boite=manuelle" : ""
  }`;

/** Printable bilan of a validated evaluation, staff side. */
export const staffBilanHref = (studentId: string) => `/gestion/evaluations/${encodeURIComponent(studentId)}/bilan`;

/** "0 point", "1 point", "2 points". */
export const pointsLabel = (points: number) => `${points} ${points > 1 ? "points" : "point"}`;

/** "1 question", "20 questions". */
export const questionsLabel = (count: number) => `${count} ${count > 1 ? "questions" : "question"}`;

/** Bar width of a score: a display ratio only, the scores themselves come from the API. */
export const scoreRatio = (score: number, max: number) => (max > 0 ? Math.min(100, Math.max(0, Math.round((score / max) * 100))) : 0);
