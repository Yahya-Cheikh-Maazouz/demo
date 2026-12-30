"use client";

import Link from "next/link";
import { useActionState, useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import {
  BookOpenCheck,
  CalendarClock,
  CalendarPlus,
  CalendarSync,
  CarFront,
  CircleAlert,
  CircleCheck,
  CircleDot,
  CircleX,
  Clock,
  Download,
  GraduationCap,
  History,
  Hourglass,
  Loader2,
  MapPin,
  MessageSquareText,
  Pencil,
  Phone,
  School,
  Undo2,
  UserRound,
  UserX,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button, ButtonLink, buttonStyles } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { SubmitButton } from "@/components/ui/submit-button";
import type { Tone } from "@/components/ui/tone";
import { NephValue } from "@/features/profil/neph-value";
import {
  formatCurrency,
  formatDateLong,
  formatDayOfMonth,
  formatDuration,
  formatPercent,
  formatMonthShort,
  formatTime,
  formatTimeRange,
  formatWeekdayShort,
  maskPhone,
} from "@/lib/format";
import {
  adminTopicLabel,
  IN_ROOM_LABEL,
  instructorLabel,
  motifsLabel,
  motifsOf,
  PLANNING_ALERT_LABELS,
  STAFF_CANCEL_REASON_LABELS,
} from "@/lib/planning-motifs";
import type { LessonIcsFile, LessonSmsReminder, PlanningLesson } from "@/lib/types";
import { LessonCancellationDetails, LessonRescheduleNote } from "../staff/lesson-history";
import { staffLessonStatus } from "../staff/lesson-outcome";
import { declarePresenceAction, lessonIcsAction, lessonSmsAction, lessonStatusAction, recordExamResultAction } from "./actions";
import { INITIAL_AGENDA_STATE, type AgendaActionState } from "./agenda-state";
import { AbsenceDialog } from "./absence-dialog";
import { CancelLessonDialog, DeleteLessonDialog } from "./cancel-lesson-dialog";
import type { PlanningPermissions } from "./planning-permissions";
import { SmsReminderDialog } from "./sms-reminder-dialog";

type LessonPanelProps = {
  lesson: PlanningLesson | null;
  open: boolean;
  onClose: () => void;
  /** Server time (ISO): « started » decides between presence and reminder actions. */
  now: string;
  permissions: PlanningPermissions;
  /** « Modifier le rendez-vous »: the board opens the form in edit mode. */
  onEdit: (lessonId: string) => void;
  /** « Replanifier »: the board opens the form in replan mode. */
  onReplan: (lessonId: string) => void;
  /**
   * An action succeeded: its confirmation message (the board closes the sheet and shows it).
   * `removed`: the lesson left the planning (« Supprimer »), so its card, which the focus would go
   * back to, is gone: the board puts the focus on the message.
   */
  onDone: (message: string, options?: { removed?: boolean }) => void;
};

type StatusMeta = { label: string; tone: Tone; icon: LucideIcon };

/** Status badge of the sheet (U02): « Confirmé », « Effectué · signé », « Absent », « Annulé · <motif »… */
export function sheetStatus(lesson: PlanningLesson): StatusMeta {
  switch (lesson.displayStatus) {
    case "confirme":
      return { label: "Confirmé", tone: "success", icon: CircleDot };
    case "effectue":
      return lesson.presence?.kind === "signee"
        ? { label: "Effectué · signé", tone: "success", icon: CircleCheck }
        : { label: "Effectué · signature en attente", tone: "warning", icon: Hourglass };
    case "annule": {
      if (lesson.noShow) return { label: "Absent", tone: "danger", icon: UserX };
      const staffReason = lesson.cancellation?.staffReason;
      if (staffReason) return { label: `Annulé · ${STAFF_CANCEL_REASON_LABELS[staffReason.kind]}`, tone: "neutral", icon: CircleX };
      return staffLessonStatus(lesson);
    }
    case "a_confirmer":
      return { label: "À confirmer", tone: "brand", icon: Hourglass };
    case "attente_paiement":
      return { label: "En attente de paiement", tone: "warning", icon: Clock };
    case "a_replanifier":
      return { label: "À replanifier", tone: "warning", icon: CalendarClock };
  }
}

/** « mar. 1 déc. » */
const shortDate = (iso: string) => `${formatWeekdayShort(iso)} ${formatDayOfMonth(iso)} ${formatMonthShort(iso)}`;
/** « 2 déc. 10:12 » */
const stamp = (iso: string) => `${formatDayOfMonth(iso)} ${formatMonthShort(iso)} ${formatTime(iso)}`;

function Detail({ label, icon: Icon, children }: { label: string; icon: LucideIcon; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="flex items-center gap-1.5 text-xs font-semibold text-ink-subtle">
        <Icon className="size-3.5 shrink-0" aria-hidden />
        {label}
      </dt>
      <dd className="mt-0.5 text-sm font-semibold break-words text-ink">{children}</dd>
    </div>
  );
}

/** A footer action with a subtitle: « Annuler la séance · Conserve l'historique ». */
function SensitiveAction({ label, subtitle, onClick }: { label: string; subtitle: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-haspopup="dialog"
      className="flex min-h-(--button-height) flex-col items-start justify-center rounded-xl px-3 py-1.5 text-left transition-colors hover:bg-danger-soft"
    >
      <span className="text-sm font-semibold text-danger">{label}</span>
      <span className="text-xs text-ink-subtle">{subtitle}</span>
    </button>
  );
}

/** Saves an .ics file from inside the open dialog (the rest of the page is inert while it is open). */
function saveFile(file: LessonIcsFile, container: HTMLElement | null) {
  const url = URL.createObjectURL(new Blob([file.content], { type: "text/calendar;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = file.fileName;
  link.hidden = true;
  (container ?? document.body).appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Google Agenda's « new event » form, prefilled: nothing reaches Google until the person saves it there. */
function googleCalendarUrl(lesson: PlanningLesson) {
  const stamp = (iso: string) => new Date(iso).toISOString().replace(/[-:]|\.\d{3}/g, "");
  const text = `${motifsLabel(lesson)} · ${lesson.student.firstName} ${lesson.student.lastName}`;
  return `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(text)}&dates=${stamp(lesson.start)}/${stamp(lesson.end)}`;
}

/**
 * « Résultat de l'examen » of an « Examen » RDV that took place (D16): « Admis » / « Ajourné »
 * ("planning.presence"), then the recorded result with « Corriger ». Without the right: the result,
 * or « Non renseigné ».
 */
function ExamResultSection({
  lesson,
  canRecord,
  onDone,
  onError,
}: {
  lesson: PlanningLesson;
  canRecord: boolean;
  onDone: (message: string) => void;
  onError: (message: string) => void;
}) {
  const [correcting, setCorrecting] = useState(false);
  const hintRef = useRef<HTMLParagraphElement>(null);
  const correctRef = useRef<HTMLButtonElement>(null);
  const toggled = useRef(false);
  const [, examAction] = useActionState(async (previous: AgendaActionState, formData: FormData) => {
    const next = await recordExamResultAction(previous, formData);
    if (next.status === "success") onDone(next.message ?? "Résultat de l'examen enregistré.");
    else onError(next.message ?? "Le résultat n'a pas pu être enregistré.");
    return next;
  }, INITIAL_AGENDA_STATE);

  // The button that was clicked disappears: keep the focus in the section.
  useEffect(() => {
    if (!toggled.current) return;
    if (correcting) hintRef.current?.focus();
    else correctRef.current?.focus();
  }, [correcting]);
  const toggle = (value: boolean) => {
    toggled.current = true;
    setCorrecting(value);
  };

  const result = lesson.examResult ?? null;
  const passed = result?.result === "admis";
  return (
    <section aria-labelledby="sheet-exam-result" className="space-y-3 rounded-2xl border border-line p-4 text-sm">
      <h3 id="sheet-exam-result" className="text-xs font-semibold tracking-wide text-ink-subtle uppercase">
        Résultat de l&apos;examen
      </h3>
      {result && !correcting ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <Badge tone={passed ? "success" : "danger"} icon={passed ? CircleCheck : CircleX}>
              {passed ? "Admis" : "Ajourné"}
            </Badge>
            <p className="text-ink-muted">
              {result.attempt === 1 ? "Premier passage" : `${result.attempt}ᵉ passage`} · saisi par {result.recordedBy} le{" "}
              <time dateTime={result.recordedAt}>{stamp(result.recordedAt)}</time>
            </p>
          </div>
          {canRecord && (
            <Button ref={correctRef} variant="ghost" icon={<Pencil className="size-4" aria-hidden />} onClick={() => toggle(true)}>
              Corriger
            </Button>
          )}
        </div>
      ) : canRecord ? (
        <form action={examAction} className="space-y-3">
          <input type="hidden" name="lessonId" value={lesson.id} />
          <p ref={hintRef} tabIndex={-1} className="rounded-lg text-ink-muted outline-none focus-visible:ring-2 focus-visible:ring-brand">
            {result ? "Choisissez le résultat corrigé : l'historique du rendez-vous garde la correction." : "L'examen a eu lieu : indiquez son résultat."}
          </p>
          <div className="flex flex-wrap gap-2">
            <SubmitButton name="result" value="admis" icon={<CircleCheck className="size-4" aria-hidden />} pendingLabel="Enregistrement…">
              Admis
            </SubmitButton>
            <SubmitButton name="result" value="ajourne" variant="secondary" icon={<CircleX className="size-4" aria-hidden />} pendingLabel="Enregistrement…">
              Ajourné
            </SubmitButton>
            {result && (
              <Button variant="ghost" onClick={() => toggle(false)}>
                Annuler
              </Button>
            )}
          </div>
        </form>
      ) : (
        <p className="text-ink-muted">Non renseigné.</p>
      )}
    </section>
  );
}

/**
 * Lesson sheet in a side drawer, so the planning stays in view (P6, S01–S03): status, student,
 * motif, duration, date; instructor or « En Salle », vehicle, place, credit of hours, progress,
 * payment; then the actions allowed by the lesson's state and the person's rights. Every success
 * goes to `onDone`; errors stay in the sheet.
 */
export function LessonPanel({ lesson, open, onClose, now, permissions, onEdit, onReplan, onDone }: LessonPanelProps) {
  const [dialog, setDialog] = useState<"cancel" | "delete" | "absent" | "excuse" | "sms" | null>(null);
  const [reminder, setReminder] = useState<LessonSmsReminder | null>(null);
  const [error, setError] = useState<{ message: string; id: number } | null>(null);
  const [reading, setReading] = useState<"ics" | "sms" | null>(null);
  const [isReading, startReading] = useTransition();
  const containerRef = useRef<HTMLDivElement>(null);
  const errorRef = useRef<HTMLDivElement>(null);

  const fail = (message: string) => setError((previous) => ({ message, id: (previous?.id ?? 0) + 1 }));
  const finish = (message: string, options?: { removed?: boolean }) => {
    setDialog(null);
    setError(null);
    onDone(message, options);
  };

  // A failed action disabled its button: bring the focus to the explanation.
  useEffect(() => {
    if (error) errorRef.current?.focus();
  }, [error]);

  // « Confirmer la séance signée », « Corriger : présent » (an absence has its own dialog).
  const [, presenceAction] = useActionState(async (previous: AgendaActionState, formData: FormData) => {
    const next = await declarePresenceAction(previous, formData);
    if (next.status === "success") {
      const charged = next.chargedHours ?? 0;
      const hours =
        charged > 0
          ? ` ${formatDuration(charged)} ${charged > 1 ? "débitées" : "débitée"} du solde de l'élève.`
          : charged < 0
            ? ` ${formatDuration(-charged)} ${-charged > 1 ? "recréditées" : "recréditée"} à l'élève.`
            : "";
      finish(`${next.message ?? "Présence enregistrée."}${hours}`);
    } else fail(next.message ?? "Action impossible sur ce rendez-vous.");
    return next;
  }, INITIAL_AGENDA_STATE);

  // A request « À confirmer »: confirm it or refuse it.
  const [, reviewAction] = useActionState(async (previous: AgendaActionState, formData: FormData) => {
    const next = await lessonStatusAction(previous, formData);
    if (next.status === "success") finish(next.message ?? "Demande traitée.");
    else fail(next.message ?? "Action impossible sur ce rendez-vous.");
    return next;
  }, INITIAL_AGENDA_STATE);

  if (!lesson) return null;
  const lessonId = lesson.id;

  function exportIcs() {
    if (isReading) return;
    setError(null);
    setReading("ics");
    startReading(async () => {
      const result = await lessonIcsAction(lessonId);
      if (result.status === "error") {
        fail(result.message);
        return;
      }
      saveFile(result.file, containerRef.current);
      finish(`Rendez-vous exporté : ouvrez ${result.file.fileName} pour l'ajouter à votre agenda.`);
    });
  }

  function prepareSms() {
    if (isReading) return;
    setError(null);
    setReading("sms");
    startReading(async () => {
      const result = await lessonSmsAction(lessonId);
      if (result.status === "error") {
        fail(result.message);
        return;
      }
      setReminder(result.reminder);
      setDialog("sms");
    });
  }

  const status = sheetStatus(lesson);
  const student = lesson.student;
  const studentName = `${student.firstName} ${student.lastName}`;
  const active = lesson.status === "confirme" || lesson.status === "attente_paiement";
  const request = lesson.status === "a_confirmer";
  const started = lesson.start <= now;
  const absent = lesson.status === "annule" && Boolean(lesson.noShow);
  const done = lesson.status === "effectue";
  const toReplan = lesson.status === "a_replanifier";
  const desk = adminTopicLabel(lesson);
  // « Résultat de l'examen » (D16): an « Examen » RDV that has started and still takes place.
  const examOver = motifsOf(lesson).includes("examen") && started && (active || done);

  const can = {
    livret: permissions.canSeeLivret,
    replan: permissions.canEdit && (toReplan || active || request),
    ics: permissions.canExport && (active || request || done),
    sms: permissions.canExport && (active || request) && !started,
    presence: permissions.canPresence && active && started,
    // Done without a declared presence (closed outside the tablet's signature): it can still be confirmed signed.
    confirmDone: permissions.canPresence && done && !lesson.presence,
    correct: permissions.canPresence && absent,
    review: (permissions.canCreate || permissions.canEdit) && request,
    edit: permissions.canEdit && (active || request),
    cancel: permissions.canCancel && lesson.status !== "annule" && !done,
    delete: permissions.canDelete && !done,
  };
  const hasActions = can.livret || can.replan || can.ics || can.sms || can.presence || can.confirmDone || can.correct;
  const busy = (what: "ics" | "sms") => isReading && reading === what;

  const vehicle = lesson.vehicle
    ? `${lesson.vehicle.label} (${lesson.vehicle.gearbox === "manuelle" ? "Manuelle" : "Automatique"})`
    : lesson.instructor
      ? "Aucun"
      : "Aucun · séance en salle";
  const progress = student.progress && student.progress.total > 0
    ? `${formatPercent(100 * student.progress.acquired / student.progress.total)} · ${student.progress.acquired}/${student.progress.total} compétences`
    : "Non renseignée";
  const creditTone = student.creditLabel === "Non renseigné" ? "text-ink" : student.afterReservationsHours < 0 ? "text-danger" : student.afterReservationsHours > 0 ? "text-success" : "text-ink";
  const staffReason = lesson.status === "annule" ? lesson.cancellation?.staffReason : undefined;

  return (
    <>
      {/*
        Siblings of the sheet, not children: Escape in one of them must not close the sheet too.
        Rendered before it: on a success both close in the same render, and the confirmation must
        close first, so the focus goes back into the sheet and then, the sheet closing, to the card
        that opened it (closed the other way round, the focus was lost on <body>).
      */}
      <CancelLessonDialog key={`cancel-${lesson.id}`} open={dialog === "cancel"} onClose={() => setDialog(null)} lesson={lesson} onDone={finish} />
      <DeleteLessonDialog
        key={`delete-${lesson.id}`}
        open={dialog === "delete"}
        onClose={() => setDialog(null)}
        lesson={lesson}
        onDone={(message) => finish(message, { removed: true })}
      />
      {(dialog === "excuse" || dialog === "absent") && (
        <AbsenceDialog
          open
          onClose={() => setDialog(null)}
          lesson={lesson}
          studentName={studentName}
          available={student.afterReservationsHours}
          initial={dialog === "excuse" ? "excusee" : "absent"}
          // An excused absence leaves the planning, its card with it.
          onDone={(message, decision) => finish(message, decision === "excusee" ? { removed: true } : undefined)}
        />
      )}
      <SmsReminderDialog open={dialog === "sms"} onClose={() => setDialog(null)} reminder={reminder} />

      <Dialog
        open={open}
        onClose={onClose}
        variant="drawer"
        title={studentName}
        description={`${motifsLabel(lesson)} · ${formatDuration(lesson.durationHours)} · ${shortDate(lesson.start)} à ${formatTime(lesson.start)}`}
      >
        <div ref={containerRef} className="space-y-5 lg:flex lg:min-h-full lg:flex-col lg:space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={status.tone} icon={status.icon} className={lesson.displayStatus === "confirme" ? "ring-1 ring-success/40 ring-inset" : undefined}>
              {status.label}
            </Badge>
            {lesson.alerts.map((kind) => (
              <Badge key={kind} tone="danger" icon={CircleAlert}>
                Alerte · {PLANNING_ALERT_LABELS[kind]}
              </Badge>
            ))}
            {lesson.exception && <Badge tone="warning">Exception financière</Badge>}
            {lesson.seriesId && <Badge tone="neutral">Série hebdomadaire</Badge>}
          </div>

          <dl className="grid grid-cols-1 gap-x-4 gap-y-3.5 rounded-2xl border border-line p-4 min-[380px]:grid-cols-2 lg:gap-y-2 lg:p-3">
            <Detail label="Moniteur" icon={lesson.instructor ? UserRound : School}>
              {lesson.instructor ? instructorLabel(lesson) : IN_ROOM_LABEL}
            </Detail>
            <Detail label="Crédit d'heures" icon={Wallet}>
              <span className={creditTone}>{student.creditLabel}</span>
            </Detail>
            <Detail label="Véhicule" icon={CarFront}>
              {vehicle}
            </Detail>
            <Detail label="Progression" icon={GraduationCap}>
              {progress}
            </Detail>
            <Detail label="Lieu" icon={MapPin}>
              {lesson.meetingPoint}
            </Detail>
            <Detail label="Règlement" icon={Wallet}>
              {student.amountDue > 0 ? (
                <span className="flex flex-wrap items-baseline gap-x-1.5">
                  <span className="text-danger">{formatCurrency(student.amountDue, { round: true })} à payer</span>
                  {permissions.canCollect && (
                    <>
                      <span aria-hidden className="text-ink-subtle">
                        ·
                      </span>
                      <Link href={`/gestion/caisse?eleve=${encodeURIComponent(student.id)}`} className="text-brand underline-offset-2 hover:underline">
                        Encaisser
                      </Link>
                    </>
                  )}
                </span>
              ) : (
                "À jour"
              )}
            </Detail>
            {desk && (
              <div className="min-[380px]:col-span-2">
                <Detail label="Objet" icon={BookOpenCheck}>
                  {desk}
                </Detail>
              </div>
            )}
          </dl>

          <p className="text-sm text-ink-muted">
            Réservé par : {lesson.reservedBy?.name ?? lesson.createdBy ?? studentName}
            {lesson.reservedBy?.source === "agence"
              ? ` · Agence · ${{ gerant: "Gérant", assistante: "Secrétaire", moniteur: "Moniteur" }[lesson.reservedBy.role]}`
              : lesson.reservedBy?.source === "eleve" ? " · Espace élève" : ""}
          </p>

          {permissions.canSeeStudents && (
            <section aria-label="Élève" className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-ink-subtle">NEPH</p>
                <NephValue neph={student.neph} />
              </div>
              <div className="flex flex-wrap gap-2">
                {student.phone && (
                  <a href={`tel:${student.phone.replace(/\s/g, "")}`} className={buttonStyles({ variant: "secondary" })}>
                    <Phone className="size-4" aria-hidden />
                    Appeler
                    <span className="font-medium text-ink-muted tabular-nums">{maskPhone(student.phone)}</span>
                  </a>
                )}
                <ButtonLink href={`/gestion/eleves/${student.id}`} variant="ghost" icon={<UserRound className="size-4" aria-hidden />}>
                  Fiche élève
                </ButtonLink>
              </div>
            </section>
          )}

          {toReplan && lesson.replan && (
            <Alert tone="warning" icon={CalendarClock} title="À replanifier">
              Déplacé par une règle d&apos;indisponibilité ({lesson.replan.reason}). Horaire initial :{" "}
              {formatDateLong(lesson.replan.previousStart)} · {formatTimeRange(lesson.replan.previousStart, lesson.replan.previousEnd)}.
            </Alert>
          )}

          <LessonRescheduleNote lesson={lesson} />

          {lesson.objective && (active || request) && (
            <p className="rounded-xl bg-brand-soft px-3.5 py-2.5 text-sm text-ink">
              <span className="font-semibold">Consigne :</span> {lesson.objective}
            </p>
          )}

          {lesson.studentReadyAt && active && (
            <p className="flex items-center gap-2 text-sm font-semibold text-success">
              <CircleCheck className="size-4" aria-hidden />
              L&apos;élève a confirmé sa présence.
            </p>
          )}

          {staffReason ? (
            <section aria-labelledby="sheet-cancellation" className="space-y-1.5 rounded-2xl border border-line p-4 text-sm">
              <h3 id="sheet-cancellation" className="text-xs font-semibold tracking-wide text-ink-subtle uppercase">
                Annulation
              </h3>
              <p className="text-ink">
                <span className="font-semibold">{STAFF_CANCEL_REASON_LABELS[staffReason.kind]}</span>
                {lesson.cancellation && (
                  <>
                    {" "}
                    · par {staffReason.by}, le <time dateTime={lesson.cancellation.at}>{stamp(lesson.cancellation.at)}</time>
                  </>
                )}
              </p>
              {staffReason.comment && <p className="text-ink-muted">« {staffReason.comment} »</p>}
              <p className="text-ink-muted">Aucune heure décomptée : le créneau a été libéré.</p>
            </section>
          ) : (
            <LessonCancellationDetails lesson={lesson} studentName={studentName} canReview={permissions.canReviewProofs} onDone={finish} />
          )}

          {lesson.regularizations && lesson.regularizations.length > 0 && (
            <ul className="space-y-1 text-sm text-ink-muted">
              {lesson.regularizations.map((r) => (
                <li key={r.at} className="flex items-start gap-2">
                  <Undo2 className="mt-0.5 size-4 shrink-0 text-ink-subtle" aria-hidden />
                  <span>
                    Régularisation : {formatDuration(Math.abs(r.hours))} {r.hours > 0 ? "recréditée" : "débitée"}
                    {Math.abs(r.hours) > 1 ? "s" : ""} le {stamp(r.at)} par {r.by}. {r.reason}
                  </span>
                </li>
              ))}
            </ul>
          )}

          {examOver && <ExamResultSection lesson={lesson} canRecord={permissions.canPresence} onDone={finish} onError={fail} />}

          {can.review && (
            <form action={reviewAction}>
              <input type="hidden" name="lessonId" value={lesson.id} />
              <Alert
                tone="info"
                title={lesson.createdBy ? "Rendez-vous à confirmer" : "Demande de l'élève à confirmer"}
                action={
                  <>
                    <SubmitButton name="status" value="accepte" icon={<CircleCheck className="size-4" aria-hidden />} pendingLabel="Confirmation…">
                      Confirmer
                    </SubmitButton>
                    <SubmitButton name="status" value="refuse" variant="secondary" icon={<CircleX className="size-4" aria-hidden />} pendingLabel="Refus…">
                      Refuser
                    </SubmitButton>
                  </>
                }
              >
                {lesson.createdBy
                  ? `Créé « À confirmer » par ${lesson.createdBy}. Le créneau reste retenu jusqu'à la confirmation.`
                  : "L'élève a demandé ce créneau en ligne. Il reste réservé jusqu'à votre réponse."}
              </Alert>
            </form>
          )}

          {hasActions && (
            <form action={presenceAction} aria-label="Actions de la séance" className="flex flex-wrap gap-2 border-t border-line pt-4 lg:pt-3">
              <input type="hidden" name="lessonId" value={lesson.id} />
              {can.livret && (
                <ButtonLink
                  href={`/gestion/eleves/${student.id}#suivi-terrain`}
                  variant="secondary"
                  icon={<BookOpenCheck className="size-4" aria-hidden />}
                >
                  Livret pédagogique (REMC)
                </ButtonLink>
              )}
              {can.replan && (
                <Button variant="secondary" icon={<CalendarSync className="size-4" aria-hidden />} onClick={() => onReplan(lesson.id)}>
                  Replanifier
                </Button>
              )}
              {can.ics && (
                <ButtonLink
                  href={googleCalendarUrl(lesson)}
                  target="_blank"
                  rel="noopener noreferrer"
                  variant="secondary"
                  icon={<CalendarPlus className="size-4" aria-hidden />}
                >
                  Ajouter à Google Agenda
                </ButtonLink>
              )}
              {can.ics && (
                <Button
                  variant="secondary"
                  aria-busy={busy("ics") || undefined}
                  icon={busy("ics") ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Download className="size-4" aria-hidden />}
                  onClick={exportIcs}
                >
                  Ajouter au calendrier Apple
                </Button>
              )}
              {can.sms && (
                <Button
                  variant="secondary"
                  aria-haspopup="dialog"
                  aria-busy={busy("sms") || undefined}
                  icon={busy("sms") ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <MessageSquareText className="size-4" aria-hidden />}
                  onClick={prepareSms}
                >
                  Envoyer un rappel SMS
                </Button>
              )}
              {can.presence && (
                <>
                  <SubmitButton name="presence" value="signee" variant="secondary" icon={<CircleCheck className="size-4" aria-hidden />} pendingLabel="Enregistrement…">
                    Confirmer la séance signée
                  </SubmitButton>
                  <Button variant="danger-ghost" aria-haspopup="dialog" icon={<UserX className="size-4" aria-hidden />} onClick={() => setDialog("absent")}>
                    Marquer absent
                  </Button>
                </>
              )}
              {(can.presence || can.correct) && (
                <Button variant="danger-ghost" aria-haspopup="dialog" icon={<UserX className="size-4" aria-hidden />} onClick={() => setDialog("excuse")}>
                  Absence excusée (non facturée)
                </Button>
              )}
              {can.confirmDone && (
                <SubmitButton name="presence" value="signee" variant="secondary" icon={<CircleCheck className="size-4" aria-hidden />} pendingLabel="Enregistrement…">
                  Confirmer la séance signée
                </SubmitButton>
              )}
              {can.correct && (
                <SubmitButton name="presence" value="corriger" variant="secondary" icon={<Undo2 className="size-4" aria-hidden />} pendingLabel="Correction…">
                  Corriger : présent
                </SubmitButton>
              )}
            </form>
          )}

          {error && (
            <div ref={errorRef} tabIndex={-1} className="rounded-2xl outline-none">
              <Alert tone="danger" role="alert">
                {error.message}
              </Alert>
            </div>
          )}

          {lesson.history && lesson.history.length > 0 && (
            <details className="group rounded-2xl border border-line">
              <summary className="flex min-h-(--button-height) items-center gap-2 rounded-2xl px-4 text-sm font-semibold text-ink hover:bg-subtle">
                <History className="size-4 text-ink-subtle" aria-hidden />
                Historique ({lesson.history.length})
              </summary>
              <ol className="space-y-2 border-t border-line px-4 py-3 text-sm">
                {lesson.history.map((entry, index) => (
                  <li key={`${entry.at}-${index}`} className="text-ink-muted">
                    <span className="font-semibold text-ink tabular-nums">
                      <time dateTime={entry.at}>{stamp(entry.at)}</time>
                    </span>{" "}
                    · {entry.by} · {entry.detail}
                  </li>
                ))}
              </ol>
            </details>
          )}

          <div className="sticky bottom-0 -mx-(--modal-padding) -mb-[calc(1rem+env(safe-area-inset-bottom))] flex flex-col gap-3 border-t border-line bg-surface px-(--modal-padding) pt-4 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:flex-row lg:mt-auto lg:gap-2 lg:pt-3 sm:flex-wrap sm:items-center sm:justify-between">
            <div className="flex flex-wrap gap-1">
              {can.cancel && <SensitiveAction label="Annuler la séance" subtitle="Conserve l'historique" onClick={() => setDialog("cancel")} />}
              {can.delete && <SensitiveAction label="Supprimer" subtitle="Erreur de saisie" onClick={() => setDialog("delete")} />}
            </div>
            <div className="flex flex-col-reverse gap-2 sm:ml-auto sm:flex-row">
              <Button variant="secondary" onClick={onClose}>
                Fermer
              </Button>
              {can.edit && (
                <Button icon={<Pencil className="size-4" aria-hidden />} onClick={() => onEdit(lesson.id)}>
                  Modifier le rendez-vous
                </Button>
              )}
            </div>
          </div>
        </div>
      </Dialog>
    </>
  );
}
