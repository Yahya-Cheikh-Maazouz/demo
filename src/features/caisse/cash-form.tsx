"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { Info } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Field, inputStyles } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { PAYMENT_METHOD_META } from "@/features/paiements/payment-meta";
import { cn } from "@/lib/cn";
import { formatCurrency, formatDateShort } from "@/lib/format";
import type { CashMethod, Installment } from "@/lib/types";
import { INITIAL_CASH_STATE } from "./action-state";
import { recordCashAction } from "./actions";

const METHODS: CashMethod[] = ["especes", "cheque", "carte", "virement"];

type CashFormProps = {
  students: Array<{ id: string; name: string }>;
  /** Unpaid instalments by student, the earliest first. */
  installments: Record<string, Installment[]>;
  now: string;
  /** Student opened from their file (?eleve=…). */
  defaultStudentId?: string;
  hourlyRate: number;
  threshold: number;
  /** Without "caisse.valider", entries above the threshold wait for the gérant. */
  needsValidationAbove: boolean;
};

const toText = (value: number) => String(value).replace(".", ",");
/** Part of `hours`, sold at `price`, bought with `amount`; rounded down to the half hour. */
const hoursFor = (amount: number, hours: number, price: number) => Math.floor(((amount * hours) / price) * 2 + 1e-9) / 2;

