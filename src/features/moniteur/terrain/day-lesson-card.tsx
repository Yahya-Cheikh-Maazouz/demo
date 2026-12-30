"use client";

// One lesson of the Terrain day (M10): time and duration, initials, name, filière, kind, meeting
// point with « Itinéraire » and « Appeler », the session goal (or the competence being worked), the
// balance light, the status and the main action (« Démarrer », « Continuer », « Clôturer & signer »).

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Car, ChevronRight, CirclePlay, FileWarning, Hourglass, MapPin, PenLine, Target } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Button, buttonStyles } from "@/components/ui/button";
import { TONE_SOLID, type Tone } from "@/components/ui/tone";
import { useLessonOverlay, useSync } from "@/components/moniteur/sync/use-sync";
import { FiliereBadge } from "@/features/moniteur/bureau/pieces";
import { deName } from "@/features/moniteur/french";
import { cn } from "@/lib/cn";
import { formatHours, formatPercent, formatTime, initials } from "@/lib/format";
import { FIELD_CANCEL_REASONS } from "@/lib/pedagogy";
import type { FieldCancelReason, FieldLesson, Filiere, InstructorStudent, LessonStatus, LessonType, RemcCode, StudentBalanceLight, Vehicle } from "@/lib/types";
import { BALANCE_LOOK, TERRAIN_STATUS_META, currentCompetence, lessonHref, terrainStatusOf, type TerrainStatus } from "./model";
import { BalanceLightBadge, CallButton, FileIncompleteBadge, PendingNote, RouteLinks, TerrainStatusBadge, TOUCH } from "./pieces";

/** A lesson of the day, from the tablet's local copy or (outside its window) from the server. */
export type DayItem = {
  id: string;
  start: string;
  end: string;
  durationHours: number;
  type: LessonType;
  /** Every motif, principal first (Code + Conduite is a driving lesson). */
  motifs?: LessonType[];
  kindLabel: string;
  status: LessonStatus;
  noShow: boolean;
  excused: boolean;
  checkedInAt: string | null;
  meetingPoint: string;
  vehicle: Vehicle | null;
  student: Pick<InstructorStudent, "id" | "firstName" | "lastName" | "isMinor" | "phone" | "guardianContact">;
  filiere: Filiere | null;
  goal: FieldLesson["goal"];
  remc: { percent: number; competences: ReadonlyArray<{ code: RemcCode; label: string; percent: number }> } | null;
  balance: StudentBalanceLight | null;
  /** « Dossier incomplet »: a required document is missing or refused (a word, no detail). */
  fileIncomplete: boolean;
  /** Closed with a signature (tablet proof or émargement). */
  signed: boolean;
  fieldCancelReason: FieldCancelReason | null;
  /** In the tablet's local copy: operations can be queued for it. */
  local: boolean;
};

type MainAction = { label: string; icon: typeof ChevronRight; primary: boolean; tab?: "cloture"; start?: boolean };

function mainActionOf(status: TerrainStatus, isToday: boolean): MainAction {
  switch (status) {
    case "a_confirmer":
      return { label: "Répondre", icon: Hourglass, primary: false };
    case "a_venir":
      return isToday ? { label: "Démarrer", icon: CirclePlay, primary: true, start: true } : { label: "Ouvrir la fiche", icon: ChevronRight, primary: false };
    case "en_cours":
      return { label: "Continuer", icon: ChevronRight, primary: true };
    case "a_cloturer":
      return { label: "Clôturer & signer", icon: PenLine, primary: true, tab: "cloture" };
    default:
      return { label: "Voir la fiche", icon: ChevronRight, primary: false };
  }
}

