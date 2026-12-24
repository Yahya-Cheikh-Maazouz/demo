"use server";

// Server Actions of the lessons of the student file (tab « Livret »). The API checks the rights and
// every value.

import { answer } from "@/features/relances/answer";
import * as lecons from "@/lib/api/lecons";
import type { LessonPlanInput, LessonReportInput } from "@/lib/lesson-file";

export async function saveReportAction(lessonId: string, input: LessonReportInput) {
  return answer(() => lecons.saveLessonReport(String(lessonId), input));
}
export async function savePlanAction(lessonId: string, input: LessonPlanInput) {
  return answer(() => lecons.saveLessonPlan(String(lessonId), input));
}
export async function addNoteAction(lessonId: string, text: string) {
  return answer(() => lecons.addLessonNote(String(lessonId), String(text)));
}
export async function linkSchemaAction(lessonId: string, input: { templateId?: string; schemaId?: string; title: string }) {
  return answer(() => lecons.linkSchema(String(lessonId), input));
}
export async function unlinkSchemaAction(lessonId: string, schemaId: string) {
  return answer(() => lecons.unlinkSchema(String(lessonId), String(schemaId)));
}
export async function requestSignatureAction(lessonId: string) {
  return answer(() => lecons.requestLessonSignature(String(lessonId)));
}
