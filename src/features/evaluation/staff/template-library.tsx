import { ChevronDown, CircleCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { RUBRIC_LABEL } from "@/features/evaluation/meta";
import { formatHours } from "@/lib/format";
import type { EvaluationTemplate, StaffEvaluationQuestion } from "@/lib/types";
import { ACCOMPANIMENT_LABEL, KIND_LABEL, pointsLabel, questionsLabel, SOURCE_LABEL } from "./meta";

/**
 * « Modèles par catégorie de permis », read-only: per template the categories, legal minimum,
 * usual range, rubrics, question counts, scoring grid (score → hours) and, folded, the questions
 * with their key. Pure: safe on client and server.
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
  const common = template.questions.filter((q) => q.common).length;
  const specific = template.questions.length - common;
  const headingId = `modele-${template.id}`;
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
            {template.accompanimentBlock.length > 0 && <Badge tone="info">+ {ACCOMPANIMENT_LABEL}</Badge>}
          </p>
          <p className="mt-2 text-sm text-ink-muted">{template.description}</p>
        </header>

        <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
          <Fact label="Minimum légal" value={template.legalMinimumHours === null ? "Aucun" : formatHours(template.legalMinimumHours)} />
          <Fact label="Volume habituel" value={template.usualRange} />
          <Fact label="Questions" value={`${common} communes · ${specific} spécifiques`} />
          <Fact
            label="Volet AAC / CS"
            value={template.accompanimentBlock.length > 0 ? questionsLabel(template.accompanimentBlock.length) : "Sans objet"}
          />
        </dl>

        <section aria-labelledby={`${headingId}-rubriques`}>
          <h4 id={`${headingId}-rubriques`} className="mb-2 text-sm font-bold text-ink">
            Rubriques de la grille ({template.rubrics.length})
          </h4>
          <ul className="grid gap-x-4 gap-y-1.5 text-sm sm:grid-cols-2">
            {template.rubrics.map((rubric) => (
              <li key={rubric.id} className="min-w-0">
                <span className="font-semibold text-ink">{rubric.label}</span>
                <span className="block text-xs text-ink-subtle">
                  {SOURCE_LABEL[rubric.source]}
                  {rubric.id === "accompagnement" && " · AAC / CS uniquement"}
                </span>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby={`${headingId}-bareme`}>
          <h4 id={`${headingId}-bareme`} className="mb-2 text-sm font-bold text-ink">
            Barème : score au questionnaire → heures recommandées
          </h4>
          <table className="w-full text-sm">
            <caption className="sr-only">Barème du modèle {template.label}</caption>
            <thead>
              <tr className="border-b border-line text-left text-xs text-ink-muted">
                <th scope="col" className="py-1.5 font-semibold">
                  Score
                </th>
                <th scope="col" className="py-1.5 text-right font-semibold">
                  Heures recommandées
                </th>
              </tr>
            </thead>
            <tbody>
              {template.scoring.map((rule) => (
                <tr key={rule.minPercent} className="border-b border-line last:border-0">
                  <td className="py-1.5 text-ink tabular-nums">
                    {rule.minPercent === 0 ? `Moins de ${rule.maxPercent + 1} %` : rule.maxPercent >= 100 ? `${rule.minPercent} % et plus` : `${rule.minPercent} à ${rule.maxPercent} %`}
                  </td>
                  <td className="py-1.5 text-right font-bold text-ink tabular-nums">{formatHours(rule.hours)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-2 text-xs text-ink-subtle">
            {template.legalMinimumHours === null
              ? "Pas de minimum légal pour ces catégories. Le volume retenu peut être ajusté à la validation."
              : `Jamais en dessous du minimum légal (${formatHours(template.legalMinimumHours)}). Le volume retenu peut être ajusté à la validation.`}
          </p>
        </section>

        <details className="group rounded-2xl border border-line">
          <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 rounded-2xl px-4 py-2 text-sm font-semibold text-ink hover:bg-subtle [&::-webkit-details-marker]:hidden">
            Voir les {questionsLabel(template.questions.length + template.accompanimentBlock.length)}
            <ChevronDown className="size-5 shrink-0 text-ink-subtle transition-transform group-open:rotate-180" aria-hidden />
          </summary>
          <ol className="divide-y divide-line border-t border-line">
            {[...template.questions, ...template.accompanimentBlock].map((question, index) => (
              <QuestionItem key={question.id} question={question} number={index + 1} />
            ))}
          </ol>
        </details>
      </article>
    </Card>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl bg-subtle p-3">
      <dt className="text-xs font-semibold text-ink-muted">{label}</dt>
      <dd className="mt-0.5 font-bold text-ink">{value}</dd>
    </div>
  );
}

function QuestionItem({ question, number }: { question: StaffEvaluationQuestion; number: number }) {
  return (
    <li className="px-4 py-3 text-sm">
      <p className="text-xs font-semibold text-ink-subtle">
        Question {number} · {RUBRIC_LABEL[question.rubricId]} · {KIND_LABEL[question.kind]}
        {question.common && " · Commune à tous les modèles"}
        {question.block === "aac_cs" && ` · ${ACCOMPANIMENT_LABEL}`}
      </p>
      <p className="mt-0.5 font-semibold text-ink">{question.label}</p>
      {question.memory && (
        <p className="mt-1 text-ink-muted">
          À mémoriser ({question.memory.seconds} s) : {question.memory.items.join(", ")}
        </p>
      )}
      <ul className="mt-1.5 space-y-1">
        {question.options.map((option) => {
          const correct = question.correctOptionId === option.id;
          return (
            <li key={option.id} className="flex items-start gap-1.5">
              {correct ? (
                <CircleCheck className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
              ) : (
                <span className="mt-2 ml-1.5 size-1 shrink-0 rounded-full bg-ink-subtle" aria-hidden />
              )}
              <span className={correct ? "font-semibold text-ink" : "text-ink-muted"}>
                {option.label}
                {correct && <span className="font-normal text-success"> (bonne réponse)</span>}
                {question.correctOptionId === null && (
                  <span className="text-ink-subtle"> · {pointsLabel(question.points[option.id] ?? 0)}</span>
                )}
              </span>
            </li>
          );
        })}
      </ul>
    </li>
  );
}
