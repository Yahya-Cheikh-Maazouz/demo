// Training contract (contrat d'enseignement de la conduite): labels and rules shared by the mock of
// the API and the screens (live preview of the schedule and of the totals). Pure: safe on the
// client and the server. The API computes the real values (src/lib/mock/contracts.ts); the screens
// only use this file to label them or to preview what the API will compute, with the same rules.

import { computeLines } from "@/lib/billing-amounts";
import { addDays } from "@/lib/paris-time";
import type {
  ContractConclusionMode,
  ContractFollowUp,
  ContractInstalment,
  ContractLine,
  ContractLineInput,
  ContractPaymentMethod,
  ContractRubricId,
  ContractSignerRole,
  ContractSplit,
  ContractStatus,
  ContractStepId,
  EvaluationSupport,
  GuardianQuality,
  ContractDiscountKind,
  LineUnit,
  NephStatus,
  PaymentControlMode,
  StudentContractSummary,
  StudentProfile,
  TrainingGearbox,
  TrainingProfile,
  UnitPriceKind,
  BillingTotals,
} from "@/lib/types";

// ---------------------------------------------------------------------------
// Labels (never the colour alone: pair them with an icon in the UI)

export const CONTRACT_STATUS_LABELS: Record<ContractStatus, string> = {
  brouillon: "Brouillon",
  a_signer: "À signer",
  signe_verrouille: "Signé et verrouillé",
  annule: "Annulé",
};

/** Chip of the student list and file. */
export const STUDENT_CONTRACT_STATE_LABELS: Record<StudentContractSummary["state"], string> = {
  a_creer: "Contrat à créer",
  brouillon: "Contrat en brouillon",
  a_signer: "Contrat à signer",
  signe_verrouille: "Contrat signé",
};

/** Header button of the student file, by state (C2). */
export const STUDENT_CONTRACT_ACTION_LABELS: Record<StudentContractSummary["state"], string> = {
  a_creer: "Créer le contrat",
  brouillon: "Reprendre le contrat",
  a_signer: "Faire signer le contrat",
  signe_verrouille: "Voir le contrat",
};

/** The screens of the wizard, in order. The first two share the number 1: one tab, two forms saved apart. */
export const CONTRACT_STEPS: ReadonlyArray<{ id: ContractStepId; number: number; label: string }> = [
  { id: "eleve", number: 1, label: "Dossier & Éval." },
  { id: "evaluation", number: 1, label: "Dossier & Éval." },
  { id: "formule", number: 2, label: "Formule & Tarifs" },
  { id: "paiement", number: 3, label: "Échéancier" },
  { id: "controle", number: 4, label: "Conformité" },
  { id: "validation", number: 5, label: "Validation" },
  { id: "signatures", number: 6, label: "Signature & SHA" },
];

/** A remote signature link is valid this many days after it was created. */
export const REMOTE_SIGNATURE_DAYS = 7;

export const CONTRACT_RUBRICS: ReadonlyArray<{ id: ContractRubricId; label: string; step: ContractStepId }> = [
  { id: "eleve", label: "Élève", step: "eleve" },
  { id: "representant_legal", label: "Représentant légal", step: "eleve" },
  { id: "evaluation", label: "Évaluation préalable", step: "evaluation" },
  { id: "formule", label: "Formule et tarifs", step: "formule" },
  { id: "echeancier", label: "Échéancier", step: "paiement" },
  { id: "auto_ecole", label: "Auto-école", step: "controle" },
  { id: "controle", label: "Conclusion et rétractation", step: "controle" },
];

export const NEPH_STATUS_LABELS: Record<NephStatus, string> = {
  attribue: "Attribué",
  demande_en_cours: "Demande en cours auprès de l'ANTS",
  a_demander: "À demander",
};

export const GUARDIAN_QUALITY_LABELS: Record<GuardianQuality, string> = {
  pere: "Père",
  mere: "Mère",
  tuteur: "Tuteur légal",
};

export const GUARDIAN_QUALITIES: GuardianQuality[] = ["pere", "mere", "tuteur"];

export const LINE_UNITS: LineUnit[] = ["forfait", "heure", "pack", "prestation"];

const UNIT_WORDS: Record<LineUnit, [singular: string, plural: string]> = {
  forfait: ["forfait", "forfaits"],
  heure: ["heure", "heures"],
  pack: ["pack", "packs"],
  prestation: ["prestation", "prestations"],
  remise: ["remise", "remises"],
};

