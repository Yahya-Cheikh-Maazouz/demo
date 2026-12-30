import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Bell, Plus } from "lucide-react";
import Link from "next/link";
import { AccessDenied } from "@/components/gestion/access-denied";
import { LoadingLabel, Skeleton } from "@/components/ui/skeleton";
import { DossierWorkspace } from "@/features/eleves/dossier-workspace";
import { GeneralInfo } from "@/features/eleves/general-info";
import { BackToList } from "@/features/eleves/list-controls";
import { EmptyRecap, PrefectureSteps, StudentRecap, TeamMemo } from "@/features/eleves/student-activity";
import { licenceName, STUDENT_TABS, StudentFileHeader, StudentFileTabs, type StudentTab } from "@/features/eleves/student-file-header";
import { RefreshOnReturn } from "@/features/eleves/refresh-on-return";
import { FINANCE_VIEWS, invoicesToSettle, StudentFinances } from "@/features/eleves/student-finances";
import { PaymentButton } from "@/features/eleves/student-payment";
import { buildStudentHistory, HISTORY_FILTERS } from "@/features/eleves/student-history";
import { HashDetails } from "@/features/eleves/hash-details";
import { LessonAbsences } from "@/features/eleves/lesson-absences";
import { LessonAccordion } from "@/features/eleves/lesson-accordion";
import { StudentLivretOverview } from "@/features/eleves/student-livret-overview";
import { StudentTimeline } from "@/features/eleves/student-timeline";
import { TheoryHistoryCard, TheoryHistoryCardSkeleton } from "@/features/cours-code/theory-history";
import { FieldRecordCard } from "@/features/moniteur/staff/field-record-card";
import { StudentQuoteCard } from "@/features/administratif/devis/student-quote-card";
import { quoteHref } from "@/features/evaluation/staff/meta";
import { StudentContractCard, StudentContractCardSkeleton } from "@/features/contrats/student/contract-card";
import { CONTRACTS_PATH, contractHref } from "@/features/contrats/meta";
import { compact } from "@/features/relances/compact";
import { ReminderButton } from "@/features/relances/reminder-button";
import { StaffTraining } from "@/features/parcours/staff-training";
import { GuardianDecisionsCard, GuardianDecisionsSkeleton } from "@/features/parent/guardian-decisions";
import { getAccompagnateurRelationships, getStaffUser, getStudentBillingDocuments, getStudentDue, getStudentFieldRecord, getStudentFile, getStudentTheoryHistory, getStudentTraining } from "@/lib/api/gestion";
import { getStudentDossier } from "@/lib/api/dossier";
import { getStudentEvaluation } from "@/lib/api/evaluation";
import { getLessonSheets } from "@/lib/api/lecons";
import { getReminderRules, getStudentRelances } from "@/lib/api/relances";
import { isReadOnly } from "@/lib/api/subscription-status";
import { formatDate } from "@/lib/format";
import { can } from "@/lib/permissions";
import { isDriving } from "@/lib/planning-motifs";
import { isEffectiveContact } from "@/lib/student-reminders";

export const metadata: Metadata = { title: "Fiche élève" };

const ID = /^[\w-]{1,64}$/;
const MORE = "cursor-pointer rounded-xl px-5 py-3 text-sm font-bold text-ink hover:bg-subtle/60 focus-visible:outline-2 focus-visible:outline-brand max-sm:px-3";
type Props = PageProps<"/gestion/eleves/[id]">;

