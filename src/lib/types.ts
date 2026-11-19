// Domain types shared by the whole frontend. They mirror what the API will return;
// dates are ISO 8601 strings so they can cross the server/client boundary.

export type Role = "super_admin" | "gerant" | "assistante" | "moniteur" | "eleve" | "parent";

/**
 * Fine-grained rights. Each role has defaults (spec section 1) and the gérant can open or close a
 * right for one person: the UI must test permissions, never the role name.
 */
export type Permission =
  | "planning.voir"
  | "planning.gerer"
  /** Save a lesson despite an instructor/vehicle/leave conflict. */
  | "planning.forcer"
  | "eleves.voir"
  | "eleves.gerer"
  | "documents.valider"
  | "caisse.encaisser"
  /** Validate cash entries above the threshold set by the gérant. */
  | "caisse.valider"
  | "finances.voir"
  /** Packages (formules), hourly rate, registration fee, hour packs. */
  | "tarifs.gerer"
  /** Booking and cancellation rules, low-balance and cash-validation thresholds. */
  | "regles.gerer"
  /** Team accounts and per-person rights. */
  | "equipe.gerer"
  /** The school's own subscription to the platform (plan, quotas). */
  | "abonnement.gerer"
  /** Administratif module: quotes, invoices (and contracts): create, send, convert, cancel by a credit note. */
  | "administratif.gerer"
  /** The school's legal identity printed on its documents (raison sociale, SIRET, logo, labels…). */
  | "identite.gerer"
  /** Reset a student's starting evaluation (completed or validated) so they take it again; logged with its reason. */
  | "evaluations.reinitialiser";

export type Tenant = {
  slug: string;
  name: string;
  /** Two letters shown in the logo square when the school has no logo yet. */
  logoInitials: string;
  /** Hex color, validated before being injected as --brand. */
  brandColor: string;
  city: string;
  phone: string;
  email: string;
};

export type User = {
  id: string;
  tenantSlug: string;
  role: Role;
  firstName: string;
  lastName: string;
  email: string;
  twoFactorEnabled: boolean;
  /** Effective rights (role defaults + per-person overrides). Empty for students and parents. */
  permissions: Permission[];
};

export type Instructor = {
  id: string;
  firstName: string;
  lastName: string;
};

export type Vehicle = {
  id: string;
  label: string;
  plate: string;
  gearbox: "manuelle" | "automatique";
};

export type LessonType = "conduite" | "code" | "examen_blanc" | "examen";

/** "a_confirmer": requested by the student, waiting for the instructor's confirmation. */
export type LessonStatus = "a_confirmer" | "confirme" | "effectue" | "annule" | "attente_paiement";

export type Lesson = {
  id: string;
  studentId: string;
  type: LessonType;
  status: LessonStatus;
  start: string;
  end: string;
  durationHours: number;
  instructor: Instructor;
  vehicle: Vehicle | null;
  meetingPoint: string;
  /** After this instant, cancelling may be charged (see BookingRules). */
  freeCancellationUntil: string;
  /** Hours of a late cancellation that were charged to the balance. */
  chargedHours?: number;
  /** Cancelled because the student did not show up. */
  noShow?: boolean;
  /** When the student said "Je suis prêt(e)" for this lesson. */
  studentReadyAt?: string;
  /** Pedagogical instruction of the session, set by the school (« Consigne : travail sur les giratoires »). */
  objective?: string;
  /** Compte-rendu pédagogique of a done lesson ("effectue"): REMC competences worked and the instructor's observations. */
  report?: LessonReport;
  /**
   * Set when the staff moved a confirmed (or "attente_paiement") lesson to another time: the
   * student sees « Déplacé » until they acknowledge the new time (`acknowledgedAt`).
   */
  rescheduled?: LessonReschedule;
  /**
   * How a cancelled lesson ("annule") was cancelled. Absent on a no-show (`noShow`) and on a
   * request refused by the instructor or the agency (« Demande refusée »). A late cancellation
   * with a proof stays status "annule" with `justification` (never a LessonStatus of its own).
   * History badges: noShow → « Absence non justifiée »; late false → « Annulée dans les temps »;
   * late true without justification → « Annulée tardivement »; justification "en_attente" →
   * « Justificatif en cours d'examen », "acceptee" → « Annulation acceptée », "refusee" →
   * « Justificatif refusé ». `chargedHours` says what the balance counts.
   */
  cancellation?: LessonCancellation;
};

/** Compte-rendu pédagogique of one lesson, written by the instructor. */
export type LessonReport = {
  /** REMC competences worked during this lesson. */
  competences: Array<{ code: "C1" | "C2" | "C3" | "C4"; label: string }>;
  observations: string;
  /** Instructor's full name. */
  author: string;
  at: string;
};

/** The staff moved the lesson: previous time, when, and when the student acknowledged it (null: not yet). */
export type LessonReschedule = {
  previousStart: string;
  previousEnd: string;
  at: string;
  acknowledgedAt: string | null;
};

/** Reason of a late cancellation declared with a proof. */
export type LateCancellationReason = "medical" | "convocation" | "autre";

/** The gérant's decision on the proof: "acceptee" re-credits the hour, "refusee" keeps it charged. */
export type LateCancellationDecision = "en_attente" | "acceptee" | "refusee";

/** Proof sent by the student with a late cancellation (school rule lateCancellationPolicy "justificatif"). */
export type CancellationJustification = {
  reason: LateCancellationReason;
  comment: string;
  fileName: string;
  uploadedAt: string;
  decision: LateCancellationDecision;
  decidedAt?: string;
  /** Full name of the person who decided. */
  decidedBy?: string;
};

export type LessonCancellation = {
  at: string;
  /** "eleve": from the student space; "ecole": by the staff (planning) on behalf of the school or the student. */
  by: "eleve" | "ecole";
  /** Cancelled at or after `freeCancellationUntil` (start − freeCancellationHours). */
  late: boolean;
  justification?: CancellationJustification;
};

/** What the student sends with a late cancellation. File type and size (PDF/JPG/PNG, 5 Mo) are checked by the Server Action. */
export type LateCancellationJustificationInput = {
  reason: LateCancellationReason;
  comment: string;
  fileName: string;
};

/** Instructor leave: no lesson can be booked during it. */
export type Leave = {
  id: string;
  instructorId: string;
  start: string;
  end: string;
  reason: string;
};

/** What the staff planning needs to know about the student of a lesson. */
export type StudentSummary = {
  id: string;
  firstName: string;
  lastName: string;
  phone: string;
  neph: string | null;
  balanceState: BalanceState;
  afterReservationsHours: number;
};

export type PlanningLesson = Lesson & { student: StudentSummary };

export type Planning = {
  now: string;
  instructors: Instructor[];
  vehicles: Vehicle[];
  lessons: PlanningLesson[];
  leaves: Leave[];
  /** Code sessions (cours de code en salle) overlapping the range: the instructor is busy during them. */
  codeSessions: PlanningCodeSession[];
};

/** A code session as the staff agenda shows it (a busy block of its instructor). */
export type PlanningCodeSession = {
  id: string;
  start: string;
  end: string;
  instructorId: string;
  theme: string;
  room: string;
  registeredCount: number;
  capacity: number;
};

/** One line of the staff student list. */
export type StudentRow = {
  id: string;
  firstName: string;
  lastName: string;
  neph: string | null;
  phone: string;
  email: string;
  office: string;
  isMinor: boolean;
  training: TrainingProfile;
  phase: TrainingPhase;
  referent: Instructor;
  balance: Pick<Balance, "state" | "afterReservationsHours" | "toCoverHours">;
  documents: { total: number; validated: number; toReview: number; missing: number; refused: number };
  nextLesson: string | null;
  archived: boolean;
};

/** Everything the staff "fiche élève" shows. */
export type StudentFile = {
  now: string;
  profile: StudentProfile;
  balance: Balance;
  upcoming: Lesson[];
  history: Lesson[];
  documents: RequiredDocument[];
  payments: Payment[];
  stats: { lastLesson: Lesson | null; nextLesson: Lesson | null; noShows: number };
};

export type CashMethod = Exclude<PaymentMethod, "klarna">;

export type CashEntryStatus = "valide" | "a_valider" | "refuse";

/** Payment taken at the agency (caisse du jour). */
export type CashEntry = {
  id: string;
  studentId: string;
  studentName: string;
  amount: number;
  method: CashMethod;
  hours: number;
  note?: string;
  createdAt: string;
  createdBy: string;
  status: CashEntryStatus;
  reviewedBy?: string;
  invoiceNumber?: string;
};

