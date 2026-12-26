// The school's grid of the starting evaluation (« Fiche d'évaluation de départ · REMC », version 2
// of the client's demo video, 8 domains): labels, options, items, the QCM of domain 3, the score out
// of 28 and the checks of each domain. Domain 1 is not scored; the 7 others are out of 4: one note
// (experience), the QCM (good answers / questions × 4), or the average of their items. The total is
// never rounded before display (17,33 shows « 17,3 »).
//
// Not shown in the client's documents, set on 23 Dec 2026: the level thresholds out of 28, the options
// of « Décision du candidat », the end of the « Zone habituelle d'évolution » list, the QCM answer key,
// descriptor 3 of the experience and the generic descriptor 4. Still missing: the moto, BE, C and D grids.
//
// The API applies these rules (the mock imports this file); the screens use them live. Pure: safe on
// the client and the server.

import type { SchoolGrid, SchoolGridLevel, SchoolGridResult, TrainingGearbox } from "@/lib/types";

export type GridOption = { value: string; label: string };
export type GridItem = { id: string; label: string; hint?: string };
export type GridDomain = {
  id: string;
  number: number;
  label: string;
  /** Name and subtitle in the step list, the tiles and the scores. */
  short: string;
  summary: string;
  title: string;
  intro: string;
  /** Rated items (1 to 4); the experience has one note, the QCM and domain 1 none. */
  items: GridItem[];
  notes?: { label: string; placeholder?: string };
};

const options = (...labels: Array<[string, string]>): GridOption[] => labels.map(([value, label]) => ({ value, label }));

export const MODE_OPTIONS = options(["voiture", "Conduite en situation"], ["simulateur", "Simulateur"], ["ordinateur", "Ordinateur"]);
/** New records keep practical method separate from the digital device. MODE_OPTIONS also reads legacy "ordinateur" entries. */
export const METHOD_OPTIONS = options(["voiture", "Conduite en situation"], ["simulateur", "Simulateur"]);
export const SUPPORT_OPTIONS = options(["tablette", "Tablette"], ["ordinateur", "Ordinateur / PC"]);
export const PLANNED_GEARBOX_OPTIONS = options(["non_decidee", "Pas encore décidée"], ["manuelle", "Boîte manuelle"], ["automatique", "Boîte automatique"]);
export const RETAINED_GEARBOX_OPTIONS = options(["manuelle", "Boîte manuelle"], ["automatique", "Boîte automatique"]);
export const LICENCE_OPTIONS = options(["aucun", "Aucun"], ["am_b1", "AM ou B1"], ["a", "A1, A2 ou A"], ["autre", "Autre catégorie"]);
export const PRACTICE_OPTIONS = options(["aucune", "Aucune pratique"], ["moins_5", "Moins de 5 heures"], ["5_20", "5 à 20 heures"], ["plus_20", "Plus de 20 heures"]);
export const VEHICLE_OPTIONS = options(["aucun", "Aucun"], ["cyclomoteur", "Cyclomoteur ou quadricycle"], ["moto", "Moto"], ["voiture", "Voiture"]);
export const CONTEXT_OPTIONS = options(["aucun", "Aucun"], ["prive", "Terrain privé"], ["accompagne", "Accompagné et encadré"], ["reguliere", "Pratique régulière autorisée"]);
// shortcut: the client's list continues after « Ville » (not visible in the video), « Autre » stands for the rest until he sends it.
export const ZONE_OPTIONS = options(["non_concerne", "Non concerné"], ["ville", "Ville"], ["autre", "Autre (à préciser)"]);
// shortcut: never shown in the video, to replace if the client sends his own options.
export const DECISION_OPTIONS = options(["accepte", "Accepte la proposition"], ["reflechit", "Souhaite réfléchir"], ["refuse", "Refuse la proposition"]);

