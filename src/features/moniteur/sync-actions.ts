"use server";

// Server side of the Terrain view's offline-first engine (src/lib/offline): the replay of a batch of
// the tablet's queue and the snapshot download. Called from code (not forms) by the engine, in the
// background: they never redirect. A session that is gone, or that is not the one the device's
// database belongs to, answers code "session" and nothing is sent: the queue stays on the device.

import { refresh } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { INSTRUCTOR_PERMISSION, getInstructorSnapshot, syncInstructorOperations } from "@/lib/api/moniteur";
import type { FieldScope, TransportResult } from "@/lib/offline/types";
import { can } from "@/lib/permissions";
import { getSession } from "@/lib/session";
import type { FieldOperation, FieldSnapshot, FieldSyncClientState, FieldSyncResult } from "@/lib/types";

const SESSION_LOST = {
  ok: false as const,
  code: "session",
  error: "Votre session a expiré : reconnectez-vous pour envoyer vos actions en attente.",
};
const OTHER_ACCOUNT = {
  ok: false as const,
  code: "session",
  error: "Ces actions ont été saisies avec un autre compte : reconnectez-vous avec ce compte pour les envoyer.",
};
const FORBIDDEN = {
  ok: false as const,
  code: "interdit",
  error: "Vous n'avez pas accès à votre planning. Voyez avec l'accueil.",
};
const SERVER_ERROR = {
  ok: false as const,
  code: "erreur",
  error: "Le serveur n'a pas pu traiter la synchronisation. Nouvel essai dans quelques instants.",
};

/** The session must be the instructor the device's database belongs to (never another account's queue). */
async function checkScope(scope: unknown): Promise<TransportResult<never> | null> {
  const session = await getSession();
  if (!session || session.user.role !== "moniteur") return SESSION_LOST;
  const s = typeof scope === "object" && scope !== null ? (scope as Partial<FieldScope>) : {};
  if (s.instructorId !== session.user.id || s.tenant !== session.user.tenantSlug) return OTHER_ACCOUNT;
  if (!can(session.user, INSTRUCTOR_PERMISSION)) return FORBIDDEN;
  return null;
}

/** What the tablet reports with a sync (shown in the Bureau's header), bounded. */
function clientState(client: unknown): FieldSyncClientState {
  const c = typeof client === "object" && client !== null ? (client as Record<string, unknown>) : {};
  const pending = typeof c.pendingCount === "number" && Number.isInteger(c.pendingCount) && c.pendingCount >= 0 ? Math.min(c.pendingCount, 100_000) : undefined;
  const device = typeof c.device === "string" ? c.device.replace(/\s+/g, " ").trim().slice(0, 40) || undefined : undefined;
  const deviceId = typeof c.deviceId === "string" && /^[\w-]{8,80}$/.test(c.deviceId) ? c.deviceId : undefined;
  return { pendingCount: pending, device, deviceId };
}

/**
 * Replays a batch of the tablet's queue (≤ 100 operations, in order) and returns the per-operation
 * results with the consolidated lessons and students. Codes of the whole batch (nothing applied):
 * "session", "interdit", "invalide", "trop_volumineux", "lecture_seule", "suspendu", "erreur".
 */
export async function syncFieldOperationsAction(
  scope: FieldScope,
  operations: FieldOperation[],
  client: FieldSyncClientState,
): Promise<TransportResult<FieldSyncResult>> {
  try {
    const blocked = await checkScope(scope);
    if (blocked) return blocked;
    const result = await syncInstructorOperations(operations, clientState(client));
    if (!result.ok) return { ok: false, code: result.code, error: result.error };
    // Server-rendered screens (Bureau, day view, counters) show what was applied.
    if (result.data.results.some((r) => r.status === "applied")) refresh();
    return { ok: true, data: result.data };
  } catch (error) {
    unstable_rethrow(error);
    return SERVER_ERROR;
  }
}

/** « Synchronisation matinale »: the instructor's J-1..J+7 window (also records the tablet's sync time). */
export async function fetchFieldSnapshotAction(scope: FieldScope, client: FieldSyncClientState): Promise<TransportResult<FieldSnapshot>> {
  try {
    const blocked = await checkScope(scope);
    if (blocked) return blocked;
    return { ok: true, data: await getInstructorSnapshot(clientState(client)) };
  } catch (error) {
    unstable_rethrow(error);
    return SERVER_ERROR;
  }
}
