// Mock of the backend for the school's legal identity (entered once, printed on every quote,
// invoice and contract), its logo and labels, and the formula catalogue used by "Ajouter une
// formule". Re-exported by settings.ts; rights are checked by src/lib/api/gestion.ts.
//
// Images (logo, labels) are kept in memory and served by /ecole/logo and /ecole/labels/<id>: the
// real API stores them in object storage. Only PNG, JPEG and WebP are accepted, recognised from
// their first bytes (never SVG: it can carry scripts).

import { computeLines, VAT_RATES } from "@/lib/billing-amounts";
import type {
  ActionResult,
  BillingLineInput,
  CatalogueFormula,
  CatalogueFormulaInput,
  SchoolCertification,
  SchoolIdentity,
  SchoolIdentityInput,
  SchoolQuality,
  User,
} from "@/lib/types";
import * as platform from "./platform";
import { findTenantBySlug, fullName, logAudit, tenantState } from "./store";
import { cleanText, normalizeEmail, normalizePhone, normalizePostalCode } from "./validators";

type StoredImage = { bytes: Uint8Array; contentType: string; version: number };

type IdentityRecord = Omit<SchoolIdentity, "logoUrl" | "certifications" | "complete">;

type IdentityState = {
  identity: IdentityRecord;
  logo: StoredImage | null;
  certifications: Array<{ id: string; label: string; image: StoredImage | null }>;
  formulas: Array<{ id: string; name: string; packageId: string | null; lines: BillingLineInput[] }>;
  seq: number;
};

const g = globalThis as unknown as { __aeSchoolIdentity?: Map<string, IdentityState> };
const states = (g.__aeSchoolIdentity ??= new Map());

export const LEGAL_FORMS = ["EI", "EURL", "SARL", "SASU", "SAS", "SA", "SNC", "Association"] as const;
/** Forms of a company with a share capital to print. */
const WITH_CAPITAL = new Set(["EURL", "SARL", "SASU", "SAS", "SA", "SNC"]);
export const QUALITIES: SchoolQuality[] = ["aucune", "locataire_gerant", "gerant_mandataire", "franchise"];

export const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;
export const LOGO_MAX_BYTES = 512 * 1024;
export const LABEL_IMAGE_MAX_BYTES = 300 * 1024;
const MAX_CERTIFICATIONS = 8;
const MAX_FORMULAS = 40;
export const MAX_LINES = 30;

// ---------------------------------------------------------------------------
// Seed (fictional companies; the SIRET are those the platform registered for the demo schools)

const COMMON_LINES = {
  code: { label: "Code en ligne", quantity: 1, unitPriceHt: 2500, vatRate: 2000 },
  dossier: { label: "Dossier administratif", quantity: 1, unitPriceHt: 4167, vatRate: 2000 },
  evaluation: { label: "Évaluation de départ", quantity: 1, unitPriceHt: 3333, vatRate: 2000 },
} satisfies Record<string, BillingLineInput>;

/** Driving lessons and the AAC appointments, at the prices of the 20 h formulas. */
const LESSON_LINES = {
  manuelle: (hours: number): BillingLineInput => ({ label: "Leçon de conduite B manuelle", quantity: hours, unitPriceHt: 4500, vatRate: 2000 }),
  automatique: (hours: number): BillingLineInput => ({ label: "Leçon de conduite B automatique", quantity: hours, unitPriceHt: 5000, vatRate: 2000 }),
  rdvPedagogique: { label: "Rendez-vous pédagogique", quantity: 2, unitPriceHt: 2500, vatRate: 2000 },
  rdvPrealable: { label: "Rendez-vous préalable", quantity: 1, unitPriceHt: 2500, vatRate: 2000 },
} satisfies Record<string, BillingLineInput | ((hours: number) => BillingLineInput)>;

/**
 * Formulas by volume, one per package the starting evaluation can preselect (B manual 25–40 h,
 * B automatic 18–25 h, AAC and CS 30–40 h in manual, 20–25 h in automatic): « Préparer le devis »
 * picks the one matching the licence, the training, the gearbox and the hours. Price: the fixed
 * lines + hours × the lesson price. AAC adds the 2 rendez-vous pédagogiques and the rendez-vous
 * préalable; CS only the rendez-vous préalable.
 */
