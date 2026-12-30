// Types of the instructor's offline-first engine (« Terrain »). See index.ts for the contract.

import type { SealContent } from "@/lib/closing-seal";
import type {
  FieldCancelReason,
  FieldLesson,
  FieldObservation,
  FieldOperation,
  FieldOperationResult,
  FieldOperationType,
  FieldSchema,
  FieldSignature,
  FieldSigner,
  FieldSnapshot,
  FieldStudent,
  FieldSyncClientState,
  FieldSyncResult,
  MockExam,
  RemcLevel,
} from "@/lib/types";

/** Whose data a local database holds: one database per school and instructor. */
export type FieldScope = { tenant: string; instructorId: string };

/**
 * Life of an operation in the queue:
 * - "pending": waiting to be sent (also after a failed attempt: see `attempts`, `lastError`);
 * - "needs_confirmation": SCHEDULE_UPDATED_BY_OFFICE, the instructor confirms (resent with the new
 *   lesson version and a new operationId) or drops it;
 * - "office_review": CONFLICT_REVIEW, sent but the office decides: no longer pending, kept for the
 *   instructor to read until dismissed;
 * - "rejected": refused by the server (message to show), kept until dismissed.
 * Applied (or duplicate of an applied) operations leave the queue.
 */
export type QueueItemState = "pending" | "needs_confirmation" | "office_review" | "rejected";

/** An operation of the persistent queue (IndexedDB store "syncQueue", key `id` = operationId). */
export type QueuedOperation = {
  id: string;
  /** Order of creation on this device: operations are sent in this order. */
  seq: number;
  /** Exactly what is sent to the API. */
  operation: FieldOperation;
  state: QueueItemState;
  /** Failed sends (network, server unavailable). */
  attempts: number;
  lastAttemptAt: string | null;
  /** French, ready to display; null after a successful contact. */
  lastError: string | null;
  /** The server's answer for "needs_confirmation", "office_review" and "rejected". */
  result: FieldOperationResult | null;
  /** SCHEDULE_UPDATED_BY_OFFICE: the lesson as the office changed it (null when no longer the instructor's). */
  officeLesson: FieldLesson | null;
};

/** « Preuve enregistrée sur la tablette »: kept on the device after a closing (store "proofs", key `lessonId`). */
export type LocalProof = {
  lessonId: string;
  studentId: string;
  operationId: string;
  durationHours: number;
  signer: FieldSigner;
  signerName: string;
  /** Local timestamp of « Valider et horodater la séance ». */
  signedAtLocal: string;
  /** SHA-256 hex of `sealed` (closingFingerprintText(...) for the closings made before it). */
  fingerprint: string;
  sealed?: string;
};

type OperationOf<T extends FieldOperationType> = Extract<FieldOperation, { type: T }>;

/** Payload of `enqueue`: lesson operations may omit `lessonVersion` (taken from the stored snapshot). */
export type EnqueuePayload<T extends FieldOperationType> =
  OperationOf<T>["payload"] extends { lessonVersion: string }
    ? Omit<OperationOf<T>["payload"], "lessonVersion"> & { lessonVersion?: string }
    : OperationOf<T>["payload"];

/** « Valider et horodater la séance »: the engine adds the version, the local timestamp and the fingerprint. */
export type ClosingInput = {
  lessonId: string;
  durationHours: number;
  signer: FieldSigner;
  signerName: string;
  studentSignature: FieldSignature;
  instructorSignature: FieldSignature;
  /** When each one finished signing. */
  studentSignedAt: string;
  instructorSignedAt: string;
  /** What both read again before signing. */
  content: SealContent;
};

/** What a transport call answers; a thrown error means the network failed (nothing known of the server). */
export type TransportResult<T> = { ok: true; data: T } | { ok: false; code: string; error: string };

/** The two server calls of the engine (Server Actions in src/features/moniteur/sync-actions.ts). */
export type FieldTransport = {
  sync(operations: FieldOperation[], client: FieldSyncClientState): Promise<TransportResult<FieldSyncResult>>;
  snapshot(client: FieldSyncClientState): Promise<TransportResult<FieldSnapshot>>;
};

