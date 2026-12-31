// Mock of the backend for the administrative file of a student: ANTS status, NEPH, e-photo code,
// supporting documents, validation, availability of the file. Every change leaves one line in the
// student's journal (the only history) and one in the audit log. Pages go through src/lib/api.

import { dayKey, formatCurrency, formatDate, formatDateShort, formatHours, formatTime, maskNeph } from "@/lib/format";
import { checkPaperEvaluation, paperEvaluationLine, type PaperEvaluationInput } from "@/lib/paper-evaluation";
import { can } from "@/lib/permissions";
import { motifsOf } from "@/lib/planning-motifs";
import { isDemoSigned } from "@/lib/quote-rules";
import {
  allPieces,
  ANTS_STATUS_LABELS,
  antsPieces,
  antsStatuses,
  claimReminderOf,
  claimsOf,
  conditionalPieces,
  countDossier,
  examBlockersOf,
  nephStateOf,
  extraPieceApplies,
  PIECE_STATUS_LABELS,
  currentQuote,
  PAPER_EVALUATION_KEY,
  pieceNeed,
  pieceReminderOf,
  publicPieceLabel,
  situationKeys,
  type AntsStatus,
  type ConditionalPieceId,
  type DossierPiece,
  type DossierStep,
  type PieceNeed,
  type StudentDossier,
  type StudentSituation,
} from "@/lib/student-dossier";
import { addressLines } from "@/lib/student-contact";
import type { JournalEntry } from "@/lib/student-reminders";
import type { ActionResult, BillingDocument, DocumentStatus, Permission, RequiredDocument, User } from "@/lib/types";
import { evaluationOf, readAllBillingDocuments } from "./administratif";
import { fileReferenceOf, readStudentContractSummary } from "./contracts";
import { pipelineStatusOf } from "./dashboard";
import { hasLockedGrid, readEvaluationStatus, readPaperEvaluation } from "./evaluation";
import { linkedParentId } from "./parent-space";
import { depositOf, pendingRequestOf, recipientsOf, splitMessage } from "./relances";
import { ageOf, antsStatusOf, findTenantBySlug, findUserById, fullName, isActive, logAudit, nextId, officeMeetingPoint, requirePiece, syncPieces, tenantState, type StudentRecord, type TenantState } from "./store";
import { versionsOf } from "./student-files";
import { writeUpdateStudent } from "./students-admin";

const NOT_FOUND = { ok: false as const, code: "introuvable", error: "Élève introuvable." };
const NO_PIECE = { ok: false as const, code: "introuvable", error: "Pièce introuvable." };

/** One line in the student's journal and in the school's audit log. */
export function traceStudent(t: TenantState, s: StudentRecord, actor: string, now: Date, entry: Pick<JournalEntry, "category" | "label" | "result"> & Partial<JournalEntry>) {
  (s.journal ??= []).unshift({ id: nextId(t, "journal"), date: now.toISOString(), channel: "Bureau", author: actor, message: "", ...entry });
  logAudit(t, actor, "eleves", `${fullName(s.profile)} · ${entry.label} · ${entry.result}`, now);
}

const stamp = (iso: string) => `${formatDate(iso)} à ${formatTime(iso)}`;
/** An old file may have no address at all. */
const addressOf = ({ profile: { address: a } }: StudentRecord) => (a ? addressLines(a).join(", ") : "");

/** The nine documents, applicable or not, then the extra ones asked for by hand. */
function piecesOf(s: StudentRecord, now: Date, canCheck: boolean): DossierPiece[] {
  const age = ageOf(s, now);
  const open = pendingRequestOf(s);
  const line = (piece: (typeof allPieces)[number], needed: PieceNeed, extra: boolean): DossierPiece => {
    const asked = s.requiredDocuments.find((d) => d.id === piece.id);
    const d = asked ?? s.formerPieces?.find((x) => x.id === piece.id);
    // What is in the file counts, even when a missing birth date leaves the rule undecided.
    const need = asked ? "requis" : s.profile.archived ? "non_requis" : needed.need;
    const files = piece.sensitive && !canCheck ? [] : versionsOf(s, piece.id);
    const secret = piece.id === "doc-medical" && !canCheck;
    const hint = piece.id === "doc-domicile" && s.profile.address?.line1 && !s.profile.addressHidden ? `Moins de 6 mois, au ${addressOf(s)}` : piece.hint;
    const detail = need === "requis" ? hint : need === "non_requis" ? `Non requis${needed.need === "non_requis" && needed.reason ? ` · ${needed.reason}` : ""}` : needed.reason;
    return {
      id: piece.id, label: publicPieceLabelFor(piece, secret), detail: secret ? "Réservé au gérant et au secrétariat habilités" : detail,
      priority: piece.priority, need, extra, status: d?.status ?? "manquant", rejectionReason: (!secret && d?.rejectionReason) || null,
      file: files.find((v) => v.id === d?.fileId) ?? null, formerFiles: files.filter((v) => v.id !== d?.fileId).reverse(),
      receivedAt: d?.uploadedAt ?? null, checkedAt: d?.checkedAt ?? null, checkedBy: d?.checkedBy ?? null, sensitive: piece.sensitive,
      claims: claimsOf(s.journal, piece.id), pending: open?.request?.pieces.includes(piece.id) ? { at: open.date, channel: open.channel } : null, remindAt: asked && !s.remindersPaused ? claimReminderOf(s.journal, asked) : null,
    };
  };
  return [
    ...antsPieces.map((p) => line(p, pieceNeed(p.id, age, s.situation ?? {}), false)),
    ...conditionalPieces.filter((p) => s.requiredDocuments.some((d) => d.id === p.id)).map((p) => line(p, { need: "requis", reason: "" }, true)),
  ];
}
const publicPieceLabelFor = (piece: { id: string; label: string }, secret: boolean) => (secret ? publicPieceLabel(piece) : piece.label);