export const GRID_DESCRIPTORS: Record<number, string> = {
  1: "Non acquis ou très insuffisant, aide constante nécessaire",
  2: "Fragile, résultat partiel avec plusieurs aides",
  3: "Satisfaisant, résultat correct avec une aide ponctuelle",
  4: "Acquis, résultat correct en autonomie, sans aide",
};
export const EXPERIENCE_DESCRIPTORS: Record<number, string> = {
  1: "Aucune expérience",
  2: "Pratique occasionnelle, privée ou accompagnée",
  3: "Pratique régulière, accompagnée ou encadrée",
  4: "Pratique régulière et autonome d'une voiture",
};

export const GRID_DOMAINS: GridDomain[] = [
  {
    id: "general",
    number: 1,
    label: "Renseignements d'ordre général",
    short: "Renseignements généraux",
    summary: "Identité, cadre et situation réglementaire",
    title: "Identifier le candidat et préparer l'évaluation",
    intro: "Ces informations orientent l'entretien mais ne génèrent aucun score.",
    items: [],
  },
  {
    id: "experience",
    number: 2,
    label: "Expérience de la conduite",
    short: "Expérience de conduite",
    summary: "Pratique antérieure et note du moniteur",
    title: "Repérer les acquis déjà présents",
    intro: "Permis possédés, véhicules conduits et contexte réel de pratique.",
    items: [{ id: "experience", label: "Note de l'expérience" }],
    notes: { label: "Précisions du candidat", placeholder: "Décrire les véhicules, la fréquence, les conditions et le niveau d'autonomie." },
  },
  {
    id: "theorie",
    number: 3,
    label: "Connaissances théoriques",
    short: "Connaissances théoriques",
    summary: "12 questions sur le véhicule",
    title: "Comprendre le fonctionnement du véhicule",
    intro: "Douze questions, trois réponses possibles, une seule bonne réponse.",
    items: [],
  },
  {
    id: "attitudes",
    number: 4,
    label: "Attitudes",
    short: "Attitudes",
    summary: "Sécurité et motivation",
    title: "Sécurité et engagement dans l'apprentissage",
    intro: "Le moniteur conduit l'entretien et positionne chaque comportement.",
    items: [
      { id: "attitudes.partage", label: "Sensibilité au partage de l'espace routier" },
      { id: "attitudes.adaptation", label: "Capacité à adapter son comportement au contexte" },
      { id: "attitudes.motivation", label: "Motivation personnelle et choix réfléchi" },
      { id: "attitudes.disponibilite", label: "Disponibilité pour un apprentissage régulier" },
    ],
    notes: { label: "Éléments issus de l'entretien" },
  },
  {
    id: "habiletes",
    number: 5,
    label: "Habiletés",
    short: "Habiletés",
    summary: "Installation, départs et direction",
    title: "Coordonner et synchroniser les gestes",
    intro: "Exercices hors circulation, après démonstration commentée si nécessaire.",
    items: [
      { id: "habiletes.installation", label: "Installation au poste de conduite", hint: "Le poste est volontairement déréglé. L'élève s'installe en autonomie sur invitation." },
      { id: "habiletes.departs", label: "Cinq départs et arrêts", hint: "Terrain plat, coordination embrayage, accélérateur et frein." },
      { id: "habiletes.volant", label: "Maniement du volant", hint: "Slalom non matérialisé, sans les pédales, avec le regard précédant la trajectoire." },
    ],
    notes: { label: "Observations sur les gestes" },
  },
  {
    id: "comprehension",
    number: 6,
    label: "Compréhension et mémorisation",
    short: "Compréhension",
    summary: "Assimilation et mémorisation",
    title: "Recevoir, retenir et restituer une procédure",
    intro: "L'observation s'effectue pendant les exercices d'habileté.",
    items: [
      { id: "comprehension.explications", label: "Compréhension des explications et démonstrations" },
      { id: "comprehension.restitution", label: "Restitution ordonnée des cinq opérations départ-arrêt" },
    ],
    notes: { label: "Les cinq opérations restituées par l'élève", placeholder: "Noter la séquence citée, les oublis et l'aide éventuellement apportée." },
  },
  {
    id: "perception",
    number: 7,
    label: "Perception",
    short: "Perception",
    summary: "Observation en circulation",
    title: "Observer et s'orienter en circulation",
    intro: "Exercice de 15 à 20 minutes. Le formateur conserve la maîtrise des pédales.",
    items: [
      { id: "perception.trajectoire", label: "Sens de la trajectoire et du gabarit" },
      { id: "perception.observation", label: "Observation de l'environnement et des usagers" },
      { id: "perception.orientation", label: "Orientation selon la signalisation" },
      { id: "perception.regard", label: "Direction et anticipation du regard" },
    ],
    notes: { label: "Observations en circulation" },
  },
  {
    id: "emotions",
    number: 8,
    label: "Maîtrise émotionnelle",
    short: "Maîtrise émotionnelle",
    summary: "Réactions et crispations",
    title: "Observer les réactions pendant toute l'évaluation",
    intro: "Les paroles, gestes et crispations sont appréciés dans leur contexte.",
    items: [
      { id: "emotions.stabilite", label: "Stabilité des réactions et capacité à poursuivre la tâche" },
      { id: "emotions.souplesse", label: "Souplesse gestuelle et absence de crispation" },
      { id: "emotions.remobilisation", label: "Capacité à se remobiliser après une erreur" },
    ],
    notes: { label: "Manifestations observées", placeholder: "Noter les réactions sans jugement : verbalisation, gestes, respiration, crispations et récupération." },
  },
];

