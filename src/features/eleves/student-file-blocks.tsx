import Link from "next/link";
import { CalendarClock, ReceiptText, WalletCards } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { LESSON_TYPE_META } from "@/features/planning/lesson-meta";
import { hoursWord, staffLessonStatus } from "@/features/planning/staff/lesson-outcome";
import { fieldCancelLabel } from "@/lib/pedagogy";
import { PAYMENT_METHOD_META } from "@/features/paiements/payment-meta";
import { formatCurrency, formatDateShort, formatHours, formatTimeRange } from "@/lib/format";
import type { ClientBillingDocument, Installment, Lesson, Payment } from "@/lib/types";
import { instructorLabel } from "@/lib/planning-motifs";

const HISTORY_LIMIT = 8;

/** Upcoming lessons, then the latest ones. */
export function StudentLessons({ upcoming, history, compact = false }: { upcoming: Lesson[]; history: Lesson[]; compact?: boolean }) {
  const rows = [
    ...upcoming.map((lesson) => ({ lesson, upcoming: true })),
    ...history.slice(0, HISTORY_LIMIT).map((lesson) => ({ lesson, upcoming: false })),
  ];
  if (rows.length === 0) {
    return <EmptyState icon={CalendarClock} title="Aucune leçon" description="Les RDV de l'élève apparaîtront ici." />;
  }
  return (
    <ul className="divide-y divide-line">
      {rows.map(({ lesson, upcoming: isUpcoming }) => {
        const status = staffLessonStatus(lesson);
        const type = LESSON_TYPE_META[lesson.type];
        const charged = lesson.status === "annule" ? (lesson.chargedHours ?? 0) : 0;
        return (
          <li key={lesson.id} className={`flex flex-wrap items-center gap-x-3 gap-y-1 ${compact ? "py-1.5" : "py-2.5"}`}>
            <span className={`w-24 shrink-0 font-semibold text-ink tabular-nums ${compact ? "text-xs" : "text-sm"}`}>{formatDateShort(lesson.start)}</span>
            <span className={`w-28 shrink-0 text-ink-muted tabular-nums ${compact ? "text-xs" : "text-sm"}`}>{formatTimeRange(lesson.start, lesson.end)}</span>
            <span className={`flex min-w-0 flex-1 items-center gap-2 text-ink ${compact ? "text-xs" : "text-sm"}`}>
              <type.icon className="size-4 shrink-0 text-brand" aria-hidden />
              <span className="truncate">
                {type.label} · {instructorLabel(lesson)}
              </span>
            </span>
            <span className="flex items-center gap-2">
              {isUpcoming && <span className="sr-only">À venir :</span>}
              <Badge tone={status.tone} icon={status.icon}>
                {status.label}
              </Badge>
              {charged > 0 && (
                <span className="text-xs font-semibold text-ink-muted tabular-nums">
                  {formatHours(charged)} {hoursWord(charged, "due", "dues")}
                </span>
              )}
              {lesson.cancellation?.justification?.decision === "en_attente" && (
                <Link href="/gestion" className="text-xs font-semibold text-brand underline underline-offset-2 hover:text-brand-strong">
                  Examiner le justificatif
                </Link>
              )}
            </span>
            {/* Reported from the instructor's tablet: the reason and the comment. */}
            {lesson.status === "annule" && lesson.cancellation?.field && (
              <p className="w-full text-xs text-ink-muted">
                Signalée sur la tablette par {lesson.cancellation.field.reportedBy} : {fieldCancelLabel(lesson.cancellation.field.reason, lesson)}
                {lesson.cancellation.field.comment && <> — « {lesson.cancellation.field.comment} »</>}
              </p>
            )}
          </li>
        );
      })}
      {history.length > HISTORY_LIMIT && (
        <li className="pt-3 text-sm text-ink-subtle">
          + {history.length - HISTORY_LIMIT} leçons plus anciennes
        </li>
      )}
    </ul>
  );
}

