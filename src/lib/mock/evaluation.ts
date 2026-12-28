// Mock of the backend for the starting evaluation (« évaluation de départ », article R. 213-3 du
// Code de la route), v3 after the client's video of 22 Nov 2026. Pages go through
// src/lib/api/evaluation.ts, never this file.
//
// - One template per licence family: permis_b (B, AAC and CS in manual gearbox), permis_bea
//   (automatic), moto_a1_a2 and remorque_poids_lourds (provisional criteria until the client sends
//   his questions). Every template = 4 dimensions × 7 self-assessment criteria, each answered on a
//   4-level scale worth 0 to 3 points (84 points in all). AAC and CS students add a 5th step
//   « Accompagnement »: informative, never counted in the score nor in the hours.
// - The result is computed once, at submission, and frozen with the attempt: global % → band of
//   the template → range of hours, package (its upper bound, never the legal minimum) and suggested
//   plan; attention points from the weakest dimensions.
// - Lifecycle, strictly locked for the student: "a_realiser" → "terminee" (answers submitted) →
//   "signee" (the student typed their name and ticked the acknowledgement: contract unlocked, sheet
//   printable) → "validee" (the school, after the practical part). Only a reset
//   ("evaluations.reinitialiser") reopens it: the cancelled attempt is kept and the reset is logged
//   in the audit journal (Qualiopi traceability).
//
// State lives per school state (WeakMap keyed by the TenantState), seeded on first access. This
// module is in the store.ts import cycle (store → evaluation → administratif / school-identity →
// store): it only calls them from inside functions, never while it loads.

import { EVALUATION_SUPPORTS } from "@/lib/contract-rules";
import { dayKey, formatHours } from "@/lib/format";
import { parisTime } from "@/lib/paris-time";
import { DECISION_OPTIONS, GRID_DOMAINS, checkGrid, emptyGrid, formatGridScore, gridResult, optionLabel, parseGrid, qcmFor, withoutHealth } from "@/lib/school-grid";
import type {
  EvaluationSupport,
  ActionResult,
  BillingIssuer,
  CatalogueFormula,
  EvaluationAccompanimentStep,
  EvaluationAnswer,
  EvaluationBilan,
  EvaluationCriterion,
  EvaluationDimension,
  EvaluationDimensionId,
  EvaluationDimensionScore,
  EvaluationDraft,
  EvaluationLevel,
  EvaluationLevelId,
  EvaluationQuoteInfo,
  EvaluationQuoteSuggestion,
  EvaluationResetAttempt,
  EvaluationResult,
  EvaluationScoringBand,
  EvaluationSignatureInput,
  EvaluationStatus,
  EvaluationStep,
  EvaluationStepId,
  EvaluationStudentQuote,
  EvaluationStudentSignature,
  EvaluationTemplate,
  EvaluationTemplateId,
  EvaluationTracking,
  SchoolGrid,
  SchoolGridForm,
  EvaluationValidation,
  EvaluationValidationInput,
  EvaluationsOverview,
  EvaluationsOverviewRow,
  InstructorEvaluation,
  Permission,
  QuoteStatus,
  StaffEvaluation,
  StartingEvaluation,
  StudentProfile,
  TrainingGearbox,
  TrainingProfile,
} from "@/lib/types";
import { readStudentQuotes } from "./administratif";
import { USERS } from "./data";
import { readFormulaCatalogue, readSchoolIdentity } from "./school-identity";
import { fullName, logAudit, nextId, studentContext, tenantState, type StudentRecord, type TenantState } from "./store";
import { notifyStudent } from "./student-space";

const REASON_MIN = 5;
const REASON_MAX = 500;
const SIGNATURE_NAME_MAX = 120;

/** Text of the signature's checkbox, stored with the signature. */
const ACKNOWLEDGEMENT = "Je reconnais avoir pris connaissance de l'estimation et de mon libre choix de forfait.";

/** Printable sheet of the signed-in student (student space). */
const STUDENT_SHEET_HREF = "/eleve/evaluation/bilan";
/** Printable sheet of one student (staff). */
const staffSheetHref = (studentId: string) => `/gestion/evaluations/${encodeURIComponent(studentId)}/bilan`;

/** Quotes of the evaluation that count as « in progress »: « Devis à préparer » disappears with them. */
const QUOTES_IN_PROGRESS: QuoteStatus[] = ["brouillon", "a_signer", "signe"];

// ---------------------------------------------------------------------------
// Scale, dimensions, criteria

const LEVELS: EvaluationLevel[] = [
  { id: "pas_encore", label: "Pas encore", points: 0 },
  { id: "avec_aide", label: "Avec beaucoup d'aide", points: 1 },
  { id: "assez_bien", label: "Assez bien", points: 2 },
  { id: "autonomie", label: "Oui, avec autonomie", points: 3 },
];
const MAX_LEVEL_POINTS = Math.max(...LEVELS.map((l) => l.points));

const levelOf = (id: string): EvaluationLevel | undefined => LEVELS.find((l) => l.id === id);

const DIMENSIONS: EvaluationDimension[] = [
  { id: "experience", label: "Expérience", stepTitle: "Expérience & connaissances" },
  { id: "observation", label: "Observation", stepTitle: "Perception & observation" },
  { id: "coordination", label: "Coordination", stepTitle: "Coordination & motricité" },
  { id: "apprentissage", label: "Apprentissage", stepTitle: "Comportement & apprentissage" },
];

type Draft = [id: string, label: string];

/** Numbers the criteria in the order of the dimensions (1 to 28). */
function criteriaOf(groups: Record<EvaluationDimensionId, Draft[]>): EvaluationCriterion[] {
  let number = 0;
  return DIMENSIONS.flatMap((d) => groups[d.id].map(([id, label]): EvaluationCriterion => ({ id, number: ++number, label, dimension: d.id })));
}

/** « Comportement & apprentissage », the same for every licence (criteria 22 to 28 of the client's grid). */
const LEARNING: Draft[] = [
  ["stress", "Gardez-vous vos moyens dans une situation nouvelle ou stressante ?"],
  ["concentration", "Restez-vous concentré(e) pendant une activité de 45 à 60 minutes ?"],
  ["memorisation", "Mémorisez-vous facilement une démonstration ou une consigne ?"],
  ["correction", "Acceptez-vous facilement une correction et savez-vous la réutiliser ?"],
  ["autonomie", "Gagnez-vous rapidement en autonomie après une explication ?"],
  ["motivation", "Votre motivation à apprendre est-elle régulière ?"],
  ["rythme", "Pouvez-vous prévoir un rythme de leçons régulier chaque semaine ?"],
];

/** The client's 28 criteria for permis B (manual gearbox), verbatim. */
const B_EXPERIENCE: Draft[] = [
  ["deja-conduit", "Avez-vous déjà conduit un véhicule, même sur terrain privé ?"],
  ["commandes", "Reconnaissez-vous les principales commandes du véhicule ?"],
  ["code-route", "Votre connaissance actuelle du Code de la route vous paraît-elle solide ?"],
  ["panneaux", "Identifiez-vous rapidement les panneaux et marquages courants ?"],
  ["passager", "Avez-vous déjà observé activement la circulation en tant que passager ?"],
  ["mobilite", "Utilisez-vous régulièrement un vélo, scooter ou autre moyen de mobilité ?"],
  ["projet", "Votre projet de permis et vos objectifs sont-ils clairement définis ?"],
];
const B_OBSERVATION: Draft[] = [
  ["lecture-distance", "Lisez-vous facilement une indication ou une plaque à distance ?"],
  ["regard", "Pensez-vous spontanément à regarder loin, autour et dans les rétroviseurs ?"],
  ["dangers", "Repérez-vous rapidement les dangers potentiels ?"],
  ["distances-vitesses", "Évaluez-vous correctement les distances et les vitesses ?"],
  ["orientation", "Vous repérez-vous facilement dans un environnement nouveau ?"],
  ["attention-partagee", "Pouvez-vous surveiller plusieurs informations sans perdre le fil ?"],
  ["consigne-orale", "Comprenez-vous facilement une consigne orale en français ?"],
];
const B_COORDINATION: Draft[] = [
  ["mains-pieds", "Coordonnez-vous facilement les mains et les pieds ?"],
  ["trajectoire", "Pouvez-vous guider une trajectoire avec précision ?"],
  ["dosage-pied", "Dosez-vous facilement une pression avec le pied ?"],
  ["embrayage", "Le principe embrayage / accélérateur vous semble-t-il naturel ?"],
  ["vitesses", "Le passage des vitesses vous paraît-il accessible ?"],
  ["reactivite", "Réagissez-vous rapidement sans faire de gestes brusques ?"],
  ["installation", "Êtes-vous à l'aise pour régler votre position et manipuler les commandes ?"],
];

/** BEA: the clutch and gear criteria (18, 19) become automatic-gearbox ones. */
const BEA_COORDINATION: Draft[] = B_COORDINATION.map(([id, label]): Draft => {
  switch (id) {
    case "embrayage":
      return ["pied-droit", "Utiliser le seul pied droit pour l'accélérateur et le frein vous semble-t-il naturel ?"];
    case "vitesses":
      return ["freinage-anticipe", "Anticipez-vous facilement pour ralentir et freiner en douceur, sans à-coups ?"];
    default:
      return [id, label];
  }
});

/** Moto A1 / A2: provisional, until the client sends his questions. */
const MOTO_EXPERIENCE: Draft[] = [
  ["moto-deux-roues", "Avez-vous déjà conduit un deux-roues motorisé (scooter, 50 cm³, 125 cm³) ?"],
  ["moto-commandes", "Reconnaissez-vous les commandes d'une moto (embrayage au guidon, sélecteur au pied, freins) ?"],
  ["code-route", "Votre connaissance actuelle du Code de la route vous paraît-elle solide ?"],
  ["moto-velo", "Êtes-vous à l'aise à vélo dans la circulation ?"],
  ["moto-passager", "Avez-vous déjà roulé en passager sur une moto ou un scooter ?"],
  ["moto-equipements", "Connaissez-vous les équipements de protection obligatoires et recommandés ?"],
  ["projet", "Votre projet de permis et vos objectifs sont-ils clairement définis ?"],
];
const MOTO_OBSERVATION: Draft[] = [
  ["moto-regard-loin", "Pensez-vous spontanément à regarder loin, là où vous voulez aller ?"],
  ["moto-angles-morts", "Contrôlez-vous facilement les rétroviseurs et les angles morts d'un coup d'œil ?"],
  ["moto-dangers", "Repérez-vous rapidement les dangers propres aux deux-roues (gravillons, plaques, portières) ?"],
  ["distances-vitesses", "Évaluez-vous correctement les distances et les vitesses ?"],
  ["moto-visibilite", "Pensez-vous à vous rendre visible des autres usagers ?"],
  ["attention-partagee", "Pouvez-vous surveiller plusieurs informations sans perdre le fil ?"],
  ["consigne-orale", "Comprenez-vous facilement une consigne orale en français ?"],
];
const MOTO_COORDINATION: Draft[] = [
  ["moto-equilibre", "Gardez-vous facilement l'équilibre à allure très lente ?"],
  ["mains-pieds", "Coordonnez-vous facilement les mains et les pieds ?"],
  ["moto-freinage", "Dosez-vous séparément le frein avant et le frein arrière ?"],
  ["embrayage", "Le principe embrayage / accélérateur vous semble-t-il naturel ?"],
  ["moto-selecteur", "Le passage des vitesses au sélecteur, au pied, vous paraît-il accessible ?"],
  ["moto-contre-braquage", "Le contre-braquage pour engager la moto dans un virage vous paraît-il accessible ?"],
  ["moto-manoeuvre", "Pouvez-vous déplacer une moto moteur coupé (la pousser, la béquiller) ?"],
];

