"use client";

import { useActionState } from "react";
import { Alert } from "@/components/ui/alert";
import { ButtonLink } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Field, inputStyles, TextField } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { GEARBOX_META, TRAINING_GEARBOXES, TRAINING_PROFILES, TRAINING_PROFILE_META } from "@/features/parcours/training-meta";
import type { StudentFormOptions, StudentProfile } from "@/lib/types";
import { INITIAL_STUDENT_FILE_STATE } from "./action-state";
import { updateStudentAction } from "./edit-student-action";

function SelectField({ label, name, defaultValue, required, children }: { label: string; name: string; defaultValue: string; required?: boolean; children: React.ReactNode }) {
  return <Field label={label} required={required}>{({ id, describedBy, invalid }) => <select id={id} name={name} defaultValue={defaultValue} required={required} aria-describedby={describedBy} aria-invalid={invalid || undefined} className={inputStyles}>{children}</select>}</Field>;
}

export function EditStudentForm({ profile, options }: { profile: StudentProfile; options: StudentFormOptions }) {
  const [state, formAction] = useActionState(updateStudentAction, INITIAL_STUDENT_FILE_STATE);
  return (
    <form action={formAction} className="grid items-start gap-3 xl:grid-cols-2">
      <input type="hidden" name="studentId" value={profile.id} />
      {state.status === "error" && <div className="xl:col-span-2"><Alert tone="danger" role="alert" title="La fiche n’a pas été modifiée">{state.message}</Alert></div>}

      <Card><CardHeader title="Identité et dossier" description="Les champs sont revérifiés par l’API avant leur enregistrement." /><CardBody className="grid gap-3 sm:grid-cols-2">
        <TextField label="Prénom" name="firstName" defaultValue={profile.firstName} required maxLength={60} />
        <TextField label="Nom" name="lastName" defaultValue={profile.lastName} required maxLength={60} />
        <TextField label="Date de naissance" name="birthDate" type="date" defaultValue={profile.birthDate.slice(0, 10)} required />
        <SelectField label="Genre" name="gender" defaultValue={profile.gender} required><option value="Femme">Femme</option><option value="Homme">Homme</option><option value="Autre">Autre</option></SelectField>
        <TextField label="Lieu de naissance" name="birthPlace" defaultValue={profile.birthPlace ?? ""} maxLength={80} />
        <TextField label="NEPH" name="neph" defaultValue={profile.neph ?? ""} inputMode="numeric" hint="12 chiffres. Laissez vide s’il n’est pas encore attribué." />
        <SelectField label="État de la demande NEPH" name="nephStatus" defaultValue={profile.nephStatus === "a_demander" ? "a_demander" : "demande_en_cours"}>
          <option value="demande_en_cours">Demande en cours</option><option value="a_demander">À demander</option>
        </SelectField>
        <SelectField label="Bureau" name="office" defaultValue={profile.office} required>{options.offices.map((office) => <option key={office} value={office}>{office}</option>)}</SelectField>
      </CardBody></Card>

      <Card><CardHeader title="Coordonnées" /><CardBody className="grid gap-3 sm:grid-cols-2">
        <TextField label="E-mail" name="email" type="email" defaultValue={profile.email} required />
        <TextField label="Téléphone" name="phone" type="tel" defaultValue={profile.phone} required />
        <TextField label="Téléphone secondaire" name="phoneSecondary" type="tel" defaultValue={profile.phoneSecondary ?? ""} />
        <TextField label="Adresse" name="address.line1" defaultValue={profile.address.line1} required maxLength={120} />
        <TextField label="Code postal" name="address.postalCode" defaultValue={profile.address.postalCode} required inputMode="numeric" maxLength={5} />
        <TextField label="Ville" name="address.city" defaultValue={profile.address.city} required maxLength={80} />
      </CardBody></Card>

      <Card className="xl:col-span-2"><CardHeader title="Formation et suivi" description="La modification du parcours est synchronisée avec les règles de formation existantes." /><CardBody className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <SelectField label="Formation" name="training" defaultValue={profile.training} required>{TRAINING_PROFILES.map((key) => <option key={key} value={key}>{TRAINING_PROFILE_META[key].full}</option>)}</SelectField>
        <SelectField label="Boîte de vitesses" name="gearbox" defaultValue={profile.gearbox} required>{TRAINING_GEARBOXES.map((key) => <option key={key} value={key}>{GEARBOX_META[key].label}</option>)}</SelectField>
        <SelectField label="Moniteur référent" name="referentInstructorId" defaultValue={profile.referentInstructor.id} required>{options.instructors.map((instructor) => <option key={instructor.id} value={instructor.id}>{instructor.firstName} {instructor.lastName}</option>)}</SelectField>
        <SelectField label="Financeur" name="financer" defaultValue={profile.financer} required>{options.financers.map((financer) => <option key={financer} value={financer}>{financer}</option>)}</SelectField>
        <SelectField label="Type d’élève" name="studentType" defaultValue={profile.studentType} required><option value="Particulier">Particulier</option><option value="Entreprise">Entreprise</option></SelectField>
        <label className="flex min-h-10 items-center gap-2 text-sm font-medium text-ink"><input type="checkbox" name="accelerated" value="1" defaultChecked={profile.accelerated} className="size-4 accent-brand" />Formation accélérée</label>
        <label className="flex min-h-10 items-center gap-2 text-sm font-medium text-ink"><input type="checkbox" name="restrictedToReferent" value="1" defaultChecked={profile.restrictedToReferent} className="size-4 accent-brand" />Moniteur référent uniquement</label>
      </CardBody></Card>

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end xl:col-span-2">
        <ButtonLink href={`/gestion/eleves/${profile.id}`} variant="secondary">Annuler</ButtonLink>
        <SubmitButton pendingLabel="Enregistrement…">Enregistrer les modifications</SubmitButton>
      </div>
    </form>
  );
}
