"use client";

import type { CSSProperties, DragEvent } from "react";
import { TriangleAlert, UserRound } from "lucide-react";
import { cn } from "@/lib/cn";
import { formatDateLong, formatDayOfMonth, formatMonthShort, formatTime, formatWeekdayShort, initials } from "@/lib/format";
import { IN_ROOM_LABEL, instructorLabel, motifsLabel, PLANNING_ALERT_LABELS } from "@/lib/planning-motifs";
import type { PlanningLesson } from "@/lib/types";
import { CATEGORY_STYLE, cardFrame, cardStatus, isCancelled, isInRoom } from "./motif-meta";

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
  if (lesson.alerts.length > 0) parts.push(`Alerte : ${lesson.alerts.map((a) => PLANNING_ALERT_LABELS[a]).join(", ")}`);
  return parts.join(", ");
}

/**
 * `wrap` (inside a lesson card only): a long label (« En attente de paiement ») goes on two lines
 * instead of being cut, and a card too narrow for any word of it shows the status icon alone (the
 * status stays in the card's accessible name, like the 30-minute cards).
 */
export function StatusPill({ lesson, className, wrap = false }: { lesson: PlanningLesson; className?: string; wrap?: boolean }) {
  const status = cardStatus(lesson);
  return (
    <span
      className={cn(
        "inline-flex max-w-full items-center gap-1 px-1.5 text-[10px] font-bold",
        wrap ? "min-h-[18px] rounded-[9px] py-[3px] leading-3" : "h-[18px] rounded-full leading-none whitespace-nowrap",
        status.className,
        className,
      )}
    >
      <status.icon className="size-3 shrink-0" aria-hidden strokeWidth={2.5} />
      <span className={wrap ? "hidden min-w-0 @min-[4.75rem]/card:inline" : "truncate"}>{status.label}</span>
    </span>
  );
}

/** Red « Alerte » mark (U02: pictogram + explicit text, never colour alone). */
export function AlertMark({ lesson }: { lesson: PlanningLesson }) {
  if (lesson.alerts.length === 0) return null;
  return (
    <span className="inline-flex items-center gap-0.5 text-[10px] leading-none font-bold text-danger">
      <TriangleAlert className="size-3 shrink-0" aria-hidden strokeWidth={2.5} />
      Alerte
    </span>
  );
}

export type CardDensity = "mini" | "compact" | "regular";

/**
 * Outlined lesson (« Voir sur le planning », after a save): a pulsing amber halo, thicker than the
 * focus outline and of another colour (utility in globals.css); the board clears it after a few
 * seconds.
 */
export const HIGHLIGHT_CLASS = "planning-highlight";

/** Variant by the card's height on the grid: 30 min, 1 h (compact, U01), longer. */
export function densityFor(heightPx: number): CardDensity {
  if (heightPx < 52) return "mini";
  if (heightPx < 100) return "compact";
  return "regular";
}

type LessonCardProps = {
  lesson: PlanningLesson;
  density: CardDensity;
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
  onDragEnd?: () => void;
};

/**
 * A lesson on the hour grid (U01): zone 1 motif icon, student, « 08:00–09:00 · Conduite » (the
 * motif goes under the time when the line is too short, never cut, except on 30-minute cards); a
 * separator; zone 2 « Moniteur : Prénom Nom » (the name alone in a narrow lane) or « En Salle », the
 * status and a red « Alerte ».
 * The 1-hour variant (compact) keeps the student, the time and the motif first: zone 2 is one row,
 * status with the instructor's initials (none when the column already names him), the alert
 * pictogram next to the student. A button: click or Enter opens the sheet; its accessible name
 * carries every detail.
 */
