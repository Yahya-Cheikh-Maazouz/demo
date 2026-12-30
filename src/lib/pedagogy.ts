// Pedagogical rules of the instructor space (« Bureau » on the PC, « Terrain » on the tablet), client
// feedback of 23 Nov 2026: REMC sub-competencies and their 4 levels, quick observation tags, schema
// templates and tools, the official mock-exam grid (31 points + E), the field cancellation reasons.
//
// The API applies these rules (the mock imports this file); the screens use them for live previews
// (« 25,5 / 31 points », C1 %…) and labels. Pure: safe on the client and the server, no mock import.

import type {
  CompetenceStatus,
  FieldCancelReason,
  FieldSignature,
  FieldSigner,
  Filiere,
  MockExamCriterionId,
  RemcCode,
  RemcLevel,
  SchemaTemplateId,
  SchemaTool,
  TrainingGearbox,
  TrainingProfile,
} from "@/lib/types";

// ---------------------------------------------------------------------------
// Filière (licence track shown on every card: B, B78, AAC, CS)

/** B in an automatic car is « B78 »; AAC and CS keep their name whatever the gearbox. */
export function filiereOf(training: TrainingProfile, gearbox: TrainingGearbox): Filiere {
  if (training === "B") return gearbox === "automatique" ? "B78" : "B";
  return training;
}

/** Long label of a filière (cards, side panels). */
export const FILIERE_LABELS: Record<Filiere, string> = {
  B: "Permis B (boîte manuelle)",
  B78: "Permis B78 (boîte auto)",
  AAC: "Conduite accompagnée (AAC)",
  CS: "Conduite supervisée (CS)",
};

// ---------------------------------------------------------------------------
// REMC: C1 to C4, each with 3 to 5 sub-competencies rated 0 to 3

/** The 4-level scale of a sub-competency, in order. Never show the level by its colour only. */
export const REMC_LEVELS: ReadonlyArray<{ level: RemcLevel; label: string }> = [
  { level: 0, label: "Non abordé" },
  { level: 1, label: "En cours" },
  { level: 2, label: "À consolider" },
  { level: 3, label: "Acquis" },
];

export const REMC_MAX_LEVEL: RemcLevel = 3;

export function remcLevelLabel(level: RemcLevel): string {
  return REMC_LEVELS[level]?.label ?? "Non abordé";
}

export function isRemcLevel(value: unknown): value is RemcLevel {
  return value === 0 || value === 1 || value === 2 || value === 3;
}

/**
 * A sub-competency of the grid. `gearbox`: only in the grid of students training on that gearbox
 * (the gearbox items of C1 differ between manual and automatic, like the client's tablet screens).
 */
export type RemcSkillDefinition = { id: string; label: string; gearbox?: TrainingGearbox };

export type RemcCompetenceDefinition = {
  code: RemcCode;
  /** Short label, the same as the livret's competences (« Maîtriser le véhicule »). */
  label: string;
  /** Title of the tablet grid (« Maîtriser le maniement du véhicule »). */
  title: string;
  skills: RemcSkillDefinition[];
};

/** Labels of the client's tablet (« Séance & livret REMC »), 24 Nov 2026. Ids are stable: never rename one. */
export const REMC_COMPETENCES: ReadonlyArray<RemcCompetenceDefinition> = [
  {
    code: "C1",
    label: "Maîtriser le véhicule",
    title: "Maîtriser le maniement du véhicule",
    skills: [
      { id: "c1-installation", label: "Installation au poste de conduite & commandes" },
      { id: "c1-demarrage", label: "Démarrage en côte et dosage embrayage / frein", gearbox: "manuelle" },
      { id: "c1-vitesses", label: "Utilisation de la boîte de vitesses & rétrogradage", gearbox: "manuelle" },
      { id: "c1-dosage-auto", label: "Dosage accélération / freinage (boîte auto)", gearbox: "automatique" },
      { id: "c1-manoeuvres", label: "Manœuvres en marche arrière (créneau / bataille)" },
    ],
  },
  {
    code: "C2",
    label: "Appréhender la route",
    title: "Appréhender la route et circuler en sécurité",
    skills: [
      { id: "c2-information", label: "Prise d'information & signalisation verticale / horizontale" },
      { id: "c2-positionnement", label: "Positionnement sur la chaussée en agglomération" },
      { id: "c2-priorites", label: "Intersections et priorités à droite" },
      { id: "c2-giratoires", label: "Franchissement des giratoires à plusieurs voies" },
      { id: "c2-allure", label: "Adaptation de l'allure aux zones à visibilité réduite" },
    ],
  },
  {
    code: "C3",
    label: "Partager la route",
    title: "Circuler dans des conditions difficiles & partager la route",
    skills: [
      { id: "c3-distances", label: "Distances de sécurité & freinage d'urgence" },
      { id: "c3-voie-rapide", label: "Insertion, circulation et sortie sur voie rapide" },
      { id: "c3-vulnerables", label: "Partage avec les usagers vulnérables (vélos, piétons)" },
      { id: "c3-meteo", label: "Conduite par pluie / visibilité dégradée" },
    ],
  },
  {
    code: "C4",
    label: "Pratiquer en autonomie",
    title: "Pratiquer une conduite autonome, sûre et économique",
    skills: [
      { id: "c4-itineraire", label: "Suivi d'un itinéraire de manière autonome" },
      { id: "c4-risques", label: "Conscience des facteurs de risque (fatigue, alcool)" },
      { id: "c4-ecoconduite", label: "Écoconduite et anticipation des ralentissements" },
    ],
  },
];

