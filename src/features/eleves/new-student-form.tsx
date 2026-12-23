"use client";

import { useActionState, useId, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { CircleAlert, UserPlus } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { ButtonLink } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Field, TextField, inputStyles } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { GEARBOX_META, TRAINING_GEARBOXES, TRAINING_PROFILES, TRAINING_PROFILE_META } from "@/features/parcours/training-meta";
import { useFocusFirstInvalid } from "@/features/parcours/use-focus-invalid";
import { cn } from "@/lib/cn";
import { formatCurrency, formatHours } from "@/lib/format";
import type { StudentFormOptions, TrainingGearbox, TrainingProfile } from "@/lib/types";
import { INITIAL_NEW_STUDENT_STATE } from "./action-state";
import { createStudentAction } from "./actions";
import type { QuoteEnrolment } from "./quote-prefill";

/** Youngest age of each profile (the API checks it too): AAC from 15, CS from 18. */
const MINIMUM_AGE: Record<TrainingProfile, number> = { B: 15, AAC: 15, CS: 18 };
const GENDERS = ["Femme", "Homme", "Autre"] as const;
const STUDENT_TYPES = ["Particulier", "Entreprise"] as const;

/** Whole years between two Paris days ("YYYY-MM-DD"), or null while the birth date is incomplete. */
function ageOn(birth: string, today: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(birth)) return null;
  const [by, bm, bd] = birth.split("-").map(Number);
  const [ty, tm, td] = today.split("-").map(Number);
  return ty - by - (tm < bm || (tm === bm && td < bd) ? 1 : 0);
}

function Section({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <Card>
      <CardHeader title={title} description={description} />
      <CardBody className="grid gap-3 sm:grid-cols-2">{children}</CardBody>
    </Card>
  );
}

function SelectField({
  label,
  name,
  defaultValue,
  error,
  required,
  hint,
  children,
}: {
  label: string;
  name: string;
  defaultValue: string;
  error?: string;
  required?: boolean;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <Field label={label} error={error} required={required} hint={hint}>
      {({ id, describedBy, invalid }) => (
        <select
          id={id}
          name={name}
          defaultValue={defaultValue}
          aria-describedby={describedBy}
          aria-invalid={invalid || undefined}
          required={required}
          className={inputStyles}
        >
          {children}
        </select>
      )}
    </Field>
  );
}

function RadioCards<T extends string>({
  name,
  legend,
  value,
  onChange,
  options,
  error,
  className,
  stacked = false,
}: {
  name: string;
  legend: string;
  value: T;
  onChange: (value: T) => void;
  options: Array<{ value: T; label: string; hint: string; disabled?: boolean }>;
  error?: string;
  className?: string;
  stacked?: boolean;
}) {
  const errorId = useId();
  return (
    <fieldset aria-describedby={error ? errorId : undefined} data-invalid={error ? true : undefined} className={className}>
      <legend className="text-sm font-semibold text-ink">
        {legend}
        <span className="text-danger" aria-hidden>
          {" "}
          *
        </span>
      </legend>
      <div className={cn("mt-2 grid gap-2", stacked ? "grid-cols-1" : options.length === 3 ? "lg:grid-cols-3" : "sm:grid-cols-2")}>
        {options.map((option) => {
          const checked = value === option.value;
          return (
            <label
              key={option.value}
              className={cn(
                "flex min-h-14 items-start gap-3 rounded-2xl border px-4 py-3 transition-colors",
                option.disabled ? "cursor-not-allowed border-line bg-subtle/60" : "cursor-pointer",
                !option.disabled && (checked ? "border-brand bg-brand-soft" : "border-line-strong bg-surface hover:bg-subtle"),
                "has-[:focus-visible]:ring-4 has-[:focus-visible]:ring-brand/20",
              )}
            >
              <input
                type="radio"
                name={name}
                value={option.value}
                checked={checked}
                disabled={option.disabled}
                onChange={() => onChange(option.value)}
                className="mt-0.5 size-5 shrink-0 accent-brand"
              />
              <span className="min-w-0">
                <span className={cn("block font-semibold", option.disabled ? "text-ink-subtle" : "text-ink")}>{option.label}</span>
                <span className="block text-sm text-ink-muted">{option.hint}</span>
              </span>
            </label>
          );
        })}
      </div>
      {error && (
        <p id={errorId} className="mt-2 flex items-start gap-1.5 text-sm font-medium text-danger">
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          {error}
        </p>
      )}
    </fieldset>
  );
}

/**
 * Enrolment of a student by the gérant or the assistante: identity, contact, training profile
 * (formation traditionnelle B, AAC or CS) and gearbox, package, office and referent, and the legal
 * guardian of a minor. The API validates everything; on success the student's file opens.
 */
