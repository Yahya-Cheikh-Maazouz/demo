"use server";

// Lesson reports outside the student file: the student signs theirs, the instructor writes and signs
// theirs. The API finds out who is signed in and refuses the lessons of anybody else.

import { answer } from "@/features/relances/answer";
import { signLessonReport } from "@/lib/api/eleve";
import { completeMyLesson, saveMyLessonReport, signMyLessonReport } from "@/lib/api/moniteur";
import type { LessonReportInput } from "@/lib/lesson-file";

export async function signAsStudentAction(lessonId: string, drawing: unknown) {
  return answer(() => signLessonReport(String(lessonId), drawing));
}
export async function signAsInstructorAction(lessonId: string, drawing: unknown) {
  return answer(() => signMyLessonReport(String(lessonId), drawing));
}
export async function completeAsInstructorAction(lessonId: string) {
  return answer(() => completeMyLesson(String(lessonId)));
}
export async function saveAsInstructorAction(lessonId: string, input: LessonReportInput) {
  return answer(() => saveMyLessonReport(String(lessonId), input));
}
