"use client";

// Hooks of the Terrain view's offline-first engine (contract: src/lib/offline/index.ts). They work
// in any client component of the instructor space: the shell mounts the SyncProvider.

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type {
  ClosingInput,
  EnqueuePayload,
  LessonOverlay,
  LocalProof,
  QueuedOperation,
  ScheduleConflict,
  StudentOverlay,
  SyncState,
  SyncStatus,
} from "@/lib/offline";
import type { FieldLesson, FieldOperationType, FieldSnapshot, FieldStudent } from "@/lib/types";
import { useOnline } from "../use-online";
import { INERT_SYNC_STATE, getActiveFieldSync, isFieldSyncDisabled, isFieldSyncPaused, subscribeFieldSync, whenFieldSync } from "./registry";

const readState = (): SyncState => getActiveFieldSync()?.getState() ?? INERT_SYNC_STATE;
const readServerState = (): SyncState => INERT_SYNC_STATE;

/** The engine's state; re-renders on every change. */
function useSyncState(): SyncState {
  return useSyncExternalStore(subscribeFieldSync, readState, readServerState);
}

/** Stable functions: they wait for the engine when the provider is still starting. */
const actions = {
  syncNow: async (): Promise<void> => (await whenFieldSync()).syncNow(),
  enqueue: async <T extends FieldOperationType>(type: T, payload: EnqueuePayload<T>): Promise<string> => (await whenFieldSync()).enqueue(type, payload),
  enqueueClosing: async (input: ClosingInput): Promise<LocalProof> => (await whenFieldSync()).enqueueClosing(input),
  confirmConflict: async (operationId: string): Promise<string | null> => (await whenFieldSync()).confirmConflict(operationId),
  discard: async (operationId: string): Promise<void> => (await whenFieldSync()).discard(operationId),
  dismiss: async (operationId: string): Promise<void> => (await whenFieldSync()).dismiss(operationId),
};

export type SyncApi = typeof actions & {
  /**
   * False while the provider has not started (session loading), for an account without the
   * planning, and in the Bureau view (engine stopped: the badge and notices hide).
   */
  available: boolean;
  /** The local copy was read (the snapshot may still be missing: never synced on this device). */
  ready: boolean;
  /** False when IndexedDB is unavailable: the queue is lost if the tab closes. */
  persistent: boolean;
  online: boolean;
  /** « Synchronisé » · « Hors ligne — N actions en attente » · « Synchronisation… » · « Échec — Réessayer ». */
  status: SyncStatus;
  busy: boolean;
  /** Operations not applied by the server yet (to send, or to confirm). */
  pending: number;
  lastSyncAt: string | null;
  /** Last failure (French message), null after a success. `code` "session": sign in again. */
  error: SyncState["error"];
  /** Next automatic retry (ISO). */
  retryAt: string | null;
  /** Device clock (ISO), for « aujourd'hui à 08:12 » without reading the clock in render. */
  clock: string;
  /** SCHEDULE_UPDATED_BY_OFFICE waiting for the instructor. */
  conflicts: readonly ScheduleConflict[];
  /** Every queued item, in sending order (pending, to confirm, office review, rejected). */
  queue: readonly QueuedOperation[];
};

/**
 * Sync status and actions: `enqueue(type, payload)` stores an operation and returns its
 * operationId (sent at once when online), `enqueueClosing(input)` for « Valider et horodater la
 * séance », `syncNow()` for « Synchroniser », `confirmConflict` / `discard` for a lesson the
 * office moved, `dismiss` to hide a handled notice.
 */
export function useSync(): SyncApi {
  const state = useSyncState();
  const online = useOnline();
  const engineReady = state !== INERT_SYNC_STATE;
  const disabled = useSyncExternalStore(subscribeFieldSync, isFieldSyncDisabled, () => false);
  const paused = useSyncExternalStore(subscribeFieldSync, isFieldSyncPaused, () => false);
  return useMemo(() => {
    // Before the engine exists, only the browser's network state is known.
    const status: SyncStatus = engineReady ? state.status : online ? "syncing" : "offline";
    return {
      ...actions,
      available: engineReady && !disabled && !paused,
      ready: state.ready,
      persistent: state.persistent,
      online: engineReady ? state.online : online,
      status,
      busy: state.busy,
      pending: state.pending,
      lastSyncAt: state.lastSyncAt,
      error: state.error,
      retryAt: state.retryAt,
      clock: state.clock,
      conflicts: state.conflicts,
      queue: state.queue,
    };
  }, [state, online, engineReady, disabled, paused]);
}

