// Mock of the backend for the school's legal identity (entered once, printed on every quote,
// invoice and contract), its logo and labels, and the formula catalogue used by "Ajouter une
// formule". Re-exported by settings.ts; rights are checked by src/lib/api/gestion.ts.
//
// Images (logo, labels) are kept in memory and served by /ecole/logo and /ecole/labels/<id>: the
// real API stores them in object storage. Only PNG, JPEG and WebP are accepted, recognised from
// their first bytes (never SVG: it can carry scripts).

import { computeLines, QUOTE_VALIDITY_ERROR, QUOTE_VALIDITY_MIN_DAYS, VAT_RATES } from "@/lib/billing-amounts";
import { LINE_UNITS, UNIT_PRICE_KINDS, UNIT_PRICE_LABELS, drivingHoursOf, legalMinimumOf, priceHtOf } from "@/lib/contract-rules";
import { formatCurrency } from "@/lib/format";
import type {
  ActionResult,
  BillingLineInput,
  CatalogueFormula,
  CatalogueFormulaInput,
  CatalogueLineInput,
  ContractDefaults,
  ContractDefaultsInput,
  LineUnit,
  SchoolCertification,
  SchoolCompliance,
  SchoolComplianceInput,
  SchoolIdentity,
  SchoolIdentityInput,
  SchoolQuality,
  TrainingGearbox,
  TrainingProfile,
  UnitPriceKind,
  User,
} from "@/lib/types";
import * as platform from "./platform";
import { findTenantBySlug, fullName, logAudit, tenantState } from "./store";
import { cleanText, normalizeDate, normalizeEmail, normalizePhone, normalizePostalCode } from "./validators";

type StoredImage = { bytes: Uint8Array; contentType: string; version: number };

type IdentityRecord = Omit<SchoolIdentity, "logoUrl" | "certifications" | "complete">;

/** A line of a formula as stored: unit and « Conduite » flag (structured since 30 Nov 2026). */
type FormulaLine = BillingLineInput & { unit: LineUnit; driving: boolean };

type FormulaRecord = {
  id: string;
  name: string;
  code: string;
  description: string;
  tracks: TrainingProfile[];
  gearbox: TrainingGearbox | null;
  active: boolean;
  packageId: string | null;
  lines: FormulaLine[];
};

type ComplianceRecord = SchoolComplianceInput & { updatedAt: string | null; updatedBy: string | null };

type ContractDefaultsRecord = {
  /** Cents TTC per kind. */
  unitPrices: Record<UnitPriceKind, number>;
  durationMonths: number;
  updatedAt: string | null;
  updatedBy: string | null;
};

type IdentityState = {
  identity: IdentityRecord;
  logo: StoredImage | null;
  certifications: Array<{ id: string; label: string; image: StoredImage | null }>;
  formulas: FormulaRecord[];
  /** Réglages « Conformité »: what the training contract needs besides the identity (C8 / C12). */
  compliance: ComplianceRecord;
  /** Réglages « Tarifs hors forfait et contrat » (C6 / C12). */
  contractDefaults: ContractDefaultsRecord;
  seq: number;
};

// A new key for the structured catalogue and the compliance (30 Nov 2026): states of the previous
// shape (still in memory after a hot reload) are ignored instead of being read with the wrong shape.
const g = globalThis as unknown as { __aeSchoolIdentityV2?: Map<string, IdentityState> };
const states = (g.__aeSchoolIdentityV2 ??= new Map());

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
  code: { label: "Code en ligne", quantity: 1, unitPriceHt: 2500, vatRate: 2000, unit: "forfait", driving: false },
  dossier: { label: "Dossier administratif", quantity: 1, unitPriceHt: 4167, vatRate: 2000, unit: "forfait", driving: false },
  evaluation: { label: "Évaluation de départ", quantity: 1, unitPriceHt: 3333, vatRate: 2000, unit: "prestation", driving: false },
} satisfies Record<string, FormulaLine>;

/** Driving lessons (« Conduite ») and the AAC / CS appointments, at the prices of the 20 h formulas. */
const LESSON_LINES = {
  manuelle: (hours: number): FormulaLine => ({ label: "Leçon de conduite B manuelle", quantity: hours, unitPriceHt: 4500, vatRate: 2000, unit: "heure", driving: true }),
  automatique: (hours: number): FormulaLine => ({ label: "Leçon de conduite B automatique", quantity: hours, unitPriceHt: 5000, vatRate: 2000, unit: "heure", driving: true }),
  rdvPedagogique: { label: "Rendez-vous pédagogique", quantity: 2, unitPriceHt: 2500, vatRate: 2000, unit: "prestation", driving: false },
  rdvPrealable: { label: "Rendez-vous préalable", quantity: 1, unitPriceHt: 2500, vatRate: 2000, unit: "prestation", driving: false },
} satisfies Record<string, FormulaLine | ((hours: number) => FormulaLine)>;

