"use server";

import { answer } from "@/features/relances/answer";
import * as group from "@/lib/api/student-group";
import type { GroupAction, GroupInput } from "@/lib/student-group";

export async function groupPlanAction(action: GroupAction, studentIds: string[]) {
  return answer(() => group.getGroupPlan(action, studentIds), false);
}
export async function runGroupActionAction(action: GroupAction, studentIds: string[], input: GroupInput) {
  return answer(() => group.runGroupAction(action, studentIds, { requestId: String(input?.requestId), subject: String(input?.subject ?? ""), body: String(input?.body ?? "") }));
}
