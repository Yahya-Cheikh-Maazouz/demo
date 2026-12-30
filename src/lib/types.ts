// Domain types shared by the whole frontend. They mirror what the API will return;
// dates are ISO 8601 strings so they can cross the server/client boundary.

export type Role = "super_admin" | "gerant" | "assistante" | "comptable" | "moniteur" | "eleve" | "parent";

/**
 * Fine-grained rights. Each role has defaults (spec section 1) and the gérant can open or close a
 * right for one person: the UI must test permissions, never the role name.
 */
export type Permission =
  /** Consulter l'agenda, les fiches et les indicateurs du planning. */
  | "planning.voir"
  /** Créer un rendez-vous simple ou une série. */
  | "planning.gerer"
  /** Modifier, déplacer, replanifier et remplacer un moniteur. */
  | "planning.modifier"
  /** Annuler une séance (never charged, no late-cancellation warning). */
  | "planning.annuler"
  /** Supprimer une séance créée par erreur. */
  | "planning.supprimer"
  /** Déclarer une séance effectuée et signée ou une absence. */
  | "planning.presence"
  /** Créer, modifier et désactiver une règle d'indisponibilité. */
  | "planning.indisponibilites"
  /** Autoriser une exception financière ou de trajet. */
  | "planning.exception"
  /** Accéder aux fonctions RdvPermis en mode démonstration et imprimer. */
  | "planning.rdvpermis"
  /** Exporter un rendez-vous ou préparer un rappel SMS. */
  | "planning.exporter"
  /**
   * Validate an instructor's request (Bureau / tablet sync screens) despite a conflict. The staff
   * planning never offers « Forcer » any more: resource conflicts and the daily cap always block.
   */
  | "planning.forcer"
  | "eleves.voir"
  | "eleves.gerer"
  | "documents.valider"
  | "caisse.encaisser"
  /** Validate cash entries above the threshold set by the gérant. */
  | "caisse.valider"
  /**
   * Voir le chiffre d'affaires et les encaissements: the dashboard's turnover of the month, pending
   * collections, 6-month turnover chart and e-invoicing counters. Gérant and assistante by default;
   * configurable per role (Réglages → Rôles et permissions → Tableau de bord et finances).
   */
  | "finances.voir"
  /** Read-only accounting workspace, scoped to explicitly assigned agencies. */
  | "comptabilite.voir"
  /** Separate permission for accounting CSV exports; disabled by default. */
  | "comptabilite.exporter"
  /**
   * Voir les impayés et relancer les factures en retard: the dashboard's « Impayés » tile, the
   * « Factures échues » list and the Finance alert. Separate from "finances.voir" so a gérant can hide
   * the turnover and still leave the overdue invoices to the secretariat (client video of 6 Dec 2026).
   * Gérant and assistante by default; configurable per role.
   */
  | "impayes.voir"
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
  /** Reset a student's starting evaluation (completed, signed or validated) so they take it again; logged with its reason. */
  | "evaluations.reinitialiser"
  /**
   * Training contracts (contrat d'enseignement de la conduite): create and fill a draft, send it
   * for signature, collect the student's and the legal guardian's signatures, propose an avenant.
   * Gérant and assistante by default.
   */
  | "contrats.gerer"
  /** Sign a training contract (or an avenant) for the school (« Cachet et signature de l'établissement »). Gérant only by default. */
  | "contrats.signer";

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
  /** Agencies explicitly assigned to this accounting account. Empty means no accounting data. */
  accountingOffices?: string[];
  /** Accounting firm label, when configured. */
  cabinet?: string | null;
};

export type Instructor = {
  id: string;
  firstName: string;
  lastName: string;
  /** Licence categories the instructor teaches (« B », « B78 », « A2 »…). Always set in Planning.instructors. */
  categories?: string[];
  /** Véhicule attitré (Vehicle.id), or null. Always set in Planning.instructors. */
  vehicleId?: string | null;
  /** Short labels shown under the name in the day view (« Référente », « Examens », « AAC », « Pédagogie »). */
  tags?: string[];
};

export type Vehicle = {
  id: string;
  label: string;
  plate: string;
  gearbox: "manuelle" | "automatique";
  /** Licence category the vehicle serves (« B » manual, « B78 » automatic). Always set in Planning.vehicles. */
  category?: string;
  /**
   * Next contrôle technique, Paris day "YYYY-MM-DD" (no vehicles module yet: set by the seed). The
   * dashboard alerts « contrôle technique à vérifier » when it is within 30 days or past.
   */
  technicalInspectionDue?: string;
};

/**
 * Motif of an appointment. The first four are the historical lesson types; « Évaluation »,
 * « Rendez-vous pédagogique » and « Administration » come from the planning spec of 2 Dec 2026.
 * Labels, order and needs (instructor, vehicle, driving cap, hours): src/lib/planning-motifs.ts.
 */
export type LessonType = "conduite" | "code" | "examen_blanc" | "examen" | "evaluation" | "rdv_pedagogique" | "administration";

/**
 * "a_confirmer": requested by the student, waiting for the instructor's confirmation.
 * "a_replanifier" (« À replanifier », amber): displaced by an unavailability rule (`replan`); out of
 * the active booking (frees the instructor, the vehicle, the student and the hours) until the
 * staff re-plans it (back to "confirme") or cancels it.
 */
export type LessonStatus = "a_confirmer" | "confirme" | "effectue" | "annule" | "attente_paiement" | "a_replanifier";

export type Lesson = {
  id: string;
  studentId: string;
  /** Principal motif (colour of the card). Every motif, principal first: `motifs`. */
  type: LessonType;
  /** Every motif of the appointment, principal first (absent on old lessons: `[type]`). Use motifsOf(). */
  motifs?: LessonType[];
  /**
   * Variant of the motif Administration (form group « Accueil et gestion »): « Règlement,
   * facturation ou administration » or « Accueil, inscription ou dossier » (adminTopicLabel()).
   */
  adminTopic?: AdminTopic;
  status: LessonStatus;
  start: string;
  end: string;
  durationHours: number;
  /**
   * Null for a code lesson alone in the classroom (« En Salle »): it books the student's slot only,
   * no instructor and no vehicle. Display with instructorLabel() (src/lib/planning-motifs.ts).
   */
  instructor: Instructor | null;
  vehicle: Vehicle | null;
  /** Lieu de rendez-vous: the agency by default, or one of the school's saved places (PlanningPlace.label). */
  meetingPoint: string;
  /** Agence (office) of the appointment; absent on old lessons (then the student's office). */
  office?: string;
  /** Licence category (« B », « B78 », « A2 »…); absent on old lessons (then from the student's gearbox). */
  licence?: string;
  /** Weekly series created at once (« Répéter cette séance chaque semaine »). */
  seriesId?: string;
  /** Full name of the staff member who created it (absent: student request or seed). */
  createdBy?: string;
  /** Who booked it: the agency (confirmed at once) or the student space (a request, « À confirmer »). */
  reservedBy?: { source: "agence"; name: string; role: "gerant" | "assistante" | "moniteur" } | { source: "eleve"; name: string };
  /** What happened to the appointment, oldest first (staff planning). */
  history?: LessonHistoryEntry[];
  /** Who it was first given to, once another instructor has it. */
  initialInstructor?: { id: string; name: string };
  /** Set while an unavailability rule has displaced it (status "a_replanifier"); cleared once re-planned (the history keeps the initial time). */
  replan?: LessonReplan;
  /** « Effectué · signé »: the presence declared by the staff, or by the instructor's tablet signature (status "effectue"). */
  presence?: { kind: "signee"; declaredBy: string; declaredAt: string };
  /** Hours movements corrected afterwards (« Corriger : présent » re-credits the no-show's hours). */
  regularizations?: LessonRegularization[];
  /** Booked despite a financial alert (unpaid instalment or hours not covered), by someone with "planning.exception". */
  exception?: { kind: "financiere"; by: string; at: string };
  /** After this instant, cancelling may be charged (see BookingRules). */
  freeCancellationUntil: string;
  /** Hours of a late cancellation that were charged to the balance. */
  chargedHours?: number;
  /** Cancelled because the student did not show up: an unexcused absence, its hours are charged. */
  noShow?: boolean;
  /**
   * « Absence excusée » (status "annule", never with `noShow`): nothing is charged. Out of the staff
   * planning, kept in the student file, where the decision can be corrected. `reason`: staff only.
   */
  excused?: { at: string; by: string; reason?: string };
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
   * How a cancelled lesson ("annule") was cancelled. Absent on a no-show (`noShow`) recorded at the
   * agency or by the PWA's « Absent » button (a no-show reported from the tablet keeps it, with its
   * `field` reason: test `noShow` first), and on a request refused by the instructor or the agency
   * (« Demande refusée »). A late cancellation
   * with a proof stays status "annule" with `justification` (never a LessonStatus of its own).
   * History badges: noShow → « Absence non justifiée »; late false → « Annulée dans les temps »;
   * late true without justification → « Annulée tardivement »; justification "en_attente" →
   * « Justificatif en cours d'examen », "acceptee" → « Annulation acceptée », "refusee" →
   * « Justificatif refusé ». `chargedHours` says what the balance counts.
   */
  cancellation?: LessonCancellation;
};

/** Safe, role-scoped event returned to a student's or instructor's personal calendar. */
export type PersonalCalendarEvent = {
  id: string;
  kind: LessonType | "cours_code" | "indisponibilite";
  status: LessonStatus | null;
  /** The status in the staff planning's own words (instructor only); absent: the general label of `status`. */
  statusLabel?: string;
  start: string;
  end: string;
  durationHours: number | null;
  instructorName: string | null;
  studentName: string | null;
  vehicleLabel: string | null;
  meetingPoint: string | null;
  instructions: string | null;
};

/** Variants of the motif « Administration ». */
export type AdminTopic = "reglement" | "accueil";

export type LessonHistoryAction =
  | "creation"
  | "modification"
  | "deplacement"
  | "remplacement"
  | "replanification"
  | "a_replanifier"
  | "confirmation"
  | "refus"
  | "annulation"
  | "presence"
  | "absence"
  | "correction"
  | "exception"
  /** « Résultat de l'examen » recorded or corrected (exam-motif lesson, D16). */
  | "resultat_examen";

/** One line of a lesson's history: « 2 déc. 10:12 · Claire Dupont · Déplacé du mardi 1 décembre 08:00 au … ». */
export type LessonHistoryEntry = { at: string; by: string; action: LessonHistoryAction; detail: string };

/** The rule that displaced a lesson to « À replanifier » and the time it had then. */
export type LessonReplan = { ruleId: string; previousStart: string; previousEnd: string; reason: string; at: string };

/** A traced hours movement: `hours` > 0 re-credits the student, < 0 debits. */
export type LessonRegularization = { at: string; by: string; hours: number; reason: string };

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
  /**
   * Cancelled from the staff planning (« Annuler la séance »): the motif chosen by the staff. Never
   * charged; the lesson stays on the planning (greyed, with this motif). Labels:
   * STAFF_CANCEL_REASON_LABELS (src/lib/planning-motifs.ts).
   */
  staffReason?: { kind: StaffCancelReason; comment: string; by: string };
  /**
   * Reported by the instructor from the tablet (« Signaler une annulation / absence », by "ecole"):
   * the structured reason, the comment and who reported it. The secretariat sees it on the planning.
   */
  field?: { reason: FieldCancelReason; comment: string; reportedBy: string; reportedAt: string };
};

/** Motif of a cancellation by the staff: « Véhicule indisponible », « Moniteur absent », « Demande de l'élève », « Intempéries », « Autre ». */
export type StaffCancelReason = "vehicule" | "moniteur" | "eleve" | "meteo" | "autre";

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
  /** The student's office (agence). */
  office: string;
  /** The balance pill (R02), computed by the API: « Solde : 6 h 30 restantes / 20 h »… */
  balance: BalancePill;
  /** Lesson sheet « Crédit d'heures »: « 6 h 30 restantes / 20 h », « 1 h 30 à couvrir », « 0 h / 20 h ». */
  creditLabel: string;
  /** REMC sub-competencies acquired / total (« 12 / 28 compétences »); null: « Non renseignée ». */
  progress: { acquired: number; total: number } | null;
  /** Instalments past their due date, € (« 480 € à payer · Encaisser »); 0: « À jour ». */
  amountDue: number;
};

/** The balance pill next to the « Élève » field of the form and in the lesson sheet (R02). Computed by the API. */
export type BalancePill = {
  /** "success": credit left; "danger": an amount due or an hours deficit; "neutral": 0 h, or no data. */
  tone: "success" | "danger" | "neutral";
  /**
   * « Solde : 6 h 30 restantes / 20 h », « Solde : −1 h 30 », « Solde : 480 € à payer » (an amount
   * due comes first; the deficit is then in `detail`), « Solde : 0 h », « Solde non renseigné ».
   */
  label: string;
  /** « Déficit : 1 h 30 à couvrir », « Échéance du 25 novembre »… */
  detail?: string;
};

/**
 * Kinds of the planning alerts (K03), labels in PLANNING_ALERT_LABELS (src/lib/planning-motifs.ts):
 * « Conflit » (two active lessons on one resource, or a lesson over an unavailability), « À
 * replanifier », « Échéance en retard », « Solde faible » (upcoming driving lesson of a student whose
 * balance is low, exhausted or negative), « Demande à confirmer ».
 */
export type PlanningAlertKind = "conflit" | "a_replanifier" | "echeance" | "solde_faible" | "demande";

export type PlanningLesson = Lesson & {
  displayStatus: LessonStatus;
  /** Unavailability rules left « à traiter plus tard » that overlap it (« Moniteur indisponible » badge). */
  unavailableRuleIds?: string[];
  /** « Moniteur indisponible » or « Véhicule indisponible », after the first of those rules. */
  unavailableLabel?: string;
  student: StudentSummary;
  /** Alerts of this lesson in the displayed period (red « Alerte » on the card). */
  alerts: PlanningAlertKind[];
  /**
   * Exam-motif lessons only (absent on the others): the practical exam result recorded on this RDV
   * (« Résultat de l'examen » of the sheet), or null while none is recorded.
   */
  examResult?: ExamResult | null;
};

/** An instructor as the planning shows it (day view header: initials, name, vehicle · categories · tags). */
export type PlanningInstructor = Instructor & { categories: string[]; vehicleId: string | null; tags: string[] };

export type PlanningVehicle = Vehicle & {
  category: string;
  /** The instructor whose véhicule attitré it is, or null. */
  assignedInstructorId: string | null;
  /** False for an attitré vehicle no one else uses (« Bloquer aussi le véhicule attitré s'il est non partagé »). */
  shared: boolean;
};

/**
 * Where a lesson starts (R07): each office's agency first (the default, never deletable), then the
 * school's saved meeting places (MeetingPlace, Réglages).
 */
export type PlanningPlace = {
  /** `agence:<office>` for an agency, MeetingPlace.id otherwise. */
  id: string;
  /** Stored as Lesson.meetingPoint. */
  label: string;
  kind: "agence" | "lieu";
  /** Office of an agency place, or the office a saved place belongs to (null: every office). */
  office: string | null;
  /** Postal address of a saved place, when known. */
  address: string | null;
};

/** A saved meeting place of the school (« lieux de rendez-vous », Réglages): a station, a car park… */
export type MeetingPlace = {
  id: string;
  /** « Gare de Vincennes, parvis nord ». */
  label: string;
  address: string | null;
  /** Office it belongs to; null: every office. */
  office: string | null;
};

/** « Enregistrer » of the places list: the whole list (no `id`: a new place). The agencies are not part of it. */
export type MeetingPlaceInput = { id?: string; label: string; address: string | null; office: string | null };

/** The four compact indicators (K01–K02), for the displayed period. */
export type PlanningIndicators = {
  /** « Taux d'occupation »: whole percent (0–100, use formatPercent); null shows « — » (no capacity). */
  occupancy: { agency: number | null; instructor: number | null };
  /** « Heures planifiées »: confirmed and done lessons with an instructor, hours. */
  plannedHours: { agency: number; instructor: number | null };
  /** « Examens »: active or done appointments with the motif Examen (not Examen blanc), agency. */
  exams: number;
  /** « Alertes »: alerts.length (agency, period). */
  alerts: number;
  /** « Karim B. » for the second line, null with « Tous les moniteurs ». */
  instructorShortName: string | null;
};

/** One alert of the list (K03), deduplicated per lesson and cause. Gone once resolved (computed on each read). */
export type PlanningAlert = {
  /** Rule behind an instructor-unavailability conflict: reopens its impacted lessons. */
  unavailabilityRuleId?: string;
  /** `${kind}:${lessonId}`. */
  id: string;
  kind: PlanningAlertKind;
  /** « Conflit », « À replanifier », « Échéance en retard », « Solde faible », « Demande à confirmer ». */
  label: string;
  /** Reference (« Voir sur le planning » → `rdv=<lessonId>`). */
  lessonId: string;
  studentId: string;
  studentName: string;
  start: string;
  end: string;
  instructorId: string | null;
  /** Full name or « En Salle ». */
  instructorLabel: string;
  /** « Même moniteur que le RDV de Hugo Lefèvre (10:00 – 12:00) », « 480 € à payer (échéance du 25 novembre) »… */
  detail: string;
};

/** What the grid and the form need of the school's rules. */
export type PlanningSettings = {
  /** Default hour range of the grid, minutes after midnight in Paris (480 → 1200: 08:00 → 20:00). */
  dayStartMinutes: number;
  dayEndMinutes: number;
  /** Opening hours by Paris weekday (0 = Sunday … 6 = Saturday), minutes; null when closed. */
  opening: Array<{ from: number; to: number } | null>;
  /** Daily driving cap per student (Paris day, every instructor), hours (R04). */
  maxDrivingHoursPerDay: number;
  /** Durations the form offers, minutes: 30, 60, 90, 120, 150, 180. */
  durations: number[];
  /** Steps of the start time, minutes (15). */
  stepMinutes: number;
  /** « pendant N semaines »: bounds of a weekly series. */
  seriesWeeks: { min: number; max: number };
  /** Licence categories of the « Catégorie de permis » option. */
  licenceCategories: string[];
};

export type Planning = {
  now: string;
  /** The requested range [from, to). */
  from: string;
  to: string;
  /** The instructor of the indicators' second line (null: « Tous les moniteurs »). Lessons are never filtered by it. */
  instructorId: string | null;
  instructors: PlanningInstructor[];
  vehicles: PlanningVehicle[];
  /** Every lesson overlapping the range (cancelled and « À replanifier » included), any instructor or « En Salle ». */
  lessons: PlanningLesson[];
  /** Every future lesson « À replanifier », whatever the range, soonest first (« À replanifier (N) »). */
  toReplan: PlanningLesson[];
  /**
   * @deprecated Kept for the old grid: instructor leaves (rules of instructors included, as leaves).
   * Use `unavailabilities`, which hold them all.
   */
  leaves: Leave[];
  /** Code sessions (cours de code en salle) overlapping the range: the instructor is busy during them. */
  codeSessions: PlanningCodeSession[];
  /** Occurrences of the active unavailability rules and of the instructors' own leaves, cut per Paris day. */
  unavailabilities: PlanningUnavailability[];
  /** Every rule of the school, active or not (« Règles d'indisponibilité (N) »), newest first. */
  unavailabilityRules: UnavailabilityRule[];
  /** Unavailabilities saved with lessons still to reassign or re-plan, per rule. */
  unavailabilityConflicts?: { ruleId: string; lessons: ImpactedLesson[] }[];
  indicators: PlanningIndicators;
  /** Alerts of the whole agency for lessons overlapping the range (never filtered by instructor), soonest first. */
  alerts: PlanningAlert[];
  places: PlanningPlace[];
  offices: string[];
  settings: PlanningSettings;
};

