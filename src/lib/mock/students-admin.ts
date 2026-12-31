// Mock of the backend for the enrolment and the edition of a student's file by the staff.
// Rights are checked by src/lib/api/gestion.ts; this file validates the data like the API will.

import { DAYS, MAX_RANGES } from "@/lib/availability";
import { GUARDIAN_QUALITIES } from "@/lib/contract-rules";
import { dayKey } from "@/lib/format";
import { CONTACT_CHANNELS, isFrance, mergeAddress } from "@/lib/student-contact";
import { PHOTO_MAX_BYTES } from "@/lib/student-dossier";
import type {
  ActionResult,
  Availability,
  ContactPersonInput,
  LegalGuardian,
  NephStatus,
  NewStudentInput,
  StudentFormOptions,
  StudentInput,
  StudentProfile,
  User,
} from "@/lib/types";
import { FINANCERS, PLATFORM_PLANS } from "./data";
import { ensureTrack, GEARBOXES, MINIMUM_AGE, nextAccompagnateurId, TRAINING_PROFILES, licenceLabel, trackOf, welcomeGuardianAsAccompagnateur } from "./parcours-seed";
import {
  ageAt,
  antsStatusOf,
  detailsOf,
  findDuplicateStudent,
  fullName,
  insertStudent,
  logAudit,
  planOf,
  readQuotas,
  syncPieces,
  tenantState,
  type StudentDetails,
  type StudentRecord,
  type TenantState,
} from "./store";
import { checkImage } from "./school-identity";
import { replacePhoto, storePhoto } from "./student-files";
import { cleanText, isValidTime, normalizeDate, normalizeEmail, normalizeNeph, normalizePhone, normalizePostalCode } from "./validators";

const GENDERS: StudentProfile["gender"][] = ["Femme", "Homme", "Autre"];
const PENDING_NEPH: Array<Exclude<NephStatus, "attribue">> = ["demande_en_cours", "a_demander"];
const STUDENT_TYPES: StudentProfile["studentType"][] = ["Particulier", "Entreprise"];
/** Plausible ages at enrolment: the AAC starts at 15; anything outside is a typo. */
const MIN_AGE = 14;
const MAX_AGE = 99;

type FieldErrors = Record<string, string>;

function studentsQuota(tenantSlug: string, now: Date) {
  const quota = readQuotas(tenantSlug, now).find((q) => q.key === "students");
  if (!quota) throw new Error("Missing students quota");
  return quota;
}

/** Cheapest plan that accepts more active students than the current one. */
function upgradePlanOf(t: TenantState) {
  const current = planOf(t);
  return (
    [...PLATFORM_PLANS]
      .sort((a, b) => a.limits.students - b.limits.students)
      .find((p) => p.limits.students > current.limits.students) ?? null
  );
}

/**
 * Offices, instructors, training profiles, gearboxes and financers of the school, plus the active
 * students quota (see readQuotas in store.ts).
 */
export function readStudentFormOptions(tenantSlug: string, now: Date): StudentFormOptions {
  const t = tenantState(tenantSlug, now);
  return {
    offices: [...t.settings.offices],
    instructors: [...t.staff.instructors],
    trainingProfiles: [...TRAINING_PROFILES],
    gearboxes: [...GEARBOXES],
    financers: [...FINANCERS],
    quota: studentsQuota(tenantSlug, now),
    upgradePlan: upgradePlanOf(t),
  };
}

// ---------------------------------------------------------------------------
// Validation, shared by the creation and the edition

const text = (value: unknown) => (typeof value === "string" ? value : "");

const PHONE_ERROR = "Numéro invalide : 10 chiffres commençant par 0, ou +33.";
const EMAIL_ERROR = "Adresse e-mail invalide, par exemple prenom.nom@exemple.fr.";

