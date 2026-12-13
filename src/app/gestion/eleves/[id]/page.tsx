import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Banknote, CalendarDays, CalendarPlus, CarFront, Check, FileCheck, ReceiptText, WalletCards, ClipboardList, BookOpenCheck, FolderOpen, History, BadgeEuro, MessageSquareText, Phone, ShieldCheck, Pencil, Mail, UserRound, ExternalLink } from "lucide-react";
import Link from "next/link";
import { AccessDenied } from "@/components/gestion/access-denied";
import { BackLink } from "@/components/ui/back-link";
import { ButtonLink, buttonStyles } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { LoadingLabel, Skeleton } from "@/components/ui/skeleton";
import { DocumentReview } from "@/features/eleves/document-review";
import { GeneralInfo } from "@/features/eleves/general-info";
import { StudentBillingDocuments, StudentInstallments, StudentLessons, StudentPayments, StudentStats } from "@/features/eleves/student-activity";
import { StudentMessageDialog } from "@/features/eleves/student-message-dialog";
import { StudentInternalNotes } from "@/features/eleves/student-internal-notes";
import { StudentReminderHistory } from "@/features/eleves/student-reminder-history";
import { StudentLivretOverview } from "@/features/eleves/student-livret-overview";
import { StudentTimeline } from "@/features/eleves/student-timeline";
import { TheoryHistoryCard, TheoryHistoryCardSkeleton } from "@/features/cours-code/theory-history";
import { StudentEvaluationCard, StudentEvaluationCardSkeleton } from "@/features/evaluation/staff/student-evaluation-card";
import { FieldRecordCard, FieldRecordCardSkeleton } from "@/features/moniteur/staff/field-record-card";
import { StudentContractCard, StudentContractCardSkeleton } from "@/features/contrats/student/contract-card";
import { EnrolledBanner } from "@/features/contrats/student/contract-entry";
import { StaffTraining } from "@/features/parcours/staff-training";
import { GuardianDecisionsCard, GuardianDecisionsSkeleton } from "@/features/parent/guardian-decisions";
import { BookingControlPanel } from "@/features/reglages/booking-unblock";
import { BalanceSummary } from "@/features/solde/balance-summary";
import { getAccompagnateurRelationships, getStaffUser, getStudentBillingDocuments, getStudentFieldRecord, getStudentFile, getStudentTraining } from "@/lib/api/gestion";
import { getStudentEvaluation } from "@/lib/api/evaluation";
import { isReadOnly } from "@/lib/api/subscription-status";
import { formatCurrency, formatDate, initials, maskNeph } from "@/lib/format";
import { can } from "@/lib/permissions";
import type { BillingDocument, Payment, StudentProfile } from "@/lib/types";

export const metadata: Metadata = { title: "Fiche élève" };

const ID = /^[\w-]{1,64}$/;
const STUDENT_TABS = [
  { key: "bilan", label: "Bilan", icon: ClipboardList },
  { key: "livret", label: "Livret", icon: BookOpenCheck },
  { key: "finances", label: "Finances", icon: BadgeEuro },
  { key: "dossier", label: "Dossier", icon: FolderOpen },
  { key: "historique", label: "Historique", icon: History },
] as const;
type StudentTab = (typeof STUDENT_TABS)[number]["key"];

type Props = PageProps<"/gestion/eleves/[id]">;

