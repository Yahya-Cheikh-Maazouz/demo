"use client";

// Step 1 « Dossier & Éval. », first screen: the candidate as the contract prints it (taken from the file, read-only, the
// sensitive values masked), then what the contract still needs, completed here and saved into the
// student's file (lieu de naissance, NEPH or its status, address, legal guardian of a minor).

import { useActionState, useState, type ReactNode } from "react";
import { Info, UserRound, UsersRound } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Field, inputStyles } from "@/components/ui/field";
import { RevealValue } from "@/components/ui/reveal-value";
import { NephValue } from "@/features/profil/neph-value";
import { GUARDIAN_QUALITIES, GUARDIAN_QUALITY_LABELS, NEPH_STATUS_LABELS } from "@/lib/contract-rules";
import { maskEmail, maskPhone } from "@/lib/format";
import type { ContractRubric, GuardianQuality, StudentProfile, TrainingContract } from "@/lib/types";
import { INITIAL_CONTRACT_STATE } from "../action-state";
import { saveStudentStepAction } from "../actions";
import { formatDay, rubricAnchor } from "../meta";
import { ActionMessage, ChoiceCards, StepActions, useFocusOnError } from "./form-bits";
import { SubSection, ValueList } from "./step-frame";

type StudentStepProps = {
  contract: TrainingContract;
  profile: StudentProfile;
  /** Draft and right to prepare the contract. */
  editable: boolean;
  /** Right to change the student's file (eleves.gerer). */
  canEditFile: boolean;
  /** « Modifier la formation » (server-rendered button), when allowed. */
  trainingEdit?: ReactNode;
  previousHref: string | null;
};

function Missing({ rubric }: { rubric: ContractRubric | undefined }) {
  if (!rubric || !rubric.applicable || rubric.complete) return null;
  return (
    <Alert tone="warning" title={`À compléter pour le contrat (${rubric.missing.length})`}>
      <ul className="list-disc space-y-0.5 pl-5">
        {rubric.missing.map((m) => (
          <li key={m}>{m}</li>
        ))}
      </ul>
    </Alert>
  );
}

function TextInput({
  name,
  label,
  value,
  onChange,
  error,
  hint,
  required,
  autoComplete,
  inputMode,
  maxLength,
  disabled,
  className,
}: {
  name: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  hint?: ReactNode;
  required?: boolean;
  autoComplete?: string;
  inputMode?: "text" | "numeric" | "tel" | "email";
  maxLength?: number;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <Field label={label} hint={hint} error={error} required={required} className={className}>
      {({ id, describedBy, invalid }) => (
        <input
          id={id}
          name={name}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-describedby={describedBy}
          aria-invalid={invalid || undefined}
          autoComplete={autoComplete}
          inputMode={inputMode}
          maxLength={maxLength}
          disabled={disabled}
          className={inputStyles}
        />
      )}
    </Field>
  );
}

