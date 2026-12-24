"use client";

import { createContext, useContext, useState, type MouseEventHandler, type CSSProperties, type DragEvent } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Clock, TriangleAlert, UserRound, X } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { cn } from "@/lib/cn";
import { formatDateLong, formatDayOfMonth, formatMonthShort, formatTime, formatWeekdayShort, initials } from "@/lib/format";
import { IN_ROOM_LABEL, instructorLabel, motifsLabel, PLANNING_ALERT_LABELS } from "@/lib/planning-motifs";
import type { PlanningLesson } from "@/lib/types";
import { CATEGORY_STYLE, cardFrame, cardStatus, isCancelled, isInRoom } from "./motif-meta";

export const UnavailabilityConflictContext = createContext<(ruleId: string) => void>(() => {});

export function UnavailablePill({ lesson, iconOnly = false }: { lesson: PlanningLesson; iconOnly?: boolean }) {
  const open = useContext(UnavailabilityConflictContext);
  const ruleId = lesson.unavailableRuleIds?.[0];
  if (!ruleId) return null;
  const label = lesson.unavailableLabel ?? "Moniteur indisponible";
  if (iconOnly) {
    return (
      <button type="button" onClick={(event) => { event.stopPropagation(); open(ruleId); }}
        aria-haspopup="dialog"
        aria-label={`${label} : voir les rendez-vous concernés`}
        title={`${label} : voir les rendez-vous concernés`}
        className="relative z-10 inline-flex size-4 shrink-0 items-center justify-center rounded-full bg-warning-soft text-warning">
        <TriangleAlert className="size-3" aria-hidden strokeWidth={2.5} />
      </button>
    );
  }
  return (
    <button type="button" onClick={(event) => { event.stopPropagation(); open(ruleId); }}
      aria-haspopup="dialog" aria-label={`${label} : voir les rendez-vous concernés, ${lesson.student.firstName} ${lesson.student.lastName}`}
      className="relative z-20 max-w-full rounded-full text-left">
      <Badge tone="warning" icon={TriangleAlert} className="h-[18px] max-w-full px-1.5! py-0! text-[11px]!">
        <span className="truncate">{label}</span>
      </Badge>
    </button>
  );
}

/** « mar. 15 déc. » (alert and « À replanifier » lines). */
export const shortDate = (iso: string) => `${formatWeekdayShort(iso)} ${formatDayOfMonth(iso)} ${formatMonthShort(iso)}`;

/** « 08:00–09:00 » (the compact form of the cards). */
export const shortRange = (start: string, end: string) => `${formatTime(start)}–${formatTime(end)}`;

/** « Moniteur : Sophie Laurent » or « En Salle ». */
export const instructorLine = (lesson: Pick<PlanningLesson, "instructor">) =>
  isInRoom(lesson) ? IN_ROOM_LABEL : `Moniteur : ${instructorLabel(lesson)}`;

/** Full accessible name of a card (U05): every piece of information, even when the card is too small to show it. */
export function lessonAccessibleName(lesson: PlanningLesson): string {
  const parts = [
    `${lesson.student.firstName} ${lesson.student.lastName}`,
    `${formatDateLong(lesson.start)}, ${shortRange(lesson.start, lesson.end)}`,
    motifsLabel(lesson),
    instructorLine(lesson),
    cardStatus(lesson).label,
  ];
  if (lesson.unavailableRuleIds?.length) parts.push(lesson.unavailableLabel ?? "Moniteur indisponible");
  if (lesson.alerts.length > 0) parts.push(`Alerte : ${lesson.alerts.map((a) => PLANNING_ALERT_LABELS[a]).join(", ")}`);
  return parts.join(", ");
}

/**
 * One-line oval pill. `inCard` (grid lesson card only): a long label (« Effectué · signature en
 * attente ») shows its short form unless the card is wide, and a card too narrow for any word shows
 * the icon alone. The full label stays in the title and the card's accessible name.
 */
