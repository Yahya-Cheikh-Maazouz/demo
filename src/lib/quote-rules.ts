// Rules of a quote (devis), shared by the editor (live preview, checks) and the API, which applies
// them again to what it receives. Pure: safe on the client and the server.

import { computeLines, computeTotals, isValidSiret, parseEuros, parseQuantity, QUOTE_VALIDITY_ERROR, QUOTE_VALIDITY_MIN_DAYS, VAT_RATES } from "@/lib/billing-amounts";
import { buildSchedule, CONTRACT_PAYMENT_METHODS, CONTRACT_SPLITS, discountLine, EVALUATION_SUPPORTS, legalMinimumOf } from "@/lib/contract-rules";
import { ageAt, formatCurrency, formatHours } from "@/lib/format";
import type {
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
  sans_tiers: "Sans tiers",
  cpf: "CPF",
  permis_1_euro: "Permis à 1 €/jour",
  opco: "OPCO",
  aide_locale: "Aide locale",
  entreprise: "Entreprise",
};

export const NO_COMPANY: QuoteCompany = { siret: "", address: "", contact: "" };

export const QUOTE_SIGNER_LABELS: Record<QuoteSignerRole, string> = {
  eleve: "Client",
  representant_legal: "Représentant légal",
  accompagnateur: "Accompagnateur",
  entreprise: "Représentant de l'entreprise",
};

/** « Bon pour accord » of a quote, on the school's device. */
export const QUOTE_ON_SITE_ACKNOWLEDGEMENT = "Bon pour accord — j'ai lu le devis en entier et j'accepte les prestations, le prix et l'échéancier.";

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

export type QuoteSection = "formule" | "eleve" | "evaluation" | "options" | "echeancier" | "volume" | "financement" | "controle";
export const QUOTE_SECTIONS: ReadonlyArray<{ id: QuoteSection; label: string }> = [
  { id: "formule", label: "Formule" },
  { id: "eleve", label: "Élève" },
  { id: "evaluation", label: "Évaluation de départ" },
  { id: "options", label: "Options" },
  { id: "echeancier", label: "Échéancier" },
  { id: "volume", label: "Permis et volume" },
  { id: "financement", label: "Financement et conditions" },
  { id: "controle", label: "Contrôle avant création" },
];

export const QUOTE_CHECK_GROUPS = ["Établissement", "Identité et âge", "Évaluation et volume", "Prestations", "Prix et échéancier"] as const;

/** `field`: id of the control that fixes it. `key`: the warning and its reason, as it is confirmed. */
export type QuoteCheck = { id: string; group: (typeof QUOTE_CHECK_GROUPS)[number]; section: QuoteSection; field: string; blocking: boolean; message: string; key: string };

export type QuoteReading = {
  /** The lines that can be read, the discount last. */
  lines: BillingLine[];
  totals: BillingTotals;
  drivingHours: number;
  /** A training formula, not an hour pack nor a single service. */
  training: boolean;
  evaluation: QuoteEvaluation | null;
  payment: QuotePaymentPlan;
  checks: QuoteCheck[];
  /** Nothing blocks and every warning is confirmed. */
  ready: boolean;
};