export const PERCEPTION_PROTOCOL = [
  "Allure normale en ville et sur route",
  "4 à 5 choix selon la signalisation",
  "4 à 5 choix avec panneaux directionnels",
  "Verbalisation précoce des éléments utiles",
];

export type QcmQuestion = { id: string; number: number; theme: string; question: string; choices: GridOption[]; answer: string };

const qcm = (number: number, theme: string, question: string, a: string, b: string, c: string, answer: "A" | "B" | "C"): QcmQuestion => ({
  id: `q${number}`,
  number,
  theme,
  question,
  choices: options(["A", a], ["B", b], ["C", c]),
  answer,
});

// shortcut: no answer key in the client's documents, this one follows from the questions; to correct if he sends his.
export const QCM: QcmQuestion[] = [
  qcm(1, "Direction", "Sur une voiture particulière, quelles roues orientent principalement le véhicule ?", "Les roues avant", "Les roues arrière", "Les quatre roues dans tous les cas", "A"),
  qcm(2, "Direction", "Si l'assistance de direction ne fonctionne plus, que se passe-t-il généralement ?", "Le volant se bloque", "La direction devient plus dure", "Le véhicule freine seul", "B"),
  qcm(3, "Direction", "Pour garder une bonne maîtrise du volant, la position conseillée des mains est proche de…", "6 h 30", "9 h 15", "12 h 00", "B"),
  qcm(4, "Boîte de vitesses", "Que signifie le point mort ?", "Aucun rapport ne transmet l'effort du moteur", "Le frein moteur est maximal", "La marche arrière est engagée", "A"),
  qcm(5, "Boîte de vitesses", "Rétrograder permet notamment…", "D'augmenter le frein moteur", "De supprimer l'adhérence", "D'éteindre les feux stop", "A"),
  qcm(6, "Boîte de vitesses", "Le choix du rapport dépend principalement…", "De la couleur du véhicule", "De la vitesse et de l'effort demandé", "Du nombre de passagers uniquement", "B"),
  qcm(7, "Embrayage", "Quel est le rôle principal de l'embrayage ?", "Relier ou séparer progressivement le moteur et la transmission", "Actionner les essuie-glaces", "Bloquer les roues arrière", "A"),
  qcm(8, "Embrayage", "Un patinage prolongé de l'embrayage provoque surtout…", "Une économie de carburant", "Une usure et un échauffement", "Une recharge de la batterie", "B"),
  qcm(9, "Embrayage", "Un moteur peut caler au démarrage lorsque…", "La pédale d'embrayage est relâchée trop vite", "Le clignotant est activé", "Le frein à main est totalement desserré", "A"),
  qcm(10, "Freinage", "La pédale de frein commande principalement…", "Le frein de service", "Le frein de stationnement", "L'embrayage", "A"),
  qcm(11, "Freinage", "Le système ABS sert principalement à…", "Empêcher le blocage des roues lors d'un freinage appuyé", "Réduire toujours la distance de freinage", "Accélérer automatiquement", "A"),
  qcm(12, "Freinage", "Sur chaussée mouillée, la distance de freinage est généralement…", "Plus courte", "Identique", "Plus longue", "C"),
];

