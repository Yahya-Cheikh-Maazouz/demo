// Reference data of the mock backend: auto-écoles, their staff, vehicles, accounts and students.
// Only src/lib/mock/store.ts reads this file.

import { PLATFORM_TENANT_SLUG } from "@/lib/auth-constants";
import type {
  BookingRules,
  DocumentStatus,
  HourPack,
  Instructor,
  MeetingPlace,
  MemberStatus,
  PackageOffer,
  Permission,
  PlatformPlan,
  PricingSettings,
  Role,
  SchoolRules,
  StaffRole,
  StudentProfile,
  SubscriptionStatus,
  Tenant,
  User,
  Vehicle,
} from "@/lib/types";

export const DEFAULT_TENANT_SLUG = "dupont";

export const TENANTS: Tenant[] = [
  {
    slug: "dupont",
    name: "Auto-école Dupont",
    logoInitials: "AD",
    brandColor: "#0f766e",
    city: "Paris 11e",
    phone: "01 43 55 12 34",
    email: "contact@ecole-dupont.fr",
  },
  {
    slug: "conduite-plus",
    name: "Conduite Plus",
    logoInitials: "CP",
    brandColor: "#4338ca",
    city: "Lyon 3e",
    phone: "04 78 60 21 09",
    email: "bonjour@conduite-plus.fr",
  },
];

// ---------------------------------------------------------------------------
// Staff and vehicles: each auto-école has its own, nothing is shared between tenants.

export type Staff = {
  /**
   * The second instructor of the demo schools is on leave for a few days. Empty for a school just
   * created from the platform back-office.
   */
  instructors: Instructor[];
  /** A lesson takes the first free vehicle with the student's gearbox. */
  vehicles: Vehicle[];
  agency: string;
  meetingPoints: Record<string, string>;
};

// Instructors carry their licence categories, their véhicule attitré and the tags of the day view
// (planning spec of 2 Dec 2026); vehicles their licence category (« B » manual, « B78 » automatic).
export const STAFF: Record<string, Staff> = {
  dupont: {
    instructors: [
      { id: "i-sophie", firstName: "Sophie", lastName: "Laurent", categories: ["B", "B78"], vehicleId: "v-clio", tags: ["Référente", "AAC"] },
      { id: "i-karim", firstName: "Karim", lastName: "Benali", categories: ["B", "B78", "A2"], vehicleId: "v-208-paris", tags: ["Examens", "Pédagogie"] },
    ],
    vehicles: [
      { id: "v-clio", label: "Renault Clio V", plate: "GH-482-TK", gearbox: "manuelle", category: "B" },
      { id: "v-208-paris", label: "Peugeot 208", plate: "GB-905-LM", gearbox: "manuelle", category: "B" },
      { id: "v-yaris", label: "Toyota Yaris Hybride", plate: "FK-219-PL", gearbox: "automatique", category: "B78" },
    ],
    agency: "Agence — 12 place de la République, Paris 11e",
    meetingPoints: {
      "i-sophie": "Agence — 12 place de la République, Paris 11e",
      "i-karim": "Métro Oberkampf, sortie 1",
    },
  },
  "conduite-plus": {
    instructors: [
      { id: "i-lucas", firstName: "Lucas", lastName: "Moreau", categories: ["B", "B78"], vehicleId: "v-208", tags: ["Référent", "Examens"] },
      // Not qualified for B78 (automatic): the « qualification » finding of the form can be shown.
      { id: "i-amina", firstName: "Amina", lastName: "Haddad", categories: ["B"], vehicleId: "v-polo", tags: ["AAC", "Pédagogie"] },
    ],
    vehicles: [
      { id: "v-208", label: "Peugeot 208", plate: "EV-731-RZ", gearbox: "manuelle", category: "B" },
      { id: "v-polo", label: "Volkswagen Polo", plate: "FA-442-SN", gearbox: "manuelle", category: "B" },
      { id: "v-zoe", label: "Renault Zoe", plate: "FT-058-KA", gearbox: "automatique", category: "B78" },
    ],
    agency: "Agence — 24 cours Lafayette, Lyon 3e",
    meetingPoints: {
      "i-lucas": "Agence — 24 cours Lafayette, Lyon 3e",
      "i-amina": "Métro Part-Dieu, sortie Vivier Merle",
    },
  },
};

/**
 * Saved meeting places (« lieux de rendez-vous », Réglages): the frequent departures besides the
 * agency, which is always the default place. Fictitious labels.
 */
export const MEETING_PLACES: Record<string, MeetingPlace[]> = {
  dupont: [
    { id: "lieu-dupont-oberkampf", label: "Métro Oberkampf, sortie 1", address: "Rue Oberkampf, 75011 Paris", office: null },
    { id: "lieu-dupont-vincennes", label: "Gare de Vincennes, parvis nord", address: "Avenue du Général de Gaulle, 94300 Vincennes", office: null },
    { id: "lieu-dupont-mairie", label: "Parking de la mairie du 11e", address: "12 place Léon Blum, 75011 Paris", office: null },
  ],
  "conduite-plus": [
    { id: "lieu-cp-partdieu", label: "Métro Part-Dieu, sortie Vivier Merle", address: "Boulevard Vivier Merle, 69003 Lyon", office: null },
    { id: "lieu-cp-perrache", label: "Gare de Perrache, dépose-minute", address: "Cours de Verdun, 69002 Lyon", office: null },
  ],
};

