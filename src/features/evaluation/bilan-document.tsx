import { BadgeCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { LoadingLabel, Skeleton } from "@/components/ui/skeleton";
import { legalFooter } from "@/features/administratif/devis/meta";
import { formatDate, formatDateShort, formatHours, formatPercent, formatTime } from "@/lib/format";
import type { EvaluationBilan, RubricScore } from "@/lib/types";

const SOURCE_LABEL: Record<RubricScore["source"], string> = {
  questionnaire: "Questionnaire de l'élève",
  pratique: "Mise en situation, notée par l'enseignant",
};

const sectionTitle = "text-xs font-bold tracking-[0.14em] text-ink-subtle uppercase";

type BilanDocumentProps = {
  bilan: EvaluationBilan;
  /** Commercial name shown in the header (the legal name is in the footer). */
  schoolName: string;
  /** Letters of the logo square when the school has no logo. */
  initials: string;
};

/**
 * Printable bilan of a validated starting evaluation (article R. 213-3 du Code de la route): the
 * school, the student, the rubric grid, the estimated and retained hours, the comment and the
 * signatures. On screen a paper-like card; in print (A4) the page hides the app shell and the card
 * loses its frame. Pure: safe on client and server.
 */
export function BilanDocument({ bilan, schoolName, initials }: BilanDocumentProps) {
  const { school, student, result, validation } = bilan;
  const rows = [...result.rubricScores, ...validation.practicalScores];
  const studentName = `${student.firstName} ${student.lastName}`;

  return (
    <article
      aria-labelledby="bilan-titre"
      className="rounded-3xl border border-line bg-surface p-5 text-ink shadow-card sm:p-10 print:rounded-none print:border-0 print:p-0 print:text-[12px] print:shadow-none"
    >
      <header className="flex flex-col-reverse gap-6 sm:flex-row sm:items-start sm:justify-between print:flex-row">
        <div className="min-w-0">
          <p className={sectionTitle}>Évaluation de départ</p>
          <h1 id="bilan-titre" className="mt-1 text-2xl leading-tight font-extrabold tracking-[-0.03em] sm:text-3xl">
            Bilan d&apos;évaluation de départ
          </h1>
          <p className="mt-2 text-sm font-semibold text-ink-muted">{bilan.templateLabel}</p>
          <div className="mt-3">
            <Badge tone="success" icon={BadgeCheck}>
              <span className="sr-only">Statut : </span>
              Validé et signé
            </Badge>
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
        <section aria-labelledby="bilan-eleve">
          <h2 id="bilan-eleve" className={sectionTitle}>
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
        <section aria-labelledby="bilan-evaluation">
          <h2 id="bilan-evaluation" className={sectionTitle}>
            Évaluation
          </h2>
          <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
            <dt className="text-ink-muted">Questionnaire</dt>
            <dd>
              {bilan.questionCount} questions{bilan.withAccompaniment ? ", volet accompagnement compris" : ""}
            </dd>
            <dt className="text-ink-muted">Passée le</dt>
            <dd>
              <time dateTime={result.submittedAt}>
                {formatDateShort(result.submittedAt)} à {formatTime(result.submittedAt)}
              </time>
            </dd>
            <dt className="text-ink-muted">Validée le</dt>
            <dd>
              <time dateTime={validation.validatedAt}>
                {formatDateShort(validation.validatedAt)} à {formatTime(validation.validatedAt)}
              </time>
            </dd>
            <dt className="text-ink-muted">Validée par</dt>
            <dd>{validation.validatedBy}</dd>
            <dt className="text-ink-muted">Score</dt>
            <dd className="font-semibold tabular-nums">{formatPercent(result.percent)}</dd>
          </dl>
        </section>
      </div>

      <section aria-labelledby="bilan-grille" className="mt-8">
        <h2 id="bilan-grille" className="text-xl font-extrabold tracking-[-0.02em]">
          Grille d&apos;évaluation
        </h2>
        <table className="mt-4 w-full text-sm">
          <caption className="sr-only">Résultat de chaque rubrique de la grille d&apos;évaluation</caption>
          <thead>
            <tr className="bg-brand text-left text-xs font-semibold text-on-brand [print-color-adjust:exact]">
              <th scope="col" className="rounded-l-xl py-2.5 pr-3 pl-3 font-semibold">
                Rubrique
              </th>
              <th scope="col" className="rounded-r-xl py-2.5 pr-3 pl-3 text-right font-semibold">
                Résultat
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((row) => (
              <tr key={row.rubricId} className="break-inside-avoid">
                <th scope="row" className="py-2.5 pr-3 pl-3 text-left align-top font-semibold">
                  {row.label}
                  <span className="block text-xs font-normal text-ink-subtle">
                    {SOURCE_LABEL[row.source]}
                    {row.rubricId === "accompagnement" && " · hors calcul des heures"}
                  </span>
                </th>
                <td className="py-2.5 pr-3 pl-3 text-right align-top font-semibold tabular-nums">
                  {row.score} / {row.max}
                  <span className="sr-only"> points</span>
                  <span className="block text-xs font-normal text-ink-subtle">
                    {formatPercent(row.max > 0 ? Math.round((row.score / row.max) * 100) : 0)}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t-2 border-line-strong font-bold">
              <th scope="row" className="py-3 pr-3 pl-3 text-left">
                Score du questionnaire
              </th>
              <td className="py-3 pr-3 pl-3 text-right tabular-nums">{formatPercent(result.percent)}</td>
            </tr>
          </tfoot>
        </table>
      </section>

      <section aria-labelledby="bilan-volume" className="mt-8 break-inside-avoid">
        <h2 id="bilan-volume" className="text-xl font-extrabold tracking-[-0.02em]">
          Volume de formation
        </h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 print:grid-cols-2">
          <div className="rounded-2xl border border-line p-4">
            <p className={sectionTitle}>Estimé par le questionnaire</p>
            <p className="mt-1 text-2xl font-extrabold tracking-tight tabular-nums">{formatHours(result.estimatedHours)}</p>
            <p className="mt-1 text-xs text-ink-muted">
              Minimum légal : {result.legalMinimumHours !== null ? formatHours(result.legalMinimumHours) : "aucun"} · Volume
              habituel : {result.usualRange}
            </p>
          </div>
          <div className="rounded-2xl border-2 border-brand p-4">
            <p className={sectionTitle}>Volume retenu par l&apos;auto-école</p>
            <p className="mt-1 text-3xl font-extrabold tracking-tight tabular-nums">{formatHours(validation.finalHours)}</p>
            <p className="mt-1 text-xs text-ink-muted">Heures de conduite, base du devis et du contrat de formation.</p>
          </div>
        </div>
      </section>

      {validation.comment && (
        <section aria-labelledby="bilan-observations" className="mt-8 break-inside-avoid">
          <h2 id="bilan-observations" className="text-xl font-extrabold tracking-[-0.02em]">
            Observations de l&apos;enseignant
          </h2>
          <p className="mt-2 text-sm leading-6 whitespace-pre-line">{validation.comment}</p>
        </section>
      )}

      <section aria-labelledby="bilan-signatures" className="mt-8 break-inside-avoid">
        <h2 id="bilan-signatures" className="sr-only">
          Signatures
        </h2>
        <p className="text-sm text-ink-muted">
          Fait à {school.address.city}, le <time dateTime={validation.validatedAt}>{formatDate(validation.validatedAt)}</time>.
        </p>
        <div className="mt-3 grid gap-4 sm:grid-cols-2 print:grid-cols-2">
          <div className="rounded-2xl border border-line-strong p-4">
            <p className="font-bold">Pour l&apos;auto-école</p>
            <p className="mt-2 flex items-start gap-2 text-sm font-semibold text-success">
              <BadgeCheck className="mt-0.5 size-4 shrink-0" aria-hidden />
              <span>
                Signé électroniquement par {validation.validatedBy} le {formatDate(validation.validatedAt)} à{" "}
                {formatTime(validation.validatedAt)}
              </span>
            </p>
            <p className="mt-1 text-sm text-ink-muted">{schoolName}</p>
          </div>
          <div className="rounded-2xl border border-line-strong p-4">
            <p className="font-bold">L&apos;élève</p>
            <p className="mt-1 text-sm text-ink-muted">{studentName}</p>
            <p className="mt-2 text-sm text-ink-muted">Date et signature, précédées de la mention « Lu et pris connaissance » :</p>
            <span className="mt-8 block border-b border-dashed border-line-strong" aria-hidden />
          </div>
        </div>
      </section>

      <p className="mt-8 text-sm font-semibold">Document établi conformément à l&apos;article R. 213-3 du Code de la route.</p>
      <p className="mt-1 text-xs leading-5 text-ink-muted">
        L&apos;évaluation de départ, réalisée avant la conclusion du contrat, permet d&apos;estimer le volume de formation
        nécessaire. Le devis et le contrat de formation sont établis sur la base du volume retenu.
      </p>

      <footer className="mt-10 border-t border-line pt-5 text-center text-xs leading-5 text-ink-subtle print:break-inside-avoid">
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

export function BilanDocumentSkeleton() {
  return (
    <div className="rounded-3xl border border-line bg-surface p-5 shadow-card sm:p-10">
      <LoadingLabel>Chargement du bilan…</LoadingLabel>
      <div className="flex flex-col-reverse gap-6 sm:flex-row sm:justify-between">
        <div className="space-y-3">
          <Skeleton className="h-3 w-32" />
          <Skeleton className="h-9 w-72 max-w-full" />
          <Skeleton className="h-4 w-48" />
          <Skeleton className="h-6 w-28 rounded-full" />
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
      <Skeleton className="mt-8 h-40 w-full rounded-2xl" />
      <Skeleton className="mt-8 h-7 w-56" />
      <Skeleton className="mt-4 h-10 w-full rounded-xl" />
      {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
        <Skeleton key={i} className="mt-3 h-10 w-full" />
      ))}
      <div className="mt-8 grid gap-3 sm:grid-cols-2">
        <Skeleton className="h-28 rounded-2xl" />
        <Skeleton className="h-28 rounded-2xl" />
      </div>
    </div>
  );
}