/** Trailer (BE) and heavy vehicles (C, D): provisional, until the client sends his questions. */
const HEAVY_EXPERIENCE: Draft[] = [
  ["pl-anciennete", "Conduisez-vous régulièrement avec votre permis B depuis plusieurs années ?"],
  ["pl-remorque", "Avez-vous déjà tracté une remorque ou une caravane ?"],
  ["pl-gabarit", "Avez-vous déjà conduit un véhicule de grand gabarit (utilitaire, camping-car) ?"],
  ["code-route", "Votre connaissance actuelle du Code de la route vous paraît-elle solide ?"],
  ["pl-temps-conduite", "Connaissez-vous les temps de conduite et de repos obligatoires ?"],
  ["pl-attelage", "Savez-vous vérifier un attelage (verrouillage, câble de sécurité, éclairage) ?"],
  ["projet", "Votre projet de permis et vos objectifs sont-ils clairement définis ?"],
];
const HEAVY_OBSERVATION: Draft[] = [
  ["regard", "Pensez-vous spontanément à regarder loin, autour et dans les rétroviseurs ?"],
  ["pl-angles-morts", "Tenez-vous compte des angles morts, très étendus, d'un grand véhicule ?"],
  ["dangers", "Repérez-vous rapidement les dangers potentiels ?"],
  ["distances-vitesses", "Évaluez-vous correctement les distances et les vitesses ?"],
  ["pl-hauteur-largeur", "Anticipez-vous la hauteur et la largeur avant un pont, un tunnel ou une rue étroite ?"],
  ["attention-partagee", "Pouvez-vous surveiller plusieurs informations sans perdre le fil ?"],
  ["consigne-orale", "Comprenez-vous facilement une consigne orale en français ?"],
];
const HEAVY_COORDINATION: Draft[] = [
  ["mains-pieds", "Coordonnez-vous facilement les mains et les pieds ?"],
  ["trajectoire", "Pouvez-vous guider une trajectoire avec précision ?"],
  ["pl-porte-a-faux", "Tenez-vous compte du porte-à-faux dans les virages serrés ?"],
  ["pl-chargement", "Savez-vous répartir et arrimer un chargement ?"],
  ["pl-freinage", "Le freinage d'un véhicule lourd (pneumatique, ralentisseur) vous est-il familier ?"],
  ["pl-marche-arriere", "La marche arrière avec une remorque ou un véhicule articulé vous paraît-elle accessible ?"],
  ["installation", "Êtes-vous à l'aise pour régler votre position et manipuler les commandes ?"],
];

/** Step « Accompagnement » of AAC / CS students (B and BEA), numbered after the 28 criteria. */
const ACCOMPANIMENT: EvaluationAccompanimentStep = {
  label: "Accompagnement",
  stepTitle: "Cadre de l'accompagnement",
  description:
    "Conduite accompagnée (AAC) et conduite supervisée (CS) : disponibilité de l'accompagnateur, trajets et véhicule familial. Informatif : ce volet ne compte ni dans le score ni dans les heures.",
  criteria: (
    [
      ["acc-frequence", "Votre accompagnateur pourra-t-il conduire avec vous chaque semaine ?"],
      ["acc-role", "Votre accompagnateur connaît-il son rôle (rendez-vous préalable, conseils, sécurité) ?"],
      ["acc-trajets", "Pourrez-vous rouler ensemble sur des trajets variés : ville, route, autoroute, de nuit ?"],
      ["acc-vehicule", "Le véhicule familial et son assurance sont-ils prêts pour la conduite accompagnée ou supervisée ?"],
    ] satisfies Draft[]
  ).map(([id, label], i): EvaluationCriterion => ({ id, number: 29 + i, label, dimension: "accompagnement" })),
};

// ---------------------------------------------------------------------------
// Templates

type BandDraft = [minPercent: number, min: number, max: number, rhythm: string, duration: string];

/** Bands from the best one; the package is the upper bound of the range. */
function bands(rows: BandDraft[]): EvaluationScoringBand[] {
  return rows.map(([minPercent, min, max, rhythm, duration]) => ({ minPercent, range: { min, max }, packageHours: max, rhythm, duration }));
}

const TEMPLATES: EvaluationTemplate[] = [
  {
    id: "permis_b",
    label: "Permis B · boîte manuelle",
    categories: ["B"],
    description:
      "Formation B traditionnelle, conduite accompagnée (AAC) et conduite supervisée (CS) en boîte manuelle. Le minimum légal de 20 h n'est jamais proposé : le volume estimé va de 25 à 40 h.",
    legalMinimumHours: 20,
    usualRange: "25 à 40 h",
    provisional: false,
    dimensions: DIMENSIONS,
    criteria: criteriaOf({ experience: B_EXPERIENCE, observation: B_OBSERVATION, coordination: B_COORDINATION, apprentissage: LEARNING }),
    accompaniment: ACCOMPANIMENT,
    levels: LEVELS,
    scoring: bands([
      [75, 25, 30, "2 h par semaine", "environ 3 à 4 mois"],
      [50, 30, 35, "2 à 3 h par semaine", "3 à 4 mois"],
      [0, 35, 40, "3 h par semaine", "environ 4 à 5 mois"],
    ]),
  },
  {
    id: "permis_bea",
    label: "Permis B · boîte automatique",
    categories: ["B"],
    description:
      "Formation B, AAC et CS en boîte automatique (BEA) : l'embrayage et le passage des vitesses laissent la place au seul pied droit et au freinage anticipé. Le minimum légal de 13 h n'est jamais proposé : le volume estimé va de 18 à 25 h.",
    legalMinimumHours: 13,
    usualRange: "18 à 25 h",
    provisional: false,
    dimensions: DIMENSIONS,
    criteria: criteriaOf({ experience: B_EXPERIENCE, observation: B_OBSERVATION, coordination: BEA_COORDINATION, apprentissage: LEARNING }),
    accompaniment: ACCOMPANIMENT,
    levels: LEVELS,
    scoring: bands([
      [75, 18, 20, "2 h par semaine", "environ 2 à 3 mois"],
      [50, 20, 22, "2 à 3 h par semaine", "environ 2 à 3 mois"],
      [0, 22, 25, "3 h par semaine", "environ 3 à 4 mois"],
    ]),
  },
  {
    id: "moto_a1_a2",
    label: "Permis moto A1 / A2",
    categories: ["A1", "A2"],
    description:
      "Équilibre, freinage dissocié avant / arrière, contre-braquage, équipements de protection et visibilité. Le minimum légal de 20 h n'est jamais proposé : le volume estimé va de 22 à 30 h. Le cas du titulaire de l'A1 (minimum légal 15 h) attend les questions moto de l'auto-école. Critères et fourchettes provisoires.",
    legalMinimumHours: 20,
    usualRange: "22 à 30 h",
    provisional: true,
    dimensions: DIMENSIONS,
    criteria: criteriaOf({ experience: MOTO_EXPERIENCE, observation: MOTO_OBSERVATION, coordination: MOTO_COORDINATION, apprentissage: LEARNING }),
    accompaniment: null,
    levels: LEVELS,
    // Provisional: the best band starts above the legal minimum, until the client confirms them.
    scoring: bands([
      [75, 22, 24, "2 h par semaine", "environ 2 à 3 mois"],
      [50, 24, 27, "2 à 3 h par semaine", "environ 3 mois"],
      [0, 27, 30, "3 h par semaine", "environ 3 à 4 mois"],
    ]),
  },
  {
    id: "remorque_poids_lourds",
    label: "Remorque (BE) et poids lourds (C, D)",
    categories: ["BE", "C", "D"],
    description:
      "Attelage, gabarit et porte-à-faux, chargement, freinage pneumatique, temps de conduite et de repos, marche arrière avec articulation. Pas de minimum légal : de 10 à 35 h selon l'expérience. Critères provisoires, en attente des questions définitives de l'auto-école.",
    legalMinimumHours: null,
    usualRange: "10 à 35 h selon l'expérience",
    provisional: true,
    dimensions: DIMENSIONS,
    criteria: criteriaOf({ experience: HEAVY_EXPERIENCE, observation: HEAVY_OBSERVATION, coordination: HEAVY_COORDINATION, apprentissage: LEARNING }),
    accompaniment: null,
    levels: LEVELS,
    scoring: bands([
      [75, 10, 15, "4 h par semaine", "environ 3 à 4 semaines"],
      [50, 15, 25, "5 h par semaine", "environ 1 à 2 mois"],
      [0, 25, 35, "6 h par semaine", "environ 2 mois"],
    ]),
  },
];

function templateOf(id: EvaluationTemplateId): EvaluationTemplate {
  const template = TEMPLATES.find((t) => t.id === id);
  if (!template) throw new Error(`Unknown evaluation template ${id}`);
  return template;
}

/** B, AAC and CS students: the template follows the gearbox of the training. */
function templateIdOf(gearbox: TrainingGearbox): EvaluationTemplateId {
  switch (gearbox) {
    case "manuelle":
      return "permis_b";
    case "automatique":
      return "permis_bea";
  }
}

/** AAC and CS add the step « Accompagnement ». */
function needsAccompaniment(training: TrainingProfile): boolean {
  switch (training) {
    case "AAC":
    case "CS":
      return true;
    case "B":
      return false;
  }
}

function templateLabelOf(template: EvaluationTemplate, training: TrainingProfile): string {
  switch (training) {
    case "AAC":
      return `${template.label} · conduite accompagnée`;
    case "CS":
      return `${template.label} · conduite supervisée`;
    case "B":
      return template.label;
  }
}

/** The questionnaire's steps: one per dimension, then « Accompagnement » when the path has it. */
function stepsOf(template: EvaluationTemplate, withAccompaniment: boolean): EvaluationStep[] {
  const steps: EvaluationStep[] = template.dimensions.map((d) => ({
    id: d.id,
    label: d.label,
    stepTitle: d.stepTitle,
    scored: true,
    criteria: template.criteria.filter((c) => c.dimension === d.id),
  }));
  if (withAccompaniment && template.accompaniment) {
    const a = template.accompaniment;
    steps.push({ id: "accompagnement", label: a.label, stepTitle: a.stepTitle, scored: false, criteria: a.criteria });
  }
  return steps;
}

