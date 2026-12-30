// Closed lessons and teaching authorisations, school side. The rights are checked here.

import type { SealVerdict } from "@/lib/closing-seal";
import * as closing from "@/lib/mock/closing";
import type { ActionResult } from "@/lib/types";
import { ID, readContext, write } from "./staff";

export async function verifyClosing(lessonId: string): Promise<SealVerdict> {
  const { tenant, now } = await readContext("eleves.voir");
  return ID.test(lessonId) ? closing.readClosingVerdict(tenant, lessonId, now) : "indisponible";
}

export async function correctClosing(lessonId: string, input: { durationHours: number; reason: string; seen: string }): Promise<ActionResult<{ message: string }>> {
  return write("planning.presence", [lessonId], ({ tenant, user, now }) => closing.writeCorrectClosing(tenant, user, lessonId, input, now));
}

export async function getTeachingAuthorizations(): Promise<closing.TeachingAuthorization[]> {
  const { tenant, now } = await readContext("identite.gerer");
  return closing.readTeachingAuthorizations(tenant, now);
}

export async function saveTeachingAuthorization(instructorId: string, input: { number: string; validUntil: string }): Promise<ActionResult> {
  return write("identite.gerer", [instructorId], ({ tenant, user, now }) => closing.writeTeachingAuthorization(tenant, user, instructorId, input, now));
}