type May = (permission: Permission) => boolean;

/** « Évaluation de départ »: the sheet once it exists, or the paper report; before that the appointment of this motive in the planning. No package is needed. */
function evaluationStep(t: TenantState, s: StudentRecord, now: Date, may: May): DossierStep {
  const id = s.profile.id;
  const base = { id: "evaluation" as const, label: "Évaluation de départ (REMC)", priority: "haute" as const, done: false };
  const grid = { label: "Réaliser l’évaluation", href: `/gestion/evaluations/${encodeURIComponent(id)}/grille` };
  const sheet = `/gestion/eleves/${encodeURIComponent(id)}?onglet=livret#evaluation-depart`;
  const status = readEvaluationStatus(t.slug, id, now);
  if (status === "validee") return { ...base, detail: "Bilan final dans le livret", status: "Validée", tone: "success", done: true, actions: [{ label: "Voir le bilan", href: sheet }] };
  if (status === "signee") return { ...base, detail: "Signée par l’élève", status: "À valider", tone: "warning", actions: [{ label: "Ouvrir", href: sheet }] };
  const paper = readPaperEvaluation(t.slug, id, now);
  const copy = (label: string) => (may("eleves.gerer") ? [{ label, action: "papier" as const }] : []);
  if (paper) return { ...base, detail: `${formatHours(paper.hours)} · compte rendu papier du ${paperEvaluationLine(paper)}`, status: "Reportée", tone: "success", done: true, actions: copy("Modifier le compte rendu") };
  if (status === "terminee") return { ...base, detail: "Signature de l’élève attendue", status: "À signer", tone: "warning", actions: [{ label: "Ouvrir", href: sheet }] };
  if (hasLockedGrid(t.slug, id, now)) {
    return { ...base, detail: "Validée et archivée · questionnaire et signature de l’élève attendus", status: "Grille validée", tone: "success", actions: [{ label: "Voir la fiche", href: may("eleves.gerer") ? grid.href : sheet }] };
  }

  const booked = t.lessons.filter((l) => l.studentId === id && l.status !== "annule" && motifsOf(l).includes("evaluation")).sort((a, b) => a.start.localeCompare(b.start));
  const next = booked.find((l) => isActive(l) && l.end > now.toISOString());
  const moved = booked.find((l) => l.status === "a_replanifier");
  const past = booked.findLast((l) => l.status !== "a_replanifier" && l.end <= now.toISOString());
  const lesson = next ?? moved ?? past;
  const enter = may("eleves.gerer") ? [grid, ...copy("Reporter un compte rendu papier")] : [];
  const plan = may("planning.gerer") ? [{ label: "Planifier l’évaluation", href: `/gestion/planning?${new URLSearchParams({ vue: "semaine", nouveau: "1", motif: "evaluation", eleve: id })}` }] : [];
  if (!lesson) return { ...base, detail: "Obligatoire avant contrat de formation", status: "À planifier", tone: "info", actions: [...plan, ...enter] };
  const detail = [stamp(lesson.start), lesson.instructor && fullName(lesson.instructor)].filter(Boolean).join(" · ");
  const open = may("planning.voir") ? [{ label: "Ouvrir le RDV", href: `/gestion/planning?${new URLSearchParams({ vue: "jour", date: dayKey(lesson.start), rdv: lesson.id })}` }] : [];
  if (lesson === next) return { ...base, detail, status: lesson.status === "a_confirmer" ? "Planifiée · à confirmer" : "Planifiée", tone: "success", actions: [...open, ...enter] };
  if (lesson === moved) return { ...base, detail, status: "À replanifier", tone: "warning", actions: [...open, ...enter] };
  return { ...base, detail: `Rendez-vous du ${detail}`, status: "À saisir", tone: "warning", actions: [...plan, ...enter] };
}