const percentOf = (points: number, max: number) => (max > 0 ? Math.round((points / max) * 100) : 0);

/** About 30 seconds per criterion, rounded up to 5 minutes, 10 minutes at least (28 criteria: 15 min). */
function minutesFor(criteriaCount: number): number {
  return Math.max(10, Math.ceil((criteriaCount * 0.5) / 5) * 5);
}

// ---------------------------------------------------------------------------
// Scoring

/** One chip per weak dimension (« Points d'attention pédagogiques »). */
const ATTENTION: Record<EvaluationDimensionId, string> = {
  experience: "Consacrer la première leçon à l'installation et aux commandes.",
  observation: "Prévoir une progression rassurante et des séances courtes au départ.",
  coordination: "Multiplier les exercices de maniement à allure lente.",
  apprentissage: "Adapter les consignes et vérifier leur compréhension.",
};
const WEAK_PERCENT = 50;
/** The client's prototype shows 2 chips at 49 % (3 dimensions under 50 %). Rule to confirm with him. */
const MAX_ATTENTION_POINTS = 2;
/** Tie-break between equal scores, so that the prototype's 49 % example holds (Observation, then Apprentissage). */
const ATTENTION_PRIORITY: Record<EvaluationDimensionId, number> = { observation: 0, apprentissage: 1, coordination: 2, experience: 3 };

/**
 * The dimensions under 50 %, weakest first, 2 at most; none when every dimension reaches 50 %
 * (the prototype's 61 % result has no « Points d'attention » card).
 */
function attentionPointsOf(dimensions: EvaluationDimensionScore[]): string[] {
  return dimensions
    .filter((d) => d.percent < WEAK_PERCENT)
    .sort((a, b) => a.percent - b.percent || ATTENTION_PRIORITY[a.id] - ATTENTION_PRIORITY[b.id])
    .slice(0, MAX_ATTENTION_POINTS)
    .map((d) => ATTENTION[d.id]);
}

function accompanimentSummary(percent: number): string {
  if (percent >= 75) return "Cadre favorable : l'accompagnateur, les trajets et le véhicule sont prêts pour la conduite accompagnée ou supervisée.";
  if (percent >= 50) return "Cadre à consolider avec l'accompagnateur lors du rendez-vous préalable.";
  return "Cadre à construire : prévoir un échange approfondi avec l'accompagnateur avant le rendez-vous préalable.";
}

/** The band of a global %: the first one it reaches (bands go from the best one). */
function bandOf(template: EvaluationTemplate, percent: number): EvaluationScoringBand {
  return template.scoring.find((b) => percent >= b.minPercent) ?? template.scoring[template.scoring.length - 1];
}

const pointsOfAnswer = (answers: Record<string, EvaluationLevelId>, criterionId: string): number =>
  Object.hasOwn(answers, criterionId) ? (levelOf(answers[criterionId])?.points ?? 0) : 0;

/** Score of a complete set of answers: dimensions, /84, band, plan, attention points, AAC / CS step. */
function computeResult(
  template: EvaluationTemplate,
  withAccompaniment: boolean,
  answers: Record<string, EvaluationLevelId>,
  submittedAt: string,
): EvaluationResult {
  const dimensions = template.dimensions.map((d): EvaluationDimensionScore => {
    const criteria = template.criteria.filter((c) => c.dimension === d.id);
    const points = criteria.reduce((sum, c) => sum + pointsOfAnswer(answers, c.id), 0);
    const maxPoints = criteria.length * MAX_LEVEL_POINTS;
    return { id: d.id, label: d.label, points, maxPoints, percent: percentOf(points, maxPoints) };
  });
  const points = dimensions.reduce((sum, d) => sum + d.points, 0);
  const maxPoints = dimensions.reduce((sum, d) => sum + d.maxPoints, 0);
  const percent = percentOf(points, maxPoints);
  const band = bandOf(template, percent);
  let accompaniment: EvaluationResult["accompaniment"] = null;
  if (withAccompaniment && template.accompaniment) {
    const criteria = template.accompaniment.criteria;
    const accPoints = criteria.reduce((sum, c) => sum + pointsOfAnswer(answers, c.id), 0);
    const accMax = criteria.length * MAX_LEVEL_POINTS;
    const accPercent = percentOf(accPoints, accMax);
    accompaniment = { points: accPoints, maxPoints: accMax, percent: accPercent, summary: accompanimentSummary(accPercent) };
  }
  return {
    submittedAt,
    points,
    maxPoints,
    percent,
    dimensions,
    range: { ...band.range },
    packageHours: band.packageHours,
    plan: { rhythm: band.rhythm, duration: band.duration },
    attentionPoints: attentionPointsOf(dimensions),
    accompaniment,
    legalMinimumHours: template.legalMinimumHours,
  };
}

/** "30–35 h". */
const rangeLabel = (range: { min: number; max: number }) => `${range.min}–${formatHours(range.max)}`;

// ---------------------------------------------------------------------------
// State

/** A submitted attempt, frozen: template and profile as they were, answers, result, then signatures. */
type Attempt = {
  templateId: EvaluationTemplateId;
  training: TrainingProfile;
  withAccompaniment: boolean;
  answers: Record<string, EvaluationLevelId>;
  result: EvaluationResult;
  signature: EvaluationStudentSignature | null;
  validation: EvaluationValidation | null;
  /** Latest « Envoyer / Renvoyer à l'élève » of the validated sheet, then the student's first view / PDF. */
  sentAt: string | null;
  viewedAt: string | null;
  downloadedAt: string | null;
};

type CancelledAttempt = Attempt & { resetAt: string; resetBy: string; reason: string };

/**
 * `current`: null while "a_realiser". `cancelled`: attempts cancelled by a reset, latest first.
 * `invitation`: « Envoyer le questionnaire » (then « Relancer »), cleared by a reset.
 */
type EvaluationRecord = {
  current: Attempt | null;
  cancelled: CancelledAttempt[];
  invitation: { invitedAt: string; remindedAt: string | null } | null;
  /** The questionnaire in progress, saved answer by answer; dropped once submitted. */
  answersDraft?: EvaluationDraft;
  /** The school's grid being filled in (« Brouillon enregistré »), dropped once validated or reset. */
  gridDraft?: SchoolGrid;
  draftVersion?: number;
  /** The grid locked before the student's signature, which turns it into the attempt's validation. */
  lockedGrid?: EvaluationValidation;
};

// A new key for each shape (v5: invitation and hand-over of 23 Dec 2026): records of the previous
// version (still in memory after a hot reload) are ignored instead of being read with the wrong shape.
type EvaluationGlobals = { __aeEvaluationsV5?: WeakMap<TenantState, Map<string, EvaluationRecord>> };
const g = globalThis as unknown as EvaluationGlobals;
/** Records by student id, per school state (a reseeded school starts again from the demo seeds). */
const states = (g.__aeEvaluationsV5 ??= new WeakMap<TenantState, Map<string, EvaluationRecord>>());

function recordsOf(t: TenantState, now: Date): Map<string, EvaluationRecord> {
  let records = states.get(t);
  if (!records) {
    records = new Map();
    states.set(t, records);
    seedEvaluations(t, records, now);
  }
  return records;
}

function recordOf(t: TenantState, studentId: string, now: Date): EvaluationRecord {
  const records = recordsOf(t, now);
  let record = records.get(studentId);
  if (!record) {
    record = { current: null, cancelled: [], invitation: null };
    records.set(studentId, record);
  }
  return record;
}

function statusOf(attempt: Attempt | null): EvaluationStatus {
  if (!attempt) return "a_realiser";
  if (attempt.validation) return "validee";
  return attempt.signature ? "signee" : "terminee";
}

/** The student signed the sheet: contract unlocked, sheet printable, quote can be prepared. */
const isSigned = (status: EvaluationStatus) => status === "signee" || status === "validee";

function trackingOf(record: EvaluationRecord | undefined): EvaluationTracking {
  const attempt = record?.current ?? null;
  return {
    invitedAt: record?.invitation?.invitedAt ?? null,
    remindedAt: record?.invitation?.remindedAt ?? null,
    sentAt: attempt?.sentAt ?? null,
    viewedAt: attempt?.viewedAt ?? null,
    downloadedAt: attempt?.downloadedAt ?? null,
  };
}

/** The template and path of a student: the frozen attempt's, or the profile's while "a_realiser". */
function pathOf(profile: StudentProfile, attempt: Attempt | null) {
  const training = attempt ? attempt.training : profile.training;
  const template = templateOf(attempt ? attempt.templateId : templateIdOf(profile.gearbox));
  const withAccompaniment = attempt ? attempt.withAccompaniment : needsAccompaniment(training) && template.accompaniment !== null;
  const steps = stepsOf(template, withAccompaniment);
  return { template, training, withAccompaniment, steps, criteria: steps.flatMap((s) => s.criteria) };
}

// ---------------------------------------------------------------------------
// Demo seeds (dupont): Jules validated (after a reset), Nina signed and waiting for the school
// (« Devis à préparer »), the others (Léa with the step « Accompagnement », Inès in
// conduite-plus…) still to take it.

/** Answers giving, step by step, these points (0 to 3) to the criteria in order (0 when missing). */
function demoAnswers(steps: EvaluationStep[], points: Partial<Record<EvaluationStepId, number[]>>): Record<string, EvaluationLevelId> {
  return Object.fromEntries(
    steps.flatMap((step) =>
      step.criteria.map((c, i): [string, EvaluationLevelId] => {
        const wanted = points[step.id]?.[i] ?? 0;
        return [c.id, (LEVELS.find((l) => l.points === wanted) ?? LEVELS[0]).id];
      }),
    ),
  );
}

function demoAttempt(s: StudentRecord, points: Partial<Record<EvaluationStepId, number[]>>, submittedAt: Date): Attempt {
  const { template, training, withAccompaniment, steps } = pathOf(s.profile, null);
  const answers = demoAnswers(steps, points);
  return {
    templateId: template.id,
    training,
    withAccompaniment,
    answers,
    result: computeResult(template, withAccompaniment, answers, submittedAt.toISOString()),
    signature: null,
    validation: null,
    sentAt: null,
    viewedAt: null,
    downloadedAt: null,
  };
}

/** A past journal entry, inserted at its place (the journal is newest first). */
function seedAudit(t: TenantState, actor: string, summary: string, at: Date): void {
  const entry = { id: nextId(t, "audit"), at: at.toISOString(), actor, category: "eleves" as const, summary };
  const index = t.audit.findIndex((e) => e.at < entry.at);
  t.audit.splice(index === -1 ? t.audit.length : index, 0, entry);
}