/** The sub-competencies of one competence for a student's gearbox, in display order. */
export function remcSkillsFor(code: RemcCode, gearbox: TrainingGearbox): RemcSkillDefinition[] {
  const competence = REMC_COMPETENCES.find((c) => c.code === code);
  return (competence?.skills ?? []).filter((s) => !s.gearbox || s.gearbox === gearbox);
}

/** Every sub-competency of a student's grid (C1 to C4), in display order. */
export function remcGridSkills(gearbox: TrainingGearbox): Array<RemcSkillDefinition & { code: RemcCode }> {
  return REMC_COMPETENCES.flatMap((c) => remcSkillsFor(c.code, gearbox).map((s) => ({ ...s, code: c.code })));
}

/** A competence's % (or the global %): the points of its sub-competencies over 3 points each, whole %. */
export function remcPercent(levels: ReadonlyArray<RemcLevel>): number {
  if (levels.length === 0) return 0;
  const points = levels.reduce<number>((sum, level) => sum + level, 0);
  return Math.round((points / (levels.length * REMC_MAX_LEVEL)) * 100);
}

/**
 * Status of a competence from its %: the livret's thresholds (≥ 75 % acquis — what the AFFI checks —,
 * ≥ 50 % en progression, > 0 à renforcer, else non abordé).
 */
export function competenceStatusOf(percent: number): CompetenceStatus {
  if (percent >= 75) return "acquis";
  if (percent >= 50) return "en_progression";
  return percent > 0 ? "a_renforcer" : "non_aborde";
}

/** Quick observation tags of the tablet (« Observations rapides de séance »). Free tags are allowed too. */
export const OBSERVATION_TAGS: ReadonlyArray<string> = [
  "Contrôles rétros",
  "Anticipation giratoire",
  "Dosage freinage",
  "Placement chaussée",
  "Insertion voie rapide",
  "Angle mort",
  "Rétrogradage souple",
  "Allure adaptée",
  "Priorités à droite",
  "Créneau",
  "Rangement en bataille",
  "Distances de sécurité",
  "Écoconduite",
];

/** Limits the API checks on an observation. */
export const OBSERVATION_LIMITS = { textMax: 2000, tagsMax: 10, tagMax: 40 } as const;

// ---------------------------------------------------------------------------
// Pedagogical schemas (« Schémas tactiles »)