function StudentProfileHeader({
  profile,
  packageName,
  canManage,
  canPlan,
  canInvoice,
  canSeeFinances,
  readOnly,
}: {
  profile: StudentProfile;
  packageName: string;
  canManage: boolean;
  canPlan: boolean;
  canInvoice: boolean;
  canSeeFinances: boolean;
  readOnly: boolean;
}) {
  const compactButton = "h-8 px-2.5 text-xs staff:h-8 staff:px-2.5 staff:text-xs";
  const financeHref = `/gestion/administratif/devis-factures?q=${encodeURIComponent(`${profile.firstName} ${profile.lastName}`)}`;
  const invoiceHref = `/gestion/administratif/devis-factures/nouveau?type=facture&eleve=${encodeURIComponent(profile.id)}`;
  return (
    <section aria-labelledby="student-file-title" className="mb-1.5 flex min-w-0 flex-col gap-2 rounded-2xl border border-line bg-surface px-3 py-2.5 shadow-card xl:flex-row xl:items-center xl:justify-between">
      <div className="flex min-w-0 items-center gap-2.5">
        <Avatar initials={initials(profile.firstName, profile.lastName)} size="md" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <h1 id="student-file-title" className="text-xl font-bold leading-tight tracking-tight text-ink">{profile.firstName} {profile.lastName}</h1>
            {profile.archived ? <Badge>Archivé</Badge> : <Badge tone="success" icon={Check}>Dossier actif</Badge>}
          </div>
          <div className="mt-1 flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] leading-snug text-ink-muted">
            {profile.phone && <a href={`tel:${profile.phone.replace(/[^\d+]/g, "")}`} className="inline-flex items-center gap-1 hover:text-brand"><Phone className="size-3" aria-hidden />{profile.phone}</a>}
            {profile.email && <a href={`mailto:${profile.email}`} className="inline-flex min-w-0 items-center gap-1 hover:text-brand"><Mail className="size-3 shrink-0" aria-hidden /><span className="max-w-48 truncate">{profile.email}</span></a>}
            <span className="inline-flex items-center gap-1"><UserRound className="size-3 shrink-0" aria-hidden />Moniteur : {profile.referentInstructor.firstName} {profile.referentInstructor.lastName}</span>
            <span className="inline-flex items-center gap-1"><CarFront className="size-3 shrink-0" aria-hidden />{profile.licence} · {packageName}</span>
            {profile.neph && <span className="inline-flex items-center gap-1"><ShieldCheck className="size-3 shrink-0" aria-hidden />NEPH {maskNeph(profile.neph)}</span>}
          </div>
          <p className="mt-0.5 text-[10px] text-ink-subtle">Inscrit·e le {formatDate(profile.enrolledAt)} · {profile.office}</p>
        </div>
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-1.5 xl:justify-end">
        {canManage && !profile.archived && !readOnly && <StudentMessageDialog studentId={profile.id} firstName={profile.firstName} compact />}
        {profile.phone && <a href={`tel:${profile.phone.replace(/[^\d+]/g, "")}`} className={buttonStyles({ variant: "secondary", size: "sm", className: compactButton })} aria-label={`Appeler ${profile.firstName} ${profile.lastName}`}><Phone className="size-3.5" aria-hidden />Appeler</a>}
        {canManage && !profile.archived && !readOnly && <ButtonLink href={`/gestion/eleves/${profile.id}/modifier`} variant="secondary" size="sm" className={compactButton} icon={<Pencil className="size-3.5" aria-hidden />}>Modifier</ButtonLink>}
        {canPlan && !profile.archived && <ButtonLink href={`/gestion/planning?vue=semaine&nouveau=1&eleve=${encodeURIComponent(profile.id)}`} variant="secondary" size="sm" className={compactButton} icon={<CalendarPlus className="size-3.5" aria-hidden />}>Planifier</ButtonLink>}
        {canInvoice && !profile.archived && !readOnly
          ? <ButtonLink href={invoiceHref} variant="secondary" size="sm" className={compactButton} icon={<ReceiptText className="size-3.5" aria-hidden />}>Facturer</ButtonLink>
          : canSeeFinances && <ButtonLink href={financeHref} variant="secondary" size="sm" className={compactButton} icon={<ReceiptText className="size-3.5" aria-hidden />}>Factures</ButtonLink>}
      </div>
    </section>
  );
}

