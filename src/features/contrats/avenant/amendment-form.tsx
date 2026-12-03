"use client";

// « Proposer un avenant » / its draft (C10): the type (hours added at the contract's extra hour
// price, a new schedule of what is left to pay, or free lines), its object, its lines, how it is
// paid, and the live preview of what it changes. « Enregistrer le brouillon » or « Passer à la
// signature » (same signers as the contract). The API checks everything again.

import { useActionState, useRef, useState } from "react";
import { ArrowRight, CalendarRange, Clock, ListPlus, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, inputStyles } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { TotalsSummary } from "@/features/administratif/totals";
import { centsToInput, formatVatRate, parseEuros, parseQuantity, quantityToInput, toEuros, VAT_RATES } from "@/lib/billing-amounts";
import {
  buildSchedule,
  CONTRACT_PAYMENT_METHOD_LABELS,
  CONTRACT_PAYMENT_METHODS,
  CONTRACT_SPLITS,
  contractLines,
  drivingHoursOf,
  FOLLOW_UP_LABELS,
  FOLLOW_UPS,
  LINE_UNIT_LABELS,
  LINE_UNITS,
  SPLIT_LABELS,
} from "@/lib/contract-rules";
import { cn } from "@/lib/cn";
import { formatCurrency, formatHours } from "@/lib/format";
import type { ContractAmendment, ContractAmendmentKind, ContractFollowUp, ContractPaymentMethod, ContractSplit, LineUnit } from "@/lib/types";
import { INITIAL_CONTRACT_STATE } from "../action-state";
import { AMENDMENT_KIND_LABELS } from "../document/meta";
import { ActionMessage, ChoiceCards, useFocusOnError } from "../wizard/form-bits";
import { SubSection } from "../wizard/step-frame";
import { saveAmendmentAction } from "./actions";
import { DeltaPreview } from "./delta-preview";
import type { AmendmentBase } from "./meta";

type LineDraft = { key: string; label: string; quantity: string; unit: LineUnit; price: string; vat: string; driving: boolean };

const cellInput = cn(inputStyles, "h-11 px-3 text-base sm:text-sm");
const euros = (cents: number) => formatCurrency(toEuros(cents));

const REASON_PLACEHOLDERS: Record<ContractAmendmentKind, string> = {
  ajout_heures: "Ajout de 5 h de conduite avant la présentation à l'examen",
  echeancier: "Report des échéances restantes à la demande de l'élève",
  lignes_libres: "Présentation supplémentaire à l'examen pratique",
};