/** Offices (sites) of each auto-école. */
export const OFFICES: Record<string, string[]> = {
  dupont: ["Paris République"],
  "conduite-plus": ["Lyon Part-Dieu"],
};

/**
 * Team members without a login in the demo: the instructors (their space is not built yet) and a
 * pending invitation. Staff with a login come from USERS.
 */
export const TEAM_FIXTURES: Record<
  string,
  Array<{
    id: string;
    firstName: string;
    lastName: string;
    email: string;
    role: StaffRole;
    status: MemberStatus;
    twoFactorEnabled: boolean;
    /** Days since the last activity, or since the invitation for status "invitation". */
    daysAgo: number;
  }>
> = {
  dupont: [
    { id: "i-sophie", firstName: "Sophie", lastName: "Laurent", email: "sophie.laurent@ecole-dupont.fr", role: "moniteur", status: "actif", twoFactorEnabled: false, daysAgo: 0 },
    { id: "i-karim", firstName: "Karim", lastName: "Benali", email: "karim.benali@ecole-dupont.fr", role: "moniteur", status: "actif", twoFactorEnabled: false, daysAgo: 1 },
    { id: "u-invite-dupont", firstName: "Yasmine", lastName: "Cherif", email: "yasmine.cherif@ecole-dupont.fr", role: "assistante", status: "invitation", twoFactorEnabled: false, daysAgo: 2 },
  ],
  "conduite-plus": [
    { id: "i-lucas", firstName: "Lucas", lastName: "Moreau", email: "lucas.moreau@conduite-plus.fr", role: "moniteur", status: "actif", twoFactorEnabled: false, daysAgo: 0 },
    { id: "i-amina", firstName: "Amina", lastName: "Haddad", email: "amina.haddad@conduite-plus.fr", role: "moniteur", status: "actif", twoFactorEnabled: false, daysAgo: 3 },
  ],
};

// ---------------------------------------------------------------------------
// Rules and offers: defaults of each auto-école, then changed by the gérant in Réglages
// (the tenant state of store.ts holds the live copy).

export const BOOKING_RULES: BookingRules = {
  minNoticeHours: 24,
  freeCancellationHours: 48,
  // The client's example (meeting of 1 Nov 2026): 2 appointments and 4 h a week at most.
  maxLessonsPerWeek: 2,
  maxHoursPerWeek: 4,
  lateCancellationCharged: true,
  // Planning spec of 2 Dec 2026 (R04): 2 h of driving per student and Paris day, every instructor.
  maxDrivingHoursPerDay: 2,
  restrictedToReferent: false,
  // Client feedback of 18 Nov 2026 (student planning): defaults of a new school.
  requireInstructorConfirmation: true,
  lateCancellationPolicy: "justificatif",
  requireValidatedEvaluation: false,
  requireTheoryExam: false,
  codeUnregisterHours: 24,
};

export const DEFAULT_RULES: SchoolRules = {
  booking: BOOKING_RULES,
  lowBalanceThresholdHours: 2,
  cashValidationThreshold: 500,
  // « Contrôle selon les paiements » (client video of 25 Nov 2026): the hours a student books are the
  // hours financed by their payments; blocked at 0 h only while a payment is due; the gérant can
  // unblock a student.
  paymentControl: { mode: "controle_paiements", blockAtZeroWhenPaymentDue: true, allowManualUnblock: true },
};

/**
 * Booking rules of the demo schools that differ from BOOKING_RULES, so both behaviours can be
 * shown: Dupont asks for a validated starting evaluation and accepts late cancellations with a
 * proof; Conduite Plus blocks them (« contactez l'agence ») and books 48 h ahead.
 */
export const BOOKING_RULES_BY_TENANT: Record<string, Partial<BookingRules>> = {
  dupont: {
    requireValidatedEvaluation: true,
    lateCancellationPolicy: "justificatif",
    requireInstructorConfirmation: true,
    freeCancellationHours: 48,
  },
  "conduite-plus": {
    minNoticeHours: 48,
    requireValidatedEvaluation: false,
    lateCancellationPolicy: "blocage",
  },
};

/** Package every seeded student is enrolled in. */
export const DEFAULT_PACKAGE_ID = "pkg-b20";