function livretStep(t: TenantState, s: StudentRecord, may: May): DossierStep {
  const base = { id: "livret" as const, label: "Livret d’apprentissage numérique", detail: "Livret de formation réglementaire", priority: "conditionnelle" as const, done: null };
  const open = { label: "Ouvrir", href: `/gestion/eleves/${encodeURIComponent(s.profile.id)}?onglet=livret` };
  const { livretActivated: on } = s;
  if (on) return { ...base, detail: `Activé le ${formatDateShort(on.at)} · ${on.by}`, status: "Activé", tone: "success", actions: [open] };
  if (t.lessons.some((l) => l.studentId === s.profile.id && l.status === "effectue")) return { ...base, status: "En cours", tone: "success", actions: [open] };
  return { ...base, status: "À activer", tone: "info", actions: may("eleves.gerer") ? [{ label: "Activer", action: "livret" }] : [] };
}

/** The quotes and invoices of a student, oldest first. */
const billingOf = (tenantSlug: string, studentId: string, now: Date) =>
  readAllBillingDocuments(tenantSlug, now).filter((d) => d.client.kind === "eleve" && d.client.refId === studentId).sort((a, b) => a.issuedAt.localeCompare(b.issuedAt));

export const BROKEN_SEAL = "Le scellé de ce devis ne correspond plus à ce qui a été signé : dupliquez-le et faites-le signer de nouveau.";

/** What a contract is made from: the signed quote of an evaluated student. `blocked`: what is still to be done first. */
export function contractSourceOf(tenantSlug: string, studentId: string, now: Date): { quote: BillingDocument } | { blocked: string } {
  if (evaluationOf(tenantSlug, studentId, now) === null) return { blocked: "Faites d’abord l’évaluation de départ, ou reportez son compte rendu papier : elle décide des heures et du prix." };
  const quote = currentQuote(billingOf(tenantSlug, studentId, now));
  if (quote?.status !== "signe") return { blocked: quote ? `Il faut un devis signé : le devis ${quote.number} ne l’est pas.` : "Créez d’abord le devis et faites-le signer : le contrat reprend sa formule et ses prix." };
  if (quote.seal && !quote.seal.verified) return { blocked: BROKEN_SEAL };
  return { quote };
}

