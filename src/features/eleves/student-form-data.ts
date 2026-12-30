// Fields of the « Fiche complète d'inscription », shared by the enrolment, the edition and their two
// Server Actions. Pure: neither React nor the server.

import type { Accompagnateur, ContactChannel, ContactPersonInput, StudentInput, StudentProfile } from "@/lib/types";
import { CONTACT_CHANNELS, parentsOf } from "@/lib/student-contact";

/** The seven steps of an enrolment, the seven sections of the edition: menu, titles, counter and progress bar all come from here. */
export const FORM_SECTIONS = [
  { id: "identite", label: "Identité", fields: ["firstName", "lastName", "birthDate", "gender", "nationality", "neph", "nephStatus", "birthPlace", "photo"] },
  { id: "formation", label: "Formation suivie", fields: ["training", "gearbox"] },
  { id: "suivi", label: "Suivi administratif", fields: ["enrolledOn", "studentType", "financer", "office"] },
  { id: "entourage", label: "Entourage", fields: ["legalGuardian", "parents", "companion"] },
  { id: "adresse", label: "Adresse", fields: ["address"] },
  { id: "contact", label: "Contact", fields: ["phone", "email", "phoneSecondary", "emailSecondary", "contactChannels", "contactConsent"] },
  { id: "moniteur", label: "Moniteur référent", fields: ["referentInstructorId"] },
] as const;
export type FormSectionId = (typeof FORM_SECTIONS)[number]["id"];

/** Sections holding a refused field ("address.city" is in « Adresse »). */
export const sectionsInError = (fieldErrors: Record<string, string> = {}) =>
  FORM_SECTIONS.filter((s) => Object.keys(fieldErrors).some((key) => (s.fields as readonly string[]).includes(key.split(".")[0])));

/** The API's rules as `pattern` attributes: a section shown as complete is one the API accepts. */
const GAP = "[\\s.\\-\\(\\)]*";
export const PATTERNS = {
  text: ".*\\S.*",
  phone: `${GAP}(?:(?:\\+|0${GAP}0)${GAP}3${GAP}3|0)${GAP}[1-9](?:${GAP}\\d){8}${GAP}`,
  email: "\\s*[^\\s@]+@[^\\s@]+\\.[^\\s@]{2,}\\s*",
  neph: "\\s*(?:\\d\\s*){12}",
  postalCode: "\\s*(?:\\d\\s*){5}",
} as const;

/** Whole years between two Paris days ("YYYY-MM-DD"), or null while the birth date is incomplete. */
export function ageOn(birth: string, today: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(birth)) return null;
  const [by, bm, bd] = birth.split("-").map(Number);
  const [ty, tm, td] = today.split("-").map(Number);
  return ty - by - (tm < bm || (tm === bm && td < bd) ? 1 : 0);
}

const DATE_ERROR = "Date invalide. Saisissez-la au format JJ/MM/AAAA.";
const PHONE_ERROR = "Numéro invalide : 10 chiffres commençant par 0, ou +33.";
const EMAIL_ERROR = "Adresse e-mail invalide, par exemple prenom.nom@exemple.fr.";
/** By field, or by the end of its name for a parent or the accompagnateur: [left empty, refused as typed]. */
const MESSAGES: Record<string, [empty: string, typed?: string]> = {
  firstName: ["Indiquez le prénom."],
  lastName: ["Indiquez le nom."],
  gender: ["Indiquez le genre."],
  birthDate: ["Indiquez la date de naissance.", DATE_ERROR],
  birthPlace: ["Indiquez le lieu de naissance."],
  neph: ["", "Le NEPH compte 12 chiffres. Laissez vide s'il n'est pas encore attribué."],
  enrolledOn: ["Indiquez la date d'inscription.", DATE_ERROR],
  financer: ["Choisissez le financeur."],
  office: ["Choisissez le bureau de l'élève."],
  name: ["Indiquez le nom et le prénom."],
  line1: ["Indiquez l'adresse."],
  postalCode: ["Indiquez le code postal.", "Le code postal compte 5 chiffres."],
  city: ["Indiquez la ville."],
  country: ["Indiquez le pays."],
  phone: ["Indiquez le numéro de téléphone.", PHONE_ERROR],
  email: ["Indiquez l'adresse e-mail.", EMAIL_ERROR],
  phoneSecondary: ["", PHONE_ERROR],
  emailSecondary: ["", EMAIL_ERROR],
  contactChannels: ["Choisissez au moins un canal, ou retirez le consentement."],
  contactConsent: ["Le consentement est nécessaire pour contacter l'élève."],
  referentInstructorId: ["Choisissez le moniteur référent."],
};
const GUARDIAN: Record<string, string> = { name: "le nom", phone: "le téléphone", email: "l'e-mail" };

/** Why « Suivant » refuses a field, in the words of the server (compared in tests/inscription.test.mts). `value` null: a date half typed. */
export function fieldMessage(key: string, value: string | null, today: string, minor = false): string {
  const part = key.split(".").at(-1) ?? key;
  if (value === "" && key.startsWith("legalGuardian.")) return `Indiquez ${GUARDIAN[part]} du représentant légal${minor ? " : obligatoire pour un élève mineur." : "."}`;
  if (value && key === "birthDate") return value >= today ? "La date de naissance doit être dans le passé." : `Vérifiez l'année : l'élève aurait ${ageOn(value, today)} ans (de 14 à 99 ans attendus).`;
  if (value && key === "enrolledOn") return value > today ? "La date d'inscription ne peut pas être dans le futur." : "Vérifiez l'année.";
  const [empty, typed = empty] = MESSAGES[part] ?? ["Vérifiez ce champ."];
  return value === "" ? empty : typed;
}

