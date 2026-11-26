"use client";

import Link from "next/link";
import { useRef, useState, type DragEvent } from "react";
import { Plus } from "lucide-react";
import { TONE_SOLID } from "@/components/ui/tone";
import { cn } from "@/lib/cn";
import { formatDateLong, formatTime, formatTimeRange, initials } from "@/lib/format";
import { parisMinutes } from "@/lib/paris-time";
import type { PlanningCodeSession, PlanningLesson } from "@/lib/types";
import { LESSON_STATUS_META, LESSON_TYPE_META } from "../lesson-meta";
import { noonOf } from "./agenda-range";
import type { GridTarget } from "./time-grid";

export type CellColumn = {
  key: string;
  dayKey: string;
  /** Day view: one column per instructor. Creating or dropping here uses this instructor. */
  instructorId?: string;
  /** Header row: « Lun. » in the week view, the instructor's name in the day view. */
  label: string;
  /** Week view: the day's number, linking to its day view (as in the month view). */
  dayHref?: string;
  isToday: boolean;
  lessons: PlanningLesson[];
  codeSessions: PlanningCodeSession[];
  /** Leaves of the column, written at the bottom of the cell (« Congés moniteur » in the month view). */
  notes: string[];
};

type DayCellsProps = {
  columns: CellColumn[];
  variant: "semaine" | "jour";
  /** Week view with every instructor: the instructor's initials on each line. */
  showInstructor: boolean;
  canManage: boolean;
  isMovable: (lesson: PlanningLesson) => boolean;
  onSelect: (lessonId: string) => void;
  onCreateAt: (target: GridTarget) => void;
  onMove: (lessonId: string, target: GridTarget) => void;
};

type Entry = { kind: "lesson"; start: string; lesson: PlanningLesson } | { kind: "code"; start: string; session: PlanningCodeSession };

/**
 * Week and day views drawn like the month view (client feedback, 26 Nov): white cells, a status dot,
 * the time and the student. A click on a line opens the lesson panel; a line can be dragged to another
 * cell (another day, or another instructor in the day view) at the same time.
 */