/** A parent or the companion: null when nothing is typed, a name as soon as something is. */
function contactPerson(input: ContactPersonInput | null | undefined, key: string, errors: FieldErrors, phoneRequired = false): { name: string; phone: string | null; email: string | null } | null {
  const raw = { name: text(input?.name).trim(), phone: text(input?.phone).trim(), email: text(input?.email).trim() };
  if (!raw.name && !raw.phone && !raw.email) return null;
  const person = { name: cleanText(raw.name, 120), phone: normalizePhone(raw.phone), email: normalizeEmail(raw.email) };
  if (!person.name) errors[`${key}.name`] = raw.name ? "120 caractères au maximum." : "Indiquez le nom et le prénom.";
  if (!person.phone && (raw.phone || phoneRequired)) errors[`${key}.phone`] = raw.phone ? PHONE_ERROR : "Indiquez le numéro de téléphone.";
  if (!person.email && raw.email) errors[`${key}.email`] = EMAIL_ERROR;
  return { ...person, name: person.name ?? "" };
}

/** The input once validated: the guardian complete (quality and address normalized), the NEPH status decided. */
type ValidStudent = Omit<StudentInput, "legalGuardian" | "nephStatus" | "contactChannels" | "contactConsent" | keyof StudentDetails> &
  StudentDetails & { legalGuardian: LegalGuardian | null; nephStatus: NephStatus };

