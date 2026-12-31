// In-memory mock of the backend, used until the real API exists.
// Everything here will be replaced by HTTP calls; pages must go through src/lib/api, never import this file.
//
// State is kept per auto-école (tenant): one shared timetable, so instructor, vehicle and leave
// conflicts are real, and one invoice sequence without gaps per school. The school's settings
// (tariffs, rules), team, subscription, imports and audit log live there too.
//
// The staff administration modules (students-admin.ts, imports.ts, settings.ts) build on the
// exports of the "Shared with the admin mock modules" section; this file never imports them.

import { CASH_LIMIT, CASH_LIMIT_ERROR } from "@/lib/billing-amounts";
import { dayKey, formatCurrency, formatDate, formatDateLong, formatDuration, formatHours, formatTime } from "@/lib/format";
import { allPieces, antsPieces, claimsOf, conditionalPieces, extraPieceApplies, pieceNeed, pieceOf, requestWording, type AntsStatus, type StudentSituation } from "@/lib/student-dossier";
import { mergeAddress } from "@/lib/student-contact";
import { isEffectiveContact, isPieceRequest } from "@/lib/student-reminders";
import type {
  BookingDayState,
  BookingMonth,
  BookingMonthQuery,
  LateCancellationJustificationInput,
  LateCancellationReason,
  LateCancellationReview,
  LegalGuardian,
  LegalGuardianInput,
  LessonReport,
  NephStatus,
  NoShowNotice,
  StudentBookingControl,
} from "@/lib/types";
import type {
  ActionResult,
  AuditEntry,
  Balance,
  BalancePill,
  BalanceState,
  BookingBlockCode,
  BookingRules,
  BookingWeek,
  CashEntry,
  CashMethod,
  DocumentStatus,
  DownloadableDocument,
  HourPack,
  Installment,
  Instructor,
  Invoice,
  Leave,
  Lesson,
  LessonRequestInput,
  LessonType,
  MemberStatus,
  Message,
  NewStudentInput,
  Payment,
  PaymentMethod,
  Permission,
  PricingSettings,
  Quota,
  RequiredDocument,
  SchoolRules,
  Slot,
  StudentProfile,
  StudentFile,
  StudentRow,
  StaffRole,
  SubscriptionStatus,
  Tenant,
  ImportSession,
  User,
  Vehicle,
  WeekSlotState,
  BookingFilters,
  BookingRequestInput,
  BookingSearch,
  AdminTopic,
  DayMoment,
  FreeSlot,
  FreeSlotQuery,
  FreeSlotResult,
  InstructorWeekDay,
  MeetingPlace,
  PlanningIssue,
  UnavailabilityRule,
} from "@/lib/types";
import { CONFIGURABLE_PLANNING_PERMISSIONS } from "@/lib/permissions";
import { countsHours, isDriving, motifNeeds, motifsOf, orderMotifs } from "@/lib/planning-motifs";
import {
  BOOKING_RULES_BY_TENANT,
  DEFAULT_PACKAGE_ID,
  MEETING_PLACES,
  DEFAULT_PRICING,
  DEFAULT_RULES,
  DASHBOARD_STUDENTS,
  DEFAULT_TENANT_SLUG,
  FORMER_STUDENTS,
  NEW_STUDENTS,
  OFFICES,
  PLATFORM_PLANS,
  REFUSAL_REASON_EXAMPLE,
  DOCUMENT_FILE_NAMES,
  ROLE_PERMISSIONS,
  STAFF,
  STUDENTS,
  SUBSCRIPTIONS,
  TEAM_FIXTURES,
  TENANTS,
  USERS,
  type MockUser,
  type Staff,
  type StudentFixture,
} from "./data";
import { addDays, mondayOf, parisDateTime, parisMinutes, parisTime, parisWeekday, parisWeekKey, weekdayOf } from "@/lib/paris-time";
import { notifyStudent, readStudentMessages, readStudentReminderHistory } from "./student-space";
import { seedGuardians, trainingSuspension } from "./guardian";
import { licenceLabel, phaseOf, seedTrainingTracks, trackOf, welcomeGuardianAsAccompagnateur, type TrackRecord } from "./parcours-seed";
// Import cycles: code-sessions.ts and evaluation.ts import this file too (and evaluation.ts imports
// administratif.ts and school-identity.ts, which import it as well). Every module of the cycle
// only calls the others from inside functions, never at module load, which ES modules allow.
import { codeSessionConflicts, ensureCodeSessions } from "./code-sessions";
import { readEvaluationStatus, readPaperEvaluation } from "./evaluation";
// Training contracts (contracts.ts imports this file too): seeded with the school's state, read by
// the student list and file.
import { contractNoticeHours, readStudentContractSummary, seedContracts } from "./contracts";
import { withdrawAccess } from "./lesson-access";
// Unavailability rules (unavailability.ts imports this file too) and the planning demo (planning-seed.ts).
import { instructorUnavailable, seedRule, unavailabilityIssues, vehicleUnavailable } from "./unavailability";
import { seedPlanningDemo } from "./planning-seed";
import { seedDashboardDemo, seedDashboardStudents } from "./dashboard-seed";
import { seedReminderHistoryDemo } from "./student-reminder-seed";

export { DEFAULT_TENANT_SLUG };

const HOUR_MS = 3_600_000;

/**
 * An auto-école created at runtime from the platform back-office (platform.ts registers it): its
 * public record, its gérant's account and what its first state needs (default settings).
 */
export type CreatedTenant = {
  tenant: Tenant;
  gerant: MockUser;
  subscription: TenantState["subscription"];
  offices: string[];
  createdAt: string;
};

export function findTenantBySlug(slug: string): Tenant | null {
  return TENANTS.find((t) => t.slug === slug) ?? createdTenants.get(slug)?.tenant ?? null;
}

/** Adds a school created from the back-office; its state is seeded empty on first access. */
export function registerTenant(entry: CreatedTenant): void {
  createdTenants.set(entry.tenant.slug, entry);
  if (!USERS.some((u) => u.id === entry.gerant.id)) USERS.push(entry.gerant);
}

/** Every auto-école: the demo ones, then those created at runtime. */
/**
 * Removes a school whose creation failed half-way (platform.ts): registry, state and gérant.
 * Never called for a school that people already use.
 */
export function unregisterTenant(slug: string): void {
  const created = createdTenants.get(slug);
  if (!created) return;
  createdTenants.delete(slug);
  tenantStates.delete(slug);
  const index = USERS.findIndex((u) => u.id === created.gerant.id);
  if (index >= 0) USERS.splice(index, 1);
}

/**
 * Fixture of a school, looked up as an own property only: a slug such as "constructor" must not
 * resolve to a built-in of Object.prototype.
 */
function fixtureOf<T>(fixtures: Record<string, T>, slug: string): T | undefined {
  return Object.hasOwn(fixtures, slug) ? fixtures[slug] : undefined;
}

export function listTenants(): Tenant[] {
  return [...TENANTS, ...[...createdTenants.values()].map((c) => c.tenant)];
}

export function findCreatedTenant(slug: string): CreatedTenant | null {
  return createdTenants.get(slug) ?? null;
}

// ---------------------------------------------------------------------------
// Users and authentication

const MAX_FAILED_ATTEMPTS = 5;
const LOCK_MINUTES = 15;

type GlobalStore = {
  __aeTenantStates?: Map<string, TenantState>;
  __aeFailedLogins?: Map<string, { count: number; lockedUntil?: number }>;
  __aeCreatedTenants?: Map<string, CreatedTenant>;
  __aeCreatedAccounts?: Map<string, MockUser>;
};
const g = globalThis as unknown as GlobalStore;
const failedLogins = (g.__aeFailedLogins ??= new Map());
const createdTenants = (g.__aeCreatedTenants ??= new Map<string, CreatedTenant>());
/** Logins created from a school's settings (Comptable). */
const createdAccounts = (g.__aeCreatedAccounts ??= new Map<string, MockUser>());
// The created accounts survive a restart and a hot reload of data.ts (USERS is rebuilt from the fixtures).
for (const account of [...[...createdTenants.values()].map((c) => c.gerant), ...createdAccounts.values()]) {
  if (!USERS.some((u) => u.id === account.id)) USERS.push(account);
}

/** Adds a login created at runtime; its team record is the caller's. */
export function registerAccount(account: MockUser): void {
  createdAccounts.set(account.id, account);
  USERS.push(account);
}

/**
 * Configurable rights of the gérant and assistante roles as the school configured them (Réglages →
 * Rôles et permissions: the planning rights, P2, and the dashboard's « finances.voir » /
 * « impayes.voir », D20). Null: the defaults of ROLE_PERMISSIONS.
 */
export type RolePermissionSettings = { gerant: Permission[]; assistante: Permission[]; updatedBy: string; updatedAt: string };

/** Defaults of a role in this school: the configurable rights (CONFIGURABLE_PLANNING_PERMISSIONS) come from the school's settings. */
export function roleDefaults(role: MockUser["role"], roleRights: RolePermissionSettings | null = null): Permission[] {
  const defaults = ROLE_PERMISSIONS[role];
  if (!roleRights || (role !== "gerant" && role !== "assistante")) return defaults;
  return [...defaults.filter((p) => !CONFIGURABLE_PLANNING_PERMISSIONS.includes(p)), ...roleRights[role]];
}

/** Role defaults (of the school), plus what the gérant opened, minus what they closed for this person. */
export function effectivePermissions(
  role: MockUser["role"],
  granted: Permission[] = [],
  revoked: Permission[] = [],
  roleRights: RolePermissionSettings | null = null,
): Permission[] {
  return [...roleDefaults(role, roleRights), ...granted].filter((p, index, all) => all.indexOf(p) === index && !revoked.includes(p));
}

/** Team record of an account, once its school's state exists (it holds the gérant's changes). */
function memberOf(user: MockUser): MemberRecord | undefined {
  return tenantStates.get(user.tenantSlug)?.team.get(user.id);
}

function publicUser(user: MockUser): User {
  const { id, tenantSlug, role, firstName, lastName, email, twoFactorEnabled } = user;
  const member = memberOf(user);
  const roleRights = tenantStates.get(tenantSlug)?.settings.rolePermissions ?? null;
  const permissions = member
    ? effectivePermissions(role, member.granted, member.revoked, roleRights)
    : effectivePermissions(role, user.grantedPermissions, user.revokedPermissions, roleRights);
  return {
    id,
    tenantSlug,
    role,
    firstName,
    lastName,
    email,
    twoFactorEnabled,
    permissions,
    accountingOffices: member?.offices ?? user.accountingOffices ?? [],
    cabinet: member?.cabinet ?? user.cabinet ?? null,
  };
}

/** Null for unknown or deactivated accounts: a deactivated person's session stops working at once. */
export function findUserById(id: string): User | null {
  const user = USERS.find((u) => u.id === id);
  if (!user || memberOf(user)?.status === "desactive") return null;
  return publicUser(user);
}

export function sessionTokenFor(user: User): string {
  return `mock.${user.id}`;
}

export function findUserBySessionToken(token: string): User | null {
  return token.startsWith("mock.") ? findUserById(token.slice("mock.".length)) : null;
}

export function authenticate(
  tenantSlug: string,
  email: string,
  password: string,
  now: Date,
): ActionResult<{ user: User }> {
  const key = `${tenantSlug}:${email.trim().toLowerCase()}`;
  const attempts = failedLogins.get(key);
  if (attempts?.lockedUntil && attempts.lockedUntil > now.getTime()) {
    const minutes = Math.ceil((attempts.lockedUntil - now.getTime()) / 60_000);
    return {
      ok: false,
      code: "compte_bloque",
      error: `Trop de tentatives. Réessayez dans ${minutes} min ou réinitialisez votre mot de passe.`,
    };
  }

  const user = USERS.find(
    (u) => u.tenantSlug === tenantSlug && u.email.toLowerCase() === email.trim().toLowerCase(),
  );
  if (!user || user.password !== password) {
    const count = (attempts?.count ?? 0) + 1;
    const locked = count >= MAX_FAILED_ATTEMPTS;
    failedLogins.set(key, {
      count: locked ? 0 : count,
      lockedUntil: locked ? now.getTime() + LOCK_MINUTES * 60_000 : undefined,
    });
    return locked
      ? {
          ok: false,
          code: "compte_bloque",
          error: `Trop de tentatives. Réessayez dans ${LOCK_MINUTES} min ou réinitialisez votre mot de passe.`,
        }
      : { ok: false, code: "identifiants_invalides", error: "E-mail ou mot de passe incorrect." };
  }

  failedLogins.delete(key);
  if (memberOf(user)?.status === "desactive") {
    return { ok: false, code: "compte_desactive", error: "Ce compte a été désactivé. Contactez le gérant de l'auto-école." };
  }
  // Suspended school (unpaid subscription): only the gérant signs in, to settle it.
  const school = findTenantBySlug(tenantSlug) ? tenantState(tenantSlug, now) : null;
  if (school?.subscription.status === "suspendu" && user.role !== "gerant") {
    return {
      ok: false,
      code: "suspendu",
      error: "L'espace en ligne de l'auto-école est momentanément suspendu : seul le gérant peut s'y connecter. Contactez votre auto-école.",
    };
  }
  if (school) {
    school.lastSignInAt = now.toISOString();
    const member = school.team.get(user.id);
    if (member) {
      member.lastActiveAt = now.toISOString();
      // An invited account (e.g. a gérant created from the back-office) becomes active at its first sign-in.
      if (member.status === "invitation") member.status = "actif";
    }
  }
  return { ok: true, data: { user: publicUser(user) } };
}

export function verifyTotp(userId: string, code: string): boolean {
  const user = USERS.find((u) => u.id === userId);
  return Boolean(user?.totpCode && user.totpCode === code.replace(/\s/g, ""));
}

// ---------------------------------------------------------------------------
// Tenant state

/** Package of a student, frozen when it is agreed: later changes of the offer do not affect them. */
export type StudentPackage = { id: string; name: string; hours: number; price: number };

export type StudentRecord = {
  journal?: import("../student-reminders").JournalEntry[];
  /** Private staff memos; never exposed through the student mailbox. */
  internalNotes?: import("@/lib/types").StudentInternalNote[];
  profile: StudentProfile;
  /** Null from the enrolment until a formula is agreed, after the starting evaluation. */
  package: StudentPackage | null;
  payments: Payment[];
  lowBalanceNotified?: boolean;
  installments: Installment[];
  requiredDocuments: RequiredDocument[];
  /** Documents that no longer apply (age, situation), kept with their files and history. */
  formerPieces?: RequiredDocument[];
  /** What the office declared about the student: with the age, it decides the documents to give. */
  situation?: StudentSituation;
  /** « Activer » on the livret of the administrative file. */
  livretActivated?: { by: string; at: string };
  /** Files received, oldest first, by document id (contracts and amendments included). */
  files?: Record<string, import("@/lib/types").PieceVersion[]>;
  downloadables: DownloadableDocument[];
  deletionRequestedAt?: string;
  /** Set for students created by an import, so the import can be undone in bulk. */
  importId?: string;
  /**
   * « Débloquer l'élève » (payment control, C13): the gérant let this student book despite the
   * block; cleared by the gérant (or once nothing blocks any more, it simply has no effect).
   */
  bookingUnblock?: { by: string; at: string };
  /** « Suspendre les relances » for this student only (relances.ts): neither archived nor inactive. */
  remindersPaused?: { by: string; at: string };
  /** « Passer en inactif »: still enrolled, nothing is deleted. */
  inactive?: { by: string; at: string };
  /** « Actif » chosen at the enrolment, before the file is complete. */
  markedActive?: boolean;
  /** « Reporter un compte rendu papier »; read through readPaperEvaluation (evaluation.ts). */
  paperEvaluation?: import("@/lib/paper-evaluation").PaperEvaluation;
  /** Profile photo: its bytes are kept with the files (student-files.ts). */
  photo?: { id: string; contentType: string };
  /** Administrative file (student-dossier.ts). `status`: as set by the office, ignored once the NEPH is known. */
  ants?: { status?: AntsStatus; ephotoCode?: string; validated?: { by: string; at: string } };
  /** Mailbox, seeded on first read by student-space.ts (the starting evaluation lives in evaluation.ts). */
  messages?: Message[];
  /** Mailbox of a minor's legal guardian about this student (parent space). */
  guardianMessages?: Message[];
  /**
   * Skills record filled in by the instructors, seeded on first read (student-space.ts). Since
   * 24 Nov 2026 the REMC sub-competency grid (`skills`, remc.ts) is the source of truth: `progress`
   * (C1 to C4 in %) is derived from it and kept in sync. `observations`: the instructors' field
   * observations (tablet or Bureau), newest first.
   */
  livret?: {
    progress: [number, number, number, number];
    feedback: Array<{ text: string; author: string; at: string }>;
    skills?: import("./remc").RemcSkillsRecord;
    observations?: import("@/lib/types").FieldObservation[];
  };
  /** Code (ETG), accompagnateurs, AFFI, rendez-vous préalable… (parcours-seed.ts, parcours.ts). */
  track?: TrackRecord;
  /**
   * Parent space: the legal guardian's authorisations and the school's proposals. Seeded with the
   * school's state for the children of a parent account (guardian.ts), then written on decisions.
   */
  guardian?: {
    consents: Partial<Record<import("@/lib/types").ConsentKey, { granted: boolean; decidedAt: string; decidedBy: string }>>;
    /** `offer`: the formula proposed by a "changement_formule", frozen when it was proposed. */
    validations: Array<import("@/lib/types").GuardianValidation & { offer?: StudentPackage }>;
  };
};

/** A person of the team. Accounts with a login also exist in USERS (password, 2FA secret). */
export type MemberRecord = {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  role: StaffRole;
  status: MemberStatus;
  twoFactorEnabled: boolean;
  office: string | null;
  /** One or more explicitly assigned agencies for the accounting role. */
  offices?: string[];
  cabinet?: string | null;
  /** Per-person overrides of the role defaults. */
  granted: Permission[];
  revoked: Permission[];
  lastActiveAt: string | null;
  invitedAt: string | null;
};

/** Import session plus what the mock needs internally (raw cells, created students). */
export type ImportRecord = ImportSession & {
  /** Data rows (header excluded), as strings. */
  cells: string[][];
  createdStudentIds: string[];
};

export type TenantState = {
  /** Queue, drafts and replies of the reminders (relances.ts), created on first use. */
  reminders?: import("./relances").RemindersState;
  reminderHistorySeeded?: boolean;
  slug: string;
  staff: Staff;
  settings: {
    pricing: PricingSettings;
    rules: SchoolRules;
    offices: string[];
    /** Saved meeting places (Réglages → Lieux de rendez-vous); the agencies are not part of it. */
    meetingPlaces: MeetingPlace[];
    /** Configurable rights per role (planning, dashboard money rights) as the school set them (null: the defaults). */
    rolePermissions: RolePermissionSettings | null;
  };
  team: Map<string, MemberRecord>;
  subscription: {
    planId: string;
    status: SubscriptionStatus;
    renewsAt: string;
    /** End of the free trial (status "essai"). */
    trialEndsAt?: string | null;
    /** First refused payment, and the end of the grace period before read-only (status "impaye"). */
    unpaidSince?: string | null;
    graceEndsAt?: string | null;
  };
  /** Last successful sign-in of anyone of the school (platform usage). */
  lastSignInAt?: string;
  students: Map<string, StudentRecord>;
  lessons: Lesson[];
  invoices: Array<Invoice & { studentId: string }>;
  /** Leaves the instructors declared (instructor space, Bureau): they block like a rule. */
  leaves: Leave[];
  /** Unavailability rules of the staff planning (unavailability.ts). */
  unavailabilityRules: UnavailabilityRule[];
  /** « Transférer des élèves » (lesson-transfer.ts) and the personal links it gave (lesson-access.ts). */
  transfers?: import("./lesson-transfer").TransferRecord[];
  lessonAccess?: import("./lesson-access").LessonAccess[];
  cashEntries: CashEntry[];
  imports: Map<string, ImportRecord>;
  audit: AuditEntry[];
  invoiceSeq: number;
  lessonSeq: number;
  /** For ids of students, members, imports, packages… created at runtime. */
  seq: number;
};