// ---------------------------------------------------------------------------
// Unavailability rules of resources (« + Indisponibilité », I01–I04)

/** « Moniteur », « Véhicule », « Moniteur et véhicule », « Agence ». */
export type UnavailabilityResource = "moniteur" | "vehicule" | "moniteur_vehicule" | "agence";

/** Labels in UNAVAILABILITY_MOTIF_LABELS (src/lib/planning-motifs.ts). */
export type UnavailabilityMotif =
  | "conges"
  | "formation"
  | "examens"
  | "entretien"
  | "controle_technique"
  | "reparation"
  | "fermeture"
  | "autre";

/** « Ponctuelle » (one day), « Période continue » (from a day and time to another), « Répétition hebdomadaire ». */
export type UnavailabilityTemporality = "ponctuelle" | "periode" | "hebdomadaire";

export type UnavailabilityRule = {
  id: string;
  resource: UnavailabilityResource;
  /** "moniteur" and "moniteur_vehicule". */
  instructorId: string | null;
  /** "vehicule" and "moniteur_vehicule". */
  vehicleId: string | null;
  /** "agence": the office closed. */
  office: string | null;
  /** "moniteur": also block the instructor's véhicule attitré when it is not shared. */
  blockAssignedVehicle: boolean;
  motif: UnavailabilityMotif;
  /** « Précision du motif » (facultative), shown on the card. */
  detail: string | null;
  temporality: UnavailabilityTemporality;
  /** "YYYY-MM-DD" (Paris): the day (ponctuelle), the first day (période, hebdomadaire). */
  from: string;
  /**
   * "YYYY-MM-DD": the last day (période), the optional end of the repetition (hebdomadaire: null
   * repeats without end); = `from` for ponctuelle.
   */
  to: string | null;
  /** « Toute la journée »: startTime "00:00" and endTime "24:00". */
  allDay: boolean;
  /**
   * "HH:MM" (Paris). Ponctuelle and hebdomadaire: the hours of each day. Période: start on the
   * first day and end on the last day (continuous in between).
   */
  startTime: string;
  endTime: string;
  /** Hebdomadaire: Paris weekdays, 1 = Monday … 7 = Sunday; empty otherwise. */
  weekdays: number[];
  /**
   * « Limiter l'indisponibilité selon le lieu ou le permis »: the rule does not apply to a booking
   * whose place is allowed (« Lieu autorisé »: a PlanningPlace.label or an office name) or whose
   * category is allowed (« Permis autorisé »: « B », « B78 »…). Null: applies to everything.
   * Non-null shows « Sous conditions ».
   */
  exceptions: { places: string[]; categories: string[] } | null;
  /** Deactivated rules free the capacity; lessons already « À replanifier » stay so. */
  active: boolean;
  createdBy: string;
  createdAt: string;
  updatedBy: string;
  updatedAt: string;
};

/** What the form sends (create without `id`, update with it). Unused fields of the resource / temporality are ignored. */
export type UnavailabilityRuleInput = Pick<
  UnavailabilityRule,
  | "resource"
  | "instructorId"
  | "vehicleId"
  | "office"
  | "blockAssignedVehicle"
  | "motif"
  | "detail"
  | "temporality"
  | "from"
  | "to"
  | "allDay"
  | "startTime"
  | "endTime"
  | "weekdays"
  | "exceptions"
> & { id?: string };

/** One occurrence of a rule (or of an instructor's own leave) on one Paris day, as the grid draws it. */
export type PlanningUnavailability = {
  /** `${ruleId}:${YYYY-MM-DD}` or `conge:${leaveId}:${YYYY-MM-DD}`. */
  id: string;
  /** Null for a leave declared from the instructor space (managed there, not from the planning). */
  ruleId: string | null;
  start: string;
  end: string;
  /** Covers the whole Paris day. */
  allDay: boolean;
  resource: UnavailabilityResource;
  /** Set for instructor rules (and leaves). */
  instructorId: string | null;
  /** Set for vehicle rules, and for an instructor rule that blocks the véhicule attitré. */
  vehicleId: string | null;
  /** Set for agency rules. */
  office: string | null;
  /** « Congés, RTT ou repos », « Entretien courant »… */
  motifLabel: string;
  detail: string | null;
  /** « Sous conditions »: the rule has exceptions (places or categories). */
  conditional: boolean;
};

/** A future active lesson a rule would displace to « À replanifier » (I03). */
export type LessonReplacementOption = {
  id: string;
  label: string;
  instructorId: string | null;
  vehicleId: string | null;
};

export type ImpactedLesson = {
  lessonId: string;
  studentId: string;
  studentName: string;
  start: string;
  end: string;
  type: LessonType;
  /** Full name or « En Salle ». */
  instructorLabel: string;
};

/** « Résumé » before saving a rule, and the lessons it displaces. */
export type UnavailabilityPreview = {
  /** « Karim Benali indisponible du jeudi 3 décembre au samedi 5 décembre, toute la journée (Congés, RTT ou repos). » */
  summary: string;
  impacted: ImpactedLesson[];
};

// ---------------------------------------------------------------------------
// Booking form of the staff planning (P5) and rules engine (P9)

export type PlanningIssueKind = "conflit" | "indisponibilite" | "plafond" | "qualification" | "financiere";

/**
 * One finding of the rules engine, ready to display. Blocking ones disable « Enregistrer ». A
 * financial alert blocks only a driving motif (Conduite, Examen blanc) and stops blocking once the
 * exception is ticked by someone with "planning.exception"; for the other motifs it is a warning.
 */
export type PlanningIssue = {
  kind: PlanningIssueKind;
  blocking: boolean;
  /** « Karim Benali est déjà réservé de 10 h 30 à 11 h 30 », « Plafond de conduite : … ». */
  message: string;
  resource?: { kind: "moniteur" | "vehicule" | "eleve" | "agence"; id: string };
  /** Series: the Paris day of the occurrence ("YYYY-MM-DD"). */
  occurrence?: string;
  /** What resolves it: tick the exception, collect a payment (« Encaisser »), change the instructor / vehicle / time. */
  resolution?: "exception" | "encaisser" | "moniteur" | "vehicule" | "horaire";
};

/**
 * What the form sends to check or save an appointment. Times are Paris wall-clock times: a weekly
 * series keeps the chosen local time across a DST change.
 */
export type LessonDraft = {
  /**
   * Null or "" while no student is chosen: checkLessonDraft then reports the instructor, vehicle and
   * unavailability findings only (the student, cap and financial ones once the student is known).
   */
  studentId: string | null;
  /** At least one, principal first. ["code"] alone: « En Salle » (no instructor, no vehicle). */
  motifs: LessonType[];
  /** With the motif « Administration »: its variant (null: « Règlement, facturation ou administration »). */
  adminTopic: AdminTopic | null;
  /** "YYYY-MM-DD" (Paris). */
  date: string;
  /** "HH:MM" (Paris), a multiple of 15 minutes. */
  startTime: string;
  /** 30, 60, 90, 120, 150 or 180. */
  durationMinutes: number;
  /** Creation only: « Confirmé » (default) or « À confirmer ». Ignored when editing. */
  status: "confirme" | "a_confirmer";
  /** Null: the student's referent (moniteur attitré). Ignored for code alone. */
  instructorId: string | null;
  /**
   * "attitre": the instructor's véhicule attitré; "auto" (default): the attitré one when free and
   * compatible, else the first free compatible vehicle; a Vehicle.id; null: none (only when no motif needs one).
   */
  vehicle: "attitre" | "auto" | string | null;
  /** A PlanningPlace.label; empty: the student's agency. */
  meetingPoint: string;
  /** Empty: the student's office. */
  office: string;
  /** Empty: from the student's gearbox (« B » / « B78 »). */
  licence: string;
  /** « Boîte »; null: the student's. */
  gearbox: Vehicle["gearbox"] | null;
  /**
   * « Répéter cette séance chaque semaine »: Paris weekdays (1 = Monday … 7 = Sunday, ≥ 1) for 1–12
   * weeks (the form offers 2, 4, 6, 8) starting with the week of `date`; days before `date` skipped.
   */
  series: { weekdays: number[]; weeks: number } | null;
  /** « Autoriser la réservation malgré une alerte financière » (needs "planning.exception"). */
  financialException: boolean;
};

/** One planned occurrence of a draft with its own findings (a single appointment has one). */
export type DraftOccurrence = {
  /** "YYYY-MM-DD". */
  date: string;
  start: string;
  end: string;
  instructorId: string | null;
  vehicleId: string | null;
  issues: PlanningIssue[];
  /** Null: no student chosen, or not a driving lesson. */
  preference: LessonPreference | null;
};

/** Answer of checkLessonDraft: nothing is written. */
export type LessonDraftCheck = {
  occurrences: DraftOccurrence[];
  /** Every finding (series: with `occurrence`), blocking ones first. Empty: « Aucun conflit détecté ». */
  issues: PlanningIssue[];
  blocking: boolean;
  /**
   * A financial alert blocks this draft (driving motif) or would without the ticked exception: show
   * « Autoriser la réservation malgré une alerte financière » (with "planning.exception").
   */
  financialAlert: boolean;
  /** The school lets the gérant book despite it (« Autoriser le déblocage manuel par le gérant »). */
  exceptionAllowed: boolean;
  balance: BalancePill | null;
  /** What would be saved once resolved (instructor defaulted to the referent, vehicle chosen, place, office, category). */
  resolved: {
    motifs: LessonType[];
    instructorId: string | null;
    vehicleId: string | null;
    meetingPoint: string;
    office: string;
    licence: string;
    durationMinutes: number;
  };
};

/**
 * Answer of the planning mutations: a refusal may carry the rules engine's findings (`issues`, code
 * "conflit", "indisponibilite", "plafond", "qualification" or "financiere" after the first blocking
 * one) or the lessons a rule would displace (`impacted`, code "confirmation_requise").
 */
export type PlanningResult<T = undefined> =
  | ({ ok: true } & (T extends undefined ? object : { data: T }))
  | { ok: false; code: string; error: string; fieldErrors?: Record<string, string>; issues?: PlanningIssue[]; impacted?: ImpactedLesson[] };

/** What a successful create / update / move returns: the toast and where the board should go. */
export type SavedLessons = {
  /** « RDV enregistré. », « 4 séances planifiées. », « Rendez-vous modifié. », « Rendez-vous replanifié. ». */
  message: string;
  /** First lesson (the one to show). */
  lessonId: string;
  lessonIds: string[];
  start: string;
  instructorId: string | null;
  motifs: LessonType[];
  status: LessonStatus;
};

/** A student of the form's searchable list (active students only). */
export type PlanningStudent = {
  id: string;
  firstName: string;
  lastName: string;
  /** « Durand Jules », the list is sorted on it. */
  name: string;
  /** Homonyms: « Dossier 2026-0012 · née en 2007 · Paris République ». */
  disambiguation: string;
  fileReference: string;
  birthYear: number | null;
  office: string;
  /** Moniteur attitré; null: none (help text in the form). */
  referentInstructorId: string | null;
  gearbox: Vehicle["gearbox"];
  /** « B » or « B78 ». */
  licence: string;
  training: TrainingProfile;
  balance: BalancePill;
  /** An instalment is past due or booked hours are not covered: a driving motif needs the exception. */
  financialAlert: boolean;
  /** Instalments past their due date, €. */
  amountDue: number;
};

/** « Préparer un rappel SMS »: nothing is sent, the person copies the text or opens the `sms:` link. */
export type LessonSmsReminder = { recipient: string; phone: string | null; text: string; smsHref: string | null };

/** « Exporter vers l'agenda »: one .ics file (local time and place of the lesson). */
export type LessonIcsFile = { fileName: string; content: string };

/**
 * Group of a configurable right in Réglages → Rôles et permissions: « Planning » (P2) or « Tableau
 * de bord et finances » (finances.voir, impayes.voir; dashboard of 6 Dec 2026).
 */
export type RoleRightGroup = "planning" | "finances";

/**
 * Réglages → Rôles et permissions (P2): one row per configurable right, a Gérant and an Assistante
 * column. Rows come grouped (`group`), planning first, each group in its documented order.
 */
export type PlanningRoleMatrix = {
  rows: Array<{ key: Permission; group: RoleRightGroup; label: string; description: string; gerant: boolean; assistante: boolean }>;
  /** Last change: who and when (null: the defaults). */
  updatedBy: string | null;
  updatedAt: string | null;
};

/** What « Enregistrer » sends: the configurable rights granted to each role (the other rights are not changed). */
export type PlanningRoleMatrixInput = { gerant: Permission[]; assistante: Permission[] };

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
  referent: Instructor | null;
  nextInstructor: Instructor | null;
  balance: Pick<Balance, "paidHours" | "state" | "afterReservationsHours" | "toCoverHours">;
  documents: { total: number; validated: number; toReview: number; missing: number; refused: number };
  nextLesson: string | null;
  archived: boolean;
  /** Enrolled less than 7 days ago and still without a contract (« Nouveau » pastille). */
  isNew: boolean;
  /** Where the student's training contract stands (chip « Contrat à créer », « Brouillon », « À signer », « Signé »). */
  contract: StudentContractSummary;
};

export type StudentDirectoryRow = StudentRow & {
  /** Not enrolled yet: nothing to follow up, only to enrol. */
  prospect: boolean;
  /** « Passer en inactif »: enrolled, neither archived nor followed up. */
  inactive: boolean;
  /** « Actif » chosen at the enrolment: not shown « À compléter », its blocks stay visible. */
  markedActive: boolean;
  fileReference: string | null;
  gearbox: TrainingGearbox;
  pipeline: DashboardPipelineStatus;
  lastLessonAt: string | null;
  readyForExam: boolean;
  completedHours: number;
  /** Hours of the formula, null when it holds none. */
  packageHours: number | null;
  amountDue: number | null;
  overdue: boolean;
  financer: string;
  /** What stops the student: NEPH missing, document to check, credit used up. */
  blockers: string[];
  followUp: import("./student-reminders").StudentFollowUp;
  /** Lines of the student's journal (« Consulter l'historique »). */
  actionCount: number;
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
  invoices: Invoice[];
  installments: Installment[];
  /** Private staff notes, newest first. */
  internalNotes: StudentInternalNote[];
  /** Internal in-app messages and notifications, newest first. */
  communications: Message[];
  /** Journal of the file: reminders, contacts, decisions of the office; local demo simulations are marked. */
  reminders: import("./student-reminders").JournalEntry[];
  stats: {
    lastLesson: Lesson | null;
    nextLesson: Lesson | null;
    noShows: number;
    completedLessons: number;
    completedHours: number;
    cancellations: number;
    lateCancellations: number;
    attendanceRate: number | null;
    hoursByMonth: Array<{ month: string; hours: number }>;
  };
  /** The student's training contract: header button « Créer / Reprendre / Faire signer / Voir le contrat ». */
  contract: StudentContractSummary;
  /** Booking control by the payments (Réglages > Règles), as it applies to this student today. */
  bookingControl: StudentBookingControl;
};

/**
 * How the payment rule (SchoolRules.paymentControl) applies to one student, computed by the API.
 * `blocked`: a driving lesson cannot be requested from the student space right now.
 */
export type StudentBookingControl = {
  mode: PaymentControlMode;
  /** Bookable hours = paid (financed) hours − consumed − reserved (Balance.afterReservationsHours). */
  bookableHours: number;
  /** An instalment is unpaid, or the package is not fully paid (Balance.paidAmount < packagePrice). */
  paymentDue: boolean;
  blocked: boolean;
  /** Why, in French; null when not blocked. */
  reason: string | null;
  /** At or below the alert threshold (SchoolRules.lowBalanceThresholdHours). */
  alert: boolean;
  /** « Débloquer l'élève » by the gérant: who and when; null when not unblocked. */
  manualUnblock: { by: string; at: string } | null;
  /** The school allows the manual unblock (SchoolRules.paymentControl.allowManualUnblock). */
  canUnblock: boolean;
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
  /** Instalment it settles, in full or in part. */
  installmentId?: string;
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
  /**
   * Cancellations by the instructor's tablet or a no-show past the free cancellation deadline
   * charge the hours. The staff planning's « Annuler la séance » is never charged.
   */
  lateCancellationCharged: boolean;
  /** Daily driving cap per student (Paris day, every instructor; R04). Absent: 2 h. */
  maxDrivingHoursPerDay?: number;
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

/** `undetermined`: no package yet (it follows the starting evaluation) and no hour paid, booked or driven. */
export type BalanceState = "ok" | "low" | "exhausted" | "uncovered" | "overdrawn" | "undetermined";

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
  /** Set once paid (payment of the student / parent, or collection at the contract's signature). */
  paidAt?: string;
  paidMethod?: PaymentMethod;
  invoiceNumber?: string;
  /** Instalment of a training contract (or of one of its avenants): its reference ("CTR-2026-0003", "CTR-2026-0003-A1"). */
  contractReference?: string;
  /** « Facture d'acompte » issued for this instalment: the same debt, so one payment settles both. */
  depositInvoice?: string;
  /** « Encaissement manuel »: no automatic reminder for this instalment. */
  manual?: true;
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
  /** « Exiger »: when the school asked for it (the documents of every file have none). */
  requestedAt?: string;
  /** Last decision of the office (received, checked, to replace) and its author. */
  checkedAt?: string;
  checkedBy?: string;
  /** The version in force among those kept (PieceVersion); none for a paper copy. */
  fileId?: string;
  /** Last time the school asked for it; computed for the student's and the parent's space. */
  claimedAt?: string;
};

/** A file received for a document of the student's file. A new one never replaces the former: both are kept. */
export type PieceVersion = {
  id: string;
  fileName: string;
  kind: "pdf" | "jpg" | "png";
  /** Bytes; 0 for a deposit of the demo data, whose content does not exist. */
  size: number;
  at: string;
  by: string;
  /** « lien »: through the secret deposit link of a request, without an account. */
  origin: "eleve" | "lien" | "bureau";
};

export type DownloadableDocument = {
  id: string;
  label: string;
  category: "contrat" | "devis" | "facture" | "attestation";
  issuedAt: string;
  signed?: boolean;
};

/** One range of the student's usual week (local time, "HH:MM"). Rules: lib/availability.ts. */
export type Availability = {
  day: "Lundi" | "Mardi" | "Mercredi" | "Jeudi" | "Vendredi" | "Samedi" | "Dimanche";
  from: string;
  to: string;
};

/** A driving lesson compared with the student's usual week: indicative, it never blocks a booking. */
export type LessonPreference = {
  status: "couvert" | "hors_plage" | "non_renseigne";
  day: Availability["day"];
  /** The student's ranges that day: « 8h – 12h ». */
  ranges: string[];
};

/**
 * Where the student's NEPH stands (contract, C4): "attribue" when `neph` is set; otherwise the
 * school says whether the ANTS request is in progress or still to make.
 */
export type NephStatus = "attribue" | "demande_en_cours" | "a_demander";

/** Quality of the legal guardian of a minor, printed on the contract (« Père », « Mère », « Tuteur légal »). */
export type GuardianQuality = "pere" | "mere" | "tuteur";

