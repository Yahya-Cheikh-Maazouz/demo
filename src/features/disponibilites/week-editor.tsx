"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { Check, Loader2, Plus, X } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DAYS, DAY_END, DAY_START, STEP, hourLabel, rangeCount, rangeLabel, toMinutes, toTime, type Day } from "@/lib/availability";
import { cn } from "@/lib/cn";
import type { Availability } from "@/lib/types";
import { saveWeekAction } from "./actions";
import { RangeDialog, type DialogTarget, type WeekRange } from "./range-dialog";
import { DayFrame, SHORTCUTS, WeekFrame } from "./week-frame";
import { createWeekSaver, type SaveStatus } from "./week-saver";

type Edge = "start" | "end";

/** Wait after an arrow key before saving, so that a held key sends one request. */
const KEY_DELAY_MS = 500;

const HOURS = Array.from({ length: (DAY_END - DAY_START) / 60 + 1 }, (_, i) => DAY_START + i * 60);
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const position = (minutes: number) => `${(clamp(minutes - DAY_START, 0, DAY_END - DAY_START) / (DAY_END - DAY_START)) * 100}%`;

const toWeek = (ranges: Availability[]): WeekRange[] => ranges.map((r, id) => ({ id, day: r.day, start: toMinutes(r.from), end: toMinutes(r.to) }));
const toRanges = (week: WeekRange[]): Availability[] => week.map((r) => ({ day: r.day, from: toTime(r.start), to: toTime(r.end) }));
const rangesOf = (week: WeekRange[], day: Day) => week.filter((r) => r.day === day).sort((a, b) => a.start - b.start);
const newId = (week: WeekRange[]) => Math.max(-1, ...week.map((r) => r.id)) + 1;

/** The first free space of a day, one hour at most; null when the day is full. */
function freeSpace(ranges: WeekRange[]): { start: number; end: number } | null {
  let start = DAY_START;
  for (const r of ranges) {
    if (r.start - start >= STEP) break;
    start = Math.max(start, r.end);
  }
  const limit = ranges.find((r) => r.start > start)?.start ?? DAY_END;
  return limit - start >= STEP ? { start, end: Math.min(limit, start + 60) } : null;
}

/** After the next paint: the element may only exist, or be enabled, once the week is drawn again. */
const focusSoon = (id: string) => requestAnimationFrame(() => document.getElementById(id)?.focus({ preventScroll: true }));

/** A round handle: dragged with the mouse, a finger or a pen, or moved with the keyboard. */
function Handle({
  label,
  value,
  min,
  max,
  edge,
  stacked,
  onMove,
  onDone,
  onOpen,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  edge: Edge;
  /** Another handle sits on this one or right beside it: start above the track, end below. */
  stacked: boolean;
  /** While dragging: shown, not saved. */
  onMove: (value: number) => void;
  onDone: (value: number, delay?: number) => void;
  onOpen: () => void;
}) {
  const drag = useRef<{ pointer: number; initial: number; offset: number } | null>(null);

  function valueAt(event: PointerEvent<HTMLElement>, offset: number) {
    const track = event.currentTarget.parentElement!.getBoundingClientRect();
    const minutes = DAY_START + ((event.clientX - offset - track.left) / track.width) * (DAY_END - DAY_START);
    return clamp(Math.round(minutes / STEP) * STEP, min, max);
  }

  function onPointerDown(event: PointerEvent<HTMLElement>) {
    if (event.button !== 0 || drag.current) return;
    event.preventDefault();
    const box = event.currentTarget.getBoundingClientRect();
    drag.current = { pointer: event.pointerId, initial: value, offset: event.clientX - (box.left + box.width / 2) };
    event.currentTarget.setPointerCapture(event.pointerId);
    event.currentTarget.focus({ preventScroll: true });
  }

  function onPointerMove(event: PointerEvent<HTMLElement>) {
    if (drag.current?.pointer === event.pointerId) onMove(valueAt(event, drag.current.offset));
  }

  function onPointerUp(event: PointerEvent<HTMLElement>) {
    const current = drag.current;
    if (current?.pointer !== event.pointerId) return;
    drag.current = null;
    const next = valueAt(event, current.offset);
    if (next === current.initial) onMove(next);
    else onDone(next);
  }

  /** The gesture was interrupted (call, system gesture…): back to where it started. */
  function onInterrupted(event: PointerEvent<HTMLElement>) {
    if (drag.current?.pointer !== event.pointerId) return;
    onMove(drag.current.initial);
    drag.current = null;
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === "Enter") return onOpen();
    const target = {
      ArrowLeft: value - STEP,
      ArrowDown: value - STEP,
      ArrowRight: value + STEP,
      ArrowUp: value + STEP,
      Home: min,
      End: max,
    }[event.key];
    if (target === undefined) return;
    event.preventDefault();
    const next = clamp(target, min, max);
    if (next !== value) onDone(next, KEY_DELAY_MS);
  }

  return (
    <span
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={value}
      aria-valuetext={`${hourLabel(value)}, de ${hourLabel(min)} à ${hourLabel(max)}`}
      onKeyDown={onKeyDown}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onInterrupted}
      onLostPointerCapture={onInterrupted}
      style={{ left: position(value) }}
      className={cn(
        "group/knob absolute z-1 flex w-9 -translate-x-1/2 cursor-ew-resize touch-none justify-center outline-none select-none focus:z-2 sm:w-7",
        !stacked && "top-1/2 h-11 -translate-y-1/2 items-center",
        stacked && (edge === "start" ? "bottom-1/2 h-6 items-end" : "top-1/2 h-6 items-start"),
      )}
    >
      <span className="size-[17px] rounded-full border-2 border-white bg-brand-strong shadow-[0_1px_4px_rgb(17_33_30/0.45)] transition-shadow group-hover/knob:ring-3 group-hover/knob:ring-brand/25 group-focus-visible/knob:ring-3 group-focus-visible/knob:ring-brand" />
      <span
        aria-hidden
        className="pointer-events-none absolute bottom-full hidden rounded-md bg-ink px-1.5 py-0.5 text-xs font-semibold whitespace-nowrap text-white tabular-nums group-active/knob:block"
      >
        {hourLabel(value)}
      </span>
    </span>
  );
}