export function StatusPill({ lesson, className, inCard = false }: { lesson: PlanningLesson; className?: string; inCard?: boolean }) {
  const status = cardStatus(lesson);
  return (
    <span
      title={inCard ? status.label : undefined}
      className={cn(
        "inline-flex h-[18px] max-w-full items-center gap-1 rounded-full px-1.5 text-[11px] leading-none font-bold whitespace-nowrap",
        status.className,
        className,
      )}
    >
      <status.icon className="size-3 shrink-0" aria-hidden strokeWidth={2.5} />
      {inCard && status.short ? (
        <>
          <span className="hidden min-w-0 truncate @min-[4.75rem]/card:inline @min-[14rem]/card:hidden">{status.short}</span>
          <span className="hidden min-w-0 truncate @min-[14rem]/card:inline">{status.label}</span>
        </>
      ) : (
        <span className={inCard ? "hidden min-w-0 truncate @min-[4.75rem]/card:inline" : "truncate"}>{status.label}</span>
      )}
    </span>
  );
}

/** Red « Alerte » mark (U02: pictogram + explicit text, never colour alone). */
export function AlertMark({ lesson, className }: { lesson: PlanningLesson; className?: string }) {
  if (lesson.alerts.length === 0) return null;
  return (
    <span className={cn("inline-flex items-center gap-0.5 leading-none font-bold text-danger", className ?? "text-[11px]")}>
      <TriangleAlert className="size-3 shrink-0" aria-hidden strokeWidth={2.5} />
      Alerte
    </span>
  );
}

export type CardDensity = "mini" | "short" | "compact" | "regular";

/**
 * Outlined lesson (« Voir sur le planning », after a save): a pulsing amber halo, thicker than the
 * focus outline and of another colour (utility in globals.css); the board clears it after a few
 * seconds.
 */
export const HIGHLIGHT_CLASS = "planning-highlight";

/** Variant by the minutes shown on the grid: one line under 45 min (client's review), compact under 1 h, full card. */
export function densityFor(minutes: number): CardDensity {
  if (minutes < 45) return "mini";
  if (minutes <= 60) return "compact";
  return "regular";
}

type LessonCardProps = {
  lesson: PlanningLesson;
  density: CardDensity;
  /** Tighter card padding in the normal agenda; global view keeps its existing spacing. */
  compactMargins?: boolean;
  style?: CSSProperties;
  className?: string;
  /**
   * The column or the instructor filter already names the instructor: the compact variant drops it
   * (its accessible name keeps it).
   */
  instructorInColumn?: boolean;
  /** Outlined after « Voir sur le planning » or a save (pulsing halo, cleared after a few seconds). */
  highlighted?: boolean;
  /** Its sheet is open. */
  selected?: boolean;
  draggable?: boolean;
  onSelect: (lessonId: string) => void;
  onDragStart?: (event: DragEvent<HTMLButtonElement>) => void;
  onResizeStart?: (event: DragEvent<HTMLSpanElement>) => void;
  onDragEnd?: () => void;
};

/**
 * A lesson on the hour grid (U01, client's review of the card). Two equal halves on each side of a
 * thin separator: zone 1 (who, when, what) motif icon and student, then « 🕘 08:00–09:00 · Conduite »
 * (the motif goes under the time when the line is too short, never cut); zone 2 (metadata)
 * « Moniteur : Prénom Nom » on one line (the name alone, then the initials, as the card narrows) or
 * « En Salle », the status and a red « Alerte ». A half grows past the middle only when its content
 * needs it.
 * Up to 1 hour (compact), zone 2 is one row: initials and status. A card too low for the compact one
 * (short) keeps two lines: the mini line, then that row. Under 45 minutes (mini), one line
 * « 11:30 Emma Rousseau »: the motif by the card's colour, red marks for an alert or an absence, the
 * rest in the tooltip. A button: click or Enter opens the sheet; its accessible name carries every
 * detail.
 */
