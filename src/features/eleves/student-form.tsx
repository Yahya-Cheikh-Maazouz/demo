"use client";

// « Fiche complète d'inscription »: the six numbered sections of the client's demo, for a new student
// and for the edition of a file. The API validates everything; its messages come back by field name.

import { useActionState, useEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { Check, Plus } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { ButtonLink } from "@/components/ui/button";
import { Field, inputStyles, TextField } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { GEARBOX_META, TRAINING_GEARBOXES, TRAINING_PROFILES, TRAINING_PROFILE_META } from "@/features/parcours/training-meta";
import { useFocusFirstInvalid } from "@/features/parcours/use-focus-invalid";
import { checkFile } from "@/features/reglages/identite-images";
import { LOGO_TYPES } from "@/features/reglages/identite-meta";
import { cn } from "@/lib/cn";
import { formatCurrency, formatHours } from "@/lib/format";
import { CONTACT_CHANNELS, isFrance } from "@/lib/student-contact";
import { PHOTO_MAX_BYTES } from "@/lib/student-dossier";
import type { ContactChannel, StudentFormOptions, TrainingProfile } from "@/lib/types";
import { INITIAL_NEW_STUDENT_STATE, type NewStudentActionState } from "./action-state";
import { FORM_SECTIONS, PATTERNS, sectionsInError, type FormSectionId, type GuardianSituation } from "./student-form-data";
import { StudentPhoto } from "./student-photo";

/** Youngest age of each profile (the API checks it too): AAC from 15, CS from 18. */
const MINIMUM_AGE: Record<TrainingProfile, number> = { B: 15, AAC: 15, CS: 18 };
const CARD = "rounded-xl border border-line bg-[#fafcfb]";
const NOTE = "text-xs text-ink-muted";

/** Whole years between two Paris days ("YYYY-MM-DD"), or null while the birth date is incomplete. */
function ageOn(birth: string, today: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(birth)) return null;
  const [by, bm, bd] = birth.split("-").map(Number);
  const [ty, tm, td] = today.split("-").map(Number);
  return ty - by - (tm < bm || (tm === bm && td < bd) ? 1 : 0);
}
const yearsBefore = (today: string, years: number) => `${Number(today.slice(0, 4)) - years}${today.slice(4)}`;