/**
 * Legal guardian of a minor student. `quality` and the address (`address`, or
 * `sameAddressAsStudent`) are optional at enrolment and required by the training contract.
 */
export type LegalGuardian = {
  /** First and last name, one field (« Prénom et nom »). */
  name: string;
  phone: string;
  /** Also the login of the parent account, and where the remote signature request goes. */
  email: string;
  quality: GuardianQuality | null;
  /** Null when `sameAddressAsStudent`, or not given yet. */
  address: PostalAddress | null;
  sameAddressAsStudent: boolean;
};

/** What the forms send: the enrolment form sends name, phone and e-mail only. */
export type LegalGuardianInput = Pick<LegalGuardian, "name" | "phone" | "email"> &
  Partial<Pick<LegalGuardian, "quality" | "address" | "sameAddressAsStudent">>;

/** A parent or a companion as a contact. No right of the legal guardian comes with it. */
export type ContactPerson = { name: string; phone: string | null; email: string | null };
export type ContactPersonInput = { name: string; phone: string; email: string };
export type ContactChannel = "telephone" | "email" | "sms" | "notification";

export type StudentProfile = {
  id: string;
  firstName: string;
  lastName: string;
  birthDate: string;
  /** « Lieu de naissance » (city, and department in brackets): optional at enrolment, required by the contract. */
  birthPlace: string | null;
  gender: "Homme" | "Femme" | "Autre";
  /** Full NEPH; mask it with maskNeph() before display. Null until the ANTS registration is done. */
  neph: string | null;
  /** "attribue" when `neph` is set (computed by the API), else the school's answer (default "demande_en_cours"). */
  nephStatus: NephStatus;
  email: string;
  phone: string;
  phoneSecondary: string | null;
  emailSecondary?: string | null;
  nationality?: string | null;
  address: PostalAddress;
  /** « Masquer l'adresse »: the API then sends it to « eleves.gerer » only. */
  addressHidden?: boolean;
  /** Parent 1 and parent 2. The one who is the legal guardian is not copied here: see `guardianParent`. */
  parents?: [ContactPerson | null, ContactPerson | null];
  guardianParent?: 1 | 2 | null;
  /** Channels the student accepted, and when. Absent while the question was never asked: nothing is refused. */
  contact?: { channels: ContactChannel[]; consentAt: string | null };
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
  legalGuardian: LegalGuardian | null;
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
  /**
   * Without a NEPH: "demande_en_cours" or "a_demander". Ignored (and stored as
   * "attribue") when `neph` is set; omitted: unchanged on an edition, "a_demander" at enrolment.
   */
  nephStatus?: Exclude<NephStatus, "attribue">;
  email: string;
  phone: string;
  phoneSecondary: string | null;
  address: StudentProfile["address"];
  /** Omitted: unchanged on an edition, empty at enrolment. */
  emailSecondary?: string | null;
  nationality?: string | null;
  addressHidden?: boolean;
  parents?: [ContactPersonInput | null, ContactPersonInput | null];
  /** Which parent `legalGuardian` is, if any. */
  guardianParent?: 1 | 2 | null;
  contactChannels?: ContactChannel[];
  contactConsent?: boolean;
  /** First accompagnateur of the student; null removes them. */
  companion?: ContactPersonInput | null;
  office: string;
  training: TrainingProfile;
  gearbox: TrainingGearbox;
  studentType: StudentProfile["studentType"];
  financer: string;
  accelerated: boolean;
  /**
   * Required when the student is a minor (computed by the API from the birth date): name, phone
   * and e-mail; `quality` and the address are optional here (required by the contract). On an
   * edition, the guardian's fields left out keep their current value.
   */
  legalGuardian: LegalGuardianInput | null;
  referentInstructorId: string;
  restrictedToReferent: boolean;
  availabilities: Availability[];
  /** Profile photo (PNG, JPG or WebP), not the ANTS e-photo. Omitted: unchanged; null: removed. */
  photo?: Uint8Array | null;
};

export type NewStudentInput = StudentInput & {
  /** « Date d'inscription » ("YYYY-MM-DD"), today by default. */
  enrolledOn?: string;
  /** « État initial du dossier », « À compléter » by default. */
  initialState?: "a_completer" | "actif" | "inactif";
  /** « Hébergé chez un tiers »: the same answer as in the « Situation » of the file. */
  lodged?: boolean;
};

/** Choices offered by the enrolment and edition forms. */
export type StudentFormOptions = {
  offices: string[];
  instructors: Instructor[];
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
  reminders?: import("./student-reminders").ReminderRules;
  booking: BookingRules;
  /** The balance is "low" at or below this many hours. Also the « seuil d'alerte » of the payment control. */
  lowBalanceThresholdHours: number;
  /** Cash entries above this amount wait for someone with "caisse.valider". */
  cashValidationThreshold: number;
  /** « Contrôle selon les paiements » (client video of 25 Nov 2026, C13). */
  paymentControl: PaymentControlRules;
};

/** What « Enregistrer » sends: `paymentControl` omitted keeps the current one (the rules form of 18 Nov does not send it). */
export type SchoolRulesInput = Omit<SchoolRules, "paymentControl"> & { paymentControl?: PaymentControlRules };

/**
 * "controle_paiements" (recommended): the hours a student can book are the hours financed by what
 * they paid, H × M ÷ P (hours of the package × amount paid ÷ price of the package; every payment
 * carries its hours that way, see Balance.paidHours). "sans_blocage": the student books whatever
 * the balance (alerts only).
 */
export type PaymentControlMode = "controle_paiements" | "sans_blocage";

export type PaymentControlRules = {
  mode: PaymentControlMode;
  /**
   * « Bloquer à zéro si un paiement reste dû »: with "controle_paiements", a driving lesson the
   * credit does not cover is refused only while a payment is due (an unpaid instalment, or the
   * package not fully paid). Off: never refused, the team and the student are alerted.
   */
  blockAtZeroWhenPaymentDue: boolean;
  /** « Autoriser le déblocage manuel par le gérant »: one student may book despite the block. */
  allowManualUnblock: boolean;
};

/** Sensitive changes (tariffs, rules, rights, imports…) are logged: who, what, when. */
export type AuditEntry = {
  id: string;
  at: string;
  actor: string;
  category: "tarifs" | "regles" | "equipe" | "abonnement" | "import" | "eleves" | "planning" | "contrats" | "export";
  /** French sentence, e.g. "Tarif horaire : 60 € → 62 €". */
  summary: string;
};

// ---------------------------------------------------------------------------
// Team and rights

export type StaffRole = Extract<Role, "gerant" | "assistante" | "comptable" | "moniteur">;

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
  /** Multi-agency perimeter for Comptable accounts. */
  offices?: string[];
  cabinet?: string | null;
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
  offices?: string[];
  cabinet?: string | null;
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
  /** A page of the student's space the message is about. */
  link?: { href: string; label: string };
  sentAt: string;
  /** Received messages only: null while unread. */
  readAt: string | null;
};

/** Private staff memo attached to one student file; never included in the student mailbox. */
export type StudentInternalNote = {
  id: string;
  body: string;
  author: string;
  createdAt: string;
};

export type Mailbox = {
  now: string;
  received: Message[];
  sent: Message[];
  recipients: Array<{ kind: MessageParty; name: string }>;
};

// ---------------------------------------------------------------------------
// Starting evaluation (« évaluation de départ », article R. 213-3 du Code de la route), v3 after
// the client's video of 22 Nov 2026: one template per licence family, 28 self-assessment criteria
// in 4 dimensions (4 levels worth 0 to 3 points, 84 points in all), a range of hours with a
// preselected package, the student's signature (contract unlocked), then the school's validation
// after the practical part. Strictly locked for the student: à réaliser → terminée → signée →
// validée; only the gérant resets it (permission "evaluations.reinitialiser").

/**
 * Template of a licence family. B (traditional, AAC, CS) uses "permis_b" (manual gearbox) or
 * "permis_bea" (automatic); AAC and CS students add the step « Accompagnement ».
 */
export type EvaluationTemplateId = "permis_b" | "permis_bea" | "moto_a1_a2" | "remorque_poids_lourds";

/** The 4 dimensions of every template, in the order of the questionnaire's steps. */
export type EvaluationDimensionId = "experience" | "observation" | "coordination" | "apprentissage";

/** A step of the questionnaire: one per dimension, then « Accompagnement » for AAC / CS students. */
export type EvaluationStepId = EvaluationDimensionId | "accompagnement";

export type EvaluationDimension = {
  id: EvaluationDimensionId;
  /** Short name (stepper, score bars): "Expérience". */
  label: string;
  /** Title of its questionnaire step: "Expérience & connaissances". */
  stepTitle: string;
};

/** A self-assessment criterion: « Avez-vous déjà conduit un véhicule, même sur terrain privé ? ». */
export type EvaluationCriterion = {
  id: string;
  /** 1 to 28 in the template (the UI shows "01"); the « Accompagnement » step goes on from 29. */
  number: number;
  label: string;
  /** Step of the criterion ("accompagnement" for the AAC / CS step). */
  dimension: EvaluationStepId;
};

/** The 4-level answer scale, the same for every criterion. */
export type EvaluationLevelId = "pas_encore" | "avec_aide" | "assez_bien" | "autonomie";

export type EvaluationLevel = {
  id: EvaluationLevelId;
  /** « Pas encore », « Avec beaucoup d'aide », « Assez bien », « Oui, avec autonomie ». */
  label: string;
  /** 0 to 3. */
  points: number;
};

/**
 * Global profile (%) → range of hours, package and suggested plan. Bands go from the best one: a
 * score belongs to the first band whose `minPercent` it reaches. A range never goes down to the
 * legal minimum.
 */
export type EvaluationScoringBand = {
  /** Whole %, included; the last band starts at 0. */
  minPercent: number;
  range: { min: number; max: number };
  /** Package preselected for the quote: the upper bound of the range. */
  packageHours: number;
  /** "2 à 3 h par semaine". */
  rhythm: string;
  /** "3 à 4 mois". */
  duration: string;
};

/** Step « Accompagnement » (AAC / CS students): informative, never counted in the score nor in the hours. */
export type EvaluationAccompanimentStep = {
  /** "Accompagnement" (stepper). */
  label: string;
  /** "Cadre de l'accompagnement". */
  stepTitle: string;
  description: string;
  criteria: EvaluationCriterion[];
};

export type EvaluationTemplate = {
  id: EvaluationTemplateId;
  /** "Permis B · boîte manuelle". */
  label: string;
  /** Licence categories covered ("B", "A1", "BE"…). */
  categories: string[];
  description: string;
  /** Null: no legal minimum (trailer, heavy vehicles). Never proposed as such: the ranges start above it. */
  legalMinimumHours: number | null;
  /** Usual volume, ready to display ("25 à 40 h"). */
  usualRange: string;
  /** Provisional criteria, until the client sends the questions of this licence (moto, BE / C / D). */
  provisional: boolean;
  dimensions: EvaluationDimension[];
  /** 7 per dimension, in the order they are asked (numbers 1 to 28). */
  criteria: EvaluationCriterion[];
  /** Null when the licence has no accompanied training (moto, BE / C / D). */
  accompaniment: EvaluationAccompanimentStep | null;
  levels: EvaluationLevel[];
  /** From the best band to the lowest. */
  scoring: EvaluationScoringBand[];
};

/**
 * - "a_realiser": to take;
 * - "terminee": answers submitted and locked, result shown, the student's signature still to do;
 * - "signee": signed by the student (contract unlocked, sheet printable), waiting for the school;
 * - "validee": validated by the school after the practical part.
 */
export type EvaluationStatus = "a_realiser" | "terminee" | "signee" | "validee";

/** One step of the questionnaire, as the student takes it. */
export type EvaluationStep = {
  id: EvaluationStepId;
  /** "Expérience" (stepper). */
  label: string;
  /** "Expérience & connaissances". */
  stepTitle: string;
  /** False for « Accompagnement »: informative, not counted in the score nor in the hours. */
  scored: boolean;
  criteria: EvaluationCriterion[];
};

export type EvaluationDimensionScore = {
  id: EvaluationDimensionId;
  label: string;
  points: number;
  /** 21 (7 criteria × 3 points). */
  maxPoints: number;
  /** Whole %. */
  percent: number;
};

/** Computed by the API when the student submits the questionnaire, then frozen. */
export type EvaluationResult = {
  submittedAt: string;
  /** Sum of the 28 criteria (0 to 3 points each). */
  points: number;
  /** 84. */
  maxPoints: number;
  /** Global profile, whole % of `maxPoints`: it picks the scoring band. */
  percent: number;
  /** The 4 dimensions, in order. */
  dimensions: EvaluationDimensionScore[];
  /** Recommended volume (« 35–40 h »). */
  range: { min: number; max: number };
  /** « Forfait 40 h pré-sélectionné »: the upper bound of the range, preselected for the quote. */
  packageHours: number;
  /** « Plan de formation suggéré »: "3 h par semaine" · "environ 4 à 5 mois". */
  plan: { rhythm: string; duration: string };
  /** « Points d'attention pédagogiques », 1 to 3, from the weakest dimensions. */
  attentionPoints: string[];
  /** Step « Accompagnement » (AAC / CS), informative: never in `points` nor in the hours. Null without it. */
  accompaniment: { points: number; maxPoints: number; percent: number; summary: string } | null;
  /**
   * Legal minimum of the template (never proposed as such); null when there is none. Staff only:
   * always null in the student space, which never shows the minimum (« jamais 20 h »).
   */
  legalMinimumHours: number | null;
};

/** The student's signature of the sheet: typed full name + acknowledgement, timestamped. */
export type EvaluationStudentSignature = {
  /** First and last name of the student's file (the typed name matched it). */
  name: string;
  signedAt: string;
  /** The acknowledgement the student ticked, as worded when signing. */
  acknowledgement: string;
};

/**
 * The school's grid of the starting evaluation (« grille de l'école », 8 domains, version 2 of the
 * client's demo): filled by the gérant or the instructor, then « Valider et verrouiller ». The draft
 * and the input share this shape (texts as typed, hours as a string). Labels, options, items and
 * scoring: src/lib/school-grid.ts.
 */
export type SchoolGrid = {
  general: {
    fullName: string;
    birthDate: string;
    phone: string;
    email: string;
    /** Day of the evaluation, "2026-12-23". */
    date: string;
    instructor: string;
    /** Method used for the practical evaluation. `ordinateur` remains readable for older records. */
    mode: string;
    /** Digital support used to record the evaluation; empty only on older records or an unfinished draft. */
    support: string;
    plannedGearbox: string;
    vehicle: string;
    schooling: string;
    occupation: string;
    nationality: string;
    residence: string;
    otherLicence: boolean;
    cancelledLicence: boolean;
    foreignLicence: boolean;
    priorHours: string;
    /** Health and sensory needs: staff only, never printed (withoutHealth). */
    visionCorrection: boolean;
    medicalVisit: boolean;
    languageSupport: boolean;
    accommodation: boolean;
    observations: string;
  };
  experience: { licence: string; practice: string; vehicle: string; context: string; zone: string };
  /** QCM question id ("q1"…) → "A" | "B" | "C". */
  qcm: Record<string, string>;
  /** Rated item id (« experience » included) → 1 to 4. */
  scores: Record<string, number>;
  /** Domain id → its free text (« Précisions du candidat », « Observations sur les gestes »…). */
  notes: Record<string, string>;
  decision: {
    validator: string;
    gearbox: string;
    hours: string;
    candidate: string;
    date: string;
    exception: boolean;
    reason: string;
    analysed: boolean;
  };
};

export type SchoolGridLevel = "faible" | "satisfaisant" | "bon";

/** « 17,3 sur 28 points · Niveau Satisfaisant »: the 7 scored domains out of 4 (never rounded before display). */
export type SchoolGridResult = {
  total: number;
  max: number;
  level: SchoolGridLevel;
  domains: Array<{ id: string; label: string; score: number }>;
  qcm: { correct: number; count: number; themes: Array<{ label: string; correct: number; count: number }> };
  /** Labels of the two best domains scored 3 or more. */
  strengths: string[];
  /** Training range of the level, by gearbox (`max` null: « 30 h et plus »). */
  hours: Record<TrainingGearbox, { min: number; max: number | null }>;
};

/** The school's validation of its grid (« Valider et verrouiller »), locked afterwards. */
export type EvaluationValidation = {
  validatedAt: string;
  /** Name of the signatory (« Moniteur validateur »). */
  validatedBy: string;
  /** Hours retained for the quote and the contract. */
  finalHours: number;
  gearbox: TrainingGearbox;
  /** « Décision du candidat ». */
  candidateDecision: string;
  decisionDate: string;
  /** Reason of the exception to the legal minimum (20 h manual, 13 h automatic); null without one. */
  exceptionReason: string | null;
  grid: SchoolGrid;
  result: SchoolGridResult;
};

/** The student's own evaluation (student space). */
/** The questionnaire in progress: `step` on screen and furthest step `reached` (0-based), criterion id → level id. */
export type EvaluationDraft = { step: number; reached: number; answers: Record<string, EvaluationLevelId> };

export type StartingEvaluation = {
  status: EvaluationStatus;
  templateId: EvaluationTemplateId;
  /** "Permis B · boîte manuelle", followed by " · conduite accompagnée" / " · conduite supervisée". */
  templateLabel: string;
  /** The step « Accompagnement » is part of the path (AAC / CS students). */
  withAccompaniment: boolean;
  /** The questionnaire: one step per dimension, then « Accompagnement »; empty unless "a_realiser". */
  steps: EvaluationStep[];
  /** The 4-level answer scale. */
  levels: EvaluationLevel[];
  /** Scored criteria (28): « 28 critères », « 7 réponses sur 28 enregistrées ». */
  criteriaCount: number;
  /** Criteria of the « Accompagnement » step (0 without it). */
  accompanimentCount: number;
  /** 4. */
  dimensionsCount: number;
  /** About this many minutes to answer the scored criteria (15 for 28), as in the client's prototype. */
  estimatedMinutes: number;
  /** Null while "a_realiser". */
  result: EvaluationResult | null;
  /** Text of the acknowledgement checkbox of the signature. */
  acknowledgementText: string;
  /** Null until "signee". */
  studentSignature: EvaluationStudentSignature | null;
  /** Null until "validee". */
  validation: EvaluationValidation | null;
  /** « Contrat verrouillé · évaluation à finaliser » until the student signs, then « Contrat déverrouillé ». */
  contract: { unlocked: boolean };
  /** Printable sheet (« Générer la fiche PDF »), from "signee" on (null before). */
  sheetHref: string | null;
  /**
   * The quote the school prepared from this evaluation (« Préparer le devis »), once sent to the
   * student: the one in progress (to sign or signed), else the latest one. Never a quote that does
   * not come from this evaluation (an extra hour, a quote made before it…). Null until then.
   */
  quote: EvaluationStudentQuote | null;
  tracking: EvaluationTracking;
  /** Answers saved so far, to resume on any device: student space only, while "a_realiser" (null otherwise). */
  draft: EvaluationDraft | null;
};

/**
 * Hand-over of the evaluation: the invitation to take it (« Envoyer le questionnaire », then
 * « Relancer »), then the validated sheet sent to the student (« Envoyer à l'élève ») and what the
 * student did with it. Each date is set by the matching event only; null until then.
 */
