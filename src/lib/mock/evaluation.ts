// Mock of the backend for the starting evaluation (« évaluation de départ », article R. 213-3 du
// Code de la route). Pages go through src/lib/api/evaluation.ts, never this file.
//
// - Questionnaires are templates driven by the licence family (client's PDF of 18 Nov 2026):
//   permis_b, permis_bea, moto_a1_a2, remorque_poids_lourds. B, AAC and CS students use permis_b
//   (manual gearbox) or permis_bea (automatic); AAC and CS add the block « Cadre de
//   l'accompagnement ». Cognitive questions (comprehension, memory, perception) are common to every
//   template.
// - One evaluation per student, strictly locked: "a_realiser" → "terminee" (« Terminer mon
//   évaluation ») → "validee" (checked, completed with the 2 practical rubrics and signed by the
//   school). Only a reset ("evaluations.reinitialiser") reopens it: the cancelled attempt is kept
//   and the reset is logged in the audit journal (Qualiopi traceability).
// - The result (rubric scores, %, recommended hours) is computed once, at submission, and frozen
//   with the attempt: a later change of the templates or of the student's profile never alters it.
//
// State lives per school state (WeakMap keyed by the TenantState, like the instructor demo seeds),
// seeded on first access. No export of store.ts is used while this module loads, so store.ts may
// import this file (readEvaluationStatus) without a circular-import problem.

import { formatHours } from "@/lib/format";
import { parisTime } from "@/lib/paris-time";
import type {
  ActionResult,
  EvaluationAnswer,
  EvaluationQuestion,
  EvaluationResetAttempt,
  EvaluationResult,
  EvaluationRubric,
  EvaluationRubricId,
  EvaluationScoringRule,
  EvaluationStatus,
  EvaluationTemplate,
  EvaluationTemplateId,
  EvaluationValidation,
  EvaluationValidationInput,
  EvaluationsOverview,
  Permission,
  RubricScore,
  StaffEvaluation,
  StaffEvaluationQuestion,
  StartingEvaluation,
  StudentProfile,
  TrainingGearbox,
  TrainingProfile,
} from "@/lib/types";
import { USERS } from "./data";
import { fullName, logAudit, nextId, studentContext, tenantState, type StudentRecord, type TenantState } from "./store";

/** Points of a correct answer (knowledge and memory questions); self-assessments go from 0 to 2. */
const KNOWLEDGE_POINTS = 2;
/** Maximum score of each practical rubric, given by the instructor at validation. */
const PRACTICAL_MAX: Record<"habiletes" | "emotivite", number> = { habiletes: 10, emotivite: 10 };
const PRACTICAL_RUBRICS = ["habiletes", "emotivite"] as const;
/** Upper bound of the hours retained at validation. */
const MAX_FINAL_HOURS = 80;
const COMMENT_MAX = 1000;
const REASON_MIN = 5;
const REASON_MAX = 500;

/** Printable bilan of the signed-in student (student space). */
const STUDENT_BILAN_HREF = "/eleve/evaluation/bilan";
/** Printable bilan of one student (staff). */
const staffBilanHref = (studentId: string) => `/gestion/evaluations/${encodeURIComponent(studentId)}/bilan`;

// ---------------------------------------------------------------------------
// Rubrics (the regulatory grid)

const RUBRICS: Record<EvaluationRubricId, EvaluationRubric> = {
  experience: {
    id: "experience",
    label: "Expérience de la conduite",
    description: "Pratique déjà acquise : conduite d'un véhicule, deux-roues, vélo, regard de passager.",
    source: "questionnaire",
  },
  vehicule: {
    id: "vehicule",
    label: "Connaissance du véhicule",
    description: "Commandes, organes mécaniques et équipements de sécurité du véhicule de la catégorie.",
    source: "questionnaire",
  },
  apprentissage: {
    id: "apprentissage",
    label: "Attitudes face à l'apprentissage",
    description: "Disponibilité pour les leçons et manière de recevoir les conseils et les corrections.",
    source: "questionnaire",
  },
  securite: {
    id: "securite",
    label: "Attitudes face à la sécurité",
    description: "Perception des risques et respect des règles : alcool, téléphone, équipements, temps de conduite.",
    source: "questionnaire",
  },
  comprehension: {
    id: "comprehension",
    label: "Compréhension et mémoire",
    description: "Comprendre une consigne ou une indication, retenir une information utile à la conduite.",
    source: "questionnaire",
  },
  perception: {
    id: "perception",
    label: "Perception et observation",
    description: "Repérer les indices utiles, les autres usagers et les dangers d'une situation de circulation.",
    source: "questionnaire",
  },
  habiletes: {
    id: "habiletes",
    label: "Habiletés",
    description: "Installation au poste de conduite, maniement du volant ou du guidon, démarrage et arrêt : notés par le moniteur lors de la mise en situation.",
    source: "pratique",
  },
  emotivite: {
    id: "emotivite",
    label: "Émotivité",
    description: "Gestion du stress et des émotions au volant : notée par le moniteur lors de la mise en situation.",
    source: "pratique",
  },
  accompagnement: {
    id: "accompagnement",
    label: "Cadre de l'accompagnement",
    description: "AAC et conduite supervisée : disponibilité de l'accompagnateur, véhicule et environnement de conduite familial.",
    source: "questionnaire",
  },
};

const BASE_RUBRICS: EvaluationRubricId[] = [
  "experience",
  "vehicule",
  "apprentissage",
  "securite",
  "comprehension",
  "perception",
  "habiletes",
  "emotivite",
];
const CAR_RUBRICS: EvaluationRubricId[] = [...BASE_RUBRICS, "accompagnement"];

const rubricsOf = (ids: EvaluationRubricId[]): EvaluationRubric[] => ids.map((id) => RUBRICS[id]);

// ---------------------------------------------------------------------------
// Question builders

type Option = [id: string, label: string];
type GradedOption = [id: string, label: string, points: number];

/** One correct answer worth KNOWLEDGE_POINTS; with `memory`, a memory question. */
function knowledge(
  id: string,
  rubricId: EvaluationRubricId,
  label: string,
  options: Option[],
  correctOptionId: string,
  extra: { help?: string; common?: boolean; memory?: { items: string[]; seconds: number } } = {},
): StaffEvaluationQuestion {
  return {
    id,
    rubricId,
    label,
    ...(extra.help ? { help: extra.help } : {}),
    kind: extra.memory ? "memoire" : "connaissance",
    options: options.map(([optionId, optionLabel]) => ({ id: optionId, label: optionLabel })),
    common: extra.common ?? false,
    block: null,
    ...(extra.memory ? { memory: extra.memory } : {}),
    correctOptionId,
    points: Object.fromEntries(options.map(([optionId]): [string, number] => [optionId, optionId === correctOptionId ? KNOWLEDGE_POINTS : 0])),
  };
}

