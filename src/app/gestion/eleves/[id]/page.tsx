import { Disclosure } from "@/components/ui/disclosure";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Banknote, CalendarDays, CalendarPlus, ChevronLeft, FileCheck, ReceiptText, WalletCards } from "lucide-react";
import { AccessDenied } from "@/components/gestion/access-denied";
import { ButtonLink } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { LoadingLabel, Skeleton } from "@/components/ui/skeleton";
import { DocumentReview } from "@/features/eleves/document-review";
import { GeneralInfo } from "@/features/eleves/general-info";
import { StudentLessons, StudentPayments, StudentStats } from "@/features/eleves/student-activity";
import { TheoryHistoryCard, TheoryHistoryCardSkeleton } from "@/features/cours-code/theory-history";
import { StudentEvaluationCard, StudentEvaluationCardSkeleton } from "@/features/evaluation/staff/student-evaluation-card";
import { FieldRecordCard, FieldRecordCardSkeleton } from "@/features/moniteur/staff/field-record-card";
import { StudentContractCard, StudentContractCardSkeleton } from "@/features/contrats/student/contract-card";
import { EnrolledBanner, StudentContractActions } from "@/features/contrats/student/contract-entry";
import { StaffTraining } from "@/features/parcours/staff-training";
import { GuardianDecisionsCard, GuardianDecisionsSkeleton } from "@/features/parent/guardian-decisions";
import { BookingControlPanel } from "@/features/reglages/booking-unblock";
import { BalanceSummary } from "@/features/solde/balance-summary";
import { getAccompagnateurRelationships, getStaffUser, getStudentFile, getStudentTraining } from "@/lib/api/gestion";
import { isReadOnly } from "@/lib/api/subscription-status";
import { formatDate } from "@/lib/format";
import { can } from "@/lib/permissions";

export const metadata: Metadata = { title: "Fiche élève" };

const ID = /^[\w-]{1,64}$/;

type Props = PageProps<"/gestion/eleves/[id]">;

