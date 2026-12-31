// Rules of a quote (devis), shared by the editor (live preview, checks) and the API, which applies
// them again to what it receives. Pure: safe on the client and the server.

import { centsToInput, computeLines, computeTotals, isValidSiret, parseEuros, parseQuantity, quantityToInput, QUOTE_LICENCE_LABELS, QUOTE_VALIDITY_ERROR, QUOTE_VALIDITY_MIN_DAYS, VAT_RATES } from "@/lib/billing-amounts";
import { buildSchedule, CONTRACT_PAYMENT_METHODS, CONTRACT_SPLITS, discountLine, EVALUATION_SUPPORTS, legalMinimumOf } from "@/lib/contract-rules";
import { ageAt, formatCurrency, formatDate, formatHours, formatTime } from "@/lib/format";
import type {
  BillingDocument,
  QuoteSignature,
  BillingClientChoice,
  BillingFormOptions,
  BillingIssuer,
  QuoteCompany,
  QuoteDetails,
  BillingLine,
  BillingLineInput,
  BillingTotals,
  CatalogueFormula,
  ContractLineInput,
  ContractSplit,
  QuoteDraft,
  QuoteDraftLine,
  QuoteEvaluation,
  QuoteFunding,
  QuoteLineCategory,
  QuotePaymentPlan,
  QuoteSignerRole,
  QuoteTerms,
} from "@/lib/types";

export const QUOTE_CATEGORY_LABELS: Record<QuoteLineCategory, string> = {
  conduite: "Leçons de conduite",
  evaluation: "Évaluation de départ",
  code: "Code en ligne",
  dossier: "Dossier administratif",
  accompagnement: "Accompagnement à l'examen",
  rendez_vous: "Rendez-vous pédagogique",
  examen_blanc: "Examen blanc",
  autre: "Autre prestation",
};

/** Counted in the driving hours, as in the catalogue. The starting evaluation is not a driving hour. */
export const DRIVING_CATEGORIES: readonly QuoteLineCategory[] = ["conduite", "examen_blanc"];

export const QUOTE_FUNDING_LABELS: Record<QuoteFunding, string> = {
  sans_tiers: "Personnel",
  cpf: "CPF",
  permis_1_euro: "Permis à 1 €/jour",
  opco: "OPCO",
  aide_locale: "Aide locale",
  entreprise: "Entreprise",
  autre: "Autre financeur",
};

/** The financers of the student's file that have their own funding here; the others keep their name. */
const FUNDING_OF_FINANCER: Record<string, QuoteFunding> = { Personnel: "sans_tiers", CPF: "cpf", "Permis à 1 € par jour": "permis_1_euro", Employeur: "entreprise" };

/** The funding as every document names it, then who pays when that says more. */
export function fundingNames({ funding, funder }: Pick<QuoteDetails, "funding" | "funder">): string[] {
  if (funding === "autre" && funder) return [funder];
  return [QUOTE_FUNDING_LABELS[funding] ?? funding, funder].filter((name): name is string => Boolean(name));
}

export const NO_COMPANY: QuoteCompany = { siret: "", address: "", contact: "" };

export const QUOTE_SIGNER_LABELS: Record<QuoteSignerRole, string> = {
  eleve: "Client",
  representant_legal: "Représentant légal",
  accompagnateur: "Accompagnateur",
  entreprise: "Représentant de l'entreprise",
};

/** Printed on every quote and contract until the signatures are certified by a real service. */
export const DEMO_DOCUMENT = "Document de démonstration";
export const DEMO_SIGNATURE = "Signature de démonstration : elle n'a pas la valeur d'une signature électronique certifiée.";

/** Signed at a distance: neither the secret link nor the SMS code proves who signed, « démo » says it everywhere. */
export const isDemoSigned = (doc: Pick<BillingDocument, "status" | "signers">) => doc.status === "signe" && doc.signers?.some((s) => s.signature?.method === "lien" || s.signature?.method === "en_ligne") === true;

const HOW: Record<QuoteSignature["method"], string> = {
  agence: "sur papier, à l'agence",
  en_ligne: "en ligne, démonstration sans certification",
  tablette: "sur l'appareil de l'auto-école",
  lien: "par lien personnel, démonstration sans certification",
};

/** When, how and on what somebody signed. */
export const signatureProof = (signature: QuoteSignature): string =>
  [`Signé le ${formatDate(signature.signedAt)} à ${formatTime(signature.signedAt)}`, HOW[signature.method], signature.device].filter(Boolean).join(" · ");

/** What a signer ticks, wherever they sign. */
export const QUOTE_ACKNOWLEDGEMENT = "Lu et approuvé, bon pour accord — j'ai lu le devis en entier et j'accepte les prestations, le prix et l'échéancier.";

const plain = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

