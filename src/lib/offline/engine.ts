// The instructor's offline-first engine (« Terrain », M9 / M12): the local database, the queue, the
// sends with retry, the snapshot downloads and the derived state the hooks read. Framework-free
// (no React): src/components/moniteur/sync/ creates one per signed-in instructor and exposes it
// through hooks. Never imported by server code.

import { buildFieldView, mergeSyncResult } from "./overlays";
import { sealText, signatureText } from "@/lib/closing-seal";
import { newOperationId, sha256Hex } from "./crypto";
import { deleteFieldDb, fieldDbName, openFieldDb, storageError, type FieldDb } from "./db";
import { describeOperation, deviceLabel } from "./describe";
import type { FieldOperation, FieldOperationType, FieldSnapshot, FieldSyncResult } from "@/lib/types";
import type {
  ClosingInput,
  EnqueuePayload,
  FieldScope,
  FieldTransport,
  LocalProof,
  QueuedOperation,
  ScheduleConflict,
  SyncState,
} from "./types";

/** The API takes 100 operations per batch at most. */
const MAX_BATCH_OPERATIONS = 100;
/** And a request body well under the Server Actions limit (signatures as PNG are heavy). */
const MAX_BATCH_CHARS = 3_000_000;
/** Several taps in a row go in one batch. */
const ENQUEUE_DEBOUNCE_MS = 700;
/** An automatic sync downloads a new snapshot when the stored one is older than this. */
const SNAPSHOT_STALE_MS = 60_000;
const RETRY_BASE_MS = 4_000;
const RETRY_MAX_MS = 5 * 60_000;
const CLOCK_TICK_MS = 30_000;
const LESSON_OPERATIONS: FieldOperationType[] = ["LESSON_CHECKIN", "LESSON_COMPLETE_AND_SIGN", "LESSON_CANCEL_FIELD"];

const NETWORK_MESSAGE = "Pas de réponse du serveur : le réseau est peut-être trop faible. Nouvel essai automatique.";
const INCOMPLETE_MESSAGE = "Réponse incomplète du serveur : nouvel essai à la prochaine synchronisation.";
const SNAPSHOT_KEY = "current";
const META_KEY = "meta";
const DEVICE_KEY = "device";

type SnapshotRecord = { key: typeof SNAPSHOT_KEY; snapshot: FieldSnapshot; savedAt: string };
type MetaRecord = { key: typeof META_KEY; lastSyncAt: string | null };
/** A random id of this device for this instructor (one sync status per device at the office), never a hardware id. */
type DeviceRecord = { key: typeof DEVICE_KEY; id: string };
type DraftRecord = { key: string; value: unknown; updatedAt: string };

type SyncOptions = {
  /** Manual « Synchroniser », back online, back to the foreground: ignores the backoff and a lost session. */
  force?: boolean;
  /** "always": download the snapshot; "if-stale" (default): after sending, or when older than a minute. */
  snapshot?: "always" | "if-stale";
};

export type FieldSyncEngineOptions = {
  scope: FieldScope;
  transport: FieldTransport;
  /** Called on every change of the state (the registry notifies the React hooks). */
  onChange?: () => void;
};

export type FieldSyncStartOptions = {
  /** A new snapshot was stored (e.g. to keep the day's pages for offline use). */
  onSnapshot?: (snapshot: FieldSnapshot) => void;
};

const isUnapplied = (item: QueuedOperation) => item.state === "pending" || item.state === "needs_confirmation";
const nowIso = () => new Date().toISOString();

export function initialSyncState(online: boolean, clock: string): SyncState {
  return {
    ready: false,
    persistent: true,
    storagePersisted: null,
    online,
    status: online ? "syncing" : "offline",
    busy: false,
    pending: 0,
    lastSyncAt: null,
    snapshotSavedAt: null,
    error: null,
    retryAt: null,
    clock,
    snapshot: null,
    queue: [],
    proofs: new Map(),
    view: null,
    conflicts: [],
  };
}

/** Batches in sending order: at most 100 operations and about 3 Mo each. */
function takeBatch(items: QueuedOperation[], maxOperations: number): QueuedOperation[] {
  const batch: QueuedOperation[] = [];
  let chars = 0;
  for (const item of items) {
    const size = JSON.stringify(item.operation).length;
    if (batch.length > 0 && (batch.length >= maxOperations || chars + size > MAX_BATCH_CHARS)) break;
    batch.push(item);
    chars += size;
  }
  return batch;
}

