// « Restitution » of the school's grid (client's demo video, version 2): the score out of 28 and its
// level, the strong points, both training ranges, the 7 domains out of 4 and the QCM by theme. Then
// SchoolGridDetail: every answer of the locked grid, for the printable sheet. Never the health data
// (the API leaves them out). Pure: safe on client and server, and printable.

import { cn } from "@/lib/cn";
import { formatDate } from "@/lib/format";
import {
  CONTEXT_OPTIONS,
  EXPERIENCE_DESCRIPTORS,
  GRID_DESCRIPTORS,
  GRID_DOMAINS,
  LEVEL_LABELS,
  LICENCE_OPTIONS,
  MODE_OPTIONS,
  SUPPORT_OPTIONS,
  PLANNED_GEARBOX_OPTIONS,
  PRACTICE_OPTIONS,
  VEHICLE_OPTIONS,
  ZONE_OPTIONS,
  formatGridScore,
  hoursRangeLabel,
  optionLabel,
  qcmFor,
} from "@/lib/school-grid";
import type { SchoolGrid, SchoolGridResult, TrainingGearbox } from "@/lib/types";

const RADIUS = 52;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;
export const GEARBOX_LABEL: Record<TrainingGearbox, string> = { manuelle: "Boîte manuelle", automatique: "Boîte automatique" };
export const GEARBOXES: TrainingGearbox[] = ["manuelle", "automatique"];
const caption = "text-xs font-bold tracking-[0.12em] text-ink-subtle uppercase";

type ReportProps = {
  result: SchoolGridResult;
  /** « Boîte envisagée » of the candidate: its card reads « Choix envisagé », the other « Estimation ». */
  planned?: string;
  className?: string;
};