export function LessonCard({
  lesson,
  density,
  style,
  className,
  instructorInColumn = false,
  highlighted,
  selected,
  draggable,
  onSelect,
  onDragStart,
  onDragEnd,
}: LessonCardProps) {
  const meta = CATEGORY_STYLE[lesson.type];
  const cancelled = isCancelled(lesson);
  const inRoom = isInRoom(lesson);
  const student = `${lesson.student.firstName} ${lesson.student.lastName}`;
  const motif = motifsLabel(lesson);

  return (
    <button
      type="button"
      data-lesson-id={lesson.id}
      draggable={draggable}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onClick={() => onSelect(lesson.id)}
      aria-label={lessonAccessibleName(lesson)}
      aria-haspopup="dialog"
      style={style}
      className={cn(
        "group/card @container/card flex min-w-0 flex-col overflow-hidden rounded-lg border border-l-[3px] text-left",
        // Compact: a zone 2 that no longer fits under a long motif wraps into a second column, beyond
        // the padding (gap) and out of sight, instead of being cut in half (student, time and motif
        // come first, U01).
        density === "compact" && "flex-wrap gap-x-4 *:w-full",
        cancelled ? "text-ink-muted" : "text-ink",
        "transition-[box-shadow,transform] duration-150",
        cardFrame(lesson),
        inRoom && "border-dashed",
        density === "mini" ? "px-1.5 py-0.5" : density === "compact" ? "px-2 py-1" : "px-2.5 py-1.5",
        draggable ? "cursor-grab active:cursor-grabbing" : "cursor-pointer",
        highlighted ? cn(HIGHLIGHT_CLASS, "z-20") : cn("z-10 shadow-sm hover:z-20 hover:shadow-raised", selected && "ring-2 ring-brand/70"),
        className,
      )}
    >
      {/* Zone 1: motif icon, student, time and motif (one box: it never wraps away). */}
      <span className="flex min-w-0 flex-col">
        <span className="flex min-w-0 items-center gap-1">
          <meta.icon className={cn("size-3.5 shrink-0", cancelled ? "text-ink-subtle" : meta.text)} aria-hidden strokeWidth={2.25} />
          <span className={cn("truncate text-xs leading-4 font-bold", cancelled && "line-through")}>{student}</span>
          {density === "mini" && (
            <span className="ml-auto flex shrink-0 items-center gap-1">
              <MiniStatus lesson={lesson} />
            </span>
          )}
          {density === "compact" && lesson.alerts.length > 0 && (
            <span className="ml-auto inline-flex shrink-0 items-center gap-0.5 text-[10px] leading-none font-bold text-danger">
              <TriangleAlert className="size-3 shrink-0" aria-hidden strokeWidth={2.5} />
              <span className="hidden @min-[13rem]/card:inline">Alerte</span>
            </span>
          )}
        </span>
        {/* The time may break after its dash in a narrow lane; the motif wraps under it rather than being cut (U01). */}
        <span
          className={cn(
            "flex min-w-0 gap-x-1 text-[11px] leading-[14px] text-ink-muted",
            density === "mini" ? "whitespace-nowrap" : "flex-wrap",
            cancelled && "line-through",
          )}
        >
          {/* The separator stays at the end of the time (no-break space), never alone on a line. */}
          <span className={cn("tabular-nums", density === "mini" && "shrink-0")}>
            {formatTime(lesson.start)}–<wbr />
            {formatTime(lesson.end)}
            {"\u00a0·"}
          </span>
          <span
            className={cn(
              "font-semibold",
              cancelled ? "text-ink-muted" : "text-ink",
              density === "mini" ? "truncate" : density === "compact" && "line-clamp-2",
            )}
          >
            {motif}
          </span>
        </span>
      </span>

      {density === "compact" && (
        // Zone 2 in one row, with its separator (they leave together): « En Salle » or the instructor's
        // initials (when the column does not name him and they fit beside the status), then the status.
        <span className="flex min-w-0 flex-col">
          <span aria-hidden className="my-px block border-t border-ink/10" />
          <span className="flex min-w-0 items-center gap-1 text-[11px] leading-[14px]">
            {inRoom ? (
              <span className="shrink-0 font-bold text-ink">{IN_ROOM_LABEL}</span>
            ) : (
              !instructorInColumn &&
              lesson.instructor && (
                <InstructorShort
                  firstName={lesson.instructor.firstName}
                  lastName={lesson.instructor.lastName}
                  visibility={initialsVisibility(cardStatus(lesson).label)}
                />
              )
            )}
            <StatusPill lesson={lesson} wrap className="min-w-0" />
          </span>
        </span>
      )}

      {density === "regular" && (
        <>
          <span aria-hidden className="my-1 block border-t border-ink/10" />
          {/* Zone 2: instructor or « En Salle » (the name goes on a second line in a narrow card), status, alert. */}
          <span className="flex min-w-0 items-start gap-1 text-[11px] leading-[14px] text-ink-muted">
            {inRoom ? (
              <span className="truncate font-bold text-ink">{IN_ROOM_LABEL}</span>
            ) : (
              <>
                <UserRound className="mt-px size-3 shrink-0" aria-hidden />
                <span className="line-clamp-2 min-w-0">
                  <span className="hidden @min-[6rem]/card:inline">Moniteur : </span>
                  <span className="font-semibold text-ink">{instructorLabel(lesson)}</span>
                </span>
              </>
            )}
          </span>
          <span className="mt-1 flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5">
            <StatusPill lesson={lesson} wrap />
            <AlertMark lesson={lesson} />
          </span>
        </>
      )}
    </button>
  );
}

