"use client";

import { useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { CloudCheck, EyeOff, RefreshCw } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { TONE_SOFT } from "@/components/ui/tone";
import { cn } from "@/lib/cn";
import { formatTime } from "@/lib/format";
import { describeOperation, formatLastSync, type QueueItemState, type QueuedOperation } from "@/lib/offline";
import type { FieldSnapshot } from "@/lib/types";
import { focusAfterRemoval } from "./focus";
import { ScheduleConflictCard } from "./schedule-conflict-notice";
import { QUEUE_ITEM_LOOK, SYNC_STATUS_LOOK } from "./status-look";
import { useFieldSnapshot, useSync } from "./use-sync";

const plural = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`;

/** An operation of the queue: what it is, when it was entered, where it stands. */
function QueueRow({
  item,
  snapshot,
  clock,
  onHidden,
}: {
  item: QueuedOperation;
  snapshot: FieldSnapshot | null;
  clock: string;
  onHidden: (message: string) => void;
}) {
  const sync = useSync();
  const ref = useRef<HTMLLIElement>(null);
  const [hiding, setHiding] = useState(false);
  const look = QUEUE_ITEM_LOOK[item.state];
  const Icon = look.icon;
  const answered = item.state === "office_review" || item.state === "rejected";

  return (
    <li ref={ref} className="flex items-start gap-3 rounded-2xl border border-line bg-surface p-3.5">
      <span className={cn("flex size-10 shrink-0 items-center justify-center rounded-xl", TONE_SOFT[look.tone])} aria-hidden>
        <Icon className="size-5" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-ink">{describeOperation(item.operation, snapshot)}</p>
        <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-subtle tabular-nums">
          <Badge tone={look.tone}>{look.label}</Badge>
          <span>Saisie {formatLastSync(item.operation.clientTimestamp, clock)}</span>
        </p>
        {item.state === "pending" && item.attempts > 0 && item.lastError && (
          <p className="mt-1.5 text-xs text-ink-muted">
            {plural(item.attempts, "essai d'envoi", "essais d'envoi")}
            {item.lastAttemptAt ? `, le dernier à ${formatTime(item.lastAttemptAt)}` : ""} : {item.lastError}
          </p>
        )}
        {answered && item.result && <p className="mt-1.5 text-sm text-ink-muted">{item.result.message}</p>}
        {item.state === "office_review" && (
          <p className="mt-1 text-xs text-ink-subtle">Le secrétariat choisit la version à garder : vous n&apos;avez rien à refaire.</p>
        )}
        {answered && (
          <button
            type="button"
            onClick={() => {
              setHiding(true);
              // The row leaves with this button: the focus goes to the next row, or to « Fermer ».
              const refocus = focusAfterRemoval(ref.current);
              void sync
                .dismiss(item.id)
                .then(() => {
                  onHidden(`${describeOperation(item.operation, snapshot)} : masquée.`);
                  refocus();
                })
                .catch(() => setHiding(false));
            }}
            disabled={hiding}
            className="-ml-2.5 mt-1 inline-flex h-11 items-center gap-1.5 rounded-xl px-2.5 text-sm font-semibold text-ink-muted hover:bg-subtle hover:text-ink disabled:opacity-50"
          >
            <EyeOff className="size-4" aria-hidden />
            Masquer
          </button>
        )}
      </div>
    </li>
  );
}

function Section({ title, count, children }: { title: string; count: number; children: ReactNode }) {
  if (count === 0) return null;
  return (
    <section className="space-y-2.5">
      <h3 className="text-sm font-bold text-ink">
        {title} <span className="font-semibold text-ink-subtle tabular-nums">({count})</span>
      </h3>
      {children}
    </section>
  );
}

/**
 * « File d'attente (N) » (M9): the operations entered on this device that the server has not
 * applied yet, the lessons to confirm (changed by the office meanwhile), the ones sent to the office
 * for a decision and the refused ones, with « Synchroniser » / « Réessayer ».
 */
export function SyncQueueSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const sync = useSync();
  const { snapshot } = useFieldSnapshot();
  const look = SYNC_STATUS_LOOK[sync.status];
  const byState = (state: QueueItemState) => sync.queue.filter((item) => item.state === state);
  const pending = byState("pending");
  const review = byState("office_review");
  const rejected = byState("rejected");
  const retryAt = sync.retryAt && sync.error?.code !== "session" ? formatTime(sync.retryAt) : null;
  const [done, setDone] = useState("");

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={`File d'attente (${sync.pending})`}
      description={`${look.label(sync.pending)} · Dernière synchro : ${formatLastSync(sync.lastSyncAt, sync.clock)}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} data-focus-fallback>
            Fermer
          </Button>
          <Button
            onClick={() => void sync.syncNow().catch(() => undefined)}
            disabled={!sync.online}
            loading={sync.busy}
            icon={<RefreshCw className="size-4" aria-hidden />}
          >
            {sync.status === "error" ? "Réessayer" : "Synchroniser maintenant"}
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        {/* What « Masquer », « Confirmer » or « Retirer » did, said once the row is gone. */}
        <p role="status" className="sr-only">
          {done}
        </p>
        {sync.error && (
          <Alert
            tone="danger"
            title="La dernière synchronisation a échoué"
            action={
              sync.error.code === "session" ? (
                <Link href="/connexion?suite=%2Fmoniteur" className="text-sm font-semibold text-danger underline underline-offset-2">
                  Se reconnecter
                </Link>
              ) : undefined
            }
          >
            {sync.error.message}
            {retryAt && ` Prochain essai automatique vers ${retryAt}.`}
          </Alert>
        )}
        {!sync.online && (
          <Alert tone="warning" title="Hors connexion">
            Vos actions sont enregistrées sur cet appareil : elles partiront seules au retour du réseau.
          </Alert>
        )}
        {!sync.persistent && sync.ready && (
          <Alert tone="warning" title="File d'attente non conservée">
            Ce navigateur ne permet pas d&apos;enregistrer la file d&apos;attente sur l&apos;appareil (navigation privée ou stockage
            bloqué) : gardez cet onglet ouvert jusqu&apos;à la synchronisation.
          </Alert>
        )}

        {sync.queue.length === 0 ? (
          <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-line-strong px-4 py-8 text-center">
            <CloudCheck className="size-7 text-success" aria-hidden />
            <p className="font-semibold text-ink">Rien en attente</p>
            <p className="text-sm text-ink-muted">Toutes les actions saisies sur cet appareil ont été transmises.</p>
          </div>
        ) : (
          <>
            <Section title="À confirmer" count={sync.conflicts.length}>
              <div className="space-y-2.5">
                {sync.conflicts.map((conflict) => (
                  <ScheduleConflictCard key={conflict.operationId} conflict={conflict} clock={sync.clock} onDone={setDone} />
                ))}
              </div>
            </Section>
            <Section title="En attente d'envoi" count={pending.length}>
              <ul className="space-y-2.5">
                {pending.map((item) => (
                  <QueueRow key={item.id} item={item} snapshot={snapshot} clock={sync.clock} onHidden={setDone} />
                ))}
              </ul>
            </Section>
            <Section title="Transmises au secrétariat" count={review.length}>
              <ul className="space-y-2.5">
                {review.map((item) => (
                  <QueueRow key={item.id} item={item} snapshot={snapshot} clock={sync.clock} onHidden={setDone} />
                ))}
              </ul>
            </Section>
            <Section title="Refusées" count={rejected.length}>
              <ul className="space-y-2.5">
                {rejected.map((item) => (
                  <QueueRow key={item.id} item={item} snapshot={snapshot} clock={sync.clock} onHidden={setDone} />
                ))}
              </ul>
            </Section>
          </>
        )}
      </div>
    </Dialog>
  );
}