export type QuoteRulesContext = { today: string; identityComplete: boolean; formulas: ReadonlyArray<Pick<CatalogueFormula, "id" | "tracks" | "gearbox">> };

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
  if (!draft.neph.trim()) warn("Identité et âge", "eleve", "ants", "devis-neph", "Démarche ANTS à faire : le NEPH n'est pas renseigné.");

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

  // Evaluation and volume: only a training formula has a legal minimum
  const formula = ctx.formulas.find((f) => f.id === draft.formulaId);
  const training = (formula?.tracks.length ?? 0) > 0;
  const e = draft.evaluation;
  const hours = parseQuantity(e.hours);
  let evaluation: QuoteEvaluation | null = null;
  if (!e.source) {
    if (training) block("Évaluation et volume", "evaluation", "evaluation", "devis-evaluation", "Évaluation de départ à rattacher ou à saisir.");
  } else {
    if (!isDay(e.date) || e.date > ctx.today) block("Évaluation et volume", "evaluation", "evaluation-date", "devis-evaluation-date", "Date de l'évaluation à renseigner, sans dépasser aujourd'hui.");
    if (hours === null || hours <= 0 || hours > 200) block("Évaluation et volume", "evaluation", "evaluation-heures", "devis-evaluation-heures", "Volume estimé par l'évaluation à renseigner.");
    if (e.source === "papier" && e.evaluator.trim().length < 2) block("Évaluation et volume", "evaluation", "evaluation-evaluateur", "devis-evaluation-evaluateur", "Nom de l'évaluateur à renseigner.");
    if (e.source === "papier" && !e.confirmed) block("Évaluation et volume", "evaluation", "evaluation-papier", "devis-evaluation-confirmation", "Confirmez que vous avez le compte rendu papier de l'évaluation.");
    if (e.source === "fiche" && e.estimated) warn("Évaluation et volume", "evaluation", "evaluation-estimee", "devis-evaluation", `Volume de ${formatHours(hours ?? 0)} estimé : l'auto-école ne l'a pas encore validé.`);
    evaluation = { source: e.source, date: e.date, evaluator: e.evaluator.trim(), support: e.support && EVALUATION_SUPPORTS.includes(e.support) ? e.support : null, hours: hours ?? 0, estimated: e.source === "fiche" && e.estimated };
    if (training && hours && drivingHours < hours) warn("Évaluation et volume", "volume", "ecart", "devis-heures", `Le devis inclut ${formatHours(drivingHours)} de conduite, l'évaluation en estime ${formatHours(hours)}.`);
  }
  if (training) {
    const minimum = legalMinimumOf(formula!.gearbox ?? (draft.licence === "b_auto" ? "automatique" : "manuelle")).hours;
    if (drivingHours < minimum) block("Évaluation et volume", "volume", "minimum", "devis-heures", `${formatHours(drivingHours)} de conduite : le minimum réglementaire est de ${formatHours(minimum)}.`);
  }

  // Price and schedule
  if (draft.lines.length > 0 && totals.totalTtc <= 0) block("Prix et échéancier", "formule", "total", "devis-formule", "Le total du devis doit être supérieur à 0 €.");
  if (draft.title.trim().length < 2) block("Prix et échéancier", "formule", "titre", "devis-titre", "Titre du devis à renseigner.");
  if (!isDay(draft.issuedOn) || draft.issuedOn > ctx.today) block("Prix et échéancier", "financement", "emission", "devis-emission", "Date d'émission à renseigner, sans dépasser aujourd'hui.");
  const validity = Number(draft.validity);
  if (!Number.isInteger(validity) || validity < QUOTE_VALIDITY_MIN_DAYS || validity > 365) block("Prix et échéancier", "financement", "validite", "devis-validite", QUOTE_VALIDITY_ERROR);
  if (draft.note.length > 1000) block("Prix et échéancier", "financement", "note", "devis-note", "Note : 1 000 caractères au plus.");
  if ((draft.funding === "opco" || draft.funding === "aide_locale") && draft.funder.trim().length < 2) block("Prix et échéancier", "financement", "financeur", "devis-financeur", "Nom du financeur à renseigner.");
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

  return {
    lines: computed,
    totals,
    drivingHours,
    training,
    evaluation,
    payment: { split, method: draft.method || null, custom: typed !== null, instalments },
    checks,
    ready: checks.every((c) => !c.blocking && draft.confirmed.includes(c.key)),
  };
}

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
  neph: "",
  guardianName: "",
  guardianPhone: "",
  companion: "",
  evaluation: { source: "", date: "", evaluator: "", support: "", hours: "", estimated: false, confirmed: false },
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
    neph: choice.file?.neph ?? "",
    guardianName: choice.file?.guardian?.name ?? "",
    guardianPhone: choice.file?.guardian?.phone ?? "",
    evaluation: choice.file?.evaluation ? sheetOf(choice.file.evaluation) : NOBODY.evaluation,
  };
}

export const sheetOf = (e: QuoteEvaluation): QuoteDraft["evaluation"] => ({
  source: "fiche",
  date: e.date,
  evaluator: e.evaluator,
  support: e.support ?? "",
  hours: String(e.hours).replace(".", ","),
  estimated: e.estimated,
  confirmed: false,
});