export function LessonCard({
  lesson,
  density,
  compactMargins = false,
  style,
  className,
  instructorInColumn = false,
  highlighted,
  selected,
  draggable,
  onSelect,
  onDragStart,
  onResizeStart,
  onDragEnd,
}: LessonCardProps) {
  const meta = CATEGORY_STYLE[lesson.type];
  const cancelled = isCancelled(lesson);
  const inRoom = isInRoom(lesson);
  const student = `${lesson.student.firstName} ${lesson.student.lastName}`;
  const motif = motifsLabel(lesson);
  const timeAndStudent = (
    <span className={cn("flex min-w-0 items-center gap-1 text-xs leading-4", cancelled && "line-through")}>
      <span className="shrink-0 tabular-nums">{formatTime(lesson.start)}</span>
      {/* A narrow card shortens the first name, like the grouped rows, rather than cutting the last name. */}
      <span className="truncate font-bold">
        <span className="@min-[8.5rem]/card:hidden">{lesson.student.firstName.charAt(0)}.</span>
        <span className="hidden @min-[8.5rem]/card:inline">{lesson.student.firstName}</span> {lesson.student.lastName}
      </span>
      {density === "mini" && <MiniMarks lesson={lesson} />}
    </span>
  );
  const instructorAndStatus = (
    <span className="flex min-w-0 items-center gap-1 text-[11px] leading-[14px]">
      {inRoom ? (
        <span className="shrink-0 font-bold text-ink">{IN_ROOM_LABEL}</span>
      ) : (
        !instructorInColumn &&
        lesson.instructor && (
          <InstructorShort
            firstName={lesson.instructor.firstName}
            lastName={lesson.instructor.lastName}
            visibility={initialsVisibility(cardStatus(lesson).short ?? cardStatus(lesson).label)}
          />
        )
      )}
      <StatusPill lesson={lesson} inCard className="min-w-0" />
      {density === "short" && lesson.alerts.length > 0 && <TriangleAlert className="ml-auto size-3 shrink-0 text-danger" aria-hidden strokeWidth={2.5} />}
    </span>
  );

  return (
    <div
      title={density === "mini" ? lessonAccessibleName(lesson) : undefined}
      style={style}
      className={cn(
        "group/card @container/card relative flex min-w-0 flex-col overflow-visible rounded-lg border border-l-[3px] text-left",
        cancelled ? "text-ink-muted" : "text-ink",
        "transition-[box-shadow,transform] duration-150",
        cardFrame(lesson),
        inRoom && "border-dashed",
        density === "mini"
          ? cn("justify-center", compactMargins ? "px-1" : "px-1.5")
          : density === "short"
            ? "px-1.5 pt-0.5 pb-1"
            : compactMargins
              ? "px-1.5 py-0.5"
              : "px-2 py-1",
        draggable ? "cursor-grab active:cursor-grabbing" : "cursor-pointer",
        highlighted
          ? cn(HIGHLIGHT_CLASS, "z-20")
          : cn("z-10 hover:z-20 hover:shadow-raised", !cancelled && "shadow-sm", selected && "ring-2 ring-brand/70"),
        className,
      )}
    >
      <button type="button" data-lesson-id={lesson.id} draggable={draggable} onDragStart={onDragStart} onDragEnd={onDragEnd}
        onClick={() => onSelect(lesson.id)} aria-label={lessonAccessibleName(lesson)} aria-haspopup="dialog"
        className="absolute inset-0 z-10 rounded-[inherit] focus-visible:outline-2 focus-visible:outline-brand" />
      {density === "mini" ? (
        timeAndStudent
      ) : density === "short" ? (
        <span className="flex min-w-0 flex-1 flex-col justify-center gap-0.5">
          {timeAndStudent}
          {instructorAndStatus}
        </span>
      ) : (
        <>
          {/* Zone 1: who, when, what. */}
          <span className="flex min-w-0 flex-1 flex-col justify-center-safe pb-0.5">
            <span className="flex min-w-0 items-center gap-1">
              <meta.icon className={cn("size-3.5 shrink-0", cancelled ? "text-ink-subtle" : meta.text)} aria-hidden strokeWidth={2.25} />
              <span className={cn("truncate text-xs leading-4 font-bold", cancelled && "line-through")}>{student}</span>
              {density === "compact" && lesson.alerts.length > 0 && (
                <span className="ml-auto inline-flex shrink-0 items-center gap-0.5 text-[11px] leading-none font-bold text-danger">
                  <TriangleAlert className="size-3 shrink-0" aria-hidden strokeWidth={2.5} />
                  <span className="hidden @min-[13rem]/card:inline">Alerte</span>
                </span>
              )}
            </span>
            {/* The time may break after its dash in a narrow lane; the motif wraps under it rather than being cut (U01). */}
            {/* A 1-hour (compact) card keeps it on one line: the clock only when there is room, a long motif cut (full in the preview). */}
            <span className={cn("flex min-w-0 items-center gap-x-1 text-[11px] leading-[14px]", density !== "compact" && "flex-wrap", cancelled && "line-through")}>
              {/* The separator stays at the end of the time (no-break space), never alone on a line; a narrow lane drops the clock. */}
              <span className={cn("tabular-nums", density === "compact" && "shrink-0 whitespace-nowrap")}>
                <Clock className={cn("mr-1 hidden size-3 align-[-2px]", density === "compact" ? "@min-[10rem]/card:inline-block" : "@min-[5.75rem]/card:inline-block")} aria-hidden strokeWidth={1.75} />
                {formatTime(lesson.start)}–<wbr />
                {formatTime(lesson.end)}
                {" ·"}
              </span>
              <span className={cn("font-semibold", density === "compact" && "min-w-0 truncate")}>{motif}</span>
            </span>
          </span>
          <span aria-hidden className="block border-t border-ink/10" />
          {/* Zone 2: instructor or « En Salle », status, alert. */}
          <span className="flex min-w-0 flex-1 flex-col justify-center-safe gap-0.5 pt-0.5">
            {density === "compact" ? (
              instructorAndStatus
            ) : (
              <>
                <span className="flex min-w-0 items-center gap-1 text-[11px] leading-[14px] text-ink-muted">
                  {lesson.instructor ? (
                    <InstructorLine firstName={lesson.instructor.firstName} lastName={lesson.instructor.lastName} />
                  ) : (
                    <span className="truncate font-bold text-ink">{IN_ROOM_LABEL}</span>
                  )}
                </span>
                <span className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5">
                  <StatusPill lesson={lesson} inCard />
                  <AlertMark lesson={lesson} />
                </span>
              </>
            )}
          </span>
        </>
      )}
      {draggable && density !== "mini" && (
        <span
          draggable
          role="img"
          aria-label="Poignée de redimensionnement"
          title="Faire glisser pour redimensionner"
          onDragStart={onResizeStart}
          onClick={(event) => event.stopPropagation()}
          className="absolute bottom-0 left-1/2 z-20 h-1 w-8 -translate-x-1/2 cursor-ns-resize rounded-full bg-ink-subtle/50 opacity-60 transition-opacity group-hover/card:opacity-100"
        />
      )}
      {density !== "regular" && (
        <span
          aria-hidden
          className="pointer-events-none invisible absolute top-full left-1/2 z-[60] mt-2 w-64 -translate-x-1/2 rounded-xl border border-line bg-surface p-3 text-left opacity-0 shadow-raised transition-[opacity,visibility] duration-150 group-hover/card:visible group-hover/card:opacity-100 group-focus-within/card:visible group-focus-within/card:opacity-100"
        >
          <span className="block truncate text-sm font-bold text-ink">{student}</span>
          <span className="mt-1 block text-xs text-ink-muted">
            {shortRange(lesson.start, lesson.end)} · {motif}
          </span>
          <span className="mt-1 block text-xs font-semibold text-ink-muted">{instructorLine(lesson)}</span>
          <span className="mt-2 flex items-center gap-1 text-xs font-bold text-ink">
            <StatusPill lesson={lesson} />
            {lesson.alerts.length > 0 && <AlertMark lesson={lesson} />}
          </span>
        </span>
      )}
      <UnavailablePill lesson={lesson} />
    </div>
  );
}

