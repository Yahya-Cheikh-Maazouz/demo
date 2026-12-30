"use client";

// The seven sections of a student's file (FORM_SECTIONS), laid out like the settings: « Dans cette page » and one
// section at a time. The edition shows what is left to complete; an enrolment goes step by step, « Suivant » checks the
// step and only the last one creates the file. The API validates everything; its messages come back by field name.

import { useActionState, useEffect, useRef, useState, type ComponentProps, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { useRouter } from "next/navigation";
import { Camera, ChevronLeft, ChevronRight, CircleAlert, CircleCheck, ClipboardCheck, FolderOpen, GraduationCap, IdCard, MapPin, MessageCircle, Phone, Plus, UserRound, UserRoundCheck, UsersRound, type LucideIcon } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, inputStyles, TextField } from "@/components/ui/field";
import { PageHeader } from "@/components/ui/page-header";
import { SubmitButton } from "@/components/ui/submit-button";
import { INVALID_CONTROL_SELECTOR } from "@/components/ui/use-focus-after-error";
import { GEARBOX_META, TRAINING_GEARBOXES, TRAINING_PROFILES, TRAINING_PROFILE_META } from "@/features/parcours/training-meta";
import { useFocusFirstInvalid } from "@/features/parcours/use-focus-invalid";
import { checkFile } from "@/features/reglages/identite-images";
import { LOGO_TYPES } from "@/features/reglages/identite-meta";
import { BALANCE_STATE_META } from "@/features/solde/balance-meta";
import { cn } from "@/lib/cn";
import { formatDateShort } from "@/lib/format";
import { CONTACT_CHANNELS, isFrance } from "@/lib/student-contact";
import { PHOTO_MAX_BYTES } from "@/lib/student-dossier";
import type { ContactChannel, StudentFormOptions, TrainingGearbox, TrainingProfile } from "@/lib/types";
import { INITIAL_NEW_STUDENT_STATE, type NewStudentActionState } from "./action-state";
import { ageOn, fieldMessage, FORM_SECTIONS, PATTERNS, readStudentForm, sectionsInError, type FormSectionId, type GuardianSituation } from "./student-form-data";
import { StudentPhoto } from "./student-photo";

/** Youngest age of each profile (the API checks it too): AAC from 15, CS from 18. */
const MINIMUM_AGE: Record<TrainingProfile, number> = { B: 15, AAC: 15, CS: 18 };
const NOTE = "text-xs text-ink-muted";
/** Rows of up to four fields that always fill the card, whatever its width. */
const ROWS = "flex flex-wrap gap-x-3 gap-y-3.5 *:min-w-0 *:grow *:basis-[max(9.75rem,22%)]";
const WIDE = "grow-2! basis-[max(20.25rem,46%)]!";
const FULL = "basis-full!";
/** « À déterminer après l’évaluation »: an enrolment has neither formula, price nor hours. */
const FORMULA_LATER = BALANCE_STATE_META.undetermined.label;
const CHOICE = "cursor-pointer rounded-xl border border-line-strong transition-colors hover:border-brand/50 has-checked:border-brand has-checked:bg-brand-soft/60 has-checked:shadow-[inset_0_0_0_1px_var(--color-brand)] has-focus-visible:ring-3 has-focus-visible:ring-brand/30";

const SECTION_LOOK: Record<FormSectionId, { icon: LucideIcon; subtitle: string; title: string; description: string }> = {
  identite: { icon: UserRound, subtitle: "Photo et état civil", title: "Profil et identité", description: "Qui est l’élève : sa photo, son état civil et son NEPH." },
  formation: { icon: GraduationCap, subtitle: "Filière, boîte, catégorie", title: "Formation suivie", description: "La filière, la boîte et la catégorie du permis préparé." },
  suivi: { icon: FolderOpen, subtitle: "Date, financeur, bureau", title: "Suivi administratif", description: "La date d’inscription, le type d’élève, le financeur et le bureau." },
  entourage: { icon: UsersRound, subtitle: "Parents, accompagnateur", title: "Entourage de l’élève", description: "Les parents, le responsable légal et l’accompagnateur." },
  adresse: { icon: MapPin, subtitle: "Domicile de l’élève", title: "Adresse", description: "Où habite l’élève, et qui peut voir son adresse." },
  contact: { icon: Phone, subtitle: "Téléphone, e-mail, accord", title: "Contact", description: "Comment joindre l’élève, et par quels canaux il accepte de l’être." },
  moniteur: { icon: UserRoundCheck, subtitle: "Suivi pédagogique", title: "Moniteur référent", description: "Le moniteur ou la monitrice qui suit l’élève." },
};

type Section = (typeof FORM_SECTIONS)[number];
type Control = HTMLInputElement | HTMLSelectElement;
/** The server's name of a field: the parent who is the legal guardian answers for `legalGuardian`. */
const keyOf = (el: Control) => el.dataset.key ?? el.name;
/** What the browser refuses, or what was refused and has not changed since. */
const refusedIn = (form: HTMLFormElement, id: FormSectionId, errors: Record<string, string>) =>
  [...form.querySelectorAll<Control>(`#${id} :is(input, select)`)].filter((el) => !el.validity.valid || el.dataset.refused !== undefined || keyOf(el) in errors);