/** Quote, contract, deposit: the state each document has in its own module, never one kept here. */
function moneySteps(t: TenantState, s: StudentRecord, now: Date, may: May): DossierStep[] {
  const id = s.profile.id;
  const mine = billingOf(t.slug, id, now);
  const documentHref = (number: string) => `/gestion/administratif/devis-factures/${encodeURIComponent(number)}`;
  const newHref = (params: Record<string, string>) => `/gestion/administratif/devis-factures/nouveau?${new URLSearchParams({ ...params, eleve: id })}`;
  const invoices = may("administratif.gerer");
  const contract = readStudentContractSummary(t, id, now);
  const signed = contract.state === "signe_verrouille";

  const quote = currentQuote(mine);
  const create = invoices ? [{ label: "Créer le devis", href: newHref({ type: "devis" }) }] : [];
  const seeQuote = quote && invoices ? [{ label: quote.status === "brouillon" ? "Reprendre" : "Ouvrir", href: documentHref(quote.number) }] : [];
  const quoteBase = { id: "devis" as const, label: "Devis", detail: quote ? `${quote.number} · ${formatDateShort(quote.issuedAt)}` : "Proposition commerciale à valider", priority: "critique" as const, done: false };
  const quoteStep: DossierStep = !quote
    ? signed
      ? { ...quoteBase, detail: "Contrat déjà signé sans devis", status: "Sans objet", tone: "neutral", done: null, actions: [] }
      : { ...quoteBase, status: "À générer", tone: "neutral", actions: create }
    : quote.status === "signe"
      ? { ...quoteBase, status: isDemoSigned(quote) ? "Signé • démo" : "Signé", tone: "success", done: true, actions: seeQuote }
      : quote.status === "refuse" || quote.status === "expire"
        ? { ...quoteBase, status: quote.status === "refuse" ? "Refusé" : "Expiré", tone: "danger", actions: [...seeQuote, ...create] }
        : quote.status === "brouillon"
          ? { ...quoteBase, status: "Brouillon", tone: "neutral", actions: seeQuote }
          : { ...quoteBase, status: "À signer", tone: "warning", actions: seeQuote };

  const contractHref = (step?: string) => `/gestion/administratif/contrats/${encodeURIComponent(contract.contractId ?? "")}${step ? `?etape=${step}` : ""}`;
  const go = (label: string, step?: string) => (may("contrats.gerer") ? [{ label, href: contractHref(step) }] : []);
  const contractBase = { id: "contrat" as const, label: "Contrat de formation", detail: contract.reference ?? "Soumis après évaluation de départ", priority: "critique" as const, done: false };
  const source = contractSourceOf(t.slug, id, now);
  const generate = { label: "Générer contrat", ..."blocked" in source ? source : { action: "contrat" as const } };
  const contractStep: DossierStep = {
    a_creer: { ...contractBase, status: "À générer", tone: "neutral" as const, actions: may("contrats.gerer") ? [generate] : [] },
    brouillon: { ...contractBase, status: `Brouillon · ${contract.completeness ?? 0} %`, tone: "neutral" as const, actions: go("Reprendre") },
    a_signer: { ...contractBase, status: "À signer", tone: "warning" as const, actions: go("Faire signer", "signatures") },
    signe_verrouille: { ...contractBase, status: "Signé", tone: "success" as const, done: true, actions: go("Ouvrir") },
  }[contract.state];

  const deposit = mine.findLast((d) => d.kind === "facture" && d.installmentId !== undefined && d.status !== "annulee");
  const depositBase = { id: "acompte" as const, label: "Facture d’acompte", detail: "Acompte d’inscription obligatoire", priority: "haute" as const, done: false };
  const euros = (cents: number) => formatCurrency(cents / 100);
  let depositStep: DossierStep;
  if (deposit) {
    const left = deposit.left ?? 0;
    const partial = deposit.status === "a_payer" && left < deposit.totals.totalTtc;
    const amount = may("finances.voir") ? ` · ${deposit.status === "payee" ? euros(deposit.totals.totalTtc) : `${euros(left)} à régler`}` : "";
    depositStep = {
      ...depositBase, detail: `${deposit.number}${amount}`, done: deposit.status === "payee",
      status: deposit.status === "payee" ? "Réglée" : partial ? "Réglée en partie" : "Émise · à régler", tone: deposit.status === "payee" ? "success" : "warning",
      actions: invoices ? [{ label: "Ouvrir", href: documentHref(deposit.number) }] : [],
    };
  } else if (s.payments.length > 0) {
    depositStep = { ...depositBase, detail: "Premier règlement déjà enregistré", status: "Réglé", tone: "success", done: true, actions: [] };
  } else {
    depositStep = {
      ...depositBase, status: "À émettre", tone: "neutral",
      actions: !invoices ? [] : [signed && s.installments.length > 0
        ? { label: "Émettre", href: newHref({ type: "facture", acompte: "1" }) }
        : { label: "Émettre", blocked: "Après la signature du contrat : l’acompte est pris sur sa première échéance." }],
    };
  }
  return [quoteStep, contractStep, depositStep];
}