export const LINE_UNIT_LABELS: Record<LineUnit, string> = { forfait: "Forfait", heure: "Heure", pack: "Pack", prestation: "Prestation", remise: "Remise" };

const quantityFormat = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 });

/** « 1 forfait », « 30 heures », « 1,5 heure » (plural from 2, as in French). */
export function quantityLabel(quantity: number, unit: LineUnit): string {
  const [singular, plural] = UNIT_WORDS[unit];
  return `${quantityFormat.format(quantity)} ${quantity >= 2 ? plural : singular}`;
}

export const CONTRACT_SPLITS: ContractSplit[] = [1, 2, 3, 4];

export const SPLIT_LABELS: Record<ContractSplit, string> = {
  1: "Comptant (1×)",
  2: "2× sans frais",
  3: "3× sans frais",
  4: "4× sans frais",
};

export const CONTRACT_PAYMENT_METHODS: ContractPaymentMethod[] = ["carte", "virement", "cheque", "especes"];

export const CONTRACT_PAYMENT_METHOD_LABELS: Record<ContractPaymentMethod, string> = {
  carte: "Carte bancaire (Stripe Connect)",
  virement: "Virement",
  cheque: "Chèque",
  especes: "Espèces",
};

export const FOLLOW_UPS: ContractFollowUp[] = ["lien_relances", "prelevement_auto", "manuel"];

export const FOLLOW_UP_LABELS: Record<ContractFollowUp, string> = {
  lien_relances: "Lien de paiement et relances",
  prelevement_auto: "Prélèvement automatique de la carte enregistrée (Stripe Connect)",
  manuel: "Encaissement manuel",
};

export const CONCLUSION_MODES: ContractConclusionMode[] = ["locaux", "distance", "hors_etablissement"];

export const CONCLUSION_MODE_LABELS: Record<ContractConclusionMode, string> = {
  locaux: "En établissement",
  distance: "À distance",
  hors_etablissement: "Hors établissement",
};

/** The question asked at steps 4 and 5; what to do while it has no answer. */
export const CONCLUSION_QUESTION = "Où le contrat est-il conclu ?";
export const CONCLUSION_REQUIRED = "Choisissez le mode de conclusion pour continuer.";

export const EVALUATION_SUPPORTS: EvaluationSupport[] = ["voiture", "simulateur", "ordinateur", "tablette"];

export const EVALUATION_SUPPORT_LABELS: Record<EvaluationSupport, string> = {
  voiture: "Voiture",
  simulateur: "Simulateur",
  ordinateur: "Ordinateur",
  tablette: "Tablette",
};

/** The 14-day withdrawal (art. L. 221-18 du Code de la consommation) applies away from the school's premises only. */
export function withdrawalApplies(mode: ContractConclusionMode | null): boolean {
  return mode === "distance" || mode === "hors_etablissement";
}

export const SIGNER_HEADINGS: Record<ContractSignerRole, string> = {
  etablissement: "Cachet et signature de l'établissement",
  eleve: "Signature de l'élève",
  representant_legal: "Signature du représentant légal",
};

export const UNIT_PRICE_KINDS: UnitPriceKind[] = ["heure_conduite", "heure_evaluation", "accompagnement_examen"];

export const UNIT_PRICE_LABELS: Record<UnitPriceKind, string> = {
  heure_conduite: "Heure de conduite supplémentaire (1 h)",
  heure_evaluation: "Heure d'évaluation hors forfait",
  accompagnement_examen: "Accompagnement à l'examen (présentation supplémentaire)",
};

export const PAYMENT_CONTROL_LABELS: Record<PaymentControlMode, string> = {
  controle_paiements: "Contrôle selon les paiements",
  sans_blocage: "Réservations sans blocage",
};

/** The mention every signer gives. */
export const SIGNATURE_MENTION = "Lu et approuvé";

/** The acknowledgement ticked before signing (case « Lu et approuvé »). */
export const SIGNATURE_ACKNOWLEDGEMENT = "Lu et approuvé — je confirme avoir lu le contrat et en accepter les conditions.";

/** The mock SMS code of the remote signature (the real one is sent by the backend, C16). */
export const MOCK_SIGNATURE_CODE = "123456";

// ---------------------------------------------------------------------------
// Parties