export class FieldSyncEngine {
  readonly scope: FieldScope;
  readonly dbName: string;
  private readonly transport: FieldTransport;
  private readonly onChange?: () => void;
  private onSnapshot?: (snapshot: FieldSnapshot) => void;
  private state: SyncState;
  private readonly listeners = new Set<() => void>();
  private db: Promise<FieldDb> | null = null;
  private loaded: Promise<void> | null = null;
  private started = false;
  private destroyed = false;
  private failures = 0;
  private batchLimit = MAX_BATCH_OPERATIONS;
  private lastSeq = 0;
  private snapshotStale = false;
  private running: Promise<void> | null = null;
  private rerun: SyncOptions | null = null;
  private readonly closings = new Map<string, Promise<LocalProof>>();
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private debounceTimer: ReturnType<typeof setTimeout> | null = null;
  private clockTimer: ReturnType<typeof setInterval> | null = null;
  private channel: BroadcastChannel | null = null;
  private viewInputs: { snapshot: FieldSnapshot | null; queue: readonly QueuedOperation[] } = { snapshot: null, queue: [] };
  private deviceId: string | null = null;

  constructor(options: FieldSyncEngineOptions) {
    this.scope = options.scope;
    this.dbName = fieldDbName(options.scope);
    this.transport = options.transport;
    this.onChange = options.onChange;
    this.state = initialSyncState(typeof navigator === "undefined" ? true : navigator.onLine, nowIso());
  }

  // -------------------------------------------------------------------------
  // Store protocol (useSyncExternalStore)

  getState = (): SyncState => this.state;