function volumeFormulas(kind: "b" | "auto" | "aac" | "aac-auto" | "cs" | "cs-auto", hoursList: number[]): IdentityState["formulas"] {
  return hoursList.map((hours) => {
    switch (kind) {
      case "b":
        return {
          id: `f-b${hours}`,
          name: `Formule B manuelle ${hours} h`,
          packageId: null,
          lines: [COMMON_LINES.code, COMMON_LINES.dossier, COMMON_LINES.evaluation, LESSON_LINES.manuelle(hours)],
        };
      case "auto":
        return {
          id: `f-auto${hours}`,
          name: `Formule B automatique ${hours} h`,
          packageId: null,
          lines: [COMMON_LINES.code, COMMON_LINES.dossier, COMMON_LINES.evaluation, LESSON_LINES.automatique(hours)],
        };
      case "aac":
        return {
          id: `f-aac${hours}`,
          name: `Formule B AAC manuelle ${hours} h`,
          packageId: null,
          lines: [
            COMMON_LINES.code,
            COMMON_LINES.dossier,
            COMMON_LINES.evaluation,
            LESSON_LINES.manuelle(hours),
            LESSON_LINES.rdvPedagogique,
            LESSON_LINES.rdvPrealable,
          ],
        };
      case "aac-auto":
        return {
          id: `f-aac-auto${hours}`,
          name: `Formule B AAC automatique ${hours} h`,
          packageId: null,
          lines: [
            COMMON_LINES.code,
            COMMON_LINES.dossier,
            COMMON_LINES.evaluation,
            LESSON_LINES.automatique(hours),
            LESSON_LINES.rdvPedagogique,
            LESSON_LINES.rdvPrealable,
          ],
        };
      case "cs":
        return {
          id: `f-cs${hours}`,
          name: `Formule B CS manuelle ${hours} h`,
          packageId: null,
          lines: [COMMON_LINES.code, COMMON_LINES.dossier, COMMON_LINES.evaluation, LESSON_LINES.manuelle(hours), LESSON_LINES.rdvPrealable],
        };
      case "cs-auto":
        return {
          id: `f-cs-auto${hours}`,
          name: `Formule B CS automatique ${hours} h`,
          packageId: null,
          lines: [COMMON_LINES.code, COMMON_LINES.dossier, COMMON_LINES.evaluation, LESSON_LINES.automatique(hours), LESSON_LINES.rdvPrealable],
        };
    }
  });
}

/** TTC totals of the 20 h / 13 h formulas match the packages of the school (1 200 €, 890 €, 1 290 €): see data.ts. */
function seedFormulas(): IdentityState["formulas"] {
  return [
    {
      id: "f-aac",
      name: "Formule B AAC manuelle 20 h",
      packageId: "pkg-aac",
      lines: [
        COMMON_LINES.code,
        COMMON_LINES.dossier,
        COMMON_LINES.evaluation,
        LESSON_LINES.manuelle(20),
        LESSON_LINES.rdvPedagogique,
        LESSON_LINES.rdvPrealable,
      ],
    },
    ...volumeFormulas("aac", [30, 35, 40]),
    ...volumeFormulas("aac-auto", [20, 22, 25]),
    ...volumeFormulas("cs", [30, 35, 40]),
    ...volumeFormulas("cs-auto", [20, 22, 25]),
    {
      id: "f-b20",
      name: "Formule B manuelle 20 h",
      packageId: "pkg-b20",
      lines: [COMMON_LINES.code, COMMON_LINES.dossier, COMMON_LINES.evaluation, LESSON_LINES.manuelle(20)],
    },
    ...volumeFormulas("b", [25, 30, 35, 40]),
    {
      id: "f-auto13",
      name: "Formule B automatique 13 h",
      packageId: "pkg-auto13",
      lines: [
        COMMON_LINES.code,
        COMMON_LINES.dossier,
        COMMON_LINES.evaluation,
        LESSON_LINES.automatique(12),
        { label: "Examen blanc", quantity: 1, unitPriceHt: 4167, vatRate: 2000 },
      ],
    },
    ...volumeFormulas("auto", [18, 20, 22, 25]),
    {
      id: "f-heure",
      name: "Heure de conduite supplémentaire",
      packageId: null,
      lines: [{ label: "Leçon de conduite (1 h)", quantity: 1, unitPriceHt: 5000, vatRate: 2000 }],
    },
    {
      id: "f-inscription",
      name: "Frais d'inscription",
      packageId: null,
      lines: [COMMON_LINES.dossier],
    },
  ];
}