export type Slot = {
  id: string;
  start: string;
  end: string;
  durationHours: number;
  instructor: Instructor;
  meetingPoint: string;
};

export type BookingRules = {
  minNoticeHours: number;
  freeCancellationHours: number;
  /** Weekly quota of a student's requests and lessons (set by the gérant). */
  maxLessonsPerWeek: number;
  maxHoursPerWeek: number;
  /** Staff-side cancellations past the free cancellation deadline charge the hours. */
  lateCancellationCharged: boolean;
  restrictedToReferent: boolean;
  /** A student's booking waits for the instructor ("a_confirmer"); false: confirmed at once ("confirme"). */
  requireInstructorConfirmation: boolean;
  /**
   * What a student may do past the free cancellation deadline: "blocage" (no cancellation online,
   * contact the agency) or "justificatif" (cancel with a proof; the hour stays charged until the
   * gérant accepts it).
   */
  lateCancellationPolicy: "blocage" | "justificatif";
  /** Booking is blocked until the starting evaluation is "validee". */
  requireValidatedEvaluation: boolean;
  /** Booking a driving lesson is blocked until the code (ETG) is obtained. */
  requireTheoryExam: boolean;
  /** A student may leave a code session until this many hours before it starts. */
  codeUnregisterHours: number;
};

export type BalanceState = "ok" | "low" | "exhausted" | "uncovered" | "overdrawn";

/** Hours balance of the student's package. Computed by the API, never recomputed in the UI. */
export type Balance = {
  packageName: string;
  packageHours: number;
  packagePrice: number;
  hourlyRate: number;
  paidAmount: number;
  paidHours: number;
  consumedHours: number;
  reservedHours: number;
  /** paid − consumed */
  availableHours: number;
  /** paid − consumed − reserved */
  afterReservationsHours: number;
  /** Hours booked or consumed without a matching payment. */
  toCoverHours: number;
  lowThresholdHours: number;
  state: BalanceState;
};

export type InvoiceStatus = "payee" | "en_attente" | "en_retard";

export type Invoice = {
  id: string;
  number: string;
  label: string;
  amount: number;
  issuedAt: string;
  status: InvoiceStatus;
};

export type PaymentMethod = "carte" | "klarna" | "especes" | "cheque" | "virement";

export type Payment = {
  id: string;
  date: string;
  amount: number;
  method: PaymentMethod;
  hours: number;
  invoiceNumber: string;
};

export type InstallmentStatus = "a_venir" | "payee" | "en_retard";

export type Installment = {
  id: string;
  label: string;
  amount: number;
  hours: number;
  dueAt: string;
  status: InstallmentStatus;
};

export type HourPack = {
  id: string;
  label: string;
  hours: number;
  price: number;
  description: string;
  highlighted?: boolean;
};

export type DocumentStatus = "manquant" | "en_verification" | "valide" | "refuse";

export type RequiredDocument = {
  id: string;
  label: string;
  description: string;
  status: DocumentStatus;
  rejectionReason?: string;
  uploadedAt?: string;
  fileName?: string;
  /** Identity documents: only visible to gérant/assistante once uploaded. */
  sensitive: boolean;
};

export type DownloadableDocument = {
  id: string;
  label: string;
  category: "contrat" | "devis" | "facture" | "attestation";
  issuedAt: string;
  signed?: boolean;
};

export type Availability = {
  day: "Lundi" | "Mardi" | "Mercredi" | "Jeudi" | "Vendredi" | "Samedi";
  from: string;
  to: string;
};

export type StudentProfile = {
  id: string;
  firstName: string;
  lastName: string;
  birthDate: string;
  birthPlace: string | null;
  gender: "Homme" | "Femme" | "Autre";
  /** Full NEPH; mask it with maskNeph() before display. Null until the ANTS registration is done. */
  neph: string | null;
  email: string;
  phone: string;
  phoneSecondary: string | null;
  address: { line1: string; postalCode: string; city: string };
  office: string;
  /** Training profile chosen by the school (B, AAC, CS). */
  training: TrainingProfile;
  /** Gearbox of the training (BM / BA), independent of the profile. */
  gearbox: TrainingGearbox;
  /** Display label derived by the API from `training` and `gearbox` ("B · Conduite accompagnée · Boîte manuelle"). */
  licence: string;
  studentType: "Particulier" | "Entreprise";
  financer: string;
  accelerated: boolean;
  enrolledAt: string;
  isMinor: boolean;
  legalGuardian: { name: string; phone: string; email: string } | null;
  referentInstructor: Instructor;
  /** Students may only book with their referent. */
  restrictedToReferent: boolean;
  availabilities: Availability[];
  archived: boolean;
};

/**
 * Result of every mutation of the mock API. `fieldErrors` (code "invalide" or "doublon") is keyed
 * by input field name, dotted for nested fields ("address.postalCode", "legalGuardian.phone").
 */
export type ActionResult<T = undefined> =
  | ({ ok: true } & (T extends undefined ? object : { data: T }))
  | { ok: false; code: string; error: string; fieldErrors?: Record<string, string> };

// ---------------------------------------------------------------------------
// Student enrolment and file edition (staff)

/** What the staff fills in to enrol a student or edit their file. Dates: "YYYY-MM-DD". */
export type StudentInput = {
  firstName: string;
  lastName: string;
  birthDate: string;
  birthPlace: string | null;
  gender: StudentProfile["gender"];
  /** 12 digits, or null while the ANTS registration is pending. */
  neph: string | null;
  email: string;
  phone: string;
  phoneSecondary: string | null;
  address: StudentProfile["address"];
  office: string;
  training: TrainingProfile;
  gearbox: TrainingGearbox;
  studentType: StudentProfile["studentType"];
  financer: string;
  accelerated: boolean;
  /** Required when the student is a minor (computed by the API from the birth date). */
  legalGuardian: StudentProfile["legalGuardian"];
  referentInstructorId: string;
  restrictedToReferent: boolean;
  availabilities: Availability[];
};

export type NewStudentInput = StudentInput & {
  /** Package (formule) chosen at enrolment; the student keeps its price if the offer changes later. */
  packageId: string;
};

/** Choices offered by the enrolment and edition forms. */
export type StudentFormOptions = {
  offices: string[];
  instructors: Instructor[];
  /** Active packages only. */
  packages: PackageOffer[];
  trainingProfiles: TrainingProfile[];
  gearboxes: TrainingGearbox[];
  financers: string[];
  /** Active students quota of the school's plan. */
  quota: Quota;
  /** Next platform plan with a higher students limit, proposed when the quota is reached (null: none). */
  upgradePlan: PlatformPlan | null;
};

// ---------------------------------------------------------------------------
// School settings (réglages)

/** A package (formule) sold to students. */
export type PackageOffer = {
  id: string;
  name: string;
  hours: number;
  price: number;
  description: string;
  /** Inactive: no longer offered to new students; enrolled students keep theirs. */
  active: boolean;
};

export type PricingSettings = {
  /** Price of one extra hour of driving. */
  hourlyRate: number;
  registrationFee: number;
  packages: PackageOffer[];
  /** Extra hours students can buy online. */
  hourPacks: HourPack[];
};

export type PackageOfferInput = Omit<PackageOffer, "id" | "active"> & { id?: string };

export type HourPackInput = Omit<HourPack, "id" | "highlighted"> & { id?: string; highlighted: boolean };

export type SchoolRules = {
  booking: BookingRules;
  /** The balance is "low" at or below this many hours. */
  lowBalanceThresholdHours: number;
  /** Cash entries above this amount wait for someone with "caisse.valider". */
  cashValidationThreshold: number;
};

/** Sensitive changes (tariffs, rules, rights, imports…) are logged: who, what, when. */
export type AuditEntry = {
  id: string;
  at: string;
  actor: string;
  category: "tarifs" | "regles" | "equipe" | "abonnement" | "import" | "eleves" | "planning";
  /** French sentence, e.g. "Tarif horaire : 60 € → 62 €". */
  summary: string;
};

// ---------------------------------------------------------------------------
// Team and rights

export type StaffRole = Extract<Role, "gerant" | "assistante" | "moniteur">;

export type MemberStatus = "actif" | "invitation" | "desactive";

export type TeamMember = {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  role: StaffRole;
  status: MemberStatus;
  twoFactorEnabled: boolean;
  /** Office the person is limited to; null = every office. */
  office: string | null;
  /** Effective rights (role defaults + per-person overrides). */
  permissions: Permission[];
  /** Defaults of the role, to show what was opened or closed for this person. */
  rolePermissions: Permission[];
  /** False for the signed-in person and for gérants: their rights and status cannot be changed here. */
  editable: boolean;
  lastActiveAt: string | null;
  invitedAt: string | null;
};