type VolumeKind = "b" | "auto" | "aac" | "aac-auto" | "cs" | "cs-auto";

const VOLUME_TRAITS: Record<VolumeKind, { track: TrainingProfile; gearbox: TrainingGearbox; code: string; describe: (hours: number) => string }> = {
  b: { track: "B", gearbox: "manuelle", code: "B", describe: (h) => `Code, dossier, évaluation et ${h} heures de conduite` },
  auto: { track: "B", gearbox: "automatique", code: "BA", describe: (h) => `Code, dossier, évaluation et ${h} heures de conduite en boîte automatique` },
  aac: { track: "AAC", gearbox: "manuelle", code: "AAC", describe: (h) => `Formation AAC : ${h} heures de conduite, rendez-vous préalable et deux rendez-vous pédagogiques` },
  "aac-auto": { track: "AAC", gearbox: "automatique", code: "AACBA", describe: (h) => `Formation AAC en boîte automatique : ${h} heures, rendez-vous préalable et pédagogiques` },
  cs: { track: "CS", gearbox: "manuelle", code: "CS", describe: (h) => `Conduite supervisée : ${h} heures de conduite et rendez-vous préalable` },
  "cs-auto": { track: "CS", gearbox: "automatique", code: "CSBA", describe: (h) => `Conduite supervisée en boîte automatique : ${h} heures et rendez-vous préalable` },
};

/** A training formula of the seed: code, description, track and gearbox from its kind. */
function volumeFormula(kind: VolumeKind, hours: number, id: string, name: string, lines: FormulaLine[], packageId: string | null = null): FormulaRecord {
  const traits = VOLUME_TRAITS[kind];
  return {
    id,
    name,
    code: `${traits.code}${hours}`,
    description: traits.describe(hours),
    tracks: [traits.track],
    gearbox: traits.gearbox,
    active: true,
    packageId,
    lines,
  };
}

/**
 * Formulas by volume, one per package the starting evaluation can preselect (B manual 22–40 h,
 * B automatic 18–25 h, AAC and CS 30–40 h in manual, 20–25 h in automatic): « Préparer le devis »
 * picks the one matching the licence, the training, the gearbox and the hours. Price: the fixed
 * lines + hours × the lesson price. AAC adds the 2 rendez-vous pédagogiques and the rendez-vous
 * préalable; CS only the rendez-vous préalable.
 */
function volumeFormulas(kind: VolumeKind, hoursList: number[]): FormulaRecord[] {
  return hoursList.map((hours) => {
    const common = [COMMON_LINES.code, COMMON_LINES.dossier, COMMON_LINES.evaluation];
    switch (kind) {
      case "b":
        return volumeFormula(kind, hours, `f-b${hours}`, `Formule B manuelle ${hours} h`, [...common, LESSON_LINES.manuelle(hours)]);
      case "auto":
        return volumeFormula(kind, hours, `f-auto${hours}`, `Formule B automatique ${hours} h`, [...common, LESSON_LINES.automatique(hours)]);
      case "aac":
        return volumeFormula(kind, hours, `f-aac${hours}`, `Formule B AAC manuelle ${hours} h`, [
          ...common,
          LESSON_LINES.manuelle(hours),
          LESSON_LINES.rdvPedagogique,
          LESSON_LINES.rdvPrealable,
        ]);
      case "aac-auto":
        return volumeFormula(kind, hours, `f-aac-auto${hours}`, `Formule B AAC automatique ${hours} h`, [
          ...common,
          LESSON_LINES.automatique(hours),
          LESSON_LINES.rdvPedagogique,
          LESSON_LINES.rdvPrealable,
        ]);
      case "cs":
        return volumeFormula(kind, hours, `f-cs${hours}`, `Formule B CS manuelle ${hours} h`, [...common, LESSON_LINES.manuelle(hours), LESSON_LINES.rdvPrealable]);
      case "cs-auto":
        return volumeFormula(kind, hours, `f-cs-auto${hours}`, `Formule B CS automatique ${hours} h`, [
          ...common,
          LESSON_LINES.automatique(hours),
          LESSON_LINES.rdvPrealable,
        ]);
    }
  });
}