const IDENTITY_FIXTURES: Record<string, { identity: Omit<IdentityRecord, "updatedAt" | "updatedBy">; labels: string[] }> = {
  dupont: {
    identity: {
      legalName: "Auto-école Dupont SARL",
      legalForm: "SARL",
      shareCapital: 8000,
      quality: "aucune",
      registration: "RCS Paris 824 157 693",
      siret: "82415769300014",
      vatNumber: "FR30824157693",
      approvalNumber: "E 15 075 0123 0",
      address: { line1: "12 place de la République", postalCode: "75011", city: "Paris" },
      email: "contact@ecole-dupont.fr",
      phone: "01 43 55 12 34",
      defaultVatRate: 2000,
      defaultQuoteValidityDays: 30,
      footerText: "Paiement à réception, par carte, chèque, espèces ou virement. Aucun escompte pour paiement anticipé.",
    },
    labels: [
      "Certifiée Qualiopi (actions de formation)",
      "Label « Qualité des formations au sein des écoles de conduite »",
      "Formations éligibles au CPF",
      "Partenaire « Permis à 1 € par jour »",
    ],
  },
  "conduite-plus": {
    identity: {
      legalName: "Conduite Plus SAS",
      legalForm: "SAS",
      shareCapital: 15000,
      quality: "franchise",
      registration: "RCS Lyon 901 328 465",
      siret: "90132846500025",
      vatNumber: "FR21901328465",
      approvalNumber: "E 21 069 0045 0",
      address: { line1: "24 cours Lafayette", postalCode: "69003", city: "Lyon" },
      email: "bonjour@conduite-plus.fr",
      phone: "04 78 60 21 09",
      defaultVatRate: 2000,
      defaultQuoteValidityDays: 30,
      footerText: "Agence franchisée, juridiquement et financièrement indépendante. Paiement à réception.",
    },
    labels: ["Certifiée Qualiopi (actions de formation)", "Formations éligibles au CPF"],
  },
};

function seedState(slug: string, now: Date): IdentityState {
  const fixture = Object.hasOwn(IDENTITY_FIXTURES, slug) ? IDENTITY_FIXTURES[slug] : null;
  const tenant = findTenantBySlug(slug);
  // A school created from the back-office starts with what the platform knows of it.
  const identity: IdentityRecord = fixture
    ? { ...structuredClone(fixture.identity), updatedAt: null, updatedBy: null }
    : {
        legalName: tenant?.name ?? "",
        legalForm: "",
        shareCapital: null,
        quality: "aucune",
        registration: "",
        siret: platform.readSchoolDetail(slug, now)?.siret ?? "",
        vatNumber: null,
        approvalNumber: "",
        address: { line1: "", postalCode: "", city: "" },
        email: tenant?.email ?? "",
        phone: tenant?.phone ?? "",
        defaultVatRate: 2000,
        defaultQuoteValidityDays: 30,
        footerText: "",
        updatedAt: null,
        updatedBy: null,
      };
  return {
    identity,
    logo: null,
    certifications: (fixture?.labels ?? []).map((label, i) => ({ id: `label-${i + 1}`, label, image: null })),
    formulas: fixture ? seedFormulas() : [],
    seq: 10,
  };
}

function stateOf(slug: string, now: Date): IdentityState {
  let state = states.get(slug);
  if (!state) {
    state = seedState(slug, now);
    states.set(slug, state);
  }
  return state;
}

// ---------------------------------------------------------------------------
// Reads

function isComplete(i: IdentityRecord): boolean {
  return [i.legalName, i.legalForm, i.registration, i.siret, i.approvalNumber, i.address.line1, i.address.postalCode, i.address.city, i.email, i.phone].every(
    (v) => v.trim() !== "",
  );
}

function publicCertification(c: IdentityState["certifications"][number]): SchoolCertification {
  return { id: c.id, label: c.label, imageUrl: c.image ? `/ecole/labels/${encodeURIComponent(c.id)}?v=${c.image.version}` : null };
}

