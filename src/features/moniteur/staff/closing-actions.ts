"use server";

import { answer } from "@/features/relances/answer";
import * as closings from "@/lib/api/closings";

export async function verifyClosingAction(lessonId: string) {
  return closings.verifyClosing(String(lessonId));
}
export async function correctClosingAction(lessonId: string, input: { durationHours: number; reason: string; seen: string }) {
  return answer(() => closings.correctClosing(String(lessonId), { durationHours: Number(input?.durationHours), reason: String(input?.reason ?? ""), seen: String(input?.seen ?? "") }));
}
export async function saveAuthorizationAction(instructorId: string, input: { number: string; validUntil: string }) {
  return answer(() => closings.saveTeachingAuthorization(String(instructorId), { number: String(input?.number ?? ""), validUntil: String(input?.validUntil ?? "") }));
}
