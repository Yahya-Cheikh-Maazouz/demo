"use client";

import { useCallback, useState } from "react";
import { ArrowRight, CalendarDays, CreditCard } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { formatTime } from "@/lib/format";
import type { BookingRules } from "@/lib/types";
import { CODE_SESSION_TITLE, codeSessionStatusMeta, STUDENT_TYPE_TITLE, studentStatusMeta } from "../lesson-meta";
import { usePlanningFeedback } from "../planning-feedback";
import { CancelDialog, type CancelIntent } from "./cancel-dialog";
import { durationLabel, lessonCancelMode, shortDay, type Reservation } from "./model";
import { ReservationDrawer } from "./reservation-drawer";
import { instructorLabel } from "@/lib/planning-motifs";

type ReservationsListProps = {
  items: Reservation[];
  /** Server time (ISO). */
  now: string;
  /** Lesson just requested (?demande=): its row is highlighted. */
  highlightId: string | null;
  policy: BookingRules["lateCancellationPolicy"];
  agencyPhone: string | null;
  readOnly: boolean;
};

/** Lessons and code sessions may share an id format: the drawer keys on both. */
const keyOf = (item: Reservation) => `${item.kind}:${item.id}`;

/**
 * The rows of « Mes réservations » (client's mockup: date, title, sub-line, badge, →), the details
 * drawer and the cancellation dialog. The dialog is a sibling of the drawer, not inside it: the
 * Escape and backdrop events of a nested <dialog> would bubble to the drawer through React.
 */
export function ReservationsList({ items, now, highlightId, policy, agencyPhone, readOnly }: ReservationsListProps) {
  const { announce } = usePlanningFeedback();
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [cancel, setCancel] = useState<{ key: string; intent: CancelIntent } | null>(null);
  const [cancelCount, setCancelCount] = useState(0);

  // Derived from the fresh list: once the lesson leaves it (cancelled, moved to the other tab,
  // « Reporter » redirected), the drawer and the dialog close by themselves.
  const opened = openKey ? (items.find((item) => keyOf(item) === openKey) ?? null) : null;
  const cancelled = cancel ? items.find((item) => keyOf(item) === cancel.key) : undefined;
  const cancelLesson = cancelled?.kind === "lesson" && !cancelled.ended ? cancelled.lesson : null;
  const cancelMode = cancelLesson ? lessonCancelMode(cancelLesson, now, policy) : null;

  const done = useCallback(
    (message: string) => {
      setCancel(null);
      setOpenKey(null);
      announce(message);
    },
    [announce],
  );

  return (
    <>
      <ul className="@container mt-4 divide-y divide-line border-t border-line">
        {items.map((item) => (
          <ReservationRow
            key={keyOf(item)}
            item={item}
            highlighted={item.kind === "lesson" && item.id === highlightId}
            onOpen={() => setOpenKey(keyOf(item))}
          />
        ))}
      </ul>

      <ReservationDrawer
        item={opened}
        onClose={() => setOpenKey(null)}
        now={now}
        policy={policy}
        agencyPhone={agencyPhone}
        readOnly={readOnly}
        onCancel={(intent) => {
          if (!opened) return;
          setCancelCount((count) => count + 1);
          setCancel({ key: keyOf(opened), intent });
        }}
        onDone={done}
      />

      <CancelDialog
        lesson={cancelLesson}
        mode={cancelMode}
        intent={cancel?.intent ?? "cancel"}
        openKey={cancelCount}
        onClose={() => setCancel(null)}
        onDone={done}
      />
    </>
  );
}

function ReservationRow({ item, highlighted, onOpen }: { item: Reservation; highlighted: boolean; onOpen: () => void }) {
  const title = item.kind === "code" ? CODE_SESSION_TITLE : STUDENT_TYPE_TITLE[item.lesson.type];
  const subline =
    item.kind === "code"
      ? `${formatTime(item.start)} · ${item.session.theme} · ${durationLabel(item.session.durationHours)}`
      : `${formatTime(item.start)} · ${instructorLabel(item.lesson)} · ${durationLabel(item.lesson.durationHours)}`;
  const status = item.kind === "code" ? codeSessionStatusMeta(item.session, item.ended) : studentStatusMeta(item.lesson, item.ended);
  const pendingPayment = item.kind === "lesson" && !item.ended && item.lesson.status === "attente_paiement";

  return (
    <li id={`rdv-${item.id}`} className="scroll-mt-24 py-1.5 lg:py-0.5">
      <button
        type="button"
        onClick={onOpen}
        aria-haspopup="dialog"
        className={cn(
          "group flex w-full items-center gap-3 rounded-2xl px-2 py-3 text-left transition-colors sm:gap-5 sm:px-3 lg:gap-2 lg:py-1 lg:px-2",
          highlighted ? "bg-brand-soft/50 ring-2 ring-brand/30 ring-inset hover:bg-brand-soft/70" : "hover:bg-subtle",
        )}
      >
        <span className="sr-only">
          {highlighted ? "Demande que vous venez d'envoyer. " : ""}Détails du rendez-vous :{" "}
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-1.5 @lg:flex-row @lg:items-center @lg:gap-5 lg:gap-2">
          <span className="flex shrink-0 items-center gap-2 font-bold whitespace-nowrap text-ink @lg:w-36 lg:w-32">
            <CalendarDays className="size-5 shrink-0 text-brand" aria-hidden />
            <time dateTime={item.start}>{shortDay(item.start)}</time>
          </span>
          <span className="min-w-0 flex-1">
            <span className="block font-bold text-ink">{title}</span>
            <span className="mt-0.5 block text-sm text-ink-muted tabular-nums lg:text-xs">{subline}</span>
            {status.hint && <span className="mt-0.5 block text-sm text-ink-muted lg:text-xs">{status.hint}</span>}
          </span>
          <span className="shrink-0">
            <Badge tone={status.tone} icon={status.icon}>
              {status.label}
            </Badge>
          </span>
        </span>
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full text-ink-subtle transition-colors group-hover:bg-surface group-hover:text-ink lg:size-8">
          <ArrowRight className="size-5 transition-transform group-hover:translate-x-0.5" aria-hidden />
        </span>
      </button>
      {pendingPayment && (
        <Alert
          tone="warning"
          className="mx-2 mt-1 mb-2 sm:mx-3"
          action={
            <ButtonLink href="/eleve/paiements" variant="secondary" icon={<CreditCard className="size-4" aria-hidden />}>
              Régler mes heures
            </ButtonLink>
          }
        >
          Votre solde ne couvre pas cette leçon : elle aura lieu une fois vos heures réglées.
        </Alert>
      )}
    </li>
  );
}