/** The formula's own lines are replaced; the lines added by hand, the person, the split and the funding stay. */
export function withFormula(draft: QuoteDraft, formula: CatalogueFormula, previous: CatalogueFormula | undefined): QuoteDraft {
  const track = formula.tracks[0];
  const licence = track === "AAC" ? "aac" : track === "CS" ? "cs" : track === "B" ? (formula.gearbox === "automatique" ? "b_auto" : "b") : "";
  return {
    ...draft,
    formulaId: formula.id,
    title: !draft.title.trim() || draft.title === previous?.name ? formula.name : draft.title,
    licence: draft.licence || licence,
    lines: [...formula.lines.map((l, i) => draftLineOf(l, `f-${formula.id}-${i}`, false)), ...draft.lines.filter((l) => l.added)],
  };
}

/** Ticks or unticks an option: its line comes or goes, so the total, the checks and the PDF follow. */
export function withOption(draft: QuoteDraft, category: QuoteLineCategory, on: boolean, formulas: CatalogueFormula[]): QuoteDraft {
  const others = draft.lines.filter((l) => l.category !== category);
  if (!on) return { ...draft, lines: others };
  if (others.length < draft.lines.length) return draft;
  const own = formulas.find((f) => f.id === draft.formulaId)?.lines.findIndex((l) => categoryOf(l.label) === category) ?? -1;
  const source = formulas.flatMap((f) => f.lines).find((l) => categoryOf(l.label) === category);
  const line =
    own >= 0
      ? draftLineOf(formulas.find((f) => f.id === draft.formulaId)!.lines[own], `f-${draft.formulaId}-${own}`, false)
      : source
        ? draftLineOf({ ...source, quantity: 1 }, nextLineKey(draft), true)
        : { ...freeLine(draft, source), label: QUOTE_CATEGORY_LABELS[category] };
  return { ...draft, lines: [...draft.lines, { ...line, category }] };
}

export const nextLineKey = (draft: QuoteDraft) => `ajout-${Math.max(0, ...draft.lines.map((l) => Number(/^ajout-(\d+)$/.exec(l.key)?.[1] ?? 0))) + 1}`;

export const freeLine = (draft: QuoteDraft, like?: { vatRate: number }): QuoteDraftLine => ({ key: nextLineKey(draft), label: "", quantity: "1", unit: "", vat: String(like?.vatRate ?? 2000), category: "", offered: false, added: true });

/** The smallest formula of the track that covers the evaluation; the manager stays free to choose. */
export function suggestFormula(draft: QuoteDraft, formulas: CatalogueFormula[]): CatalogueFormula | undefined {
  const hours = draft.evaluation.source ? parseQuantity(draft.evaluation.hours) : null;
  if (!hours || !draft.licence) return undefined;
  const track = draft.licence === "aac" ? "AAC" : draft.licence === "cs" ? "CS" : "B";
  const gearbox = draft.licence === "b_auto" ? "automatique" : "manuelle";
  return formulas
    .filter((f) => f.tracks.includes(track) && (track !== "B" || (f.gearbox ?? gearbox) === gearbox) && f.drivingHours >= hours)
    .sort((a, b) => a.drivingHours - b.drivingHours || a.totals.totalTtc - b.totals.totalTtc)[0];
}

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
      evaluator: text(e.evaluator, 80),
      support: pick(e.support, ["", ...EVALUATION_SUPPORTS], ""),
      hours: text(e.hours, 8),
      estimated: e.estimated === true,
      confirmed: e.confirmed === true,
    },
    split: String(splitOf(text(v.split, 1))),
    method: pick(v.method, ["", ...CONTRACT_PAYMENT_METHODS], ""),
    instalments: instalments && instalments.map((raw) => ({ dueDate: text((raw as Record<string, unknown>)?.dueDate, 10), amount: text((raw as Record<string, unknown>)?.amount, 16) })),
    funding: pick(v.funding, Object.keys(QUOTE_FUNDING_LABELS) as QuoteFunding[], "sans_tiers"),
    funder: text(v.funder, 120),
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