const yearsBefore = (today: string, years: number) => `${Number(today.slice(0, 4)) - years}${today.slice(4)}`;

/** Titled block of a section. */
function Block({ title, icon: Icon, className, children, ...props }: ComponentProps<"fieldset"> & { title: string; icon: LucideIcon }) {
  return (
    <fieldset className={cn("min-w-0 rounded-xl border border-line px-3.5 pt-1.5 pb-3.5", className)} {...props}>
      <legend className="flex items-center gap-2 px-1 text-sm font-bold text-ink"><Icon className="size-4 text-brand" aria-hidden />{title}</legend>
      <div className={ROWS}>{children}</div>
    </fieldset>
  );
}

function SelectField({ label, error, hint, required = true, className, children, ...props }: ComponentProps<"select"> & { label: string; error?: string; hint?: string }) {
  return (
    <Field label={label} error={error} hint={hint} required={required} className={className}>
      {({ id, describedBy, invalid }) => <select id={id} aria-describedby={describedBy} aria-invalid={invalid || undefined} required={required} className={inputStyles} {...props}>{children}</select>}
    </Field>
  );
}

/** One yes/no choice: the whole row turns the switch. */
function SwitchRow({ title, hint, error, required, ...props }: ComponentProps<"input"> & { title: string; hint: string; error?: string }) {
  const errorId = error ? `${props.name}-erreur` : undefined;
  return (
    <div className={FULL}>
      <label className={cn("relative flex min-h-(--button-height) cursor-pointer items-center gap-4 rounded-xl border border-line px-3.5 py-2.5 transition-colors hover:border-line-strong", error && "border-danger")}>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold text-ink">{title}{required && <span aria-hidden className="text-danger"> *</span>}</span>
          <span className="block text-[13px] text-ink-muted">{hint}</span>
        </span>
        <input type="checkbox" role="switch" value="1" required={required} aria-invalid={error ? true : undefined} aria-describedby={errorId} className="peer sr-only" {...props} />
        <span aria-hidden className="relative h-6 w-11 shrink-0 rounded-full bg-[#7f8d8a] transition-colors after:absolute after:top-[3px] after:left-[3px] after:size-[18px] after:rounded-full after:bg-white after:shadow-sm after:transition-transform peer-checked:bg-brand peer-checked:after:translate-x-5 peer-focus-visible:ring-3 peer-focus-visible:ring-brand/30" />
      </label>
      {error && <p id={errorId} className="mt-1.5 text-sm font-medium text-danger">{error}</p>}
    </div>
  );
}

function PersonCard({ badge, title, hint, children }: { badge: string; title: string; hint: string; children: ReactNode }) {
  return (
    <fieldset className="min-w-0 rounded-xl border border-line px-3.5 pb-3.5">
      <legend className="flex items-center gap-2.5 px-1">
        <span aria-hidden className="flex size-[30px] shrink-0 items-center justify-center rounded-md bg-brand-soft text-[11px] font-bold text-brand">{badge}</span>
        <span><span className="block text-sm font-bold text-ink">{title}</span><span className={cn("block", NOTE)}>{hint}</span></span>
      </legend>
      <div className={cn(ROWS, "mt-1.5")}>{children}</div>
    </fieldset>
  );
}

type StudentFormProps = {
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
};

/**
 * A page left by a link stays in memory (Cache Components): opened again, the form starts afresh, never on a cancelled
 * draft. Back and forward keep what was typed.
 */
export function StudentForm(props: StudentFormProps) {
  const { bfcacheId } = useRouter();
  return <StudentSections key={bfcacheId} {...props} />;
}