const tenantStates = (g.__aeTenantStates ??= new Map<string, TenantState>());

// The motif rules shared with the UI (src/lib/planning-motifs.ts): consumes the driving package /
// counts in the daily driving cap.
export { countsHours, isDriving };
/** Booked and not done yet; a request waiting for the instructor counts too (it holds the slot and the hours). */
export const isActive = (l: Lesson) => l.status === "a_confirmer" || l.status === "confirme" || l.status === "attente_paiement";
/**
 * Takes up the instructor, the vehicle and the student (past lessons included). A lesson « À
 * replanifier » frees them until it is re-planned.
 */
export const occupies = (l: Lesson) => l.status !== "annule" && l.status !== "a_replanifier";

export function tenantState(slug: string, now: Date): TenantState {
  let state = tenantStates.get(slug);
  if (!state) {
    state = seedTenant(slug, now);
    tenantStates.set(slug, state);
  }
  if (syncedStates.get(state) !== hourOf(now)) syncAllPieces(state, now);
  return state;
}

/** Hour of the last pass: an age changes at midnight, so once an hour is enough. */
const syncedStates = new WeakMap<TenantState, number>();
const hourOf = (now: Date) => Math.floor(now.getTime() / 3_600_000);

/** Brings every file in line with the current names, order and rules, whatever the age of the saved data. */
function syncAllPieces(state: TenantState, now: Date): void {
  const first = !syncedStates.has(state);
  syncedStates.set(state, hourOf(now));
  // Accounts added to the demo since these data were saved.
  if (first) for (const [id, member] of seedTeam(state.slug, now)) if (!state.team.has(id)) state.team.set(id, member);
  for (const s of state.students.values()) {
    if (first) {
      for (const d of [...s.requiredDocuments, ...(s.formerPieces ?? [])]) d.label = pieceOf(d.id)?.label ?? d.label;
      updateOldRequests(s);
    }
    if (!s.profile.archived) syncPieces(s, now);
  }
}

/** Requests saved by an earlier version. Written once on the entry itself, so a later pass finds it done. */
function updateOldRequests(s: StudentRecord): void {
  for (const e of s.journal ?? []) {
    const { request } = e;
    if (request && isPieceRequest(e)) {
      // A message only prepared was already called « réclamée ». One put in the student's space at once did reach them, whatever became of the SMS.
      const wording = requestWording(request);
      if (e.label === wording.label || (request.published && request.external === "non_transmis")) continue;
      Object.assign(e, wording);
      if (request.external === "a_confirmer") Object.assign(e, { delivery: "ouvert", channel: request.channel, request: { ...request, remindAt: null, ...(request.remindAt && { remindIn: 3 }) } });
      continue;
    }
    // Sent before requests were followed document by document: what is still missing today was in them.
    if (request || e.reason !== "pieces" || !isEffectiveContact(e)) continue;
    const pieces = s.requiredDocuments.filter((d) => (d.status === "manquant" || d.status === "refuse") && (d.requestedAt ?? "") <= e.date).map((d) => d.id);
    e.request = { pieces, channel: e.channel, external: "transmis", published: false, remindAt: null, legacy: true };
  }
}

/** Null when the birth date is missing (old files): nothing is guessed from it. */
/** What the office last said of the ANTS file, never read from the number; the files older than this answer count as accepted once they have one. */
export const antsStatusOf = (s: StudentRecord): AntsStatus =>
  s.ants?.status ?? (s.profile.neph ? "valide" : s.profile.nephStatus === "a_demander" ? "a_constituer" : "en_instruction");

export const ageOf = (s: StudentRecord, now: Date) => (/^\d{4}-\d{2}-\d{2}/.test(s.profile.birthDate ?? "") ? ageAt(s.profile.birthDate, now) : null);

/** Adds a document to the file, with everything already known about it if it was asked for before. */
export function requirePiece(s: StudentRecord, id: string, now: Date): void {
  const piece = pieceOf(id);
  if (!piece || s.requiredDocuments.some((d) => d.id === id)) return;
  const kept = s.formerPieces?.find((d) => d.id === id);
  if (kept) s.formerPieces = s.formerPieces!.filter((d) => d !== kept);
  const { label, description, sensitive } = piece;
  const added = kept ?? { id, label, description, sensitive, status: "manquant" as const, requestedAt: now.toISOString() };
  s.requiredDocuments.push(added);
  s.requiredDocuments.sort((a, b) => allPieces.findIndex((x) => x.id === a.id) - allPieces.findIndex((x) => x.id === b.id));
  // One more document to give: the file is no longer complete.
  if (added.status !== "valide" && s.ants?.validated) s.ants = { ...s.ants, validated: undefined };
}

/**
 * The documents this student has to give, from their age and situation. One that no longer applies is
 * set aside with its files and its history, never deleted; an undecided one stays as it is.
 */
export function syncPieces(s: StudentRecord, now: Date): void {
  // « Exiger » on the lodging certificate was the only way to say it before the situation existed.
  s.situation ??= s.requiredDocuments.some((d) => d.id === "doc-hebergement") ? { lodged: true } : {};
  const age = ageOf(s, now);
  const setAside = (id: string) => {
    const piece = s.requiredDocuments.find((d) => d.id === id);
    if (!piece) return;
    s.requiredDocuments = s.requiredDocuments.filter((d) => d !== piece);
    s.formerPieces = [...(s.formerPieces ?? []), piece];
  };
  for (const { id } of antsPieces) {
    const { need } = pieceNeed(id, age, s.situation);
    if (need === "requis") requirePiece(s, id, now);
    else if (need === "non_requis") setAside(id);
  }
  for (const { id } of conditionalPieces) if (extraPieceApplies(id, age, s.situation) === false) setAside(id);
}

/** Tenant and record of a student who has a login. */
export function studentContext(userId: string, now: Date): { t: TenantState; s: StudentRecord } {
  const user = findUserById(userId);
  if (!user || user.role !== "eleve") throw new Error(`Unknown student ${userId}`);
  const t = tenantState(user.tenantSlug, now);
  const s = t.students.get(userId);
  if (!s) throw new Error(`No student record for ${userId}`);
  return { t, s };
}

export const fullName = (p: { firstName: string; lastName: string }) => `${p.firstName} ${p.lastName}`;

// ---------------------------------------------------------------------------
// Seed

/** Day offset that never falls on a Sunday (the school is closed). */
function workday(now: Date, offset: number): number {
  return parisWeekday(now, offset) === 0 ? offset + 1 : offset;
}

function publicInvoice({ id, number, label, amount, issuedAt, status }: Invoice): Invoice {
  return { id, number, label, amount, issuedAt, status };
}

/** "F202611-00140": Paris year and month of the issue (like the quotes and credit notes), sequence. */
function invoiceNumber(dateIso: string, seq: number): string {
  const [year, month] = dayKey(dateIso).split("-");
  return `F${year}${month}-${String(seq).padStart(5, "0")}`;
}

/** Small deterministic hash, so the demo schedule is the same on every restart. */
function hash(...values: number[]): number {
  return values.reduce((acc, v) => (Math.imul(acc ^ (v + 0x9e37), 0x45d9f3b) >>> 0) % 1_000_003, 7);
}

function buildProfile(f: StudentFixture, staff: Staff, now: Date): StudentProfile {
  return {
    id: f.id,
    firstName: f.firstName,
    lastName: f.lastName,
    birthDate: f.birthDate,
    birthPlace: f.birthPlace ?? null,
    gender: f.gender,
    neph: f.neph,
    nephStatus: f.neph ? "attribue" : (f.nephStatus ?? "demande_en_cours"),
    email: f.email,
    phone: f.phone,
    phoneSecondary: null,
    address: f.address,
    office: f.office,
    training: f.training ?? "B",
    gearbox: f.gearbox ?? "manuelle",
    licence: licenceLabel(f.training ?? "B", f.gearbox ?? "manuelle"),
    studentType: "Particulier",
    financer: "Personnel",
    accelerated: f.accelerated ?? false,
    enrolledAt: parisTime(now, -f.enrolledDaysAgo, 10).toISOString(),
    isMinor: f.isMinor ?? false,
    legalGuardian: f.legalGuardian ? { ...f.legalGuardian } : null,
    referentInstructor: staff.instructors[f.referent],
    restrictedToReferent: f.restrictedToReferent ?? false,
    availabilities: [
      { day: "Lundi", from: "18:00", to: "20:00" },
      { day: "Mardi", from: "08:00", to: "12:00" },
      { day: "Samedi", from: "09:00", to: "12:00" },
    ],
    archived: false,
  };
}

function buildDocuments(f: StudentFixture, now: Date): RequiredDocument[] {
  return antsPieces.flatMap((d) => {
    if (!(d.id in DOCUMENT_FILE_NAMES)) return [];
    const id = d.id as keyof typeof DOCUMENT_FILE_NAMES;
    const status: DocumentStatus = f.documents[id] ?? "manquant";
    const uploadedAt =
      status === "manquant"
        ? undefined
        : parisTime(now, status === "en_verification" ? -2 : -f.enrolledDaysAgo + 1, 11).toISOString();
    return {
      id: d.id,
      label: d.label,
      description: d.description,
      status,
      rejectionReason: status === "refuse" ? REFUSAL_REASON_EXAMPLE : undefined,
      uploadedAt,
      fileName: uploadedAt ? DOCUMENT_FILE_NAMES[id] : undefined,
      sensitive: d.sensitive,
    };
  });
}

/**
 * Documents of the school the student downloads. The fake signed « Contrat de formation » and
 * « Devis — Forfait B 20 h » of the first demo are gone (30 Nov 2026): real contracts come from
 * contracts.ts (getMyContracts) and quotes from the Administratif module.
 */
function buildDownloadables(f: StudentFixture, now: Date): DownloadableDocument[] {
  const d = (offset: number) => parisTime(now, -f.enrolledDaysAgo + offset, 10).toISOString();
  return [{ id: "dl-attestation", label: "Attestation d'inscription", category: "attestation", issuedAt: d(3) }];
}

export function gearboxOf(profile: StudentProfile): Vehicle["gearbox"] {
  return profile.gearbox;
}

export function overlaps(l: { start: string; end: string }, start: number, end: number): boolean {
  return Date.parse(l.start) < end && Date.parse(l.end) > start;
}

/** First vehicle with the right gearbox that is free on the range (lessons and unavailability rules), or null. */
export function freeVehicle(
  t: TenantState,
  gearbox: Vehicle["gearbox"],
  start: number,
  end: number,
  ignoreLessonId?: string,
): Vehicle | null {
  return (
    t.staff.vehicles.find(
      (v) =>
        v.gearbox === gearbox &&
        !t.lessons.some((l) => l.id !== ignoreLessonId && occupies(l) && l.vehicle?.id === v.id && overlaps(l, start, end)) &&
        !vehicleUnavailable(t, v.id, start, end),
    ) ?? null
  );
}

/** Licence category of a student's lessons: « B78 » for an automatic gearbox, « B » otherwise. */
export function licenceCategoryOf(profile: Pick<StudentProfile, "gearbox">): string {
  return profile.gearbox === "automatique" ? "B78" : "B";
}

/** Licence category a vehicle serves (« B » manual, « B78 » automatic, unless set). */
export function vehicleCategoryOf(v: Vehicle): string {
  return v.category ?? (v.gearbox === "automatique" ? "B78" : "B");
}

export function agencyReservation(t: TenantState, name?: string): NonNullable<Lesson["reservedBy"]> {
  const member = [...t.team.values()].find((m) => name ? fullName(m) === name : m.role === "gerant");
  const role = member?.role === "assistante" || member?.role === "moniteur" ? member.role : "gerant";
  return { source: "agence", name: name ?? (member ? fullName(member) : "Agence"), role };
}

export function newLesson(
  t: TenantState,
  input: {
    studentId: string;
    type: LessonType;
    status: Lesson["status"];
    start: Date;
    hours: number;
    /** Null: code alone in the classroom (« En Salle »). */
    instructor: Instructor | null;
    vehicle: Vehicle | null;
    meetingPoint?: string;
    id?: string;
  },
): Lesson {
  const start = input.start.getTime();
  return {
    id: input.id ?? `l-${t.slug}-${++t.lessonSeq}`,
    studentId: input.studentId,
    type: input.type,
    status: input.status,
    reservedBy: input.status === "a_confirmer"
      ? { source: "eleve", name: t.students.get(input.studentId) ? fullName(t.students.get(input.studentId)!.profile) : "Élève" }
      : agencyReservation(t),
    start: input.start.toISOString(),
    end: new Date(start + input.hours * HOUR_MS).toISOString(),
    durationHours: input.hours,
    instructor: input.instructor,
    vehicle: input.vehicle,
    meetingPoint:
      input.meetingPoint ??
      (input.vehicle && input.instructor ? (t.staff.meetingPoints[input.instructor.id] ?? t.staff.agency) : t.staff.agency),
    freeCancellationUntil: freeCancellationUntil(t, input.studentId, start),
  };
}

/** Last instant to cancel for free: the notice of the student's signed contract, else the school's rule. */
export function freeCancellationUntil(t: TenantState, studentId: string, start: number): string {
  return new Date(start - (contractNoticeHours(t, studentId) ?? t.settings.rules.booking.freeCancellationHours) * HOUR_MS).toISOString();
}

/** REMC competences of the livret (same labels as student-space.ts), for the lessons' compte-rendu. */
const REMC_LABELS: Record<LessonReport["competences"][number]["code"], string> = {
  C1: "Maîtriser le véhicule",
  C2: "Appréhender la route",
  C3: "Partager la route",
  C4: "Pratiquer en autonomie",
};

/** Seed: the compte-rendu pédagogique of a done lesson, signed by its instructor at its end. */
function withReport(lesson: Lesson, codes: Array<keyof typeof REMC_LABELS>, observations: string): Lesson {
  lesson.report = {
    competences: codes.map((code) => ({ code, label: REMC_LABELS[code] })),
    observations,
    author: lesson.instructor ? fullName(lesson.instructor) : "",
    at: lesson.end,
  };
  return lesson;
}

/** Seed: a cancelled lesson, cancelled by the student `hoursBefore` its start; a late one stays charged. */
function cancelledBy(lesson: Lesson, by: "eleve" | "ecole", hoursBefore: number): Lesson {
  const at = new Date(Date.parse(lesson.start) - hoursBefore * HOUR_MS).toISOString();
  const late = at >= lesson.freeCancellationUntil;
  lesson.status = "annule";
  lesson.cancellation = { at, by, late };
  if (late && countsHours(lesson)) lesson.chargedHours = lesson.durationHours;
  return lesson;
}

/**
 * The hand-written story of the students who have a login (the student space was designed on it),
 * so every state of « Mes réservations » shows (client feedback of 18 Nov 2026):
 * - history: done lessons with their compte-rendu, a cancellation in time (re-credited), a no-show
 *   and a late cancellation (both charged);
 * - upcoming: a confirmed lesson with its pedagogical instruction (late to cancel: within 48 h), a
 *   lesson the agency moved and the student has not acknowledged yet (« Déplacé », on time to
 *   cancel), and a request waiting for the instructor two weeks ahead.
 * With the payments of seedPayments (20 h), the credit after reservations is 4 h (the client's mockup).
 * Code sessions (cours de code en salle) live in code-sessions.ts.
 */
function scriptedLessons(t: TenantState, studentId: string, now: Date): Lesson[] {
  const [referent, other] = t.staff.instructors;
  const manual = t.staff.vehicles.find((v) => v.gearbox === "manuelle") ?? null;
  const at = (day: number, hour: number) => parisTime(now, workday(now, day), hour);
  const base = { studentId, type: "conduite" as const, status: "confirme" as const, instructor: referent, vehicle: manual };
  const id = (n: string) => `${studentId}-${n}`;

  const moved = newLesson(t, { ...base, id: id("09"), start: at(3, 10), hours: 2 });
  const previousStart = at(2, 18);
  moved.objective = "Insertion et sortie sur voie rapide";
  moved.rescheduled = {
    previousStart: previousStart.toISOString(),
    previousEnd: new Date(previousStart.getTime() + 2 * HOUR_MS).toISOString(),
    at: new Date(Math.min(parisTime(now, -1, 16, 20).getTime(), now.getTime() - HOUR_MS)).toISOString(),
    acknowledgedAt: null,
  };
  const confirmed = newLesson(t, { ...base, id: id("08"), start: at(1, 17), hours: 1 });
  confirmed.objective = "Travail sur les giratoires";

  return [
    withReport(
      newLesson(t, { ...base, id: id("01"), start: at(-38, 18), hours: 1, status: "effectue" }),
      ["C1"],
      "Première leçon : installation au poste de conduite, démarrages et arrêts en douceur. Très bonne écoute des consignes.",
    ),
    withReport(
      newLesson(t, { ...base, id: id("02"), start: at(-31, 18), hours: 2, status: "effectue" }),
      ["C1"],
      "Passage des vitesses plus fluide. Regardez plus loin devant vous pour anticiper vos freinages.",
    ),
    withReport(
      newLesson(t, { ...base, id: id("03"), start: at(-24, 8), hours: 2, status: "effectue" }),
      ["C1", "C2"],
      "Bons démarrages en côte. La signalisation est bien repérée ; attention à l'allure en zone 30.",
    ),
    // Cancelled by the student three days ahead: in time, re-credited.
    cancelledBy(newLesson(t, { ...base, id: id("04"), start: at(-17, 18), hours: 2 }), "eleve", 72),
    withReport(
      newLesson(t, { ...base, id: id("05"), start: at(-14, 10), hours: 2, status: "effectue", instructor: other }),
      ["C2", "C3"],
      "Intersections : les priorités à droite sont bien appliquées. Vérifiez toujours l'angle mort avant de changer de direction.",
    ),
    // The student did not come (no-show): the hour is consumed.
    { ...newLesson(t, { ...base, id: id("06"), start: at(-10, 14), hours: 1, status: "annule" }), noShow: true, chargedHours: 1 },
    withReport(
      newLesson(t, { ...base, id: id("07"), start: at(-7, 18), hours: 2, status: "effectue" }),
      ["C2", "C3"],
      "Bonne progression sur l'observation et l'anticipation. Continuez à verbaliser vos contrôles.",
    ),
    // Cancelled by the student 20 h before, without a proof: late, the hour stays due.
    cancelledBy(newLesson(t, { ...base, id: id("11"), start: at(-3, 10), hours: 1 }), "eleve", 20),
    confirmed,
    moved,
    // A request the instructor has not confirmed yet (the instructor sets the instruction when confirming).
    newLesson(t, { ...base, id: id("10"), start: at(11, 8), hours: 2, status: "a_confirmer" }),
  ];
}

/** Pedagogical instructions given to the upcoming lessons of the seed (« Consigne : … »). */
const OBJECTIVES = [
  "Travail sur les giratoires",
  "Intersections et priorités en ville",
  "Insertion et sortie sur voie rapide",
  "Créneaux et manœuvres de stationnement",
  "Conduite en circulation dense",
  "Dépassements et changements de voie",
  "Anticipation et freinage dégressif",
  "Parcours type examen en autonomie",
];
const MOCK_EXAM_OBJECTIVE = "Examen blanc : parcours complet en conditions d'examen";

/** Seed: an instruction on every upcoming confirmed driving lesson and mock exam that has none. */
function seedObjectives(t: TenantState, now: Date) {
  const nowIso = now.toISOString();
  for (const l of t.lessons) {
    if (l.objective || l.start <= nowIso || (l.status !== "confirme" && l.status !== "attente_paiement")) continue;
    if (l.type === "examen_blanc") l.objective = MOCK_EXAM_OBJECTIVE;
    else if (l.type === "conduite") l.objective = OBJECTIVES[hash(Math.floor(Date.parse(l.start) / 60_000), l.studentId.length) % OBJECTIVES.length];
  }
}

/**
 * Late cancellations declared with a proof the gérant has not reviewed yet (« À traiter »):
 * Nina Petit cancelled tomorrow's lesson a few hours ago, with a medical certificate.
 */
