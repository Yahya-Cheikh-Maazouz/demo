// =============================================================================================
// OFFLINE-FIRST ENGINE OF THE INSTRUCTOR'S « TERRAIN » VIEW (client feedback of 23 Nov 2026, M9/M12)
// =============================================================================================
//
// The tablet has no SIM card: it downloads the instructor's window when it has a network, works
// from a local copy in the car, queues every action, and replays the queue when the network comes
// back. Native IndexedDB, no dependency. Client only: never import this from server code.
//
// FOR THE TERRAIN SCREENS (use the hooks of src/components/moniteur/sync, not the engine directly)
// - Read from the local copy: useFieldSnapshot() (the whole window), useFieldLesson(id),
//   useFieldStudent(id). They already include the optimistic overlays: a lesson closed on the
//   tablet shows « Clôturée » (status "effectue", fieldStatus "cloturee"), hours.done includes its
//   duration, REMC levels, schemas, observations and mock exams saved on the tablet are in the
//   student's lists. useLessonOverlay(id) / useStudentOverlay(id) tell what is still local
//   (« en attente de synchronisation »), useLocalProof(lessonId) gives « Preuve enregistrée sur la
//   tablette » (local timestamp + SHA-256).
// - Write by queueing, online or not (one path): useSync().enqueue(type, payload) returns the
//   operationId once the operation is stored on the device. Lesson operations may omit
//   `lessonVersion` (taken from the stored snapshot). For « Valider et horodater la séance », call
//   useSync().enqueueClosing({ lessonId, durationHours, signer, signerName, studentSignature,
//   instructorSignature }): it adds the local timestamp and the fingerprint and keeps the proof.
//   Prefer signatures as { format: "strokes" } (light) over PNG data URLs.
// - REMC_SKILL_UPDATE: `baseline` is the level the screen showed (overlay included).
// - Unsaved input (comment being typed, schema being drawn, signature pads): useFieldDraft(key)
//   keeps it in the "overlays" store, so a tablet that sleeps or reloads offline loses nothing.
// - Online-only actions (« Planifier la prochaine leçon », « + RDV ») stay plain Server Actions.
// - Already mounted by the instructor shell (src/components/moniteur/instructor-shell.tsx):
//   <SyncMount /> (starts the engine for the signed-in school + instructor), <SyncBadge /> in the
//   header (4 states of M9, opens <SyncQueueSheet /> « File d'attente (N) »), and
//   <ScheduleConflictNotice /> above the page. For a Terrain header: <SyncLastSync /> (« Dernière
//   synchro : aujourd'hui à 08:12 ») and <SyncNowButton /> from sync/sync-badge.tsx; on a lesson
//   sheet: <ScheduleConflictNotice lessonId={id} />. The engine is paused in the Bureau view
//   (/moniteur/bureau): the PC works online, and a snapshot download there would be recorded as
//   the tablet's sync.
//
// OPERATION FORMAT (FieldOperation in src/lib/types.ts, same JSON for the backend later)
//   { operationId: crypto.randomUUID(), clientTimestamp: ISO of the tablet, type, payload }
//   type: LESSON_CHECKIN | REMC_SKILL_UPDATE | SCHEMA_SAVE | LESSON_COMPLETE_AND_SIGN |
//         LESSON_CANCEL_FIELD | OBSERVATION_SAVE | MOCK_EXAM_SAVE | EVALUATION_PRACTICAL_VALIDATE
//         (« Valider et fixer N h », needs "eleves.gerer") | SCHEDULE_CONFLICT_WITHDRAW (« Retirer »
//         after SCHEDULE_UPDATED_BY_OFFICE: the office's record closes)
//   Lesson operations carry the `lessonVersion` of the snapshot they were made on. Client ids of
//   schemas / observations / mock exams (schemaId…) are kept by the server when unused.
//   Fingerprint of a closing: SHA-256 hex of closingFingerprintText(...) (src/lib/pedagogy.ts); the
//   server computes it again over what it received and refuses a mismatch.
//
// TRANSPORT: one Server Action per call (src/features/moniteur/sync-actions.ts) → API
// (src/lib/api/moniteur.ts) → mock today, HTTP tomorrow:
//   - syncInstructorOperations(batch ≤ 100 ops, { pendingCount, device }) → per-operation results;
//   - getInstructorSnapshot({ pendingCount, device }) → the J-1..J+7 window (FieldSnapshot).
//   The action first checks that the session is the one the local database belongs to (school +
//   instructor) and answers code "session" otherwise: a queue is never sent under another account.
//
// IDEMPOTENCE: the server keeps every processed operationId per school. A resent operation (lost
// answer, second tab) answers "duplicate" with `originalStatus`: the engine treats it like the
// first answer. Never reuse an operationId for different content.
//
// RESULTS AND CONFLICTS (never overwritten silently)
//   applied                      → leaves the queue; touched lessons / students merged locally.
//   conflict CONFLICT_REVIEW     → the office decides (gestion « Conflits de synchronisation »):
//                                  the item becomes "office_review" (no longer pending, shown in the
//                                  queue sheet until dismissed, its overlay is removed).
//   conflict SCHEDULE_UPDATED_BY_OFFICE → the office moved / cancelled / reassigned the lesson after
//                                  the snapshot: "needs_confirmation"; the instructor confirms (same
//                                  operation, the lesson's new version, a NEW operationId, which
//                                  settles the office's conflict) or removes it.
//   rejected                     → invalid or not allowed: "rejected", shown with the message.
//   Batch errors (session, interdit, lecture_seule, suspendu, erreur, network): nothing applied,
//   the queue is kept, retried with exponential backoff (4 s → 5 min, jitter); a lost session
//   waits for the instructor. "trop_volumineux" makes the engine send smaller batches. An answer
//   without a result for an operation keeps it "pending" (attempts + 1), never resent in a loop.
//
// TRIGGERS: start (local copy first, then sync + snapshot), `online`, `visibilitychange` (back to
// the foreground), each enqueue when online (debounced), the manual « Synchroniser », the retry
// timer. One tab syncs at a time (Web Locks, https / localhost only) and re-reads the queue before
// sending; the others re-read the database when told (BroadcastChannel). Without Web Locks (a
// tablet reaching a dev server by its LAN address) two tabs may send the same operation: the
// server answers "duplicate", nothing is applied twice.
//
// STORAGE: one database per school + instructor (db.ts), stores snapshot / syncQueue / overlays /
// proofs, versioned upgrade, in-memory fallback when IndexedDB is unavailable (`persistent: false`).
// Logout deletes the instructor's database (after a warning when operations are unsent); a lost
// session (page /connexion) deletes the read data of every terrain database but keeps unsent
// operations, so nothing signed is lost.

export * from "./types";
export { FieldSyncEngine, initialSyncState, type FieldSyncEngineOptions, type FieldSyncStartOptions } from "./engine";
export { buildFieldView, mergeSyncResult } from "./overlays";
export { fingerprintClosing, newOperationId, sha256Hex } from "./crypto";
export { describeOperation, deviceLabel, formatLastSync, operationTypeLabel } from "./describe";
export { FIELD_DB_PREFIX, FIELD_DB_VERSION, deleteFieldDb, fieldDbName, forgetFieldSnapshots, listFieldDbNames, openFieldDb, type FieldDb } from "./db";
