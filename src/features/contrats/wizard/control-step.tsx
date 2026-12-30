"use client";

// Step 4 « Conformité »: the school's mentions taken from the Réglages (a missing one blocks the
// « Auto-école » rubric, with a link to complete it), the reminder of an hours gap kept, the mode
// of conclusion (decides the 14-day withdrawal clause), the notice to cancel a lesson (unrelated to
// that withdrawal) and the special conditions.

import { useActionState, useState } from "react";
import Link from "next/link";
import { BookmarkPlus, CircleAlert, CircleCheck, TriangleAlert, Undo2, WandSparkles } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, inputStyles, TextField } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { cancellationText, EVALUATION_SUPPORT_LABELS, EVALUATION_SUPPORTS } from "@/lib/contract-rules";
import { cn } from "@/lib/cn";
import { formatDate, formatTime } from "@/lib/format";
import type { ContractCompliance, ContractMention, TrainingContract } from "@/lib/types";
import { INITIAL_CONTRACT_STATE } from "../action-state";
import { revertToDraftAction, saveControlStepAction } from "../actions";
import { contractHref, rubricAnchor } from "../meta";
import { ConclusionPicker, useConclusion } from "./conclusion-picker";
import { ActionMessage, ChoiceCards, StepActions, useFocusOnError } from "./form-bits";
import { SubSection } from "./step-frame";

const MAX_CONDITIONS = 2000;
/** The two usual notices; the school's own rule and the one of the draft are offered too. */
const USUAL_NOTICES = [48, 72];

const infoOf = (contract: TrainingContract): ContractCompliance =>
  contract.compliance ?? { place: "", support: null, evaluator: "", evaluatorLicence: "", evaluatorLicenceDate: null, theory: "", practice: "", examRegistration: "", rulesAnnexed: false };

type ControlStepProps = {
  contract: TrainingContract;
  mentions: ContractMention[];
  /** Notice of the school's booking rules, in hours: the one the app applies. */
  schoolNotice: number;
  editable: boolean;
  previousHref: string | null;
};