/**
 * Smallest card (content box) where the instructor's initials (≈ 34 px with the gap) fit beside this
 * status pill: the status comes first. Written out in full so Tailwind finds the classes.
 */
function initialsVisibility(statusLabel: string): string {
  if (statusLabel.length <= 8) return "@min-[6.75rem]/card:flex"; // Confirmé, Effectué, Annulé, Absent
  if (statusLabel.length <= 13) return "@min-[7.75rem]/card:flex"; // À confirmer, À replanifier
  if (statusLabel.length <= 16) return "@min-[8.75rem]/card:flex"; // Effectué · signé
  return "@min-[11rem]/card:flex"; // En attente de paiement
}

/**
 * Compact zone 2: « KB », the full name once the card is wide enough, nothing in a card too narrow
 * for it and the status (the name stays in the card's accessible name and in the tooltip).
 */
function InstructorShort({ firstName, lastName, visibility }: { firstName: string; lastName: string; visibility: string }) {
  const full = `${firstName} ${lastName}`;
  return (
    <span className={cn("hidden shrink-0 items-center gap-0.5 font-semibold text-ink", visibility)} title={`Moniteur : ${full}`}>
      <UserRound className="size-3 shrink-0 text-ink-muted" aria-hidden />
      <span className="@min-[13rem]/card:hidden">{initials(firstName, lastName)}</span>
      <span className="hidden @min-[13rem]/card:inline">{full}</span>
    </span>
  );
}

/** 30-minute cards: the status icon and the alert pictogram only (the full text is in the accessible name). */
function MiniStatus({ lesson }: { lesson: PlanningLesson }) {
  const status = cardStatus(lesson);
  return (
    <>
      {lesson.alerts.length > 0 && <TriangleAlert className="size-3 text-danger" aria-hidden strokeWidth={2.5} />}
      <span className={cn("inline-flex size-4 items-center justify-center rounded-full", status.className)}>
        <status.icon className="size-2.5" aria-hidden strokeWidth={2.75} />
      </span>
    </>
  );
}

type ClusterCardProps = {
  lessons: PlanningLesson[];
  start: string;
  end: string;
  style?: CSSProperties;
  highlighted?: boolean;
  onOpen: () => void;
};

/** Chips shown in a « N RDV » card; the others are counted (« +2 »). */
const CLUSTER_CHIPS = 6;

