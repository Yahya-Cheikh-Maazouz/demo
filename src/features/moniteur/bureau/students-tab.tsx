// Tab 2 « Mes élèves » (M2, M6): the instructor's ACTIVE students (referent, or a lesson with them
// within 30 days), searched by name or filière; a row per student with the main alert, the hours
// réalisées / évaluées and the balance as a word; the chosen student opens their pedagogical file.

import Form from "next/form";
import Link from "next/link";
import { Suspense } from "react";
import { Search, SearchX, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { inputStyles } from "@/components/ui/field";
import { LoadingLabel, Skeleton } from "@/components/ui/skeleton";
import { getAssignedStudents } from "@/lib/api/moniteur";
import { cn } from "@/lib/cn";
import { formatTime, formatWeekdayShort, formatDayOfMonth, formatMonthShort } from "@/lib/format";
import type { AssignedStudent } from "@/lib/types";
import { hoursRatio, plural } from "./meta";
import { AlertLine, BalanceWord, FiliereBadge } from "./pieces";
import { BUREAU_STUDENTS_PATH, studentAnchor, studentsHref, type StudentsQuery } from "./params";
import { StudentDetailPanel, StudentDetailSkeleton } from "./student-detail";

/** Side by side, the shorter column follows the scroll down to its last line: no empty column beside the longer one. */
const FOLLOWS = "xl:sticky xl:bottom-3 xl:min-h-[calc(100dvh-5rem)] xl:self-end";

/** « jeu. 26 nov., 14:00 ». */
const shortWhen = (iso: string) => `${formatWeekdayShort(iso)} ${formatDayOfMonth(iso)} ${formatMonthShort(iso)}, ${formatTime(iso)}`;

/** Two lines per student: the list stays about as tall as the file beside it. */
function StudentRow({ student, query, selected }: { student: AssignedStudent; query: StudentsQuery; selected: boolean }) {
  return (
    <li id={studentAnchor(student.id)} className="scroll-mt-28">
      <Link
        href={studentsHref({ q: query.q, studentId: student.id })}
        scroll={false}
        aria-current={selected ? "true" : undefined}
        className={cn("block rounded-lg px-2.5 py-1.5 transition-colors xl:py-1", selected ? "bg-brand-soft ring-2 ring-brand/40 ring-inset" : "hover:bg-subtle")}
      >
        <span className="flex items-center gap-2">
          <span className="min-w-0 truncate text-sm font-bold text-ink">
            {student.firstName} {student.lastName}
          </span>
          <FiliereBadge filiere={student.filiere} className="shrink-0 px-1.5 py-0 text-[11px] leading-4" />
          <BalanceWord balance={student.balance} className="ml-auto shrink-0 gap-1.5 text-xs" />
          <span className="shrink-0 sm:w-19 text-right text-xs font-bold text-ink tabular-nums">
            <span className="sr-only">Heures réalisées / évaluées : </span>
            {hoursRatio(student.hours)}
          </span>
        </span>
        <span className="mt-0.5 flex items-center justify-between gap-3 text-xs">
          {student.alert ? <AlertLine alert={student.alert} /> : <span className="min-w-0 truncate text-ink-subtle">{student.licence}</span>}
          <span className="shrink-0 text-ink-subtle tabular-nums">
            <span className="sr-only">Prochaine leçon : </span>
            {student.nextLesson ? shortWhen(student.nextLesson.start) : "Aucune leçon à venir"}
          </span>
        </span>
      </Link>
    </li>
  );
}

/** The search (a GET form: works without JavaScript, the result can be shared or reloaded). */
function StudentSearch({ q }: { q: string }) {
  return (
    <Form action={BUREAU_STUDENTS_PATH} replace scroll={false} role="search" aria-label="Rechercher un élève">
      <label htmlFor="recherche-eleve" className="sr-only">
        Rechercher un élève suivi
      </label>
      <div className="flex gap-2">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4.5 -translate-y-1/2 text-ink-subtle" aria-hidden />
          <input
            id="recherche-eleve"
            type="search"
            name="q"
            defaultValue={q}
            maxLength={80}
            autoComplete="off"
            placeholder="Nom, prénom ou filière (AAC, B78…)"
            className={cn(inputStyles, "pl-10")}
          />
        </div>
        <Button type="submit" variant="secondary" aria-label="Rechercher">
          <Search className="size-4 sm:hidden" aria-hidden />
          <span className="hidden sm:inline">Rechercher</span>
        </Button>
      </div>
    </Form>
  );
}

/** The list and the file of the chosen student. Render inside <Suspense> after the "planning.voir" check. */
export async function StudentsTab({ query }: { query: StudentsQuery }) {
  const { students } = await getAssignedStudents(query.q);
  const explicit = query.studentId !== null;
  const selectedId = query.studentId ?? students[0]?.id ?? null;
  const count = query.q
    ? `${plural(students.length, "élève trouvé", "élèves trouvés")} pour « ${query.q} »`
    : plural(students.length, "élève actif", "élèves actifs");

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(20rem,26rem)_minmax(0,1fr)] xl:items-start">
      <section aria-labelledby="eleves-titre" className={cn(FOLLOWS, explicit && "hidden xl:block")}>
        <Card className="p-4 sm:p-5">
          <h2 id="eleves-titre" className="text-xl font-extrabold tracking-[-0.02em] text-ink">
            Mes élèves affectés
          </h2>
          <p className="mt-1 text-sm text-ink-muted">
            Vos élèves actifs : vous êtes leur moniteur référent, ou vous avez une leçon avec eux dans les 30 jours.
          </p>
          <div className="mt-3">
            <StudentSearch q={query.q} />
          </div>
          <p role="status" className="mt-2 text-sm font-semibold text-ink-muted">
            {count} <span className="text-xs font-normal">· heures réalisées / évaluées, prochaine leçon</span>
          </p>

          {students.length === 0 ? (
            query.q ? (
              <EmptyState
                icon={SearchX}
                title="Aucun élève ne correspond"
                description="Vérifiez l'orthographe, ou cherchez par filière (B, B78, AAC, CS)."
                action={
                  <Link href={studentsHref({})} className="az-btn text-brand hover:bg-brand-soft">
                    Effacer la recherche
                  </Link>
                }
              />
            ) : (
              <EmptyState
                icon={Users}
                title="Aucun élève actif"
                description="Vos élèves apparaissent ici dès que vous êtes leur moniteur référent ou que vous avez une leçon avec eux dans les 30 jours."
              />
            )
          ) : (
            <ul className="-mx-1.5 mt-1.5 divide-y divide-line">
              {students.map((student) => (
                <StudentRow key={student.id} student={student} query={query} selected={student.id === selectedId} />
              ))}
            </ul>
          )}
        </Card>
      </section>

      {selectedId ? (
        <div className={cn(FOLLOWS, !explicit && "hidden xl:block")}>
          <Suspense key={selectedId} fallback={<StudentDetailSkeleton />}>
            <StudentDetailPanel
              studentId={selectedId}
              focus={explicit}
              backHref={studentsHref({ q: query.q }, studentAnchor(selectedId))}
            />
          </Suspense>
        </div>
      ) : (
        <Card className="hidden xl:block">
          <EmptyState icon={Users} title="Aucun élève à afficher" description="Le dossier pédagogique de l'élève choisi s'affiche ici." />
        </Card>
      )}
    </div>
  );
}

export function StudentsTabSkeleton() {
  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(20rem,26rem)_minmax(0,1fr)] xl:items-start">
      <Card className="p-4 sm:p-5">
        <LoadingLabel>Chargement de vos élèves…</LoadingLabel>
        <Skeleton className="h-7 w-52" />
        <Skeleton className="mt-2 h-4 w-full" />
        <Skeleton className="mt-3 h-12 w-full rounded-xl" />
        <Skeleton className="mt-3 h-4 w-28" />
        <div className="mt-3 space-y-2">
          {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
            <Skeleton key={i} className="h-11 rounded-lg" />
          ))}
        </div>
      </Card>
      <div className="hidden xl:block">
        <StudentDetailSkeleton />
      </div>
    </div>
  );
}
