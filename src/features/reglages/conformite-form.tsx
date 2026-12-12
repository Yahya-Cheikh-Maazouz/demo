"use client";

import { BadgeCheck, CircleAlert, Pencil, Scale, ShieldCheck, Landmark } from "lucide-react";
import Link from "next/link";
import { useActionState, useRef, useState, type ChangeEvent, type ReactNode } from "react";
import { Alert } from "@/components/ui/alert";
import { Field, inputStyles } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { useFocusAfterError } from "@/components/ui/use-focus-after-error";
import { cn } from "@/lib/cn";
import { formatDate } from "@/lib/format";
import type { SchoolCompliance } from "@/lib/types";
import { saveComplianceAction } from "./conformite-actions";
import { INITIAL_SETTINGS_STATE } from "./settings-action-state";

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

type Key =
  | "approvalValidUntil"
  | "insuranceCompany"
  | "insurancePolicyNumber"
  | "guaranteeOrganisation"
  | "guaranteeContractNumber"
  | "mediatorName"
  | "mediatorAddress"
  | "mediatorWebsite";

/**
 * A field the contract needs (or not, with `forContract` false). Empty and needed: an orange
 * border and « À compléter » with an icon (never the colour alone), as the person types.
 */
function ComplianceField({
  label,
  name,
  value,
  onChange,
  error,
  forContract = true,
  hint,
  className,
  ...input
}: {
  label: string;
  name: Key;
  value: string;
  onChange: (e: ChangeEvent<HTMLInputElement>) => void;
  error?: string;
  forContract?: boolean;
  hint?: string;
  className?: string;
} & Pick<React.ComponentProps<"input">, "type" | "inputMode" | "autoComplete" | "maxLength" | "placeholder">) {
  const missing = forContract && !value.trim();
  return (
    <Field
      label={label}
      error={error}
      className={className}
      hint={
        missing ? (
          <span className="inline-flex items-start gap-1.5 font-medium text-warning">
            <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />À compléter : requis pour faire signer un contrat.
          </span>
        ) : (
          (hint ?? (forContract ? "Requis pour faire signer un contrat." : "Facultatif."))
        )
      }
    >
      {({ id, describedBy, invalid }) => (
        <input
          id={id}
          name={name}
          value={value}
          onChange={onChange}
          aria-describedby={describedBy}
          aria-invalid={invalid || undefined}
          className={cn(inputStyles, missing && !invalid && "border-warning")}
          {...input}
        />
      )}
    </Field>
  );
}

/**
 * « Conformité » (C12): what the training contract prints besides the identity — approval
 * validity, RC insurance, financial guarantee, consumer mediator. Nothing here is required to
 * save, nor for quotes and invoices; an empty item only blocks the signature of a contract.
 */
