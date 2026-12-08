"use client";

import Link from "next/link";
import type { KeyboardEvent } from "react";
import { CalendarClock, CircleCheck, Euro, Hourglass, TriangleAlert, Wallet, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/cn";
import { formatTime } from "@/lib/format";
import type { PlanningAlert, PlanningAlertKind } from "@/lib/types";
import { shortDate } from "./lesson-card";

const KIND_META: Record<PlanningAlertKind, { icon: LucideIcon; className: string }> = {
  conflit: { icon: TriangleAlert, className: "bg-danger-soft text-danger" },
  a_replanifier: { icon: CalendarClock, className: "bg-warning-soft text-warning" },
  echeance: { icon: Euro, className: "bg-danger-soft text-danger" },
  solde_faible: { icon: Wallet, className: "bg-warning-soft text-warning" },
  demande: { icon: Hourglass, className: "bg-brand-soft text-brand" },
};

type AlertsPanelProps = {
  id: string;
  alerts: PlanningAlert[];
  period: string;
  hrefFor: (alert: PlanningAlert) => string;
  onOpenConflict: (ruleId: string) => void;
  /** Escape or a « Voir sur le planning » click: the board closes the list (and gives the focus back to « Alertes »). */
  onClose: (reason: "escape" | "navigate") => void;
};

/**
 * Alerts of the whole agency for the displayed period (K03, F-7), whatever the instructor filter:
 * « date · heure · moniteur · élève · détail » and « Voir sur le planning » (day view of that
 * date, instructor filter on the lesson's instructor, card outlined).
 */
export function AlertsPanel({ id, alerts, period, hrefFor, onClose, onOpenConflict }: AlertsPanelProps) {
  function handleKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.key === "Escape") {
      event.stopPropagation();
      onClose("escape");
    }
  }

  return (
    <section
      id={id}
      aria-labelledby={`${id}-titre`}
      onKeyDown={handleKeyDown}
      className="rounded-2xl border border-line bg-surface shadow-raised"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line px-4 py-3">
        <h2 id={`${id}-titre`} className="text-base font-extrabold text-ink">
          Alertes à traiter <span className="text-sm font-semibold text-ink-subtle">· Agence · {period}</span>
        </h2>
        <p className="text-xs text-ink-subtle">Toute l&apos;agence, quel que soit le moniteur affiché.</p>
      </div>
      {alerts.length === 0 ? (
        <p className="flex items-center gap-2 px-4 py-5 text-sm text-ink-muted">
          <CircleCheck className="size-5 text-success" aria-hidden />
          Aucune alerte sur cette période.
        </p>
      ) : (
        <ul className="max-h-[22rem] divide-y divide-line overflow-y-auto">
          {alerts.map((alert) => {
            const meta = KIND_META[alert.kind];
            const line = `${shortDate(alert.start)} · ${formatTime(alert.start)} · ${alert.instructorLabel} · ${alert.studentName} · ${alert.detail}`;
            return (
              <li key={alert.id} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:gap-4">
                <span className={cn("flex size-8 shrink-0 items-center justify-center rounded-lg max-sm:hidden", meta.className)}>
                  <meta.icon className="size-4" aria-hidden strokeWidth={2.25} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-bold text-ink">{alert.label}</span>
                  <span className="block text-sm text-ink-muted">{line}</span>
                </span>
                <Link
                  href={hrefFor(alert)}
                  onClick={(event) => {
                    if (alert.unavailabilityRuleId) {
                      event.preventDefault();
                      onOpenConflict(alert.unavailabilityRuleId);
                    }
                    onClose("navigate");
                  }}
                  className="inline-flex h-10 shrink-0 items-center justify-center rounded-lg border border-line-strong px-3 text-sm font-semibold text-ink transition-colors hover:bg-subtle"
                >
                  {alert.unavailabilityRuleId ? "Voir les RDV concernés" : "Voir sur le planning"}
                  <span className="sr-only">
                    {" "}
                    : {alert.label}, {alert.studentName}, {shortDate(alert.start)} à {formatTime(alert.start)}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