/** Who the legal guardian is: a parent already typed, somebody else, or nobody for an adult. */
export type GuardianSituation = "aucun" | "parent1" | "parent2" | "autre";

const read = (formData: FormData, name: string) => {
  const value = formData.get(name);
  return typeof value === "string" ? value.trim() : "";
};

/** The chosen photo; null: removed; undefined: left as it is. */
export async function readPhoto(formData: FormData): Promise<Uint8Array | null | undefined> {
  const value = formData.get("photo");
  if (value === null) return undefined;
  return typeof value === "string" ? null : new Uint8Array(await value.arrayBuffer());
}

/** Every value sent, by field name (to fill the form again after an error), and the same as the API's input. */
export function readStudentForm(formData: FormData) {
  const values: Record<string, string> = {};
  for (const name of new Set(formData.keys())) if (!name.startsWith("$")) values[name] = read(formData, name);
  const channels = formData.getAll("contactChannels").filter((x): x is ContactChannel => CONTACT_CHANNELS.some((c) => c.key === x));
  values.contactChannels = channels.join();
  const v = (name: string) => values[name] ?? "";
  const on = (name: string) => v(name) === "1";
  const person = (key: string): ContactPersonInput => ({ name: v(`${key}.name`), phone: v(`${key}.phone`), email: v(`${key}.email`) });
  const guardianParent = v("guardianSituation") === "parent1" ? 1 : v("guardianSituation") === "parent2" ? 2 : null;

  const input = {
    firstName: v("firstName"),
    lastName: v("lastName"),
    birthDate: v("birthDate"),
    birthPlace: v("birthPlace") || null,
    gender: v("gender") as StudentInput["gender"],
    nationality: v("nationality") || null,
    neph: v("neph") || null,
    email: v("email"),
    phone: v("phone"),
    phoneSecondary: v("phoneSecondary") || null,
    emailSecondary: v("emailSecondary") || null,
    address: { line1: v("address.line1"), line2: v("address.line2") || null, postalCode: v("address.postalCode"), city: v("address.city"), country: v("address.country") },
    addressHidden: on("addressHidden"),
    office: v("office"),
    training: v("training") as StudentInput["training"],
    gearbox: v("gearbox") as StudentInput["gearbox"],
    studentType: v("studentType") as StudentInput["studentType"],
    financer: v("financer"),
    accelerated: on("accelerated"),
    parents: [person("parents.0"), person("parents.1")],
    guardianParent,
    legalGuardian: guardianParent ? person(`parents.${guardianParent - 1}`) : v("guardianSituation") === "autre" ? person("legalGuardian") : null,
    companion: person("companion"),
    contactChannels: channels,
    contactConsent: on("contactConsent"),
    referentInstructorId: v("referentInstructorId"),
    restrictedToReferent: on("restrictedToReferent"),
  } satisfies Partial<StudentInput>;
  return { values, input };
}

/** The file as it stands, by field name. */
export function studentFormValues(p: StudentProfile, companion: Accompagnateur | null): Record<string, string> {
  const people = { "parents.0": parentsOf(p)[0], "parents.1": parentsOf(p)[1], legalGuardian: p.guardianParent ? null : p.legalGuardian, companion };
  const situation: GuardianSituation = !p.legalGuardian ? "aucun" : p.guardianParent ? `parent${p.guardianParent}` : "autre";
  return {
    firstName: p.firstName, lastName: p.lastName, birthDate: p.birthDate?.slice(0, 10) ?? "", birthPlace: p.birthPlace ?? "", gender: p.gender, nationality: p.nationality ?? "",
    neph: p.neph ?? "", nephStatus: p.nephStatus === "a_demander" ? "a_demander" : "demande_en_cours",
    email: p.email, phone: p.phone, phoneSecondary: p.phoneSecondary ?? "", emailSecondary: p.emailSecondary ?? "",
    "address.line1": p.address?.line1 ?? "", "address.line2": p.address?.line2 ?? "", "address.postalCode": p.address?.postalCode ?? "", "address.city": p.address?.city ?? "", "address.country": p.address?.country ?? "France",
    addressHidden: p.addressHidden ? "1" : "", office: p.office, training: p.training, gearbox: p.gearbox, studentType: p.studentType, financer: p.financer, accelerated: p.accelerated ? "1" : "",
    guardianSituation: situation,
    ...Object.fromEntries(Object.entries(people).flatMap(([key, x]) => [[`${key}.name`, x?.name ?? ""], [`${key}.phone`, x?.phone ?? ""], [`${key}.email`, x?.email ?? ""]])),
    contactChannels: (p.contact?.channels ?? CONTACT_CHANNELS.map((c) => c.key)).join(), contactConsent: p.contact?.consentAt ? "1" : "",
    referentInstructorId: p.referentInstructor.id, restrictedToReferent: p.restrictedToReferent ? "1" : "",
  };
}
