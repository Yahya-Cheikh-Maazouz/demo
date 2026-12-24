// Staff API of the group actions of the « Élèves » list. Same rights as the individual actions:
// "eleves.gerer", and "impayes.voir" for what quotes an amount.

import * as group from "@/lib/mock/student-group";
import { can } from "@/lib/permissions";
import { GROUP_ACTIONS, GROUP_LIMIT, type GroupAction, type GroupInput, type GroupOutcome, type GroupPlan } from "@/lib/student-group";
import type { ActionResult } from "@/lib/types";
import { context, forbidden, ID, INVALID, write } from "./staff";

const valid = (action: GroupAction, ids: unknown): ids is string[] =>
  GROUP_ACTIONS.includes(action) && Array.isArray(ids) && ids.length > 0 && ids.length <= GROUP_LIMIT && ids.every((id) => typeof id === "string" && ID.test(id));

/** Who would be concerned and who would not. Writes nothing. */
export async function getGroupPlan(action: GroupAction, studentIds: string[]): Promise<ActionResult<{ plan: GroupPlan }>> {
  const { user, tenant, now } = await context();
  if (!can(user, "eleves.gerer")) return forbidden("eleves.gerer");
  if (action === "solde" && !can(user, "impayes.voir")) return forbidden("impayes.voir");
  if (!valid(action, studentIds)) return INVALID;
  return { ok: true, data: { plan: group.readGroupPlan(tenant, action, studentIds, now) } };
}

export async function runGroupAction(action: GroupAction, studentIds: string[], input: GroupInput): Promise<ActionResult<{ outcomes: GroupOutcome[] }>> {
  if (!valid(action, studentIds)) return INVALID;
  return write("eleves.gerer", [], ({ user, tenant, actor, now }): ActionResult<{ outcomes: GroupOutcome[] }> =>
    action === "solde" && !can(user, "impayes.voir") ? forbidden("impayes.voir") : group.writeGroupAction(tenant, actor, action, studentIds, input, now));
}