const PACKAGES: PackageOffer[] = [
  {
    id: DEFAULT_PACKAGE_ID,
    name: "Forfait B — 20 h",
    hours: 20,
    price: 1200,
    description: "Accès au code en ligne, 20 h de conduite et accompagnement à l'examen.",
    active: true,
  },
  {
    id: "pkg-auto13",
    name: "Forfait B boîte auto — 13 h",
    hours: 13,
    price: 890,
    description: "13 h de conduite sur boîte automatique, le minimum légal.",
    active: true,
  },
  {
    id: "pkg-aac",
    name: "Forfait AAC — 20 h",
    hours: 20,
    price: 1290,
    description: "Conduite accompagnée dès 15 ans : 20 h, rendez-vous pédagogiques compris.",
    active: true,
  },
  {
    id: "pkg-ete",
    name: "Forfait été — 15 h",
    hours: 15,
    price: 850,
    description: "Offre saisonnière, plus proposée aux nouveaux élèves.",
    active: false,
  },
];

export const HOUR_PACKS: HourPack[] = [
  { id: "pack-1", label: "1 heure de conduite", hours: 1, price: 60, description: "Pour une séance ponctuelle." },
  { id: "pack-5", label: "Pack 5 heures", hours: 5, price: 300, description: "Le plus simple pour avancer." },
  {
    id: "pack-10",
    label: "Pack 10 heures",
    hours: 10,
    price: 580,
    description: "20 € d'économie sur le tarif horaire.",
    highlighted: true,
  },
];

export const DEFAULT_PRICING: PricingSettings = {
  hourlyRate: 60,
  registrationFee: 50,
  packages: PACKAGES,
  hourPacks: HOUR_PACKS,
};

export const FINANCERS = ["Personnel", "CPF", "France Travail", "Employeur", "Mission locale", "Permis à 1 € par jour"];

// ---------------------------------------------------------------------------
// Subscription to the platform. Names, prices and limits are placeholders until Ali sets them.

export const PLATFORM_PLANS: PlatformPlan[] = [
  { id: "essentiel", name: "Essentiel", monthlyPrice: 59, limits: { students: 20, instructors: 3, offices: 1 } },
  { id: "pro", name: "Pro", monthlyPrice: 119, limits: { students: 60, instructors: 8, offices: 3 } },
  { id: "reseau", name: "Réseau", monthlyPrice: 249, limits: { students: 200, instructors: 25, offices: 10 } },
];

export const SUBSCRIPTIONS: Record<string, { planId: string; status: SubscriptionStatus; renewsInDays: number }> = {
  // 16 active students out of 20: the 80 % warning shows from the start.
  dupont: { planId: "essentiel", status: "actif", renewsInDays: 12 },
  "conduite-plus": { planId: "pro", status: "actif", renewsInDays: 20 },
};

// ---------------------------------------------------------------------------
// Accounts and rights

/** The planning rights of the spec of 2 Dec 2026 (PLANNING_PERMISSIONS of src/lib/permissions.ts). */
const PLANNING_RIGHTS: Permission[] = [
  "planning.voir",
  "planning.gerer",
  "planning.modifier",
  "planning.annuler",
  "planning.supprimer",
  "planning.presence",
  "planning.indisponibilites",
  "planning.exception",
  "planning.rdvpermis",
  "planning.exporter",
];

export const ALL_PERMISSIONS: Permission[] = [
  ...PLANNING_RIGHTS,
  "planning.forcer",
  "eleves.voir",
  "eleves.gerer",
  "documents.valider",
  "caisse.encaisser",
  "caisse.valider",
  "finances.voir",
  "impayes.voir",
  "tarifs.gerer",
  "regles.gerer",
  "equipe.gerer",
  "abonnement.gerer",
  "administratif.gerer",
  "identite.gerer",
  "evaluations.reinitialiser",
  "contrats.gerer",
  "contrats.signer",
];

/** Default rights per role (spec, section 1). The gérant can then adjust them per person. */
export const ROLE_PERMISSIONS: Record<Role, Permission[]> = {
  super_admin: [],
  gerant: ALL_PERMISSIONS,
  // Same planning rights as the gérant (spec D01, parity); « forcer » stays the gérant's (sync screens).
  assistante: [
    ...PLANNING_RIGHTS,
    "eleves.voir",
    "eleves.gerer",
    "documents.valider",
    "caisse.encaisser",
    // The dashboard's money rights (D20): both by default; the gérant may close them per role or person.
    "finances.voir",
    "impayes.voir",
    "administratif.gerer",
    // Prepares the training contracts and collects the student's and the guardian's signatures;
    // signing for the school ("contrats.signer") stays the gérant's unless opened for her.
    "contrats.gerer",
  ],
  moniteur: ["planning.voir"],
  eleve: [],
  parent: [],
};

export type MockUser = Omit<User, "permissions"> & {
  password: string;
  totpCode?: string;
  /** Per-person overrides decided by the gérant. */
  grantedPermissions?: Permission[];
  revokedPermissions?: Permission[];
};