export type EvaluationTracking = {
  invitedAt: string | null;
  remindedAt: string | null;
  /** Latest « Envoyer / Renvoyer à l'élève » of the validated sheet. */
  sentAt: string | null;
  /** First time the student opened their sheet. */
  viewedAt: string | null;
  /** First time the student asked for the PDF (print dialog opened). */
  downloadedAt: string | null;
};

/** The evaluation's quote as the student sees it (« Prochaine étape »). */
export type EvaluationStudentQuote = {
  number: string;
  status: QuoteStatus;
  issuedAt: string;
  /** Set once signed. */
  signedAt: string | null;
};

/** « Signer et valider »: the typed full name and the acknowledgement checkbox. */
export type EvaluationSignatureInput = {
  fullName: string;
  acknowledged: boolean;
};

/** One answer of the student, as the staff reviews it. */
export type EvaluationAnswer = {
  criterionId: string;
  number: number;
  label: string;
  dimension: EvaluationStepId;
  level: EvaluationLevelId;
  levelLabel: string;
  /** 0 to 3. */
  points: number;
};

/** An attempt cancelled by « Réinitialiser l'évaluation », kept for the Qualiopi traceability. */
export type EvaluationResetAttempt = {
  submittedAt: string;
  percent: number;
  range: { min: number; max: number };
  packageHours: number;
  /** Set when the student had signed it. */
  signedAt: string | null;
  /** Set when the school had validated it. */
  validatedAt: string | null;
  finalHours: number | null;
  resetAt: string;
  resetBy: string;
  reason: string;
};

/** A quote made out to the student (Administratif module). */
export type EvaluationQuoteInfo = {
  number: string;
  status: QuoteStatus;
  title: string;
  issuedAt: string;
};

/** The starting evaluation of one student, as the staff sees it (student file, sheet). */
export type StaffEvaluation = Omit<StartingEvaluation, "steps" | "quote"> & {
  now: string;
  student: { id: string; firstName: string; lastName: string; licence: string };
  template: EvaluationTemplate;
  /** The student's path (steps and criteria), whatever the status. */
  steps: EvaluationStep[];
  /** One per criterion of the path once submitted, in order; empty while "a_realiser". */
  answers: EvaluationAnswer[];
  /** Attempts cancelled by a reset, latest first. */
  previousAttempts: EvaluationResetAttempt[];
  /** What the school's grid needs: the BEA variant and the fields prefilled from the student file. */
  gridForm: SchoolGridForm;
  /**
   * The school's grid locked before the student signed (or even answered): it becomes `validation`
   * at the signature. Null otherwise.
   */
  lockedGrid: EvaluationValidation | null;
  /** « Compte rendu papier » copied into the file; null once a sheet is signed or locked in the application. */
  paper: import("@/lib/paper-evaluation").PaperEvaluation | null;
  /** The caller has "eleves.gerer" and the school's grid is not locked yet. */
  canValidate: boolean;
  /** The caller has "evaluations.reinitialiser" and there is an attempt or a locked grid to cancel. */
  canReset: boolean;
  /** « Préparer le devis »: the caller has "administratif.gerer" and the student signed ("signee" or "validee"). */
  canPrepareQuote: boolean;
  /**
   * The quote prepared from this evaluation (« Préparer le devis »): the one in progress (draft,
   * to sign or signed), else the latest one (refused or expired), else null. Other quotes of the
   * student (an extra hour, a quote made before the evaluation…) never count. Always null without
   * "administratif.gerer".
   */
  quote: EvaluationQuoteInfo | null;
  /** « Devis à préparer »: the student signed and no quote prepared from this evaluation is in progress. */
  quoteToPrepare: boolean;
  /** « Envoyer le questionnaire » / « Relancer »: the caller has "eleves.gerer" and the evaluation is "a_realiser". */
  canInvite: boolean;
  /** « Envoyer à l'élève » / « Renvoyer à l'élève »: the caller has "eleves.gerer" and the evaluation is "validee". */
  canSend: boolean;
};

/** « Valider et verrouiller » (student file or tablet): the whole grid, checked by the API (checkGrid). */
export type EvaluationValidationInput = SchoolGrid;

/** The school's grid of a student before validation: automatic gearbox (BEA: 6 QCM questions) and its prefilled draft. */
export type SchoolGridForm = {
  automatic: boolean;
  /** The template is not the B one (moto, BE / C / D): the B grid applies until the client sends theirs. */
  provisional: boolean;
  /** Names of the school's instructors, for « Moniteur évaluateur » and « Moniteur validateur ». */
  instructors: string[];
  prefill: SchoolGrid;
  /** Raised when the draft is dropped (erased or reset): a form still open must start over. */
  draftVersion: number;
};

/** One student of /gestion/evaluations (and of the gestion home « À traiter »). */
export type EvaluationsOverviewRow = {
  studentId: string;
  firstName: string;
  lastName: string;
  templateId: EvaluationTemplateId;
  templateLabel: string;
  withAccompaniment: boolean;
  status: EvaluationStatus;
  submittedAt: string | null;
  signedAt: string | null;
  percent: number | null;
  range: { min: number; max: number } | null;
  packageHours: number | null;
  validatedAt: string | null;
  finalHours: number | null;
  /** « Évaluations enregistrées »: the locked grid, signed by the student or not yet, or the paper report. */
  saved: { date: string; instructor: string; hours: number; gearbox: TrainingGearbox } | null;
  /** `saved` is a paper report: nothing is left to do in the application. */
  paper: boolean;
  /** The school's grid is started and not locked yet (« Effacer le brouillon »). */
  hasDraft: boolean;
  /** Printable sheet, staff side: from "signee" on, else null. */
  sheetHref: string | null;
  /** A quote prepared from this evaluation is in progress (draft, to sign or signed). */
  hasQuote: boolean;
  /** « Devis à préparer »: signed ("signee" or "validee") and no quote prepared from this evaluation in progress. */
  quoteToPrepare: boolean;
  tracking: EvaluationTracking;
};

/** /gestion/evaluations: every active student's evaluation, and the template library. */
export type EvaluationsOverview = {
  now: string;
  /**
   * "signee" first (to validate, oldest signature first), then "terminee" (waiting for the
   * student's signature, oldest first), "a_realiser" (by name), "validee" (latest first).
   */
  rows: EvaluationsOverviewRow[];
  templates: EvaluationTemplate[];
};

/**
 * The evaluation sheet, as it is printed (« Générer la fiche PDF »; student:
 * /eleve/evaluation/bilan, staff: /gestion/evaluations/<id>/bilan). Exists from "signee" on: the
 * basis of the quote and of the training contract.
 */
export type EvaluationBilan = {
  templateLabel: string;
  withAccompaniment: boolean;
  criteriaCount: number;
  result: EvaluationResult;
  studentSignature: EvaluationStudentSignature;
  /** Null while the school has not validated it yet ("signee"). */
  validation: EvaluationValidation | null;
  /** The student's path and answers, printed in full (« Réponses de l'élève »). */
  steps: EvaluationStep[];
  answers: EvaluationAnswer[];
  levels: EvaluationLevel[];
  student: { firstName: string; lastName: string; birthDate: string; licence: string; office: string; enrolledAt: string };
  /** The school's identity as printed on its documents (header and legal footer). */
  school: BillingIssuer;
};

/**
 * The starting evaluation of a lesson's student, as the instructor sees it on the lesson sheet
 * (PWA moniteur, read-only): what to check during the practical part. Never the balance, the
 * quote or the answers in detail.
 */
export type InstructorEvaluation = {
  student: { firstName: string; lastName: string };
  status: EvaluationStatus;
  templateLabel: string;
  /** Null while "a_realiser". The legal minimum is left out (null). */
  result: Pick<EvaluationResult, "submittedAt" | "points" | "maxPoints" | "percent" | "dimensions" | "range" | "packageHours" | "attentionPoints"> | null;
  /** Null until the student signed. */
  signedAt: string | null;
  /** Null until "validee". */
  validation: Pick<
    EvaluationValidation,
    "validatedAt" | "validatedBy" | "finalHours" | "gearbox" | "candidateDecision" | "result"
  > | null;
  /**
   * « Valider après le bilan pratique » from the lesson sheet or the Bureau: set only for an
   * instructor the gérant granted "eleves.gerer", once the student signed ("signee"); null otherwise.
   */
  validationForm: SchoolGridForm | null;
};

export type CompetenceStatus ="acquis" | "en_progression" | "a_renforcer" | "non_aborde";

/**
 * REMC competence (C1 to C4), filled in by the instructors. Since 24 Nov 2026 `progress` and
 * `status` are derived by the API from the sub-competency grid (RemcGrid): % of the points of its
 * sub-competencies, status by the thresholds of competenceStatusOf() (src/lib/pedagogy.ts).
 */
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
  /** Hours of the completed driving lessons and mock exams (« heures réalisées », M3), not the balance's consumed hours. */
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

export type ChildProgress = {
  now: string;
  child: GuardianChild;
  livret: Livret;
  /** What the instructors recorded during the lessons, as the child reads it: schemas, observations marked visible, mock exams. */
  field: StudentFieldFollowUp;
};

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

/** Milestones the school may give a target date in the staff-side student livret. */
export type TrainingStepId =
  | "evaluation_initiale"
  | "code"
  | "conduite"
  | "rdv_pedagogique"
  | "livret_remc"
  | "examen_code"
  | "affi"
  | "rdv_prealable";

/** BM ("manuelle"): 20 h minimum, 15 h of them on roads open to traffic. BA ("automatique"): 13 h minimum. */
export type TrainingGearbox = Vehicle["gearbox"];

/**
 * Phase 1 "formation_initiale" at the school, then phase 2 "accompagnement" (conduite accompagnée
 * for AAC, supervisée for CS) from the AFFI on. Always "formation_initiale" for a B student.
 */
export type TrainingPhase = "formation_initiale" | "accompagnement";

/** A person the student drives with in phase 2 (the parent of a minor is usually the first one). */
export type Accompagnateur = { id: string; name: string; relationship: string; phone: string; email?: string | null };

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

/**
 * What the AFFI needs. "filiere": the track or the gearbox is unknown, so is its minimum.
 * "voies_ouvertes" only applies to BM. "bilan": the latest end-of-training review is missing or unfavourable.
 */
export type AffiRequirement = "filiere" | "code" | "competences" | "heures" | "voies_ouvertes" | "bilan";

/**
 * « Bilan de fin de formation »: the instructor's decision, never deduced from a text, the hours or
 * a mock exam. Not the initial evaluation, not a lesson report. Every review is kept.
 */
export type TrainingReview = { id: string; at: string; instructor: Instructor; favorable: boolean; comment: string };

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
  /** The latest review, without its comment (the student reads this too). */
  review: Omit<TrainingReview, "comment"> | null;
};

/** Attestation de Fin de Formation Initiale, signed by the instructor on the phone. */
export type AffiRecord = {
  validatedAt: string;
  instructor: Instructor;
  /** The prerequisites as they were when the instructor signed. */
  prerequisites: Omit<AffiReadiness, "ready" | "missing" | "review"> & Partial<Pick<AffiReadiness, "review">>;
  /** Image data URL of the instructor's signature (a PNG drawn on the phone). */
  signatureDataUrl: string;
  /** From 1. Absent on the attestations signed before versions existed: the first one. */
  version?: number;
  /** The lessons it counted, to see when one of them is corrected later. */
  lessons?: Array<{ id: string; start: string; hours: number }>;
  /** Who and where, as they were that day. */
  subject?: AffiSubject;
};

export type AffiSubject = { studentName: string; fileReference: string; training: string; school: { name: string; address: string } };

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
  /** The versions replaced by `affi`, oldest first. */
  affiHistory: AffiRecord[];
  /** Why `affi` must be revised (a lesson it counted was corrected since); null when it still stands. */
  affiRevision: string | null;
  rdvPrealable: RdvPrealableRecord | null;
  carnetUnlocked: boolean;
  /** Per-milestone target dates set by the school; selecting one marks that milestone as planned. */
  plannedStepDates: Partial<Record<TrainingStepId, string>>;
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
  affiRevision: string | null;
  /** End-of-training reviews, latest first, and the one the office asked for. */
  reviews: TrainingReview[];
  reviewRequest: { at: string; by: string } | null;
  /** Why this instructor cannot decide (teaching authorisation missing or expired); null when they can. */
  authorizationIssue: string | null;
  /** What the attestation will say about the student, the training and the school. */
  subject: AffiSubject;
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

export type PostalAddress = {
  line1: string;
  /** « Bâtiment, étage, résidence… » */
  line2?: string | null;
  postalCode: string;
  city: string;
  /** Absent: France. */
  country?: string;
};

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

/** What a line of a quote is, whatever its label: it survives a change of wording. */
export type QuoteLineCategory = "code" | "dossier" | "evaluation" | "conduite" | "accompagnement" | "rendez_vous" | "examen_blanc" | "autre";

/** One line of a formula, a quote or an invoice, as typed. */
export type BillingLineInput = {
  label: string;
  /** Up to 2 decimals (1,5 h). */
  quantity: number;
  /** Unit price excluding VAT, in cents. */
  unitPriceHt: number;
  /** Basis points: 2000 = 20 %. */
  vatRate: number;
  /** Quotes only. */
  category?: QuoteLineCategory;
  /** Quotes: the price of 0 € is a gift, not a price left out. */
  offered?: true;
  /** Quotes: added to the formula by hand or by an option (a « supplément »). */
  added?: true;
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

/** Unit of a formula or contract line (« 1 forfait », « 30 heures », « 1 pack », « 1 prestation »). */
/** "remise": the manager's discount on a contract only, never typed by hand. */
export type LineUnit = "forfait" | "heure" | "pack" | "prestation" | "remise";

/**
 * A line of the catalogue: `driving` (« Conduite ») marks the driving lessons, counted in the
 * driving hours of the formula (its quantity, in hours: `unit` is then "heure").
 */
export type CatalogueLine = BillingLine & { unit: LineUnit; driving: boolean };

/** A line as typed in the catalogue form; `unit` and `driving` omitted: deduced from the label (« Leçon de conduite… » → heure, conduite). */
export type CatalogueLineInput = BillingLineInput & { unit?: LineUnit; driving?: boolean };

/**
 * A formula of the school's catalogue (« Offres & tarifs »), proposed by "Ajouter une formule" in
 * the quotes and by the training contract (C6). Structured since 30 Nov 2026: the driving hours
 * come from the lines marked « Conduite », never from the name.
 */
export type CatalogueFormula = {
  id: string;
  name: string;
  /** Internal code (« B20 », « BA13 », « AAC30 »); "" when none. */
  code: string;
  /** Short description shown on the cards (« Code, dossier, évaluation et 20 heures de conduite »). */
  description: string;
  /**
   * Tracks (filières) the formula is sold for. Empty: not a training package (an extra hour, the
   * registration fee…): never proposed as a contract's formula.
   */
  tracks: TrainingProfile[];
  /** Gearbox of the driving lessons; null: any (or no driving lesson). */
  gearbox: TrainingGearbox | null;
  /** Inactive: kept in the catalogue, no longer proposed for new quotes and contracts. */
  active: boolean;
  /** Package of the school (forfait) this formula details, if any. */
  packageId: string | null;
  lines: CatalogueLine[];
  totals: BillingTotals;
  /** Sum of the quantities of the lines marked « Conduite ». */
  drivingHours: number;
};

/**
 * Creates (no id) or updates a formula. The structured fields are optional so the catalogue form
 * of 11 Nov keeps working: omitted on a creation, they are deduced from the name and the lines
 * (as the evaluation's suggestion did before); omitted on an update, they keep their value.
 */
export type CatalogueFormulaInput = {
  /** Absent: a new formula. */
  id?: string;
  name: string;
  packageId: string | null;
  lines: CatalogueLineInput[];
  code?: string;
  description?: string;
  tracks?: TrainingProfile[];
  gearbox?: TrainingGearbox | null;
  active?: boolean;
};

export type BillingKind = "devis" | "facture" | "avoir";

/** "expire": still unsigned after its validity (computed by the API). */
export type QuoteStatus = "brouillon" | "a_signer" | "signe" | "refuse" | "expire";

/** An invoice is never deleted: "annulee" once a credit note (avoir) cancels it. */
export type BillingInvoiceStatus = "a_payer" | "payee" | "annulee";

/** A credit note has a single status: issued. */
export type BillingStatus = QuoteStatus | BillingInvoiceStatus | "emis";

/** « Permis envisagé » of a quote. */
export type QuoteLicence = "b" | "b_auto" | "aac" | "cs";

/** Student of the school, prospect (not enrolled yet) or typed by hand. */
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
  /** Quotes only: Paris day "YYYY-MM-DD" and « Permis envisagé », when given. */
  birthDate?: string | null;
  licence?: QuoteLicence | null;
};

/** Someone a document can be made out to; their details are injected into the form. */
export type BillingClientChoice = {
  kind: Exclude<BillingClientKind, "manuel">;
  id: string;
  name: string;
  address: string;
  email: string | null;
  phone: string | null;
  birthDate: string | null;
  licence: QuoteLicence | null;
  /** "Élève · Forfait B — 20 h". */
  detail: string;
  /** Students only. */
  file?: QuoteStudentFile;
};

/** What a quote takes from the student's file. */
export type QuoteStudentFile = {
  neph: string | null;
  guardian: { name: string; phone: string } | null;
  /** Name of the first « accompagnateur », "" without one. */
  companion: string;
  gearbox: TrainingGearbox;
  office: string;
  /** As in the file: one of the school's list. */
  financer: string;
  /** Their usual instructor, to prefill a paper report. */
  instructor: string;
  /** The one that counts, read now: a sheet of the app, else the paper report. */
  evaluation: QuoteEvaluation | null;
  /** The whole sheet of the app; `pdf` once the student signed it. */
  sheet: { href: string; pdf: string | null } | null;
  /** The paper report joined to the file, latest version. */
  evaluationCopy: { id: string; fileName: string } | null;
  /** Hosted by someone; null: nobody answered yet. */
  lodged: boolean | null;
  remindersPaused: boolean;
  quotes: Array<{ number: string; status: QuoteStatus; title: string }>;
};

/** Who pays with the client; the CPF and the third parties never sign the quote, a company does. */
export type QuoteFunding = "sans_tiers" | "cpf" | "permis_1_euro" | "opco" | "aide_locale" | "entreprise" | /** Any other financer, under its own name (`funder`). */ "autre";

/** The company that pays for the student (funding "entreprise"); its name is the `funder`. */
export type QuoteCompany = { siret: string; address: string; /** Who signs for it. */ contact: string };

/** The starting evaluation a quote relies on: the student's sheet in the app, or a paper report copied in. */
export type QuoteEvaluation = {
  source: "fiche" | "papier";
  /** "YYYY-MM-DD". */
  date: string;
  evaluator: string;
  /** Paper reports only; absent on the older quotes. */
  role?: "moniteur" | "gerant";
  support: EvaluationSupport | null;
  hours: number;
  /** The sheet is signed but the school has not validated the hours yet. */
  estimated: boolean;
  /** The hours are for this gearbox. Sheets of the app only; absent on the older quotes. */
  gearbox?: TrainingGearbox;
};

export type QuotePaymentPlan = {
  split: ContractSplit;
  method: ContractPaymentMethod | null;
  /** Dates or amounts typed by hand. */
  custom: boolean;
  instalments: Array<{ dueDate: string; amount: number }>;
};

