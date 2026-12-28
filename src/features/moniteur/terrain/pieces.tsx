"use client";

// Small pieces of the Terrain screens: status badge, balance light, « Itinéraire » (Google Maps /
// Waze), « Appeler », local-sync note. Big targets (48 px and more): the tablet is used in the car.

import { useId, useState, useSyncExternalStore } from "react";
import { ChevronDown, CloudUpload, FileWarning, Navigation, Phone } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { buttonStyles } from "@/components/ui/button";
import { TONE_BORDER, TONE_SOFT, TONE_SOLID } from "@/components/ui/tone";
import { callTarget, telHref } from "@/features/moniteur/lesson-card";
import { cn } from "@/lib/cn";
import type { InstructorStudent, StudentBalanceLight } from "@/lib/types";
import { BALANCE_LOOK, TERRAIN_STATUS_META, googleMapsHref, plural, wazeHref, type TerrainStatus } from "./model";

/** A computer where the page is wide (the shell's xl:pointer-fine): a list shows as lines, the selected one's card beside. */
const DESK_MEDIA = "(min-width: 80rem) and (pointer: fine)";
const watchDesk = (onChange: () => void) => {
  const media = window.matchMedia(DESK_MEDIA);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
};
export const useDeskLayout = () => useSyncExternalStore(watchDesk, () => window.matchMedia(DESK_MEDIA).matches, () => false);

/** Height of the Terrain action buttons (48 px minimum, one hand in the car). */
export const TOUCH = "min-h-12 text-base pc:min-h-(--button-height) pc:text-[13px]";

export function TerrainStatusBadge({ status, signed, className }: { status: TerrainStatus; signed?: boolean; className?: string }) {
  const meta = TERRAIN_STATUS_META[status];
  return (
    <Badge tone={meta.tone} icon={meta.icon} className={className}>
      {status === "cloturee" && signed ? "Clôturée & signée" : meta.label}
    </Badge>
  );
}

/** « Solde OK » / « Solde bas » / « Heures à régler »: dot + icon + word, never an amount. */
/** « Dossier incomplet » (client's PWA PDF: orange dot for a missing document): a word, never which document. */
export function FileIncompleteBadge({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2 rounded-full border px-3 py-1 text-sm font-semibold", TONE_SOFT.warning, TONE_BORDER.warning, className)}>
      <span aria-hidden className={cn("size-2.5 shrink-0 rounded-full", TONE_SOLID.warning)} />
      <FileWarning className="size-4 shrink-0" aria-hidden />
      Dossier incomplet
    </span>
  );
}

export function BalanceLightBadge({ balance, className }: { balance: StudentBalanceLight; className?: string }) {
  const look = BALANCE_LOOK[balance.color];
  const Icon = look.icon;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-2 rounded-full border px-3 py-1 text-sm font-semibold",
        TONE_SOFT[look.tone],
        TONE_BORDER[look.tone],
        className,
      )}
    >
      <span aria-hidden className={cn("size-2.5 shrink-0 rounded-full", TONE_SOLID[look.tone])} />
      <Icon className="size-4 shrink-0" aria-hidden />
      <span>
        <span className="sr-only">{look.spoken} : </span>
        {balance.label}
      </span>
    </span>
  );
}

/** « Appeler » the student, or the legal guardian of a minor without direct phone contact. */
export function CallButton({
  student,
  className,
  variant = "secondary",
}: {
  student: Pick<InstructorStudent, "firstName" | "lastName" | "phone" | "guardianContact">;
  className?: string;
  variant?: "primary" | "secondary";
}) {
  const call = callTarget(student as InstructorStudent);
  if (!call) return null;
  const name = `${student.firstName} ${student.lastName}`;
  return (
    <a href={telHref(call.phone)} className={buttonStyles({ variant, className: cn(TOUCH, "leading-tight whitespace-normal!", className) })}>
      <Phone className="size-5" aria-hidden />
      {call.guardianName ? "Appeler le parent" : "Appeler"}
      <span className="sr-only">{call.guardianName ? `, représentant légal : ${call.guardianName}, pour ${name}` : ` ${name}`}</span>
    </a>
  );
}

/**
 * « Itinéraire »: opens two links, Google Maps and Waze, to the meeting point (the tablet's or the
 * phone's navigation app takes over).
 */
export function RouteLinks({ place, className, label = "Itinéraire" }: { place: string; className?: string; label?: string }) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  if (!place.trim()) return null;
  return (
    <div className={cn("contents", className)}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((v) => !v)}
        className={buttonStyles({ variant: "secondary", className: TOUCH })}
      >
        <Navigation className="size-5" aria-hidden />
        {label}
        <span className="sr-only"> vers {place}</span>
        <ChevronDown className={cn("size-4 transition-transform motion-reduce:transition-none", open && "rotate-180")} aria-hidden />
      </button>
      {/* Its own row, in a grid (col-span-full) or a wrapping flex row (basis-full). */}
      <div id={panelId} hidden={!open} className="col-span-full basis-full">
        <div className="grid grid-cols-2 gap-2">
          <a href={googleMapsHref(place)} target="_blank" rel="noopener noreferrer" className={buttonStyles({ variant: "ghost", className: cn(TOUCH, "border border-line") })}>
            Google Maps<span className="sr-only"> (nouvel onglet)</span>
          </a>
          <a href={wazeHref(place)} target="_blank" rel="noopener noreferrer" className={buttonStyles({ variant: "ghost", className: cn(TOUCH, "border border-line") })}>
            Waze<span className="sr-only"> (nouvel onglet)</span>
          </a>
        </div>
      </div>
    </div>
  );
}

/** « 2 saisies en attente d'envoi »: what is still only on this device. */
export function PendingNote({ count, className }: { count: number; className?: string }) {
  if (count <= 0) return null;
  return (
    <p className={cn("inline-flex items-center gap-1.5 text-sm font-semibold text-warning", className)}>
      <CloudUpload className="size-4 shrink-0" aria-hidden />
      {plural(count, "saisie", "saisies")} en attente d&apos;envoi
    </p>
  );
}