/**
 * Smallest card (content box) where the instructor's avatar (20 px and the gap) fits beside this
 * status pill: the status comes first. Written out in full so Tailwind finds the classes.
 */
function initialsVisibility(statusLabel: string): string {
  if (statusLabel.length <= 8) return "@min-[6.75rem]/card:flex"; // Confirmé, Effectué, Annulé, Absent
  if (statusLabel.length <= 13) return "@min-[7.75rem]/card:flex"; // À confirmer, À replanifier
  if (statusLabel.length <= 16) return "@min-[8.75rem]/card:flex"; // Effectué · signé, Absent · facturé
  return "@min-[11rem]/card:flex"; // En attente de paiement
}

export function instructorAvatarTone(firstName: string, lastName: string): string {
  const key = `${firstName}${lastName}`.split("").reduce((sum, char) => sum + char.charCodeAt(0), 0) % 5;
  return [
    "bg-blue-100 text-blue-700 ring-blue-300/60",
    "bg-violet-100 text-violet-700 ring-violet-300/60",
    "bg-amber-100 text-amber-700 ring-amber-300/60",
    "bg-emerald-100 text-emerald-700 ring-emerald-300/60",
    "bg-rose-100 text-rose-700 ring-rose-300/60",
  ][key];
}

/**
 * Compact zone 2: the instructor's initials avatar, the full name once the card is wide enough,
 * nothing in a card too narrow for it and the status (the name stays in the card's accessible name
 * and in the tooltip).
 */