export function DayCells({ columns, variant, showInstructor, canManage, isMovable, onSelect, onCreateAt, onMove }: DayCellsProps) {
  const dragging = useRef<{ id: string; minutes: number } | null>(null);
  const [dropKey, setDropKey] = useState<string | null>(null);
  const template = { gridTemplateColumns: `repeat(${columns.length}, minmax(0, 1fr))` };
  const isDay = variant === "jour";

  function handleDragOver(event: DragEvent<HTMLLIElement>, column: CellColumn) {
    if (!dragging.current) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    if (dropKey !== column.key) setDropKey(column.key);
  }

  function handleDrop(event: DragEvent<HTMLLIElement>, column: CellColumn) {
    event.preventDefault();
    const drag = dragging.current;
    dragging.current = null;
    setDropKey(null);
    if (!drag) return;
    onMove(drag.id, { dayKey: column.dayKey, minutes: drag.minutes, instructorId: column.instructorId });
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
      <div aria-hidden className="grid border-b border-line bg-subtle" style={template}>
        {columns.map((column) => (
          <span key={column.key} className="truncate px-2 py-2 text-center text-xs font-semibold text-ink-subtle">
            {column.label}
          </span>
        ))}
      </div>
      <ul className="grid" style={template}>
        {columns.map((column, index) => {
          const entries: Entry[] = [
            ...column.lessons.map((lesson) => ({ kind: "lesson" as const, start: lesson.start, lesson })),
            ...column.codeSessions.map((session) => ({ kind: "code" as const, start: session.start, session })),
          ].sort((a, b) => a.start.localeCompare(b.start));
          const count = column.lessons.filter((l) => l.status !== "annule").length;
          const cellTitle = isDay ? `${column.label}, ${formatDateLong(noonOf(column.dayKey))}` : formatDateLong(noonOf(column.dayKey));
          return (
            <li
              key={column.key}
              aria-label={`${cellTitle} : ${count === 0 ? "aucun RDV" : `${count} RDV`}`}
              className={cn("min-w-0 border-line transition-colors", index > 0 && "border-l", dropKey === column.key && "bg-brand-soft")}
              onDragOver={(event) => handleDragOver(event, column)}
              onDragLeave={(event) => {
                if (event.currentTarget.contains(event.relatedTarget as Node)) return;
                setDropKey(null);
              }}
              onDrop={(event) => handleDrop(event, column)}
            >
              <div className={cn("flex h-full flex-col gap-1.5 p-2", isDay ? "min-h-[30rem] sm:p-3" : "min-h-[26rem]")}>
                <div className="flex items-center justify-between gap-1">
                  {column.dayHref ? (
                    <Link
                      href={column.dayHref}
                      aria-label={`${formatDateLong(noonOf(column.dayKey))} : voir la journée`}
                      className={cn(
                        "flex size-7 items-center justify-center rounded-full text-sm font-semibold tabular-nums transition-colors",
                        column.isToday ? "bg-brand text-on-brand" : "text-ink hover:bg-subtle",
                      )}
                    >
                      {Number(column.dayKey.slice(8))}
                    </Link>
                  ) : (
                    <span className="text-xs font-semibold text-ink-subtle tabular-nums">
                      {count === 0 ? "Aucun RDV" : `${count} RDV`}
                    </span>
                  )}
                  {canManage && (
                    <button
                      type="button"
                      onClick={() => onCreateAt({ dayKey: column.dayKey, minutes: 8 * 60, instructorId: column.instructorId })}
                      aria-label={`Nouveau RDV : ${cellTitle}`}
                      aria-haspopup="dialog"
                      className="flex size-7 items-center justify-center rounded-full text-ink-subtle transition-colors hover:bg-subtle hover:text-brand"
                    >
                      <Plus className="size-4" aria-hidden />
                    </button>
                  )}
                </div>

                {entries.length > 0 && (
                  <ul className="flex min-w-0 flex-col gap-0.5">
                    {entries.map((entry) =>
                      entry.kind === "lesson" ? (
                        <li key={entry.lesson.id} className="min-w-0">
                          <LessonLine
                            lesson={entry.lesson}
                            isDay={isDay}
                            showInstructor={showInstructor}
                            movable={canManage && isMovable(entry.lesson)}
                            onSelect={onSelect}
                            onDragStart={(lesson) => {
                              dragging.current = { id: lesson.id, minutes: parisMinutes(lesson.start) };
                            }}
                            onDragEnd={() => {
                              dragging.current = null;
                              setDropKey(null);
                            }}
                          />
                        </li>
                      ) : (
                        <li
                          key={entry.session.id}
                          className={cn("flex min-w-0 items-center gap-1.5 px-1 py-0.5 text-ink-subtle", isDay ? "text-sm" : "text-xs")}
                        >
                          <span aria-hidden className="size-2 shrink-0 rounded-full border-[1.5px] border-ink-subtle" />
                          <span className="font-semibold tabular-nums">
                            {isDay ? formatTimeRange(entry.session.start, entry.session.end) : formatTime(entry.session.start)}
                          </span>
                          <span className="truncate">Cours de code · {entry.session.theme}</span>
                        </li>
                      ),
                    )}
                  </ul>
                )}

                {column.notes.length > 0 && (
                  <p className={cn("mt-auto truncate px-1 font-medium text-ink-subtle", isDay ? "text-sm" : "text-xs")}>
                    {column.notes.join(" · ")}
                  </p>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

type LessonLineProps = {
  lesson: PlanningLesson;
  isDay: boolean;
  showInstructor: boolean;
  movable: boolean;
  onSelect: (lessonId: string) => void;
  onDragStart: (lesson: PlanningLesson) => void;
  onDragEnd: () => void;
};

/** One line of a cell, as in the month view: status dot, time, student. Opens the lesson panel. */
function LessonLine({ lesson, isDay, showInstructor, movable, onSelect, onDragStart, onDragEnd }: LessonLineProps) {
  const status = LESSON_STATUS_META[lesson.status];
  const type = LESSON_TYPE_META[lesson.type];
  const cancelled = lesson.status === "annule";
  const student = `${lesson.student.firstName} ${lesson.student.lastName}`;
  const instructor = `${lesson.instructor.firstName} ${lesson.instructor.lastName}`;
  return (
    <button
      type="button"
      draggable={movable}
      onDragStart={(event) => {
        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData("text/plain", lesson.id);
        onDragStart(lesson);
      }}
      onDragEnd={onDragEnd}
      onClick={() => onSelect(lesson.id)}
      aria-label={`${type.label}, ${formatTimeRange(lesson.start, lesson.end)}, ${student}, avec ${instructor}, ${status.label}`}
      className={cn(
        "flex w-full min-w-0 items-center gap-1.5 rounded-md px-1 py-0.5 text-left text-ink-muted transition-colors hover:bg-subtle hover:text-ink",
        isDay ? "text-sm" : "text-xs",
        movable ? "cursor-grab active:cursor-grabbing" : "cursor-pointer",
      )}
    >
      <span aria-hidden className={cn("size-2 shrink-0 rounded-full", TONE_SOLID[status.tone])} />
      <span className="font-semibold tabular-nums">{isDay ? formatTimeRange(lesson.start, lesson.end) : formatTime(lesson.start)}</span>
      <span className={cn("truncate", cancelled && "line-through")}>{isDay ? student : lesson.student.lastName}</span>
      {isDay && (
        <span className="hidden min-w-0 truncate text-ink-subtle lg:inline">
          · {type.label}
          {lesson.vehicle ? ` · ${lesson.vehicle.label}` : ""}
        </span>
      )}
      {showInstructor && (
        <span className="ml-auto shrink-0 pl-1 text-[11px] font-semibold text-ink-subtle">
          {initials(lesson.instructor.firstName, lesson.instructor.lastName)}
        </span>
      )}
    </button>
  );
}
