"use client";

import Link from "next/link";
import { useActionState, useEffect, useRef, type ReactNode } from "react";
import {
  ArrowRight,
  BookOpen,
  CalendarClock,
  CalendarDays,
  CalendarPlus,
  CalendarSync,
  CalendarX,
  CarFront,
  Check,
  Clock,
  CreditCard,
  DoorOpen,
  FileText,
  Lock,
  LogOut,
  MapPin,
  NotebookPen,
  Paperclip,
  Phone,
  Target,
  UserRound,
  Users,
  type LucideIcon,
} from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button, ButtonLink, buttonStyles } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { SubmitButton } from "@/components/ui/submit-button";
import { ReadOnlyNotice } from "@/features/abonnement/read-only-notice";
import { formatDateLong, formatHours, formatTimeRange } from "@/lib/format";
import type { BookingRules, Lesson, StudentCodeSession } from "@/lib/types";
import {
  CODE_SESSION_TITLE,
  codeSessionStatusMeta,
  isRescheduledPending,
  LESSON_TYPE_META,
  STUDENT_TYPE_TITLE,
  studentStatusMeta,
} from "../lesson-meta";
import { ReadyButton } from "../ready-button";
import { INITIAL_RESERVATION_STATE, type ReservationActionState } from "./action-state";
import { acknowledgeRescheduleAction, unregisterCodeSessionAction } from "./actions";
import type { CancelIntent } from "./cancel-dialog";
import {
  agendaHref,
  atLabel,
  canReport,
  durationLabel,
  lessonCancelMode,
  noticeHoursOf,
  telHref,
  type CodeReservation,
  type LessonReservation,
  type Reservation,
} from "./model";
import { PROOF_REASON_LABEL } from "./proof-rules";
import { instructorLabel } from "@/lib/planning-motifs";

type ReservationDrawerProps = {
  /** null: closed. */
  item: Reservation | null;
  onClose: () => void;
  /** Server time (ISO). */
  now: string;
  policy: BookingRules["lateCancellationPolicy"];
  /** The agency's phone, for « contactez l'agence ». */
  agencyPhone: string | null;
  /** The school's space is read-only: no button that changes anything (it would be refused). */
  readOnly: boolean;
  /** « Annuler la leçon » / « Retirer ma demande » / « Reporter »: opens the confirmation dialog. */
  onCancel: (intent: CancelIntent) => void;
  /** An action of the drawer succeeded: the caller closes it and announces the message. */
  onDone: (message: string) => void;
};

const plural = (hours: number, one: string, many: string) => `${formatHours(hours)} ${hours > 1 ? many : one}`;

/**
 * « Détails du rendez-vous »: side panel from `lg`, bottom sheet on a phone. Date and time, type,
 * instructor, meeting point, vehicle, instruction of the session; the compte-rendu pédagogique or
 * the cancellation in the history; « Ajouter à mon agenda (.ics) » and the actions allowed now.
 */
export function ReservationDrawer({ item, onClose, now, policy, agencyPhone, readOnly, onCancel, onDone }: ReservationDrawerProps) {
  const title = item ? (item.kind === "code" ? CODE_SESSION_TITLE : STUDENT_TYPE_TITLE[item.lesson.type]) : "";
  return (
    <Dialog
      open={item !== null}
      onClose={onClose}
      variant="drawer"
      title="Détails du rendez-vous"
      description={item ? `${title} · ${formatDateLong(item.start)}, ${formatTimeRange(item.start, item.end)}` : undefined}
    >
      {item?.kind === "lesson" && (
        <LessonDetails
          key={item.id}
          item={item}
          now={now}
          policy={policy}
          agencyPhone={agencyPhone}
          readOnly={readOnly}
          onCancel={onCancel}
          onDone={onDone}
        />
      )}
      {item?.kind === "code" && (
        <CodeSessionDetails key={item.id} item={item} now={now} agencyPhone={agencyPhone} readOnly={readOnly} onDone={onDone} />
      )}
    </Dialog>
  );
}

