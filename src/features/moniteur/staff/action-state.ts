// States returned by the staff Server Actions of the instructors' requests and the tablets' sync
// conflicts (actions.ts). Kept out of actions.ts because a "use server" file may only export async
// functions.

import type { LeaveConflict, SecretariatRequestKind, SyncConflictDecision } from "@/lib/types";

/** What a decision on an instructor's request produced, shown once the request has left the list. */
export type RequestOutcome = {
  requestId: string;
  decision: "validee" | "refusee";
  kind: SecretariatRequestKind;
  instructor: { id: string; firstName: string; lastName: string };
  /** Ready to display, in French. */
  message: string;
  /** A validated slot: the lesson created on the planning. */
  lesson: { id: string; start: string; end: string } | null;
  /** A validated unavailability: the leave created on the planning. */
  leave: { start: string; end: string } | null;
  /** A validated unavailability: the instructor's lessons inside it, for the secretary to move. */
  lessonsToMove: LeaveConflict[];
};

export type RequestDecisionState = {
  status: "idle" | "success" | "error";
  /** API error code: "interdit", "deja_traitee", "invalide", "chevauchement", "conflit", "date_passee", "lecture_seule"… */
  code?: string;
  message?: string;
  /** Keyed by the form's field names ("comment"). */
  fieldErrors?: Record<string, string>;
  /** Code "conflit": one sentence per conflict with the planning. */
  conflicts?: string[];
  outcome?: RequestOutcome;
  /** Incremented on every submit: keys the controlled form (React resets it after an action). */
  attempt?: number;
};

export const INITIAL_REQUEST_DECISION_STATE: RequestDecisionState = { status: "idle" };

export type ConflictDecisionState = {
  status: "idle" | "success" | "error";
  /** API error code: "interdit", "introuvable", "deja_traitee", "invalide", "lecture_seule"… */
  code?: string;
  message?: string;
  outcome?: { conflictId: string; decision: SyncConflictDecision; message: string };
  attempt?: number;
};

export const INITIAL_CONFLICT_DECISION_STATE: ConflictDecisionState = { status: "idle" };

export type FieldCancellationState = {
  status: "idle" | "success" | "error";
  /** API error code: "interdit", "introuvable", "deja_traitee", "lecture_seule"… */
  code?: string;
  message?: string;
  attempt?: number;
};

export const INITIAL_FIELD_CANCELLATION_STATE: FieldCancellationState = { status: "idle" };
