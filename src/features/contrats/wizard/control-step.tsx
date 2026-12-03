"use client";

// Step 5 « Contrôle »: the school's mentions taken from the Réglages (a missing one blocks the
// « Auto-école » rubric, with a link to complete it), the reminder of an hours gap kept, the mode
// of conclusion (decides the 14-day withdrawal clause) and the special conditions. Then « Passer à
// la signature » (only at 100 %: the content is frozen) or, once frozen, « Revenir au brouillon ».

import { useActionState, useState } from "react";
import Link from "next/link";
import { ArrowRight, Building2, CircleAlert, CircleCheck, Home, Laptop, Lock, TriangleAlert, Undo2 } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, inputStyles } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { CONCLUSION_MODE_LABELS, CONCLUSION_MODES, withdrawalApplies } from "@/lib/contract-rules";
import { cn } from "@/lib/cn";
import { formatDate, formatTime } from "@/lib/format";
import type { ContractConclusionMode, ContractDetail, ContractMention, TrainingContract } from "@/lib/types";
import { INITIAL_CONTRACT_STATE } from "../action-state";
import { revertToDraftAction, saveControlStepAction, submitForSignatureAction } from "../actions";
import { contractHref, rubricAnchor } from "../meta";
import { ActionMessage, ChoiceCards, StepActions, useFocusOnError } from "./form-bits";
import { SubSection } from "./step-frame";

const MODE_ICONS: Record<ContractConclusionMode, typeof Building2> = { locaux: Building2, distance: Laptop, hors_etablissement: Home };

const MODE_HINTS: Record<ContractConclusionMode, string> = {
  locaux: "Signé à l'agence : pas de délai de rétractation.",
  distance: "Signé en ligne, sans rencontre à l'agence : rétractation de 14 jours imprimée au contrat.",
  hors_etablissement: "Signé ailleurs qu'à l'agence (domicile, salon…) : rétractation de 14 jours imprimée au contrat.",
};

const MAX_CONDITIONS = 2000;

type ControlStepProps = {
  contract: TrainingContract;
  mentions: ContractMention[];
  can: ContractDetail["can"];
  editable: boolean;
  previousHref: string | null;
};

