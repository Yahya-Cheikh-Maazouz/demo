"use server";

import { refresh } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { correctMockExam, publishMockExam } from "@/lib/api/moniteur";
import { MOCK_EXAM_GRID } from "@/lib/pedagogy";
import type { MockExamActionState, MockExamField } from "./action-state";
import { formatTotal, readMockExamForm } from "./meta";

const ID_PATTERN = /^[\w:.-]{1,160}$/;

const FIELDS: readonly MockExamField[] = [...MOCK_EXAM_GRID.map((c) => `scores.${c.id}` as const), "eliminatingError", "report", "studentId", "lessonId", "takenAt"];

/**
 * « Publier le bilan d'examen blanc dans le dossier élève » (source « Bureau »): the 5 scores, the
 * eliminating error and the report. The API checks the scores (half points), the student (one of the
 * instructor's active students) and the lesson. With an « examId », that exam is corrected instead, and no other.
 */
export async function publishMockExamAction(prev: MockExamActionState, formData: FormData): Promise<MockExamActionState> {
  const attempt = (prev.attempt ?? 0) + 1;
  const input = readMockExamForm(formData);
  if (!ID_PATTERN.test(input.studentId)) {
    return { status: "error", code: "invalide", message: "Vérifiez les champs signalés.", fieldErrors: { studentId: "Choisissez l'élève." }, attempt };
  }
  if (input.lessonId !== null && !ID_PATTERN.test(input.lessonId)) input.lessonId = null;
  const examId = formData.get("examId");
  if (examId !== null && !(typeof examId === "string" && ID_PATTERN.test(examId))) return { status: "error", code: "introuvable", message: "Cet examen blanc est introuvable.", attempt };
  let result: Awaited<ReturnType<typeof publishMockExam>>;
  try {
    result = await (examId ? correctMockExam(examId, input) : publishMockExam(input));
  } catch (error) {
    unstable_rethrow(error);
    return { status: "error", code: "reseau", message: "Le serveur n'a pas répondu. Vérifiez votre connexion puis réessayez.", attempt };
  }
  if (!result.ok) {
    const fieldErrors: Partial<Record<MockExamField, string>> = {};
    for (const field of FIELDS) if (result.fieldErrors?.[field]) fieldErrors[field] = result.fieldErrors[field];
    return {
      status: "error",
      code: result.code,
      message: result.code === "introuvable" && !examId ? "Cet élève ne fait plus partie de vos élèves actifs." : result.error,
      fieldErrors: Object.keys(fieldErrors).length > 0 ? fieldErrors : undefined,
      attempt,
    };
  }
  refresh();
  const exam = result.data.mockExam;
  return {
    status: "success",
    exam,
    message: `Examen blanc n° ${exam.number} ${examId ? "corrigé" : "publié"} : ${formatTotal(exam.total, exam.max)}, ${exam.favorable ? "favorable" : "défavorable"}. Il est visible dans le dossier et dans l'espace de l'élève.`,
    attempt,
  };
}
