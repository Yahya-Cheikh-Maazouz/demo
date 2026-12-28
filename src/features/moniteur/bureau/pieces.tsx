// Small presentational pieces of the « Vue Bureau »: filière badge, alert badge, balance word,
// hours bar, REMC bars. Server-safe (no hooks): used by Server and Client Components alike.

import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { TONE_SOFT, TONE_SOLID, TONE_TEXT } from "@/components/ui/tone";
import { COMPETENCE_STATUS_META } from "@/features/suivi/competence-meta";
import { cn } from "@/lib/cn";
import { formatPercent } from "@/lib/format";
import { FILIERE_LABELS } from "@/lib/pedagogy";
import type { FieldHours, Filiere, OfficeLessonStatus, PedagogicalAlert, RemcSummary, StudentBalanceLight } from "@/lib/types";
import { ALERT_ICONS, BALANCE_TONES, OFFICE_STATUS_META, hoursRatio, hoursShare } from "./meta";

/** « AAC », with the long name for screen readers and on hover. */
export function FiliereBadge({ filiere, long = false, className }: { filiere: Filiere; long?: boolean; className?: string }) {
  return (
    <Badge tone="brand" className={cn("px-2 py-0.5 tracking-wide", className)}>
      {long ? (
        FILIERE_LABELS[filiere]
      ) : (
        <>
          <span aria-hidden title={FILIERE_LABELS[filiere]}>
            {filiere}
          </span>
          <span className="sr-only">{FILIERE_LABELS[filiere]}</span>
        </>
      )}
    </Badge>
  );
}

export function OfficeStatusBadge({ status, className }: { status: OfficeLessonStatus; className?: string }) {
  const meta = OFFICE_STATUS_META[status];
  return (
    <Badge tone={meta.tone} icon={meta.icon} className={className}>
      {meta.label}
    </Badge>
  );
}

/** « Examen pratique dans 6 jours », « AFFI proche : C4 à valider ». */
export function AlertBadge({ alert, className }: { alert: PedagogicalAlert; className?: string }) {
  return (
    <Badge tone={alert.tone} icon={ALERT_ICONS[alert.kind]} className={cn("text-left whitespace-normal!", className)}>
      {alert.label}
    </Badge>
  );
}

/** The same alert on one line of a list; its full text on hover, and in the student's file. */
export function AlertLine({ alert }: { alert: PedagogicalAlert }) {
  const Icon = ALERT_ICONS[alert.kind];
  return (
    <span title={alert.label} className={cn("flex min-w-0 items-center gap-1 font-semibold", TONE_TEXT[alert.tone])}>
      <Icon className="size-3.5 shrink-0" aria-hidden />
      <span className="truncate">{alert.label}</span>
    </span>
  );
}

/** « Solde OK » / « Solde bas » / « Heures à régler »: a dot and a word, never an amount. */
export function BalanceWord({ balance, className }: { balance: StudentBalanceLight; className?: string }) {
  const tone = BALANCE_TONES[balance.color];
  return (
    <span className={cn("inline-flex items-center gap-2 text-sm font-semibold", TONE_TEXT[tone], className)}>
      <span aria-hidden className={cn("size-2.5 shrink-0 rounded-full", TONE_SOLID[tone])} />
      {balance.label}
    </span>
  );
}

/** A thin bar; the value is always written next to it (the bar itself is decorative). */
export function Bar({ value, tone = "success", className }: { value: number; tone?: "success" | "brand" | "info" | "warning"; className?: string }) {
  return (
    <span aria-hidden className={cn("block h-2 overflow-hidden rounded-full bg-subtle", className)}>
      <span className={cn("block h-full rounded-full", TONE_SOLID[tone])} style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
    </span>
  );
}

/** « Heures réalisées / évaluées : 19 h / 28 h » with its bar (M3). */
export function HoursBar({ hours, className }: { hours: FieldHours; className?: string }) {
  const share = hoursShare(hours);
  return (
    <div className={className}>
      <p className="flex items-baseline justify-between gap-3 text-xs text-ink-muted">
        <span>Heures réalisées / évaluées</span>
        <span className="text-sm font-bold text-ink tabular-nums">{hoursRatio(hours)}</span>
      </p>
      {share === null ? (
        <p className="mt-1 text-xs text-ink-subtle">Volume pas encore évalué</p>
      ) : (
        <Bar value={share} className="mt-1.5" />
      )}
    </div>
  );
}

/**
 * C1 to C4 with their label, % and status in words (M5, M6). `detailed`: the long titles of the
 * tablet grid, otherwise the short livret labels.
 */
export function RemcBars({ remc, detailed = false, className }: { remc: RemcSummary; detailed?: boolean; className?: string }) {
  return (
    <ul className={cn("grid gap-2 sm:grid-cols-2", className)}>
      {remc.competences.map((c) => {
        const status = COMPETENCE_STATUS_META[c.status];
        return (
          <li key={c.code} className="rounded-2xl border border-line bg-surface px-3.5 py-3">
            <p className="flex items-baseline justify-between gap-3">
              <span className="min-w-0 text-sm font-semibold text-ink">
                {c.code}
                <span className="font-medium text-ink-muted"> · {detailed ? c.title : c.label}</span>
              </span>
              <span className="text-sm font-bold text-ink tabular-nums">{formatPercent(c.percent)}</span>
            </p>
            <Bar value={c.percent} tone={c.status === "acquis" ? "success" : "brand"} className="mt-2" />
            <p className={cn("mt-1.5 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold", TONE_SOFT[status.tone])}>
              <status.icon className="size-3" aria-hidden />
              {status.label}
            </p>
          </li>
        );
      })}
    </ul>
  );
}

/** Small uppercase section title inside a panel (« Avancement REMC »). */
export function PanelHeading({ id, children, as: Tag = "h3", className }: { id?: string; children: ReactNode; as?: "h2" | "h3" | "h4"; className?: string }) {
  return (
    <Tag id={id} className={cn("text-xs font-bold tracking-[0.12em] text-ink-subtle uppercase", className)}>
      {children}
    </Tag>
  );
}
