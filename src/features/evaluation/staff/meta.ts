// Labels and links of the staff side of the starting evaluation (« évaluation de départ », v3):
// student file card, gestion home « À traiter », /gestion/evaluations, quote prefill. The wording
// shared with the student (contract, ranges, criterion numbers) is in ../meta.ts.
// Pure: safe on client and server.

import { BadgeCheck, ClipboardList, FileSignature, Hourglass, type LucideIcon } from "lucide-react";
import type { Tone } from "@/components/ui/tone";
import { formatPercent } from "@/lib/format";
import type { EvaluationScoringBand, EvaluationStatus, EvaluationTemplateId } from "@/lib/types";

type StatusMeta = { label: string; tone: Tone; icon: LucideIcon };

/**
 * The staff's reading of each status: "signee" is the one the school must act on (validate after
 * the practical part). Every status carries a word and an icon, never only a color.
 */
export const STAFF_STATUS_META: Record<EvaluationStatus, StatusMeta> = {
  a_realiser: { label: "À réaliser", tone: "neutral", icon: ClipboardList },
  terminee: { label: "Terminée · signature de l'élève attendue", tone: "info", icon: Hourglass },
  signee: { label: "Signée par l'élève · à valider", tone: "warning", icon: FileSignature },
  validee: { label: "Validée", tone: "success", icon: BadgeCheck },
};

/** « État » filter of /gestion/evaluations: the status, a validated sheet split by its sending. */
export const REGISTER_STATES = {
  a_realiser: "À réaliser",
  terminee: "Signature de l'élève attendue",
  signee: "À valider",
  a_envoyer: "Validée, à envoyer",
  envoyee: "Envoyée à l'élève",
  papier: "Compte rendu papier",
} as const;

/** Search of /gestion/evaluations (`?q=&etat=&permis=`); empty strings: no filter. */
export type RegisterQuery = { q: string; etat: string; permis: string };

/** Short name of the step « Cadre de l'accompagnement » (AAC and CS students). */
export const ACCOMPANIMENT_LABEL = "Volet AAC / CS";

/** Short name of each template, for narrow places (badges, phone rows). */
export const TEMPLATE_SHORT: Record<EvaluationTemplateId, string> = {
  permis_b: "B manuelle",
  permis_bea: "B automatique",
  moto_a1_a2: "Moto A1 / A2",
  remorque_poids_lourds: "BE, C, D",
};

/** Anchor of the card in the student file: links from the « À traiter » block and /gestion/evaluations land on it. */
export const EVALUATION_ANCHOR = "evaluation-depart";

// The card lives in the « Livret » tab of the student file (the file opens on « Bilan »).
export const studentEvaluationHref = (studentId: string) => `/gestion/eleves/${encodeURIComponent(studentId)}?onglet=livret#${EVALUATION_ANCHOR}`;

/** The school's grid (8 domains, « Valider et verrouiller ») of a student. */
export const evaluationGridHref = (studentId: string) => `/gestion/evaluations/${encodeURIComponent(studentId)}/grille`;

/** The same, opened from the quote that waits for it: a draft (`devis`), else the student's new quote. */
export const evaluationForQuoteHref = (studentId: string, number: string | null) => `${evaluationGridHref(studentId)}?${number ? `devis=${number}` : "retour=devis"}`;

// The staff shell (side bar, top bar, tab bar) is outside this route: hide it when printing,
// only while this page is displayed. The sheet's own <header> is kept.
export const SHEET_PRINT_CSS = `@media print{
@page{size:A4;margin:14mm}
body:has([data-evaluation-bilan]){background:none}
body:has([data-evaluation-bilan]) :is(aside,header,nav):not([data-evaluation-bilan] *){display:none!important}
body:has([data-evaluation-bilan]) main{max-width:none!important;padding:0!important}
}`;

/** « Préparer le devis »: the editor for this student. Their evaluation leads to the formula there: nothing about it travels in the URL. */
export const quoteHref = (studentId: string) => `/gestion/administratif/devis-factures/nouveau?type=devis&eleve=${encodeURIComponent(studentId)}`;

/** "0 point", "1 point", "2 points". */
export const pointsLabel = (points: number) => `${points} ${points > 1 ? "points" : "point"}`;

/** "1 critère", "28 critères". */
export const criteriaLabel = (count: number) => `${count} ${count > 1 ? "critères" : "critère"}`;

/**
 * The % of a scoring band, from the best one: "75 % et plus", "50 à 74 %", "Moins de 50 %".
 * `bands` go from the best band to the lowest (as the API sends them).
 */
export function bandPercentLabel(bands: EvaluationScoringBand[], index: number): string {
  const band = bands[index];
  if (index === 0) return `${formatPercent(band.minPercent)} et plus`;
  const upper = bands[index - 1].minPercent - 1;
  if (band.minPercent <= 0) return `Moins de ${formatPercent(upper + 1)}`;
  return `${band.minPercent} à ${formatPercent(upper)}`;
}