export const USERS: MockUser[] = [
  {
    id: "u-jules",
    tenantSlug: "dupont",
    role: "eleve",
    firstName: "Jules",
    lastName: "Durand",
    email: "jules.durand@exemple.fr",
    twoFactorEnabled: false,
    password: "demo1234",
  },
  {
    id: "u-gerant-dupont",
    tenantSlug: "dupont",
    role: "gerant",
    firstName: "Claire",
    lastName: "Dupont",
    email: "gerant@ecole-dupont.fr",
    twoFactorEnabled: true,
    password: "demo1234",
    totpCode: "123456",
  },
  {
    id: "u-assistante-dupont",
    tenantSlug: "dupont",
    role: "assistante",
    firstName: "Lucie",
    lastName: "Bernard",
    email: "assistante@ecole-dupont.fr",
    twoFactorEnabled: true,
    password: "demo1234",
    totpCode: "123456",
  },
  {
    id: "u-ines",
    tenantSlug: "conduite-plus",
    role: "eleve",
    firstName: "Inès",
    lastName: "Martin",
    email: "ines.martin@exemple.fr",
    twoFactorEnabled: false,
    password: "demo1234",
  },
  {
    id: "u-gerant-cp",
    tenantSlug: "conduite-plus",
    role: "gerant",
    firstName: "Marc",
    lastName: "Rivière",
    email: "gerant@conduite-plus.fr",
    twoFactorEnabled: true,
    password: "demo1234",
    totpCode: "123456",
  },
  // Instructors log in with the id of their Instructor record (STAFF), so the link is direct.
  {
    id: "i-sophie",
    tenantSlug: "dupont",
    role: "moniteur",
    firstName: "Sophie",
    lastName: "Laurent",
    email: "sophie.laurent@ecole-dupont.fr",
    twoFactorEnabled: false,
    password: "demo1234",
    // Granted by the gérant: she validates starting evaluations from her lesson sheet, after the
    // practical part in the car (the PWA has no other use of this right).
    grantedPermissions: ["eleves.gerer"],
  },
  {
    id: "i-karim",
    tenantSlug: "dupont",
    role: "moniteur",
    firstName: "Karim",
    lastName: "Benali",
    email: "karim.benali@ecole-dupont.fr",
    twoFactorEnabled: false,
    password: "demo1234",
  },
  {
    id: "i-lucas",
    tenantSlug: "conduite-plus",
    role: "moniteur",
    firstName: "Lucas",
    lastName: "Moreau",
    email: "lucas.moreau@conduite-plus.fr",
    twoFactorEnabled: false,
    password: "demo1234",
  },
  // Léa Fontaine (minor, AAC): her login is the id of her student record, like Jules's. The
  // guardian rules still apply to her (guardian.ts): her parent decides the authorisations.
  {
    id: "s-lea",
    tenantSlug: "dupont",
    role: "eleve",
    firstName: "Léa",
    lastName: "Fontaine",
    email: "lea.fontaine@exemple.fr",
    twoFactorEnabled: false,
    password: "demo1234",
  },
  // Nina Petit (adult, conduite supervisée): AFFI and rendez-vous préalable already done, so her
  // log book is open (parcours-seed.ts). Same mapping as Léa: the id of her student record.
  {
    id: "s-nina",
    tenantSlug: "dupont",
    role: "eleve",
    firstName: "Nina",
    lastName: "Petit",
    email: "nina.petit@exemple.fr",
    twoFactorEnabled: false,
    password: "demo1234",
  },
  // Legal guardian of Léa Fontaine (minor, AAC): see GUARDIANS.
  {
    id: "u-parent-fontaine",
    tenantSlug: "dupont",
    role: "parent",
    firstName: "Nathalie",
    lastName: "Fontaine",
    email: "n.fontaine@exemple.fr",
    twoFactorEnabled: false,
    password: "demo1234",
  },
  // Théa Marchand (minor, AAC, enrolled two days ago, no contract yet): the 3-signature contract of
  // the demo (training contract, client feedback of 25–26 Nov 2026). Fictional people.
  {
    id: "s-thea",
    tenantSlug: "dupont",
    role: "eleve",
    firstName: "Théa",
    lastName: "Marchand",
    email: "thea.marchand@exemple.fr",
    twoFactorEnabled: false,
    password: "demo1234",
  },
  // Her father and legal guardian: signs the contract remotely from the parent space.
  {
    id: "u-parent-marchand",
    tenantSlug: "dupont",
    role: "parent",
    firstName: "Olivier",
    lastName: "Marchand",
    email: "o.marchand@exemple.fr",
    twoFactorEnabled: false,
    password: "demo1234",
  },
  // Platform support team (super-admin): signs in on admin.<domaine> only, never on a school.
  // Fictional person and address.
  {
    id: "u-superadmin",
    tenantSlug: PLATFORM_TENANT_SLUG,
    role: "super_admin",
    firstName: "Camille",
    lastName: "Perrin",
    email: "support@plateforme-autoecole.fr",
    twoFactorEnabled: true,
    password: "demo1234",
    totpCode: "123456",
  },
];

/** Children of each parent account (student ids of the same auto-école). */
export const GUARDIANS: Record<string, string[]> = {
  "u-parent-fontaine": ["s-lea"],
  "u-parent-marchand": ["s-thea"],
};

// ---------------------------------------------------------------------------
// Students

export type DocumentId = "doc-identite" | "doc-domicile" | "doc-ephoto" | "doc-assr" | "doc-jdc";