/** Validates a complete input; returns the normalized input, or one message per invalid field. `contact`: what is recorded today. */
function validateStudent(
  t: TenantState,
  input: StudentInput,
  now: Date,
  contact?: StudentProfile["contact"],
): { ok: true; value: ValidStudent } | { ok: false; fieldErrors: FieldErrors } {
  const errors: FieldErrors = {};

  const firstName = cleanText(text(input.firstName), 60);
  if (!firstName) errors.firstName = text(input.firstName).trim() ? "60 caractères au maximum." : "Indiquez le prénom.";
  const lastName = cleanText(text(input.lastName), 60);
  if (!lastName) errors.lastName = text(input.lastName).trim() ? "60 caractères au maximum." : "Indiquez le nom.";

  const birthDate = normalizeDate(text(input.birthDate));
  let minor = false;
  let age: number | null = null;
  if (!text(input.birthDate).trim()) errors.birthDate = "Indiquez la date de naissance.";
  else if (!birthDate) errors.birthDate = "Date invalide. Saisissez-la au format JJ/MM/AAAA.";
  else {
    age = ageAt(birthDate, now);
    if (birthDate >= now.toISOString().slice(0, 10)) errors.birthDate = "La date de naissance doit être dans le passé.";
    else if (age < MIN_AGE || age > MAX_AGE) {
      errors.birthDate = `Vérifiez l'année : l'élève aurait ${age} ans (de ${MIN_AGE} à ${MAX_AGE} ans attendus).`;
    }
    minor = age < 18;
  }

  const birthPlaceRaw = text(input.birthPlace).trim();
  const birthPlace = birthPlaceRaw ? cleanText(birthPlaceRaw, 80) : null;
  if (birthPlaceRaw && !birthPlace) errors.birthPlace = "80 caractères au maximum.";

  if (!GENDERS.includes(input.gender)) errors.gender = "Indiquez le genre.";

  const nephRaw = text(input.neph).trim();
  const neph = nephRaw ? normalizeNeph(nephRaw) : null;
  if (nephRaw && !neph) errors.neph = "Le NEPH compte 12 chiffres. Laissez vide s'il n'est pas encore attribué.";
  let nephStatus: NephStatus = "attribue";
  if (!neph) {
    const pending = input.nephStatus ?? "demande_en_cours";
    if (!PENDING_NEPH.includes(pending)) errors.nephStatus = "Indiquez où en est le NEPH : demande en cours ou à demander.";
    nephStatus = PENDING_NEPH.includes(pending) ? pending : "demande_en_cours";
  }

  const email = normalizeEmail(text(input.email));
  if (!email) errors.email = text(input.email).trim() ? "Adresse e-mail invalide, par exemple prenom.nom@exemple.fr." : "Indiquez l'adresse e-mail.";

  const phone = normalizePhone(text(input.phone));
  if (!phone) {
    errors.phone = text(input.phone).trim()
      ? "Numéro invalide : 10 chiffres commençant par 0, ou +33."
      : "Indiquez le numéro de téléphone.";
  }
  const phoneSecondaryRaw = text(input.phoneSecondary).trim();
  const phoneSecondary = phoneSecondaryRaw ? normalizePhone(phoneSecondaryRaw) : null;
  if (phoneSecondaryRaw && !phoneSecondary) errors.phoneSecondary = "Numéro invalide : 10 chiffres commençant par 0, ou +33.";

  const emailSecondaryRaw = text(input.emailSecondary).trim();
  const emailSecondary = emailSecondaryRaw ? normalizeEmail(emailSecondaryRaw) : null;
  if (emailSecondaryRaw && !emailSecondary) errors.emailSecondary = EMAIL_ERROR;
  const nationality = cleanText(text(input.nationality), 60);
  if (text(input.nationality).trim() && !nationality) errors.nationality = "60 caractères au maximum.";

  const address = input.address ?? { line1: "", postalCode: "", city: "" };
  const line1 = cleanText(text(address.line1), 120);
  if (!line1) errors["address.line1"] = text(address.line1).trim() ? "120 caractères au maximum." : "Indiquez l'adresse.";
  const line2 = cleanText(text(address.line2), 120);
  if (text(address.line2).trim() && !line2) errors["address.line2"] = "120 caractères au maximum.";
  const abroad = !isFrance(address.country);
  const country = abroad ? cleanText(address.country, 60) : null;
  if (abroad && !country) errors["address.country"] = "60 caractères au maximum.";
  const postalCode = abroad ? cleanText(text(address.postalCode), 12) : normalizePostalCode(text(address.postalCode));
  if (!postalCode) errors["address.postalCode"] = text(address.postalCode).trim() ? (abroad ? "12 caractères au maximum." : "Le code postal compte 5 chiffres.") : "Indiquez le code postal.";
  const city = cleanText(text(address.city), 80);
  if (!city) errors["address.city"] = text(address.city).trim() ? "80 caractères au maximum." : "Indiquez la ville.";

  if (!t.settings.offices.includes(input.office)) errors.office = "Choisissez le bureau de l'élève.";
  if (!TRAINING_PROFILES.includes(input.training)) errors.training = "Choisissez le profil de formation : B, AAC ou CS.";
  else if (age !== null && !errors.birthDate && age < MINIMUM_AGE[input.training]) {
    errors.training =
      input.training === "CS"
        ? `La conduite supervisée est ouverte dès ${MINIMUM_AGE.CS} ans : l'élève en a ${age}. Choisissez la conduite accompagnée (AAC).`
        : `La conduite accompagnée commence à ${MINIMUM_AGE.AAC} ans : l'élève en a ${age}.`;
  }
  if (!GEARBOXES.includes(input.gearbox)) errors.gearbox = "Choisissez la boîte de vitesses : manuelle ou automatique.";
  if (!STUDENT_TYPES.includes(input.studentType)) errors.studentType = "Choisissez le type d'élève.";
  if (!FINANCERS.includes(input.financer)) errors.financer = "Choisissez le financeur.";

  let legalGuardian: LegalGuardian | null = null;
  const guardian = input.legalGuardian;
  const guardianGiven = Boolean(guardian && (text(guardian.name).trim() || text(guardian.phone).trim() || text(guardian.email).trim()));
  if (minor || guardianGiven || input.guardianParent) {
    const required = minor ? " : obligatoire pour un élève mineur." : ".";
    const name = cleanText(text(guardian?.name), 120);
    const guardianPhone = normalizePhone(text(guardian?.phone));
    const guardianEmail = normalizeEmail(text(guardian?.email));
    if (!name) errors["legalGuardian.name"] = text(guardian?.name).trim() ? "120 caractères au maximum." : `Indiquez le nom du représentant légal${required}`;
    if (!guardianPhone) {
      errors["legalGuardian.phone"] = text(guardian?.phone).trim()
        ? "Numéro invalide : 10 chiffres commençant par 0, ou +33."
        : `Indiquez le téléphone du représentant légal${required}`;
    }
    if (!guardianEmail) {
      errors["legalGuardian.email"] = text(guardian?.email).trim()
        ? "Adresse e-mail invalide, par exemple prenom.nom@exemple.fr."
        : `Indiquez l'e-mail du représentant légal${required}`;
    }
    // Quality and address: optional here, required by the training contract (its completeness).
    const quality = guardian?.quality ?? null;
    if (quality !== null && !GUARDIAN_QUALITIES.includes(quality)) errors["legalGuardian.quality"] = "Choisissez la qualité : père, mère ou tuteur légal.";
    const sameAddressAsStudent = guardian?.sameAddressAsStudent === true;
    let guardianAddress: LegalGuardian["address"] = null;
    const typed = guardian?.address;
    if (!sameAddressAsStudent && typed && (text(typed.line1).trim() || text(typed.postalCode).trim() || text(typed.city).trim())) {
      const gLine1 = cleanText(text(typed.line1), 120);
      const gPostalCode = normalizePostalCode(text(typed.postalCode));
      const gCity = cleanText(text(typed.city), 80);
      if (!gLine1) errors["legalGuardian.address.line1"] = text(typed.line1).trim() ? "120 caractères au maximum." : "Indiquez l'adresse du représentant légal.";
      if (!gPostalCode) errors["legalGuardian.address.postalCode"] = text(typed.postalCode).trim() ? "Le code postal compte 5 chiffres." : "Indiquez le code postal.";
      if (!gCity) errors["legalGuardian.address.city"] = text(typed.city).trim() ? "80 caractères au maximum." : "Indiquez la ville.";
      if (gLine1 && gPostalCode && gCity) guardianAddress = { line1: gLine1, postalCode: gPostalCode, city: gCity };
    }
    if (name && guardianPhone && guardianEmail) {
      legalGuardian = {
        name,
        phone: guardianPhone,
        email: guardianEmail,
        quality: GUARDIAN_QUALITIES.includes(quality as never) ? quality : null,
        address: guardianAddress,
        sameAddressAsStudent,
      };
    }
  }

  const guardianParent = legalGuardian && (input.guardianParent === 1 || input.guardianParent === 2) ? input.guardianParent : null;
  const parents: StudentProfile["parents"] = [
    input.guardianParent === 1 ? null : contactPerson(input.parents?.[0], "parents.0", errors),
    input.guardianParent === 2 ? null : contactPerson(input.parents?.[1], "parents.1", errors),
  ];
  const companion = input.companion && contactPerson(input.companion, "companion", errors, true);

  let accepted = contact;
  if (input.contactConsent) {
    const channels = CONTACT_CHANNELS.map((c) => c.key).filter((key) => input.contactChannels?.includes(key));
    if (channels.length === 0) errors.contactChannels = "Choisissez au moins un canal, ou retirez le consentement.";
    const same = contact?.consentAt && contact.channels.join() === channels.join();
    accepted = same ? contact : { channels, consentAt: now.toISOString() };
  } else if (input.contactConsent === false && contact) accepted = { channels: [], consentAt: null };

  if (!t.staff.instructors.some((i) => i.id === input.referentInstructorId)) {
    errors.referentInstructorId = "Choisissez le moniteur référent.";
  }

  const availabilities: Availability[] = [];
  const slots = Array.isArray(input.availabilities) ? input.availabilities : [];
  if (slots.length > MAX_RANGES) errors.availabilities = `${MAX_RANGES} plages au maximum.`;
  slots.slice(0, MAX_RANGES).forEach((slot, index) => {
    const key = `availabilities.${index}`;
    const from = text(slot?.from);
    const to = text(slot?.to);
    if (!DAYS.includes(slot?.day)) errors[`${key}.day`] = "Choisissez un jour de la semaine.";
    if (!isValidTime(from)) errors[`${key}.from`] = "Heure de début invalide (HH:MM).";
    if (!isValidTime(to)) errors[`${key}.to`] = "Heure de fin invalide (HH:MM).";
    else if (isValidTime(from) && from >= to) errors[`${key}.to`] = "La fin doit être après le début.";
    if (errors[`${key}.day`] || errors[`${key}.from`] || errors[`${key}.to`]) return;
    const overlap = availabilities.find((a) => a.day === slot.day && a.from < to && from < a.to);
    if (overlap) errors[`${key}.from`] = `Chevauche le créneau du ${slot.day.toLowerCase()} ${overlap.from} – ${overlap.to}.`;
    else availabilities.push({ day: slot.day, from, to });
  });
  availabilities.sort((a, b) => DAYS.indexOf(a.day) - DAYS.indexOf(b.day) || a.from.localeCompare(b.from));

  if (Object.keys(errors).length > 0) return { ok: false, fieldErrors: errors };
  return {
    ok: true,
    value: {
      firstName: firstName!,
      lastName: lastName!,
      birthDate: birthDate!,
      birthPlace,
      gender: input.gender,
      neph,
      nephStatus,
      email: email!,
      phone: phone!,
      phoneSecondary,
      emailSecondary,
      nationality,
      address: { line1: line1!, ...(line2 && { line2 }), postalCode: postalCode!, city: city!, ...(country && { country }) },
      addressHidden: input.addressHidden === true,
      parents,
      guardianParent,
      contact: accepted,
      companion: input.companion === undefined ? undefined : companion ? { name: companion.name, phone: companion.phone ?? "", email: companion.email ?? "" } : null,
      office: input.office,
      training: input.training,
      gearbox: input.gearbox,
      studentType: input.studentType,
      financer: input.financer,
      accelerated: input.accelerated === true,
      legalGuardian,
      referentInstructorId: input.referentInstructorId,
      restrictedToReferent: input.restrictedToReferent === true,
      availabilities,
    },
  };
}