const LATE_CANCELLATION_FIXTURES: Record<string, Array<{ studentId: string; reason: LateCancellationReason; comment: string; fileName: string }>> = {
  dupont: [
    {
      studentId: "s-nina",
      reason: "medical",
      comment: "Angine avec fièvre : mon médecin m'a prescrit deux jours de repos.",
      fileName: "certificat-medical.pdf",
    },
  ],
};

/**
 * Called after the generated timetable and before the payments (which cover the charged hours).
 * The lesson goes where the referent, the student and a car are free, so the staff agenda shows
 * a clean cancelled slot (any slot when none is: a cancelled lesson holds nothing).
 */
function seedLateCancellations(t: TenantState, now: Date) {
  for (const f of fixtureOf(LATE_CANCELLATION_FIXTURES, t.slug) ?? []) {
    const s = t.students.get(f.studentId);
    if (!s) continue;
    const instructor = s.profile.referentInstructor;
    const gearbox = gearboxOf(s.profile);
    // Late (within the free cancellation delay) and already declared: the deadline has passed.
    const noticeMs = t.settings.rules.booking.freeCancellationHours * HOUR_MS;
    const candidates = [1, 2]
      .flatMap((day) => [14, 16, 10, 8].map((hour) => parisTime(now, workday(now, day), hour).getTime()))
      .filter((start) => start - noticeMs <= now.getTime() - HOUR_MS);
    if (candidates.length === 0) continue;
    const free = candidates.find((start) => {
      const end = start + 2 * HOUR_MS;
      return (
        !instructorUnavailable(t, instructor.id, start, end) &&
        !t.lessons.some((l) => occupies(l) && overlaps(l, start, end) && (l.instructor?.id === instructor.id || l.studentId === s.profile.id)) &&
        freeVehicle(t, gearbox, start, end) !== null
      );
    });
    const start = free ?? candidates[0];
    const vehicle = freeVehicle(t, gearbox, start, start + 2 * HOUR_MS) ?? t.staff.vehicles.find((v) => v.gearbox === gearbox) ?? null;
    const lesson = newLesson(t, { id: `${s.profile.id}-tardive`, studentId: s.profile.id, type: "conduite", status: "annule", start: new Date(start), hours: 2, instructor, vehicle });
    const at = new Date(Math.max(now.getTime() - 2 * HOUR_MS, Date.parse(lesson.freeCancellationUntil))).toISOString();
    lesson.chargedHours = lesson.durationHours;
    lesson.cancellation = {
      at,
      by: "eleve",
      late: true,
      justification: { reason: f.reason, comment: f.comment, fileName: f.fileName, uploadedAt: at, decision: "en_attente" },
    };
    t.lessons.push(lesson);
  }
}

const GENERATED_HOURS = { weekday: [8, 10, 14, 16, 18], saturday: [8, 10] };
/** At the booking rule (2 a week), so the demo students stay around their 20 h package. */
const GENERATED_WEEKLY_CAP = 2;

/**
 * A student the instructors no longer see, so the « active students only » rule of the instructor
 * space (M2, client feedback of 23 Nov 2026) shows in the demo: a former student of Sophie's (her
 * referent), archived once her licence was obtained. The gérant finds her under « Archivés »; Sophie
 * never does. Added after the generated timetable, without lessons nor payments: the rest of the
 * demo (timetable, invoice numbers, quotas) stays the same.
 */
const ARCHIVED_STUDENTS: Record<string, StudentFixture[]> = {
  dupont: [
    {
      id: "s-clara",
      firstName: "Clara",
      lastName: "Dubois",
      email: "clara.dubois@exemple.fr",
      phone: "06 52 18 77 30",
      birthDate: "2004-06-14T00:00:00.000Z",
      gender: "Femme",
      neph: "210458963012",
      address: { line1: "9 rue Oberkampf", postalCode: "75011", city: "Paris" },
      office: "Paris République",
      referent: 0,
      enrolledDaysAgo: 210,
      balanceDelta: 0,
      documents: { "doc-identite": "valide", "doc-domicile": "valide", "doc-ephoto": "valide", "doc-assr": "valide", "doc-jdc": "valide" },
    },
  ],
};

function seedArchivedStudent(t: TenantState, f: StudentFixture, offer: { id: string; name: string; hours: number; price: number }, now: Date) {
  t.students.set(f.id, {
    profile: { ...buildProfile(f, t.staff, now), archived: true },
    package: { ...offer },
    payments: [],
    installments: [],
    requiredDocuments: buildDocuments(f, now),
    downloadables: buildDownloadables(f, now),
  });
}

/**
 * Fills the shared timetable with lessons of the other students, without any conflict.
 * Slots are visited in a shuffled (but stable) order so lessons spread over the whole week,
 * and each student has at most GENERATED_WEEKLY_CAP lessons a week.
 */
function generateLessons(t: TenantState, fixtures: StudentFixture[], now: Date) {
  const candidates: Array<{ day: number; instructorIndex: number; hour: number; seed: number }> = [];
  for (let day = -21; day <= 13; day++) {
    const weekday = parisWeekday(now, day);
    if (weekday === 0) continue;
    const hours = weekday === 6 ? GENERATED_HOURS.saturday : GENERATED_HOURS.weekday;
    t.staff.instructors.forEach((_, instructorIndex) => {
      hours.forEach((hour, hourIndex) => {
        candidates.push({ day, instructorIndex, hour, seed: hash(day + 50, instructorIndex, hourIndex) });
      });
    });
  }
  candidates.sort((a, b) => a.seed - b.seed);

  const weekCount = new Map<string, number>();
  for (const { day, instructorIndex, hour, seed } of candidates) {
    if (seed % 10 >= 8) continue;
    const instructor = t.staff.instructors[instructorIndex];
    const start = parisTime(now, day, hour);
    const end = start.getTime() + 2 * HOUR_MS;
    if (instructorUnavailable(t, instructor.id, start.getTime(), end)) continue;
    if (t.lessons.some((l) => occupies(l) && l.instructor?.id === instructor.id && overlaps(l, start.getTime(), end))) continue;
    if (codeSessionConflicts(t, { start: start.getTime(), end, instructorId: instructor.id, studentId: "" }).length > 0) continue;

    // Prefer the students whose referent is this instructor.
    const pool = [...fixtures].sort((a, b) => Number(b.referent === instructorIndex) - Number(a.referent === instructorIndex));
    for (let attempt = 0; attempt < pool.length; attempt++) {
      const f = pool[(seed + attempt) % pool.length];
      const record = t.students.get(f.id)!;
      if (start.getTime() < Date.parse(record.profile.enrolledAt) + 3 * 24 * HOUR_MS) continue;
      const weekKey = `${f.id}:${parisWeekKey(start)}`;
      if ((weekCount.get(weekKey) ?? 0) >= GENERATED_WEEKLY_CAP) continue;
      if (t.lessons.some((l) => l.studentId === f.id && occupies(l) && overlaps(l, start.getTime(), end))) continue;
      if (codeSessionConflicts(t, { start: start.getTime(), end, instructorId: "", studentId: f.id }).length > 0) continue;
      const vehicle = freeVehicle(t, gearboxOf(record.profile), start.getTime(), end);
      if (!vehicle) continue;

      const past = end <= now.getTime();
      const noShow = past && seed % 17 === 0;
      const cancelled = noShow || seed % 13 === 0;
      const lesson = newLesson(t, {
        studentId: f.id,
        type: seed % 9 === 0 ? "examen_blanc" : "conduite",
        status: cancelled ? "annule" : past ? "effectue" : "confirme",
        start,
        hours: 2,
        instructor,
        vehicle,
      });
      if (noShow) {
        lesson.noShow = true;
        lesson.chargedHours = lesson.durationHours;
      } else if (cancelled) {
        // Cancelled by the student in time (« Annulée dans les temps »), nothing charged.
        const at = Math.min(start.getTime() - 72 * HOUR_MS, now.getTime() - HOUR_MS);
        lesson.cancellation = { at: new Date(at).toISOString(), by: "eleve", late: false };
      }
      t.lessons.push(lesson);
      if (!cancelled) weekCount.set(weekKey, (weekCount.get(weekKey) ?? 0) + 1);
      break;
    }
  }
}

/** Payment + invoice (numbered later, in date order, for the whole school). */
function seedPayment(
  t: TenantState,
  s: StudentRecord,
  date: Date,
  label: string,
  amount: number,
  hours: number,
  method: PaymentMethod,
): Payment {
  const id = `${s.profile.id}-pay-${s.payments.length + 1}`;
  const invoice = { id: `inv-${id}`, studentId: s.profile.id, number: "", label, amount, issuedAt: date.toISOString(), status: "payee" as const };
  t.invoices.push(invoice);
  const payment: Payment = { id, date: invoice.issuedAt, amount, method, hours, invoiceNumber: invoice.id };
  s.payments.push(payment);
  return payment;
}

/** Cash entries of the agency for today, for the "caisse du jour" demo. */
const TODAY_CASH: Record<string, { studentId: string; method: CashMethod; hour: number }[]> = {
  dupont: [
    { studentId: "s-sarah", method: "especes", hour: 9 },
    { studentId: "s-tom", method: "cheque", hour: 11 },
  ],
  "conduite-plus": [{ studentId: "s-theo", method: "carte", hour: 10 }],
};

function seedPayments(t: TenantState, f: StudentFixture, now: Date) {
  const s = t.students.get(f.id)!;
  const enrolled = new Date(s.profile.enrolledAt);

  if (f.scripted) {
    const d = (offset: number, hour = 10) => parisTime(now, offset, hour);
    seedPayment(t, s, d(-40), "Frais de dossier", t.settings.pricing.registrationFee, 0, "carte");
    seedPayment(t, s, d(-40, 11), `${packageNameOf(s)} · 1ᵉʳ versement`, 600, 10, "carte");
    seedPayment(t, s, d(-12), `${packageNameOf(s)} · 2ᵉ versement`, 300, 5, "klarna");
    // Hours bought online after the late cancellation: 20 h paid, 4 h of credit after reservations.
    const pack = t.settings.pricing.hourPacks.find((p) => p.id === "pack-5");
    seedPayment(t, s, d(-3, 19), pack?.label ?? "Pack 5 heures", pack?.price ?? 300, pack?.hours ?? 5, "carte");
    s.installments = [
      { id: "ech-1", label: "1ᵉʳ versement", amount: 600, hours: 10, dueAt: d(-40).toISOString(), status: "payee" },
      { id: "ech-2", label: "2ᵉ versement", amount: 300, hours: 5, dueAt: d(-12).toISOString(), status: "payee" },
      { id: "ech-3", label: "3ᵉ versement", amount: 300, hours: 5, dueAt: d(18).toISOString(), status: "a_venir" },
    ];
    return;
  }

  // Pay exactly what is consumed and booked, plus the fixture's delta, in chunks of 5 h.
  const balance = computeBalance(t, f.id, now);
  let toPay = Math.max(0, balance.consumedHours + balance.reservedHours + f.balanceDelta);
  seedPayment(t, s, enrolled, "Frais de dossier", t.settings.pricing.registrationFee, 0, "carte");
  const hourlyRate = t.settings.pricing.hourlyRate;
  const cash = fixtureOf(TODAY_CASH, t.slug)?.find((c) => c.studentId === f.id);
  const chunks: number[] = [];
  while (toPay > 0) {
    chunks.push(Math.min(5, toPay));
    toPay -= 5;
  }
  chunks.forEach((hours, index) => {
    const isLast = index === chunks.length - 1;
    if (isLast && cash) {
      const at = new Date(Math.min(parisTime(now, 0, cash.hour, 20).getTime(), now.getTime() - 30 * 60_000));
      const payment = seedPayment(t, s, at, "Encaissement à l'agence", hours * hourlyRate, hours, cash.method);
      t.cashEntries.push({
        id: `cash-${f.id}`,
        studentId: f.id,
        studentName: fullName(s.profile),
        amount: payment.amount,
        method: cash.method,
        hours,
        createdAt: payment.date,
        createdBy: "Lucie Bernard",
        status: "valide",
        invoiceNumber: payment.invoiceNumber,
      });
      return;
    }
    const span = Math.max(1, Math.round((now.getTime() - enrolled.getTime()) / (24 * HOUR_MS)));
    const date = new Date(enrolled.getTime() + Math.round((span * index) / Math.max(chunks.length, 1)) * 24 * HOUR_MS + HOUR_MS);
    seedPayment(t, s, date, `${packageNameOf(s)} · heures de conduite`, hours * hourlyRate, hours, index % 3 === 2 ? "klarna" : "carte");
  });

  // Booked lessons that the payments do not cover wait for a payment.
  let covered = computeBalance(t, f.id, now).availableHours;
  for (const l of t.lessons
    .filter((l) => l.studentId === f.id && countsHours(l) && isActive(l) && Date.parse(l.start) > now.getTime())
    .sort((a, b) => a.start.localeCompare(b.start))) {
    covered -= l.durationHours;
    if (covered < 0) l.status = "attente_paiement";
  }
}

/** Accounts with a login (USERS) plus the instructors and pending invitations of the school. */
function seedTeam(slug: string, now: Date, created: CreatedTenant | null = null): Map<string, MemberRecord> {
  const team = new Map<string, MemberRecord>();
  for (const u of USERS) {
    if (u.tenantSlug !== slug || (u.role !== "gerant" && u.role !== "assistante" && u.role !== "comptable")) continue;
    // The gérant of a new school is invited (provisional password) until their first sign-in.
    const invited = created?.gerant.id === u.id;
    team.set(u.id, {
      id: u.id,
      firstName: u.firstName,
      lastName: u.lastName,
      email: u.email,
      role: u.role,
      status: invited ? "invitation" : "actif",
      twoFactorEnabled: u.twoFactorEnabled,
      office: u.accountingOffices?.length === 1 ? u.accountingOffices[0] : null,
      offices: [...(u.accountingOffices ?? [])],
      cabinet: u.cabinet ?? null,
      granted: [...(u.grantedPermissions ?? [])],
      revoked: [...(u.revokedPermissions ?? [])],
      lastActiveAt: invited ? null : parisTime(now, 0, 8, 30).toISOString(),
      invitedAt: invited ? created.createdAt : null,
    });
  }
  for (const m of fixtureOf(TEAM_FIXTURES, slug) ?? []) {
    const invited = m.status === "invitation";
    team.set(m.id, {
      id: m.id,
      firstName: m.firstName,
      lastName: m.lastName,
      email: m.email,
      role: m.role,
      status: m.status,
      twoFactorEnabled: m.twoFactorEnabled,
      office: null,
      // Instructors who sign in (USERS) keep the rights the gérant granted them.
      granted: [...(USERS.find((u) => u.id === m.id)?.grantedPermissions ?? [])],
      revoked: [...(USERS.find((u) => u.id === m.id)?.revokedPermissions ?? [])],
      lastActiveAt: invited ? null : parisTime(now, -m.daysAgo, 9).toISOString(),
      invitedAt: invited ? parisTime(now, -m.daysAgo, 15).toISOString() : null,
    });
  }
  return team;
}

/** A school just created from the back-office: no instructor, vehicle or meeting point yet. */
const emptyStaff = (): Staff => ({ instructors: [], vehicles: [], agency: "", meetingPoints: {} });

/** Package of a seeded student at enrolment: the AAC one for an AAC student, the default one otherwise. */
function offerOf(pricing: PricingSettings, f: StudentFixture) {
  const wanted = f.training === "AAC" ? "pkg-aac" : f.gearbox === "automatique" ? "pkg-auto13" : DEFAULT_PACKAGE_ID;
  return pricing.packages.find((p) => p.id === wanted) ?? pricing.packages.find((p) => p.id === DEFAULT_PACKAGE_ID)!;
}