/** Self-assessment: no wrong answer, each option is worth 0 to 2 points. */
function selfAssessment(
  id: string,
  rubricId: EvaluationRubricId,
  label: string,
  options: GradedOption[],
  extra: { help?: string; block?: "aac_cs" } = {},
): StaffEvaluationQuestion {
  return {
    id,
    rubricId,
    label,
    ...(extra.help ? { help: extra.help } : {}),
    kind: "experience",
    options: options.map(([optionId, optionLabel]) => ({ id: optionId, label: optionLabel })),
    common: false,
    block: extra.block ?? null,
    correctOptionId: null,
    points: Object.fromEntries(options.map(([optionId, , points]): [string, number] => [optionId, points])),
  };
}

// ---------------------------------------------------------------------------
// Questions

/** Cognitive and visual questions, common to every template (asked last, after the specific ones). */
const COMMON_QUESTIONS: StaffEvaluationQuestion[] = [
  knowledge(
    "commun-consigne",
    "comprehension",
    "Votre moniteur vous dit : « Au prochain carrefour, tournez à droite, puis prenez la deuxième rue à gauche. » Que faites-vous en premier ?",
    [
      ["a", "Je prends la première rue à gauche"],
      ["b", "Je tourne à droite au prochain carrefour"],
      ["c", "Je prends la deuxième rue à droite"],
      ["d", "Je continue tout droit"],
    ],
    "b",
    { common: true },
  ),
  knowledge(
    "commun-panonceau",
    "comprehension",
    "Sous un panneau d'interdiction de stationner, un panonceau indique « Sauf livraisons 7 h – 10 h ». Que signifie-t-il ?",
    [
      ["a", "Le stationnement est autorisé à tous entre 7 h et 10 h"],
      ["b", "Les livraisons sont interdites entre 7 h et 10 h"],
      ["c", "Les véhicules qui livrent peuvent s'y arrêter entre 7 h et 10 h"],
    ],
    "c",
    { common: true },
  ),
  knowledge(
    "commun-memoire-panneaux",
    "comprehension",
    "Lequel de ces éléments ne figurait pas dans la liste ?",
    [
      ["a", "Rond-point"],
      ["b", "Passage piéton"],
      ["c", "Cédez le passage"],
      ["d", "Feu tricolore"],
    ],
    "c",
    {
      common: true,
      help: "Mémorisez la liste : elle s'affiche 10 secondes, puis disparaît.",
      memory: { items: ["Stop", "Rond-point", "Passage piéton", "Feu tricolore", "Limitation à 30 km/h"], seconds: 10 },
    },
  ),
  knowledge(
    "commun-memoire-itineraire",
    "comprehension",
    "À quel endroit fallait-il tourner à gauche ?",
    [
      ["a", "Au rond-point"],
      ["b", "À la sortie du parking"],
      ["c", "Devant la pharmacie"],
      ["d", "Au feu"],
    ],
    "d",
    {
      common: true,
      help: "Mémorisez l'itinéraire : il s'affiche 15 secondes, puis disparaît.",
      memory: {
        items: ["Sortir du parking à droite", "Au feu, tourner à gauche", "Au rond-point, prendre la troisième sortie", "Se garer devant la pharmacie"],
        seconds: 15,
      },
    },
  ),
  knowledge(
    "commun-ballon",
    "perception",
    "Dans une rue bordée de voitures garées, un ballon roule sur la chaussée devant vous. Que devez-vous anticiper en priorité ?",
    [
      ["a", "Le ballon peut abîmer la voiture"],
      ["b", "Un enfant peut surgir pour le récupérer"],
      ["c", "Une voiture va sortir de sa place"],
      ["d", "Rien de particulier"],
    ],
    "b",
    { common: true },
  ),
  knowledge(
    "commun-bus",
    "perception",
    "En ville, un bus arrêté à son arrêt allume son clignotant gauche. Que va-t-il probablement faire ?",
    [
      ["a", "Repartir et s'insérer dans la circulation"],
      ["b", "Rester à l'arrêt"],
      ["c", "Tourner à droite"],
      ["d", "Faire demi-tour"],
    ],
    "a",
    { common: true },
  ),
  knowledge(
    "commun-carrefour",
    "perception",
    "Le feu est vert et vous allez tourner à droite. Un piéton s'approche du passage piéton de la rue où vous tournez, un cycliste roule à votre droite et une camionnette est garée de l'autre côté du carrefour. Combien d'usagers peuvent croiser votre trajectoire ?",
    [
      ["a", "Aucun"],
      ["b", "Un : le piéton"],
      ["c", "Deux : le piéton et le cycliste"],
      ["d", "Trois : le piéton, le cycliste et la camionnette"],
    ],
    "c",
    { common: true },
  ),
];

const CAR_EXPERIENCE: StaffEvaluationQuestion[] = [
  selfAssessment("auto-experience-conduite", "experience", "Avez-vous déjà conduit une voiture ?", [
    ["a", "Jamais", 0],
    ["b", "Quelques fois, sur un parking ou un terrain privé", 1],
    ["c", "Oui, régulièrement (formation commencée ailleurs, permis étranger…)", 2],
  ]),
  selfAssessment("auto-experience-deux-roues", "experience", "Circulez-vous à vélo, à trottinette ou en deux-roues motorisé ?", [
    ["a", "Jamais", 0],
    ["b", "De temps en temps", 1],
    ["c", "Régulièrement, y compris en ville", 2],
  ]),
  selfAssessment("auto-experience-passager", "experience", "Quand vous êtes passager, observez-vous la route et les décisions du conducteur ?", [
    ["a", "Rarement", 0],
    ["b", "Parfois", 1],
    ["c", "Souvent", 2],
  ]),
];

/** Attitudes towards learning: the same for every template. */
const LEARNING: StaffEvaluationQuestion[] = [
  selfAssessment("apprentissage-rythme", "apprentissage", "Combien de leçons pourrez-vous suivre par semaine ?", [
    ["a", "Moins d'une", 0],
    ["b", "Une", 1],
    ["c", "Deux ou plus", 2],
  ]),
  selfAssessment("apprentissage-conseils", "apprentissage", "Quand on vous corrige, comment réagissez-vous le plus souvent ?", [
    ["a", "Je me décourage", 0],
    ["b", "Cela m'agace, mais j'essaie d'en tenir compte", 1],
    ["c", "J'écoute et je recommence", 2],
  ]),
];

const ALCOHOL = knowledge(
  "securite-alcool",
  "securite",
  "Pendant le permis probatoire, quel taux d'alcool ne faut-il pas dépasser ?",
  [
    ["a", "0,5 g par litre de sang"],
    ["b", "0,8 g par litre de sang"],
    ["c", "0,2 g par litre de sang, c'est-à-dire aucun verre"],
  ],
  "c",
);

