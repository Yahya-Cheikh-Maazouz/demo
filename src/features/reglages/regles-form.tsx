"use client";

import { Banknote, BookOpen, CalendarCheck, CalendarX, Info, Sparkles, WalletCards } from "lucide-react";
import { useActionState, useId, useRef, useState, type ChangeEvent, type ReactNode } from "react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { defaultReminderRules, reminderReasons, reminderLabels, type ReminderChannel } from "@/lib/student-reminders";
import { Field, inputStyles, TextField } from "@/components/ui/field";
import { cn } from "@/lib/cn";
import { SubmitButton } from "@/components/ui/submit-button";
import { useFocusAfterError } from "@/components/ui/use-focus-after-error";
import { PAYMENT_CONTROL_LABELS } from "@/lib/contract-rules";
import { formatHours } from "@/lib/format";
import type { BookingRules, PaymentControlMode, SchoolRules } from "@/lib/types";
import { INITIAL_RULES_STATE } from "./regles-action-state";
import { saveRulesAction } from "./regles-actions";
import { FinancedHoursCalculator } from "./regles-payment-calculator";

function Group({
  title,
  icon,
  description,
  children,
  columns = 2,
  className,
}: {
  title: string;
  icon: ReactNode;
  description: string;
  children: ReactNode;
  columns?: 2 | 4;
  className?: string;
}) {
  return (
    <fieldset className={cn("min-w-0 border-0 p-0 sm:rounded-2xl sm:border sm:border-line sm:p-4", className)}>
      <legend className="mb-1 flex items-center gap-2 text-base font-bold text-ink sm:mb-0 sm:px-1 sm:text-sm">
        <span className="text-brand">{icon}</span>
        {title}
      </legend>
      <p className="-mt-1 mb-3 text-sm text-ink-muted">{description}</p>
      <div className={cn("grid gap-3", columns === 4 ? "sm:grid-cols-2 xl:grid-cols-4" : "sm:grid-cols-2")}>{children}</div>
    </fieldset>
  );
}