/** « M. » / « Mme » from the gender of the file; nothing for « Autre ». */
export function civilityOf(gender: StudentProfile["gender"]): "M." | "Mme" | null {
  if (gender === "Homme") return "M.";
  if (gender === "Femme") return "Mme";
  return null;
}

/** « Mère, représentante légale », « Père, représentant légal », « Tuteur légal ». */
export function guardianTitle(quality: GuardianQuality | null): string {
  if (quality === "mere") return "Mère, représentante légale";
  if (quality === "pere") return "Père, représentant légal";
  if (quality === "tuteur") return "Tuteur légal";
  return "Représentant légal";
}

// ---------------------------------------------------------------------------
// Training (Article 2)

/** « Volume minimal réglementaire »: 20 h in a manual car (15 h on open roads), 13 h in an automatic one. */
export function legalMinimumOf(gearbox: TrainingGearbox): { hours: number; openRoadHours: number | null } {
  return gearbox === "automatique" ? { hours: 13, openRoadHours: null } : { hours: 20, openRoadHours: 15 };
}

/** « Filière traditionnelle (formation B) », « Filière Apprentissage anticipé de la conduite (AAC — conduite accompagnée) »… */
export function trackTitle(profile: TrainingProfile): string {
  if (profile === "AAC") return "Filière Apprentissage anticipé de la conduite (AAC — conduite accompagnée)";
  if (profile === "CS") return "Filière Conduite supervisée (CS)";
  return "Filière traditionnelle (formation B)";
}

/** Short label of a track, for the compatibility reasons. */
export const TRACK_LABELS: Record<TrainingProfile, string> = {
  B: "formation B traditionnelle",
  AAC: "conduite accompagnée (AAC)",
  CS: "conduite supervisée (CS)",
};

/** « Catégorie B — boîte de vitesses manuelle ». */
export function categoryLabel(gearbox: TrainingGearbox): string {
  return gearbox === "automatique" ? "Catégorie B — boîte de vitesses automatique (mention 78)" : "Catégorie B — boîte de vitesses manuelle";
}

/**
 * Conditions of the attestation de fin de formation initiale (AFFI), for the AAC and CS tracks
 * (null for the traditional one): arrêté du 29 juillet 2013.
 */
export function affiConditions(profile: TrainingProfile, gearbox: TrainingGearbox): string[] | null {
  if (profile === "B") return null;
  const minimum = legalMinimumOf(gearbox).hours;
  const conditions = [
    `Au moins ${minimum} h de conduite en formation initiale`,
    "Épreuve théorique générale (code) réussie",
    "Compétences C1 à C4 du REMC validées",
    "Rendez-vous préalable de 2 h avec l'accompagnateur",
  ];
  if (profile === "AAC") conditions.push("Deux rendez-vous pédagogiques obligatoires (à 1 000 km puis à 3 000 km)");
  return conditions;
}

/** Last day of validity: start + months − 1 day ("2026-12-01" + 12 → "2027-11-30"). */
export function contractEndDate(startDate: string, months: number): string {
  const [year, month, day] = startDate.split("-").map(Number);
  const target = new Date(Date.UTC(year, month - 1 + months, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  const end = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth(), Math.min(day, lastDay)));
  return addDays(end.toISOString().slice(0, 10), -1);
}

/** « Conditions de facturation » prefilled from the booking rules (Article 5.1). */
export function cancellationText(noticeHours: number): string {
  return (
    `Toute leçon annulée ou reportée moins de ${noticeHours} heures avant l'horaire prévu est facturée et décomptée du forfait, ` +
    "sauf cas de force majeure ou motif médical légitime dûment justifié sous 72 heures. " +
    `Toute leçon annulée au moins ${noticeHours} heures à l'avance est intégralement recréditée, sans frais. ` +
    "Une absence non justifiée est facturée et décomptée du forfait."
  );
}

// ---------------------------------------------------------------------------
// Lines and amounts (Article 3)

/** Lines with their amounts (billing-amounts.ts) and their code « Article 3.1 »… */
export function contractLines(inputs: ContractLineInput[]): { lines: ContractLine[]; totals: BillingTotals } {
  const { lines, totals } = computeLines(inputs);
  return {
    lines: lines.map((line, i) => ({ ...line, unit: inputs[i].unit, driving: inputs[i].driving, code: `Article 3.${i + 1}` })),
    totals,
  };
}

