"use client";

import { TriangleAlert } from "lucide-react";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { formatHours } from "@/lib/format";
import type { EvaluationTemplate } from "@/lib/types";
import { rangeLabel } from "../meta";
import { ACCOMPANIMENT_LABEL, bandPercentLabel, criteriaLabel, pointsLabel } from "./meta";

/**
 * « Modèles par catégorie de permis », read-only (v3): per template the categories, legal minimum,
 * usual range, the 4 dimensions with their 7 criteria, the 4-level scale, the AAC / CS step and the
 * scoring bands (global % → range → package → plan). Pure: safe on client and server.
 */
export function TemplateLibrary({ templates }: { templates: EvaluationTemplate[] }) {
  const [selectedId, setSelectedId] = useState(templates[0]?.id);
  const selected = templates.find((template) => template.id === selectedId) ?? templates[0];
  if (!selected) return null;
  return (
    <section className="space-y-2" aria-label="Modèles par catégorie de permis">
      <div role="tablist" aria-label="Catégories de permis" className="grid grid-cols-2 gap-2 xl:grid-cols-4">
        {templates.map((template) => <button key={template.id} type="button" role="tab" aria-selected={selected.id === template.id} onClick={() => setSelectedId(template.id)} className={`min-h-16 rounded-xl border px-3 py-2 text-left transition-colors focus-visible:outline-2 focus-visible:outline-brand ${selected.id === template.id ? "border-brand bg-brand-soft shadow-card" : "border-line bg-surface hover:bg-subtle"}`}>
          <span className="block text-sm font-bold text-ink">{template.label}</span><span className="text-xs text-ink-muted">{template.usualRange} · {template.criteria.length} critères</span>
        </button>)}
      </div>
      <TemplateCard key={selected.id} template={selected} />
    </section>
  );
}

function TemplateCard({ template }: { template: EvaluationTemplate }) {
  const headingId = `modele-${template.id}`;
  const maxPoints = template.criteria.length * Math.max(0, ...template.levels.map((l) => l.points));
  return <Card className="overflow-hidden border-brand/15">
    <article aria-labelledby={headingId} className="space-y-3 p-3">
      <header className="flex flex-wrap items-center justify-between gap-2"><div><h3 id={headingId} className="text-base font-extrabold text-ink">{template.label}</h3><p className="mt-1 flex flex-wrap gap-1">{template.categories.map((category) => <Badge key={category} tone="brand">{category}</Badge>)}{template.accompaniment && <Badge tone="info">+ {ACCOMPANIMENT_LABEL}</Badge>}{template.provisional && <Badge tone="warning" icon={TriangleAlert}>Provisoire</Badge>}</p></div></header>
      <div className="grid gap-3 lg:grid-cols-[minmax(0,1.5fr)_minmax(15rem,1fr)]">
        <section className="space-y-2"><h4 className="text-xs font-bold uppercase tracking-wide text-ink-muted">Dimensions · {criteriaLabel(template.criteria.length + (template.accompaniment?.criteria.length ?? 0))}</h4><div className="grid gap-1.5 sm:grid-cols-2">{template.dimensions.map((dimension) => { const count = template.criteria.filter((criterion) => criterion.dimension === dimension.id).length; return <div key={dimension.id} className="flex min-h-12 items-center justify-between gap-2 rounded-lg bg-subtle px-2.5 py-2"><p className="text-xs font-bold text-ink">{dimension.stepTitle}</p><span className="shrink-0 rounded-full bg-surface px-2 py-1 text-[11px] font-semibold text-ink-muted">{count} critères</span></div>; })}</div>{template.accompaniment && <p className="rounded-lg border border-info/20 bg-info-soft px-2.5 py-2 text-xs text-ink"><b>{ACCOMPANIMENT_LABEL}</b> · {criteriaLabel(template.accompaniment.criteria.length)} · hors score</p>}</section>
        <section className="space-y-2"><dl className="grid grid-cols-2 gap-1.5"><Fact label="Volume habituel" value={template.usualRange} /><Fact label="Minimum légal" value={template.legalMinimumHours === null ? "Aucun" : formatHours(template.legalMinimumHours)} /><Fact label="Questionnaire" value={`${template.dimensions.length} dimensions · ${maxPoints} pts`} /><Fact label="Échelle" value={template.levels.map((level) => `${level.points} ${pointsLabel(level.points)}`).join(" · ")} /></dl><div className="rounded-lg border border-line px-2.5 py-2"><h4 className="text-xs font-bold text-ink">Barème résumé</h4><div className="mt-1 flex flex-wrap gap-1">{template.scoring.map((band, index) => <span key={band.minPercent} className="rounded-md bg-brand-soft px-2 py-1 text-[11px] font-semibold text-ink">{bandPercentLabel(template.scoring, index)} → {rangeLabel(band.range)}</span>)}</div><p className="mt-1 text-[11px] text-ink-muted">Forfait pré-sélectionné : haut de fourchette.</p></div></section>
      </div>
    </article>
  </Card>;
}

function Fact({ label, value, detail }: { label: string; value: string; detail?: string }) {
  return (
    <div className="min-w-0 rounded-2xl bg-subtle p-3">
      <dt className="text-xs font-semibold text-ink-muted">{label}</dt>
      <dd className="mt-0.5 font-bold text-ink">{value}</dd>
      {detail && <dd className="text-xs text-ink-muted">{detail}</dd>}
    </div>
  );
}