async function StudentFileContent({ params, searchParams }: Pick<Props, "params" | "searchParams">) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const user = await getStaffUser();
  if (!can(user, "eleves.voir")) return <AccessDenied what="aux dossiers élèves" />;
  if (!ID.test(id)) notFound();
  const canManage = can(user, "eleves.gerer");
  const [file, training, relationships, readOnly] = await Promise.all([
    getStudentFile(id),
    getStudentTraining(id),
    canManage ? getAccompagnateurRelationships() : Promise.resolve([]),
    isReadOnly(),
  ]);
  if (!file) notFound();

  const { profile } = file;
  const toReview = file.documents.filter((d) => d.status === "en_verification").length;
  // Training contract (C2): the header button by state, the post-enrolment banner, the card.
  const canManageContracts = can(user, "contrats.gerer");
  const canCreateContract = canManageContracts && !profile.archived && !readOnly;
  const justEnrolled = query.inscrit === "1" && file.contract.state === "a_creer";

  return (
    <>
      <PageHeader
        title={`${profile.firstName} ${profile.lastName}`}
        description={`Inscrit·e le ${formatDate(profile.enrolledAt)} · ${profile.office} · ${profile.licence}`}
        actions={
          <>
            {/* Right after the enrolment the banner below carries « Créer le contrat ». */}
            <StudentContractActions studentId={profile.id} summary={file.contract} canManage={canManageContracts} canCreate={canCreateContract && !justEnrolled} />
            {can(user, "planning.voir") && (
              <ButtonLink href="/gestion/planning" variant="secondary" icon={<CalendarDays className="size-4" aria-hidden />}>
                Planning
              </ButtonLink>
            )}
            {/* Opens « Nouveau RDV » on the planning with this student prefilled (A05). */}
            {can(user, "planning.gerer") && !profile.archived && (
              <ButtonLink
                href={`/gestion/planning?vue=semaine&nouveau=1&eleve=${encodeURIComponent(profile.id)}`}
                variant="secondary"
                icon={<CalendarPlus className="size-4" aria-hidden />}
              >
                Réserver un RDV
              </ButtonLink>
            )}
            {can(user, "caisse.encaisser") && !profile.archived && (
              <ButtonLink href={`/gestion/caisse?eleve=${profile.id}`} icon={<Banknote className="size-4" aria-hidden />}>
                Encaisser
              </ButtonLink>
            )}
          </>
        }
      />

      {justEnrolled && canManageContracts && <EnrolledBanner studentId={profile.id} firstName={profile.firstName} canCreate={canCreateContract} />}

      <div className="grid gap-6 xl:grid-cols-3">
        <div className="min-w-0 space-y-6 xl:col-span-2">
          <StudentStats stats={file.stats} now={file.now} />

          {/* Starting evaluation: status, rubric grid, answers, « Valider et signer », reset, quote. */}
          <Suspense fallback={<StudentEvaluationCardSkeleton />}>
            <StudentEvaluationCard studentId={profile.id} />
          </Suspense>

          {/* Training contract: to create, draft (completeness), to sign, or signed and sealed. */}
          {canManageContracts && (
            <Suspense fallback={<StudentContractCardSkeleton />}>
              <StudentContractCard studentId={profile.id} summary={file.contract} archived={profile.archived} />
            </Suspense>
          )}

          {/* Training profile (B / AAC / CS): code, minimum hours, AFFI, accompagnateurs. */}
          {training && (
            <Disclosure title="Parcours de formation">
              <StaffTraining
                studentId={profile.id}
                firstName={profile.firstName}
                track={training.track}
                readiness={training.readiness}
                canManage={canManage && !profile.archived}
                relationships={relationships}
              />
            </Disclosure>
          )}

          {/* « Suivi terrain » (M14): REMC sub-grid, schemas, observations, mock exams, signed closings. */}
          <Disclosure title="Suivi terrain">
            <Suspense fallback={<FieldRecordCardSkeleton />}>
              <FieldRecordCard studentId={profile.id} />
            </Suspense>
          </Disclosure>

          {/* Code sessions in the classroom: official themes followed, missed or not covered yet. */}
          <Disclosure title="Formation théorique">
            <Suspense fallback={<TheoryHistoryCardSkeleton />}>
              <TheoryHistoryCard studentId={profile.id} />
            </Suspense>
          </Disclosure>

          {/* Minor: the legal guardian's authorisations, given in the parent space. */}
          {profile.isMinor && (
            <Suspense fallback={<GuardianDecisionsSkeleton />}>
              <GuardianDecisionsCard studentId={profile.id} />
            </Suspense>
          )}

          <Card>
            <CardHeader
              title="Solde d'heures"
              description={`${file.balance.packageName} · calculé à partir des paiements et des leçons`}
              icon={<WalletCards className="size-5" aria-hidden />}
            />
            <CardBody>
              <BalanceSummary balance={file.balance} />
              {/* « Contrôle selon les paiements » (C13): open or blocked, and the gérant's manual unblock. */}
              <div className="mt-4">
                <BookingControlPanel
                  studentId={profile.id}
                  firstName={profile.firstName}
                  control={file.bookingControl}
                  canManage={can(user, "regles.gerer") && !profile.archived}
                />
              </div>
            </CardBody>
          </Card>

          <Card>
            <CardHeader
              title="Pièces du dossier"
              description={toReview > 0 ? `${toReview} ${toReview > 1 ? "pièces à vérifier" : "pièce à vérifier"}` : "Aucune pièce à vérifier"}
              icon={<FileCheck className="size-5" aria-hidden />}
            />
            <CardBody>
              <DocumentReview studentId={profile.id} documents={file.documents} canValidate={can(user, "documents.valider")} />
            </CardBody>
          </Card>

          <Disclosure title="Leçons">
            <Card>
              <CardHeader title="Leçons" description="À venir, puis les plus récentes" icon={<CalendarDays className="size-5" aria-hidden />} />
              <CardBody>
                <StudentLessons upcoming={file.upcoming} history={file.history} />
              </CardBody>
            </Card>
          </Disclosure>

          <Disclosure title="Paiements">
            <Card>
              <CardHeader title="Paiements" icon={<ReceiptText className="size-5" aria-hidden />} />
              <CardBody>
                <StudentPayments payments={file.payments} />
              </CardBody>
            </Card>
          </Disclosure>
        </div>

        <aside aria-label="Informations générales" className="min-w-0 xl:sticky xl:top-8 xl:self-start">
          <GeneralInfo profile={profile} now={file.now} canManage={canManage} track={training?.track} />
        </aside>
      </div>
    </>
  );
}

function StudentFileSkeleton() {
  return (
    <div>
      <LoadingLabel>Chargement de la fiche…</LoadingLabel>
      <Skeleton className="mb-2 h-9 w-72" />
      <Skeleton className="mb-8 h-5 w-96 max-w-full" />
      <div className="grid gap-6 xl:grid-cols-3">
        <div className="space-y-6 xl:col-span-2">
          <div className="grid gap-3 sm:grid-cols-3">
            <Skeleton className="h-20 rounded-2xl" />
            <Skeleton className="h-20 rounded-2xl" />
            <Skeleton className="h-20 rounded-2xl" />
          </div>
          <Skeleton className="h-80 rounded-2xl" />
          <Skeleton className="h-96 rounded-2xl" />
        </div>
        <Skeleton className="h-[48rem] rounded-2xl" />
      </div>
    </div>
  );
}

export default function GestionStudentFilePage({ params, searchParams }: Props) {
  return (
    <>
      <Link
        href="/gestion/eleves"
        className="-ml-2 mb-3 inline-flex h-11 items-center gap-1 rounded-xl px-2 text-sm font-semibold text-ink-muted hover:bg-subtle hover:text-ink"
      >
        <ChevronLeft className="size-4" aria-hidden />
        Élèves
      </Link>
      <Suspense fallback={<StudentFileSkeleton />}>
        <StudentFileContent params={params} searchParams={searchParams} />
      </Suspense>
    </>
  );
}