/** "jules.durand@exemple.fr" is already used by Jules Durand → message naming that student. */
function duplicateErrors(t: TenantState, value: Pick<StudentInput, "email" | "neph">, ignoreId?: string): FieldErrors {
  const errors: FieldErrors = {};
  const describe = (s: StudentRecord) => `${fullName(s.profile)}${s.profile.archived ? " (dossier archivé)" : ""}`;
  const byEmail = findDuplicateStudent(t, { email: value.email }, ignoreId);
  if (byEmail) errors.email = `Cette adresse e-mail est déjà celle de ${describe(byEmail.student)}.`;
  const byNeph = value.neph ? findDuplicateStudent(t, { neph: value.neph }, ignoreId) : null;
  if (byNeph) errors.neph = `Ce NEPH est déjà celui de ${describe(byNeph.student)}.`;
  return errors;
}

function invalid(fieldErrors: FieldErrors) {
  const count = Object.keys(fieldErrors).length;
  return {
    ok: false as const,
    code: "invalide",
    error: count > 1 ? `${count} champs sont à corriger.` : "Un champ est à corriger.",
    fieldErrors,
  };
}

function duplicate(fieldErrors: FieldErrors) {
  const names = Object.values(fieldErrors);
  return { ok: false as const, code: "doublon", error: names.length > 1 ? "Cet élève semble déjà inscrit." : names[0], fieldErrors };
}