export function NewStudentForm({ options, today, fromQuote }: { options: StudentFormOptions; today: string; fromQuote: QuoteEnrolment | null }) {
  // Outside the keyed form: they drive what the form shows (guardian, allowed profiles).
  const [birthDate, setBirthDate] = useState(fromQuote?.values.birthDate ?? "");
  const [training, setTraining] = useState<TrainingProfile>(fromQuote?.training ?? "B");
  const [gearbox, setGearbox] = useState<TrainingGearbox>(fromQuote?.gearbox ?? "manuelle");
  const formRef = useRef<HTMLFormElement>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  const [state, formAction] = useActionState(createStudentAction, INITIAL_NEW_STUDENT_STATE);
  useFocusFirstInvalid(formRef, state, errorRef);

  const v = (name: string, fallback = "") => state.values?.[name] ?? fromQuote?.values[name] ?? fallback;
  const e = (name: string) => (state.status === "error" ? state.fieldErrors?.[name] : undefined);
  const age = ageOn(birthDate, today);
  const minor = age !== null && age < 18;
  const quotaReached = options.quota.used >= options.quota.limit;

  if (quotaReached) {
    return (
      <Alert
        tone="info"
        title="Limite de votre formule atteinte"
        action={
          <ButtonLink href="/gestion/abonnement#formules" variant="secondary">
            Voir les formules
          </ButtonLink>
        }
      >
        {options.quota.label} : {options.quota.used} sur {options.quota.limit}. Pour inscrire un nouvel élève, passez à la formule{" "}
        {options.upgradePlan?.name ?? "supérieure"}. Les élèves déjà inscrits ne sont pas concernés.
      </Alert>
    );
  }

  return (
    <form key={state.attempt ?? 0} ref={formRef} action={formAction} noValidate className="grid items-start gap-3 xl:grid-cols-2">
      {fromQuote && (
        <>
          <input type="hidden" name="quote" value={fromQuote.number ?? ""} />
          <input type="hidden" name="prospect" value={fromQuote.prospectId ?? ""} />
          <Alert tone="info" className="xl:col-span-full" title={fromQuote.number ? `D'après le devis ${fromQuote.number}` : "D'après la fiche du prospect"}>
            Vérifiez les champs repris et complétez les autres. {fromQuote.number ? "Le devis sera rattaché à l'élève, puis vous pourrez créer son contrat." : "Le prospect devient élève à l'inscription."}
          </Alert>
        </>
      )}
      {state.status === "error" && (
        <div ref={errorRef} tabIndex={-1} className="rounded-2xl outline-none xl:col-span-full">
          <Alert key={state.attempt} tone="danger" role="alert" title="L'élève n'a pas été inscrit">
            {state.message}
            {state.code === "quota_atteint" && (
              <>
                {" "}
                <Link href="/gestion/abonnement#formules" className="font-semibold text-brand underline">
                  Voir les formules
                </Link>
              </>
            )}
          </Alert>
        </div>
      )}

      <Section title="Identité">
        <TextField label="Prénom" name="firstName" defaultValue={v("firstName")} autoComplete="off" maxLength={60} required error={e("firstName")} />
        <TextField label="Nom" name="lastName" defaultValue={v("lastName")} autoComplete="off" maxLength={60} required error={e("lastName")} />
        <TextField
          label="Date de naissance"
          name="birthDate"
          type="date"
          value={birthDate}
          max={today}
          onChange={(event) => setBirthDate(event.target.value)}
          required
          error={e("birthDate")}
          hint={age !== null && age >= 0 ? `${age} ans${minor ? " : élève mineur, représentant légal obligatoire." : "."}` : undefined}
        />
        <SelectField label="Genre" name="gender" defaultValue={v("gender")} required error={e("gender")}>
          <option value="" disabled>
            Choisir…
          </option>
          {GENDERS.map((g) => (
            <option key={g} value={g}>
              {g}
            </option>
          ))}
        </SelectField>
        <TextField label="Lieu de naissance" name="birthPlace" defaultValue={v("birthPlace")} maxLength={80} autoComplete="off" error={e("birthPlace")} />
        <TextField
          label="NEPH"
          name="neph"
          defaultValue={v("neph")}
          inputMode="numeric"
          autoComplete="off"
          hint="12 chiffres. Laissez vide s'il n'est pas encore attribué."
          error={e("neph")}
        />
      </Section>

      <Section title="Coordonnées">
        <TextField label="E-mail" name="email" type="email" defaultValue={v("email")} autoComplete="off" required error={e("email")} hint="Sert aussi d'identifiant de connexion." />
        <TextField label="Téléphone" name="phone" type="tel" inputMode="tel" defaultValue={v("phone")} autoComplete="off" required error={e("phone")} />
        <TextField label="Téléphone secondaire" name="phoneSecondary" type="tel" inputMode="tel" defaultValue={v("phoneSecondary")} autoComplete="off" error={e("phoneSecondary")} />
        <TextField label="Adresse" name="address.line1" defaultValue={v("address.line1")} autoComplete="off" maxLength={120} required error={e("address.line1")} />
        <TextField
          label="Code postal"
          name="address.postalCode"
          defaultValue={v("address.postalCode")}
          inputMode="numeric"
          autoComplete="off"
          maxLength={5}
          required
          error={e("address.postalCode")}
        />
        <TextField label="Ville" name="address.city" defaultValue={v("address.city")} autoComplete="off" maxLength={80} required error={e("address.city")} />
      </Section>

      <Card>
        <CardHeader title="Formation" description="Le profil détermine l'espace de l'élève : « Mon parcours » apparaît en AAC et en CS." />
        <CardBody className="space-y-3">
          <RadioCards<TrainingProfile>
            name="training"
            legend="Profil de formation"
            value={training}
            onChange={setTraining}
            error={e("training")}
            stacked
            options={TRAINING_PROFILES.map((key) => {
              const tooYoung = age !== null && age < MINIMUM_AGE[key];
              return {
                value: key,
                label: TRAINING_PROFILE_META[key].full,
                hint: tooYoung ? `Dès ${MINIMUM_AGE[key]} ans : l'élève a ${age} ans.` : TRAINING_PROFILE_META[key].hint,
                // The chosen one stays enabled (a disabled radio is not sent): the API explains the refusal.
                disabled: tooYoung && key !== "B" && key !== training,
              };
            })}
          />
          <RadioCards<TrainingGearbox>
            name="gearbox"
            legend="Boîte de vitesses"
            value={gearbox}
            onChange={setGearbox}
            error={e("gearbox")}
            options={TRAINING_GEARBOXES.map((key) => ({
              value: key,
              label: `${GEARBOX_META[key].label} (${GEARBOX_META[key].short})`,
              hint: GEARBOX_META[key].hint,
            }))}
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <SelectField label="Formule" name="packageId" defaultValue={v("packageId", options.packages[0]?.id ?? "")} required error={e("packageId")}>
              {options.packages.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} · {formatHours(p.hours)} · {formatCurrency(p.price, { round: true })}
                </option>
              ))}
            </SelectField>
            <label className="flex min-h-12 cursor-pointer items-center gap-3 self-end">
              <input type="checkbox" name="accelerated" value="1" defaultChecked={v("accelerated") === "1"} className="size-5 shrink-0 accent-brand" />
              <span className="font-semibold text-ink">Formation accélérée</span>
            </label>
          </div>
        </CardBody>
      </Card>

      <Section title="Inscription">
        <SelectField label="Bureau" name="office" defaultValue={v("office", options.offices[0] ?? "")} required error={e("office")}>
          {options.offices.map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </SelectField>
        <SelectField label="Moniteur référent" name="referentInstructorId" defaultValue={v("referentInstructorId", options.instructors[0]?.id ?? "")} required error={e("referentInstructorId")}>
          {options.instructors.map((i) => (
            <option key={i.id} value={i.id}>
              {i.firstName} {i.lastName}
            </option>
          ))}
        </SelectField>
        <SelectField label="Type d'élève" name="studentType" defaultValue={v("studentType", "Particulier")} required error={e("studentType")}>
          {STUDENT_TYPES.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </SelectField>
        <SelectField label="Financeur" name="financer" defaultValue={v("financer", options.financers[0] ?? "")} required error={e("financer")}>
          {options.financers.map((f) => (
            <option key={f} value={f}>
              {f}
            </option>
          ))}
        </SelectField>
        <label className="flex min-h-12 cursor-pointer items-center gap-3 sm:col-span-2">
          <input
            type="checkbox"
            name="restrictedToReferent"
            value="1"
            defaultChecked={v("restrictedToReferent") === "1"}
            className="size-5 shrink-0 accent-brand"
          />
          <span className="font-semibold text-ink">Réservation limitée au moniteur référent</span>
        </label>
      </Section>

      {minor && (
        <Section title="Représentant légal" description="Obligatoire pour un élève mineur : il donne les autorisations et peut suivre la formation.">
          <TextField label="Prénom et nom" name="legalGuardian.name" defaultValue={v("legalGuardian.name")} autoComplete="off" required error={e("legalGuardian.name")} />
          <TextField label="Téléphone" name="legalGuardian.phone" type="tel" inputMode="tel" defaultValue={v("legalGuardian.phone")} autoComplete="off" required error={e("legalGuardian.phone")} />
          <TextField label="E-mail" name="legalGuardian.email" type="email" defaultValue={v("legalGuardian.email")} autoComplete="off" required error={e("legalGuardian.email")} />
        </Section>
      )}

      <div className="xl:col-span-full flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <ButtonLink href="/gestion/eleves" variant="secondary" size="lg">
          Annuler
        </ButtonLink>
        <SubmitButton size="lg" icon={<UserPlus className="size-5" aria-hidden />} pendingLabel="Inscription…">
          Inscrire l&apos;élève
        </SubmitButton>
      </div>
    </form>
  );
}