export type TeamMemberInput = {
  firstName: string;
  lastName: string;
  email: string;
  role: Exclude<StaffRole, "gerant">;
  office: string | null;
};

// ---------------------------------------------------------------------------
// Subscription of the school to the platform

export type QuotaKey = "students" | "instructors" | "offices";

/** Warn at 80 % of the limit; at 100 % creation is blocked (existing data never is). */
export type Quota = { key: QuotaKey; label: string; used: number; limit: number };

export type PlatformPlan = {
  id: string;
  name: string;
  monthlyPrice: number;
  limits: Record<QuotaKey, number>;
};

export type SubscriptionStatus = "essai" | "actif" | "impaye" | "lecture_seule" | "suspendu";

export type Subscription = {
  plan: PlatformPlan;
  status: SubscriptionStatus;
  renewsAt: string;
  quotas: Quota[];
  plans: PlatformPlan[];
};

// ---------------------------------------------------------------------------
// Import of an existing school's students (CSV or Excel)

export type ImportField =
  | "lastName"
  | "firstName"
  | "gender"
  | "birthDate"
  | "email"
  | "phone"
  | "address"
  | "postalCode"
  | "city"
  | "neph"
  | "gearbox"
  | "package"
  | "hoursLeft"
  | "amountDue";

export type ImportFieldSpec = {
  field: ImportField;
  label: string;
  required: boolean;
  /** Example value, also used in the template file. */
  example: string;
  hint?: string;
};

/** Target field → index of the file column. */
export type ImportMapping = Partial<Record<ImportField, number>>;

export type ImportRowStatus = "ok" | "erreur" | "doublon";

export type ImportRow = {
  /** Line number in the file (the header is line 1). */
  line: number;
  values: Partial<Record<ImportField, string>>;
  status: ImportRowStatus;
  /** Why the row is skipped; on an "ok" row, non-blocking warnings (e.g. guardian to add for a minor). */
  issues: Array<{ field?: ImportField; message: string }>;
};

export type ImportReport = {
  importedAt: string;
  importedBy: string;
  created: number;
  skipped: Array<{ line: number; name: string; reason: string }>;
  undoneAt: string | null;
  undoneBy: string | null;
  /** Undo is refused once an imported student has lessons or payments recorded in the app. */
  canUndo: boolean;
  undoBlockedReason: string | null;
};

export type ImportStatus = "a_associer" | "a_verifier" | "importe" | "annule";

export type ImportSession = {
  id: string;
  fileName: string;
  createdAt: string;
  createdBy: string;
  status: ImportStatus;
  /** Header row as found in the file. */
  columns: string[];
  /** First data rows (at most 3), for the mapping step. */
  sample: string[][];
  rowCount: number;
  mapping: ImportMapping;
  /** Filled from "a_verifier" on. */
  rows: ImportRow[];
  /** Students that can still be created before reaching the plan's limit. */
  quotaRemaining: number;
  /** Filled from "importe" on. */
  report: ImportReport | null;
};

// ---------------------------------------------------------------------------
// Student booking: week grid of the referent instructor, lessons are requests to confirm

/**
 * "libre": can be requested; "pris": the instructor (or the student, or every vehicle) is busy,
 * or the instructor is on leave; "passe": too late (minimum notice); "ferme": outside opening hours.
 */
export type WeekSlotState = "libre" | "pris" | "passe" | "ferme";

/** One hour of the instructor's agenda. */
export type WeekSlot = { start: string; state: WeekSlotState };

export type BookingWeek = {
  now: string;
  /** Monday, "YYYY-MM-DD" (Paris). */
  weekStart: string;
  instructor: Instructor;
  /** Start hours of the rows, "HH:MM". */
  hours: string[];
  /** Monday to Saturday; `slots` follows `hours`. */
  days: Array<{ date: string; slots: WeekSlot[] }>;
  /** Requests and lessons of the student that week, for the quota. */
  booked: { lessons: number; hours: number };
  rules: BookingRules;
  /** Bookable range: from this week to `lastWeekStart`. */
  firstWeekStart: string;
  lastWeekStart: string;
};

export type LessonRequestInput = {
  type: Extract<LessonType, "conduite" | "code">;
  start: string;
  durationHours: number;
};

// ---------------------------------------------------------------------------
// Messaging (student ↔ instructor or auto-école) and notifications

export type MessageParty = "moniteur" | "ecole";

export type Message = {
  id: string;
  direction: "recu" | "envoye";
  /** Author of a received message, or recipient of a sent one. */
  correspondent: { kind: MessageParty; name: string };
  subject: string;
  body: string;
  sentAt: string;
  /** Received messages only: null while unread. */
  readAt: string | null;
};

export type Mailbox = {
  now: string;
  received: Message[];
  sent: Message[];
  recipients: Array<{ kind: MessageParty; name: string }>;
};

// ---------------------------------------------------------------------------
// Starting evaluation (« évaluation de départ », article R. 213-3 du Code de la route): one
// questionnaire template per licence family, one strictly locked evaluation per student
// (à réaliser → terminée → validée et signée), the basis of the quote and of the training contract.

/**
 * Template of a licence family. B (traditional, AAC, CS) uses "permis_b" (manual gearbox) or
 * "permis_bea" (automatic), plus the AAC / CS block for AAC and CS students.
 */
export type EvaluationTemplateId = "permis_b" | "permis_bea" | "moto_a1_a2" | "remorque_poids_lourds";

/**
 * The regulatory grid. Six rubrics come from the questionnaire (experience → perception), two
 * practical ones are scored by the instructor at validation (habiletes, emotivite), and AAC / CS
 * students add "accompagnement".
 */
export type EvaluationRubricId =
  | "experience"
  | "vehicule"
  | "apprentissage"
  | "securite"
  | "comprehension"
  | "perception"
  | "habiletes"
  | "emotivite"
  | "accompagnement";

export type EvaluationRubric = {
  id: EvaluationRubricId;
  label: string;
  description: string;
  /** "questionnaire": scored from the student's answers; "pratique": scored by the instructor at validation. */
  source: "questionnaire" | "pratique";
};

/** A question as the student sees it: never the correct answer nor the points. */
export type EvaluationQuestion = {
  id: string;
  rubricId: EvaluationRubricId;
  label: string;
  /** Short hint shown under the question. */
  help?: string;
  /**
   * "connaissance": one correct answer; "experience": self-assessment, each option is worth some
   * points, no wrong answer; "memoire": memorize `memory.items` first, then answer without them.
   */
  kind: "connaissance" | "experience" | "memoire";
  options: Array<{ id: string; label: string }>;
  /** Cognitive / visual question shared by every template (comprehension, memory, perception). */
  common: boolean;
  /** "aac_cs": complementary block « Cadre de l'accompagnement », AAC and CS students only. */
  block: "aac_cs" | null;
  /** Memory questions only: the list is shown for `seconds`, then hidden before the question. */
  memory?: { items: string[]; seconds: number };
};

/** A question with its key, for the staff (answers detail, template library). */
export type StaffEvaluationQuestion = EvaluationQuestion & {
  /** Null for a self-assessment (kind "experience"): no wrong answer. */
  correctOptionId: string | null;
  /** Points of each option, by option id. */
  points: Record<string, number>;
};

/** Questionnaire score (whole %, both bounds included) → recommended hours. */
export type EvaluationScoringRule = { minPercent: number; maxPercent: number; hours: number };

export type EvaluationTemplate = {
  id: EvaluationTemplateId;
  /** "Permis B · boîte manuelle". */
  label: string;
  /** Licence categories covered ("B", "A1", "BE"…). */
  categories: string[];
  description: string;
  /** Null: no legal minimum (trailer, heavy vehicles). The recommended hours are never below it. */
  legalMinimumHours: number | null;
  /** Usual evaluated volume, ready to display ("25 à 35 h"). */
  usualRange: string;
  /** Rubrics of the grid, in display order (practical ones and, for B / BEA, "accompagnement" included). */
  rubrics: EvaluationRubric[];
  /** Questions of every student of the template, in the order they are asked. */
  questions: StaffEvaluationQuestion[];
  /** « Cadre de l'accompagnement », asked after `questions` to AAC / CS students; empty when the template has none. */
  accompanimentBlock: StaffEvaluationQuestion[];
  /** From the best score to the lowest. */
  scoring: EvaluationScoringRule[];
};

/** "a_realiser": to take; "terminee": locked, waiting for the school; "validee": validated and signed. */
export type EvaluationStatus = "a_realiser" | "terminee" | "validee";