function PrefectureProgress({ neph, status, validatedPieces, totalPieces }: { neph: string | null; status: StudentProfile["nephStatus"]; validatedPieces: number; totalPieces: number }) {
  const currentStep = neph ? 3 : status === "demande_en_cours" ? 2 : 0;
  const steps = ["Préparer", "Déposer", "En instruction", "NEPH reçu"];
  return (
    <section aria-labelledby="prefecture-progress-title" className="rounded-xl border border-line bg-surface px-3 py-2.5">
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
        <div><h2 id="prefecture-progress-title" className="text-sm font-semibold text-ink">Démarches préfecture</h2><p className="text-[10px] text-ink-muted">Inscription au permis auprès de France Titres</p></div>
        <a href="https://permisdeconduire.ants.gouv.fr/" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[10px] font-semibold text-brand hover:underline">France Titres <ExternalLink className="size-3" aria-hidden /></a>
      </div>
      <ol className="grid grid-cols-4 gap-1" aria-label="Étapes de la demande ANTS">
        {steps.map((label, index) => {
          const done = index < currentStep || Boolean(neph);
          const current = index === currentStep && !neph;
          return <li key={label} aria-current={current ? "step" : undefined} className={`min-w-0 rounded-lg border px-1.5 py-1.5 text-center ${done ? "border-success/25 bg-success-soft text-success" : current ? "border-brand/30 bg-brand-soft text-brand" : "border-line bg-subtle/30 text-ink-subtle"}`}>
            <span className="block text-[9px] font-semibold">{done ? "Terminé" : current ? "En cours" : "À venir"}</span>
            <span className="block truncate text-[10px] font-semibold">{label}</span>
          </li>;
        })}
      </ol>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-line pt-2 text-[10px]">
        <span className="text-ink-muted">{neph ? `NEPH attribué · ${maskNeph(neph)}` : status === "demande_en_cours" ? "Dossier transmis · instruction en cours" : "Dossier à préparer"}</span>
        <span className="font-semibold text-ink">{validatedPieces} / {totalPieces} pièces validées</span>
      </div>
      <p className="mt-1 text-[9px] text-ink-subtle">Suivi renseigné par l’auto-école · France Titres n’est pas connecté à Autozen.</p>
    </section>
  );
}