export function DayLessonCard({ item, now, isToday }: { item: DayItem; now: string; isToday: boolean }) {
  const router = useRouter();
  const sync = useSync();
  const overlay = useLessonOverlay(item.id);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const status = terrainStatusOf(item, now);
  const action = mainActionOf(status, isToday);
  const name = `${item.student.firstName} ${item.student.lastName}`;
  const href = lessonHref(item.id, action.tab);
  const titleId = `terrain-lecon-${item.id}`;
  // Cancelled, absent, or taken out of the planning by the office: nothing to do on it.
  const off = status === "annulee" || status === "absent" || status === "excusee" || status === "a_replanifier";
  const competence = item.remc ? currentCompetence(item.remc) : null;
  const cancelReason = item.fieldCancelReason ? FIELD_CANCEL_REASONS.find((r) => r.id === item.fieldCancelReason)?.label : null;
  const Icon = action.icon;

  /** « Démarrer »: LESSON_CHECKIN in the queue (offline too), then the lesson sheet. */
  async function start() {
    setStarting(true);
    setError(null);
    try {
      if (item.local) await sync.enqueue("LESSON_CHECKIN", { lessonId: item.id });
      router.push(href);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Le début de séance n'a pas pu être enregistré sur cet appareil.");
      setStarting(false);
    }
  }

  return (
    <article
      aria-labelledby={titleId}
      className={cn(
        "rounded-3xl border p-4 sm:p-5 md:grid md:grid-cols-[8.5rem_minmax(0,1fr)] md:gap-5 xl:pointer-fine:block",
        off ? "border-dashed border-line-strong bg-subtle/60" : "border-line/80 bg-surface shadow-card",
        status === "en_cours" && "border-brand/40 ring-2 ring-brand/15",
        status === "a_cloturer" && "border-warning/40 ring-2 ring-warning/15",
      )}
    >
      {/* Time column (a row on a phone, and on a computer where three cards share a row). */}
      <div className="flex items-start justify-between gap-3 md:block xl:pointer-fine:flex xl:pointer-fine:items-center">
        <p className="tabular-nums xl:pointer-fine:flex xl:pointer-fine:items-baseline xl:pointer-fine:gap-2">
          <span className="block text-[1.625rem] leading-none font-extrabold tracking-[-0.03em] text-ink xl:pointer-fine:text-xl">{formatTime(item.start)}</span>
          <span className="mt-1 block text-sm font-semibold text-ink-muted xl:pointer-fine:mt-0">
            – {formatTime(item.end)} · {formatHours(item.durationHours)}
          </span>
        </p>
        <TerrainStatusBadge status={status} signed={item.signed} className="shrink-0 md:mt-3 xl:pointer-fine:mt-0" />
      </div>

      <div className="mt-3 min-w-0 md:mt-0 xl:pointer-fine:mt-2">
        <div className="flex items-start gap-3">
          <Avatar initials={initials(item.student.firstName, item.student.lastName)} size="md" />
          <div className="min-w-0 flex-1">
            <h2 id={titleId} className="flex flex-wrap items-center gap-x-2 gap-y-1 text-lg leading-snug font-bold text-ink">
              <Link href={lessonHref(item.id)} className="rounded-md hover:underline">
                {name}
              </Link>
              {item.filiere && <FiliereBadge filiere={item.filiere} />}
            </h2>
            <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-sm text-ink-muted">
              <span>{item.kindLabel}</span>
              {item.vehicle && (
                <>
                  <span aria-hidden>·</span>
                  <span className="inline-flex items-center gap-1">
                    <Car className="size-4 text-ink-subtle" aria-hidden />
                    <span className="sr-only">Véhicule : </span>
                    {item.vehicle.label} <span className="tabular-nums">{item.vehicle.plate}</span>
                  </span>
                </>
              )}
            </p>
          </div>
        </div>

        <dl className="mt-3 space-y-2 text-sm">
          <div className="flex items-start gap-2">
            <dt>
              <MapPin className="mt-0.5 size-4 text-ink-subtle" aria-hidden />
              <span className="sr-only">Lieu de rendez-vous</span>
            </dt>
            <dd className="font-semibold text-ink">{item.meetingPoint}</dd>
          </div>
          {!off && (item.goal || competence || item.remc) && (
            <div className="flex items-start gap-2">
              <dt>
                <Target className="mt-0.5 size-4 text-brand" aria-hidden />
                <span className="sr-only">{item.goal ? "Objectif de la séance" : "Compétence en cours"}</span>
              </dt>
              <dd className="text-ink-muted">
                {item.goal ? (
                  <span className="line-clamp-2 text-ink">{item.goal.text}</span>
                ) : competence ? (
                  <>
                    {competence.code} · {competence.label} <span className="font-semibold text-ink tabular-nums">{formatPercent(competence.percent)}</span>
                  </>
                ) : (
                  <>Compétences REMC acquises</>
                )}
                {item.remc && (
                  <span className="ml-1.5 whitespace-nowrap text-ink-subtle tabular-nums">(REMC {formatPercent(item.remc.percent)})</span>
                )}
              </dd>
            </div>
          )}
          {off && cancelReason && (
            <div className="flex items-start gap-2 text-ink-muted">
              <dt className="sr-only">Motif</dt>
              <dd>Motif signalé : {cancelReason}</dd>
            </div>
          )}
          {status === "a_replanifier" && (
            <div className="flex items-start gap-2 text-ink-muted">
              <dt className="sr-only">À replanifier</dt>
              <dd>Retirée du planning par le secrétariat (indisponibilité) : ne vous y rendez pas, elle sera replanifiée.</dd>
            </div>
          )}
        </dl>

        {!off && status !== "cloturee" && (item.balance || item.fileIncomplete) && (
          <div className="mt-3 flex flex-wrap gap-2">
            {item.balance && <BalanceLightBadge balance={item.balance} />}
            {item.fileIncomplete && <FileIncompleteBadge />}
          </div>
        )}
        {overlay && <PendingNote count={overlay.pending} className="mt-2 flex" />}

        {/* A computer: the actions keep their own width and wrap, instead of cells stretched across the card. */}
        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 xl:pointer-fine:flex xl:pointer-fine:flex-wrap">
          {!off && <CallButton student={item.student} />}
          {!off && <RouteLinks place={item.meetingPoint} />}
          {action.start ? (
            <Button
              className={cn(TOUCH, "col-span-2 sm:col-span-1")}
              icon={<Icon className="size-5" aria-hidden />}
              loading={starting}
              onClick={() => void start()}
            >
              {action.label}
              <span className="sr-only"> la leçon {deName(name)}</span>
            </Button>
          ) : (
            <Link
              href={href}
              className={buttonStyles({
                variant: action.primary ? "primary" : "secondary",
                className: cn(TOUCH, off ? "col-span-2 sm:col-span-3" : "col-span-2 sm:col-span-1"),
              })}
            >
              {action.tab ? <Icon className="size-5" aria-hidden /> : null}
              {action.label}
              <span className="sr-only"> : leçon {deName(name)}</span>
              {!action.tab && <Icon className="size-5" aria-hidden />}
            </Link>
          )}
        </div>
        {error && (
          <p role="alert" className="mt-2 text-sm font-medium text-danger">
            {error}
          </p>
        )}
      </div>
    </article>
  );
}

