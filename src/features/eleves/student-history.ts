// The one history of a student (« Historique » of the file, « Voir l'historique » of the list):
// lessons, exams, file, money and messages, latest first. Pure and built on the server, so that
// what a role may not read never reaches the browser.

import { PAYMENT_METHOD_META } from "@/features/paiements/payment-meta";
import { staffLessonStatus } from "@/features/planning/staff/lesson-outcome";
import { formatCurrency, formatDateShort, formatHours } from "@/lib/format";
import { instructorLabel, motifsLabel, motifsOf } from "@/lib/planning-motifs";
import { isDemoSigned, signatureProof } from "@/lib/quote-rules";
import { PIECE_STATUS_LABELS, publicPieceLabel } from "@/lib/student-dossier";
import { isPieceRequest, type JournalEntry, type ReminderReply } from "@/lib/student-reminders";
import type { BillingDocument, StudentFile } from "@/lib/types";

export const HISTORY_FILTERS = [
  { key: "tous", label: "Tous" },
  { key: "lecons", label: "Leçons & Bilans" },
  { key: "examens", label: "Examens" },
  { key: "dossier", label: "Dossier & Admin" },
  { key: "finances", label: "Finances" },
  { key: "messages", label: "Messages & Rappels" },
] as const;
export type HistoryKind = Exclude<(typeof HISTORY_FILTERS)[number]["key"], "tous">;

export type HistoryEvent = {
  id: string;
  at: string;
  kind: HistoryKind;
  title: string;
  /** « Clara Martin · E-mail + notification ». */
  detail: string;
  body?: string;
  status?: string;
  tone: "success" | "warning" | "danger" | "info" | "neutral";
  /** The screen the event comes from. */
  href?: string;
  /** A request for documents: a message, also shown by « Activité du dossier ». */
  pieces?: boolean;
  /** Prepared, and still waiting for « Oui, il est envoyé » or « Non envoyé », which this reader may answer. */
  confirm?: { studentId: string; requestId: string };
};

const JOURNAL_KINDS: Record<JournalEntry["category"], HistoryKind> = {
  Relance: "messages", "Lien de paiement": "messages", Contact: "messages", "Paiement reçu": "finances", Dossier: "dossier", Examen: "examens", Leçon: "lecons",
};
const DELIVERY_TONES: Record<NonNullable<JournalEntry["delivery"]>, HistoryEvent["tone"]> = {
  a_transmettre: "warning", ouvert: "warning", transmis: "success", partiel: "warning", echec: "danger",
};
const PIECE_TONES = { valide: "success", en_verification: "warning", refuse: "danger", manquant: "neutral" } as const;
const DOCUMENT_LABELS = { devis: "Devis", facture: "Facture", avoir: "Avoir" } as const;
const DOCUMENT_STATUS: Record<BillingDocument["status"], [string, HistoryEvent["tone"]]> = {
  brouillon: ["Brouillon", "neutral"], a_signer: ["À signer", "warning"], signe: ["Signé", "success"], refuse: ["Refusé", "danger"], expire: ["Expiré", "neutral"],
  a_payer: ["À payer", "warning"], payee: ["Réglée", "success"], annulee: ["Annulée", "neutral"], emis: ["Émis", "neutral"],
};

