"use client";

import type { CSSProperties } from "react";
import { Building2, Car, Lock, ShieldCheck, UserRound } from "lucide-react";
import { cn } from "@/lib/cn";
import { formatDateLong } from "@/lib/format";
import type { Planning, PlanningUnavailability } from "@/lib/types";
import { HATCH_STYLE } from "./motif-meta";

/** What an unavailability card says under « Indisponible » (I02): motif (+ detail), vehicle, instructor or agency. */
export type UnavailabilityLines = {
  /** « Formation continue · formation de formateur AAC ». */
  motif: string;
  vehicle: string | null;
  /** Instructor's full name, or « Agence Paris 11e ». */
  who: string | null;
  whoKind: "moniteur" | "agence" | null;
};

export function unavailabilityLines(occurrence: PlanningUnavailability, planning: Pick<Planning, "instructors" | "vehicles">): UnavailabilityLines {
  const instructor = occurrence.instructorId ? planning.instructors.find((i) => i.id === occurrence.instructorId) : undefined;
  const vehicle = occurrence.vehicleId ? planning.vehicles.find((v) => v.id === occurrence.vehicleId) : undefined;
  const office = occurrence.office;
  return {
    motif: occurrence.detail ? `${occurrence.motifLabel} · ${occurrence.detail}` : occurrence.motifLabel,
    vehicle: vehicle?.label ?? null,
    who: instructor ? `${instructor.firstName} ${instructor.lastName}` : office ? (/^agence\b/i.test(office) ? office : `Agence ${office}`) : null,
    whoKind: instructor ? "moniteur" : office ? "agence" : null,
  };
}

/** Accessible name: « Indisponible, mardi 8 décembre, 08:00–20:00 (toute la journée), Formation continue, Toyota Yaris, Karim Benali, sous conditions ». */
export function unavailabilityAccessibleName(occurrence: PlanningUnavailability, lines: UnavailabilityLines, range: string): string {
  return [
    "Indisponible",
    formatDateLong(occurrence.start),
    occurrence.allDay ? `${range} (toute la journée)` : range,
    lines.motif,
    lines.vehicle,
    lines.who,
    occurrence.conditional ? "sous conditions" : null,
    "voir la règle",
  ]
    .filter(Boolean)
    .join(", ");
}

type BlockProps = {
  occurrence: PlanningUnavailability;
  lines: UnavailabilityLines;
  /** Displayed range, « 08:00–20:00 » for a whole day (V-13). */
  range: string;
  /** Position on the hour grid (top, height, left, width). */
  style: CSSProperties;
  heightPx: number;
  /** Narrow side band (week view: next to the lessons that overlap it, or any instructor's or vehicle's under « Tous les moniteurs »). */
  band?: boolean;
  onOpen: (occurrence: PlanningUnavailability) => void;
};

/**
 * An unavailability on the hour grid (I02): grey, lightly hatched block over the blocked range, in
 * its own lane beside the lessons that overlap it. Its card at the top (lock, « Indisponible »,
 * range, motif, vehicle, instructor or agency, « Sous conditions ») is a button that opens the rule.
 * The hatched area lets clicks through to the free half-hours underneath. In a narrow week column
 * shared with lessons (or under « Tous les moniteurs »), the block is a side band: the lock, then who, the motif and the range written
 * from top to bottom over the whole band (the full text is in its name and tooltip).
 */