  /** True after a logout (here or in another tab): the database is gone, a new engine is needed. */
  get isDestroyed(): boolean {
    return this.destroyed;
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  private set(patch: Partial<SyncState>) {
    const next: SyncState = { ...this.state, ...patch };
    if (next.snapshot !== this.viewInputs.snapshot || next.queue !== this.viewInputs.queue) {
      this.viewInputs = { snapshot: next.snapshot, queue: next.queue };
      next.view = next.snapshot ? buildFieldView(next.snapshot, next.queue) : null;
      next.conflicts = this.conflictsOf(next.queue, next.snapshot);
    }
    next.pending = next.queue.filter(isUnapplied).length;
    const sendable = next.queue.some((item) => item.state === "pending");
    next.status = !next.online ? "offline" : next.busy || !next.ready ? "syncing" : next.error ? "error" : sendable ? "syncing" : "synced";
    this.state = next;
    for (const listener of this.listeners) listener();
    this.onChange?.();
  }

  private conflictsOf(queue: readonly QueuedOperation[], snapshot: FieldSnapshot | null): ScheduleConflict[] {
    return queue
      .filter((item) => item.state === "needs_confirmation")
      .map((item) => ({
        operationId: item.id,
        type: item.operation.type,
        label: describeOperation(item.operation, snapshot),
        message: item.result?.message ?? "Le secrétariat a modifié cette leçon : confirmez vos saisies.",
        lesson: item.officeLesson,
        // Cancelled or taken out of the planning (« À replanifier »): nothing to confirm on it, only « Retirer ».
        canConfirm: item.officeLesson !== null && item.officeLesson.status !== "annule" && item.officeLesson.status !== "a_replanifier",
      }));
  }

  // -------------------------------------------------------------------------
  // Lifecycle

  /** Listens to the network and the foreground, loads the local data and syncs. Idempotent. */
  start(options: FieldSyncStartOptions = {}) {
    this.onSnapshot = options.onSnapshot;
    if (this.started || this.destroyed) return;
    this.started = true;
    window.addEventListener("online", this.handleOnline);
    window.addEventListener("offline", this.handleOffline);
    document.addEventListener("visibilitychange", this.handleVisibility);
    if (typeof BroadcastChannel !== "undefined") {
      this.channel = new BroadcastChannel(this.dbName);
      this.channel.onmessage = this.handleBroadcast;
    }
    this.clockTimer = setInterval(() => this.set({ clock: nowIso() }), CLOCK_TICK_MS);
    this.set({ online: navigator.onLine, clock: nowIso() });
    this.requestPersistence();
    void this.ensureLoaded().then(() => this.sync({ force: true, snapshot: "always" }));
  }

  /**
   * Asks the browser to keep this origin's storage under pressure (signed closings wait in the
   * queue): granted silently for an installed PWA on most browsers. Asked once per page.
   */
  private requestPersistence() {
    if (this.state.storagePersisted !== null || typeof navigator === "undefined" || !navigator.storage?.persist) return;
    void navigator.storage
      .persist()
      .then((granted) => this.set({ storagePersisted: granted }))
      .catch(() => this.set({ storagePersisted: false }));
  }

  /** Stops listening (the instructor left the space). The local data stays. */
  stop() {
    if (!this.started) return;
    this.started = false;
    window.removeEventListener("online", this.handleOnline);
    window.removeEventListener("offline", this.handleOffline);
    document.removeEventListener("visibilitychange", this.handleVisibility);
    this.channel?.close();
    this.channel = null;
    for (const timer of [this.retryTimer, this.debounceTimer]) if (timer) clearTimeout(timer);
    if (this.clockTimer) clearInterval(this.clockTimer);
    this.retryTimer = this.debounceTimer = this.clockTimer = null;
  }

  /** Logout: stops, then deletes this instructor's database (snapshot, queue, drafts, proofs). */
  async destroy(): Promise<void> {
    // Told before stop() closes the channel: the instructor's other tabs drop their copy too.
    this.broadcast("deleted");
    this.stop();
    this.destroyed = true;
    const db = this.db;
    this.db = null;
    if (db) (await db.catch(() => null))?.close();
    await deleteFieldDb(this.dbName);
    this.set({ ...initialSyncState(this.state.online, nowIso()), ready: true });
  }

  private handleOnline = () => {
    this.failures = 0;
    this.set({ online: true, error: null, retryAt: null });
    void this.sync({ force: true, snapshot: "always" });
  };

  private handleOffline = () => {
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.retryTimer = null;
    this.set({ online: false, retryAt: null });
  };

  private handleVisibility = () => {
    if (document.visibilityState !== "visible") return;
    this.set({ online: navigator.onLine, clock: nowIso() });
    if (navigator.onLine) void this.sync({ force: true });
  };

  private handleBroadcast = (event: MessageEvent) => {
    if (event.data === "deleted") {
      this.stop();
      this.destroyed = true;
      this.set({ ...initialSyncState(this.state.online, nowIso()), ready: true });
      return;
    }
    // Another tab of this instructor wrote to the database: read it again, and send what it left
    // pending (its sync may have ended before this tab's operation was stored).
    void this.reload().then(() => {
      if (this.state.queue.some((item) => item.state === "pending")) this.scheduleSync();
    });
  };

  private broadcast(message: "changed" | "deleted" = "changed") {
    try {
      this.channel?.postMessage(message);
    } catch {
      // Channel closed meanwhile.
    }
  }

  // -------------------------------------------------------------------------
  // Local database

  private openDb(): Promise<FieldDb> {
    this.db ??= openFieldDb(this.scope, { onLateOpen: (db) => void this.adoptLateDb(db) });
    return this.db;
  }

  /**
   * The local database opened after its timeout: what was kept in memory meanwhile (queue, proofs,
   * drafts, snapshot) is copied into it, then the engine works on it again and sends what is pending.
   */
  private async adoptLateDb(indexed: FieldDb) {
    const current = this.db ? await this.db.catch(() => null) : null;
    if (this.destroyed || !current || current.persistent) {
      indexed.close();
      return;
    }
    try {
      const [queue, proofs, overlays, records, diskDevice] = await Promise.all([
        current.getAll<QueuedOperation>("syncQueue"),
        current.getAll<LocalProof>("proofs"),
        current.getAll<DraftRecord>("overlays"),
        current.getAll<{ key: string }>("snapshot"),
        indexed.get<DeviceRecord>("snapshot", DEVICE_KEY),
      ]);
      await indexed.batch(["syncQueue", "proofs", "overlays", "snapshot"], (b) => {
        queue.forEach((item) => b.put("syncQueue", item));
        proofs.forEach((proof) => b.put("proofs", proof));
        overlays.forEach((draft) => b.put("overlays", draft));
        // The device keeps the id it already had on disk.
        records.filter((r) => !(r.key === DEVICE_KEY && diskDevice)).forEach((r) => b.put("snapshot", r));
      });
    } catch {
      indexed.close();
      return;
    }
    this.db = Promise.resolve(indexed);
    this.deviceId = null;
    await this.reload();
    this.broadcast();
    if (this.state.queue.some((item) => item.state === "pending")) this.scheduleSync();
  }

  /** Runs `fn` on the database; reopens it once when another tab closed it (upgrade). Storage errors in French. */
  private async withDb<T>(fn: (db: FieldDb) => Promise<T>): Promise<T> {
    if (this.destroyed) throw new Error("Les données de cet appareil ont été effacées (déconnexion).");
    try {
      return await fn(await this.openDb());
    } catch (error) {
      if (!(error instanceof DOMException) || error.name !== "InvalidStateError") throw storageError(error);
      this.db = null;
      try {
        return await fn(await this.openDb());
      } catch (again) {
        throw storageError(again);
      }
    }
  }

  private ensureLoaded(): Promise<void> {
    this.loaded ??= this.reload();
    return this.loaded;
  }

  private async reload(): Promise<void> {
    try {
      const { persistent, snapshot, meta, queue, proofs, device } = await this.withDb(async (db) => {
        const [snapshot, meta, queue, proofs, device] = await Promise.all([
          db.get<SnapshotRecord>("snapshot", SNAPSHOT_KEY),
          db.get<MetaRecord>("snapshot", META_KEY),
          db.getAll<QueuedOperation>("syncQueue"),
          db.getAll<LocalProof>("proofs"),
          db.get<DeviceRecord>("snapshot", DEVICE_KEY),
        ]);
        return { persistent: db.persistent, snapshot, meta, queue, proofs, device };
      });
      if (device?.id) this.deviceId = device.id;
      else if (!this.deviceId) {
        this.deviceId = newOperationId();
        const id = this.deviceId;
        await this.withDb((db) => db.put("snapshot", { key: DEVICE_KEY, id } satisfies DeviceRecord)).catch(() => undefined);
      }
      queue.sort((a, b) => a.seq - b.seq);
      this.lastSeq = Math.max(this.lastSeq, ...queue.map((item) => item.seq));
      this.set({
        ready: true,
        persistent,
        snapshot: snapshot?.snapshot ?? null,
        snapshotSavedAt: snapshot?.savedAt ?? null,
        lastSyncAt: meta?.lastSyncAt ?? null,
        queue,
        proofs: new Map(proofs.map((p) => [p.lessonId, p])),
      });
    } catch {
      // Unreadable database: work from the server only.
      this.set({ ready: true, persistent: false });
    }
  }

  /** Re-reads the queue and the proofs only (cheaper than reload(): the snapshot is not read). */
  private async reloadQueue(): Promise<void> {
    try {
      const { queue, proofs } = await this.withDb(async (db) => {
        const [queue, proofs] = await Promise.all([db.getAll<QueuedOperation>("syncQueue"), db.getAll<LocalProof>("proofs")]);
        return { queue, proofs };
      });
      queue.sort((a, b) => a.seq - b.seq);
      const same =
        queue.length === this.state.queue.length &&
        queue.every((item, i) => {
          const current = this.state.queue[i];
          return item.id === current.id && item.state === current.state && item.attempts === current.attempts;
        });
      if (same) return;
      this.lastSeq = Math.max(this.lastSeq, ...queue.map((item) => item.seq));
      this.set({ queue, proofs: new Map(proofs.map((p) => [p.lessonId, p])) });
    } catch {
      // Unreadable database: keep the copy in memory.
    }
  }

  private nextSeq(): number {
    this.lastSeq = Math.max(this.lastSeq + 1, Date.now() * 100);
    return this.lastSeq;
  }

  // -------------------------------------------------------------------------
  // Queue

  /** Lesson operations carry the version of the stored snapshot, unless given. */
  private withLessonVersion(type: FieldOperationType, payload: Record<string, unknown>): Record<string, unknown> {
    if (!LESSON_OPERATIONS.includes(type) || typeof payload.lessonVersion === "string") return payload;
    const lesson = this.state.snapshot?.lessons.find((l) => l.id === payload.lessonId);
    // Unknown lesson: an empty version makes the API answer SCHEDULE_UPDATED_BY_OFFICE (confirm), never a silent overwrite.
    return { ...payload, lessonVersion: lesson?.version ?? "" };
  }

  private async add(operation: FieldOperation, proof?: LocalProof): Promise<void> {
    const item: QueuedOperation = {
      id: operation.operationId,
      seq: this.nextSeq(),
      operation,
      state: "pending",
      attempts: 0,
      lastAttemptAt: null,
      lastError: null,
      result: null,
      officeLesson: null,
    };
    // Stored before the screen is told: what the instructor saw saved is on the device.
    await this.withDb((db) =>
      db.batch(proof ? ["syncQueue", "proofs"] : ["syncQueue"], (b) => {
        b.put("syncQueue", item);
        if (proof) b.put("proofs", proof);
      }),
    );
    // (A re-read triggered by another tab may already hold it.)
    const queue = [...this.state.queue.filter((q) => q.id !== item.id), item];
    this.set({ queue, ...(proof ? { proofs: new Map(this.state.proofs).set(proof.lessonId, proof) } : {}) });
    this.broadcast();
    this.scheduleSync();
  }

  /** Adds an operation to the queue (operationId = crypto.randomUUID(), clientTimestamp = now) and returns its id. */
  async enqueue<T extends FieldOperationType>(type: T, payload: EnqueuePayload<T>): Promise<string> {
    await this.ensureLoaded();
    const operation = {
      operationId: newOperationId(),
      clientTimestamp: nowIso(),
      type,
      payload: this.withLessonVersion(type, payload as unknown as Record<string, unknown>),
    } as FieldOperation;
    await this.add(operation);
    return operation.operationId;
  }

  /**
   * « Valider et horodater la séance »: local timestamp, SHA-256 fingerprint of the signed payload
   * (sealText, closing-seal.ts), LESSON_COMPLETE_AND_SIGN queued and the local proof stored, in one
   * transaction. Throws when the lesson is not in the stored snapshot.
   */
  enqueueClosing(input: ClosingInput): Promise<LocalProof> {
    // A double tap gets the closing already on its way: one instant, one operation.
    const running = this.closings.get(input.lessonId);
    if (running) return running;
    const closing = this.closeLesson(input).finally(() => this.closings.delete(input.lessonId));
    this.closings.set(input.lessonId, closing);
    return closing;
  }

  private async closeLesson({ content, studentSignedAt, instructorSignedAt, ...input }: ClosingInput): Promise<LocalProof> {
    await this.ensureLoaded();
    const find = () => this.state.snapshot?.lessons.find((l) => l.id === input.lessonId);
    const lesson = find();
    if (!lesson) throw new Error("Cette leçon n'est pas dans la copie de votre planning sur cet appareil : synchronisez puis réessayez.");
    const waiting = this.state.proofs.get(lesson.id);
    if (waiting && this.state.queue.some((q) => q.id === waiting.operationId && q.state !== "rejected")) return waiting;
    const signedAtLocal = nowIso();
    let sealed: string;
    let fingerprint: string;
    try {
      sealed = sealText(
        this.scope.tenant,
        content,
        [
          { role: input.signer, name: input.signerName, at: studentSignedAt, sha256: await sha256Hex(signatureText(input.studentSignature)) },
          { role: "moniteur", name: content.instructor.name, at: instructorSignedAt, sha256: await sha256Hex(signatureText(input.instructorSignature)) },
        ],
        signedAtLocal,
      );
      fingerprint = await sha256Hex(sealed);
    } catch {
      throw new Error("L'empreinte de la séance n'a pas pu être calculée sur cet appareil. Rien n'est clôturé : votre saisie est gardée, réessayez.");
    }
    // The planning may have been synchronised while the fingerprint was computed.
    if (find()?.version !== content.lessonVersion) throw new Error("Le secrétariat vient de modifier cette leçon : relisez-la, puis faites signer à nouveau.");
    const operation: FieldOperation = {
      operationId: newOperationId(),
      clientTimestamp: signedAtLocal,
      type: "LESSON_COMPLETE_AND_SIGN",
      payload: { ...input, lessonVersion: lesson.version, signedAtLocal, fingerprint, sealed },
    };
    const proof: LocalProof = {
      lessonId: lesson.id,
      studentId: lesson.studentId,
      operationId: operation.operationId,
      durationHours: input.durationHours,
      signer: input.signer,
      signerName: input.signerName,
      signedAtLocal,
      fingerprint,
      sealed,
    };
    await this.add(operation, proof);
    return proof;
  }

  /**
   * SCHEDULE_UPDATED_BY_OFFICE, « Confirmer »: the same operation with the lesson's new version and a
   * NEW operationId (the first one is known to the server), sent at its place in the queue.
   * Returns the new operationId, or null when there is nothing to confirm.
   */
  async confirmConflict(operationId: string): Promise<string | null> {
    await this.ensureLoaded();
    const item = this.state.queue.find((q) => q.id === operationId && q.state === "needs_confirmation");
    if (!item?.officeLesson) return null;
    const operation = {
      ...item.operation,
      operationId: newOperationId(),
      payload: { ...item.operation.payload, lessonVersion: item.officeLesson.version },
    } as FieldOperation;
    const next: QueuedOperation = { ...item, id: operation.operationId, operation, state: "pending", attempts: 0, lastError: null, result: null, officeLesson: null };
    const proof = this.state.proofs.get(item.officeLesson.id);
    const movedProof = proof && proof.operationId === item.id ? { ...proof, operationId: next.id } : undefined;
    await this.withDb((db) =>
      db.batch(["syncQueue", "proofs"], (b) => {
        b.delete("syncQueue", item.id);
        b.put("syncQueue", next);
        if (movedProof) b.put("proofs", movedProof);
      }),
    );
    this.set({
      queue: this.state.queue.map((q) => (q.id === item.id ? next : q)),
      ...(movedProof ? { proofs: new Map(this.state.proofs).set(movedProof.lessonId, movedProof) } : {}),
    });
    this.broadcast();
    this.scheduleSync();
    return next.id;
  }

  /**
   * « Retirer » an operation the office made obsolete ("needs_confirmation" only): its local effect
   * disappears, and the office is told (SCHEDULE_CONFLICT_WITHDRAW, queued in the same transaction)
   * when it recorded the conflict, so its « Leçon modifiée par le bureau » entry closes.
   */
  async discard(operationId: string): Promise<void> {
    await this.ensureLoaded();
    const item = this.state.queue.find((q) => q.id === operationId);
    if (!item || item.state !== "needs_confirmation") return;
    const lessonId = "lessonId" in item.operation.payload ? item.operation.payload.lessonId : null;
    const notice: QueuedOperation | null =
      item.result?.conflictId && lessonId
        ? {
            id: newOperationId(),
            seq: this.nextSeq(),
            operation: {
              operationId: "",
              clientTimestamp: nowIso(),
              type: "SCHEDULE_CONFLICT_WITHDRAW",
              payload: { lessonId, withdrawnOperationId: item.id },
            },
            state: "pending",
            attempts: 0,
            lastAttemptAt: null,
            lastError: null,
            result: null,
            officeLesson: null,
          }
        : null;
    if (notice) notice.operation.operationId = notice.id;
    await this.removeItem(item, true, notice);
    if (notice) this.scheduleSync();
  }

  /**
   * « Masquer » a handled notice ("office_review" or "rejected"). A local proof of that closing goes
   * too once the office's lesson no longer carries it (the office kept its own version).
   */
  async dismiss(operationId: string): Promise<void> {
    const item = this.state.queue.find((q) => q.id === operationId);
    if (!item || isUnapplied(item)) return;
    const proof = [...this.state.proofs.values()].find((p) => p.operationId === item.id);
    const lesson = proof ? this.state.snapshot?.lessons.find((l) => l.id === proof.lessonId) : undefined;
    await this.removeItem(item, Boolean(proof) && lesson?.proof?.fingerprint !== proof?.fingerprint);
  }

  private async removeItem(item: QueuedOperation, withProof: boolean, add: QueuedOperation | null = null) {
    const proof = [...this.state.proofs.values()].find((p) => p.operationId === item.id);
    const dropProof = withProof && proof;
    await this.withDb((db) =>
      db.batch(["syncQueue", "proofs"], (b) => {
        b.delete("syncQueue", item.id);
        if (add) b.put("syncQueue", add);
        if (dropProof) b.delete("proofs", dropProof.lessonId);
      }),
    );
    const proofs = new Map(this.state.proofs);
    if (dropProof) proofs.delete(dropProof.lessonId);
    const queue = this.state.queue.filter((q) => q.id !== item.id);
    this.set({ queue: add ? [...queue, add] : queue, proofs });
    this.broadcast();
  }

  /**
   * Operations not applied yet (logout warns before deleting them). Reads the local database first:
   * the engine may not have loaded it (Bureau view, where it does not run).
   */
  async unsentCount(): Promise<number> {
    await this.ensureLoaded();
    return this.state.pending;
  }

  // -------------------------------------------------------------------------
  // Drafts (store "overlays"): what is typed or drawn and not saved yet survives a reload.

  async readDraft<T>(key: string): Promise<T | undefined> {
    const record = await this.withDb((db) => db.get<DraftRecord>("overlays", key));
    return record?.value as T | undefined;
  }

  writeDraft(key: string, value: unknown): Promise<void> {
    return this.withDb((db) => db.put("overlays", { key, value, updatedAt: nowIso() } satisfies DraftRecord));
  }

  deleteDraft(key: string): Promise<void> {
    return this.withDb((db) => db.delete("overlays", key));
  }

  // -------------------------------------------------------------------------
  // Sync

  /** « Synchroniser »: sends the queue now (ignoring the backoff), then downloads the snapshot. */
  syncNow(): Promise<void> {
    return this.sync({ force: true, snapshot: "always" });
  }

  /** After an action: one batch for several quick taps, sent if online. */
  private scheduleSync() {
    if (!this.started || !this.state.online) return;
    if (this.debounceTimer) clearTimeout(this.debounceTimer);
    this.debounceTimer = setTimeout(() => {
      this.debounceTimer = null;
      void this.sync({});
    }, ENQUEUE_DEBOUNCE_MS);
  }

  private sync(options: SyncOptions): Promise<void> {
    if (this.destroyed) return Promise.resolve();
    if (this.running) {
      // Run once more after the current one, with the strongest options asked meanwhile.
      this.rerun = {
        force: Boolean(this.rerun?.force || options.force),
        snapshot: this.rerun?.snapshot === "always" || options.snapshot === "always" ? "always" : "if-stale",
      };
      return this.running;
    }
    const run = async () => {
      await this.ensureLoaded();
      const send = async () => {
        // Another tab may have sent this queue a moment ago: read it again (a resent operation would
        // only be answered "duplicate", but it costs a request).
        if (this.channel) await this.reloadQueue();
        await this.runSync(options);
      };
      // One tab of the device syncs at a time (Web Locks, secure contexts only: https, localhost);
      // the others read the database again when it is done.
      if (typeof navigator !== "undefined" && navigator.locks) {
        await navigator.locks.request(`${this.dbName}:sync`, { ifAvailable: true }, async (lock) => {
          if (lock) await send();
        });
      } else {
        await send();
      }
    };
    this.running = run()
      .catch(() => undefined)
      .finally(() => {
        this.running = null;
        const again = this.rerun;
        this.rerun = null;
        if (again) void this.sync(again);
      });
    return this.running;
  }

  private async runSync(options: SyncOptions) {
    if (!this.state.online || this.destroyed) return;
    if (!options.force) {
      if (this.state.error?.code === "session") return;
      if (this.state.retryAt && this.state.retryAt > nowIso()) return;
    }
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.retryTimer = null;
    this.set({ busy: true });
    try {
      let sent = false;
      for (;;) {
        const sendable = this.state.queue.filter((item) => item.state === "pending");
        if (sendable.length === 0) break;
        const batch = takeBatch(sendable, this.batchLimit);
        let answer;
        try {
          answer = await this.transport.sync(
            batch.map((item) => item.operation),
            { pendingCount: Math.max(0, this.state.pending - batch.length), device: deviceLabel(), deviceId: this.deviceId ?? undefined },
          );
        } catch {
          await this.markAttempt(batch, NETWORK_MESSAGE);
          return this.fail("reseau", NETWORK_MESSAGE);
        }
        if (!answer.ok) {
          if (answer.code === "trop_volumineux" && this.batchLimit > 10) {
            this.batchLimit = Math.max(10, Math.ceil(batch.length / 4));
            continue;
          }
          // Nothing was applied (read-only school, session, rights): the queue stays as it is.
          await this.markAttempt(batch, answer.error);
          return this.fail(answer.code, answer.error);
        }
        const settled = await this.applyResult(batch, answer.data);
        sent = true;
        // No result for any operation of the batch: stop here rather than resend it in a loop.
        if (settled === 0) return this.fail("erreur", INCOMPLETE_MESSAGE);
      }
      const age = this.state.snapshotSavedAt ? Date.now() - Date.parse(this.state.snapshotSavedAt) : Infinity;
      if (options.snapshot === "always" || sent || this.snapshotStale || age > SNAPSHOT_STALE_MS) {
        let answer;
        try {
          answer = await this.transport.snapshot({ pendingCount: this.state.pending, device: deviceLabel(), deviceId: this.deviceId ?? undefined });
        } catch {
          return this.fail("reseau", NETWORK_MESSAGE);
        }
        if (!answer.ok) return this.fail(answer.code, answer.error);
        await this.storeSnapshot(answer.data);
      }
      this.failures = 0;
      this.set({ error: null, retryAt: null });
    } finally {
      this.set({ busy: false });
    }
  }

  private fail(code: string, message: string) {
    this.failures++;
    const delay = Math.min(RETRY_MAX_MS, RETRY_BASE_MS * 2 ** (this.failures - 1)) * (0.8 + Math.random() * 0.4);
    // A lost session waits for the instructor (« Synchroniser », foreground, sign in again).
    const retryAt = code === "session" ? null : new Date(Date.now() + delay).toISOString();
    // The timer is the backoff itself: forced, so a timer firing a millisecond early is not skipped.
    if (retryAt && this.started) this.retryTimer = setTimeout(() => void this.sync({ force: true }), delay);
    this.set({ error: { code, message }, retryAt });
  }

  private async markAttempt(batch: QueuedOperation[], message: string) {
    const at = nowIso();
    const ids = new Set(batch.map((item) => item.id));
    const queue = this.state.queue.map((item) => (ids.has(item.id) ? { ...item, attempts: item.attempts + 1, lastAttemptAt: at, lastError: message } : item));
    const changed = queue.filter((item) => ids.has(item.id));
    await this.withDb((db) => db.batch(["syncQueue"], (b) => changed.forEach((item) => b.put("syncQueue", item)))).catch(() => undefined);
    this.set({ queue });
  }

  /**
   * Per-operation results: applied ones leave the queue, the others wait for the instructor or the
   * office. Returns how many operations of the batch got an answer (no longer "pending").
   */
  private async applyResult(batch: QueuedOperation[], data: FieldSyncResult): Promise<number> {
    const results = new Map(data.results.map((r) => [r.operationId, r]));
    const lessons = new Map(data.lessons.map((l) => [l.id, l]));
    const removed = new Set<string>();
    const updated = new Map<string, QueuedOperation>();
    const at = nowIso();
    let settled = 0;
    for (const item of batch) {
      const result = results.get(item.id);
      if (!result) {
        updated.set(item.id, { ...item, attempts: item.attempts + 1, lastAttemptAt: at, lastError: INCOMPLETE_MESSAGE });
        continue;
      }
      settled++;
      const status = result.status === "duplicate" ? (result.originalStatus ?? "applied") : result.status;
      const base = { ...item, lastAttemptAt: at, lastError: null, result };
      if (status === "applied") removed.add(item.id);
      else if (status === "conflict" && result.conflictCode === "SCHEDULE_UPDATED_BY_OFFICE") {
        updated.set(item.id, { ...base, state: "needs_confirmation", officeLesson: result.lessonId ? (lessons.get(result.lessonId) ?? null) : null });
      } else if (status === "conflict") updated.set(item.id, { ...base, state: "office_review" });
      else updated.set(item.id, { ...base, state: "rejected" });
    }
    const snapshot = this.state.snapshot ? mergeSyncResult(this.state.snapshot, data) : null;
    if (!snapshot || data.version !== snapshot.version) this.snapshotStale = true;
    await this.withDb((db) =>
      db.batch(["syncQueue", "snapshot"], (b) => {
        removed.forEach((id) => b.delete("syncQueue", id));
        updated.forEach((item) => b.put("syncQueue", item));
        if (snapshot) b.put("snapshot", { key: SNAPSHOT_KEY, snapshot, savedAt: this.state.snapshotSavedAt ?? at } satisfies SnapshotRecord);
        b.put("snapshot", { key: META_KEY, lastSyncAt: at } satisfies MetaRecord);
      }),
    ).catch(() => undefined);
    // From the current queue: operations added during the request stay.
    const queue = this.state.queue.filter((item) => !removed.has(item.id)).map((item) => updated.get(item.id) ?? item);
    this.set({ queue, snapshot, lastSyncAt: at });
    this.broadcast();
    return settled;
  }

  private async storeSnapshot(snapshot: FieldSnapshot) {
    const at = nowIso();
    // Local proofs of lessons that left the window (and are no longer queued) are dropped.
    const inWindow = new Set(snapshot.lessons.map((l) => l.id));
    const queued = new Set(this.state.queue.map((item) => item.id));
    const stale = [...this.state.proofs.values()].filter((p) => !inWindow.has(p.lessonId) && !queued.has(p.operationId));
    await this.withDb((db) =>
      db.batch(["snapshot", "proofs"], (b) => {
        b.put("snapshot", { key: SNAPSHOT_KEY, snapshot, savedAt: at } satisfies SnapshotRecord);
        b.put("snapshot", { key: META_KEY, lastSyncAt: at } satisfies MetaRecord);
        stale.forEach((p) => b.delete("proofs", p.lessonId));
      }),
    ).catch(() => undefined);
    this.snapshotStale = false;
    const staleIds = new Set(stale.map((p) => p.lessonId));
    const proofs = stale.length > 0 ? new Map([...this.state.proofs].filter(([lessonId]) => !staleIds.has(lessonId))) : this.state.proofs;
    this.set({ snapshot, snapshotSavedAt: at, lastSyncAt: at, proofs });
    this.broadcast();
    this.onSnapshot?.(snapshot);
  }
}