/** Left rail of an agenda line, in the colour of its status. */
const RAIL: Record<Tone, string> = {
  neutral: "border-l-ink-subtle/40",
  brand: "border-l-brand",
  success: "border-l-success",
  warning: "border-l-warning",
  danger: "border-l-danger",
  info: "border-l-info",
};

/**
 * One lesson as a line of the computer agenda: time, student, place and goal, status. Selecting it
 * shows its card (details and actions) beside the list. `tall`: the « Horaire » view, its height
 * follows the lesson's length.
 */
export function DayLessonRow({ item, now, selected, tall, onSelect }: { item: DayItem; now: string; selected: boolean; tall: boolean; onSelect: () => void }) {
  const status = terrainStatusOf(item, now);
  const off = status === "annulee" || status === "absent" || status === "excusee" || status === "a_replanifier";
  const competence = item.remc ? currentCompetence(item.remc) : null;
  const cancelReason = item.fieldCancelReason ? FIELD_CANCEL_REASONS.find((r) => r.id === item.fieldCancelReason)?.label : null;
  const detail = off ? (cancelReason ? `Motif : ${cancelReason}` : null) : (item.goal?.text ?? (competence ? `${competence.code} · ${competence.label}` : null));
  // Only what needs attention: a green balance says nothing.
  const look = !off && status !== "cloturee" && item.balance && item.balance.color !== "vert" ? BALANCE_LOOK[item.balance.color] : null;

  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onSelect}
      style={tall ? { minHeight: `${Math.max(item.durationHours, 1) * 3.5}rem` } : undefined}
      className={cn(
        "grid w-full grid-cols-[4rem_minmax(0,1fr)_11rem] items-center @6xl:grid-cols-[4rem_minmax(0,1fr)_minmax(0,1.2fr)_11rem] gap-3 rounded-xl border border-l-4 px-3 py-2 text-left transition-colors",
        off ? "border-dashed bg-subtle/60" : "bg-surface shadow-sm hover:bg-subtle/70",
        RAIL[TERRAIN_STATUS_META[status].tone],
        selected ? "border-y-brand/40 border-r-brand/40 bg-brand-soft/60 ring-2 ring-brand/15 hover:bg-brand-soft/60" : "border-y-line/80 border-r-line/80",
      )}
    >
      <span className="leading-tight tabular-nums">
        <span className={cn("block text-base font-extrabold tracking-[-0.02em]", off ? "text-ink-muted line-through" : "text-ink")}>{formatTime(item.start)}</span>
        <span className="block text-xs font-semibold text-ink-muted">
          {formatTime(item.end)} · {formatHours(item.durationHours)}
        </span>
      </span>

      <span className="flex min-w-0 items-center gap-2.5">
        <Avatar initials={initials(item.student.firstName, item.student.lastName)} size="sm" />
        <span className="min-w-0">
          <span className="flex items-center gap-1.5">
            <span className="truncate font-bold text-ink">
              {item.student.firstName} {item.student.lastName}
            </span>
            {item.filiere && <FiliereBadge filiere={item.filiere} />}
          </span>
          <span className="block truncate text-xs text-ink-muted">
            {item.kindLabel}
            {item.vehicle && (
              <>
                {" "}
                · {item.vehicle.label} <span className="tabular-nums">{item.vehicle.plate}</span>
              </>
            )}
          </span>
        </span>
      </span>

      {/* Narrower pages: the name first, the place and goal stay in the card beside the list. */}
      <span className="hidden min-w-0 text-sm @6xl:block">
        <span className="flex items-center gap-1.5 text-ink">
          <MapPin className="size-3.5 shrink-0 text-ink-subtle" aria-hidden />
          <span className="truncate">{item.meetingPoint}</span>
        </span>
        {detail && (
          <span className="mt-0.5 flex items-center gap-1.5 text-xs text-ink-muted">
            <Target className="size-3.5 shrink-0 text-brand" aria-hidden />
            <span className="truncate">{detail}</span>
          </span>
        )}
      </span>

      <span className="flex items-center justify-end gap-2">
        {look && item.balance && (
          <span title={item.balance.label} className={cn("size-2.5 shrink-0 rounded-full", TONE_SOLID[look.tone])}>
            <span className="sr-only">
              {look.spoken} : {item.balance.label}
            </span>
          </span>
        )}
        {!off && item.fileIncomplete && (
          <span title="Dossier incomplet" className="text-warning">
            <FileWarning className="size-4" aria-hidden />
            <span className="sr-only">Dossier incomplet</span>
          </span>
        )}
        <TerrainStatusBadge status={status} signed={item.signed} />
      </span>
    </button>
  );
}