function seedTenant(slug: string, now: Date): TenantState {
  // Created from the back-office: an empty school with the default settings and its gérant only.
  const created = createdTenants.get(slug) ?? null;
  const staff = fixtureOf(STAFF, slug) ?? emptyStaff();
  const fixtures = fixtureOf(STUDENTS, slug) ?? [];
  const pricing = structuredClone(DEFAULT_PRICING);
  const fixture = fixtureOf(SUBSCRIPTIONS, slug) ?? SUBSCRIPTIONS[DEFAULT_TENANT_SLUG];
  const onLeave = staff.instructors[1];
  const t: TenantState = {
    slug,
    staff,
    settings: {
      pricing,
      // Each demo school has its own booking rules (data.ts); a school created at runtime gets the defaults.
      rules: { ...structuredClone(DEFAULT_RULES), booking: { ...DEFAULT_RULES.booking, ...fixtureOf(BOOKING_RULES_BY_TENANT, slug) } },
      offices: [...(created?.offices ?? fixtureOf(OFFICES, slug) ?? [])],
      meetingPlaces: structuredClone(fixtureOf(MEETING_PLACES, slug) ?? []),
      rolePermissions: null,
    },
    team: seedTeam(slug, now, created),
    subscription: created
      ? { ...created.subscription }
      : {
          planId: fixture.planId,
          status: fixture.status,
          renewsAt: parisTime(now, fixture.renewsInDays, 0).toISOString(),
        },
    students: new Map(),
    lessons: [],
    invoices: [],
    leaves: [],
    unavailabilityRules: [],
    cashEntries: [],
    imports: new Map(),
    audit: [],
    invoiceSeq: 61,
    lessonSeq: 0,
    seq: 0,
  };

  // The second instructor is away for three days from day +3 (« Congés, RTT ou repos »): a rule of
  // the planning (it used to be a Leave), seeded first so the timetable and the code sessions avoid it.
  const gerantName = (() => {
    const gerant = USERS.find((u) => u.tenantSlug === slug && u.role === "gerant");
    return gerant ? fullName(gerant) : "";
  })();
  if (onLeave && !created) {
    seedRule(
      t,
      {
        resource: "moniteur",
        instructorId: onLeave.id,
        vehicleId: null,
        office: null,
        blockAssignedVehicle: false,
        motif: "conges",
        detail: null,
        temporality: "periode",
        from: dayKey(parisTime(now, 3, 0).toISOString()),
        to: dayKey(parisTime(now, 5, 0).toISOString()),
        allDay: true,
        startTime: "00:00",
        endTime: "24:00",
        weekdays: [],
        exceptions: null,
      },
      { id: `indispo-${slug}-conges`, by: gerantName, at: parisTime(now, -12, 9, 40) },
      now,
    );
  }

  const offer = pricing.packages.find((p) => p.id === DEFAULT_PACKAGE_ID)!;
  for (const f of fixtures) {
    t.students.set(f.id, {
      profile: buildProfile(f, staff, now),
      package: { id: offer.id, name: offer.name, hours: offer.hours, price: offer.price },
      payments: [],
      installments: [],
      requiredDocuments: buildDocuments(f, now),
      downloadables: buildDownloadables(f, now),
    });
  }
  for (const f of fixtures.filter((f) => f.scripted)) t.lessons.push(...scriptedLessons(t, f.id, now));
  // Code status of every student; history, AFFI and today's lesson of the AAC / CS demo students.
  seedTrainingTracks(t, fixtures, now);
  // Code sessions at the client's usual times (the generated timetable then avoids their
  // instructors and registered students).
  ensureCodeSessions(t, now);
  generateLessons(t, fixtures.filter((f) => !f.scripted), now);
  // A student the instructors no longer see (M2): after the timetable, so it stays the same.
  if (!created) for (const f of fixtureOf(ARCHIVED_STUDENTS, slug) ?? []) seedArchivedStudent(t, f, offer, now);
  // Former students of the year (staff dashboard: registrations per month, licences obtained), the same way.
  if (!created) for (const f of fixtureOf(FORMER_STUDENTS, slug) ?? []) seedArchivedStudent(t, f, offer, now);
  // A late cancellation with a proof waiting for the gérant (before the payments, which cover it).
  seedLateCancellations(t, now);
  for (const f of fixtures) seedPayments(t, f, now);
  // Children followed by a parent account: consents, proposal, payment plan (guardian.ts).
  const pay = (s: StudentRecord, date: Date, label: string, amount: number, hours: number, method: PaymentMethod) => seedPayment(t, s, date, label, amount, hours, method);
  seedGuardians(t, now, pay);
  // Students enrolled a few days ago (Théa, minor in AAC with her father's parent account): after
  // the timetable and the payments, so the rest of the demo stays the same. No lesson, no payment.
  if (!created) {
    for (const f of fixtureOf(NEW_STUDENTS, slug) ?? []) {
      const record: StudentRecord = {
        profile: buildProfile(f, staff, now),
        package: { id: offerOf(pricing, f).id, name: offerOf(pricing, f).name, hours: offerOf(pricing, f).hours, price: offerOf(pricing, f).price },
        payments: [],
        installments: [],
        requiredDocuments: buildDocuments(f, now),
        downloadables: [],
      };
      t.students.set(f.id, record);
      welcomeGuardianAsAccompagnateur(record);
    }
  }
  // Training contracts of the demo (contracts.ts): a sealed one with a signed avenant (its schedule
  // replaces the student's payments) and a draft. Before the numbering: their payments get invoices.
  seedContracts(t, now, pay);
  // The staff dashboard's student without lesson for 4 weeks (dashboard-seed.ts): after the
  // contracts, before the numbering (their payments get invoices), lessons with their own ids.
  if (!created) {
    for (const f of fixtureOf(DASHBOARD_STUDENTS, slug) ?? []) {
      t.students.set(f.id, {
        profile: buildProfile(f, staff, now),
        package: { id: offer.id, name: offer.name, hours: offer.hours, price: offer.price },
        payments: [],
        installments: [],
        requiredDocuments: buildDocuments(f, now),
        downloadables: buildDownloadables(f, now),
      });
    }
    seedDashboardStudents(t, now, pay);
  }

  // One invoice sequence per school, without gaps, in date order.
  const numbers = new Map<string, string>();
  for (const invoice of [...t.invoices].sort((a, b) => a.issuedAt.localeCompare(b.issuedAt))) {
    invoice.number = invoiceNumber(invoice.issuedAt, t.invoiceSeq++);
    numbers.set(invoice.id, invoice.number);
  }
  for (const s of t.students.values()) {
    for (const p of s.payments) p.invoiceNumber = numbers.get(p.invoiceNumber) ?? p.invoiceNumber;
    for (const i of s.installments) if (i.invoiceNumber) i.invoiceNumber = numbers.get(i.invoiceNumber) ?? i.invoiceNumber;
  }
  for (const c of t.cashEntries) c.invoiceNumber = c.invoiceNumber && (numbers.get(c.invoiceNumber) ?? c.invoiceNumber);

  // A large cash payment waiting for the gérant's validation.
  const waiting = fixtures.find((f) => !f.scripted && f.balanceDelta < 0);
  if (waiting && slug === DEFAULT_TENANT_SLUG) {
    const s = t.students.get(waiting.id)!;
    t.cashEntries.push({
      id: `cash-${waiting.id}-attente`,
      studentId: waiting.id,
      studentName: fullName(s.profile),
      amount: 600,
      method: "cheque",
      hours: 10,
      note: "Chèque à l'ordre de l'auto-école, encaissement demandé le 5 du mois.",
      createdAt: new Date(Math.min(parisTime(now, 0, 12, 5).getTime(), now.getTime() - 10 * 60_000)).toISOString(),
      createdBy: "Lucie Bernard",
      status: "a_valider",
    });
  }
  // Some upcoming lessons are still requests waiting for the instructor (a child followed by a
  // parent account already has exactly one: guardian.ts).
  for (const l of t.lessons) {
    const student = fixtures.find((f) => f.id === l.studentId);
    if (student && !student.scripted && !t.students.get(student.id)?.guardian && l.status === "confirme" && Date.parse(l.start) > now.getTime() && hash(Date.parse(l.start), l.studentId.length) % 6 === 0) {
      l.status = "a_confirmer";
      l.reservedBy = { source: "eleve", name: fullName(t.students.get(l.studentId)!.profile) };
    }
  }
  // Pedagogical instructions of the upcoming lessons.
  seedObjectives(t, now);

  // A few past changes, so the journal of the settings is not empty (a new school has no history).
  const gerant = USERS.find((u) => u.tenantSlug === slug && u.role === "gerant");
  if (gerant && !created) {
    logAudit(t, fullName(gerant), "tarifs", "Tarif horaire : 58 € → 60 €", parisTime(now, -20, 9, 12));
    logAudit(t, fullName(gerant), "regles", "Délai d'annulation gratuite : 24 h → 48 h", parisTime(now, -14, 18, 40));
  }
  // The staff planning's demo (2 Dec 2026): new motifs, « En Salle », signed and absent lessons,
  // rules (maintenance, weekly, conditional), an overdue instalment. Last, so
  // everything above stays the same.
  if (!created) seedPlanningDemo(t, gerantName, now);
  // The staff dashboard's demo (6 Dec 2026): vehicles' contrôle technique, this month's exams and
  // their results, the former students' results. Last, for the same reason.
  if (!created) seedDashboardDemo(t, now);
  if (!created) seedReminderHistoryDemo(t, now);
  return t;
}

// ---------------------------------------------------------------------------
// Balance

export function computeBalance(t: TenantState, studentId: string, now: Date): Balance {
  const s = t.students.get(studentId);
  const nowIso = now.toISOString();
  const lowThresholdHours = t.settings.rules.lowBalanceThresholdHours;
  const counted = t.lessons.filter((l) => l.studentId === studentId && countsHours(l));
  const payments = s?.payments ?? [];

  const paidAmount = payments.filter((p) => p.hours > 0).reduce((sum, p) => sum + p.amount, 0);
  const paidHours = payments.reduce((sum, p) => sum + p.hours, 0);
  const consumedHours =
    counted.filter((l) => l.status === "effectue").reduce((sum, l) => sum + l.durationHours, 0) +
    counted.reduce((sum, l) => sum + (l.chargedHours ?? 0), 0);
  // A started lesson keeps its hours until it is closed (done, absent, cancelled); a request never answered holds nothing.
  const reservedHours = counted.filter((l) => isActive(l) && (l.start > nowIso || l.status !== "a_confirmer")).reduce((sum, l) => sum + l.durationHours, 0);

  const availableHours = paidHours - consumedHours;
  const afterReservationsHours = availableHours - reservedHours;
  const toCoverHours = Math.max(0, reservedHours - availableHours);

  let state: BalanceState = "ok";
  if (!s?.package && paidHours === 0 && consumedHours === 0 && reservedHours === 0) state = "undetermined";
  else if (availableHours < 0) state = "overdrawn";
  else if (afterReservationsHours < 0) state = "uncovered";
  else if (afterReservationsHours === 0) state = "exhausted";
  else if (afterReservationsHours <= lowThresholdHours) state = "low";

  const pkg = s?.package;
  return {
    packageName: pkg?.name ?? "",
    packageHours: pkg?.hours ?? 0,
    packagePrice: pkg?.price ?? 0,
    hourlyRate: t.settings.pricing.hourlyRate,
    paidAmount,
    paidHours,
    consumedHours,
    reservedHours,
    availableHours,
    afterReservationsHours,
    toCoverHours,
    lowThresholdHours,
    state,
  };
}

// Reservations affect booking capacity, but only a debit of paid hours should trigger a message.
export function withHourBalanceChange(t: TenantState, studentId: string, now: Date, change: () => void): void {
  const before = computeBalance(t, studentId, now);
  change();
  const student = t.students.get(studentId);
  if (!student) return;
  const { availableHours, lowThresholdHours, packageHours } = computeBalance(t, studentId, now);
  if (availableHours > lowThresholdHours) {
    delete student.lowBalanceNotified;
  } else if (availableHours < before.availableHours && !student.lowBalanceNotified) {
    const remaining = formatDuration(Math.max(0, availableHours));
    const pack = packageHours > 0 ? ` sur votre forfait de ${formatDuration(packageHours)}` : "";
    notifyStudent(t, studentId, "Il vous reste peu d'heures",
      `Bonjour, il vous reste ${remaining}${pack}. Pensez à recharger votre forfait auprès de l'auto-école pour continuer à réserver vos leçons.`, now);
    student.lowBalanceNotified = true;
  }
}

// ---------------------------------------------------------------------------
// Booking control by the payments (« Contrôle selon les paiements », client video of 25 Nov 2026)
//
// Heures financées = heures du forfait × montant payé ÷ prix du forfait (H × M ÷ P). The balance
// already follows it: every payment carries the hours it finances (an instalment of the package or
// of a contract: hours × amount ÷ price, contract-rules.ts splitHours; an hour pack: its hours; the
// registration fee: none), and paidHours is their sum. The bookable hours are paid − consumed −
// reserved (Balance.afterReservationsHours): nothing is recomputed elsewhere.

/** Named on a payment or an invoice; « Formation » until a package is agreed. */
export const packageNameOf = (s: StudentRecord): string => s.package?.name ?? "Formation";

export function remainingPackageAmount(s: StudentRecord, balance: Balance): number {
  return Math.max(0, balance.packagePrice - balance.paidAmount);
}

/** A payment is still due: an unpaid instalment of the plan, or the package not fully paid. */
export function paymentDueOf(s: StudentRecord, balance: Balance): boolean {
  return s.installments.some((i) => i.status !== "payee") || remainingPackageAmount(s, balance) > 0;
}

/**
 * The credit limits what is booked, online and at the office: « Contrôle selon les paiements » with
 * « Bloquer à zéro si un paiement reste dû », a payment due, and no manual unblock by the gérant.
 */
export function creditLimits(t: TenantState, s: StudentRecord, balance: Balance): boolean {
  const control = t.settings.rules.paymentControl;
  return control.mode === "controle_paiements" && control.blockAtZeroWhenPaymentDue && paymentDueOf(s, balance) && !(control.allowManualUnblock && s.bookingUnblock);
}

/**
 * How the school's payment control applies to the student now. Blocked (no driving request from
 * the student space) when: "controle_paiements", « Bloquer à zéro si un paiement reste dû » on,
 * less than 1 h bookable, a payment due, and no manual unblock by the gérant. "sans_blocage", the
 * toggle off, or nothing left to pay: never blocked (the alert remains).
 */
export function bookingControlOf(t: TenantState, s: StudentRecord, now: Date, balance = computeBalance(t, s.profile.id, now)): StudentBookingControl {
  const control = t.settings.rules.paymentControl;
  const paymentDue = paymentDueOf(s, balance);
  const bookableHours = balance.afterReservationsHours;
  const manualUnblock = control.allowManualUnblock && s.bookingUnblock ? { ...s.bookingUnblock } : null;
  const blocked = bookableHours < 1 && creditLimits(t, s, balance);
  return {
    mode: control.mode,
    bookableHours,
    paymentDue,
    blocked,
    reason: blocked ? creditMessage(bookableHours) : null,
    alert: bookableHours <= t.settings.rules.lowBalanceThresholdHours,
    manualUnblock,
    canUnblock: control.allowManualUnblock,
  };
}

/** What the student is told when the credit blocks the booking. */
function creditMessage(after: number): string {
  return after < 0
    ? `Vos leçons réservées dépassent déjà votre crédit (${formatHours(-after)} à couvrir). Rechargez votre forfait pour réserver une nouvelle leçon.`
    : after > 0
      ? `Il vous reste ${formatHours(after)} de crédit : il faut au moins 1 h pour réserver une leçon. Rechargez votre forfait.`
      : "Votre crédit d'heures est épuisé. Rechargez votre forfait pour réserver une nouvelle leçon.";
}

/** The credit must cover a driving request of `hours` (bookingControlOf, for this duration). */
function creditCovers(t: TenantState, s: StudentRecord, balance: Balance, hours: number): boolean {
  return !creditLimits(t, s, balance) || balance.afterReservationsHours >= hours;
}

/** Instalments past their due date and not paid (« 480 € à payer »), and the oldest due date. */
export function amountDueOf(s: StudentRecord, now: Date): { amount: number; oldestDueAt: string | null } {
  const nowIso = now.toISOString();
  const overdue = s.installments.filter((i) => i.status !== "payee" && i.dueAt < nowIso).sort((a, b) => a.dueAt.localeCompare(b.dueAt));
  return { amount: overdue.reduce((sum, i) => sum + i.amount, 0), oldestDueAt: overdue[0]?.dueAt ?? null };
}

/** « Solde non renseigné »: no package and nothing paid (a student created without a formula). */
function balanceUnknown(s: StudentRecord, balance: Balance): boolean {
  return !s.package?.hours && balance.paidHours === 0 && balance.consumedHours === 0 && balance.reservedHours === 0;
}

const hoursLeft = (hours: number) => `${formatDuration(hours)} ${hours > 1 ? "restantes" : "restante"}`;

/**
 * The balance pill (R02) of the staff form and lesson sheet: an amount due first (« Solde : 480 €
 * à payer », the deficit then in `detail`), then the hours after the reservations. Code lessons
 * never consume it: it is the driving balance.
 */
export function balancePillOf(t: TenantState, s: StudentRecord, now: Date, balance = computeBalance(t, s.profile.id, now)): BalancePill {
  if (balanceUnknown(s, balance)) return { tone: "neutral", label: "Solde non renseigné" };
  const due = amountDueOf(s, now);
  const after = balance.afterReservationsHours;
  const deficit = after < 0 ? `Déficit : ${formatDuration(-after)} à couvrir` : undefined;
  if (due.amount > 0) {
    return {
      tone: "danger",
      label: `Solde : ${formatCurrency(due.amount, { round: true })} à payer`,
      detail: deficit ?? (due.oldestDueAt ? `Échéance du ${formatDate(due.oldestDueAt)}` : undefined),
    };
  }
  if (after < 0) return { tone: "danger", label: `Solde : ${formatDuration(after)}`, detail: deficit };
  if (after === 0) return { tone: "neutral", label: "Solde : 0 h" };
  const total = balance.packageHours > 0 ? ` / ${formatDuration(balance.packageHours)}` : "";
  return { tone: "success", label: `Solde : ${hoursLeft(after)}${total}` };
}

/** Lesson sheet « Crédit d'heures »: « 6 h 30 restantes / 20 h », « 1 h 30 à couvrir », « 0 h / 20 h », « Non renseigné ». */
export function creditLabelOf(s: StudentRecord, balance: Balance): string {
  if (balanceUnknown(s, balance)) return "Non renseigné";
  const after = balance.afterReservationsHours;
  const total = balance.packageHours > 0 ? ` / ${formatDuration(balance.packageHours)}` : "";
  if (after < 0) return `${formatDuration(-after)} à couvrir`;
  if (after === 0) return `0 h${total}`;
  return `${hoursLeft(after)}${total}`;
}

/**
 * « Débloquer l'élève » / « Retirer le déblocage » (gérant: the API layer checks "regles.gerer").
 * Code "deblocage_desactive" when the school's rules do not allow it. Logged (« eleves »).
 */
export function writeBookingUnblock(
  tenantSlug: string,
  actor: User,
  studentId: string,
  unblocked: boolean,
  now: Date,
): ActionResult<{ control: StudentBookingControl }> {
  const t = tenantState(tenantSlug, now);
  const s = t.students.get(studentId);
  if (!s) return { ok: false, code: "introuvable", error: "Élève introuvable." };
  if (unblocked && !t.settings.rules.paymentControl.allowManualUnblock) {
    return { ok: false, code: "deblocage_desactive", error: "Le déblocage manuel est désactivé dans les règles de réservation (Réglages)." };
  }
  const actorName = fullName(actor);
  if (unblocked && !s.bookingUnblock) {
    s.bookingUnblock = { by: actorName, at: now.toISOString() };
    logAudit(t, actorName, "eleves", `${fullName(s.profile)} : réservations débloquées par le gérant malgré le solde`, now);
  } else if (!unblocked && s.bookingUnblock) {
    delete s.bookingUnblock;
    logAudit(t, actorName, "eleves", `${fullName(s.profile)} : déblocage des réservations retiré`, now);
  }
  return { ok: true, data: { control: bookingControlOf(t, s, now) } };
}

// ---------------------------------------------------------------------------
// Rules engine (P9, R04): shared by the student booking, the staff planning (planning-staff.ts)
// and the instructor flows that create or move lessons.

/** What a booking takes up, for the checks. */
export type BookingCandidate = {
  start: number;
  end: number;
  /** Null: code alone in the classroom (« En Salle »), only the student's slot is booked. */
  instructorId: string | null;
  vehicleId: string | null;
  /** Null or "": no student yet (the staff form checks the resources first). */
  studentId: string | null;
  /** The lesson being edited or moved (it does not conflict with itself). */
  ignoreLessonId?: string;
  /** Exceptions of the unavailability rules: the booking's office, place and licence category. */
  office?: string | null;
  meetingPoint?: string | null;
  licence?: string | null;
  /** A driving motif (Conduite, Examen blanc): counts in the student's daily driving cap. */
  driving?: boolean;
  /** Other occurrences of the same series, not saved yet: they count for overlaps and the cap. */
  pending?: Array<{ start: number; end: number; instructorId: string | null; vehicleId: string | null; driving: boolean }>;
};

const rangeOf = (start: string | number, end: string | number) =>
  `de ${formatTime(new Date(start).toISOString())} à ${formatTime(new Date(end).toISOString())}`;

/** Daily driving cap of a student, hours (R04; 2 h when the school has not set it). */
export function maxDrivingHoursPerDay(t: TenantState): number {
  return t.settings.rules.booking.maxDrivingHoursPerDay ?? 2;
}

/** Driving hours of a student on a Paris day: active and done lessons (not cancelled, absent or « À replanifier »). */
export function drivingHoursOn(t: TenantState, studentId: string, day: string, ignoreLessonId?: string): number {
  return t.lessons
    .filter(
      (l) =>
        l.id !== ignoreLessonId &&
        l.studentId === studentId &&
        (isActive(l) || l.status === "effectue") &&
        isDriving(l) &&
        dayKey(l.start) === day,
    )
    .reduce((sum, l) => sum + l.durationHours, 0);
}

/**
 * The resource findings of a booking, ready to display: overlaps with the active lessons of the
 * same instructor, vehicle or student (end = start is fine), code sessions, unavailability rules
 * and leaves (with their exceptions), and the student's daily driving cap. All blocking: the staff
 * planning has no « Forcer » (P2); only the instructor sync screens may force (planning.forcer).
 */
