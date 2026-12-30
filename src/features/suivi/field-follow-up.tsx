// Student space « Suivi pédagogique » (client feedback of 23 Nov 2026, M14): what the instructors
// recorded during the lessons, read-only. The schemas drawn on the tablet, the observations they
// marked visible to the student, and the mock-exam reports (« examens blancs ») with their result in
// words: FAVORABLE / DÉFAVORABLE. Never the private notes nor the observations kept for the school.
// The parent of a minor reads the same sections about the child (FieldFollowUpSections with `child`).

import { ClipboardCheck, MessageSquareText, Shapes, TriangleAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { LoadingLabel, Skeleton } from "@/components/ui/skeleton";
import { MOCK_EXAM_GRID, PASS_RULE, formatPoints, formatTotal, verdictOf } from "@/features/examens-blancs/meta";
import { getFieldFollowUp } from "@/lib/api/eleve";
import { cn } from "@/lib/cn";
import { formatDate, formatTime } from "@/lib/format";
import type { MockExam, StudentFieldFollowUp } from "@/lib/types";
import { ObservationList, SchemaGallery } from "./field-records";

/** Observations shown at once; the older ones stay one click away. */
const OBSERVATIONS_SHOWN = 4;

const sectionTitle = "text-xl font-extrabold tracking-[-0.02em] text-ink";

/** My lesson schemas, my instructors' feedback, my mock exams. Render inside <Suspense>. */
export async function FieldFollowUp() {
  return <FieldFollowUpSections data={await getFieldFollowUp()} />;
}

/** The sections, for the student (« Mes examens blancs ») or, with `child`, for their parent (« Examens blancs de Léa »). */
export function FieldFollowUpSections({ data, child }: { data: StudentFieldFollowUp; child?: { firstName: string } }) {
  const { schemas, observations, mockExams } = data;
  const name = child?.firstName;
  const recent = observations.slice(0, OBSERVATIONS_SHOWN);
  const older = observations.slice(OBSERVATIONS_SHOWN);

  return (
    <div className="flex flex-col gap-6">
      <section aria-labelledby="suivi-examens-blancs">
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h2 id="suivi-examens-blancs" className={sectionTitle}>
            {name ? `Examens blancs de ${name}` : "Mes examens blancs"}
          </h2>
          <p className="text-sm text-ink-muted">{PASS_RULE}</p>
        </div>
        {mockExams.length === 0 ? (
          <Card>
            <EmptyState
              icon={ClipboardCheck}
              title="Pas encore d'examen blanc"
              description={
                name
                  ? `Quand ${name} passe un examen blanc, sa grille sur 31 points et le bilan du moniteur apparaissent ici.`
                  : "Quand votre moniteur·rice vous fait passer un examen blanc, sa grille sur 31 points et son bilan apparaissent ici."
              }
            />
          </Card>
        ) : (
          <ul className="grid gap-4 lg:grid-cols-2">
            {mockExams.map((exam) => (
              <li key={exam.id} className="flex">
                <MockExamReport exam={exam} />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="suivi-schemas">
        <h2 id="suivi-schemas" className={cn(sectionTitle, "mb-1")}>
          {name ? "Schémas de leçon" : "Mes schémas de leçon"}
        </h2>
        <p className="mb-3 text-sm text-ink-muted">
          {name
            ? `Dessinés par le moniteur pendant la leçon : la trajectoire de ${name}, celle à suivre et les points de vigilance.`
            : "Dessinés par votre moniteur·rice pendant la leçon : votre trajectoire, celle à suivre et les points de vigilance."}
        </p>
        {schemas.length === 0 ? (
          <Card>
            <EmptyState
              icon={Shapes}
              title="Aucun schéma pour l'instant"
              description={
                name
                  ? `Giratoire, insertion sur voie rapide, créneau… Les schémas faits pendant les leçons de ${name} s'afficheront ici.`
                  : "Giratoire, insertion sur voie rapide, créneau… Les schémas faits pendant vos leçons s'afficheront ici pour les revoir."
              }
            />
          </Card>
        ) : (
          <Card className="p-4 sm:p-5">
            <SchemaGallery schemas={schemas} audience="student" columns="two" />
          </Card>
        )}
      </section>

      <section aria-labelledby="suivi-observations">
        <h2 id="suivi-observations" className={cn(sectionTitle, "mb-1")}>
          {name ? "Observations des moniteurs" : "Retours de mes moniteurs"}
        </h2>
        <p className="mb-3 text-sm text-ink-muted">
          {name
            ? `Les points travaillés et les conseils partagés avec ${name} après ses leçons, du plus récent au plus ancien.`
            : "Les points travaillés et les conseils notés après vos leçons, du plus récent au plus ancien."}
        </p>
        {observations.length === 0 ? (
          <Card>
            <EmptyState
              icon={MessageSquareText}
              title="Aucun retour pour l'instant"
              description={
                name
                  ? `Après ses leçons, les observations que le moniteur partage avec ${name} apparaîtront ici.`
                  : "Après vos leçons, les observations que votre moniteur·rice partage avec vous apparaîtront ici."
              }
            />
          </Card>
        ) : (
          <>
            <ObservationList observations={recent} audience="student" />
            {older.length > 0 && (
              <details className="group mt-3">
                <summary className="inline-flex min-h-(--button-height) cursor-pointer items-center rounded-lg px-2 text-sm font-semibold text-brand hover:bg-brand-soft">
                  <span className="group-open:hidden">
                    Voir {older.length > 1 ? `les ${older.length} retours plus anciens` : "le retour plus ancien"}
                  </span>
                  <span className="hidden group-open:inline">Masquer les retours plus anciens</span>
                </summary>
                <ObservationList observations={older} audience="student" className="mt-3" />
              </details>
            )}
          </>
        )}
      </section>
    </div>
  );
}

/** One mock exam as the student reads it: date, total out of 31, FAVORABLE / DÉFAVORABLE, E, report, grid. */
function MockExamReport({ exam }: { exam: MockExam }) {
  const verdict = verdictOf(exam.favorable);
  const titleId = `examen-blanc-${exam.id}`;
  return (
    <Card className="flex w-full flex-col p-5">
      <article aria-labelledby={titleId} className="flex flex-1 flex-col">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="eyebrow">
              Examen blanc n° {exam.number} · <time dateTime={exam.date}>{formatDate(exam.date)} à {formatTime(exam.date)}</time>
            </p>
            <h3 id={titleId} className="mt-1.5 text-2xl font-extrabold tracking-[-0.03em] text-ink tabular-nums">
              {formatTotal(exam.total, exam.max)}
            </h3>
            <p className="mt-0.5 text-sm text-ink-muted">
              Par {exam.instructor.firstName} {exam.instructor.lastName}
            </p>
          </div>
          <Badge tone={verdict.tone} icon={verdict.icon} className="tracking-wide uppercase">
            <span className="sr-only">Résultat : </span>
            {verdict.label}
          </Badge>
        </div>

        {exam.eliminatingError && (
          <p className="mt-3 flex items-start gap-2 rounded-xl bg-danger-soft px-3 py-2 text-sm font-semibold text-danger">
            <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
            Erreur éliminatoire (E) relevée : le résultat est défavorable quel que soit le total.
          </p>
        )}

        {exam.report && (
          <div className="mt-4 rounded-2xl bg-subtle/70 px-4 py-3">
            <h4 className="text-[0.625rem] font-bold tracking-[0.14em] text-ink-subtle uppercase">Bilan pédagogique</h4>
            <p className="mt-1 text-sm whitespace-pre-line text-ink">{exam.report}</p>
          </div>
        )}

        <details className="group mt-auto pt-4">
          <summary className="-mx-1 inline-flex min-h-(--button-height) cursor-pointer items-center rounded-lg px-1 text-sm font-semibold text-brand hover:bg-brand-soft">
            <span className="group-open:hidden">Voir la grille détaillée</span>
            <span className="hidden group-open:inline">Masquer la grille détaillée</span>
          </summary>
          <dl className="mt-1.5 divide-y divide-line rounded-xl border border-line">
            {MOCK_EXAM_GRID.map((c) => (
              <div key={c.id} className="flex items-baseline justify-between gap-3 px-3 py-2 text-sm">
                <dt className="text-ink-muted">
                  {c.number}. {c.label}
                </dt>
                <dd className="shrink-0 font-semibold text-ink tabular-nums">
                  {formatPoints(exam.scores[c.id])} / {c.max}
                </dd>
              </div>
            ))}
          </dl>
        </details>
      </article>
    </Card>
  );
}

export function FieldFollowUpSkeleton() {
  return (
    <div className="flex flex-col gap-8">
      <LoadingLabel>Chargement de vos examens blancs, schémas et retours…</LoadingLabel>
      <div>
        <Skeleton className="mb-3 h-7 w-56" />
        <Card className="p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-2">
              <Skeleton className="h-3 w-40" />
              <Skeleton className="h-8 w-44" />
              <Skeleton className="h-4 w-36" />
            </div>
            <Skeleton className="h-8 w-32 rounded-full" />
          </div>
          <Skeleton className="mt-4 h-20 w-full rounded-2xl" />
        </Card>
      </div>
      <div>
        <Skeleton className="mb-1 h-7 w-60" />
        <Skeleton className="mb-3 h-4 w-96 max-w-full" />
        <Card className="grid gap-4 p-4 sm:grid-cols-2 sm:p-5 lg:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="aspect-8/5 w-full rounded-xl" />
          ))}
        </Card>
      </div>
      <div>
        <Skeleton className="mb-1 h-7 w-64" />
        <Skeleton className="mb-3 h-4 w-80 max-w-full" />
        <Skeleton className="h-28 w-full rounded-2xl" />
      </div>
    </div>
  );
}