const PHONE = selfAssessment("securite-telephone", "securite", "Votre téléphone sonne pendant que vous conduisez. Que faites-vous ?", [
  ["a", "Je décroche, c'est peut-être important", 0],
  ["b", "Je réponds en haut-parleur", 1],
  ["c", "Je laisse sonner et je rappelle une fois arrêté(e) en sécurité", 2],
]);

const CAR_INSTALLATION = knowledge(
  "auto-installation",
  "vehicule",
  "Pour vous installer au poste de conduite, que réglez-vous en premier ?",
  [
    ["a", "Les rétroviseurs"],
    ["b", "Le siège"],
    ["c", "La ceinture"],
    ["d", "La radio"],
  ],
  "b",
);

/** Permis B, manual gearbox: full mechanics, seating position, steering wheel. */
const B_VEHICLE: StaffEvaluationQuestion[] = [
  knowledge(
    "b-embrayage",
    "vehicule",
    "À quoi sert la pédale d'embrayage ?",
    [
      ["a", "À freiner plus fort"],
      ["b", "À séparer le moteur des roues, pour changer de vitesse ou s'arrêter sans caler"],
      ["c", "À accélérer en côte"],
      ["d", "À serrer le frein à main"],
    ],
    "b",
  ),
  knowledge(
    "b-pedales",
    "vehicule",
    "Dans une voiture à boîte manuelle, comment sont placées les pédales, de gauche à droite ?",
    [
      ["a", "Frein, embrayage, accélérateur"],
      ["b", "Accélérateur, frein, embrayage"],
      ["c", "Embrayage, frein, accélérateur"],
    ],
    "c",
  ),
  knowledge(
    "b-premiere",
    "vehicule",
    "Pour démarrer sur une route plate, quelle vitesse engagez-vous ?",
    [
      ["a", "La première"],
      ["b", "La deuxième"],
      ["c", "La marche arrière"],
      ["d", "Le point mort"],
    ],
    "a",
  ),
  knowledge(
    "auto-freinage",
    "vehicule",
    "Sur une route mouillée, la distance de freinage :",
    [
      ["a", "Reste la même"],
      ["b", "Diminue"],
      ["c", "Augmente"],
    ],
    "c",
  ),
  CAR_INSTALLATION,
  knowledge(
    "auto-volant",
    "vehicule",
    "Comment tenez-vous le volant en ligne droite ?",
    [
      ["a", "Une main en haut du volant"],
      ["b", "Les deux mains en bas du volant"],
      ["c", "Les deux mains « à 9 h 15 »"],
      ["d", "Une main sur le levier de vitesses"],
    ],
    "c",
  ),
];

/** Permis BEA (automatic gearbox): no clutch nor gears, simplified controls. */
const BEA_VEHICLE: StaffEvaluationQuestion[] = [
  knowledge(
    "bea-position-p",
    "vehicule",
    "Sur une boîte automatique, que signifie la position « P » du sélecteur ?",
    [
      ["a", "Puissance : un mode sportif"],
      ["b", "Parking : les roues sont bloquées à l'arrêt"],
      ["c", "Point mort"],
      ["d", "Pente : pour démarrer en côte"],
    ],
    "b",
  ),
  knowledge(
    "bea-pied",
    "vehicule",
    "Avec une boîte automatique, comment utilisez-vous les pédales ?",
    [
      ["a", "Le pied droit pour l'accélérateur et pour le frein"],
      ["b", "Le pied gauche pour le frein, le pied droit pour l'accélérateur"],
      ["c", "Les deux pieds en même temps"],
    ],
    "a",
  ),
  knowledge(
    "bea-demarrage",
    "vehicule",
    "Pour passer de « P » à « D » avant de partir, que devez-vous faire ?",
    [
      ["a", "Accélérer légèrement"],
      ["b", "Serrer le frein à main"],
      ["c", "Garder le pied sur le frein"],
      ["d", "Rien de particulier"],
    ],
    "c",
  ),
  CAR_INSTALLATION,
];

/** Permis BEA: more observation and anticipation. */
const BEA_PERCEPTION: StaffEvaluationQuestion[] = [
  knowledge(
    "bea-anticipation",
    "perception",
    "Sur une voie rapide, le véhicule qui vous précède allume plusieurs fois ses feux stop. Qu'anticipez-vous ?",
    [
      ["a", "Une panne de ses feux"],
      ["b", "Un ralentissement ou un obstacle plus loin"],
      ["c", "Il vous invite à le dépasser"],
    ],
    "b",
  ),
  knowledge(
    "bea-angle-mort",
    "perception",
    "Avant de changer de voie, que contrôlez-vous en plus des rétroviseurs ?",
    [
      ["a", "L'angle mort, d'un coup d'œil par-dessus l'épaule"],
      ["b", "Le compteur de vitesse"],
      ["c", "L'écran du GPS"],
    ],
    "a",
  ),
];

/** Moto A1 / A2: balance and centre of gravity, front / rear braking, counter-steering, gear, lines. */
const MOTO_EXPERIENCE: StaffEvaluationQuestion[] = [
  selfAssessment("moto-experience-deux-roues", "experience", "Avez-vous déjà conduit un deux-roues motorisé (cyclomoteur, scooter, 125 cm³) ?", [
    ["a", "Jamais", 0],
    ["b", "Occasionnellement", 1],
    ["c", "Régulièrement", 2],
  ]),
  selfAssessment(
    "moto-experience-permis",
    "experience",
    "Quel permis ou quelle formation deux-roues avez-vous déjà ?",
    [
      ["a", "Aucun", 0],
      ["b", "Permis AM (BSR) ou permis B seul", 1],
      ["c", "Permis A1, ou formation de 7 h pour les 125 cm³", 2],
    ],
    { help: "Un titulaire du permis A1 suit une formation A2 plus courte (15 h au minimum)." },
  ),
  selfAssessment("moto-experience-velo", "experience", "Êtes-vous à l'aise à vélo dans la circulation ?", [
    ["a", "Pas du tout", 0],
    ["b", "Un peu", 1],
    ["c", "Tout à fait", 2],
  ]),
];

const MOTO_SAFETY: StaffEvaluationQuestion[] = [
  knowledge(
    "moto-equipement",
    "securite",
    "Quels équipements sont obligatoires pour conduire une moto ?",
    [
      ["a", "Un casque seulement"],
      ["b", "Un casque homologué et des gants certifiés"],
      ["c", "Aucun en agglomération"],
    ],
    "b",
  ),
  ALCOHOL,
];

