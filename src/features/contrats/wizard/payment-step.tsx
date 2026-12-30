"use client";

// Step 3 « Échéancier »: fractionnement (comptant to 4×), moyen (carte via Stripe Connect, virement,
// chèque, espèces), règle de suivi (payment link + reminders by default, automatic debit of the
// card as an option), then the schedule: first instalment at the signature, then J+30, J+60, J+90,
// amounts in cents with the rest of the rounding on the last one. Dates and amounts can be edited;
// « Recalculer » goes back to the computed schedule. The API recomputes and checks everything.

import { useActionState, useState } from "react";
import Link from "next/link";
import { Banknote, CircleCheck, CreditCard, Landmark, HandCoins, Link2, RefreshCw, ScrollText, TriangleAlert, Zap } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { SubmitButton } from "@/components/ui/submit-button";
import { inputStyles } from "@/components/ui/field";
import { centsToInput, parseEuros, toEuros } from "@/lib/billing-amounts";
import {
  buildSchedule,
  CONTRACT_PAYMENT_METHOD_LABELS,
  CONTRACT_PAYMENT_METHODS,
  CONTRACT_SPLITS,
  FOLLOW_UP_LABELS,
  offsetLabel,
  SPLIT_LABELS,
  splitAmounts,
  splitHours,
} from "@/lib/contract-rules";
import { cn } from "@/lib/cn";
import { formatCurrency, formatHours } from "@/lib/format";
import type { ContractFollowUp, ContractPaymentMethod, ContractSplit, TrainingContract } from "@/lib/types";
import { INITIAL_CONTRACT_STATE } from "../action-state";
import { savePaymentStepAction } from "../actions";
import { contractHref, rubricAnchor } from "../meta";
import { ActionMessage, ChoiceCards, StepActions, useFocusOnError } from "./form-bits";
import { SubSection } from "./step-frame";

const METHOD_ICONS: Record<ContractPaymentMethod, typeof CreditCard> = {
  carte: CreditCard,
  virement: Landmark,
  cheque: ScrollText,
  especes: Banknote,
};

const METHOD_HINTS: Record<ContractPaymentMethod, string> = {
  carte: "Payée en ligne par l'élève ou le parent depuis son espace.",
  virement: "Coordonnées bancaires de l'auto-école sur la facture.",
  cheque: "Remis à l'agence, enregistré dans la caisse du jour.",
  especes: "Réglées à l'agence, enregistrées dans la caisse du jour.",
};

type Row = { dueDate: string; amount: string; offsetDays: number | null };

type PaymentStepProps = {
  contract: TrainingContract;
  editable: boolean;
  /** Paris day of the API's now: the schedule starts at the signature, today until then. */
  today: string;
  previousHref: string | null;
};