function seedEvaluations(t: TenantState, records: Map<string, EvaluationRecord>, now: Date): void {
  if (t.slug !== "dupont") return;
  const gerant = USERS.find((u) => u.tenantSlug === t.slug && u.role === "gerant");
  const signatory = gerant ? fullName(gerant) : "La direction";

  // Jules (B, manual gearbox): a first attempt answered at random, reset by the gérant, then the
  // real one: 51 / 84 = 61 % → 30–35 h, forfait 35 h; signed by him, validated with 30 h.
  const jules = t.students.get("u-jules");
  if (jules) {
    const first = demoAttempt(
      jules,
      {
        experience: [0, 1, 0, 0, 1, 0, 0],
        observation: [1, 0, 1, 0, 0, 1, 1],
        coordination: [0, 0, 1, 0, 0, 1, 0],
        apprentissage: [1, 0, 0, 1, 0, 1, 0],
      },
      parisTime(now, -40, 18, 20),
    );
    const firstReason = "Questionnaire rempli par erreur : l'élève a cliqué des réponses au hasard en découvrant l'interface.";
    const resetAt = parisTime(now, -39, 9, 40);
    const current = demoAttempt(
      jules,
      {
        experience: [1, 2, 2, 1, 2, 2, 1],
        observation: [3, 2, 3, 2, 2, 2, 3],
        coordination: [1, 2, 2, 1, 1, 1, 3],
        apprentissage: [1, 2, 2, 2, 1, 2, 2],
      },
      parisTime(now, -38, 19, 5),
    );
    const signedAt = parisTime(now, -38, 19, 12);
    current.signature = { name: fullName(jules.profile), signedAt: signedAt.toISOString(), acknowledgement: ACKNOWLEDGEMENT };
    const validatedAt = parisTime(now, -37, 11, 30);
    // School's grid: 17,5 / 28 (Satisfaisant, 25 à 30 h in a manual car); 30 h retained, inside both ranges.
    const julesGrid = demoGrid(
      jules,
      validatedAt,
      {
        mode: "voiture",
        experience: { licence: "aucun", practice: "moins_5", vehicle: "voiture", context: "prive", zone: "non_concerne" },
        qcmWrong: [3, 8, 11],
        scores: [2, 3, 3, 3, 2, 2, 2, 3, 3, 2, 2, 3, 2, 2, 3, 3, 2],
        notes: {
          experience: "Quelques essais sur un parking avec son père, sans circulation.",
          habiletes: "Installation et tenue du volant correctes, démarrages encore hésitants.",
          emotions: "Bonne gestion du stress, se remobilise vite après un calage.",
        },
        hours: 30,
        decision: "accepte",
      },
      false,
    );
    current.validation = validationOf(julesGrid, false, signatory, validatedAt);
    records.set(jules.profile.id, {
      current,
      cancelled: [{ ...first, resetAt: resetAt.toISOString(), resetBy: signatory, reason: firstReason }],
      invitation: null,
    });
    seedAudit(t, signatory, resetSummary(jules, firstReason), resetAt);
    seedAudit(t, fullName(jules.profile), signatureSummary(jules, current), signedAt);
    seedAudit(t, signatory, validationSummary(jules, current, current.validation!), validatedAt);
    // Sent to him the same day; he opened it and saved the PDF that evening.
    const sentAt = parisTime(now, -37, 11, 45);
    current.sentAt = sentAt.toISOString();
    current.viewedAt = parisTime(now, -37, 20, 10).toISOString();
    current.downloadedAt = parisTime(now, -37, 20, 12).toISOString();
    seedAudit(t, signatory, `Fiche d'évaluation de départ envoyée à ${fullName(jules.profile)}`, sentAt);
  }

  // Nina (conduite supervisée, manual gearbox): B grid + step « Accompagnement », 71 / 84 = 85 % →
  // 25–30 h, forfait 30 h; signed two days ago, waiting for the school, no quote yet.
  const nina = t.students.get("s-nina");
  if (nina) {
    const current = demoAttempt(
      nina,
      {
        experience: [3, 3, 2, 2, 3, 3, 3],
        observation: [3, 2, 3, 2, 3, 2, 3],
        coordination: [2, 3, 2, 2, 2, 3, 3],
        apprentissage: [2, 3, 2, 3, 2, 2, 3],
        accompagnement: [3, 2, 2, 3],
      },
      parisTime(now, -2, 20, 15),
    );
    const signedAt = parisTime(now, -2, 20, 22);
    current.signature = { name: fullName(nina.profile), signedAt: signedAt.toISOString(), acknowledgement: ACKNOWLEDGEMENT };
    records.set(nina.profile.id, { current, cancelled: [], invitation: null });
    seedAudit(t, fullName(nina.profile), signatureSummary(nina, current), signedAt);
  }

  // Théa (minor, AAC, manual gearbox, enrolled two days ago): B grid + « Accompagnement », 46 / 84 =
  // 55 % → 30–35 h; signed, then validated yesterday with the school's grid (17,4 / 28) and 30 h
  // retained. More than the cheapest AAC formula (20 h): the contract's hours alert.
  const thea = t.students.get("s-thea");
  if (thea) {
    const current = demoAttempt(
      thea,
      {
        experience: [2, 1, 2, 1, 2, 1, 2],
        observation: [2, 2, 1, 2, 2, 1, 2],
        coordination: [1, 2, 1, 2, 1, 2, 1],
        apprentissage: [2, 2, 2, 1, 2, 2, 2],
        accompagnement: [2, 2, 3, 2],
      },
      parisTime(now, -2, 17, 40),
    );
    const signedAt = parisTime(now, -2, 17, 52);
    current.signature = { name: fullName(thea.profile), signedAt: signedAt.toISOString(), acknowledgement: ACKNOWLEDGEMENT };
    const validatedAt = parisTime(now, -1, 16, 15);
    const theaGrid = demoGrid(
      thea,
      validatedAt,
      {
        mode: "voiture",
        experience: { licence: "aucun", practice: "aucune", vehicle: "aucun", context: "aucun", zone: "non_concerne" },
        qcmWrong: [2, 5, 9, 12],
        scores: [1, 3, 3, 4, 3, 2, 2, 3, 3, 3, 2, 3, 2, 3, 2, 3, 3],
        notes: {
          attitudes: "Très motivée, son père l'accompagnera en conduite accompagnée.",
          habiletes: "Coordination des pédales à travailler.",
          perception: "Bonne observation des usagers, regard encore proche.",
        },
        hours: 30,
        decision: "accepte",
      },
      false,
    );
    current.validation = validationOf(theaGrid, false, signatory, validatedAt);
    records.set(thea.profile.id, { current, cancelled: [], invitation: null });
    seedAudit(t, fullName(thea.profile), signatureSummary(thea, current), signedAt);
    seedAudit(t, signatory, validationSummary(thea, current, current.validation!), validatedAt);
  }

  // Hugo (B, automatic gearbox, enrolled 75 days ago): school's grid 19,8 / 28 (Satisfaisant, 15 à
  // 20 h automatic), 19 h retained; sent to him two days ago, not opened yet.
  const hugo = t.students.get("s-hugo");
  if (hugo) {
    const current = demoAttempt(
      hugo,
      {
        experience: [1, 2, 1, 2, 2, 1, 2],
        observation: [2, 3, 2, 2, 3, 2, 2],
        coordination: [2, 2, 3, 2, 2, 2, 3],
        apprentissage: [3, 2, 2, 3, 2, 2, 2],
      },
      parisTime(now, -74, 18, 30),
    );
    const signedAt = parisTime(now, -74, 18, 41);
    current.signature = { name: fullName(hugo.profile), signedAt: signedAt.toISOString(), acknowledgement: ACKNOWLEDGEMENT };
    const validatedAt = parisTime(now, -72, 10, 20);
    const hugoGrid = demoGrid(
      hugo,
      validatedAt,
      {
        mode: "voiture",
        experience: { licence: "am_b1", practice: "5_20", vehicle: "cyclomoteur", context: "reguliere", zone: "ville" },
        qcmWrong: [3],
        scores: [2, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 2, 3, 3, 2, 3],
        notes: {
          experience: "Scooter en ville depuis deux ans (BSR).",
          perception: "Bonne observation, un peu de précipitation aux intersections.",
        },
        hours: 19,
        decision: "accepte",
      },
      true,
    );
    current.validation = validationOf(hugoGrid, true, signatory, validatedAt);
    const sentAt = parisTime(now, -2, 9, 50);
    current.sentAt = sentAt.toISOString();
    records.set(hugo.profile.id, { current, cancelled: [], invitation: null });
    seedAudit(t, fullName(hugo.profile), signatureSummary(hugo, current), signedAt);
    seedAudit(t, signatory, validationSummary(hugo, current, current.validation!), validatedAt);
    seedAudit(t, signatory, `Fiche d'évaluation de départ envoyée à ${fullName(hugo.profile)}`, sentAt);
  }

  // Sarah (B, manual gearbox): questionnaire answered yesterday evening, her signature is awaited.
  const sarah = t.students.get("s-sarah");
  if (sarah) {
    const current = demoAttempt(
      sarah,
      {
        experience: [0, 1, 1, 0, 1, 1, 0],
        observation: [2, 2, 1, 2, 2, 1, 2],
        coordination: [1, 1, 2, 1, 1, 2, 1],
        apprentissage: [2, 2, 1, 2, 2, 2, 1],
      },
      parisTime(now, -1, 21, 5),
    );
    records.set(sarah.profile.id, { current, cancelled: [], invitation: { invitedAt: parisTime(now, -4, 10, 0).toISOString(), remindedAt: null } });
  }

  // Invited, not taken yet: Léa (reminded yesterday) and Tom.
  const invited: Array<[string, Date, Date | null]> = [
    ["s-lea", parisTime(now, -3, 10, 15), parisTime(now, -1, 9, 30)],
    ["s-tom", parisTime(now, -2, 16, 40), null],
  ];
  for (const [id, invitedAt, remindedAt] of invited) {
    const student = t.students.get(id);
    if (!student) continue;
    records.set(id, { current: null, cancelled: [], invitation: { invitedAt: invitedAt.toISOString(), remindedAt: remindedAt?.toISOString() ?? null } });
    seedAudit(t, signatory, `Invitation envoyée à ${fullName(student.profile)} pour l'évaluation de départ`, invitedAt);
    if (remindedAt) seedAudit(t, signatory, `Relance envoyée à ${fullName(student.profile)} pour l'évaluation de départ`, remindedAt);
  }
}

const isAutomatic = (templateId: EvaluationTemplateId) => TEMPLATE_GEARBOX[templateId] === "automatique";

