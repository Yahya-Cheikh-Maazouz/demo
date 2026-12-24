// Archive of a student's mock exams (« Examens blancs archivés »): date, total out of 31, the verdict
// in words, the eliminating error, the report and the grid in detail. Server-safe (no hooks): the
// Bureau (tabs 2 and 3), the tablet and the staff file can all render it.

import { TriangleAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/cn";
import { formatDate } from "@/lib/format";
import type { MockExam } from "@/lib/types";
import { MOCK_EXAM_GRID, formatPoints, formatTotal, verdictOf } from "./meta";

const SOURCE_WORDS: Record<MockExam["source"], string> = { tablette: "sur la tablette", bureau: "au bureau" };

type MockExamListProps = {
  /** Newest first, as the API returns them. */
  exams: MockExam[];
  /** Level of each exam's title, so the page keeps a sequential outline. */
  headingLevel?: "h3" | "h4";
  /** Collapses the report to 3 lines (cards); the full text stays readable by screen readers. */
  compact?: boolean;
  className?: string;
};

/** One card per exam. Render an empty state yourself when `exams` is empty. */
export function MockExamList({ exams, headingLevel: Heading = "h3", compact = false, className }: MockExamListProps) {
  return (
    <ul className={cn("space-y-3", className)}>
      {exams.map((exam) => {
        const verdict = verdictOf(exam.favorable);
        const titleId = `examen-blanc-${exam.id}`;
        return (
          <li key={exam.id}>
            <article aria-labelledby={titleId} className="rounded-2xl border border-line bg-surface p-3.5 sm:p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <Heading id={titleId} className="text-sm font-bold text-ink">
                  {formatDate(exam.date)} · <span className="tabular-nums">{formatTotal(exam.total, exam.max)}</span>
                </Heading>
                <Badge tone={verdict.tone} icon={verdict.icon}>
                  {verdict.label}
                </Badge>
              </div>
              {exam.eliminatingError && (
                <p className="mt-1.5 inline-flex items-center gap-1.5 text-xs font-semibold text-danger">
                  <TriangleAlert className="size-3.5" aria-hidden />
                  Erreur éliminatoire (E) relevée
                </p>
              )}
              <p className="mt-0.5 text-xs text-ink-subtle">
                Rédigé par {exam.instructor.firstName} {exam.instructor.lastName} {SOURCE_WORDS[exam.source]}
              </p>
              {exam.report && <p className={cn("mt-2 text-sm whitespace-pre-line text-ink-muted", compact && "line-clamp-3")}>{exam.report}</p>}
              <details className="group mt-2">
                <summary className="-mx-1 inline-flex min-h-(--button-height) cursor-pointer items-center rounded-lg px-1 text-sm font-semibold text-brand hover:bg-brand-soft">
                  <span className="group-open:hidden">Voir le détail de la grille</span>
                  <span className="hidden group-open:inline">Masquer le détail de la grille</span>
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
          </li>
        );
      })}
    </ul>
  );
}
