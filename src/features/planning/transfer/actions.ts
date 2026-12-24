"use server";

import { answer } from "@/features/relances/answer";
import * as transfers from "@/lib/api/transfers";
import type { TransferInput, TransferMode } from "@/lib/lesson-transfer";

export async function previewTransferAction(input: TransferInput) {
  return answer(() => transfers.previewTransfer(input), false);
}
export async function recentTransfersAction() {
  return answer(async () => ({ ok: true as const, data: await transfers.getTransfers() }), false);
}
export async function transferLessonsAction(input: TransferInput, confirmation: { requestId: string; confirmed: string[]; mode: TransferMode }) {
  return answer(() => transfers.transferLessons(input, confirmation));
}
