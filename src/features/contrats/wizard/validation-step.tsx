"use client";

// Step 5 « Validation »: the checks as they really stand (each missing one links to its field), the
// recap, how the signatures will be collected (this device, or a link valid 7 days the school
// passes on itself) and « J'ai relu », which vouches for one version of the contract: the box
// clears itself when the content changes. The API checks everything again before freezing it.

import { useActionState, useId, useState } from "react";
import Link from "next/link";
import { ArrowRight, Lock, PenLine, Send, TabletSmartphone } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { SubmitButton } from "@/components/ui/submit-button";
import { toEuros } from "@/lib/billing-amounts";
import { cn } from "@/lib/cn";
import { CONCLUSION_MODE_LABELS, CONCLUSION_REQUIRED, CONTRACT_PAYMENT_METHOD_LABELS, NEPH_STATUS_LABELS, REMOTE_SIGNATURE_DAYS, SPLIT_LABELS } from "@/lib/contract-rules";
import { formatCurrency, formatDate, formatHours, formatTime } from "@/lib/format";
import { drivingDetail } from "@/lib/quote-rules";
import type { ContractDetail, ContractMention, ContractSignatureChannel, TrainingContract } from "@/lib/types";
import { INITIAL_CONTRACT_STATE } from "../action-state";
import { submitForSignatureAction } from "../actions";
import { contractHref, rubricAnchor } from "../meta";
import { ConclusionPicker, useConclusion } from "./conclusion-picker";
import { RevertButton } from "./control-step";
import { ActionMessage, ChoiceCards, StepLink, useFocusOnError } from "./form-bits";

type Check = { label: string; ok: boolean; href: string };

/** The school's mentions, in the client's three groups; anything else is identity. */
const MENTION_GROUPS: Array<{ label: string; has: (key: string) => boolean }> = [
  { label: "Auto-école", has: (k) => k === "agrement" },
  { label: "Identité et assurance de l'établissement", has: (k) => !["agrement", "garantie_financiere", "mediateur"].includes(k) },
  { label: "Mentions et annexes de formation", has: (k) => k === "garantie_financiere" || k === "mediateur" },
];

function checksOf(contract: TrainingContract, mentions: ContractMention[]): Check[] {
  return contract.completeness.rubrics.flatMap((r): Check[] => {
    if (!r.applicable) return [];
    // The accepted schedule is kept: say what is really missing (« moyen de paiement »).
    const label = r.id === "echeancier" && r.missing.length > 0 ? `${r.label} : ${r.missing.join(", ").toLowerCase()}` : r.label;
    if (r.id !== "auto_ecole") return [{ label, ok: r.complete, href: contractHref(contract.id, r.step, rubricAnchor(r.id)) }];
    return MENTION_GROUPS.map((group) => {
      const missing = mentions.find((m) => m.required && !m.ok && group.has(m.key));
      return { label: group.label, ok: !missing, href: contractHref(contract.id, r.step, missing ? `mention-${missing.key}` : rubricAnchor(r.id)) };
    });
  });
}