/** Backgrounds of the schemas. The drawings themselves are code (src/features/schemas/schema-backgrounds.tsx). */
export const SCHEMA_TEMPLATES: ReadonlyArray<{ id: SchemaTemplateId; label: string; description: string }> = [
  { id: "giratoire-2-voies", label: "Giratoire 2 voies", description: "Rond-point à deux voies avec quatre branches." },
  { id: "carrefour-feux", label: "Carrefour à feux", description: "Intersection de deux axes avec feux tricolores et passages piétons." },
  { id: "insertion-voie-rapide", label: "Insertion voie rapide", description: "Voie d'insertion le long d'une voie rapide à deux voies." },
  {
    id: "rangement-bataille-creneau",
    label: "Rangement bataille / créneau",
    description: "Rue avec places en créneau et parking en bataille.",
  },
  { id: "priorite-droite", label: "Priorité à droite", description: "Sans autre signalisation, céder le passage au véhicule qui vient de la droite (art. R415-5)." },
  { id: "stop", label: "Stop", description: "Marquer l'arrêt à la limite de la chaussée abordée, puis céder le passage (art. R415-6)." },
  { id: "cedez-passage", label: "Cédez le passage", description: "Céder le passage aux véhicules de l'autre route, s'arrêter si nécessaire (art. R415-7)." },
  { id: "tourne-gauche", label: "Tourne-à-gauche", description: "Voie du milieu pour tourner à gauche, céder le passage à ceux qui viennent en face (art. R415-4)." },
  { id: "passage-pieton", label: "Passage piéton", description: "Céder le passage au piéton engagé ou qui manifeste l'intention de traverser (art. R415-11)." },
  { id: "sas-velo", label: "Sas vélo", description: "Au feu rouge, s'arrêter à la première ligne : l'espace suivant est réservé aux cyclistes (art. R415-2)." },
  { id: "passage-niveau", label: "Passage à niveau", description: "S'arrêter au feu rouge et ne s'engager que si la voie peut être dégagée (art. R422-3)." },
  { id: "zone-30", label: "Zone 30", description: "Rue à sens unique où les cyclistes circulent dans les deux sens (art. R412-28-1)." },
  { id: "depassement", label: "Dépassement", description: "Dépasser un cycliste à 1,50 m hors agglomération, 1 m en ville, et se rabattre avant la ligne continue (art. R414-4)." },
  { id: "sortie-voie-rapide", label: "Sortie voie rapide", description: "Voie de décélération : se déporter dès le début, ralentir une fois sur la voie." },
  { id: "corridor-securite", label: "Corridor de sécurité", description: "Véhicule arrêté, feux de détresse allumés : ralentir et changer de voie (art. R412-11-1)." },
  { id: "rangement-epi", label: "Rangement en épi", description: "Places en épi le long d'une rue à double sens." },
  { id: "demi-tour", label: "Demi-tour et marche arrière", description: "Marche arrière dans une rue à droite pour repartir en sens inverse." },
];

export function isSchemaTemplateId(value: unknown): value is SchemaTemplateId {
  return SCHEMA_TEMPLATES.some((t) => t.id === value);
}

export function schemaTemplateLabel(id: SchemaTemplateId): string {
  return SCHEMA_TEMPLATES.find((t) => t.id === id)?.label ?? "Schéma";
}

/** Drawing tools (the eraser is a UI tool: it removes strokes, nothing is stored for it). */
export const SCHEMA_TOOLS: ReadonlyArray<{ id: SchemaTool; label: string }> = [
  { id: "eleve", label: "Trajectoire élève" },
  { id: "conseillee", label: "Trajectoire conseillée" },
  { id: "vigilance", label: "Point de vigilance" },
];

export function isSchemaTool(value: unknown): value is SchemaTool {
  return value === "eleve" || value === "conseillee" || value === "vigilance";
}

/**
 * What the API accepts for a schema. Points are normalized to the drawing (0..1 on each axis, the
 * viewBox being 400 × 250) and rounded to 3 decimals by the API.
 */
export const SCHEMA_LIMITS = {
  titleMax: 80,
  captionMax: 200,
  maxStrokes: 80,
  maxPointsPerStroke: 400,
  maxPoints: 6000,
} as const;

// ---------------------------------------------------------------------------
// Mock exam (« examen blanc »): official permis B grid, 31 points + eliminating error (E)

export const MOCK_EXAM_GRID: ReadonlyArray<{ id: MockExamCriterionId; number: number; label: string; max: number }> = [
  { id: "vehicule", number: 1, label: "Connaître et maîtriser son véhicule", max: 3 },
  { id: "route", number: 2, label: "Appréhender la route (information, allure, position)", max: 9 },
  { id: "partage", number: 3, label: "Partager la route (distances, intersections, dépassements)", max: 9 },
  { id: "autonomie", number: 4, label: "Autonomie et conscience du risque", max: 6 },
  { id: "courtoisie", number: 5, label: "Courtoisie & écoconduite", max: 4 },
];

