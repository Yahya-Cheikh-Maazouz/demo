// The contract wizard (/gestion/administratif/contrats/[id]?etape=…): compact
// header with the 6 steps, the current step on the left, the contract as it stands on the right. Reads the session and the contract: render it inside
// <Suspense> (WizardSkeleton). Each step saves itself as a draft (Server Actions in ../actions.ts).

import type { ReactNode } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Ban, Check, Lock, Plus } from "lucide-react";
import { AccessDenied } from "@/components/gestion/access-denied";
import { Alert } from "@/components/ui/alert";
import { ButtonLink } from "@/components/ui/button";
import { LoadingLabel, Skeleton } from "@/components/ui/skeleton";
import { ReadOnlyNotice } from "@/features/abonnement/read-only-notice";
import { TrainingEditButton } from "@/features/parcours/training-form";
import { getContract } from "@/lib/api/contrats";
import { getStaffUser, getStudentTraining } from "@/lib/api/gestion";
import { getEvaluationCopies } from "@/lib/api/student-files";
import { isReadOnly } from "@/lib/api/subscription-status";
import { toEuros } from "@/lib/billing-amounts";
import { cn } from "@/lib/cn";
import { buildContractDocument } from "@/lib/contract-document";
import { CONTRACT_RUBRICS, CONTRACT_STEPS } from "@/lib/contract-rules";
import { ageAt, dayKey, formatCurrency, formatDate, formatHours, formatTime, initials } from "@/lib/format";
import { drivingDetail } from "@/lib/quote-rules";
import { can } from "@/lib/permissions";
import type { ContractStepId, TrainingContract, User } from "@/lib/types";
import { ContractDocument } from "../document/contract-document";
import { contractHref, CONTRACTS_PATH, CONTRACT_STATUS_META, isStepId, nextStep, previousStep, rubricAnchor } from "../meta";
import { ControlStep } from "./control-step";
import { EvaluationStep } from "./evaluation-step";
import { FormulaStep } from "./formula-step";
import { PaymentStep } from "./payment-step";
import { SidePanel } from "./side-panel";
import { SignaturesStep } from "./signatures-step";
import { StepFrame, StepLinks } from "./step-frame";
import { StepTabs } from "./step-tabs";
import { StudentStep } from "./student-step";
import { ValidationStep } from "./validation-step";
import { UnsavedGuard, WizardPanes } from "./wizard-panes";

const STEP_TEXT: Record<ContractStepId, { title: string; description: string }> = {
  eleve: {
    title: "Dossier de l'élève",
    description: "Repris de la fiche de l'élève. Ce qui manque au contrat se complète ici et s'enregistre dans sa fiche.",
  },
  evaluation: {
    title: "Évaluation préalable & durée",
    description: "Le résultat de l'évaluation de départ, la date de début et la durée de validité du contrat.",
  },
  formule: {
    title: "Choix de la formule & ajustement gérant",
    description: "Une formule du catalogue adaptée à la formation de l'élève, ou une formule sur mesure.",
  },
  paiement: {
    title: "Échéancier de paiement",
    description: "Fractionnement, moyen de paiement et suivi : le contrat reprend les dates et les montants.",
  },
  controle: {
    title: "Conformité & conditions",
    description: "Les mentions obligatoires de l'auto-école et les conditions du contrat.",
  },
  validation: {
    title: "Validation gérant & canal de signature",
    description: "Relisez le contrat affiché dans l'aperçu, puis choisissez comment recueillir les signatures.",
  },
  signatures: {
    title: "Double signature & scellement SHA-256",
    description: "Chaque signataire signe pour lui-même. Le contrat est scellé et verrouillé à la dernière signature.",
  },
};

/** Where « Reprendre » lands: the first step still incomplete of a draft, then its validation, else the signatures. */
function defaultStep(contract: TrainingContract): ContractStepId {
  if (contract.status !== "brouillon") return "signatures";
  return contract.steps.find((s) => !s.complete)?.id ?? "validation";
}