/** New payment taken at the agency. Fields are controlled so they survive a validation error. */
export function CashForm({ students, installments, now, defaultStudentId, hourlyRate, threshold, needsValidationAbove }: CashFormProps) {
  const [state, formAction] = useActionState(recordCashAction, INITIAL_CASH_STATE);
  const [studentId, setStudentId] = useState(defaultStudentId ?? "");
  // null: not touched, the form proposes the value.
  const [installmentId, setInstallmentId] = useState<string | null>(null);
  const [typedAmount, setAmount] = useState<string | null>(null);
  const [method, setMethod] = useState<CashMethod>("especes");
  const [typedHours, setHours] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const amountRef = useRef<HTMLInputElement>(null);

  // After a recorded entry, start from a clean form (the student stays selected for a second
  // payment). Adjusting state while rendering, when the action result changes, avoids an effect.
  const [handledState, setHandledState] = useState(state);
  const restart = () => {
    setInstallmentId(null);
    setAmount(null);
    setHours(null);
  };
  if (state !== handledState) {
    setHandledState(state);
    if (state.status === "success") {
      restart();
      setNote("");
    }
  }
  useEffect(() => {
    if (state.status === "success") amountRef.current?.focus();
  }, [state]);

  // A late instalment is what the student most likely comes to pay.
  const open = installments[studentId] ?? [];
  const installment = installmentId === null ? open.find((i) => i.dueAt < now) : open.find((i) => i.id === installmentId);
  const amount = typedAmount ?? (installment ? toText(installment.amount) : "");
  const numericAmount = Number(amount.replace(/[\s €]/g, "").replace(",", "."));
  const proposedHours = numericAmount > 0 ? toText(installment ? hoursFor(numericAmount, installment.hours, installment.amount) : hoursFor(numericAmount, 1, hourlyRate)) : "";
  const hours = typedHours ?? proposedHours;
  const overThreshold = needsValidationAbove && Number.isFinite(numericAmount) && numericAmount > threshold;
  const errors = state.status === "error" ? state.fieldErrors : undefined;

  return (
    // Remounted on every result: React resets a form's DOM after an action, even controlled fields.
    <form key={state.attempt ?? 0} action={formAction} className="space-y-3" noValidate>
      {state.status === "success" && state.message && (
        <Alert tone={state.code === "a_valider" ? "warning" : "success"}>{state.message}</Alert>
      )}
      {state.status === "error" && state.message && state.code !== "champs" && (
        <Alert tone="danger" role="alert">
          {state.message}
        </Alert>
      )}

      <Field label="Élève" required error={errors?.studentId}>
        {({ id, describedBy, invalid }) => (
          <select
            id={id}
            name="studentId"
            required
            aria-describedby={describedBy}
            aria-invalid={invalid || undefined}
            className={inputStyles}
            value={studentId}
            onChange={(event) => {
              setStudentId(event.target.value);
              restart();
            }}
          >
            <option value="" disabled>
              Choisir un élève
            </option>
            {students.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        )}
      </Field>

      {open.length > 0 && (
        <Field label="Ce que l'élève règle" error={errors?.installmentId}>
          {({ id, describedBy, invalid }) => (
            <select
              id={id}
              name="installmentId"
              aria-describedby={describedBy}
              aria-invalid={invalid || undefined}
              className={inputStyles}
              value={installment?.id ?? ""}
              onChange={(event) => {
                restart();
                setInstallmentId(event.target.value);
              }}
            >
              {open.map((i) => (
                <option key={i.id} value={i.id}>{`${i.label} · ${formatCurrency(i.amount)} · ${i.dueAt < now ? "en retard depuis le" : "prévue le"} ${formatDateShort(i.dueAt)}`}</option>
              ))}
              <option value="">Heures en plus ou frais</option>
            </select>
          )}
        </Field>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Montant (€)" required error={errors?.amount} hint={installment && "Un montant plus petit est un acompte : le reste garde sa date."}>
          {({ id, describedBy, invalid }) => (
            <input
              ref={amountRef}
              id={id}
              name="amount"
              inputMode="decimal"
              autoComplete="off"
              required
              aria-describedby={describedBy}
              aria-invalid={invalid || undefined}
              placeholder="300"
              className={inputStyles}
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
            />
          )}
        </Field>
        <Field
          label="Heures créditées"
          error={errors?.hours}
          hint={installment ? "Heures prévues par cette échéance." : `Proposé à ${formatCurrency(hourlyRate, { round: true })} / h. Mettez 0 pour des frais.`}
        >
          {({ id, describedBy, invalid }) => (
            <input
              id={id}
              name="hours"
              inputMode="decimal"
              autoComplete="off"
              aria-describedby={describedBy}
              aria-invalid={invalid || undefined}
              placeholder="5"
              className={inputStyles}
              value={hours}
              onChange={(event) => setHours(event.target.value)}
            />
          )}
        </Field>
      </div>

      <fieldset aria-describedby={errors?.method ? "erreur-moyen" : undefined}>
        <legend className="mb-1.5 text-sm font-semibold text-ink">
          Moyen de paiement <span className="text-danger" aria-hidden>*</span>
        </legend>
        <div className="grid grid-cols-2 gap-2">
          {METHODS.map((value) => {
            const meta = PAYMENT_METHOD_META[value];
            const checked = method === value;
            return (
              <label
                key={value}
                className={cn(
                  "flex h-(--button-height) cursor-pointer items-center gap-2 rounded-xl border px-3 text-sm font-semibold transition-colors has-focus-visible:ring-4 has-focus-visible:ring-brand/20",
                  checked ? "border-brand bg-brand-soft text-brand" : "border-line-strong bg-surface text-ink hover:bg-subtle",
                )}
              >
                <input
                  type="radio"
                  name="method"
                  value={value}
                  checked={checked}
                  onChange={() => setMethod(value)}
                  className="sr-only"
                />
                <meta.icon className="size-4 shrink-0" aria-hidden />
                {meta.label}
              </label>
            );
          })}
        </div>
        {errors?.method && (
          <p id="erreur-moyen" className="mt-1.5 text-sm font-medium text-danger">
            {errors.method}
          </p>
        )}
      </fieldset>

      <Field label="Remarque" hint="Facultatif. Par exemple : n° de chèque, encaissement différé.">
        {({ id, describedBy }) => (
          <input
            id={id}
            name="note"
            maxLength={200}
            aria-describedby={describedBy}
            className={inputStyles}
            value={note}
            onChange={(event) => setNote(event.target.value)}
          />
        )}
      </Field>

      {overThreshold && (
        <Alert tone="info" icon={Info}>
          Au-delà de {formatCurrency(threshold, { round: true })}, l&apos;encaissement doit être validé par le gérant. Les heures seront
          créditées après sa validation.
        </Alert>
      )}

      <SubmitButton fullWidth pendingLabel="Enregistrement…">
        Enregistrer l&apos;encaissement
      </SubmitButton>
    </form>
  );
}