function MentionList({ mentions }: { mentions: ContractMention[] }) {
  return (
    <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line">
      {mentions.map((m) => (
        <li key={m.key} id={`mention-${m.key}`} className="flex scroll-mt-24 flex-col gap-0.5 px-3.5 py-2.5 target:bg-warning-soft @lg:flex-row @lg:items-start @lg:gap-4">
          <p className="flex shrink-0 items-center gap-2 text-sm font-semibold text-ink @lg:w-60">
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
          <div className="min-w-0 flex-1 pl-6 @lg:pl-0">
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

export function ControlStep({ contract, mentions, schoolNotice, editable, previousHref }: ControlStepProps) {
  const [state, formAction] = useActionState(saveControlStepAction, INITIAL_CONTRACT_STATE);
  const { formRef, alertRef } = useFocusOnError(state);
  const errors = state.status === "error" ? (state.fieldErrors ?? {}) : {};
  const conclusion = useConclusion(contract);
  const [conditions, setConditions] = useState(contract.specialConditions);
  const [notice, setNotice] = useState(contract.cancellationRule.noticeHours);
  const [ruleText, setRuleText] = useState(contract.cancellationRule.text);
  const notices = [...new Set([...USUAL_NOTICES, schoolNotice, contract.cancellationRule.noticeHours])].sort((a, b) => a - b);
  function chooseNotice(hours: number) {
    // The standard text follows the notice; a text written by the school stays as it is.
    if (ruleText.trim() === cancellationText(notice)) setRuleText(cancellationText(hours));
    setNotice(hours);
  }
  const [info, setInfo] = useState(() => infoOf(contract));
  // « Compléter automatiquement » fills fields on the server: the form follows what is saved.
  const saved = JSON.stringify(contract.compliance);
  const [shown, setShown] = useState(saved);
  if (saved !== shown) {
    setShown(saved);
    setInfo(infoOf(contract));
  }
  const field = (name: keyof ContractCompliance) => ({
    name,
    value: String(info[name] ?? ""),
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setInfo({ ...info, [name]: e.target.value }),
    error: errors[`compliance.${name}`],
    disabled: !editable,
  });
  const area = (name: "theory" | "practice", label: string, placeholder: string) => {
    const { error, ...control } = field(name);
    return (
      <Field label={label} error={error}>
        {({ id, describedBy, invalid }) => (
          <textarea id={id} {...control} rows={3} maxLength={600} aria-describedby={describedBy} aria-invalid={invalid || undefined} placeholder={placeholder} className={cn(inputStyles, "h-auto min-h-20 py-2.5 leading-relaxed")} />
        )}
      </Field>
    );
  };
  const { error: supportError, ...support } = field("support");
  const missingMentions = mentions.filter((m) => m.required && !m.ok).length;
  const gap = contract.hoursGap;

  return (
    <div className="space-y-6">
      <section id={rubricAnchor("controle")} aria-label="Conclusion et rétractation" className="scroll-mt-24 space-y-3">
        <ConclusionPicker conclusion={conclusion} editable={editable} focusOnAnchor={rubricAnchor("controle")} suggestRemote={contract.quote?.remoteSale === true} />
        {editable && (
          <Link href={contractHref(contract.id, "validation")} className="az-btn border border-line-strong bg-surface text-ink hover:bg-subtle">
            Revenir à la validation
          </Link>
        )}
      </section>

      <form ref={formRef} key={state.attempt ?? 0} action={formAction} className="space-y-6" noValidate>
        <input type="hidden" name="contractId" value={contract.id} />
        <ActionMessage state={state} alertRef={alertRef} />
        <SubSection title="Annulation d'une leçon" description="Imprimée à l'article 5.1. Sans rapport avec le délai de rétractation.">
          <ChoiceCards
            name="noticeHours"
            legend="Annulation gratuite jusqu'à"
            required
            columns={3}
            value={String(notice)}
            onChange={(value) => chooseNotice(Number(value))}
            disabled={!editable}
            error={errors["cancellationRule.noticeHours"]}
            options={notices.map((hours) => ({ value: String(hours), label: `${hours} h avant`, hint: hours === schoolNotice ? "Règle de l'auto-école" : undefined }))}
          />
          {notice !== schoolNotice && (
            <Alert tone="warning">
              Les réservations suivent toujours la règle de l&apos;auto-école ({schoolNotice} h) : ce choix ne change que le texte du contrat.
            </Alert>
          )}
          <Field
            label="Conditions de facturation"
            error={errors["cancellationRule.text"]}
            required
            hint={ruleText.includes(`${notice} heures`) ? undefined : `Ce texte ne mentionne pas « ${notice} heures » : vérifiez-le.`}
            labelAside={
              editable && ruleText.trim() !== cancellationText(notice) ? (
                <button type="button" onClick={() => setRuleText(cancellationText(notice))} className="text-sm font-semibold text-brand hover:underline">
                  Reprendre le texte type
                </button>
              ) : undefined
            }
          >
            {({ id, describedBy, invalid }) => (
              <textarea
                id={id}
                name="cancellationText"
                value={ruleText}
                onChange={(e) => setRuleText(e.target.value)}
                rows={4}
                maxLength={1500}
                readOnly={!editable}
                aria-describedby={describedBy}
                aria-invalid={invalid || undefined}
                className={cn(inputStyles, "h-auto min-h-28 py-3 leading-relaxed")}
              />
            )}
          </Field>
        </SubSection>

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

        <SubSection
          title="Informations imprimées au contrat"
          description="Facultatives : un champ vide n'est pas imprimé, et aucun n'en remplit un autre."
          aside={
            editable && (
              <SubmitButton name="intent" value="completer" variant="secondary" icon={<WandSparkles className="size-4" aria-hidden />}>
                Compléter automatiquement
              </SubmitButton>
            )
          }
        >
          <div className="grid gap-4 @lg:grid-cols-2">
            <TextField label="Lieu de conclusion (ville)" maxLength={80} autoComplete="off" {...field("place")} />
            <Field label="Support utilisé pour l'évaluation de départ" error={supportError} hint="Pas l'origine de la fiche, papier ou application.">
              {({ id, describedBy, invalid }) => (
                <select id={id} {...support} aria-describedby={describedBy} aria-invalid={invalid || undefined} className={inputStyles}>
                  <option value="">Non précisé</option>
                  {EVALUATION_SUPPORTS.map((s) => (
                    <option key={s} value={s}>
                      {EVALUATION_SUPPORT_LABELS[s]}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            <TextField label="Évaluateur" maxLength={80} autoComplete="off" {...field("evaluator")} />
            <TextField label="N° d'autorisation d'enseigner" maxLength={40} autoComplete="off" {...field("evaluatorLicence")} />
            <TextField label="Autorisation délivrée le" type="date" {...field("evaluatorLicenceDate")} />
            <TextField label="Inscription aux épreuves assurée par" maxLength={160} autoComplete="off" {...field("examRegistration")} />
          </div>
          {area("theory", "Formation théorique", "Accès au code en ligne, cours en salle…")}
          {area("practice", "Formation pratique", "Leçons individuelles en circulation, examen blanc…")}
          <label className="flex min-h-(--button-height) cursor-pointer items-center gap-2.5 text-sm font-semibold text-ink">
            <input type="checkbox" name="rulesAnnexed" value="1" checked={info.rulesAnnexed} onChange={(e) => setInfo({ ...info, rulesAnnexed: e.target.checked })} disabled={!editable} className="size-5 accent-brand" />
            Règlement intérieur remis à l&apos;élève et annexé au contrat
          </label>
          {editable && (
            <SubmitButton name="intent" value="modele" variant="ghost" className="-ml-2" icon={<BookmarkPlus className="size-4" aria-hidden />}>
              Garder ces textes comme modèle
            </SubmitButton>
          )}
        </SubSection>
        <SubSection title="Conditions particulières">
          <Field
            label="Texte ajouté au contrat"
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
        {editable && <StepActions previousHref={previousHref} next="validation" disabled={conclusion.saving} />}
      </form>
    </div>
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
