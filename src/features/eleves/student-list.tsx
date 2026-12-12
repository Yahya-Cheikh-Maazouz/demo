import Link from "next/link";
import { SearchX } from "lucide-react";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { inputStyles } from "@/components/ui/field";
import { TrainingBadge } from "@/features/parcours/training-badge";
import { cn } from "@/lib/cn";
import { withInstructorLabel } from "@/lib/planning-motifs";
import { formatCurrency, formatDayMonthShortYear, formatHours, formatTime, maskNeph } from "@/lib/format";
import type { Instructor, StudentDirectoryRow } from "@/lib/types";
import { STUDENT_FILTERS, TRAINING_FILTERS, administrativeReasons, filterStudents, studentsHref, type StudentQuery } from "./student-filters";

const columns = "lg:grid-cols-[1.15fr_1.25fr_1.2fr_.8fr_1.65fr]";
const chip = (active: boolean) => cn(
  "inline-flex h-11 items-center gap-1.5 rounded-lg px-2 text-xs font-semibold lg:h-9",
  active ? "bg-brand text-on-brand" : "border border-line bg-surface text-ink-muted hover:bg-subtle",
);

type Props = { rows: StudentDirectoryRow[]; instructors: Instructor[]; query: StudentQuery; showFinances: boolean };

