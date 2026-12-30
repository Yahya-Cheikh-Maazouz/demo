// State of the mock-exam form (useActionState). Kept out of actions.ts because a "use server" file
// may only export async functions.

import type { MockExam, MockExamCriterionId } from "@/lib/types";

/** Fields the API may flag: « scores.<id> », eliminatingError, report, studentId, lessonId. */
export type MockExamField = `scores.${MockExamCriterionId}` | "eliminatingError" | "report" | "studentId" | "lessonId" | "takenAt";

export type MockExamActionState = {
  status: "idle" | "success" | "error";
  /** API code: "invalide", "introuvable", "lecture_seule", "reseau"… */
  code?: string;
  /** Ready to display, in French. */
  message?: string;
  fieldErrors?: Partial<Record<MockExamField, string>>;
  /** The published exam (Server Action); null when another submitter (the tablet's queue) took it. */
  exam?: MockExam | null;
  /** Incremented on every submit: keys the form (React resets it after an action) and the alerts. */
  attempt?: number;
};

export const INITIAL_MOCK_EXAM_STATE: MockExamActionState = { status: "idle" };

/**
 * What a custom submitter returns (MockExamForm `submit`), e.g. the tablet that queues a
 * MOCK_EXAM_SAVE operation offline: ok with an optional message, or the error to show.
 */
export type MockExamSubmitResult =
  | { ok: true; message?: string; exam?: MockExam | null }
  | { ok: false; code?: string; message: string; fieldErrors?: Partial<Record<MockExamField, string>> };