/** The school's grid prefilled from the student file (« Ces informations orientent l'entretien »). */
function gridPrefill(s: StudentRecord, now: Date): SchoolGrid {
  const grid = emptyGrid();
  const today = dayKey(now.toISOString());
  const instructor = fullName(s.profile.referentInstructor);
  grid.general = {
    ...grid.general,
    mode: "voiture",
    fullName: fullName(s.profile),
    birthDate: s.profile.birthDate.slice(0, 10),
    phone: s.profile.phone,
    email: s.profile.email,
    date: today,
    instructor,
    plannedGearbox: s.profile.gearbox,
    residence: s.profile.address.city,
  };
  grid.decision = { ...grid.decision, validator: instructor, gearbox: s.profile.gearbox, date: today };
  return grid;
}

function gridFormOf(t: TenantState, s: StudentRecord, template: EvaluationTemplate, record: EvaluationRecord | undefined, now: Date): SchoolGridForm {
  return {
    automatic: isAutomatic(template.id),
    provisional: template.provisional,
    instructors: t.staff.instructors.map(fullName),
    prefill: record?.gridDraft ? parseGrid(record.gridDraft) : gridPrefill(s, now),
    draftVersion: record?.draftVersion ?? 0,
  };
}

/** « Valider et verrouiller »: the checked grid, its result and the decision. */
function validationOf(grid: SchoolGrid, automatic: boolean, validatedBy: string, validatedAt: Date): EvaluationValidation {
  const d = grid.decision;
  return {
    validatedAt: validatedAt.toISOString(),
    validatedBy,
    finalHours: Number(d.hours),
    gearbox: d.gearbox as TrainingGearbox,
    candidateDecision: optionLabel(DECISION_OPTIONS, d.candidate),
    decisionDate: d.date,
    exceptionReason: d.exception ? d.reason : null,
    grid: structuredClone(grid),
    result: gridResult(grid, automatic),
  };
}

/** A complete demo grid: the prefill, the answers given, the notes and the decision. */
function demoGrid(
  s: StudentRecord,
  at: Date,
  fill: { mode: string; experience: SchoolGrid["experience"]; qcmWrong: number[]; scores: number[]; notes: Record<string, string>; hours: number; decision: string },
  automatic: boolean,
): SchoolGrid {
  const grid = gridPrefill(s, at);
  grid.general.mode = fill.mode;
  grid.experience = fill.experience;
  for (const q of qcmFor(automatic)) grid.qcm[q.id] = fill.qcmWrong.includes(q.number) ? (q.answer === "A" ? "B" : "A") : q.answer;
  GRID_DOMAINS.flatMap((d) => d.items).forEach((item, index) => (grid.scores[item.id] = fill.scores[index] ?? 3));
  grid.notes = fill.notes;
  grid.decision = { ...grid.decision, hours: String(fill.hours), candidate: fill.decision, analysed: true };
  return grid;
}

function signatureSummary(s: StudentRecord, attempt: Attempt): string {
  return `Fiche d'évaluation de départ signée par l'élève (${fullName(s.profile)}) : estimation ${rangeLabel(attempt.result.range)}, forfait ${formatHours(attempt.result.packageHours)} · contrat déverrouillé`;
}

function validationSummary(s: StudentRecord, attempt: Attempt | null, v: EvaluationValidation): string {
  const estimate = attempt ? `, estimation ${rangeLabel(attempt.result.range)}` : "";
  const waiting = attempt?.signature ? "" : " · signature de l'élève attendue";
  return `Évaluation de départ validée et verrouillée (${fullName(s.profile)}) : ${formatHours(v.finalHours)} retenues${estimate} · grille de l'école ${formatGridScore(v.result.total)} / ${v.result.max}${waiting}`;
}

function resetSummary(s: StudentRecord, reason: string): string {
  return `Évaluation de départ réinitialisée (${fullName(s.profile)}) — motif : ${reason}`;
}

// ---------------------------------------------------------------------------
// Views

/**
 * The view of an evaluation, shared by the student space and the staff (who add their own fields
 * and their own `quote`). Student-facing callers pass it through `forStudent`.
 */
function studentView(tenantSlug: string, s: StudentRecord, record: EvaluationRecord | undefined, sheetHref: string, now: Date): StartingEvaluation {
  const attempt = record?.current ?? null;
  const { template, training, withAccompaniment, steps } = pathOf(s.profile, attempt);
  const status = statusOf(attempt);
  const signed = isSigned(status);
  const accompanimentCount = withAccompaniment ? (template.accompaniment?.criteria.length ?? 0) : 0;
  return {
    status,
    templateId: template.id,
    templateLabel: templateLabelOf(template, training),
    withAccompaniment,
    steps: status === "a_realiser" ? structuredClone(steps) : [],
    levels: structuredClone(LEVELS),
    criteriaCount: template.criteria.length,
    accompanimentCount,
    dimensionsCount: template.dimensions.length,
    // The scored criteria only, like the client's prototype (« 10 à 15 min » for his AAC student):
    // the intro names the few accompaniment questions apart.
    estimatedMinutes: minutesFor(template.criteria.length),
    result: attempt ? structuredClone(attempt.result) : null,
    acknowledgementText: ACKNOWLEDGEMENT,
    studentSignature: attempt?.signature ? { ...attempt.signature } : null,
    validation: attempt?.validation ? structuredClone(attempt.validation) : null,
    contract: { unlocked: signed },
    sheetHref: signed ? sheetHref : null,
    quote: attempt && signed ? studentQuoteOf(tenantSlug, s.profile.id, attempt, now) : null,
    tracking: trackingOf(record),
    draft: null,
  };
}

/** The student never sees the legal minimum (« jamais 20 h »): the API leaves it out of their view. */
function forStudent(view: StartingEvaluation): StartingEvaluation {
  const validation = view.validation && { ...view.validation, grid: withoutHealth(view.validation.grid) };
  return view.result ? { ...view, validation, result: { ...view.result, legalMinimumHours: null } } : view;
}

function answersOf(criteria: EvaluationCriterion[], answers: Record<string, EvaluationLevelId>): EvaluationAnswer[] {
  return criteria.flatMap((c): EvaluationAnswer[] => {
    const level = Object.hasOwn(answers, c.id) ? levelOf(answers[c.id]) : undefined;
    if (!level) return [];
    return [{ criterionId: c.id, number: c.number, label: c.label, dimension: c.dimension, level: level.id, levelLabel: level.label, points: level.points }];
  });
}

function cancelledView(attempt: CancelledAttempt): EvaluationResetAttempt {
  return {
    submittedAt: attempt.result.submittedAt,
    percent: attempt.result.percent,
    range: { ...attempt.result.range },
    packageHours: attempt.result.packageHours,
    signedAt: attempt.signature?.signedAt ?? null,
    validatedAt: attempt.validation?.validatedAt ?? null,
    finalHours: attempt.validation?.finalHours ?? null,
    resetAt: attempt.resetAt,
    resetBy: attempt.resetBy,
    reason: attempt.reason,
  };
}

/** The quotes prepared from this attempt (« Préparer le devis »), latest first: never the student's other quotes. */
function attemptQuotes(tenantSlug: string, studentId: string, attempt: Attempt | null, now: Date) {
  if (!attempt) return [];
  return readStudentQuotes(tenantSlug, studentId, now).filter((q) => q.evaluationAttempt === attempt.result.submittedAt);
}

/** The evaluation's quote in progress (else its latest one) and whether one must be prepared. */
function quoteStateOf(tenantSlug: string, studentId: string, attempt: Attempt | null, now: Date) {
  const quotes = attemptQuotes(tenantSlug, studentId, attempt, now);
  const inProgress = quotes.find((q) => QUOTES_IN_PROGRESS.includes(q.status)) ?? null;
  const latest = inProgress ?? quotes[0] ?? null;
  const quote: EvaluationQuoteInfo | null = latest ? { number: latest.number, status: latest.status, title: latest.title, issuedAt: latest.issuedAt } : null;
  return { quote, hasQuote: inProgress !== null, quoteToPrepare: isSigned(statusOf(attempt)) && inProgress === null };
}

/** The evaluation's quote once sent to the student: the one in progress, else the latest one. */
function studentQuoteOf(tenantSlug: string, studentId: string, attempt: Attempt, now: Date): EvaluationStudentQuote | null {
  const sent = attemptQuotes(tenantSlug, studentId, attempt, now).filter((q) => q.sentAt !== null);
  const quote = sent.find((q) => QUOTES_IN_PROGRESS.includes(q.status)) ?? sent[0] ?? null;
  return quote ? { number: quote.number, status: quote.status, issuedAt: quote.issuedAt, signedAt: quote.signedAt } : null;
}

/** To validate first (signed), then waiting for the student's signature, to take, validated. */
const STATUS_ORDER: Record<EvaluationStatus, number> = { signee: 0, terminee: 1, a_realiser: 2, validee: 3 };

// ---------------------------------------------------------------------------
// Reads

/** Status of a student's evaluation; "a_realiser" for a student without one (or unknown). */
export function readEvaluationStatus(tenantSlug: string, studentId: string, now: Date): EvaluationStatus {
  const t = tenantState(tenantSlug, now);
  return statusOf(recordsOf(t, now).get(studentId)?.current ?? null);
}

/** The school locked its grid before the student's questionnaire or signature. */
export function hasLockedGrid(tenantSlug: string, studentId: string, now: Date): boolean {
  return recordsOf(tenantState(tenantSlug, now), now).get(studentId)?.lockedGrid !== undefined;
}

/** The signed-in student's evaluation: the questionnaire while "a_realiser", then the locked result. */
export function readStartingEvaluation(userId: string, now: Date): StartingEvaluation {
  const { t, s } = studentContext(userId, now);
  const record = recordsOf(t, now).get(s.profile.id);
  const draft = record?.answersDraft ? structuredClone(record.answersDraft) : null;
  return { ...forStudent(studentView(t.slug, s, record, STUDENT_SHEET_HREF, now)), draft };
}

/**
 * The attempt a quote prepared now from the student's evaluation is linked to (its submission
 * time), or null when the student has not signed the sheet ("a_realiser", "terminee").
 */
export function readQuotableEvaluationAttempt(tenantSlug: string, studentId: string, now: Date): string | null {
  const t = tenantState(tenantSlug, now);
  const attempt = recordsOf(t, now).get(studentId)?.current ?? null;
  return attempt && isSigned(statusOf(attempt)) ? attempt.result.submittedAt : null;
}

/** The student of one of the instructor's lessons, or null when the lesson is not theirs. */
export function readInstructorLessonStudentId(tenantSlug: string, instructorId: string, lessonId: string, now: Date): string | null {
  const t = tenantState(tenantSlug, now);
  const lesson = t.lessons.find((l) => l.id === lessonId && l.instructor?.id === instructorId);
  return lesson && t.students.has(lesson.studentId) ? lesson.studentId : null;
}

/**
 * The evaluation of a lesson's student for the instructor (PWA moniteur): status, estimate,
 * dimensions and attention points, the school's validation. Null when the lesson is not the
 * instructor's. No balance, no quote, no answers in detail. `validationForm` (with the legal
 * minimum, a bound of the retained hours) only when the instructor may validate: "eleves.gerer"
 * granted by the gérant, and the student signed.
 */