export type RubricScore = {
  rubricId: EvaluationRubricId;
  label: string;
  source: EvaluationRubric["source"];
  score: number;
  max: number;
  comment?: string;
};

/** Computed by the API when the student ends the questionnaire, then frozen. */
export type EvaluationResult = {
  submittedAt: string;
  /**
   * Questionnaire score, 0 to 100 (whole number). The AAC / CS block is not part of it: it informs
   * the accompanied phase, not the hours of the initial training.
   */
  percent: number;
  /** Questionnaire rubrics of the student's path, in the template's order (AAC / CS block included). */
  rubricScores: RubricScore[];
  /** Recommended by the template's scoring rules, never below the legal minimum. */
  estimatedHours: number;
  legalMinimumHours: number | null;
  usualRange: string;
};

/** The school's check and signature (gérant, or an instructor with the right). */
export type EvaluationValidation = {
  validatedAt: string;
  /** Name of the signatory. */
  validatedBy: string;
  /** Hours retained for the quote and the training contract (may differ from the estimate). */
  finalHours: number;
  /** "habiletes" and "emotivite", scored at validation. */
  practicalScores: RubricScore[];
  comment: string;
};

/** The student's own evaluation (student space). Correct answers are never sent. */
export type StartingEvaluation = {
  status: EvaluationStatus;
  templateId: EvaluationTemplateId;
  /** "Permis B · boîte manuelle", followed by " · conduite accompagnée" / " · conduite supervisée". */
  templateLabel: string;
  /** The AAC / CS block « Cadre de l'accompagnement » is part of the path. */
  withAccompaniment: boolean;
  intro: string;
  questionCount: number;
  estimatedMinutes: number;
  /** Empty unless "a_realiser": template questions, then the AAC / CS block when `withAccompaniment`. */
  questions: EvaluationQuestion[];
  /** Null while "a_realiser". */
  result: EvaluationResult | null;
  /** Null until "validee". */
  validation: EvaluationValidation | null;
  /** Printable bilan, once "validee" (null before). */
  bilanHref: string | null;
};

/** One answer of the student, as the staff reviews it. */
export type EvaluationAnswer = {
  questionId: string;
  rubricId: EvaluationRubricId;
  label: string;
  kind: EvaluationQuestion["kind"];
  block: EvaluationQuestion["block"];
  chosenOptionId: string;
  chosenLabel: string;
  /** Null for a self-assessment. */
  correctOptionId: string | null;
  correctLabel: string | null;
  /** Null for a self-assessment. */
  isCorrect: boolean | null;
  points: number;
  maxPoints: number;
};

/** An attempt cancelled by « Réinitialiser l'évaluation », kept for the Qualiopi traceability. */
export type EvaluationResetAttempt = {
  submittedAt: string;
  percent: number;
  estimatedHours: number;
  /** Set when the attempt had been validated before the reset. */
  validatedAt: string | null;
  finalHours: number | null;
  resetAt: string;
  resetBy: string;
  reason: string;
};

/** The starting evaluation of one student, as the staff sees it (student file, bilan). */
export type StaffEvaluation = Omit<StartingEvaluation, "questions"> & {
  now: string;
  student: { id: string; firstName: string; lastName: string; licence: string };
  template: EvaluationTemplate;
  /** The student's path with the keys (template questions, then the AAC / CS block), whatever the status. */
  questions: StaffEvaluationQuestion[];
  /** One per question of the path once "terminee" or "validee"; empty while "a_realiser". */
  answers: EvaluationAnswer[];
  /** Attempts cancelled by a reset, latest first. */
  previousAttempts: EvaluationResetAttempt[];
  /** Maximum score of each practical rubric (« Valider et signer »). */
  practicalMax: Record<"habiletes" | "emotivite", number>;
  /** Bounds of the retained hours: the legal minimum (1 h without one) to 80 h, whole hours. */
  finalHoursBounds: { min: number; max: number };
  /** The caller has "eleves.gerer" and the evaluation is "terminee". */
  canValidate: boolean;
  /** The caller has "evaluations.reinitialiser" and the evaluation is "terminee" or "validee". */
  canReset: boolean;
};

/** « Valider et signer »: the two practical rubrics (whole numbers, 0 to their max), the retained hours, a comment. */
export type EvaluationValidationInput = {
  practical: Record<"habiletes" | "emotivite", number>;
  finalHours: number;
  comment: string;
};

/** /gestion/evaluations: every active student's evaluation, and the template library. */
export type EvaluationsOverview = {
  now: string;
  /** "terminee" first (oldest submission first), then "a_realiser", then "validee" (latest first). */
  rows: Array<{
    studentId: string;
    firstName: string;
    lastName: string;
    templateId: EvaluationTemplateId;
    templateLabel: string;
    withAccompaniment: boolean;
    status: EvaluationStatus;
    submittedAt: string | null;
    estimatedHours: number | null;
    validatedAt: string | null;
    finalHours: number | null;
  }>;
  templates: EvaluationTemplate[];
};

/**
 * The validated and signed bilan, as it is printed (student: /eleve/evaluation/bilan). Only exists
 * once the evaluation is "validee": the basis of the quote and of the training contract.
 */
export type EvaluationBilan = {
  templateLabel: string;
  withAccompaniment: boolean;
  questionCount: number;
  result: EvaluationResult;
  validation: EvaluationValidation;
  student: { firstName: string; lastName: string; birthDate: string; licence: string; office: string; enrolledAt: string };
  /** The school's identity as printed on its documents (header and legal footer). */
  school: BillingIssuer;
};

export type CompetenceStatus = "acquis" | "en_progression" | "a_renforcer" | "non_aborde";

/** REMC competence (C1 to C4), filled in by the instructors. */
export type Competence = {
  code: "C1" | "C2" | "C3" | "C4";
  label: string;
  description: string;
  /** 0 to 100. */
  progress: number;
  status: CompetenceStatus;
  nextGoal: string;
};

export type Livret = {
  /** 0 to 100. */
  overallProgress: number;
  headline: string;
  drivingHours: number;
  competences: Competence[];
  /** Latest entry of `feedback`. */
  instructorNote: { text: string; author: string; updatedAt: string } | null;
  /** Instructors' comments after lessons ("retours après leçon"), newest first. */
  feedback: Array<{ text: string; author: string; at: string }>;
};

// ---------------------------------------------------------------------------
// Parent space (legal guardian of a minor student)

/** A minor student followed by the signed-in parent. */
export type GuardianChild = {
  id: string;
  firstName: string;
  lastName: string;
  /** Computed by the API at request time. */
  age: number;
  licence: string;
  office: string;
  referentInstructor: Instructor;
};

/** The parent's own account, with the children linked to it (same auto-école only). */
export type ParentAccount = {
  now: string;
  firstName: string;
  lastName: string;
  email: string;
  children: GuardianChild[];
  /** ISO date of the parent's pending account deletion request, if any. */
  deletionRequestedAt: string | null;
};

/** Authorisations given by the legal guardian of a minor (spec: "validations et autorisations"). */
export type ConsentKey = "photos" | "contact_telephone" | "rgpd" | "communications";

export type Consent = {
  key: ConsentKey;
  granted: boolean;
  /** Last decision; null while nobody has decided (the authorisation is then not given). */
  decidedAt: string | null;
  decidedBy: string | null;
  /** The training cannot go on without it (processing of personal data). */
  required: boolean;
};

export type GuardianValidationStatus = "en_attente" | "acceptee" | "refusee";

/** Something the auto-école proposes and the legal guardian accepts or refuses. */
export type GuardianValidation = {
  id: string;
  kind: "changement_formule";
  title: string;
  description: string;
  proposedAt: string;
  proposedBy: string;
  status: GuardianValidationStatus;
  decidedAt: string | null;
  decidedBy: string | null;
};

/** Home of the parent space: what is coming, where the child stands, what is waiting for the parent. */
export type ChildOverview = {
  now: string;
  child: GuardianChild;
  nextLesson: Lesson | null;
  upcomingCount: number;
  progress: Pick<Livret, "overallProgress" | "headline" | "drivingHours">;
  balance: Balance;
  /** Missing or refused pieces of the file. */
  documentsToSend: Array<Pick<RequiredDocument, "id" | "label" | "status">>;
  documentsTotal: number;
  documentsValidated: number;
  /** Authorisations nobody has decided yet, and the required ones that were refused. */
  consentsToGive: Consent[];
  pendingValidations: GuardianValidation[];
  nextInstallment: Installment | null;
};

export type ChildLessons = { now: string; child: GuardianChild; upcoming: Lesson[]; history: Lesson[] };

export type ChildProgress = { now: string; child: GuardianChild; livret: Livret };