/** « 1 annulé · 2 absents »: the lessons of a cluster that no longer take place, in words. */
function offLabel(lessons: PlanningLesson[]): string | null {
  const cancelled = lessons.filter((l) => isCancelled(l) && !l.noShow).length;
  const absent = lessons.filter((l) => isCancelled(l) && l.noShow).length;
  const parts = [
    cancelled > 0 ? `${cancelled} annulé${cancelled > 1 ? "s" : ""}` : null,
    absent > 0 ? `${absent} absent${absent > 1 ? "s" : ""}` : null,
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(" · ") : null;
}

/**
 * Week view with « Tous les moniteurs »: overlapping lessons of a day merged into one block
 * « 3 RDV · 09:00–10:30 » (F-9), one chip per lesson with its motif icon (hollow and struck through
 * when cancelled or absent, also counted in words). A click opens the day view of that day, one
 * column per instructor.
 */
export function ClusterCard({ lessons, start, end, style, highlighted, onOpen }: ClusterCardProps) {
  const alerts = lessons.some((l) => l.alerts.length > 0);
  const names = lessons.map(
    (l) => `${l.student.firstName} ${l.student.lastName} (${motifsLabel(l)}, ${instructorLine(l)}, ${cardStatus(l).label.toLowerCase()})`,
  );
  const off = offLabel(lessons);
  const more = lessons.length - CLUSTER_CHIPS;
  return (
    <button
      type="button"
      data-lesson-ids={lessons.map((l) => l.id).join(" ")}
      onClick={onOpen}
      aria-label={`${lessons.length} RDV, ${formatDateLong(start)}, ${shortRange(start, end)} : ${names.join(" ; ")}${alerts ? ". Alerte" : ""}. Voir la journée`}
      style={style}
      className={cn(
        "flex min-w-0 flex-col overflow-hidden rounded-lg border border-l-[3px] border-brand/30 border-l-brand bg-brand-soft px-2.5 py-1.5 text-left text-ink",
        "transition-shadow duration-150",
        highlighted ? cn(HIGHLIGHT_CLASS, "z-20") : "z-10 shadow-sm hover:z-20 hover:shadow-raised",
      )}
    >
      <span className="text-sm leading-5 font-extrabold">{lessons.length} RDV</span>
      <span className="text-[11px] leading-[14px] font-semibold text-ink-muted tabular-nums">
        {formatTime(start)}–<wbr />
        {formatTime(end)}
      </span>
      <span aria-hidden className="mt-1 flex flex-wrap items-center gap-1">
        {lessons.slice(0, CLUSTER_CHIPS).map((l) => (
          <MotifChip key={l.id} lesson={l} />
        ))}
        {more > 0 && <span className="text-[10px] font-bold text-ink-muted">+{more}</span>}
        {alerts && (
          <span className="ml-0.5 inline-flex items-center gap-0.5 text-[10px] font-bold text-danger">
            <TriangleAlert className="size-3" strokeWidth={2.5} />
            Alerte
          </span>
        )}
      </span>
      {off && (
        <span aria-hidden className="mt-0.5 text-[10px] leading-3 font-semibold text-ink-muted">
          {off}
        </span>
      )}
    </button>
  );
}

/** One lesson of a « N RDV » card: its motif icon on the motif colour; hollow, grey and struck through once cancelled or absent. */
function MotifChip({ lesson }: { lesson: PlanningLesson }) {
  const meta = CATEGORY_STYLE[lesson.type];
  const off = isCancelled(lesson);
  return (
    <span
      className={cn(
        "relative inline-flex size-4 shrink-0 items-center justify-center rounded-full",
        off ? "border border-dashed border-ink-subtle bg-surface text-ink-subtle" : cn(meta.swatch, "text-surface"),
      )}
    >
      <meta.icon className="size-2.5" strokeWidth={2.5} />
      {off && <span className="absolute inset-x-px top-1/2 h-px -rotate-45 bg-ink-muted" />}
    </span>
  );
}
