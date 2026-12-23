// Teaching file of the driving lessons, staff side (student file, tab « Livret »): report, schemas,
// signature request, PDF. The two signatures are given elsewhere: the student's in their space
// (eleve.ts), the instructor's in their office (moniteur.ts) or both on the tablet.

import type { LessonPlanInput, LessonReportInput, LessonSheet } from "@/lib/lesson-file";
import * as lessons from "@/lib/mock/lesson-file";
import { readSchoolIdentity } from "@/lib/mock/school-identity";
import type { ActionResult, FieldSignature, SchoolIdentity } from "@/lib/types";
import { ID, readContext, write } from "./staff";

/** Driving lessons of the student: done ones latest first, then the coming ones. */
export async function getLessonSheets(studentId: string): Promise<LessonSheet[]> {
  const { tenant, now } = await readContext("eleves.voir");
  return lessons.readLessonSheets(tenant, studentId, now);
}

export type LessonReportDocument = { sheet: LessonSheet; signatures: Record<"instructor" | "student", FieldSignature | null>; school: SchoolIdentity };

/** What the PDF prints; null while the report is not signed twice, or for another student's lesson. */
export function lessonReportDocument(tenant: string, studentId: string, lessonId: string, now: Date): LessonReportDocument | null {
  const sheet = lessons.readLessonSheets(tenant, studentId, now).find((s) => s.id === lessonId);
  return sheet?.publishedAt ? { sheet, signatures: lessons.readDrawnSignatures(tenant, lessonId, now), school: readSchoolIdentity(tenant, now) } : null;
}

export async function getLessonReport(studentId: string, lessonId: string): Promise<LessonReportDocument | null> {
  const { tenant, now } = await readContext("eleves.voir");
  return ID.test(studentId) && ID.test(lessonId) ? lessonReportDocument(tenant, studentId, lessonId, now) : null;
}

export async function saveLessonReport(lessonId: string, input: LessonReportInput): Promise<ActionResult> {
  return write("eleves.gerer", [lessonId], ({ tenant, actor, now }) => lessons.writeLessonReport(tenant, lessonId, input, { name: actor }, now));
}

export async function addLessonNote(lessonId: string, text: string): Promise<ActionResult> {
  return write("eleves.gerer", [lessonId], ({ tenant, actor, now }) => lessons.writeLessonAddition(tenant, lessonId, text, { name: actor }, now));
}

export async function saveLessonPlan(lessonId: string, input: LessonPlanInput): Promise<ActionResult> {
  return write("eleves.gerer", [lessonId], ({ tenant, actor, now }) => lessons.writeLessonPlan(tenant, lessonId, input, { name: actor }, now));
}

export async function linkSchema(lessonId: string, input: { templateId?: string; schemaId?: string; title: string }): Promise<ActionResult> {
  return write("eleves.gerer", [lessonId], ({ tenant, actor, now }) => lessons.writeLinkSchema(tenant, lessonId, input, { name: actor }, now));
}

export async function unlinkSchema(lessonId: string, schemaId: string): Promise<ActionResult> {
  return write("eleves.gerer", [lessonId, schemaId], ({ tenant, actor, now }) => lessons.writeUnlinkSchema(tenant, lessonId, schemaId, { name: actor }, now));
}

export async function requestLessonSignature(lessonId: string): Promise<ActionResult> {
  return write("eleves.gerer", [lessonId], ({ tenant, actor, now }) => lessons.writeRequestSignature(tenant, lessonId, { name: actor }, now));
}