function MentionList({ mentions }: { mentions: ContractMention[] }) {
  return (
    <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line">
      {mentions.map((m) => (
        <li key={m.key} className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:items-start sm:gap-4">
          <p className="flex shrink-0 items-center gap-2 text-sm font-semibold text-ink sm:w-60">
            {m.ok ? (
              <CircleCheck className="size-4 shrink-0 text-success" aria-hidden />
            ) : m.required ? (
              <CircleAlert className="size-4 shrink-0 text-warning" aria-hidden />
            ) : (
              <span className="size-4 shrink-0 rounded-full border-2 border-line-strong" aria-hidden />
            )}
            {m.label}
            {!m.required && <span className="text-xs font-medium text-ink-subtle">(facultatif)</span>}
          </p>
          <div className="min-w-0 flex-1 pl-6 sm:pl-0">
            {m.ok ? (
              <p className="text-sm break-words text-ink-muted">
                <span className="sr-only">Renseigné : </span>
                {m.value}
              </p>
            ) : (
              <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                <span className={cn("font-semibold", m.required ? "text-warning" : "text-ink-subtle")}>{m.required ? "À compléter" : "Non renseigné"}</span>
                <Link href={m.settingsHref} className="font-semibold text-brand underline-offset-2 hover:underline">
                  Compléter dans les réglages<span className="sr-only"> : {m.label}</span>
                </Link>
              </p>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}

export function ControlStep({ contract, mentions, can, editable, previousHref }: ControlStepProps) {
  const [state, formAction] = useActionState(saveControlStepAction, INITIAL_CONTRACT_STATE);
  const { formRef, alertRef } = useFocusOnError(state);
  const errors = state.status === "error" ? (state.fieldErrors ?? {}) : {};
  const [mode, setMode] = useState<ContractConclusionMode | null>(contract.conclusionMode);
  const [conditions, setConditions] = useState(contract.specialConditions);
  const missingMentions = mentions.filter((m) => m.required && !m.ok).length;
  const gap = contract.hoursGap;

  return (
    <div className="space-y-8">
      <SubSection
        id={rubricAnchor("auto_ecole")}
        title="Mentions de l'auto-école"
        description="Reprises des Réglages (identité et conformité). Les compléter là-bas met ce contrat à jour tant qu'il est en brouillon."
        aside={
          missingMentions > 0 ? (
            <Badge tone="warning" icon={TriangleAlert}>
              {missingMentions} à compléter
            </Badge>
          ) : (
            <Badge tone="success" icon={CircleCheck}>
              Complètes
            </Badge>
          )
        }
      >
        <MentionList mentions={mentions} />
      </SubSection>

      {gap?.acknowledgement && (
        <Alert tone="warning" title="Rappel : formule gardée malgré l'écart d'heures">
          {gap.message} Confirmé par {gap.acknowledgement.by} le {formatDate(gap.acknowledgement.at)} à {formatTime(gap.acknowledgement.at)}.
        </Alert>
      )}

      <form ref={formRef} key={state.attempt ?? 0} action={formAction} className="space-y-8" noValidate>
        <input type="hidden" name="contractId" value={contract.id} />
        <ActionMessage state={state} alertRef={alertRef} />
        <SubSection id={rubricAnchor("controle")} title="Conditions du contrat">
          <ChoiceCards<ContractConclusionMode>
            name="conclusionMode"
            legend="Mode de conclusion"
            description="Il décide de la clause de rétractation de 14 jours (art. L. 221-18 du Code de la consommation)."
            required
            columns={3}
            disabled={!editable}
            value={mode}
            onChange={setMode}
            error={errors.conclusionMode}
            options={CONCLUSION_MODES.map((m) => {
              const Icon = MODE_ICONS[m];
              return {
                value: m,
                label: CONCLUSION_MODE_LABELS[m],
                hint: MODE_HINTS[m],
                icon: <Icon className="size-4 text-brand" aria-hidden />,
                badge: withdrawalApplies(m) ? <Badge tone="info">Rétractation 14 j</Badge> : undefined,
              };
            })}
          />
          <Field
            label="Conditions particulières"
            hint={`Facultatif, imprimé tel quel dans le contrat. ${conditions.length} / ${MAX_CONDITIONS} caractères.`}
            error={errors.specialConditions}
          >
            {({ id, describedBy, invalid }) => (
              <textarea
                id={id}
                name="specialConditions"
                value={conditions}
                onChange={(e) => setConditions(e.target.value)}
                maxLength={MAX_CONDITIONS}
                rows={4}
                disabled={!editable}
                aria-describedby={describedBy}
                aria-invalid={invalid || undefined}
                placeholder="Par exemple : leçons le samedi matin uniquement, véhicule à double commande adapté…"
                className={cn(inputStyles, "h-auto min-h-28 py-3 leading-relaxed")}
              />
            )}
          </Field>
        </SubSection>
        {editable && <StepActions previousHref={previousHref} next="signatures" />}
      </form>

      <SignatureGate contract={contract} can={can} />
    </div>
  );
}

/** « Passer à la signature » (100 % only), or the frozen state with « Revenir au brouillon ». */
export function SignatureGate({ contract, can }: { contract: TrainingContract; can: ContractDetail["can"] }) {
  const [state, formAction] = useActionState(submitForSignatureAction, INITIAL_CONTRACT_STATE);
  const incomplete = contract.completeness.rubrics.filter((r) => r.applicable && !r.complete);

  if (contract.status === "a_signer") {
    return (
      <section aria-labelledby="contrat-fige-titre" className="rounded-2xl border border-info/25 bg-info-soft p-4 sm:p-5">
        <div className="flex gap-3">
          <Lock className="mt-0.5 size-5 shrink-0 text-info" aria-hidden />
          <div className="min-w-0 flex-1">
            <h3 id="contrat-fige-titre" className="font-bold text-ink">
              Contenu figé pour la signature
            </h3>
            <p className="mt-0.5 text-sm text-ink-muted">
              {contract.submittedAt ? `Depuis le ${formatDate(contract.submittedAt)} à ${formatTime(contract.submittedAt)}. ` : ""}
              Pour corriger le contrat, revenez au brouillon : les signatures déjà recueillies seront effacées.
            </p>
            {can.revert && <RevertButton contractId={contract.id} signed={contract.signers.filter((s) => s.signature).length} className="mt-3" />}
          </div>
        </div>
      </section>
    );
  }
  if (contract.status !== "brouillon") return null;

  return (
    <section aria-labelledby="passer-signature-titre" className="rounded-2xl border border-line bg-subtle/50 p-4 sm:p-5">
      <h3 id="passer-signature-titre" className="text-lg font-bold text-ink">
        Passer à la signature
      </h3>
      {contract.completeness.complete ? (
        <p className="mt-1 text-sm text-ink-muted">
          Le contrat est complet. Le passer à la signature fige son contenu (élève, représentant, évaluation, mentions) et ouvre les signatures. Enregistrez
          d&apos;abord vos derniers changements.
        </p>
      ) : (
        <div className="mt-1 space-y-2 text-sm text-ink-muted">
          <p>La signature s&apos;ouvre quand le contrat est complet à 100 % (aujourd&apos;hui {contract.completeness.percent} %). Reste à compléter :</p>
          <ul className="flex flex-wrap gap-2">
            {incomplete.map((r) => (
              <li key={r.id}>
                <Link
                  href={contractHref(contract.id, r.step, rubricAnchor(r.id))}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-warning/30 bg-warning-soft px-3 text-sm font-semibold text-warning hover:underline"
                >
                  <CircleAlert className="size-4" aria-hidden />
                  {r.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
      <form action={formAction} className="mt-4 space-y-3">
        <input type="hidden" name="contractId" value={contract.id} />
        <ActionMessage state={state} />
        <SubmitButton disabled={!can.submit} icon={<ArrowRight className="size-4" aria-hidden />}>
          Passer à la signature
        </SubmitButton>
      </form>
    </section>
  );
}

/** « Revenir au brouillon », confirmed in a dialog (the signatures given are cleared). */
export function RevertButton({ contractId, signed, className }: { contractId: string; signed: number; className?: string }) {
  const [open, setOpen] = useState(false);
  const [state, formAction] = useActionState(revertToDraftAction, INITIAL_CONTRACT_STATE);
  return (
    <>
      <Button variant="secondary" className={className} icon={<Undo2 className="size-4" aria-hidden />} onClick={() => setOpen(true)}>
        Revenir au brouillon
      </Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Revenir au brouillon ?"
        description={
          signed > 0
            ? `${signed} signature${signed > 1 ? "s ont" : " a"} déjà été recueillie${signed > 1 ? "s" : ""} : ${signed > 1 ? "elles seront effacées" : "elle sera effacée"}, et les demandes à distance annulées.`
            : "Le contrat redevient modifiable. Les demandes de signature à distance sont annulées."
        }
      >
        <form action={formAction} className="space-y-4">
          <input type="hidden" name="contractId" value={contractId} />
          <ActionMessage state={state} />
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Annuler
            </Button>
            <SubmitButton variant="danger" icon={<Undo2 className="size-4" aria-hidden />}>
              Revenir au brouillon
            </SubmitButton>
          </div>
        </form>
      </Dialog>
    </>
  );
}