export function resourceIssues(t: TenantState, c: BookingCandidate): PlanningIssue[] {
  const issues: PlanningIssue[] = [];
  const seen = new Set<string>();
  const add = (issue: PlanningIssue) => {
    if (seen.has(issue.message)) return;
    seen.add(issue.message);
    issues.push(issue);
  };
  const instructorName = (id: string) => {
    const i = t.staff.instructors.find((x) => x.id === id);
    return i ? fullName(i) : "Le moniteur";
  };
  const studentId = c.studentId || null;
  const studentName = studentId ? (() => {
    const p = t.students.get(studentId)?.profile;
    return p ? fullName(p) : "L'élève";
  })() : "";

  const busy = [
    ...t.lessons
      .filter((l) => l.id !== c.ignoreLessonId && occupies(l) && overlaps(l, c.start, c.end))
      .map((l) => ({ start: Date.parse(l.start), end: Date.parse(l.end), instructorId: l.instructor?.id ?? null, vehicleId: l.vehicle?.id ?? null, studentId: l.studentId })),
    ...(c.pending ?? [])
      .filter((p) => p.start < c.end && p.end > c.start)
      .map((p) => ({ ...p, studentId })),
  ];
  for (const b of busy) {
    const range = rangeOf(b.start, b.end);
    if (c.instructorId && b.instructorId === c.instructorId) {
      add({
        kind: "conflit",
        blocking: true,
        message: `${instructorName(c.instructorId)} a déjà un rendez-vous ${range}.`,
        resource: { kind: "moniteur", id: c.instructorId },
        resolution: "moniteur",
      });
    } else if (studentId && b.studentId === studentId) {
      add({
        kind: "conflit",
        blocking: true,
        message: `${studentName} a déjà un rendez-vous ${range}.`,
        resource: { kind: "eleve", id: studentId },
        resolution: "horaire",
      });
    }
    if (c.vehicleId && b.vehicleId === c.vehicleId) {
      const v = t.staff.vehicles.find((x) => x.id === c.vehicleId);
      add({
        kind: "conflit",
        blocking: true,
        message: `${v ? `Le véhicule ${v.label}` : "Le véhicule"} est déjà réservé ${range}.`,
        resource: { kind: "vehicule", id: c.vehicleId },
        resolution: "vehicule",
      });
    }
  }
  // Code sessions: the instructor teaching one, or the student registered to one, is busy.
  for (const message of codeSessionConflicts(t, { start: c.start, end: c.end, instructorId: c.instructorId ?? "", studentId: studentId ?? "" })) {
    add({ kind: "conflit", blocking: true, message, resolution: "horaire" });
  }
  const profile = studentId ? t.students.get(studentId)?.profile : undefined;
  for (const issue of unavailabilityIssues(t, {
    start: c.start,
    end: c.end,
    instructorId: c.instructorId,
    vehicleId: c.vehicleId,
    office: c.office ?? profile?.office ?? null,
    meetingPoint: c.meetingPoint ?? null,
    licence: c.licence ?? (profile ? licenceCategoryOf(profile) : null),
  })) {
    add(issue);
  }
  if (c.driving && studentId) {
    const day = dayKey(new Date(c.start).toISOString());
    const cap = maxDrivingHoursPerDay(t);
    const pendingHours = (c.pending ?? [])
      .filter((p) => p.driving && dayKey(new Date(p.start).toISOString()) === day)
      .reduce((sum, p) => sum + (p.end - p.start) / HOUR_MS, 0);
    const total = drivingHoursOn(t, studentId, day, c.ignoreLessonId) + pendingHours + (c.end - c.start) / HOUR_MS;
    // An edit that adds no hour to the day (another instructor, another vehicle) is never refused for it.
    if (total > Math.max(cap, drivingHoursOn(t, studentId, day)) + 1e-9) {
      add({
        kind: "plafond",
        blocking: true,
        message: `Plafond de conduite : l'élève aurait ${formatDuration(total)} de conduite le ${formatDateLong(new Date(c.start).toISOString()).toLowerCase()} (${formatDuration(cap)} max par jour).`,
        resource: { kind: "eleve", id: studentId },
        occurrence: day,
        resolution: "horaire",
      });
    }
  }
  return issues;
}

/** The old candidate of the student booking and the instructor flows. */
type Candidate = {
  start: number;
  end: number;
  instructorId: string;
  vehicleId: string | null;
  studentId: string;
  ignoreLessonId?: string;
  driving?: boolean;
  office?: string | null;
};

/** Ready-to-display reasons why a lesson cannot take place on this range (empty when it can). */
export function findConflicts(t: TenantState, c: Candidate): string[] {
  return resourceIssues(t, { ...c, instructorId: c.instructorId || null }).filter((i) => i.blocking).map((i) => i.message);
}

// ---------------------------------------------------------------------------
// Student reads

export function readProfile(userId: string, now: Date): StudentProfile {
  return studentContext(userId, now).s.profile;
}

export function readLessons(userId: string, now: Date): Lesson[] {
  const { t } = studentContext(userId, now);
  return lessonsForFamily(t, userId);
}

/** A student's lessons as they and their parents read them: the team's motifs, notes and movements stay at the school. */
export function lessonsForFamily(t: TenantState, studentId: string): Lesson[] {
  return t.lessons
    .filter((l) => l.studentId === studentId)
    .sort((a, b) => a.start.localeCompare(b.start))
    .map((l) => ({ ...l, history: undefined, regularizations: undefined, excused: l.excused && { at: l.excused.at, by: l.excused.by } }));
}

export function readBalance(userId: string, now: Date): Balance {
  const { t } = studentContext(userId, now);
  return computeBalance(t, userId, now);
}

export function readAvailableSlots(userId: string, now: Date): Slot[] {
  const { t, s } = studentContext(userId, now);
  const rules = t.settings.rules.booking;
  const restricted = rules.restrictedToReferent || s.profile.restrictedToReferent;
  const instructors = restricted ? [s.profile.referentInstructor] : t.staff.instructors;
  const earliest = now.getTime() + rules.minNoticeHours * HOUR_MS;
  const gearbox = gearboxOf(s.profile);
  const slots: Slot[] = [];

  for (let day = 1; day <= 14; day++) {
    const weekday = parisWeekday(now, day);
    if (weekday === 0) continue;
    const hours = weekday === 6 ? GENERATED_HOURS.saturday : GENERATED_HOURS.weekday;
    for (const instructor of instructors) {
      for (const hour of hours) {
        const start = parisTime(now, day, hour);
        const end = start.getTime() + 2 * HOUR_MS;
        if (start.getTime() < earliest) continue;
        const vehicle = freeVehicle(t, gearbox, start.getTime(), end);
        if (!vehicle) continue;
        const candidate = { start: start.getTime(), end, instructorId: instructor.id, vehicleId: vehicle.id, studentId: userId, driving: true };
        if (findConflicts(t, candidate).length > 0) continue;
        slots.push({
          id: `${instructor.id}_${start.toISOString()}`,
          start: start.toISOString(),
          end: new Date(end).toISOString(),
          durationHours: 2,
          instructor,
          meetingPoint: t.staff.meetingPoints[instructor.id],
        });
      }
    }
  }
  return slots.sort((a, b) => a.start.localeCompare(b.start) || a.instructor.lastName.localeCompare(b.instructor.lastName));
}

export function readInvoices(userId: string, now: Date): Invoice[] {
  const { t } = studentContext(userId, now);
  return t.invoices
    .filter((i) => i.studentId === userId)
    .map(publicInvoice)
    .sort((a, b) => b.issuedAt.localeCompare(a.issuedAt));
}

export function readPayments(userId: string, now: Date): Payment[] {
  return [...studentContext(userId, now).s.payments].sort((a, b) => b.date.localeCompare(a.date));
}

export function readInstallments(userId: string, now: Date): Installment[] {
  const nowIso = now.toISOString();
  return studentContext(userId, now).s.installments.map((i) =>
    i.status === "a_venir" && i.dueAt < nowIso ? { ...i, status: "en_retard" as const } : i,
  );
}

/** Booking rules of the student's auto-école. */
export function readBookingRules(userId: string, now: Date): BookingRules {
  return studentContext(userId, now).t.settings.rules.booking;
}

export function readHourPacks(userId: string, now: Date): HourPack[] {
  return studentContext(userId, now).t.settings.pricing.hourPacks;
}

export function readRequiredDocuments(userId: string, now: Date): RequiredDocument[] {
  const { s } = studentContext(userId, now);
  return s.requiredDocuments.map((d) => ({ ...d, claimedAt: claimsOf(s.journal, d.id).at(-1)?.at ?? undefined }));
}

export function readDownloadables(userId: string, now: Date): DownloadableDocument[] {
  return studentContext(userId, now).s.downloadables;
}

export function readDeletionRequest(userId: string, now: Date): string | null {
  return studentContext(userId, now).s.deletionRequestedAt ?? null;
}

// ---------------------------------------------------------------------------
// Student booking requests: week grid of the referent instructor

/** Opening hours of the lessons (start of the first hour, end of the last one). Closed on Sunday. */
export const OPENING = { weekday: { from: 8, to: 20 }, saturday: { from: 8, to: 13 } };
/** Weeks open to requests, the current one included. */
const BOOKABLE_WEEKS = 4;
const REQUEST_DURATIONS = [1, 1.5, 2];
const REQUESTABLE_TYPES: LessonType[] = ["conduite", "code"];

function openingOf(key: string) {
  const weekday = weekdayOf(key);
  if (weekday === 0) return null;
  return weekday === 6 ? OPENING.saturday : OPENING.weekday;
}

/** Driving and code lessons the student requested or booked in the Paris week starting `weekStart`. */
function bookedInWeek(t: TenantState, studentId: string, weekStart: string, ignoreLessonId?: string) {
  const lessons = t.lessons.filter(
    (l) =>
      l.id !== ignoreLessonId &&
      l.studentId === studentId &&
      REQUESTABLE_TYPES.includes(l.type) &&
      isActive(l) &&
      parisWeekKey(new Date(l.start)) === weekStart,
  );
  return { lessons: lessons.length, hours: lessons.reduce((sum, l) => sum + l.durationHours, 0) };
}

/** Moments of the day by start hour (DayMoment): before 12:00, from 12:00 to 17:00, from 17:00. */
const MOMENT_HOURS: Record<DayMoment, { from: number; to: number }> = {
  matin: { from: 0, to: 12 },
  "apres-midi": { from: 12, to: 17 },
  soir: { from: 17, to: 24 },
};
const inMoment = (hour: number, moment: DayMoment | null) =>
  !moment || (hour >= MOMENT_HOURS[moment].from && hour < MOMENT_HOURS[moment].to);
const REQUEST_HOURS = Array.from({ length: OPENING.weekday.to - OPENING.weekday.from }, (_, i) => OPENING.weekday.from + i);

/** Instructors a student may request a lesson from: only the referent when booking is limited to them. */
function bookableInstructors(t: TenantState, s: StudentRecord): { instructors: Instructor[]; restricted: boolean } {
  const restricted = t.settings.rules.booking.restrictedToReferent || s.profile.restrictedToReferent;
  const referent = s.profile.referentInstructor;
  if (restricted) return { instructors: [referent], restricted };
  return { instructors: t.staff.instructors.some((i) => i.id === referent.id) ? t.staff.instructors : [referent, ...t.staff.instructors], restricted };
}

/**
 * State of one cell of a student's booking grid: can a lesson of `hours` start at `hour` on
 * `date`? The same rules as writeRequestLesson (opening hours, notice, conflicts, a free vehicle).
 */
function requestCellState(
  t: TenantState,
  userId: string,
  c: { instructor: Instructor; type: LessonRequestInput["type"]; gearbox: Vehicle["gearbox"]; earliest: number },
  date: string,
  hour: number,
  hours: number,
): WeekSlotState {
  const opening = openingOf(date);
  if (!opening || hour < opening.from || hour + hours > opening.to) return "ferme";
  const start = parisDateTime(date, hour).getTime();
  const end = start + hours * HOUR_MS;
  if (start < c.earliest) return "passe";
  if (
    findConflicts(t, { start, end, instructorId: c.instructor.id, vehicleId: null, studentId: userId, driving: c.type === "conduite" }).length > 0 ||
    (c.type === "conduite" && !freeVehicle(t, c.gearbox, start, end))
  ) {
    return "pris";
  }
  return "libre";
}

const clampWeek = (week: string, first: string, last: string) => (week < first ? first : week > last ? last : week);

/**
 * One week (Monday to Saturday) of an instructor's agenda, hour by hour, for a driving or a code
 * lesson. `weekStart` is clamped to the bookable weeks; null means the current week. Without
 * filters: the referent's week, every hour, 1 h cells.
 */
export function readBookingWeek(
  userId: string,
  weekStart: string | null,
  type: LessonRequestInput["type"],
  now: Date,
  filters: BookingFilters = { instructorId: null, moment: null, durationHours: null },
): BookingWeek {
  const { t, s } = studentContext(userId, now);
  const rules = t.settings.rules.booking;
  const firstWeekStart = parisWeekKey(now);
  const lastWeekStart = addDays(firstWeekStart, 7 * (BOOKABLE_WEEKS - 1));
  const week = clampWeek(weekStart ? mondayOf(weekStart) : firstWeekStart, firstWeekStart, lastWeekStart);

  const allowed = bookableInstructors(t, s).instructors;
  const instructor = allowed.find((i) => i.id === filters.instructorId) ?? s.profile.referentInstructor;
  const cell = { instructor, type, gearbox: gearboxOf(s.profile), earliest: now.getTime() + rules.minNoticeHours * HOUR_MS };
  const duration = filters.durationHours && REQUEST_DURATIONS.includes(filters.durationHours) ? filters.durationHours : 1;
  const hours = REQUEST_HOURS.filter((hour) => inMoment(hour, filters.moment));

  const days = Array.from({ length: 6 }, (_, index) => {
    const date = addDays(week, index);
    const slots = hours.map((hour) => ({
      start: parisDateTime(date, hour).toISOString(),
      state: requestCellState(t, userId, cell, date, hour, duration),
    }));
    return { date, slots };
  });

  return {
    now: now.toISOString(),
    weekStart: week,
    instructor,
    hours: hours.map((h) => `${String(h).padStart(2, "0")}:00`),
    days,
    booked: bookedInWeek(t, userId, week),
    rules,
    firstWeekStart,
    lastWeekStart,
  };
}

/**
 * The student's booking grid with its filters (instructor, moment of the day, duration), the
 * instructors they may book and, when the week has no free cell, the next free one.
 */
export function readBookingSearch(
  userId: string,
  weekStart: string | null,
  type: LessonRequestInput["type"],
  filters: BookingFilters,
  now: Date,
): BookingSearch {
  const { t, s } = studentContext(userId, now);
  const { instructors, restricted } = bookableInstructors(t, s);
  const instructorId = instructors.some((i) => i.id === filters.instructorId) ? filters.instructorId : null;
  const durationHours = filters.durationHours && REQUEST_DURATIONS.includes(filters.durationHours) ? filters.durationHours : null;
  const applied: BookingFilters = { instructorId, moment: filters.moment, durationHours };
  const week = readBookingWeek(userId, weekStart, type, now, applied);

  const hasFree = (w: BookingWeek) => w.days.some((d) => d.slots.some((slot) => slot.state === "libre"));
  let nextFree: BookingSearch["nextFree"] = null;
  if (!hasFree(week)) {
    for (let next = addDays(week.weekStart, 7); next <= week.lastWeekStart && !nextFree; next = addDays(next, 7)) {
      const later = readBookingWeek(userId, next, type, now, applied);
      const slot = later.days.flatMap((d) => d.slots).find((cell) => cell.state === "libre");
      if (slot) nextFree = { start: slot.start, weekStart: next };
    }
  }

  return {
    ...week,
    filters: { ...applied, instructorId: week.instructor.id },
    instructors,
    referentId: s.profile.referentInstructor.id,
    restrictedToReferent: restricted,
    nextFree,
  };
}

// ---------------------------------------------------------------------------
// Student booking: month calendar of 1-hour driving slots (client feedback of 18 Nov 2026)

/** Same wording as the read-only mutations (subscription-status.ts): it reaches students too. */
const READ_ONLY_BOOKING =
  "L'espace en ligne est temporairement en lecture seule : aucune réservation n'est possible pour le moment. Pour toute demande, contactez votre auto-école.";
const CODE_REQUIRED =
  "Votre auto-école demande d'avoir obtenu le code de la route (ETG) avant de réserver une leçon de conduite. Inscrivez-vous aux cours de code en salle pour le préparer.";

/**
 * Starting evaluation required by the school (rule requireValidatedEvaluation) and not validated
 * yet: the block code and what the student is told, or null when they may book.
 */
function evaluationBlock(
  t: TenantState,
  s: StudentRecord,
  now: Date,
): { code: Extract<BookingBlockCode, "evaluation_a_realiser" | "evaluation_a_signer" | "evaluation_en_attente">; message: string } | null {
  if (!t.settings.rules.booking.requireValidatedEvaluation || readPaperEvaluation(t.slug, s.profile.id, now)) return null;
  const status = readEvaluationStatus(t.slug, s.profile.id, now);
  switch (status) {
    case "validee":
      return null;
    case "a_realiser":
      return {
        code: "evaluation_a_realiser",
        message:
          "Votre auto-école demande une évaluation de départ validée avant la première leçon. Passez-la depuis votre espace : elle permet d'estimer le nombre d'heures dont vous aurez besoin.",
      };
    case "terminee":
      return {
        code: "evaluation_a_signer",
        message:
          "Votre évaluation de départ est terminée : il reste à signer votre fiche d'évaluation. L'auto-école la validera ensuite, et vous pourrez réserver vos leçons dès sa validation.",
      };
    case "signee":
      return {
        code: "evaluation_en_attente",
        message:
          "Votre fiche d'évaluation est signée : l'auto-école doit encore la valider après une mise en situation pratique. Vous pourrez réserver vos leçons dès sa validation.",
      };
  }
}

/** Why the student cannot book a driving lesson at all, in the order the student has to solve it; null when they can. */
function bookingBlock(t: TenantState, s: StudentRecord, balance: Balance, now: Date): BookingMonth["blocked"] {
  if (t.subscription.status === "lecture_seule" || t.subscription.status === "suspendu") {
    return { code: "lecture_seule", message: READ_ONLY_BOOKING };
  }
  const suspended = trainingSuspension(s);
  if (suspended) return { code: "formation_suspendue", message: suspended.error };
  const evaluation = evaluationBlock(t, s, now);
  if (evaluation) return evaluation;
  if (t.settings.rules.booking.requireTheoryExam && !trackOf(s).codeObtainedAt) return { code: "code_requis", message: CODE_REQUIRED };
  // The school's payment control (« Contrôle selon les paiements »).
  const control = bookingControlOf(t, s, now, balance);
  if (control.blocked) return { code: "credit_epuise", message: control.reason ?? creditMessage(balance.afterReservationsHours) };
  return null;
}

/** Meeting point of a lesson booked at one of the school's offices: the agency's address for the main one. */
export function officeMeetingPoint(t: TenantState, office: string): string {
  return t.settings.offices[0] === office && t.staff.agency ? t.staff.agency : `Agence ${office}`;
}

const MONTH_KEY = /^\d{4}-(0[1-9]|1[0-2])$/;
const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/;

/** A real calendar day "YYYY-MM-DD" (addDays normalizes "2026-02-31" to March, so it would differ). */
function isDayKey(value: string | null): value is string {
  return value !== null && DAY_KEY.test(value) && addDays(value, 0) === value;
}

/** Days of the month "YYYY-MM", in order. */
function daysOfMonth(month: string): string[] {
  const days: string[] = [];
  for (let day = `${month}-01`; day.startsWith(month); day = addDays(day, 1)) days.push(day);
  return days;
}

type MonthContext = {
  t: TenantState;
  userId: string;
  instructorId: string;
  gearbox: Vehicle["gearbox"];
  /** Minimum notice: no slot starts before this instant. */
  earliest: number;
  today: string;
  /** Last day of the bookable window (Sunday of the last bookable week). */
  lastDay: string;
  /** The student's weekly quota is reached in the week starting on this Monday. */
  quotaFull: (weekStart: string) => boolean;
};

type BookingDay = { state: BookingDayState; slots: Array<{ start: string; end: string }> };

/**
 * One day of the month calendar: free 1-hour driving slots of the instructor, with exactly the
 * checks of writeRequestLesson (opening hours, notice, window, weekly quota, instructor's lessons,
 * leaves and code sessions, the student's own lessons and code sessions, a free vehicle).
 */
function bookingDay(c: MonthContext, date: string): BookingDay {
  if (date < c.today) return { state: "passe", slots: [] };
  if (date > c.lastDay) return { state: "hors_periode", slots: [] };
  const opening = openingOf(date);
  if (!opening) return { state: "ferme", slots: [] };
  const quotaFull = c.quotaFull(mondayOf(date));
  const slots: BookingDay["slots"] = [];
  let open = false;
  for (let hour = opening.from; hour + 1 <= opening.to; hour++) {
    const start = parisDateTime(date, hour).getTime();
    if (start < c.earliest) continue;
    open = true;
    if (quotaFull) continue;
    const end = start + HOUR_MS;
    if (findConflicts(c.t, { start, end, instructorId: c.instructorId, vehicleId: null, studentId: c.userId, driving: true }).length > 0) continue;
    if (!freeVehicle(c.t, c.gearbox, start, end)) continue;
    slots.push({ start: new Date(start).toISOString(), end: new Date(end).toISOString() });
  }
  if (!open) return { state: "passe", slots };
  return { state: slots.length > 0 ? "libre" : "complet", slots };
}

/**
 * Section 1 of /eleve/planning: one month of the free 1-hour driving slots of an instructor the
 * student may book (the referent by default), the selected day's slots, the credit, the weekly
 * quota and, when the student cannot book at all, why (`blocked`). The window is the one of the
 * week grid (BOOKABLE_WEEKS weeks from the current one); the month navigation stops at it.
 */