const CATEGORY_PATTERNS: ReadonlyArray<[QuoteLineCategory, RegExp]> = [
  ["conduite", /\blecons?\b|\bheures? de conduite\b/],
  ["evaluation", /\bevaluation\b/],
  ["code", /\bcode\b/],
  ["dossier", /\bdossier\b|\binscription\b/],
  ["accompagnement", /\baccompagnement\b|\bpresentation a l'examen\b/],
  ["rendez_vous", /\brendez-vous\b/],
  ["examen_blanc", /\bexamen blanc\b/],
];

/** What a label says; null when it says nothing, or two things: the person chooses. */
export function categoryOf(label: string): QuoteLineCategory | null {
  const text = plain(label);
  const found = CATEGORY_PATTERNS.filter(([, pattern]) => pattern.test(text));
  return found.length === 1 ? found[0][0] : null;
}

/** Hours of the lines counted as driving. */
export function quoteDrivingHours(lines: ReadonlyArray<Pick<BillingLineInput, "quantity" | "category">>): number {
  return Math.round(lines.filter((l) => l.category && DRIVING_CATEGORIES.includes(l.category)).reduce((sum, l) => sum + l.quantity, 0) * 100) / 100;
}

/** « 20 h de leçons + 1 h d'examen blanc »: a mock exam is driven, so it counts, but it is not a lesson. `driving`: a contract line, which has no category. */
export function drivingDetail(lines: ReadonlyArray<{ label: string; quantity: number; category?: QuoteLineCategory; driving?: boolean }>): string {
  const driven = lines.map((l) => ({ quantity: l.quantity, category: l.driving === undefined ? l.category : l.driving ? (categoryOf(l.label) === "examen_blanc" ? ("examen_blanc" as const) : ("conduite" as const)) : undefined }));
  const exam = quoteDrivingHours(driven.filter((l) => l.category === "examen_blanc"));
  const lessons = quoteDrivingHours(driven.filter((l) => l.category === "conduite"));
  return exam > 0 && lessons > 0 ? `${formatHours(lessons)} de leçons + ${formatHours(exam)} d'examen blanc` : formatHours(lessons + exam);
}

/** Same convention as the contract: at the signature, then J+30, J+60, J+90; the last one takes the cents left. */
export function quoteSchedule(totalTtc: number, split: ContractSplit, day: string): QuotePaymentPlan["instalments"] {
  return buildSchedule(totalTtc, 0, split, day).map(({ dueDate, amount }) => ({ dueDate, amount }));
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
export const isDay = (value: string) => DAY.test(value) && !Number.isNaN(Date.parse(`${value}T12:00:00Z`)) && new Date(`${value}T12:00:00Z`).toISOString().startsWith(value);
const splitOf = (value: string): ContractSplit => (CONTRACT_SPLITS as readonly number[]).includes(Number(value)) ? (Number(value) as ContractSplit) : 1;

/** Null without a usable birth date: nobody is supposed an adult. */
export function isMinorDraft(draft: Pick<QuoteDraft, "birthDate">, today: string): boolean | null {
  return isDay(draft.birthDate) && draft.birthDate <= today ? ageAt(draft.birthDate, `${today}T12:00:00Z`) < 18 : null;
}

/** An adult signs alone, a minor with the legal guardian; the companion of an AAC / CS never stands for the guardian. A company that pays signs too. */
export function quoteSignersOf(draft: QuoteDraft, today: string): Array<{ role: QuoteSignerRole; name: string; phone: string | null }> {
  const minor = isMinorDraft(draft, today) === true;
  return [
    { role: "eleve" as const, name: draft.name.trim(), phone: draft.phone.trim() || null },
    ...(minor ? [{ role: "representant_legal" as const, name: draft.guardianName.trim(), phone: draft.guardianPhone.trim() || null }] : []),
    ...(needsCompanion(draft) ? [{ role: "accompagnateur" as const, name: draft.companion.trim(), phone: null }] : []),
    ...(draft.funding === "entreprise" ? [{ role: "entreprise" as const, name: draft.company.contact.trim(), phone: null }] : []),
  ];
}

export const needsCompanion = (draft: Pick<QuoteDraft, "licence">) => draft.licence === "aac" || draft.licence === "cs";

export type QuoteSection = "eleve" | "evaluation" | "formule" | "options" | "echeancier" | "financement" | "controle";
/** In the order they decide each other: the person, the evaluation, then what it costs. */
export const QUOTE_SECTIONS: ReadonlyArray<{ id: QuoteSection; label: string }> = [
  { id: "eleve", label: "Élève" },
  { id: "evaluation", label: "Évaluation de départ" },
  { id: "formule", label: "Formule et volume" },
  { id: "options", label: "Options" },
  { id: "echeancier", label: "Échéancier" },
  { id: "financement", label: "Financement et conditions" },
  { id: "controle", label: "Contrôle avant création" },
];

export const QUOTE_CHECK_GROUPS = ["Établissement", "Identité et âge", "Démarche ANTS", "Évaluation et volume", "Prestations", "Prix et échéancier"] as const;

export const QUOTE_EVALUATION_REQUIRED = "Évaluation de départ à faire : elle décide des heures et du prix. Aucun devis ne peut être préparé avant.";

/** `field`: id of the control that fixes it. `key`: the warning and its reason, as it is confirmed. */
export type QuoteCheck = { id: string; group: (typeof QUOTE_CHECK_GROUPS)[number]; section: QuoteSection; field: string; blocking: boolean; message: string; key: string };

export type QuoteReading = {
  /** The lines that can be read, the discount last. */
  lines: BillingLine[];
  totals: BillingTotals;
  drivingHours: number;
  /** A training formula, not an hour pack nor a single service. */
  training: boolean;
  /** Null until it is complete: nothing after it opens, is priced nor saved. */
  evaluation: QuoteEvaluation | null;
  payment: QuotePaymentPlan;
  checks: QuoteCheck[];
  /** Nothing blocks and every warning is confirmed. */
  ready: boolean;
};

export type QuoteRulesContext = { today: string; identityComplete: boolean; formulas: ReadonlyArray<Pick<CatalogueFormula, "id" | "name" | "tracks" | "gearbox">> };

/** Id of a cell of the lines, for the links of the checks. */
export const lineFieldId = (key: string, cell: "label" | "quantity" | "unit" | "category") => `devis-${key}-${cell}`;

/** Quantity 1, no label nor price: an untouched free line still has to be filled in or removed. */
function readLine(line: QuoteDraftLine): { input: BillingLineInput; issues: Array<{ cell: "label" | "quantity" | "unit" | "category"; message: string }> } {
  const label = line.label.replace(/\s+/g, " ").trim();
  const name = label ? `« ${label} »` : "Ligne sans désignation";
  const quantity = parseQuantity(line.quantity);
  const unit = line.offered ? 0 : parseEuros(line.unit);
  const issues: ReturnType<typeof readLine>["issues"] = [];
  if (!label) issues.push({ cell: "label", message: "Une ligne n'a pas de désignation." });
  else if (label.length > 120) issues.push({ cell: "label", message: `${name} : 120 caractères au plus.` });
  if (quantity === null || quantity <= 0 || quantity > 9999) issues.push({ cell: "quantity", message: `${name} : quantité à préciser.` });
  if (unit === null || unit < 0 || unit > 10_000_000 || (unit === 0 && !line.offered)) issues.push({ cell: "unit", message: `${name} : tarif à préciser, ou cochez « Offert ».` });
  if (label && !line.category) issues.push({ cell: "category", message: `${name} : choisissez le type de prestation.` });
  const vatRate = (VAT_RATES as readonly number[]).includes(Number(line.vat)) ? Number(line.vat) : 2000;
  return {
    input: { label, quantity: quantity ?? 0, unitPriceHt: unit ?? 0, vatRate, ...(line.category && { category: line.category }), ...(line.offered && { offered: true as const }), ...(line.added && { added: true as const }) },
    issues,
  };
}

/** A discount is worked out by the contract's rule, from the same lines. */
function discountOf(kind: QuoteDraft["discount"], lines: BillingLineInput[]): BillingLineInput | null {
  if (!kind) return null;
  const asContract = lines.map((l): ContractLineInput => ({ label: l.label, quantity: l.quantity, unitPriceHt: l.unitPriceHt, vatRate: l.vatRate, unit: "forfait", driving: l.category === "conduite" }));
  const line = discountLine(kind, asContract);
  return line && { label: line.label, quantity: line.quantity, unitPriceHt: line.unitPriceHt, vatRate: line.vatRate };
}

/** Everything the draft says: amounts, schedule, evaluation, and what is left to settle before the quote is created. */
export function readQuoteDraft(draft: QuoteDraft, ctx: QuoteRulesContext): QuoteReading {
  const checks: QuoteCheck[] = [];
  const add = (blocking: boolean, group: QuoteCheck["group"], section: QuoteSection, id: string, field: string, message: string) => checks.push({ id, group, section, field, blocking, message, key: `${id}|${message}` });
  const block = add.bind(null, true);
  const warn = add.bind(null, false);

  if (!ctx.identityComplete) block("Établissement", "controle", "identite", "devis-controle", "L'identité de l'auto-école est incomplète (Réglages).");

  // Identity and age
  if (draft.name.trim().length < 2) block("Identité et âge", "eleve", "nom", "devis-nom", "Nom de l'élève à renseigner.");
  if (draft.address.trim().length < 5) block("Identité et âge", "eleve", "adresse", "devis-adresse", "Adresse postale à renseigner.");
  const minor = isMinorDraft(draft, ctx.today);
  if (minor === null) block("Identité et âge", "eleve", "naissance", "devis-naissance", "Date de naissance à renseigner : elle décide qui signe le devis.");
  if (minor && draft.guardianName.trim().length < 2) block("Identité et âge", "eleve", "representant", "devis-representant", "Élève mineur : nom du représentant légal à renseigner.");
  if (draft.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(draft.email.trim())) block("Identité et âge", "eleve", "email", "devis-email", "Adresse e-mail à corriger.");
  if (draft.phone.trim() && !/^(\+33|0)\d{9}$/.test(draft.phone.replace(/[\s.-]/g, ""))) block("Identité et âge", "eleve", "telephone", "devis-telephone", "Numéro de téléphone à corriger : 10 chiffres.");
  if (!draft.licence) block("Identité et âge", "eleve", "permis", "devis-permis", "Permis envisagé à choisir.");
  if (needsCompanion(draft) && draft.companion.trim().length < 2) block("Identité et âge", "eleve", "accompagnateur", "devis-accompagnateur", "Conduite accompagnée ou supervisée : nom de l'accompagnateur à renseigner.");
  if (draft.neph.trim() && !/^\d{12}$/.test(draft.neph.replace(/\s/g, ""))) block("Identité et âge", "eleve", "neph", "devis-neph", "Le NEPH compte 12 chiffres.");
  if (!draft.neph.trim()) warn("Démarche ANTS", "eleve", "ants", "devis-neph", "NEPH non renseigné. Confirmez que la démarche ANTS reste à effectuer.");

  // Evaluation
  const e = draft.evaluation;
  const hours = parseQuantity(e.hours);
  const settled = checks.length;
  const miss = (id: string, message: string) => block("Évaluation et volume", "evaluation", id, "devis-evaluation", message);
  if (!e.source) miss("evaluation", QUOTE_EVALUATION_REQUIRED);
  else {
    if (!isDay(e.date) || e.date > ctx.today) miss("evaluation-date", "Date de l'évaluation à renseigner, sans dépasser aujourd'hui.");
    if (hours === null || hours <= 0 || hours > 200) miss("evaluation-heures", "Volume estimé par l'évaluation à renseigner.");
    if (e.source === "papier" && e.evaluator.trim().length < 2) miss("evaluation-evaluateur", "Nom de l'évaluateur à renseigner.");
    if (e.source === "papier" && !e.confirmed) miss("evaluation-papier", "Confirmez que vous avez le compte rendu papier de l'évaluation.");
  }
  const evaluation: QuoteEvaluation | null =
    e.source && checks.length === settled
      ? { source: e.source, date: e.date, evaluator: e.evaluator.trim(), ...(e.source === "papier" && e.role && { role: e.role }), support: e.support && EVALUATION_SUPPORTS.includes(e.support) ? e.support : null, hours: hours!, estimated: e.source === "fiche" && e.estimated, ...(e.source === "fiche" && e.gearbox && { gearbox: e.gearbox }) }
      : null;
  if (evaluation?.estimated) warn("Évaluation et volume", "evaluation", "evaluation-estimee", "devis-evaluation", `Volume de ${formatHours(evaluation.hours)} estimé : l'auto-école ne l'a pas encore validé.`);
  const { gearbox } = trainingOf(draft);
  if (evaluation?.gearbox && draft.licence && gearbox && gearbox !== evaluation.gearbox) warn("Évaluation et volume", "evaluation", "evaluation-boite", "devis-evaluation", `Évaluation faite pour une boîte ${evaluation.gearbox}, permis envisagé en boîte ${gearbox} : vérifiez que ${formatHours(evaluation.hours)} restent valables.`);

  // Lines
  const read = draft.lines.map(readLine);
  if (draft.lines.length === 0) block("Prestations", "formule", "lignes", "devis-formule", "Choisissez une formule ou ajoutez une ligne.");
  if (draft.lines.length > 30) block("Prestations", "formule", "lignes", "devis-formule", "30 lignes au plus.");
  read.forEach(({ issues }, i) => issues.forEach(({ cell, message }) => block("Prestations", "formule", `ligne-${draft.lines[i].key}-${cell}`, lineFieldId(draft.lines[i].key, cell), message)));
  for (const category of ["code", "dossier", "evaluation", "accompagnement"] as const) {
    const same = draft.lines.filter((l) => l.category === category);
    if (same.length > 1) warn("Prestations", "formule", `double-${category}`, lineFieldId(same[1].key, "label"), `${QUOTE_CATEGORY_LABELS[category]} : ${same.length} lignes sont facturées.`);
  }
  const inputs = read.map((r) => r.input);
  const discount = discountOf(draft.discount, inputs);
  if (draft.discount && !discount) block("Prix et échéancier", "financement", "remise", "devis-remise", "Aucun frais de dossier à offrir : retirez la remise.");
  const computed = computeLines(discount ? [...inputs, discount] : inputs).lines;
  const totals = computeTotals(computed);
  const drivingHours = quoteDrivingHours(inputs);

  // Volume: only a training formula has a legal minimum
  const formula = ctx.formulas.find((f) => f.id === draft.formulaId);
  const training = (formula?.tracks.length ?? 0) > 0;
  if (formula && draft.licence && !formulaFits(formula, draft)) block("Évaluation et volume", "formule", "formule-incompatible", "devis-formule", `« ${formula.name} » ne correspond pas au permis envisagé (${trainingLabel(draft)}) : choisissez une formule compatible.`);
  if (training && evaluation && drivingHours < evaluation.hours) warn("Évaluation et volume", "formule", "ecart", "devis-heures", `Le devis inclut ${formatHours(drivingHours)} de conduite, l'évaluation en estime ${formatHours(evaluation.hours)}.`);
  if (training) {
    const minimum = minimumHoursOf(formula!, draft);
    if (drivingHours < minimum) block("Évaluation et volume", "formule", "minimum", "devis-heures", `${formatHours(drivingHours)} de conduite : le minimum réglementaire est de ${formatHours(minimum)}.`);
  }

  // Price and schedule
  if (draft.lines.length > 0 && totals.totalTtc <= 0) block("Prix et échéancier", "formule", "total", "devis-formule", "Le total du devis doit être supérieur à 0 €.");
  if (draft.title.trim().length < 2) block("Prix et échéancier", "formule", "titre", "devis-titre", "Intitulé du devis à renseigner.");
  if (!isDay(draft.issuedOn) || draft.issuedOn > ctx.today) block("Prix et échéancier", "financement", "emission", "devis-emission", "Date d'émission à renseigner, sans dépasser aujourd'hui.");
  const validity = Number(draft.validity);
  if (!Number.isInteger(validity) || validity < QUOTE_VALIDITY_MIN_DAYS || validity > 365) block("Prix et échéancier", "financement", "validite", "devis-validite", QUOTE_VALIDITY_ERROR);
  if (draft.note.length > 1000) block("Prix et échéancier", "financement", "note", "devis-note", "Note : 1 000 caractères au plus.");
  if ((draft.funding === "opco" || draft.funding === "aide_locale" || draft.funding === "autre") && draft.funder.trim().length < 2) block("Prix et échéancier", "financement", "financeur", "devis-financeur", "Nom du financeur à renseigner.");
  if (draft.funding === "entreprise") {
    const { siret, address, contact } = draft.company;
    if (draft.funder.trim().length < 2) block("Prix et échéancier", "financement", "financeur", "devis-financeur", "Raison sociale de l'entreprise à renseigner.");
    if (!isValidSiret(siret.replace(/\s/g, ""))) block("Prix et échéancier", "financement", "entreprise-siret", "devis-entreprise-siret", siret.trim() ? "SIRET de l'entreprise à corriger : 14 chiffres valides." : "SIRET de l'entreprise à renseigner.");
    if (address.trim().length < 5) block("Prix et échéancier", "financement", "entreprise-adresse", "devis-entreprise-adresse", "Adresse de l'entreprise à renseigner.");
    if (contact.trim().length < 2) block("Prix et échéancier", "financement", "entreprise-representant", "devis-entreprise-representant", "Nom de la personne qui signe pour l'entreprise à renseigner.");
  }
  const split = splitOf(draft.split);
  const typed = draft.instalments;
  const instalments = typed ? typed.map((i) => ({ dueDate: i.dueDate, amount: parseEuros(i.amount) ?? 0 })) : quoteSchedule(totals.totalTtc, split, isDay(draft.issuedOn) ? draft.issuedOn : ctx.today);
  if (typed) {
    const sum = instalments.reduce((s, i) => s + i.amount, 0);
    if (typed.length !== split) block("Prix et échéancier", "echeancier", "echeances", "devis-echeancier", `L'échéancier compte ${typed.length} échéance${typed.length > 1 ? "s" : ""} au lieu de ${split} : recalculez-le.`);
    else if (instalments.some((i) => !isDay(i.dueDate) || i.amount <= 0)) block("Prix et échéancier", "echeancier", "echeances", "devis-echeancier", "Chaque échéance a une date et un montant positif.");
    else if (instalments.some((i, n) => n > 0 && i.dueDate < instalments[n - 1].dueDate)) block("Prix et échéancier", "echeancier", "echeances", "devis-echeancier", "Les échéances doivent être dans l'ordre des dates.");
    else if (sum !== totals.totalTtc) block("Prix et échéancier", "echeancier", "echeances", "devis-echeancier", `Les échéances font ${formatCurrency(sum / 100)} pour un total de ${formatCurrency(totals.totalTtc / 100)} : écart de ${formatCurrency(Math.abs(sum - totals.totalTtc) / 100)}.`);
  }

  // The sections after the evaluation are closed until it is there: nothing to settle in them yet.
  const reachable = evaluation ? checks : checks.filter((c) => c.id === "identite" || c.section === "eleve" || c.section === "evaluation");
  return {
    lines: computed,
    totals,
    drivingHours,
    training,
    evaluation,
    payment: { split, method: draft.method || null, custom: typed !== null, instalments },
    checks: reachable,
    ready: evaluation !== null && reachable.every((c) => !c.blocking && draft.confirmed.includes(c.key)),
  };
}

/** Track and gearbox of the training asked for; null gearbox: an AAC or a CS nobody said it for. */
function trainingOf({ licence, gearbox }: Pick<QuoteDraft, "licence" | "gearbox">) {
  if (licence === "aac" || licence === "cs") return { track: licence === "aac" ? ("AAC" as const) : ("CS" as const), gearbox: gearbox || null };
  return { track: "B" as const, gearbox: licence === "b_auto" ? ("automatique" as const) : ("manuelle" as const) };
}

/** « Permis B, boîte manuelle », « Conduite accompagnée (AAC), boîte automatique ». */
export function trainingLabel(draft: Pick<QuoteDraft, "licence" | "gearbox">): string {
  if (!draft.licence) return "";
  return `${QUOTE_LICENCE_LABELS[draft.licence]}${needsCompanion(draft) && draft.gearbox ? `, boîte ${draft.gearbox}` : ""}`;
}

/** Track and gearbox, never the age; an hour pack or a single service suits everybody. */
export function formulaFits(formula: Pick<CatalogueFormula, "tracks" | "gearbox">, draft: Pick<QuoteDraft, "licence" | "gearbox">): boolean {
  const { track, gearbox } = trainingOf(draft);
  return formula.tracks.length === 0 || (formula.tracks.includes(track) && (!formula.gearbox || !gearbox || formula.gearbox === gearbox));
}

export const minimumHoursOf = (formula: Pick<CatalogueFormula, "gearbox">, draft: Pick<QuoteDraft, "licence" | "gearbox">): number =>
  legalMinimumOf(formula.gearbox ?? trainingOf(draft).gearbox ?? "manuelle").hours;

export function emptyQuoteDraft(today: string, validityDays: number): QuoteDraft {
  return {
    ...NOBODY,
    formulaId: "",
    title: "",
    issuedOn: today,
    lines: [],
    split: "1",
    method: "",
    instalments: null,
    funding: "sans_tiers",
    funder: "",
    company: NO_COMPANY,
    discount: "",
    validity: String(validityDays),
    note: "",
    remoteSale: false,
    qualiopi: false,
  };
}

/** Everything that belongs to a person: replaced as a whole, so nothing of the previous one is left. */
const NOBODY = {
  clientKind: "manuel",
  clientRef: "",
  name: "",
  address: "",
  email: "",
  phone: "",
  birthDate: "",
  licence: "",
  gearbox: "",
  neph: "",
  guardianName: "",
  guardianPhone: "",
  companion: "",
  evaluation: { source: "", date: "", evaluator: "", role: "", support: "", hours: "", estimated: false, gearbox: "", confirmed: false },
  confirmed: [],
} satisfies Partial<QuoteDraft>;

/** The person's details, from their file; null: « Vider les cases ». Their company leaves with them. */
export function withClient(previous: QuoteDraft, choice: BillingClientChoice | null): QuoteDraft {
  const draft: QuoteDraft = previous.funding === "entreprise" ? { ...previous, funding: "sans_tiers", funder: "", company: NO_COMPANY } : previous;
  if (!choice) return { ...draft, ...NOBODY };
  return {
    ...draft,
    ...NOBODY,
    clientKind: choice.kind,
    clientRef: choice.id,
    name: choice.name,
    address: choice.address,
    email: choice.email ?? "",
    phone: choice.phone ?? "",
    birthDate: choice.birthDate ?? "",
    licence: choice.licence ?? "",
    gearbox: choice.file?.gearbox ?? "",
    neph: choice.file?.neph ?? "",
    guardianName: choice.file?.guardian?.name ?? "",
    guardianPhone: choice.file?.guardian?.phone ?? "",
    companion: choice.file?.companion ?? "",
    evaluation: choice.file?.evaluation ? evaluationDraft(choice.file.evaluation) : NOBODY.evaluation,
    ...(choice.file?.financer && fundingOf(choice.file.financer)),
  };
}

const fundingOf = (financer: string): Pick<QuoteDraft, "funding" | "funder" | "company"> => {
  const funding = Object.hasOwn(FUNDING_OF_FINANCER, financer) ? FUNDING_OF_FINANCER[financer] : "autre";
  return { funding, funder: funding === "autre" ? financer : "", company: NO_COMPANY };
};

/** Who a new quote is proposed for: the students whose starting evaluation is recorded. */
export const evaluatedClients = (clients: BillingClientChoice[]) => clients.filter((c) => c.file?.evaluation);

/** The other students: listed after them, to do their evaluation first. */
export const studentsToEvaluate = (clients: BillingClientChoice[]) => clients.filter((c) => c.kind === "eleve" && !c.file?.evaluation);

/** A new quote for this person: their file, then the formula their evaluation leads to. Nothing of another person nor quote is left. `wanted`: the formula of a shortcut, taken only among the ones that suit. */
export function quoteFor(choice: BillingClientChoice, options: Pick<BillingFormOptions, "today" | "defaultQuoteValidityDays" | "formulas">, wanted?: string): QuoteDraft {
  return withMatch(withClient(emptyQuoteDraft(options.today, options.defaultQuoteValidityDays), choice), options.formulas, wanted);
}

export const evaluationDraft = (e: QuoteEvaluation): QuoteDraft["evaluation"] => ({
  source: e.source,
  date: e.date,
  evaluator: e.evaluator,
  role: e.role ?? "",
  support: e.support ?? "",
  hours: quantityToInput(e.hours),
  estimated: e.estimated,
  gearbox: e.gearbox ?? "",
  confirmed: e.source === "papier",
});

/** The evaluation of a student is always the one of the file. None there: what an older draft typed no longer counts, it only fills in the report to save. */
export const withFileEvaluation = (draft: QuoteDraft, found: QuoteEvaluation | null): QuoteDraft => ({
  ...draft,
  evaluation: found ? { ...evaluationDraft(found), support: found.support ?? draft.evaluation.support } : { ...draft.evaluation, source: "" },
});

/** Services a training counts once: added by hand, they leave when the new formula includes them. */
const INCLUDED_ONCE: readonly QuoteLineCategory[] = ["evaluation", "code", "dossier", "accompagnement", "rendez_vous", "examen_blanc"];

/** The formula's title and lines are replaced together; the lines added by hand, the person, the split and the funding stay. */
export function withFormula(draft: QuoteDraft, formula: CatalogueFormula): QuoteDraft {
  const lines = formula.lines.map((l, i) => draftLineOf(l, `f-${formula.id}-${i}`, false));
  const track = formula.tracks[0];
  const licence = track === "AAC" ? "aac" : track === "CS" ? "cs" : track === "B" ? (formula.gearbox === "automatique" ? "b_auto" : "b") : "";
  return {
    ...draft,
    formulaId: formula.id,
    title: formula.name,
    licence: draft.licence || licence,
    lines: [...lines, ...draft.lines.filter((l) => l.added && !(l.category && INCLUDED_ONCE.includes(l.category) && lines.some((own) => own.category === l.category)))],
  };
}

/** The formulas of the smallest volume that covers the evaluation, for this track and gearbox. One is taken alone, several are a choice to make. */
export function matchingFormulas(draft: QuoteDraft, formulas: CatalogueFormula[]): CatalogueFormula[] {
  const hours = draft.evaluation.source ? parseQuantity(draft.evaluation.hours) : null;
  if (!hours || !draft.licence) return [];
  const covering = formulas.filter((f) => f.tracks.length > 0 && formulaFits(f, draft) && f.drivingHours >= hours);
  const smallest = Math.min(...covering.map((f) => f.drivingHours));
  return covering.filter((f) => f.drivingHours === smallest);
}

function withMatch(draft: QuoteDraft, formulas: CatalogueFormula[], wanted?: string): QuoteDraft {
  const matches = matchingFormulas(draft, formulas);
  const formula = matches.find((f) => f.id === wanted) ?? (matches.length === 1 ? matches[0] : null);
  return formula ? withFormula(draft, formula) : draft;
}

/**
 * After another training or evaluation: a formula that no longer suits the person never stays, and
 * the one proposed for the previous evaluation follows the new one, unless somebody chose or
 * reworked another.
 */
export function refit(next: QuoteDraft, previous: QuoteDraft, formulas: CatalogueFormula[]): QuoteDraft {
  const current = formulas.find((f) => f.id === next.formulaId);
  if (!current) return next.lines.some((l) => !l.added) ? next : withMatch(next, formulas);
  const matches = matchingFormulas(next, formulas);
  if (formulaFits(current, next)) {
    const proposed = matchingFormulas(previous, formulas).includes(current) && customisedLines(previous, current).length === 0;
    if (!proposed || matches.length === 0 || matches.includes(current)) return next;
  }
  return withMatch({ ...next, formulaId: "", title: "", lines: next.lines.filter((l) => l.added) }, formulas);
}

/** The lessons brought to the hours evaluated. Asked for by the person, never done alone. */
export function withHours(draft: QuoteDraft, hours: number): QuoteDraft {
  const lesson = draft.lines.find((l) => l.category === "conduite");
  const others = quoteDrivingHours(draft.lines.filter((l) => l !== lesson).map((l) => ({ quantity: parseQuantity(l.quantity) ?? 0, category: l.category || undefined })));
  return { ...draft, lines: draft.lines.map((l) => (l === lesson ? { ...l, quantity: quantityToInput(Math.round((hours - others) * 100) / 100) } : l)) };
}

/** Another total on dates chosen by hand: the dates and their number stay, equal parts, the last one takes the cents left. */
export function withTotal(draft: QuoteDraft, totalTtc: number): QuoteDraft {
  const dates = draft.instalments;
  if (!dates) return draft;
  // Only the amounts are read: any day does.
  return { ...draft, instalments: quoteSchedule(totalTtc, splitOf(String(dates.length)), "2000-01-01").map(({ amount }, i) => ({ dueDate: dates[i].dueDate, amount: centsToInput(amount) })) };
}

/** Ticks or unticks an option: its line comes or goes, so the total, the checks and the PDF follow. */
export function withOption(draft: QuoteDraft, category: QuoteLineCategory, on: boolean, formulas: CatalogueFormula[]): QuoteDraft {
  const others = draft.lines.filter((l) => l.category !== category);
  if (!on) return { ...draft, lines: others };
  if (others.length < draft.lines.length) return draft;
  // All of them: an AAC includes two kinds of « rendez-vous ».
  const own = (formulas.find((f) => f.id === draft.formulaId)?.lines ?? []).flatMap((l, i) => (categoryOf(l.label) === category ? [draftLineOf(l, `f-${draft.formulaId}-${i}`, false)] : []));
  const source = formulas.flatMap((f) => f.lines).find((l) => categoryOf(l.label) === category);
  const added = source ? draftLineOf({ ...source, quantity: 1 }, nextLineKey(draft), true) : { ...freeLine(draft, source), label: QUOTE_CATEGORY_LABELS[category] };
  return { ...draft, lines: [...draft.lines, ...(own.length > 0 ? own : [added]).map((l) => ({ ...l, category }))] };
}

export const nextLineKey = (draft: QuoteDraft) => `ajout-${Math.max(0, ...draft.lines.map((l) => Number(/^ajout-(\d+)$/.exec(l.key)?.[1] ?? 0))) + 1}`;

export const freeLine = (draft: QuoteDraft, like?: { vatRate: number }): QuoteDraftLine => ({ key: nextLineKey(draft), label: "", quantity: "1", unit: "", vat: String(like?.vatRate ?? 2000), category: "", offered: false, added: true });

/** « Le coût total réaliste »: what the training needs and this quote leaves out. */
function extrasOf({ lines, training, evaluation, drivingHours }: QuoteReading, terms: QuoteTerms): NonNullable<QuoteDetails["extras"]> {
  if (!training) return [];
  const gap = Math.round(((evaluation?.hours ?? 0) - drivingHours) * 100) / 100;
  return [
    ...(gap > 0 ? [{ label: `${formatHours(gap)} de conduite de plus, selon l'évaluation`, amount: Math.round(gap * terms.hourTtc) || null }] : []),
    ...(lines.some((l) => l.category === "accompagnement") ? [] : [{ label: "Accompagnement à l'examen", amount: terms.examTtc || null }]),
  ];
}

/** Wording of the client's model; the figures come from the settings. */
function mentionsOf({ drivingHours }: QuoteReading, { hourTtc, noticeHours, mediator }: QuoteTerms): string[] {
  const driving = drivingHours > 0;
  return [
    "Aucuns frais de présentation à l'examen, de transfert ou de restitution du dossier (article L. 213-2 du Code de la route).",
    driving && "Le nombre d'heures est prévisionnel et s'ajuste à votre progression, jamais sans votre accord.",
    driving && hourTtc > 0 && `Heure de conduite hors forfait : ${formatCurrency(hourTtc / 100)} TTC.`,
    driving && noticeHours > 0 && `Une leçon se reporte ou s'annule sans frais jusqu'à ${formatHours(noticeHours)} avant.`,
    "Délai de rétractation : 14 jours pour un contrat conclu à distance ou hors établissement, sans motif. Si vous demandez à commencer avant, seules les leçons déjà prises restent dues.",
    mediator && `Médiateur de la consommation : ${mediator}.`,
  ].filter((m): m is string => Boolean(m));
}

/** What is printed and kept besides the lines: the same in the preview and in the quote. */
export function quoteDetailsOf(draft: QuoteDraft, reading: QuoteReading, formula: Pick<CatalogueFormula, "id" | "name"> | undefined, issuer: Pick<BillingIssuer, "certifications">, terms: QuoteTerms): QuoteDetails {
  return {
    formula: formula ? { id: formula.id, name: formula.name } : null,
    evaluation: reading.evaluation,
    payment: reading.payment,
    funding: draft.funding,
    funder: draft.funder.trim() || null,
    company: draft.funding === "entreprise" ? { siret: draft.company.siret.replace(/\s/g, ""), address: draft.company.address.replace(/\s+/g, " ").trim(), contact: draft.company.contact.trim() } : null,
    discount: draft.discount || null,
    companion: (needsCompanion(draft) && draft.companion.trim()) || null,
    neph: draft.neph.replace(/\s/g, "") || null,
    remoteSale: draft.remoteSale,
    // Never a label the school does not hold.
    qualiopi: draft.qualiopi && hasQualiopi(issuer),
    confirmed: reading.checks.filter((c) => !c.blocking && draft.confirmed.includes(c.key)).map((c) => c.message),
    extras: extrasOf(reading, terms),
    mentions: mentionsOf(reading, terms),
  };
}

/** The formulas a quote can start from: the detailed ones, then the tariffs. */
export const catalogueOf = (options: Pick<BillingFormOptions, "formulas" | "pricingFormulas">): CatalogueFormula[] => [...options.formulas, ...options.pricingFormulas];

export const hasQualiopi = (issuer: Pick<BillingIssuer, "certifications">) => issuer.certifications.some((c) => /qualiopi/i.test(c.label));

/** Lines of the formula changed by hand: changing the formula would lose them. */
export function customisedLines(draft: QuoteDraft, formula: CatalogueFormula | undefined): string[] {
  if (!formula) return draft.lines.filter((l) => !l.added && l.label.trim()).map((l) => l.label);
  const own = draft.lines.filter((l) => !l.added);
  const values = (l: QuoteDraftLine) => [l.label, l.quantity, l.unit, l.vat, l.offered].join("|");
  const original = new Set(formula.lines.map((l) => values(draftLineOf(l, "", false))));
  return own.filter((l) => !original.has(values(l))).map((l) => l.label || "Ligne sans désignation");
}

const FUNDINGS = Object.keys(QUOTE_FUNDING_LABELS) as QuoteFunding[];
const text = (value: unknown, max: number) => (typeof value === "string" ? value.slice(0, max) : "");
const pick = <T extends string>(value: unknown, allowed: readonly T[], fallback: T): T => (allowed.includes(value as T) ? (value as T) : fallback);

/** The editor's state as received by the API: every field gets its type and a bounded length. Null when it is not one. */
export function parseQuoteDraft(value: unknown): QuoteDraft | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  const e = (v.evaluation ?? {}) as Record<string, unknown>;
  const company = (v.company ?? {}) as Record<string, unknown>;
  if (!Array.isArray(v.lines) || v.lines.length > 60 || !Array.isArray(v.confirmed)) return null;
  const instalments = Array.isArray(v.instalments) ? v.instalments.slice(0, 4) : null;
  return {
    clientKind: pick(v.clientKind, ["eleve", "prospect", "manuel"], "manuel"),
    clientRef: text(v.clientRef, 64),
    name: text(v.name, 120),
    address: text(v.address, 300),
    email: text(v.email, 120),
    phone: text(v.phone, 30),
    birthDate: text(v.birthDate, 10),
    licence: pick(v.licence, ["", "b", "b_auto", "aac", "cs"], ""),
    gearbox: pick(v.gearbox, ["", "manuelle", "automatique"], ""),
    neph: text(v.neph, 20),
    guardianName: text(v.guardianName, 120),
    guardianPhone: text(v.guardianPhone, 30),
    companion: text(v.companion, 120),
    formulaId: text(v.formulaId, 64),
    title: text(v.title, 120),
    issuedOn: text(v.issuedOn, 10),
    lines: v.lines.map((raw, i): QuoteDraftLine => {
      const l = (raw ?? {}) as Record<string, unknown>;
      return {
        key: /^[\w-]{1,64}$/.test(text(l.key, 64)) ? text(l.key, 64) : `r${i}`,
        label: text(l.label, 200),
        quantity: text(l.quantity, 12),
        unit: text(l.unit, 16),
        vat: text(l.vat, 5),
        category: pick(l.category, ["", ...(Object.keys(QUOTE_CATEGORY_LABELS) as QuoteLineCategory[])], ""),
        offered: l.offered === true,
        added: l.added === true,
      };
    }),
    evaluation: {
      source: pick(e.source, ["", "fiche", "papier"], ""),
      date: text(e.date, 10),
      evaluator: text(e.evaluator, 120),
      role: pick(e.role, ["", "moniteur", "gerant"], ""),
      support: pick(e.support, ["", ...EVALUATION_SUPPORTS], ""),
      hours: text(e.hours, 8),
      estimated: e.estimated === true,
      gearbox: pick(e.gearbox, ["", "manuelle", "automatique"], ""),
      confirmed: e.confirmed === true,
    },
    split: String(splitOf(text(v.split, 1))),
    method: pick(v.method, ["", ...CONTRACT_PAYMENT_METHODS], ""),
    instalments: instalments && instalments.map((raw) => ({ dueDate: text((raw as Record<string, unknown>)?.dueDate, 10), amount: text((raw as Record<string, unknown>)?.amount, 16) })),
    // An unknown one keeps its name: nobody is supposed to pay alone.
    funding: pick(v.funding, FUNDINGS, "autre"),
    funder: text(v.funder, 120) || (FUNDINGS.includes(v.funding as QuoteFunding) ? "" : text(v.funding, 120)),
    company: { siret: text(company.siret, 20), address: text(company.address, 300), contact: text(company.contact, 120) },
    discount: pick(v.discount, ["", "dossier", "parrainage"], ""),
    validity: text(v.validity, 3),
    note: text(v.note, 1200),
    remoteSale: v.remoteSale === true,
    qualiopi: v.qualiopi === true,
    confirmed: v.confirmed.slice(0, 40).map((c) => text(c, 400)),
  };
}

/** A line of the catalogue in the editor. */
export function draftLineOf(line: BillingLineInput, key: string, added: boolean): QuoteDraftLine {
  return {
    key,
    label: line.label,
    quantity: String(line.quantity).replace(".", ","),
    unit: (line.unitPriceHt / 100).toFixed(2).replace(".", ","),
    vat: String(line.vatRate),
    category: line.category ?? categoryOf(line.label) ?? "",
    offered: line.offered === true,
    added,
  };
}