export function StudentList({ rows, instructors, query, showFinances }: Props) {
  const visible = filterStudents(rows, query);
  const perPage = 8;
  const lastPage = Math.max(1, Math.ceil(visible.length / perPage));
  const page = Math.min(query.page ?? 1, lastPage);
  const pageRows = visible.slice((page - 1) * perPage, page * perPage);
  const headings = ["Élève", "Parcours · heures", "Prochaine leçon", showFinances ? "Reste dû" : "Financeur", "Dossier"];

  return (
    <div className="min-w-0 space-y-3">
      <form key={studentsHref(query)} action="/gestion/eleves" role="search" className="flex flex-wrap items-center gap-2">
        {query.filter !== "tous" && <input type="hidden" name="filtre" value={query.filter} />}
        {query.training !== "toutes" && <input type="hidden" name="formation" value={query.training} />}
        <label className="w-full sm:w-64">
          <span className="sr-only">Rechercher un élève</span>
          <input className={inputStyles} type="search" name="q" defaultValue={query.q} placeholder="Nom, e-mail, NEPH ou téléphone" />
        </label>
        <label className="w-full sm:w-52">
          <span className="sr-only">Moniteur référent</span>
          <select name="moniteur" className={inputStyles} defaultValue={query.instructor}>
            <option value="">Tous les référents</option>
            <option value="non_affecte">Non affecté</option>
            {instructors.map((i) => <option key={i.id} value={i.id}>{i.firstName} {i.lastName}</option>)}
          </select>
        </label>
        <Button type="submit" variant="secondary">Appliquer</Button>
        <ButtonLink href="/gestion/eleves" variant="ghost">Réinitialiser</ButtonLink>
      </form>
      <nav aria-label="Statut des élèves" className="flex flex-wrap gap-1.5">
        {STUDENT_FILTERS.map(({ key, label }) => {
          const target = { ...query, filter: key, page: 1 };
          const active = query.filter === key;
          return (
            <Link key={key} href={studentsHref(target)} aria-current={active || undefined} className={chip(active)}>
              {label} <span className="tabular-nums">{filterStudents(rows, target).length}</span>
            </Link>
          );
        })}
      </nav>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <nav aria-label="Formation" className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-xs font-semibold text-ink-muted">Formation</span>
          {TRAINING_FILTERS.map(({ key, label, title }) => {
            const target = { ...query, training: key, page: 1 };
            const active = query.training === key;
            return (
              <Link key={key} href={studentsHref(target)} title={title} aria-current={active || undefined} className={chip(active)}>
                {label} <span className="tabular-nums">{filterStudents(rows, target).length}</span>
              </Link>
            );
          })}
        </nav>
        <p className="text-sm text-ink-muted">{visible.length} élève{visible.length > 1 ? "s" : ""}</p>
      </div>
      {visible.length === 0 ? (
        <Card><EmptyState icon={SearchX} title="Aucun élève trouvé" description="Modifiez la recherche ou réinitialisez les filtres." /></Card>
      ) : (
        <div className="lg:rounded-xl lg:border lg:border-line lg:bg-surface">
          <div aria-hidden className={cn("hidden gap-3 rounded-t-xl bg-subtle px-3 py-2 text-xs font-semibold text-ink-muted lg:grid", columns)}>
            {headings.map((heading) => <span key={heading}>{heading}</span>)}
          </div>
          <ul className="space-y-2 lg:space-y-0 lg:divide-y lg:divide-line">
            {pageRows.map((row) => {
              const reasons = [
                ...(row.blocked ? ["Réservation bloquée"] : []),
                ...(row.overdue ? ["Impayé"] : []),
                ...administrativeReasons(row),
              ];
              return (
                <li key={row.id}>
                  <Link href={`/gestion/eleves/${row.id}`} className={cn(
                    "grid min-w-0 gap-2 rounded-xl border border-line bg-surface p-3 text-sm text-ink hover:bg-subtle lg:items-center lg:gap-3 lg:rounded-none lg:border-0 lg:py-2",
                    columns,
                  )}>
                    <div className="min-w-0">
                      <p className="font-semibold">{row.lastName} {row.firstName}</p>
                      <p className="text-xs text-ink-subtle">
                        {[row.archived ? "Archivé" : row.readyForExam ? "Prêt à l’examen" : row.pipelineLabel, row.isNew && "Nouveau", row.isMinor && "Mineur"].filter(Boolean).join(" · ")}
                      </p>
                      {row.neph && <p className="text-xs text-ink-subtle">NEPH {maskNeph(row.neph)}</p>}
                    </div>
                    <div>
                      <TrainingBadge profile={row.training} phase={row.phase} />
                      <p className="text-xs tabular-nums">{formatHours(row.completedHours)} / {formatHours(row.balance.paidHours)} <span className="text-ink-muted">achetées</span></p>
                    </div>
                    <div className="text-xs">
                      <p className="font-semibold"><span className="lg:sr-only">Prochaine leçon · </span>
                        {row.nextLesson ? <time dateTime={row.nextLesson}>{formatDayMonthShortYear(row.nextLesson)} · {formatTime(row.nextLesson)}</time> : "Aucune leçon prévue"}
                      </p>
                      {row.nextLesson && (!row.nextInstructor || row.nextInstructor.id !== row.referent?.id) && (
                        <p className="first-letter:uppercase">{withInstructorLabel({ instructor: row.nextInstructor })}</p>
                      )}
                      <p className="text-ink-muted">Référent · {row.referent ? `${row.referent.firstName} ${row.referent.lastName}` : "Non affecté"}</p>
                    </div>
                    <div className="text-xs">
                      {row.amountDue !== null && <p className="font-semibold tabular-nums"><span className="lg:sr-only">Reste dû · </span>{formatCurrency(row.amountDue)}</p>}
                      {row.financer && <p className="text-ink-muted"><span className="lg:sr-only">Financeur · </span>{row.financer}</p>}
                    </div>
                    <p className="text-xs leading-snug">{reasons.length ? reasons.join(" · ") : <span className="text-success">Dossier à jour</span>}</p>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      )}
      {lastPage > 1 && (
        <nav aria-label="Pages des élèves" className="flex flex-wrap items-center justify-end gap-3 text-sm">
          {page > 1 && <ButtonLink variant="secondary" href={studentsHref({ ...query, page: page - 1 })}>Précédente</ButtonLink>}
          <span>Page {page} sur {lastPage}</span>
          {page < lastPage && <ButtonLink variant="secondary" href={studentsHref({ ...query, page: page + 1 })}>Suivante</ButtonLink>}
        </nav>
      )}
    </div>
  );
}