function StudentFinanceSnapshot({ documents, payments, now }: { documents: BillingDocument[]; payments: Payment[]; now: string }) {
  const invoices = documents.filter((document) => document.kind === "facture" && document.status !== "annulee");
  const creditNotes = documents.filter((document) => document.kind === "avoir");
  const billed = Math.max(0, invoices.reduce((sum, document) => sum + document.totals.totalTtc, 0) - creditNotes.reduce((sum, document) => sum + document.totals.totalTtc, 0)) / 100;
  const received = payments.reduce((sum, payment) => sum + payment.amount, 0);
  const unpaid = invoices.filter((document) => document.status === "a_payer");
  const remaining = unpaid.reduce((sum, document) => {
    const paidOnInvoice = payments.filter((payment) => payment.invoiceNumber === document.number).reduce((paid, payment) => paid + payment.amount, 0);
    return sum + Math.max(0, document.totals.totalTtc / 100 - paidOnInvoice);
  }, 0);
  const overdue = unpaid.filter((document) => document.dueAt && Date.parse(document.dueAt) < Date.parse(now)).reduce((sum, document) => {
    const paidOnInvoice = payments.filter((payment) => payment.invoiceNumber === document.number).reduce((paid, payment) => paid + payment.amount, 0);
    return sum + Math.max(0, document.totals.totalTtc / 100 - paidOnInvoice);
  }, 0);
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
  const [file, training, relationships, readOnly, billingDocuments, fieldRecord, evaluation] = await Promise.all([
    getStudentFile(id),
    getStudentTraining(id),
    canManage ? getAccompagnateurRelationships() : Promise.resolve([]),
    isReadOnly(),
    can(user, "finances.voir") ? getStudentBillingDocuments(id) : Promise.resolve([]),
    activeTab === "livret" ? getStudentFieldRecord(id) : Promise.resolve(null),
    activeTab === "livret" ? getStudentEvaluation(id) : Promise.resolve(null),
  ]);
  if (!file) notFound();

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

  return (
    <>
      <StudentProfileHeader
        profile={profile}
        packageName={file.balance.packageName}
        canManage={canManage}
        canPlan={canPlan}
        canInvoice={canInvoice}
        canSeeFinances={canSeeFinances}
        readOnly={readOnly}
      />

      {justEnrolled && canManageContracts && <EnrolledBanner studentId={profile.id} firstName={profile.firstName} canCreate={canCreateContract} />}

      <nav aria-label="Sections de la fiche élève" className="sticky top-[var(--staff-bar-height)] z-30 -mx-1 mb-0 flex gap-0.5 overflow-x-auto border-b border-line/70 bg-canvas/75 px-1 backdrop-blur-sm">
        {STUDENT_TABS.map(({ key, label, icon: Icon }) => (
          <Link key={key} href={`/gestion/eleves/${profile.id}?onglet=${key}`} aria-current={activeTab === key ? "page" : undefined}
            className={`inline-flex h-10 shrink-0 items-center gap-2 border-b-2 px-4 text-sm font-semibold transition-colors ${activeTab === key ? "border-brand text-brand" : "border-transparent text-ink-muted hover:bg-subtle hover:text-ink"}`}>
            <Icon className="size-4" aria-hidden />{label}
          </Link>
        ))}
      </nav>

      <div className="grid items-start gap-2.5 xl:grid-cols-[minmax(0,1fr)_minmax(16rem,0.3fr)] 2xl:gap-3">
        <div className="min-w-0 space-y-2.5">
          {activeTab === "bilan" && <>
            <StudentStats stats={file.stats} now={file.now} targetHours={file.balance.packageHours} />
            <PrefectureProgress neph={profile.neph} status={profile.nephStatus} validatedPieces={file.documents.filter((doc) => doc.status === "valide").length} totalPieces={file.documents.length} />
            <Card className="rounded-2xl"><CardHeader compact title="Mémo de l’équipe" description="Note privée, non visible par l’élève" icon={<MessageSquareText className="size-4" aria-hidden />} /><CardBody compact><StudentInternalNotes studentId={profile.id} notes={file.internalNotes} canManage={canManage && !profile.archived && !readOnly} compact maxEntries={3} /></CardBody></Card>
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
            {canManageContracts && <Suspense fallback={<StudentContractCardSkeleton />}><StudentContractCard studentId={profile.id} summary={file.contract} archived={profile.archived} /></Suspense>}
            <PrefectureProgress neph={profile.neph} status={profile.nephStatus} validatedPieces={file.documents.filter((doc) => doc.status === "valide").length} totalPieces={file.documents.length} />
            <Card className="rounded-2xl"><CardHeader compact title="Pièces du dossier" description={toReview > 0 ? `${toReview} ${toReview > 1 ? "pièces à vérifier" : "pièce à vérifier"}` : "Aucune pièce à vérifier"} icon={<FileCheck className="size-4" aria-hidden />} /><CardBody compact><DocumentReview studentId={profile.id} documents={file.documents} canValidate={can(user, "documents.valider")} /></CardBody></Card>
            {profile.isMinor && <Suspense fallback={<GuardianDecisionsSkeleton />}><GuardianDecisionsCard studentId={profile.id} /></Suspense>}
          </>}

          {activeTab === "historique" && <>
            <StudentReminderHistory entries={file.reminders} />
            <StudentTimeline lessons={[...file.upcoming, ...file.history]} payments={file.payments} documents={billingDocuments} pieces={file.documents} messages={file.communications} notes={file.internalNotes} />
            {canManage && <Card className="rounded-2xl"><CardHeader compact title="Notes privées de l’équipe" icon={<MessageSquareText className="size-4" aria-hidden />} /><CardBody compact><StudentInternalNotes studentId={profile.id} notes={file.internalNotes} canManage={!profile.archived && !readOnly} compact /></CardBody></Card>}
          </>}
        </div>

        <aside aria-label="Informations générales" className="min-w-0 xl:sticky xl:top-[calc(var(--staff-bar-height)+3rem)] xl:self-start">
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
    <>
      <div className="-mx-1 min-w-0 space-y-1.5">
        <BackLink href="/gestion/eleves" className="mb-1 min-h-9 rounded-lg px-3 text-xs">Élèves</BackLink>
        <Suspense fallback={<StudentFileSkeleton />}>
          <StudentFileContent params={params} searchParams={searchParams} />
        </Suspense>
      </div>
    </>
  );
}
