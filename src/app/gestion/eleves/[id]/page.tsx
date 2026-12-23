import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Banknote, CalendarDays, ExternalLink, FileCheck, ReceiptText } from "lucide-react";
import Link from "next/link";
import { AccessDenied } from "@/components/gestion/access-denied";
import { ButtonLink } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { LoadingLabel, Skeleton } from "@/components/ui/skeleton";
import { DocumentReview } from "@/features/eleves/document-review";
import { GeneralInfo } from "@/features/eleves/general-info";
import { BackToList } from "@/features/eleves/list-controls";
import { PrefectureSteps, StudentRecap, TeamMemo } from "@/features/eleves/student-activity";
import { StudentBillingDocuments, StudentInstallments, StudentLessons, StudentPayments } from "@/features/eleves/student-file-blocks";
import { licenceName, STUDENT_TABS, StudentFileHeader, StudentFileTabs, type StudentTab } from "@/features/eleves/student-file-header";
import { buildStudentHistory, HISTORY_FILTERS } from "@/features/eleves/student-history";
import { StudentLivretOverview } from "@/features/eleves/student-livret-overview";
import { NewReminderButton, StudentTimeline } from "@/features/eleves/student-timeline";
import { TheoryHistoryCard, TheoryHistoryCardSkeleton } from "@/features/cours-code/theory-history";
import { EvaluationRuleCard, StudentEvaluationCard, StudentEvaluationCardSkeleton } from "@/features/evaluation/staff/student-evaluation-card";
import { FieldRecordCard, FieldRecordCardSkeleton } from "@/features/moniteur/staff/field-record-card";
import { StudentContractCard, StudentContractCardSkeleton } from "@/features/contrats/student/contract-card";
import { EnrolledBanner } from "@/features/contrats/student/contract-entry";
import { StaffTraining } from "@/features/parcours/staff-training";
import { GuardianDecisionsCard, GuardianDecisionsSkeleton } from "@/features/parent/guardian-decisions";
import { BookingControlPanel } from "@/features/reglages/booking-unblock";
import { BalanceSummary } from "@/features/solde/balance-summary";
import { getAccompagnateurRelationships, getStaffUser, getStudentBillingDocuments, getStudentFieldRecord, getStudentFile, getStudentTraining } from "@/lib/api/gestion";
import { getStudentDossier } from "@/lib/api/dossier";
import { getStudentEvaluation } from "@/lib/api/evaluation";
import { getLessonSheets } from "@/lib/api/lecons";
import { getStudentRelances } from "@/lib/api/relances";
import { isReadOnly } from "@/lib/api/subscription-status";
import { formatCurrency } from "@/lib/format";
import { can } from "@/lib/permissions";
import type { BillingDocument, Payment } from "@/lib/types";

export const metadata: Metadata = { title: "Fiche élève" };

const ID = /^[\w-]{1,64}$/;
type Props = PageProps<"/gestion/eleves/[id]">;

function StudentFinanceSnapshot({ documents, payments, now }: { documents: BillingDocument[]; payments: Payment[]; now: string }) {
  const invoices = documents.filter((document) => document.kind === "facture" && document.status !== "annulee");
  const creditNotes = documents.filter((document) => document.kind === "avoir");
  const billed = Math.max(0, invoices.reduce((sum, document) => sum + document.totals.totalTtc, 0) - creditNotes.reduce((sum, document) => sum + document.totals.totalTtc, 0)) / 100;
  const received = payments.reduce((sum, payment) => sum + payment.amount, 0);
  const unpaid = invoices.filter((document) => document.status === "a_payer");
  const leftOf = (list: BillingDocument[]) => list.reduce((sum, document) => sum + (document.left ?? 0), 0) / 100;
  const remaining = leftOf(unpaid);
  const overdue = leftOf(unpaid.filter((document) => document.dueAt && Date.parse(document.dueAt) < Date.parse(now)));
  const items = [
    { label: "Total facturé TTC", value: billed, tone: "text-ink" },
    { label: "Encaissé", value: received, tone: "text-success" },
    { label: "Reste à payer", value: remaining, tone: "text-brand" },
    { label: "En retard", value: overdue, tone: overdue ? "text-danger" : "text-ink" },
  ];
  return <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line sm:grid-cols-4">
    {items.map((item) => <div key={item.label} className="min-w-0 bg-surface px-2.5 py-2"><dt className="truncate text-[10px] text-ink-subtle">{item.label}</dt><dd className={`truncate text-sm font-bold tabular-nums ${item.tone}`}>{formatCurrency(item.value)}</dd></div>)}
  </dl>;
}

