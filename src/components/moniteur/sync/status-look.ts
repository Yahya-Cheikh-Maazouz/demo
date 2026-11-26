// Words, icons and tones of the sync states (M9), shared by the header badge and the queue sheet.

import { Ban, Building2, CalendarClock, Clock, CloudCheck, CloudOff, RefreshCw, TriangleAlert, type LucideIcon } from "lucide-react";
import type { Tone } from "@/components/ui/tone";
import type { QueueItemState, SyncStatus } from "@/lib/offline";

export const actionsLabel = (n: number) => `${n} action${n > 1 ? "s" : ""} en attente`;

type StatusLook = { tone: Tone; icon: LucideIcon; label: (pending: number) => string; short: (pending: number) => string };

/** The 4 states of M9: icon and words, never the colour alone. */
export const SYNC_STATUS_LOOK: Record<SyncStatus, StatusLook> = {
  synced: { tone: "success", icon: CloudCheck, label: () => "Synchronisé", short: () => "Synchronisé" },
  offline: {
    tone: "warning",
    icon: CloudOff,
    label: (n) => (n > 0 ? `Hors ligne — ${actionsLabel(n)}` : "Hors ligne"),
    short: (n) => (n > 0 ? `Hors ligne · ${n}` : "Hors ligne"),
  },
  syncing: { tone: "info", icon: RefreshCw, label: () => "Synchronisation…", short: () => "Synchro…" },
  error: { tone: "danger", icon: TriangleAlert, label: () => "Échec — Réessayer", short: () => "Échec" },
};

/** An operation of the queue sheet, by state. */
export const QUEUE_ITEM_LOOK: Record<QueueItemState, { tone: Tone; icon: LucideIcon; label: string }> = {
  pending: { tone: "warning", icon: Clock, label: "En attente d'envoi" },
  needs_confirmation: { tone: "info", icon: CalendarClock, label: "À confirmer" },
  office_review: { tone: "neutral", icon: Building2, label: "Transmise au secrétariat" },
  rejected: { tone: "danger", icon: Ban, label: "Refusée" },
};
