// Tab 3 « Examens blancs » (M7): the official permis B grid out of 31 points with the live result
// (MockExamForm, shared with the tablet), and the archive of the chosen student's mock exams.

import { Suspense } from "react";
import { ClipboardCheck, ClipboardList, UserRound } from "lucide-react";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { LoadingLabel, Skeleton } from "@/components/ui/skeleton";
import { ReadOnlyNotice } from "@/features/abonnement/read-only-notice";
import { MockExamList } from "@/features/examens-blancs/mock-exam-list";
import { PASS_RULE } from "@/features/examens-blancs/meta";
import { getAssignedStudents, getStudentMockExams } from "@/lib/api/moniteur";
import { isReadOnly } from "@/lib/api/subscription-status";
import { MockExamPanel } from "./mock-exam-panel";
import { PanelHeading } from "./pieces";

const ARCHIVE_TITLE_ID = "examens-archives-titre";

/** Render inside <Suspense> after the "planning.voir" check. `studentId`: the ?eleve= of the URL. */
export async function ExamsTab({ studentId }: { studentId: string | null }) {
  const [{ students }, readOnly] = await Promise.all([getAssignedStudents(), isReadOnly()]);
  // Only what the select needs travels to the browser (never the phone nor the NEPH).
  const options = students.map((s) => ({ id: s.id, firstName: s.firstName, lastName: s.lastName, filiere: s.filiere }));
  const selected = studentId && options.some((s) => s.id === studentId) ? studentId : null;

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(20rem,24rem)] xl:items-start 2xl:grid-cols-[minmax(0,1fr)_minmax(22rem,28rem)]">
      <section aria-labelledby="examen-blanc-titre">
        <Card className="p-4 sm:p-5">
          <p className="eyebrow">Grille officielle du permis B</p>
          <h2 id="examen-blanc-titre" className="mt-1 text-xl font-extrabold tracking-[-0.02em] text-ink">
            Rédiger un bilan d&apos;examen blanc
          </h2>
          <p className="mt-1 text-sm text-ink-muted">{PASS_RULE} Le bilan publié rejoint le dossier de l&apos;élève et son espace.</p>
          <div className="mt-5">
            {options.length === 0 ? (
              <EmptyState
                icon={UserRound}
                title="Aucun élève actif"
                description="Vos élèves apparaissent ici dès que vous êtes leur moniteur référent ou que vous avez une leçon avec eux dans les 30 jours."
              />
            ) : readOnly ? (
              <ReadOnlyNotice>
                L&apos;espace de l&apos;auto-école est en lecture seule : aucun bilan ne peut être publié pour le moment. Les examens déjà
                archivés restent consultables.
              </ReadOnlyNotice>
            ) : (
              <MockExamPanel students={options} defaultStudentId={selected} />
            )}
          </div>
        </Card>
      </section>

      <section aria-labelledby={ARCHIVE_TITLE_ID} className="xl:sticky xl:top-24">
        {selected ? (
          <Suspense key={selected} fallback={<ArchiveSkeleton />}>
            <MockExamArchive studentId={selected} />
          </Suspense>
        ) : (
          <Card>
            <h2 id={ARCHIVE_TITLE_ID} className="sr-only">
              Examens blancs archivés
            </h2>
            <EmptyState
              icon={ClipboardList}
              title="Examens blancs archivés"
              description="Choisissez un élève dans le formulaire : ses examens blancs déjà publiés s'affichent ici."
            />
          </Card>
        )}
      </section>
    </div>
  );
}

/** « Examens blancs archivés pour Léa (1) ». */
async function MockExamArchive({ studentId }: { studentId: string }) {
  const archive = await getStudentMockExams(studentId);
  if (!archive) {
    return (
      <Card>
        <h2 id={ARCHIVE_TITLE_ID} className="sr-only">
          Examens blancs archivés
        </h2>
        <EmptyState icon={UserRound} title="Élève introuvable" description="Cet élève ne fait plus partie de vos élèves actifs." />
      </Card>
    );
  }
  const { student, exams } = archive;
  return (
    <Card className="p-4 sm:p-5">
      <PanelHeading as="h2" id={ARCHIVE_TITLE_ID}>
        Examens blancs archivés pour {student.firstName} ({exams.length})
      </PanelHeading>
      {exams.length === 0 ? (
        <p className="mt-3 flex items-start gap-2 text-sm text-ink-muted">
          <ClipboardCheck className="mt-0.5 size-4 shrink-0 text-ink-subtle" aria-hidden />
          Aucun examen blanc publié pour {student.firstName} {student.lastName} pour l&apos;instant.
        </p>
      ) : (
        <MockExamList exams={exams} className="mt-3" />
      )}
    </Card>
  );
}

function ArchiveSkeleton() {
  return (
    <Card className="p-4 sm:p-5">
      <LoadingLabel>Chargement des examens blancs…</LoadingLabel>
      <Skeleton className="h-3 w-56" />
      <div className="mt-3 space-y-3">
        {[0, 1].map((i) => (
          <Skeleton key={i} className="h-32 rounded-2xl" />
        ))}
      </div>
    </Card>
  );
}

export function ExamsTabSkeleton() {
  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(20rem,24rem)] xl:items-start 2xl:grid-cols-[minmax(0,1fr)_minmax(22rem,28rem)]">
      <Card className="p-4 sm:p-5">
        <LoadingLabel>Chargement de la grille d&apos;examen blanc…</LoadingLabel>
        <Skeleton className="h-3 w-40" />
        <Skeleton className="mt-2 h-7 w-72 max-w-full" />
        <Skeleton className="mt-2 h-4 w-96 max-w-full" />
        <Skeleton className="mt-5 h-12 w-full rounded-xl" />
        <div className="mt-5 space-y-2">
          {[0, 1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-[4.25rem] rounded-2xl" />
          ))}
        </div>
        <Skeleton className="mt-5 h-24 w-full rounded-2xl" />
        <Skeleton className="mt-5 h-36 w-full rounded-xl" />
      </Card>
      <ArchiveSkeleton />
    </div>
  );
}