export function readBookingMonth(userId: string, query: BookingMonthQuery, now: Date): BookingMonth {
  const { t, s } = studentContext(userId, now);
  const rules = t.settings.rules.booking;
  const today = dayKey(now.toISOString());
  const firstWeekStart = parisWeekKey(now);
  const lastWeekStart = addDays(firstWeekStart, 7 * (BOOKABLE_WEEKS - 1));
  const lastDay = addDays(lastWeekStart, 6);
  const firstMonth = today.slice(0, 7);
  const lastMonth = lastDay.slice(0, 7);

  const { instructors, restricted } = bookableInstructors(t, s);
  const instructor = instructors.find((i) => i.id === query.instructorId) ?? s.profile.referentInstructor;
  const offices = t.settings.offices;
  const office = [query.office, s.profile.office].find((o): o is string => o !== null && offices.includes(o)) ?? offices[0] ?? s.profile.office;

  const quotaByWeek = new Map<string, boolean>();
  const quotaFull = (weekStart: string) => {
    let full = quotaByWeek.get(weekStart);
    if (full === undefined) {
      const booked = bookedInWeek(t, userId, weekStart);
      full = booked.lessons + 1 > rules.maxLessonsPerWeek || booked.hours + 1 > rules.maxHoursPerWeek;
      quotaByWeek.set(weekStart, full);
    }
    return full;
  };
  const context: MonthContext = {
    t,
    userId,
    instructorId: instructor.id,
    gearbox: gearboxOf(s.profile),
    earliest: now.getTime() + rules.minNoticeHours * HOUR_MS,
    today,
    lastDay,
    quotaFull,
  };
  const evaluated = new Map<string, BookingDay>();
  const evaluate = (date: string) => {
    let day = evaluated.get(date);
    if (!day) {
      day = bookingDay(context, date);
      evaluated.set(date, day);
    }
    return day;
  };

  const clampMonth = (m: string) => (m < firstMonth ? firstMonth : m > lastMonth ? lastMonth : m);
  const requestedDate = isDayKey(query.date) ? query.date : null;
  let month: string;
  if (query.month !== null && MONTH_KEY.test(query.month)) month = clampMonth(query.month);
  else if (requestedDate) month = clampMonth(requestedDate.slice(0, 7));
  else {
    let firstFree: string | null = null;
    for (let date = today; date <= lastDay && !firstFree; date = addDays(date, 1)) {
      if (evaluate(date).state === "libre") firstFree = date;
    }
    month = firstFree ? firstFree.slice(0, 7) : firstMonth;
  }

  const days = daysOfMonth(month).map((date) => {
    const { state, slots } = evaluate(date);
    return { date, state, freeCount: slots.length };
  });
  const requested = requestedDate ? days.find((d) => d.date === requestedDate) : undefined;
  const selectedDate =
    requested && (requested.state === "libre" || requested.state === "complet")
      ? requested.date
      : (days.find((d) => d.state === "libre")?.date ?? null);

  const quotaFullWeeks: string[] = [];
  for (let week = firstWeekStart; week <= lastWeekStart; week = addDays(week, 7)) if (quotaFull(week)) quotaFullWeeks.push(week);
  const balance = computeBalance(t, userId, now);

  return {
    now: now.toISOString(),
    month,
    firstMonth,
    lastMonth,
    instructor,
    instructors,
    referentId: s.profile.referentInstructor.id,
    restrictedToReferent: restricted,
    offices,
    office,
    days,
    selectedDate,
    slots: selectedDate ? evaluate(selectedDate).slots : [],
    credit: { availableHours: balance.afterReservationsHours, state: balance.state },
    weekBooked: bookedInWeek(t, userId, mondayOf(selectedDate ?? today)),
    quotaFullWeeks,
    rules,
    blocked: bookingBlock(t, s, balance, now),
  };
}

/**
 * Books a lesson with the referent instructor, or with another instructor of the school when
 * booking is not limited to the referent ("moniteur_non_autorise" otherwise). It is created as
 * "a_confirmer": staff must review the request; it holds the slot and reserves the hours at once.
 * `input.office` (one of the school's offices) sets the meeting point.
 * Codes: "invalide", "moniteur_non_autorise", "evaluation_requise", "code_requis",
 * "solde_insuffisant" (driving lessons: the credit after reservations must cover the duration
 * while the payment control blocks — « Contrôle selon les paiements », a payment due, no manual
 * unblock: see bookingControlOf), "creneau_indisponible", "delai", "hors_periode", "quota_rdv",
 * "quota_heures", "formation_suspendue".
 *
 * Double booking: the real API runs every check below and the insert in one transaction that
 * locks the instructor's, the vehicles' and the student's rows (SELECT … FOR UPDATE), so two
 * students clicking the last slot at the same instant cannot both get it. The mock is
 * single-threaded: nothing can interleave between the checks and the push.
 */
export function writeRequestLesson(userId: string, input: BookingRequestInput, now: Date): ActionResult<{ lesson: Lesson }> {
  const { t, s } = studentContext(userId, now);
  const suspended = trainingSuspension(s);
  if (suspended) return suspended;
  const rules = t.settings.rules.booking;
  const start = Date.parse(input.start);
  if (!REQUESTABLE_TYPES.includes(input.type) || !REQUEST_DURATIONS.includes(input.durationHours) || Number.isNaN(start)) {
    return { ok: false, code: "invalide", error: "Cette demande n'est pas valide. Choisissez un créneau dans l'agenda." };
  }
  const office = input.office ?? null;
  if (office !== null && !t.settings.offices.includes(office)) {
    return { ok: false, code: "invalide", error: "Cette agence n'existe pas. Choisissez une agence de la liste." };
  }
  // The referent by default; another instructor only when booking is not limited to the referent.
  const bookable = bookableInstructors(t, s);
  const instructor = input.instructorId
    ? bookable.instructors.find((i) => i.id === input.instructorId)
    : s.profile.referentInstructor;
  if (!instructor) {
    return {
      ok: false,
      code: "moniteur_non_autorise",
      error: bookable.restricted
        ? "Votre auto-école limite vos demandes à votre moniteur référent. Choisissez un créneau dans son agenda."
        : "Ce moniteur ne prend pas de demandes en ligne. Choisissez un autre moniteur.",
    };
  }
  // Prerequisites of a driving lesson (school rules), then the credit: no « pay later » for students.
  if (input.type === "conduite") {
    const evaluation = evaluationBlock(t, s, now);
    if (evaluation) return { ok: false, code: "evaluation_requise", error: evaluation.message };
    if (rules.requireTheoryExam && !trackOf(s).codeObtainedAt) return { ok: false, code: "code_requis", error: CODE_REQUIRED };
    const balance = computeBalance(t, userId, now);
    if (!creditCovers(t, s, balance, input.durationHours)) {
      return {
        ok: false,
        code: "solde_insuffisant",
        error: `Votre crédit ne couvre pas cette leçon de ${formatHours(input.durationHours)} (${formatHours(Math.max(0, balance.afterReservationsHours))} disponible). Rechargez votre forfait pour la réserver.`,
      };
    }
  }
  const end = start + input.durationHours * HOUR_MS;
  const date = dayKey(input.start);
  const opening = openingOf(date);
  const startMinutes = parisMinutes(input.start);
  const endMinutes = startMinutes + input.durationHours * 60;
  if (!opening || startMinutes % 30 !== 0 || startMinutes < opening.from * 60 || endMinutes > opening.to * 60) {
    return { ok: false, code: "creneau_indisponible", error: "Ce créneau est en dehors des horaires de l'auto-école." };
  }
  if (start < now.getTime() + rules.minNoticeHours * HOUR_MS) {
    return { ok: false, code: "delai", error: `Les demandes se font au moins ${rules.minNoticeHours} h avant la leçon.` };
  }
  const week = parisWeekKey(new Date(start));
  if (week > addDays(parisWeekKey(now), 7 * (BOOKABLE_WEEKS - 1))) {
    return { ok: false, code: "hors_periode", error: `Les demandes sont ouvertes sur les ${BOOKABLE_WEEKS} prochaines semaines.` };
  }

  const phone = findTenantBySlug(t.slug)?.phone;
  const callAgency = phone ? `appelez le secrétariat au ${phone}` : "appelez le secrétariat";
  const booked = bookedInWeek(t, userId, week);
  if (booked.lessons + 1 > rules.maxLessonsPerWeek) {
    return {
      ok: false,
      code: "quota_rdv",
      error: `Votre quota de ${rules.maxLessonsPerWeek} rendez-vous par semaine est atteint. Choisissez une autre semaine ou ${callAgency}.`,
    };
  }
  if (booked.hours + input.durationHours > rules.maxHoursPerWeek) {
    return {
      ok: false,
      code: "quota_heures",
      error: `Cette demande dépasse votre maximum de ${formatHours(rules.maxHoursPerWeek)} par semaine (${formatHours(booked.hours)} déjà demandées). Choisissez une durée plus courte, une autre semaine, ou ${callAgency}.`,
    };
  }

  const vehicle = input.type === "conduite" ? freeVehicle(t, gearboxOf(s.profile), start, end) : null;
  const unavailable = { ok: false as const, code: "creneau_indisponible", error: "Ce créneau n'est plus libre. Choisissez-en un autre." };
  if (input.type === "conduite" && !vehicle) return unavailable;
  const conflicts = findConflicts(t, {
    start,
    end,
    instructorId: instructor.id,
    vehicleId: vehicle?.id ?? null,
    studentId: userId,
    driving: input.type === "conduite",
    office: office ?? s.profile.office,
  });
  if (conflicts.length > 0) return unavailable;

  const lesson = newLesson(t, {
    studentId: userId,
    type: input.type,
    status: "a_confirmer",
    start: new Date(start),
    hours: input.durationHours,
    instructor,
    vehicle,
    meetingPoint: office !== null ? officeMeetingPoint(t, office) : vehicle ? undefined : t.staff.agency,
  });
  t.lessons.push(lesson);
  return { ok: true, data: { lesson } };
}

/**
 * « Je confirme ce nouvel horaire »: the student acknowledges the new time of a lesson the staff
 * moved (« Déplacé » until then). Idempotent. Code "introuvable" when there is nothing to acknowledge.
 */
export function writeAcknowledgeReschedule(userId: string, lessonId: string, now: Date): ActionResult<{ lesson: Lesson }> {
  const { t } = studentContext(userId, now);
  const lesson = t.lessons.find((l) => l.id === lessonId && l.studentId === userId);
  if (!lesson?.rescheduled || !isActive(lesson) || lesson.end <= now.toISOString()) {
    return { ok: false, code: "introuvable", error: "Ce rendez-vous n'a pas de nouvel horaire à confirmer." };
  }
  lesson.rescheduled = { ...lesson.rescheduled, acknowledgedAt: lesson.rescheduled.acknowledgedAt ?? now.toISOString() };
  return { ok: true, data: { lesson } };
}

/** "Je suis prêt(e)": the student confirms they will attend an upcoming confirmed lesson. */
export function writeReadyForLesson(userId: string, lessonId: string, now: Date): ActionResult<{ lesson: Lesson }> {
  const { t } = studentContext(userId, now);
  const lesson = t.lessons.find((l) => l.id === lessonId && l.studentId === userId);
  if (!lesson || lesson.start <= now.toISOString() || (lesson.status !== "confirme" && lesson.status !== "attente_paiement")) {
    return { ok: false, code: "introuvable", error: "Cette leçon n'attend plus de confirmation de présence." };
  }
  lesson.studentReadyAt ??= now.toISOString();
  return { ok: true, data: { lesson } };
}

// ---------------------------------------------------------------------------
// Student mutations

/**
 * Staff-side cancellation (planning, instructor's no-show): a late one is charged when the school's
 * rule lateCancellationCharged is on, a no-show always. Records `cancellation` (by "ecole"),
 * except for a no-show, which keeps `noShow` only.
 */
function cancel(t: TenantState, target: Lesson, now: Date, options: { noShow?: boolean } = {}) {
  const late = now.toISOString() > target.freeCancellationUntil;
  const request = target.status === "a_confirmer";
  const charged =
    countsHours(target) &&
    target.status === "confirme" &&
    (options.noShow || (late && t.settings.rules.booking.lateCancellationCharged));
  const chargedHours = charged ? target.durationHours : 0;
  withHourBalanceChange(t, target.studentId, now, () => {
    target.status = "annule";
    target.chargedHours = chargedHours || undefined;
  });
  target.noShow = options.noShow || undefined;
  target.cancellation = options.noShow ? undefined : { at: now.toISOString(), by: "ecole", late: late && !request };
  return { late, chargedHours };
}

const JUSTIFICATION_REASONS: LateCancellationReason[] = ["medical", "convocation", "autre"];
const JUSTIFICATION_FILE = /\.(pdf|jpe?g|png)$/i;
const JUSTIFICATION_COMMENT_MAX = 500;

/**
 * Cancellation by the student (« Annuler la leçon »), Δt = start − now against the lesson's free
 * cancellation deadline (freeCancellationUntil = start − freeCancellationHours):
 * - a request still "a_confirmer" is always withdrawn for free (`request`);
 * - in time: cancelled (`cancellation.late` false), nothing charged, the slot is free again;
 * - late, for a confirmed driving lesson or mock exam, as the school's rule lateCancellationPolicy says:
 *   "blocage" → code "delai_depasse" (the message names the deadline and the agency's phone);
 *   "justificatif" → code "justificatif_requis" without `justification`; with it, cancelled with
 *   the proof waiting for the gérant (`pendingReview`): the hours stay charged until accepted.
 *   A late cancellation that costs nothing (code lesson, lesson waiting for payment) goes through.
 * The instructor is told in every case (the real API sends a push / SMS; the mock does nothing).
 * Other codes: "introuvable", "deja_annulee", "a_replanifier" (the school re-plans it: contact the
 * agency), "invalide" (fieldErrors reason, comment, fileName).
 */
export function writeCancelLesson(
  userId: string,
  lessonId: string,
  now: Date,
  justification?: LateCancellationJustificationInput,
): ActionResult<{ late: boolean; chargedHours: number; request: boolean; pendingReview: boolean }> {
  const { t } = studentContext(userId, now);
  const target = t.lessons.find((l) => l.id === lessonId && l.studentId === userId);
  if (!target || target.start <= now.toISOString()) {
    return { ok: false, code: "introuvable", error: "Cette leçon ne peut plus être annulée." };
  }
  if (target.status === "a_replanifier") {
    // Taken out of the planning by an unavailability of the school: the school proposes a new time
    // (the student's space offers no cancellation either, reservations/model.ts lessonCancelMode).
    const phone = findTenantBySlug(t.slug)?.phone;
    return {
      ok: false,
      code: "a_replanifier",
      error: `L'auto-école replanifie cette leçon et vous propose bientôt un nouvel horaire. Pour l'annuler, contactez l'agence${phone ? ` au ${phone}` : ""}.`,
    };
  }
  if (!isActive(target)) {
    return { ok: false, code: "deja_annulee", error: "Cette leçon est déjà annulée." };
  }
  const at = now.toISOString();
  const free = (late: boolean, request: boolean) => {
    target.status = "annule";
    target.chargedHours = undefined;
    target.noShow = undefined;
    target.cancellation = { at, by: "eleve", late };
    return { ok: true as const, data: { late, chargedHours: 0, request, pendingReview: false } };
  };
  if (target.status === "a_confirmer") return free(false, true);

  const late = now.getTime() >= Date.parse(target.freeCancellationUntil);
  const chargeable = countsHours(target) && target.status === "confirme";
  if (!late || !chargeable) return free(late, false);

  const noticeHours = Math.round((Date.parse(target.start) - Date.parse(target.freeCancellationUntil)) / HOUR_MS);
  const deadline = `${formatDateLong(target.freeCancellationUntil).toLowerCase()} à ${formatTime(target.freeCancellationUntil)}`;
  if (t.settings.rules.booking.lateCancellationPolicy === "blocage") {
    const phone = findTenantBySlug(t.slug)?.phone;
    return {
      ok: false,
      code: "delai_depasse",
      error: `Délai d'annulation de ${formatHours(noticeHours)} dépassé (annulation en ligne possible jusqu'au ${deadline}) : contactez l'agence${phone ? ` au ${phone}` : ""}.`,
    };
  }
  if (!justification) {
    return {
      ok: false,
      code: "justificatif_requis",
      error: `Le délai d'annulation de ${formatHours(noticeHours)} est dépassé (il courait jusqu'au ${deadline}). Pour annuler, déclarez votre absence avec un justificatif (certificat médical, convocation…) : l'heure reste due tant que l'auto-école ne l'a pas accepté.`,
    };
  }

  const reason = justification.reason;
  const comment = typeof justification.comment === "string" ? justification.comment.trim() : "";
  const fileName = typeof justification.fileName === "string" ? (justification.fileName.split(/[\\/]/).pop() ?? "").trim() : "";
  const fieldErrors: Record<string, string> = {};
  if (!JUSTIFICATION_REASONS.includes(reason)) fieldErrors.reason = "Choisissez le motif de votre absence.";
  if (comment.length > JUSTIFICATION_COMMENT_MAX) fieldErrors.comment = `Le commentaire fait ${JUSTIFICATION_COMMENT_MAX} caractères au plus.`;
  else if (reason === "autre" && !comment) fieldErrors.comment = "Précisez le motif de votre absence.";
  if (!fileName || fileName.length > 150 || !JUSTIFICATION_FILE.test(fileName)) {
    fieldErrors.fileName = "Joignez votre justificatif : un fichier PDF, JPG ou PNG de 5 Mo au plus.";
  }
  if (Object.keys(fieldErrors).length > 0) {
    return { ok: false, code: "invalide", error: "Vérifiez les champs signalés.", fieldErrors };
  }

  withHourBalanceChange(t, userId, now, () => {
    target.status = "annule";
    target.chargedHours = target.durationHours;
  });
  target.noShow = undefined;
  target.cancellation = {
    at,
    by: "eleve",
    late: true,
    justification: { reason, comment, fileName, uploadedAt: at, decision: "en_attente" },
  };
  return { ok: true, data: { late: true, chargedHours: target.durationHours, request: false, pendingReview: true } };
}

// ---------------------------------------------------------------------------
// Late cancellations with a proof, no-shows: the gérant's tasks

function reviewOf(t: TenantState, lesson: Lesson, justification: NonNullable<NonNullable<Lesson["cancellation"]>["justification"]>): LateCancellationReview {
  const p = t.students.get(lesson.studentId)?.profile;
  return {
    lessonId: lesson.id,
    student: { id: lesson.studentId, firstName: p?.firstName ?? "Élève", lastName: p?.lastName ?? "" },
    lesson,
    justification,
  };
}

/** Late cancellations declared with a proof: the ones waiting for a decision first, then the latest. */
export function readLateCancellationReviews(tenantSlug: string, now: Date): LateCancellationReview[] {
  const t = tenantState(tenantSlug, now);
  const reviews: LateCancellationReview[] = [];
  for (const l of t.lessons) {
    const justification = l.cancellation?.justification;
    if (justification) reviews.push(reviewOf(t, l, justification));
  }
  const pending = (r: LateCancellationReview) => (r.justification.decision === "en_attente" ? 0 : 1);
  return reviews.sort((a, b) => pending(a) - pending(b) || b.justification.uploadedAt.localeCompare(a.justification.uploadedAt));
}

/**
 * The gérant accepts the proof (the charged hours are re-credited) or refuses it (they stay due).
 * Logged in the audit journal. Codes: "introuvable", "deja_traitee", "invalide".
 */