export function readInstructorEvaluation(
  tenantSlug: string,
  instructorId: string,
  lessonId: string,
  permissions: Permission[],
  now: Date,
): InstructorEvaluation | null {
  const t = tenantState(tenantSlug, now);
  const studentId = readInstructorLessonStudentId(tenantSlug, instructorId, lessonId, now);
  const s = studentId ? t.students.get(studentId) : undefined;
  if (!s) return null;
  return instructorEvaluationView(t, s, permissions, now);
}

/**
 * The same view for a student of the instructor's Bureau (« Mes élèves »). The caller checks that
 * the student is one of the instructor's active students. Null for an unknown student.
 */
export function readInstructorStudentEvaluation(
  tenantSlug: string,
  studentId: string,
  permissions: Permission[],
  now: Date,
): InstructorEvaluation | null {
  const t = tenantState(tenantSlug, now);
  const s = t.students.get(studentId);
  return s ? instructorEvaluationView(t, s, permissions, now) : null;
}

function instructorEvaluationView(t: TenantState, s: StudentRecord, permissions: Permission[], now: Date): InstructorEvaluation {
  const record = recordsOf(t, now).get(s.profile.id);
  const attempt = record?.current ?? null;
  const { template, training } = pathOf(s.profile, attempt);
  const result = attempt?.result ?? null;
  const validation = attempt?.validation ?? null;
  const status = statusOf(attempt);
  const canValidate = permissions.includes("eleves.gerer") && status === "signee";
  return {
    student: { firstName: s.profile.firstName, lastName: s.profile.lastName },
    status,
    templateLabel: templateLabelOf(template, training),
    result: result
      ? {
          submittedAt: result.submittedAt,
          points: result.points,
          maxPoints: result.maxPoints,
          percent: result.percent,
          dimensions: structuredClone(result.dimensions),
          range: { ...result.range },
          packageHours: result.packageHours,
          attentionPoints: [...result.attentionPoints],
        }
      : null,
    signedAt: attempt?.signature?.signedAt ?? null,
    validation: validation
      ? {
          validatedAt: validation.validatedAt,
          validatedBy: validation.validatedBy,
          finalHours: validation.finalHours,
          gearbox: validation.gearbox,
          candidateDecision: validation.candidateDecision,
          result: structuredClone(validation.result),
        }
      : null,
    validationForm: canValidate && result ? gridFormOf(t, s, template, record, now) : null,
  };
}

/**
 * « Heures évaluées » (M3): the hours retained at the school's validation, else the package of the
 * result (estimate), else null while the student has not submitted the questionnaire.
 */
export function readEvaluatedHours(
  tenantSlug: string,
  studentId: string,
  now: Date,
): { hours: number; source: "validation" | "estimation" } | null {
  const t = tenantState(tenantSlug, now);
  const record = recordsOf(t, now).get(studentId);
  const attempt = record?.current ?? null;
  const validation = attempt?.validation ?? record?.lockedGrid;
  if (validation) return { hours: validation.finalHours, source: "validation" };
  if (!attempt) return null;
  return { hours: attempt.result.packageHours, source: "estimation" };
}

/**
 * What the training contract attaches (C5): the validated evaluation (retained hours, validation
 * day, practical score), else the signed sheet (estimated package, signature day), else null. Also
 * the status, so the contract can tell why nothing is attached.
 */
export function readContractEvaluationSource(
  tenantSlug: string,
  studentId: string,
  now: Date,
): {
  status: EvaluationStatus;
  attached: { source: "validation" | "estimation"; hours: number; at: string; practical: { points: number; max: number } | null; evaluator: string; support: EvaluationSupport | null } | null;
} {
  const t = tenantState(tenantSlug, now);
  const attempt = recordsOf(t, now).get(studentId)?.current ?? null;
  const status = statusOf(attempt);
  if (!attempt || !isSigned(status)) return { status, attached: null };
  if (attempt.validation) {
    const v = attempt.validation;
    return { status, attached: { source: "validation", hours: v.finalHours, at: v.validatedAt, practical: { points: Math.round(v.result.total * 10) / 10, max: v.result.max }, evaluator: v.grid.general.instructor || v.validatedBy, support: EVALUATION_SUPPORTS.find((s) => s === v.grid.general.support) ?? null } };
  }
  return { status, attached: { source: "estimation", hours: attempt.result.packageHours, at: attempt.signature!.signedAt, practical: null, evaluator: "", support: null } };
}

/**
 * One student's evaluation for the staff: path, answers detail, cancelled attempts, quote. The
 * flags combine the caller's `permissions` with the status. Null when the student does not exist
 * in this school.
 */
export function readStaffEvaluation(tenantSlug: string, studentId: string, permissions: Permission[], now: Date): StaffEvaluation | null {
  const t = tenantState(tenantSlug, now);
  const s = t.students.get(studentId);
  if (!s) return null;
  const record = recordsOf(t, now).get(studentId);
  const attempt = record?.current ?? null;
  const view = studentView(tenantSlug, s, record, staffSheetHref(studentId), now);
  const { template, steps, criteria } = pathOf(s.profile, attempt);
  const canQuote = permissions.includes("administratif.gerer");
  const quotes = quoteStateOf(tenantSlug, studentId, attempt, now);
  return {
    ...view,
    now: now.toISOString(),
    student: { id: s.profile.id, firstName: s.profile.firstName, lastName: s.profile.lastName, licence: s.profile.licence },
    template: structuredClone(template),
    steps: structuredClone(steps),
    answers: attempt ? answersOf(criteria, attempt.answers) : [],
    previousAttempts: (record?.cancelled ?? []).map(cancelledView),
    gridForm: gridFormOf(t, s, template, record, now),
    lockedGrid: record?.lockedGrid ? structuredClone(record.lockedGrid) : null,
    canValidate: permissions.includes("eleves.gerer") && view.status !== "validee" && !record?.lockedGrid,
    canReset: permissions.includes("evaluations.reinitialiser") && (view.status !== "a_realiser" || record?.lockedGrid !== undefined),
    canPrepareQuote: canQuote && isSigned(view.status),
    quote: canQuote ? quotes.quote : null,
    quoteToPrepare: quotes.quoteToPrepare,
    canInvite: permissions.includes("eleves.gerer") && view.status === "a_realiser",
    canSend: permissions.includes("eleves.gerer") && view.status === "validee",
  };
}

/** Every active student's evaluation (to validate first), with the template library. */
export function readEvaluationsOverview(tenantSlug: string, now: Date): EvaluationsOverview {
  const t = tenantState(tenantSlug, now);
  const records = recordsOf(t, now);
  const rows = [...t.students.values()]
    .filter((s) => !s.profile.archived)
    .map((s): EvaluationsOverviewRow => {
      const record = records.get(s.profile.id);
      const attempt = record?.current ?? null;
      const { template, training, withAccompaniment } = pathOf(s.profile, attempt);
      const status = statusOf(attempt);
      const { hasQuote, quoteToPrepare } = quoteStateOf(tenantSlug, s.profile.id, attempt, now);
      const locked = attempt?.validation ?? record?.lockedGrid;
      return {
        studentId: s.profile.id,
        firstName: s.profile.firstName,
        lastName: s.profile.lastName,
        templateId: template.id,
        templateLabel: templateLabelOf(template, training),
        withAccompaniment,
        status,
        submittedAt: attempt?.result.submittedAt ?? null,
        signedAt: attempt?.signature?.signedAt ?? null,
        percent: attempt?.result.percent ?? null,
        range: attempt ? { ...attempt.result.range } : null,
        packageHours: attempt?.result.packageHours ?? null,
        validatedAt: attempt?.validation?.validatedAt ?? null,
        finalHours: attempt?.validation?.finalHours ?? null,
        saved: locked ? { date: locked.grid.general.date, instructor: locked.grid.general.instructor, hours: locked.finalHours, gearbox: locked.gearbox } : null,
        hasDraft: record?.gridDraft !== undefined,
        sheetHref: isSigned(status) ? staffSheetHref(s.profile.id) : null,
        hasQuote,
        quoteToPrepare,
        tracking: trackingOf(record),
      };
    });
  rows.sort((a, b) => {
    if (a.status !== b.status) return STATUS_ORDER[a.status] - STATUS_ORDER[b.status];
    switch (a.status) {
      case "signee":
        return (a.signedAt ?? "").localeCompare(b.signedAt ?? "");
      case "terminee":
        return (a.submittedAt ?? "").localeCompare(b.submittedAt ?? "");
      case "validee":
        return (b.validatedAt ?? "").localeCompare(a.validatedAt ?? "");
      case "a_realiser":
        return a.lastName.localeCompare(b.lastName, "fr") || a.firstName.localeCompare(b.firstName, "fr");
    }
  });
  return { now: now.toISOString(), rows, templates: readEvaluationTemplates() };
}

/** The template library (read-only), sent with the overview. */
function readEvaluationTemplates(): EvaluationTemplate[] {
  return structuredClone(TEMPLATES);
}

// ---------------------------------------------------------------------------
// Quote suggestion (« Préparer le devis »)

type FormulaFamily = "B" | "moto" | "lourd";

const TEMPLATE_FAMILY: Record<EvaluationTemplateId, FormulaFamily> = {
  permis_b: "B",
  permis_bea: "B",
  moto_a1_a2: "moto",
  remorque_poids_lourds: "lourd",
};

const TEMPLATE_GEARBOX: Record<EvaluationTemplateId, TrainingGearbox | null> = {
  permis_b: "manuelle",
  permis_bea: "automatique",
  moto_a1_a2: null,
  remorque_poids_lourds: null,
};

const normalizeText = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

/**
 * What a catalogue formula is for. Since the structured catalogue (30 Nov 2026) the training, the
 * gearbox and the driving hours come from its fields (tracks, gearbox, lines marked « Conduite »);
 * only the licence family (moto, remorque / poids lourds) is still read from the name. A formula
 * that is not a training package (no track: an extra hour) is read as B; null hours: no driving line.
 */
function formulaTraits(formula: CatalogueFormula) {
  const name = normalizeText(formula.name);
  const lessons = formula.lines.filter((l) => l.driving);
  const text = `${name} ${lessons.map((l) => normalizeText(l.label)).join(" ")}`;
  const hours = formula.drivingHours > 0 ? formula.drivingHours : null;
  const gearbox: TrainingGearbox | null = formula.gearbox;
  const family: FormulaFamily = /\bmoto\b|\ba[12]\b/.test(text) ? "moto" : /remorque|poids lourds?|\bbe\b|permis (?:c|d)\b/.test(text) ? "lourd" : "B";
  const training: TrainingProfile = formula.tracks[0] ?? "B";
  return { family, training, gearbox, hours };
}

