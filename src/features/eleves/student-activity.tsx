import Link from "next/link";
import { CalendarClock, ReceiptText, MessageSquareText, WalletCards } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { LESSON_TYPE_META } from "@/features/planning/lesson-meta";
import { hoursWord, staffLessonStatus } from "@/features/planning/staff/lesson-outcome";
import { fieldCancelLabel } from "@/lib/pedagogy";
import { PAYMENT_METHOD_META } from "@/features/paiements/payment-meta";
import { formatCurrency, formatDateShort, formatHours, formatRelativeDay, formatTime, formatTimeRange } from "@/lib/format";
import type { ClientBillingDocument, Installment, Lesson, Message, Payment, StudentFile } from "@/lib/types";
import { instructorLabel } from "@/lib/planning-motifs";

/** Compact six-month recap used at the top of the staff dossier. */
export function StudentStats({ stats, now, targetHours }: { stats: StudentFile["stats"]; now: string; targetHours: number }) {
  const months = stats.hoursByMonth;
  let runningHours = 0;
  const cumulative = months.map(({ month, hours }) => {
    runningHours += hours;
    return { month, hours: runningHours };
  });
  const sixMonthHours = months.reduce((sum, month) => sum + month.hours, 0);
  const scaleMax = Math.max(1, targetHours, ...cumulative.map((item) => item.hours));
  const baseline = 68;
  const chartHeight = 48;
  const points = cumulative.map(({ hours }, index) => {
    const x = cumulative.length < 2 ? 300 : 24 + (index * 552) / (cumulative.length - 1);
    const y = baseline - (hours / scaleMax) * chartHeight;
    return { x, y, hours };
  });
  const polyline = points.map(({ x, y }) => `${x},${y}`).join(" ");
  const areaPath = points.length
    ? `M ${points[0].x},${baseline} L ${points.map(({ x, y }) => `${x},${y}`).join(" L ")} L ${points[points.length - 1].x},${baseline} Z`
    : "";
  const objectiveY = baseline - (targetHours / scaleMax) * chartHeight;
  const trackedSessions = stats.completedLessons + stats.noShows;
  const rhythm = stats.attendanceRate === null ? "À démarrer" : stats.attendanceRate >= 85 ? "Rythme régulier" : "Rythme à suivre";
  return (
    <Card className="overflow-hidden rounded-xl">
      <CardHeader compact title="Récapitulatif" description="Présence, volume de conduite et assiduité observés sur six mois." action={<span className="rounded-full bg-success-soft px-2.5 py-1 text-[10px] font-semibold text-success">{rhythm}</span>} />
      <CardBody compact className="space-y-2.5 pt-2.5 pb-3">
        <dl className="grid grid-cols-3 divide-x divide-line">
          <div className="min-w-0 px-2 first:pl-0">
            <dt className="text-[10px] font-medium text-ink-subtle">Présence</dt>
            <dd className="text-base font-bold leading-tight text-ink tabular-nums">{stats.attendanceRate === null ? "—" : `${stats.attendanceRate} %`}</dd>
            <dd className="truncate text-[10px] text-ink-muted">{trackedSessions ? `${stats.completedLessons} sur ${trackedSessions} séances suivies` : "Pas encore de séance"}</dd>
          </div>
          <div className="min-w-0 px-2">
            <dt className="text-[10px] font-medium text-ink-subtle">Heures effectuées</dt>
            <dd className="text-base font-bold leading-tight text-ink tabular-nums">{formatHours(sixMonthHours)}</dd>
            <dd className="truncate text-[10px] text-ink-muted">Sur les six derniers mois</dd>
          </div>
          <div className="min-w-0 px-2">
            <dt className="text-[10px] font-medium text-ink-subtle">Séances réalisées</dt>
            <dd className="text-base font-bold leading-tight text-ink tabular-nums">{stats.completedLessons}</dd>
            <dd className="truncate text-[10px] text-ink-muted">{stats.noShows} absence{stats.noShows > 1 ? "s" : ""} · {stats.cancellations} annulation{stats.cancellations > 1 ? "s" : ""}</dd>
          </div>
        </dl>
        <section aria-label="Progression des heures de conduite des six derniers mois" className="border-t border-line pt-2">
          <div className="mb-1 flex flex-wrap items-baseline justify-between gap-1">
            <h3 className="text-xs font-semibold text-ink">Progression vers les {formatHours(targetHours)}</h3>
            <p className="text-[10px] text-ink-muted">{formatHours(sixMonthHours)} réalisées sur {formatHours(targetHours)}</p>
          </div>
          <svg role="img" aria-label={`Heures cumulées sur six mois : ${cumulative.map(({ month, hours }) => `${month} ${formatHours(hours)}`).join(", ")}. Objectif ${formatHours(targetHours)}.`} viewBox="0 0 600 82" preserveAspectRatio="none" className="h-16 w-full overflow-visible">
            <line x1="20" y1={baseline} x2="580" y2={baseline} stroke="var(--color-line)" strokeWidth="1" />
            <line x1="20" y1={objectiveY} x2="580" y2={objectiveY} stroke="var(--color-success)" strokeDasharray="4 5" strokeWidth="1" opacity="0.6" />
            <path d={areaPath} fill="var(--color-brand)" fillOpacity="0.1" />
            {points.length > 1 && <polyline points={polyline} fill="none" stroke="var(--color-brand)" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />}
            {points.map(({ x, y, hours }, index) => <circle key={months[index].month} cx={x} cy={y} r="3" fill="var(--color-brand)"><title>{months[index].month} · {formatHours(hours - (index ? points[index - 1].hours : 0))}</title></circle>)}
          </svg>
          <div className="grid grid-cols-6 gap-1 text-center text-[9px] text-ink-subtle">{months.map(({ month }) => <span key={month}>{month}</span>)}</div>
          <p className="mt-1 flex flex-wrap justify-between gap-x-3 gap-y-0.5 text-[9px] text-ink-subtle"><span>{stats.cancellations} annulation{stats.cancellations > 1 ? "s" : ""}</span><span>{stats.lateCancellations} tardive{stats.lateCancellations > 1 ? "s" : ""}</span><span>Objectif {formatHours(targetHours)}</span></p>
        </section>
        <div className="flex flex-wrap justify-between gap-x-3 gap-y-1 border-t border-line pt-2 text-[10px] text-ink-muted">
          <span>Dernier RDV : {stats.lastLesson ? `${formatRelativeDay(stats.lastLesson.start, now)} · ${formatTime(stats.lastLesson.start)}` : "aucun"}</span>
          <span>RDV à venir : {stats.nextLesson ? `${formatRelativeDay(stats.nextLesson.start, now)} · ${formatTime(stats.nextLesson.start)}` : "aucun"}</span>
        </div>
      </CardBody>
    </Card>
  );
}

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
export function StudentCommunications({ messages }: { messages: Message[] }) {
  if (messages.length === 0) return <EmptyState icon={MessageSquareText} title="Aucun message" description="Les messages internes de l’élève apparaîtront ici." />;
  return (
    <ul className="divide-y divide-line">
      {messages.map((message) => {
        const received = message.direction === "recu";
        return <li key={message.id} className="flex gap-3 py-3 first:pt-0 last:pb-0">
          <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-brand-soft text-brand"><MessageSquareText className="size-4" aria-hidden /></span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <p className="font-semibold text-ink">{message.subject}</p>
              <Badge tone={received && !message.readAt ? "info" : "neutral"}>{received ? message.readAt ? "Lu par l’élève" : "Non lu par l’élève" : "Reçu de l’élève"}</Badge>
            </div>
            <p className="text-xs text-ink-subtle">{received ? "École → élève" : "Élève → école"} · {message.correspondent.name} · {formatDateShort(message.sentAt)} à {formatTime(message.sentAt)}</p>
            <p className="mt-1 line-clamp-3 whitespace-pre-line text-sm text-ink-muted">{message.body}</p>
          </div>
        </li>;
      })}
    </ul>
  );
}