const MOTO_VEHICLE: StaffEvaluationQuestion[] = [
  knowledge(
    "moto-equilibre",
    "vehicule",
    "À allure lente, qu'est-ce qui aide le plus à garder l'équilibre ?",
    [
      ["a", "Regarder la roue avant"],
      ["b", "Freiner fort de l'avant"],
      ["c", "Regarder loin, là où l'on veut aller"],
      ["d", "Poser régulièrement un pied au sol"],
    ],
    "c",
  ),
  knowledge(
    "moto-centre-gravite",
    "vehicule",
    "Avec un passager et des bagages, une moto :",
    [
      ["a", "Se conduit exactement de la même façon"],
      ["b", "Freine moins bien et réagit plus lentement, car son centre de gravité est plus haut"],
      ["c", "Freine mieux grâce au poids supplémentaire"],
    ],
    "b",
  ),
  knowledge(
    "moto-freinage",
    "vehicule",
    "Pour freiner efficacement en ligne droite, vous utilisez :",
    [
      ["a", "Les deux freins, en dosant surtout le frein avant"],
      ["b", "Uniquement le frein arrière"],
      ["c", "Uniquement le frein moteur"],
    ],
    "a",
  ),
  knowledge(
    "moto-contre-braquage",
    "vehicule",
    "À allure soutenue, pour engager la moto dans un virage à droite, vous poussez légèrement sur la poignée :",
    [
      ["a", "Gauche"],
      ["b", "Droite : c'est le contre-braquage"],
      ["c", "Aucune : on penche seulement la tête"],
    ],
    "b",
  ),
  knowledge(
    "moto-trajectoire",
    "vehicule",
    "À l'entrée d'un virage à gauche, où placez-vous la moto ?",
    [
      ["a", "Au plus près de la ligne médiane"],
      ["b", "Au milieu de la voie, sans jamais changer"],
      ["c", "Plutôt vers la droite de la voie, pour voir loin et rester à distance des véhicules d'en face"],
    ],
    "c",
  ),
];

/** Trailer (BE) and heavy vehicles (C, D): coupling, overhang, load, air brakes, driving times, reversing. */
const HEAVY_EXPERIENCE: StaffEvaluationQuestion[] = [
  selfAssessment("pl-experience-anciennete", "experience", "Depuis combien de temps avez-vous le permis B ?", [
    ["a", "Moins de 2 ans", 0],
    ["b", "De 2 à 5 ans", 1],
    ["c", "Plus de 5 ans", 2],
  ]),
  selfAssessment("pl-experience-remorque", "experience", "Avez-vous déjà tracté une remorque ou une caravane ?", [
    ["a", "Jamais", 0],
    ["b", "Quelques fois", 1],
    ["c", "Régulièrement", 2],
  ]),
  selfAssessment("pl-experience-gabarit", "experience", "Avez-vous déjà conduit un véhicule de grand gabarit (utilitaire, camping-car) ?", [
    ["a", "Jamais", 0],
    ["b", "Occasionnellement", 1],
    ["c", "Régulièrement", 2],
  ]),
];

const HEAVY_SAFETY: StaffEvaluationQuestion[] = [
  knowledge(
    "pl-temps-conduite",
    "securite",
    "Un conducteur de poids lourd ou d'autocar peut conduire sans interruption au maximum :",
    [
      ["a", "2 h, puis une pause de 15 minutes"],
      ["b", "4 h 30, puis une pause de 45 minutes"],
      ["c", "6 h, puis une pause d'une heure"],
      ["d", "Sans limite s'il se sent en forme"],
    ],
    "b",
  ),
  knowledge(
    "pl-angles-morts",
    "securite",
    "Autour d'un camion ou d'un autocar, les angles morts sont :",
    [
      ["a", "Inexistants grâce aux rétroviseurs"],
      ["b", "Limités à l'avant du véhicule"],
      ["c", "Très étendus, surtout à droite et à l'arrière"],
    ],
    "c",
  ),
];

const HEAVY_VEHICLE: StaffEvaluationQuestion[] = [
  knowledge(
    "pl-attelage",
    "vehicule",
    "Avant de partir avec une remorque, que vérifiez-vous ?",
    [
      ["a", "Seulement la pression des pneus du véhicule tracteur"],
      ["b", "Le verrouillage de l'attelage, le câble de sécurité et l'éclairage de la remorque"],
      ["c", "Rien, si la remorque est vide"],
    ],
    "b",
  ),
  knowledge(
    "pl-porte-a-faux",
    "vehicule",
    "Dans un virage serré, le porte-à-faux arrière d'un camion ou d'un autocar :",
    [
      ["a", "Suit exactement la trace des roues avant"],
      ["b", "Coupe l'intérieur du virage"],
      ["c", "Déborde vers l'extérieur du virage : il faut surveiller ce côté"],
    ],
    "c",
  ),
  knowledge(
    "pl-chargement",
    "vehicule",
    "Comment répartissez-vous le chargement d'une remorque ?",
    [
      ["a", "Les charges lourdes en bas, au-dessus de l'essieu, avec un léger appui sur la flèche"],
      ["b", "Les charges lourdes tout à l'arrière"],
      ["c", "Les charges lourdes en hauteur, pour libérer le plancher"],
    ],
    "a",
  ),
  knowledge(
    "pl-freinage-pneumatique",
    "vehicule",
    "Sur un véhicule à freinage pneumatique, l'alerte « pression d'air insuffisante » s'allume en roulant. Que faites-vous ?",
    [
      ["a", "Je continue jusqu'à la prochaine station pour regonfler les pneus"],
      ["b", "Je m'arrête dès que possible en sécurité : le freinage peut devenir inefficace"],
      ["c", "Rien : le voyant s'éteindra tout seul"],
    ],
    "b",
  ),
  knowledge(
    "pl-marche-arriere",
    "vehicule",
    "En marche arrière avec une remorque, pour envoyer la remorque vers la droite, vous tournez le volant :",
    [
      ["a", "Vers la droite"],
      ["b", "Vers la gauche"],
      ["c", "Pas du tout : on corrige avec les freins"],
    ],
    "b",
  ),
];

/** « Cadre de l'accompagnement », asked to AAC and CS students after the template's questions. */
const ACCOMPANIMENT_BLOCK: StaffEvaluationQuestion[] = [
  selfAssessment(
    "accompagnement-frequence",
    "accompagnement",
    "À quelle fréquence votre accompagnateur pourra-t-il conduire avec vous ?",
    [
      ["a", "Rarement, moins d'une fois par mois", 0],
      ["b", "Quelques fois par mois", 1],
      ["c", "Chaque semaine", 2],
    ],
    { block: "aac_cs" },
  ),
  selfAssessment(
    "accompagnement-permis",
    "accompagnement",
    "Depuis combien de temps votre accompagnateur a-t-il le permis B ?",
    [
      ["a", "Moins de 5 ans", 0],
      ["b", "De 5 à 10 ans", 1],
      ["c", "Plus de 10 ans", 2],
    ],
    { block: "aac_cs", help: "L'accompagnateur doit être titulaire du permis B depuis au moins 5 ans, sans interruption." },
  ),
  selfAssessment(
    "accompagnement-trajets",
    "accompagnement",
    "Sur quels trajets roulerez-vous le plus souvent ensemble ?",
    [
      ["a", "Je ne sais pas encore", 0],
      ["b", "Surtout des trajets courts en ville", 1],
      ["c", "Des trajets variés : ville, route, autoroute, de nuit", 2],
    ],
    { block: "aac_cs" },
  ),
  selfAssessment(
    "accompagnement-vehicule",
    "accompagnement",
    "Le véhicule familial avec lequel vous conduirez :",
    [
      ["a", "N'est pas encore choisi", 0],
      ["b", "Est choisi, mais l'assureur n'est pas encore prévenu", 1],
      ["c", "Est choisi et l'assureur a donné son accord", 2],
    ],
    { block: "aac_cs" },
  ),
];