export function buildStudentHistory(
  file: Pick<StudentFile, "now" | "profile" | "history" | "upcoming" | "documents" | "payments" | "internalNotes" | "communications" | "reminders">,
  billing: BillingDocument[],
  replies: ReminderReply[],
  rights: { finances: boolean; invoices: boolean; confirm?: boolean },
): HistoryEvent[] {
  const page = `/gestion/eleves/${file.profile.id}`;
  const events: HistoryEvent[] = [];

  for (const lesson of [...file.history, ...file.upcoming]) {
    const motifs = motifsOf(lesson);
    const kind: HistoryKind = motifs.includes("examen") || motifs.includes("examen_blanc") ? "examens" : "lecons";
    const label = `${motifsLabel(lesson)} du ${formatDateShort(lesson.start)}`;
    const href = `${page}?onglet=livret&lecon=${lesson.id}#lecon-${lesson.id}`;
    // A coming lesson is in « Livret »: here only what was already done about it.
    if (lesson.start <= file.now) {
      const { label: status, tone } = staffLessonStatus(lesson);
      events.push({
        id: `lecon-${lesson.id}`, at: lesson.start, kind, title: `${motifsLabel(lesson)} · ${formatHours(lesson.durationHours)}`,
        detail: `${instructorLabel(lesson)}${lesson.report ? " · Bilan enregistré" : ""}`, status, tone: tone === "brand" ? "info" : tone, href,
      });
    }
    (lesson.history ?? []).forEach((h, i) => {
      if (h.action !== "presence") events.push({ id: `rdv-${lesson.id}-${i}`, at: h.at, kind, title: `${label} · ${h.detail}`, detail: `${h.by} · Planning`, tone: "neutral", href });
    });
    (lesson.regularizations ?? []).forEach((r, i) =>
      events.push({ id: `solde-${lesson.id}-${i}`, at: r.at, kind: "finances", title: `Solde d'heures corrigé · ${r.hours > 0 ? "+" : "−"} ${formatHours(Math.abs(r.hours))}`, detail: `${r.by} · ${r.reason}`, tone: "info" }),
    );
  }

  for (const entry of file.reminders) {
    const money = !rights.finances && (entry.reason === "impaye" || entry.reason === "echeance" || entry.category === "Paiement reçu" || entry.category === "Lien de paiement");
    events.push({
      id: entry.id, at: entry.date, kind: JOURNAL_KINDS[entry.category],
      // Amounts need the right to see them: the event stays, the figure and the text go.
      title: money ? entry.label.split(" · ")[0] : entry.label,
      detail: `${entry.author} · ${entry.channel}${entry.simulation ? " · Démonstration" : ""}`,
      body: money ? undefined : [entry.message, entry.comment].filter(Boolean).join("\n\n") || undefined,
      status: entry.result, tone: entry.delivery ? DELIVERY_TONES[entry.delivery] : "neutral", pieces: entry.request !== undefined,
      confirm: rights.confirm && isPieceRequest(entry) && entry.request?.external === "a_confirmer" ? { studentId: file.profile.id, requestId: entry.id } : undefined,
    });
  }

  for (const piece of file.documents) {
    // Received from the student's space; what the office did with it is in the journal.
    if (!piece.uploadedAt || file.reminders.some((e) => e.date === piece.uploadedAt)) continue;
    events.push({ id: `piece-${piece.id}`, at: piece.uploadedAt, kind: "dossier", title: `Pièce reçue · ${publicPieceLabel(piece)}`, detail: "Espace élève", status: PIECE_STATUS_LABELS[piece.status], tone: PIECE_TONES[piece.status], href: `${page}?onglet=dossier` });
  }
  for (const note of file.internalNotes) events.push({ id: `note-${note.id}`, at: note.createdAt, kind: "dossier", title: "Note interne", detail: note.author, body: note.body, status: "Équipe", tone: "neutral", href: `${page}#memo` });

  for (const reply of replies) {
    events.push({
      id: `reponse-${reply.id}`, at: reply.at, kind: "messages", title: reply.subject, detail: `${reply.from} · ${reply.channel} · Répond à « ${rights.finances ? reply.reminder : reply.reminder.split(" · ")[0]} »`, body: reply.body,
      status: reply.handled ? "Réponse traitée" : "Réponse reçue", tone: reply.handled ? "success" : "info", href: "/gestion/automatisations",
    });
  }
  for (const message of file.communications) {
    const fromSchool = message.direction === "recu";
    // A reminder delivered in the mailbox is already in the journal, an answer to it just above.
    if (file.reminders.some((e) => e.date === message.sentAt) || replies.some((r) => r.id === message.id)) continue;
    events.push({
      id: `message-${message.id}`, at: message.sentAt, kind: "messages", title: message.subject, detail: `${fromSchool ? "École" : message.correspondent.name} · Messagerie`, body: message.body,
      status: fromSchool ? (message.readAt ? "Lu" : "Non lu") : "Reçu", tone: "neutral",
    });
  }

  if (rights.finances) {
    for (const payment of file.payments) {
      events.push({
        id: `paiement-${payment.id}`, at: payment.date, kind: "finances", title: `Règlement reçu · ${formatCurrency(payment.amount)}`,
        detail: `${PAYMENT_METHOD_META[payment.method].label} · ${payment.invoiceNumber}`, status: "Encaissé", tone: "success", href: `${page}?onglet=finances&finance=reglements`,
      });
    }
    for (const doc of billing) {
      const [label, tone] = DOCUMENT_STATUS[doc.status];
      const status = isDemoSigned(doc) ? "Signé • démo" : label;
      const href = rights.invoices ? `/gestion/administratif/devis-factures/${encodeURIComponent(doc.number)}` : undefined;
      events.push({ id: `document-${doc.id}`, at: doc.issuedAt, kind: "finances", title: `${DOCUMENT_LABELS[doc.kind]} · ${doc.title}`, detail: `${doc.number} · ${formatCurrency(doc.totals.totalTtc / 100)}`, status, tone, href });
      if (doc.kind === "devis") {
        // A link says nothing of a message sent, only that the quote can be signed at a distance.
        if (doc.sentAt) events.push({ id: `lien-${doc.id}`, at: doc.sentAt, kind: "finances", title: "Lien de signature du devis créé", detail: doc.number, tone: "neutral", href });
        for (const s of doc.signers ?? []) {
          if (s.signature) events.push({ id: `accord-${doc.id}-${s.role}`, at: s.signature.signedAt, kind: "finances", title: `Devis signé par ${s.name}`, detail: `${doc.number} · ${signatureProof(s.signature)}`, status: doc.status === "signe" ? status : "Signature partielle", tone: doc.status === "signe" ? "success" : "warning", href });
        }
        if (doc.refusal) events.push({ id: `refus-${doc.id}`, at: doc.refusal.at, kind: "finances", title: `Devis refusé par ${doc.refusal.by}`, detail: doc.number, body: doc.refusal.reason || undefined, status: "Refusé", tone: "danger", href });
      }
      // The invoices generated by a payment, and the deposit's, already have it above.
      if (doc.origin !== "administratif" || doc.installmentId) continue;
      const paid = doc.payments ?? (doc.payment ? [{ id: "solde", at: doc.payment.at, method: doc.payment.method, amount: doc.totals.totalTtc, by: "" }] : []);
      for (const p of paid) {
        events.push({
          id: `reglement-${doc.id}-${p.id}`, at: p.at, kind: "finances", title: `Règlement reçu · ${formatCurrency(p.amount / 100)}`,
          detail: [p.by, PAYMENT_METHOD_META[p.method].label, doc.number].filter(Boolean).join(" · "), status: "Encaissé", tone: "success", href,
        });
      }
    }
  }
  return events.sort((a, b) => b.at.localeCompare(a.at) || a.id.localeCompare(b.id));
}