export type ChildPayments = {
  now: string;
  child: GuardianChild;
  balance: Balance;
  installments: Installment[];
  invoices: Invoice[];
};

/** Sensitive pieces (identity) come with their status only: no file name nor upload date. */
export type ChildDocuments = { now: string; child: GuardianChild; documents: RequiredDocument[] };

export type ChildAuthorisations = {
  now: string;
  child: GuardianChild;
  consents: Consent[];
  /** Pending first, then decided ones, latest first. */
  validations: GuardianValidation[];
};

// ---------------------------------------------------------------------------
// Instructor space (PWA moniteur)

/**
 * Whether a confirmed lesson can take place, as the instructor sees it: the instructor never sees
 * the student's balance. "rouge": the lesson waits for a payment, the student goes to the agency.
 */
export type LessonLight = "vert" | "rouge";

/** What the instructor knows of a student: what the lesson needs, never the balance. */
export type InstructorStudent = {
  id: string;
  firstName: string;
  lastName: string;
  isMinor: boolean;
  /**
   * The student's own phone. Null for a minor whose legal guardian has not allowed direct phone
   * contact (consent "contact_telephone"): the API does not send the number at all.
   */
  phone: string | null;
  /** Set only for such a minor: the instructor calls the legal guardian instead. */
  guardianContact: { name: string; phone: string } | null;
  /** Full NEPH: display it masked (NephValue). */
  neph: string | null;
  licence: string;
};

/** A lesson of the signed-in instructor (charged hours are not part of it). */
export type InstructorLesson = Omit<Lesson, "chargedHours"> & {
  student: InstructorStudent;
  /** Null unless the lesson is confirmed and still to come or to sign. */
  light: LessonLight | null;
  /** Émargement: when the student signed on the instructor's phone. */
  signedAt: string | null;
};

export type LeaveReason = "Congés" | "Maladie" | "Formation" | "Autre";

export type InstructorLeave = Leave & {
  /** Declared from the instructor space: the instructor may delete it until it starts. */
  declaredByInstructor: boolean;
};

export type InstructorDay = {
  now: string;
  /** Displayed day and today, "YYYY-MM-DD" (Paris). */
  date: string;
  today: string;
  /** Lessons of the day, in time order. */
  lessons: InstructorLesson[];
  /** Leaves overlapping the day. */
  leaves: InstructorLeave[];
  /** Started lessons of other days still to sign or to mark absent (last 14 days), oldest first. */
  toClose: InstructorLesson[];
};

export type InstructorLessonDetail = {
  now: string;
  lesson: InstructorLesson;
  /** Skills record of the student, for driving lessons and mock exams; null otherwise. */
  livret: Livret | null;
  /** Signature image (PNG data URL) once the student has signed. */
  signature: { dataUrl: string; signedAt: string } | null;
};

/** Start and end are ISO instants. */
export type LeaveInput = { start: string; end: string; reason: LeaveReason };

/** A lesson that prevents a leave: the agency has to move it first. */
export type LeaveConflict = { lessonId: string; start: string; end: string; type: LessonType; studentName: string };

/** Code "conflit" lists the lessons in `conflicts`; "invalide" comes with `fieldErrors` (start, end, reason). */
export type LeaveResult =
  | { ok: true; data: { leave: InstructorLeave } }
  | { ok: false; code: string; error: string; fieldErrors?: Record<string, string>; conflicts?: LeaveConflict[] };

/** Lessons given (status "effectue") and still planned, every lesson type included. */
export type InstructorHours = {
  now: string;
  week: {
    /** Monday, "YYYY-MM-DD" (Paris). */
    start: string;
    doneLessons: number;
    doneHours: number;
    /** Confirmed lessons from now to Sunday. */
    plannedLessons: number;
    plannedHours: number;
    /** Confirmed lessons of this week that have started and still wait for the émargement. */
    toSignLessons: number;
    toSignHours: number;
    /** Requests waiting for the instructor, from now to Sunday. */
    requestedHours: number;
  };
  month: {
    /** First day of the month, "YYYY-MM-DD" (Paris). */
    start: string;
    doneLessons: number;
    doneHours: number;
    noShows: number;
  };
};

// ---------------------------------------------------------------------------
// Platform back-office (super-admin) and subscription states. The platform only sees usage
// figures: never a school's business content (students, notes, payments).

/**
 * Super-admin actions on a school's subscription. The real platform runs most of them itself on
 * Stripe Billing events (refused payment, end of the 14-day grace period); the mock simulates them.
 * "reactiver": payment received (impayé, lecture seule, essai) or reactivation (suspendu).
 */
export type SchoolStatusAction = "echec_paiement" | "fin_delai_grace" | "suspendre" | "reactiver";

export type PlatformSchool = {
  slug: string;
  name: string;
  /** Address of the school's space, e.g. "https://dupont.<domaine>". */
  url: string;
  plan: PlatformPlan;
  status: SubscriptionStatus;
  /** Accounts: team (invitations included, deactivated excluded), active students, parents. */
  users: { total: number; team: number; students: number; parents: number };
  activeStudents: number;
  lastActivityAt: string | null;
  createdAt: string;
};

export type PlatformOverview = {
  now: string;
  schools: PlatformSchool[];
  /** Monthly revenue of the paying schools ("actif"), and of the unpaid ones (impayé, lecture seule). */
  mrr: number;
  unpaidMrr: number;
  countsByStatus: Record<SubscriptionStatus, number>;
};

/** Platform journal: who, what, when, on which school. */
export type PlatformAuditEntry = {
  id: string;
  at: string;
  actor: string;
  schoolSlug: string;
  schoolName: string;
  /** French sentence, e.g. "Statut : Actif → Impayé (échec de paiement)". */
  summary: string;
};

export type PlatformSchoolDetail = PlatformSchool & {
  now: string;
  siret: string;
  gerantEmail: string;
  renewsAt: string;
  trialEndsAt: string | null;
  unpaidSince: string | null;
  /** End of the grace period, after which an unpaid school becomes read-only. */
  graceEndsAt: string | null;
  /** Why a suspended school is suspended (null when it is not). */
  suspension: SuspensionReason | null;
  quotas: Quota[];
  plans: PlatformPlan[];
  /** Status actions allowed from the current status. */
  actions: SchoolStatusAction[];
  journal: PlatformAuditEntry[];
};

/**
 * "impaye": suspended after an unpaid subscription, the gérant regularizes it by paying.
 * "plateforme": suspended by the platform for another reason; only the platform lifts it.
 */
export type SuspensionReason = "impaye" | "plateforme";

export type NewSchoolInput = {
  name: string;
  /** 14 digits (Luhn checked). */
  siret: string;
  gerantEmail: string;
  planId: string;
  /** Subdomain: lowercase letters, digits and hyphens, 3 to 30 characters, unique, not reserved. */
  slug: string;
  /** Free trial before the first payment: 0 (none), 14 or 30 days. */
  trialDays: 0 | 14 | 30;
};

/** Returned once on creation: the mock sends no e-mail, so the screen shows the provisional password. */
export type CreatedSchool = { slug: string; name: string; url: string; gerantEmail: string; provisionalPassword: string };

/** The gérant's view of the subscription (/gestion/abonnement). */
export type SubscriptionOverview = {
  now: string;
  plan: PlatformPlan;
  status: SubscriptionStatus;
  renewsAt: string;
  trialEndsAt: string | null;
  unpaidSince: string | null;
  graceEndsAt: string | null;
  quotas: Quota[];
  /** Why the school is suspended (null when it is not). */
  suspension: SuspensionReason | null;
  /** Amount the gérant pays to regularize; null when there is nothing to regularize himself. */
  amountDue: number | null;
  /** Next plan up, proposed when a quota reaches 80 % or its limit (null: none, or already the largest). */
  upgradePlan: PlatformPlan | null;
  /** Contact of the platform's support (a suspension by the platform is lifted by it). */
  supportEmail: string;
};

/** Quotas of the school's plan at 80 % or more, for the gérant only (where they work). */
export type QuotaAlerts = {
  quotas: Quota[];
  plan: PlatformPlan;
  upgradePlan: PlatformPlan | null;
};

/** What the current person is told about the school's subscription (banners, read-only notes). */
export type SubscriptionNotice = {
  status: SubscriptionStatus;
  /** The person manages the subscription (permission "abonnement.gerer"). */
  canManage: boolean;
  suspension: SuspensionReason | null;
};

// ---------------------------------------------------------------------------
// Parent space: the legal guardian's decisions, as the school's staff sees them