export function readSchoolIdentity(tenantSlug: string, now: Date): SchoolIdentity {
  const s = stateOf(tenantSlug, now);
  return {
    ...structuredClone(s.identity),
    logoUrl: s.logo ? `/ecole/logo?v=${s.logo.version}` : null,
    certifications: s.certifications.map(publicCertification),
    complete: isComplete(s.identity),
  };
}

export function readSchoolLogo(tenantSlug: string, now: Date): { bytes: Uint8Array; contentType: string } | null {
  const logo = stateOf(tenantSlug, now).logo;
  return logo ? { bytes: logo.bytes, contentType: logo.contentType } : null;
}

export function readCertificationImage(tenantSlug: string, id: string, now: Date): { bytes: Uint8Array; contentType: string } | null {
  const image = stateOf(tenantSlug, now).certifications.find((c) => c.id === id)?.image;
  return image ? { bytes: image.bytes, contentType: image.contentType } : null;
}

export function readFormulaCatalogue(tenantSlug: string, now: Date): CatalogueFormula[] {
  return stateOf(tenantSlug, now).formulas.map((f) => ({ id: f.id, name: f.name, packageId: f.packageId, ...computeLines(f.lines) }));
}

/** Packages of the school a formula can detail (inactive ones included: older formulas may refer to them). */
export function readPackageChoices(tenantSlug: string, now: Date): Array<{ id: string; name: string; active: boolean }> {
  return tenantState(tenantSlug, now).settings.pricing.packages.map(({ id, name, active }) => ({ id, name, active }));
}

// ---------------------------------------------------------------------------
// Validation shared with the documents (administratif.ts)

/**
 * SIRET: 14 digits whose Luhn sum is a multiple of 10 (same check as the platform's). A function,
 * not `= platform.isValidSiret`: this module is in the store.ts import cycle (store → evaluation →
 * school-identity → platform → store), so it must not read an import while it loads.
 */
export function isValidSiret(siret: string): boolean {
  return platform.isValidSiret(siret);
}

/** French VAT number: "FR" + 2-character key + SIREN (the key is checked when numeric). */
function normalizeVatNumber(raw: string, siret: string): { value: string | null; error?: string } {
  const value = raw.replace(/[\s.-]/g, "").toUpperCase();
  if (!value) return { value: null };
  const match = /^FR([0-9A-Z]{2})(\d{9})$/.exec(value);
  if (!match) return { value: null, error: "Le numéro de TVA s'écrit FR + 2 caractères + les 9 chiffres du SIREN, par exemple FR30824157693." };
  const [, key, siren] = match;
  if (/^\d{9}/.test(siret) && siret.slice(0, 9) !== siren) {
    return { value: null, error: "Ce numéro de TVA ne correspond pas au SIREN (les 9 premiers chiffres du SIRET)." };
  }
  if (/^\d{2}$/.test(key) && Number(key) !== (12 + 3 * (Number(siren) % 97)) % 97) {
    return { value: null, error: "La clé de ce numéro de TVA n'est pas valide : vérifiez les deux caractères après FR." };
  }
  return { value };
}

/**
 * Checks lines typed in a formula or a document. `prefix` keys the errors ("lines.0.label").
 * At least one line, at most 30; label 1–120 characters; quantity 0,01–9 999 (2 decimals);
 * unit price HT 0–100 000 €; VAT rate among VAT_RATES.
 */
export function validateLines(lines: BillingLineInput[], prefix = "lines"): { lines: BillingLineInput[]; fieldErrors: Record<string, string> } {
  const fieldErrors: Record<string, string> = {};
  if (lines.length === 0) fieldErrors[prefix] = "Ajoutez au moins une ligne (une formule ou une ligne libre).";
  if (lines.length > MAX_LINES) fieldErrors[prefix] = `${MAX_LINES} lignes au plus.`;
  const clean = lines.slice(0, MAX_LINES).map((line, i) => {
    const label = cleanText(line.label, 120);
    if (!label) fieldErrors[`${prefix}.${i}.label`] = "Saisissez la désignation (120 caractères au plus).";
    const quantity = Number(line.quantity);
    if (!Number.isFinite(quantity) || quantity <= 0 || quantity > 9999 || Math.round(quantity * 100) !== quantity * 100) {
      fieldErrors[`${prefix}.${i}.quantity`] = "Quantité entre 0,01 et 9 999, deux décimales au plus.";
    }
    const unit = Number(line.unitPriceHt);
    if (!Number.isInteger(unit) || unit < 0 || unit > 10_000_000) {
      fieldErrors[`${prefix}.${i}.unitPriceHt`] = "Prix unitaire HT entre 0 et 100 000 €, au centime près.";
    }
    if (!(VAT_RATES as readonly number[]).includes(line.vatRate)) fieldErrors[`${prefix}.${i}.vatRate`] = "Choisissez un taux de TVA.";
    return { label: label ?? "", quantity, unitPriceHt: unit, vatRate: line.vatRate };
  });
  return { lines: clean, fieldErrors };
}