export function AmendmentForm({
  contractId,
  amendment,
  base,
  today,
}: {
  contractId: string;
  /** The draft to edit; null: a new proposal. */
  amendment: ContractAmendment | null;
  base: AmendmentBase;
  /** Paris day "YYYY-MM-DD" from the API (base of the schedule preview). */
  today: string;
}) {
  const [state, formAction] = useActionState(saveAmendmentAction, INITIAL_CONTRACT_STATE);
  const { formRef, alertRef } = useFocusOnError(state);
  const errors = state.status === "error" ? (state.fieldErrors ?? {}) : {};
  const counter = useRef(0);
  const newKey = () => `l${++counter.current}`;

  const nothingLeft = base.remaining.amount <= 0;
  const [kind, setKind] = useState<ContractAmendmentKind | null>(amendment?.kind ?? null);
  const [reason, setReason] = useState(amendment?.reason ?? "");
  const [hours, setHours] = useState(amendment?.kind === "ajout_heures" ? quantityToInput(amendment.drivingHours) : "");
  const [lines, setLines] = useState<LineDraft[]>(() =>
    amendment?.kind === "lignes_libres"
      ? amendment.lines.map((l, i) => ({
          key: `initiale-${i}`,
          label: l.label,
          quantity: quantityToInput(l.quantity),
          unit: l.unit,
          price: centsToInput(l.unitPriceHt),
          vat: String(l.vatRate),
          driving: l.driving,
        }))
      : [{ key: "initiale-0", label: "", quantity: "1", unit: "prestation", price: "", vat: "2000", driving: false }],
  );
  const [split, setSplit] = useState<ContractSplit>(amendment?.payment.split ?? 1);
  const [method, setMethod] = useState<ContractPaymentMethod>(amendment?.payment.method ?? base.method);
  const [followUp, setFollowUp] = useState<ContractFollowUp>(amendment?.payment.followUp ?? base.followUp);

  // Live preview, with the same rules as the API (contract-rules).
  const hoursValue = parseQuantity(hours) ?? 0;
  const inputs =
    kind === "ajout_heures"
      ? hoursValue > 0
        ? [{ label: "Heures de conduite supplémentaires", quantity: hoursValue, unit: "heure" as LineUnit, unitPriceHt: base.extraHour.priceHt, vatRate: base.extraHour.vatRate, driving: true }]
        : []
      : kind === "lignes_libres"
        ? lines.map((l) => ({
            label: l.label,
            quantity: parseQuantity(l.quantity) ?? 0,
            unit: l.unit,
            unitPriceHt: parseEuros(l.price) ?? 0,
            vatRate: Number(l.vat) || 0,
            driving: l.driving && l.unit === "heure",
          }))
        : [];
  const preview = contractLines(inputs);
  const addHours = drivingHoursOf(inputs);
  const scheduleTotal = kind === "echeancier" ? base.remaining.amount : preview.totals.totalTtc;
  const scheduleHours = kind === "echeancier" ? base.remaining.hours : addHours;
  const schedule = kind && scheduleTotal > 0 ? buildSchedule(scheduleTotal, scheduleHours, split, today) : [];
  const update = (key: string, patch: Partial<LineDraft>) => setLines((all) => all.map((l) => (l.key === key ? { ...l, ...patch } : l)));

  const payload = JSON.stringify({
    kind,
    reason,
    ...(kind === "ajout_heures" ? { hours } : {}),
    ...(kind === "lignes_libres"
      ? { lines: lines.map((l) => ({ label: l.label, quantity: l.quantity, unit: l.unit, unitPriceHt: l.price, vatRate: l.vat, driving: l.driving && l.unit === "heure" })) }
      : {}),
    payment: { split, method, followUp },
  });

  return (
    <form ref={formRef} key={state.attempt ?? 0} action={formAction} className="space-y-8" noValidate>
      <input type="hidden" name="contractId" value={contractId} />
      {amendment && <input type="hidden" name="amendmentId" value={amendment.id} />}
      <input type="hidden" name="payload" value={payload} />
      <ActionMessage state={state} alertRef={alertRef} />

      <SubSection
        title="Type d'avenant"
        description={amendment ? "Le type d'un avenant ne change plus une fois proposé : abandonnez-le pour en proposer un autre." : "Le contrat signé ne change pas : l'avenant s'y ajoute, signé et scellé de la même façon."}
      >
        <ChoiceCards<ContractAmendmentKind>
          name="kind-choice"
          legend="Ce que change l'avenant"
          required
          columns={3}
          value={kind}
          onChange={setKind}
          disabled={amendment !== null}
          error={errors.kind}
          options={[
            {
              value: "ajout_heures",
              label: AMENDMENT_KIND_LABELS.ajout_heures,
              icon: <Clock className="size-4 text-brand" aria-hidden />,
              hint: `N heures au tarif hors forfait du contrat : ${euros(base.extraHour.priceTtc)} TTC l'heure.`,
            },
            {
              value: "echeancier",
              label: AMENDMENT_KIND_LABELS.echeancier,
              icon: <CalendarRange className="size-4 text-brand" aria-hidden />,
              hint: `Nouveau calendrier du reste à payer : ${euros(base.remaining.amount)}.`,
              disabled: nothingLeft && amendment?.kind !== "echeancier",
              disabledReason: "Toutes les échéances sont réglées.",
            },
            {
              value: "lignes_libres",
              label: AMENDMENT_KIND_LABELS.lignes_libres,
              icon: <ListPlus className="size-4 text-brand" aria-hidden />,
              hint: "Lignes au choix : présentation à l'examen, pack, frais…",
            },
          ]}
        />
      </SubSection>

      {kind && (
        <>
          <SubSection title="Objet" description="Imprimé dans le document, sous la référence de l'avenant.">
            <Field label="Objet de l'avenant" error={errors.reason} required hint="De 3 à 300 caractères." className="max-w-2xl">
              {({ id, describedBy, invalid }) => (
                <textarea
                  id={id}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  rows={2}
                  maxLength={300}
                  placeholder={REASON_PLACEHOLDERS[kind]}
                  aria-describedby={describedBy}
                  aria-invalid={invalid || undefined}
                  className={cn(inputStyles, "h-auto py-3 leading-relaxed")}
                />
              )}
            </Field>
          </SubSection>

          {kind === "ajout_heures" && (
            <SubSection title="Heures ajoutées" description="Ajoutées au forfait de l'élève à la dernière signature.">
              <div className="grid gap-4 sm:grid-cols-[12rem_minmax(0,1fr)] sm:items-start">
                <Field label="Heures de conduite" error={errors.hours} required hint="Par demi-heure, de 0,5 à 80 h.">
                  {({ id, describedBy, invalid }) => (
                    <input
                      id={id}
                      value={hours}
                      onChange={(e) => setHours(e.target.value)}
                      inputMode="decimal"
                      placeholder="5"
                      aria-describedby={describedBy}
                      aria-invalid={invalid || undefined}
                      className={cn(inputStyles, "tabular-nums")}
                    />
                  )}
                </Field>
                <div className="rounded-2xl border border-line bg-subtle/40 p-4 text-sm sm:mt-7">
                  <p className="text-ink-muted">
                    {formatHours(hoursValue)} × {euros(base.extraHour.priceHt)} HT (TVA {formatVatRate(base.extraHour.vatRate)}), tarif hors forfait du contrat {base.reference}.
                  </p>
                  <p className="mt-1 text-base font-bold text-ink tabular-nums">{euros(preview.totals.totalTtc)} TTC</p>
                </div>
              </div>
            </SubSection>
          )}

          {kind === "lignes_libres" && (
            <SubSection title="Prestations de l'avenant" description="Numérotées A.1, A.2… dans le document. Une ligne « Conduite » ajoute ses heures au forfait.">
              {errors.lines && <p className="text-sm font-semibold text-danger">{errors.lines}</p>}
              <ol aria-label="Prestations de l'avenant" className="space-y-3">
                {lines.map((line, i) => {
                  const err = (field: string) => errors[`lines.${i}.${field}`];
                  const n = i + 1;
                  return (
                    <li key={line.key} className="rounded-2xl border border-line bg-subtle/40 p-3.5 sm:p-4">
                      <div className="flex items-start gap-2">
                        <div className="min-w-0 flex-1">
                          <label htmlFor={`${line.key}-label`} className="mb-1 block text-xs font-semibold text-ink-muted">
                            Ligne {n} · Désignation
                          </label>
                          <input
                            id={`${line.key}-label`}
                            value={line.label}
                            onChange={(e) => update(line.key, { label: e.target.value })}
                            maxLength={120}
                            placeholder="Présentation supplémentaire à l'examen"
                            aria-invalid={err("label") ? true : undefined}
                            aria-describedby={err("label") ? `${line.key}-label-err` : undefined}
                            className={cellInput}
                          />
                          {err("label") && (
                            <p id={`${line.key}-label-err`} className="mt-1 text-xs font-semibold text-danger">
                              {err("label")}
                            </p>
                          )}
                        </div>
                        {lines.length > 1 && (
                          <Button
                            variant="danger-ghost"
                            className="mt-5 shrink-0 px-3"
                            onClick={() => setLines((all) => all.filter((l) => l.key !== line.key))}
                            icon={<Trash2 className="size-4" aria-hidden />}
                          >
                            <span className="sr-only sm:not-sr-only">Retirer</span>
                            <span className="sr-only"> la ligne {n}</span>
                          </Button>
                        )}
                      </div>
                      <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-3 sm:grid-cols-3 xl:grid-cols-[5.5rem_8.5rem_7rem_6rem_minmax(0,1fr)]">
                        <div>
                          <label htmlFor={`${line.key}-qty`} className="mb-1 block text-xs font-semibold text-ink-muted">
                            Quantité
                          </label>
                          <input
                            id={`${line.key}-qty`}
                            value={line.quantity}
                            onChange={(e) => update(line.key, { quantity: e.target.value })}
                            inputMode="decimal"
                            aria-invalid={err("quantity") ? true : undefined}
                            aria-describedby={err("quantity") ? `${line.key}-qty-err` : undefined}
                            className={cn(cellInput, "tabular-nums")}
                          />
                          {err("quantity") && (
                            <p id={`${line.key}-qty-err`} className="mt-1 text-xs font-semibold text-danger">
                              {err("quantity")}
                            </p>
                          )}
                        </div>
                        <div>
                          <label htmlFor={`${line.key}-unit`} className="mb-1 block text-xs font-semibold text-ink-muted">
                            Unité
                          </label>
                          <select
                            id={`${line.key}-unit`}
                            value={line.unit}
                            onChange={(e) => update(line.key, { unit: e.target.value as LineUnit, driving: e.target.value === "heure" ? line.driving : false })}
                            aria-invalid={err("unit") ? true : undefined}
                            aria-describedby={err("unit") ? `${line.key}-unit-err` : undefined}
                            className={cn(cellInput, "pr-7")}
                          >
                            {LINE_UNITS.map((u) => (
                              <option key={u} value={u}>
                                {LINE_UNIT_LABELS[u]}
                              </option>
                            ))}
                          </select>
                          {err("unit") && (
                            <p id={`${line.key}-unit-err`} className="mt-1 text-xs font-semibold text-danger">
                              {err("unit")}
                            </p>
                          )}
                        </div>
                        <div>
                          <label htmlFor={`${line.key}-price`} className="mb-1 block text-xs font-semibold text-ink-muted">
                            Prix unit. HT (€)
                          </label>
                          <input
                            id={`${line.key}-price`}
                            value={line.price}
                            onChange={(e) => update(line.key, { price: e.target.value })}
                            inputMode="decimal"
                            placeholder="45,00"
                            aria-invalid={err("unitPriceHt") ? true : undefined}
                            aria-describedby={err("unitPriceHt") ? `${line.key}-price-err` : undefined}
                            className={cn(cellInput, "tabular-nums")}
                          />
                          {err("unitPriceHt") && (
                            <p id={`${line.key}-price-err`} className="mt-1 text-xs font-semibold text-danger">
                              {err("unitPriceHt")}
                            </p>
                          )}
                        </div>
                        <div>
                          <label htmlFor={`${line.key}-vat`} className="mb-1 block text-xs font-semibold text-ink-muted">
                            TVA
                          </label>
                          <select id={`${line.key}-vat`} value={line.vat} onChange={(e) => update(line.key, { vat: e.target.value })} className={cn(cellInput, "pr-7")}>
                            {VAT_RATES.map((rate) => (
                              <option key={rate} value={rate}>
                                {formatVatRate(rate)}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="col-span-2 flex flex-wrap items-end justify-between gap-3 sm:col-span-2 xl:col-span-1">
                          <label
                            className={cn(
                              "flex h-11 items-center gap-2 rounded-xl border px-3 text-sm font-semibold",
                              line.driving ? "border-brand/40 bg-brand-soft/60 text-ink" : "border-line-strong bg-surface text-ink-muted",
                              line.unit !== "heure" ? "cursor-not-allowed opacity-60" : "cursor-pointer",
                            )}
                          >
                            <input
                              type="checkbox"
                              checked={line.driving}
                              onChange={(e) => update(line.key, { driving: e.target.checked })}
                              disabled={line.unit !== "heure"}
                              className="size-4.5 accent-brand"
                            />
                            Conduite
                            <span className="sr-only">, ligne {n}</span>
                          </label>
                          <p className="text-right text-sm text-ink-muted">
                            <span className="block text-xs font-semibold">Total TTC</span>
                            <span className="text-base font-bold text-ink tabular-nums">{euros(preview.lines[i]?.totalTtc ?? 0)}</span>
                          </p>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ol>
              <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                <Button
                  variant="secondary"
                  icon={<Plus className="size-4" aria-hidden />}
                  onClick={() => setLines((all) => [...all, { key: newKey(), label: "", quantity: "1", unit: "prestation", price: "", vat: "2000", driving: false }])}
                >
                  Ajouter une prestation
                </Button>
                <TotalsSummary totals={preview.totals} className="w-full rounded-2xl border border-line p-4 sm:w-72" />
              </div>
            </SubSection>
          )}

          {kind === "echeancier" && (
            <SubSection title="Reste à payer" description="Les échéances non payées du contrat et de ses avenants sont remplacées par le nouveau calendrier.">
              <p className="rounded-2xl border border-line bg-subtle/40 p-4 text-sm text-ink-muted">
                <span className="block text-2xl font-extrabold tracking-[-0.02em] text-ink tabular-nums">{euros(base.remaining.amount)}</span>
                sur {base.remaining.count} échéance{base.remaining.count > 1 ? "s" : ""} non payée{base.remaining.count > 1 ? "s" : ""} ({formatHours(base.remaining.hours)} de conduite financées).
              </p>
            </SubSection>
          )}

          <SubSection title={kind === "echeancier" ? "Nouveau calendrier" : "Règlement de l'avenant"} description="Première échéance à la signature, puis J+30, J+60, J+90.">
            <div className="space-y-5">
              <ChoiceCards<string>
                name="split-choice"
                legend="Fractionnement"
                required
                columns={4}
                value={String(split)}
                onChange={(v) => setSplit(Number(v) as ContractSplit)}
                error={errors["payment.split"]}
                options={CONTRACT_SPLITS.map((s) => ({ value: String(s), label: SPLIT_LABELS[s] }))}
              />
              <ChoiceCards<ContractPaymentMethod>
                name="method-choice"
                legend="Moyen de paiement"
                required
                columns={4}
                value={method}
                onChange={(v) => {
                  setMethod(v);
                  if (v !== "carte" && followUp === "prelevement_auto") setFollowUp("lien_relances");
                }}
                error={errors["payment.method"]}
                options={CONTRACT_PAYMENT_METHODS.map((m) => ({ value: m, label: CONTRACT_PAYMENT_METHOD_LABELS[m] }))}
              />
              <ChoiceCards<ContractFollowUp>
                name="follow-up-choice"
                legend="Règle de suivi"
                required
                value={followUp}
                onChange={setFollowUp}
                error={errors["payment.followUp"]}
                options={FOLLOW_UPS.map((f) => ({
                  value: f,
                  label: FOLLOW_UP_LABELS[f],
                  disabled: f === "prelevement_auto" && method !== "carte",
                  disabledReason: "Avec la carte bancaire seulement.",
                }))}
              />
            </div>
          </SubSection>

          <SubSection title="Aperçu de l'avenant" description="Calculé comme le fera l'auto-école à la signature.">
            <DeltaPreview kind={kind} base={base} addHours={addHours} addTotal={kind === "echeancier" ? 0 : preview.totals.totalTtc} schedule={schedule} />
          </SubSection>

          <div className="flex flex-col-reverse gap-2 border-t border-line pt-5 sm:flex-row sm:justify-end">
            <SubmitButton name="intent" value="brouillon" variant="secondary">
              Enregistrer le brouillon
            </SubmitButton>
            <SubmitButton name="intent" value="signer" icon={<ArrowRight className="size-4" aria-hidden />}>
              Passer à la signature
            </SubmitButton>
          </div>
        </>
      )}
    </form>
  );
}