export function InstructorShort({ firstName, lastName, visibility }: { firstName: string; lastName: string; visibility: string }) {
  const full = `${firstName} ${lastName}`;
  return (
    <span className={cn("hidden shrink-0 items-center gap-1 font-semibold text-ink", visibility)} title={`Moniteur : ${full}`}>
      <Avatar initials={initials(firstName, lastName)} size="xs" className={cn("ring-1", instructorAvatarTone(firstName, lastName))} />
      <span className="hidden @min-[13rem]/card:inline">{full}</span>
    </span>
  );
}

/**
 * « Moniteur : Prénom Nom » on one line, never two (client's review): the label goes first as the
 * card narrows, then the name gives way to the initials avatar (full name in the tooltip).
 */
function InstructorLine({ firstName, lastName }: { firstName: string; lastName: string }) {
  const full = `${firstName} ${lastName}`;
  return (
    <span className="flex min-w-0 items-center gap-1" title={`Moniteur : ${full}`}>
      <Avatar initials={initials(firstName, lastName)} size="xs" className={cn("ring-1 @min-[5.75rem]/card:hidden", instructorAvatarTone(firstName, lastName))} />
      <UserRound className="hidden size-3 shrink-0 @min-[6.5rem]/card:block" aria-hidden />
      <span className="hidden min-w-0 truncate @min-[5.75rem]/card:block">
        <span className="hidden @min-[10rem]/card:inline">Moniteur : </span>
        <span className="font-semibold text-ink">{full}</span>
      </span>
    </span>
  );
}

/** Cards under 45 minutes: only what needs attention stays visible, in red (absence, alert); the status is in the tooltip. */
function MiniMarks({ lesson }: { lesson: PlanningLesson }) {
  const absent = lesson.status === "annule" && lesson.noShow;
  if (!absent && lesson.alerts.length === 0) return null;
  return (
    <span className="ml-auto flex shrink-0 items-center gap-0.5 text-danger">
      {absent && <X className="size-3" aria-hidden strokeWidth={2.75} />}
      {lesson.alerts.length > 0 && <TriangleAlert className="size-3" aria-hidden strokeWidth={2.5} />}
    </span>
  );
}

type ClusterCardProps = {
  lessons: PlanningLesson[];
  start: string;
  end: string;
  /** Height on the grid: how many lesson lines fit. */
  heightPx: number;
  style?: CSSProperties;
  className?: string;
  highlighted?: boolean;
  onOpenDay: () => void;
  onSelectLesson: (lessonId: string) => void;
};

/** One lesson line of a « N RDV » card: 16 px + 2 px gap. Frame (padding + borders): 10 px; header line: 18 px. */
const CLUSTER_ROW_PX = 18;
const CLUSTER_FRAME_PX = 10;
const CLUSTER_HEADER_PX = 18;
const linesIn = (px: number) => Math.floor((px + 2) / CLUSTER_ROW_PX);

/**
 * Week view with « Tous les moniteurs »: overlapping lessons of a day merged into one block (F-9),
 * one line per lesson (« C. Robert · SL ») on its motif colour with its status, so who, what and
 * which status read without a click (client's review). The header « 3 RDV · 09:00–10:30 » shows
 * when every line fits under it; a card too short for all lines ends with « +2 autres ».
 */
function ClusterHeading({ count, start, end }: { count: number; start: string; end: string }) {
  return (
    <span className="flex flex-wrap items-baseline gap-x-1 text-[11px] leading-4">
      <span className="shrink-0 whitespace-nowrap font-extrabold">{count} RDV</span>
      <span className="shrink-0 whitespace-nowrap font-semibold text-ink-muted tabular-nums">{shortRange(start, end)}</span>
    </span>
  );
}