export function readDossier(tenantSlug: string, studentId: string, now: Date, viewer: Pick<User, "permissions">): StudentDossier | null {
  const t = tenantState(tenantSlug, now);
  const s = t.students.get(studentId);
  if (!s) return null;
  const { profile: p } = s;
  const school = findTenantBySlug(tenantSlug);
  const age = ageOf(s, now);
  const canCheck = can(viewer, "documents.valider");
  const may: May = (permission) => !p.archived && can(viewer, permission);
  const evaluated = readEvaluationStatus(tenantSlug, studentId, now) === "validee";
  const paper = readPaperEvaluation(tenantSlug, studentId, now);
  const copy = s.files?.[PAPER_EVALUATION_KEY]?.at(-1);
  const gerant = [...t.team.values()].find((m) => m.role === "gerant" && m.status === "actif");
  const driven = t.lessons.some((l) => l.studentId === studentId && l.status === "effectue");
  const pieces = piecesOf(s, now, canCheck);
  const training = [evaluationStep(t, s, now, may), livretStep(t, s, may)];
  const money = moneySteps(t, s, now, may);
  const asked = pendingRequestOf(s);
  const due = pieceReminderOf(s);
  const born = /^\d{4}-\d{2}-\d{2}/.test(p.birthDate ?? "");
  return {
    studentId,
    fileReference: fileReferenceOf(t, studentId),
    stage: s.profile.archived ? "archive" : s.inactive ? "inactif" : pipelineStatusOf(t, s, t.lessons.filter((l) => l.studentId === studentId), now),
    toComplete: !p.archived && !s.markedActive && (!p.neph || s.requiredDocuments.some((d) => d.status === "manquant" || d.status === "refuse")),
    photo: s.photo ? `/gestion/eleves/${encodeURIComponent(studentId)}/photo?v=${s.photo.id}` : null,
    status: antsStatusOf(s),
    nephMasked: s.profile.neph ? maskNeph(s.profile.neph) : null,
    ephotoCode: s.ants?.ephotoCode ?? null,
    pieces, training, money,
    paper: {
      report: paper, copy: copy ? { id: copy.id, fileName: copy.fileName } : null, today: dayKey(now.toISOString()),
      evaluators: { moniteur: fullName(p.referentInstructor), gerant: gerant ? fullName(gerant) : "" },
    },
    counts: countDossier(pieces, training, money),
    conditional: conditionalPieces
      .filter((x) => !s.requiredDocuments.some((d) => d.id === x.id))
      .map(({ id, label, hint }) => ({ id, label, hint, applies: extraPieceApplies(id, age, s.situation ?? {}) })),
    situation: { lodged: s.situation?.lodged ?? null, notFirstLicence: s.situation?.notFirstLicence === true, health: canCheck ? s.situation?.health === true : null },
    profile: {
      name: fullName(p), firstName: p.firstName, birthDate: born ? p.birthDate.slice(0, 10) : null, birthPlace: p.birthPlace || null, training: `Permis ${p.licence}`,
      address: p.addressHidden && !can(viewer, "eleves.gerer") ? "Adresse masquée" : addressOf(s), contact: [p.phone, p.email].filter(Boolean).join(" · "),
    },
    portal: Boolean(findUserById(studentId)) || Boolean(p.isMinor && linkedParentId(tenantSlug, s, now)),
    account: Boolean(findUserById(studentId)),
    schoolName: school?.name ?? "l’auto-école",
    brand: school?.brandColor ?? "",
    recipients: { sms: recipientsOf(t, s, ["pieces"], "sms", now, true), email: recipientsOf(t, s, ["pieces"], "email", now, true) },
    office: p.office ? officeMeetingPoint(t, p.office).replace(/^Agence\s*[—–-]?\s*/i, "") : "",
    deposit: depositOf(s, now),
    pending: asked && {
      id: asked.id, label: asked.label, channel: asked.channel, pieces: asked.request!.pieces, recipients: asked.recipients ?? [], by: asked.author, at: asked.date,
      ...splitMessage(asked),
    },
    reminder: due && { ...due, due: !s.remindersPaused && due.at <= now.toISOString() },
    remindersPaused: Boolean(s.remindersPaused),
    age,
    validated: s.ants?.validated ?? null,
    driving: evaluated
      ? { allowed: true, reason: "Évaluation initiale validée et archivée" }
      : paper
      ? { allowed: true, reason: "Compte rendu papier de l’évaluation reporté" }
      : driven
        ? { allowed: true, reason: "Formation à la conduite déjà commencée" }
        : { allowed: false, reason: hasLockedGrid(tenantSlug, studentId, now) ? "Évaluation validée, signature de l’élève attendue" : "Évaluation initiale à valider" },
    examBlockers: examBlockersOf(s),
  };
}

export function readFullNeph(tenantSlug: string, studentId: string, now: Date): string | null {
  return tenantState(tenantSlug, now).students.get(studentId)?.profile.neph ?? null;
}

export function writeNeph(tenantSlug: string, actor: User, studentId: string, neph: string, now: Date): ActionResult {
  const t = tenantState(tenantSlug, now);
  const s = t.students.get(studentId);
  if (!s) return NOT_FOUND;
  if (!neph.trim()) return { ok: false, code: "invalide", error: "Saisissez les 12 chiffres du NEPH." };
  const before = s.profile.neph;
  const saved = writeUpdateStudent(tenantSlug, actor, studentId, { neph }, now);
  if (!saved.ok) return { ...saved, error: saved.fieldErrors?.neph ?? saved.error };
  if (saved.data.profile.neph !== before) {
    traceStudent(t, s, fullName(actor), now, { category: "Dossier", label: before ? "NEPH corrigé" : "NEPH enregistré", result: `Statut ANTS : ${ANTS_STATUS_LABELS[antsStatusOf(s)]}` });
  }
  return { ok: true };
}

export function writeAntsStatus(tenantSlug: string, actor: string, studentId: string, status: AntsStatus, now: Date): ActionResult {
  const t = tenantState(tenantSlug, now);
  const s = t.students.get(studentId);
  if (!s) return NOT_FOUND;
  if (!antsStatuses.includes(status)) return { ok: false, code: "invalide", error: "Statut inconnu." };
  if (status === antsStatusOf(s)) return { ok: true };
  s.ants = { ...s.ants, status };
  s.profile = { ...s.profile, nephStatus: s.profile.neph || status === "valide" ? "attribue" : status === "a_constituer" ? "a_demander" : "demande_en_cours" };
  traceStudent(t, s, actor, now, { category: "Dossier", label: "Statut ANTS modifié", result: ANTS_STATUS_LABELS[status] });
  return { ok: true };
}