export function SchoolGridReport({ result, planned, className }: ReportProps) {
  const { qcm } = result;
  return (
    <div className={cn("@container space-y-5 text-ink", className)}>
      <div className="flex break-inside-avoid flex-col items-center gap-5 @xl:flex-row print:flex-row">
        <div className="relative size-32 shrink-0">
          <svg viewBox="0 0 120 120" className="size-full -rotate-90 [print-color-adjust:exact]" aria-hidden>
            <circle cx="60" cy="60" r={RADIUS} fill="none" strokeWidth="10" className="stroke-line" />
            <circle
              cx="60"
              cy="60"
              r={RADIUS}
              fill="none"
              strokeWidth="10"
              strokeLinecap="round"
              strokeDasharray={`${(result.total / result.max) * CIRCUMFERENCE} ${CIRCUMFERENCE}`}
              className="stroke-brand"
            />
          </svg>
          <p className="absolute inset-0 flex flex-col items-center justify-center text-center">
            <span className="text-3xl font-extrabold tracking-[-0.03em] tabular-nums">{formatGridScore(result.total)}</span>{" "}
            <span className="text-xs text-ink-muted">sur {result.max} points</span>
          </p>
        </div>
        <div className="min-w-0 flex-1 text-center @xl:text-left print:text-left">
          <p className={caption}>Restitution pédagogique</p>
          <p className="mt-1 text-2xl font-extrabold tracking-[-0.02em]">Niveau {LEVEL_LABELS[result.level]}</p>
          <p className="mt-1 text-sm text-ink-muted">
            {qcm.correct}/{qcm.count} {qcm.correct > 1 ? "réponses justes" : "réponse juste"}. Le score et le niveau restent identiques quelle que soit la boîte
            envisagée.
          </p>
          {result.strengths.length > 0 && (
            <div className="mt-3 flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5 @xl:justify-start print:justify-start">
              <p className={caption}>Points forts</p>
              <ul className="flex flex-wrap gap-1.5">
                {result.strengths.map((label) => (
                  <li key={label} className="rounded-full bg-success-soft px-2.5 py-1 text-xs font-semibold text-success">
                    {label}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>

      <div className="grid gap-3 @md:grid-cols-2 print:grid-cols-2">
        {GEARBOXES.map((gearbox) => {
          const chosen = planned === gearbox;
          return (
            <div key={gearbox} className={cn("break-inside-avoid rounded-2xl border p-4", chosen ? "border-brand bg-brand-soft" : "border-line bg-surface")}>
              <p className={cn("inline-block rounded-full px-2.5 py-0.5 text-xs font-bold tracking-[0.08em] uppercase [print-color-adjust:exact]", chosen ? "bg-brand text-on-brand" : "bg-subtle text-ink-muted")}>
                {chosen ? "Choix envisagé" : "Estimation"}
              </p>
              <p className="mt-2 text-sm font-semibold">{GEARBOX_LABEL[gearbox]}</p>
              <p className="text-2xl font-extrabold tracking-[-0.02em] tabular-nums">{hoursRangeLabel(result.hours[gearbox])}</p>
              <p className="mt-1 text-xs text-ink-muted">Volume prévisionnel avant validation du moniteur.</p>
            </div>
          );
        })}
      </div>
      <p className="rounded-xl bg-warning-soft px-4 py-3 text-sm text-ink-muted">
        Volume prévisionnel, non contractuel : il peut être ajusté selon l&apos;implication et la régularité de l&apos;élève.
      </p>

      <div className="break-inside-avoid rounded-2xl border border-line p-4">
        <p className="flex flex-wrap items-baseline justify-between gap-x-3 border-b border-line pb-2.5 text-xs font-semibold text-ink-muted">
          <span className="eyebrow">Scores par domaine</span> Lecture sur 4
        </p>
        <ul className="mt-3 space-y-2">
          {result.domains.map((domain) => (
            <li key={domain.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 text-sm @md:grid-cols-[12rem_minmax(0,1fr)_auto]">
              <span className="font-semibold">{domain.label}</span>
              <span className="w-10 text-right font-bold tabular-nums @md:order-last">{formatGridScore(domain.score)}/4</span>
              <span aria-hidden className="col-span-full h-1.5 overflow-hidden rounded-full bg-subtle @md:col-span-1 print:border print:border-line">
                <span className="block h-full rounded-full bg-brand [print-color-adjust:exact]" style={{ width: `${(domain.score / 4) * 100}%` }} />
              </span>
            </li>
          ))}
        </ul>
      </div>
      <div className="break-inside-avoid rounded-2xl border border-line p-4">
        <p className="flex flex-wrap items-baseline justify-between gap-x-3 border-b border-line pb-2.5 text-xs font-semibold text-ink-muted">
          <span className="eyebrow">Détail du QCM</span> {qcm.correct} {qcm.correct > 1 ? "bonnes réponses" : "bonne réponse"} sur {qcm.count}
        </p>
        <ul className={cn("mt-3 grid grid-cols-2 gap-2 print:grid-cols-4", qcm.themes.length > 2 && "@lg:grid-cols-4")}>
          {qcm.themes.map((theme) => (
            <li key={theme.label} className="rounded-xl bg-brand-soft/60 p-3 text-center">
              <p className="text-xs text-ink-muted uppercase">{theme.label}</p>
              <p className="mt-1 text-lg font-extrabold text-brand tabular-nums">
                {theme.correct} / {theme.count}
              </p>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

const cell = "py-2 pr-3 align-top print:py-1.5";

function Rows({ rows }: { rows: Array<[string, string]> }) {
  return (
    <dl className="mt-2 grid gap-x-6 gap-y-1.5 text-sm sm:grid-cols-2 print:grid-cols-2">
      {rows
        .filter(([, value]) => value)
        .map(([label, value]) => (
          <div key={label} className="flex min-w-0 flex-wrap gap-x-1.5">
            <dt className="text-ink-muted">{label} :</dt>
            <dd className="min-w-0 font-semibold break-words">{value}</dd>
          </div>
        ))}
    </dl>
  );
}

/** Domain 1 as printed: empty values are left out by the reader. Never the health data. */
export function generalRows(g: SchoolGrid["general"]): Array<[string, string]> {
  const situation = [g.otherLicence && "Autre catégorie de permis", g.cancelledLicence && "Permis annulé", g.foreignLicence && "Permis étranger"].filter(Boolean).join(", ");
  return [
    ["Élève", g.fullName],
    ["Date de naissance", g.birthDate && formatDate(g.birthDate)],
    ["Téléphone", g.phone],
    ["E-mail", g.email],
    ["Date de l'évaluation", g.date && formatDate(g.date)],
    ["Moniteur évaluateur", g.instructor],
    ["Méthode de passation", optionLabel(MODE_OPTIONS, g.mode)],
    ["Support numérique utilisé", optionLabel(SUPPORT_OPTIONS, g.support)],
    ["Boîte envisagée", optionLabel(PLANNED_GEARBOX_OPTIONS, g.plannedGearbox)],
    ["Véhicule utilisé", g.vehicle],
    ["Niveau scolaire", g.schooling],
    ["Profession ou activité", g.occupation],
    ["Nationalité", g.nationality],
    ["Lieu de résidence", g.residence],
    ["Situation réglementaire", situation],
    ["Heures déjà effectuées dans une autre école", g.priorHours && `${g.priorHours} h`],
  ];
}

/** Domain 2 as printed. */
export function experienceRows(e: SchoolGrid["experience"]): Array<[string, string]> {
  return [
    ["Permis déjà possédé", optionLabel(LICENCE_OPTIONS, e.licence)],
    ["Temps de pratique cumulé", optionLabel(PRACTICE_OPTIONS, e.practice)],
    ["Type de véhicule déjà conduit", optionLabel(VEHICLE_OPTIONS, e.vehicle)],
    ["Contexte de l'expérience", optionLabel(CONTEXT_OPTIONS, e.context)],
    ["Zone habituelle d'évolution", optionLabel(ZONE_OPTIONS, e.zone)],
  ];
}

/** The locked grid, domain by domain: information, notes with their descriptor, QCM answers, free texts. */
export function SchoolGridDetail({ grid, automatic }: { grid: SchoolGrid; automatic: boolean }) {
  return (
    <div className="space-y-6 print:space-y-4">
      {GRID_DOMAINS.map((domain) => (
        <section key={domain.id} aria-labelledby={`grille-${domain.id}`} className={domain.id === "theorie" ? undefined : "break-inside-avoid"}>
          <h3 id={`grille-${domain.id}`} className="break-after-avoid font-bold">
            {domain.number}. {domain.label}
          </h3>
          {domain.id === "general" && <Rows rows={generalRows(grid.general)} />}
          {domain.id === "experience" && <Rows rows={experienceRows(grid.experience)} />}
          {domain.id === "theorie" && (
            <table className="mt-2 w-full text-sm">
              <thead className="sr-only">
                <tr>
                  <th scope="col">Question</th>
                  <th scope="col">Réponse</th>
                  <th scope="col">Résultat</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {qcmFor(automatic).map((q) => {
                  const right = grid.qcm[q.id] === q.answer;
                  return (
                    <tr key={q.id} className="break-inside-avoid max-sm:grid max-sm:grid-cols-[minmax(0,1fr)_auto]">
                      <th scope="row" className={cn(cell, "text-left font-normal max-sm:col-span-2 max-sm:pb-0")}>
                        {q.number}. {q.question}
                      </th>
                      <td className={cn(cell, "font-semibold")}>{optionLabel(q.choices, grid.qcm[q.id] ?? "")}</td>
                      <td className={cn(cell, "pr-0 text-right font-bold", right ? "text-success" : "text-danger")}>{right ? "Juste" : "Faux"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
          {domain.items.length > 0 && (
            <ul className="mt-2 divide-y divide-line text-sm">
              {domain.items.map((item) => {
                const score = grid.scores[item.id];
                const descriptor = (domain.id === "experience" ? EXPERIENCE_DESCRIPTORS : GRID_DESCRIPTORS)[score];
                return (
                  <li key={item.id} className="flex items-baseline justify-between gap-4 py-2 print:py-1.5">
                    <span className="min-w-0">
                      {item.label}
                      <span className="block text-xs text-ink-muted">{descriptor}</span>
                    </span>
                    <span className="shrink-0 font-bold tabular-nums">{score} / 4</span>
                  </li>
                );
              })}
            </ul>
          )}
          {domain.notes && grid.notes[domain.id] && (
            <p className="mt-2 text-sm whitespace-pre-line">
              <span className="font-semibold">{domain.notes.label} : </span>
              {grid.notes[domain.id]}
            </p>
          )}
        </section>
      ))}
    </div>
  );
}
