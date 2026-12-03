// The contract wizard (/gestion/administratif/contrats/[id]?etape=…): header, the 6 step tabs, the
// current step and the permanent side panel. Reads the session and the contract: render it inside
// <Suspense> (WizardSkeleton). Each step saves itself as a draft (Server Actions in ../actions.ts).

import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { Ban, Eye, Lock, UserRound } from "lucide-react";
import { AccessDenied } from "@/components/gestion/access-denied";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { LoadingLabel, Skeleton } from "@/components/ui/skeleton";
import { ReadOnlyNotice } from "@/features/abonnement/read-only-notice";
import { TrainingEditButton } from "@/features/parcours/training-form";
import { getContract } from "@/lib/api/contrats";
import { getStaffUser, getStudentTraining } from "@/lib/api/gestion";
import { isReadOnly } from "@/lib/api/subscription-status";
import { formatDate, formatTime, ageAt, dayKey } from "@/lib/format";
import { can } from "@/lib/permissions";
import type { ContractStepId, TrainingContract } from "@/lib/types";
import { contractDocumentHref, contractHref, CONTRACT_STATUS_META, isStepId, nextStep, previousStep } from "../meta";
import { ControlStep } from "./control-step";
import { EvaluationStep } from "./evaluation-step";
import { FormulaStep } from "./formula-step";
import { PaymentStep } from "./payment-step";
import { SidePanel } from "./side-panel";
import { SignaturesStep } from "./signatures-step";
import { StepFrame, StepLinks } from "./step-frame";
import { StepTabs } from "./step-tabs";
import { StudentStep } from "./student-step";

const STEP_TEXT: Record<ContractStepId, { eyebrow: string; title: string; description: string }> = {
  eleve: {
    eyebrow: "Élève",
    title: "Vérifier l'élève et compléter son dossier",
    description: "Les informations viennent de la fiche de l'élève. Ce qui manque au contrat se complète ici et s'enregistre dans sa fiche.",
  },
  evaluation: {
    eyebrow: "Évaluation",
    title: "Rattacher l'évaluation et fixer la durée",
    description: "Le résultat de l'évaluation de départ, la filière, la date de début et la durée de validité du contrat.",
  },
  formule: {
    eyebrow: "Formule & prix",
    title: "Choisir la formule et ajuster les prix",
    description: "Une formule du catalogue adaptée à la formation de l'élève, ou une formule sur mesure.",
  },
  paiement: {
    eyebrow: "Paiement",
    title: "Organiser le règlement",
    description: "Fractionnement, moyen de paiement, suivi des échéances : le contrat reprend les dates et les montants.",
  },
  controle: {
    eyebrow: "Contrôle",
    title: "Vérifier avant de faire signer",
    description: "Les mentions obligatoires de l'auto-école et les conditions du contrat, avant de figer son contenu.",
  },
  signatures: {
    eyebrow: "Signatures",
    title: "Faire signer et sceller le contrat",
    description: "Chaque signataire signe pour lui-même. Le contrat est scellé et verrouillé à la dernière signature.",
  },
};

/** Where « Reprendre » lands: the first step still incomplete of a draft, else the signatures. */
function defaultStep(contract: TrainingContract): ContractStepId {
  if (contract.status !== "brouillon") return "signatures";
  return contract.steps.find((s) => s.id !== "signatures" && !s.complete)?.id ?? "controle";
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
  if (step === "signatures") return null;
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
  const status = CONTRACT_STATUS_META[contract.status];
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
          today={today}
          previousHref={previousHref}
        />
      );
      break;
    case "formule":
      body = <FormulaStep contract={contract} choices={detail.formulaChoices} defaults={detail.defaults} editable={editable} previousHref={previousHref} />;
      break;
    case "paiement":
      body = <PaymentStep contract={contract} editable={editable} today={today} previousHref={previousHref} />;
      break;
    case "controle":
      body = <ControlStep contract={contract} mentions={detail.mentions} can={detail.can} editable={editable} previousHref={previousHref} />;
      break;
    case "signatures":
      body = <SignaturesStep detail={detail} readOnly={readOnly} />;
      break;
  }

  return (
    <>
      <PageHeader
        eyebrow={
          <>
            Contrat d&apos;enseignement de la conduite · <span className="whitespace-nowrap">{contract.reference}</span>
          </>
        }
        title={`${contract.student.firstName} ${contract.student.lastName}`}
        description={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <Badge tone={status.tone} icon={status.icon}>
              {status.label}
            </Badge>
            <span className="text-sm">
              Créé le {formatDate(contract.createdAt)} par {contract.createdBy}
            </span>
          </span>
        }
        actions={
          <>
            <ButtonLink href={contractDocumentHref(contract.id)} variant="secondary" icon={<Eye className="size-4" aria-hidden />}>
              Aperçu du contrat
            </ButtonLink>
            <ButtonLink href={`/gestion/eleves/${contract.student.id}`} variant="ghost" icon={<UserRound className="size-4" aria-hidden />}>
              Fiche élève
            </ButtonLink>
          </>
        }
      />

      <StepTabs contractId={contract.id} steps={contract.steps} current={step} />

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_19rem] xl:grid-cols-[minmax(0,1fr)_21rem]">
        <div className="min-w-0">
          <StepFrame
            step={step}
            eyebrow={text.eyebrow}
            title={text.title}
            description={text.description}
            notice={<StatusNotice contract={contract} step={step} editable={editable} readOnly={readOnly} />}
          >
            {body}
            {!formFooter && step !== "signatures" && <StepLinks previousHref={previousHref} nextHref={nextHref} />}
            {step === "signatures" && contract.status !== "signe_verrouille" && <StepLinks previousHref={previousHref} nextHref={null} />}
          </StepFrame>
        </div>
        <SidePanel detail={detail} />
      </div>
    </>
  );
}

export function WizardSkeleton() {
  return (
    <div>
      <LoadingLabel>Chargement du contrat…</LoadingLabel>
      <Skeleton className="mb-2 h-3 w-64" />
      <Skeleton className="mb-3 h-9 w-72" />
      <Skeleton className="mb-8 h-6 w-80 max-w-full" />
      <div className="mb-6 flex gap-2 overflow-hidden sm:grid sm:grid-cols-3 xl:grid-cols-6">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <Skeleton key={i} className="h-14 w-36 shrink-0 rounded-2xl sm:w-auto" />
        ))}
      </div>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_19rem] xl:grid-cols-[minmax(0,1fr)_21rem]">
        <Skeleton className="h-[40rem] rounded-3xl" />
        <div className="space-y-4">
          <Skeleton className="h-96 rounded-3xl" />
          <Skeleton className="h-64 rounded-3xl" />
        </div>
      </div>
    </div>
  );
}