async function StudentFileContent({ params, searchParams }: Pick<Props, "params" | "searchParams">) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const user = await getStaffUser();
  if (!can(user, "eleves.voir")) return <AccessDenied what="aux dossiers élèves" />;
  if (!ID.test(id)) notFound();
  const canManage = can(user, "eleves.gerer");
  // « Pédagogie » is the « Livret »: links kept from the former name still open it.
  const requestedTab = query.onglet === "pedagogie" ? "livret" : typeof query.onglet === "string" ? query.onglet : "bilan";
  const activeTab: StudentTab = STUDENT_TABS.some((tab) => tab.key === requestedTab) ? requestedTab as StudentTab : "bilan";
  const [file, training, relationships, readOnly, billingDocuments, due, fieldRecord, evaluation, dossier, sheets, relances, theory, mail] = await Promise.all([
    getStudentFile(id),
    getStudentTraining(id),
    canManage ? getAccompagnateurRelationships() : Promise.resolve([]),
    isReadOnly(),
    can(user, "finances.voir") ? getStudentBillingDocuments(id) : Promise.resolve([]),
    can(user, "finances.voir") ? getStudentDue(id) : Promise.resolve({ left: 0, overdue: 0 }),
    activeTab === "livret" ? getStudentFieldRecord(id) : Promise.resolve(null),
    activeTab === "livret" ? getStudentEvaluation(id) : Promise.resolve(null),
    getStudentDossier(id),
    getLessonSheets(id),
    getStudentRelances(id),
    activeTab === "livret" ? getStudentTheoryHistory(id) : Promise.resolve(null),
    canManage && activeTab === "dossier" ? getReminderRules() : Promise.resolve(null),
  ]);
  if (!file || !dossier) notFound();

  const { profile } = file;
  const asked = typeof query.lecon === "string" && sheets.some((x) => x.id === query.lecon) ? query.lecon : null;
  const canManageContracts = can(user, "contrats.gerer");
  const financeView = FINANCE_VIEWS.find(([key]) => key === query.finance)?.[0] ?? "documents";
  const canPlan = can(user, "planning.gerer");
  const canInvoice = can(user, "administratif.gerer");
  const canSeeFinances = can(user, "finances.voir");

  const canEdit = canManage && !profile.archived && !readOnly;
  const name = `${profile.firstName} ${profile.lastName}`;
  const events = buildStudentHistory(file, billingDocuments, relances.replies, { finances: canSeeFinances, invoices: canInvoice, confirm: canEdit });
  // A request or a coming appointment is not an activity to sum up: the figures wait for the first lesson.
  const untouched = dossier.stage === "inscrit" && !file.history.some((l) => l.start <= file.now) && !dossier.training.some((step) => step.done);
  // Automatic mode with a reason under way: the message is reviewed; otherwise a manual one.
  const prepared = relances.auto && !relances.followUp?.paused && Boolean(relances.followUp?.motives.some((m) => m.reason !== "evaluation"));
  // A message only prepared is not a contact.
  const lastContact = file.reminders.find(isEffectiveContact);
  // The reminder due for the office's request first, then the automatic sequence, then that reminder when it is still to come.
  const recall = dossier.reminder && !dossier.remindersPaused ? (dossier.reminder.due ? "Relance des pièces à faire" : `Relance des pièces le ${formatDate(dossier.reminder.at)}`) : null;
  const initialFilter = HISTORY_FILTERS.find((f) => f.key === query.filtre)?.key ?? "tous";

  return (
    <div className="grid items-start gap-3 xl:grid-cols-[minmax(0,1fr)_clamp(15rem,23%,291px)]">
      <RefreshOnReturn />
      <div className="min-w-0">
      <div className="z-30 bg-surface xl:sticky xl:top-[var(--staff-bar-height)]">
        <StudentFileHeader profile={profile} photo={dossier.photo} stage={dossier.stage} toComplete={dossier.stage === "inscrit" && dossier.toComplete} rights={{ edit: canEdit, plan: canPlan && !profile.archived, viewPlanning: can(user, "eleves.voir"), invoice: canInvoice && !profile.archived && !readOnly }} />
        <StudentFileTabs
          studentId={profile.id} active={activeTab} late={due.overdue > 0}
          counts={{ livret: sheets.length, dossier: file.documents.filter((d) => d.status !== "valide").length, historique: events.length }}
          summary={activeTab === "livret" ? `${name} · ${licenceName(profile)} · ${dossier.nephMasked ? `NEPH ${dossier.nephMasked}` : "NEPH à renseigner"}` : null}
          action={activeTab === "finances" && canSeeFinances && !profile.archived && !readOnly && (
            <PaymentButton invoices={canInvoice ? invoicesToSettle(billingDocuments) : []} cashHref={can(user, "caisse.encaisser") ? `/gestion/caisse?eleve=${encodeURIComponent(profile.id)}` : null}><Plus className="size-3.5" aria-hidden />Nouvel encaissement</PaymentButton>
          )}
        />
      </div>

        <div className="space-y-2.5 pt-3">
          {activeTab === "bilan" && <>
            {untouched ? <EmptyRecap /> : <StudentRecap file={file} />}
            <TeamMemo studentId={profile.id} notes={file.internalNotes} canManage={canEdit} />
            {(!untouched || dossier.status !== "a_constituer") && <PrefectureSteps dossier={dossier} />}
          </>}

          {activeTab === "livret" && training && <div className="@container space-y-3.5">
            <StudentLivretOverview data={{ file, training, record: fieldRecord, evaluation, theory }} blockers={dossier.examBlockers} rights={{ edit: canEdit, plan: canPlan && !profile.archived, quote: canInvoice && canEdit }} />
            <LessonAccordion key={asked ?? ""} sheets={sheets} drawings={(fieldRecord?.schemas ?? []).filter((x) => x.lessonId === null)} canManage={canEdit} initialOpen={asked} />
            <LessonAbsences lessons={file.history.filter((l) => l.status === "annule" && isDriving(l))} studentName={name} available={file.balance.afterReservationsHours} canDecide={can(user, "planning.presence") && !profile.archived && !readOnly} />
            {profile.training === "B"
              ? <p className="rounded-xl border border-line bg-surface px-3 py-2.5 text-sm text-ink-muted shadow-card"><strong className="text-ink">Attestation de fin de formation initiale :</strong> non concerné. Elle sert à la conduite accompagnée ou supervisée, cet élève suit la formation B.</p>
              : <StaffTraining studentId={profile.id} firstName={profile.firstName} track={training.track} readiness={training.readiness} reviews={training.reviews} reviewRequest={training.reviewRequest} canManage={canManage && !profile.archived} relationships={relationships} compactLivret />}
            <HashDetails className="rounded-xl border border-line bg-surface shadow-card" summaryClassName={MORE} summary="Suivi terrain, examens blancs et observations"><div className="p-2.5 pt-0"><FieldRecordCard studentId={profile.id} record={fieldRecord} canCorrect={can(user, "planning.presence") && !profile.archived && !readOnly} /></div></HashDetails>
            <HashDetails className="rounded-xl border border-line bg-surface shadow-card" summaryClassName={MORE} summary="Cours de code suivis"><div className="p-2.5 pt-0"><Suspense fallback={<TheoryHistoryCardSkeleton />}><TheoryHistoryCard studentId={profile.id} compact /></Suspense></div></HashDetails>
          </div>}

          {activeTab === "finances" && (canSeeFinances
            ? <StudentFinances file={file} documents={billingDocuments} due={due} view={financeView} rights={{ invoice: canInvoice && !readOnly, collect: can(user, "caisse.encaisser") && !readOnly, unblock: can(user, "regles.gerer") }} />
            : <AccessDenied what="aux finances de l’élève" />)}

          {activeTab === "dossier" && <>
            <DossierWorkspace dossier={dossier} name={name} events={events.filter((e) => e.kind === "dossier" || e.pieces)} mail={mail && { address: mail.mailAddress, directSend: mail.directSend }} rights={{ edit: canEdit, reveal: canManage, check: can(user, "documents.valider") && !profile.archived && !readOnly }} />
            {canInvoice && (
              <section aria-labelledby="devis-titre" className="space-y-2.5 pt-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 id="devis-titre" className="text-base! font-bold text-ink">Devis</h2>
                  {!profile.archived && !readOnly && <Link href={quoteHref(profile.id)} className={compact()}>+ Nouveau devis</Link>}
                </div>
                <Suspense fallback={<StudentContractCardSkeleton label="Chargement du devis…" />}><StudentQuoteCard studentId={profile.id} contractSigned={file.contract.state === "signe_verrouille"} canWrite={!profile.archived && !readOnly} /></Suspense>
              </section>
            )}
            {canManageContracts && (
              <section aria-labelledby="contrats-titre" className="space-y-2.5 pt-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 id="contrats-titre" className="text-base! font-bold text-ink">Contrats signés et avenants</h2>
                  <Link href={file.contract.contractId ? contractHref(file.contract.contractId) : `${CONTRACTS_PATH}?q=${encodeURIComponent(name)}`} className={compact()}>Ouvrir le parcours Contrats</Link>
                </div>
                <Suspense fallback={<StudentContractCardSkeleton />}><StudentContractCard studentId={profile.id} summary={file.contract} archived={profile.archived} /></Suspense>
              </section>
            )}
            {profile.isMinor && <Suspense fallback={<GuardianDecisionsSkeleton />}><GuardianDecisionsCard studentId={profile.id} /></Suspense>}
          </>}

          {activeTab === "historique" && <>
            {canManage && <ReminderButton studentId={profile.id} prepared={prepared} tone="green" disabled={!canEdit} className="min-h-10 px-3.5"><Bell className="size-4" aria-hidden />Nouvelle relance</ReminderButton>}
            <StudentTimeline key={initialFilter} events={events} name={name} initialFilter={initialFilter} contact={{ last: lastContact ? `${formatDate(lastContact.date)} · ${lastContact.channel}` : null, next: (dossier.reminder?.due ? recall : null) ?? relances.followUp?.next ?? recall }} />
          </>}
        </div>
        {/* The two sides scroll separately and stop on the same line: the page's bottom margin stays empty here too. */}
        <div aria-hidden className="pointer-events-none sticky bottom-0 z-10 -mb-4 hidden h-4 bg-surface xl:block print:hidden" />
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
    <div>
      <nav data-bar-title="" aria-label="Fil d’Ariane" className="mb-4 flex items-center gap-2 text-[15px] text-ink-muted">
        <BackToList className="text-brand hover:underline">Élèves</BackToList><span aria-hidden>/</span><span aria-current="page">Dossier élève</span>
      </nav>
      <Suspense fallback={<StudentFileSkeleton />}>
        <StudentFileContent params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