/** 31 points. */
export const MOCK_EXAM_MAX = MOCK_EXAM_GRID.reduce((sum, c) => sum + c.max, 0);
/** Favourable from 20 points, without an eliminating error. */
export const MOCK_EXAM_PASS_MARK = 20;
/** Half points are allowed. */
export const MOCK_EXAM_STEP = 0.5;
export const MOCK_EXAM_REPORT_MAX = 2000;

/** A valid score of one criterion: 0 to its max, in half points. */
export function isMockExamScore(value: unknown, max: number): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= max && Number.isInteger(value / MOCK_EXAM_STEP);
}

/** Sum of the scores (missing or invalid scores count 0). */
export function mockExamTotal(scores: Partial<Record<MockExamCriterionId, number>>): number {
  return MOCK_EXAM_GRID.reduce((sum, c) => sum + (isMockExamScore(scores[c.id], c.max) ? (scores[c.id] as number) : 0), 0);
}

/** « FAVORABLE »: at least 20 points and no eliminating error. */
export function mockExamFavorable(total: number, eliminatingError: boolean): boolean {
  return !eliminatingError && total >= MOCK_EXAM_PASS_MARK;
}

// ---------------------------------------------------------------------------
// Field: closing a lesson and cancellations reported from the car

/** Effective durations offered when closing a lesson (« Durée effective »). */
export const FIELD_DURATIONS: ReadonlyArray<number> = [1, 1.5, 2];

/**
 * The text hashed for the lessons closed before closing-seal.ts, still used to check them: their
 * fingerprint never changes.
 */
export function closingFingerprintText(closing: {
  lessonId: string;
  studentId: string;
  durationHours: number;
  signer: FieldSigner;
  signerName: string;
  signedAtLocal: string;
  studentSignature: FieldSignature;
  instructorSignature: FieldSignature;
}): string {
  return JSON.stringify([
    closing.lessonId,
    closing.studentId,
    closing.durationHours,
    closing.signer,
    closing.signerName,
    closing.signedAtLocal,
    closing.studentSignature,
    closing.instructorSignature,
  ]);
}

/** Structured reasons of « Signaler une annulation / absence ». `charged`: what the API does with the hours. */
export const FIELD_CANCEL_REASONS: ReadonlyArray<{
  id: FieldCancelReason;
  label: string;
  /** « always »: the hours are counted (no-show); « rule »: as the school's late-cancellation rule says; « never »: free. */
  charged: "always" | "rule" | "never";
  hint: string;
}> = [
  { id: "absence_retard", label: "Absence / retard de l'élève", charged: "always", hint: "La séance est décomptée, comme une absence non justifiée." },
  { id: "absence_excusee", label: "Absence excusée", charged: "never", hint: "L'élève a justifié son absence : rien n'est décompté." },
  { id: "annulation_plus_48h", label: "Annulation > 48 h", charged: "never", hint: "Annulée dans les temps : rien n'est décompté." },
  {
    id: "annulation_moins_48h",
    label: "Annulation < 48 h",
    charged: "rule",
    hint: "Annulation tardive : décomptée si la règle de l'auto-école le prévoit.",
  },
  { id: "incident_vehicule_meteo", label: "Incident véhicule / météo", charged: "never", hint: "Du fait de l'auto-école : rien n'est décompté." },
];

export const FIELD_CANCEL_COMMENT_MAX = 500;

/**
 * « Annulation > 48 h » / « Annulation < 48 h » with the lesson's own free-cancellation delay
 * (start − freeCancellationUntil: the school's rule when it was booked); the other reasons as they are.
 */
export function fieldCancelLabel(reason: FieldCancelReason, lesson?: { start: string; freeCancellationUntil: string }): string {
  const base = FIELD_CANCEL_REASONS.find((r) => r.id === reason)?.label ?? "Annulation";
  if (!lesson || (reason !== "annulation_plus_48h" && reason !== "annulation_moins_48h")) return base;
  const delay = Math.max(0, Math.round((Date.parse(lesson.start) - Date.parse(lesson.freeCancellationUntil)) / 3_600_000));
  return reason === "annulation_plus_48h" ? `Annulation > ${delay} h` : `Annulation < ${delay} h`;
}

/** An absence is reported once the lesson has started, a cancellation before or after. */
export const isAbsenceReason = (reason: FieldCancelReason) => reason === "absence_retard" || reason === "absence_excusee";

export function isFieldCancelReason(value: unknown): value is FieldCancelReason {
  return FIELD_CANCEL_REASONS.some((r) => r.id === value);
}
