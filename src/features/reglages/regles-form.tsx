"use client";

import { BookOpen, CalendarCheck, CalendarX, Gauge } from "lucide-react";
import { useActionState, useId, useRef, useState, type ChangeEvent, type ReactNode } from "react";
import { Alert } from "@/components/ui/alert";
import { TextField } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { useFocusAfterError } from "@/components/ui/use-focus-after-error";
import { formatHours } from "@/lib/format";
import type { BookingRules, SchoolRules } from "@/lib/types";
import { INITIAL_RULES_STATE } from "./regles-action-state";
import { saveRulesAction } from "./regles-actions";

function Group({ title, icon, description, children }: { title: string; icon: ReactNode; description: string; children: ReactNode }) {
  return (
    <fieldset className="border-0 p-0 sm:rounded-2xl sm:border sm:border-line sm:p-5">
      <legend className="mb-1 flex items-center gap-2 text-base font-bold text-ink sm:mb-0 sm:px-1 sm:text-sm">
        <span className="text-brand">{icon}</span>
        {title}
      </legend>
      <p className="-mt-1 mb-4 text-sm text-ink-muted">{description}</p>
      <div className="grid gap-4 sm:grid-cols-2">{children}</div>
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
};

type BooleanKey =
  | "lateCancellationCharged"
  | "restrictedToReferent"
  | "requireInstructorConfirmation"
  | "requireValidatedEvaluation"
  | "requireTheoryExam";
type TextKey = Exclude<keyof Values, "lateCancellationPolicy" | BooleanKey>;

const decimalText = (value: number) => String(value).replace(".", ",");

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
  const policyError = errors?.["booking.lateCancellationPolicy"];
  const freeHours = Number(values.freeCancellationHours);
  const deadline = Number.isInteger(freeHours) && values.freeCancellationHours !== "" ? formatHours(freeHours) : "… h";

  return (
    <form ref={formRef} key={state.attempt ?? 0} action={formAction} noValidate className="space-y-5">
      {state.status === "success" && <Alert tone="success">{state.message}</Alert>}
      {state.status === "error" && (
        <Alert tone="danger" role="alert">
          {state.message}
        </Alert>
      )}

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

      <Group title="Seuils" icon={<Gauge className="size-4" aria-hidden />} description="Alertes du solde d'heures et contrôle de la caisse du jour.">
        <TextField
          label="Solde bas à partir de (heures)"
          required
          inputMode="decimal"
          autoComplete="off"
          maxLength={4}
          hint="Le solde de l'élève passe en orange à ce seuil. Entre 0 et 10 h."
          {...text("lowBalanceThresholdHours", "lowBalanceThresholdHours")}
        />
        <TextField
          label="Validation de la caisse au-delà de (€)"
          required
          inputMode="decimal"
          autoComplete="off"
          maxLength={9}
          hint="Un encaissement plus élevé attend la validation du gérant."
          {...text("cashValidationThreshold", "cashValidationThreshold")}
        />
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