function StatusNotice({ contract, step, editable, readOnly }: { contract: TrainingContract; step: ContractStepId; editable: boolean; readOnly: boolean }) {
  if (contract.status === "annule" && contract.cancellation) {
    const c = contract.cancellation;
    return (
      <Alert tone="danger" icon={Ban} title="Contrat annulé">
        Le {formatDate(c.at)} à {formatTime(c.at)} par {c.by} : « {c.reason} ». Il reste consultable ; créez un nouveau contrat depuis la fiche de l&apos;élève.
      </Alert>
    );
  }
  if (step === "signatures" || step === "validation") return null;
  if (contract.status === "a_signer") {
    return (
      <Alert tone="info" icon={Lock} title="Contenu figé pour la signature">
        Lecture seule. Pour corriger, revenez au brouillon depuis l&apos;étape 5 ou 6 : les signatures déjà données seront effacées.
      </Alert>
    );
  }
  if (contract.status === "signe_verrouille") {
    return (
      <Alert tone="success" icon={Lock} title="Contrat signé et verrouillé">
        Lecture seule. Les changements passent par un avenant.
      </Alert>
    );
  }
  if (!editable && readOnly) return <ReadOnlyNotice>Votre espace est en lecture seule : le contrat se consulte sans être modifié.</ReadOnlyNotice>;
  return null;
}