export type StudentFixture = Pick<
  StudentProfile,
  "id" | "firstName" | "lastName" | "email" | "phone" | "birthDate" | "gender" | "neph" | "address" | "office"
> &
  Partial<
    Pick<
      StudentProfile,
      "training" | "gearbox" | "accelerated" | "isMinor" | "legalGuardian" | "restrictedToReferent" | "birthPlace" | "nephStatus"
    >
  > & {
    /** 0 or 1: index of the referent in Staff.instructors. */
    referent: 0 | 1;
    enrolledDaysAgo: number;
    /**
     * Hours paid on top of what is consumed and booked, which drives the balance state:
     * > 2 ok, 1–2 low, 0 exhausted, < 0 uncovered (booked lessons not paid).
     * Ignored for scripted students, whose lessons and payments are written by hand.
     */
    balanceDelta: number;
    /** Scripted story (the students who have a login): fixed lessons and payments. */
    scripted?: boolean;
    documents: Partial<Record<DocumentId, DocumentStatus>>;
  };

const PARIS_OFFICE = "Paris République";
const LYON_OFFICE = "Lyon Part-Dieu";

export const STUDENTS: Record<string, StudentFixture[]> = {
  dupont: [
    {
      id: "u-jules",
      firstName: "Jules",
      lastName: "Durand",
      email: "jules.durand@exemple.fr",
      phone: "06 12 34 56 90",
      birthDate: "2007-03-14T00:00:00.000Z",
      gender: "Homme",
      neph: "210376123476",
      address: { line1: "12 rue Oberkampf", postalCode: "75011", city: "Paris" },
      office: PARIS_OFFICE,
      referent: 0,
      enrolledDaysAgo: 41,
      balanceDelta: 0,
      scripted: true,
      documents: { "doc-identite": "valide", "doc-domicile": "refuse", "doc-ephoto": "en_verification" },
    },
    {
      id: "s-lea",
      firstName: "Léa",
      lastName: "Fontaine",
      email: "lea.fontaine@exemple.fr",
      phone: "06 48 21 77 03",
      birthDate: "2009-05-02T00:00:00.000Z",
      gender: "Femme",
      neph: "230914587210",
      address: { line1: "4 rue de Malte", postalCode: "75011", city: "Paris" },
      office: PARIS_OFFICE,
      training: "AAC",
      isMinor: true,
      legalGuardian: {
        name: "Nathalie Fontaine",
        phone: "06 61 30 42 88",
        email: "n.fontaine@exemple.fr",
        quality: "mere",
        address: null,
        sameAddressAsStudent: true,
      },
      referent: 0,
      enrolledDaysAgo: 60,
      balanceDelta: 4,
      documents: { "doc-identite": "valide", "doc-domicile": "valide", "doc-ephoto": "valide", "doc-assr": "en_verification" },
    },
    {
      id: "s-hugo",
      firstName: "Hugo",
      lastName: "Lefèvre",
      email: "hugo.lefevre@exemple.fr",
      phone: "07 82 15 64 39",
      birthDate: "2004-01-22T00:00:00.000Z",
      gender: "Homme",
      neph: "200118342907",
      address: { line1: "31 boulevard Voltaire", postalCode: "75011", city: "Paris" },
      office: PARIS_OFFICE,
      gearbox: "automatique",
      referent: 1,
      enrolledDaysAgo: 75,
      balanceDelta: -2,
      documents: { "doc-identite": "valide", "doc-domicile": "valide", "doc-ephoto": "valide", "doc-assr": "valide", "doc-jdc": "valide" },
    },
    {
      id: "s-sarah",
      firstName: "Sarah",
      lastName: "Mercier",
      email: "sarah.mercier@exemple.fr",
      phone: "06 27 93 10 54",
      birthDate: "2006-09-08T00:00:00.000Z",
      gender: "Femme",
      neph: "220587663041",
      address: { line1: "9 rue Saint-Maur", postalCode: "75011", city: "Paris" },
      office: PARIS_OFFICE,
      referent: 0,
      enrolledDaysAgo: 30,
      balanceDelta: 8,
      documents: { "doc-identite": "en_verification", "doc-domicile": "en_verification", "doc-ephoto": "valide" },
    },
    {
      id: "s-mehdi",
      firstName: "Mehdi",
      lastName: "Ait Ouali",
      email: "mehdi.aitouali@exemple.fr",
      phone: "06 90 44 18 72",
      birthDate: "2001-11-30T00:00:00.000Z",
      gender: "Homme",
      neph: "190662018345",
      birthPlace: "Créteil (94)",
      address: { line1: "56 rue de la Roquette", postalCode: "75011", city: "Paris" },
      office: PARIS_OFFICE,
      referent: 1,
      enrolledDaysAgo: 90,
      balanceDelta: 1,
      documents: { "doc-identite": "valide", "doc-domicile": "valide", "doc-ephoto": "valide", "doc-assr": "valide", "doc-jdc": "valide" },
    },
    {
      id: "s-camille",
      firstName: "Camille",
      lastName: "Roux",
      email: "camille.roux@exemple.fr",
      phone: "07 51 66 29 80",
      birthDate: "2008-04-17T00:00:00.000Z",
      gender: "Femme",
      neph: "240231870562",
      birthPlace: "Paris 12e (75)",
      address: { line1: "2 passage Saint-Ambroise", postalCode: "75011", city: "Paris" },
      office: PARIS_OFFICE,
      accelerated: true,
      referent: 0,
      enrolledDaysAgo: 18,
      balanceDelta: 0,
      documents: { "doc-identite": "valide", "doc-ephoto": "en_verification" },
    },
    {
      id: "s-tom",
      firstName: "Tom",
      lastName: "Girard",
      email: "tom.girard@exemple.fr",
      phone: "06 33 08 75 21",
      birthDate: "2007-07-25T00:00:00.000Z",
      gender: "Homme",
      neph: "230409126687",
      address: { line1: "18 rue Amelot", postalCode: "75011", city: "Paris" },
      office: PARIS_OFFICE,
      referent: 1,
      enrolledDaysAgo: 52,
      balanceDelta: 5,
      documents: { "doc-identite": "valide", "doc-domicile": "valide", "doc-ephoto": "valide", "doc-assr": "valide" },
    },
    {
      id: "s-nina",
      firstName: "Nina",
      lastName: "Petit",
      email: "nina.petit@exemple.fr",
      phone: "07 24 59 81 36",
      birthDate: "2005-02-11T00:00:00.000Z",
      gender: "Femme",
      neph: "210855304419",
      address: { line1: "7 cité Popincourt", postalCode: "75011", city: "Paris" },
      office: PARIS_OFFICE,
      // Conduite supervisée: AFFI and rendez-vous préalable already done (parcours-seed.ts).
      training: "CS",
      referent: 0,
      enrolledDaysAgo: 120,
      balanceDelta: 3,
      documents: { "doc-identite": "valide", "doc-domicile": "valide", "doc-ephoto": "valide", "doc-assr": "valide", "doc-jdc": "valide" },
    },
  ],
  "conduite-plus": [
    {
      id: "u-ines",
      firstName: "Inès",
      lastName: "Martin",
      email: "ines.martin@exemple.fr",
      phone: "07 61 22 48 15",
      birthDate: "2008-06-02T00:00:00.000Z",
      gender: "Femme",
      neph: "220891456318",
      address: { line1: "8 rue Paul Bert", postalCode: "69003", city: "Lyon" },
      office: LYON_OFFICE,
      referent: 0,
      enrolledDaysAgo: 41,
      balanceDelta: 0,
      scripted: true,
      documents: { "doc-identite": "valide", "doc-domicile": "refuse", "doc-ephoto": "en_verification" },
    },
    {
      id: "s-theo",
      firstName: "Théo",
      lastName: "Blanc",
      email: "theo.blanc@exemple.fr",
      phone: "06 14 87 52 30",
      birthDate: "2006-12-03T00:00:00.000Z",
      gender: "Homme",
      neph: "220730918845",
      address: { line1: "15 rue Garibaldi", postalCode: "69003", city: "Lyon" },
      office: LYON_OFFICE,
      referent: 1,
      enrolledDaysAgo: 35,
      balanceDelta: 3,
      documents: { "doc-identite": "valide", "doc-domicile": "en_verification", "doc-ephoto": "valide" },
    },
    {
      id: "s-manon",
      firstName: "Manon",
      lastName: "Garnier",
      email: "manon.garnier@exemple.fr",
      phone: "07 39 20 61 47",
      birthDate: "2005-08-19T00:00:00.000Z",
      gender: "Femme",
      neph: "210664380192",
      address: { line1: "40 avenue Félix Faure", postalCode: "69003", city: "Lyon" },
      office: LYON_OFFICE,
      referent: 0,
      enrolledDaysAgo: 70,
      balanceDelta: -1,
      documents: { "doc-identite": "valide", "doc-domicile": "valide", "doc-ephoto": "valide", "doc-assr": "valide", "doc-jdc": "valide" },
    },
    {
      id: "s-yanis",
      firstName: "Yanis",
      lastName: "Chevalier",
      email: "yanis.chevalier@exemple.fr",
      phone: "06 58 03 94 26",
      birthDate: "2007-10-27T00:00:00.000Z",
      gender: "Homme",
      neph: "230118745530",
      address: { line1: "3 rue Servient", postalCode: "69003", city: "Lyon" },
      office: LYON_OFFICE,
      referent: 1,
      enrolledDaysAgo: 22,
      balanceDelta: 6,
      documents: { "doc-identite": "valide" },
    },
  ],
};