// ---------------------------------------------------------------------------
// Templates

/** Score bands, from the best one: ≥ 85 %, 70–84, 55–69, 40–54, < 40. */
function scoringGrid(hours: [number, number, number, number, number]): EvaluationScoringRule[] {
  const bands: Array<[number, number]> = [
    [85, 100],
    [70, 84],
    [55, 69],
    [40, 54],
    [0, 39],
  ];
  return bands.map(([minPercent, maxPercent], i) => ({ minPercent, maxPercent, hours: hours[i] }));
}

/** Specific questions first (experience, attitudes, vehicle), then the common cognitive ones. */
const TEMPLATES: EvaluationTemplate[] = [
  {
    id: "permis_b",
    label: "Permis B · boîte manuelle",
    categories: ["B"],
    description:
      "Formation B traditionnelle, conduite accompagnée (AAC) et conduite supervisée (CS) en boîte manuelle : mécanique complète (embrayage, boîte de vitesses, freinage, direction), installation au poste de conduite et maniement du volant.",
    legalMinimumHours: 20,
    usualRange: "25 à 35 h",
    rubrics: rubricsOf(CAR_RUBRICS),
    questions: [...CAR_EXPERIENCE, ...LEARNING, ALCOHOL, PHONE, ...B_VEHICLE, ...COMMON_QUESTIONS],
    accompanimentBlock: ACCOMPANIMENT_BLOCK,
    scoring: scoringGrid([22, 26, 30, 34, 38]),
  },
  {
    id: "permis_bea",
    label: "Permis B · boîte automatique",
    categories: ["B"],
    description:
      "Formation B traditionnelle, AAC et CS en boîte automatique : pas de questions sur l'embrayage ni le passage des vitesses ; l'accent est mis sur l'observation, l'anticipation et les commandes simplifiées.",
    legalMinimumHours: 13,
    usualRange: "18 à 25 h",
    rubrics: rubricsOf(CAR_RUBRICS),
    questions: [...CAR_EXPERIENCE, ...LEARNING, ALCOHOL, PHONE, ...BEA_VEHICLE, ...COMMON_QUESTIONS, ...BEA_PERCEPTION],
    accompanimentBlock: ACCOMPANIMENT_BLOCK,
    scoring: scoringGrid([15, 18, 21, 24, 27]),
  },
  {
    id: "moto_a1_a2",
    label: "Permis moto A1 / A2",
    categories: ["A1", "A2"],
    description:
      "Questions spécifiques deux-roues : équilibre et centre de gravité, freinage dissocié avant / arrière, contre-braquage, équipements de protection et trajectoires de sécurité. Minimum légal : 8 h sur plateau et 12 h en circulation (15 h pour un titulaire de l'A1).",
    legalMinimumHours: 20,
    usualRange: "8 h plateau + 12 h circulation au minimum (15 h si titulaire de l'A1)",
    rubrics: rubricsOf(BASE_RUBRICS),
    questions: [...MOTO_EXPERIENCE, ...LEARNING, ...MOTO_SAFETY, ...MOTO_VEHICLE, ...COMMON_QUESTIONS],
    accompanimentBlock: [],
    scoring: scoringGrid([20, 22, 25, 28, 32]),
  },
  {
    id: "remorque_poids_lourds",
    label: "Remorque (BE) et poids lourds (C, D)",
    categories: ["BE", "C", "D"],
    description:
      "Attelage, porte-à-faux, répartition des charges, freinage pneumatique, réglementation sociale (temps de conduite et de repos) et marche arrière avec articulation. Pas de minimum légal fixe.",
    legalMinimumHours: null,
    usualRange: "10 à 35 h selon l'expérience",
    rubrics: rubricsOf(BASE_RUBRICS),
    questions: [...HEAVY_EXPERIENCE, ...LEARNING, ...HEAVY_SAFETY, ...HEAVY_VEHICLE, ...COMMON_QUESTIONS],
    accompanimentBlock: [],
    scoring: scoringGrid([10, 15, 20, 28, 35]),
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

/** AAC and CS add the block « Cadre de l'accompagnement ». */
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

/** Questions of a student's path, in the order they are asked. */
function pathQuestions(template: EvaluationTemplate, withAccompaniment: boolean): StaffEvaluationQuestion[] {
  return withAccompaniment ? [...template.questions, ...template.accompanimentBlock] : template.questions;
}

function pointsOf(question: StaffEvaluationQuestion, optionId: string): number {
  return Object.hasOwn(question.points, optionId) ? question.points[optionId] : 0;
}

function maxPointsOf(question: StaffEvaluationQuestion): number {
  return Math.max(0, ...Object.values(question.points));
}

/** The template's band for this score, never below the legal minimum. */
function recommendedHours(template: EvaluationTemplate, percent: number): number {
  const rule =
    template.scoring.find((r) => percent >= r.minPercent && percent <= r.maxPercent) ?? template.scoring[template.scoring.length - 1];
  return Math.max(rule.hours, template.legalMinimumHours ?? 0);
}

/** Rubric scores, % (AAC / CS block excluded) and recommended hours of a complete set of answers. */
function computeResult(
  template: EvaluationTemplate,
  withAccompaniment: boolean,
  answers: Record<string, string>,
  submittedAt: string,
): EvaluationResult {
  const totals = new Map<EvaluationRubricId, { score: number; max: number }>();
  let points = 0;
  let max = 0;
  for (const question of pathQuestions(template, withAccompaniment)) {
    const earned = Object.hasOwn(answers, question.id) ? pointsOf(question, answers[question.id]) : 0;
    const best = maxPointsOf(question);
    const total = totals.get(question.rubricId) ?? { score: 0, max: 0 };
    total.score += earned;
    total.max += best;
    totals.set(question.rubricId, total);
    if (question.block === null) {
      points += earned;
      max += best;
    }
  }
  const percent = max > 0 ? Math.round((points / max) * 100) : 0;
  const rubricScores = template.rubrics.flatMap((rubric): RubricScore[] => {
    const total = totals.get(rubric.id);
    return total ? [{ rubricId: rubric.id, label: rubric.label, source: rubric.source, score: total.score, max: total.max }] : [];
  });
  return {
    submittedAt,
    percent,
    rubricScores,
    estimatedHours: recommendedHours(template, percent),
    legalMinimumHours: template.legalMinimumHours,
    usualRange: template.usualRange,
  };
}

// ---------------------------------------------------------------------------
// State

/** A submitted attempt, frozen: template and profile as they were, answers, computed result. */
type Attempt = {
  templateId: EvaluationTemplateId;
  training: TrainingProfile;
  withAccompaniment: boolean;
  answers: Record<string, string>;
  result: EvaluationResult;
  validation: EvaluationValidation | null;
};

type CancelledAttempt = Attempt & { resetAt: string; resetBy: string; reason: string };

/** `current`: null while "a_realiser". `cancelled`: attempts cancelled by a reset, latest first. */
type EvaluationRecord = { current: Attempt | null; cancelled: CancelledAttempt[] };

type EvaluationGlobals = { __aeEvaluations?: WeakMap<TenantState, Map<string, EvaluationRecord>> };
const g = globalThis as unknown as EvaluationGlobals;
/** Records by student id, per school state (a reseeded school starts again from the demo seeds). */
const states = (g.__aeEvaluations ??= new WeakMap<TenantState, Map<string, EvaluationRecord>>());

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
    record = { current: null, cancelled: [] };
    records.set(studentId, record);
  }
  return record;
}