/** Legal minimum of the licence a formula is for (B manual 20 h, BEA 13 h, moto 20 h); null when unknown or none. */
function formulaLegalMinimum(traits: ReturnType<typeof formulaTraits>): number | null {
  const template = TEMPLATES.find((t) => TEMPLATE_FAMILY[t.id] === traits.family && TEMPLATE_GEARBOX[t.id] === traits.gearbox);
  return template?.legalMinimumHours ?? null;
}

/** 0: same training; 1: the other accompanied one (AAC ↔ CS: both have the rendez-vous préalable); 2: otherwise. */
function trainingDistance(a: TrainingProfile, b: TrainingProfile): number {
  if (a === b) return 0;
  return needsAccompaniment(a) && needsAccompaniment(b) ? 1 : 2;
}

/**
 * The catalogue formula for the student's package: the one matching the licence, the training
 * (B, AAC, CS), the gearbox and the hours (the hours retained at validation, else the package of
 * the result); else the closest one (same criteria in that order, a CS student falling back on
 * the AAC formulas, then the nearest hours, the larger one on a tie). Null until the student
 * signed, or without any formula with driving lessons.
 */
export function readEvaluationQuoteSuggestion(tenantSlug: string, studentId: string, now: Date): EvaluationQuoteSuggestion | null {
  const t = tenantState(tenantSlug, now);
  const s = t.students.get(studentId);
  if (!s) return null;
  const attempt = recordsOf(t, now).get(studentId)?.current ?? null;
  if (!attempt || !isSigned(statusOf(attempt))) return null;
  const target = {
    family: TEMPLATE_FAMILY[attempt.templateId],
    training: attempt.training,
    gearbox: TEMPLATE_GEARBOX[attempt.templateId],
    hours: attempt.validation?.finalHours ?? attempt.result.packageHours,
  };
  const candidates = readFormulaCatalogue(tenantSlug, now).filter((formula) => formula.active).flatMap((formula) => {
    const traits = formulaTraits(formula);
    if (traits.hours === null || traits.hours <= 0) return [];
    const hours = traits.hours;
    const legalMinimum = formulaLegalMinimum(traits);
    const key = [
      traits.family === target.family ? 0 : 1,
      trainingDistance(traits.training, target.training),
      traits.gearbox === target.gearbox ? 0 : 1,
      Math.abs(hours - target.hours),
      hours < target.hours ? 1 : 0,
    ];
    return [{ formula, hours, key, atLegalMinimum: legalMinimum !== null && hours <= legalMinimum }];
  });
  if (candidates.length === 0) return null;
  // Formulas that fit: same licence and gearbox, the closest training (a CS student falls back on
  // the AAC formulas only without any CS one), from the low end of the estimate up, never the minimum.
  const fitting = candidates.filter((c) => c.key[0] === 0 && c.key[2] === 0 && !c.atLegalMinimum);
  const closestTraining = Math.min(...fitting.map((c) => c.key[1]));
  const lowest = Math.min(attempt.result.range.min, target.hours);
  const matching = fitting.filter((c) => c.key[1] === closestTraining && c.key[1] < 2 && c.hours >= lowest);
  const compare = (a: number[], b: number[]) => {
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i];
    return 0;
  };
  // The first best one in the catalogue's order.
  const best = candidates.reduce((winner, c) => (compare(c.key, winner.key) < 0 ? c : winner));
  const guardian = s.profile.isMinor && s.profile.legalGuardian !== null;
  return {
    formulaId: best.formula.id,
    formulaName: best.formula.name,
    packageHours: target.hours,
    formulaHours: best.hours,
    exact: best.key.every((k) => k === 0),
    title: guardian ? `${best.formula.name} — ${fullName(s.profile)}` : best.formula.name,
    matchingFormulaIds: matching.map((c) => c.formula.id),
    legalMinimumFormulaIds: candidates.filter((c) => c.atLegalMinimum).map((c) => c.formula.id),
  };
}

// ---------------------------------------------------------------------------
// Printable sheet

/** The school's identity as printed on its documents (header and legal footer of the sheet). */
function schoolIssuer(tenantSlug: string, now: Date): BillingIssuer {
  const identity = readSchoolIdentity(tenantSlug, now);
  return {
    legalName: identity.legalName,
    legalForm: identity.legalForm,
    shareCapital: identity.shareCapital,
    quality: identity.quality,
    registration: identity.registration,
    siret: identity.siret,
    vatNumber: identity.vatNumber,
    approvalNumber: identity.approvalNumber,
    address: { ...identity.address },
    email: identity.email,
    phone: identity.phone,
    logoUrl: identity.logoUrl,
    certifications: identity.certifications.map((c) => ({ ...c })),
    defaultVatRate: identity.defaultVatRate,
    footerText: identity.footerText,
  };
}

/**
 * The printable sheet of the student, also annexed to the contract; null until the student signed it
 * (or when the student does not exist). Never the health data; the legal minimum for the staff only.
 */
export function readEvaluationBilan(tenantSlug: string, studentId: string, now: Date, forStaff = false): EvaluationBilan | null {
  const profile = tenantState(tenantSlug, now).students.get(studentId)?.profile;
  const view = readStaffEvaluation(tenantSlug, studentId, [], now);
  if (!profile || !view?.result || !view.studentSignature) return null;
  return {
    templateLabel: view.templateLabel,
    withAccompaniment: view.withAccompaniment,
    criteriaCount: view.criteriaCount,
    result: forStaff ? view.result : { ...view.result, legalMinimumHours: null },
    studentSignature: view.studentSignature,
    // « Elles ne figurent jamais sur la fiche imprimée ».
    validation: view.validation && { ...view.validation, grid: withoutHealth(view.validation.grid) },
    steps: view.steps,
    answers: view.answers,
    levels: view.levels,
    student: {
      firstName: profile.firstName,
      lastName: profile.lastName,
      birthDate: profile.birthDate,
      licence: profile.licence,
      office: profile.office,
      enrolledAt: profile.enrolledAt,
    },
    school: schoolIssuer(tenantSlug, now),
  };
}

// ---------------------------------------------------------------------------
// Mutations

/**
 * The answers given so far, saved as the student goes (« reprendre » on any device). Added to those
 * already saved: an older tab never erases an answer given elsewhere. Unknown criteria and levels
 * are ignored. Code "deja_terminee" once submitted.
 */
export function writeEvaluationDraft(userId: string, input: unknown, now: Date): ActionResult {
  const { t, s } = studentContext(userId, now);
  const record = recordOf(t, s.profile.id, now);
  if (record.current) return { ok: false, code: "deja_terminee", error: "Votre évaluation est déjà terminée." };
  const { steps, criteria } = pathOf(s.profile, null);
  const objectOf = (value: unknown) => (typeof value === "object" && value !== null ? value : {}) as Record<string, unknown>;
  const stepOf = (value: unknown) => (Number.isInteger(value) ? Math.min(Math.max(value as number, 0), steps.length - 1) : 0);
  const draft = objectOf(input);
  const sent = objectOf(draft.answers);
  const answers = { ...record.answersDraft?.answers };
  for (const c of criteria) {
    const level = Object.hasOwn(sent, c.id) ? levelOf(String(sent[c.id])) : undefined;
    if (level) answers[c.id] = level.id;
  }
  record.answersDraft = { step: stepOf(draft.step), reached: Math.max(stepOf(draft.reached), record.answersDraft?.reached ?? 0), answers };
  return { ok: true };
}

function numbersList(numbers: number[]): string {
  if (numbers.length === 1) return String(numbers[0]);
  return `${numbers.slice(0, -1).join(", ")} et ${numbers[numbers.length - 1]}`;
}

/**
 * « Calculer mon estimation », after a confirmation dialog: irreversible. Every criterion of the
 * path must have one of the 4 levels (`answers`: criterion id → level id). Codes "deja_terminee"
 * (already submitted) and "incomplet" (fieldErrors keyed by the missing criterion ids; `error`
 * says how many and which numbers).
 */
export function writeSubmitEvaluation(
  userId: string,
  answers: Record<string, string>,
  now: Date,
): ActionResult<{ evaluation: StartingEvaluation }> {
  const { t, s } = studentContext(userId, now);
  const record = recordOf(t, s.profile.id, now);
  if (record.current) {
    return {
      ok: false,
      code: "deja_terminee",
      error: "Votre évaluation est déjà terminée : elle ne peut plus être modifiée. En cas de problème, contactez votre auto-école.",
    };
  }
  const { template, training, withAccompaniment, criteria } = pathOf(s.profile, null);
  const kept: Record<string, EvaluationLevelId> = {};
  const fieldErrors: Record<string, string> = {};
  const missing: number[] = [];
  for (const c of criteria) {
    const value = answers !== null && typeof answers === "object" && Object.hasOwn(answers, c.id) ? answers[c.id] : undefined;
    const level = typeof value === "string" ? levelOf(value) : undefined;
    if (level) {
      kept[c.id] = level.id;
    } else {
      fieldErrors[c.id] = "Choisissez une réponse.";
      missing.push(c.number);
    }
  }
  if (missing.length > 0) {
    const count = missing.length > 1 ? `${missing.length} questions` : "1 question";
    return {
      ok: false,
      code: "incomplet",
      error: `Répondez encore à ${count} (${missing.length > 1 ? "questions" : "question"} ${numbersList(missing)}).`,
      fieldErrors,
    };
  }
  record.current = {
    templateId: template.id,
    training,
    withAccompaniment,
    answers: kept,
    result: computeResult(template, withAccompaniment, kept, now.toISOString()),
    signature: null,
    validation: null,
    sentAt: null,
    viewedAt: null,
    downloadedAt: null,
  };
  delete record.answersDraft;
  return { ok: true, data: { evaluation: forStudent(studentView(t.slug, s, record, STUDENT_SHEET_HREF, now)) } };
}

/**
 * Case, accents, apostrophes (typewriter or typographic: iOS turns ' into ’), ligatures, hyphens
 * and extra spaces do not matter: "lea  FONTAINE" matches "Léa Fontaine", "D’Almeida" matches
 * "D'Almeida" and "Coeur" matches "Cœur". Contract for the backend: apply the same rule.
 */