/** BEA (automatic gearbox): without the gearbox and clutch series (questions 4 to 9). */
export const qcmFor = (automatic: boolean): QcmQuestion[] => (automatic ? QCM.filter((q) => q.number < 4 || q.number > 9) : QCM);

export const GRID_MAX = 28;
/** Legal minimum of driving hours by gearbox; below, an exception with its reason. */
export const LEGAL_MINIMUM: Record<TrainingGearbox, number> = { manuelle: 20, automatique: 13 };
export const MAX_GRID_HOURS = 80;
// shortcut: 17,3 = Satisfaisant is the client's only sample, to adjust if he sends his thresholds.
export const LEVEL_THRESHOLDS = { satisfaisant: 14, bon: 21 };
export const LEVEL_LABELS: Record<SchoolGridLevel, string> = { faible: "Faible", satisfaisant: "Satisfaisant", bon: "Bon" };
/** Training ranges by level (client's PDF « Évaluation de départ »). */
const LEVEL_HOURS: Record<SchoolGridLevel, Record<TrainingGearbox, { min: number; max: number | null }>> = {
  faible: { manuelle: { min: 30, max: null }, automatique: { min: 20, max: null } },
  satisfaisant: { manuelle: { min: 25, max: 30 }, automatique: { min: 15, max: 20 } },
  bon: { manuelle: { min: 25, max: 30 }, automatique: { min: 15, max: 20 } },
};

export const TEXT_MAX = 120;
export const NOTE_MAX = 1000;
const PHONE = /^\+?[\d\s.()-]{9,20}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** « 17,3 » (one decimal at most). */
export const formatGridScore = (value: number) => value.toLocaleString("fr-FR", { maximumFractionDigits: 1 });

/** « 25 à 30 h » / « 30 h et plus ». */
export const hoursRangeLabel = (range: { min: number; max: number | null }) => (range.max === null ? `${range.min} h et plus` : `${range.min} à ${range.max} h`);

export function emptyGrid(): SchoolGrid {
  return {
    general: {
      fullName: "",
      birthDate: "",
      phone: "",
      email: "",
      date: "",
      instructor: "",
      mode: "",
      support: "",
      plannedGearbox: "",
      vehicle: "",
      schooling: "",
      occupation: "",
      nationality: "",
      residence: "",
      otherLicence: false,
      cancelledLicence: false,
      foreignLicence: false,
      priorHours: "",
      visionCorrection: false,
      medicalVisit: false,
      languageSupport: false,
      accommodation: false,
      observations: "",
    },
    // As in the client's video: « no experience » until the instructor says otherwise.
    experience: { licence: "aucun", practice: "aucune", vehicle: "aucun", context: "aucun", zone: "non_concerne" },
    qcm: {},
    scores: {},
    notes: {},
    decision: { validator: "", gearbox: "", hours: "", candidate: "", date: "", exception: false, reason: "", analysed: false },
  };
}

/** The grid without the health and sensory data (« jamais sur la fiche imprimée », never for the student). */
export function withoutHealth(grid: SchoolGrid): SchoolGrid {
  return { ...grid, general: { ...grid.general, visionCorrection: false, medicalVisit: false, languageSupport: false, accommodation: false, observations: "" } };
}

const average = (values: number[]) => (values.length ? values.reduce((sum, v) => sum + v, 0) / values.length : 0);
const isScore = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 4;