export async function ContractWizard({ id, stepParam }: { id: string; stepParam: string | undefined }) {
  const user = await getStaffUser();
  if (!can(user, "contrats.gerer")) return <AccessDenied what="aux contrats de formation" />;
  const [detail, readOnly] = await Promise.all([getContract(id), isReadOnly()]);
  if (!detail) notFound();

  const { contract, profile } = detail;
  const step: ContractStepId = isStepId(stepParam) ? stepParam : defaultStep(contract);
  const editable = detail.can.edit;
  const canEditFile = can(user, "eleves.gerer");
  const today = dayKey(detail.now);
  const prev = previousStep(step);
  const next = nextStep(step);
  const previousHref = prev ? contractHref(contract.id, prev) : null;
  const nextHref = next ? contractHref(contract.id, next) : null;
  const text = STEP_TEXT[step];

  // « Modifier la formation » on step 1, for those who manage the student's file.
  const training =
    step === "eleve" && editable && canEditFile && can(user, "eleves.voir") && !profile.archived ? await getStudentTraining(contract.student.id) : null;
  const trainingEdit = training ? (
    <TrainingEditButton
      key="modifier-la-formation"
      studentId={profile.id}
      firstName={profile.firstName}
      age={ageAt(profile.birthDate, detail.now)}
      profile={profile.training}
      gearbox={profile.gearbox}
      codeObtainedOn={training.track.codeObtainedAt ? dayKey(training.track.codeObtainedAt) : null}
      today={today}
      affiValidated={training.track.affi !== null}
    />
  ) : undefined;

  // Steps saved by their own form show its footer; otherwise the links of the step.
  const formFooter =
    editable && (step === "evaluation" || step === "formule" || step === "paiement" || step === "controle" || (step === "eleve" && canEditFile));

  let body: ReactNode;
  switch (step) {
    case "eleve":
      body = <StudentStep contract={contract} profile={profile} editable={editable} canEditFile={canEditFile} trainingEdit={trainingEdit} previousHref={previousHref} />;
      break;
    case "evaluation":
      body = (
        <EvaluationStep
          contract={contract}
          evaluationStatus={detail.evaluationStatus}
          manualAllowed={detail.evaluationManualAllowed}
          editable={editable}
          copies={can(user, "eleves.voir") ? await getEvaluationCopies(contract.student.id) : null}
          canEditFile={canEditFile}
          today={today}
          previousHref={previousHref}
        />
      );
      break;
    case "formule":
      body = <FormulaStep contract={contract} choices={detail.formulaChoices} defaults={detail.defaults} editable={editable} manager={user.role === "gerant"} previousHref={previousHref} />;
      break;
    case "paiement":
      body = <PaymentStep contract={contract} editable={editable} today={today} previousHref={previousHref} />;
      break;
    case "controle":
      body = <ControlStep contract={contract} mentions={detail.mentions} schoolNotice={detail.defaults.cancellationRule.noticeHours} editable={editable} previousHref={previousHref} />;
      break;
    case "validation":
      body = <ValidationStep detail={detail} previousHref={previousHref} />;
      break;
    case "signatures":
      body = <SignaturesStep detail={detail} readOnly={readOnly} />;
      break;
  }

  const { number } = CONTRACT_STEPS.find((s) => s.id === step)!;
  const screens = CONTRACT_STEPS.filter((s) => s.number === number);
  const links = editable ? Object.fromEntries(CONTRACT_RUBRICS.map((r) => [r.id, contractHref(contract.id, r.step, rubricAnchor(r.id))])) : undefined;

  return (
    <UnsavedGuard active={formFooter} saved={`${step}-${detail.history.length}-${contract.updatedAt}`}>
      <WizardHeader contract={contract} user={user} step={step} />
      <WizardPanes
        form={
          <>
            <StepFrame
              step={step}
              eyebrow={eyebrowOf(step, contract)}
              title={text.title}
              description={text.description}
              notice={<StatusNotice contract={contract} step={step} editable={editable} readOnly={readOnly} />}
            >
              {screens.length > 1 && (
                <nav aria-label={`Parties de l'étape ${number}`} className="grid grid-cols-2 gap-1 rounded-xl bg-subtle p-1">
                  {screens.map((s) => (
                    <Link
                      key={s.id}
                      href={contractHref(contract.id, s.id)}
                      aria-current={s.id === step ? "page" : undefined}
                      className={cn(
                        "flex min-h-(--button-height) items-center justify-center gap-1.5 rounded-lg px-2 text-center text-[13px] font-semibold",
                        s.id === step ? "bg-surface text-brand shadow-sm" : "text-ink-muted hover:text-ink",
                      )}
                    >
                      {contract.steps.find((x) => x.id === s.id)?.complete && <Check className="size-3.5 shrink-0" strokeWidth={3} aria-hidden />}
                      {s.id === "eleve" ? "Dossier" : "Évaluation & durée"}
                    </Link>
                  ))}
                </nav>
              )}
              {body}
              {!formFooter && !(step === "validation" && contract.status === "brouillon") && contract.status !== "signe_verrouille" && (
                <StepLinks previousHref={previousHref} nextHref={nextHref} />
              )}
              {contract.status === "signe_verrouille" && step !== "signatures" && <StepLinks previousHref={previousHref} nextHref={nextHref} />}
            </StepFrame>
            <SidePanel detail={detail} />
          </>
        }
        preview={
          <ContractDocument
            model={buildContractDocument(contract, detail.now)}
            status={contract.status}
            links={links}
            // Beside the form the draft reads without its watermark; the document page, the paper and the file keep it.
            className={cn("space-y-3! [&_article]:rounded-md [&_article]:px-4 [&_article]:py-5 [&_article]:text-[12.5px]", contract.status !== "annule" && "[&_[data-watermark]]:hidden")}
          />
        }
      />
    </UnsavedGuard>
  );
}

/** Small line above the title of the step. */
function eyebrowOf(step: ContractStepId, { student, evaluation, formula }: TrainingContract): string | undefined {
  if (step === "eleve" || step === "evaluation") return `Dossier ${student.fileReference}`;
  if (step === "formule") return evaluation ? `Volume évalué de référence : ${formatHours(evaluation.hours)}` : undefined;
  if (step === "paiement") return formula ? `Total à répartir : ${formatCurrency(toEuros(formula.totals.totalTtc))} TTC` : undefined;
  if (step === "controle") return "Arrêté du 29 mai 2020 · contrôle pré-signature";
  if (step === "signatures") return "Session de signature électronique sécurisée";
}