function DetailList({ children }: { children: ReactNode }) {
  return <dl className="grid gap-px overflow-hidden rounded-xl border border-line bg-line sm:grid-cols-2">{children}</dl>;
}

function Detail({ icon: Icon, label, children }: { icon: LucideIcon; label: string; children: ReactNode }) {
  return (
    <div className="bg-surface px-3 py-2 sm:last:odd:col-span-2">
      <dt className="flex items-center gap-1.5 text-xs font-medium text-ink-subtle">
        <Icon className="size-3.5 shrink-0" aria-hidden />
        {label}
      </dt>
      <dd className="mt-0.5 text-sm font-semibold text-ink">{children}</dd>
    </div>
  );
}

function AgendaLink({ id }: { id: string }) {
  return (
    // A file served by a route handler: a plain link, not a client navigation.
    <a href={agendaHref(id)} download="rendez-vous.ics" className={buttonStyles({ variant: "secondary", fullWidth: true })}>
      <CalendarPlus className="size-4" aria-hidden />
      Ajouter à mon agenda (.ics)
    </a>
  );
}

function CallAgency({ phone }: { phone: string | null }) {
  if (!phone) return null;
  return (
    <a href={telHref(phone)} className={buttonStyles({ variant: "secondary" })}>
      <Phone className="size-4" aria-hidden />
      Appeler l&apos;agence
      <span className="font-medium text-ink-muted tabular-nums">{phone}</span>
    </a>
  );
}

/** Inline error of a drawer form, focused when it appears (the submit button was disabled meanwhile). */
function FormError({ state }: { state: ReservationActionState }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (state.status === "error") ref.current?.focus();
  }, [state]);
  if (state.status !== "error" || !state.message) return null;
  return (
    <div ref={ref} tabIndex={-1} className="rounded-2xl outline-none">
      <Alert key={state.attempt} tone="danger" role="alert">
        {state.message}
      </Alert>
    </div>
  );
}

/** useActionState whose success is handed to the caller (which closes the drawer and announces it). */
function useDrawerAction(
  action: (prev: ReservationActionState, formData: FormData) => Promise<ReservationActionState>,
  onDone: (message: string) => void,
  fallback: string,
) {
  const onDoneRef = useRef(onDone);
  useEffect(() => {
    onDoneRef.current = onDone;
  });
  return useActionState(async (prev: ReservationActionState, formData: FormData) => {
    const next = await action(prev, formData);
    if (next.status === "success") onDoneRef.current(next.message ?? fallback);
    return next;
  }, INITIAL_RESERVATION_STATE);
}

// ---------------------------------------------------------------------------
// Lessons