function Section({ id, title, description, children }: { id: FormSectionId; title: string; description: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-titre`} className="scroll-mt-32 border-t border-line py-3.5 first:border-t-0">
      <div className="flex items-center gap-2.5">
        <span aria-hidden className="flex size-7 shrink-0 items-center justify-center rounded-md bg-brand-soft text-[13px] font-bold text-brand">0{FORM_SECTIONS.findIndex((s) => s.id === id) + 1}</span>
        <div>
          <h2 id={`${id}-titre`} className="text-[15px]! leading-5 font-bold text-ink">{title}</h2>
          <p className={NOTE}>{description}</p>
        </div>
      </div>
      <div className="mt-3 grid gap-x-3 gap-y-3 sm:grid-cols-2 xl:grid-cols-4">{children}</div>
    </section>
  );
}

function SelectField({ label, error, hint, required = true, className, children, ...props }: ComponentProps<"select"> & { label: string; error?: string; hint?: string }) {
  return (
    <Field label={label} error={error} hint={hint} required={required} className={className}>
      {({ id, describedBy, invalid }) => <select id={id} aria-describedby={describedBy} aria-invalid={invalid || undefined} required={required} className={inputStyles} {...props}>{children}</select>}
    </Field>
  );
}

function CheckCard({ title, hint, error, required, className, ...props }: ComponentProps<"input"> & { title: string; hint: string; error?: string }) {
  const errorId = error ? `${props.name}-erreur` : undefined;
  return (
    <div className={cn("self-end", className)}>
      <label className={cn(CARD, "flex min-h-[62px] cursor-pointer items-center gap-3.5 px-3.5 py-2.5 has-focus-visible:ring-4 has-focus-visible:ring-brand/20", error && "border-danger")}>
        <input type="checkbox" value="1" required={required} aria-invalid={error ? true : undefined} aria-describedby={errorId} className="size-4 shrink-0 accent-brand" {...props} />
        <span>
          <span className="block text-sm font-bold text-ink">{title}{required && <span aria-hidden className="text-danger"> *</span>}</span>
          <span className={cn("block", NOTE)}>{hint}</span>
        </span>
      </label>
      {error && <p id={errorId} className="mt-1 text-sm font-medium text-danger">{error}</p>}
    </div>
  );
}

function PersonCard({ badge, title, hint, children }: { badge: string; title: string; hint: string; children: ReactNode }) {
  return (
    <fieldset className={cn(CARD, "min-w-0 px-3.5 pb-3.5 xl:max-[1440px]:col-span-2")}>
      <legend className="flex items-center gap-2.5 px-1">
        <span aria-hidden className="flex size-[30px] shrink-0 items-center justify-center rounded-md bg-brand-soft text-[11px] font-bold text-brand">{badge}</span>
        <span><span className="block text-sm font-bold text-ink">{title}</span><span className={cn("block", NOTE)}>{hint}</span></span>
      </legend>
      <div className="mt-1.5 space-y-2.5">{children}</div>
    </fieldset>
  );
}

export function StudentForm({
  mode, title, description, options, today, defaults, photoUrl = null, action, cancelHref, otherCompanions = 0, children,
}: {
  mode: "creation" | "modification";
  title: string;
  description: string;
  options: StudentFormOptions;
  /** Paris day, "YYYY-MM-DD". */
  today: string;
  /** Values by field name; what was typed takes over after a refusal. */
  defaults: Record<string, string>;
  /** The photo of the file as it stands. */
  photoUrl?: string | null;
  action: (prev: NewStudentActionState, formData: FormData) => Promise<NewStudentActionState>;
  cancelHref: string;
  /** Accompagnateurs after the first one: they are managed in « Livret ». */
  otherCompanions?: number;
  /** Hidden fields and notices. */
  children?: ReactNode;
}) {
  const creation = mode === "creation";
  const [state, formAction] = useActionState(action, INITIAL_NEW_STUDENT_STATE);
  const v = (name: string, fallback = "") => state.values?.[name] ?? defaults[name] ?? fallback;
  const e = (name: string) => (state.status === "error" ? state.fieldErrors?.[name] : undefined);
  const formRef = useRef<HTMLFormElement>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  useFocusFirstInvalid(formRef, state, errorRef);

  // Outside the keyed form: they decide what it shows.
  const [birthDate, setBirthDate] = useState(defaults.birthDate ?? "");
  const [training, setTraining] = useState((defaults.training as TrainingProfile) ?? "B");
  const [chosen, setChosen] = useState<GuardianSituation>((defaults.guardianSituation as GuardianSituation) ?? "aucun");
  const [channels, setChannels] = useState<ContactChannel[]>(() => CONTACT_CHANNELS.map((c) => c.key).filter((key) => (defaults.contactChannels ?? "telephone,email,sms,notification").split(",").includes(key)));
  const [country, setCountry] = useState(defaults["address.country"] ?? "France");
  // The file is kept here: a file input comes back empty after a refusal. `file` null: photo removed.
  const [photo, setPhoto] = useState<{ file: File | null; url: string | null } | null>(null);
  // Undefined until a new choice: the server's answer stands.
  const [photoProblem, setPhotoProblem] = useState<string | null>();
  const shownPhoto = photo ? photo.url : photoUrl;
  const photoError = photoProblem === undefined ? e("photo") : photoProblem;
  const choosePhoto = (file: File | undefined) => {
    if (!file) return;
    const problem = checkFile(file, PHOTO_MAX_BYTES);
    setPhotoProblem(problem);
    if (problem) return;
    const reader = new FileReader();
    reader.onload = () => setPhoto({ file, url: String(reader.result) });
    reader.readAsDataURL(file);
  };
  const send = (formData: FormData) => {
    if (photo) formData.set("photo", photo.file ?? "");
    setPhotoProblem(undefined);
    formAction(formData);
  };
  const age = ageOn(birthDate, today);
  const minor = age !== null && age < 18;
  // A minor always has a legal guardian: the first parent unless told otherwise.
  const situation: GuardianSituation = minor && chosen === "aucun" ? "parent1" : chosen;
  const tooYoung = age !== null && age < MINIMUM_AGE[training] ? `Ouvert dès ${MINIMUM_AGE[training]} ans : l’élève a ${age} ans.` : undefined;

  const [complete, setComplete] = useState<FormSectionId[]>([]);
  const [edits, setEdits] = useState(0);
  // Read from the fields themselves, once React has drawn them.
  useEffect(() => {
    const form = formRef.current;
    if (!form) return;
    const refused = (el: HTMLInputElement | HTMLSelectElement) =>
      !el.validity.valid || el.dataset.refused !== undefined || (el instanceof HTMLInputElement && el.type !== "checkbox" && el.getAttribute("aria-invalid") === "true" && el.value === el.defaultValue);
    setComplete(FORM_SECTIONS.filter((s) => ![...form.querySelectorAll<HTMLInputElement | HTMLSelectElement>(`#${s.id} :is(input, select)`)].some(refused)).map((s) => s.id));
  }, [edits, state, situation, channels, training, birthDate, country]);

  const inError = state.status === "error" ? sectionsInError(state.fieldErrors) : [];
  const left = FORM_SECTIONS.filter((s) => !complete.includes(s.id));

  /** The three fields of a parent, of the guardian or of the companion. */
  const person = (key: string, { errors = key, required = false } = {}) => (
    <>
      <TextField label="Nom et prénom" name={`${key}.name`} defaultValue={v(`${key}.name`)} autoComplete="off" maxLength={120} required={required} error={e(`${errors}.name`)} />
      <TextField label="Numéro de téléphone" name={`${key}.phone`} type="tel" pattern={PATTERNS.phone} defaultValue={v(`${key}.phone`)} autoComplete="off" required={required} error={e(`${errors}.phone`)} />
      <TextField label="Adresse e-mail" name={`${key}.email`} type="email" pattern={PATTERNS.email} defaultValue={v(`${key}.email`)} autoComplete="off" required={required} error={e(`${errors}.email`)} />
    </>
  );
  const parent = (slot: 1 | 2) => person(`parents.${slot - 1}`, situation === `parent${slot}` ? { errors: "legalGuardian", required: true } : {});

  return (
    <form
      key={state.attempt ?? 0} ref={formRef} action={send} noValidate onInput={() => setEdits((n) => n + 1)}
      className="w-full rounded-2xl border border-line bg-surface shadow-card [&_:is(input,select)]:scroll-my-32 [&_label]:text-[13px] [&_label]:text-ink-muted"
    >
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3 rounded-t-2xl az-profil px-3.5 pt-4 pb-3">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold tracking-[0.12em] text-ink-muted uppercase">Fiche complète d’inscription</p>
          <h1 className="mt-0.5 text-lg! leading-6 font-bold text-ink">{title}</h1>
          <p className="mt-0.5 text-[13px] text-ink-muted">{description}</p>
        </div>
        <p role="status" className="inline-flex items-center gap-2 rounded-full border border-line-strong bg-surface py-1.5 pr-3 pl-2 text-[13px] font-bold text-brand">
          <span className="flex size-[22px] items-center justify-center rounded-full bg-brand text-xs text-on-brand tabular-nums">{complete.length}</span>
          {complete.length > 1 ? "rubriques complètes" : "rubrique complète"}<span className="sr-only"> sur {FORM_SECTIONS.length}</span>
        </p>
      </div>
      <nav aria-label="Rubriques de la fiche" className="sticky top-(--staff-bar-height) z-20 flex gap-6 overflow-x-auto border-y border-line bg-surface px-3.5 [scrollbar-width:none]">
        {FORM_SECTIONS.map((s) => (
          <a key={s.id} href={`#${s.id}`} className={cn("flex min-h-(--button-height) shrink-0 items-center gap-1.5 text-[13px] font-semibold hover:text-brand focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand", inError.includes(s) ? "text-danger" : "text-ink-muted")}>
            {s.label}{inError.includes(s) && <span className="sr-only"> (à corriger)</span>}
          </a>
        ))}
      </nav>

      <div className="px-3.5 pb-4">
        <div className="space-y-2.5 not-empty:pt-4">
          {children}
          {state.status === "error" && (
            <div ref={errorRef} tabIndex={-1} className="rounded-2xl outline-none">
              <Alert key={state.attempt} tone="danger" role="alert" title={creation ? "Le dossier n’a pas été créé" : "La fiche n’a pas été modifiée"}>
                {state.message}{inError.length > 0 && ` À corriger dans : ${inError.map((s) => s.label).join(", ")}.`}
              </Alert>
            </div>
          )}
        </div>

        <Section id="identite" title="Profil et identité" description={creation ? "Photo, état du dossier et état civil" : "Photo et état civil"}>
          <div className={cn("grid items-start gap-x-4 gap-y-3 sm:col-span-2", creation && "sm:grid-cols-[minmax(0,1.8fr)_minmax(0,1fr)]")}>
            <div>
              <div className={cn("flex min-h-[62px] items-center gap-3 rounded-xl border border-dashed border-brand/35 bg-success-soft/50 pr-3 has-focus-visible:ring-4 has-focus-visible:ring-brand/20", photoError && "border-danger")}>
                <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3.5 px-3 py-2">
                  <input type="file" accept={LOGO_TYPES.join()} aria-invalid={photoError ? true : undefined} aria-describedby={photoError ? "photo-erreur" : undefined} onChange={(event) => choosePhoto(event.target.files?.[0])} className="sr-only" />
                  <StudentPhoto src={shownPhoto} initials="+" className="size-11 bg-brand/15 text-xl font-medium text-brand" />
                  <span className="min-w-0">
                    <span className="block text-sm font-bold text-ink">{shownPhoto ? "Changer la photo de l’élève" : "Ajouter la photo de l’élève"}</span>
                    <span className={cn("block truncate", NOTE)}>{photo?.file?.name ?? "JPG, PNG ou WebP · 600 Ko maximum"}</span>
                  </span>
                </label>
                {shownPhoto && <button type="button" onClick={() => { setPhoto(photoUrl ? { file: null, url: null } : null); setPhotoProblem(null); }} className="min-h-(--button-height) text-[13px] font-medium text-brand hover:underline">Retirer</button>}
              </div>
              {photoError && <p id="photo-erreur" role="alert" className="mt-1 text-sm font-medium text-danger">{photoError}</p>}
            </div>
            {creation && (
              <SelectField label="État initial du dossier" name="initialState" defaultValue={v("initialState", "a_completer")}>
                <option value="a_completer">À compléter</option><option value="actif">Actif</option><option value="inactif">Inactif</option>
              </SelectField>
            )}
          </div>
          <TextField label="Prénom" name="firstName" pattern={PATTERNS.text} defaultValue={v("firstName")} autoComplete="off" maxLength={60} required error={e("firstName")} />
          <TextField label="Nom" name="lastName" pattern={PATTERNS.text} defaultValue={v("lastName")} autoComplete="off" maxLength={60} required error={e("lastName")} />
          <TextField label="Date de naissance" name="birthDate" type="date" defaultValue={v("birthDate")} min={yearsBefore(today, 99)} max={yearsBefore(today, 14)} onChange={(event) => setBirthDate(event.target.value)} required error={e("birthDate")} />
          <TextField label="Âge calculé" value={age !== null && age >= 0 ? `${age} ans${minor ? " · élève mineur" : ""}` : ""} placeholder="Selon la date de naissance" readOnly tabIndex={-1} />
          <SelectField label="Genre" name="gender" defaultValue={v("gender")} error={e("gender")}>
            <option value="" disabled>Choisir…</option>
            <option value="Homme">Homme</option><option value="Femme">Femme</option><option value="Autre">Autre</option>
          </SelectField>
          <TextField label="Nationalité" name="nationality" defaultValue={v("nationality")} autoComplete="off" maxLength={60} error={e("nationality")} />
          <TextField label="Numéro NEPH" name="neph" pattern={PATTERNS.neph} defaultValue={v("neph")} inputMode="numeric" autoComplete="off" placeholder="À renseigner si disponible" error={e("neph")} />
          <TextField label="Lieu de naissance" name="birthPlace" pattern={PATTERNS.text} defaultValue={v("birthPlace")} autoComplete="off" maxLength={80} placeholder="Ville et pays" required={creation} error={e("birthPlace")} />
        </Section>

        <Section id="inscription" title="Identité et inscription" description="Type, financeur, bureau, permis et rythme">
          {creation && <TextField label="Date d’inscription" name="enrolledOn" type="date" defaultValue={v("enrolledOn", today)} min={`${Number(today.slice(0, 4)) - 10}-01-01`} max={today} required error={e("enrolledOn")} />}
          <SelectField label="Type d’élève" name="studentType" defaultValue={v("studentType", "Particulier")} error={e("studentType")}><option value="Particulier">Particulier</option><option value="Entreprise">Entreprise</option></SelectField>
          <SelectField label="Financeur" name="financer" defaultValue={v("financer", options.financers[0] ?? "")} error={e("financer")}>{options.financers.map((f) => <option key={f} value={f}>{f}</option>)}</SelectField>
          <SelectField label="Bureau d’inscription" name="office" defaultValue={v("office", options.offices[0] ?? "")} error={e("office")}>{options.offices.map((o) => <option key={o} value={o}>{o}</option>)}</SelectField>
          <SelectField label="Formation suivie" name="training" defaultValue={v("training", "B")} onChange={(event) => setTraining(event.target.value as TrainingProfile)} data-refused={tooYoung && ""} error={tooYoung ?? e("training")}>
            {TRAINING_PROFILES.map((key) => <option key={key} value={key}>{key === "B" ? "Permis B" : TRAINING_PROFILE_META[key].full}</option>)}
          </SelectField>
          <SelectField label="Catégorie de permis"><option>B</option></SelectField>
          <SelectField label="Type de boîte" name="gearbox" defaultValue={v("gearbox", "manuelle")} error={e("gearbox")}>{TRAINING_GEARBOXES.map((key) => <option key={key} value={key}>{GEARBOX_META[key].label}</option>)}</SelectField>
          <CheckCard name="accelerated" title="Formation accélérée" hint="Afficher la priorité dans le suivi" defaultChecked={v("accelerated") === "1"} />
          {creation ? (
            <SelectField label="Formule" name="packageId" defaultValue={v("packageId", options.packages[0]?.id ?? "")} error={e("packageId")} className="sm:col-span-2">
              {options.packages.map((p) => <option key={p.id} value={p.id}>{p.name} · {formatHours(p.hours)} · {formatCurrency(p.price, { round: true })}</option>)}
            </SelectField>
          ) : (
            <SelectField label="État de la demande NEPH" name="nephStatus" defaultValue={v("nephStatus")} error={e("nephStatus")} hint="Sans effet quand le NEPH est renseigné."><option value="demande_en_cours">Demande en cours</option><option value="a_demander">À demander</option></SelectField>
          )}
        </Section>

        <Section id="entourage" title="Entourage · responsable et accompagnateur" description="Coordonnées séparées des parents, du responsable légal et de l’accompagnateur">
          <SelectField label="Situation du responsable légal" name="guardianSituation" value={situation} onChange={(event) => setChosen(event.target.value as GuardianSituation)} className="sm:col-span-2 xl:col-span-4">
            <option value="aucun" disabled={minor}>Non concerné - élève majeur</option>
            <option value="parent1">Parent 1</option><option value="parent2">Parent 2</option><option value="autre">Autre responsable légal</option>
          </SelectField>
          <PersonCard badge="P1" title="Parent 1" hint="Père, mère ou premier représentant familial">{parent(1)}</PersonCard>
          <PersonCard badge="P2" title="Parent 2" hint="Deuxième représentant familial">{parent(2)}</PersonCard>
          <PersonCard badge="RL" title="Responsable légal" hint="À compléter si différent des parents">
            {situation === "autre" ? person("legalGuardian", { required: true }) : (
              <p className="min-h-24 rounded-lg bg-subtle p-3 text-[13px] text-ink-muted lg:min-h-[174px]">
                {situation === "aucun" ? "Sélectionnez une situation ci-dessus si un responsable légal doit être renseigné." : `Le parent ${situation === "parent1" ? 1 : 2} est le responsable légal : ses coordonnées sont reprises.`}
              </p>
            )}
          </PersonCard>
          <PersonCard badge="AC" title="Accompagnateur" hint="Pour l’AAC ou la conduite supervisée">
            {person("companion")}
            {otherCompanions > 0 && <p className={NOTE}>{otherCompanions === 1 ? "Un autre accompagnateur est enregistré" : `${otherCompanions} autres accompagnateurs sont enregistrés`} dans l’onglet Livret.</p>}
          </PersonCard>
        </Section>

        <Section id="adresse" title="Adresse" description="Coordonnées postales et réglage de confidentialité">
          <TextField label="Adresse principale" name="address.line1" pattern={PATTERNS.text} defaultValue={v("address.line1")} autoComplete="off" maxLength={120} required error={e("address.line1")} className="sm:col-span-2" />
          <TextField label="Complément d’adresse" name="address.line2" defaultValue={v("address.line2")} autoComplete="off" maxLength={120} placeholder="Bâtiment, étage, résidence…" error={e("address.line2")} className="sm:col-span-2" />
          <TextField label="Code postal" name="address.postalCode" pattern={isFrance(country) ? PATTERNS.postalCode : PATTERNS.text} defaultValue={v("address.postalCode")} autoComplete="off" maxLength={12} required error={e("address.postalCode")} />
          <TextField label="Ville" name="address.city" pattern={PATTERNS.text} defaultValue={v("address.city")} autoComplete="off" maxLength={80} required error={e("address.city")} />
          <TextField label="Pays" name="address.country" pattern={PATTERNS.text} defaultValue={v("address.country", "France")} onChange={(event) => setCountry(event.target.value)} autoComplete="off" maxLength={60} required error={e("address.country")} />
          <CheckCard name="addressHidden" title="Masquer l’adresse" hint="Visible uniquement par les utilisateurs autorisés" defaultChecked={v("addressHidden") === "1"} />
        </Section>

        <Section id="contact" title="Contact" description="Coordonnées principales, secondaires et canaux autorisés">
          <TextField label="Téléphone principal" name="phone" type="tel" pattern={PATTERNS.phone} defaultValue={v("phone")} autoComplete="off" required error={e("phone")} />
          <TextField label="E-mail principal" name="email" type="email" pattern={PATTERNS.email} defaultValue={v("email")} autoComplete="off" required error={e("email")} />
          <TextField label="Téléphone secondaire" name="phoneSecondary" type="tel" pattern={PATTERNS.phone} defaultValue={v("phoneSecondary")} autoComplete="off" error={e("phoneSecondary")} />
          <TextField label="E-mail secondaire" name="emailSecondary" type="email" pattern={PATTERNS.email} defaultValue={v("emailSecondary")} autoComplete="off" error={e("emailSecondary")} />
          <fieldset className={cn(CARD, "min-w-0 px-3.5 pb-3.5 sm:col-span-2", e("contactChannels") && channels.length === 0 && "border-danger")} aria-describedby={e("contactChannels") && "canaux-erreur"}>
            <legend className="px-1 text-[13px] font-semibold text-ink-muted">Canaux de communication acceptés <span aria-hidden className="text-danger">*</span></legend>
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
              <p className="text-[13px] text-ink-muted">L’élève peut accepter un, plusieurs ou tous les canaux.</p>
              <button type="button" onClick={() => setChannels(channels.length ? [] : CONTACT_CHANNELS.map((c) => c.key))} className="min-h-(--button-height) text-[13px] font-medium text-brand hover:underline">{channels.length ? "Tout désélectionner" : "Tout sélectionner"}</button>
            </div>
            <div className="mt-1 grid grid-cols-2 gap-2 lg:grid-cols-4 xl:grid-cols-2">
              {CONTACT_CHANNELS.map(({ key, label }) => {
                const on = channels.includes(key);
                return (
                  <label key={key} className={cn("flex min-h-(--button-height) cursor-pointer items-center gap-2.5 rounded-lg border px-2.5 font-bold has-focus-visible:ring-4 has-focus-visible:ring-brand/20", on ? "border-brand/60 bg-brand-soft text-brand!" : "border-line-strong bg-surface")}>
                    <input
                      type="checkbox" name="contactChannels" value={key} checked={on} data-refused={channels.length === 0 ? "" : undefined}
                      onChange={() => setChannels(on ? channels.filter((c) => c !== key) : [...channels, key])} className="size-4 accent-brand"
                    />
                    {label}
                  </label>
                );
              })}
            </div>
            {e("contactChannels") && <p id="canaux-erreur" className="mt-2 text-sm font-medium text-danger">{e("contactChannels")}</p>}
          </fieldset>
          <CheckCard className="xl:col-span-2" name="contactConsent" title="Consentement de contact" hint="Accord recueilli lors de l’inscription pour les canaux sélectionnés" defaultChecked={v("contactConsent") === "1"} required={creation} error={e("contactConsent")} />
        </Section>

        <Section id="moniteur" title="Moniteur référent" description="Affectation du référent pédagogique de l’élève">
          <SelectField label="Moniteur ou monitrice référente" name="referentInstructorId" defaultValue={v("referentInstructorId", options.instructors[0]?.id ?? "")} error={e("referentInstructorId")}>
            {options.instructors.map((i) => <option key={i.id} value={i.id}>{i.firstName} {i.lastName}</option>)}
          </SelectField>
          <CheckCard name="restrictedToReferent" title="Réservation limitée à la référence" hint="Seul le moniteur référent peut être réservé" defaultChecked={v("restrictedToReferent") === "1"} />
        </Section>

        <div className={cn("flex items-start gap-2.5 rounded-xl border px-4 py-3 text-[13px] text-ink-muted", left.length ? "border-line bg-subtle" : "border-brand/25 bg-success-soft/60")}>
          {left.length === 0 && <span aria-hidden className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-brand-soft text-brand"><Check className="size-3.5" /></span>}
          <p>
            <span className="block font-bold text-ink">{left.length ? `À compléter : ${left.map((s) => s.label).join(", ")}` : "Fiche entièrement reprise"}</span>
            {left.length ? "Les champs marqués d’un astérisque sont obligatoires." : "Le dossier, l’entourage et le référent seront enregistrés avec la fiche de l’élève."}
          </p>
        </div>
      </div>

      <div className="sticky bottom-0 z-20 flex justify-end gap-2 rounded-b-2xl border-t border-line bg-surface px-3.5 py-2.5">
        <ButtonLink href={cancelHref} variant="secondary">Annuler</ButtonLink>
        <SubmitButton icon={creation ? <Plus className="size-4" aria-hidden /> : undefined} pendingLabel={creation ? "Création…" : "Enregistrement…"}>{creation ? "Créer le dossier élève" : "Enregistrer les modifications"}</SubmitButton>
      </div>
    </form>
  );
}