export function ComplianceForm({ compliance, approvalNumber }: { compliance: SchoolCompliance; approvalNumber: string }) {
  const [state, formAction] = useActionState(saveComplianceAction, INITIAL_SETTINGS_STATE);
  const formRef = useRef<HTMLFormElement>(null);
  useFocusAfterError(formRef, state);

  const [values, setValues] = useState<Record<Key, string>>({
    approvalValidUntil: compliance.approvalValidUntil ?? "",
    insuranceCompany: compliance.insuranceCompany,
    insurancePolicyNumber: compliance.insurancePolicyNumber,
    guaranteeOrganisation: compliance.guaranteeOrganisation,
    guaranteeContractNumber: compliance.guaranteeContractNumber,
    mediatorName: compliance.mediatorName,
    mediatorAddress: compliance.mediatorAddress,
    mediatorWebsite: compliance.mediatorWebsite,
  });
  const errors = state.status === "error" ? state.fieldErrors : undefined;
  const bind = (name: Key) => ({
    name,
    value: values[name],
    onChange: (e: ChangeEvent<HTMLInputElement>) => setValues((v) => ({ ...v, [name]: e.target.value })),
    error: errors?.[name],
  });

  return (
    <form ref={formRef} key={state.attempt ?? 0} action={formAction} noValidate className="space-y-5">
      {state.status === "success" && <Alert tone="success">{state.message}</Alert>}
      {state.status === "error" && (
        <Alert tone="danger" role="alert">
          {state.message}
        </Alert>
      )}

      <Group
        title="Agrément préfectoral"
        icon={<BadgeCheck className="size-4" aria-hidden />}
        description="Le numéro est saisi avec l'identité ; indiquez ici jusqu'à quand l'agrément est valable."
      >
        <div className="space-y-1.5">
          <p className="text-sm font-semibold text-ink">N° d&apos;agrément</p>
          <div className="flex min-h-12 flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-xl border border-line bg-subtle/60 px-3.5 py-2">
            {approvalNumber ? (
              <span className="text-base font-semibold text-ink tabular-nums">{approvalNumber}</span>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-sm font-medium text-warning">
                <CircleAlert className="size-4 shrink-0" aria-hidden />
                Non renseigné
              </span>
            )}
            <Link href="/gestion/reglages?section=identite#identite" className="inline-flex min-h-11 items-center gap-1.5 rounded-lg text-sm font-semibold text-brand hover:underline">
              <Pencil className="size-3.5" aria-hidden />
              Modifier dans l&apos;identité
            </Link>
          </div>
        </div>
        <Field
          label="Fin de validité de l'agrément"
          error={errors?.approvalValidUntil}
          hint={values.approvalValidUntil && !errors?.approvalValidUntil ? `Imprimée sur le contrat : valable jusqu'au ${formatDate(values.approvalValidUntil)}.` : "Facultatif. Imprimée sur le contrat à côté du numéro."}
        >
          {({ id, describedBy, invalid }) => (
            <input
              id={id}
              type="date"
              name="approvalValidUntil"
              value={values.approvalValidUntil}
              onChange={(e) => setValues((v) => ({ ...v, approvalValidUntil: e.target.value }))}
              aria-describedby={describedBy}
              aria-invalid={invalid || undefined}
              className={inputStyles}
            />
          )}
        </Field>
      </Group>

      <Group
        title="Assurance responsabilité civile"
        icon={<ShieldCheck className="size-4" aria-hidden />}
        description="L'assurance qui couvre l'établissement, ses véhicules et ses élèves pendant la formation."
      >
        <ComplianceField label="Compagnie d'assurance" autoComplete="off" maxLength={120} placeholder="Nom de la compagnie" {...bind("insuranceCompany")} />
        <ComplianceField label="Numéro de police" autoComplete="off" maxLength={60} placeholder="RC-…" {...bind("insurancePolicyNumber")} />
      </Group>

      <Group
        title="Garantie financière"
        icon={<Landmark className="size-4" aria-hidden />}
        description="Elle protège les sommes versées d'avance par l'élève si l'auto-école cesse son activité."
      >
        <ComplianceField label="Organisme de garantie" autoComplete="off" maxLength={120} placeholder="Nom de l'organisme" {...bind("guaranteeOrganisation")} />
        <ComplianceField label="Numéro du contrat de garantie" autoComplete="off" maxLength={60} {...bind("guaranteeContractNumber")} />
      </Group>

      <Group
        title="Médiateur de la consommation"
        icon={<Scale className="size-4" aria-hidden />}
        description="Que l'élève peut saisir gratuitement en cas de litige. Imprimé sur les contrats."
      >
        <ComplianceField label="Nom du médiateur" autoComplete="off" maxLength={120} {...bind("mediatorName")} />
        <ComplianceField
          label="Site internet du médiateur"
          type="url"
          inputMode="url"
          autoComplete="off"
          maxLength={200}
          placeholder="https://www.mediateur.fr"
          {...bind("mediatorWebsite")}
        />
        <ComplianceField
          label="Adresse du médiateur"
          autoComplete="off"
          maxLength={200}
          forContract={false}
          hint="Facultatif. Imprimée sur le contrat quand elle est renseignée."
          className="sm:col-span-2"
          {...bind("mediatorAddress")}
        />
      </Group>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-ink-subtle">
          {compliance.updatedAt ? (
            <>
              Modifiée le <time dateTime={compliance.updatedAt}>{formatDate(compliance.updatedAt)}</time>
              {compliance.updatedBy ? ` par ${compliance.updatedBy}` : ""}. Les contrats déjà signés gardent les mentions de leur date.
            </>
          ) : (
            "Les contrats déjà signés gardent les mentions de leur date de signature."
          )}
        </p>
        <SubmitButton size="lg" pendingLabel="Enregistrement…" className="shrink-0">
          Enregistrer la conformité
        </SubmitButton>
      </div>
    </form>
  );
}
