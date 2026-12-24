// « Transférer des élèves », for the gérant: the right to change the planning and to manage the team.

import type { TransferInput, TransferMode, TransferPlan, TransferView } from "@/lib/lesson-transfer";
import * as transfers from "@/lib/mock/lesson-transfer";
import { can } from "@/lib/permissions";
import type { ActionResult, User } from "@/lib/types";
import { context, forbidden, ID, INVALID, write } from "./staff";

export const canTransfer = (user: Pick<User, "permissions">) => can(user, "planning.modifier") && can(user, "equipe.gerer");
const REFUSED = { ...forbidden("equipe.gerer"), error: "Seul le gérant peut transférer des élèves." };

const isIds = (value: unknown): value is string[] => Array.isArray(value) && value.length <= 500 && value.every((id) => typeof id === "string" && ID.test(id));

/** The shape of what the browser sent; the plan then checks that it exists. */
function clean(input: TransferInput): TransferInput | null {
  if (typeof input !== "object" || input === null || !isIds([input.fromId, input.toId]) || !isIds(input.excluded)) return null;
  if (input.studentIds !== null && !isIds(input.studentIds)) return null;
  const choices = Object.entries(input.choices ?? {});
  if (!isIds(choices.flat())) return null;
  return { fromId: input.fromId, toId: input.toId, start: String(input.start), end: String(input.end), studentIds: input.studentIds, excluded: input.excluded, choices: Object.fromEntries(choices) };
}

export async function previewTransfer(input: TransferInput): Promise<ActionResult<TransferPlan>> {
  const { user, tenant, now } = await context();
  if (!canTransfer(user)) return REFUSED;
  const checked = clean(input);
  return checked ? transfers.readTransferPlan(tenant, checked, now) : INVALID;
}

export async function getTransfers(): Promise<TransferView[]> {
  const { user, tenant, now } = await context();
  return canTransfer(user) ? transfers.readTransfers(tenant, now) : [];
}

export async function transferLessons(input: TransferInput, confirmation: { requestId: string; confirmed: string[]; mode: TransferMode }): Promise<ActionResult<TransferView>> {
  return write<ActionResult<TransferView>>("planning.modifier", [String(confirmation?.requestId)], ({ user, tenant, now }) => {
    if (!canTransfer(user)) return REFUSED;
    const checked = clean(input);
    if (!checked || !isIds(confirmation.confirmed) || (confirmation.mode !== "temporaire" && confirmation.mode !== "definitif")) return INVALID;
    return transfers.writeTransfer(tenant, user, checked, confirmation, now);
  });
}