export type QuoteSignerRole = "eleve" | "representant_legal" | "accompagnateur" | "entreprise";

export type QuoteSigner = { role: QuoteSignerRole; name: string; phone: string | null; signature: QuoteSignature | null };

/** « Envoyer pour signature »: where to write to a signer who has not signed, and their secret link once created. */
export type QuoteInvitation = {
  role: QuoteSignerRole;
  /** The address of their file ("" when unknown), and the one to write to: the same, or corrected for the last message. */
  fileEmail: string;
  email: string;
  /** Until when the link opens, or would open if it were created now. */
  until: string;
  /** `preparedAt`: a message was opened or copied, which does not say it left. `openedAt`: someone displayed the page. */
  link: { path: string; createdAt: string; preparedAt: string | null; openedAt: string | null } | null;
};

/** A line of the editor, as typed. `category` "": to choose. */
export type QuoteDraftLine = { key: string; label: string; quantity: string; unit: string; vat: string; category: QuoteLineCategory | ""; offered: boolean; added: boolean };

/** The editor of a quote, as typed: kept with a draft so it opens again exactly as it was left. */
export type QuoteDraft = {
  clientKind: BillingClientKind;
  clientRef: string;
  name: string;
  address: string;
  email: string;
  phone: string;
  birthDate: string;
  licence: QuoteLicence | "";
  /** The one of the student's file: « Permis envisagé » does not say it for an AAC nor a CS. */
  gearbox: TrainingGearbox | "";
  neph: string;
  guardianName: string;
  guardianPhone: string;
  companion: string;
  formulaId: string;
  title: string;
  issuedOn: string;
  lines: QuoteDraftLine[];
  evaluation: { source: "" | "fiche" | "papier"; date: string; evaluator: string; role: "moniteur" | "gerant" | ""; support: EvaluationSupport | ""; hours: string; estimated: boolean; gearbox: TrainingGearbox | ""; confirmed: boolean };
  split: string;
  method: ContractPaymentMethod | "";
  /** Null: the dates and amounts follow the total. */
  instalments: Array<{ dueDate: string; amount: string }> | null;
  funding: QuoteFunding;
  funder: string;
  company: QuoteCompany;
  discount: ContractDiscountKind | "";
  validity: string;
  note: string;
  remoteSale: boolean;
  qualiopi: boolean;
  /** Warnings confirmed, each with the reason it had: another reason has to be confirmed again. */
  confirmed: string[];
};

/** What a quote made with the editor carries besides its lines (absent on the older ones). */
export type QuoteDetails = {
  formula: { id: string; name: string } | null;
  evaluation: QuoteEvaluation | null;
  payment: QuotePaymentPlan;
  funding: QuoteFunding;
  funder: string | null;
  /** Absent on the quotes made before this profile. */
  company?: QuoteCompany | null;
  discount: ContractDiscountKind | null;
  companion: string | null;
  neph: string | null;
  remoteSale: boolean;
  qualiopi: boolean;
  confirmed: string[];
  /** What a training costs besides this quote, in cents TTC (null: no price in the settings). Absent on the older quotes. */
  extras?: Array<{ label: string; amount: number | null }>;
  /** The wording at the foot of the quote, kept as it was signed. Absent on the older quotes. */
  mentions?: string[];
};

/** What the school's settings bring to a new quote: prices outside the package (cents TTC, 0: not set), free cancellation, mediator. */
export type QuoteTerms = { hourTtc: number; examTtc: number; noticeHours: number; mediator: string };

/** How a quote was signed: on paper at the agency, or online (drawing and SMS code). */
export type QuoteSignature = {
  signedAt: string;
  /** Who signed (the student, a legal guardian) or recorded it (staff, for a paper signature). */
  signedBy: string;
  /** "agence": declared by the staff from a paper copy; "tablette": drawn on the school's device; "lien": through the signer's secret link, without a check of who they are (« démo »). */
  method: "agence" | "en_ligne" | "tablette" | "lien";
  /** Online and on the school's device only. */
  drawing?: FieldSignature;
  device?: string;
  /** "agence": who at the school declared it. */
  declaredBy?: string;
};

/** Fingerprint of a quote signed by everybody; `verified`: computed again now, it is still the same. */
export type QuoteSeal = { sha256: string; sealedAt: string; verified: boolean };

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
  /** Invoices of the Administratif module: every payment received, oldest first (absent on the invoices paid before partial payments). */
  payments?: BillingPayment[];
  /** Invoices: what is still to pay, in cents (computed by the API). */
  left?: number;
  /** « Facture d'acompte »: the instalment it asks for (Installment.depositInvoice is the way back). */
  installmentId?: string;
  /**
   * Invoices of the Administratif module: last instant of the payment due day (« paiement à 30
   * jours »: the issue day + 30 days, unless set otherwise). An invoice "a_payer" is overdue (Impayés)
   * once it is past. Null for quotes, credit notes and payment invoices (paid when issued).
   */
  dueAt?: string | null;
  issuer: BillingIssuer;
  /** Quotes: the commercial name printed, kept from the first signature on (the current one until then). */
  school?: { name: string; initials: string };
  createdBy: string;
  /** Quotes made with the editor. */
  quote?: QuoteDetails;
  /** Who signs, set when the quote leaves the drafts. */
  signers?: QuoteSigner[];
  /** Number of times it went out for signature: a signature on an older one is refused. */
  version?: number;
  /** « Lien de signature »: open until this instant; null once revoked. */
  linkExpiresAt?: string | null;
  /** Quotes: someone can sign online now (computed by the API). */
  linkOpen?: boolean;
  /** Staff only, a quote to sign: one per signer still awaited. */
  invitations?: QuoteInvitation[];
  seal?: QuoteSeal;
  refusal?: { at: string; by: string; reason: string };
  /** Quotes paid with the CPF: the file accepted by the Caisse des Dépôts, as recorded by the staff. */
  cpfValidated?: { at: string; by: string };
  /** Staff only: the contract made from it, and whether the billing is open. */
  contract?: { id: string; reference: string; status: ContractStatus } | null;
  /** Staff only, a draft that cannot go on: the starting evaluation is missing. */
  evaluationMissing?: boolean;
  billable?: boolean;
};

/** `amount` in cents. `bankedAt`: a cheque is in the portfolio (null) until it is taken to the bank. */
export type BillingPayment = { id: string; at: string; method: PaymentMethod; amount: number; by: string; bankedAt?: string | null };

export type BillingPeriodUnit = "jour" | "mois" | "annee";

export type BillingTypeFilter = "tous" | "devis" | "factures";

export type BillingListQuery = {
  unit: BillingPeriodUnit;
  /** Paris day "YYYY-MM-DD" inside the period. */
  date: string;
  /** Month inside annual view, 1–12. */
  month?: number;
  page?: number;
  /** Client name or document number. */
  q: string;
  type: BillingTypeFilter;
  /** Quotes in this status, whatever the period (the counters of the quotes). */
  status?: QuoteStatus;
  /** Cancelled invoices and their credit notes are hidden unless asked for. */
  showCancelled: boolean;
};

/** Every invoice of the school, all periods (TTC, in cents); cancelled ones and credit notes left out. */
export type BillingSummary = { invoiced: number; collected: number; remaining: number; overdue: number };

export type BillingList = {
  now: string;
  /** Null without the right "finances.voir". */
  summary: BillingSummary | null;
  /** Normalized query (a missing or invalid date becomes today). */
  query: BillingListQuery;
  /** [from, to) instants of the period. */
  from: string;
  to: string;
  /** Latest first. */
  documents: BillingDocument[];
  /** Counts by month for the active annual filters, before the month selection. */
  monthCounts?: number[];
  totalCount?: number;
  /** Every quote of the school by status, whatever the period (amounts TTC in cents); `sealed`: signed electronically by everybody. */
  quotes: Array<{ status: QuoteStatus; count: number; sealed: number; totalTtc: number }>;
  /** Shortcuts « Nouveau devis »: the detailed formulas of the catalogue, the most quoted first. */
  formulas: Array<Pick<CatalogueFormula, "id" | "name"> & { totalTtc: number }>;
};

export type BillingDocumentInput = {
  kind: Extract<BillingKind, "devis" | "facture">;
  client: BillingClient;
  /** Paris day "YYYY-MM-DD". */
  issuedOn: string;
  title: string;
  lines: BillingLineInput[];
  /** Quotes only (14 to 365 days). */
  validityDays: number | null;
  note: string | null;
  /** Quotes only: kept as a draft (brouillon) instead of "à signer". */
  draft: boolean;
  /**
   * Quotes only: prepared from the student's signed starting evaluation (« Préparer le devis »).
   * The API links the quote to the student's current evaluation attempt; ignored otherwise.
   */
  fromEvaluation?: boolean;
};

/** « Facture d'acompte »: the first open instalment of the student's signed contract. `max` in cents. */
export type DepositOffer = { studentId: string; studentName: string; contractReference: string; label: string; dueAt: string; max: number };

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
  /** The identity printed on the documents, for the live preview of a quote. */
  issuer: BillingIssuer;
  terms: QuoteTerms;
  /** The manager's name, "" without one: who evaluates when it is not the instructor. */
  manager: string;
};

/** A document as its client (student, parent) reads it. */
export type ClientBillingDocument = Omit<BillingDocument, "createdBy" | "origin"> & {
  /** One quote "à signer" opened by its reader; absent otherwise. */
  signing?: QuoteSigning;
};

/** Online signature of a quote: the student signs, or the legal guardian of a minor. */
export type QuoteSigning = {
  role: "eleve" | "representant_legal";
  signerName: string;
  /** The reader is the person who signs. */
  canSign: boolean;
  version?: string;
  /** The reader signs this quote, but the link was revoked or has expired. */
  linkClosed?: true;
  /** The reader has signed; these people have not yet. */
  waiting?: string[];
  /** The SMS code already sent to the reader. */
  code: { sentAt: string; sentTo: string } | null;
};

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

/**
 * Why the student cannot book at all right now (checked by the API before showing the slots).
 * Starting evaluation required by the school (rule requireValidatedEvaluation): "evaluation_a_realiser"
 * (not taken yet), "evaluation_a_signer" (taken, the sheet still to sign), "evaluation_en_attente"
 * (signed, waiting for the school's validation).
 */
export type BookingBlockCode =
  | "credit_epuise"
  | "evaluation_a_realiser"
  | "evaluation_a_signer"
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

// ---------------------------------------------------------------------------
// Instructor space, « Bureau » (PC) and « Terrain » (tablet): client feedback of 23 Nov 2026
// (decisions M1–M15). One instructor account, two views; the API checks every call. Rules and
// French labels shared by the API and the screens: src/lib/pedagogy.ts. Never a balance amount:
// the instructor sees a light and a word (StudentBalanceLight).

/** Licence track shown on every card: B (manual gearbox), B78 (B in an automatic car), AAC, CS. */
export type Filiere = "B" | "B78" | "AAC" | "CS";

export type RemcCode = Competence["code"];

/** Level of a REMC sub-competency: 0 Non abordé · 1 En cours · 2 À consolider · 3 Acquis. */
export type RemcLevel = 0 | 1 | 2 | 3;

/** One sub-competency of a student's grid (« Installation au poste de conduite & commandes »). */
export type RemcSkill = {
  /** Stable id ("c1-installation"), the key of REMC_SKILL_UPDATE. */
  id: string;
  label: string;
  level: RemcLevel;
  /** Last change of this sub-competency; null while never rated. */
  updatedAt: string | null;
  /** Full name of who rated it last. */
  updatedBy: string | null;
};

/** A competence of the grid, with its sub-competencies (3 to 5, depending on the gearbox for C1). */
export type RemcCompetenceGrid = {
  code: RemcCode;
  /** Short label, as in the livret (« Maîtriser le véhicule »). */
  label: string;
  /** Title of the tablet grid (« Maîtriser le maniement du véhicule »). */
  title: string;
  /** Derived: points of the sub-competencies over 3 points each, whole %. */
  percent: number;
  /** Derived from `percent` (competenceStatusOf). */
  status: CompetenceStatus;
  skills: RemcSkill[];
};

/** A student's REMC grid (« Séance & livret REMC »). The livret's C1–C4 % are derived from it. */
export type RemcGrid = {
  /** « Progression globale REMC (cumulée) »: points of every sub-competency, whole %. */
  percent: number;
  /** C1 to C4, in order. */
  competences: RemcCompetenceGrid[];
  updatedAt: string | null;
  updatedBy: string | null;
};

/** The grid without the sub-competencies, for cards (« C1 95 % »). */
export type RemcSummary = {
  percent: number;
  competences: Array<Pick<RemcCompetenceGrid, "code" | "label" | "title" | "percent" | "status">>;
};

/** Where a pedagogical record was written. */
export type FieldSource = "tablette" | "bureau";

/** An observation of a lesson (« Observations rapides de séance », « Historique des observations & bilans »). */
export type FieldObservation = {
  id: string;
  studentId: string;
  /** The lesson it was written for; null when written from the Bureau outside a lesson. */
  lessonId: string | null;
  /** When it was written (the tablet's local time for an observation written offline). */
  date: string;
  /** Quick tags (OBSERVATION_TAGS) and free tags. */
  tags: string[];
  text: string;
  source: FieldSource;
  /** Shown in the student's « Suivi pédagogique » (and in the livret's retours). */
  visibleToStudent: boolean;
  /** Instructor's full name. */
  author: string;
};

/** « Enregistrer les observations ». At least one tag or a text; limits: OBSERVATION_LIMITS. */
export type ObservationInput = {
  studentId: string;
  lessonId: string | null;
  tags: string[];
  text: string;
  visibleToStudent: boolean;
};

/** Backgrounds of the pedagogical schemas (labels: SCHEMA_TEMPLATES; drawings: src/features/schemas). */
export type SchemaTemplateId =
  | "giratoire-2-voies"
  | "carrefour-feux"
  | "insertion-voie-rapide"
  | "rangement-bataille-creneau"
  | "priorite-droite"
  | "stop"
  | "cedez-passage"
  | "tourne-gauche"
  | "passage-pieton"
  | "sas-velo"
  | "passage-niveau"
  | "zone-30"
  | "depassement"
  | "sortie-voie-rapide"
  | "corridor-securite"
  | "rangement-epi"
  | "demi-tour";

/** « Trajectoire élève » (info), « Trajectoire conseillée » (success), « Point de vigilance » (danger). */
export type SchemaTool = "eleve" | "conseillee" | "vigilance";

/** A stroke of a schema: points normalized to the drawing, 0..1 on each axis (x of 400, y of 250). */
export type SchemaStroke = { tool: SchemaTool; points: Array<[number, number]> };

/** An annotated schema, stored as data (strokes), never as an image. Visible to the office and the student. */
export type FieldSchema = {
  id: string;
  studentId: string;
  lessonId: string | null;
  templateId: SchemaTemplateId;
  title: string;
  /** Short explanation (« Accélération franche sur la voie d'insertion… »); "" when none. */
  caption: string;
  strokes: SchemaStroke[];
  createdAt: string;
  /** Instructor's full name. */
  author: string;
  source: FieldSource;
};

/** « Enregistrer dans le dossier élève ». Limits: SCHEMA_LIMITS. */
export type SchemaInput = {
  studentId: string;
  lessonId: string | null;
  templateId: SchemaTemplateId;
  title: string;
  caption?: string;
  strokes: SchemaStroke[];
};

/** The 5 criteria of the official permis B grid (MOCK_EXAM_GRID: maxima 3 / 9 / 9 / 6 / 4 = 31). */
export type MockExamCriterionId = "vehicule" | "route" | "partage" | "autonomie" | "courtoisie";

/** A mock exam (« examen blanc ») report, published in the student's file and visible in the student space. */
export type MockExam = {
  id: string;
  studentId: string;
  instructor: Instructor;
  /** When it was taken (written). */
  date: string;
  lessonId: string | null;
  /** Half points allowed. */
  scores: Record<MockExamCriterionId, number>;
  /** « Erreur éliminatoire (E) relevée ». */
  eliminatingError: boolean;
  /** « Compte-rendu pédagogique détaillé ». */
  report: string;
  total: number;
  /** 31. */
  max: number;
  /** total ≥ 20 and no eliminating error. */
  favorable: boolean;
  source: FieldSource;
  /** Stable rank in the student's file, never reused. Absent while the exam waits on the tablet. */
  number?: number;
  /** What each correction replaced, oldest first. */
  corrections?: Array<{ at: string; by: string; previous: Pick<MockExam, "date" | "scores" | "eliminatingError" | "report" | "total" | "favorable"> }>;
};

/** A booked mock exam (a lesson of the planning): to come, or cancelled. Never a result. */
export type MockExamAppointment = { lessonId: string; start: string; cancelled: boolean };

/** « Publier le bilan d'examen blanc dans le dossier élève ». */
export type MockExamInput = {
  studentId: string;
  lessonId: string | null;
  scores: Record<MockExamCriterionId, number>;
  eliminatingError: boolean;
  report: string;
  /** When it was taken, "YYYY-MM-DDTHH:mm" in Paris (Bureau); absent or empty: now. */
  takenAt?: string;
};

/** A student's mock exams, for « Examens blancs & bilans » (newest first). */
export type StudentMockExams = {
  now: string;
  student: { id: string; firstName: string; lastName: string; filiere: Filiere };
  exams: MockExam[];
  appointments: MockExamAppointment[];
};

/** What the instructor may know of a balance: a light and a word, never hours nor euros. */
export type StudentBalanceLight = {
  /** "vert": « Solde OK »; "orange": « Solde bas »; "rouge": « Heures à régler ». */
  color: "vert" | "orange" | "rouge";
  label: string;
};

/**
 * « Heures réalisées / évaluées » (M3): done driving hours (lessons "effectue" of type conduite or
 * examen blanc); evaluated = the starting evaluation's validated hours, else its package hours,
 * else null (« — »).
 */
export type FieldHours = {
  done: number;
  evaluated: number | null;
  evaluatedSource: "validation" | "estimation" | null;
};

/** AFFI status of an AAC / CS student, with a ready-to-display French label (« Presque prête (manque 1 h) »). */
export type StudentAffiStatus = {
  state: "non_concerne" | "en_formation" | "proche" | "prete" | "validee";
  label: string;
};

export type PedagogicalAlertKind = "examen_proche" | "affi_proche" | "affi_a_signer" | "rdv_prealable" | "rdv_pedagogique" | "a_consolider";

/** A pedagogical alert (header KPIs, student cards): « Examen pratique dans 6 jours ». */
export type PedagogicalAlert = {
  kind: PedagogicalAlertKind;
  studentId: string;
  studentName: string;
  /** Ready to display, in French. */
  label: string;
  /** The exam's start for "examen_proche"; null otherwise. */
  date: string | null;
  tone: "warning" | "info";
};

/**
 * An ACTIVE student of the instructor (M2): not archived, and the instructor is the referent or
 * has a lesson with them from 30 days ago to 30 days ahead. Never a balance amount.
 */