/** The student's file as an input, to merge a patch into it. */
function inputOf(profile: StudentProfile): StudentInput {
  return {
    firstName: profile.firstName,
    lastName: profile.lastName,
    birthDate: profile.birthDate.slice(0, 10),
    birthPlace: profile.birthPlace,
    gender: profile.gender,
    neph: profile.neph,
    ...(profile.nephStatus !== "attribue" ? { nephStatus: profile.nephStatus } : {}),
    email: profile.email,
    phone: profile.phone,
    phoneSecondary: profile.phoneSecondary,
    emailSecondary: profile.emailSecondary,
    nationality: profile.nationality,
    address: profile.address,
    addressHidden: profile.addressHidden,
    parents: profile.parents?.map((p) => p && { name: p.name, phone: p.phone ?? "", email: p.email ?? "" }) as StudentInput["parents"],
    guardianParent: profile.guardianParent,
    office: profile.office,
    training: profile.training,
    gearbox: profile.gearbox,
    studentType: profile.studentType,
    financer: profile.financer,
    accelerated: profile.accelerated,
    legalGuardian: profile.legalGuardian,
    referentInstructorId: profile.referentInstructor.id,
    restrictedToReferent: profile.restrictedToReferent,
    availabilities: profile.availabilities,
  };
}

/**
 * First accompagnateur, as typed on the student's file. They are a contact: nothing of the legal
 * guardian's rights. The list itself is kept in « Livret ».
 */
