// Labels and wording of the starting evaluation (« évaluation de départ », v3 of 22 Nov 2026).
// Pure: safe on client and server. Shared with the staff screens and the instructor's lesson sheet
// (contract wording, ranges, criterion numbers); staff-only labels live in staff/meta.ts.

import { CircleCheck, ClipboardList, FilePen, Hourglass, LockKeyhole, LockKeyholeOpen, type LucideIcon } from "lucide-react";
import type { Tone } from "@/components/ui/tone";
import { formatHours } from "@/lib/format";
import type { EvaluationStatus } from "@/lib/types";

type StatusMeta = { label: string; tone: Tone; icon: LucideIcon };

/** Student wording of each status. Every status carries a word and an icon, never only a color. */
export const EVALUATION_STATUS_META: Record<EvaluationStatus, StatusMeta> = {
  a_realiser: { label: "À réaliser", tone: "warning", icon: ClipboardList },
  terminee: { label: "Fiche à signer", tone: "warning", icon: FilePen },
  signee: { label: "Signée · bilan pratique à venir", tone: "info", icon: Hourglass },
  validee: { label: "Validée", tone: "success", icon: CircleCheck },
};

type ContractMeta = { badge: string; title: string; tone: Tone; icon: LucideIcon };

/**
 * Contract status shown wherever the evaluation is (D7): locked until the student signs the
 * sheet, then unlocked. The contracts themselves are not built yet.
 */
export const CONTRACT_META: Record<"locked" | "unlocked", ContractMeta> = {
  locked: { badge: "Contrat verrouillé", title: "Contrat verrouillé · évaluation à finaliser", tone: "warning", icon: LockKeyhole },
  unlocked: { badge: "Contrat déverrouillé", title: "Contrat déverrouillé", tone: "success", icon: LockKeyholeOpen },
};

export const contractMetaOf = (contract: { unlocked: boolean }) => CONTRACT_META[contract.unlocked ? "unlocked" : "locked"];

/**
 * "signee", student side: what the school still does. Never « validation »: the student has just
 * « validé et signé » the sheet (prototype wording), the school's step is the practical part.
 */
export const PENDING_SCHOOL_STEP = "Prochaine étape côté auto-école : le bilan pratique au volant, puis la confirmation du volume.";

/** "01" … "32": the numbering of the client's grid (the « Accompagnement » step goes on from 29). */
export const criterionNumber = (number: number) => String(number).padStart(2, "0");

/** "35–40 h" (formatHours: non-breaking space before the unit). */
export const rangeLabel = (range: { min: number; max: number }) => `${range.min}–${formatHours(range.max)}`;

/** "De 35 à 40 heures", read instead of the dash by screen readers. */
export const rangeSpoken = (range: { min: number; max: number }) => `De ${range.min} à ${range.max} heures`;

/** "1 question", "3 questions". */
export const questionsLabel = (count: number) => `${count} ${count > 1 ? "questions" : "question"}`;

/** « 7 réponses sur 28 enregistrées », « 1 réponse sur 28 enregistrée ». */
export const answersSavedLabel = (count: number, total: number) =>
  `${count} ${count > 1 ? "réponses" : "réponse"} sur ${total} ${count > 1 ? "enregistrées" : "enregistrée"}`;

/** « Répondez encore à 2 questions. » */
export const remainingLabel = (count: number) => `Répondez encore à ${questionsLabel(count)}.`;

/** « 10 à 15 min » from the API's estimate (15). */
export const durationLabel = (minutes: number) => `${Math.max(5, minutes - 5)} à ${minutes} min`;

/** Draft answers of a student (sessionStorage), per template path: a reload does not lose them. */
export function draftKey(userId: string, templateId: string, withAccompaniment: boolean): string {
  return `ae:evaluation-depart:v3:${userId}:${templateId}${withAccompaniment ? ":accompagnement" : ""}`;
}

/** The sentence under every result: the estimate never forces a package. */
export const FREE_CHOICE_NOTE =
  "Le volume conseillé ne vous oblige pas à souscrire le forfait correspondant. Le contrat mentionnera le volume évalué et le choix finalement retenu.";