function LessonDetails({
  item,
  now,
  policy,
  agencyPhone,
  readOnly,
  onCancel,
  onDone,
}: Omit<ReservationDrawerProps, "item" | "onClose"> & { item: LessonReservation }) {
  const { lesson, ended } = item;
  const status = studentStatusMeta(lesson, ended);
  const upcoming = !ended && lesson.status !== "annule" && lesson.status !== "effectue";
  const instructor = instructorLabel(lesson);

  return (
    <div className="space-y-3">
      <div className="space-y-2">
        <Badge tone={status.tone} icon={status.icon}>
          {status.label}
        </Badge>
        {status.hint && <p className="text-sm text-ink-muted">{status.hint}</p>}
      </div>

      {upcoming && lesson.status !== "a_replanifier" && isRescheduledPending(lesson) && (
        <RescheduleNotice lesson={lesson} readOnly={readOnly} onDone={onDone} />
      )}

      <DetailList>
        <Detail icon={CalendarDays} label="Date">
          {formatDateLong(lesson.start)}
        </Detail>
        <Detail icon={Clock} label="Horaire">
          <span className="tabular-nums">{formatTimeRange(lesson.start, lesson.end)}</span> · {durationLabel(lesson.durationHours)}
        </Detail>
        <Detail icon={LESSON_TYPE_META[lesson.type].icon} label="Type">
          {LESSON_TYPE_META[lesson.type].label}
        </Detail>
        <Detail icon={UserRound} label="Moniteur">
          {instructor}
        </Detail>
        <Detail icon={MapPin} label="Point de rendez-vous">
          {lesson.meetingPoint}
        </Detail>
        {(lesson.type === "conduite" || lesson.type === "examen_blanc" || lesson.vehicle) && (
          <Detail icon={CarFront} label="Véhicule">
            {lesson.vehicle ? (
              <>
                {lesson.vehicle.label} · <span className="tabular-nums">{lesson.vehicle.plate}</span>
                <span className="block text-xs font-medium text-ink-muted">
                  {lesson.vehicle.gearbox === "manuelle" ? "Boîte manuelle" : "Boîte automatique"}
                </span>
              </>
            ) : (
              <span className="font-medium text-ink-muted">Attribué par l&apos;agence avant la leçon</span>
            )}
          </Detail>
        )}
      </DetailList>

      {lesson.objective && (
        <p className="flex items-start gap-3 rounded-xl bg-brand-soft/60 p-3 text-sm text-ink">
          <Target className="mt-0.5 size-4 shrink-0 text-brand" aria-hidden />
          <span>
            <strong className="font-semibold">Consigne :</strong> {lesson.objective}
          </span>
        </p>
      )}

      {upcoming && lesson.status === "attente_paiement" && (
        <Alert
          tone="warning"
          title="En attente de paiement"
          action={
            <ButtonLink href="/eleve/paiements" variant="secondary" icon={<CreditCard className="size-4" aria-hidden />}>
              Régler mes heures
            </ButtonLink>
          }
        >
          Votre solde ne couvre pas cette leçon : elle aura lieu une fois vos heures réglées.
        </Alert>
      )}

      {!upcoming && <LessonOutcome lesson={lesson} ended={ended} />}

      {upcoming && (
        <LessonActions
          lesson={lesson}
          now={now}
          policy={policy}
          agencyPhone={agencyPhone}
          readOnly={readOnly}
          onCancel={onCancel}
        />
      )}
    </div>
  );
}

/** « Déplacé »: old → new time, and « Je confirme ce nouvel horaire ». */
function RescheduleNotice({ lesson, readOnly, onDone }: { lesson: Lesson; readOnly: boolean; onDone: (message: string) => void }) {
  const [state, formAction] = useDrawerAction(acknowledgeRescheduleAction, onDone, "Nouvel horaire confirmé.");
  const previous = lesson.rescheduled;
  if (!previous) return null;
  return (
    <section aria-labelledby={`deplace-${lesson.id}`} className="space-y-3 rounded-xl border border-info/25 bg-info-soft p-3.5">
      <h3 id={`deplace-${lesson.id}`} className="flex items-center gap-2 font-semibold text-info">
        <CalendarClock className="size-5 shrink-0" aria-hidden />
        L&apos;agence a déplacé cette leçon
      </h3>
      <div className="space-y-1 text-sm">
        <p className="text-ink-muted">
          Ancien horaire :{" "}
          <del className="tabular-nums">
            {formatDateLong(previous.previousStart)}, {formatTimeRange(previous.previousStart, previous.previousEnd)}
          </del>
        </p>
        <p className="flex items-start gap-1.5 text-ink">
          <ArrowRight className="mt-0.5 size-4 shrink-0 text-info" aria-hidden />
          <span>
            Nouvel horaire :{" "}
            <strong className="font-semibold tabular-nums">
              {formatDateLong(lesson.start)}, {formatTimeRange(lesson.start, lesson.end)}
            </strong>
          </span>
        </p>
      </div>
      {readOnly ? (
        <ReadOnlyNotice>La confirmation en ligne est indisponible pour le moment. Vous pouvez prévenir votre auto-école par téléphone.</ReadOnlyNotice>
      ) : (
        <form action={formAction} className="space-y-3">
          <input type="hidden" name="lessonId" value={lesson.id} />
          <FormError state={state} />
          <SubmitButton fullWidth icon={<Check className="size-4" aria-hidden />} pendingLabel="Confirmation…">
            Je confirme ce nouvel horaire
          </SubmitButton>
        </form>
      )}
      <p className="text-xs text-ink-muted">
        Ce nouvel horaire ne vous convient pas ? Annulez ou reportez la leçon ci-dessous, ou écrivez à votre moniteur.
      </p>
    </section>
  );
}