function setCompanion(s: StudentRecord, companion: ContactPersonInput | null): boolean {
  const first = trackOf(s).accompagnateurs[0];
  if (!companion) {
    if (first) ensureTrack(s).accompagnateurs.shift();
    return Boolean(first);
  }
  const { name, phone, email } = companion;
  if (first && first.name === name && first.phone === phone && (first.email ?? "") === email) return false;
  const relationship = first?.name === name ? first.relationship : s.profile.legalGuardian?.name === name ? "Représentant légal" : "Autre proche";
  const next = { id: first?.id ?? nextAccompagnateurId(s), name, relationship, phone, email: email || null };
  ensureTrack(s).accompagnateurs.splice(0, 1, next);
  return true;
}

/** Groups of fields named in the audit log (never the values: they are personal data). */
const CHANGE_GROUPS: Array<{ label: string; fields: Array<keyof StudentInput & keyof ValidStudent> }> = [
  { label: "identité", fields: ["firstName", "lastName", "birthDate", "birthPlace", "nationality", "gender", "neph", "nephStatus"] },
  { label: "adresse", fields: ["address", "addressHidden"] },
  { label: "inscription", fields: ["office", "studentType", "financer", "accelerated"] },
  { label: "formation", fields: ["training", "gearbox"] },
  { label: "contact", fields: ["email", "phone", "phoneSecondary", "emailSecondary"] },
  { label: "représentant légal", fields: ["legalGuardian", "guardianParent"] },
  { label: "moniteur référent", fields: ["referentInstructorId", "restrictedToReferent"] },
  { label: "disponibilités", fields: ["availabilities"] },
];

// ---------------------------------------------------------------------------
// Writes

/**
 * Enrols a student. Checks, in this order:
 * - quota: at 100 % of the plan's active students → code "quota_atteint", error proposing the plan above;
 * - fields (code "invalide", one message per field in `fieldErrors`, dotted for nested fields):
 *   names, birth date (past, "YYYY-MM-DD"), e-mail, French phone (10 digits, or +33), optional
 *   12-digit NEPH, 5-digit postal code, known office / financer / instructor,
 *   training profile (B; AAC from 15; CS from 18) and gearbox (manuelle, automatique), legal guardian (name, phone, e-mail) required for a minor, availabilities "HH:MM" with from < to;
 * - duplicates (code "doublon"): same e-mail or NEPH as another student of the school,
 *   `fieldErrors.email` / `fieldErrors.neph` names that student.
 * Then insertStudent() and an audit entry ("eleves").
 */