export function writeReviewLateCancellation(
  tenantSlug: string,
  lessonId: string,
  decision: "acceptee" | "refusee",
  actorName: string,
  now: Date,
): ActionResult<{ review: LateCancellationReview }> {
  const t = tenantState(tenantSlug, now);
  const lesson = t.lessons.find((l) => l.id === lessonId);
  const cancellation = lesson?.cancellation;
  const justification = cancellation?.justification;
  if (!lesson || !cancellation || !justification) return { ok: false, code: "introuvable", error: "Ce justificatif est introuvable." };
  if (justification.decision !== "en_attente") return { ok: false, code: "deja_traitee", error: "Ce justificatif a déjà été traité." };
  if (decision !== "acceptee" && decision !== "refusee") return { ok: false, code: "invalide", error: "Décision inconnue." };

  const hours = lesson.chargedHours ?? 0;
  const decided = { ...justification, decision, decidedAt: now.toISOString(), decidedBy: actorName };
  lesson.cancellation = { ...cancellation, justification: decided };
  if (decision === "acceptee") {
    withHourBalanceChange(t, lesson.studentId, now, () => {
      lesson.chargedHours = undefined;
    });
  }

  const p = t.students.get(lesson.studentId)?.profile;
  const when = `${formatDateLong(lesson.start).toLowerCase()} à ${formatTime(lesson.start)}`;
  const outcome =
    decision === "acceptee"
      ? `accepté, ${formatHours(hours)} ${hours > 1 ? "recréditées" : "recréditée"}`
      : `refusé, ${formatHours(hours)} ${hours > 1 ? "restent dues" : "reste due"}`;
  logAudit(t, actorName, "eleves", `Justificatif d'annulation tardive de ${p ? fullName(p) : "l'élève"} (leçon du ${when}) : ${outcome}`, now);
  return { ok: true, data: { review: reviewOf(t, lesson, decided) } };
}

/** No-shows recorded over the last `days` days (instructor or agency), latest first. */
export function readRecentNoShows(tenantSlug: string, now: Date, days = 7): NoShowNotice[] {
  const t = tenantState(tenantSlug, now);
  const from = now.getTime() - days * 24 * HOUR_MS;
  return t.lessons
    .filter((l) => l.noShow && Date.parse(l.start) >= from && Date.parse(l.start) <= now.getTime())
    .sort((a, b) => b.start.localeCompare(a.start))
    .map((lesson) => {
      const p = t.students.get(lesson.studentId)?.profile;
      return {
        lessonId: lesson.id,
        student: { id: lesson.studentId, firstName: p?.firstName ?? "Élève", lastName: p?.lastName ?? "" },
        lesson,
      };
    });
}

/**
 * Next number of the school's single invoice sequence, shared by the payment invoices above and
 * the invoices of the Administratif module (administratif.ts): continuous, without gaps. The
 * caller dates the invoice no earlier than the last one, so the sequence stays chronological.
 */
export function allocateInvoiceNumber(t: TenantState, issuedAt: string): string {
  return invoiceNumber(issuedAt, t.invoiceSeq++);
}

/** `issued`: the invoice already asking for this money (« facture d'acompte »); without it, the payment gets its own. */
export function recordPayment(
  t: TenantState,
  studentId: string,
  now: Date,
  label: string,
  amount: number,
  hours: number,
  method: PaymentMethod,
  issued?: string,
): Invoice {
  const s = t.students.get(studentId)!;
  const issuedAt = now.toISOString();
  const number = issued ?? allocateInvoiceNumber(t, issuedAt);
  const key = issued ? `${issued}-${s.payments.length + 1}` : t.invoiceSeq - 1;
  const invoice = { id: `inv-${t.slug}-${key}`, studentId, number, label, amount, issuedAt, status: "payee" as const };
  if (!issued) t.invoices.push(invoice);
  withHourBalanceChange(t, studentId, now, () => {
    s.payments.push({ id: `pay-${t.slug}-${key}`, date: issuedAt, amount, method, hours, invoiceNumber: number });
  });
  // Booked lessons that were waiting for payment become confirmed once covered.
  let covered = computeBalance(t, studentId, now).availableHours;
  for (const l of t.lessons
    .filter((l) => l.studentId === studentId && countsHours(l) && isActive(l) && l.start > issuedAt)
    .sort((a, b) => a.start.localeCompare(b.start))) {
    covered -= l.durationHours;
    if (l.status === "attente_paiement" && covered >= 0) l.status = "confirme";
  }
  return publicInvoice(invoice);
}

/**
 * Money received for an instalment, whoever takes it: payment, hours, and the invoice it settles (the
 * « facture d'acompte » when one was issued for it). After a part payment, what is left keeps its id
 * and its due date.
 */
export function settleInstallment(
  t: TenantState,
  s: StudentRecord,
  installment: Installment,
  now: Date,
  method: PaymentMethod,
  {
    label = `${packageNameOf(s)} · ${installment.label}`,
    amount = installment.amount,
    hours = shareOfHours(installment, amount),
  }: { label?: string; amount?: number; hours?: number } = {},
): Invoice {
  const left = Math.round((installment.amount - amount) * 100) / 100;
  const part = left <= 0 ? "" : installment.depositInvoice ? " (en partie)" : " (acompte)";
  const invoice = recordPayment(t, s.profile.id, now, `${label}${part}`, amount, hours, method, installment.depositInvoice);
  const paid = { status: "payee" as const, paidAt: now.toISOString(), paidMethod: method, invoiceNumber: invoice.number };
  if (!part) {
    Object.assign(installment, paid);
    return invoice;
  }
  s.installments.push({ ...installment, id: `${installment.id}-${s.payments.at(-1)!.id}`, label: `${installment.label}${part}`, amount, hours, ...paid });
  Object.assign(installment, { amount: left, hours: Math.max(0, Math.round((installment.hours - hours) * 100) / 100) });
  return invoice;
}

/** Hours that go with a part of an instalment. */
export function shareOfHours({ amount: whole, hours }: Installment, amount: number): number {
  return amount >= whole ? hours : Math.round((hours * amount * 100) / whole) / 100;
}

export function writePurchasePack(
  userId: string,
  packId: string,
  method: PaymentMethod,
  now: Date,
): ActionResult<{ invoice: Invoice }> {
  const { t } = studentContext(userId, now);
  const pack = t.settings.pricing.hourPacks.find((p) => p.id === packId);
  if (!pack) return { ok: false, code: "introuvable", error: "Cette offre n'existe plus." };
  return { ok: true, data: { invoice: recordPayment(t, userId, now, pack.label, pack.price, pack.hours, method) } };
}

export function writePayInstallment(
  userId: string,
  installmentId: string,
  method: PaymentMethod,
  now: Date,
): ActionResult<{ invoice: Invoice }> {
  const { t, s } = studentContext(userId, now);
  const installment = s.installments.find((i) => i.id === installmentId);
  if (!installment || installment.status === "payee") {
    return { ok: false, code: "introuvable", error: "Cette échéance est déjà réglée." };
  }
  return { ok: true, data: { invoice: settleInstallment(t, s, installment, now, method) } };
}

export function writeContactDetails(
  userId: string,
  input: Pick<StudentProfile, "email" | "phone" | "phoneSecondary" | "address">,
  now: Date,
): ActionResult<{ profile: StudentProfile }> {
  const { s } = studentContext(userId, now);
  s.profile = { ...s.profile, ...input, address: mergeAddress(s.profile.address, input.address) };
  return { ok: true, data: { profile: s.profile } };
}