/** The 4 states of the header badge (M9). */
export type SyncStatus = "synced" | "offline" | "syncing" | "error";

/** Local state of a lesson, before the server confirms it. */
export type LessonOverlay = {
  lessonId: string;
  /** Closed and signed on this device, not applied by the server yet. */
  closing: (Omit<LocalProof, "lessonId" | "studentId"> & { state: QueueItemState }) | null;
  /** Cancellation / absence reported on this device, not applied yet. */
  cancellation: { operationId: string; reason: FieldCancelReason; comment: string; at: string; state: QueueItemState } | null;
  /** « Démarrer » on this device (LESSON_CHECKIN not applied yet). */
  checkedInAt: string | null;
  /** Operations of this lesson not applied yet ("pending" or "needs_confirmation"). */
  pending: number;
  /** The office moved the lesson: the instructor has to confirm (see useSync().conflicts). */
  needsConfirmation: boolean;
  /** CONFLICT_REVIEW: the office decides; the server's message. */
  officeReview: string | null;
};

/** Local state of a student, before the server confirms it. */
export type StudentOverlay = {
  studentId: string;
  /** Hours of the lessons closed on this device (driving lessons and mock exams), added to hours.done. */
  hoursDoneDelta: number;
  /** Levels set on this device, by sub-competency id. */
  remcLevels: Readonly<Record<string, RemcLevel>>;
  /** Saved on this device, newest first (already merged into the student's lists). */
  schemas: FieldSchema[];
  observations: FieldObservation[];
  mockExams: MockExam[];
  /** Operations about this student not applied yet. */
  pending: number;
};

/** The stored snapshot with the local overlays applied: what the Terrain screens show. */
export type FieldView = {
  snapshot: FieldSnapshot;
  lessonById: ReadonlyMap<string, FieldLesson>;
  studentById: ReadonlyMap<string, FieldStudent>;
  lessonOverlays: ReadonlyMap<string, LessonOverlay>;
  studentOverlays: ReadonlyMap<string, StudentOverlay>;
};

/** A lesson the office moved or cancelled while the instructor worked offline (« À confirmer »). */
export type ScheduleConflict = {
  operationId: string;
  type: FieldOperationType;
  /** « Clôture signée · Léa Fontaine · 1 h 30 ». */
  label: string;
  /** The server's message (« Le secrétariat a déplacé cette leçon au jeudi 26 novembre à 16:00… »). */
  message: string;
  /** The lesson as the office changed it; null when it is no longer the instructor's. */
  lesson: FieldLesson | null;
  /** False when resending cannot work (lesson cancelled or given to someone else): only « Retirer ». */
  canConfirm: boolean;
};

/** Everything the hooks read (one immutable object per change, for useSyncExternalStore). */
export type SyncState = {
  /** The local database was read (the snapshot may still be null: never synced on this device). */
  ready: boolean;
  /** False when IndexedDB is unavailable (private browsing): the queue lives in memory only. */
  persistent: boolean;
  /** navigator.storage.persist(): true when the browser keeps the storage under pressure; null before the answer (or unsupported). */
  storagePersisted: boolean | null;
  online: boolean;
  status: SyncStatus;
  /** A send or a snapshot download is running. */
  busy: boolean;
  /** Operations not applied yet ("pending" + "needs_confirmation"). */
  pending: number;
  /** Last successful contact with the server (ISO). */
  lastSyncAt: string | null;
  /** When the stored snapshot was downloaded (ISO). */
  snapshotSavedAt: string | null;
  /** Last failure, in French; null after a success. `code`: "reseau", "session", "lecture_seule"… */
  error: { code: string; message: string } | null;
  /** Next automatic retry (ISO) after a failure. */
  retryAt: string | null;
  /** Device clock (ISO), refreshed every minute: display relative times without calling Date in render. */
  clock: string;
  /** The snapshot as downloaded (without overlays). */
  snapshot: FieldSnapshot | null;
  /** In sending order. */
  queue: readonly QueuedOperation[];
  proofs: ReadonlyMap<string, LocalProof>;
  /** Snapshot + overlays; null until a snapshot exists on this device. */
  view: FieldView | null;
  conflicts: readonly ScheduleConflict[];
};