export function ClusterCard({ onOpenDay, onSelectLesson, ...card }: ClusterCardProps) {
  const [anchor, setAnchor] = useState<HTMLButtonElement | null>(null);
  return (
    <>
      <ClusterTrigger {...card} expanded={Boolean(anchor)} onOpen={(event) => {
        event.currentTarget.focus({ preventScroll: true });
        setAnchor(event.currentTarget);
      }} />
      {anchor && (
        <Dialog open anchor={anchor} onClose={() => setAnchor(null)} title={`${card.lessons.length} rendez-vous`} description={formatDateLong(card.start)}
          footer={<Button variant="secondary" onClick={() => { setAnchor(null); onOpenDay(); }}>Voir la journée</Button>}>
          <div className="space-y-1" onKeyDown={(event) => {
            if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
            const rows = Array.from(event.currentTarget.querySelectorAll("button"));
            const index = rows.indexOf(document.activeElement as HTMLButtonElement);
            event.preventDefault();
            rows[(index + (event.key === "ArrowDown" ? 1 : -1) + rows.length) % rows.length]?.focus();
          }}>
            {card.lessons.map((lesson, index) => {
              const meta = CATEGORY_STYLE[lesson.type];
              const who = lesson.instructor;
              return (
                <button key={lesson.id} type="button" data-autofocus={index === 0 || undefined} aria-label={lessonAccessibleName(lesson)} aria-haspopup="dialog"
                  className="flex min-h-(--button-height) w-full flex-wrap items-center gap-2 rounded-lg border border-line px-3 py-2 text-left hover:bg-subtle"
                  onClick={() => { setAnchor(null); onSelectLesson(lesson.id); }}>
                  <span className="font-semibold tabular-nums">{shortRange(lesson.start, lesson.end)}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block break-words font-bold">{lesson.student.firstName} {lesson.student.lastName}</span>
                    <span className="flex items-center gap-1 text-xs text-ink-muted"><meta.icon className={cn("size-4 shrink-0", meta.text)} aria-hidden />{motifsLabel(lesson)}</span>
                  </span>
                  {who ? <Avatar size="xs" initials={initials(who.firstName, who.lastName)} className={instructorAvatarTone(who.firstName, who.lastName)} /> : <span className="text-xs">{IN_ROOM_LABEL}</span>}
                  <StatusPill lesson={lesson} />
                </button>
              );
            })}
          </div>
        </Dialog>
      )}
    </>
  );
}

type ClusterTriggerProps = Omit<ClusterCardProps, "onOpenDay" | "onSelectLesson"> & {
  expanded: boolean;
  onOpen: MouseEventHandler<HTMLButtonElement>;
};