export type AssignedStudent = {
  id: string;
  firstName: string;
  lastName: string;
  filiere: Filiere;
  /** "B · Conduite accompagnée · Boîte manuelle". */
  licence: string;
  isMinor: boolean;
  /** Same rule as InstructorStudent: null for a minor without the guardian's phone consent. */
  phone: string | null;
  guardianContact: { name: string; phone: string } | null;
  /** Full NEPH: display it masked. */
  neph: string | null;
  /** The instructor is the student's referent. */
  referent: boolean;
  hours: FieldHours;
  balance: StudentBalanceLight;
  /** « Dossier incomplet »: a required document is missing or refused. */
  fileIncomplete: boolean;
  remc: RemcSummary;
  affi: StudentAffiStatus;
  /** The most important alert of the student (badge of the card), or null. */
  alert: PedagogicalAlert | null;
  nextLesson: { id: string; start: string; end: string } | null;
  lastLesson: { id: string; start: string; end: string } | null;
  schemasCount: number;
};

/** « Mes élèves affectés » detail. Lists are newest first. */
export type AssignedStudentDetail = AssignedStudent & {
  now: string;
  remcGrid: RemcGrid;
  schemas: FieldSchema[];
  observations: FieldObservation[];
  mockExams: MockExam[];
  alerts: PedagogicalAlert[];
  evaluationStatus: EvaluationStatus;
};

/**
 * Status of a lesson in the Bureau week (M5): "a_confirmer" (student's request), "a_preparer"
 * (confirmed, not started, not sent to the tablet), "prete" (« Prête pour la tablette »),
 * "a_cloturer" (started, still to sign), "cloturee" (« Clôturée (signée) »), "annulee",
 * "a_replanifier" (taken out of the planning by an unavailability rule until the office re-plans it:
 * read-only, nothing to prepare nor to close).
 */
export type OfficeLessonStatus = "a_confirmer" | "a_preparer" | "prete" | "a_cloturer" | "cloturee" | "annulee" | "a_replanifier";

/** « Toutes / À préparer / Clôturées ». */
export type OfficeWeekFilter = "toutes" | "a_preparer" | "cloturees";

/** A lesson of the Bureau week. */
export type OfficeLesson = {
  id: string;
  type: LessonType;
  status: LessonStatus;
  officeStatus: OfficeLessonStatus;
  start: string;
  end: string;
  durationHours: number;
  meetingPoint: string;
  vehicle: Vehicle | null;
  /** « Leçon de conduite », « Examen blanc », « Rendez-vous préalable AAC »… */
  kindLabel: string;
  student: { id: string; firstName: string; lastName: string; filiere: Filiere };
  /** Session goal shown on the tablet (the lesson's `objective`); null when none. */
  objective: string | null;
  readyForTabletAt: string | null;
  /** Signed on the tablet or by the émargement; null otherwise. */
  closedAt: string | null;
};

/** « Mon planning & préparation »: Monday to Saturday of one week, filtered. */
export type InstructorOfficeWeek = {
  now: string;
  /** Monday, "YYYY-MM-DD" (Paris). */
  weekStart: string;
  prevWeekStart: string;
  nextWeekStart: string;
  isCurrentWeek: boolean;
  filter: OfficeWeekFilter;
  /** Counts of the whole week per filter (badges of the segmented control). */
  counts: Record<OfficeWeekFilter, number>;
  /** Monday to Saturday, every day even when empty; lessons in time order, filtered. */
  days: Array<{ date: string; lessons: OfficeLesson[] }>;
};

/** The instructor's preparation of a lesson. `notes` are private (never shown to the student nor the office). */
export type LessonPreparation = {
  /** « Objectif pédagogique de la séance (affiché sur la tablette) »; also the lesson's consigne for the student. */
  objective: string;
  /** « Notes de préparation personnelles (itinéraire, points de vigilance) ». */
  notes: string;
  /** Set by « Enregistrer et envoyer vers ma tablette ». */
  readyForTabletAt: string | null;
  updatedAt: string | null;
};

/** Side panel of « Mon planning & préparation ». */
export type LessonPreparationDetail = {
  now: string;
  lesson: OfficeLesson;
  student: AssignedStudent;
  /** The student's latest schema (« Dernier schéma terrain »), or null. */
  lastSchema: FieldSchema | null;
  preparation: LessonPreparation;
  /** False for a cancelled or closed lesson (read-only). */
  editable: boolean;
};

/** Objective ≤ 300 characters, notes ≤ 2 000. `sendToTablet`: the lesson becomes « Prête pour la tablette ». */
export type LessonPreparationInput = { objective: string; notes: string; sendToTablet: boolean };

/** The instructor as the Bureau header and the tablet show them. */
export type InstructorProfile = {
  instructor: Instructor;
  /** Tracks taught (« B / B78 / AAC »). */
  licenceTypes: Filiere[];
  /** Usual vehicle (label and plate). */
  vehicle: Vehicle | null;
  /** « Autorisation d'enseigner E 15 075 0123 4 », printed under the instructor's signature. */
  teachingAuthorization: string | null;
  /** "YYYY-MM-DD"; null when the school did not give it. */
  authorizationValidUntil: string | null;
};

/**
 * What the server knows of the instructor's tablet: the last sync (snapshot or batch), the pending
 * operations the tablet reported then, the conflicts still open at the office.
 */
export type TabletSyncStatus = {
  lastSyncAt: string | null;
  device: string | null;
  /** Operations the tablet said were still queued at `reportedAt` (0 after a full sync). */
  reportedPending: number;
  reportedAt: string | null;
  /** Sync conflicts of this instructor still open at the office. */
  openConflicts: number;
};

/** Header of the Bureau (M4). */
export type InstructorOffice = {
  now: string;
  profile: InstructorProfile;
  tablet: TabletSyncStatus;
  kpis: {
    /** Monday of the current week. */
    weekStart: string;
    /** « Heures réalisées semaine »: lessons "effectue" this week. */
    doneHours: number;
    /** « / N h planifiées »: done + confirmed (or waiting for a payment) lessons of the week. */
    plannedHours: number;
    /** « Élèves affectés actifs ». */
    activeStudents: number;
    /** « Séances à préparer »: confirmed lessons of the week, not started, not sent to the tablet. */
    sessionsToPrepare: number;
    affiSoon: number;
    examSoon: number;
  };
  /** AFFI and exam alerts of the header, soonest exam first. */
  alerts: PedagogicalAlert[];
  /** The instructor's requests to the secretariat still waiting (tab badge). */
  pendingRequests: number;
};

export type SecretariatRequestKind = "creneau_eleve" | "indisponibilite";

/** « En attente » · « Validée par le bureau » · « Refusée ». */
export type SecretariatRequestStatus = "en_attente" | "validee" | "refusee";

/** A request of an instructor to the secretariat (M8). */
export type SecretariatRequest = {
  id: string;
  kind: SecretariatRequestKind;
  status: SecretariatRequestStatus;
  instructor: Instructor;
  /** « Proposer un créneau élève » only. */
  studentId: string | null;
  student: { id: string; firstName: string; lastName: string } | null;
  /** Paris day "YYYY-MM-DD". */
  date: string;
  start: string;
  end: string;
  object: string;
  details: string;
  /** "" until the secretariat writes one. */
  secretaryComment: string;
  createdAt: string;
  decidedAt: string | null;
  /** Full name of the person who decided. */
  decidedBy: string | null;
  /** The lesson created by a validated slot. */
  lessonId: string | null;
  /** The leave created by a validated unavailability. */
  leaveId: string | null;
};

/** « Transmettre une demande au secrétariat ». Times "HH:MM" (Paris), whole or half hours. */
export type SecretariatRequestInput = {
  kind: SecretariatRequestKind;
  /** Required for "creneau_eleve" (an active student of the instructor), ignored otherwise. */
  studentId: string | null;
  date: string;
  startTime: string;
  endTime: string;
  object: string;
  details: string;
};

/** The instructor's requests and the students the form may propose a slot for. */
export type InstructorSecretariat = {
  now: string;
  /** Pending first, then the latest decided. */
  requests: SecretariatRequest[];
  students: Array<{ id: string; firstName: string; lastName: string; filiere: Filiere }>;
};

/** The secretariat's decision; `force` (validating a slot despite a conflict) needs "planning.forcer". */
export type SecretariatDecisionInput = { decision: "validee" | "refusee"; comment: string; force?: boolean };

/** After a decision: the lesson created (slot), or the leave created and the lessons it overlaps (to move). */
export type SecretariatDecisionResult = {
  request: SecretariatRequest;
  lesson: Lesson | null;
  leave: Leave | null;
  lessonsToMove: LeaveConflict[];
};

// --- Field operations and sync (offline-first tablet, M11 / M12) ---------------------------

/** « Signaler une annulation / absence » (FIELD_CANCEL_REASONS). */
export type FieldCancelReason = "absence_retard" | "absence_excusee" | "annulation_plus_48h" | "annulation_moins_48h" | "incident_vehicule_meteo";

/** A signature drawn on the tablet: a PNG data URL (200 Ko max) or its strokes (normalized 0..1). */
export type FieldSignature =
  | { format: "png"; dataUrl: string }
  | { format: "strokes"; strokes: Array<Array<[number, number]>> };

/** Who signs for the student: the student, or the legal guardian of a minor. */
export type FieldSigner = "eleve" | "representant_legal";

export type FieldOperationType =
  | "LESSON_CHECKIN"
  | "REMC_SKILL_UPDATE"
  | "SCHEMA_SAVE"
  | "LESSON_COMPLETE_AND_SIGN"
  | "LESSON_CANCEL_FIELD"
  | "OBSERVATION_SAVE"
  | "MOCK_EXAM_SAVE"
  | "EVALUATION_PRACTICAL_VALIDATE"
  | "SCHEDULE_CONFLICT_WITHDRAW";

type FieldOperationOf<T extends FieldOperationType, P> = {
  /** crypto.randomUUID() on the tablet: the server ignores an id it already processed (idempotence). */
  operationId: string;
  /** The tablet's ISO time of the action. */
  clientTimestamp: string;
  type: T;
  payload: P;
};

/**
 * An operation of the tablet's sync queue. Lesson operations carry the `lessonVersion` of the
 * snapshot they were made on: when the office moved or cancelled the lesson since, the result is
 * a SCHEDULE_UPDATED_BY_OFFICE conflict (resend with the new version to confirm).
 */
export type FieldOperation =
  | FieldOperationOf<"LESSON_CHECKIN", { lessonId: string; lessonVersion: string }>
  | FieldOperationOf<
      "REMC_SKILL_UPDATE",
      {
        studentId: string;
        lessonId: string | null;
        /** `baseline`: the level the tablet showed before the change (a level changed meanwhile is never overwritten). */
        changes: Array<{ skillId: string; level: RemcLevel; baseline: RemcLevel }>;
      }
    >
  | FieldOperationOf<"SCHEMA_SAVE", SchemaInput & { /** Client id of the schema (kept when unused). */ schemaId?: string }>
  | FieldOperationOf<
      "LESSON_COMPLETE_AND_SIGN",
      {
        lessonId: string;
        lessonVersion: string;
        /** 1, 1.5 or 2 (FIELD_DURATIONS). */
        durationHours: number;
        signer: FieldSigner;
        signerName: string;
        studentSignature: FieldSignature;
        instructorSignature: FieldSignature;
        /** Local timestamp of « Valider et horodater la séance ». */
        signedAtLocal: string;
        /** SHA-256 (hex, 64 characters) of the signed payload, computed on the tablet (crypto.subtle). */
        fingerprint: string;
        /** The exact text hashed (closing-seal.ts); absent on a closing queued before it existed. */
        sealed?: string;
      }
    >
  | FieldOperationOf<"LESSON_CANCEL_FIELD", { lessonId: string; lessonVersion: string; reason: FieldCancelReason; comment: string }>
  | FieldOperationOf<"OBSERVATION_SAVE", ObservationInput & { /** Client id of the observation (kept when unused). */ observationId?: string }>
  | FieldOperationOf<"MOCK_EXAM_SAVE", MockExamInput & { /** Client id of the mock exam (kept when unused). */ mockExamId?: string }>
  | FieldOperationOf<
      "EVALUATION_PRACTICAL_VALIDATE",
      EvaluationValidationInput & {
        /** The lesson of the practical part (the instructor's). */
        lessonId: string;
        studentId: string;
        /** When the student signed the sheet the scores were entered on: a sheet reset or validated since gives a CONFLICT_REVIEW. */
        signedAt: string;
      }
    >
  | FieldOperationOf<
      "SCHEDULE_CONFLICT_WITHDRAW",
      {
        lessonId: string;
        /** The operation the instructor removed after a SCHEDULE_UPDATED_BY_OFFICE: the office's record closes. */
        withdrawnOperationId: string;
      }
    >;

export type FieldOperationStatus = "applied" | "duplicate" | "conflict" | "rejected";

/**
 * CONFLICT_REVIEW: the office has the final say (lesson invoiced / locked, closed by the office, or
 * a level changed meanwhile): recorded in gestion « Conflits de synchronisation ».
 * SCHEDULE_UPDATED_BY_OFFICE: the office moved or cancelled the lesson after the tablet's snapshot:
 * the tablet asks the instructor to confirm (resend with the new `lessonVersion`); also listed at
 * the office until then.
 */
export type FieldConflictCode = "CONFLICT_REVIEW" | "SCHEDULE_UPDATED_BY_OFFICE";

/** Result of one operation of a batch, in the order of the batch. */
export type FieldOperationResult = {
  operationId: string;
  /** Null for an operation too malformed to read. */
  type: FieldOperationType | null;
  status: FieldOperationStatus;
  conflictCode?: FieldConflictCode;
  /** The conflict recorded at the office. */
  conflictId?: string;
  /** "duplicate": the status the operation got the first time. */
  originalStatus?: Exclude<FieldOperationStatus, "duplicate">;
  /** French, ready to display (« Séance clôturée et signée : 1,5 h ajoutée aux heures réalisées de Léa. »). */
  message: string;
  lessonId?: string;
  studentId?: string;
};

/**
 * Status of a lesson on the tablet (« À venir », « En cours », « Clôturée », « Annulée »; requests
 * apart; « À replanifier »: taken out of the planning by the office, nothing to do on it).
 */
export type FieldLessonStatus = "a_confirmer" | "a_venir" | "en_cours" | "cloturee" | "annulee" | "a_replanifier";

/** Proof of a closed lesson: « Preuve enregistrée sur la tablette ». */
export type FieldLessonProof = {
  /** Local timestamp of the tablet. */
  signedAtLocal: string;
  /** When the server received it. */
  receivedAt: string;
  durationHours: number;
  signer: FieldSigner;
  signerName: string;
  /** SHA-256 hex; "" for an émargement of the former PWA flow. */
  fingerprint: string;
  source: "tablette" | "emargement";
  /** The exact text behind the fingerprint (closing-seal.ts); absent on the older closings. */
  sealed?: string;
  /** Corrections made by the school since, oldest first. The signed version above never changes. */
  corrections?: ClosingCorrection[];
};

/** A later version of a closed lesson: only the difference of hours counts. No new signature. */
export type ClosingCorrection = {
  version: number;
  at: string;
  by: string;
  reason: string;
  durationHours: number;
  /** Fingerprint of the version it corrects. */
  previous: string;
  fingerprint: string;
};

/** A lesson of the tablet's window (J-1 to J+7). */
export type FieldLesson = InstructorLesson & {
  /** Version of the lesson's schedule (start, end, instructor, status): send it back with lesson operations. */
  version: string;
  fieldStatus: FieldLessonStatus;
  kindLabel: string;
  filiere: Filiere;
  /** « Objectif prioritaire de la séance »: the Bureau preparation, else the last lesson's note. */
  goal: { text: string; source: "preparation" | "derniere_seance" } | null;
  /** The instructor's private preparation notes ("" when none). */
  prepNotes: string;
  /** Who it was first given to, when it is somebody else. */
  plannedInstructor: { id: string; name: string } | null;
  readyForTabletAt: string | null;
  /** LESSON_CHECKIN (« Démarrer »). */
  checkedInAt: string | null;
  proof: FieldLessonProof | null;
  /** Invoiced / locked by the office: closing it from the tablet becomes a CONFLICT_REVIEW. */
  locked: boolean;
};

/** A student of the tablet's window, with what the lesson sheet needs (never a balance amount). */
export type FieldStudent = {
  id: string;
  /** File number (the registration); null from the page of a lesson outside the tablet's copy. */
  fileReference: string | null;
  firstName: string;
  lastName: string;
  filiere: Filiere;
  licence: string;
  isMinor: boolean;
  phone: string | null;
  guardianContact: { name: string; phone: string } | null;
  neph: string | null;
  hours: FieldHours;
  balance: StudentBalanceLight;
  /** « Dossier incomplet »: a required document is missing or refused (a word on the card, never which one). */
  fileIncomplete: boolean;
  remc: RemcGrid;
  /** Newest first. */
  schemas: FieldSchema[];
  /** The 10 latest, newest first. */
  observations: FieldObservation[];
  /** The 3 latest, newest first. */
  mockExams: MockExam[];
  evaluationStatus: EvaluationStatus;
  affi: StudentAffiStatus;
  /** Who may sign the lesson: the student, and the legal guardian of a minor. */
  signers: FieldSigner[];
  legalGuardianName: string | null;
};

/** « Synchronisation matinale »: the instructor's window, stored by the tablet (IndexedDB). */
export type FieldSnapshot = {
  now: string;
  /** Changes with any lesson of the window or any student data of it. */
  version: string;
  /** J-1 and J+7, "YYYY-MM-DD" (Paris). */
  from: string;
  to: string;
  profile: InstructorProfile;
  /** Every lesson of the window (requests and cancelled ones included), in time order. */
  lessons: FieldLesson[];
  /** The students of these lessons. */
  students: FieldStudent[];
  sync: TabletSyncStatus;
};

/** Reported by the tablet with a sync: what is still queued after this batch, and a device name. */
export type FieldSyncClientState = {
  pendingCount?: number;
  device?: string;
  /** Random id of the device (a UUID kept in its local database, never a hardware id): one sync status per device. */
  deviceId?: string;
};

/** Answer to a batch: per-operation results and the consolidated state of what they touched. */
export type FieldSyncResult = {
  now: string;
  results: FieldOperationResult[];
  /** Touched lessons, as the snapshot would show them now. */
  lessons: FieldLesson[];
  /** Touched students, as the snapshot would show them now. */
  students: FieldStudent[];
  /** Version of the whole window now (compare with the stored snapshot's). */
  version: string;
  sync: TabletSyncStatus;
};

export type SyncConflictDecision = "garder_bureau" | "accepter_tablette";

/**
 * A cancellation or an absence reported from an instructor's tablet (LESSON_CANCEL_FIELD), for
 * gestion « Annulations terrain »: the secretariat frees or reschedules the slot, then marks it handled.
 */
export type FieldCancellationNotice = {
  lessonId: string;
  lesson: { start: string; end: string; type: LessonType; durationHours: number; freeCancellationUntil: string };
  student: { id: string; firstName: string; lastName: string };
  instructor: Instructor;
  reason: FieldCancelReason;
  /** The instructor's comment ("" when none). */
  comment: string;
  reportedBy: string;
  reportedAt: string;
  /** Hours charged to the student's balance by the school's rule (0: nothing charged). */
  chargedHours: number;
  noShow: boolean;
  /** « Marquer comme traitée »: who and when; null while to handle. */
  handled: { at: string; by: string } | null;
};