/** The length of the code depends on the photographer or booth: letters and digits, nothing more is assumed. */
export function writeEphotoCode(tenantSlug: string, actor: string, studentId: string, code: string, now: Date): ActionResult {
  const t = tenantState(tenantSlug, now);
  const s = t.students.get(studentId);
  if (!s) return NOT_FOUND;
  const clean = code.replace(/[\s.-]/g, "").toUpperCase();
  if (!/^[A-Z0-9]{4,40}$/.test(clean)) return { ok: false, code: "invalide", error: "Saisissez le code imprimé sur la planche : lettres et chiffres, sans autre signe." };
  if (clean === s.ants?.ephotoCode) return { ok: true };
  s.ants = { ...s.ants, ephotoCode: clean };
  const piece = s.requiredDocuments.find((d) => d.id === "doc-ephoto");
  if (piece && piece.status !== "valide") Object.assign(piece, { status: "en_verification", uploadedAt: now.toISOString(), rejectionReason: undefined });
  traceStudent(t, s, actor, now, { category: "Dossier", label: "Code e-photo enregistré", result: piece ? PIECE_STATUS_LABELS[piece.status] : "Enregistré" });
  return { ok: true };
}

/** `paper`: « Marquer reçue », the copy handed in at the office. No file is created, and one sent before is no longer the one in force. */
export function writePieceStatus(
  tenantSlug: string, actor: string, studentId: string, pieceId: string, status: DocumentStatus, reason: string, now: Date, paper = false,
): ActionResult<{ document: RequiredDocument }> {
  const t = tenantState(tenantSlug, now);
  const s = t.students.get(studentId);
  const piece = s?.requiredDocuments.find((d) => d.id === pieceId);
  if (!s || !piece) return NO_PIECE;
  if (!(status in PIECE_STATUS_LABELS)) return { ok: false, code: "invalide", error: "État inconnu." };
  if (status === piece.status) return { ok: true, data: { document: piece } };
  if (status === "valide" && piece.status !== "en_verification") return { ok: false, code: "etat", error: "Marquez d’abord la pièce comme reçue, puis contrôlez-la." };
  if (status === "refuse" && reason.trim().length < 5) return { ok: false, code: "motif", error: "Indiquez ce qui ne va pas : l’élève le verra." };
  // Listed among the versions before its name leaves the document: nothing received is ever lost.
  versionsOf(s, pieceId);
  piece.status = status;
  piece.rejectionReason = status === "refuse" ? reason.trim().slice(0, 300) : undefined;
  if (status === "en_verification") piece.uploadedAt = now.toISOString();
  if (status === "manquant") piece.uploadedAt = undefined;
  if (status === "manquant" || paper) Object.assign(piece, { fileName: undefined, fileId: undefined });
  piece.checkedAt = now.toISOString();
  piece.checkedBy = actor;
  // A document that is no longer valid takes the validation of the whole file away.
  if (status !== "valide" && s.ants?.validated) s.ants = { ...s.ants, validated: undefined };
  const label = publicPieceLabel(piece);
  traceStudent(t, s, actor, now, { category: "Dossier", label: paper ? `${label} · remise en main propre` : label, result: PIECE_STATUS_LABELS[status], message: piece.rejectionReason ?? "" });
  return { ok: true, data: { document: piece } };
}

/** One line per answer, so two changes in the same minute stay distinct. The health one says nothing more. */
const SITUATION_TRACES: Record<keyof StudentSituation, { label: string; yes: string; no: string }> = {
  lodged: { label: "Situation de l’élève · Hébergement", yes: "Hébergé chez un tiers", no: "Non hébergé" },
  notFirstLicence: { label: "Situation de l’élève · Permis déjà obtenu", yes: "Pas un 1er permis", no: "1er permis" },
  health: { label: "Situation de l’élève · Information réservée", yes: "Mise à jour", no: "Mise à jour" },
};

/** The three boxes of the situation: the documents to give follow at once. */
export function writeSituation(tenantSlug: string, actor: string, studentId: string, key: keyof StudentSituation, value: boolean, now: Date): ActionResult {
  const t = tenantState(tenantSlug, now);
  const s = t.students.get(studentId);
  if (!s || s.profile.archived) return NOT_FOUND;
  if (!situationKeys.includes(key) || typeof value !== "boolean") return { ok: false, code: "invalide", error: "Situation inconnue." };
  if (s.situation?.[key] === value) return { ok: true };
  s.situation = { ...s.situation, [key]: value };
  syncPieces(s, now);
  const trace = SITUATION_TRACES[key];
  traceStudent(t, s, actor, now, { category: "Dossier", label: trace.label, result: value ? trace.yes : trace.no });
  return { ok: true };
}

