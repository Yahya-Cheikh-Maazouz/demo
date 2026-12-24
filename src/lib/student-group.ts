// Group actions of the « Élèves » list: what the server plans, then what it really did.

export const GROUP_ACTIONS = ["solde", "contrat", "message", "archiver"] as const;
export type GroupAction = (typeof GROUP_ACTIONS)[number];
export const GROUP_LIMIT = 200;

export type GroupTarget = {
  studentId: string;
  /** Who receives the message, or what the action changes. */
  detail: string;
  /** Reminders: the message of this student only. */
  message: string | null;
};
/** Left out, with the reason. */
export type GroupExclusion = { studentId: string; reason: string };
export type GroupPlan = { targets: GroupTarget[]; excluded: GroupExclusion[] };
export type GroupOutcome = { studentId: string; ok: boolean; detail: string };
/** `requestId`: the same for every try of one confirmation, so nothing already done is done twice. */
export type GroupInput = { requestId: string; subject: string; body: string };
