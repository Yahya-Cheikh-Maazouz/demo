"use client";

import { Banknote, BellRing, BookOpen, CalendarCheck, CalendarX, Info, LockKeyhole, LockKeyholeOpen, SlidersHorizontal, WalletCards } from "lucide-react";
import Link from "next/link";
import { useActionState, useId, useRef, useState, type ChangeEvent, type ReactNode } from "react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { TextField } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { useFocusAfterError } from "@/components/ui/use-focus-after-error";
import { PAYMENT_CONTROL_LABELS } from "@/lib/contract-rules";
import { formatHours } from "@/lib/format";
import type { BookingRules, PaymentControlMode, SchoolRules } from "@/lib/types";
import { INITIAL_RULES_STATE } from "./regles-action-state";
import { saveRulesAction } from "./regles-actions";
import { FinancedHoursCalculator } from "./regles-payment-calculator";
import { UnitField } from "./unit-field";

function Group({ title, icon, description, children }: { title: string; icon: ReactNode; description: string; children: ReactNode }) {
  return (
    <fieldset className="min-w-0 border-0 p-0 sm:rounded-2xl sm:border sm:border-line sm:p-4">
      <legend className="mb-1 flex items-center gap-2 text-base font-bold text-ink sm:mb-0 sm:px-1 sm:text-sm">
        <span className="text-brand">{icon}</span>
        {title}
      </legend>
      <p className="-mt-1 mb-3 text-sm text-ink-muted">{description}</p>
      <div className="grid gap-3 sm:grid-cols-2">{children}</div>
    </fieldset>
  );
}