// More students with a complete file, so the planning and the lists look like a real school. The
// optional 4th item sets the training profile (B by default) and the place of birth.
function extraStudents(
  slug: string,
  names: Array<[string, string, StudentProfile["gender"], Pick<StudentFixture, "training" | "birthPlace">?]>,
  place: { office: string; postalCode: string; city: string; street: string },
): StudentFixture[] {
  const deltas = [3, 5, 2, 6, 1, 4, 8, 3];
  return names.map(([firstName, lastName, gender, more], i) => ({
    ...more,
    id: `s-${slug}-${i + 1}`,
    firstName,
    lastName,
    email: `${firstName}.${lastName}`.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "") + "@exemple.fr",
    phone: `0${6 + (i % 2)} ${String(11 + i * 7).padStart(2, "0")} ${String(23 + i * 5).padStart(2, "0")} ${String(40 + i * 3).padStart(2, "0")} ${String(10 + i * 9).padStart(2, "0")}`,
    birthDate: `${2002 + (i % 6)}-${String(1 + ((i * 5) % 12)).padStart(2, "0")}-${String(3 + i * 3).padStart(2, "0")}T00:00:00.000Z`,
    gender,
    neph: String(200000000000 + (i + 1) * 13_579_246_8),
    address: { line1: `${4 + i * 6} ${place.street}`, postalCode: place.postalCode, city: place.city },
    office: place.office,
    referent: (i % 2) as 0 | 1,
    enrolledDaysAgo: 28 + i * 9,
    balanceDelta: deltas[i % deltas.length],
    documents:
      i % 3 === 0
        ? { "doc-identite": "valide", "doc-domicile": "valide", "doc-ephoto": "valide" }
        : { "doc-identite": "valide", "doc-domicile": "valide", "doc-ephoto": "valide", "doc-assr": "valide", "doc-jdc": "valide" },
  }));
}