/** A conflict of the tablet's sync, for gestion « Conflits de synchronisation ». */
export type SyncConflict = {
  id: string;
  code: FieldConflictCode;
  status: "ouvert" | "resolu";
  createdAt: string;
  instructor: Instructor;
  student: { id: string; firstName: string; lastName: string } | null;
  lesson: { id: string; start: string; end: string; type: LessonType; status: LessonStatus } | null;
  operation: { operationId: string; type: FieldOperationType; clientTimestamp: string };
  /** What the tablet sent, in French (« Clôture signée par l'élève, 1,5 h, le 24/11 à 11:32 »). */
  tabletSummary: string;
  /** Why it was not applied (« La leçon est déjà facturée »). */
  reason: string;
  /**
   * The planning right that arbitrates it (P2, either decision): a tablet's closing or absence
   * "planning.presence", a cancellation "planning.annuler", anything else (REMC levels, schemas,
   * observations…) "planning.gerer".
   */
  decisionRight: Permission;
  /**
   * "repris_par_moniteur": the instructor resent it with the new version; "retire_par_moniteur": the
   * instructor removed it from the tablet (SCHEDULE_UPDATED_BY_OFFICE is the instructor's decision).
   */
  resolution: { decision: SyncConflictDecision | "repris_par_moniteur" | "retire_par_moniteur"; at: string; by: string } | null;
};

/** « Planifier la prochaine leçon » / « + RDV »: the instructor's free slots for one student (online only). */
export type NextLessonSlots = {
  now: string;
  student: { id: string; firstName: string; lastName: string };
  durationHours: number;
  /** Paris days, both included (15 days from today). */
  from: string;
  to: string;
  /** Soonest first. */
  slots: Array<{ start: string; end: string; vehicle: Vehicle | null }>;
  truncated: boolean;
};

/**
 * A lesson the instructor books for one of their active students (start: ISO, duration 1, 1.5 or 2).
 * `meetingPoint`: « Lieu de rendez-vous » chosen on the tablet (120 characters at most); the usual
 * meeting point when omitted or empty.
 */
export type InstructorBookingInput = { studentId: string; start: string; durationHours: number; meetingPoint?: string };

/** Student space « Suivi pédagogique » (M14): schemas, observations marked visible, mock exams. Newest first. */
export type StudentFieldFollowUp = {
  now: string;
  schemas: FieldSchema[];
  observations: FieldObservation[];
  mockExams: MockExam[];
};

/** Staff student file « Suivi terrain » (M14). Lists newest first; observations include the private ones. */
export type StaffFieldRecord = {
  now: string;
  student: { id: string; firstName: string; lastName: string; filiere: Filiere };
  remc: RemcGrid;
  hours: FieldHours;
  schemas: FieldSchema[];
  observations: FieldObservation[];
  mockExams: MockExam[];
  mockExamAppointments: MockExamAppointment[];
  /** Lessons closed with a proof (tablet or émargement). */
  proofs: Array<FieldLessonProof & { lessonId: string; start: string; instructor: string; /** Today's duration, corrections included. */ currentHours: number }>;
  /** Done driving lessons without any kept signature. */
  unproven: number;
  /** Open sync conflicts about this student. */
  openConflicts: number;
};

// ---------------------------------------------------------------------------
// Training contract (« contrat d'enseignement de la conduite », art. R. 213-2 du Code de la route,
// arrêté du 29 mai 2020), client feedback of 25–26 Nov 2026 (decisions C1–C16 of
// refs/contrat-2026-11-30/brief.md). Mock: src/lib/mock/contracts.ts; API: src/lib/api/contrats.ts
// (staff), eleve.ts and parent.ts (remote signature). Pure helpers: src/lib/contract-rules.ts,
// document view-model: src/lib/contract-document.ts.
//
// Amounts are integer cents (src/lib/billing-amounts.ts), days "YYYY-MM-DD" (Paris), instants ISO.
// While "brouillon" the student, the legal guardian, the school's mentions and the evaluation are
// read live from their sources; « Passer à la signature » freezes them (contenu figé).

/**
 * - "brouillon": being prepared (wizard of 6 steps), editable;
 * - "a_signer": content frozen, signatures being collected (some may be there already);
 * - "signe_verrouille": every required signature given, sealed (SHA-256), read-only: changes go
 *   through an avenant;
 * - "annule": a draft (or a contract to sign) abandoned.
 */
export type ContractStatus = "brouillon" | "a_signer" | "signe_verrouille" | "annule";

/** The 6 steps of the wizard, in order: 1 Élève · 2 Évaluation · 3 Formule & prix · 4 Paiement · 5 Contrôle · 6 Signatures. */
export type ContractStepId = "eleve" | "evaluation" | "formule" | "paiement" | "controle" | "validation" | "signatures";

/** The 7 rubriques of the completeness panel, in order (« representant_legal » only for a minor). */
export type ContractRubricId = "eleve" | "representant_legal" | "evaluation" | "formule" | "echeancier" | "auto_ecole" | "controle";

export type ContractRubric = {
  id: ContractRubricId;
  /** « Élève », « Représentant légal », « Évaluation préalable », « Formule et tarifs », « Échéancier », « Auto-école », « Conclusion et rétractation ». */
  label: string;
  /** Step of the wizard where it is completed (« Compléter »). */
  step: ContractStepId;
  /** False for « Représentant légal » of an adult: left out of the percentage. */
  applicable: boolean;
  complete: boolean;
  /** What is missing, in French, ready to list (« Lieu de naissance », « Qualité du représentant »…). */
  missing: string[];
};

/** Computed by the API. Signature is refused until `percent` is 100. */
export type ContractCompleteness = {
  /** Whole %, complete applicable rubrics ÷ applicable rubrics. */
  percent: number;
  complete: boolean;
  rubrics: ContractRubric[];
};

/** A step of the wizard is ticked only when every rubric it completes is complete. */
export type ContractStepState = { id: ContractStepId; label: string; complete: boolean };

/** The candidate, as printed (Article 1.2). Live from the file while "brouillon", frozen afterwards. */
export type ContractStudentSnapshot = {
  id: string;
  /** « Référence du dossier » (read-only): enrolment year and rank in the school, « 2026-0017 ». */
  fileReference: string;
  /** From the gender: « M. », « Mme »; null for « Autre ». */
  civility: "M." | "Mme" | null;
  firstName: string;
  lastName: string;
  /** "YYYY-MM-DD". */
  birthDate: string;
  birthPlace: string | null;
  /** Full years at the contract date (computed by the API). */
  age: number;
  isMinor: boolean;
  gender: StudentProfile["gender"];
  address: PostalAddress;
  email: string;
  phone: string;
  neph: string | null;
  nephStatus: NephStatus;
};

export type ContractGuardianSnapshot = {
  name: string;
  quality: GuardianQuality | null;
  phone: string;
  email: string;
  /** Resolved: the student's address when `sameAddressAsStudent`. Null while missing. */
  address: PostalAddress | null;
  sameAddressAsStudent: boolean;
  /** A parent account of the school follows the child: the guardian can sign from the parent space. */
  hasParentAccount: boolean;
};

/** Track and schedule of the training (step 2). Category B only. */
export type ContractTraining = {
  category: "B";
  /** Filière, from the student's file (« Modifier la formation »). */
  profile: TrainingProfile;
  gearbox: TrainingGearbox;
  /** « Date de début prévue », "YYYY-MM-DD"; null while not given. */
  startDate: string | null;
  /** « Durée du contrat (mois) », 12 by default (Réglages). */
  durationMonths: number;
  /** Last day of validity: start + duration − 1 day; null without a start date. */
  endDate: string | null;
  /** « Volume minimal réglementaire »: 20 h (manual) or 13 h (automatic). */
  legalMinimumHours: number;
  /** 15 h on roads open to traffic (manual), null for an automatic gearbox. */
  legalMinimumOpenRoadHours: number | null;
};

/**
 * Where the evaluated hours come from: the school's validation after the practical part
 * ("validation"), the signed sheet not validated yet ("estimation", to confirm), or the result of
 * a paper sheet typed at the office ("bureau", only when the student has no signed sheet).
 */
export type ContractEvaluationSource = "validation" | "estimation" | "bureau";

/** « Évaluation préalable » (Article 2). The evaluated hours are kept apart from the hours of the package. */
export type ContractEvaluation = {
  source: ContractEvaluationSource;
  /** « Bilan pratique (tablette ou bureau) », « Fiche signée — estimation, à confirmer au bilan pratique », « Fiche papier saisie au bureau ». */
  sourceLabel: string;
  hours: number;
  /** "YYYY-MM-DD": validation day, signature day of the sheet, or the day typed. */
  date: string;
  /** Score of the school's grid « x / 28 »; null for an estimation (or a paper sheet without score). */
  practicalScore: { points: number; max: number } | null;
  /** "estimation": « estimation, à confirmer au bilan pratique ». */
  estimated: boolean;
};

/**
 * Step 2. `mode` "auto" follows the student's starting evaluation (validated, else signed); "bureau"
 * records a paper result (date, hours, optional score /50): refused once the student signed a sheet.
 */
export type ContractEvaluationInput = {
  evaluation:
    | { mode: "auto" }
    | { mode: "bureau"; date: string; hours: number; practicalPoints: number | null };
  /** "YYYY-MM-DD". */
  startDate: string;
  /** 1 to 36 months. */
  durationMonths: number;
};

/** A line of the contract (Article 3), as typed: copied from a formula, then editable. */
export type ContractLineInput = {
  label: string;
  /** Up to 2 decimals. */
  quantity: number;
  unit: LineUnit;
  /** Cents, excluding VAT. */
  unitPriceHt: number;
  /** Basis points (2000 = 20 %). */
  vatRate: number;
  /** « Conduite »: counted in the driving hours of the contract (unit "heure"). */
  driving: boolean;
};

export type ContractDiscountKind = "dossier" | "parrainage";

export type ContractLine = ContractLineInput & {
  /** « Article 3.1 », « Article 3.2 »… */
  code: string;
  totalHt: number;
  vat: number;
  totalTtc: number;
};

/** The formula retained (a frozen copy: changing the catalogue never changes a contract). */
export type ContractFormula = {
  /** Catalogue formula it was copied from; null: « Formule personnalisée ». */
  formulaId: string | null;
  name: string;
  code: string | null;
  lines: ContractLine[];
  totals: BillingTotals;
  /** Sum of the quantities of the lines marked « Conduite ». */
  drivingHours: number;
};

/** « Tarifs unitaires hors forfait » (Réglages, then per contract). */
export type UnitPriceKind = "heure_conduite" | "heure_evaluation" | "accompagnement_examen";

export type ContractUnitPrice = {
  kind: UnitPriceKind;
  /** « Heure de conduite supplémentaire (1 h) », « Heure d'évaluation hors forfait », « Accompagnement à l'examen (présentation supplémentaire) ». */
  label: string;
  /** Cents, VAT included (as typed). */
  priceTtc: number;
  /** Cents, computed: TTC ÷ (1 + rate), rounded to the cent. */
  priceHt: number;
  vatRate: number;
};

/** « Annulation et absence » (Article 5.1), prefilled from the booking rules. */
export type ContractCancellationRule = {
  /** « Délai de prévenance (h) »: BookingRules.freeCancellationHours. */
  noticeHours: number;
  /** « Conditions de facturation » (annulation et absence), as printed. */
  text: string;
};

/**
 * « La formule couvre 20 h, l'évaluation en prévoit 30 h »: driving hours of the contract below the
 * evaluated hours. Two ways out: add a complement line (resolveContractHoursGap "complement"), or
 * keep the formula with an acknowledgement (who, when), recalled at step 4.
 */
export type ContractHoursGap = {
  evaluatedHours: number;
  drivingHours: number;
  missingHours: number;
  message: string;
  /** The complement line « Ajouter un complément de N h » would add (extra driving hour price). */
  complement: { hours: number; unitPriceHt: number; vatRate: number; totalTtc: number };
  acknowledgement: { by: string; at: string } | null;
  /** True once acknowledged (the gap no longer blocks the completeness). */
  resolved: boolean;
};

/** « Fractionnement »: comptant (1×), 2×, 3×, 4×. */
export type ContractSplit = 1 | 2 | 3 | 4;

/** « Moyen de paiement ». "carte": bank card through Stripe Connect (mock). */
export type ContractPaymentMethod = "carte" | "virement" | "cheque" | "especes";

/**
 * « Règle de suivi »: "lien_relances" (payment link + reminders, default, decision of 10 Nov) or
 * "prelevement_auto" (automatic debit of the saved card, Stripe Connect; card only): the first
 * instalment is then collected at the signature (mock). "manuel": the school collects at the agency,
 * nothing is sent nor debited by itself.
 */
export type ContractFollowUp = "lien_relances" | "prelevement_auto" | "manuel";

/**
 * An instalment of the schedule. While the contract is not signed `status` is null (« Prévue »);
 * once signed it is the state of the student's instalment at the date of reading (never part of
 * the seal).
 */
export type ContractInstalment = {
  /** 1-based. */
  index: number;
  /** "YYYY-MM-DD". */
  dueDate: string;
  /** Days after the signature (0, 30, 60, 90) when the dates follow the signature; null for a date typed by hand. */
  offsetDays: number | null;
  /** Cents TTC. */
  amount: number;
  /** Hours financed by this instalment: hours of the contract × amount ÷ total (2 decimals, rest on the last). */
  hours: number;
  /** "remplacee": unpaid when an avenant « Modification de l'échéancier » replaced it. */
  status: "payee" | "programmee" | "en_retard" | "remplacee" | null;
  paidAt: string | null;
  paidMethod: PaymentMethod | null;
  invoiceNumber: string | null;
};

export type ContractPayment = {
  split: ContractSplit | null;
  method: ContractPaymentMethod | null;
  followUp: ContractFollowUp | null;
  /** Dates typed by hand (« dates modifiables »): kept as they are at the signature. */
  customDates: boolean;
  instalments: ContractInstalment[];
};

/**
 * Step 3. `instalments` omitted (« Recalculer »): computed by the API, first at the signature
 * (today until then), then J+30, J+60, J+90, amounts in cents with the rest on the last one.
 * Given: they must add up to the total TTC, in date order.
 */
export type ContractPaymentInput = {
  split: ContractSplit;
  method: ContractPaymentMethod;
  followUp: ContractFollowUp;
  instalments?: Array<{ dueDate: string; amount: number }>;
};

/** « Mode de conclusion »: the 14-day withdrawal (art. L. 221-18) applies to "distance" and "hors_etablissement" only. */
export type ContractConclusionMode = "locaux" | "distance" | "hors_etablissement";

/** What the practical evaluation was done on: not to be confused with where its result comes from (`source`). */
export type EvaluationSupport = "voiture" | "simulateur" | "ordinateur" | "tablette";

/** Step 4, « Informations du contrat »: printed when filled in, never required. */
export type ContractCompliance = {
  /** « Lieu de conclusion »: a city. It says nothing about the mode of conclusion. */
  place: string;
  support: EvaluationSupport | null;
  evaluator: string;
  /** « Autorisation d'enseigner »: number and date ("YYYY-MM-DD"). */
  evaluatorLicence: string;
  evaluatorLicenceDate: string | null;
  theory: string;
  practice: string;
  /** Who registers the candidate for the exams. */
  examRegistration: string;
  /** The school's internal rules are handed over with the contract. */
  rulesAnnexed: boolean;
};

/** The accepted quote the contract was prepared from (cents TTC). `differs`: its lines are no longer those signed. */
export type ContractQuote = { remoteSale: boolean; number: string; signedAt: string | null; sha256: string | null; baseTtc: number; supplementTtc: number; totalTtc: number; differs: boolean };

/** The school as printed on the contract: identity + compliance (Réglages). Frozen at « Passer à la signature ». */
export type ContractSchoolSnapshot = {
  legalName: string;
  /** Nom commercial (the school's public name). */
  tradeName: string;
  legalForm: string;
  shareCapital: number | null;
  registration: string;
  siret: string;
  vatNumber: string | null;
  approvalNumber: string;
  /** "YYYY-MM-DD" or null. */
  approvalValidUntil: string | null;
  representative: { name: string; role: string };
  address: PostalAddress;
  phone: string;
  email: string;
  insurance: { company: string; policyNumber: string };
  financialGuarantee: { organisation: string; contractNumber: string };
  mediator: { name: string; address: string; website: string };
  logoUrl: string | null;
};

export type ContractMentionKey =
  | "nom_commercial"
  | "raison_sociale"
  | "representant"
  | "adresse"
  | "telephone"
  | "email"
  | "siret_rcs"
  | "agrement"
  | "assurance_rc"
  | "garantie_financiere"
  | "mediateur";

/** One line of the « Mentions de l'auto-école » checklist (step 4). */
export type ContractMention = {
  key: ContractMentionKey;
  label: string;
  /** As printed; null while missing. */
  value: string | null;
  required: boolean;
  ok: boolean;
  /** Where to complete it: « /gestion/reglages#identite » or « /gestion/reglages#conformite ». */
  settingsHref: string;
};

/** Who signs: the school, the student, and the legal guardian of a minor (2 or 3 signers). */
export type ContractSignerRole = "etablissement" | "eleve" | "representant_legal";

/** "face_a_face": on the school's device; "distance": from the student / parent space with the SMS code. */
export type ContractSignatureChannel = "face_a_face" | "distance";

export type ContractSignature = {
  /** Server time. */
  signedAt: string;
  channel: ContractSignatureChannel;
  /** Always « Lu et approuvé » (the acknowledgement was ticked). */
  mention: string;
  /** The acknowledgement as worded when signing. */
  acknowledgement: string;
  drawing: FieldSignature;
  /** Who held the pen (the signer), or the staff member who collected it face to face. */
  collectedBy: string;
  device: string;
  /** Mock IP (documentation range 203.0.113.0/24): the real API records the request's IP. */
  ip: string;
};

export type ContractSigner = {
  role: ContractSignerRole;
  /** « Cachet et signature de l'établissement », « Signature de l'élève », « Signature du représentant légal ». */
  heading: string;
  /** Representative of the school, the student (« Mme Théa Marchand »), the guardian. */
  name: string;
  /** « Gérante et directrice pédagogique », « Élève », « Père, représentant légal ». */
  title: string;
  signature: ContractSignature | null;
  /** Remote signature requested (student / parent space, SMS code): when, to whom (masked) and until when the link signs. */
  remoteRequest: { sentAt: string; sentTo: string; expiresAt: string; expired: boolean } | null;
};

/** « Certification numérique et scellement d'intégrité ». */
export type ContractSeal = {
  /** SHA-256 (hex) of the canonical JSON of the content and the signatures (contractSealText()). */
  sha256: string;
  sealedAt: string;
  device: string;
  ip: string;
  /** Recomputed by the API at each read: the stored content still matches the fingerprint. */
  verified: boolean;
};

/** « Proposer un avenant »: extra hours (N h × extra hour price), a new schedule of what is left to pay, or free lines. */
export type ContractAmendmentKind = "ajout_heures" | "echeancier" | "lignes_libres";

/** Reference « CTR-2026-0003-A1 »; same signers and same seal as the contract; applied at its last signature. */
export type ContractAmendment = {
  id: string;
  reference: string;
  kind: ContractAmendmentKind;
  status: ContractStatus;
  /** « Ajout de 5 h de conduite », typed by the school (shown in the document). */
  reason: string;
  createdAt: string;
  createdBy: string;
  submittedAt: string | null;
  /** Empty for "echeancier". */
  lines: ContractLine[];
  totals: BillingTotals;
  /** Hours added to the package (driving lines). */
  drivingHours: number;
  /**
   * "ajout_heures" / "lignes_libres": the schedule of the avenant's total. "echeancier": the new
   * schedule of what is left to pay on the contract (replaces its unpaid instalments).
   */
  payment: ContractPayment;
  signers: ContractSigner[];
  seal: ContractSeal | null;
  cancellation: { at: string; by: string; reason: string } | null;
  completeness: { percent: number; complete: boolean; missing: string[] };
};

