import { ChevronDown, TriangleAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { formatHours } from "@/lib/format";
import type { EvaluationCriterion, EvaluationTemplate } from "@/lib/types";
import { criterionNumber, rangeLabel } from "../meta";
import { ACCOMPANIMENT_LABEL, bandPercentLabel, criteriaLabel, pointsLabel } from "./meta";

/**
 * « Modèles par catégorie de permis », read-only (v3): per template the categories, legal minimum,
 * usual range, the 4 dimensions with their 7 criteria, the 4-level scale, the AAC / CS step and the
 * scoring bands (global % → range → package → plan). Pure: safe on client and server.
 */
export function TemplateLibrary({ templates }: { templates: EvaluationTemplate[] }) {
  return (
    <div className="grid gap-6 xl:grid-cols-2">
      {templates.map((template) => (
        <TemplateCard key={template.id} template={template} />
      ))}
    </div>
  );
}

function TemplateCard({ template }: { template: EvaluationTemplate }) {
  const headingId = `modele-${template.id}`;
  const maxPoints = template.criteria.length * Math.max(0, ...template.levels.map((l) => l.points));
  return (
    <Card className="min-w-0">
      <article aria-labelledby={headingId} className="space-y-5 p-5 sm:p-6">
        <header>
          <h3 id={headingId} className="text-lg font-extrabold tracking-[-0.01em] text-ink">
            {template.label}
          </h3>
          <p className="mt-2 flex flex-wrap gap-1.5">
            <span className="sr-only">Catégories de permis : </span>
            {template.categories.map((category) => (
              <Badge key={category} tone="brand">
                {category}
              </Badge>
            ))}
            {template.accompaniment && <Badge tone="info">+ {ACCOMPANIMENT_LABEL}</Badge>}
            {template.provisional && (
              <Badge tone="warning" icon={TriangleAlert}>
                Critères provisoires
              </Badge>
            )}
          </p>
          <p className="mt-2 text-sm text-ink-muted">{template.description}</p>
        </header>

        <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
          <Fact
            label="Minimum légal"
            value={template.legalMinimumHours === null ? "Aucun" : formatHours(template.legalMinimumHours)}
            detail={template.legalMinimumHours === null ? undefined : "Jamais proposé"}
          />
          <Fact label="Volume habituel" value={template.usualRange} />
          <Fact label="Questionnaire" value={criteriaLabel(template.criteria.length)} detail={`${template.dimensions.length} dimensions · ${maxPoints} points`} />
          <Fact
            label={ACCOMPANIMENT_LABEL}
            value={template.accompaniment ? criteriaLabel(template.accompaniment.criteria.length) : "Sans objet"}
            detail={template.accompaniment ? "Hors score" : undefined}
          />
        </dl>

        <section aria-labelledby={`${headingId}-echelle`}>
          <h4 id={`${headingId}-echelle`} className="mb-2 text-sm font-bold text-ink">
            Échelle de réponse (identique pour chaque critère)
          </h4>
          <ul className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
            {template.levels.map((level) => (
              <li key={level.id} className="rounded-xl border border-line px-3 py-2">
                <span className="block font-semibold text-ink">{level.label}</span>
                <span className="text-xs text-ink-muted tabular-nums">{pointsLabel(level.points)}</span>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby={`${headingId}-bareme`}>
          <h4 id={`${headingId}-bareme`} className="mb-2 text-sm font-bold text-ink">
            Barème : profil global → volume et plan
          </h4>
          <table className="w-full text-sm">
            <caption className="sr-only">Barème du modèle {template.label}</caption>
            <thead>
              <tr className="border-b border-line text-left text-xs text-ink-muted">
                <th scope="col" className="py-1.5 pr-2 font-semibold">
                  Profil global
                </th>
                <th scope="col" className="py-1.5 pr-2 font-semibold">
                  Volume
                </th>
                <th scope="col" className="py-1.5 font-semibold">
                  Plan suggéré
                </th>
              </tr>
            </thead>
            <tbody>
              {template.scoring.map((band, index) => (
                <tr key={band.minPercent} className="border-b border-line align-top last:border-0">
                  <th scope="row" className="py-2 pr-2 text-left font-semibold text-ink tabular-nums">
                    {bandPercentLabel(template.scoring, index)}
                  </th>
                  <td className="py-2 pr-2 tabular-nums">
                    <span className="block font-bold text-ink">{rangeLabel(band.range)}</span>
                    <span className="block text-xs text-ink-muted">Forfait {formatHours(band.packageHours)}</span>
                  </td>
                  <td className="py-2 text-ink-muted">
                    <span className="block text-ink">{band.rhythm}</span>
                    <span className="block text-xs">{band.duration}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-2 text-xs text-ink-subtle">
            Profil global = points obtenus sur {maxPoints}. Le forfait pré-sélectionné est le haut de la fourchette ; le volume retenu
            peut être ajusté à la validation, avec un commentaire hors de la fourchette.
          </p>
        </section>

        <section aria-labelledby={`${headingId}-criteres`} className="space-y-2">
          <h4 id={`${headingId}-criteres`} className="text-sm font-bold text-ink">
            Les {criteriaLabel(template.criteria.length + (template.accompaniment?.criteria.length ?? 0))}
          </h4>
          {template.dimensions.map((dimension, index) => (
            <CriteriaGroup
              key={dimension.id}
              title={`${index + 1}. ${dimension.stepTitle}`}
              criteria={template.criteria.filter((c) => c.dimension === dimension.id)}
            />
          ))}
          {template.accompaniment && (
            <CriteriaGroup
              title={`${template.dimensions.length + 1}. ${template.accompaniment.stepTitle} (AAC / CS)`}
              note={template.accompaniment.description}
              criteria={template.accompaniment.criteria}
            />
          )}
        </section>
      </article>
    </Card>
  );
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

/** One step of the questionnaire, folded: its criteria with their number. */
function CriteriaGroup({ title, note, criteria }: { title: string; note?: string; criteria: EvaluationCriterion[] }) {
  return (
    <details className="group rounded-2xl border border-line">
      <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 rounded-2xl px-4 py-2 text-sm font-semibold text-ink hover:bg-subtle [&::-webkit-details-marker]:hidden">
        <span>
          {title} <span className="font-normal text-ink-muted">({criteria.length})</span>
        </span>
        <ChevronDown className="size-5 shrink-0 text-ink-subtle transition-transform group-open:rotate-180" aria-hidden />
      </summary>
      <div className="border-t border-line px-4 py-3">
        {note && <p className="mb-2 text-xs text-ink-subtle">{note}</p>}
        <ol className="space-y-2 text-sm">
          {criteria.map((criterion) => (
            <li key={criterion.id} className="flex gap-3">
              <span className="w-6 shrink-0 pt-0.5 text-xs font-bold text-ink-subtle tabular-nums" aria-hidden>
                {criterionNumber(criterion.number)}
              </span>
              <span className="min-w-0 text-ink">
                <span className="sr-only">Critère {criterion.number} : </span>
                {criterion.label}
              </span>
            </li>
          ))}
        </ol>
      </div>
    </details>
  );
}