/** The draft at a glance, in one compact block: its state, the student, the commitment, the 6 steps. */
function WizardHeader({ contract, user, step }: { contract: TrainingContract; user: User; step: ContractStepId }) {
  const { student, school, formula, evaluation } = contract;
  const status = CONTRACT_STATUS_META[contract.status];
  const schoolName = school.tradeName || school.legalName;
  const [first = "", second = ""] = schoolName.split(/\s+/);
  return (
    <header className="space-y-3 rounded-2xl border border-line az-profil p-3 sm:p-4">
      <div className="space-y-3 2xl:flex 2xl:items-center 2xl:justify-between 2xl:gap-4 2xl:space-y-0">
        <div className="flex items-center gap-3">
          <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-brand text-xs font-extrabold text-on-brand">
            {initials(first, second)}
          </span>
          <div className="min-w-0">
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-bold text-ink">
              {schoolName}
              <span className="rounded-md bg-surface px-2 py-0.5 text-xs font-semibold text-ink-muted">
                Espace {user.role === "gerant" ? "Gérant" : "Assistante"} · {user.firstName} {user.lastName}
              </span>
            </p>
            <h1 className="text-xs text-ink-muted">
              Création &amp; scellement du contrat de formation (arrêté du 29 mai 2020) · <span className="whitespace-nowrap tabular-nums">{contract.reference}</span>
            </h1>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 2xl:shrink-0 2xl:flex-nowrap">
          <span className="inline-flex min-h-8 items-center gap-2 rounded-full bg-surface px-3 text-[13px] font-semibold text-ink">
            {contract.status === "brouillon" ? <span aria-hidden className="size-2 rounded-full bg-success" /> : <status.icon className="size-3.5" aria-hidden />}
            {contract.status === "brouillon" ? "Brouillon enregistré" : status.label} · dossier {student.fileReference}
          </span>
          <ButtonLink href={CONTRACTS_PATH} variant="secondary" icon={<Plus className="size-4" aria-hidden />}>
            Nouveau contrat
          </ButtonLink>
          <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-brand/20 bg-surface px-3 py-1.5">
            <span aria-hidden className="flex size-7 shrink-0 items-center justify-center rounded-md bg-gold-soft text-[11px] font-bold text-gold-strong">
              {initials(student.firstName, student.lastName)}
            </span>
            <div className="min-w-0 flex-1 basis-56 text-xs text-ink-muted sm:flex-none sm:basis-auto">
              <p>
                <Link href={`/gestion/eleves/${student.id}`} className="text-[13px] font-bold text-ink underline-offset-2 hover:underline">
                  {student.firstName} {student.lastName}
                </Link>{" "}
                ({student.age} ans · {student.isMinor ? "Mineur" : "Majeur"})
              </p>
              <p className="tabular-nums">
                Dossier {student.fileReference} · {evaluation ? `Éval. ${formatHours(evaluation.hours)}` : "Éval. à compléter"} · {student.isMinor ? 3 : 2} signatures
              </p>
            </div>
            <div className="border-line text-xs text-ink-muted sm:border-l sm:pl-3 sm:text-right">
              <p>Engagement contrat</p>
              <p className="text-[13px] font-bold text-brand tabular-nums">
                {formula ? `${formatCurrency(toEuros(formula.totals.totalTtc))} TTC (${drivingDetail(formula.lines)})` : "Formule à choisir"}
              </p>
            </div>
          </div>
        </div>
      </div>
      <StepTabs contractId={contract.id} steps={contract.steps} current={step} />
    </header>
  );
}

export function WizardSkeleton() {
  return (
    <div className="space-y-4">
      <LoadingLabel>Chargement du contrat…</LoadingLabel>
      <Skeleton className="h-40 rounded-2xl" />
      <div className="grid gap-4 xl:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
        <Skeleton className="h-[36rem] rounded-2xl" />
        <Skeleton className="hidden h-[36rem] rounded-2xl xl:block" />
      </div>
    </div>
  );
}