/** TTC totals of the 20 h / 13 h formulas match the packages of the school (1 200 €, 890 €, 1 290 €): see data.ts. */
function seedFormulas(): FormulaRecord[] {
  const common = [COMMON_LINES.code, COMMON_LINES.dossier, COMMON_LINES.evaluation];
  return [
    volumeFormula("aac", 20, "f-aac", "Formule B AAC manuelle 20 h", [...common, LESSON_LINES.manuelle(20), LESSON_LINES.rdvPedagogique, LESSON_LINES.rdvPrealable], "pkg-aac"),
    ...volumeFormulas("aac", [30, 35, 40]),
    ...volumeFormulas("aac-auto", [20, 22, 25]),
    ...volumeFormulas("cs", [30, 35, 40]),
    ...volumeFormulas("cs-auto", [20, 22, 25]),
    volumeFormula("b", 20, "f-b20", "Formule B manuelle 20 h", [...common, LESSON_LINES.manuelle(20)], "pkg-b20"),
    ...volumeFormulas("b", [22, 25, 30, 35, 40]),
    {
      ...volumeFormula("b", 25, "f-b25-examen", "Formule B traditionnelle 25 h", [...common, LESSON_LINES.manuelle(25), EXAM_LINE]),
      code: "B25E",
      description: "Code, dossier, évaluation, 25 heures de conduite et accompagnement à l'examen",
    },
    {
      ...volumeFormula("auto", 13, "f-auto13", "Formule B automatique 13 h", [
        ...common,
        LESSON_LINES.automatique(12),
        // An examen blanc is a driving hour (it counts in the balance like a lesson).
        { label: "Examen blanc", quantity: 1, unitPriceHt: 4167, vatRate: 2000, unit: "heure", driving: true },
      ], "pkg-auto13"),
      description: "Code, dossier, évaluation, 12 heures de conduite et un examen blanc (minimum légal en boîte automatique)",
    },
    ...volumeFormulas("auto", [18, 20, 22, 25]),
    {
      id: "f-heure",
      name: "Heure de conduite supplémentaire",
      code: "H1",
      description: "Leçon de conduite individuelle d'une heure, hors forfait",
      tracks: [],
      gearbox: null,
      active: true,
      packageId: null,
      lines: [{ label: "Leçon de conduite (1 h)", quantity: 1, unitPriceHt: 5000, vatRate: 2000, unit: "heure", driving: true }],
    },
    {
      id: "f-inscription",
      name: "Frais d'inscription",
      code: "INS",
      description: "Constitution du dossier ANTS et gestion administrative",
      tracks: [],
      gearbox: null,
      active: true,
      packageId: null,
      lines: [COMMON_LINES.dossier],
    },
    extraFormula("f-cs10", "Conduite supervisée 10 h", "CS10", "10 heures de conduite avant la phase supervisée, hors formation initiale", LESSON_LINES.manuelle(10)),
    extraFormula("f-passerelle7", "Passerelle B78 vers manuelle 7 h", "P78", "7 heures en boîte manuelle pour lever la mention 78", LESSON_LINES.manuelle(7)),
    extraFormula("f-avenant5", "Avenant 5 h de conduite", "AV5", "5 heures de conduite en plus du contrat en cours", LESSON_LINES.manuelle(5)),
  ];
}

const EXAM_LINE: FormulaLine = { label: "Accompagnement à l'examen", quantity: 1, unitPriceHt: 4500, vatRate: 2000, unit: "prestation", driving: false };

/** Lessons sold outside a training: no track, so never the formula of a contract nor held to the legal minimum. */
const extraFormula = (id: string, name: string, code: string, description: string, line: FormulaLine): FormulaRecord => ({
  id, name, code, description, tracks: [], gearbox: null, active: true, packageId: null, lines: [line],
});

/**
 * Compliance of the demo schools (fictional organisations, numbers and addresses). Conduite Plus
 * misses its RC insurance policy number: its contracts show the « Auto-école » rubric to complete.
 */