/** The score of the 7 rated domains, the level and both training ranges, from what is filled in (missing notes count 0). */
export function gridResult(grid: SchoolGrid, automatic: boolean): SchoolGridResult {
  const questions = qcmFor(automatic);
  const correct = questions.filter((q) => grid.qcm[q.id] === q.answer).length;
  const domains = GRID_DOMAINS.filter((d) => d.id !== "general").map((d) => ({
    id: d.id,
    label: d.short,
    score: d.id === "theorie" ? (questions.length ? (correct / questions.length) * 4 : 0) : average(d.items.map((i) => (isScore(grid.scores[i.id]) ? grid.scores[i.id] : 0))),
  }));
  const total = domains.reduce((sum, d) => sum + d.score, 0);
  const level: SchoolGridLevel = total > LEVEL_THRESHOLDS.bon ? "bon" : total >= LEVEL_THRESHOLDS.satisfaisant ? "satisfaisant" : "faible";
  const themes = [...new Set(questions.map((q) => q.theme))].map((label) => {
    const inTheme = questions.filter((q) => q.theme === label);
    return { label, correct: inTheme.filter((q) => grid.qcm[q.id] === q.answer).length, count: inTheme.length };
  });
  return {
    total,
    max: GRID_MAX,
    level,
    domains,
    qcm: { correct, count: questions.length, themes },
    // The video names two strong points while four domains are at 3: the two best, in the order of the grid.
    strengths: domains.filter((d) => d.score >= 3).sort((a, b) => b.score - a.score).slice(0, 2).map((d) => d.label),
    hours: { manuelle: { ...LEVEL_HOURS[level].manuelle }, automatique: { ...LEVEL_HOURS[level].automatique } },
  };
}

/** « Volume retenu » proposed: the middle of the range, rounded down (25 à 30 h gives 27 in the client's video); "" without a gearbox. */
export function suggestedHours(grid: SchoolGrid, automatic: boolean): string {
  const { gearbox } = grid.decision;
  if (gearbox !== "manuelle" && gearbox !== "automatique") return "";
  const { min, max } = gridResult(grid, automatic).hours[gearbox];
  return String(Math.floor((min + (max ?? min)) / 2));
}

const REQUIRED = "Champ obligatoire.";
const CHOOSE = "Choisissez une réponse.";
const NOTE = "Choisissez une note de 1 à 4.";
const known = (list: GridOption[], value: string) => list.some((o) => o.value === value);

/**
 * The errors of one domain ("general"…"emotions", "decision"), or of the whole grid ("all"), keyed
 * by field path ("general.phone", "scores.attitudes.partage", "qcm.q4", "decision.hours"…).
 */
export function checkGrid(grid: SchoolGrid, automatic: boolean, scope: string): Record<string, string> {
  const errors: Record<string, string> = {};
  const inScope = (id: string) => scope === "all" || scope === id;
  const g = grid.general;
  if (inScope("general")) {
    if (!g.fullName.trim()) errors["general.fullName"] = REQUIRED;
    if (!DAY.test(g.birthDate)) errors["general.birthDate"] = "Indiquez la date de naissance.";
    if (!g.phone.trim()) errors["general.phone"] = REQUIRED;
    else if (!PHONE.test(g.phone.trim()) || g.phone.replace(/\D/g, "").length < 9) errors["general.phone"] = "Numéro de téléphone invalide : vérifiez les chiffres saisis.";
    if (!g.email.trim()) errors["general.email"] = REQUIRED;
    else if (!EMAIL.test(g.email.trim())) errors["general.email"] = "Adresse e-mail invalide : vérifiez la saisie (exemple : prenom.nom@exemple.fr).";
    if (!DAY.test(g.date)) errors["general.date"] = "Indiquez la date de l'évaluation.";
    if (!g.instructor.trim()) errors["general.instructor"] = REQUIRED;
    if (!known(MODE_OPTIONS, g.mode)) errors["general.mode"] = CHOOSE;
    if (!known(SUPPORT_OPTIONS, g.support)) errors["general.support"] = CHOOSE;
    if (!known(PLANNED_GEARBOX_OPTIONS, g.plannedGearbox)) errors["general.plannedGearbox"] = CHOOSE;
    if (g.priorHours.trim() && !/^\d{1,3}$/.test(g.priorHours.trim())) errors["general.priorHours"] = "Nombre d'heures entier, ou laissez vide.";
  }
  for (const domain of GRID_DOMAINS) {
    if (!inScope(domain.id)) continue;
    for (const item of domain.items) if (!isScore(grid.scores[item.id])) errors[`scores.${item.id}`] = NOTE;
    if (domain.id === "theorie") for (const q of qcmFor(automatic)) if (!["A", "B", "C"].includes(grid.qcm[q.id] ?? "")) errors[`qcm.${q.id}`] = "Choisissez une réponse à cette question.";
  }
  if (inScope("decision")) {
    const d = grid.decision;
    if (!d.validator.trim()) errors["decision.validator"] = REQUIRED;
    if (!known(RETAINED_GEARBOX_OPTIONS, d.gearbox)) errors["decision.gearbox"] = CHOOSE;
    const hours = /^\d{1,3}$/.test(d.hours.trim()) ? Number(d.hours.trim()) : null;
    const minimum = known(RETAINED_GEARBOX_OPTIONS, d.gearbox) ? LEGAL_MINIMUM[d.gearbox as TrainingGearbox] : null;
    if (hours === null || hours < 1 || hours > MAX_GRID_HOURS) errors["decision.hours"] = `Indiquez un nombre d'heures entier, de 1 à ${MAX_GRID_HOURS} h.`;
    else if (minimum !== null && hours < minimum && !d.exception) errors["decision.hours"] = `En dessous du minimum réglementaire de ${minimum} h : cochez l'exception et indiquez son motif.`;
    if (!known(DECISION_OPTIONS, d.candidate)) errors["decision.candidate"] = CHOOSE;
    if (!DAY.test(d.date)) errors["decision.date"] = "Indiquez la date de la décision.";
    if (d.exception && !d.reason.trim()) errors["decision.reason"] = "Le motif de l'exception est obligatoire.";
    if (!d.analysed) errors["decision.analysed"] = "Cochez la case après avoir analysé les résultats avec le candidat.";
  }
  return errors;
}