/** The birth date typed in « Dossier »: the same field, with the same checks, as in the student's file. */
export function writeBirthDate(tenantSlug: string, actor: User, studentId: string, birthDate: string, now: Date): ActionResult {
  const t = tenantState(tenantSlug, now);
  const s = t.students.get(studentId);
  if (!s || s.profile.archived) return NOT_FOUND;
  const before = s.profile.birthDate;
  const saved = writeUpdateStudent(tenantSlug, actor, studentId, { birthDate }, now);
  if (!saved.ok) return { ...saved, error: saved.fieldErrors?.birthDate ?? Object.values(saved.fieldErrors ?? {})[0] ?? saved.error };
  if (saved.data.profile.birthDate !== before) traceStudent(t, s, fullName(actor), now, { category: "Dossier", label: "Date de naissance corrigée", result: "Pièces recalculées" });
  return { ok: true };
}

/** « Reporter un compte rendu papier »: one report per student, corrected in place. */
export function writePaperEvaluation(tenantSlug: string, actor: string, studentId: string, input: PaperEvaluationInput, now: Date): ActionResult {
  const t = tenantState(tenantSlug, now);
  const s = t.students.get(studentId);
  if (!s || s.profile.archived) return NOT_FOUND;
  if (hasLockedGrid(tenantSlug, studentId, now) || ["signee", "validee"].includes(readEvaluationStatus(tenantSlug, studentId, now))) {
    return { ok: false, code: "etat", error: "Une évaluation est déjà enregistrée dans l’application pour cet élève : c’est elle qui compte." };
  }
  const { value, errors } = checkPaperEvaluation(input, dayKey(now.toISOString()));
  if (Object.keys(errors).length > 0) return { ok: false, code: "invalide", error: Object.values(errors)[0]!, fieldErrors: errors };
  const before = s.paperEvaluation;
  if (before && (Object.keys(value) as Array<keyof typeof value>).every((key) => before[key] === value[key])) return { ok: true };
  s.paperEvaluation = { ...value, by: actor, at: now.toISOString() };
  traceStudent(t, s, actor, now, { category: "Dossier", label: `Évaluation de départ · compte rendu papier ${before ? "corrigé" : "reporté"}`, result: formatHours(value.hours), message: `Évaluation du ${paperEvaluationLine(value)}` });
  return { ok: true };
}

/** « Activer » on the livret: once. */
export function writeActivateLivret(tenantSlug: string, actor: string, studentId: string, now: Date): ActionResult {
  const t = tenantState(tenantSlug, now);
  const s = t.students.get(studentId);
  if (!s || s.profile.archived) return NOT_FOUND;
  if (s.livretActivated) return { ok: true };
  s.livretActivated = { by: actor, at: now.toISOString() };
  traceStudent(t, s, actor, now, { category: "Dossier", label: "Livret d’apprentissage numérique", result: "Activé" });
  return { ok: true };
}

/** « Exiger »: adds the document once. */
export function writeRequirePiece(tenantSlug: string, actor: string, studentId: string, pieceId: ConditionalPieceId, now: Date): ActionResult {
  const t = tenantState(tenantSlug, now);
  const s = t.students.get(studentId);
  if (!s) return NOT_FOUND;
  const piece = conditionalPieces.find((p) => p.id === pieceId);
  if (!piece) return NO_PIECE;
  if (s.requiredDocuments.some((d) => d.id === pieceId)) return { ok: true };
  const applies = extraPieceApplies(pieceId, ageOf(s, now), s.situation ?? {});
  if (applies === null) return { ok: false, code: "naissance", error: "Complétez la date de naissance : elle détermine les pièces à demander." };
  if (!applies) return { ok: false, code: "sans_objet", error: pieceId === "doc-hebergeant" ? "Cochez d’abord « Hébergé chez un tiers »." : "Cette pièce ne concerne pas cet élève : il est majeur." };
  requirePiece(s, pieceId, now);
  traceStudent(t, s, actor, now, { category: "Dossier", label: piece.label, result: "Exigée" });
  return { ok: true };
}