STUDENTS.dupont.push(
  ...extraStudents(
    "dupont",
    [
      ["Adam", "Lambert", "Homme"],
      ["Chloé", "Faure", "Femme"],
      ["Lucas", "Bonnet", "Homme"],
      ["Emma", "Rousseau", "Femme"],
      ["Rayan", "Morel", "Homme"],
      // Adults in conduite accompagnée and supervisée, without a login or a parent: the RdvPermis
      // demo's candidates of filière CA and CS (rdvpermis.ts seedRdvPermisExams).
      ["Zoé", "Fournier", "Femme", { training: "AAC", birthPlace: "Saint-Mandé (94)" }],
      ["Nathan", "Gauthier", "Homme"],
      ["Jade", "Perrin", "Femme", { training: "CS", birthPlace: "Bobigny (93)" }],
    ],
    { office: PARIS_OFFICE, postalCode: "75011", city: "Paris", street: "rue de Charonne" },
  ),
);
STUDENTS["conduite-plus"].push(
  ...extraStudents(
    "cp",
    [
      ["Louise", "Robin", "Femme"],
      ["Ethan", "Clément", "Homme"],
      ["Lina", "Masson", "Femme"],
      ["Sacha", "Henry", "Homme"],
    ],
    { office: LYON_OFFICE, postalCode: "69003", city: "Lyon", street: "rue Moncey" },
  ),
);

/**
 * Students enrolled at the very end of the seed, after the generated timetable and the payments,
 * so the rest of the demo (timetable, invoices) stays the same: no lesson, no payment. Théa
 * Marchand, minor in conduite accompagnée enrolled two days ago with her father's parent account
 * (u-parent-marchand), her starting evaluation validated with more hours than the cheapest AAC
 * formula (evaluation.ts): the demo of « Créer le contrat » with 3 signatures. Fictional.
 */
export const NEW_STUDENTS: Record<string, StudentFixture[]> = {
  dupont: [
    {
      id: "s-thea",
      firstName: "Théa",
      lastName: "Marchand",
      email: "thea.marchand@exemple.fr",
      phone: "06 38 52 70 14",
      birthDate: "2010-04-09T00:00:00.000Z",
      birthPlace: "Montreuil (93)",
      gender: "Femme",
      neph: null,
      nephStatus: "demande_en_cours",
      address: { line1: "15 rue du Chemin Vert", postalCode: "75011", city: "Paris" },
      office: PARIS_OFFICE,
      training: "AAC",
      isMinor: true,
      legalGuardian: {
        name: "Olivier Marchand",
        phone: "06 47 92 15 38",
        email: "o.marchand@exemple.fr",
        quality: "pere",
        address: null,
        sameAddressAsStudent: true,
      },
      referent: 0,
      enrolledDaysAgo: 2,
      balanceDelta: 0,
      documents: { "doc-identite": "valide", "doc-ephoto": "en_verification" },
    },
  ],
};

/**
 * Staff dashboard demo (6 Dec 2026, dashboard-seed.ts): an active student who has had no lesson for
 * five weeks (« Élèves sans leçon depuis 4 semaines »), with a payment plan whose last instalment is
 * overdue (« Factures échues »). Seeded after the contracts, before the invoice numbering, with
 * lessons of their own ids: the rest of the demo stays the same. Fictional.
 */
