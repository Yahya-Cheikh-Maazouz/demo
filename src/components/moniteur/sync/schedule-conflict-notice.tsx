"use client";

import { useId, useRef, useState } from "react";
import { CalendarClock, Check, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { formatRelativeDay, formatTimeRange } from "@/lib/format";
import type { ScheduleConflict } from "@/lib/offline";
import type { FieldOperationType } from "@/lib/types";
import { focusAfterRemoval } from "./focus";
import { useSync } from "./use-sync";

const CONFIRM_LABELS: Partial<Record<FieldOperationType, string>> = {
  LESSON_COMPLETE_AND_SIGN: "Confirmer la clôture",
  LESSON_CANCEL_FIELD: "Confirmer l'annulation",
  LESSON_CHECKIN: "Confirmer le début",
};

/** What « Retirer » loses, said before the second tap. */
const DISCARD_HINTS: Partial<Record<FieldOperationType, string>> = {
  LESSON_COMPLETE_AND_SIGN: "La séance signée et sa preuve seront effacées de cet appareil.",
  LESSON_CANCEL_FIELD: "L'annulation signalée sera effacée de cet appareil.",
  LESSON_CHECKIN: "Le début de séance sera effacé de cet appareil.",
};

/**
 * One lesson the office moved, cancelled or gave to someone else while the instructor worked
 * offline (SCHEDULE_UPDATED_BY_OFFICE): the server's message, the new time, « Confirmer » (resent
 * on the lesson's new version) and « Retirer » (two taps: the local entry is lost).
 */
export function ScheduleConflictCard({
  conflict,
  clock,
  onDone,
  className,
}: {
  conflict: ScheduleConflict;
  clock: string;
  /** After « Confirmer » or « Retirer »: the result, for the parent's status region (the card goes away). */
  onDone?: (message: string) => void;
  className?: string;
}) {
  const sync = useSync();
  const ref = useRef<HTMLElement>(null);
  const [busy, setBusy] = useState<"confirm" | "discard" | null>(null);
  const [askDiscard, setAskDiscard] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lesson = conflict.lesson;

  async function run(kind: "confirm" | "discard") {
    setBusy(kind);
    setError(null);
    // The card leaves with its buttons: the focus goes to the next card, or back to the page.
    const refocus = focusAfterRemoval(ref.current);
    try {
      if (kind === "confirm") await sync.confirmConflict(conflict.operationId);
      else await sync.discard(conflict.operationId);
      onDone?.(kind === "confirm" ? `${conflict.label} : confirmée sur la leçon telle qu'elle est maintenant.` : `${conflict.label} : saisie retirée de la tablette.`);
      refocus();
    } catch (e) {
      setError(e instanceof Error ? e.message : "L'action n'a pas pu être enregistrée sur cet appareil. Réessayez.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <article ref={ref} className={cn("rounded-2xl border border-line bg-surface p-4", className)} aria-label={conflict.label}>
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-info-soft text-info" aria-hidden>
          <CalendarClock className="size-5" />
        </span>
        <div className="min-w-0 flex-1 space-y-1">
          <p className="font-semibold text-ink">{conflict.label}</p>
          <p className="text-sm text-ink-muted">{conflict.message}</p>
          {lesson && lesson.status !== "annule" && lesson.status !== "a_replanifier" && (
            <p className="text-sm font-semibold text-ink tabular-nums">
              Nouvel horaire : {formatRelativeDay(lesson.start, clock || lesson.start)} · {formatTimeRange(lesson.start, lesson.end)}
            </p>
          )}
          {!conflict.canConfirm && (
            <p className="text-sm text-ink-muted">
              Cette leçon n&apos;est plus à confirmer depuis la tablette : retirez cette saisie, et voyez avec le secrétariat si besoin.
            </p>
          )}
        </div>
      </div>

      {askDiscard ? (
        <div className="mt-4 rounded-xl bg-danger-soft p-3">
          <p className="text-sm font-semibold text-danger">Retirer définitivement cette saisie ?</p>
          {DISCARD_HINTS[conflict.type] && <p className="mt-0.5 text-sm text-ink-muted">{DISCARD_HINTS[conflict.type]}</p>}
          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <Button variant="danger" onClick={() => void run("discard")} loading={busy === "discard"} disabled={busy !== null}>
              Retirer définitivement
            </Button>
            <Button variant="secondary" onClick={() => setAskDiscard(false)} disabled={busy !== null}>
              Garder
            </Button>
          </div>
        </div>
      ) : (
        <div className="mt-4 flex flex-col gap-2 sm:flex-row">
          {conflict.canConfirm && (
            <Button
              onClick={() => void run("confirm")}
              loading={busy === "confirm"}
              disabled={busy !== null}
              icon={<Check className="size-4" aria-hidden />}
            >
              {CONFIRM_LABELS[conflict.type] ?? "Confirmer"}
            </Button>
          )}
          <Button variant="secondary" onClick={() => setAskDiscard(true)} disabled={busy !== null} icon={<Undo2 className="size-4" aria-hidden />}>
            Retirer
          </Button>
        </div>
      )}
      {error && (
        <p role="alert" className="mt-2 text-sm font-medium text-danger">
          {error}
        </p>
      )}
    </article>
  );
}

/**
 * « Le secrétariat a modifié une leçon » (SCHEDULE_UPDATED_BY_OFFICE): shown at the top of the
 * instructor's screens until each change is confirmed or removed. `lessonId`: only that lesson's
 * (on the lesson sheet). Renders nothing without such a conflict.
 */
export function ScheduleConflictNotice({ lessonId, className }: { lessonId?: string; className?: string }) {
  const sync = useSync();
  const titleId = useId();
  const [done, setDone] = useState("");
  const all = sync.available ? sync.conflicts : [];
  const conflicts = lessonId ? all.filter((c) => c.lesson?.id === lessonId) : all;
  return (
    <div data-focus-scope>
      {/* What « Confirmer » / « Retirer » did, said once the card is gone. */}
      <p role="status" className="sr-only">
        {done}
      </p>
      {conflicts.length > 0 && (
        <section aria-labelledby={titleId} className={cn("mb-5 rounded-3xl border border-info/25 bg-info-soft p-4 sm:p-5", className)}>
          <h2 id={titleId} tabIndex={-1} data-focus-fallback className="font-bold text-ink outline-none">
            {conflicts.length > 1
              ? `Le secrétariat a modifié ${conflicts.length} leçons pendant que vous étiez hors ligne`
              : "Le secrétariat a modifié une leçon pendant que vous étiez hors ligne"}
          </h2>
          <p className="mt-1 text-sm text-ink-muted">
            Vos saisies sont gardées sur la tablette. Confirmez-les sur la leçon telle qu&apos;elle est maintenant, ou retirez-les.
          </p>
          <div className="mt-4 space-y-3">
            {conflicts.map((conflict) => (
              <ScheduleConflictCard key={conflict.operationId} conflict={conflict} clock={sync.clock} onDone={setDone} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