/** « Proposer un avenant » / its draft. `hours`: "ajout_heures"; `lines`: "lignes_libres"; `payment.instalments` for "echeancier" (must add up to what is left to pay). */
export type ContractAmendmentInput = {
  kind: ContractAmendmentKind;
  reason: string;
  hours?: number;
  lines?: ContractLineInput[];
  payment?: ContractPaymentInput;
};

/** One entry of the contract's own journal (also written to the audit log, category « contrats »). */
export type ContractEvent = { at: string; actor: string; summary: string };

/** The training contract, as every space reads it (the student / parent get ClientContract). */
export type TrainingContract = {
  id: string;
  /** « CTR-2026-0003 »: continuous per school, given when the draft is created. */
  reference: string;
  status: ContractStatus;
  createdAt: string;
  createdBy: string;
  updatedAt: string;
  /** « Passer à la signature ». */
  submittedAt: string | null;
  /** Date of the contract: today while "brouillon", the submission day once frozen ("YYYY-MM-DD"). Ages are computed at it. */
  contractDate: string;
  cancellation: { at: string; by: string; reason: string } | null;
  school: ContractSchoolSnapshot;
  student: ContractStudentSnapshot;
  /** Null for an adult (and for a minor whose file has no guardian yet: see completeness). */
  guardian: ContractGuardianSnapshot | null;
  training: ContractTraining;
  /** Null while there is no evaluation to attach and nothing typed at the office. */
  evaluation: ContractEvaluation | null;
  /** The validated sheet printed as an annex, frozen with the contract; null for a paper sheet or before the validation. */
  evaluationSheet: EvaluationBilan | null;
  /** The evaluation is attached automatically ("auto") or typed at the office ("bureau"). */
  evaluationMode: "auto" | "bureau";
  /** Its last line is the discount, when there is one. */
  formula: ContractFormula | null;
  /** « Privilège gérant »: who granted it, and when. */
  discount: { kind: ContractDiscountKind; by: string; at: string } | null;
  unitPrices: ContractUnitPrice[];
  cancellationRule: ContractCancellationRule;
  hoursGap: ContractHoursGap | null;
  payment: ContractPayment;
  conclusionMode: ContractConclusionMode | null;
  /** Number of the last choice of the mode: a save that comes late never replaces a newer one. */
  conclusionRev: number;
  compliance: ContractCompliance | null;
  quote: ContractQuote | null;
  /** The 14-day withdrawal clause applies (conclusion « à distance » or « hors établissement »). */
  withdrawalApplicable: boolean;
  specialConditions: string;
  /** Required signers, in order: school, student, legal guardian (minor at the contract date). */
  signers: ContractSigner[];
  seal: ContractSeal | null;
  amendments: ContractAmendment[];
  /** Signed contract: what an avenant can reschedule (cents); `depositInvoiced`: less the « facture d'acompte » still to pay. */
  reschedulable: { amount: number; hours: number; count: number; depositInvoiced: boolean } | null;
  completeness: ContractCompleteness;
  steps: ContractStepState[];
};

/** A catalogue formula offered at step 2: compatible ones can be retained, the others show why not. */
export type ContractFormulaChoice = {
  formula: CatalogueFormula;
  compatible: boolean;
  /** « Formule AAC : l'élève suit la formation B traditionnelle. » Null when compatible. */
  reason: string | null;
  /** Driving hours below the evaluated hours (the alert shows once retained). */
  belowEvaluation: boolean;
  /** The cheapest compatible formula. */
  cheapest: boolean;
};

/** Everything the staff wizard needs (getContract). */
export type ContractDetail = {
  now: string;
  contract: TrainingContract;
  /** Fingerprint of the contract as shown, live file and settings included: what « J'ai relu » vouches for. */
  version: string;
  /** Why the contract cannot be signed through a link (somebody has no space); null: it can. */
  remoteRefusal: string | null;
  /** The student's live file (step 1 form, « Modifier la formation »). */
  profile: StudentProfile;
  /** Status of the student's starting evaluation (step 2 message). */
  evaluationStatus: EvaluationStatus;
  /** An office entry is allowed: the student has no signed sheet. */
  evaluationManualAllowed: boolean;
  formulaChoices: ContractFormulaChoice[];
  /** Step 4 checklist. */
  mentions: ContractMention[];
  /** Extra driving hour of the school (default of the complement), cents TTC. */
  defaults: { unitPrices: ContractUnitPrice[]; cancellationRule: ContractCancellationRule; durationMonths: number };
  /** Journal of this contract, latest first. */
  history: ContractEvent[];
  /** The caller's rights on it, combined with the status and the subscription. */
  can: {
    edit: boolean;
    submit: boolean;
    revert: boolean;
    cancel: boolean;
    /** Sign for the school (contrats.signer). */
    signSchool: boolean;
    /** Collect the student's / guardian's signature on this device, send the remote requests. */
    collectSignatures: boolean;
    proposeAmendment: boolean;
  };
};

export type ContractListQuery = {
  /** Student name or reference. */
  q: string;
  status: ContractStatus | "tous";
  /** On the contract's date (sealed: the seal; otherwise its creation). */
  period: "tout" | "mois" | "annee";
  /** Paris day inside the period ("YYYY-MM-DD"). */
  date: string;
  /** Pagination index. Zero is reserved for full exports. */
  page?: number;
};

export type ContractListRow = {
  id: string;
  reference: string;
  status: ContractStatus;
  studentId: string;
  studentName: string;
  isMinor: boolean;
  formulaName: string | null;
  /** Cents TTC (avenants signed included); null without a formula. */
  totalTtc: number | null;
  createdAt: string;
  sealedAt: string | null;
  updatedAt: string;
  completeness: number;
  /** Signatures given / required (to sign). */
  signatures: { given: number; required: number };
  amendments: Array<{ reference: string; status: ContractStatus }>;
};

export type ContractList = {
  now: string;
  query: ContractListQuery;
  rows: ContractListRow[];
  /** Over every contract of the school (not the filters). */
  counts: Record<ContractStatus, number>;
  totalCount?: number;
};

/** The contract chip of a student (list, file). */
export type StudentContractSummary = {
  /** "a_creer": no contract (or only cancelled ones). */
  state: "a_creer" | "brouillon" | "a_signer" | "signe_verrouille";
  contractId: string | null;
  reference: string | null;
  /** Completeness of a draft (%), else null. */
  completeness: number | null;
  /** When it was sent for signature. */
  submittedAt: string | null;
  /** An avenant being prepared or signed. */
  pendingAmendment: { id: string; reference: string; status: ContractStatus; submittedAt: string | null } | null;
};

/** What a face-to-face signature sends (school's device). */
export type ContractSignatureInput = {
  role: ContractSignerRole;
  signature: FieldSignature;
  /** « Lu et approuvé — je confirme avoir lu le contrat et en accepter les conditions. » */
  acknowledged: boolean;
  /** Label of the device (« Tablette accueil », « Navigateur · Paris République »); 80 characters at most. */
  device?: string;
};

/** Remote signature from the student / parent space: the drawing, the acknowledgement and the SMS code (mock: 123456). */
export type ContractRemoteSignatureInput = {
  signature: FieldSignature;
  acknowledged: boolean;
  code: string;
  device?: string;
  /** Contract or avenant: its `submittedAt` as read. Refused once the content was reopened since ("version"). */
  version?: string;
};

/** « Valider le contrat & lancer la signature ». */
export type ContractSubmitInput = {
  /** « J'ai relu le contrat et ses annexes ». */
  reread: boolean;
  /** `ContractDetail.version` of the screen that was reread. */
  version: string;
  /** "distance": the links of the student and of the guardian are created at once. */
  channel: ContractSignatureChannel;
};

/** The contract as the student or their parent reads it: never a draft. */
export type ClientContract = Omit<TrainingContract, "completeness" | "steps" | "createdBy" | "evaluationMode"> & {
  /** The signature the reader may give (the student: "eleve"; the parent: "representant_legal"), when requested. */
  mySignature: {
    role: Extract<ContractSignerRole, "eleve" | "representant_legal">;
    /** Requested, not given yet, and the link is still valid. */
    canSign: boolean;
    /** Requested and not given, but the link has expired: the school sends a new one. */
    expired: boolean;
    /** Until when the link signs. */
    expiresAt: string | null;
    /** The SMS code was sent (mock): when and to which masked number. */
    code: { sentAt: string; sentTo: string } | null;
    /** An avenant waiting for this signature (its id), else null: the contract itself. */
    amendmentId: string | null;
  } | null;
};

/**
 * Réglages « Conformité » (C8 / C12): what the contract needs besides the identity. These are
 * contract-completeness checks: they never change SchoolIdentity.complete (quotes and invoices).
 */
export type SchoolCompliance = {
  /** « Responsable » printed as the school's signer. */
  representativeName: string;
  /** « Gérante et directrice pédagogique ». */
  representativeRole: string;
  /** Validity of the prefectoral approval (SchoolIdentity.approvalNumber), "YYYY-MM-DD" or null. */
  approvalValidUntil: string | null;
  insuranceCompany: string;
  insurancePolicyNumber: string;
  guaranteeOrganisation: string;
  guaranteeContractNumber: string;
  mediatorName: string;
  mediatorAddress: string;
  /** "https://…". */
  mediatorWebsite: string;
  /** Required items still empty, in French (« Numéro de police d'assurance »); empty when complete. */
  missing: string[];
  updatedAt: string | null;
  updatedBy: string | null;
};

export type SchoolComplianceInput = Omit<SchoolCompliance, "missing" | "updatedAt" | "updatedBy">;

/** Réglages « Tarifs hors forfait et contrat » (C6 / C12): defaults copied into each new contract. */
export type ContractDefaults = {
  unitPrices: ContractUnitPrice[];
  /** 12 by default. */
  durationMonths: number;
  updatedAt: string | null;
  updatedBy: string | null;
};

export type ContractDefaultsInput = {
  /** Cents TTC per kind. */
  unitPrices: Array<{ kind: UnitPriceKind; priceTtc: number }>;
  durationMonths: number;
};

// ---------------------------------------------------------------------------
// Staff dashboard (« Tableau de bord gérant & secrétaire », client feedback of 6 Dec 2026, D15–D22)
//
// One read per block (src/lib/api/tableau-de-bord.ts), each re-checking its right: a read returns
// null when the person may not see the block (the page hides it), and a nullable part of a payload
// is null when its own right is missing. Every amount is in euros (TTC), every date an ISO string,
// `now` is the server time. Nothing is recomputed in the UI.

/** A practical exam result (« Résultat de l'examen »), one per exam attempt of a student (D16). */
export type ExamResult = {
  id: string;
  studentId: string;
  /** The « Examen » RDV it was recorded on; null for a result recorded without one (older exams of the seed). */
  lessonId: string | null;
  kind: "pratique";
  /** When the exam took place (start of the RDV). */
  date: string;
  result: ExamResultValue;
  /** 1 = premier passage. */
  attempt: number;
  recordedAt: string;
  /** Full name of the staff member who recorded (or last corrected) it. */
  recordedBy: string;
};

export type ExamResultValue = "admis" | "ajourne";

/** Header: « Bonjour, {firstName} » · « L'essentiel de votre journée à {schoolName} ». */
export type DashboardHeader = { now: string; firstName: string; schoolName: string };

/** The six indicators; a part is null when the person lacks its right (D20). */
export type DashboardKpis = {
  now: string;
  /** « Chiffre d'affaires du mois » (finances.voir): invoices issued this Paris month minus the month's credit notes; `invoices`: invoices issued (credit notes not counted). */
  revenueMonth: { amount: number; invoices: number } | null;
  /** « Réussite au premier passage » (eleves.voir): whole % of « admis » among the month's first attempts with a result; `rate` null when none. */
  firstAttempt: { rate: number | null; passed: number; total: number } | null;
  /** « Remplissage du planning » (planning.voir): this Monday–Sunday, the planning board's occupancy (occupancyOf). */
  planningFill: { percent: number | null; freeHours: number; availableHours: number; bookedHours: number } | null;
  /** « Encaissements en attente » (finances.voir): everything left to collect; `files`: student files or clients concerned. */
  pendingCollections: { amount: number; files: number } | null;
  /** « Élèves actifs » (eleves.voir): files not archived; `newThisMonth`: enrolled this Paris month. */
  activeStudents: { count: number; newThisMonth: number } | null;
  /** « Impayés » (impayes.voir): what is left on overdue instalments and invoices; `invoices`: overdue items. */
  overdue: { amount: number; invoices: number } | null;
};

/** One row of « Factures émises ce mois-ci » (a credit note of the month comes with a negative total). */
export type DashboardMonthInvoice = {
  id: string;
  number: string;
  /** « facture » or « avoir » (the credit note cancelling an invoice). */
  kind: "facture" | "avoir";
  client: string;
  issuedAt: string;
  totalTtc: number;
  /** Invoice cancelled since (by a credit note): it still counts in its month. */
  cancelled: boolean;
  /** The document in Administratif → Devis / Factures. */
  href: string;
};

/** One first attempt of the month with its result (« Réussite au premier passage »). */
export type DashboardFirstAttempt = {
  studentId: string;
  studentName: string;
  date: string;
  result: ExamResultValue;
  /** The RDV on the planning (day view), or the student's file when the result has no RDV. */
  href: string;
};

/** One student file (or client) with something left to collect (« Encaissements en attente »). */
export type DashboardPendingCollection = {
  /** "eleve:<id>" or "client:<name>". */
  key: string;
  /** Student or client name. */
  label: string;
  /** Null for a client who is not a student (Administratif invoice typed by hand). */
  studentId: string | null;
  /** Total of the payment plan's instalments and of the Administratif invoices concerned. */
  invoiced: number;
  /** What was already paid on them (paid instalments). */
  paid: number;
  /** invoiced − paid. */
  left: number;
  /** Part of `left` that is past due. */
  overdue: number;
  /** Next due date still to come among what is left; null when everything left is overdue. */
  nextDueAt: string | null;
  /** The student's file, or the invoice for a client. */
  href: string;
};

/** One overdue item (« Factures échues »): an unpaid instalment past its due date or an overdue invoice. */
export type DashboardOverdueInvoice = {
  /** "echeance:<installmentId>" or "facture:<number>". */
  key: string;
  kind: "echeance" | "facture";
  /** The invoice number, or « CTR-2026-0001 · échéance 3/3 » / the instalment's label. */
  reference: string;
  client: string;
  studentId: string | null;
  dueAt: string;
  /** Whole Paris days since the due day (1 the day after). */
  daysLate: number;
  /** Left to pay on it. */
  left: number;
  href: string;
};

export type DashboardAlertKind =
  | "finance"
  | "eleves"
  | "pieces"
  | "soldes"
  | "vehicules"
  | "planning"
  | "examens"
  | "annulations_tardives"
  | "annulations_terrain"
  | "demandes_moniteurs"
  | "conflits_synchro"
  | "evaluations"
  | "absences";

/** A row of « Alertes à traiter »: only present when `count` > 0 and the person may see it. */
export type DashboardAlert = {
  kind: DashboardAlertKind;
  /** Category chip: « Finance », « Élèves », « Véhicules », « Planning », « Examens », « Moniteurs », « Évaluations ». */
  chip: string;
  /** « 2 dossiers avec un solde à régulariser ». */
  label: string;
  /** Number shown in the label (hours for « planning »). */
  count: number;
  /**
   * Where the arrow goes. A path, or an anchor of the dashboard itself: "#factures-echues" (the
   * « Factures échues » dialog), "#annulations-tardives", "#annulations-terrain",
   * "#demandes-moniteurs", "#conflits-synchro", "#evaluations-a-valider", "#absences-recentes" (the
   * « Demandes à traiter » sections).
   */
  href: string;
  /** Who or what is concerned, for a popover or a tooltip (students, vehicles, files); empty for the « Demandes à traiter » kinds. */
  details: Array<{ id: string; label: string; detail: string | null; href: string | null }>;
};

export type DashboardAlerts = {
  now: string;
  items: DashboardAlert[];
  /** « Rendez-vous du jour (N) »: today's RDV not cancelled (planning.voir; null without it). */
  todayAppointments: number | null;
  /** The planning's day view of today. */
  todayHref: string;
};

/** « Facturation électronique »: an honest placeholder until the SUPER PDP connector exists (D9). */
export type DashboardEInvoicing = {
  now: string;
  /** Invoices issued this month (local data). */
  issuedThisMonth: number;
  awaitingResponse: 0;
  rejected: 0;
  /** Reception needs the connector: always null (« — »). */
  received: null;
  /** Sales of the month to private persons (students) to check before the e-reporting transmission. */
  eReportingSales: number;
  /** Invoices to professional clients ready to issue: 0 while the client model has no company flag. */
  proInvoicesReady: number;
  connector: "a_connecter";
};

/** « Examens et places » (RdvPermis simulation, D10). */
export type DashboardExamsPlaces = {
  now: string;
  /** Students ready without a planned exam (same rule as the « Examens » alert). */
  readyWithoutExam: number;
  nextExam: { start: string; studentName: string; lessonId: string } | null;
  /** RdvPermis drafts still to come (local, demo mode). */
  drafts: number;
  placesThisWeek: null;
  averageDelayDays: null;
  nextOpening: null;
  canOpenRdvPermis: boolean;
};

export type DashboardPipelineStatus = "prospect" | "inscrit" | "code" | "conduite" | "examen_planifie";

export type DashboardStudentRef = { id: string; name: string; office: string; href: string };

/** « Élèves en cours par statut »: one status per active file (the highest reached), counts sum to `total`. */
export type DashboardStudentStatuses = {
  now: string;
  total: number;
  /** Always the five statuses, in this order: prospect, inscrit, code, conduite, examen_planifie. */
  statuses: Array<{ key: DashboardPipelineStatus; label: string; count: number; students: DashboardStudentRef[] }>;
  /** « Permis obtenus sur 12 mois »: « admis » results of the last 12 months. */
  licencesLast12Months: number;
};

/** « Inscriptions par mois »: January to December of the current Paris year. */
export type DashboardRegistrations = {
  now: string;
  year: number;
  months: Array<{
    /** "2026-03". */
    month: string;
    /** « mars 2026 ». */
    label: string;
    /** « mars » (axis). */
    shortLabel: string;
    count: number;
    /** After the current month: empty, not clickable. */
    future: boolean;
    students: Array<{ id: string; name: string; enrolledAt: string; href: string }>;
  }>;
};

/** « Chiffre d'affaires · 6 mois »: the current month and the 5 previous ones, oldest first. */
export type DashboardRevenueMonths = {
  now: string;
  months: Array<{
    /** "2026-12". */
    month: string;
    /** « décembre 2026 ». */
    label: string;
    /** « déc. » (axis). */
    shortLabel: string;
    /** Same rule as the « Chiffre d'affaires du mois » (credit notes deducted). */
    invoicedTtc: number;
    /** Payments received that month (by payment date), each counted once. */
    collected: number;
    invoices: Array<{ number: string; client: string; issuedAt: string; totalTtc: number; href: string }>;
    payments: Array<{ label: string; date: string; amount: number; method: PaymentMethod }>;
  }>;
};