export const DASHBOARD_STUDENTS: Record<string, StudentFixture[]> = {
  dupont: [
    {
      id: "s-romain",
      firstName: "Romain",
      lastName: "Lemoine",
      email: "romain.lemoine@exemple.fr",
      phone: "06 71 24 58 93",
      birthDate: "2003-09-21T00:00:00.000Z",
      birthPlace: "Vincennes (94)",
      gender: "Homme",
      neph: "210593847216",
      address: { line1: "31 rue de la Roquette", postalCode: "75011", city: "Paris" },
      office: PARIS_OFFICE,
      referent: 1,
      enrolledDaysAgo: 150,
      balanceDelta: 0,
      documents: { "doc-identite": "valide", "doc-domicile": "valide", "doc-ephoto": "valide", "doc-assr": "valide", "doc-jdc": "valide" },
    },
  ],
};

/**
 * Former students, archived once their licence was obtained (or their training stopped): the
 * staff dashboard's « Inscriptions par mois » over the year and « Permis obtenus sur 12 mois »
 * (their exam results: dashboard-seed.ts). Seeded archived right after Clara, without lessons nor
 * payments (one exam RDV this month for the first one, added by the dashboard demo). Fictional.
 */
export const FORMER_STUDENTS: Record<string, StudentFixture[]> = {
  dupont: [
    formerStudent("s-leonie", "Léonie", "Caron", "Femme", 330, "2006-02-11", { line1: "8 rue Saint-Maur", postalCode: "75011", city: "Paris" }, PARIS_OFFICE, 0),
    formerStudent("s-mael", "Maël", "Guérin", "Homme", 300, "2005-07-30", { line1: "22 boulevard Voltaire", postalCode: "75011", city: "Paris" }, PARIS_OFFICE, 1),
    formerStudent("s-anais", "Anaïs", "Bertrand", "Femme", 270, "2004-11-03", { line1: "3 passage Saint-Pierre Amelot", postalCode: "75011", city: "Paris" }, PARIS_OFFICE, 2),
    formerStudent("s-yasmine", "Yasmine", "Benoît", "Femme", 240, "2006-05-17", { line1: "47 rue Jean-Pierre Timbaud", postalCode: "75011", city: "Paris" }, PARIS_OFFICE, 3),
    formerStudent("s-noah", "Noah", "Lemaire", "Homme", 180, "2007-01-25", { line1: "12 rue Ternaux", postalCode: "75011", city: "Paris" }, PARIS_OFFICE, 4),
  ],
  "conduite-plus": [formerStudent("s-baptiste", "Baptiste", "Roche", "Homme", 230, "2005-10-08", { line1: "18 rue Paul Bert", postalCode: "69003", city: "Lyon" }, LYON_OFFICE, 0)],
};

function formerStudent(
  id: string,
  firstName: string,
  lastName: string,
  gender: StudentProfile["gender"],
  enrolledDaysAgo: number,
  birthDate: string,
  address: StudentFixture["address"],
  office: string,
  index: number,
): StudentFixture {
  return {
    id,
    firstName,
    lastName,
    email: `${firstName}.${lastName}`.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "") + "@exemple.fr",
    phone: `06 ${String(30 + index * 11)} ${String(41 + index * 7).padStart(2, "0")} ${String(52 + index * 3)} ${String(63 + index * 5)}`,
    birthDate: `${birthDate}T00:00:00.000Z`,
    gender,
    neph: String(210600000000 + (index + 1) * 24_681_357),
    address,
    office,
    referent: (index % 2) as 0 | 1,
    enrolledDaysAgo,
    balanceDelta: 0,
    documents: { "doc-identite": "valide", "doc-domicile": "valide", "doc-ephoto": "valide", "doc-assr": "valide", "doc-jdc": "valide" },
  };
}

export const REQUIRED_DOCUMENTS: Array<{
  id: DocumentId;
  label: string;
  description: string;
  sensitive: boolean;
  fileName: string;
}> = [
  {
    id: "doc-identite",
    label: "Pièce d'identité",
    description: "Carte d'identité ou passeport en cours de validité, recto et verso.",
    sensitive: true,
    fileName: "piece-identite.pdf",
  },
  {
    id: "doc-ephoto",
    label: "Photo-signature numérique",
    description: "Ticket e-photo délivré par un photographe ou une cabine agréés ANTS.",
    sensitive: false,
    fileName: "ticket-ephoto.jpg",
  },
  {
    id: "doc-domicile",
    label: "Justificatif de domicile",
    description: "Facture ou attestation de moins de 6 mois à votre nom.",
    sensitive: false,
    fileName: "facture-energie.pdf",
  },
  {
    id: "doc-assr",
    label: "Attestation ASSR 2 ou ASR",
    description: "Attestation scolaire de sécurité routière, ou attestation de sécurité routière.",
    sensitive: false,
    fileName: "attestation-assr.pdf",
  },
  {
    id: "doc-jdc",
    label: "Certificat de JDC",
    description: "Certificat de participation à la Journée défense et citoyenneté (17 à 25 ans).",
    sensitive: false,
    fileName: "certificat-jdc.pdf",
  },
];

export const REFUSAL_REASON_EXAMPLE = "Le document date de plus de 6 mois. Merci d'envoyer un justificatif récent.";