function SaveIndicator({ status }: { status: SaveStatus }) {
  return (
    <p role="status" className="flex shrink-0 items-center gap-1 text-xs text-ink-muted">
      {status.kind === "saving" && (
        <>
          <Loader2 className="size-3.5 animate-spin" aria-hidden />
          <span className="max-sm:sr-only">Enregistrement…</span>
        </>
      )}
      {status.kind === "saved" && (
        <>
          <Check className="size-3.5 text-success" aria-hidden />
          <span className="max-sm:sr-only">Enregistré</span>
        </>
      )}
    </p>
  );
}

/**
 * « Votre semaine type »: the seven days with their ranges on one common scale. Each change is saved
 * when the handle is released or the dialog confirmed. Only the preferences change, never a lesson.
 */
export function WeekEditor({ recorded }: { recorded: Availability[] }) {
  const [week, setWeek] = useState(() => toWeek(recorded));
  const [target, setTarget] = useState<DialogTarget | null>(null);
  const [status, setStatus] = useState<SaveStatus>({ kind: "idle" });
  const [saver] = useState(() => createWeekSaver(recorded, saveWeekAction, setStatus));

  // Leaving the page within the app: what still waits is sent. Closing the tab: the browser asks first.
  useEffect(() => () => void saver.flush(), [saver]);
  const unsaved = status.kind === "saving" || status.kind === "error";
  useEffect(() => {
    if (!unsaved) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [unsaved]);

  function change(next: WeekRange[], delay?: number) {
    setWeek(next);
    saver.save(toRanges(next), delay);
  }
  const moved = (id: number, edge: Edge, value: number) => week.map((r) => (r.id === id ? { ...r, [edge]: value } : r));

  function remove(range: WeekRange) {
    change(week.filter((r) => r.id !== range.id));
    focusSoon(`ajouter-${range.day}`);
  }

  function applyRange(id: number | null, day: Day, start: number, end: number) {
    const range = { id: id ?? newId(week), day, start, end };
    change([...week.filter((r) => r.id !== id), range]);
    setTarget(null);
    focusSoon(`plage-${range.id}`);
  }

  function applyShortcut(days: Day[], start: number, end: number) {
    const first = newId(week);
    change([...week.filter((r) => !days.includes(r.day)), ...days.map((day, i) => ({ id: first + i, day, start, end }))]);
    setTarget(null);
  }

  function resolveConflict(current: Availability[], keepMine: boolean) {
    if (!keepMine) setWeek(toWeek(current));
    saver.settle(current, keepMine);
  }

  return (
    <>
      <WeekFrame
        shortcuts={SHORTCUTS.map((shortcut) => (
          <Button key={shortcut.label} variant="secondary" className="border-brand/40!" onClick={() => setTarget(shortcut)}>
            {shortcut.label}
          </Button>
        ))}
        badge={
          <>
            <SaveIndicator status={status} />
            <Badge tone="brand">{rangeCount(week.length)}</Badge>
          </>
        }
      >
        {DAYS.map((day) => {
          const ranges = rangesOf(week, day);
          const free = freeSpace(ranges);
          return (
            <DayFrame key={day} day={day} count={rangeCount(ranges.length)}>
              <div className="relative h-5 rounded-full bg-line shadow-[inset_0_1px_2px_rgb(17_33_30/0.14)] max-sm:mx-1">
                {ranges.map((r) => (
                  <span
                    key={r.id}
                    aria-hidden
                    style={{ left: position(r.start), right: `calc(100% - ${position(r.end)})` }}
                    className="@container absolute inset-y-0 flex items-center justify-center rounded-full bg-brand bg-linear-to-r from-[oklch(from_var(--brand)_calc(l+0.1)_calc(c*1.25)_h)] to-brand"
                  >
                    <span className="hidden text-[10px] font-bold whitespace-nowrap text-on-brand tabular-nums @min-[5rem]:block">{rangeLabel(r.start, r.end)}</span>
                  </span>
                ))}
                {ranges.flatMap((r, i) =>
                  (["start", "end"] as const).map((edge) => {
                    const before = ranges[i - 1]?.end ?? DAY_START;
                    const after = ranges[i + 1]?.start ?? DAY_END;
                    const touches = edge === "start" ? i > 0 && before === r.start : after === r.end && i < ranges.length - 1;
                    return (
                      <Handle
                        key={`${r.id}-${edge}`}
                        edge={edge}
                        label={`${day}, plage ${i + 1}, ${edge === "start" ? "début" : "fin"}`}
                        value={r[edge]}
                        min={edge === "start" ? before : r.start + STEP}
                        max={edge === "start" ? r.end - STEP : after}
                        stacked={touches || r.end - r.start <= STEP}
                        onMove={(value) => setWeek(moved(r.id, edge, value))}
                        onDone={(value, delay) => change(moved(r.id, edge, value), delay)}
                        onOpen={() => setTarget(r)}
                      />
                    );
                  }),
                )}
              </div>

              <div aria-hidden className="relative mt-1 h-3.5 text-[10px] leading-3.5 text-ink-subtle tabular-nums max-sm:mx-1">
                {HOURS.map((minutes) => (
                  <span
                    key={minutes}
                    style={{ left: position(minutes) }}
                    className="absolute -translate-x-1/2 first:translate-x-0 last:-translate-x-full max-sm:even:hidden"
                  >
                    {hourLabel(minutes)}
                  </span>
                ))}
              </div>

              <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-1">
                <ul className="flex min-w-0 flex-wrap items-center gap-1.5">
                  {ranges.length === 0 && <li className="text-xs text-ink-subtle">Aucune plage indiquée</li>}
                  {ranges.map((r) => {
                    const label = rangeLabel(r.start, r.end);
                    return (
                      <li key={r.id} className="flex h-10 items-center rounded-full bg-brand-soft text-[11px] font-semibold text-ink sm:h-6">
                        <button
                          type="button"
                          id={`plage-${r.id}`}
                          aria-label={`Modifier ${day} ${label}`}
                          onClick={() => setTarget(r)}
                          className="h-full rounded-l-full pr-0.5 pl-2 tabular-nums hover:text-brand sm:pr-1 sm:pl-2.5"
                        >
                          {label}
                        </button>
                        <button
                          type="button"
                          aria-label={`Supprimer ${day} ${label}`}
                          onClick={() => remove(r)}
                          className="flex h-full w-8 items-center justify-center rounded-r-full text-brand-strong hover:bg-danger-soft hover:text-danger sm:w-6"
                        >
                          <X className="size-3.5 sm:size-3" strokeWidth={2.75} aria-hidden />
                        </button>
                      </li>
                    );
                  })}
                </ul>
                {free ? (
                  <button
                    type="button"
                    id={`ajouter-${day}`}
                    aria-label={`Ajouter une plage · ${day}`}
                    onClick={() => setTarget({ day, id: null, ...free })}
                    className="ml-auto inline-flex h-11 items-center gap-0.5 rounded-lg text-[13px] font-bold text-brand-strong hover:bg-brand-soft sm:h-6 sm:px-1.5"
                  >
                    <Plus className="size-3.5" strokeWidth={2.5} aria-hidden />
                    Ajouter une plage
                  </button>
                ) : (
                  <button type="button" disabled className="ml-auto h-11 px-1.5 text-xs font-semibold text-ink-subtle sm:h-6">
                    Journée complète, aucun espace libre
                  </button>
                )}
              </div>
            </DayFrame>
          );
        })}
      </WeekFrame>

      {status.kind === "error" && (
        <div className="sticky bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-20 mt-3 lg:bottom-4">
          <Alert
            tone="danger"
            role="alert"
            title="Vos derniers changements ne sont pas enregistrés"
            className="shadow-raised"
            action={
              status.recorded ? (
                <>
                  <Button size="sm" onClick={() => resolveConflict(status.recorded!, true)}>
                    Garder les horaires affichés
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => resolveConflict(status.recorded!, false)}>
                    Reprendre ceux déjà enregistrés
                  </Button>
                </>
              ) : (
                <Button size="sm" onClick={() => void saver.flush()}>
                  Réessayer
                </Button>
              )
            }
          >
            {status.message}
          </Alert>
        </div>
      )}

      {target && (
        <RangeDialog target={target} week={week} onClose={() => setTarget(null)} onRange={applyRange} onShortcut={applyShortcut} />
      )}
    </>
  );
}