function statusOf(attempt: Attempt | null): EvaluationStatus {
  if (!attempt) return "a_realiser";
  return attempt.validation ? "validee" : "terminee";
}

/** The template and path of a student: the frozen attempt's, or the profile's while "a_realiser". */
function pathOf(profile: StudentProfile, attempt: Attempt | null) {
  const training = attempt ? attempt.training : profile.training;
  const template = templateOf(attempt ? attempt.templateId : templateIdOf(profile.gearbox));
  const withAccompaniment = attempt ? attempt.withAccompaniment : needsAccompaniment(training);
  return { template, training, withAccompaniment, questions: pathQuestions(template, withAccompaniment) };
}

// ---------------------------------------------------------------------------
// Demo seeds (dupont): Jules validated after a reset, Nina waiting for validation, the others
// (Léa with the AAC block, Inès in conduite-plus…) still to take it.

/**
 * Answers of a demo attempt: the correct option, except for the `missed` questions (first wrong
 * option); for self-assessments, the option worth `levels[id]` points (1 by default).
 */
function demoAnswers(questions: StaffEvaluationQuestion[], missed: string[], levels: Record<string, number>): Record<string, string> {
  return Object.fromEntries(
    questions.map((q): [string, string] => {
      if (q.correctOptionId !== null) {
        const wrong = q.options.find((o) => o.id !== q.correctOptionId);
        return [q.id, missed.includes(q.id) && wrong ? wrong.id : q.correctOptionId];
      }
      const wanted = levels[q.id] ?? 1;
      const option = q.options.find((o) => pointsOf(q, o.id) === wanted) ?? q.options[0];
      return [q.id, option.id];
    }),
  );
}