const COMPLIANCE_FIXTURES: Record<string, SchoolComplianceInput> = {
  dupont: {
    representativeName: "Claire Dupont",
    representativeRole: "Gérante et directrice pédagogique",
    approvalValidUntil: "2030-06-30",
    insuranceCompany: "Mutuelle Conduite et Formation",
    insurancePolicyNumber: "RC-2026-118430",
    guaranteeOrganisation: "Caisse de garantie des écoles de conduite",
    guaranteeContractNumber: "GF-75-2026-0412",
    mediatorName: "Médiation Consommation Formation",
    mediatorAddress: "18 rue de la Paix, 75002 Paris",
    mediatorWebsite: "https://www.mediation-conso-formation.fr",
  },
  "conduite-plus": {
    representativeName: "Marc Rivière",
    representativeRole: "Gérant",
    approvalValidUntil: "2029-03-31",
    insuranceCompany: "Assurances Rhône Formation",
    insurancePolicyNumber: "",
    guaranteeOrganisation: "Fonds de garantie Rhône Conduite",
    guaranteeContractNumber: "FG-69-2025-0778",
    mediatorName: "Médiation Conso Rhône",
    mediatorAddress: "4 quai Jules Courmont, 69002 Lyon",
    mediatorWebsite: "https://www.mediation-rhone-conso.fr",
  },
};

/** « Tarifs hors forfait » of the demo schools, cents TTC. */
const UNIT_PRICE_FIXTURES: Record<string, Record<UnitPriceKind, number>> = {
  dupont: { heure_conduite: 6000, heure_evaluation: 5000, accompagnement_examen: 7000 },
  "conduite-plus": { heure_conduite: 5800, heure_evaluation: 5500, accompagnement_examen: 6500 },
};

const EMPTY_COMPLIANCE: SchoolComplianceInput = {
  representativeName: "",
  representativeRole: "",
  approvalValidUntil: null,
  insuranceCompany: "",
  insurancePolicyNumber: "",
  guaranteeOrganisation: "",
  guaranteeContractNumber: "",
  mediatorName: "",
  mediatorAddress: "",
  mediatorWebsite: "",
};

