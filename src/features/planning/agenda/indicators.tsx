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
    <section aria-label={`Indicateurs, ${period}`} className="grid w-full grid-cols-2 gap-2 sm:grid-cols-4 lg:w-[30rem] lg:shrink-0 lg:grid-cols-2 xl:w-[36rem] xl:grid-cols-4">
      <Indicator label="Taux d'occupation" value={occupancy === null ? "—" : formatPercent(occupancy)} srValue={occupancy === null ? "non calculable, aucune disponibilité" : undefined}>
        <span aria-hidden className="mt-1 block h-1 overflow-hidden rounded-full bg-line">
          <span className="block h-full rounded-full bg-brand" style={{ width: `${occupancy ?? 0}%` }} />
        </span>
        {who && (
          <span className="mt-1 block truncate text-[11px] font-semibold text-ink-muted">
            {who} : {indicators.occupancy.instructor === null ? "—" : formatPercent(indicators.occupancy.instructor)}
          </span>
        )}
      </Indicator>
      <Indicator label="Heures planifiées" value={formatDuration(indicators.plannedHours.agency)}>
        {who && indicators.plannedHours.instructor !== null && (
          <span className="mt-1 block truncate text-[11px] font-semibold text-ink-muted">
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
          "flex min-w-0 flex-col rounded-xl border px-3 py-2 text-left transition-colors",
          hasAlerts ? "border-danger/30 bg-danger-soft hover:border-danger/60" : "border-line bg-surface hover:bg-subtle",
        )}
      >
        <span className="flex items-center justify-between gap-1 text-[11px] font-bold text-ink-muted">
          Alertes
          <ChevronDown className={cn("size-4 shrink-0 transition-transform", alertsOpen && "rotate-180")} aria-hidden />
        </span>
        <span className="flex items-baseline gap-1">
          {hasAlerts && <TriangleAlert className="size-3.5 shrink-0 self-center text-danger" aria-hidden strokeWidth={2.5} />}
          <span className={cn("text-lg leading-6 font-extrabold tabular-nums", hasAlerts ? "text-danger" : "text-ink")}>
            {indicators.alerts}
          </span>
          <span className={cn("text-[11px] font-semibold", hasAlerts ? "text-danger" : "text-ink-subtle")}>
            {hasAlerts ? "(À traiter)" : "(Aucune)"}
          </span>
        </span>
        <span className="sr-only">{alertsOpen ? "Masquer la liste des alertes" : "Afficher la liste des alertes"} de l&apos;agence</span>
      </button>
    </section>
  );
}

function Indicator({ label, value, srValue, children }: { label: string; value: string; srValue?: string; children?: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col rounded-xl border border-line bg-surface px-3 py-2">
      <span className="text-[11px] font-bold text-ink-muted">{label}</span>
      <span className="flex flex-wrap items-baseline gap-x-1">
        <span className="text-lg leading-6 font-extrabold whitespace-nowrap text-ink tabular-nums" aria-hidden={srValue ? true : undefined}>
          {value}
        </span>
        {srValue && <span className="sr-only">{srValue}</span>}
        <span className="text-[11px] font-semibold text-ink-subtle">(Agence)</span>
      </span>
      {children}
    </div>
  );
}
