// The avenant screen (C10): its URL and what the delta preview starts from, read from the signed
// contract the API returned (never recomputed differently: the API checks and seals). Pure.

import type { ContractAmendment, ContractPaymentMethod, ContractFollowUp, TrainingContract } from "@/lib/types";
import { contractAmendmentHref } from "../meta";

/** The avenant screen, focused on one avenant (`?avenant=`) or on the proposal form. */
export function amendmentHref(contractId: string, amendmentId?: string | null): string {
  return `${contractAmendmentHref(contractId)}${amendmentId ? `?avenant=${encodeURIComponent(amendmentId)}` : ""}`;
}

/** The avenant being prepared or signed (one at a time). */
export function pendingAmendment(contract: Pick<TrainingContract, "amendments">): ContractAmendment | null {
  return contract.amendments.find((a) => a.status === "brouillon" || a.status === "a_signer") ?? null;
}

export type AmendmentBase = {
  reference: string;
  /** Extra driving hour of the contract (« Tarifs unitaires hors forfait »), cents. */
  extraHour: { priceHt: number; priceTtc: number; vatRate: number };
  /** Driving hours of the contract and its signed avenants. */
  hours: number;
  /** Total TTC of the contract and its signed avenants, cents. */
  total: number;
  /** Unpaid instalments (scheduled or late) of the contract and its signed avenants. */
  remaining: { amount: number; hours: number; count: number };
  /** The contract's way of paying, default of a new avenant. */
  method: ContractPaymentMethod;
  followUp: ContractFollowUp;
};

/** Before the avenant: the contract and its signed avenants (`exclude`: an avenant left out, the one shown). */
export function amendmentBase(contract: TrainingContract, exclude: string | null = null): AmendmentBase {
  const signed = contract.amendments.filter((a) => a.status === "signe_verrouille" && a.id !== exclude);
  const hour = contract.unitPrices.find((u) => u.kind === "heure_conduite");
  const instalments = [...contract.payment.instalments, ...signed.flatMap((a) => a.payment.instalments)].filter(
    (i) => i.status === "programmee" || i.status === "en_retard",
  );
  return {
    reference: contract.reference,
    extraHour: { priceHt: hour?.priceHt ?? 0, priceTtc: hour?.priceTtc ?? 0, vatRate: hour?.vatRate ?? 2000 },
    hours: Math.round((contract.formula?.drivingHours ?? 0) * 100 + signed.reduce((sum, a) => sum + a.drivingHours * 100, 0)) / 100,
    total: (contract.formula?.totals.totalTtc ?? 0) + signed.reduce((sum, a) => sum + a.totals.totalTtc, 0),
    // Before a signed avenant: worked out from the schedules. Today: what the API would reschedule.
    remaining: (!exclude && contract.reschedulable) || {
      amount: instalments.reduce((sum, i) => sum + i.amount, 0),
      hours: Math.round(instalments.reduce((sum, i) => sum + i.hours * 100, 0)) / 100,
      count: instalments.length,
    },
    method: contract.payment.method ?? "carte",
    followUp: contract.payment.followUp ?? "lien_relances",
  };
}
