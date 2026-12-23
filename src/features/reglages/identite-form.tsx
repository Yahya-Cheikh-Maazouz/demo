"use client";

import { Building2, MapPin, ReceiptText } from "lucide-react";
import { useActionState, useId, useRef, useState, type ReactNode } from "react";
import { Alert } from "@/components/ui/alert";
import { Field, inputStyles, TextField } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { useFocusAfterError } from "@/components/ui/use-focus-after-error";
import { legalFooter } from "@/features/administratif/devis/meta";
import { formatVatRate, VAT_RATES } from "@/lib/billing-amounts";
import { cn } from "@/lib/cn";
import { formatDate } from "@/lib/format";
import type { SchoolIdentity, SchoolQuality } from "@/lib/types";
import { INITIAL_IDENTITY_STATE } from "./identite-action-state";
import { saveIdentityAction } from "./identite-actions";
import { FORMS_WITH_CAPITAL, LEGAL_FORMS, QUALITIES, REPRESENTATIVE_ROLES } from "./identite-meta";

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

/**
 * The school's legal identity, entered once by the gérant and printed on every quote, invoice and
 * contract. Controlled fields, so they survive a validation error.
 */
export function IdentityForm({ identity, representative }: { identity: SchoolIdentity; representative: { name: string; role: string } }) {
  const [state, formAction] = useActionState(saveIdentityAction, INITIAL_IDENTITY_STATE);
  const formRef = useRef<HTMLFormElement>(null);
  const roleListId = useId();
  useFocusAfterError(formRef, state);

  const [values, setValues] = useState({
    legalName: identity.legalName,
    representativeName: representative.name,
    representativeRole: representative.role,
    legalForm: identity.legalForm,
    shareCapital: identity.shareCapital === null ? "" : String(identity.shareCapital).replace(".", ","),
    quality: identity.quality,
    registration: identity.registration,
    siret: identity.siret,
    vatNumber: identity.vatNumber ?? "",
    approvalNumber: identity.approvalNumber,
    addressLine1: identity.address.line1,
    postalCode: identity.address.postalCode,
    city: identity.address.city,
    email: identity.email,
    phone: identity.phone,
    defaultVatRate: String(identity.defaultVatRate),
    defaultQuoteValidityDays: String(identity.defaultQuoteValidityDays),
    footerText: identity.footerText,
  });
  type Key = keyof typeof values;
  const bind = (key: Key) => ({
    name: key,
    value: values[key],
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setValues((v) => ({ ...v, [key]: e.target.value })),
  });
  const errors = state.status === "error" ? state.fieldErrors : undefined;
  const capitalNeeded = FORMS_WITH_CAPITAL.has(values.legalForm);

  const capitalNumber = Number(values.shareCapital.replace(/[\s  €]/g, "").replace(",", "."));
  const preview = legalFooter({
    legalName: values.legalName || "Raison sociale",
    legalForm: values.legalForm,
    shareCapital: values.shareCapital && Number.isFinite(capitalNumber) ? capitalNumber : null,
    quality: values.quality,
    registration: values.registration || "RCS …",
    siret: values.siret.replace(/\s/g, "") || "…",
    vatNumber: values.vatNumber || null,
    approvalNumber: values.approvalNumber || "…",
    address: { line1: values.addressLine1 || "Adresse", postalCode: values.postalCode, city: values.city },
    email: values.email,
    phone: values.phone,
    logoUrl: null,
    certifications: [],
    defaultVatRate: Number(values.defaultVatRate),
    footerText: values.footerText,
  });

  return (
    <form ref={formRef} key={state.attempt ?? 0} action={formAction} noValidate className="space-y-5">
      {state.status === "success" && <Alert tone="success">{state.message}</Alert>}
      {state.status === "error" && (
        <Alert tone="danger" role="alert">
          {state.message}
        </Alert>
      )}

      <Group title="Société" icon={<Building2 className="size-4" aria-hidden />} description="Les mentions légales de l'exploitant, imprimées en bas de chaque document.">
        <TextField label="Raison sociale" required autoComplete="organization" maxLength={120} error={errors?.legalName} className="sm:col-span-2" {...bind("legalName")} />
        <TextField
          label="Responsable (nom et prénom)"
          autoComplete="off"
          maxLength={120}
          placeholder="Prénom Nom"
          error={errors?.representativeName}
          hint="Signe les contrats de formation au nom de l'auto-école. Requis pour les contrats, pas pour les devis."
          {...bind("representativeName")}
        />
        <TextField
          label="Fonction du responsable"
          autoComplete="off"
          maxLength={120}
          list={roleListId}
          placeholder="Gérant et directeur pédagogique"
          error={errors?.representativeRole}
          hint="Imprimée sous son nom, par exemple « Gérante et directrice pédagogique »."
          {...bind("representativeRole")}
        />
        <datalist id={roleListId}>
          {REPRESENTATIVE_ROLES.map((role) => (
            <option key={role} value={role} />
          ))}
        </datalist>
        <Field label="Forme juridique" required error={errors?.legalForm}>
          {({ id, describedBy, invalid }) => (
            <select id={id} aria-describedby={describedBy} aria-invalid={invalid || undefined} className={inputStyles} {...bind("legalForm")}>
              <option value="" disabled>
                Choisir…
              </option>
              {LEGAL_FORMS.map((f) => (
                <option key={f.value} value={f.value}>
                  {f.label}
                </option>
              ))}
            </select>
          )}
        </Field>
        <TextField
          label="Capital social (€)"
          required={capitalNeeded}
          inputMode="decimal"
          autoComplete="off"
          placeholder="8 000"
          error={errors?.shareCapital}
          hint={capitalNeeded ? `Obligatoire sur les documents d'une ${values.legalForm}.` : "Laissez vide pour une entreprise individuelle ou une association."}
          {...bind("shareCapital")}
        />
        <fieldset className="sm:col-span-2" aria-describedby={errors?.quality ? "qualite-erreur" : undefined}>
          <legend className="mb-1.5 text-sm font-semibold text-ink">
            Qualité de l&apos;exploitant <span className="text-danger" aria-hidden>*</span>
          </legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {QUALITIES.map((q) => (
              <label
                key={q.value}
                className="flex min-h-14 cursor-pointer items-start gap-3 rounded-xl border border-line-strong px-3 py-2.5 has-checked:border-brand has-checked:bg-brand-soft"
              >
                <input
                  type="radio"
                  name="quality"
                  value={q.value}
                  checked={values.quality === q.value}
                  onChange={() => setValues((v) => ({ ...v, quality: q.value as SchoolQuality }))}
                  className="mt-1 size-4 shrink-0 accent-brand"
                />
                <span>
                  <span className="block text-sm font-semibold text-ink">{q.label}</span>
                  <span className="block text-xs text-ink-muted">{q.hint}</span>
                </span>
              </label>
            ))}
          </div>
          {errors?.quality && (
            <p id="qualite-erreur" className="mt-1.5 text-sm font-medium text-danger">
              {errors.quality}
            </p>
          )}
        </fieldset>
        <TextField
          label="RCS ou RM"
          required
          autoComplete="off"
          maxLength={80}
          placeholder="RCS Paris 824 157 693"
          hint="« RCS » (commerce) ou « RM » (métiers), la ville et le SIREN."
          error={errors?.registration}
          {...bind("registration")}
        />
        <TextField
          label="SIRET"
          required
          inputMode="numeric"
          autoComplete="off"
          maxLength={17}
          placeholder="824 157 693 00014"
          hint="14 chiffres, vérifiés par l'algorithme de Luhn."
          error={errors?.siret}
          {...bind("siret")}
        />
        <TextField
          label="N° de TVA intracommunautaire"
          autoComplete="off"
          maxLength={20}
          placeholder="FR30824157693"
          hint="Laissez vide si l'auto-école n'est pas assujettie à la TVA."
          error={errors?.vatNumber}
          {...bind("vatNumber")}
        />
        <TextField
          label="N° d'agrément préfectoral"
          required
          autoComplete="off"
          maxLength={30}
          placeholder="E 15 075 0123 0"
          error={errors?.approvalNumber}
          {...bind("approvalNumber")}
        />
      </Group>

      <Group title="Coordonnées" icon={<MapPin className="size-4" aria-hidden />} description="En haut de chaque document, à côté du logo.">
        <TextField label="Adresse" required autoComplete="street-address" maxLength={120} error={errors?.["address.line1"]} className="sm:col-span-2" {...bind("addressLine1")} />
        <TextField label="Code postal" required inputMode="numeric" autoComplete="postal-code" maxLength={5} error={errors?.["address.postalCode"]} {...bind("postalCode")} />
        <TextField label="Ville" required autoComplete="address-level2" maxLength={80} error={errors?.["address.city"]} {...bind("city")} />
        <TextField label="E-mail" required type="email" inputMode="email" autoComplete="email" error={errors?.email} {...bind("email")} />
        <TextField label="Téléphone" required type="tel" inputMode="tel" autoComplete="tel" error={errors?.phone} {...bind("phone")} />
      </Group>

      <Group title="Devis et factures" icon={<ReceiptText className="size-4" aria-hidden />} description="Les valeurs proposées par défaut à chaque nouveau document.">
        <Field label="Taux de TVA par défaut" required error={errors?.defaultVatRate} hint="Appliqué aux lignes libres. Les formules ont leur propre taux.">
          {({ id, describedBy, invalid }) => (
            <select id={id} aria-describedby={describedBy} aria-invalid={invalid || undefined} className={inputStyles} {...bind("defaultVatRate")}>
              {VAT_RATES.map((rate) => (
                <option key={rate} value={rate}>
                  {formatVatRate(rate)}
                </option>
              ))}
            </select>
          )}
        </Field>
        <TextField
          label="Validité des devis (jours)"
          required
          inputMode="numeric"
          autoComplete="off"
          maxLength={3}
          error={errors?.defaultQuoteValidityDays}
          hint="14 jours au moins. Imprimée sur le devis : « Devis valable 30 jours »."
          {...bind("defaultQuoteValidityDays")}
        />
        <Field
          label="Texte en bas des documents"
          error={errors?.footerText}
          hint="Conditions de paiement, médiateur de la consommation… 500 caractères au plus."
          className="sm:col-span-2"
        >
          {({ id, describedBy, invalid }) => (
            <textarea
              id={id}
              rows={3}
              maxLength={500}
              aria-describedby={describedBy}
              aria-invalid={invalid || undefined}
              className={cn(inputStyles, "h-auto min-h-24 py-3")}
              {...bind("footerText")}
            />
          )}
        </Field>
      </Group>

      <section aria-labelledby="apercu-pied" className="rounded-2xl bg-subtle/70 p-4 sm:p-5">
        <h3 id="apercu-pied" className="eyebrow">
          Aperçu du pied de page
        </h3>
        <div className="mt-3 space-y-0.5 text-center text-xs leading-5 text-ink-muted">
          {values.footerText.trim() && <p className="mb-1 whitespace-pre-line">{values.footerText.trim()}</p>}
          {preview.map((line) => (
            <p key={line}>{line}</p>
          ))}
        </div>
      </section>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-ink-subtle">
          {identity.updatedAt ? (
            <>
              Modifiée le <time dateTime={identity.updatedAt}>{formatDate(identity.updatedAt)}</time>
              {identity.updatedBy ? ` par ${identity.updatedBy}` : ""}. Les documents déjà émis gardent l&apos;identité de leur date.
            </>
          ) : (
            "Les documents déjà émis gardent l'identité de leur date d'émission."
          )}
        </p>
        <SubmitButton size="lg" pendingLabel="Enregistrement…" className="shrink-0">
          Enregistrer l&apos;identité
        </SubmitButton>
      </div>
    </form>
  );
}