const text = (value: unknown, max = TEXT_MAX) => (typeof value === "string" ? value.trim().slice(0, max) : "");
const flag = (value: unknown) => value === true;
const record = (value: unknown): Record<string, unknown> => (typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {});

/** A grid read from a request or a device: unknown keys dropped, texts trimmed and bounded, notes kept only when valid. */
export function parseGrid(value: unknown): SchoolGrid {
  const source = record(value);
  const g = record(source.general);
  const e = record(source.experience);
  const d = record(source.decision);
  const grid = emptyGrid();
  for (const key of Object.keys(grid.general) as Array<keyof SchoolGrid["general"]>) {
    const raw = g[key];
    (grid.general as Record<string, unknown>)[key] = typeof grid.general[key] === "boolean" ? flag(raw) : text(raw, key === "observations" ? NOTE_MAX : TEXT_MAX);
  }
  // Older drafts stored "Ordinateur" in the method field. Preserve that information as the
  // support, and leave the method empty for the professional to choose rather than guessing it.
  if (grid.general.mode === "ordinateur") {
    grid.general.mode = "";
    if (!grid.general.support) grid.general.support = "ordinateur";
  }
  for (const key of Object.keys(grid.experience) as Array<keyof SchoolGrid["experience"]>) grid.experience[key] = text(e[key]);
  const answers = record(source.qcm);
  for (const q of QCM) if (["A", "B", "C"].includes(text(answers[q.id]))) grid.qcm[q.id] = text(answers[q.id]);
  const scores = record(source.scores);
  for (const item of GRID_DOMAINS.flatMap((x) => x.items)) if (isScore(scores[item.id])) grid.scores[item.id] = scores[item.id] as number;
  const notes = record(source.notes);
  for (const domain of GRID_DOMAINS) if (domain.notes && text(notes[domain.id], NOTE_MAX)) grid.notes[domain.id] = text(notes[domain.id], NOTE_MAX);
  grid.decision = {
    validator: text(d.validator),
    gearbox: text(d.gearbox),
    hours: text(d.hours, 3),
    candidate: text(d.candidate),
    date: text(d.date, 10),
    exception: flag(d.exception),
    reason: text(d.reason, NOTE_MAX),
    analysed: flag(d.analysed),
  };
  return grid;
}

/** The label of an option value, or the value itself. */
export const optionLabel = (list: GridOption[], value: string) => list.find((o) => o.value === value)?.label ?? value;