// ---------------------------------------------------------------------------
// Writes

/** Code "invalide" with `fieldErrors` keyed like SchoolIdentityInput ("address.postalCode"). */
export function writeSchoolIdentity(
  tenantSlug: string,
  actor: User,
  input: SchoolIdentityInput,
  now: Date,
): ActionResult<{ identity: SchoolIdentity }> {
  const s = stateOf(tenantSlug, now);
  const fieldErrors: Record<string, string> = {};

  const legalName = cleanText(input.legalName, 120);
  if (!legalName || legalName.length < 2) fieldErrors.legalName = "Saisissez la raison sociale (2 à 120 caractères).";
  const legalForm = (LEGAL_FORMS as readonly string[]).includes(input.legalForm) ? input.legalForm : null;
  if (!legalForm) fieldErrors.legalForm = "Choisissez la forme juridique.";
  let shareCapital: number | null = null;
  if (input.shareCapital !== null) {
    if (!Number.isFinite(input.shareCapital) || input.shareCapital < 0 || input.shareCapital > 100_000_000) {
      fieldErrors.shareCapital = "Saisissez le capital social en euros, par exemple 8 000.";
    } else shareCapital = Math.round(input.shareCapital * 100) / 100;
  }
  if (shareCapital === null && legalForm && WITH_CAPITAL.has(legalForm) && !fieldErrors.shareCapital) {
    fieldErrors.shareCapital = `Une ${legalForm} indique son capital social sur ses documents.`;
  }
  if (!QUALITIES.includes(input.quality)) fieldErrors.quality = "Choisissez la qualité.";

  const siret = input.siret.replace(/\s/g, "");
  if (!/^\d{14}$/.test(siret)) fieldErrors.siret = "Le SIRET compte 14 chiffres.";
  else if (!isValidSiret(siret)) fieldErrors.siret = "Ce numéro SIRET n'est pas valide : vérifiez les chiffres.";

  const registration = cleanText(input.registration, 80);
  if (!registration || !/^(RCS|RM)\b/i.test(registration)) {
    fieldErrors.registration = "Indiquez « RCS » ou « RM », la ville d'immatriculation et le SIREN, par exemple RCS Paris 824 157 693.";
  } else {
    const digits = registration.replace(/\D/g, "");
    if (digits.length >= 9 && /^\d{14}$/.test(siret) && !digits.includes(siret.slice(0, 9))) {
      fieldErrors.registration = "Le numéro d'immatriculation ne correspond pas au SIREN (les 9 premiers chiffres du SIRET).";
    }
  }

  const vat = normalizeVatNumber(input.vatNumber ?? "", siret);
  if (vat.error) fieldErrors.vatNumber = vat.error;

  const approvalNumber = cleanText(input.approvalNumber, 30);
  if (!approvalNumber || approvalNumber.replace(/[^0-9A-Z]/gi, "").length < 8) {
    fieldErrors.approvalNumber = "Saisissez le numéro d'agrément préfectoral, par exemple E 15 075 0123 0.";
  }

  const line1 = cleanText(input.address.line1, 120);
  if (!line1) fieldErrors["address.line1"] = "Saisissez l'adresse.";
  const postalCode = normalizePostalCode(input.address.postalCode);
  if (!postalCode) fieldErrors["address.postalCode"] = "Le code postal compte 5 chiffres.";
  const city = cleanText(input.address.city, 80);
  if (!city) fieldErrors["address.city"] = "Saisissez la ville.";
  const email = normalizeEmail(input.email);
  if (!email) fieldErrors.email = "Saisissez une adresse e-mail valide, par exemple contact@ecole.fr.";
  const phone = normalizePhone(input.phone);
  if (!phone) fieldErrors.phone = "Saisissez un numéro à 10 chiffres, par exemple 01 43 55 12 34.";

  if (!(VAT_RATES as readonly number[]).includes(input.defaultVatRate)) fieldErrors.defaultVatRate = "Choisissez le taux de TVA.";
  if (!Number.isInteger(input.defaultQuoteValidityDays) || input.defaultQuoteValidityDays < 1 || input.defaultQuoteValidityDays > 365) {
    fieldErrors.defaultQuoteValidityDays = "Durée entre 1 et 365 jours.";
  }
  const footerText = input.footerText.replace(/\r\n/g, "\n").trim();
  if (footerText.length > 500) fieldErrors.footerText = "500 caractères au plus.";

  if (Object.keys(fieldErrors).length > 0) {
    return { ok: false, code: "invalide", error: "Vérifiez les champs signalés.", fieldErrors };
  }

  s.identity = {
    legalName: legalName!,
    legalForm: legalForm!,
    shareCapital,
    quality: input.quality,
    registration: registration!,
    siret,
    vatNumber: vat.value,
    approvalNumber: approvalNumber!,
    address: { line1: line1!, postalCode: postalCode!, city: city! },
    email: email!,
    phone: phone!,
    defaultVatRate: input.defaultVatRate,
    defaultQuoteValidityDays: input.defaultQuoteValidityDays,
    footerText,
    updatedAt: now.toISOString(),
    updatedBy: fullName(actor),
  };
  return { ok: true, data: { identity: readSchoolIdentity(tenantSlug, now) } };
}