export function UnavailabilityBlock({ occurrence, lines, range, style, heightPx, band = false, onOpen }: BlockProps) {
  const small = heightPx < 60;
  const name = unavailabilityAccessibleName(occurrence, lines, range);
  if (band) {
    return (
      <div
        className="absolute z-[5] rounded-lg border border-motif-indisponibilite/30 bg-motif-indisponibilite-soft/60"
        style={{ ...HATCH_STYLE, ...style }}
      >
        <button
          type="button"
          data-unavailability-id={occurrence.id}
          onClick={() => onOpen(occurrence)}
          aria-label={name}
          aria-haspopup="dialog"
          title={name}
          className="flex size-full min-h-0 flex-col items-center gap-1 overflow-hidden rounded-lg border-t-[3px] border-t-motif-indisponibilite py-1 text-ink transition-shadow hover:shadow-raised"
        >
          <Lock className="size-3.5 shrink-0 text-warning" aria-hidden strokeWidth={2.5} />
          <span className="min-h-0 flex-1 overflow-hidden rounded-sm bg-motif-indisponibilite-soft/95 px-px text-start text-[11px] leading-[14px] text-ellipsis whitespace-nowrap [writing-mode:vertical-rl]">
            {/* Who (or which car) first: under « Tous les moniteurs » it is what the band must say before it is cut. */}
            {(lines.who ?? lines.vehicle) && <span className="font-bold">{lines.who ?? lines.vehicle} · </span>}
            <span className={lines.who ?? lines.vehicle ? "font-semibold" : "font-bold"}>{lines.motif}</span>
            <span className="text-ink-muted"> · {range}</span>
          </span>
        </button>
      </div>
    );
  }
  return (
    <div
      className="pointer-events-none absolute z-[5] rounded-lg border border-motif-indisponibilite/30 bg-motif-indisponibilite-soft/60"
      style={{ ...HATCH_STYLE, ...style }}
    >
      <button
        type="button"
        data-unavailability-id={occurrence.id}
        onClick={() => onOpen(occurrence)}
        aria-label={name}
        aria-haspopup="dialog"
        className={cn(
          "pointer-events-auto flex w-full min-w-0 flex-col gap-0.5 overflow-hidden rounded-lg border-l-[3px] border-l-motif-indisponibilite bg-motif-indisponibilite-soft/95 text-left text-ink",
          "transition-shadow hover:shadow-raised",
          small ? "max-h-full px-1.5 py-0.5" : "px-2 py-1.5",
        )}
      >
        <span className="flex min-w-0 flex-wrap items-center gap-x-1 text-[11px] leading-[14px]">
          <Lock className="size-3.5 shrink-0 text-warning" aria-hidden strokeWidth={2.5} />
          <span className="font-bold">Indisponible</span>
          <span className="ml-auto font-semibold text-ink-muted tabular-nums">{range}</span>
        </span>
        {!small && (
          <>
            <span className="line-clamp-2 text-[11px] leading-[14px] font-semibold text-ink">{lines.motif}</span>
            {lines.vehicle && (
              <span className="flex min-w-0 items-center gap-1 text-[11px] leading-[14px] text-ink-muted">
                <Car className="size-3 shrink-0" aria-hidden />
                <span className="truncate">{lines.vehicle}</span>
              </span>
            )}
            {lines.who && (
              <span className="flex min-w-0 items-center gap-1 text-[11px] leading-[14px] text-ink-muted">
                {lines.whoKind === "agence" ? (
                  <Building2 className="size-3 shrink-0" aria-hidden />
                ) : (
                  <UserRound className="size-3 shrink-0" aria-hidden />
                )}
                <span className="truncate">{lines.who}</span>
              </span>
            )}
            {occurrence.conditional && (
              <span className="flex items-center gap-1 text-[10px] leading-[14px] font-bold text-ink-muted">
                <ShieldCheck className="size-3 shrink-0" aria-hidden />
                Sous conditions
              </span>
            )}
          </>
        )}
      </button>
    </div>
  );
}

type ChipProps = {
  occurrence: PlanningUnavailability;
  lines: UnavailabilityLines;
  /** « 08:00 » (month) or « 08:00–20:00 » (list). */
  time: string;
  range: string;
  onOpen: (occurrence: PlanningUnavailability) => void;
  className?: string;
};

/** Month cell and phone list: « 08:00 · 🔒 Indisponible », the motif in bold, the resource. */
export function UnavailabilityChip({ occurrence, lines, time, range, onOpen, className }: ChipProps) {
  return (
    <button
      type="button"
      data-unavailability-id={occurrence.id}
      onClick={() => onOpen(occurrence)}
      aria-label={unavailabilityAccessibleName(occurrence, lines, range)}
      aria-haspopup="dialog"
      className={cn(
        "flex w-full min-w-0 flex-col rounded-md border border-l-[3px] border-motif-indisponibilite/30 border-l-motif-indisponibilite bg-motif-indisponibilite-soft px-1.5 py-1 text-left text-[11px] leading-[14px] text-ink",
        "transition-shadow hover:shadow-card",
        className,
      )}
      style={HATCH_STYLE}
    >
      <span className="flex min-w-0 items-center gap-1">
        <span className="shrink-0 tabular-nums">{time}</span>
        <span aria-hidden>·</span>
        <Lock className="size-3 shrink-0 text-warning" aria-hidden strokeWidth={2.5} />
        <span className="truncate">Indisponible</span>
      </span>
      <span className="truncate font-bold">{occurrence.motifLabel}</span>
      {lines.who && <span className="truncate text-ink-muted">{lines.vehicle ? `${lines.who} · ${lines.vehicle}` : lines.who}</span>}
      {!lines.who && lines.vehicle && <span className="truncate text-ink-muted">{lines.vehicle}</span>}
    </button>
  );
}