/** Authorisations and answers of the legal guardian, shown in a minor's file (gestion). */
export type GuardianDecisions = {
  now: string;
  firstName: string;
  /** Legal guardian recorded in the school's file, if any. */
  guardianName: string | null;
  /** A parent account follows the student: the decisions are made in the parent space. */
  parentAccount: boolean;
  consents: Consent[];
  /** Proposals of the school (e.g. a change of formula): pending first, then the latest decided. */
  validations: GuardianValidation[];
};

// ---------------------------------------------------------------------------
// Training profiles: formation B traditionnelle, AAC (conduite accompagnée), CS (conduite supervisée)

/** Chosen by the school at enrolment (client's PDF, 4.A); separate from the gearbox. */
export type TrainingProfile = "B" | "AAC" | "CS";

/** BM ("manuelle"): 20 h minimum, 15 h of them on roads open to traffic. BA ("automatique"): 13 h minimum. */
export type TrainingGearbox = Vehicle["gearbox"];

/**
 * Phase 1 "formation_initiale" at the school, then phase 2 "accompagnement" (conduite accompagnée
 * for AAC, supervisée for CS) from the AFFI on. Always "formation_initiale" for a B student.
 */
export type TrainingPhase = "formation_initiale" | "accompagnement";

/** A person the student drives with in phase 2 (the parent of a minor is usually the first one). */
export type Accompagnateur = { id: string; name: string; relationship: string; phone: string };

/**
 * Driving hours of the formation initiale: done lessons ("effectue") of type conduite and examen
 * blanc, up to the day of the AFFI. Computed by the API.
 */
export type TrainingHours = {
  done: number;
  /** 20 h (BM) or 13 h (BA). */
  required: number;
  /**
   * BM only (null for BA): done hours on roads open to traffic. Every lesson counts as open road
   * unless it was marked as given off the road (private track, "plateau").
   */
  openRoad: number | null;
  /** 15 h for BM, null for BA. */
  requiredOpenRoad: number | null;
};

/** What the AFFI needs; "voies_ouvertes" only applies to BM. */
export type AffiRequirement = "code" | "competences" | "heures" | "voies_ouvertes";

/** Where the student stands before the AFFI (computed by the API, which checks it again on validation). */
export type AffiReadiness = {
  /** Every requirement is met: the instructor may sign the AFFI. */
  ready: boolean;
  /** Unmet requirements, in display order. */
  missing: AffiRequirement[];
  /** Code de la route (ETG) obtained on this date; null while not obtained. */
  codeObtainedAt: string | null;
  /** REMC competences of the livret: validated once "acquis". */
  competences: Array<Pick<Competence, "code" | "label" | "progress" | "status">>;
  hours: TrainingHours;
};

/** Attestation de Fin de Formation Initiale, signed by the instructor on the phone. */
export type AffiRecord = {
  validatedAt: string;
  instructor: Instructor;
  /** The prerequisites as they were when the instructor signed. */
  prerequisites: Omit<AffiReadiness, "ready" | "missing">;
  /** Image data URL of the instructor's signature (a PNG drawn on the phone). */
  signatureDataUrl: string;
};

/** The 2-hour rendez-vous préalable with the instructor and an accompagnateur, after the AFFI. */
export type RdvPrealableRecord = {
  /** Start of the appointment (the lesson it was recorded on). */
  date: string;
  durationHours: number;
  instructor: Instructor;
  /** Name of the accompagnateur who was in the car. */
  accompagnateur: string;
  lessonId: string;
  recordedAt: string;
};

/**
 * The training of a student as every space reads it. `carnetUnlocked` is the one flag that opens
 * the log book (carnet de bord) and the km counter: AAC / CS with a validated AFFI.
 */
export type TrainingTrack = {
  profile: TrainingProfile;
  gearbox: TrainingGearbox;
  phase: TrainingPhase;
  codeObtainedAt: string | null;
  hours: TrainingHours;
  accompagnateurs: Accompagnateur[];
  affi: AffiRecord | null;
  rdvPrealable: RdvPrealableRecord | null;
  carnetUnlocked: boolean;
};

/** Access to the log book; "profil": a B student has none, "affi": AAC / CS before the AFFI. */
export type CarnetAccess = { unlocked: true } | { unlocked: false; reason: "profil" | "affi" };

/**
 * Line of the "Mes parcours / Mes trajets" table (client's PDF, section 5). "conduite_supplementaire":
 * a driving lesson after the AFFI; the appointment kinds are recorded by the instructor.
 */
export type ParcoursLessonKind =
  | "conduite"
  | "conduite_accompagnateur"
  | "conduite_supplementaire"
  | "examen_blanc"
  | "rdv_prealable"
  | "rdv_pedagogique";

export type ParcoursLesson = {
  id: string;
  kind: ParcoursLessonKind;
  instructor: Instructor;
  start: string;
  end: string;
  durationHours: number;
};

/** /eleve/parcours, AAC / CS students only. */
export type StudentParcours = {
  now: string;
  firstName: string;
  track: TrainingTrack;
  readiness: AffiReadiness;
  /** Done lessons and appointments with the school, oldest first. */
  lessons: ParcoursLesson[];
};

/**
 * Why the rendez-vous préalable cannot be recorded on a lesson: "affi" (not validated yet),
 * "a_venir" (the appointment's day has not come), "duree" (shorter than 2 h), "lecon" (not a
 * confirmed or done driving lesson), "deja" (already recorded). Null: it can.
 */
export type RdvPrealableBlock = "affi" | "a_venir" | "duree" | "lecon" | "deja";

/** The AAC / CS track of the student of one of the instructor's lessons (never the balance). */
export type InstructorTraining = {
  now: string;
  lessonId: string;
  student: { id: string; firstName: string; lastName: string };
  profile: Exclude<TrainingProfile, "B">;
  gearbox: TrainingGearbox;
  phase: TrainingPhase;
  readiness: AffiReadiness;
  affi: AffiRecord | null;
  rdvPrealable: RdvPrealableRecord | null;
  accompagnateurs: Array<Pick<Accompagnateur, "id" | "name" | "relationship">>;
  /** On this lesson; null when the instructor can record it. */
  rdvPrealableBlock: RdvPrealableBlock | null;
  lessonDurationHours: number;
  /** How this lesson shows in the student's "Mes parcours / Mes trajets" table. */
  lessonKind: ParcoursLessonKind;
  /** The lesson is after the day of the AFFI (phase 2): "conduite" then reads "Leçon de conduite supplémentaire". */
  lessonAfterAffi: boolean;
  /**
   * Kinds the instructor may record on this lesson. Empty: nothing to choose (examen blanc,
   * request, cancelled lesson, or the rendez-vous préalable). "rdv_pedagogique" only after the AFFI.
   */
  lessonKindChoices: LessonKindChoice[];
};

/**
 * What the instructor records on a driving lesson of an AAC / CS student. A sub-kind of the
 * "conduite" lesson type, not a LessonType: the balance, quota and planning rules stay those of a
 * driving lesson. "conduite": nothing particular (shown as "Leçon de conduite supplémentaire" after the AFFI).
 */
export type LessonKindChoice = "conduite" | "conduite_accompagnateur" | "rdv_pedagogique";

/** Training fields the staff edits in the student's file. `codeObtainedAt`: "YYYY-MM-DD" or null. */
export type TrainingInput = {
  profile: TrainingProfile;
  gearbox: TrainingGearbox;
  codeObtainedAt: string | null;
};

export type AccompagnateurInput = Omit<Accompagnateur, "id">;

// ---------------------------------------------------------------------------
// Administratif: the school's legal identity (entered once), the formula catalogue, quotes,
// invoices and credit notes. Amounts are integer cents, VAT rates basis points (2000 = 20 %).
// Each line is rounded on its own (HT = quantity × unit price, TVA = HT × rate), then the
// document totals are the sums of the lines (src/lib/billing-amounts.ts).

/** Status of the person running the school, printed on contracts ("qualité"). */
export type SchoolQuality = "locataire_gerant" | "gerant_mandataire" | "franchise" | "aucune";

/** A label or certification printed at the bottom of the school's documents. */
export type SchoolCertification = {
  id: string;
  label: string;
  /** Image served by the school (/ecole/labels/<id>); null: printed as a text badge. */
  imageUrl: string | null;
};

export type PostalAddress = { line1: string; postalCode: string; city: string };

