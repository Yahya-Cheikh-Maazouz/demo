"use client";

import { useState, type KeyboardEvent, type ReactNode } from "react";

export type EvaluationStatusTab = { id: string; title: string; count: number; panel: ReactNode };

/** `initialId`: the tab open on arrival (the first one by default). */
export function EvaluationStatusTabs({ tabs, initialId }: { tabs: EvaluationStatusTab[]; initialId?: string }) {
  const [selectedId, setSelectedId] = useState(initialId ?? tabs[0]?.id ?? "");
  const selected = tabs.find((tab) => tab.id === selectedId) ?? tabs[0];
  if (!selected) return null;
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const index = tabs.findIndex((tab) => tab.id === selected.id);
    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft" && event.key !== "Home" && event.key !== "End") return;
    event.preventDefault();
    const next = event.key === "Home" ? 0 : event.key === "End" ? tabs.length - 1 : (index + (event.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length;
    setSelectedId(tabs[next].id);
    document.getElementById(`evaluation-tab-${tabs[next].id}`)?.focus();
  };
  return <div>
    <div role="tablist" aria-label="Statut des évaluations" onKeyDown={onKeyDown} className="flex gap-1 overflow-x-auto border-b border-line px-2 pt-1">
      {tabs.map((tab) => <button key={tab.id} id={`evaluation-tab-${tab.id}`} type="button" role="tab" aria-selected={selected.id === tab.id} aria-controls={`evaluation-panel-${tab.id}`} onClick={() => setSelectedId(tab.id)} className={`-mb-px inline-flex min-h-(--button-height) shrink-0 items-center gap-2 border-b-2 px-3 text-[13px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-brand ${selected.id === tab.id ? "border-brand text-brand" : "border-transparent text-ink-muted hover:text-ink"}`}>
        {tab.title}<span className={`rounded-full px-2 py-0.5 text-[11px] tabular-nums ${tab.count ? "bg-warning-soft text-warning" : "bg-subtle text-ink-subtle"}`}>{tab.count}</span>
      </button>)}
    </div>
    <section id={`evaluation-panel-${selected.id}`} role="tabpanel" aria-labelledby={`evaluation-tab-${selected.id}`} className="p-3">{selected.panel}</section>
  </div>;
}