/** The local copy of the window (J-1 to J+7) with the overlays applied; null until a first sync on this device. */
export function useFieldSnapshot(): { ready: boolean; snapshot: FieldSnapshot | null; savedAt: string | null; persistent: boolean } {
  const state = useSyncState();
  return useMemo(
    () => ({ ready: state.ready, snapshot: state.view?.snapshot ?? null, savedAt: state.snapshotSavedAt, persistent: state.persistent }),
    [state.ready, state.view, state.snapshotSavedAt, state.persistent],
  );
}

/** A lesson of the local copy, overlays included (« Clôturée » before the server confirms); null when absent. */
export function useFieldLesson(lessonId: string): FieldLesson | null {
  return useSyncState().view?.lessonById.get(lessonId) ?? null;
}

/** A student of the local copy, overlays included (hours réalisées, REMC levels, schemas…); null when absent. */
export function useFieldStudent(studentId: string): FieldStudent | null {
  return useSyncState().view?.studentById.get(studentId) ?? null;
}

/** What is still local for this lesson (closing, cancellation, check-in not applied yet), or null. */
export function useLessonOverlay(lessonId: string): LessonOverlay | null {
  return useSyncState().view?.lessonOverlays.get(lessonId) ?? null;
}

/** What is still local for this student (hours to add, levels, schemas…), or null. */
export function useStudentOverlay(studentId: string): StudentOverlay | null {
  return useSyncState().view?.studentOverlays.get(studentId) ?? null;
}

/** « Preuve enregistrée sur la tablette » of a lesson closed on this device, or null. */
export function useLocalProof(lessonId: string): LocalProof | null {
  return useSyncState().proofs.get(lessonId) ?? null;
}

const DRAFT_WRITE_DELAY_MS = 400;

/**
 * Unsaved input kept on the device (store "overlays"): a comment being typed, schema strokes, a
 * signature pad. Returns [value, setValue, clear, loaded]. `key` is fixed for the component's life
 * (give the component a React `key` to change it); pass null to keep the value in memory only.
 * Call clear() once the operation is queued.
 */
export function useFieldDraft<T>(key: string | null, initial: T): [T, (value: T) => void, () => void, boolean] {
  const [value, setValue] = useState<T>(initial);
  const [loaded, setLoaded] = useState(key === null);
  const pending = useRef<ReturnType<typeof setTimeout> | null>(null);
  const touched = useRef(false);

  useEffect(() => {
    if (key === null) return;
    let cancelled = false;
    whenFieldSync()
      .then((engine) => engine.readDraft<T>(key))
      .then((stored) => {
        // A value typed while the draft was loading wins.
        if (!cancelled && stored !== undefined && !touched.current) setValue(stored);
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [key]);

  useEffect(
    () => () => {
      if (pending.current) clearTimeout(pending.current);
    },
    [],
  );

  const update = useCallback(
    (next: T) => {
      touched.current = true;
      setValue(next);
      if (key === null) return;
      if (pending.current) clearTimeout(pending.current);
      pending.current = setTimeout(() => {
        pending.current = null;
        void whenFieldSync()
          .then((engine) => engine.writeDraft(key, next))
          .catch(() => undefined);
      }, DRAFT_WRITE_DELAY_MS);
    },
    [key],
  );

  const clear = useCallback(() => {
    if (pending.current) clearTimeout(pending.current);
    pending.current = null;
    touched.current = false;
    if (key !== null) {
      void whenFieldSync()
        .then((engine) => engine.deleteDraft(key))
        .catch(() => undefined);
    }
  }, [key]);

  return [value, update, clear, loaded];
}