/** Upcoming lesson: « Je suis prêt(e) », .ics, and cancel / report / the agency's phone. */
function LessonActions({
  lesson,
  now,
  policy,
  agencyPhone,
  readOnly,
  onCancel,
}: {
  lesson: Lesson;
  now: string;
  policy: BookingRules["lateCancellationPolicy"];
  agencyPhone: string | null;
  readOnly: boolean;
  onCancel: (intent: CancelIntent) => void;
}) {
  const mode = lessonCancelMode(lesson, now, policy);
  const report = canReport(lesson, mode);
  const canSayReady = lesson.status === "confirme" || lesson.status === "attente_paiement";
  const notice = formatHours(noticeHoursOf(lesson));

  if (mode === "a_replanifier") {
    // Its time no longer holds (no .ics, no cancellation online): the school proposes a new one.
    return (
      <section aria-label="Actions" className="space-y-3 border-t border-line pt-3">
        <Alert tone="warning" icon={CalendarClock} title="Leçon à replanifier par l'auto-école" action={<CallAgency phone={agencyPhone} />}>
          Une indisponibilité de l&apos;auto-école (véhicule, moniteur ou agence) a retiré cette leçon du planning. Elle vous propose
          bientôt un nouvel horaire ; aucune heure n&apos;est décomptée d&apos;ici là. Pour l&apos;annuler ou en parler, contactez
          l&apos;agence.
        </Alert>
      </section>
    );
  }

  return (
    <section aria-label="Actions" className="space-y-3 border-t border-line pt-3">
      {canSayReady && !readOnly && (
        <div className="flex flex-wrap items-center gap-2">
          <ReadyButton lessonId={lesson.id} ready={Boolean(lesson.studentReadyAt)} />
        </div>
      )}

      <AgendaLink id={lesson.id} />

      {readOnly ? (
        <ReadOnlyNotice>
          Les annulations et reports en ligne sont suspendus pour le moment. Pour modifier ce rendez-vous, contactez votre
          auto-école.
        </ReadOnlyNotice>
      ) : mode === "blocage" ? (
        <Alert tone="neutral" icon={Lock} title={`Délai d'annulation de ${notice} dépassé — contactez l'agence`} action={<CallAgency phone={agencyPhone} />}>
          L&apos;annulation en ligne était possible jusqu&apos;au {atLabel(lesson.freeCancellationUntil)}.
        </Alert>
      ) : mode === "agence" ? (
        <Alert tone="neutral" icon={Lock} title="Examen géré par l'agence" action={<CallAgency phone={agencyPhone} />}>
          Pour modifier ou annuler votre examen, contactez votre auto-école.
        </Alert>
      ) : mode ? (
        <>
          <div className="grid gap-2 sm:grid-cols-2">
            {report && (
              <Button variant="secondary" icon={<CalendarSync className="size-4" aria-hidden />} aria-haspopup="dialog" onClick={() => onCancel("report")}>
                Reporter
              </Button>
            )}
            <Button
              variant="danger-ghost"
              icon={<CalendarX className="size-4" aria-hidden />}
              aria-haspopup="dialog"
              onClick={() => onCancel("cancel")}
              className={report ? undefined : "sm:col-span-2"}
            >
              {mode === "request" ? "Retirer ma demande" : "Annuler la leçon"}
            </Button>
          </div>
          <p className="text-sm text-ink-muted">
            {mode === "request"
              ? "Votre moniteur n'a pas encore confirmé : vous pouvez retirer cette demande sans frais."
              : mode === "free"
                ? `Annulation gratuite jusqu'au ${atLabel(lesson.freeCancellationUntil)} (${notice} avant).`
                : mode === "late_free"
                  ? "Le délai d'annulation gratuite est dépassé, mais cette leçon n'utilise pas d'heure payée : son annulation reste sans frais."
                  : `Délai d'annulation de ${notice} dépassé : vous pouvez encore annuler avec un justificatif (certificat médical, convocation…).`}
          </p>
        </>
      ) : null}
    </section>
  );
}