export function writeCreateStudent(
  tenantSlug: string,
  actor: User,
  input: NewStudentInput,
  now: Date,
): ActionResult<{ studentId: string }> {
  const t = tenantState(tenantSlug, now);

  const quota = studentsQuota(tenantSlug, now);
  if (quota.used >= quota.limit) {
    const plan = planOf(t);
    const upgrade = upgradePlanOf(t);
    return {
      ok: false,
      code: "quota_atteint",
      error:
        `Votre formule ${plan.name} est limitée à ${quota.limit} élèves actifs et cette limite est atteinte. ` +
        (upgrade
          ? `Passez à la formule ${upgrade.name} (jusqu'à ${upgrade.limits.students} élèves actifs) ou archivez les dossiers terminés.`
          : "Archivez les dossiers terminés ou contactez-nous pour augmenter la limite."),
    };
  }

  // Nothing was filed with the ANTS yet, unless told otherwise.
  const checked = validateStudent(t, { ...input, nephStatus: input.nephStatus ?? "a_demander" }, now);
  const fieldErrors: FieldErrors = checked.ok ? {} : checked.fieldErrors;
  // Asked for a new file only: the files enrolled before can still be edited without them.
  if (!text(input.birthPlace).trim()) fieldErrors.birthPlace = "Indiquez le lieu de naissance.";
  if (!input.contactConsent) fieldErrors.contactConsent = "Le consentement est nécessaire pour contacter l'élève.";
  const photo = checkPhoto(input.photo);
  if (photo && "error" in photo) fieldErrors.photo = photo.error;
  const today = dayKey(now.toISOString());
  const enrolledOn = input.enrolledOn ? normalizeDate(input.enrolledOn) : today;
  if (!enrolledOn) fieldErrors.enrolledOn = "Date invalide. Saisissez-la au format JJ/MM/AAAA.";
  else if (enrolledOn > today) fieldErrors.enrolledOn = "La date d'inscription ne peut pas être dans le futur.";
  else if (Number(enrolledOn.slice(0, 4)) < Number(today.slice(0, 4)) - 10) fieldErrors.enrolledOn = "Vérifiez l'année.";
  if (!checked.ok || !enrolledOn || Object.keys(fieldErrors).length > 0) return invalid(fieldErrors);

  const duplicates = duplicateErrors(t, checked.value);
  if (Object.keys(duplicates).length > 0) return duplicate(duplicates);

  // First: a photo the disk refuses must not leave a student behind.
  const stored = photo && "bytes" in photo ? storePhoto(photo.bytes, photo.contentType) : undefined;
  const record = insertStudent(t, { ...checked.value, enrolledOn, lodged: input.lodged === true }, now);
  record.photo = stored;
  // A number typed is not a file accepted by the ANTS: the office says where it stands.
  if (record.profile.neph) record.ants = { status: "a_constituer" };
  if (input.initialState === "inactif") record.inactive = { by: fullName(actor), at: now.toISOString() };
  if (input.initialState === "actif") record.markedActive = true;
  if (checked.value.companion) setCompanion(record, checked.value.companion);
  welcomeGuardianAsAccompagnateur(record);
  logAudit(t, fullName(actor), "eleves", `Inscription de ${fullName(record.profile)} (Permis ${record.profile.licence})`, now);
  return { ok: true, data: { studentId: record.profile.id } };
}

function checkPhoto(bytes: Uint8Array | null | undefined): { bytes: Uint8Array; contentType: string } | { error: string } | null {
  if (!bytes) return null;
  const checked = checkImage(bytes, PHOTO_MAX_BYTES, "600 Ko");
  return "error" in checked ? checked : { bytes, contentType: checked.contentType };
}

/**
 * Updates the editable fields of a student's file (the patch is merged into the current file,
 * then validated like the creation; duplicates ignore the student themself). An archived student
 * can still be edited. Changing the referent keeps the booked lessons as they are.
 */