export function StudentStep({ contract, profile, editable, canEditFile, trainingEdit, previousHref }: StudentStepProps) {
  const [state, formAction] = useActionState(saveStudentStepAction, INITIAL_CONTRACT_STATE);
  const { formRef, alertRef } = useFocusOnError(state);
  const errors = state.status === "error" ? (state.fieldErrors ?? {}) : {};
  const student = contract.student;
  const guardian = profile.legalGuardian;
  const rubric = (id: ContractRubric["id"]) => contract.completeness.rubrics.find((r) => r.id === id);
  const canChange = editable && canEditFile;

  const addressMissing = !profile.address.line1.trim() || !profile.address.postalCode.trim() || !profile.address.city.trim();
  const nephMissing = !profile.neph;

  const [birthPlace, setBirthPlace] = useState(profile.birthPlace ?? "");
  const [nephStatus, setNephStatus] = useState<"demande_en_cours" | "a_demander">(profile.nephStatus === "a_demander" ? "a_demander" : "demande_en_cours");
  const [neph, setNeph] = useState("");
  const [address, setAddress] = useState(profile.address);
  const [gName, setGName] = useState(guardian?.name ?? "");
  const [gQuality, setGQuality] = useState<GuardianQuality | null>(guardian?.quality ?? null);
  const [gSame, setGSame] = useState(guardian ? guardian.sameAddressAsStudent || guardian.address === null : true);
  const [gAddress, setGAddress] = useState(guardian?.address ?? { line1: "", postalCode: "", city: "" });
  const [gPhone, setGPhone] = useState("");
  const [gEmail, setGEmail] = useState("");

  const identity = [
    { label: "Référence du dossier", value: <span className="tabular-nums">{student.fileReference}</span> },
    { label: "Civilité", value: student.civility ?? <span className="font-medium text-ink-subtle italic">Non précisée</span> },
    { label: "Prénom", value: student.firstName },
    { label: "Nom", value: student.lastName },
    { label: "Date de naissance", value: formatDay(student.birthDate.slice(0, 10)) },
    {
      label: "Âge à la date du contrat",
      value: (
        <span className="flex flex-wrap items-center gap-2">
          {student.age} ans
          <Badge tone={student.isMinor ? "brand" : "neutral"}>
            {student.isMinor ? (student.gender === "Femme" ? "Mineure" : "Mineur") : student.gender === "Femme" ? "Majeure" : "Majeur"}
          </Badge>
        </span>
      ),
    },
    {
      label: "Téléphone",
      value: (
        <RevealValue
          value={student.phone}
          masked={maskPhone(student.phone)}
          maskedLabel={`masqué, se termine par ${student.phone.replace(/\D/g, "").slice(-2)}`}
          noun="le téléphone"
        />
      ),
    },
    {
      label: "E-mail",
      value: (
        <RevealValue
          value={<span className="break-all">{student.email}</span>}
          masked={maskEmail(student.email)}
          maskedLabel="adresse e-mail masquée"
          noun="l'e-mail"
        />
      ),
    },
    {
      label: "Adresse",
      wide: true,
      value: addressMissing ? (
        <span className="font-medium text-warning">Incomplète</span>
      ) : (
        <RevealValue
          value={`${student.address.line1}, ${student.address.postalCode} ${student.address.city}`}
          masked={`•••, ${student.address.postalCode} ${student.address.city}`}
          maskedLabel={`adresse masquée, ${student.address.city}`}
          noun="l'adresse"
        />
      ),
    },
    {
      label: "NEPH",
      value: student.neph ? <NephValue neph={student.neph} /> : <span>{NEPH_STATUS_LABELS[student.nephStatus]}</span>,
    },
  ];

  return (
    <div className="space-y-6">
      {/* Outside the form: « Modifier la formation » opens a dialog with its own form. */}
      <SubSection
        title="Formation"
        description="Reprise du profil de formation de l'élève : elle décide des formules proposées à l'étape 2."
        aside={trainingEdit}
      >
        <ValueList
          items={[
            { label: "Catégorie", value: "Permis B" },
            {
              label: "Filière",
              value:
                contract.training.profile === "B"
                  ? "Traditionnelle (B)"
                  : contract.training.profile === "AAC"
                    ? "Apprentissage anticipé (AAC)"
                    : "Conduite supervisée (CS)",
            },
            { label: "Boîte de vitesses", value: contract.training.gearbox === "automatique" ? "Automatique (B78)" : "Manuelle" },
          ]}
          className="@md:grid-cols-3"
        />
      </SubSection>
      <form ref={formRef} key={state.attempt ?? 0} action={formAction} className="space-y-6" noValidate>
        <input type="hidden" name="contractId" value={contract.id} />
        <ActionMessage state={state} alertRef={alertRef} />

        <SubSection
          id={rubricAnchor("eleve")}
          title="Identité et coordonnées"
          description="Reprises automatiquement du dossier de l'élève. Les données sensibles restent masquées : « Afficher » pour les vérifier avec l'élève."
        >
          <Missing rubric={rubric("eleve")} />
          <ValueList items={identity} />

          {canChange ? (
            <div className="grid gap-3 @lg:grid-cols-2">
              <TextInput
                name="birthPlace"
                label="Lieu de naissance"
                value={birthPlace}
                onChange={setBirthPlace}
                error={errors.birthPlace}
                hint="Ville et département, par exemple Montreuil (93). Imprimé à l'article 1."
                required
                maxLength={80}
              />
              {nephMissing && (
                <>
                  <input type="hidden" name="nephShown" value="1" />
                  <Field label="Statut du NEPH" error={errors.nephStatus} hint="Le numéro n'est pas encore attribué par l'ANTS." required>
                    {({ id, describedBy, invalid }) => (
                      <select
                        id={id}
                        name="nephStatus"
                        value={nephStatus}
                        onChange={(e) => setNephStatus(e.target.value as "demande_en_cours" | "a_demander")}
                        aria-describedby={describedBy}
                        aria-invalid={invalid || undefined}
                        className={inputStyles}
                      >
                        <option value="demande_en_cours">{NEPH_STATUS_LABELS.demande_en_cours}</option>
                        <option value="a_demander">{NEPH_STATUS_LABELS.a_demander}</option>
                      </select>
                    )}
                  </Field>
                  <TextInput
                    name="neph"
                    label="Numéro NEPH, s'il vient d'être reçu"
                    value={neph}
                    onChange={setNeph}
                    error={errors.neph}
                    hint="12 chiffres. Laissez vide tant que l'ANTS ne l'a pas attribué."
                    inputMode="numeric"
                    maxLength={14}
                    autoComplete="off"
                  />
                </>
              )}
            </div>
          ) : (
            !canEditFile &&
            editable && (
              <Alert tone="info" icon={Info}>
                Votre compte ne peut pas modifier les dossiers élèves : demandez au gérant de compléter ce qui manque.
              </Alert>
            )
          )}

          {canChange && addressMissing && (
            <fieldset className="space-y-3">
              <legend className="text-sm font-semibold text-ink">Adresse de l&apos;élève</legend>
              <input type="hidden" name="addressShown" value="1" />
              <div className="grid gap-3 @2xl:grid-cols-[minmax(0,1fr)_9rem_minmax(0,14rem)]">
                <TextInput
                  name="address.line1"
                  label="Adresse"
                  value={address.line1}
                  onChange={(v) => setAddress({ ...address, line1: v })}
                  error={errors["address.line1"]}
                  required
                  autoComplete="street-address"
                />
                <TextInput
                  name="address.postalCode"
                  label="Code postal"
                  value={address.postalCode}
                  onChange={(v) => setAddress({ ...address, postalCode: v })}
                  error={errors["address.postalCode"]}
                  required
                  inputMode="numeric"
                  maxLength={5}
                  autoComplete="postal-code"
                />
                <TextInput
                  name="address.city"
                  label="Ville"
                  value={address.city}
                  onChange={(v) => setAddress({ ...address, city: v })}
                  error={errors["address.city"]}
                  required
                  autoComplete="address-level2"
                />
              </div>
            </fieldset>
          )}
        </SubSection>

        {student.isMinor && (
          <SubSection
            id={rubricAnchor("representant_legal")}
            title="Représentant légal du mineur"
            description="Il signe le contrat avec l'élève et s'engage sur le règlement. Obligatoire pour un élève mineur."
            aside={
              contract.guardian?.hasParentAccount ? (
                <Badge tone="success" icon={UsersRound}>
                  Espace parent actif
                </Badge>
              ) : (
                <Badge tone="neutral" icon={UserRound}>
                  Pas d&apos;espace parent
                </Badge>
              )
            }
          >
            <Missing rubric={rubric("representant_legal")} />
            {canChange ? (
              <div className="space-y-4">
                <input type="hidden" name="guardianShown" value="1" />
                <TextInput
                  name="legalGuardian.name"
                  label="Nom et prénom"
                  value={gName}
                  onChange={setGName}
                  error={errors["legalGuardian.name"]}
                  required
                  autoComplete="off"
                  maxLength={120}
                />
                <ChoiceCards<GuardianQuality>
                  name="legalGuardian.quality"
                  legend="Qualité du représentant"
                  required
                  columns={3}
                  value={gQuality}
                  onChange={setGQuality}
                  error={errors["legalGuardian.quality"]}
                  options={GUARDIAN_QUALITIES.map((q) => ({ value: q, label: GUARDIAN_QUALITY_LABELS[q] }))}
                />
                <div className="space-y-3">
                  <label className="flex min-h-(--button-height) cursor-pointer items-center gap-3 rounded-xl border border-line-strong bg-surface px-3.5 py-2.5 text-sm font-semibold text-ink hover:bg-subtle">
                    <input
                      type="checkbox"
                      name="legalGuardian.sameAddress"
                      value="1"
                      checked={gSame}
                      onChange={(e) => setGSame(e.target.checked)}
                      className="size-5 shrink-0 accent-brand"
                    />
                    Même adresse que l&apos;élève
                  </label>
                  {!gSame && (
                    <div className="grid gap-3 @2xl:grid-cols-[minmax(0,1fr)_9rem_minmax(0,14rem)]">
                      <TextInput
                        name="legalGuardian.address.line1"
                        label="Adresse du représentant"
                        value={gAddress.line1}
                        onChange={(v) => setGAddress({ ...gAddress, line1: v })}
                        error={errors["legalGuardian.address.line1"]}
                        required
                        autoComplete="off"
                      />
                      <TextInput
                        name="legalGuardian.address.postalCode"
                        label="Code postal"
                        value={gAddress.postalCode}
                        onChange={(v) => setGAddress({ ...gAddress, postalCode: v })}
                        error={errors["legalGuardian.address.postalCode"]}
                        required
                        inputMode="numeric"
                        maxLength={5}
                        autoComplete="off"
                      />
                      <TextInput
                        name="legalGuardian.address.city"
                        label="Ville"
                        value={gAddress.city}
                        onChange={(v) => setGAddress({ ...gAddress, city: v })}
                        error={errors["legalGuardian.address.city"]}
                        required
                        autoComplete="off"
                      />
                    </div>
                  )}
                </div>
                {guardian ? (
                  <ValueList
                    items={[
                      {
                        label: "Téléphone",
                        value: (
                          <RevealValue
                            value={guardian.phone}
                            masked={maskPhone(guardian.phone)}
                            maskedLabel={`masqué, se termine par ${guardian.phone.replace(/\D/g, "").slice(-2)}`}
                            noun="le téléphone du représentant"
                          />
                        ),
                      },
                      {
                        label: "E-mail (signature à distance)",
                        value: (
                          <RevealValue
                            value={<span className="break-all">{guardian.email}</span>}
                            masked={maskEmail(guardian.email)}
                            maskedLabel="adresse e-mail masquée"
                            noun="l'e-mail du représentant"
                          />
                        ),
                      },
                    ]}
                  />
                ) : (
                  <div className="grid gap-3 @lg:grid-cols-2">
                    <TextInput
                      name="legalGuardian.phone"
                      label="Téléphone"
                      value={gPhone}
                      onChange={setGPhone}
                      error={errors["legalGuardian.phone"]}
                      required
                      inputMode="tel"
                      autoComplete="off"
                    />
                    <TextInput
                      name="legalGuardian.email"
                      label="E-mail pour la signature à distance"
                      value={gEmail}
                      onChange={setGEmail}
                      error={errors["legalGuardian.email"]}
                      required
                      inputMode="email"
                      autoComplete="off"
                    />
                  </div>
                )}
              </div>
            ) : (
              <ValueList
                items={[
                  { label: "Nom et prénom", value: contract.guardian?.name || "—" },
                  { label: "Qualité", value: contract.guardian?.quality ? GUARDIAN_QUALITY_LABELS[contract.guardian.quality] : "—" },
                  {
                    label: "Adresse",
                    value: contract.guardian?.sameAddressAsStudent
                      ? "Même adresse que l'élève"
                      : contract.guardian?.address
                        ? `${contract.guardian.address.postalCode} ${contract.guardian.address.city}`
                        : "—",
                  },
                ]}
              />
            )}
          </SubSection>
        )}

        {/* Otherwise the page renders the links of the step (nothing to save here). */}
        {canChange && <StepActions previousHref={previousHref} next="evaluation" />}
      </form>
    </div>
  );
}
