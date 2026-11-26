"use client";

import { useState } from "react";
import { HardDriveDownload, ListOrdered, RefreshCw } from "lucide-react";
import { TONE_BORDER, TONE_SOFT } from "@/components/ui/tone";
import { cn } from "@/lib/cn";
import { formatLastSync } from "@/lib/offline";
import { SYNC_STATUS_LOOK } from "./status-look";
import { SyncQueueSheet } from "./sync-queue-sheet";
import { useSync, type SyncApi } from "./use-sync";

/** Operations the instructor should look at: to confirm, or answered by the office / refused. */
export function notices(sync: Pick<SyncApi, "queue">): number {
  return sync.queue.filter((item) => item.state !== "pending").length;
}

/** « Dernière synchro : aujourd'hui à 08:12 ». */
export function SyncLastSync({ className }: { className?: string }) {
  const sync = useSync();
  if (!sync.available) return null;
  return <span className={cn("text-xs text-ink-subtle tabular-nums", className)}>Dernière synchro : {formatLastSync(sync.lastSyncAt, sync.clock)}</span>;
}

/** « Synchroniser »: sends the queue and downloads the day now (disabled offline). */
export function SyncNowButton({ className, iconOnly = false }: { className?: string; iconOnly?: boolean }) {
  const sync = useSync();
  if (!sync.available) return null;
  const disabled = !sync.online || sync.busy;
  return (
    <button
      type="button"
      onClick={() => void sync.syncNow().catch(() => undefined)}
      disabled={disabled}
      aria-busy={sync.busy || undefined}
      aria-label={iconOnly ? "Synchroniser maintenant" : undefined}
      title={sync.online ? undefined : "Indisponible hors connexion"}
      className={cn(
        "inline-flex h-12 min-w-12 items-center justify-center gap-2 rounded-xl border border-line-strong bg-surface px-3 text-sm font-semibold text-ink transition-colors hover:bg-subtle disabled:cursor-not-allowed disabled:opacity-50",
        className,
      )}
    >
      <RefreshCw className={cn("size-[18px]", sync.busy && "animate-spin motion-reduce:animate-none")} aria-hidden />
      {!iconOnly && "Synchroniser"}
    </button>
  );
}

/**
 * Network / sync badge of the instructor's header (M9): the state (« Synchronisé », « Hors ligne — 3
 * actions en attente », « Synchronisation… », « Échec — Réessayer ») opening « File d'attente (N) »,
 * with « Dernière synchro : aujourd'hui à 08:12 » under it from `md` (tablets); the « File
 * d'attente (N) » button from `md` too, and « Synchroniser » from `sm` (icon only, then with its
 * word from `xl`). Short words on a phone, the full ones from `sm` and for screen readers. A
 * queue kept in memory only (no IndexedDB) is said in the badge as well as in the sheet.
 */
export function SyncBadge({ className }: { className?: string }) {
  const sync = useSync();
  const [open, setOpen] = useState(false);
  if (!sync.available) return null;
  const look = SYNC_STATUS_LOOK[sync.status];
  const Icon = look.icon;
  const label = look.label(sync.pending);
  const toLook = notices(sync);
  const volatile = sync.ready && !sync.persistent;
  const lastSync = formatLastSync(sync.lastSyncAt, sync.clock);

  return (
    <div className={cn("flex shrink-0 items-center gap-2", className)}>
      {/* Announces state changes (« Hors ligne — 2 actions en attente ») without moving the focus. */}
      <span className="sr-only" role="status" aria-live="polite">
        {label}
      </span>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-label={`${label}. Dernière synchro : ${lastSync}.${volatile ? " File d'attente non conservée sur cet appareil." : ""} Ouvrir la file d'attente${toLook > 0 ? ` (${toLook} à vérifier)` : ""}.`}
        className={cn(
          "relative inline-flex h-12 max-w-[11rem] items-center gap-1.5 rounded-full border px-3 text-xs font-bold transition-colors sm:max-w-none sm:text-sm",
          TONE_SOFT[look.tone],
          TONE_BORDER[look.tone],
        )}
      >
        <Icon className={cn("size-4 shrink-0", sync.status === "syncing" && "animate-spin motion-reduce:animate-none")} aria-hidden strokeWidth={2.25} />
        <span className="min-w-0 text-left leading-tight">
          <span className="block truncate sm:hidden">{look.short(sync.pending)}</span>
          <span className="hidden truncate sm:block">{label}</span>
          {/* Tablets: the last sync time stays in sight (M9). */}
          <span className="hidden truncate text-[0.6875rem] font-medium tabular-nums opacity-80 md:block">Dernière synchro : {lastSync}</span>
        </span>
        {volatile && <HardDriveDownload className="size-4 shrink-0 text-warning" aria-hidden />}
        {toLook > 0 && <span aria-hidden className="absolute -top-0.5 -right-0.5 size-3 rounded-full border-2 border-surface bg-danger" />}
      </button>
      {/* The breakpoint sits on a wrapper: cn() does not merge classes (« hidden » would lose to « inline-flex »). */}
      <span className="hidden md:inline-flex">
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-haspopup="dialog"
          className={cn(
            "inline-flex h-12 items-center gap-2 rounded-xl px-3 text-sm font-semibold transition-colors hover:bg-subtle hover:text-ink",
            sync.pending > 0 || toLook > 0 ? "text-ink" : "text-ink-muted",
          )}
        >
          <ListOrdered className="size-[18px]" aria-hidden />
          File d&apos;attente ({sync.pending})
        </button>
      </span>
      {/* The breakpoints sit on wrappers: cn() does not merge classes, so « hidden » on the button would lose to its « inline-flex ». */}
      <span className="hidden sm:inline-flex xl:hidden">
        <SyncNowButton iconOnly />
      </span>
      <span className="hidden xl:inline-flex">
        <SyncNowButton />
      </span>
      <SyncQueueSheet open={open} onClose={() => setOpen(false)} />
    </div>
  );
}