function demoAttempt(s: StudentRecord, pickAnswers: (questions: StaffEvaluationQuestion[]) => Record<string, string>, submittedAt: Date): Attempt {
  const { template, training, withAccompaniment, questions } = pathOf(s.profile, null);
  const answers = pickAnswers(questions);
  return {
    templateId: template.id,
    training,
    withAccompaniment,
    answers,
    result: computeResult(template, withAccompaniment, answers, submittedAt.toISOString()),
    validation: null,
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
  // real one: 63 % → 30 h recommended, 28 h retained after the practical part.
  const jules = t.students.get("u-jules");
  if (jules) {
    const first = demoAttempt(
      jules,
      (questions) =>
        demoAnswers(
          questions,
          questions.map((q) => q.id).filter((id) => !["commun-consigne", "securite-alcool", "b-embrayage", "b-premiere", "commun-ballon"].includes(id)),
          {},
        ),
      parisTime(now, -40, 18, 20),
    );
    const firstReason = "Questionnaire terminé par erreur : l'élève a coché des réponses au hasard en découvrant l'interface.";
    const resetAt = parisTime(now, -39, 9, 40);
    const current = demoAttempt(
      jules,
      (questions) =>
        demoAnswers(
          questions,
          ["commun-panonceau", "commun-memoire-itineraire", "commun-carrefour", "b-pedales", "auto-installation", "auto-volant"],
          {
            "auto-experience-conduite": 1,
            "auto-experience-deux-roues": 2,
            "auto-experience-passager": 1,
            "apprentissage-rythme": 2,
            "apprentissage-conseils": 2,
            "securite-telephone": 1,
          },
        ),
      parisTime(now, -38, 19, 5),
    );
    const validatedAt = parisTime(now, -37, 11, 30);
    current.validation = {
      validatedAt: validatedAt.toISOString(),
      validatedBy: signatory,
      finalHours: 28,
      practicalScores: [
        { rubricId: "habiletes", label: RUBRICS.habiletes.label, source: "pratique", score: 6, max: PRACTICAL_MAX.habiletes },
        { rubricId: "emotivite", label: RUBRICS.emotivite.label, source: "pratique", score: 7, max: PRACTICAL_MAX.emotivite },
      ],
      comment:
        "Mise en situation : installation et tenue du volant correctes, démarrages encore hésitants, bonne maîtrise du stress. Volume ramené à 28 h.",
    };
    records.set(jules.profile.id, {
      current,
      cancelled: [{ ...first, resetAt: resetAt.toISOString(), resetBy: signatory, reason: firstReason }],
    });
    seedAudit(t, signatory, `Évaluation de départ réinitialisée (${fullName(jules.profile)}) — motif : ${firstReason}`, resetAt);
    seedAudit(t, signatory, validationSummary(jules, current, 28), validatedAt);
  }

  // Nina (conduite supervisée, manual gearbox): B template + AAC / CS block, 80 % → 26 h, to validate.
  const nina = t.students.get("s-nina");
  if (nina) {
    const current = demoAttempt(
      nina,
      (questions) =>
        demoAnswers(questions, ["b-pedales", "auto-volant", "commun-carrefour"], {
          "auto-experience-conduite": 2,
          "auto-experience-deux-roues": 1,
          "auto-experience-passager": 2,
          "apprentissage-rythme": 1,
          "apprentissage-conseils": 2,
          "securite-telephone": 2,
          "accompagnement-frequence": 2,
          "accompagnement-permis": 2,
          "accompagnement-trajets": 1,
          "accompagnement-vehicule": 2,
        }),
      parisTime(now, -1, 20, 15),
    );
    records.set(nina.profile.id, { current, cancelled: [] });
  }
}

function validationSummary(s: StudentRecord, attempt: Attempt, finalHours: number): string {
  return `Évaluation de départ validée et signée (${fullName(s.profile)}) : ${formatHours(finalHours)} retenues, estimation ${formatHours(attempt.result.estimatedHours)}`;
}

// ---------------------------------------------------------------------------
// Views

function publicQuestion(question: StaffEvaluationQuestion): EvaluationQuestion {
  return {
    id: question.id,
    rubricId: question.rubricId,
    label: question.label,
    ...(question.help ? { help: question.help } : {}),
    kind: question.kind,
    options: question.options.map((o) => ({ ...o })),
    common: question.common,
    block: question.block,
    ...(question.memory ? { memory: { items: [...question.memory.items], seconds: question.memory.seconds } } : {}),
  };
}

function introOf(withAccompaniment: boolean): string {
  const intro =
    "Ce questionnaire aide votre auto-école à estimer le nombre d'heures de formation dont vous aurez besoin. Répondez seul(e), sans chercher les réponses : seul votre niveau d'aujourd'hui compte. Certaines questions vous demandent de mémoriser une courte liste, affichée quelques secondes. Une fois terminée, l'évaluation est verrouillée : vous ne pourrez plus la modifier.";
  return withAccompaniment ? `${intro} Un dernier volet porte sur le cadre de votre conduite accompagnée ou supervisée.` : intro;
}

/** About 45 seconds per question, 10 minutes at least. */
function minutesFor(questionCount: number): number {
  return Math.max(10, Math.round(questionCount * 0.75));
}

function studentView(s: StudentRecord, attempt: Attempt | null): StartingEvaluation {
  const { template, training, withAccompaniment, questions } = pathOf(s.profile, attempt);
  const status = statusOf(attempt);
  return {
    status,
    templateId: template.id,
    templateLabel: templateLabelOf(template, training),
    withAccompaniment,
    intro: introOf(withAccompaniment),
    questionCount: questions.length,
    estimatedMinutes: minutesFor(questions.length),
    questions: status === "a_realiser" ? questions.map(publicQuestion) : [],
    result: attempt ? structuredClone(attempt.result) : null,
    validation: attempt?.validation ? structuredClone(attempt.validation) : null,
    bilanHref: status === "validee" ? STUDENT_BILAN_HREF : null,
  };
}

function answersOf(questions: StaffEvaluationQuestion[], answers: Record<string, string>): EvaluationAnswer[] {
  return questions.flatMap((q): EvaluationAnswer[] => {
    const chosen = Object.hasOwn(answers, q.id) ? q.options.find((o) => o.id === answers[q.id]) : undefined;
    if (!chosen) return [];
    const correct = q.correctOptionId === null ? undefined : q.options.find((o) => o.id === q.correctOptionId);
    return [
      {
        questionId: q.id,
        rubricId: q.rubricId,
        label: q.label,
        kind: q.kind,
        block: q.block,
        chosenOptionId: chosen.id,
        chosenLabel: chosen.label,
        correctOptionId: q.correctOptionId,
        correctLabel: correct?.label ?? null,
        isCorrect: q.correctOptionId === null ? null : chosen.id === q.correctOptionId,
        points: pointsOf(q, chosen.id),
        maxPoints: maxPointsOf(q),
      },
    ];
  });
}

function cancelledView(attempt: CancelledAttempt): EvaluationResetAttempt {
  return {
    submittedAt: attempt.result.submittedAt,
    percent: attempt.result.percent,
    estimatedHours: attempt.result.estimatedHours,
    validatedAt: attempt.validation?.validatedAt ?? null,
    finalHours: attempt.validation?.finalHours ?? null,
    resetAt: attempt.resetAt,
    resetBy: attempt.resetBy,
    reason: attempt.reason,
  };
}

const STATUS_ORDER: Record<EvaluationStatus, number> = { terminee: 0, a_realiser: 1, validee: 2 };

// ---------------------------------------------------------------------------
// Reads

/** Status of a student's evaluation; "a_realiser" for a student without one (or unknown). */
export function readEvaluationStatus(tenantSlug: string, studentId: string, now: Date): EvaluationStatus {
  const t = tenantState(tenantSlug, now);
  return statusOf(recordsOf(t, now).get(studentId)?.current ?? null);
}

/** The signed-in student's evaluation: the questionnaire while "a_realiser" (never the answers' key). */
export function readStartingEvaluation(userId: string, now: Date): StartingEvaluation {
  const { t, s } = studentContext(userId, now);
  return studentView(s, recordsOf(t, now).get(s.profile.id)?.current ?? null);
}

/**
 * One student's evaluation for the staff: path with the keys, answers detail, cancelled attempts.
 * `canValidate` / `canReset` combine the caller's `permissions` with the status. Null when the
 * student does not exist in this school.
 */
export function readStaffEvaluation(tenantSlug: string, studentId: string, permissions: Permission[], now: Date): StaffEvaluation | null {
  const t = tenantState(tenantSlug, now);
  const s = t.students.get(studentId);
  if (!s) return null;
  const record = recordsOf(t, now).get(studentId);
  const attempt = record?.current ?? null;
  const view = studentView(s, attempt);
  const { template, questions } = pathOf(s.profile, attempt);
  return {
    status: view.status,
    templateId: view.templateId,
    templateLabel: view.templateLabel,
    withAccompaniment: view.withAccompaniment,
    intro: view.intro,
    questionCount: view.questionCount,
    estimatedMinutes: view.estimatedMinutes,
    result: view.result,
    validation: view.validation,
    bilanHref: view.status === "validee" ? staffBilanHref(studentId) : null,
    now: now.toISOString(),
    student: { id: s.profile.id, firstName: s.profile.firstName, lastName: s.profile.lastName, licence: s.profile.licence },
    template: structuredClone(template),
    questions: structuredClone(questions),
    answers: attempt ? answersOf(questions, attempt.answers) : [],
    previousAttempts: (record?.cancelled ?? []).map(cancelledView),
    practicalMax: { ...PRACTICAL_MAX },
    finalHoursBounds: { min: template.legalMinimumHours ?? 1, max: MAX_FINAL_HOURS },
    canValidate: permissions.includes("eleves.gerer") && view.status === "terminee",
    canReset: permissions.includes("evaluations.reinitialiser") && view.status !== "a_realiser",
  };
}

/** Every active student's evaluation (to validate first), with the template library. */
export function readEvaluationsOverview(tenantSlug: string, now: Date): EvaluationsOverview {
  const t = tenantState(tenantSlug, now);
  const records = recordsOf(t, now);
  const rows: EvaluationsOverview["rows"] = [...t.students.values()]
    .filter((s) => !s.profile.archived)
    .map((s) => {
      const attempt = records.get(s.profile.id)?.current ?? null;
      const { template, training, withAccompaniment } = pathOf(s.profile, attempt);
      return {
        studentId: s.profile.id,
        firstName: s.profile.firstName,
        lastName: s.profile.lastName,
        templateId: template.id,
        templateLabel: templateLabelOf(template, training),
        withAccompaniment,
        status: statusOf(attempt),
        submittedAt: attempt?.result.submittedAt ?? null,
        estimatedHours: attempt?.result.estimatedHours ?? null,
        validatedAt: attempt?.validation?.validatedAt ?? null,
        finalHours: attempt?.validation?.finalHours ?? null,
      };
    });
  rows.sort((a, b) => {
    if (a.status !== b.status) return STATUS_ORDER[a.status] - STATUS_ORDER[b.status];
    if (a.status === "terminee") return (a.submittedAt ?? "").localeCompare(b.submittedAt ?? "");
    if (a.status === "validee") return (b.validatedAt ?? "").localeCompare(a.validatedAt ?? "");
    return a.lastName.localeCompare(b.lastName, "fr") || a.firstName.localeCompare(b.firstName, "fr");
  });
  return { now: now.toISOString(), rows, templates: readEvaluationTemplates() };
}

/** The template library (read-only), with the keys. */
export function readEvaluationTemplates(): EvaluationTemplate[] {
  return structuredClone(TEMPLATES);
}

// ---------------------------------------------------------------------------
// Mutations

function questionList(numbers: number[]): string {
  if (numbers.length === 1) return `la question ${numbers[0]}`;
  return `les questions ${numbers.slice(0, -1).join(", ")} et ${numbers[numbers.length - 1]}`;
}

/**
 * « Terminer mon évaluation »: irreversible. Codes "deja_terminee" (already completed or validated)
 * and "incomplet" (fieldErrors keyed by question id; `error` names the question numbers).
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
  const { template, training, withAccompaniment, questions } = pathOf(s.profile, null);
  const kept: Record<string, string> = {};
  const fieldErrors: Record<string, string> = {};
  const missing: number[] = [];
  questions.forEach((q, index) => {
    const value = Object.hasOwn(answers, q.id) ? answers[q.id] : undefined;
    if (typeof value === "string" && q.options.some((o) => o.id === value)) {
      kept[q.id] = value;
    } else {
      fieldErrors[q.id] = "Choisissez une réponse.";
      missing.push(index + 1);
    }
  });
  if (missing.length > 0) {
    return {
      ok: false,
      code: "incomplet",
      error: `Répondez à toutes les questions avant de terminer : il manque ${questionList(missing)}.`,
      fieldErrors,
    };
  }
  record.current = {
    templateId: template.id,
    training,
    withAccompaniment,
    answers: kept,
    result: computeResult(template, withAccompaniment, kept, now.toISOString()),
    validation: null,
  };
  return { ok: true, data: { evaluation: studentView(s, record.current) } };
}

/**
 * « Valider et signer » (rights checked by the API layer). Only from "terminee". Codes
 * "introuvable", "etat", "invalide" (fieldErrors "practical.habiletes", "practical.emotivite",
 * "finalHours", "comment"). Whole hours from the legal minimum (1 h without one) to 80 h; a comment
 * is required when the retained hours differ from the estimate. Logged in the audit journal.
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
  const attempt = recordsOf(t, now).get(studentId)?.current ?? null;
  if (!attempt) {
    return { ok: false, code: "etat", error: `${s.profile.firstName} n'a pas encore terminé son évaluation de départ : il n'y a rien à valider.` };
  }
  if (attempt.validation) return { ok: false, code: "etat", error: "Cette évaluation est déjà validée et signée." };

  const template = templateOf(attempt.templateId);
  const minHours = template.legalMinimumHours ?? 1;
  const fieldErrors: Record<string, string> = {};
  for (const id of PRACTICAL_RUBRICS) {
    const value: unknown = input.practical?.[id];
    if (typeof value !== "number" || !Number.isInteger(value) || value < 0 || value > PRACTICAL_MAX[id]) {
      fieldErrors[`practical.${id}`] = `Indiquez une note entière de 0 à ${PRACTICAL_MAX[id]}.`;
    }
  }
  const finalHours: unknown = input.finalHours;
  const hoursValid = typeof finalHours === "number" && Number.isInteger(finalHours) && finalHours >= minHours && finalHours <= MAX_FINAL_HOURS;
  if (!hoursValid) {
    fieldErrors.finalHours =
      template.legalMinimumHours === null
        ? `Indiquez un nombre d'heures entier, de 1 à ${MAX_FINAL_HOURS} h.`
        : `Indiquez un nombre d'heures entier, de ${minHours} h (minimum légal) à ${MAX_FINAL_HOURS} h.`;
  }
  const comment = typeof input.comment === "string" ? input.comment.trim() : "";
  if (comment.length > COMMENT_MAX) {
    fieldErrors.comment = "1 000 caractères au maximum.";
  } else if (!comment && hoursValid && input.finalHours !== attempt.result.estimatedHours) {
    fieldErrors.comment = "Expliquez pourquoi le volume retenu diffère de l'estimation.";
  }
  if (Object.keys(fieldErrors).length > 0) {
    return { ok: false, code: "invalide", error: "Vérifiez les champs signalés.", fieldErrors };
  }

  const validation: EvaluationValidation = {
    validatedAt: now.toISOString(),
    validatedBy: actorName,
    finalHours: input.finalHours,
    practicalScores: PRACTICAL_RUBRICS.map((id) => ({
      rubricId: id,
      label: RUBRICS[id].label,
      source: RUBRICS[id].source,
      score: input.practical[id],
      max: PRACTICAL_MAX[id],
    })),
    comment,
  };
  attempt.validation = validation;
  logAudit(t, actorName, "eleves", validationSummary(s, attempt, validation.finalHours), now);
  return { ok: true, data: { validation: structuredClone(validation) } };
}

/**
 * « Réinitialiser l'évaluation » (rights checked by the API layer): from "terminee" or "validee",
 * the student takes it again. The attempt is kept as cancelled and the reset is logged with its
 * reason. Codes "introuvable", "etat", "invalide" (fieldErrors "reason": 5 to 500 characters).
 */
export function writeResetEvaluation(tenantSlug: string, studentId: string, reason: string, actorName: string, now: Date): ActionResult {
  const t = tenantState(tenantSlug, now);
  const s = t.students.get(studentId);
  if (!s) return { ok: false, code: "introuvable", error: "Élève introuvable." };
  const record = recordOf(t, studentId, now);
  const attempt = record.current;
  if (!attempt) {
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
  record.cancelled.unshift({ ...attempt, resetAt: now.toISOString(), resetBy: actorName, reason: text });
  record.current = null;
  logAudit(t, actorName, "eleves", `Évaluation de départ réinitialisée (${fullName(s.profile)}) — motif : ${text}`, now);
  return { ok: true };
}