/** What the school prints on every document. Entered once by the gérant (Réglages). */
export type SchoolIdentity = {
  /** Raison sociale. */
  legalName: string;
  /** "SARL", "SAS", "EI"… */
  legalForm: string;
  /** Capital social in euros; null when the form has none (EI, micro-entreprise). */
  shareCapital: number | null;
  quality: SchoolQuality;
  /** "RCS Paris 824 157 693" or "RM 75 …". */
  registration: string;
  /** 14 digits (Luhn checked). */
  siret: string;
  /** "FR30824157693"; null for a school exempt from VAT. */
  vatNumber: string | null;
  /** Prefectoral approval of the driving school ("E 15 075 0123 0"). */
  approvalNumber: string;
  address: PostalAddress;
  email: string;
  phone: string;
  /** Served by the school (/ecole/logo?v=…); null until a logo is sent. */
  logoUrl: string | null;
  certifications: SchoolCertification[];
  /** Basis points: 2000 = 20 %. */
  defaultVatRate: number;
  defaultQuoteValidityDays: number;
  /** Free text printed above the legal footer (payment terms, mediator…). */
  footerText: string;
  /** False while a field printed on the documents is still empty. */
  complete: boolean;
  updatedAt: string | null;
  updatedBy: string | null;
};

export type SchoolIdentityInput = Omit<
  SchoolIdentity,
  "logoUrl" | "certifications" | "complete" | "updatedAt" | "updatedBy"
>;

/** One line of a formula, a quote or an invoice, as typed. */
export type BillingLineInput = {
  label: string;
  /** Up to 2 decimals (1,5 h). */
  quantity: number;
  /** Unit price excluding VAT, in cents. */
  unitPriceHt: number;
  /** Basis points: 2000 = 20 %. */
  vatRate: number;
};

/** A line with its amounts, computed by the API (cents). */
export type BillingLine = BillingLineInput & { totalHt: number; vat: number; totalTtc: number };

export type BillingTotals = {
  totalHt: number;
  vat: number;
  totalTtc: number;
  /** VAT per rate ("ventilation de la TVA"), highest rate first. */
  vatByRate: Array<{ rate: number; base: number; vat: number }>;
};

/** A formula of the school's catalogue, proposed by "Ajouter une formule". */
export type CatalogueFormula = {
  id: string;
  name: string;
  /** Package of the school (forfait) this formula details, if any. */
  packageId: string | null;
  lines: BillingLine[];
  totals: BillingTotals;
};

export type CatalogueFormulaInput = {
  /** Absent: a new formula. */
  id?: string;
  name: string;
  packageId: string | null;
  lines: BillingLineInput[];
};

export type BillingKind = "devis" | "facture" | "avoir";

/** "expire": still unsigned after its validity (computed by the API). */
export type QuoteStatus = "brouillon" | "a_signer" | "signe" | "refuse" | "expire";

/** An invoice is never deleted: "annulee" once a credit note (avoir) cancels it. */
export type BillingInvoiceStatus = "a_payer" | "payee" | "annulee";

/** A credit note has a single status: issued. */
export type BillingStatus = QuoteStatus | BillingInvoiceStatus | "emis";

/** Student of the school, prospect (contracts module) or typed by hand. */
export type BillingClientKind = "eleve" | "prospect" | "manuel";

export type BillingClient = {
  kind: BillingClientKind;
  /** Student or prospect id; null when typed by hand. */
  refId: string | null;
  name: string;
  /** Full postal address, one line per row. */
  address: string;
  email: string | null;
  phone: string | null;
};

/** Someone a document can be made out to; their details are injected into the form. */
export type BillingClientChoice = {
  kind: Exclude<BillingClientKind, "manuel">;
  id: string;
  name: string;
  address: string;
  email: string | null;
  phone: string | null;
  /** "Élève · Forfait B — 20 h". */
  detail: string;
};

/** How a quote was signed. The signature itself (SMS code) comes with the contracts module. */
export type QuoteSignature = {
  signedAt: string;
  /** Who signed (the student, a legal guardian) or recorded it (staff, for a paper signature). */
  signedBy: string;
  method: "agence" | "en_ligne";
};

/** The school as printed on a document, frozen when the document is issued. */
export type BillingIssuer = Omit<SchoolIdentity, "complete" | "updatedAt" | "updatedBy" | "defaultQuoteValidityDays">;

export type BillingDocument = {
  id: string;
  kind: BillingKind;
  /** "D202611-00012" (quote), "F202611-00140" (invoice, shared with the payment invoices), "AV202611-00003". */
  number: string;
  /** "paiement": invoice generated by a payment (online or at the agency), read-only here. */
  origin: "administratif" | "paiement";
  title: string;
  issuedAt: string;
  client: BillingClient;
  lines: BillingLine[];
  totals: BillingTotals;
  note: string | null;
  status: BillingStatus;
  /** Quotes only. */
  validityDays: number | null;
  validUntil: string | null;
  /** Quotes: shown to the student once sent. Invoices: when the student was told. */
  sentAt: string | null;
  signature: QuoteSignature | null;
  /** Invoice made from a quote: the quote. */
  quoteNumber: string | null;
  /** Quote: the invoice made from it. Credit note: the invoice it cancels. */
  invoiceNumber: string | null;
  /** Cancelled invoice: its credit note. */
  creditNoteNumber: string | null;
  cancellation: { at: string; by: string; reason: string } | null;
  payment: { at: string; method: PaymentMethod } | null;
  issuer: BillingIssuer;
  createdBy: string;
};

export type BillingPeriodUnit = "jour" | "mois" | "annee";

export type BillingTypeFilter = "tous" | "devis" | "factures";

export type BillingListQuery = {
  unit: BillingPeriodUnit;
  /** Paris day "YYYY-MM-DD" inside the period. */
  date: string;
  /** Client name or document number. */
  q: string;
  type: BillingTypeFilter;
  /** Cancelled invoices and their credit notes are hidden unless asked for. */
  showCancelled: boolean;
};

export type BillingList = {
  now: string;
  /** Normalized query (a missing or invalid date becomes today). */
  query: BillingListQuery;
  /** [from, to) instants of the period. */
  from: string;
  to: string;
  /** Latest first. */
  documents: BillingDocument[];
};

export type BillingDocumentInput = {
  kind: Extract<BillingKind, "devis" | "facture">;
  client: BillingClient;
  /** Paris day "YYYY-MM-DD". */
  issuedOn: string;
  title: string;
  lines: BillingLineInput[];
  /** Quotes only (1 to 365 days). */
  validityDays: number | null;
  note: string | null;
  /** Quotes only: kept as a draft (brouillon) instead of "à signer". */
  draft: boolean;
};

/** What the new quote / invoice form needs. */
export type BillingFormOptions = {
  now: string;
  /** Paris day of `now`. */
  today: string;
  /** Paris day of the last invoice: an invoice cannot be dated before it (chronological numbering). */
  lastInvoiceDay: string | null;
  clients: BillingClientChoice[];
  formulas: CatalogueFormula[];
  /**
   * The tariffs of the school (Réglages > Tarifs) not yet detailed in the catalogue: each active
   * package without a formula and each hour pack, as one line whose TTC is its price
   * (HT = price ÷ (1 + default rate), rounded to the cent). Ids "tarif-<package or pack id>".
   */
  pricingFormulas: CatalogueFormula[];
  defaultVatRate: number;
  defaultQuoteValidityDays: number;
  identityComplete: boolean;
};

/** A document as its client (student, parent) reads it. */
export type ClientBillingDocument = Omit<BillingDocument, "createdBy" | "origin">;

// ---------------------------------------------------------------------------
// Planning: search of the free slots (student filters, staff "Trouver un créneau") and the
// instructor's week strip (client feedback of 10 Nov 2026, points 1, 2 and 7)

/** Part of the day a slot starts in: before 12:00, from 12:00 to 17:00, from 17:00. */
export type DayMoment = "matin" | "apres-midi" | "soir";

/** Filters of the student's booking grid, kept in the URL of /eleve/planning. */
export type BookingFilters = {
  /** Instructor whose week is shown; null: the referent. */
  instructorId: string | null;
  /** Rows of the grid; null: the whole day. */
  moment: DayMoment | null;
  /** A cell is free only when the whole duration is; null: 1 h cells (the request picks the duration). */
  durationHours: number | null;
};

/** The booking week of one instructor, filtered. `instructor` is the instructor actually shown. */
export type BookingSearch = BookingWeek & {
  /** Filters as the API applied them (an instructor the student may not book falls back to the referent). */
  filters: BookingFilters;
  /** Instructors the student may request a lesson from: only the referent when booking is limited to them. */
  instructors: Instructor[];
  referentId: string;
  restrictedToReferent: boolean;
  /**
   * Set only when the shown week has no free cell: the first free cell with the same filters in the
   * following bookable weeks (null when there is none).
   */
  nextFree: { start: string; weekStart: string } | null;
};