function StudentSections({
  mode, title, description, options, today, defaults, photoUrl = null, action, cancelHref, otherCompanions = 0, children,
}: StudentFormProps) {
  const creation = mode === "creation";
  const [state, formAction] = useActionState(action, INITIAL_NEW_STUDENT_STATE);
  // After a refusal, what was sent only: an option switched off is absent from it, and must not come back from the file.
  const v = (name: string, fallback = "") => (state.values ?? defaults)[name] ?? fallback;
  /** By the server's field names: its last answer, then what « Suivant » refuses. A message leaves with its cause. */
  const [errors, setErrors] = useState<Record<string, string>>({});
  const e = (name: string): string | undefined => errors[name];
  /** One field, or a whole person ("legalGuardian"). */
  const forget = (name: string) => setErrors((all) => Object.fromEntries(Object.entries(all).filter(([key]) => key !== name && !key.startsWith(`${name}.`))));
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
  const [active, setActive] = useState<FormSectionId>("identite");
  /** Steps already left. */
  const [seen, setSeen] = useState<FormSectionId[]>([]);
  // A refusal opens the first section to correct, in the same render: a hidden field cannot take the focus.
  const [answered, setAnswered] = useState(state);
  if (state !== answered) {
    setAnswered(state);
    setErrors(state.fieldErrors ?? {});
    const first = state.status === "error" ? sectionsInError(state.fieldErrors)[0] : undefined;
    if (first) setActive(first.id);
  }
  // Undefined until a new choice: the server's answer stands.
  const [photoProblem, setPhotoProblem] = useState<string | null>();
  const shownPhoto = photo ? photo.url : photoUrl;
  const photoError = photoProblem === undefined ? e("photo") : photoProblem;
  const choosePhoto = (file: File | undefined) => {
    if (!file) return;
    const problem = checkFile(file, PHOTO_MAX_BYTES);
    setPhotoProblem(problem);
    forget("photo");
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
  const channelsError = channels.length === 0 ? e("contactChannels") : undefined;
  const chooseChannels = (next: ContactChannel[]) => { setChannels(next); forget("contactChannels"); };
  const tooYoung = age !== null && age < MINIMUM_AGE[training] ? `Ouvert dès ${MINIMUM_AGE[training]} ans : l’élève a ${age} ans.` : undefined;

  const trainingError = tooYoung ?? e("training");

  /** Read from the fields themselves once React has drawn them: the values, and what is refused by section. */
  const [page, setPage] = useState<{ values: Record<string, string>; refused: Record<string, { count: number; typed: boolean }> } | null>(null);
  const [edits, setEdits] = useState(0);
  // A person started must have a name (and an accompagnateur a phone), like on the server.
  const started = (key: string) => ["name", "phone", "email"].some((x) => page?.values[`${key}.${x}`]);
  const people = ["parents.0", "parents.1", "legalGuardian", "companion"].filter(started).join();
  useEffect(() => {
    const form = formRef.current;
    if (!form) return;
    setPage({
      values: readStudentForm(new FormData(form)).values,
      refused: Object.fromEntries(FORM_SECTIONS.map(({ id }) => {
        const fields = refusedIn(form, id, errors);
        return [id, { count: new Set(fields.map(keyOf)).size, typed: fields.some((el) => el.type === "file" || (el.type !== "checkbox" && el.value !== "")) }];
      })),
    });
  }, [edits, state, errors, situation, channels, training, birthDate, country, photoError, people]);

  const inError = sectionsInError(errors);
  const left = page ? FORM_SECTIONS.filter((s) => page.refused[s.id].count > 0) : [];
  const done = FORM_SECTIONS.length - left.length;
  /** « 3 champs à remplir », or null when the section is complete. */
  const toDo = (s: Section) => {
    const { count = 0, typed = false } = page?.refused[s.id] ?? {};
    return count ? { text: `${count} champ${count > 1 ? "s" : ""} à ${typed ? "corriger" : "remplir"}`, tone: inError.includes(s) ? "danger" as const : "warning" as const } : null;
  };
  /** In an enrolment a step is judged once it was left, or refused: an empty form has no mistake yet. */
  const judged = (s: Section) => page !== null && (!creation || inError.includes(s) || (s.id !== active && seen.includes(s.id)));
  const notConcerned = creation && age !== null && !minor && training === "B" && situation === "aucun" && !people;

  const index = FORM_SECTIONS.findIndex((s) => s.id === active);
  const [previous, current, next] = [FORM_SECTIONS[index - 1], FORM_SECTIONS[index], FORM_SECTIONS[index + 1]];
  const look = SECTION_LOOK[active];
  const currentToDo = toDo(current);
  const show = (id: FormSectionId) => {
    flushSync(() => { setSeen((all) => [...new Set([...all, active])]); setActive(id); });
    const title = formRef.current?.querySelector<HTMLElement>("#rubrique-titre");
    title?.focus({ preventScroll: true });
    const top = title?.getBoundingClientRect().top ?? 0;
    if (top < 64 || top > window.innerHeight / 2) title?.scrollIntoView();
  };
  const messageOf = (el: Control) => {
    const key = keyOf(el);
    if (key === "training" && tooYoung) return tooYoung;
    // Refused by the server only (an e-mail already used): its message stands.
    if (el.validity.valid && el.dataset.refused === undefined) return errors[key];
    return fieldMessage(key, el.validity.badInput ? null : el.value, today, minor);
  };
  const onEdit = (event: FormEvent<HTMLFormElement>) => {
    const el = event.target as Control;
    if (keyOf(el) in errors) {
      if (el.validity.valid) forget(keyOf(el));
      else setErrors({ ...errors, [keyOf(el)]: messageOf(el) });
    }
    setEdits((n) => n + 1);
  };
  /** « Suivant »: a step with something to fill in or to correct stays open, on its first field. */
  const goOn = () => {
    const form = formRef.current;
    if (!form || !next) return;
    const refused = refusedIn(form, active, errors);
    if (refused.length === 0) return show(next.id);
    flushSync(() => setErrors({ ...errors, ...Object.fromEntries(refused.map((el) => [keyOf(el), messageOf(el)])) }));
    form.querySelector(`#${active}`)?.querySelector<HTMLElement>(INVALID_CONTROL_SELECTOR)?.focus();
  };
  // Enter is « Suivant »: only the last step creates the file.
  const goOnWithEnter = (event: KeyboardEvent) => {
    if (!creation || !next || event.key !== "Enter" || !(event.target instanceof HTMLInputElement) || event.target.type === "file") return;
    event.preventDefault();
    goOn();
  };
  // Every section stays in the page: what was typed in the hidden ones is sent, and counted, too.
  const panel = (id: FormSectionId) => ({ id, hidden: active !== id, className: "space-y-3.5 p-4 sm:px-5" });

  /** The three fields of a parent, of the guardian or of the companion. */
  const person = (key: string, { as = key, required = false } = {}) => (
    <>
      <TextField label="Nom et prénom" name={`${key}.name`} data-key={`${as}.name`} defaultValue={v(`${key}.name`)} autoComplete="off" maxLength={120} required={required || started(key)} error={e(`${as}.name`)} className={FULL} />
      <TextField label="Numéro de téléphone" name={`${key}.phone`} data-key={`${as}.phone`} type="tel" pattern={PATTERNS.phone} defaultValue={v(`${key}.phone`)} autoComplete="off" required={required || (key === "companion" && started(key))} error={e(`${as}.phone`)} />
      <TextField label="Adresse e-mail" name={`${key}.email`} data-key={`${as}.email`} type="email" pattern={PATTERNS.email} defaultValue={v(`${key}.email`)} autoComplete="off" required={required} error={e(`${as}.email`)} />
    </>
  );
  const parent = (slot: 1 | 2) => person(`parents.${slot - 1}`, situation === `parent${slot}` ? { as: "legalGuardian", required: true } : {});

  /** « Contrôle final » of an enrolment: what each step holds, in one line. */
  const recap = (id: FormSectionId) => {
    const x = page?.values ?? {};
    const relatives = [["parents.0", situation === "parent1"], ["parents.1", situation === "parent2"], ["legalGuardian", true]] as const;
    const named = relatives.map(([key, guardian]) => x[`${key}.name`] && `${guardian ? "Responsable légal" : "Parent"} : ${x[`${key}.name`]}`);
    const companion = x["companion.name"] && `Accompagnateur : ${x["companion.name"]}`;
    const parts: Record<FormSectionId, Array<string | false | undefined>> = {
      identite: [`${x.firstName} ${x.lastName}`, age !== null && `${age} ans`, x.neph ? `NEPH ${x.neph}` : "NEPH pas encore connu"],
      formation: [training === "B" ? "Permis B" : TRAINING_PROFILE_META[training].full, GEARBOX_META[x.gearbox as TrainingGearbox]?.label, `Formule : ${FORMULA_LATER}`],
      suivi: [x.enrolledOn && `Inscription du ${formatDateShort(x.enrolledOn)}`, x.studentType, `Financeur : ${x.financer}`, x.office],
      entourage: notConcerned ? ["Non concerné"] : people ? [...named, companion] : ["Rien de renseigné"],
      adresse: [x["address.line1"], `${x["address.postalCode"]} ${x["address.city"]}`, x.lodged === "1" && "Hébergé chez un tiers"],
      contact: [x.phone, x.email, `${channels.length} ${channels.length > 1 ? "canaux acceptés" : "canal accepté"}`],
      moniteur: [],
    };
    return parts[id].filter(Boolean).join(" · ");
  };

  return (
    <>
      <PageHeader title={title} description={description} />
      <div className="grid items-start gap-3 lg:grid-cols-[minmax(13.5rem,1fr)_minmax(0,3.2fr)] lg:gap-4">
        <nav aria-labelledby="fiche-sommaire" className="rounded-2xl border border-line bg-surface p-2.5 shadow-card lg:sticky lg:top-[calc(var(--staff-bar-height)+0.75rem)]">
          <h2 id="fiche-sommaire" className="px-2 pt-0.5 pb-2 text-xs! font-bold tracking-[0.06em] text-ink-muted uppercase">Dans cette page</h2>
          <ol className="grid gap-1 max-lg:grid-cols-2">
            {FORM_SECTIONS.map((s, i) => {
              const { icon: Icon, subtitle } = SECTION_LOOK[s.id];
              const on = s.id === active;
              const todo = judged(s) ? toDo(s) : null;
              return (
                <li key={s.id}>
                  <button
                    type="button" aria-current={on ? "step" : undefined} onClick={() => show(s.id)}
                    className={cn("flex min-h-(--button-height) w-full items-center gap-2.5 rounded-xl px-2 py-1.5 text-left transition-colors focus-visible:ring-3 focus-visible:ring-brand/30 focus-visible:outline-none", on ? "bg-[#e3f4ee]" : "hover:bg-subtle")}
                  >
                    <span className={cn("flex size-8 shrink-0 items-center justify-center rounded-lg max-sm:size-7", on ? "bg-brand text-on-brand" : "bg-brand-soft text-brand")}><Icon className="size-4" aria-hidden /></span>
                    <span className="min-w-0 flex-1">
                      <span className={cn("block text-sm leading-5 font-semibold", on ? "text-brand-strong" : "text-ink")}>{creation && `${i + 1}. `}{s.label}</span>
                      <span className={cn("block text-xs leading-4 max-sm:hidden", todo ? (todo.tone === "danger" ? "text-danger" : "text-warning") : "text-ink-muted")}>{todo?.text ?? (creation && on ? "En cours" : s.id === "entourage" && notConcerned ? "Non concerné" : subtitle)}</span>
                    </span>
                    {judged(s) && (todo
                      ? <CircleAlert className={cn("size-4 shrink-0", todo.tone === "danger" ? "text-danger" : "text-warning")} role="img" aria-label={todo.text} />
                      : <CircleCheck className="size-4 shrink-0 text-success" role="img" aria-label="Complet" />)}
                  </button>
                </li>
              );
            })}
          </ol>
        </nav>

        <form
          key={state.attempt ?? 0} ref={formRef} action={send} noValidate onInput={onEdit} onKeyDown={goOnWithEnter}
          className="min-w-0 space-y-3 [&_:is(input,select)]:scroll-my-32 max-lg:[&_:is(input,select)]:scroll-mb-56"
        >
          {children}
          {state.status === "error" && (!state.fieldErrors || Object.keys(errors).length > 0) && (
            <div ref={errorRef} tabIndex={-1} className="rounded-2xl outline-none">
              <Alert key={state.attempt} tone="danger" role="alert" title={creation ? "Le dossier n’a pas été créé" : "La fiche n’a pas été modifiée"}>
                {state.message}{inError.length > 0 && ` À corriger dans : ${inError.map((s) => s.label).join(", ")}.`}
              </Alert>
            </div>
          )}

          <Card>
            <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 border-b border-line px-4 py-3.5 sm:px-5">
              <div className="flex min-w-0 flex-1 basis-60 items-center gap-3">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand"><look.icon className="size-5" aria-hidden /></span>
                <div className="min-w-0">
                  <h2 id="rubrique-titre" tabIndex={-1} className="scroll-mt-24 text-lg! leading-6 font-extrabold tracking-[-0.02em] text-ink outline-none">{look.title}</h2>
                  <p className="text-[13px] text-ink-muted">{look.description}</p>
                </div>
              </div>
              {creation
                ? <Badge tone="brand">{next ? `Étape ${index + 1} sur ${FORM_SECTIONS.length}` : `${index + 1}/${FORM_SECTIONS.length}`}</Badge>
                : page && <Badge tone={currentToDo?.tone ?? "success"} icon={currentToDo ? CircleAlert : CircleCheck}>{currentToDo?.text ?? "Complet"}</Badge>}
            </div>

            <div {...panel("identite")}>
              <div>
                <div className={cn("flex items-center gap-3 rounded-xl border border-dashed border-brand/35 bg-brand-soft/40 pr-3.5 transition-colors hover:border-brand has-focus-visible:ring-3 has-focus-visible:ring-brand/30", photoError && "border-danger")}>
                  <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3.5 px-3.5 py-3">
                    <input type="file" data-key="photo" accept={LOGO_TYPES.join()} aria-invalid={photoError ? true : undefined} aria-describedby={photoError ? "photo-erreur" : undefined} onChange={(event) => choosePhoto(event.target.files?.[0])} className="sr-only" />
                    {shownPhoto
                      ? <StudentPhoto src={shownPhoto} initials="" className="size-14 shadow-sm" />
                      : <span className="flex size-14 shrink-0 items-center justify-center rounded-full border border-brand/20 bg-surface text-brand shadow-sm"><Camera className="size-6" aria-hidden /></span>}
                    <span className="min-w-0">
                      <span className="block text-sm font-bold text-ink">{shownPhoto ? "Changer la photo de l’élève" : "Ajouter la photo de l’élève"}</span>
                      <span className={cn("block text-[13px] text-ink-muted", photo?.file && "truncate")}>{photo?.file?.name ?? "Facultative · JPG, PNG ou WebP · 600 Ko maximum"}</span>
                    </span>
                  </label>
                  {shownPhoto && <button type="button" onClick={() => { setPhoto(photoUrl ? { file: null, url: null } : null); setPhotoProblem(null); forget("photo"); }} className="min-h-(--button-height) text-[13px] font-medium text-brand hover:underline">Retirer</button>}
                </div>
                {photoError && <p id="photo-erreur" role="alert" className="mt-1.5 text-sm font-medium text-danger">{photoError}</p>}
              </div>
              <Block title="État civil" icon={UserRound}>
                <TextField label="Prénom" name="firstName" pattern={PATTERNS.text} defaultValue={v("firstName")} autoComplete="off" maxLength={60} required error={e("firstName")} />
                <TextField label="Nom" name="lastName" pattern={PATTERNS.text} defaultValue={v("lastName")} autoComplete="off" maxLength={60} required error={e("lastName")} />
                <SelectField label="Genre" name="gender" defaultValue={v("gender")} error={e("gender")}>
                  <option value="" disabled>Choisir…</option>
                  <option value="Homme">Homme</option><option value="Femme">Femme</option><option value="Autre">Autre</option>
                </SelectField>
                <TextField label="Nationalité" name="nationality" defaultValue={v("nationality")} autoComplete="off" maxLength={60} error={e("nationality")} />
                <TextField label="Date de naissance" name="birthDate" type="date" defaultValue={v("birthDate")} min={yearsBefore(today, 99)} max={yearsBefore(today, 14)} onChange={(event) => setBirthDate(event.target.value)} required error={e("birthDate")} />
                <TextField label="Âge calculé" value={age !== null && age >= 0 ? `${age} ans · ${minor ? "mineur" : "majeur"}` : ""} placeholder="Automatique" readOnly tabIndex={-1} />
                <TextField label="Lieu de naissance" name="birthPlace" pattern={PATTERNS.text} defaultValue={v("birthPlace")} autoComplete="off" maxLength={80} placeholder="Ville et pays" required={creation} error={e("birthPlace")} className={WIDE} />
              </Block>
              <Block title="Dossier" icon={IdCard}>
                <TextField label="Numéro NEPH" name="neph" pattern={PATTERNS.neph} defaultValue={v("neph")} inputMode="numeric" autoComplete="off" placeholder="À renseigner si disponible" hint={creation ? "Facultatif : laissez vide s’il n’est pas encore connu." : undefined} error={e("neph")} />
                {creation ? (
                  <SelectField label="État initial du dossier" name="initialState" defaultValue={v("initialState", "a_completer")}>
                    <option value="a_completer">À compléter</option><option value="actif">Actif</option><option value="inactif">Inactif</option>
                  </SelectField>
                ) : (
                  <SelectField label="État de la demande NEPH" name="nephStatus" defaultValue={v("nephStatus")} error={e("nephStatus")} hint="Sans effet quand le NEPH est renseigné."><option value="demande_en_cours">Demande en cours</option><option value="a_demander">À demander</option></SelectField>
                )}
              </Block>
            </div>

            <div {...panel("formation")}>
              <Block title="Permis préparé" icon={GraduationCap} data-invalid={trainingError ? "" : undefined} aria-describedby={trainingError ? "formation-erreur" : undefined}>
                <div className={cn(FULL, "grid gap-2.5 sm:grid-cols-3")}>
                  {TRAINING_PROFILES.map((key) => (
                    <label key={key} className={cn(CHOICE, "flex items-start gap-3 px-3.5 py-3")}>
                      <input type="radio" name="training" value={key} checked={training === key} onChange={() => setTraining(key)} data-refused={tooYoung && ""} className="mt-0.5 size-[18px] shrink-0 accent-brand focus-visible:outline-none" />
                      <span className="min-w-0">
                        <span className="block text-sm font-bold text-ink">{key === "B" ? "Permis B" : TRAINING_PROFILE_META[key].full}</span>
                        <span className="mt-0.5 block text-[13px] leading-[1.125rem] text-ink-muted">{TRAINING_PROFILE_META[key].hint}</span>
                      </span>
                    </label>
                  ))}
                </div>
                {trainingError && <p id="formation-erreur" role="alert" className={cn(FULL, "text-sm font-medium text-danger")}>{trainingError}</p>}
                <SelectField label="Type de boîte" name="gearbox" defaultValue={v("gearbox", "manuelle")} error={e("gearbox")}>{TRAINING_GEARBOXES.map((key) => <option key={key} value={key}>{GEARBOX_META[key].label}</option>)}</SelectField>
                <SelectField label="Catégorie de permis"><option>B</option></SelectField>
                <SwitchRow name="accelerated" title="Formation accélérée" hint="Facultatif : affiche la priorité dans le suivi, sans effet sur le tarif." defaultChecked={v("accelerated") === "1"} />
                {creation && <p className={cn(FULL, "rounded-lg bg-subtle px-3.5 py-2.5 text-[13px] text-ink-muted")}>Formule, volume d’heures et prix : <span className="font-semibold text-ink">{FORMULA_LATER}</span></p>}
              </Block>
            </div>

            <div {...panel("suivi")}>
              <Block title="Inscription" icon={FolderOpen}>
                {creation && <TextField label="Date d’inscription" name="enrolledOn" type="date" defaultValue={v("enrolledOn", today)} min={`${Number(today.slice(0, 4)) - 10}-01-01`} max={today} required error={e("enrolledOn")} />}
                <SelectField label="Type d’élève" name="studentType" defaultValue={v("studentType", "Particulier")} error={e("studentType")}><option value="Particulier">Particulier</option><option value="Entreprise">Entreprise</option></SelectField>
                <SelectField label="Financeur" name="financer" defaultValue={v("financer", options.financers[0] ?? "")} error={e("financer")}>{options.financers.map((f) => <option key={f} value={f}>{f}</option>)}</SelectField>
                <SelectField label="Bureau d’inscription" name="office" defaultValue={v("office", options.offices[0] ?? "")} error={e("office")}>{options.offices.map((o) => <option key={o} value={o}>{o}</option>)}</SelectField>
              </Block>
            </div>

            <div {...panel("entourage")}>
              {notConcerned && <Alert tone="info" title="Non concerné">L’élève est majeur et prépare le permis B : aucun parent ni accompagnateur n’est demandé. Vous pouvez passer à la suite.</Alert>}
              <SelectField label="Situation du responsable légal" name="guardianSituation" value={situation} onChange={(event) => { setChosen(event.target.value as GuardianSituation); forget("legalGuardian"); }} hint={minor ? "L’élève est mineur : un responsable légal est obligatoire." : undefined}>
                <option value="aucun" disabled={minor}>Non concerné - élève majeur</option>
                <option value="parent1">Parent 1</option><option value="parent2">Parent 2</option><option value="autre">Autre responsable légal</option>
              </SelectField>
              <div className="grid gap-3.5 sm:grid-cols-2">
                <PersonCard badge="P1" title="Parent 1" hint="Père, mère ou premier représentant familial">{parent(1)}</PersonCard>
                <PersonCard badge="P2" title="Parent 2" hint="Deuxième représentant familial">{parent(2)}</PersonCard>
                <PersonCard badge="RL" title="Responsable légal" hint="À compléter si différent des parents">
                  {situation === "autre" ? person("legalGuardian", { required: true }) : (
                    <p className={cn(FULL, "rounded-lg bg-subtle p-3 text-[13px] text-ink-muted")}>
                      {situation === "aucun" ? "Sélectionnez une situation ci-dessus si un responsable légal doit être renseigné." : `Le parent ${situation === "parent1" ? 1 : 2} est le responsable légal : ses coordonnées sont reprises.`}
                    </p>
                  )}
                </PersonCard>
                <PersonCard badge="AC" title="Accompagnateur" hint="Pour l’AAC ou la conduite supervisée">
                  {person("companion")}
                  {otherCompanions > 0 && <p className={cn(FULL, NOTE)}>{otherCompanions === 1 ? "Un autre accompagnateur est enregistré" : `${otherCompanions} autres accompagnateurs sont enregistrés`} dans l’onglet Livret.</p>}
                </PersonCard>
              </div>
            </div>

            <div {...panel("adresse")}>
              <Block title="Domicile" icon={MapPin}>
                <TextField label="Adresse principale" name="address.line1" pattern={PATTERNS.text} defaultValue={v("address.line1")} autoComplete="off" maxLength={120} required error={e("address.line1")} className={FULL} />
                <TextField label="Complément d’adresse" name="address.line2" defaultValue={v("address.line2")} autoComplete="off" maxLength={120} placeholder="Bâtiment, étage, résidence…" error={e("address.line2")} className={FULL} />
                <TextField label="Code postal" name="address.postalCode" pattern={isFrance(country) ? PATTERNS.postalCode : PATTERNS.text} defaultValue={v("address.postalCode")} autoComplete="off" maxLength={12} required error={e("address.postalCode")} />
                <TextField label="Ville" name="address.city" pattern={PATTERNS.text} defaultValue={v("address.city")} autoComplete="off" maxLength={80} required error={e("address.city")} />
                <TextField label="Pays" name="address.country" pattern={PATTERNS.text} defaultValue={v("address.country", "France")} onChange={(event) => setCountry(event.target.value)} autoComplete="off" maxLength={60} required error={e("address.country")} />
              </Block>
              {creation && <SwitchRow name="lodged" title="Hébergé chez un tiers" hint="L’attestation d’hébergement sera demandée avec les pièces du dossier." defaultChecked={v("lodged") === "1"} />}
              <SwitchRow name="addressHidden" title="Masquer l’adresse" hint="Visible uniquement par les utilisateurs autorisés." defaultChecked={v("addressHidden") === "1"} />
            </div>

            <div {...panel("contact")}>
              <Block title="Coordonnées" icon={Phone}>
                <TextField label="Téléphone principal" name="phone" type="tel" pattern={PATTERNS.phone} defaultValue={v("phone")} autoComplete="off" required error={e("phone")} className={WIDE} />
                <TextField label="E-mail principal" name="email" type="email" pattern={PATTERNS.email} defaultValue={v("email")} autoComplete="off" required error={e("email")} className={WIDE} />
                <TextField label="Téléphone secondaire" name="phoneSecondary" type="tel" pattern={PATTERNS.phone} defaultValue={v("phoneSecondary")} autoComplete="off" error={e("phoneSecondary")} className={WIDE} />
                <TextField label="E-mail secondaire" name="emailSecondary" type="email" pattern={PATTERNS.email} defaultValue={v("emailSecondary")} autoComplete="off" error={e("emailSecondary")} className={WIDE} />
              </Block>
              <Block title="Canaux de communication acceptés" icon={MessageCircle} className={cn(channelsError && "border-danger")} data-invalid={channelsError ? "" : undefined} aria-describedby={channelsError && "canaux-erreur"}>
                <div className={cn(FULL, "flex flex-wrap items-center justify-between gap-x-4 gap-y-1")}>
                  <p className="text-[13px] text-ink-muted">L’élève peut accepter un, plusieurs ou tous les canaux.</p>
                  <button type="button" onClick={() => chooseChannels(channels.length ? [] : CONTACT_CHANNELS.map((c) => c.key))} className="min-h-(--button-height) text-[13px] font-medium text-brand hover:underline">{channels.length ? "Tout désélectionner" : "Tout sélectionner"}</button>
                </div>
                {CONTACT_CHANNELS.map(({ key, label }) => {
                  const on = channels.includes(key);
                  return (
                    <label key={key} className={cn(CHOICE, "flex min-h-(--button-height) items-center gap-2.5 px-3 text-sm font-semibold text-ink")}>
                      <input
                        type="checkbox" name="contactChannels" value={key} checked={on} data-refused={channels.length === 0 ? "" : undefined}
                        onChange={() => chooseChannels(on ? channels.filter((c) => c !== key) : [...channels, key])} className="size-4 accent-brand focus-visible:outline-none"
                      />
                      {label}
                    </label>
                  );
                })}
                {channelsError && <p id="canaux-erreur" className={cn(FULL, "text-sm font-medium text-danger")}>{channelsError}</p>}
              </Block>
              <SwitchRow name="contactConsent" title="Consentement de contact" hint="Accord recueilli lors de l’inscription pour les canaux sélectionnés." defaultChecked={v("contactConsent") === "1"} required={creation} error={e("contactConsent")} />
            </div>

            <div {...panel("moniteur")}>
              <SelectField label="Moniteur ou monitrice référente" name="referentInstructorId" defaultValue={v("referentInstructorId", options.instructors[0]?.id ?? "")} error={e("referentInstructorId")}>
                {options.instructors.map((i) => <option key={i.id} value={i.id}>{i.firstName} {i.lastName}</option>)}
              </SelectField>
              <SwitchRow name="restrictedToReferent" title="Réservation limitée à la référence" hint="Seul le moniteur référent peut être réservé." defaultChecked={v("restrictedToReferent") === "1"} />
              {creation && (
                <Block title="Contrôle final" icon={ClipboardCheck}>
                  <ul className={cn(FULL, "divide-y divide-line")}>
                    {FORM_SECTIONS.slice(0, -1).map((s) => {
                      const todo = toDo(s);
                      return (
                        <li key={s.id} className="flex items-center gap-3 py-2">
                          {todo ? <CircleAlert className={cn("size-4 shrink-0", todo.tone === "danger" ? "text-danger" : "text-warning")} aria-hidden /> : <CircleCheck className="size-4 shrink-0 text-success" aria-hidden />}
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-semibold text-ink">{s.label}</p>
                            <p className={cn("text-[13px] break-words", todo ? (todo.tone === "danger" ? "text-danger" : "text-warning") : "text-ink-muted")}>{todo?.text ?? recap(s.id)}</p>
                          </div>
                          <button type="button" onClick={() => show(s.id)} className="min-h-(--button-height) shrink-0 text-[13px] font-medium text-brand hover:underline">Modifier<span className="sr-only"> : {s.label}</span></button>
                        </li>
                      );
                    })}
                  </ul>
                </Block>
              )}
            </div>

            {!creation && <div className="flex items-center justify-between gap-2 border-t border-line px-4 py-3 sm:px-5">
              {previous ? <Button variant="ghost" onClick={() => show(previous.id)}><ChevronLeft aria-hidden /><span className="sr-only">Rubrique précédente : </span>{previous.label}</Button> : <span />}
              {next && <Button variant="secondary" onClick={() => show(next.id)}><span>Suivant<span className="max-sm:sr-only"> : {next.label}</span></span><ChevronRight aria-hidden /></Button>}
            </div>}
          </Card>

          <div className="sticky bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-10 flex items-center justify-between gap-3 rounded-xl border border-line bg-surface/95 px-4 py-2.5 shadow-card backdrop-blur max-sm:flex-col max-sm:items-stretch max-sm:gap-2 max-sm:px-3 lg:bottom-3">
            <div className="min-w-0">
              <p role="status" className="truncate text-[13px] text-ink-muted max-sm:sr-only">
                {creation
                  ? <><span className="font-bold text-ink">{next ? `Étape ${index + 1} sur ${FORM_SECTIONS.length}` : `${index + 1}/${FORM_SECTIONS.length}`}</span> · {current.label}</>
                  : page && (left.length ? <><span className="font-bold text-ink">{done} sur {FORM_SECTIONS.length}</span> · Reste : {left.map((s) => s.label).join(", ")}</> : <span className="font-bold text-ink">La fiche est complète.</span>)}
              </p>
              {/* Its own layer: the browser repaints one segment at a time, and would shift it by a pixel. */}
              <span aria-hidden className="mt-1.5 flex h-1 gap-1 will-change-transform max-sm:mt-0 sm:w-56">
                {FORM_SECTIONS.map((s) => <span key={s.id} className={cn("flex-1 rounded-full", judged(s) && !toDo(s) ? "bg-brand" : creation && s.id === active ? "bg-brand/45" : "bg-line")} />)}
              </span>
            </div>
            <div className="flex shrink-0 gap-2 max-sm:justify-between">
              <ButtonLink href={cancelHref} variant="secondary">Annuler</ButtonLink>
              {creation && previous && <Button variant="secondary" onClick={() => show(previous.id)}><ChevronLeft aria-hidden /><span className="max-sm:sr-only">Précédent</span></Button>}
              {/* The second click of a double click is ignored: after « Suivant », it would land on the next step's button. */}
              {creation && next
                ? <Button key="suivant" className="max-sm:flex-1" onClick={(event) => { if (event.detail < 2) goOn(); }}><span className="max-sm:leading-4">Suivant<span className="max-sm:sr-only"> : </span><span className="max-sm:block max-sm:text-xs max-sm:font-medium">{next.label}</span></span><ChevronRight aria-hidden /></Button>
                : <SubmitButton key="enregistrer" onClick={(event) => { if (event.detail > 1) event.preventDefault(); }} icon={creation ? <Plus className="size-4" aria-hidden /> : undefined} pendingLabel={creation ? "Création…" : "Enregistrement…"}>{creation ? "Créer le dossier élève" : "Enregistrer les modifications"}</SubmitButton>}
            </div>
          </div>
        </form>
      </div>
    </>
  );
}