export function PaymentStep({ contract, editable, today, previousHref }: PaymentStepProps) {
  const [state, formAction] = useActionState(savePaymentStepAction, INITIAL_CONTRACT_STATE);
  const { formRef, alertRef } = useFocusOnError(state);
  const errors = state.status === "error" ? (state.fieldErrors ?? {}) : {};
  const total = contract.formula?.totals.totalTtc ?? 0;
  const hours = contract.formula?.drivingHours ?? 0;
  const saved = contract.payment;

  const preview = (n: ContractSplit): Row[] =>
    buildSchedule(total, hours, n, today).map((i) => ({ dueDate: i.dueDate, amount: centsToInput(i.amount), offsetDays: i.offsetDays }));

  const [split, setSplit] = useState<ContractSplit | null>(saved.split);
  const [method, setMethod] = useState<ContractPaymentMethod | null>(saved.method);
  const [followUp, setFollowUp] = useState<ContractFollowUp>(saved.followUp ?? "lien_relances");
  const [rows, setRows] = useState<Row[]>(() =>
    saved.instalments.length > 0
      ? saved.instalments.map((i) => ({ dueDate: i.dueDate, amount: centsToInput(i.amount), offsetDays: i.offsetDays }))
      : saved.split
        ? preview(saved.split)
        : [],
  );
  // Dates typed by hand, or accepted with the quote, are sent back as they are: only « Recalculer » replaces them.
  const [edited, setEdited] = useState(saved.customDates);

  if (!contract.formula || total <= 0) {
    return (
      <Alert
        tone="info"
        title="Choisissez d'abord la formule et ses prix"
        action={
          <Link href={contractHref(contract.id, "formule")} className="az-btn text-brand underline-offset-2 hover:underline">
            Aller à l&apos;étape 2, Formule & Tarifs
          </Link>
        }
      >
        L&apos;échéancier se calcule sur le total TTC du contrat.
      </Alert>
    );
  }

  const amounts = rows.map((r) => parseEuros(r.amount));
  const sum = amounts.reduce<number>((s, a) => s + (a ?? 0), 0);
  const balanced = rows.length > 0 && amounts.every((a) => a !== null && a > 0) && sum === total;
  const rowHours = balanced ? splitHours(hours, amounts as number[], total) : null;
  const rubric = contract.completeness.rubrics.find((r) => r.id === "echeancier");

  function chooseSplit(n: ContractSplit) {
    setSplit(n);
    setRows(preview(n));
    setEdited(false);
  }

  function chooseMethod(m: ContractPaymentMethod) {
    setMethod(m);
    if (m !== "carte" && followUp === "prelevement_auto") setFollowUp("lien_relances");
  }

  function editRow(index: number, patch: Partial<Row>) {
    setRows((all) => all.map((r, i) => (i === index ? { ...r, ...patch, offsetDays: patch.dueDate !== undefined ? null : r.offsetDays } : r)));
    setEdited(true);
  }

  return (
    <form ref={formRef} key={state.attempt ?? 0} action={formAction} className="space-y-6" noValidate>
      <input type="hidden" name="contractId" value={contract.id} />
      <input type="hidden" name="edited" value={edited ? "1" : ""} />
      <input type="hidden" name="instalments" value={JSON.stringify(rows.map((r) => ({ dueDate: r.dueDate, amount: r.amount })))} />
      <ActionMessage state={state} alertRef={alertRef} />

      {rubric && !rubric.complete && contract.status === "brouillon" && (
        <Alert tone="warning" title="À compléter pour le contrat">
          <ul className="list-disc space-y-0.5 pl-5">
            {rubric.missing.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
        </Alert>
      )}

      <SubSection
        id={rubricAnchor("echeancier")}
        title="Mode de règlement"
        description={
          <>
            Total du contrat : <strong className="font-bold text-ink tabular-nums">{formatCurrency(toEuros(total))} TTC</strong> pour {formatHours(hours)} de conduite.
          </>
        }
      >
        <ChoiceCards<`${ContractSplit}`>
          name="split"
          legend="Fractionnement"
          required
          columns={4}
          filled
          disabled={!editable}
          value={split ? (String(split) as `${ContractSplit}`) : null}
          onChange={(v) => chooseSplit(Number(v) as ContractSplit)}
          error={errors["payment.split"]}
          options={CONTRACT_SPLITS.map((n) => {
            const parts = splitAmounts(total, n);
            return {
              value: String(n) as `${ContractSplit}`,
              label: SPLIT_LABELS[n],
              hint: n === 1 ? formatCurrency(toEuros(total)) : `${n} × ${formatCurrency(toEuros(parts[0]))}${parts[n - 1] !== parts[0] ? " (dernière ajustée)" : ""}`,
            };
          })}
        />
        <ChoiceCards<ContractPaymentMethod>
          name="method"
          legend="Moyen de paiement"
          required
          disabled={!editable}
          value={method}
          onChange={chooseMethod}
          error={errors["payment.method"]}
          options={CONTRACT_PAYMENT_METHODS.map((m) => {
            const Icon = METHOD_ICONS[m];
            return { value: m, label: CONTRACT_PAYMENT_METHOD_LABELS[m], hint: METHOD_HINTS[m], icon: <Icon className="size-4 text-brand" aria-hidden /> };
          })}
        />
        <ChoiceCards<ContractFollowUp>
          name="followUp"
          legend="Règle de suivi"
          required
          disabled={!editable}
          value={followUp}
          onChange={setFollowUp}
          error={errors["payment.followUp"]}
          options={[
            {
              value: "lien_relances",
              label: FOLLOW_UP_LABELS.lien_relances,
              icon: <Link2 className="size-4 text-brand" aria-hidden />,
              badge: <Badge tone="brand">Par défaut</Badge>,
              hint: "Un lien de paiement est envoyé à chaque échéance, puis des relances si elle reste impayée.",
            },
            {
              value: "prelevement_auto",
              label: "Prélèvement automatique de la carte enregistrée",
              icon: <Zap className="size-4 text-brand" aria-hidden />,
              hint: "Stripe Connect débite la carte de l'élève à chaque échéance.",
              disabled: method !== "carte",
              disabledReason: "Uniquement avec la carte bancaire.",
            },
            {
              value: "manuel",
              label: FOLLOW_UP_LABELS.manuel,
              icon: <HandCoins className="size-4 text-brand" aria-hidden />,
              hint: "L'auto-école encaisse à l'agence : aucun lien, rappel ni prélèvement ne part tout seul.",
            },
          ]}
        />
      </SubSection>

      <SubSection
        title="Calendrier des échéances"
        description={
          edited
            ? "Dates fixées, acceptées avec le devis ou modifiées ici : elles ne suivent pas le jour de la signature, sauf si vous recalculez."
            : "1re échéance à la signature, puis tous les 30 jours. Dates provisoires : elles suivent le jour de la signature tant que vous ne les modifiez pas."
        }
        aside={
          editable && split ? (
            <SubmitButton
              name="intent"
              value="recalculer"
              variant="secondary"
              icon={<RefreshCw className="size-4" aria-hidden />}
              onClick={() => {
                setRows(preview(split));
                setEdited(false);
              }}
            >
              Recalculer
            </SubmitButton>
          ) : undefined
        }
      >
        {rows.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-line-strong px-4 py-6 text-center text-sm text-ink-muted">Choisissez le fractionnement pour calculer l&apos;échéancier.</p>
        ) : (
          <>
            <ol className="space-y-2.5">
              {rows.map((row, i) => {
                const dateError = errors[`payment.instalments.${i}.dueDate`];
                const amountError = errors[`payment.instalments.${i}.amount`];
                const when = offsetLabel(row.offsetDays) ?? "Date fixée";
                return (
                  <li key={i} className="grid grid-cols-2 items-start gap-3 rounded-2xl border border-line bg-subtle/40 p-3 @2xl:grid-cols-[minmax(0,10rem)_minmax(0,1fr)_minmax(0,1fr)_7rem] @2xl:items-end">
                    <p className="col-span-2 @2xl:col-span-1 @2xl:self-center">
                      <span className="block font-bold text-ink">
                        Échéance {i + 1}/{rows.length}
                      </span>
                      <span className="block text-sm text-ink-muted">{when}</span>
                    </p>
                    <div>
                      <label htmlFor={`echeance-${i}-date`} className="mb-1 block text-xs font-semibold text-ink-muted">
                        Date<span className="sr-only">, échéance {i + 1}</span>
                      </label>
                      <input
                        id={`echeance-${i}-date`}
                        type="date"
                        value={row.dueDate}
                        onChange={(e) => editRow(i, { dueDate: e.target.value })}
                        disabled={!editable}
                        aria-invalid={dateError ? true : undefined}
                        aria-describedby={dateError ? `echeance-${i}-date-err` : undefined}
                        className={cn(inputStyles, "h-(--button-height)")}
                      />
                      {dateError && (
                        <p id={`echeance-${i}-date-err`} className="mt-1 text-xs font-semibold text-danger">
                          {dateError}
                        </p>
                      )}
                    </div>
                    <div>
                      <label htmlFor={`echeance-${i}-montant`} className="mb-1 block text-xs font-semibold text-ink-muted">
                        Montant TTC (€)<span className="sr-only">, échéance {i + 1}</span>
                      </label>
                      <input
                        id={`echeance-${i}-montant`}
                        value={row.amount}
                        inputMode="decimal"
                        onChange={(e) => editRow(i, { amount: e.target.value })}
                        disabled={!editable}
                        aria-invalid={amountError ? true : undefined}
                        aria-describedby={amountError ? `echeance-${i}-montant-err` : undefined}
                        className={cn(inputStyles, "h-(--button-height) tabular-nums")}
                      />
                      {amountError && (
                        <p id={`echeance-${i}-montant-err`} className="mt-1 text-xs font-semibold text-danger">
                          {amountError}
                        </p>
                      )}
                    </div>
                    <p className="col-span-2 text-sm text-ink-muted @2xl:col-span-1 @2xl:pb-3 @2xl:text-right">
                      {rowHours ? <>finance {formatHours(rowHours[i])}</> : "—"}
                    </p>
                  </li>
                );
              })}
            </ol>
            <p
              className={cn(
                "flex flex-wrap items-center gap-2 rounded-xl px-3.5 py-3 text-sm font-semibold",
                balanced ? "bg-success-soft text-success" : "bg-warning-soft text-warning",
              )}
            >
              {balanced ? <CircleCheck className="size-4" aria-hidden /> : <TriangleAlert className="size-4" aria-hidden />}
              Total des échéances : <span className="tabular-nums">{formatCurrency(toEuros(sum))}</span> sur {formatCurrency(toEuros(total))}
              {!balanced && " — corrigez les montants ou recalculez."}
            </p>
            {errors["payment.instalments"] && (
              <p role="alert" className="text-sm font-semibold text-danger">
                {errors["payment.instalments"]}
              </p>
            )}
          </>
        )}
      </SubSection>

      {editable && <StepActions previousHref={previousHref} next="controle" />}
    </form>
  );
}