export function StudentPayments({ payments }: { payments: Payment[] }) {
  if (payments.length === 0) {
    return <EmptyState icon={ReceiptText} title="Aucun paiement" description="Les encaissements de l'élève apparaîtront ici." />;
  }
  return (
    <ul className="divide-y divide-line">
      {payments.map((payment) => {
        const method = PAYMENT_METHOD_META[payment.method];
        return (
          <li key={payment.id} className="flex items-center gap-2.5 py-2.5">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-subtle text-ink-muted">
              <method.icon className="size-4" aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-semibold text-ink tabular-nums">{formatCurrency(payment.amount)}</span>
              <span className="block truncate text-sm text-ink-muted">
                {method.label} · {formatDateShort(payment.date)} · {payment.invoiceNumber}
              </span>
            </span>
            {payment.hours > 0 && (
              <span className="shrink-0 text-sm font-semibold text-success tabular-nums">+ {formatHours(payment.hours)}</span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

const BILLING_KIND_LABELS: Record<ClientBillingDocument["kind"], string> = { devis: "Devis", facture: "Facture", avoir: "Avoir" };
const BILLING_STATUS_LABELS: Record<ClientBillingDocument["status"], string> = {
  brouillon: "Brouillon", a_signer: "À signer", signe: "Signé", refuse: "Refusé", expire: "Expiré",
  a_payer: "À payer", payee: "Payée", annulee: "Annulée", emis: "Émis",
};

export function StudentBillingDocuments({ documents }: { documents: ClientBillingDocument[] }) {
  if (documents.length === 0) return <EmptyState icon={ReceiptText} title="Aucun document commercial" description="Les devis, factures et avoirs adressés à cet élève apparaîtront ici." />;
  return <ul className="divide-y divide-line">
    {documents.map((document) => {
      const tone = document.status === "payee" || document.status === "signe" ? "success" : document.status === "a_payer" || document.status === "a_signer" ? "warning" : document.status === "refuse" || document.status === "annulee" ? "danger" : "neutral";
      return <li key={document.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5">
        <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold text-ink">{document.number} · {BILLING_KIND_LABELS[document.kind]}</p><p className="truncate text-xs text-ink-muted">{document.title} · {formatDateShort(document.issuedAt)}</p></div>
        <span className="text-sm font-semibold tabular-nums text-ink">{formatCurrency(document.totals.totalTtc / 100)}</span>
        <Badge tone={tone}>{BILLING_STATUS_LABELS[document.status]}</Badge>
      </li>;
    })}
  </ul>;
}

const INSTALLMENT_STATUS_LABELS: Record<Installment["status"], string> = { a_venir: "À venir", payee: "Réglée", en_retard: "En retard" };

export function StudentInstallments({ installments, now }: { installments: Installment[]; now: string }) {
  if (installments.length === 0) return <EmptyState icon={WalletCards} title="Aucune échéance" description="Aucun échéancier de règlement n’est enregistré pour cet élève." />;
  return <ul className="divide-y divide-line">
    {installments.map((installment) => {
      const isLate = installment.status !== "payee" && Date.parse(installment.dueAt) < Date.parse(now);
      const label = isLate ? "En retard" : INSTALLMENT_STATUS_LABELS[installment.status];
      return <li key={installment.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5">
        <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold text-ink">{installment.label}</p><p className="text-xs text-ink-muted">Échéance · {formatDateShort(installment.dueAt)}{installment.contractReference ? ` · ${installment.contractReference}` : ""}</p></div>
        <span className="text-sm font-semibold tabular-nums text-ink">{formatCurrency(installment.amount)}</span>
        <Badge tone={installment.status === "payee" ? "success" : isLate ? "danger" : "neutral"}>{label}</Badge>
      </li>;
    })}
  </ul>;
}

/** Internal Autozen messages and notifications. External e-mail/SMS delivery is not implied. */