function ClusterTrigger({ lessons, start, end, heightPx, style, className, highlighted, expanded, onOpen }: ClusterTriggerProps) {
  const alerts = lessons.some((l) => l.alerts.length > 0);
  const preview = lessons.map(
    (l) => `${shortRange(l.start, l.end)} ${l.student.firstName} ${l.student.lastName} (${motifsLabel(l)}, ${instructorLine(l)}, ${cardStatus(l).label.toLowerCase()})`,
  ).join("\n");
  if (lessons.some((lesson) => lesson.unavailableRuleIds?.length)) {
    return (
      <div style={style} title={preview} className={cn(
        "flex min-w-0 flex-col gap-0.5 overflow-hidden rounded-lg border border-line-strong bg-surface p-1 text-ink",
        highlighted ? cn(HIGHLIGHT_CLASS, "z-20") : "z-10 shadow-sm hover:z-20 hover:shadow-raised",
        className,
      )}>
        <button type="button" data-lesson-ids={lessons.map((lesson) => lesson.id).join(" ")}
          onClick={onOpen} aria-haspopup="dialog" aria-expanded={expanded} aria-label={`Ouvrir la liste des ${lessons.length} RDV : ${preview}`}
          className="shrink-0 rounded-sm px-0.5 text-left after:absolute after:inset-0">
          <ClusterHeading count={lessons.length} start={start} end={end} />
        </button>
        <div className="min-h-0 space-y-0.5 overflow-y-auto">
          {lessons.map((lesson) => <ClusterLine key={lesson.id} lesson={lesson} />)}
        </div>
      </div>
    );
  }
  const header = lessons.length <= linesIn(heightPx - CLUSTER_FRAME_PX - CLUSTER_HEADER_PX);
  const fit = header ? lessons.length : linesIn(heightPx - CLUSTER_FRAME_PX);
  const shown = lessons.length <= fit ? lessons : lessons.slice(0, Math.max(fit - 1, 0));
  const more = lessons.length - shown.length;
  return (
    <button
      type="button"
      data-lesson-ids={lessons.map((l) => l.id).join(" ")}
      onClick={onOpen}
      aria-haspopup="dialog"
      aria-expanded={expanded}
      aria-label={`Ouvrir la liste des ${lessons.length} RDV, ${formatDateLong(start)}, ${shortRange(start, end)} : ${preview}${alerts ? ". Alerte" : ""}`}
      title={preview}
      style={style}
      className={cn(
        "flex min-w-0 flex-col gap-0.5 overflow-hidden rounded-lg border border-line-strong bg-surface p-1 text-left text-ink",
        "transition-[box-shadow,filter] duration-150",
        highlighted ? cn(HIGHLIGHT_CLASS, "z-20") : "z-10 shadow-sm hover:z-20 hover:shadow-raised",
        className,
      )}
    >
      {header && (
        <span className="shrink-0 px-0.5">
          <ClusterHeading count={lessons.length} start={start} end={end} />
        </span>
      )}
      <span className="min-h-0 space-y-0.5 overflow-y-auto">
        {shown.map((l) => (
          <ClusterLine key={l.id} lesson={l} />
        ))}
      </span>
      {more > 0 && (
        <span aria-hidden className="h-4 shrink-0 px-0.5 text-[11px] leading-4 font-bold text-ink-muted">
          {shown.length > 0 ? `+${more} autre${more > 1 ? "s" : ""}` : `${more} RDV`}
        </span>
      )}
    </button>
  );
}

/** « 🚗 C. Robert · SL ✓ »: the motif icon and tint, the student, the instructor's initials (« Salle » in room), the status icon. */
function ClusterLine({ lesson }: { lesson: PlanningLesson }) {
  const meta = CATEGORY_STYLE[lesson.type];
  const status = cardStatus(lesson);
  const cancelled = isCancelled(lesson);
  const who = lesson.instructor ? initials(lesson.instructor.firstName, lesson.instructor.lastName) : "Salle";
  return (
    <span
      aria-hidden={lesson.unavailableRuleIds?.length ? undefined : true}
      className={cn("@container/row flex h-4 min-w-0 shrink-0 items-center gap-1 whitespace-nowrap rounded-sm border-l-[3px] pl-1 text-[11px] leading-4", cardFrame(lesson))}
    >
      <meta.icon className={cn("hidden size-3 shrink-0 @min-[10rem]/row:block", cancelled ? "text-ink-subtle" : meta.text)} strokeWidth={2.25} />
      {/* Narrow rows keep the start time only, so the name stays readable; the full range is in the group's preview. */}
      <span className="shrink-0 tabular-nums">
        {formatTime(lesson.start)}
        <span className="hidden @min-[13rem]/row:inline">–{formatTime(lesson.end)}</span>
      </span>
      <span className={cn("min-w-0 truncate font-semibold", cancelled && "line-through")}>
        {lesson.student.firstName.charAt(0)}. {lesson.student.lastName}
      </span>
      <span className={cn("shrink-0 text-ink-muted", cancelled && "line-through")}>· {who}</span>
      <span className="ml-auto flex shrink-0 items-center gap-1">
        {lesson.unavailableRuleIds?.length ? <UnavailablePill lesson={lesson} iconOnly /> : lesson.alerts.length > 0 && <TriangleAlert className="size-3 text-danger" strokeWidth={2.5} />}
        <span className={cn("inline-flex size-4 items-center justify-center rounded-full", status.className)}>
          <status.icon className="size-2.5" strokeWidth={2.5} />
        </span>
      </span>
    </span>
  );
}