async function StudentFileContent({ params, searchParams }: Pick<Props, "params" | "searchParams">) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const user = await getStaffUser();
  if (!can(user, "eleves.voir")) return <AccessDenied what="aux dossiers élèves" />;
  if (!ID.test(id)) notFound();
  const canManage = can(user, "eleves.gerer");
  const requestedTab = typeof query.onglet === "string" ? query.onglet : "bilan";
  const activeTab: StudentTab = STUDENT_TABS.some((tab) => tab.key === requestedTab) ? requestedTab as StudentTab : "bilan";
  const [file, training, relationships, readOnly, billingDocuments, fieldRecord, evaluation, dossier, sheets, relances] = await Promise.all([
    getStudentFile(id),
    getStudentTraining(id),
    canManage ? getAccompagnateurRelationships() : Promise.resolve([]),
    isReadOnly(),
    can(user, "finances.voir") ? getStudentBillingDocuments(id) : Promise.resolve([]),
    activeTab === "livret" ? getStudentFieldRecord(id) : Promise.resolve(null),
    activeTab === "livret" || activeTab === "dossier" ? getStudentEvaluation(id) : Promise.resolve(null),
    getStudentDossier(id),
    getLessonSheets(id),
    getStudentRelances(id),
  ]);
  if (!file || !dossier) notFound();

  const { profile } = file;
  const toReview = file.documents.filter((d) => d.status === "en_verification").length;
  // Keep the contract prompt after enrollment, then expose all five reference sections.
  const canManageContracts = can(user, "contrats.gerer");
  const canCreateContract = canManageContracts && !profile.archived && !readOnly;
  const justEnrolled = query.inscrit === "1" && file.contract.state === "a_creer";
  const invoicesHref = `/gestion/administratif/devis-factures?q=${encodeURIComponent(`${profile.firstName} ${profile.lastName}`)}`;
  const financeRequested = typeof query.finance === "string" ? query.finance : "documents";
  const financeView = financeRequested === "reglements" || financeRequested === "echeancier" ? financeRequested : "documents";
  const canPlan = can(user, "planning.gerer");
  const canInvoice = can(user, "administratif.gerer");
  const canSeeFinances = can(user, "finances.voir");

  const canEdit = canManage && !profile.archived && !readOnly;
  const name = `${profile.firstName} ${profile.lastName}`;
  const events = buildStudentHistory(file, billingDocuments, relances.replies, { finances: canSeeFinances, invoices: canInvoice });
  const late = billingDocuments.some((d) => Boolean(d.kind === "facture" && d.status === "a_payer" && d.dueAt && Date.parse(d.dueAt) < Date.parse(file.now)));
  const initialFilter = HISTORY_FILTERS.find((f) => f.key === query.filtre)?.key ?? "tous";

  return (
    <div className="grid items-start gap-[18px] xl:grid-cols-[minmax(0,1fr)_291px]">
      <div className="min-w-0">
      <div className="z-30 bg-surface xl:sticky xl:top-[var(--staff-bar-height)]">
        <StudentFileHeader profile={profile} stage={dossier.stage} rights={{ edit: canEdit, plan: canPlan && !profile.archived, invoice: canInvoice && !profile.archived && !readOnly }} />
        <StudentFileTabs
          studentId={profile.id} active={activeTab} late={late}
          counts={{ livret: sheets.length, dossier: file.documents.filter((d) => d.status !== "valide").length, historique: events.length }}
          summary={activeTab === "livret" ? `${name} · ${licenceName(profile)} · ${dossier.nephMasked ? `NEPH ${dossier.nephMasked}` : "NEPH à renseigner"}` : null}
        />
      </div>

      {justEnrolled && canManageContracts && <EnrolledBanner studentId={profile.id} firstName={profile.firstName} canCreate={canCreateContract} />}

        <div className="space-y-2.5 pt-3">
          {activeTab === "bilan" && <>
            <StudentRecap file={file} />
            <TeamMemo studentId={profile.id} notes={file.internalNotes} canManage={canEdit} />
            <PrefectureSteps dossier={dossier} />
          </>}

          {activeTab === "livret" && <>
            <StudentLivretOverview
              student={profile}
              track={training?.track ?? null}
              readiness={training?.readiness ?? null}
              record={fieldRecord}
              evaluation={evaluation}
              upcoming={file.upcoming}
              history={file.history}
              now={file.now}
              canPlan={canPlan}
              canSetDates={canManage && !profile.archived && !readOnly}
            />
            {training && profile.training !== "B" && <StaffTraining studentId={profile.id} firstName={profile.firstName} track={training.track} readiness={training.readiness} canManage={canManage && !profile.archived} relationships={relationships} compactLivret />}
            <div className="grid items-start gap-2.5 2xl:grid-cols-2">
              <Suspense fallback={<FieldRecordCardSkeleton />}><FieldRecordCard studentId={profile.id} record={fieldRecord} /></Suspense>
              <Suspense fallback={<StudentEvaluationCardSkeleton />}><StudentEvaluationCard studentId={profile.id} evaluation={evaluation} /></Suspense>
              <Suspense fallback={<TheoryHistoryCardSkeleton />}><TheoryHistoryCard studentId={profile.id} compact /></Suspense>
              <Card><CardHeader compact title="Leçons et bilans pédagogiques" description="Séances récentes et comptes-rendus enregistrés" icon={<CalendarDays className="size-4" aria-hidden />} /><CardBody compact><StudentLessons upcoming={file.upcoming} history={file.history} compact /></CardBody></Card>
            </div>
          </>}

          {activeTab === "finances" && <>
            <Card className="overflow-hidden rounded-2xl">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-subtle/35 px-3 py-2">
                <div><h2 className="text-sm font-bold text-ink">Situation financière</h2><p className="text-[10px] text-ink-muted">{file.balance.packageName} · suivi des règlements et documents</p></div>
                <div className="flex flex-wrap gap-1.5">
                  {can(user, "caisse.encaisser") && !profile.archived && <ButtonLink href={`/gestion/caisse?eleve=${encodeURIComponent(profile.id)}`} variant="secondary" size="sm" className="h-8 px-2.5 text-xs" icon={<Banknote className="size-3.5" aria-hidden />}>Encaisser</ButtonLink>}
                  {canInvoice && !profile.archived && !readOnly && <ButtonLink href={`/gestion/administratif/devis-factures/nouveau?type=facture&eleve=${encodeURIComponent(profile.id)}`} variant="primary" size="sm" className="h-8 px-2.5 text-xs" icon={<ReceiptText className="size-3.5" aria-hidden />}>Nouvelle facture</ButtonLink>}
                </div>
              </div>
              <CardBody compact className="space-y-2">
                <StudentFinanceSnapshot documents={billingDocuments} payments={file.payments} now={file.now} />
                <nav aria-label="Détail des finances" className="flex gap-1 border-b border-line">
                  {([
                    ["documents", "Documents"], ["reglements", "Règlements"], ["echeancier", "Échéancier"],
                  ] as const).map(([key, label]) => <Link key={key} href={`/gestion/eleves/${profile.id}?onglet=finances&finance=${key}`} aria-current={financeView === key ? "page" : undefined} className={`inline-flex h-8 items-center border-b-2 px-2.5 text-xs font-semibold ${financeView === key ? "border-brand text-brand" : "border-transparent text-ink-muted hover:text-ink"}`}>{label}</Link>)}
                </nav>
                {financeView === "documents" && <div className="space-y-2"><StudentBillingDocuments documents={billingDocuments} /><ButtonLink href={invoicesHref} variant="secondary" size="sm" className="h-8 px-2.5 text-xs" icon={<ExternalLink className="size-3.5" aria-hidden />}>Tous les documents</ButtonLink></div>}
                {financeView === "reglements" && <><StudentPayments payments={file.payments} /><div className="border-t border-line pt-2"><BalanceSummary balance={file.balance} /></div></>}
                {financeView === "echeancier" && <><StudentInstallments installments={file.installments} now={file.now} /><div className="border-t border-line pt-2"><BookingControlPanel studentId={profile.id} firstName={profile.firstName} control={file.bookingControl} canManage={can(user, "regles.gerer") && !profile.archived} /></div></>}
              </CardBody>
            </Card>
          </>}

          {activeTab === "dossier" && <>
            {evaluation && <EvaluationRuleCard evaluation={evaluation} />}
            {canManageContracts && <Suspense fallback={<StudentContractCardSkeleton />}><StudentContractCard studentId={profile.id} summary={file.contract} archived={profile.archived} /></Suspense>}
            <PrefectureSteps dossier={dossier} />
            <Card className="rounded-2xl"><CardHeader compact title="Pièces du dossier" description={toReview > 0 ? `${toReview} ${toReview > 1 ? "pièces à vérifier" : "pièce à vérifier"}` : "Aucune pièce à vérifier"} icon={<FileCheck className="size-4" aria-hidden />} /><CardBody compact><DocumentReview studentId={profile.id} documents={file.documents} canValidate={can(user, "documents.valider")} /></CardBody></Card>
            {profile.isMinor && <Suspense fallback={<GuardianDecisionsSkeleton />}><GuardianDecisionsCard studentId={profile.id} /></Suspense>}
          </>}

          {activeTab === "historique" && <>
            {canManage && <div className="flex justify-end"><NewReminderButton studentId={profile.id} disabled={!canEdit} /></div>}
            <StudentTimeline key={initialFilter} events={events} name={name} initialFilter={initialFilter} />
          </>}
        </div>
      </div>

      <aside aria-label="Informations générales" className="min-w-0 xl:sticky xl:top-[calc(var(--staff-bar-height)+0.75rem)] xl:self-start">
        <GeneralInfo file={file} dossier={dossier} track={training?.track ?? null} rights={{ manage: canManage && !readOnly, edit: canEdit }} />
      </aside>
    </div>
  );
}

function StudentFileSkeleton() {
  return (
    <div>
      <LoadingLabel>Chargement de la fiche…</LoadingLabel>
      <Skeleton className="mb-2 h-9 w-72" />
      <Skeleton className="mb-4 h-5 w-96 max-w-full" />
      <div className="grid items-start gap-2.5 xl:grid-cols-[minmax(0,1fr)_minmax(16rem,0.3fr)]">
        <div className="min-w-0 space-y-2.5">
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
    <div data-white-page className="mx-auto max-w-[1388px] lg:px-9">
      <nav aria-label="Fil d’Ariane" className="mb-4 flex items-center gap-2 text-[15px] text-ink-muted">
        <BackToList className="text-brand hover:underline">Élèves</BackToList><span aria-hidden>/</span><span aria-current="page">Dossier élève</span>
      </nav>
      <Suspense fallback={<StudentFileSkeleton />}>
        <StudentFileContent params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
