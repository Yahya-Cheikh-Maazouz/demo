"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { fetchFieldSnapshotAction, syncFieldOperationsAction } from "@/features/moniteur/sync-actions";
import type { FieldScope, FieldTransport } from "@/lib/offline";
import type { FieldSnapshot } from "@/lib/types";
import { precacheOfflinePages } from "../service-worker";
import { fieldPagesToPrecache } from "./precache";
import { activateFieldSync, setFieldSyncDisabled, setFieldSyncPaused } from "./registry";

/** The Bureau view (PC) does not run the engine: see setFieldSyncPaused. */
const BUREAU_PATH = "/moniteur/bureau";

/** Pages are kept again when the day's lessons change, or every 15 minutes at most. */
const PRECACHE_EVERY_MS = 15 * 60_000;
let lastPrecache: { key: string; at: number } | null = null;

function precacheDay(snapshot: FieldSnapshot) {
  const urls = fieldPagesToPrecache(snapshot);
  const key = urls.join("|");
  const now = Date.now();
  if (lastPrecache && lastPrecache.key === key && now - lastPrecache.at < PRECACHE_EVERY_MS) return;
  lastPrecache = { key, at: now };
  precacheOfflinePages(urls);
}

/** The two Server Actions, bound to the database's owner (checked again by the server). */
function transportFor(scope: FieldScope): FieldTransport {
  return {
    sync: (operations, client) => syncFieldOperationsAction(scope, operations, client),
    snapshot: (client) => fetchFieldSnapshotAction(scope, client),
  };
}

/**
 * Starts the offline-first engine of the signed-in instructor (local copy, queue, automatic sync)
 * for the hooks of ./use-sync. Mounted once by the instructor shell (through SyncMount, which reads
 * the session). Stopped in the Bureau view. Renders nothing.
 */
export function SyncProvider({ tenant, instructorId, enabled }: { tenant: string; instructorId: string; enabled: boolean }) {
  const pathname = usePathname();
  const bureau = pathname === BUREAU_PATH || pathname.startsWith(`${BUREAU_PATH}/`);
  useEffect(() => {
    if (!enabled) {
      setFieldSyncDisabled();
      return;
    }
    const scope = { tenant, instructorId };
    const engine = activateFieldSync(scope, transportFor(scope));
    setFieldSyncPaused(bureau);
    if (bureau) return;
    engine.start({ onSnapshot: precacheDay });
    return () => engine.stop();
  }, [tenant, instructorId, enabled, bureau]);
  return null;
}