/** Kind read from the first bytes, whatever the declared type says. */
export function sniffImageType(bytes: Uint8Array): (typeof IMAGE_TYPES)[number] | null {
  const starts = (...b: number[]) => b.every((byte, i) => bytes[i] === byte);
  if (starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return "image/png";
  if (starts(0xff, 0xd8, 0xff)) return "image/jpeg";
  if (starts(0x52, 0x49, 0x46, 0x46) && String.fromCharCode(...bytes.subarray(8, 12)) === "WEBP") return "image/webp";
  return null;
}

function checkImage(bytes: Uint8Array, maxBytes: number, maxLabel: string): { contentType: string } | { error: string } {
  if (bytes.length === 0) return { error: "Ce fichier est vide. Choisissez-en un autre." };
  if (bytes.length > maxBytes) return { error: `Cette image est trop lourde : ${maxLabel} au plus.` };
  const contentType = sniffImageType(bytes);
  if (!contentType) return { error: "Ce fichier n'est pas une image PNG, JPG ou WebP." };
  return { contentType };
}

/** Replaces the logo, or removes it with `bytes: null`. Codes: "fichier" (type, size). */
export function writeSchoolLogo(tenantSlug: string, actor: User, bytes: Uint8Array | null, now: Date): ActionResult<{ identity: SchoolIdentity }> {
  void actor;
  const s = stateOf(tenantSlug, now);
  if (bytes === null) {
    s.logo = null;
    return { ok: true, data: { identity: readSchoolIdentity(tenantSlug, now) } };
  }
  const checked = checkImage(bytes, LOGO_MAX_BYTES, "500 Ko");
  if ("error" in checked) return { ok: false, code: "fichier", error: checked.error };
  s.logo = { bytes, contentType: checked.contentType, version: (s.logo?.version ?? 0) + 1 };
  s.identity.updatedAt = now.toISOString();
  s.identity.updatedBy = fullName(actor);
  return { ok: true, data: { identity: readSchoolIdentity(tenantSlug, now) } };
}

/** Adds a label printed at the bottom of the documents (8 at most), with an optional image. */
export function writeAddCertification(
  tenantSlug: string,
  actor: User,
  input: { label: string; image: Uint8Array | null },
  now: Date,
): ActionResult<{ certification: SchoolCertification }> {
  const s = stateOf(tenantSlug, now);
  if (s.certifications.length >= MAX_CERTIFICATIONS) {
    return { ok: false, code: "limite", error: `${MAX_CERTIFICATIONS} labels au plus : retirez-en un avant d'en ajouter un autre.` };
  }
  const label = cleanText(input.label, 80);
  if (!label || label.length < 2) {
    return { ok: false, code: "invalide", error: "Vérifiez le libellé.", fieldErrors: { label: "Saisissez le libellé (2 à 80 caractères)." } };
  }
  let image: StoredImage | null = null;
  if (input.image) {
    const checked = checkImage(input.image, LABEL_IMAGE_MAX_BYTES, "300 Ko");
    if ("error" in checked) return { ok: false, code: "invalide", error: checked.error, fieldErrors: { image: checked.error } };
    image = { bytes: input.image, contentType: checked.contentType, version: 1 };
  }
  const record = { id: `label-${++s.seq}`, label, image };
  s.certifications.push(record);
  s.identity.updatedAt = now.toISOString();
  s.identity.updatedBy = fullName(actor);
  return { ok: true, data: { certification: publicCertification(record) } };
}

export function writeRemoveCertification(tenantSlug: string, actor: User, id: string, now: Date): ActionResult {
  const s = stateOf(tenantSlug, now);
  const index = s.certifications.findIndex((c) => c.id === id);
  if (index === -1) return { ok: false, code: "introuvable", error: "Ce label a déjà été retiré." };
  s.certifications.splice(index, 1);
  s.identity.updatedAt = now.toISOString();
  s.identity.updatedBy = fullName(actor);
  return { ok: true };
}

/**
 * Creates (no id) or updates a formula. Name unique (2–80 characters), 1–30 lines; the package
 * must be one of the school's. Documents already issued keep their own copy of the lines.
 */
export function writeFormula(
  tenantSlug: string,
  actor: User,
  input: CatalogueFormulaInput,
  now: Date,
): ActionResult<{ formula: CatalogueFormula }> {
  const s = stateOf(tenantSlug, now);
  const existing = input.id ? s.formulas.find((f) => f.id === input.id) : undefined;
  if (input.id && !existing) return { ok: false, code: "introuvable", error: "Cette formule a été supprimée entre-temps." };
  if (!existing && s.formulas.length >= MAX_FORMULAS) {
    return { ok: false, code: "limite", error: `${MAX_FORMULAS} formules au plus : supprimez-en une avant d'en créer une autre.` };
  }

  const { lines, fieldErrors } = validateLines(input.lines);
  const name = cleanText(input.name, 80);
  if (!name || name.length < 2) fieldErrors.name = "Saisissez le nom de la formule (2 à 80 caractères).";
  else if (s.formulas.some((f) => f.id !== existing?.id && f.name.toLowerCase() === name.toLowerCase())) {
    fieldErrors.name = "Une autre formule porte déjà ce nom.";
  }
  const t = tenantState(tenantSlug, now);
  if (input.packageId !== null && !t.settings.pricing.packages.some((p) => p.id === input.packageId)) {
    fieldErrors.packageId = "Ce forfait n'existe plus.";
  }
  if (Object.keys(fieldErrors).length > 0) {
    return { ok: false, code: "invalide", error: "Vérifiez les champs signalés.", fieldErrors };
  }

  const record = existing ?? { id: `f-${++s.seq}`, name: name!, packageId: input.packageId, lines };
  record.name = name!;
  record.packageId = input.packageId;
  record.lines = lines;
  if (!existing) s.formulas.push(record);
  logAudit(t, fullName(actor), "tarifs", existing ? `Formule « ${record.name} » modifiée` : `Formule « ${record.name} » créée`, now);
  return { ok: true, data: { formula: { id: record.id, name: record.name, packageId: record.packageId, ...computeLines(record.lines) } } };
}

export function writeDeleteFormula(tenantSlug: string, actor: User, id: string, now: Date): ActionResult {
  const s = stateOf(tenantSlug, now);
  const index = s.formulas.findIndex((f) => f.id === id);
  if (index === -1) return { ok: false, code: "introuvable", error: "Cette formule a déjà été supprimée." };
  const [removed] = s.formulas.splice(index, 1);
  logAudit(tenantState(tenantSlug, now), fullName(actor), "tarifs", `Formule « ${removed.name} » supprimée`, now);
  return { ok: true };
}