/** Sum of the quantities of the lines marked « Conduite ». */
export function drivingHoursOf(lines: ReadonlyArray<{ quantity: number; driving: boolean }>): number {
  return Math.round(lines.filter((l) => l.driving).reduce((sum, l) => sum + l.quantity, 0) * 100) / 100;
}

/** HT of a price typed TTC: TTC ÷ (1 + rate), rounded to the cent. */
export function priceHtOf(priceTtc: number, vatRate: number): number {
  return Math.round((priceTtc * 10_000) / (10_000 + vatRate));
}

/** « Remise parrainage », in cents, VAT included. */
const REFERRAL_DISCOUNT_TTC = 8000;

/**
 * The manager's discount as a line of Article 3: the file fee of the contract given back, or the
 * referral amount at the VAT rate of the lessons. Null when these lines charge no file fee.
 */
export function discountLine(kind: ContractDiscountKind, lines: ContractLineInput[]): ContractLineInput | null {
  const base = { quantity: 1, unit: "remise", driving: false } as const;
  if (kind === "parrainage") {
    const vatRate = (lines.find((l) => l.driving) ?? lines[0])?.vatRate ?? 2000;
    return { ...base, label: "Remise gérant · parrainage", unitPriceHt: -priceHtOf(REFERRAL_DISCOUNT_TTC, vatRate), vatRate };
  }
  const fee = lines.find((l) => /dossier/i.test(l.label) && l.unitPriceHt > 0);
  return fee ? { ...base, label: "Remise gérant · frais de dossier offerts", unitPriceHt: -Math.round(fee.quantity * fee.unitPriceHt), vatRate: fee.vatRate } : null;
}

// ---------------------------------------------------------------------------
// Payment schedule (Article 4)

/** Days after the signature of each instalment: at the signature, J+30, J+60, J+90. */
export const INSTALMENT_OFFSETS = [0, 30, 60, 90] as const;

/** « À la signature », « J+30 »… */
export function offsetLabel(offsetDays: number | null): string | null {
  if (offsetDays === null) return null;
  return offsetDays === 0 ? "À la signature" : `J+${offsetDays}`;
}

/**
 * Splits a total in cents: each instalment but the last is the total ÷ n rounded to the cent, the
 * last one takes the rest (1 490 € in 3× → 496,67 / 496,67 / 496,66).
 */
export function splitAmounts(totalCents: number, split: number): number[] {
  if (split < 1 || totalCents <= 0) return [];
  const share = Math.round(totalCents / split);
  return Array.from({ length: split }, (_, i) => (i < split - 1 ? share : totalCents - share * (split - 1)));
}

/**
 * Hours financed by each amount: hours × amount ÷ total (heures financées = H × M ÷ P), to the
 * hundredth, the rest on the last one so the instalments add up to the hours exactly.
 */
export function splitHours(totalHours: number, amounts: number[], totalCents: number): number[] {
  if (amounts.length === 0) return [];
  if (totalCents <= 0) return amounts.map(() => 0);
  const shares = amounts.map((amount) => Math.round(((totalHours * amount) / totalCents) * 100) / 100);
  const others = shares.slice(0, -1).reduce((sum, h) => sum + h, 0);
  shares[shares.length - 1] = Math.round((totalHours - others) * 100) / 100;
  return shares;
}

/**
 * « Recalculer »: the schedule of `split` instalments from `baseDay` (the signature, today until
 * then), dates at J+0, J+30, J+60, J+90, amounts in cents with the rest on the last one.
 */
export function buildSchedule(totalCents: number, totalHours: number, split: ContractSplit, baseDay: string): ContractInstalment[] {
  const amounts = splitAmounts(totalCents, split);
  const hours = splitHours(totalHours, amounts, totalCents);
  return amounts.map((amount, i) => ({
    index: i + 1,
    dueDate: addDays(baseDay, INSTALMENT_OFFSETS[i]),
    offsetDays: INSTALMENT_OFFSETS[i],
    amount,
    hours: hours[i],
    status: null,
    paidAt: null,
    paidMethod: null,
    invoiceNumber: null,
  }));
}

// ---------------------------------------------------------------------------
// Seal (Article 6): the text the API hashes with SHA-256 (contract for the backend)

/** JSON with the keys of every object sorted, so the same content always gives the same text. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value ?? null);
  if (Array.isArray(value)) return `[${value.map((v) => canonicalJson(v === undefined ? null : v)).join(",")}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(",")}}`;
}