/**
 * A request to an instructor the student may book (the referent when `instructorId` is absent).
 * `office`: one of the school's offices, which becomes the meeting point (absent: the instructor's usual one).
 */
export type BookingRequestInput = LessonRequestInput & { instructorId?: string; office?: string };

/** Staff "Trouver un créneau". */
export type FreeSlotQuery = {
  /** null: every instructor. */
  instructorId: string | null;
  /** Paris days, "YYYY-MM-DD", both included (31 days at most). */
  from: string;
  to: string;
  durationHours: number;
  /** "tous": any free vehicle; "manuelle" / "automatique": a free vehicle with this gearbox; a vehicle id; "aucun": none (code). */
  vehicle: string;
  moment: DayMoment | null;
  /** Also checks the student's own lessons (and, with vehicle "tous", their gearbox). */
  studentId: string | null;
};

export type FreeSlot = { start: string; end: string; instructor: Instructor; vehicle: Vehicle | null };

export type FreeSlotResult = {
  now: string;
  /** The query as the API applied it (dates clamped to today and to 31 days). */
  query: FreeSlotQuery;
  /** Hourly starts within the opening hours, soonest first. */
  slots: FreeSlot[];
  /** More slots exist than the API returns: narrow the search. */
  truncated: boolean;
};

/** One day of the instructor's week strip: lessons not cancelled (requests included), leave on that day. */
export type InstructorWeekDay = { date: string; lessons: number; onLeave: boolean };

// ---------------------------------------------------------------------------
// Student planning (client feedback of 18 Nov 2026): month calendar of free 1-hour driving slots,
// code sessions (cours de code en salle), late cancellations with a proof

/** Query of /eleve/planning section 1. Every field is optional (null): the API applies the defaults. */
export type BookingMonthQuery = {
  /** "YYYY-MM"; null: the month of `date`, else the month of the first day with a free slot. */
  month: string | null;
  /** "YYYY-MM-DD" (Paris) the student clicked; null: the first day with a free slot. */
  date: string | null;
  /** An instructor the student may book; null (or one they may not book): the referent. */
  instructorId: string | null;
  /** One of the school's offices (meeting point); null: the student's office. */
  office: string | null;
};

/**
 * State of one day of the student's month calendar:
 * - "libre": at least one free 1-hour slot (green dot, clickable);
 * - "complet": open day of the bookable window but no free slot (instructor, vehicles or the
 *   student busy, or the student's weekly quota already reached that week: see `quotaFullWeeks`);
 * - "ferme": the school is closed (Sunday);
 * - "passe": before today, or every hour of the day is within the minimum notice;
 * - "hors_periode": after the bookable window.
 */
export type BookingDayState = "libre" | "complet" | "ferme" | "passe" | "hors_periode";

/** Why the student cannot book at all right now (checked by the API before showing the slots). */
export type BookingBlockCode =
  | "credit_epuise"
  | "evaluation_a_realiser"
  | "evaluation_en_attente"
  | "code_requis"
  | "formation_suspendue"
  | "lecture_seule";

/**
 * Section 1 « Réserver une leçon »: one month of free 1-hour driving slots of one instructor, with
 * the same rules as the booking itself (opening hours, minimum notice, instructor's lessons, code
 * sessions and leaves, a free vehicle with the student's gearbox, weekly quota), so a slot shown
 * is a slot the API accepts. Days, slots and credit are computed even when `blocked` is set (the
 * UI may grey them out); the booking is refused while blocked.
 */
export type BookingMonth = {
  now: string;
  /** Displayed month, "YYYY-MM", clamped to [firstMonth, lastMonth]. */
  month: string;
  /** Months of the bookable window (today → end of the 4th week): the ‹ › arrows stop there. */
  firstMonth: string;
  lastMonth: string;
  /** Instructor whose slots are shown. */
  instructor: Instructor;
  /** Instructors the student may book: only the referent when booking is limited to them. */
  instructors: Instructor[];
  referentId: string;
  restrictedToReferent: boolean;
  /** The school's offices (« Agence » select) and the applied one (meeting point of the booking). */
  offices: string[];
  office: string;
  /** Every day of the month, in order (the Monday-first grid is the UI's job). `freeCount`: free slots that day. */
  days: Array<{ date: string; state: BookingDayState; freeCount: number }>;
  /**
   * Selected day, "YYYY-MM-DD": the requested `date` when it is an open day of the window in this
   * month ("libre" or "complet"), else the first "libre" day of the month; null when there is none.
   */
  selectedDate: string | null;
  /** Free 1-hour driving slots of `selectedDate`, soonest first (empty on a "complet" day). */
  slots: Array<{ start: string; end: string }>;
  /** « Crédit disponible »: the balance's afterReservationsHours and state (never recomputed in the UI). */
  credit: { availableHours: number; state: BalanceState };
  /** Requests and lessons of the student in the week of `selectedDate` (today's week when null), for the quota. */
  weekBooked: { lessons: number; hours: number };
  /** Mondays ("YYYY-MM-DD") of the window's weeks where the student's weekly quota is already reached. */
  quotaFullWeeks: string[];
  rules: BookingRules;
  blocked: null | { code: BookingBlockCode; message: string };
};

/** Presence recorded on the code session's attendance sheet (émargement). */
export type CodeSessionAttendance = "present" | "absent";

/** A code session (cours de code en salle). Code sessions do not use the driving-hours credit. */
export type CodeSession = {
  id: string;
  start: string;
  end: string;
  durationHours: number;
  /** One of the official ETG themes (CodeSessionsAdmin.themes). */
  theme: string;
  instructor: Instructor;
  office: string;
  room: string;
  capacity: number;
  /** Every registration, the ones without a student account included. Remaining places: capacity − registeredCount. */
  registeredCount: number;
};

/** A code session as the student sees it. */
export type StudentCodeSession = CodeSession & {
  registered: boolean;
  /** The student's presence once the attendance is taken; null before (or when not registered). */
  attendance: CodeSessionAttendance | null;
  /** start − codeUnregisterHours: « Se désinscrire » until then, « Désinscription close » after. */
  unregisterUntil: string;
  /** registeredCount ≥ capacity: « Complet ». */
  full: boolean;
};

export type StudentCodeSessions = {
  now: string;
  /** Sessions of the school not over yet (end > now), soonest first. A started session cannot be joined. */
  upcoming: StudentCodeSession[];
  /** Sessions over (end ≤ now) the student was registered to, latest first. */
  history: StudentCodeSession[];
  /** School rule codeUnregisterHours. */
  unregisterHours: number;
};

/** A code session as the staff sees it, with its attendance sheet. */
export type StaffCodeSession = CodeSession & {
  /** Registered students, by last name. */
  attendees: Array<{ studentId: string; name: string; registeredAt: string; attendance: CodeSessionAttendance | null }>;
  /**
   * Places taken at the agency by people without a student account: counted in registeredCount,
   * not on the attendance sheet (demo seed only; 0 for the sessions created in the app).
   */
  unlistedCount: number;
};

/** /gestion/cours-code. */
export type CodeSessionsAdmin = {
  now: string;
  /** Not over yet (end > now), soonest first. */
  upcoming: StaffCodeSession[];
  /** Over (end ≤ now), latest first. */
  past: StaffCodeSession[];
  instructors: Instructor[];
  offices: string[];
  /** Official ETG themes, in display order. */
  themes: string[];
};

/** « Nouvelle séance ». `start` is an ISO instant; fieldErrors are keyed by these names. */
export type CodeSessionInput = {
  start: string;
  /** 1, 1.5 or 2. */
  durationHours: number;
  theme: string;
  instructorId: string;
  office: string;
  room: string;
  /** 1 to 60 (15 by default in the form). */
  capacity: number;
};

/** One code session of a student's « Formation théorique » history (student file, staff). */
export type TheoryHistoryEntry = {
  sessionId: string;
  start: string;
  theme: string;
  instructor: Instructor;
  attendance: CodeSessionAttendance | null;
};

/** « Formation théorique » of a student: every session they registered to (latest first) and the official themes. */
export type StudentTheoryHistory = {
  now: string;
  entries: TheoryHistoryEntry[];
  /** Official ETG themes, to show which ones were followed (attendance "present"). */
  themes: string[];
};

/** A late cancellation with a proof, for the gérant's tasks (« À traiter »). */
export type LateCancellationReview = {
  lessonId: string;
  student: { id: string; firstName: string; lastName: string };
  lesson: Lesson;
  justification: CancellationJustification;
};

/** A no-show recorded recently (instructor or agency), for the gérant's tasks. */
export type NoShowNotice = {
  lessonId: string;
  student: { id: string; firstName: string; lastName: string };
  lesson: Lesson;
};
