import { BadgeCheck, Check, Hourglass } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { LoadingLabel, Skeleton } from "@/components/ui/skeleton";
import { legalFooter } from "@/features/administratif/devis/meta";
import { formatDate, formatDateShort, formatHours, formatPercent, formatTime } from "@/lib/format";
import { QCM } from "@/lib/school-grid";
import type { EvaluationBilan } from "@/lib/types";
import { SchoolGridDetail, SchoolGridReport } from "./grid/school-grid-report";
import { criterionNumber, rangeLabel } from "./meta";

const sectionTitle = "text-xs font-bold tracking-[0.14em] text-ink-subtle uppercase";
const heading = "break-after-avoid text-xl font-extrabold tracking-[-0.02em]";
const cell = "py-2.5 pr-3 pl-3";
const footCell = "py-3 pr-3 pl-3";

type BilanDocumentProps = {
  bilan: EvaluationBilan;
  /** Commercial name shown in the header (the legal name is in the footer). */
  schoolName: string;
  /** Letters of the logo square when the school has no logo. */
  initials: string;
};

/**
 * Printable evaluation sheet (« Générer la fiche PDF », article R. 213-3 du Code de la route),
 * from the student's signature on: the school, the student, the 4 dimensions and the score out
 * of 84, the range and the preselected package, the suggested plan, the attention points, the
 * accompaniment for AAC / CS, the school's grid (pending, or locked with its score out of 28 and the
 * retained hours), both signatures, then in annex the grid domain by domain (without the health
 * data) and every answer of the student, step by step. On screen a paper-like card; in print (A4)
 * the page hides the app shell and the card loses its frame. Pure: safe on client and server.
 * Used by /eleve/evaluation/bilan and /gestion/evaluations/<id>/bilan.
 */