/** History: compte-rendu of a done lesson, no-show, cancellation and its proof, or why it is still open. */
function LessonOutcome({ lesson, ended }: { lesson: Lesson; ended: boolean }) {
  switch (lesson.status) {
    case "effectue":
      return <LessonReportCard lesson={lesson} />;
    case "annule":
      return <CancellationSummary lesson={lesson} />;
    case "a_confirmer":
      return ended ? (
        <p className="text-sm text-ink-muted">
          Cette demande n&apos;a pas été confirmée avant l&apos;heure prévue. Aucune heure n&apos;a été décomptée de votre
          solde.
        </p>
      ) : null;
    case "confirme":
    case "attente_paiement":
      return ended ? (
        <p className="text-sm text-ink-muted">
          Votre moniteur n&apos;a pas encore clôturé cette leçon. Son compte-rendu apparaîtra ici.
        </p>
      ) : null;
  }
}

function LessonReportCard({ lesson }: { lesson: Lesson }) {
  const report = lesson.report;
  return (
    <section aria-labelledby={`compte-rendu-${lesson.id}`} className="rounded-xl border border-line p-3.5">
      <h3 id={`compte-rendu-${lesson.id}`} className="flex items-center gap-2 font-bold text-ink">
        <NotebookPen className="size-4 shrink-0 text-brand" aria-hidden />
        Compte-rendu pédagogique
      </h3>
      {report ? (
        <>
          <h4 className="mt-4 text-xs font-semibold tracking-wide text-ink-subtle uppercase">Compétences travaillées (REMC)</h4>
          {report.competences.length > 0 ? (
            <ul className="mt-2 space-y-2">
              {report.competences.map((competence) => (
                <li key={`${competence.code}-${competence.label}`} className="flex items-start gap-2 text-sm text-ink">
                  <Badge tone="brand" className="shrink-0">
                    {competence.code}
                  </Badge>
                  <span className="pt-0.5">{competence.label}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-sm text-ink-muted">Aucune compétence renseignée pour cette leçon.</p>
          )}
          <h4 className="mt-4 text-xs font-semibold tracking-wide text-ink-subtle uppercase">Observations du moniteur</h4>
          <blockquote className="mt-2 border-l-2 border-brand/40 pl-3 text-sm leading-relaxed whitespace-pre-line text-ink">
            {report.observations || "Pas d'observation."}
          </blockquote>
          <p className="mt-3 text-xs text-ink-subtle">
            {report.author} · {formatDateLong(report.at)}
          </p>
        </>
      ) : (
        <p className="mt-2 text-sm text-ink-muted">Le compte-rendu de cette leçon n&apos;est pas encore disponible.</p>
      )}
      <Link href="/eleve/suivi" className="mt-4 inline-flex h-(--button-height) items-center gap-1.5 text-sm font-semibold text-brand hover:underline">
        Voir mon suivi pédagogique
        <ArrowRight className="size-4" aria-hidden />
      </Link>
    </section>
  );
}

function CancellationSummary({ lesson }: { lesson: Lesson }) {
  // What the balance counts, from the API (a no-show of a lesson that does not consume the driving
  // package, Code or an appointment, debits nothing).
  const charged = lesson.chargedHours ?? 0;
  if (lesson.noShow) {
    return (
      <Alert tone="danger" title="Absence non justifiée">
        Vous n&apos;êtes pas venu(e) à cette leçon et ne l&apos;aviez pas annulée
        {charged > 0 ? <> : {plural(charged, "a été décomptée", "ont été décomptées")} de votre forfait.</> : <>. Aucune heure n&apos;a été décomptée de votre forfait.</>}
      </Alert>
    );
  }
  if (lesson.excused) {
    return (
      <Alert tone="neutral" title="Absence excusée">
        Votre auto-école a excusé votre absence. Aucune heure n&apos;a été décomptée de votre forfait.
      </Alert>
    );
  }
  const cancellation = lesson.cancellation;
  if (!cancellation) {
    return (
      <Alert tone="neutral" title="Demande non retenue">
        Votre moniteur ou l&apos;agence n&apos;a pas pu accepter cette demande. Aucune heure n&apos;a été décomptée :
        choisissez un autre créneau dans « Réserver une leçon ».
      </Alert>
    );
  }

  const who = cancellation.by === "eleve" ? "depuis votre espace" : "par l'auto-école";
  const justification = cancellation.justification;
  return (
    <div className="space-y-3">
      <p className="text-sm text-ink-muted">
        Annulée le {atLabel(cancellation.at)} {who}
        {cancellation.late ? ", après le délai d'annulation gratuite." : ", dans les temps."}
      </p>

      {justification ? (
        <section aria-labelledby={`justificatif-${lesson.id}`} className="space-y-3 rounded-xl border border-line p-3.5">
          <h3 id={`justificatif-${lesson.id}`} className="flex items-center gap-2 font-bold text-ink">
            <FileText className="size-4 shrink-0 text-brand" aria-hidden />
            Justificatif envoyé
          </h3>
          <dl className="space-y-1 text-sm">
            <div className="flex flex-wrap gap-x-1.5">
              <dt className="text-ink-muted">Motif :</dt>
              <dd className="font-semibold text-ink">{PROOF_REASON_LABEL[justification.reason]}</dd>
            </div>
            <div className="flex flex-wrap items-center gap-x-1.5">
              <dt className="text-ink-muted">Fichier :</dt>
              <dd className="flex min-w-0 items-center gap-1 font-semibold break-all text-ink">
                <Paperclip className="size-3.5 shrink-0" aria-hidden />
                {justification.fileName}
              </dd>
            </div>
            {justification.comment && (
              <div className="flex flex-wrap gap-x-1.5">
                <dt className="text-ink-muted">Commentaire :</dt>
                <dd className="text-ink">{justification.comment}</dd>
              </div>
            )}
            <div className="flex flex-wrap gap-x-1.5">
              <dt className="text-ink-muted">Envoyé le :</dt>
              <dd className="text-ink">{atLabel(justification.uploadedAt)}</dd>
            </div>
          </dl>
          {justification.decision === "en_attente" ? (
            <Alert tone="warning" title="En cours d'examen par l'auto-école">
              {charged > 0 ? plural(charged, "reste due", "restent dues") : "L'heure reste due"} tant que votre justificatif
              n&apos;est pas accepté. Vous serez prévenu(e) de la décision.
            </Alert>
          ) : justification.decision === "acceptee" ? (
            <Alert tone="success" title="Justificatif accepté">
              Accepté le {justification.decidedAt ? atLabel(justification.decidedAt) : "—"}
              {justification.decidedBy ? ` par ${justification.decidedBy}` : ""} :{" "}
              {plural(lesson.durationHours, "a été recréditée", "ont été recréditées")} sur votre solde.
            </Alert>
          ) : (
            <Alert tone="danger" title="Justificatif refusé">
              Refusé le {justification.decidedAt ? atLabel(justification.decidedAt) : "—"} :{" "}
              {charged > 0 ? plural(charged, "reste due", "restent dues") : "l'heure reste due"}. Pour toute question,
              contactez votre auto-école.
            </Alert>
          )}
        </section>
      ) : charged > 0 ? (
        <Alert tone="warning" title="Annulée tardivement">
          Annulation hors délai : {plural(charged, "reste due", "restent dues")} sur votre forfait.
        </Alert>
      ) : (
        <Alert tone="neutral" title={cancellation.late ? "Annulée sans frais" : "Annulée dans les temps"}>
          Aucune heure n&apos;a été décomptée : votre crédit a été restitué.
        </Alert>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Code sessions

function CodeSessionDetails({
  item,
  now,
  agencyPhone,
  readOnly,
  onDone,
}: {
  item: CodeReservation;
  now: string;
  agencyPhone: string | null;
  readOnly: boolean;
  onDone: (message: string) => void;
}) {
  const { session, ended } = item;
  const status = codeSessionStatusMeta(session, ended);
  const remaining = Math.max(0, session.capacity - session.registeredCount);
  const instructor = `${session.instructor.firstName} ${session.instructor.lastName}`;

  return (
    <div className="space-y-3">
      <Badge tone={status.tone} icon={status.icon}>
        {status.label}
      </Badge>

      <DetailList>
        <Detail icon={CalendarDays} label="Date">
          {formatDateLong(session.start)}
        </Detail>
        <Detail icon={Clock} label="Horaire">
          <span className="tabular-nums">{formatTimeRange(session.start, session.end)}</span> · {durationLabel(session.durationHours)}
        </Detail>
        <Detail icon={BookOpen} label="Type">
          Cours de code en salle
        </Detail>
        <Detail icon={NotebookPen} label="Thème">
          {session.theme}
        </Detail>
        <Detail icon={UserRound} label="Moniteur">
          {instructor}
        </Detail>
        <Detail icon={DoorOpen} label="Lieu">
          {session.room} · {session.office}
        </Detail>
        {!ended && (
          <Detail icon={Users} label="Places">
            <span className="tabular-nums">
              {remaining}/{session.capacity}
            </span>{" "}
            {remaining > 1 ? "places disponibles" : remaining === 1 ? "place disponible" : "· complet"}
          </Detail>
        )}
      </DetailList>

      {ended ? (
        <CodeAttendance session={session} />
      ) : (
        <section aria-label="Actions" className="space-y-3 border-t border-line pt-3">
          <AgendaLink id={session.id} />
          {readOnly ? (
            <ReadOnlyNotice>
              Les désinscriptions en ligne sont suspendues pour le moment. Un empêchement ? Contactez votre auto-école.
            </ReadOnlyNotice>
          ) : now < session.unregisterUntil && now < session.start ? (
            <UnregisterForm session={session} onDone={onDone} />
          ) : (
            <Alert tone="neutral" icon={Lock} title="Désinscription close" action={<CallAgency phone={agencyPhone} />}>
              La désinscription en ligne était possible jusqu&apos;au {atLabel(session.unregisterUntil)}. Un empêchement ?
              Contactez l&apos;agence.
            </Alert>
          )}
          <p className="text-xs text-ink-muted">Les cours de code n&apos;utilisent pas votre crédit d&apos;heures de conduite.</p>
        </section>
      )}
    </div>
  );
}

function UnregisterForm({ session, onDone }: { session: StudentCodeSession; onDone: (message: string) => void }) {
  const [state, formAction] = useDrawerAction(unregisterCodeSessionAction, onDone, "Désinscription enregistrée.");
  return (
    <form action={formAction} className="space-y-3">
      <input type="hidden" name="sessionId" value={session.id} />
      <FormError state={state} />
      <SubmitButton variant="danger-ghost" fullWidth icon={<LogOut className="size-4" aria-hidden />} pendingLabel="Désinscription…">
        Se désinscrire
      </SubmitButton>
      <p className="text-sm text-ink-muted">
        Désinscription possible jusqu&apos;au {atLabel(session.unregisterUntil)}, pour libérer la place à un autre élève.
      </p>
    </form>
  );
}

function CodeAttendance({ session }: { session: StudentCodeSession }) {
  switch (session.attendance) {
    case "present":
      return (
        <Alert tone="success" title="Présence enregistrée">
          Votre présence figure sur la feuille d&apos;émargement de cette séance : le thème « {session.theme} » est suivi.
        </Alert>
      );
    case "absent":
      return (
        <Alert tone="danger" title="Absent(e) à cette séance">
          Vous avez été noté(e) absent(e). Inscrivez-vous à une autre séance sur le thème « {session.theme} » (« Cours de
          code en salle ») avant votre examen du code.
        </Alert>
      );
    case null:
      return <p className="text-sm text-ink-muted">La feuille d&apos;émargement de cette séance n&apos;a pas encore été complétée.</p>;
  }
}