/** One yes/no rule: the whole row turns the switch, its help text read with it. */
function RuleToggle({
  name,
  label,
  hint,
  checked,
  onChange,
  error,
}: {
  name: string;
  label: string;
  hint: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  error?: string;
}) {
  const id = useId();
  return (
    <div className="sm:col-span-2">
      <label htmlFor={id} className="flex min-h-(--button-height) cursor-pointer items-center gap-4 rounded-xl border border-line px-3.5 py-2.5 transition-colors hover:border-line-strong">
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold text-ink">{label}</span>
          <span id={`${id}-hint`} className="mt-0.5 block text-[13px] text-ink-muted">
            {hint}
          </span>
        </span>
        <input
          id={id}
          type="checkbox"
          role="switch"
          name={name}
          value="oui"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
          aria-describedby={`${id}-hint${error ? ` ${id}-error` : ""}`}
          aria-invalid={error ? true : undefined}
          className="peer sr-only"
        />
        <span
          aria-hidden
          className="relative h-6 w-11 shrink-0 rounded-full bg-[#7f8d8a] transition-colors after:absolute after:top-[3px] after:left-[3px] after:size-[18px] after:rounded-full after:bg-white after:shadow-sm after:transition-transform peer-checked:bg-brand peer-checked:after:translate-x-5 peer-focus-visible:ring-3 peer-focus-visible:ring-brand/30"
        />
      </label>
      {error && (
        <p id={`${id}-error`} className="mt-1.5 text-sm font-medium text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

const LATE_POLICIES: Array<{ value: BookingRules["lateCancellationPolicy"]; label: string; hint: string }> = [
  {
    value: "blocage",
    label: "Blocage : l'élève contacte l'agence",
    hint: "Plus de bouton « Annuler » : l'élève voit le téléphone de l'agence. La leçon reste due.",
  },
  {
    value: "justificatif",
    label: "Avec justificatif : le gérant accepte ou refuse",
    hint: "L'élève annule en joignant un justificatif (certificat médical, convocation…). L'heure reste due jusqu'à votre décision, dans « À traiter ».",
  },
];

const CONTROL_MODES: Array<{ value: PaymentControlMode; hint: string; recommended?: boolean }> = [
  {
    value: "controle_paiements",
    hint: "L'élève réserve les heures que ses paiements financent. Le calcul est automatique.",
    recommended: true,
  },
  {
    value: "sans_blocage",
    hint: "Aucun verrou financier, quel que soit le solde. Les alertes et les autres contrôles restent.",
  },
];

type Values = {
  minNoticeHours: string;
  freeCancellationHours: string;
  maxLessonsPerWeek: string;
  maxHoursPerWeek: string;
  codeUnregisterHours: string;
  lowBalanceThresholdHours: string;
  cashValidationThreshold: string;
  lateCancellationPolicy: BookingRules["lateCancellationPolicy"];
  lateCancellationCharged: boolean;
  restrictedToReferent: boolean;
  requireInstructorConfirmation: boolean;
  requireValidatedEvaluation: boolean;
  requireTheoryExam: boolean;
  controlMode: PaymentControlMode;
  blockAtZeroWhenPaymentDue: boolean;
  allowManualUnblock: boolean;
};

type BooleanKey =
  | "lateCancellationCharged"
  | "restrictedToReferent"
  | "requireInstructorConfirmation"
  | "requireValidatedEvaluation"
  | "requireTheoryExam";
type ControlKey = "blockAtZeroWhenPaymentDue" | "allowManualUnblock";
type TextKey = Exclude<keyof Values, "lateCancellationPolicy" | "controlMode" | BooleanKey | ControlKey>;

const decimalText = (value: number) => String(value).replace(".", ",");

/** « Comportement actuel »: what the chosen control does, in plain words, as the gérant edits it. */
function behaviourOf(values: Values): string[] {
  const threshold = Number(values.lowBalanceThresholdHours.replace(",", "."));
  const sentences = [
    values.lowBalanceThresholdHours.trim() !== "" && Number.isFinite(threshold)
      ? `L'équipe et l'élève sont alertés à ${formatHours(threshold)} restante${threshold >= 2 ? "s" : ""} ou moins.`
      : "L'équipe et l'élève sont alertés au seuil indiqué ci-dessus.",
  ];
  if (values.controlMode === "sans_blocage") {
    sentences.push("Le solde et le reste à payer ne bloquent jamais une réservation, en ligne comme au Planning. Disponibilités, délais et habilitations restent contrôlés.");
    return sentences;
  }
  if (!values.blockAtZeroWhenPaymentDue) {
    sentences.push("Aucun blocage à zéro : les heures réservées au-delà du crédit apparaissent « à couvrir ».");
    return sentences;
  }
  sentences.push("À zéro heure, la réservation est bloquée en ligne et au Planning si un paiement reste dû. Un forfait soldé ne bloque jamais.");
  sentences.push(
    values.allowManualUnblock
      ? "Le gérant peut autoriser une exception, sur la fiche de l'élève ou sur le rendez-vous : son nom est inscrit au journal."
      : "Aucune exception possible : l'élève règle ce qu'il doit avant de réserver.",
  );
  return sentences;
}

/**
 * Booking and cancellation rules of the school (« Réservations et annulations »), plus the
 * low-balance and cash thresholds. Controlled fields, so they survive a validation error; every
 * change is logged in the audit journal by the API.
 */
export function RulesForm({ rules }: { rules: SchoolRules }) {
  const [state, formAction] = useActionState(saveRulesAction, INITIAL_RULES_STATE);
  const formRef = useRef<HTMLFormElement>(null);
  const policyErrorId = useId();
  useFocusAfterError(formRef, state);

  const [values, setValues] = useState<Values>({
    minNoticeHours: String(rules.booking.minNoticeHours),
    freeCancellationHours: String(rules.booking.freeCancellationHours),
    maxLessonsPerWeek: String(rules.booking.maxLessonsPerWeek),
    maxHoursPerWeek: decimalText(rules.booking.maxHoursPerWeek),
    codeUnregisterHours: String(rules.booking.codeUnregisterHours),
    lowBalanceThresholdHours: decimalText(rules.lowBalanceThresholdHours),
    cashValidationThreshold: decimalText(rules.cashValidationThreshold),
    lateCancellationPolicy: rules.booking.lateCancellationPolicy,
    lateCancellationCharged: rules.booking.lateCancellationCharged,
    restrictedToReferent: rules.booking.restrictedToReferent,
    requireInstructorConfirmation: rules.booking.requireInstructorConfirmation,
    requireValidatedEvaluation: rules.booking.requireValidatedEvaluation,
    requireTheoryExam: rules.booking.requireTheoryExam,
    controlMode: rules.paymentControl.mode,
    blockAtZeroWhenPaymentDue: rules.paymentControl.blockAtZeroWhenPaymentDue,
    allowManualUnblock: rules.paymentControl.allowManualUnblock,
  });
  const errors = state.status === "error" ? state.fieldErrors : undefined;
  const text = (key: TextKey, name: string) => ({
    name,
    value: values[key],
    onChange: (e: ChangeEvent<HTMLInputElement>) => setValues((v) => ({ ...v, [key]: e.target.value })),
    error: errors?.[name],
  });
  const toggle = (key: BooleanKey) => ({
    name: `booking.${key}`,
    checked: values[key],
    onChange: (checked: boolean) => setValues((v) => ({ ...v, [key]: checked })),
    error: errors?.[`booking.${key}`],
  });
  const controlToggle = (key: ControlKey) => ({
    name: `paymentControl.${key}`,
    checked: values[key],
    onChange: (checked: boolean) => setValues((v) => ({ ...v, [key]: checked })),
    error: errors?.[`paymentControl.${key}`],
  });
  const controlModeErrorId = useId();
  const controlModeError = errors?.["paymentControl.mode"];
  const behaviour = behaviourOf(values);
  const blocking = values.controlMode === "controle_paiements" && values.blockAtZeroWhenPaymentDue;
  const policyError = errors?.["booking.lateCancellationPolicy"];
  const freeHours = Number(values.freeCancellationHours);
  const deadline = Number.isInteger(freeHours) && values.freeCancellationHours !== "" ? formatHours(freeHours) : "… h";

  return (
    <form ref={formRef} key={state.attempt ?? 0} action={formAction} noValidate className="space-y-3">
      {state.status === "success" && <Alert tone="success">{state.message}</Alert>}
      {state.status === "error" && (
        <Alert tone="danger" role="alert">
          {state.message}
        </Alert>
      )}

      <Card>
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 border-b border-line px-4 py-3.5 sm:px-5">
          <div className="flex min-w-0 flex-1 basis-60 items-center gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand"><WalletCards className="size-5" aria-hidden /></span>
            <div className="min-w-0">
              <h2 id="regles-titre" className="text-lg! leading-6 font-extrabold tracking-[-0.02em] text-ink">Seuil, alertes et blocage</h2>
              <p className="text-[13px] text-ink-muted">Ce que l&apos;élève peut réserver selon ce qu&apos;il a payé.</p>
            </div>
          </div>
          <Badge tone={blocking ? "success" : "neutral"} icon={blocking ? LockKeyhole : LockKeyholeOpen}>{blocking ? "Blocage activé" : "Blocage désactivé"}</Badge>
        </div>

        <div className="space-y-3 p-4 sm:px-5">
          <fieldset aria-describedby={controlModeError ? controlModeErrorId : undefined}>
            <legend className="sr-only">Réservations de conduite</legend>
            <div className="grid gap-3 sm:grid-cols-2">
              {CONTROL_MODES.map((mode) => (
                <label
                  key={mode.value}
                  className="flex cursor-pointer items-start gap-3 rounded-xl border border-line-strong px-3.5 py-3 transition-colors hover:border-brand/50 has-checked:border-brand has-checked:bg-brand-soft/60 has-checked:shadow-[inset_0_0_0_1px_var(--color-brand)] has-focus-visible:ring-3 has-focus-visible:ring-brand/30"
                >
                  <input
                    type="radio"
                    name="paymentControl.mode"
                    value={mode.value}
                    checked={values.controlMode === mode.value}
                    onChange={() => setValues((v) => ({ ...v, controlMode: mode.value }))}
                    className="mt-0.5 size-[18px] shrink-0 accent-brand focus-visible:outline-none"
                  />
                  <span className="min-w-0">
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-bold text-ink">
                      {PAYMENT_CONTROL_LABELS[mode.value]}
                      {mode.recommended && <Badge tone="brand" className="px-2! py-0.5!">Recommandé</Badge>}
                    </span>
                    <span className="mt-0.5 block text-[13px] text-ink-muted">{mode.hint}</span>
                  </span>
                </label>
              ))}
            </div>
            {controlModeError && (
              <p id={controlModeErrorId} className="mt-1.5 text-sm font-medium text-danger">
                {controlModeError}
              </p>
            )}
          </fieldset>

          <FinancedHoursCalculator />

          <div className="flex flex-wrap items-start gap-x-4 gap-y-2 rounded-xl border border-line px-3.5 py-2.5">
            <BellRing className="mt-0.5 size-4 shrink-0 text-brand" aria-hidden />
            <p className="min-w-0 flex-1 basis-56 text-[13px] text-ink-muted">
              <span className="block text-sm font-semibold text-ink">Seuil d&apos;alerte</span>
              L&apos;équipe et l&apos;élève sont alertés quand le solde atteint ce seuil ou passe dessous. Entre 0 et 10 h.
            </p>
            <UnitField
              label="Seuil d'alerte (heures)"
              unit="h"
              required
              inputMode="decimal"
              autoComplete="off"
              maxLength={4}
              className="w-full sm:w-32 [&>div:first-child]:sr-only"
              {...text("lowBalanceThresholdHours", "lowBalanceThresholdHours")}
            />
          </div>

          <div className="grid gap-3 xl:grid-cols-2 [&>div]:col-span-1! [&_label]:h-full">
            <RuleToggle
              label="Bloquer à zéro si un paiement reste dû"
              hint="Un forfait entièrement payé n'est jamais bloqué."
              {...controlToggle("blockAtZeroWhenPaymentDue")}
            />
            <RuleToggle
              label="Autoriser le déblocage manuel par le gérant"
              hint="Le gérant peut faire une exception, inscrite au journal à son nom."
              {...controlToggle("allowManualUnblock")}
            />
          </div>
          {values.controlMode === "sans_blocage" && (
            <p className="text-[13px] text-ink-muted">Ces deux options s&apos;appliquent seulement avec le « Contrôle selon les paiements ». Elles restent enregistrées.</p>
          )}

          <section aria-labelledby={`${controlModeErrorId}-comportement`} className="flex gap-3 rounded-xl border border-info/25 bg-info-soft px-3.5 py-3">
            <Info className="mt-0.5 size-4 shrink-0 text-info" aria-hidden />
            <div className="min-w-0">
              <h3 id={`${controlModeErrorId}-comportement`} className="text-sm font-bold text-ink">Comportement actuel</h3>
              <p aria-live="polite" className="mt-0.5 text-[13px] leading-5 text-ink-muted">{behaviour.join(" ")}</p>
            </div>
          </section>
          <p className="text-[13px] text-ink-muted">
            Les relances des élèves se règlent dans{" "}
            <Link href="/gestion/automatisations?vue=reglages" className="font-semibold text-brand underline underline-offset-2">Automatisations</Link>.
          </p>
        </div>
      </Card>

      <Card>
        <CardHeader
          title="Réservation en ligne et annulations"
          description="Les règles que l'élève suit quand il réserve ou annule. L'agence peut toujours réserver pour lui."
          icon={<SlidersHorizontal className="size-5" aria-hidden />}
        />
        <CardBody>
      <div className="grid items-start gap-3 xl:grid-cols-2">
        <div className="space-y-3">
          <Group
            title="Réservation en ligne"
            icon={<CalendarCheck className="size-4" aria-hidden />}
            description="Ce que l'élève peut réserver lui-même depuis son espace. Au-delà, le secrétariat réserve pour lui."
          >
            <TextField
              label="Délai minimum avant la leçon (heures)"
              required
              inputMode="numeric"
              autoComplete="off"
              maxLength={3}
              hint="Un créneau qui commence plus tôt n'est pas proposé à l'élève. Entre 0 et 168 h."
              {...text("minNoticeHours", "booking.minNoticeHours")}
            />
            <TextField
              label="Rendez-vous par semaine (maximum)"
              required
              inputMode="numeric"
              autoComplete="off"
              maxLength={2}
              hint="Demandes et leçons confondues. Entre 1 et 14."
              {...text("maxLessonsPerWeek", "booking.maxLessonsPerWeek")}
            />
            <TextField
              label="Heures de conduite par semaine (maximum)"
              required
              inputMode="decimal"
              autoComplete="off"
              maxLength={4}
              hint="Par demi-heure, par exemple 4 ou 4,5. Entre 1 et 40 h."
              className="sm:col-span-2"
              {...text("maxHoursPerWeek", "booking.maxHoursPerWeek")}
            />
            <RuleToggle
              label="Les réservations en ligne doivent être confirmées par le moniteur"
              hint="La leçon reste « En attente du moniteur » jusqu'à sa confirmation. Sinon, elle est confirmée dès que l'élève la réserve."
              {...toggle("requireInstructorConfirmation")}
            />
            <RuleToggle
              label="Réservation limitée au moniteur référent"
              hint="L'élève ne voit que les créneaux de son moniteur référent."
              {...toggle("restrictedToReferent")}
            />
            <RuleToggle
              label="Réservation possible seulement après l'évaluation de départ validée"
              hint="Tant que l'évaluation n'est pas validée par l'agence, l'élève est invité à la passer, à signer sa fiche ou à attendre la validation."
              {...toggle("requireValidatedEvaluation")}
            />
            <RuleToggle
              label="Réservation possible seulement après l'obtention du code"
              hint="L'élève ne peut pas réserver de leçon de conduite avant d'avoir obtenu l'ETG."
              {...toggle("requireTheoryExam")}
            />
          </Group>

        </div>
        <div className="space-y-3">
          <Group
            title="Annulations"
            icon={<CalendarX className="size-4" aria-hidden />}
            description="Le délai d'une leçon est fixé au moment où elle est réservée : le changer ne touche pas les leçons déjà réservées."
          >
            <TextField
              label="Annulation gratuite jusqu'à (heures avant la leçon)"
              required
              inputMode="numeric"
              autoComplete="off"
              maxLength={3}
              hint="Avant ce délai, l'heure est recréditée et le créneau libéré. Entre 0 et 168 h."
              className="sm:col-span-2"
              {...text("freeCancellationHours", "booking.freeCancellationHours")}
            />
            <fieldset className="sm:col-span-2" aria-describedby={policyError ? policyErrorId : undefined}>
              <legend className="mb-1.5 text-sm font-semibold text-ink">
                Annulation tardive par l&apos;élève <span className="font-normal text-ink-muted">(moins de {deadline} avant la leçon)</span>{" "}
                <span className="text-danger" aria-hidden>
                  *
                </span>
              </legend>
              <div className="grid gap-2">
                {LATE_POLICIES.map((policy) => (
                  <label
                    key={policy.value}
                    className="flex min-h-14 cursor-pointer items-start gap-3 rounded-xl border border-line-strong px-3 py-2.5 has-checked:border-brand has-checked:bg-brand-soft"
                  >
                    <input
                      type="radio"
                      name="booking.lateCancellationPolicy"
                      value={policy.value}
                      checked={values.lateCancellationPolicy === policy.value}
                      onChange={() => setValues((v) => ({ ...v, lateCancellationPolicy: policy.value }))}
                      aria-invalid={policyError ? true : undefined}
                      className="mt-1 size-4 shrink-0 accent-brand"
                    />
                    <span>
                      <span className="block text-sm font-semibold text-ink">{policy.label}</span>
                      <span className="block text-xs text-ink-muted">{policy.hint}</span>
                    </span>
                  </label>
                ))}
              </div>
              {policyError && (
                <p id={policyErrorId} className="mt-1.5 text-sm font-medium text-danger">
                  {policyError}
                </p>
              )}
            </fieldset>
            <RuleToggle
              label="Décompter les heures quand l'agence annule après ce délai"
              hint="Pour les annulations saisies au planning par l'agence (à la demande de l'élève). Une absence non justifiée est toujours décomptée."
              {...toggle("lateCancellationCharged")}
            />
          </Group>

          <Group
            title="Cours de code"
            icon={<BookOpen className="size-4" aria-hidden />}
            description="Les séances en salle ne consomment pas d'heures de conduite."
          >
            <TextField
              label="Désinscription des cours de code jusqu'à (heures avant)"
              required
              inputMode="numeric"
              autoComplete="off"
              maxLength={3}
              hint="Passé ce délai, l'élève reste inscrit et voit « Désinscription close ». Entre 0 et 168 h."
              className="sm:col-span-2"
              {...text("codeUnregisterHours", "booking.codeUnregisterHours")}
            />
          </Group>

          <Group title="Caisse du jour" icon={<Banknote className="size-4" aria-hidden />} description="Contrôle des encaissements faits à l'agence.">
            <TextField
              label="Validation de la caisse au-delà de (€)"
              required
              inputMode="decimal"
              autoComplete="off"
              maxLength={9}
              hint="Un encaissement plus élevé attend la validation du gérant."
              className="sm:col-span-2"
              {...text("cashValidationThreshold", "cashValidationThreshold")}
            />
          </Group>
        </div>
      </div>
        </CardBody>
      </Card>

      <div className="sticky bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-10 flex items-center justify-between gap-3 rounded-xl border border-line bg-surface/95 px-4 py-2.5 shadow-card backdrop-blur lg:bottom-3">
        <p className="text-[13px] text-ink-muted max-sm:sr-only">Chaque modification est inscrite au journal, avec son auteur et sa date.</p>
        <SubmitButton pendingLabel="Enregistrement…" className="shrink-0 max-sm:w-full">
          Enregistrer les règles
        </SubmitButton>
      </div>
    </form>
  );
}