/** One yes/no rule: a large clickable card, its help text read with the checkbox. */
function RuleToggle({
  name,
  label,
  hint,
  checked,
  onChange,
  error,
  className,
}: {
  name: string;
  label: string;
  hint: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  error?: string;
  className?: string;
}) {
  const id = useId();
  return (
    <div className={cn("sm:col-span-2", className)}>
      <label
        htmlFor={id}
        className="flex min-h-14 cursor-pointer items-start gap-3 rounded-xl border border-line-strong px-3 py-3 has-checked:border-brand has-checked:bg-brand-soft"
      >
        <input
          id={id}
          type="checkbox"
          name={name}
          value="oui"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
          aria-describedby={`${id}-hint${error ? ` ${id}-error` : ""}`}
          aria-invalid={error ? true : undefined}
          className="mt-0.5 size-5 shrink-0 accent-brand"
        />
        <span className="min-w-0">
          <span className="block text-sm font-semibold text-ink">{label}</span>
          <span id={`${id}-hint`} className="mt-0.5 block text-sm text-ink-muted">
            {hint}
          </span>
        </span>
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
    hint: "Les heures réservables sont celles que les paiements de l'élève financent, calculées automatiquement.",
    recommended: true,
  },
  {
    value: "sans_blocage",
    hint: "L'élève réserve quel que soit son solde d'heures ou son reste à payer. Les alertes restent.",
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
      ? `Le solde passe en alerte, pour l'équipe et pour l'élève, à ${formatHours(threshold)} restante${threshold >= 2 ? "s" : ""} ou moins.`
      : "Le solde passe en alerte au seuil indiqué ci-dessus.",
  ];
  if (values.controlMode === "sans_blocage") {
    sentences.push("La réservation n'est jamais bloquée : l'élève réserve quel que soit son solde ou son reste à payer.");
    return sentences;
  }
  if (!values.blockAtZeroWhenPaymentDue) {
    sentences.push("La réservation n'est jamais bloquée : les heures réservées au-delà du crédit apparaissent « à couvrir ».");
    return sentences;
  }
  sentences.push(
    "La réservation en ligne est bloquée quand le crédit ne couvre plus une heure de conduite, uniquement si un paiement reste dû. Un forfait soldé ne bloque jamais.",
  );
  sentences.push(
    values.allowManualUnblock
      ? "Le gérant peut débloquer un élève à tout moment, depuis sa fiche."
      : "Pas de déblocage manuel : l'élève règle ce qu'il doit, ou le secrétariat réserve pour lui.",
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

  const [reminders, setReminders] = useState(() => rules.reminders ?? defaultReminderRules());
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
              <div className="grid gap-2 sm:grid-cols-2">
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

      <Group
        title="Contrôle selon les paiements"
        icon={<WalletCards className="size-4" aria-hidden />}
        description="Adaptez les heures de conduite que l'élève peut réserver à ce qu'il a réellement payé. L'agence garde la décision finale."
        columns={4}
      >
        <fieldset className="sm:col-span-2 xl:col-span-4" aria-describedby={controlModeError ? controlModeErrorId : undefined}>
          <legend className="mb-1.5 text-sm font-semibold text-ink">
            Réservations de conduite en ligne{" "}
            <span className="text-danger" aria-hidden>
              *
            </span>
          </legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {CONTROL_MODES.map((mode) => (
              <label
                key={mode.value}
                className="flex min-h-14 cursor-pointer items-start gap-3 rounded-xl border border-line-strong px-3 py-2.5 has-checked:border-brand has-checked:bg-brand-soft"
              >
                <input
                  type="radio"
                  name="paymentControl.mode"
                  value={mode.value}
                  checked={values.controlMode === mode.value}
                  onChange={() => setValues((v) => ({ ...v, controlMode: mode.value }))}
                  className="mt-1 size-4 shrink-0 accent-brand"
                />
                <span className="min-w-0">
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-semibold text-ink">
                    {PAYMENT_CONTROL_LABELS[mode.value]}
                    {mode.recommended && (
                      <Badge tone="brand" icon={Sparkles}>
                        Recommandé
                      </Badge>
                    )}
                  </span>
                  <span className="mt-0.5 block text-xs text-ink-muted">{mode.hint}</span>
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

        <FinancedHoursCalculator className="sm:col-span-2 xl:col-span-3" />

        <TextField
          label="Seuil d'alerte (heures)"
          required
          inputMode="decimal"
          autoComplete="off"
          maxLength={4}
          hint="L'équipe et l'élève sont alertés (solde en orange) quand le solde est inférieur ou égal à ce seuil. Entre 0 et 10 h."
          className="sm:col-span-2 xl:col-span-1"
          {...text("lowBalanceThresholdHours", "lowBalanceThresholdHours")}
        />
        <div className="space-y-2 sm:col-span-2 xl:col-span-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-brand/20 bg-brand-soft/35 p-3">
            <span className="min-w-0">
              <span className="block text-sm font-semibold text-ink">Relances des élèves</span>
              <span className="block text-xs text-ink-muted">Le moteur d’envoi n’est pas connecté : cette préférence ne programme aucun message.</span>
            </span>
            <label className="inline-flex min-h-9 shrink-0 items-center gap-2 rounded-full border border-line bg-surface px-3 text-xs font-semibold text-ink">
              <input type="checkbox" role="switch" name="reminders.enabled" value="oui" checked={reminders.enabled}
                onChange={(event) => setReminders((previous) => ({ ...previous, enabled: event.target.checked }))} />
              Activer les règles automatiques
            </label>
            <label className="flex min-h-9 items-center gap-2 rounded-xl border border-line bg-surface px-3 text-xs font-semibold text-ink">
              Seuil d’inactivité
              <input type="number" min={7} max={180} name="reminders.inactivityDays" value={reminders.inactivityDays}
                onChange={(event) => setReminders((previous) => ({ ...previous, inactivityDays: Number(event.target.value) }))}
                aria-label="Nombre de jours sans leçon avant de signaler une inactivité" className={`${inputStyles} h-8 w-20`} />
              jours sans leçon
            </label>
            {errors?.["reminders.inactivityDays"] && <p className="text-xs font-medium text-danger">{errors["reminders.inactivityDays"]}</p>}
          </div>
          <div className="grid gap-2 xl:grid-cols-2">
            {reminderReasons.map((reason) => {
              const rule = reminders[reason];
              const prefix = `reminders.${reason}`;
              const change = (patch: Partial<typeof rule>) => setReminders((prev) => ({
                ...prev, [reason]: { ...prev[reason], ...patch },
              }));
              return (
                <fieldset key={reason} className="grid items-end gap-2 rounded-xl border border-line p-3 xl:grid-cols-3">
                  <legend className="px-1 text-sm font-semibold">{reminderLabels[reason]}</legend>
                  <label className="flex min-h-11 items-center gap-2 text-sm">
                    <input type="checkbox" role="switch" name={`${prefix}.automatic`} value="oui" checked={rule.automatic}
                      onChange={(e) => change({ automatic: e.target.checked })} />
                    Relance automatique
                  </label>
                  <TextField label="Cadence (jours)" type="number" min={1} max={30} name={`${prefix}.days`}
                    value={rule.days || ""} onChange={(e) => change({ days: Number(e.target.value) })} error={errors?.[prefix]} />
                  <Field label="Canal">{({ id }) => <select id={id} className={inputStyles} name={`${prefix}.channel`}
                    value={rule.channel} onChange={(e) => change({ channel: e.target.value as ReminderChannel })}>
                    <option>E-mail</option><option>SMS</option>
                  </select>}</Field>
                </fieldset>
              );
            })}
          </div>
        </div>
        <RuleToggle
          label="Bloquer à zéro si un paiement reste dû"
          hint="Quand le crédit ne couvre plus une heure de conduite et qu'une échéance ou une partie du forfait reste à payer, l'élève ne peut plus demander de leçon en ligne. Forfait soldé : jamais bloqué, les heures en plus apparaissent « à couvrir »."
          className="sm:col-span-2 xl:col-span-2"
          {...controlToggle("blockAtZeroWhenPaymentDue")}
        />
        <RuleToggle
          label="Autoriser le déblocage manuel par le gérant"
          hint="Depuis la fiche de l'élève, le gérant peut lui permettre de réserver malgré le blocage, même avec un solde négatif."
          className="sm:col-span-2 xl:col-span-2"
          {...controlToggle("allowManualUnblock")}
        />
        {values.controlMode === "sans_blocage" && (
          <p className="text-sm text-ink-muted sm:col-span-2 xl:col-span-4">
            Ces deux options s&apos;appliquent seulement avec le « Contrôle selon les paiements ». Elles restent enregistrées pour le jour où vous le
            choisirez.
          </p>
        )}

        <section aria-labelledby={`${controlModeErrorId}-comportement`} className="flex gap-3 rounded-2xl border border-info/25 bg-info-soft p-3 sm:col-span-2 xl:col-span-4">
          <Info className="mt-0.5 size-5 shrink-0 text-info" aria-hidden />
          <div className="min-w-0">
            <h4 id={`${controlModeErrorId}-comportement`} className="text-sm font-semibold text-ink">
              Comportement actuel{" "}
              <span className="font-normal text-ink-muted">· {PAYMENT_CONTROL_LABELS[values.controlMode]}</span>
            </h4>
            <p className="mt-1 text-sm text-ink-muted">
              {behaviour.join(" ")}
            </p>
          </div>
        </section>
      </Group>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-ink-subtle">Chaque modification est inscrite au journal, avec son auteur et sa date.</p>
        <SubmitButton size="lg" pendingLabel="Enregistrement…" className="shrink-0">
          Enregistrer les règles
        </SubmitButton>
      </div>
    </form>
  );
}