export function writeDeletionRequest(userId: string, now: Date): ActionResult {
  const { s } = studentContext(userId, now);
  s.deletionRequestedAt ??= now.toISOString();
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Staff reads (gérant / assistante). Rights are checked by src/lib/api/gestion.ts.

const FREE_SLOT_MAX_DAYS = 31;
const FREE_SLOT_LIMIT = 150;
const FREE_SLOT_DURATIONS = [1, 1.5, 2];

/** Vehicle for a free slot: null when none is needed, undefined when none is free. */
function freeSlotVehicle(t: TenantState, filter: string, gearbox: Vehicle["gearbox"] | null, start: number, end: number) {
  if (filter === "aucun") return null;
  if (filter === "manuelle" || filter === "automatique") return freeVehicle(t, filter, start, end) ?? undefined;
  if (filter === "tous") {
    const gearboxes: Vehicle["gearbox"][] = gearbox ? [gearbox] : ["manuelle", "automatique"];
    for (const g of gearboxes) {
      const vehicle = freeVehicle(t, g, start, end);
      if (vehicle) return vehicle;
    }
    return undefined;
  }
  // A given vehicle: findConflicts says whether it is busy.
  return t.staff.vehicles.find((v) => v.id === filter);
}

/**
 * Staff "Trouver un créneau": hourly starts within the opening hours where an instructor (and the
 * vehicle asked for, and the student if given) is free for the whole duration. Uses the same
 * rules engine as writeCreateLesson (leaves and unavailability rules, lessons, vehicles, and the
 * student's daily driving cap for a driving lesson), so a listed slot can be booked.
 */
export function readFreeSlots(tenantSlug: string, query: FreeSlotQuery, now: Date): FreeSlotResult {
  const t = tenantState(tenantSlug, now);
  const today = dayKey(now.toISOString());
  const from = query.from < today ? today : query.from;
  const lastDay = addDays(from, FREE_SLOT_MAX_DAYS - 1);
  const to = query.to > lastDay ? lastDay : query.to < from ? from : query.to;
  const durationHours = FREE_SLOT_DURATIONS.includes(query.durationHours) ? query.durationHours : 2;
  const student = query.studentId ? t.students.get(query.studentId) : undefined;
  const chosen = t.staff.instructors.find((i) => i.id === query.instructorId);
  const instructors = chosen ? [chosen] : t.staff.instructors;
  const vehicle =
    ["tous", "aucun", "manuelle", "automatique"].includes(query.vehicle) || t.staff.vehicles.some((v) => v.id === query.vehicle)
      ? query.vehicle
      : "tous";
  const applied: FreeSlotQuery = {
    instructorId: chosen?.id ?? null,
    from,
    to,
    durationHours,
    vehicle,
    moment: query.moment,
    studentId: student ? student.profile.id : null,
  };

  const slots: FreeSlot[] = [];
  let truncated = false;
  for (let date = from; date <= to && !truncated; date = addDays(date, 1)) {
    const opening = openingOf(date);
    if (!opening) continue;
    for (let hour = opening.from; hour + durationHours <= opening.to && !truncated; hour++) {
      if (!inMoment(hour, query.moment)) continue;
      const start = parisDateTime(date, hour).getTime();
      if (start <= now.getTime()) continue;
      const end = start + durationHours * HOUR_MS;
      const slotVehicle = freeSlotVehicle(t, vehicle, student ? gearboxOf(student.profile) : null, start, end);
      if (slotVehicle === undefined) continue;
      for (const instructor of instructors) {
        const candidate = {
          start,
          end,
          instructorId: instructor.id,
          vehicleId: slotVehicle?.id ?? null,
          studentId: student?.profile.id ?? "",
          // With a vehicle, the slot is for a driving lesson (writeCreateLesson books "conduite"):
          // the student's daily driving cap applies; office and licence come from the student.
          driving: Boolean(student && slotVehicle),
        };
        if (findConflicts(t, candidate).length > 0) continue;
        if (slots.length === FREE_SLOT_LIMIT) {
          truncated = true;
          break;
        }
        slots.push({ start: new Date(start).toISOString(), end: new Date(end).toISOString(), instructor, vehicle: slotVehicle });
      }
    }
  }
  return { now: now.toISOString(), query: applied, slots, truncated };
}

/**
 * The instructor's week strip: for 7 days from `weekStart`, the lessons that are not cancelled
 * (requests included, as in "Ma journée") and whether a leave covers part of the day.
 */
export function readInstructorWeek(tenantSlug: string, instructorId: string, weekStart: string, now: Date): InstructorWeekDay[] {
  const t = tenantState(tenantSlug, now);
  return Array.from({ length: 7 }, (_, index) => {
    const date = addDays(weekStart, index);
    const start = parisDateTime(date).getTime();
    const end = parisDateTime(addDays(date, 1)).getTime();
    return {
      date,
      lessons: t.lessons.filter((l) => l.instructor?.id === instructorId && occupies(l) && dayKey(l.start) === date).length,
      onLeave: instructorUnavailable(t, instructorId, start, end),
    };
  });
}

export function studentRowOf(t: TenantState, record: StudentRecord, now: Date, balance: Balance): StudentRow {
  const { profile: p, requiredDocuments: docs } = record;
  const nowIso = now.toISOString();
  const next = t.lessons
    .filter((l) => l.studentId === p.id && isActive(l) && l.start > nowIso)
    .sort((a, b) => a.start.localeCompare(b.start))[0];
  const count = (status: DocumentStatus) => docs.filter((d) => d.status === status).length;
  const contract = readStudentContractSummary(t, p.id, now);
  return {
    id: p.id,
    firstName: p.firstName,
    lastName: p.lastName,
    neph: p.neph,
    phone: p.phone,
    email: p.email,
    office: p.office,
    isMinor: p.isMinor,
    training: p.training,
    phase: phaseOf(record),
    referent: p.referentInstructor?.id ? p.referentInstructor : null,
    nextInstructor: next?.instructor ?? null,
    balance: {
      paidHours: balance.paidHours,
      state: balance.state,
      afterReservationsHours: balance.afterReservationsHours,
      toCoverHours: balance.toCoverHours,
    },
    documents: {
      total: docs.length,
      validated: count("valide"),
      toReview: count("en_verification"),
      missing: count("manquant"),
      refused: count("refuse"),
    },
    nextLesson: next?.start ?? null,
    archived: p.archived,
    isNew: contract.state === "a_creer" && now.getTime() - Date.parse(p.enrolledAt) < 7 * 24 * HOUR_MS,
    contract,
  };
}

export function readStudentRows(tenantSlug: string, now: Date): StudentRow[] {
  const t = tenantState(tenantSlug, now);
  return [...t.students.values()]
    .map((s) => studentRowOf(t, s, now, computeBalance(t, s.profile.id, now)))
    .sort((a, b) => a.lastName.localeCompare(b.lastName, "fr"));
}

export function readStudentFile(tenantSlug: string, studentId: string, now: Date): StudentFile | null {
  const t = tenantState(tenantSlug, now);
  const s = t.students.get(studentId);
  if (!s) return null;
  const nowIso = now.toISOString();
  const lessons = t.lessons.filter((l) => l.studentId === studentId).sort((a, b) => a.start.localeCompare(b.start));
  const upcoming = lessons.filter((l) => l.start > nowIso && isActive(l));
  const history = lessons.filter((l) => !(l.start > nowIso && isActive(l))).reverse();
  const balance = computeBalance(t, studentId, now);
  const completedDriving = lessons.filter((lesson) => lesson.status === "effectue" && countsHours(lesson));
  const completed = lessons.filter((lesson) => lesson.status === "effectue");
  const noShows = lessons.filter((lesson) => lesson.noShow).length;
  const attendedOrMissed = completed.length + noShows;
  const monthCursor = new Date(`${dayKey(nowIso).slice(0, 7)}-01T12:00:00Z`);
  const hoursByMonth = Array.from({ length: 6 }, (_, index) => {
    const month = new Date(Date.UTC(monthCursor.getUTCFullYear(), monthCursor.getUTCMonth() - (5 - index), 15));
    const key = `${month.getUTCFullYear()}-${String(month.getUTCMonth() + 1).padStart(2, "0")}`;
    return {
      month: new Intl.DateTimeFormat("fr-FR", { month: "short", timeZone: "UTC" }).format(month).replace(".", ""),
      hours: completedDriving
        .filter((lesson) => dayKey(lesson.start).slice(0, 7) === key)
        .reduce((sum, lesson) => sum + lesson.durationHours, 0),
    };
  });
  return {
    now: nowIso,
    profile: s.profile,
    balance,
    upcoming,
    history,
    documents: s.requiredDocuments,
    payments: [...s.payments].sort((a, b) => b.date.localeCompare(a.date)),
    invoices: t.invoices.filter((invoice) => invoice.studentId === studentId).sort((a, b) => b.issuedAt.localeCompare(a.issuedAt)),
    installments: [...s.installments].sort((a, b) => a.dueAt.localeCompare(b.dueAt)),
    internalNotes: [...(s.internalNotes ?? [])].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    communications: readStudentMessages(tenantSlug, studentId, now),
    reminders: readStudentReminderHistory(tenantSlug, studentId, now),
    stats: {
      lastLesson: history.find((l) => l.status === "effectue") ?? null,
      nextLesson: upcoming[0] ?? null,
      noShows,
      completedLessons: completed.length,
      completedHours: completedDriving.reduce((sum, lesson) => sum + lesson.durationHours, 0),
      cancellations: lessons.filter((lesson) => lesson.status === "annule" && !lesson.noShow && !lesson.excused).length,
      lateCancellations: lessons.filter((lesson) => lesson.status === "annule" && lesson.cancellation?.late).length,
      attendanceRate: attendedOrMissed > 0 ? Math.round((completed.length / attendedOrMissed) * 100) : null,
      hoursByMonth,
    },
    contract: readStudentContractSummary(t, studentId, now),
    bookingControl: bookingControlOf(t, s, now, balance),
  };
}

/** Students that can be picked in a form (not archived), sorted by last name. */
export function readStudentChoices(tenantSlug: string, now: Date): Array<{ id: string; name: string; gearbox: Vehicle["gearbox"] }> {
  const t = tenantState(tenantSlug, now);
  return [...t.students.values()]
    .filter((s) => !s.profile.archived)
    .sort((a, b) => a.profile.lastName.localeCompare(b.profile.lastName, "fr"))
    .map((s) => ({ id: s.profile.id, name: `${s.profile.lastName} ${s.profile.firstName}`, gearbox: gearboxOf(s.profile) }));
}

/** Cash entries of the current Paris day, latest first. */
export function readCashDay(
  tenantSlug: string,
  now: Date,
): { now: string; threshold: number; hourlyRate: number; entries: CashEntry[] } {
  const t = tenantState(tenantSlug, now);
  const dayStart = parisTime(now, 0, 0).getTime();
  const dayEnd = parisTime(now, 1, 0).getTime();
  return {
    now: now.toISOString(),
    threshold: t.settings.rules.cashValidationThreshold,
    hourlyRate: t.settings.pricing.hourlyRate,
    entries: t.cashEntries
      .filter((c) => Date.parse(c.createdAt) >= dayStart && Date.parse(c.createdAt) < dayEnd)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
  };
}

// ---------------------------------------------------------------------------
// Staff mutations

export type LessonInput = {
  studentId: string;
  type: LessonType;
  /** Null: code alone in the classroom (« En Salle »). */
  instructorId: string | null;
  /** null: no vehicle (code lesson). "auto": first free vehicle with the student's gearbox. */
  vehicleId: string | null | "auto";
  start: string;
  durationHours: number;
  /** Every motif, principal first (default `[type]`). */
  motifs?: LessonType[];
  adminTopic?: AdminTopic;
  /** Default: the instructor's meeting point with a vehicle, the agency otherwise. */
  meetingPoint?: string;
  office?: string;
  licence?: string;
  /** Full name of the staff member (history « Création »). */
  createdBy?: string;
  /** Default "confirme" ("attente_paiement" when the hours are not covered). */
  status?: "confirme" | "a_confirmer";
};

function resolveVehicle(
  t: TenantState,
  input: Pick<LessonInput, "vehicleId" | "type" | "studentId" | "motifs">,
  start: number,
  end: number,
  ignoreLessonId?: string,
): Vehicle | null | undefined {
  if (!motifNeeds(motifsOf(input)).vehicle || input.vehicleId === null) return null;
  if (input.vehicleId === "auto") {
    const gearbox = gearboxOf(t.students.get(input.studentId)!.profile);
    return freeVehicle(t, gearbox, start, end, ignoreLessonId) ?? t.staff.vehicles.find((v) => v.gearbox === gearbox);
  }
  return t.staff.vehicles.find((v) => v.id === input.vehicleId);
}

/**
 * Creates a lesson (instructor Bureau and sync screens, RdvPermis; the staff planning's form goes
 * through planning-staff.ts). Same rules engine as every entry point (resourceIssues). Code
 * "conflit" lists the conflicts in `error`; `force` saves anyway (the API only allows it with
 * "planning.forcer", which the staff planning no longer offers).
 */
export function writeCreateLesson(
  tenantSlug: string,
  input: LessonInput,
  now: Date,
  options: { force?: boolean } = {},
): ActionResult<{ lesson: Lesson; pendingPayment: boolean }> {
  const t = tenantState(tenantSlug, now);
  const record = t.students.get(input.studentId);
  if (!record) return { ok: false, code: "introuvable", error: "Élève introuvable." };
  // Not even forced: the legal guardian's withdrawal of the RGPD consent stops the training.
  const suspended = trainingSuspension(record);
  if (suspended) return suspended;
  // Principal first (a driving motif when there is one): `type` is what every space reads.
  const motifs = orderMotifs(input.motifs && input.motifs.length > 0 ? input.motifs : [input.type]);
  const needs = motifNeeds(motifs);
  const instructor = input.instructorId ? t.staff.instructors.find((i) => i.id === input.instructorId) : null;
  if (input.instructorId && !instructor) return { ok: false, code: "introuvable", error: "Moniteur introuvable." };
  if (!instructor && needs.instructor) return { ok: false, code: "introuvable", error: "Moniteur introuvable." };
  const start = Date.parse(input.start);
  if (Number.isNaN(start)) return { ok: false, code: "date_invalide", error: "Date ou heure invalide." };
  if (start <= now.getTime()) return { ok: false, code: "date_passee", error: "Ce créneau est déjà passé." };
  const end = start + input.durationHours * HOUR_MS;
  const vehicle = resolveVehicle(t, { ...input, motifs }, start, end);
  if (vehicle === undefined) return { ok: false, code: "introuvable", error: "Véhicule introuvable." };

  const conflicts = resourceIssues(t, {
    start,
    end,
    instructorId: instructor?.id ?? null,
    vehicleId: vehicle?.id ?? null,
    studentId: input.studentId,
    office: input.office ?? record.profile.office,
    meetingPoint: input.meetingPoint ?? null,
    licence: input.licence ?? licenceCategoryOf(record.profile),
    driving: needs.driving,
  })
    .filter((i) => i.blocking)
    .map((i) => i.message);
  if (conflicts.length > 0 && !options.force) return { ok: false, code: "conflit", error: conflicts.join("\n") };

  const pendingPayment = needs.countsHours && computeBalance(t, input.studentId, now).afterReservationsHours - input.durationHours < 0;
  const status = input.createdBy ? "confirme" : input.status === "a_confirmer" ? "a_confirmer" : pendingPayment ? "attente_paiement" : "confirme";
  const lesson = newLesson(t, {
    studentId: input.studentId,
    type: motifs[0],
    status,
    start: new Date(start),
    hours: input.durationHours,
    instructor: instructor ?? null,
    vehicle,
    meetingPoint: input.meetingPoint,
  });
  if (motifs.length > 1 || input.motifs) lesson.motifs = [...motifs];
  if (input.adminTopic && motifs.includes("administration")) lesson.adminTopic = input.adminTopic;
  if (input.office) lesson.office = input.office;
  if (input.licence) lesson.licence = input.licence;
  if (input.createdBy) {
    lesson.createdBy = input.createdBy;
    lesson.reservedBy = agencyReservation(t, input.createdBy);
    lesson.history = [{ at: now.toISOString(), by: input.createdBy, action: "creation", detail: "Rendez-vous créé." }];
  }
  t.lessons.push(lesson);
  return { ok: true, data: { lesson, pendingPayment } };
}

/**
 * Moves a lesson (old drag and drop of the planning). Same rules engine as writeCreateLesson; the
 * staff planning now uses planning-staff.ts (writeMoveLessonByStaff).
 */
export function writeMoveLesson(
  tenantSlug: string,
  lessonId: string,
  move: { start: string; instructorId: string | null },
  now: Date,
  options: { force?: boolean } = {},
): ActionResult<{ lesson: Lesson }> {
  const t = tenantState(tenantSlug, now);
  const lesson = t.lessons.find((l) => l.id === lessonId);
  if (!lesson || !isActive(lesson)) return { ok: false, code: "introuvable", error: "Ce RDV ne peut plus être déplacé." };
  const instructor = move.instructorId ? t.staff.instructors.find((i) => i.id === move.instructorId) : null;
  if (move.instructorId && !instructor) return { ok: false, code: "introuvable", error: "Moniteur introuvable." };
  if (!instructor && motifNeeds(motifsOf(lesson)).instructor) return { ok: false, code: "introuvable", error: "Moniteur introuvable." };
  const start = Date.parse(move.start);
  if (Number.isNaN(start)) return { ok: false, code: "date_invalide", error: "Date ou heure invalide." };
  if (start <= now.getTime()) return { ok: false, code: "date_passee", error: "Ce créneau est déjà passé." };
  const end = start + lesson.durationHours * HOUR_MS;

  // Keep the vehicle when it is free, otherwise take another one with the same gearbox.
  let vehicle = lesson.vehicle;
  if (vehicle) {
    const current = vehicle;
    const busy =
      t.lessons.some((l) => l.id !== lesson.id && occupies(l) && l.vehicle?.id === current.id && overlaps(l, start, end)) ||
      vehicleUnavailable(t, current.id, start, end);
    if (busy) vehicle = freeVehicle(t, current.gearbox, start, end, lesson.id) ?? current;
  }

  const conflicts = resourceIssues(t, {
    start,
    end,
    instructorId: instructor?.id ?? null,
    vehicleId: vehicle?.id ?? null,
    studentId: lesson.studentId,
    ignoreLessonId: lesson.id,
    office: lesson.office ?? null,
    meetingPoint: lesson.meetingPoint,
    licence: lesson.licence ?? null,
    driving: isDriving(lesson),
  })
    .filter((i) => i.blocking)
    .map((i) => i.message);
  if (conflicts.length > 0 && !options.force) return { ok: false, code: "conflit", error: conflicts.join("\n") };

  applyMove(t, lesson, { start, end, instructor: instructor ?? null, vehicle }, now);
  return { ok: true, data: { lesson } };
}

/**
 * Writes a new time / instructor / vehicle on a lesson. A confirmed lesson moved to another time
 * shows « Déplacé » to the student until they acknowledge it; the time they last knew is kept
 * while they have not (moved back: nothing to say).
 */
export function applyMove(
  t: TenantState,
  lesson: Lesson,
  move: { start: number; end: number; instructor: Instructor | null; vehicle: Vehicle | null },
  now: Date,
): void {
  const instructorChanged = (lesson.instructor?.id ?? null) !== (move.instructor?.id ?? null);
  const startIso = new Date(move.start).toISOString();
  if (startIso !== lesson.start && (lesson.status === "confirme" || lesson.status === "attente_paiement")) {
    const unseen = lesson.rescheduled && lesson.rescheduled.acknowledgedAt === null ? lesson.rescheduled : null;
    const previousStart = unseen?.previousStart ?? lesson.start;
    const previousEnd = unseen?.previousEnd ?? lesson.end;
    lesson.rescheduled =
      previousStart === startIso ? undefined : { previousStart, previousEnd, at: now.toISOString(), acknowledgedAt: null };
    // « Je suis prêt(e) » was given for the old time.
    lesson.studentReadyAt = undefined;
  }
  lesson.start = startIso;
  lesson.end = new Date(move.end).toISOString();
  lesson.durationHours = (move.end - move.start) / HOUR_MS;
  // Another instructor: the link the previous replacement received no longer opens this lesson.
  if (instructorChanged) withdrawAccess(t, lesson.id, "moniteur", now);
  if (instructorChanged && lesson.instructor) lesson.initialInstructor ??= { id: lesson.instructor.id, name: fullName(lesson.instructor) };
  lesson.instructor = move.instructor;
  lesson.vehicle = move.vehicle;
  if (instructorChanged && move.vehicle && move.instructor && !lesson.office) {
    lesson.meetingPoint = t.staff.meetingPoints[move.instructor.id] ?? lesson.meetingPoint;
  }
  lesson.freeCancellationUntil = freeCancellationUntil(t, lesson.studentId, move.start);
}

/** "effectue" (only once started) or "annule" (a no-show is charged like a late cancellation). */
export function writeLessonStatus(
  tenantSlug: string,
  lessonId: string,
  status: "effectue" | "annule",
  now: Date,
  options: { noShow?: boolean } = {},
): ActionResult<{ chargedHours: number }> {
  const t = tenantState(tenantSlug, now);
  const lesson = t.lessons.find((l) => l.id === lessonId);
  if (!lesson || !isActive(lesson)) return { ok: false, code: "introuvable", error: "Ce RDV n'est plus modifiable." };
  if (status === "effectue") {
    if (lesson.status === "a_confirmer") {
      return { ok: false, code: "a_confirmer", error: "Confirmez d'abord la demande de l'élève." };
    }
    if (lesson.start > now.toISOString()) {
      return { ok: false, code: "pas_commence", error: "Une leçon ne peut être marquée effectuée qu'une fois commencée." };
    }
    withHourBalanceChange(t, lesson.studentId, now, () => {
      lesson.status = "effectue";
    });
    return { ok: true, data: { chargedHours: 0 } };
  }
  const { chargedHours } = cancel(t, lesson, now, options);
  return { ok: true, data: { chargedHours } };
}

/**
 * Confirms a student's request (it becomes "confirme", or "attente_paiement" when the balance does
 * not cover it) or refuses it (cancelled, nothing charged).
 */
export function writeReviewLessonRequest(
  tenantSlug: string,
  lessonId: string,
  decision: "accepte" | "refuse",
  now: Date,
): ActionResult<{ lesson: Lesson }> {
  const t = tenantState(tenantSlug, now);
  const lesson = t.lessons.find((l) => l.id === lessonId);
  if (!lesson || lesson.status !== "a_confirmer") {
    return { ok: false, code: "deja_traitee", error: "Cette demande a déjà été traitée." };
  }
  if (decision === "refuse") {
    lesson.status = "annule";
    return { ok: true, data: { lesson } };
  }
  const suspended = trainingSuspension(t.students.get(lesson.studentId));
  if (suspended) return suspended;
  const covered = !countsHours(lesson) || computeBalance(t, lesson.studentId, now).afterReservationsHours >= 0;
  lesson.status = covered ? "confirme" : "attente_paiement";
  return { ok: true, data: { lesson } };
}

/**
 * Records a payment taken at the agency. Above the threshold, it waits for someone with
 * "caisse.valider" (the hours and the invoice only come once validated).
 */
export function readOpenInstallments(tenantSlug: string, now: Date): Record<string, Installment[]> {
  return Object.fromEntries([...tenantState(tenantSlug, now).students.values()].flatMap((s) => {
    const open = s.installments.filter((i) => i.status !== "payee").sort((a, b) => a.dueAt.localeCompare(b.dueAt));
    return open.length > 0 ? [[s.profile.id, open.map((i) => ({ ...i }))]] : [];
  }));
}

const INSTALLMENT_CLOSED = { ok: false as const, code: "echeance", error: "Cette échéance est déjà réglée, ou il reste moins que ce montant à payer dessus. Vérifiez l'échéancier de l'élève." };

/** The instalment of a cash entry can still take its amount (or the entry is for hours or fees). */
function installmentOpen(s: StudentRecord, { installmentId, amount }: Pick<CashEntry, "installmentId" | "amount">): boolean {
  return !installmentId || s.installments.some((i) => i.id === installmentId && i.status !== "payee" && Math.round(amount * 100) <= Math.round(i.amount * 100));
}

/** Money received at the agency: for an instalment, or for hours and fees. */
function collectCashEntry(t: TenantState, s: StudentRecord, entry: CashEntry, now: Date): void {
  const installment = entry.installmentId ? s.installments.find((i) => i.id === entry.installmentId) : undefined;
  entry.invoiceNumber = (
    installment
      ? settleInstallment(t, s, installment, now, entry.method, { amount: entry.amount, hours: entry.hours })
      : recordPayment(t, entry.studentId, now, "Encaissement à l'agence", entry.amount, entry.hours, entry.method)
  ).number;
}

export function writeCashEntry(
  tenantSlug: string,
  actor: User,
  input: { studentId: string; amount: number; method: CashMethod; hours: number; installmentId?: string; note?: string },
  now: Date,
): ActionResult<{ entry: CashEntry }> {
  const t = tenantState(tenantSlug, now);
  const s = t.students.get(input.studentId);
  if (!s) return { ok: false, code: "introuvable", error: "Élève introuvable." };
  if (input.method === "especes" && input.amount * 100 > CASH_LIMIT) return { ok: false, code: "especes", error: CASH_LIMIT_ERROR };
  if (!installmentOpen(s, input)) return INSTALLMENT_CLOSED;
  const needsValidation = input.amount > t.settings.rules.cashValidationThreshold && !actor.permissions.includes("caisse.valider");
  const entry: CashEntry = {
    id: `cash-${t.slug}-${t.cashEntries.length + 1}-${now.getTime()}`,
    studentId: input.studentId,
    studentName: fullName(s.profile),
    amount: input.amount,
    method: input.method,
    hours: input.hours,
    installmentId: input.installmentId || undefined,
    note: input.note || undefined,
    createdAt: now.toISOString(),
    createdBy: fullName(actor),
    status: needsValidation ? "a_valider" : "valide",
  };
  if (!needsValidation) collectCashEntry(t, s, entry, now);
  t.cashEntries.push(entry);
  return { ok: true, data: { entry } };
}

export function writeReviewCashEntry(
  tenantSlug: string,
  actor: User,
  entryId: string,
  decision: "valide" | "refuse",
  now: Date,
): ActionResult<{ entry: CashEntry }> {
  const t = tenantState(tenantSlug, now);
  const entry = t.cashEntries.find((c) => c.id === entryId);
  if (!entry || entry.status !== "a_valider") {
    return { ok: false, code: "deja_traite", error: "Cet encaissement a déjà été traité." };
  }
  const s = t.students.get(entry.studentId);
  if (decision === "valide" && (!s || !installmentOpen(s, entry))) return INSTALLMENT_CLOSED;
  entry.status = decision;
  entry.reviewedBy = fullName(actor);
  if (s && decision === "valide") collectCashEntry(t, s, entry, now);
  return { ok: true, data: { entry } };
}

// ---------------------------------------------------------------------------
// Shared with the admin mock modules (students-admin.ts, imports.ts, settings.ts)

/** Id for anything created at runtime in this school. */
export function nextId(t: TenantState, prefix: string): string {
  return `${prefix}-${t.slug}-${++t.seq}`;
}

/** Sensitive changes are logged: who, what, when (spec, section 1). Newest first. */
export function logAudit(t: TenantState, actor: string, category: AuditEntry["category"], summary: string, now: Date): AuditEntry {
  const entry: AuditEntry = { id: nextId(t, "audit"), at: now.toISOString(), actor, category, summary };
  t.audit.unshift(entry);
  return entry;
}

/** Full years at `now`, from a "YYYY-MM-DD" or ISO birth date. */
export function ageAt(birthDate: string, now: Date): number {
  const [y, m, d] = birthDate.slice(0, 10).split("-").map(Number);
  const [ny, nm, nd] = parisTime(now, 0, 12).toISOString().slice(0, 10).split("-").map(Number);
  return ny - y - (nm < m || (nm === m && nd < d) ? 1 : 0);
}

/** Another student of the school with the same e-mail or NEPH, if any. */
export function findDuplicateStudent(
  t: TenantState,
  candidate: { email?: string | null; neph?: string | null },
  ignoreId?: string,
): { field: "email" | "neph"; student: StudentRecord } | null {
  const email = candidate.email?.trim().toLowerCase();
  const neph = candidate.neph?.replace(/\s/g, "");
  for (const s of t.students.values()) {
    if (s.profile.id === ignoreId) continue;
    if (email && s.profile.email.toLowerCase() === email) return { field: "email", student: s };
    if (neph && s.profile.neph === neph) return { field: "neph", student: s };
  }
  return null;
}

/** Status of the school's subscription to the platform (drives read-only and suspended modes). */
export function readSubscriptionStatus(tenantSlug: string, now: Date): SubscriptionStatus {
  return tenantState(tenantSlug, now).subscription.status;
}

export function readOffices(tenantSlug: string, now: Date): string[] {
  return tenantState(tenantSlug, now).settings.offices;
}

export function planOf(t: TenantState) {
  return PLATFORM_PLANS.find((p) => p.id === t.subscription.planId) ?? PLATFORM_PLANS[0];
}

/** Usage of the plan's limits. Archived students and deactivated instructors do not count. */
export function readQuotas(tenantSlug: string, now: Date): Quota[] {
  const t = tenantState(tenantSlug, now);
  const { limits } = planOf(t);
  const students = [...t.students.values()].filter((s) => !s.profile.archived).length;
  const instructors = [...t.team.values()].filter((m) => m.role === "moniteur" && m.status !== "desactive").length;
  return [
    { key: "students", label: "Élèves actifs", used: students, limit: limits.students },
    { key: "instructors", label: "Moniteurs", used: instructors, limit: limits.instructors },
    { key: "offices", label: "Sites", used: t.settings.offices.length, limit: limits.offices },
  ];
}

/** A guardian as stored: quality and address normalized (optional at enrolment). */
export function toLegalGuardian(input: LegalGuardianInput | null): LegalGuardian | null {
  if (!input) return null;
  const sameAddressAsStudent = input.sameAddressAsStudent === true;
  return {
    name: input.name,
    phone: input.phone,
    email: input.email,
    quality: input.quality ?? null,
    address: sameAddressAsStudent ? null : (input.address ?? null),
    sameAddressAsStudent,
  };
}

/** What insertStudent() takes: an enrolment input already validated (the NEPH status may be "attribue"). */
export type InsertStudentInput = Omit<NewStudentInput, "nephStatus" | keyof StudentDetails> & StudentDetails & { nephStatus?: NephStatus };

/** Details an import or an older file may not have. */
export type StudentDetails = Pick<StudentProfile, "emailSecondary" | "nationality" | "addressHidden" | "parents" | "guardianParent" | "contact">;
export const detailsOf = ({ emailSecondary = null, nationality = null, addressHidden = false, parents, guardianParent = null, contact }: StudentDetails): StudentDetails => ({
  emailSecondary, nationality, addressHidden, parents, guardianParent, contact,
});

/**
 * Creates the student record of an already validated input (callers check rights, quota,
 * duplicates and fields first). Every required document starts as "manquant"; no package, price or
 * volume: they follow the starting evaluation.
 */
export function insertStudent(t: TenantState, input: InsertStudentInput, now: Date, origin: { importId?: string } = {}): StudentRecord {
  const referent = t.staff.instructors.find((i) => i.id === input.referentInstructorId) ?? t.staff.instructors[0];
  const id = nextId(t, "s");
  const record: StudentRecord = {
    profile: {
      id,
      firstName: input.firstName,
      lastName: input.lastName,
      birthDate: `${input.birthDate.slice(0, 10)}T00:00:00.000Z`,
      birthPlace: input.birthPlace,
      gender: input.gender,
      neph: input.neph,
      nephStatus: input.neph ? "attribue" : input.nephStatus && input.nephStatus !== "attribue" ? input.nephStatus : "demande_en_cours",
      email: input.email,
      phone: input.phone,
      phoneSecondary: input.phoneSecondary,
      address: input.address,
      ...detailsOf(input),
      office: input.office,
      training: input.training,
      gearbox: input.gearbox,
      licence: licenceLabel(input.training, input.gearbox),
      studentType: input.studentType,
      financer: input.financer,
      accelerated: input.accelerated,
      enrolledAt: (input.enrolledOn && input.enrolledOn !== dayKey(now.toISOString()) ? parisDateTime(input.enrolledOn, 10) : now).toISOString(),
      isMinor: ageAt(input.birthDate, now) < 18,
      legalGuardian: toLegalGuardian(input.legalGuardian),
      referentInstructor: referent,
      restrictedToReferent: input.restrictedToReferent,
      availabilities: input.availabilities,
      archived: false,
    },
    package: null,
    situation: input.lodged ? { lodged: true } : undefined,
    payments: [],
    installments: [],
    requiredDocuments: [],
    downloadables: [],
    // Empty, not absent: the messages of the demo students are not theirs.
    messages: [],
    importId: origin.importId,
  };
  syncPieces(record, now);
  t.students.set(id, record);
  return record;
}
