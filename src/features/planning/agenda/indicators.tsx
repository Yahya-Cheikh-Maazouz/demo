"use client";

import type { ReactNode, RefObject } from "react";
import { ChevronDown, TriangleAlert } from "lucide-react";
import { cn } from "@/lib/cn";
import { formatDuration, formatPercent } from "@/lib/format";
import type { PlanningIndicators as Indicators } from "@/lib/types";

type PlanningIndicatorsProps = {
  indicators: Indicators;
  /** « Semaine 49 · 30 nov. – 6 déc. 2026 »: the period the figures cover (K01). */
  period: string;
  alertsOpen: boolean;
  alertsPanelId: string;
  toggleRef: RefObject<HTMLButtonElement | null>;
  onToggleAlerts: () => void;
};

/**
 * The four compact indicators of the displayed period (K01–K02): agency first, then the selected
 * instructor's line. « Alertes » opens and closes the alert list (keyboard included).
 */
export function PlanningIndicators({ indicators, period, alertsOpen, alertsPanelId, toggleRef, onToggleAlerts }: PlanningIndicatorsProps) {
  const who = indicators.instructorShortName;
  const occupancy = indicators.occupancy.agency;
  const hasAlerts = indicators.alerts > 0;
  return (
    <section aria-label={`Indicateurs, ${period}`} className="flex max-w-full flex-wrap items-center gap-1">
      <Indicator label="Occupation" fullLabel="Taux d'occupation" value={occupancy === null ? "—" : formatPercent(occupancy)} srValue={occupancy === null ? "non calculable, aucune disponibilité" : undefined}>
        {who && (
          <span className="col-span-2 truncate text-xs font-semibold text-ink-muted">
            {who} : {indicators.occupancy.instructor === null ? "—" : formatPercent(indicators.occupancy.instructor)}
          </span>
        )}
      </Indicator>
      <Indicator label="Heures" fullLabel="Heures planifiées" value={formatDuration(indicators.plannedHours.agency)}>
        {who && indicators.plannedHours.instructor !== null && (
          <span className="col-span-2 truncate text-xs font-semibold text-ink-muted">
            {who} : {formatDuration(indicators.plannedHours.instructor)}
          </span>
        )}
      </Indicator>
      <Indicator label="Examens" value={String(indicators.exams)} />
      <button
        ref={toggleRef}
        type="button"
        aria-expanded={alertsOpen}
        aria-controls={alertsPanelId}
        onClick={onToggleAlerts}
        className={cn(
          "inline-flex h-(--button-height) items-center gap-1 rounded-lg border px-2 text-left transition-colors",
          hasAlerts ? "border-danger/30 bg-danger-soft hover:border-danger/60" : "border-line bg-surface hover:bg-subtle",
        )}
      >
        <span className={hasAlerts ? "sr-only" : "text-xs font-bold text-ink-muted"}>Alertes</span>
        <span className="flex items-baseline gap-1">
          {hasAlerts && <TriangleAlert className="size-3.5 shrink-0 self-center text-danger" aria-hidden strokeWidth={2.5} />}
          <span className={cn("text-sm leading-4 font-extrabold tabular-nums", hasAlerts ? "text-danger" : "text-ink")}>
            {indicators.alerts}
          </span>
          <span className={cn("text-xs font-semibold", hasAlerts ? "text-danger" : "text-ink-subtle")}>
            {hasAlerts ? "(À traiter)" : "(Aucune)"}
          </span>
        </span>
        <ChevronDown className={cn("size-3 shrink-0 transition-transform", alertsOpen && "rotate-180")} aria-hidden />
        <span className="sr-only">{alertsOpen ? "Masquer la liste des alertes" : "Afficher la liste des alertes"} de l&apos;agence</span>
      </button>
    </section>
  );
}

function Indicator({ label, fullLabel, value, srValue, children }: { label: string; fullLabel?: string; value: string; srValue?: string; children?: ReactNode }) {
  return (
    <div className="grid min-h-9 min-w-0 max-w-full grid-cols-[auto_auto] items-center gap-x-1.5 rounded-lg border border-line bg-surface px-2">
      {fullLabel && <span className="sr-only">{fullLabel}</span>}
      <span aria-hidden={fullLabel ? true : undefined} className="text-xs font-bold text-ink-muted">{label}</span>
      <span className="flex flex-wrap items-baseline gap-x-1">
        <span className="text-sm leading-4 font-extrabold whitespace-nowrap text-ink tabular-nums" aria-hidden={srValue ? true : undefined}>
          {value}
        </span>
        {srValue && <span className="sr-only">{srValue}</span>}
        <span className={children ? "text-xs font-semibold text-ink-subtle" : "sr-only"}>(Agence)</span>
      </span>
      {children}
    </div>
  );
}