export function writeUpdateStudent(
  tenantSlug: string,
  actor: User,
  studentId: string,
  patch: Partial<StudentInput>,
  now: Date,
): ActionResult<{ profile: StudentProfile }> {
  const t = tenantState(tenantSlug, now);
  const record = t.students.get(studentId);
  if (!record) return { ok: false, code: "introuvable", error: "Élève introuvable." };

  const current = inputOf(record.profile);
  const defined = Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)) as Partial<StudentInput>;
  if (defined.address) defined.address = mergeAddress(record.profile.address, defined.address);
  // The guardian's quality and address left out of the patch keep their value (the enrolment
  // form only knows the name, the phone and the e-mail), unless it is somebody else now.
  const kept = current.legalGuardian;
  const same = (a: string, b: string) => a.replace(/\s/g, "").toLowerCase() === b.replace(/\s/g, "").toLowerCase();
  if (defined.legalGuardian && kept && (["name", "phone", "email"] as const).some((key) => same(text(defined.legalGuardian![key]), kept[key]))) {
    defined.legalGuardian = {
      quality: kept.quality,
      address: kept.address,
      sameAddressAsStudent: kept.sameAddressAsStudent,
      ...Object.fromEntries(Object.entries(defined.legalGuardian).filter(([, v]) => v !== undefined)),
    } as StudentInput["legalGuardian"];
  }
  const checked = validateStudent(t, { ...current, ...defined }, now, record.profile.contact);
  const photo = checkPhoto(patch.photo);
  const photoError: FieldErrors = photo && "error" in photo ? { photo: photo.error } : {};
  if (!checked.ok) return invalid({ ...checked.fieldErrors, ...photoError });
  if (photoError.photo) return invalid(photoError);

  const value = checked.value;
  const duplicates = duplicateErrors(t, value, studentId);
  if (Object.keys(duplicates).length > 0) return duplicate(duplicates);

  // The NEPH status is compared with the file's (the input leaves "attribue" out); a field never asked before is empty.
  const before = (field: keyof StudentInput) => (field === "nephStatus" ? record.profile.nephStatus : current[field]);
  const changed = CHANGE_GROUPS.filter(({ fields }) =>
    fields.some((field) => JSON.stringify(value[field] || null) !== JSON.stringify(before(field) || null)),
  ).map((g) => g.label);
  if (JSON.stringify(value.parents) !== JSON.stringify(record.profile.parents ?? [null, null])) changed.push("parents");
  if (value.contact !== record.profile.contact) changed.push("canaux de contact");

  if (photo && "bytes" in photo) replacePhoto(record, storePhoto(photo.bytes, photo.contentType));
  else if (patch.photo === null && record.photo) replacePhoto(record, undefined);
  if (patch.photo !== undefined) changed.push("photo");

  const referent = t.staff.instructors.find((i) => i.id === value.referentInstructorId) ?? record.profile.referentInstructor;
  // Typing the number leaves the ANTS file where it was.
  if (value.neph && !record.profile.neph) record.ants = { ...record.ants, status: antsStatusOf(record) };
  record.profile = {
    ...record.profile,
    firstName: value.firstName,
    lastName: value.lastName,
    birthDate: `${value.birthDate}T00:00:00.000Z`,
    birthPlace: value.birthPlace,
    gender: value.gender,
    neph: value.neph,
    nephStatus: value.nephStatus,
    email: value.email,
    phone: value.phone,
    phoneSecondary: value.phoneSecondary,
    address: value.address,
    ...detailsOf(value),
    office: value.office,
    training: value.training,
    gearbox: value.gearbox,
    licence: licenceLabel(value.training, value.gearbox),
    studentType: value.studentType,
    financer: value.financer,
    accelerated: value.accelerated,
    isMinor: ageAt(value.birthDate, now) < 18,
    legalGuardian: value.legalGuardian,
    referentInstructor: referent,
    restrictedToReferent: value.restrictedToReferent,
    availabilities: value.availabilities,
  };

  if (value.companion !== undefined && setCompanion(record, value.companion)) changed.push("accompagnateur");
  welcomeGuardianAsAccompagnateur(record);
  // The age decides several documents.
  if (!record.profile.archived) syncPieces(record, now);
  if (changed.length > 0) {
    logAudit(t, fullName(actor), "eleves", `Fiche de ${fullName(record.profile)} modifiée : ${changed.join(", ")}`, now);
  }
  return { ok: true, data: { profile: record.profile } };
}