function normalizeName(value: string): string {
  return normalizeText(value)
    .replace(/['’‘ʼ`´]/g, "")
    .replace(/œ/g, "oe")
    .replace(/æ/g, "ae")
    .replace(/ß/g, "ss")
    .replace(/[-‐‑–]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * « Signer et valider » (student): only from "terminee". The typed name must be the student's
 * first and last name (either order; case, accents, hyphens and extra spaces ignored) and the
 * acknowledgement must be ticked. Timestamped, logged in the audit journal; the contract is then
 * unlocked and the sheet printable. Codes "etat" (not submitted yet), "deja_signee" (signed or
 * validated), "invalide" (fieldErrors "fullName", "acknowledged").
 */
export function writeSignEvaluation(
  userId: string,
  input: EvaluationSignatureInput,
  now: Date,
): ActionResult<{ evaluation: StartingEvaluation }> {
  const { t, s } = studentContext(userId, now);
  const attempt = recordsOf(t, now).get(s.profile.id)?.current ?? null;
  if (!attempt) {
    return { ok: false, code: "etat", error: "Terminez d'abord votre évaluation : la fiche se signe une fois vos réponses enregistrées." };
  }
  if (attempt.signature) {
    return { ok: false, code: "deja_signee", error: "Votre fiche d'évaluation est déjà signée : elle ne peut plus être modifiée." };
  }
  const fieldErrors: Record<string, string> = {};
  const typed = typeof input?.fullName === "string" ? input.fullName : "";
  const name = fullName(s.profile);
  if (!typed.trim()) {
    fieldErrors.fullName = "Tapez votre prénom et votre nom pour signer.";
  } else if (typed.length > SIGNATURE_NAME_MAX) {
    fieldErrors.fullName = `${SIGNATURE_NAME_MAX} caractères au maximum.`;
  } else {
    const accepted = [`${s.profile.firstName} ${s.profile.lastName}`, `${s.profile.lastName} ${s.profile.firstName}`].map(normalizeName);
    if (!accepted.includes(normalizeName(typed))) {
      fieldErrors.fullName = `Le nom tapé ne correspond pas à celui de votre dossier (${name}). Tapez votre prénom puis votre nom.`;
    }
  }
  if (input?.acknowledged !== true) {
    fieldErrors.acknowledged = "Cochez la case pour confirmer que vous avez pris connaissance de l'estimation et de votre libre choix de forfait.";
  }
  if (Object.keys(fieldErrors).length > 0) {
    return { ok: false, code: "invalide", error: "Vérifiez les champs signalés.", fieldErrors };
  }
  attempt.signature = { name, signedAt: now.toISOString(), acknowledgement: ACKNOWLEDGEMENT };
  logAudit(t, name, "eleves", signatureSummary(s, attempt), now);
  const record = recordOf(t, s.profile.id, now);
  if (record.lockedGrid) {
    attempt.validation = record.lockedGrid;
    delete record.lockedGrid;
  }
  return { ok: true, data: { evaluation: forStudent(studentView(t.slug, s, recordsOf(t, now).get(s.profile.id), STUDENT_SHEET_HREF, now)) } };
}

/**
 * « Valider et verrouiller » (student file or tablet; rights checked by the API layer): the school's
 * grid of 8 domains (checkGrid of src/lib/school-grid.ts: every required field, the 7 notes, the
 * QCM, the decision; under the legal minimum, the exception and its reason). At any time, once:
 * before the student's signature it is kept locked and becomes the validation when they sign (the
 * contract waits for that signature). A correction goes through « Réinitialiser l'évaluation ».
 * Logged in the audit journal. Codes "introuvable", "etat", "invalide" (fieldErrors keyed by field path).
 */
export function writeValidateEvaluation(
  tenantSlug: string,
  studentId: string,
  input: EvaluationValidationInput,
  actorName: string,
  now: Date,
): ActionResult<{ validation: EvaluationValidation }> {
  const t = tenantState(tenantSlug, now);
  const s = t.students.get(studentId);
  if (!s) return { ok: false, code: "introuvable", error: "Élève introuvable." };
  const record = recordOf(t, studentId, now);
  const attempt = record.current;
  if (attempt?.validation || record.lockedGrid) return { ok: false, code: "etat", error: "Cette évaluation est déjà validée et verrouillée." };

  const grid = parseGrid(input);
  const automatic = isAutomatic(pathOf(s.profile, attempt).template.id);
  const fieldErrors = checkGrid(grid, automatic, "all");
  if (Object.keys(fieldErrors).length > 0) {
    return { ok: false, code: "invalide", error: "Quelques informations sont encore nécessaires.", fieldErrors };
  }
  const validation = validationOf(grid, automatic, actorName, now);
  if (attempt?.signature) attempt.validation = validation;
  else record.lockedGrid = validation;
  delete record.gridDraft;
  logAudit(t, actorName, "eleves", validationSummary(s, attempt, validation), now);
  return { ok: true, data: { validation: structuredClone(validation) } };
}

/** The school's grid as typed so far, unchecked, until it is locked (whether the student signed or not). */
export function writeGridDraft(tenantSlug: string, studentId: string, input: unknown, now: Date): ActionResult {
  const t = tenantState(tenantSlug, now);
  if (!t.students.has(studentId)) return { ok: false, code: "introuvable", error: "Élève introuvable." };
  const record = recordOf(t, studentId, now);
  if (record.current?.validation || record.lockedGrid) return { ok: false, code: "etat", error: "Cette évaluation est déjà validée et verrouillée." };
  record.gridDraft = parseGrid(input);
  return { ok: true };
}

/** « Effacer le brouillon »: back to the grid prefilled from the student's file. A locked grid is not a draft. */
export function writeEraseGridDraft(tenantSlug: string, studentId: string, now: Date): ActionResult {
  const t = tenantState(tenantSlug, now);
  if (!t.students.has(studentId)) return { ok: false, code: "introuvable", error: "Élève introuvable." };
  const record = recordOf(t, studentId, now);
  if (!record.gridDraft) return { ok: false, code: "etat", error: "Cette évaluation n'a pas de brouillon à effacer." };
  dropGridDraft(record);
  return { ok: true };
}

function dropGridDraft(record: EvaluationRecord) {
  delete record.gridDraft;
  record.draftVersion = (record.draftVersion ?? 0) + 1;
}

/**
 * « Réinitialiser l'évaluation » (rights checked by the API layer): from "terminee", "signee" or
 * "validee", the student takes it again. The attempt is kept as cancelled and the reset is logged
 * with its reason. While "a_realiser", it only reopens a locked grid, back to a draft to correct. Codes "introuvable", "etat", "invalide" (fieldErrors "reason": 5 to 500 characters).
 */
export function writeResetEvaluation(tenantSlug: string, studentId: string, reason: string, actorName: string, now: Date): ActionResult {
  const t = tenantState(tenantSlug, now);
  const s = t.students.get(studentId);
  if (!s) return { ok: false, code: "introuvable", error: "Élève introuvable." };
  const record = recordOf(t, studentId, now);
  const attempt = record.current;
  const locked = record.lockedGrid;
  if (!attempt && !locked) {
    return { ok: false, code: "etat", error: `${s.profile.firstName} n'a pas encore passé son évaluation : il n'y a rien à réinitialiser.` };
  }
  const text = typeof reason === "string" ? reason.replace(/\s+/g, " ").trim() : "";
  if (text.length < REASON_MIN || text.length > REASON_MAX) {
    return {
      ok: false,
      code: "invalide",
      error: "Vérifiez les champs signalés.",
      fieldErrors: {
        reason: text.length < REASON_MIN ? "Indiquez le motif de la réinitialisation (5 caractères au moins)." : "500 caractères au maximum.",
      },
    };
  }
  delete record.lockedGrid;
  dropGridDraft(record);
  if (attempt) {
    record.cancelled.unshift({ ...attempt, validation: attempt.validation ?? locked ?? null, resetAt: now.toISOString(), resetBy: actorName, reason: text });
    record.current = null;
    record.invitation = null;
  } else if (locked) record.gridDraft = { ...locked.grid, decision: { ...locked.grid.decision, analysed: false } };
  logAudit(t, actorName, "eleves", resetSummary(s, text), now);
  return { ok: true };
}

/**
 * « Envoyer le questionnaire », then « Relancer » (rights checked by the API layer): only while
 * "a_realiser". A message in the student's mailbox points to « Évaluation de départ »; a reminder
 * never creates a second attempt. Logged in the audit journal. Codes "introuvable", "etat".
 */
export function writeInviteEvaluation(tenantSlug: string, studentId: string, actorName: string, now: Date): ActionResult<{ reminded: boolean }> {
  const t = tenantState(tenantSlug, now);
  const s = t.students.get(studentId);
  if (!s) return { ok: false, code: "introuvable", error: "Élève introuvable." };
  const record = recordOf(t, studentId, now);
  if (record.current) {
    return { ok: false, code: "etat", error: `${s.profile.firstName} a déjà passé son évaluation de départ : il n'y a plus d'invitation à envoyer.` };
  }
  const reminded = record.invitation !== null;
  const at = now.toISOString();
  record.invitation = reminded ? { invitedAt: record.invitation!.invitedAt, remindedAt: at } : { invitedAt: at, remindedAt: null };
  notifyStudent(
    t,
    studentId,
    reminded ? "Rappel : votre évaluation de départ vous attend" : "Votre évaluation de départ vous attend",
    "Votre auto-école vous invite à passer votre évaluation de départ depuis votre espace : menu « Évaluation de départ », environ 15 minutes. Vous signerez ensuite votre fiche.",
    now,
  );
  logAudit(t, actorName, "eleves", `${reminded ? "Relance" : "Invitation"} envoyée à ${fullName(s.profile)} pour l'évaluation de départ`, now);
  return { ok: true, data: { reminded } };
}

/**
 * « Envoyer à l'élève », then « Renvoyer à l'élève » (rights checked by the API layer): the
 * validated sheet, already in the student's « Mes documents », announced by a message. Only from
 * "validee". Logged in the audit journal. Codes "introuvable", "etat".
 */
export function writeSendEvaluationSheet(tenantSlug: string, studentId: string, actorName: string, now: Date): ActionResult<{ resent: boolean }> {
  const t = tenantState(tenantSlug, now);
  const s = t.students.get(studentId);
  if (!s) return { ok: false, code: "introuvable", error: "Élève introuvable." };
  const attempt = recordsOf(t, now).get(studentId)?.current ?? null;
  if (statusOf(attempt) !== "validee" || !attempt) {
    return { ok: false, code: "etat", error: "La fiche s'envoie une fois validée par l'auto-école." };
  }
  const resent = attempt.sentAt !== null;
  attempt.sentAt = now.toISOString();
  notifyStudent(
    t,
    studentId,
    "Votre fiche d'évaluation de départ",
    "Votre auto-école vous a transmis votre fiche d'évaluation de départ validée. Retrouvez-la et téléchargez-la dans « Mes documents ».",
    now,
  );
  logAudit(t, actorName, "eleves", `Fiche d'évaluation de départ ${resent ? "renvoyée" : "envoyée"} à ${fullName(s.profile)}`, now);
  return { ok: true, data: { resent } };
}

/**
 * The student opened their sheet ("vue") or asked for its PDF ("telechargee"): only the first time
 * counts. Ignored before the signature (no sheet yet).
 */
export function writeEvaluationSheetEvent(userId: string, event: "vue" | "telechargee", now: Date): void {
  const { t, s } = studentContext(userId, now);
  const attempt = recordsOf(t, now).get(s.profile.id)?.current ?? null;
  if (!attempt || !isSigned(statusOf(attempt))) return;
  const at = now.toISOString();
  attempt.viewedAt ??= at;
  if (event === "telechargee") attempt.downloadedAt ??= at;
}