/** « À compléter avant la signature »: one link per check still missing. */
export function MissingLinks({ contract, mentions, reread = false }: { contract: TrainingContract; mentions: ContractMention[]; /** Step 6: the contract is still to be reread at step 5. */ reread?: boolean }) {
  const links = checksOf(contract, mentions).filter((c) => !c.ok);
  if (reread) links.push({ label: "Relecture du contrat", ok: false, href: contractHref(contract.id, "validation") });
  if (links.length === 0) return null;
  return (
    <section aria-label="À compléter avant la signature" className="rounded-xl border border-warning/35 bg-warning-soft p-3">
      <h3 className="text-sm font-semibold text-warning">À compléter avant la signature</h3>
      <ul className="mt-2 flex flex-wrap gap-2">
        {links.map((l) => (
          <li key={l.label}>
            <Link href={l.href} className="az-btn border border-line-strong bg-surface text-brand hover:bg-subtle">
              {l.label}
              <ArrowRight className="size-3.5" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Recap({ contract, onEditConclusion }: { contract: TrainingContract; /** « Modifier » the mode of conclusion right here. */ onEditConclusion?: () => void }) {
  const { student, formula, evaluation, payment } = contract;
  const todo = <span className="rounded bg-warning-soft px-1.5 text-warning">À compléter</span>;
  const first = payment.instalments[0];
  const rows = [
    {
      label: "Candidat",
      value: `${student.firstName} ${student.lastName} (${student.isMinor ? "Mineur" : "Majeur"} ${student.age} ans — ${student.neph ? "NEPH attribué" : NEPH_STATUS_LABELS[student.nephStatus]})`,
    },
    { label: "Formule", value: formula?.name ?? todo },
    {
      label: "Volume évalué / inclus",
      value: (
        <>
          {evaluation ? `${formatHours(evaluation.hours)} évaluées` : todo} / {formula ? `${drivingDetail(formula.lines)} au contrat` : todo}
        </>
      ),
    },
    { label: "Montant total TTC", value: formula ? <span className="text-brand">{formatCurrency(toEuros(formula.totals.totalTtc))}</span> : todo },
    {
      label: "Échéancier",
      value:
        payment.split && first
          ? `${SPLIT_LABELS[payment.split]} (${formatCurrency(toEuros(first.amount))} à la signature)${payment.method ? ` · ${CONTRACT_PAYMENT_METHOD_LABELS[payment.method]}` : ""}`
          : todo,
    },
    {
      label: "Mode de conclusion",
      value: contract.conclusionMode ? (
        <>
          {CONCLUSION_MODE_LABELS[contract.conclusionMode]}
          {contract.withdrawalApplicable && " · rétractation 14 jours"}
          {onEditConclusion && (
            <button type="button" onClick={onEditConclusion} className="ml-2 font-semibold text-brand underline-offset-2 hover:underline">
              Modifier<span className="sr-only"> le mode de conclusion</span>
            </button>
          )}
        </>
      ) : (
        todo
      ),
    },
    ...(contract.compliance?.place ? [{ label: "Lieu", value: contract.compliance.place }] : []),
    { label: "Signataires", value: ["L'auto-école", `${student.firstName} ${student.lastName}`, ...(student.isMinor ? [contract.guardian?.name ?? "Représentant légal"] : [])].join(", ") },
  ];
  return (
    <dl className="divide-y divide-line rounded-xl border border-line bg-subtle/40 px-3.5 text-[13px]">
      {rows.map((row) => (
        <div key={row.label} className="flex items-baseline justify-between gap-4 py-2">
          <dt className="shrink-0 text-ink-muted">{row.label}</dt>
          <dd className="min-w-0 text-right font-semibold text-ink tabular-nums">{row.value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function ValidationStep({ detail, previousHref }: { detail: ContractDetail; previousHref: string | null }) {
  const { contract, can, mentions, version, remoteRefusal } = detail;
  const [state, formAction] = useActionState(submitForSignatureAction, INITIAL_CONTRACT_STATE);
  const { formRef, alertRef } = useFocusOnError(state);
  const [channel, setChannel] = useState<ContractSignatureChannel>("face_a_face");
  const [rereadVersion, setRereadVersion] = useState<string | null>(null);
  const conclusion = useConclusion(contract);
  const [editingConclusion, setEditingConclusion] = useState(false);
  const reasonId = useId();

  const draft = contract.status === "brouillon";
  const frozen = contract.status === "a_signer" || contract.status === "signe_verrouille";
  const checks = checksOf(contract, mentions);
  const todo = checks.filter((c) => !c.ok);
  const missing = todo.length;
  const reread = draft ? rereadVersion === version : frozen;
  const { student, guardian } = contract;
  const badges = (blocked: boolean) => (
    <Badge tone={blocked ? "warning" : "success"}>
      {checks.length - missing + (reread ? 1 : 0)}/{checks.length + 1} contrôles conformes · {student.isMinor ? 3 : 2} signatures requises
    </Badge>
  );

  if (!draft) {
    return (
      <div className="space-y-4">
        {badges(missing > 0 || !reread)}
        <Recap contract={contract} />
        {contract.status === "a_signer" && (
          <section aria-labelledby="contrat-fige-titre" className="rounded-xl border border-info/25 bg-info-soft p-3.5">
            <h3 id="contrat-fige-titre" className="flex items-center gap-2 text-sm font-bold text-ink">
              <Lock className="size-4 text-info" aria-hidden />
              Contenu figé pour la signature
            </h3>
            <p className="mt-1 text-[13px] text-ink-muted">
              {contract.submittedAt && `Relu et validé le ${formatDate(contract.submittedAt)} à ${formatTime(contract.submittedAt)}. `}
              Pour corriger le contrat, revenez au brouillon : les signatures déjà recueillies sont effacées et les liens annulés.
            </p>
            {can.revert && <RevertButton contractId={contract.id} signed={contract.signers.filter((s) => s.signature).length} className="mt-3" />}
          </section>
        )}
      </div>
    );
  }

  const reason = !can.edit
    ? "Votre espace est en lecture seule : la signature reprendra après régularisation."
    : conclusion.failed
      ? "Le mode de conclusion n'est pas enregistré : réessayez avant de continuer."
      : conclusion.saving
        ? "Enregistrement du mode de conclusion…"
        : missing === 1 && !contract.conclusionMode
          ? CONCLUSION_REQUIRED
          : missing > 0
            ? `À compléter avant de continuer : ${todo.map((c) => c.label.toLowerCase()).join(", ")}.`
            : !reread
              ? "Relisez le contrat, puis cochez la case ci-dessus pour continuer."
              : null;
  const recipients = [student.email, ...(student.isMinor && guardian ? [guardian.email] : [])].filter(Boolean).join(" et ");

  return (
    <form ref={formRef} key={state.attempt ?? 0} action={formAction} className="space-y-4" noValidate>
      <input type="hidden" name="contractId" value={contract.id} />
      <input type="hidden" name="version" value={rereadVersion ?? ""} />
      {badges(reason !== null)}
      <ActionMessage state={state} alertRef={alertRef} />
      <Recap contract={contract} onEditConclusion={can.edit ? () => setEditingConclusion((open) => !open) : undefined} />
      <MissingLinks contract={contract} mentions={mentions} />
      {(!contract.conclusionMode || editingConclusion || conclusion.failed) && (
        <ConclusionPicker conclusion={conclusion} editable={can.edit} suggestRemote={contract.quote?.remoteSale === true} />
      )}

      <ChoiceCards<ContractSignatureChannel>
        name="channel"
        legend="Canal de recueil des signatures"
        disabled={!can.edit}
        value={channel}
        onChange={setChannel}
        options={[
          {
            value: "face_a_face",
            label: "Signature immédiate sur tablette (face-à-face)",
            icon: <TabletSmartphone className="size-4" aria-hidden />,
            hint: "Ouverture des pavés de signature tactile en présence du gérant.",
          },
          {
            value: "distance",
            label: "Lien de signature à distance",
            icon: <Send className="size-4" aria-hidden />,
            hint: `Un lien sécurisé (valable ${REMOTE_SIGNATURE_DAYS} jours) est créé pour ${recipients || "l'élève"}. Vous le transmettez vous-même par e-mail ou SMS.`,
            disabled: remoteRefusal !== null,
            disabledReason: remoteRefusal ?? undefined,
          },
        ]}
      />

      <label className={cn("flex min-h-(--button-height) items-center gap-3 rounded-xl border border-brand/25 bg-brand-soft/50 px-3.5 py-2 text-[13px] font-semibold text-ink", can.edit ? "cursor-pointer" : "opacity-60")}>
        <input
          type="checkbox"
          name="reread"
          value="1"
          checked={reread}
          onChange={(e) => setRereadVersion(e.target.checked ? version : null)}
          disabled={!can.edit}
          className="size-4.5 shrink-0 accent-brand"
        />
        <span>
          J&apos;ai relu le contrat et ses annexes (aperçu<span className="max-xl:hidden"> à droite</span>
          <span className="xl:hidden"> du contrat</span>).
        </span>
      </label>

      <div className="space-y-2 border-t border-line pt-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <StepLink href={previousHref} />
          <SubmitButton disabled={reason !== null} aria-describedby={reason ? reasonId : undefined} className="ml-auto bg-vif! hover:bg-brand!" icon={<PenLine className="size-4" aria-hidden />}>
            Valider le contrat &amp; lancer la signature
          </SubmitButton>
        </div>
        {reason && (
          <p id={reasonId} className="text-right text-[13px] text-ink-muted">
            {reason}
          </p>
        )}
      </div>
    </form>
  );
}