export function BilanDocument({ bilan, schoolName, initials }: BilanDocumentProps) {
  const { school, student, result, studentSignature, validation } = bilan;
  const studentName = `${student.firstName} ${student.lastName}`;

  return (
    <article
      aria-labelledby="fiche-titre"
      className="xl:grid xl:grid-cols-2 xl:items-start xl:gap-x-8 xl:[&>header]:col-span-full xl:[&>div]:col-span-full xl:[&>footer]:col-span-full xl:[&>p]:col-span-full print:block rounded-3xl border border-line bg-surface p-5 text-ink shadow-card sm:p-10 print:rounded-none print:border-0 print:p-0 print:text-[12px] print:shadow-none"
    >
      <header className="flex flex-col-reverse gap-6 sm:flex-row sm:items-start sm:justify-between print:flex-row">
        <div className="min-w-0">
          <p className={sectionTitle}>Évaluation de départ</p>
          <h1 id="fiche-titre" className="mt-1 text-2xl leading-tight font-extrabold tracking-[-0.03em] sm:text-3xl">
            Fiche d&apos;évaluation de départ
          </h1>
          <p className="mt-2 text-sm font-semibold text-ink-muted">{bilan.templateLabel}</p>
          <div className="mt-3">
            {validation ? (
              <Badge tone="success" icon={BadgeCheck}>
                <span className="sr-only">Statut : </span>
                Signée et validée
              </Badge>
            ) : (
              <Badge tone="info" icon={Hourglass}>
                <span className="sr-only">Statut : </span>
                Signée · validation de l&apos;auto-école en attente
              </Badge>
            )}
          </div>
        </div>
        <div className="flex items-start gap-3 sm:flex-row-reverse sm:text-right print:flex-row-reverse print:text-right">
          {school.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- served by the school's own route, any size
            <img src={school.logoUrl} alt={`Logo de ${schoolName}`} className="h-14 w-auto max-w-40 shrink-0 object-contain" />
          ) : (
            <span
              aria-hidden
              className="flex size-14 shrink-0 items-center justify-center rounded-2xl bg-brand text-lg font-extrabold text-on-brand [print-color-adjust:exact]"
            >
              {initials}
            </span>
          )}
          <address className="min-w-0 text-sm leading-6 not-italic">
            <span className="block text-base font-bold">{schoolName}</span>
            <span className="block text-ink-muted">{school.address.line1}</span>
            <span className="block text-ink-muted">
              {school.address.postalCode} {school.address.city}
            </span>
            <span className="block break-all text-ink-muted">{school.email}</span>
            <span className="block text-ink-muted tabular-nums">{school.phone}</span>
            {school.approvalNumber && <span className="block text-ink-muted">Agrément n° {school.approvalNumber}</span>}
          </address>
        </div>
      </header>

      <div className="mt-8 grid gap-6 rounded-2xl bg-subtle/70 p-4 sm:grid-cols-2 sm:p-5 print:grid-cols-2 print:bg-transparent print:p-0">
        <section aria-labelledby="fiche-eleve">
          <h2 id="fiche-eleve" className={sectionTitle}>
            Élève
          </h2>
          <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
            <dt className="text-ink-muted">Nom</dt>
            <dd className="font-semibold">{studentName}</dd>
            <dt className="text-ink-muted">Date de naissance</dt>
            <dd>
              <time dateTime={student.birthDate}>{formatDateShort(student.birthDate)}</time>
            </dd>
            <dt className="text-ink-muted">Formation</dt>
            <dd>Permis {student.licence}</dd>
            <dt className="text-ink-muted">Agence</dt>
            <dd>{student.office}</dd>
            <dt className="text-ink-muted">Inscription</dt>
            <dd>
              <time dateTime={student.enrolledAt}>{formatDateShort(student.enrolledAt)}</time>
            </dd>
          </dl>
        </section>
        <section aria-labelledby="fiche-evaluation">
          <h2 id="fiche-evaluation" className={sectionTitle}>
            Évaluation
          </h2>
          <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
            <dt className="text-ink-muted">Questionnaire</dt>
            <dd>
              {bilan.criteriaCount} critères en {result.dimensions.length} dimensions
              {bilan.withAccompaniment ? ", plus le volet accompagnement" : ""}
            </dd>
            <dt className="text-ink-muted">Passée le</dt>
            <dd>
              <time dateTime={result.submittedAt}>
                {formatDateShort(result.submittedAt)} à {formatTime(result.submittedAt)}
              </time>
            </dd>
            <dt className="text-ink-muted">Signée le</dt>
            <dd>
              <time dateTime={studentSignature.signedAt}>
                {formatDateShort(studentSignature.signedAt)} à {formatTime(studentSignature.signedAt)}
              </time>
            </dd>
            <dt className="text-ink-muted">Validée le</dt>
            <dd>
              {validation ? (
                <time dateTime={validation.validatedAt}>
                  {formatDateShort(validation.validatedAt)} à {formatTime(validation.validatedAt)}
                </time>
              ) : (
                "En attente du bilan pratique"
              )}
            </dd>
            <dt className="text-ink-muted">Profil global</dt>
            <dd className="font-semibold tabular-nums">
              {formatPercent(result.percent)} · {result.points} / {result.maxPoints}
              <span className="sr-only"> points</span>
            </dd>
          </dl>
        </section>
      </div>

      <section aria-labelledby="fiche-aptitudes" className="mt-8">
        <h2 id="fiche-aptitudes" className={heading}>
          Synthèse des aptitudes
        </h2>
        <table className="mt-4 w-full text-sm">
          <caption className="sr-only">Points et pourcentage de chaque dimension de l&apos;auto-évaluation</caption>
          <thead>
            <tr className="bg-brand text-left text-xs font-semibold text-on-brand [print-color-adjust:exact]">
              <th scope="col" className={`rounded-l-xl ${cell} font-semibold`}>
                Dimension
              </th>
              <th scope="col" className={`${cell} text-right font-semibold`}>
                Points
              </th>
              <th scope="col" className={`rounded-r-xl ${cell} text-right font-semibold`}>
                Résultat
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {result.dimensions.map((d) => (
              <tr key={d.id} className="break-inside-avoid">
                <th scope="row" className={`${cell} text-left align-top font-semibold`}>
                  {d.label}
                </th>
                <td className={`${cell} text-right align-top tabular-nums`}>
                  {d.points} / {d.maxPoints}
                </td>
                <td className={`${cell} text-right align-top font-semibold tabular-nums`}>{formatPercent(d.percent)}</td>
              </tr>
            ))}
            {result.accompaniment && (
              <tr className="break-inside-avoid">
                <th scope="row" className={`${cell} text-left align-top font-semibold`}>
                  Cadre de l&apos;accompagnement
                  <span className="block text-xs font-normal text-ink-subtle">Informatif, hors calcul des heures</span>
                </th>
                <td className={`${cell} text-right align-top tabular-nums`}>
                  {result.accompaniment.points} / {result.accompaniment.maxPoints}
                </td>
                <td className={`${cell} text-right align-top font-semibold tabular-nums`}>{formatPercent(result.accompaniment.percent)}</td>
              </tr>
            )}
          </tbody>
          <tfoot>
            <tr className="border-t-2 border-line-strong font-bold">
              <th scope="row" className={`${footCell} text-left`}>
                Profil global
              </th>
              <td className={`${footCell} text-right tabular-nums`}>
                {result.points} / {result.maxPoints}
              </td>
              <td className={`${footCell} text-right tabular-nums`}>{formatPercent(result.percent)}</td>
            </tr>
          </tfoot>
        </table>
        {result.accompaniment && <p className="mt-2 text-sm text-ink-muted">{result.accompaniment.summary}</p>}
      </section>

      <section aria-labelledby="fiche-volume" className="mt-8 break-inside-avoid">
        <h2 id="fiche-volume" className={heading}>
          Volume de formation
        </h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 print:grid-cols-2">
          <div className="rounded-2xl border border-line p-4">
            <p className={sectionTitle}>Volume prévisionnel</p>
            <p className="mt-1 text-2xl font-extrabold tracking-tight tabular-nums">{rangeLabel(result.range)}</p>
            <p className="mt-1 text-sm">Forfait {formatHours(result.packageHours)} pré-sélectionné pour le devis.</p>
            <p className="mt-1 text-xs text-ink-muted">
              Plan suggéré : {result.plan.rhythm} · {result.plan.duration}.
              {result.legalMinimumHours !== null && ` Minimum légal : ${formatHours(result.legalMinimumHours)}.`}
            </p>
          </div>
          <div className={validation ? "rounded-2xl border-2 border-brand p-4" : "rounded-2xl border border-dashed border-line-strong p-4"}>
            <p className={sectionTitle}>Volume retenu par l&apos;auto-école</p>
            {validation ? (
              <>
                <p className="mt-1 text-3xl font-extrabold tracking-tight tabular-nums">{formatHours(validation.finalHours)}</p>
                <p className="mt-1 text-xs text-ink-muted">Heures de conduite, base du devis et du contrat de formation.</p>
              </>
            ) : (
              <p className="mt-2 text-sm text-ink-muted">Fixé par l&apos;auto-école après le bilan pratique (mise en situation au volant).</p>
            )}
          </div>
        </div>
      </section>

      {result.attentionPoints.length > 0 && (
        <section aria-labelledby="fiche-attention" className="mt-8 break-inside-avoid">
          <h2 id="fiche-attention" className={heading}>
            Points d&apos;attention pédagogiques
          </h2>
          <ul className="mt-3 space-y-1.5 text-sm">
            {result.attentionPoints.map((point) => (
              <li key={point} className="flex items-start gap-2">
                <Check className="mt-0.5 size-4 shrink-0 text-brand" aria-hidden />
                {point}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="fiche-validation" className="mt-8">
        <h2 id="fiche-validation" className={heading}>
          Grille d&apos;évaluation de l&apos;auto-école
        </h2>
        {validation ? (
          <>
            <p className="mt-2 break-after-avoid text-sm">
              <span className="font-semibold">
                {formatHours(validation.finalHours)} retenues en boîte {validation.gearbox}
              </span>
              , validées par {validation.grid.decision.validator}. Décision du candidat : {validation.candidateDecision.toLowerCase()} (le {formatDate(validation.decisionDate)}).
            </p>
            {validation.exceptionReason && (
              <p className="mt-1 text-sm">
                <span className="font-semibold">Exception au minimum réglementaire : </span>
                {validation.exceptionReason}
              </p>
            )}
            <SchoolGridReport result={validation.result} planned={validation.grid.general.plannedGearbox} className="mt-4" />
          </>
        ) : (
          <p className="mt-2 text-sm text-ink-muted">
            En attente : un enseignant remplit avec l&apos;élève la grille de l&apos;auto-école (huit domaines, sept notes sur 4, total sur 28) et
            fixe le volume retenu.
          </p>
        )}
      </section>

      <section aria-labelledby="fiche-signatures" className="mt-8 break-inside-avoid">
        <h2 id="fiche-signatures" className="sr-only">
          Signatures
        </h2>
        <div className="grid gap-4 sm:grid-cols-2 print:grid-cols-2">
          <div className="rounded-2xl border border-line-strong p-4">
            <p className="font-bold">L&apos;élève</p>
            <p className="mt-2 flex items-start gap-2 text-sm font-semibold text-success">
              <BadgeCheck className="mt-0.5 size-4 shrink-0" aria-hidden />
              <span>
                Signée électroniquement par {studentSignature.name} le {formatDate(studentSignature.signedAt)} à{" "}
                {formatTime(studentSignature.signedAt)}
              </span>
            </p>
            <p className="mt-2 text-sm text-ink-muted">« {studentSignature.acknowledgement} »</p>
          </div>
          <div className="rounded-2xl border border-line-strong p-4">
            <p className="font-bold">Pour l&apos;auto-école</p>
            {validation ? (
              <p className="mt-2 flex items-start gap-2 text-sm font-semibold text-success">
                <BadgeCheck className="mt-0.5 size-4 shrink-0" aria-hidden />
                <span>
                  Validée et signée par {validation.validatedBy} le {formatDate(validation.validatedAt)} à{" "}
                  {formatTime(validation.validatedAt)}
                </span>
              </p>
            ) : (
              <p className="mt-2 flex items-start gap-2 text-sm font-semibold text-info">
                <Hourglass className="mt-0.5 size-4 shrink-0" aria-hidden />
                <span>Validation en attente du bilan pratique</span>
              </p>
            )}
            <p className="mt-1 text-sm text-ink-muted">{schoolName}</p>
          </div>
        </div>
      </section>

      <p className="mt-8 text-sm font-semibold">Document établi conformément à l&apos;article R. 213-3 du Code de la route.</p>
      <p className="mt-1 text-xs leading-5 text-ink-muted">
        L&apos;évaluation de départ, réalisée avant la conclusion du contrat, permet d&apos;estimer le volume de formation
        nécessaire. Le volume conseillé n&apos;oblige pas à souscrire le forfait correspondant : le contrat mentionne le volume
        évalué et le choix finalement retenu.
      </p>

      {validation && (
        <section aria-labelledby="fiche-grille" className="mt-10 print:mt-6">
          <h2 id="fiche-grille" className={heading}>
            Annexe · Détail de la grille
          </h2>
          <div className="mt-4">
            <SchoolGridDetail grid={validation.grid} automatic={validation.result.qcm.count < QCM.length} />
          </div>
        </section>
      )}

      {bilan.answers.length > 0 && <AnswersAnnex bilan={bilan} />}

      <footer className="mt-10 border-t print:mt-6 border-line pt-5 text-center text-xs leading-5 text-ink-subtle print:break-inside-avoid">
        {school.certifications.length > 0 && (
          <ul aria-label="Labels et certifications" className="mb-4 flex flex-wrap items-center justify-center gap-2">
            {school.certifications.map((c) =>
              c.imageUrl ? (
                <li key={c.id}>
                  {/* eslint-disable-next-line @next/next/no-img-element -- served by the school's own route */}
                  <img src={c.imageUrl} alt={c.label} className="h-10 w-auto max-w-32 object-contain" />
                </li>
              ) : (
                <li
                  key={c.id}
                  className="inline-flex items-center gap-1 rounded-full border border-line-strong px-2.5 py-1 font-semibold text-ink-muted"
                >
                  <BadgeCheck className="size-3.5 shrink-0 text-brand" aria-hidden />
                  {c.label}
                </li>
              ),
            )}
          </ul>
        )}
        {legalFooter(school).map((line) => (
          <p key={line}>{line}</p>
        ))}
        <p>
          {school.email} · {school.phone}
        </p>
      </footer>
    </article>
  );
}

/** « Réponses de l'élève »: each criterion of the path with the level chosen. */
function AnswersAnnex({ bilan }: { bilan: EvaluationBilan }) {
  const byCriterion = new Map(bilan.answers.map((answer) => [answer.criterionId, answer]));
  const maxLevel = Math.max(0, ...bilan.levels.map((level) => level.points));
  return (
    <section aria-labelledby="fiche-reponses" className="mt-10 print:mt-6">
      <h2 id="fiche-reponses" className={heading}>
        Annexe · Réponses de l&apos;élève
      </h2>
      <p className="mt-1 break-after-avoid text-sm text-ink-muted">Auto-évaluation en ligne, réponses verrouillées à l&apos;envoi du questionnaire.</p>
      {bilan.steps.map((step, index) => (
        <table key={step.id} className="mt-5 w-full break-inside-avoid text-sm">
          <caption className="pb-2 text-left font-bold">
            Étape {index + 1} · {step.stepTitle}
            {!step.scored && <span className="font-normal text-ink-muted"> (hors score)</span>}
          </caption>
          <thead className="sr-only">
            <tr>
              <th scope="col">N°</th>
              <th scope="col">Critère</th>
              <th scope="col">Réponse</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line border-y border-line">
            {step.criteria.map((criterion) => {
              const answer = byCriterion.get(criterion.id);
              return (
                <tr key={criterion.id} className="break-inside-avoid">
                  <td className="w-8 py-1.5 pr-2 align-top text-xs font-bold text-ink-subtle tabular-nums">{criterionNumber(criterion.number)}</td>
                  <th scope="row" className="py-1.5 pr-3 text-left align-top font-normal">
                    {criterion.label}
                  </th>
                  <td className="py-1.5 text-right align-top sm:whitespace-nowrap">
                    {answer ? (
                      <>
                        <span className="font-semibold">{answer.levelLabel}</span>{" "}
                        <span className="text-ink-muted tabular-nums">
                          ({answer.points}/{maxLevel})
                        </span>
                      </>
                    ) : (
                      <span className="text-ink-muted">Sans réponse</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ))}
    </section>
  );
}

export function BilanDocumentSkeleton() {
  return (
    <div className="rounded-3xl border border-line bg-surface p-5 shadow-card sm:p-10">
      <LoadingLabel>Chargement de la fiche…</LoadingLabel>
      <div className="flex flex-col-reverse gap-6 sm:flex-row sm:justify-between">
        <div className="space-y-3">
          <Skeleton className="h-3 w-32" />
          <Skeleton className="h-9 w-72 max-w-full" />
          <Skeleton className="h-4 w-48" />
          <Skeleton className="h-6 w-40 rounded-full" />
        </div>
        <div className="flex gap-3">
          <Skeleton className="size-14 rounded-2xl" />
          <div className="space-y-2">
            <Skeleton className="h-5 w-40" />
            <Skeleton className="h-4 w-36" />
            <Skeleton className="h-4 w-28" />
            <Skeleton className="h-4 w-44" />
          </div>
        </div>
      </div>
      <Skeleton className="mt-8 h-44 w-full rounded-2xl" />
      <Skeleton className="mt-8 h-7 w-56" />
      <Skeleton className="mt-4 h-(--button-height) w-full rounded-xl" />
      {[0, 1, 2, 3, 4].map((i) => (
        <Skeleton key={i} className="mt-3 h-(--button-height) w-full" />
      ))}
      <div className="mt-8 grid gap-3 sm:grid-cols-2">
        <Skeleton className="h-28 rounded-2xl" />
        <Skeleton className="h-28 rounded-2xl" />
      </div>
      <div className="mt-8 grid gap-4 sm:grid-cols-2">
        <Skeleton className="h-28 rounded-2xl" />
        <Skeleton className="h-28 rounded-2xl" />
      </div>
    </div>
  );
}