/** « Valider le dossier »: refused with the list of what is missing. */
export function writeValidateDossier(tenantSlug: string, actor: string, studentId: string, now: Date): ActionResult {
  const t = tenantState(tenantSlug, now);
  const s = t.students.get(studentId);
  if (!s) return NOT_FOUND;
  if (s.ants?.validated) return { ok: false, code: "etat", error: `Dossier déjà validé par ${s.ants.validated.by} le ${formatDate(s.ants.validated.at)}.` };
  const missing = examBlockersOf(s);
  const undecided = antsPieces.map(({ id }) => (s.requiredDocuments.some((d) => d.id === id) ? null : pieceNeed(id, ageOf(s, now), s.situation ?? {}))).find((n) => n?.need === "a_determiner");
  if (undecided) missing.push(undecided.reason);
  if (readStudentContractSummary(t, studentId, now).state !== "signe_verrouille") missing.push("Contrat de formation à signer");
  if (missing.length > 0) return { ok: false, code: "incomplet", error: `À régler avant la validation : ${missing.join(", ")}.` };
  s.ants = { ...s.ants, validated: { by: actor, at: now.toISOString() } };
  traceStudent(t, s, actor, now, { category: "Dossier", label: "Dossier validé", result: "Complet" });
  return { ok: true };
}

export function writeInactive(tenantSlug: string, actor: string, studentId: string, inactive: boolean, now: Date): ActionResult {
  const t = tenantState(tenantSlug, now);
  const s = t.students.get(studentId);
  if (!s) return NOT_FOUND;
  if (s.profile.archived) return { ok: false, code: "etat", error: "Ce dossier est archivé." };
  if (Boolean(s.inactive) === inactive) return { ok: true };
  s.inactive = inactive ? { by: actor, at: now.toISOString() } : undefined;
  // Once reactivated, the file itself says again whether it is complete.
  s.markedActive = undefined;
  traceStudent(t, s, actor, now, { category: "Dossier", label: inactive ? "Passage en inactif" : "Élève réactivé", result: inactive ? "Inactif" : "Actif" });
  return { ok: true };
}

/** Nothing is deleted: the file and its history stay readable. */
export function writeArchived(tenantSlug: string, actor: string, studentId: string, archived: boolean, now: Date): ActionResult {
  const t = tenantState(tenantSlug, now);
  const s = t.students.get(studentId);
  if (!s) return NOT_FOUND;
  if (s.profile.archived === archived) return { ok: true };
  s.profile = { ...s.profile, archived };
  if (!archived) syncPieces(s, now);
  traceStudent(t, s, actor, now, { category: "Dossier", label: archived ? "Dossier archivé" : "Dossier désarchivé", result: archived ? "Archivé" : "Actif" });
  return { ok: true };
}

/** « Télécharger le récapitulatif »: plain UTF-8 text, from the last saved state. */
export function readDossierSummary(tenantSlug: string, studentId: string, now: Date, canSeeNeph: boolean): { fileName: string; content: string } | null {
  const dossier = readDossier(tenantSlug, studentId, now, { permissions: [] });
  const s = tenantState(tenantSlug, now).students.get(studentId);
  if (!dossier || !s) return null;
  const { profile: p } = s;
  const asked = ({ claims, pending }: DossierPiece) => {
    const last = claims.at(-1);
    return `${last ? ` · réclamée ${claims.length} fois${last.at ? `, dernière demande le ${stamp(last.at)}` : ""}` : ""}${pending ? ` · demande préparée le ${stamp(pending.at)}, envoi à confirmer` : ""}`;
  };
  const neph = canSeeNeph && p.neph ? p.neph : nephStateOf(dossier);
  const lines = [
    `Dossier ANTS n° ${dossier.fileReference}`,
    `Édité le ${stamp(now.toISOString())}`,
    "",
    `Élève : ${fullName(p)}`,
    `Date de naissance : ${p.birthDate ? formatDate(p.birthDate) : "À renseigner"}`,
    `Formation : ${p.licence}`,
    `NEPH : ${neph}`,
    `Statut ANTS : ${ANTS_STATUS_LABELS[dossier.status]}`,
    `Code e-photo : ${dossier.ephotoCode ? "Enregistré" : "À renseigner"}`,
    "",
    "Pièces",
    ...dossier.pieces.map((d) => d.need === "requis"
      ? `- ${d.label} : ${PIECE_STATUS_LABELS[d.status]}${d.checkedAt ? ` (${stamp(d.checkedAt)}, ${d.checkedBy})` : d.receivedAt ? ` (${stamp(d.receivedAt)})` : ""}${asked(d)}`
      : `- ${d.label} : ${d.need === "non_requis" ? "Non requis" : "À déterminer"}${asked(d)}`),
    `Pièces validées : ${dossier.counts.pieces.done} / ${dossier.counts.pieces.total}`,
    "",
    dossier.examBlockers.length ? `Examen bloqué : ${dossier.examBlockers.join(", ")}` : "Examen : aucun blocage administratif",
  ];
  return { fileName: `dossier-ants-${dossier.fileReference}.txt`, content: `\uFEFF${lines.join("\r\n")}\r\n` };
}