/** Default contract duration, in months (C1). */
export const DEFAULT_CONTRACT_MONTHS = 12;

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
  const compliance = Object.hasOwn(COMPLIANCE_FIXTURES, slug) ? COMPLIANCE_FIXTURES[slug] : EMPTY_COMPLIANCE;
  const unitPrices = Object.hasOwn(UNIT_PRICE_FIXTURES, slug) ? UNIT_PRICE_FIXTURES[slug] : null;
  return {
    identity,
    logo: null,
    certifications: (fixture?.labels ?? []).map((label, i) => ({ id: `label-${i + 1}`, label, image: null })),
    formulas: fixture ? seedFormulas() : [],
    compliance: { ...structuredClone(compliance), updatedAt: null, updatedBy: null },
    contractDefaults: {
      // A school created from the back-office: the extra hour at the platform's default hourly rate.
      unitPrices: unitPrices ? { ...unitPrices } : { heure_conduite: 6000, heure_evaluation: 6000, accompagnement_examen: 6000 },
      durationMonths: DEFAULT_CONTRACT_MONTHS,
      updatedAt: null,
      updatedBy: null,
    },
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

function publicFormula(f: FormulaRecord): CatalogueFormula {
  const { lines, totals } = computeLines(f.lines);
  return {
    id: f.id,
    name: f.name,
    code: f.code,
    description: f.description,
    tracks: [...f.tracks],
    gearbox: f.gearbox,
    active: f.active,
    packageId: f.packageId,
    lines: lines.map((line, i) => ({ ...line, unit: f.lines[i].unit, driving: f.lines[i].driving })),
    totals,
    drivingHours: drivingHoursOf(f.lines),
  };
}

/** Every formula of the catalogue (inactive ones included: callers filter on `active`), in catalogue order. */
export function readFormulaCatalogue(tenantSlug: string, now: Date): CatalogueFormula[] {
  return stateOf(tenantSlug, now).formulas.map(publicFormula);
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
  if (!Number.isInteger(input.defaultQuoteValidityDays) || input.defaultQuoteValidityDays < QUOTE_VALIDITY_MIN_DAYS || input.defaultQuoteValidityDays > 365) {
    fieldErrors.defaultQuoteValidityDays = QUOTE_VALIDITY_ERROR;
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

export function checkImage(bytes: Uint8Array, maxBytes: number, maxLabel: string): { contentType: string } | { error: string } {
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

const DRIVING_LABEL = /^le[cç]on de conduite|^heures? de conduite|^conduite\b/i;

/** Unit and « Conduite » of a line typed without them (catalogue form of 11 Nov): from its label. */
export function inferLine(line: Pick<BillingLineInput, "label">): { unit: LineUnit; driving: boolean } {
  const label = line.label.trim();
  if (DRIVING_LABEL.test(label)) return { unit: "heure", driving: true };
  if (/\bpack\b/i.test(label)) return { unit: "pack", driving: false };
  if (/[ée]valuation|rendez-vous|examen|accompagnement|pr[ée]sentation/i.test(label)) return { unit: "prestation", driving: false };
  return { unit: "forfait", driving: false };
}

/** Track and gearbox of a formula typed without them: from its name and its lines (the old regex of the evaluation's suggestion). */
function inferTraits(name: string, lines: FormulaLine[]): { tracks: TrainingProfile[]; gearbox: TrainingGearbox | null } {
  const text = `${name} ${lines.filter((l) => l.driving).map((l) => l.label).join(" ")}`.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const gearbox: TrainingGearbox | null = /automatique|\bbea\b/.test(text) ? "automatique" : /manuelle|\bbm\b/.test(text) ? "manuelle" : null;
  const named = name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const hasDriving = lines.some((l) => l.driving);
  const tracks: TrainingProfile[] = /\baac\b|accompagn/.test(named) ? ["AAC"] : /\bcs\b|supervis/.test(named) ? ["CS"] : hasDriving && /formule|forfait|permis/.test(named) ? ["B"] : [];
  return { tracks, gearbox };
}

const TRAINING_PROFILES: TrainingProfile[] = ["B", "AAC", "CS"];
const GEARBOXES: TrainingGearbox[] = ["manuelle", "automatique"];
const CODE_PATTERN = /^[A-Z0-9][A-Z0-9-]{0,11}$/;

/** The structured part of a formula input, checked; `existing` gives the values omitted on an update. */
function checkStructure(
  s: IdentityState,
  input: CatalogueFormulaInput,
  name: string,
  lines: FormulaLine[],
  existing: FormulaRecord | undefined,
  fieldErrors: Record<string, string>,
): Pick<FormulaRecord, "code" | "description" | "tracks" | "gearbox" | "active"> {
  const inferred = inferTraits(name, lines);
  const code = input.code === undefined ? (existing?.code ?? "") : input.code.trim().toUpperCase();
  if (code && !CODE_PATTERN.test(code)) fieldErrors.code = "Code de 1 à 12 caractères : lettres, chiffres ou tirets (par exemple B20).";
  else if (code && s.formulas.some((f) => f.id !== existing?.id && f.code === code)) fieldErrors.code = "Une autre formule porte déjà ce code.";
  const description = input.description === undefined ? (existing?.description ?? "") : (cleanText(input.description, 160) ?? "");
  if (input.description !== undefined && input.description.trim().length > 160) fieldErrors.description = "160 caractères au plus.";
  const tracks = input.tracks === undefined ? (existing?.tracks ?? inferred.tracks) : input.tracks;
  if (!Array.isArray(tracks) || tracks.some((t) => !TRAINING_PROFILES.includes(t)) || new Set(tracks).size !== tracks.length) {
    fieldErrors.tracks = "Choisissez les filières : B traditionnelle, AAC ou CS.";
  }
  const gearbox = input.gearbox === undefined ? (existing ? existing.gearbox : inferred.gearbox) : input.gearbox;
  if (gearbox !== null && !GEARBOXES.includes(gearbox)) fieldErrors.gearbox = "Choisissez la boîte : manuelle, automatique ou toutes.";
  const active = input.active === undefined ? (existing?.active ?? true) : input.active === true;
  if (Array.isArray(tracks) && tracks.length > 0 && drivingHoursOf(lines) <= 0) {
    fieldErrors.lines = "Une formule de formation compte au moins une ligne « Conduite » (heures de conduite).";
  } else if (Array.isArray(tracks) && tracks.length > 0 && drivingHoursOf(lines) < legalMinimumOf(gearbox ?? "manuelle").hours) {
    // « Toutes les boîtes »: the formula may be retained in a manual car, so its minimum applies.
    fieldErrors.lines = `${legalMinimumOf("manuelle").hours} h de conduite au moins en boîte manuelle, ${legalMinimumOf("automatique").hours} h en boîte automatique : c'est le minimum légal. Pour vendre moins d'heures, ne cochez aucune filière.`;
  }
  return { code, description, tracks: Array.isArray(tracks) ? [...tracks] : [], gearbox, active };
}

/**
 * Creates (no id) or updates a formula. Name unique (2–80 characters), 1–30 lines; the package
 * must be one of the school's. Each line has a unit (forfait, heure, pack, prestation) and the
 * « Conduite » flag (a driving line counts in hours); omitted, both are deduced from the label.
 * Code (« B20 », unique when given), description, tracks, gearbox and active: omitted on an update,
 * unchanged; omitted on a creation, deduced from the name. A training formula (tracks given) has
 * at least one driving line. Documents and contracts already issued keep their own copy of the lines.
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

  const raw: CatalogueLineInput[] = Array.isArray(input.lines) ? input.lines : [];
  const { lines: checked, fieldErrors } = validateLines(raw);
  const lines: FormulaLine[] = checked.map((line, i) => {
    // Omitted: the unit and flag of the same line in the formula being updated, else from the label.
    const same = existing?.lines.find((l) => l.label.toLowerCase() === line.label.toLowerCase());
    const inferred = same ? { unit: same.unit, driving: same.driving } : inferLine(line);
    const unit = raw[i]?.unit ?? inferred.unit;
    const driving = raw[i]?.driving ?? inferred.driving;
    if (!LINE_UNITS.includes(unit)) fieldErrors[`lines.${i}.unit`] = "Choisissez l'unité : forfait, heure, pack ou prestation.";
    else if (driving === true && unit !== "heure") fieldErrors[`lines.${i}.unit`] = "Une ligne « Conduite » se compte en heures.";
    return { ...line, unit, driving: driving === true };
  });
  const name = cleanText(input.name, 80);
  if (!name || name.length < 2) fieldErrors.name = "Saisissez le nom de la formule (2 à 80 caractères).";
  else if (s.formulas.some((f) => f.id !== existing?.id && f.name.toLowerCase() === name.toLowerCase())) {
    fieldErrors.name = "Une autre formule porte déjà ce nom.";
  }
  const structure = checkStructure(s, input, name ?? "", lines, existing, fieldErrors);
  const t = tenantState(tenantSlug, now);
  if (input.packageId !== null && !t.settings.pricing.packages.some((p) => p.id === input.packageId)) {
    fieldErrors.packageId = "Ce forfait n'existe plus.";
  }
  if (Object.keys(fieldErrors).length > 0) {
    return { ok: false, code: "invalide", error: "Vérifiez les champs signalés.", fieldErrors };
  }

  const record: FormulaRecord = existing ?? { id: `f-${++s.seq}`, name: name!, packageId: input.packageId, lines, ...structure };
  Object.assign(record, { name: name!, packageId: input.packageId, lines, ...structure });
  if (!existing) s.formulas.push(record);
  logAudit(t, fullName(actor), "tarifs", existing ? `Formule « ${record.name} » modifiée` : `Formule « ${record.name} » créée`, now);
  return { ok: true, data: { formula: publicFormula(record) } };
}

/** « Dupliquer »: a copy named « … (copie) » (then « (copie 2) »…), code suffixed « -2 »…, placed after the original. */
export function writeDuplicateFormula(tenantSlug: string, actor: User, id: string, now: Date): ActionResult<{ formula: CatalogueFormula }> {
  const s = stateOf(tenantSlug, now);
  const index = s.formulas.findIndex((f) => f.id === id);
  if (index === -1) return { ok: false, code: "introuvable", error: "Cette formule a été supprimée entre-temps." };
  if (s.formulas.length >= MAX_FORMULAS) {
    return { ok: false, code: "limite", error: `${MAX_FORMULAS} formules au plus : supprimez-en une avant d'en créer une autre.` };
  }
  const source = s.formulas[index];
  const taken = (name: string) => s.formulas.some((f) => f.name.toLowerCase() === name.toLowerCase());
  let n = 1;
  let name = "";
  do {
    const suffix = n === 1 ? " (copie)" : ` (copie ${n})`;
    name = `${source.name.slice(0, 80 - suffix.length)}${suffix}`;
    n++;
  } while (taken(name));
  let code = "";
  if (source.code) {
    for (let k = 2; !code || s.formulas.some((f) => f.code === code); k++) code = `${source.code.slice(0, 12 - String(k).length - 1)}-${k}`;
  }
  const copy: FormulaRecord = { ...structuredClone(source), id: `f-${++s.seq}`, name, code, packageId: null };
  s.formulas.splice(index + 1, 0, copy);
  logAudit(tenantState(tenantSlug, now), fullName(actor), "tarifs", `Formule « ${source.name} » dupliquée en « ${name} »`, now);
  return { ok: true, data: { formula: publicFormula(copy) } };
}

/** « Désactiver » / « Réactiver »: an inactive formula is no longer proposed for new quotes and contracts. */
export function writeFormulaActive(tenantSlug: string, actor: User, id: string, active: boolean, now: Date): ActionResult<{ formula: CatalogueFormula }> {
  const s = stateOf(tenantSlug, now);
  const record = s.formulas.find((f) => f.id === id);
  if (!record) return { ok: false, code: "introuvable", error: "Cette formule a été supprimée entre-temps." };
  if (record.active !== active) {
    record.active = active;
    logAudit(tenantState(tenantSlug, now), fullName(actor), "tarifs", `Formule « ${record.name} » ${active ? "réactivée" : "désactivée"}`, now);
  }
  return { ok: true, data: { formula: publicFormula(record) } };
}

export function writeDeleteFormula(tenantSlug: string, actor: User, id: string, now: Date): ActionResult {
  const s = stateOf(tenantSlug, now);
  const index = s.formulas.findIndex((f) => f.id === id);
  if (index === -1) return { ok: false, code: "introuvable", error: "Cette formule a déjà été supprimée." };
  const [removed] = s.formulas.splice(index, 1);
  logAudit(tenantState(tenantSlug, now), fullName(actor), "tarifs", `Formule « ${removed.name} » supprimée`, now);
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Compliance (« Conformité ») and contract defaults (« Tarifs hors forfait et contrat »)

const COMPLIANCE_REQUIRED: Array<{ key: keyof SchoolComplianceInput; label: string }> = [
  { key: "representativeName", label: "Nom du responsable" },
  { key: "representativeRole", label: "Fonction du responsable" },
  { key: "insuranceCompany", label: "Compagnie d'assurance (responsabilité civile)" },
  { key: "insurancePolicyNumber", label: "Numéro de police d'assurance" },
  { key: "guaranteeOrganisation", label: "Organisme de garantie financière" },
  { key: "guaranteeContractNumber", label: "Numéro du contrat de garantie financière" },
  { key: "mediatorName", label: "Nom du médiateur de la consommation" },
  { key: "mediatorWebsite", label: "Site internet du médiateur" },
];

/** Required items still empty, in French. */
function complianceMissing(c: SchoolComplianceInput): string[] {
  return COMPLIANCE_REQUIRED.filter(({ key }) => !String(c[key] ?? "").trim()).map(({ label }) => label);
}

/** Réglages « Conformité ». Never part of SchoolIdentity.complete (quotes and invoices). */
export function readSchoolCompliance(tenantSlug: string, now: Date): SchoolCompliance {
  const c = stateOf(tenantSlug, now).compliance;
  return { ...structuredClone(c), missing: complianceMissing(c) };
}

const WEBSITE = /^https?:\/\/[^\s/$.?#].[^\s]*$/i;

/**
 * Saves the compliance (empty fields allowed: `missing` lists them, the contracts show them to
 * complete). Code "invalide" with fieldErrors: texts too long, a date that is not one, a website
 * not starting with http(s)://. Logged (category « contrats »).
 */
export function writeSchoolCompliance(
  tenantSlug: string,
  actor: User,
  input: SchoolComplianceInput,
  now: Date,
): ActionResult<{ compliance: SchoolCompliance }> {
  const s = stateOf(tenantSlug, now);
  const fieldErrors: Record<string, string> = {};
  const text = (key: keyof SchoolComplianceInput, max: number): string => {
    const raw = typeof input?.[key] === "string" ? (input[key] as string) : "";
    const value = raw.replace(/\s+/g, " ").trim();
    if (value.length > max) fieldErrors[key] = `${max} caractères au plus.`;
    return value;
  };
  const next: SchoolComplianceInput = {
    representativeName: text("representativeName", 120),
    representativeRole: text("representativeRole", 120),
    approvalValidUntil: null,
    insuranceCompany: text("insuranceCompany", 120),
    insurancePolicyNumber: text("insurancePolicyNumber", 60),
    guaranteeOrganisation: text("guaranteeOrganisation", 120),
    guaranteeContractNumber: text("guaranteeContractNumber", 60),
    mediatorName: text("mediatorName", 120),
    mediatorAddress: text("mediatorAddress", 200),
    mediatorWebsite: text("mediatorWebsite", 200),
  };
  const validity = typeof input?.approvalValidUntil === "string" ? input.approvalValidUntil.trim() : "";
  if (validity) {
    const day = normalizeDate(validity);
    if (!day) fieldErrors.approvalValidUntil = "Date invalide. Saisissez-la au format JJ/MM/AAAA.";
    else next.approvalValidUntil = day;
  }
  if (next.mediatorWebsite && !WEBSITE.test(next.mediatorWebsite)) {
    fieldErrors.mediatorWebsite = "Indiquez l'adresse complète du site, par exemple https://www.mediateur.fr.";
  }
  if (Object.keys(fieldErrors).length > 0) return { ok: false, code: "invalide", error: "Vérifiez les champs signalés.", fieldErrors };

  const before = s.compliance;
  const changed = (Object.keys(next) as Array<keyof SchoolComplianceInput>).filter((k) => (before[k] ?? null) !== (next[k] ?? null));
  s.compliance = { ...next, updatedAt: now.toISOString(), updatedBy: fullName(actor) };
  if (changed.length > 0) {
    const labels = [...new Set(changed.map((k) => COMPLIANCE_GROUPS[k]))];
    logAudit(tenantState(tenantSlug, now), fullName(actor), "contrats", `Mentions des contrats modifiées : ${labels.join(", ")}`, now);
  }
  return { ok: true, data: { compliance: readSchoolCompliance(tenantSlug, now) } };
}

const COMPLIANCE_GROUPS: Record<keyof SchoolComplianceInput, string> = {
  representativeName: "responsable",
  representativeRole: "responsable",
  approvalValidUntil: "agrément",
  insuranceCompany: "assurance RC",
  insurancePolicyNumber: "assurance RC",
  guaranteeOrganisation: "garantie financière",
  guaranteeContractNumber: "garantie financière",
  mediatorName: "médiateur",
  mediatorAddress: "médiateur",
  mediatorWebsite: "médiateur",
};

/** Unit prices outside the package (HT from the school's default VAT rate) and the default duration. */
export function readContractDefaults(tenantSlug: string, now: Date): ContractDefaults {
  const s = stateOf(tenantSlug, now);
  const vatRate = s.identity.defaultVatRate;
  const d = s.contractDefaults;
  return {
    unitPrices: UNIT_PRICE_KINDS.map((kind) => ({
      kind,
      label: UNIT_PRICE_LABELS[kind],
      priceTtc: d.unitPrices[kind],
      priceHt: priceHtOf(d.unitPrices[kind], vatRate),
      vatRate,
    })),
    durationMonths: d.durationMonths,
    updatedAt: d.updatedAt,
    updatedBy: d.updatedBy,
  };
}

/**
 * Saves the unit prices outside the package (cents TTC, 0 to 1 000 €, each kind once) and the
 * default duration (1 to 36 months). New contracts copy them; existing ones keep theirs. Code
 * "invalide" with fieldErrors "unitPrices.<kind>", "durationMonths". One audit entry per change (« tarifs »).
 */
export function writeContractDefaults(
  tenantSlug: string,
  actor: User,
  input: ContractDefaultsInput,
  now: Date,
): ActionResult<{ defaults: ContractDefaults }> {
  const s = stateOf(tenantSlug, now);
  const fieldErrors: Record<string, string> = {};
  const prices = { ...s.contractDefaults.unitPrices };
  for (const item of Array.isArray(input?.unitPrices) ? input.unitPrices : []) {
    if (!UNIT_PRICE_KINDS.includes(item?.kind)) continue;
    if (!Number.isInteger(item.priceTtc) || item.priceTtc < 0 || item.priceTtc > 100_000) {
      fieldErrors[`unitPrices.${item.kind}`] = "Prix TTC entre 0 et 1 000 €, au centime près.";
    } else prices[item.kind] = item.priceTtc;
  }
  const months = input?.durationMonths;
  if (!Number.isInteger(months) || months < 1 || months > 36) fieldErrors.durationMonths = "Durée entre 1 et 36 mois.";
  if (Object.keys(fieldErrors).length > 0) return { ok: false, code: "invalide", error: "Vérifiez les champs signalés.", fieldErrors };

  const t = tenantState(tenantSlug, now);
  const actorName = fullName(actor);
  for (const kind of UNIT_PRICE_KINDS) {
    const before = s.contractDefaults.unitPrices[kind];
    if (before !== prices[kind]) {
      logAudit(t, actorName, "tarifs", `${UNIT_PRICE_LABELS[kind]} : ${formatCurrency(before / 100)} → ${formatCurrency(prices[kind] / 100)}`, now);
    }
  }
  if (s.contractDefaults.durationMonths !== months) {
    logAudit(t, actorName, "tarifs", `Durée par défaut des contrats : ${s.contractDefaults.durationMonths} → ${months} mois`, now);
  }
  s.contractDefaults = { unitPrices: prices, durationMonths: months, updatedAt: now.toISOString(), updatedBy: actorName };
  return { ok: true, data: { defaults: readContractDefaults(tenantSlug, now) } };
}

