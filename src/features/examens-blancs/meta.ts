// Mock exam (« examen blanc ») wording and number formatting, shared by the Bureau (tab 3), the
// tablet's lesson sheet and any reader of the archive. Pure: safe on the client and the server.

import { CircleCheck, CircleX, type LucideIcon } from "lucide-react";
import type { Tone } from "@/components/ui/tone";
import { LOCALE } from "@/lib/format";
import { MOCK_EXAM_GRID, MOCK_EXAM_MAX, MOCK_EXAM_PASS_MARK, MOCK_EXAM_STEP } from "@/lib/pedagogy";
import type { MockExamCriterionId, MockExamInput } from "@/lib/types";

export { MOCK_EXAM_GRID, MOCK_EXAM_MAX, MOCK_EXAM_PASS_MARK, MOCK_EXAM_STEP };

const points = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 1 });

/** « 25,5 », « 3 ». */
export function formatPoints(value: number): string {
  return points.format(value);
}

/** « 25,5 / 31 points » (the unit goes with the scale of 31 points, never with the score). */
export function formatTotal(total: number, max = MOCK_EXAM_MAX): string {
  return `${formatPoints(total)} / ${max} points`;
}

export const VERDICT_META: Record<"favorable" | "defavorable", { label: string; tone: Tone; icon: LucideIcon }> = {
  favorable: { label: "Favorable", tone: "success", icon: CircleCheck },
  defavorable: { label: "Défavorable", tone: "danger", icon: CircleX },
};

export const verdictOf = (favorable: boolean) => VERDICT_META[favorable ? "favorable" : "defavorable"];

/** « Seuil réglementaire : 20 points minimum sans erreur éliminatoire (E). » */
export const PASS_RULE = `Seuil réglementaire : ${MOCK_EXAM_PASS_MARK} points minimum sans erreur éliminatoire (E).`;

/** Name of a score input of the form (« score-route »). */
export const scoreField = (id: MockExamCriterionId) => `score-${id}` as const;

/**
 * A score as typed: « 7,5 », « 7.5 », « 7 ». Empty or unreadable gives NaN (the API answers
 * « Indiquez une note de 0 à 9 (demi-points possibles) »).
 */
export function parseScore(raw: string): number {
  const text = raw.trim().replace(",", ".");
  if (!/^\d{1,2}(\.\d{1,2})?$/.test(text)) return Number.NaN;
  return Number(text);
}

/** The form's fields as the API wants them (Server Action and the tablet's queue read the same form). */
export function readMockExamForm(formData: FormData): MockExamInput {
  const text = (name: string) => {
    const value = formData.get(name);
    return typeof value === "string" ? value : "";
  };
  const scores = {} as Record<MockExamCriterionId, number>;
  for (const c of MOCK_EXAM_GRID) scores[c.id] = parseScore(text(scoreField(c.id)));
  const lessonId = text("lessonId");
  const eliminating = text("eliminatingError");
  return {
    studentId: text("studentId"),
    lessonId: lessonId || null,
    scores,
    // Anything but « oui » / « non » is sent as is, so the API reports it (fieldErrors.eliminatingError).
    eliminatingError: (eliminating === "oui" ? true : eliminating === "non" ? false : null) as boolean,
    report: text("report").trim(),
    takenAt: text("takenAt"),
  };
}
