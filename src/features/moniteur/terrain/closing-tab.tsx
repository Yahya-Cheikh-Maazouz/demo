"use client";

// Tab 4 of the lesson sheet, « Clôturer & signer » (M11):
// - « Clôturer la leçon & double signature »: effective duration (1 h, 1 h 30, 2 h), the student's
//   pad (or the legal guardian's for a minor) and the instructor's, « Effacer » on each, then
//   « Valider et horodater la séance (+1 h) »: the engine adds the local timestamp and the SHA-256
//   fingerprint of the signed payload, queues LESSON_COMPLETE_AND_SIGN and keeps the proof. The
//   lesson shows « Séance clôturée & signée » at once and the student's hours réalisées go up
//   locally; then « Planifier la prochaine leçon » (online).
// - « Signaler une annulation / absence »: one of the 4 structured reasons and a comment, queued as
//   LESSON_CANCEL_FIELD (the API applies the hour rules at sync; the secretariat sees it then).
// Works offline from the tablet's local copy. A lesson outside it (older than yesterday, further
// than 7 days) is closed online with the émargement (`legacy`, rendered by the server).

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import {
  Ban,
  CalendarClock,
  CalendarPlus,
  CircleAlert,
  CircleCheck,
  CloudOff,
  CloudUpload,
  Fingerprint,
  Hourglass,
  PenLine,
  ShieldCheck,
  TriangleAlert,
  UserX,
} from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { inputStyles } from "@/components/ui/field";
import { SyncNowButton } from "@/components/moniteur/sync/sync-badge";
import { useFieldDraft, useLessonOverlay, useLocalProof, useStudentOverlay, useSync } from "@/components/moniteur/sync/use-sync";
import { hoursRatio } from "@/features/moniteur/bureau/meta";
import { cn } from "@/lib/cn";
import { formatDateLong, formatHours, formatTime } from "@/lib/format";
import { FIELD_CANCEL_COMMENT_MAX, FIELD_CANCEL_REASONS, FIELD_DURATIONS, fieldCancelLabel, isFieldCancelReason } from "@/lib/pedagogy";
import type { FieldCancelReason, FieldLesson, FieldSigner, FieldStudent } from "@/lib/types";
import { BookingDialog } from "./booking-dialog";
import { studentOptionOf } from "./model";
import { SignaturePad, cleanSignature, isSigned, type SignatureStrokes } from "./signature-pad";
import type { TerrainInstructor } from "./types";

type ClosingTabProps = {
  lesson: FieldLesson;
  student: FieldStudent | null;
  /** The lesson is in the tablet's local copy: closing and cancelling go through the queue. */
  local: boolean;
  /** Device clock (or the API's `now` before the engine runs). */
  now: string;
  instructor: TerrainInstructor;
  readOnly: boolean;
  outsideWindow: boolean;
  /** Émargement online (server slot) for a lesson outside the local copy's window. */
  legacy: ReactNode;
};

const fullName = (p: { firstName: string; lastName: string }) => `${p.firstName} ${p.lastName}`;

/** Hours of the lesson's free-cancellation delay (start − freeCancellationUntil: the school's rule, « 48 h »). */
const freeDelayHours = (lesson: FieldLesson) => Math.max(0, Math.round((Date.parse(lesson.start) - Date.parse(lesson.freeCancellationUntil)) / 3_600_000));

/** « Annulation > 48 h » with the school's own delay (the API decides in or out of time by the lesson's deadline). */
const reasonLabel = (reason: FieldCancelReason, lesson: FieldLesson) => fieldCancelLabel(reason, lesson);

/** The heading of a panel that replaced the form the instructor just used: focused once, so the result is read. */
function useFocusOnMount<T extends HTMLElement>(active: boolean) {
  const ref = useRef<T>(null);
  useEffect(() => {
    if (active) ref.current?.focus();
  }, [active]);
  return ref;
}

export function ClosingTab({ lesson, student, local, now, instructor, readOnly, outsideWindow, legacy }: ClosingTabProps) {
  const [mode, setMode] = useState<"cloture" | "annulation">("cloture");
  const [booking, setBooking] = useState(false);
  // The form the instructor used goes away with its button: the panel replacing it takes the focus.
  const [justDone, setJustDone] = useState(false);
  const sync = useSync();
  const uid = useId();
  const option = student ? studentOptionOf(student) : null;

  const planNext = option ? (
    <NextLessonButton online={sync.online} readOnly={readOnly} onOpen={() => setBooking(true)} firstName={option.firstName} />
  ) : null;
  const dialog = option ? (
    <BookingDialog
      open={booking}
      onClose={() => setBooking(false)}
      students={[option]}
      studentId={option.id}
      places={[lesson.meetingPoint]}
      placeFor={() => lesson.meetingPoint}
      defaultDuration={FIELD_DURATIONS.includes(lesson.durationHours) ? lesson.durationHours : 1}
      title={`Prochaine leçon de ${fullName(option)}`}
    />
  ) : null;

  if (lesson.status === "a_confirmer") {
    return (
      <Panel>
        <p className="flex items-start gap-2 text-sm text-ink-muted">
          <Hourglass className="mt-0.5 size-4 shrink-0 text-brand" aria-hidden />
          Demande de l&apos;élève : confirmez-la ou refusez-la en haut de la fiche. Elle se clôture une fois confirmée et passée.
        </p>
      </Panel>
    );
  }

  if (lesson.status === "a_replanifier") {
    // Out of the planning (vehicle in maintenance, instructor away, agency closed): nothing to close
    // nor to sign; the office re-plans it (and the slot it held is free).
    return (
      <Panel>
        <p className="flex items-start gap-2 text-sm text-ink-muted">
          <CalendarClock className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
          Le secrétariat a retiré cette leçon du planning (indisponibilité) : elle sera replanifiée. Ne vous rendez pas au rendez-vous ;
          la clôture, les signatures et l&apos;annulation ne s&apos;y appliquent pas.
        </p>
      </Panel>
    );
  }

  if (lesson.status === "effectue") {
    return (
      <>
        <ClosedPanel lesson={lesson} student={student} planNext={planNext} focusOnMount={justDone} />
        {dialog}
      </>
    );
  }

  if (lesson.status === "annule") {
    return (
      <>
        <CancelledPanel lesson={lesson} planNext={planNext} focusOnMount={justDone} />
        {dialog}
      </>
    );
  }

  // Confirmed (or waiting for a payment): still to close.
  if (!local) {
    return outsideWindow ? (
      <Panel>
        <p className="text-sm text-ink-muted">
          Cette leçon n&apos;est pas dans la copie de la tablette (la veille et les 7 prochains jours) : elle s&apos;émarge en ligne.
        </p>
        <div className="mt-4">{legacy}</div>
      </Panel>
    ) : (
      <Panel>
        <p className="flex items-start gap-2 text-sm text-ink-muted">
          <CloudUpload className="mt-0.5 size-4 shrink-0 text-brand" aria-hidden />
          {sync.online
            ? "La copie de votre planning se prépare sur cette tablette : la clôture s'ouvre dans un instant."
            : "Cette leçon n'est pas encore dans la copie de la tablette. Synchronisez avec du réseau, puis revenez sur la fiche."}
        </p>
        <SyncNowButton className="mt-3" />
      </Panel>
    );
  }

  if (readOnly) {
    return (
      <Alert tone="neutral" title="Lecture seule">
        L&apos;espace de l&apos;auto-école est en lecture seule : la séance ne peut pas être clôturée pour le moment. Voyez avec l&apos;accueil.
      </Alert>
    );
  }

  const started = lesson.start <= now;
  const segment = (value: "cloture" | "annulation", label: string, Icon: typeof PenLine) => {
    const selected = mode === value;
    return (
      <label
        className={cn(
          "flex min-h-14 cursor-pointer items-center justify-center gap-2 rounded-2xl border px-4 text-center text-sm font-bold transition-colors has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-brand",
          selected ? "border-brand bg-brand text-on-brand" : "border-line-strong bg-surface text-ink hover:bg-subtle",
        )}
      >
        <input type="radio" name={`${uid}-mode`} value={value} checked={selected} onChange={() => setMode(value)} className="sr-only" />
        <Icon className="size-5 shrink-0" aria-hidden />
        {label}
      </label>
    );
  };

  return (
    <div className="space-y-4">
      <fieldset>
        <legend className="sr-only">Clôturer la leçon ou signaler une annulation</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {segment("cloture", "Clôturer la leçon & double signature", PenLine)}
          {segment("annulation", "Signaler une annulation / absence", Ban)}
        </div>
      </fieldset>
      {/* Both stay mounted: switching never loses a signature or a comment not yet kept on the device. */}
      <div hidden={mode !== "cloture"}>
        {started ? (
          <ClosingForm key={lesson.id} lesson={lesson} student={student} instructor={instructor} onDone={() => setJustDone(true)} />
        ) : (
          <Panel>
            <p className="flex items-start gap-2 text-sm text-ink-muted">
              <Hourglass className="mt-0.5 size-4 shrink-0 text-brand" aria-hidden />
              La clôture et les signatures s&apos;ouvrent au début de la séance, à {formatTime(lesson.start)}. Pour une annulation, choisissez
              « Signaler une annulation / absence ».
            </p>
          </Panel>
        )}
      </div>
      <div hidden={mode !== "annulation"}>
        <CancelForm key={lesson.id} lesson={lesson} started={started} now={now} onDone={() => setJustDone(true)} />
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// Closing and dual signature

type ClosingDraft = { duration: number; signer: FieldSigner; student: SignatureStrokes; instructor: SignatureStrokes };

function ClosingForm({
  lesson,
  student,
  instructor,
  onDone,
}: {
  lesson: FieldLesson;
  student: FieldStudent | null;
  instructor: TerrainInstructor;
  onDone: () => void;
}) {
  const uid = useId();
  const sync = useSync();
  const initial: ClosingDraft = {
    duration: FIELD_DURATIONS.includes(lesson.durationHours) ? lesson.durationHours : 1,
    signer: "eleve",
    student: [],
    instructor: [],
  };
  const [stored, setStored, clearStored] = useFieldDraft<ClosingDraft>(`terrain:cloture:${lesson.id}`, initial);
  const guardianAllowed = Boolean(student?.signers.includes("representant_legal") && student.legalGuardianName);
  const draft: ClosingDraft = {
    duration: FIELD_DURATIONS.includes(stored?.duration) ? stored.duration : initial.duration,
    signer: stored?.signer === "representant_legal" && guardianAllowed ? "representant_legal" : "eleve",
    student: cleanSignature(stored?.student),
    instructor: cleanSignature(stored?.instructor),
  };
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const studentName = fullName(lesson.student);
  const signerName = draft.signer === "representant_legal" && student?.legalGuardianName ? student.legalGuardianName : studentName;
  const instructorName = fullName(instructor);
  const studentSigned = isSigned(draft.student);
  const instructorSigned = isSigned(draft.instructor);
  const missing = [
    studentSigned ? null : draft.signer === "eleve" ? "la signature de l'élève" : "la signature du représentant légal",
    instructorSigned ? null : "votre signature",
  ].filter(Boolean);

  const update = (next: Partial<ClosingDraft>) => {
    setError(null);
    setStored({ ...draft, ...next });
  };

  async function validate() {
    if (busy || missing.length > 0) return;
    setBusy(true);
    setError(null);
    try {
      await sync.enqueueClosing({
        lessonId: lesson.id,
        durationHours: draft.duration,
        signer: draft.signer,
        signerName,
        studentSignature: { format: "strokes", strokes: draft.student },
        instructorSignature: { format: "strokes", strokes: draft.instructor },
      });
      // The lesson now shows « Séance clôturée & signée » (overlay); this form goes away with it.
      onDone();
      clearStored();
    } catch (e) {
      setError(e instanceof Error ? e.message : "La séance n'a pas pu être enregistrée sur cet appareil. Réessayez.");
      setBusy(false);
    }
  }

  return (
    <Panel className="space-y-4">
      {sync.ready && !sync.persistent && (
        // The signed closing would live in this tab's memory only (no IndexedDB): said before signing.
        <Alert tone="warning" title="Clôture non conservée sur cet appareil">
          Ce navigateur n&apos;enregistre pas la file d&apos;attente (navigation privée ou stockage bloqué) : gardez cet onglet ouvert
          jusqu&apos;à la synchronisation, sinon la séance signée serait perdue.
        </Alert>
      )}
      {lesson.locked && (
        <Alert tone="warning" title="Leçon déjà facturée ou verrouillée par le secrétariat">
          La clôture sera transmise au secrétariat, qui tranchera : elle ne remplacera pas sa saisie.
        </Alert>
      )}

      <div
        role="radiogroup"
        aria-labelledby={`${uid}-duree-titre`}
        aria-describedby={`${uid}-duree-aide`}
        className="flex flex-col gap-3 rounded-2xl bg-subtle p-3.5 sm:flex-row sm:items-center sm:justify-between"
      >
        <div className="min-w-0">
          <p id={`${uid}-duree-titre`} className="text-sm font-bold text-ink">
            Durée effective à valider et horodater
          </p>
          <p id={`${uid}-duree-aide`} className="text-xs text-ink-muted">
            Elle s&apos;ajoute aux heures réalisées de {lesson.student.firstName}.
          </p>
        </div>
        <div className="grid grid-cols-3 gap-2">
          {FIELD_DURATIONS.map((hours) => {
            const checked = draft.duration === hours;
            return (
              <label
                key={hours}
                className={cn(
                  "flex min-h-12 min-w-20 cursor-pointer items-center justify-center rounded-xl border px-3 text-base font-bold tabular-nums transition-colors has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-brand",
                  checked ? "border-ink bg-ink text-surface" : "border-line-strong bg-surface text-ink hover:bg-subtle",
                )}
              >
                <input type="radio" name={`${uid}-duree`} value={hours} checked={checked} onChange={() => update({ duration: hours })} className="sr-only" />
                {formatHours(hours)}
              </label>
            );
          })}
        </div>
      </div>

      {guardianAllowed && student?.legalGuardianName && (
        <fieldset>
          <legend className="text-sm font-bold text-ink">Qui signe pour l&apos;élève ?</legend>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            {(
              [
                { value: "eleve", label: `${studentName} (élève)` },
                { value: "representant_legal", label: `${student.legalGuardianName} (représentant légal)` },
              ] as const
            ).map((option) => {
              const checked = draft.signer === option.value;
              return (
                <label
                  key={option.value}
                  className={cn(
                    "flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border px-3.5 text-sm font-semibold transition-colors has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-brand",
                    checked ? "border-brand bg-brand-soft text-brand" : "border-line-strong bg-surface text-ink hover:bg-subtle",
                  )}
                >
                  <input
                    type="radio"
                    name={`${uid}-signataire`}
                    value={option.value}
                    checked={checked}
                    // Another person signs: the pad starts blank.
                    onChange={() => update({ signer: option.value, student: [] })}
                    className="size-5 shrink-0 accent-brand"
                  />
                  {option.label}
                </label>
              );
            })}
          </div>
        </fieldset>
      )}

      <div className="grid gap-3 @3xl:grid-cols-2">
        <SignaturePad
          label={draft.signer === "eleve" ? `Signature élève (${studentName})` : `Signature du représentant légal (${signerName})`}
          description={
            draft.signer === "eleve"
              ? `Atteste avoir suivi la séance (${lesson.kindLabel.toLowerCase()})`
              : `Atteste que ${lesson.student.firstName} a suivi la séance (${lesson.kindLabel.toLowerCase()})`
          }
          value={draft.student}
          onChange={(strokes) => update({ student: strokes })}
        />
        <SignaturePad
          label={`Signature moniteur (${instructorName})`}
          description={instructor.teachingAuthorization ? `Autorisation d'enseigner ${instructor.teachingAuthorization}` : "Atteste avoir assuré la séance"}
          value={draft.instructor}
          onChange={(strokes) => update({ instructor: strokes })}
        />
      </div>

      <div className="flex flex-col gap-3 border-t border-line pt-4 @3xl:flex-row @3xl:items-center @3xl:justify-between">
        <p id={`${uid}-preuve`} className="flex items-start gap-2 text-sm text-ink-muted">
          <ShieldCheck className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
          Horodatage de la tablette et empreinte SHA-256 de la séance signée, transmis au bureau à la synchronisation.
        </p>
        <Button
          size="lg"
          fullWidth
          className="min-h-14 shrink-0 py-2 @3xl:w-auto"
          icon={<CircleCheck className="size-5 shrink-0" aria-hidden />}
          loading={busy}
          disabled={missing.length > 0}
          aria-describedby={`${uid}-manque ${uid}-preuve`}
          onClick={() => void validate()}
        >
          <span className="text-center leading-tight whitespace-normal">Valider et horodater la séance (+{formatHours(draft.duration)})</span>
        </Button>
      </div>
      <p id={`${uid}-manque`} aria-live="polite" className={cn("text-sm", missing.length > 0 ? "text-ink-muted" : "font-semibold text-success")}>
        {missing.length > 0 ? `Il manque ${missing.join(" et ")}.` : "Les deux signatures sont prêtes."}
      </p>
      {error && (
        <Alert tone="danger" role="alert" title="La séance n'a pas été clôturée">
          {error}
        </Alert>
      )}
      {!sync.online && (
        <p className="flex items-start gap-2 text-sm text-ink-muted">
          <CloudOff className="mt-0.5 size-4 shrink-0" aria-hidden />
          Hors connexion : la séance signée reste sur la tablette et part au bureau au retour du réseau.
        </p>
      )}
    </Panel>
  );
}

/** « Séance clôturée & signée », the proof and the hours, then « Planifier la prochaine leçon ». */
function ClosedPanel({
  lesson,
  student,
  planNext,
  focusOnMount,
}: {
  lesson: FieldLesson;
  student: FieldStudent | null;
  planNext: ReactNode;
  focusOnMount: boolean;
}) {
  const localProof = useLocalProof(lesson.id);
  const overlay = useLessonOverlay(lesson.id);
  const studentOverlay = useStudentOverlay(lesson.studentId);
  const headingRef = useFocusOnMount<HTMLParagraphElement>(focusOnMount);
  const serverProof = lesson.proof?.source === "tablette" ? lesson.proof : null;
  const pending = Boolean(overlay?.closing);
  // The tablet's own proof counts while it waits to be sent, or once the office holds the same one;
  // otherwise (the office kept its own closing) it is shown as not retained.
  const localKept = localProof !== null && (pending || serverProof?.fingerprint === localProof.fingerprint);
  const notRetained = localProof !== null && !localKept;
  const proof = localKept ? localProof : (serverProof ?? localProof);
  const signed = Boolean((localKept && localProof) || lesson.proof || lesson.signedAt);
  const delta = studentOverlay?.hoursDoneDelta ?? 0;

  return (
    <div className="space-y-4">
      <Panel>
        <p ref={headingRef} tabIndex={-1} className="flex items-center gap-2 text-lg font-extrabold tracking-[-0.02em] text-success outline-none">
          <CircleCheck className="size-6 shrink-0" aria-hidden />
          {signed ? "Séance clôturée & signée" : "Leçon effectuée"}
        </p>
        <p className="mt-1 text-sm text-ink-muted">
          {formatHours(lesson.durationHours)} · {formatDateLong(lesson.start)}, {formatTime(lesson.start)} – {formatTime(lesson.end)}
          {!signed && " · clôturée par l'accueil"}
          {lesson.proof?.source === "emargement" && " · émargée par l'élève"}
        </p>
        {student && (
          <p className="mt-3 rounded-2xl bg-subtle px-3.5 py-3 text-sm text-ink">
            Heures réalisées / évaluées de {student.firstName} : <span className="font-bold tabular-nums">{hoursRatio(student.hours)}</span>
            {delta > 0 && <span className="text-ink-muted"> (dont {formatHours(delta)} ajoutée{delta > 1 ? "s" : ""} sur la tablette)</span>}
          </p>
        )}
        {overlay?.officeReview && (
          <Alert tone="warning" className="mt-3" title="Le secrétariat tranche">
            {overlay.officeReview}
          </Alert>
        )}
        {planNext && <div className="mt-4">{planNext}</div>}
      </Panel>

      {proof && (
        <section aria-labelledby={`preuve-${lesson.id}`} className="rounded-3xl bg-sidebar p-5 text-white">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 id={`preuve-${lesson.id}`} className="flex items-center gap-2 text-[0.6875rem] font-bold tracking-[0.14em] text-brand-bright uppercase">
              <Fingerprint className="size-4" aria-hidden />
              Preuve enregistrée sur la tablette
            </h3>
            <p className="text-xs text-white/70 tabular-nums">
              {formatDateLong(proof.signedAtLocal)} à {formatTime(proof.signedAtLocal)}
            </p>
          </div>
          <p className="mt-2 text-sm">
            Séance de {formatHours(proof.durationHours)} clôturée et doublement signée ({proof.signer === "representant_legal" ? "représentant légal" : "élève"} :{" "}
            {proof.signerName}, et moniteur).
          </p>
          <p className="mt-3 text-xs font-semibold text-white/70">Empreinte SHA-256</p>
          <p className="mt-1 rounded-xl bg-white/10 px-3 py-2 font-mono text-xs break-all text-white">{proof.fingerprint}</p>
          <p className="mt-3 flex items-center gap-1.5 text-sm font-semibold">
            {notRetained ? (
              <>
                <TriangleAlert className="size-4 text-warning" aria-hidden />
                Non retenue par le bureau{overlay?.officeReview ? " pour l'instant : le secrétariat tranche" : " : la clôture du secrétariat fait foi"}
              </>
            ) : pending ? (
              <>
                <CloudUpload className="size-4 text-brand-bright" aria-hidden />
                En attente d&apos;envoi au bureau
              </>
            ) : serverProof ? (
              <>
                <CircleCheck className="size-4 text-brand-bright" aria-hidden />
                Reçue par le bureau le {formatDateLong(serverProof.receivedAt).toLowerCase()} à {formatTime(serverProof.receivedAt)}
              </>
            ) : (
              <>
                <CircleCheck className="size-4 text-brand-bright" aria-hidden />
                Transmise au bureau
              </>
            )}
          </p>
        </section>
      )}
    </div>
  );
}

/** What happened to a cancelled lesson: the reason reported from the field, or the office's cancellation. */
function CancelledPanel({ lesson, planNext, focusOnMount }: { lesson: FieldLesson; planNext: ReactNode; focusOnMount: boolean }) {
  const overlay = useLessonOverlay(lesson.id);
  const headingRef = useFocusOnMount<HTMLParagraphElement>(focusOnMount);
  const field = lesson.cancellation?.field;
  const reason = field ? FIELD_CANCEL_REASONS.find((r) => r.id === field.reason) : null;
  const Icon = lesson.noShow ? UserX : Ban;
  return (
    <Panel>
      <p
        ref={headingRef}
        tabIndex={-1}
        className={cn("flex items-center gap-2 text-lg font-extrabold tracking-[-0.02em] outline-none", lesson.noShow ? "text-danger" : "text-ink")}
      >
        <Icon className="size-6 shrink-0" aria-hidden />
        {lesson.noShow ? "Élève absent" : "Leçon annulée"}
      </p>
      {reason ? (
        <>
          <p className="mt-1 text-sm text-ink">
            Motif signalé : <span className="font-semibold">{reasonLabel(reason.id, lesson)}</span>
          </p>
          <p className="text-sm text-ink-muted">{reason.hint}</p>
          {field?.comment && <p className="mt-2 rounded-2xl bg-subtle px-3.5 py-3 text-sm text-ink">{field.comment}</p>}
        </>
      ) : (
        <p className="mt-1 text-sm text-ink-muted">Annulée par le secrétariat ou à la demande de l&apos;élève : le créneau est libre.</p>
      )}
      <p className="mt-3 flex items-center gap-1.5 text-sm font-semibold text-ink-muted">
        {overlay?.cancellation ? (
          <>
            <CloudUpload className="size-4 text-warning" aria-hidden />
            Sur la tablette : le secrétariat est prévenu à la synchronisation.
          </>
        ) : reason ? (
          <>
            <CircleCheck className="size-4 text-success" aria-hidden />
            Transmis au secrétariat.
          </>
        ) : null}
      </p>
      {planNext && <div className="mt-4">{planNext}</div>}
    </Panel>
  );
}

// ---------------------------------------------------------------------------------------------
// Field cancellation

type CancelDraft = { reason: FieldCancelReason | ""; comment: string };

function CancelForm({ lesson, started, now, onDone }: { lesson: FieldLesson; started: boolean; now: string; onDone: () => void }) {
  const uid = useId();
  const sync = useSync();
  const [stored, setStored, clearStored] = useFieldDraft<CancelDraft>(`terrain:annulation:${lesson.id}`, { reason: "", comment: "" });
  const draft: CancelDraft = {
    reason: isFieldCancelReason(stored?.reason) ? stored.reason : "",
    comment: typeof stored?.comment === "string" ? stored.comment : "",
  };
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // In or out of time is the lesson's free-cancellation deadline (the API decides with it too).
  const late = now >= lesson.freeCancellationUntil;
  const unavailable = (id: FieldCancelReason) =>
    (id === "absence_retard" && !started) || (id === "annulation_plus_48h" && late) || (id === "annulation_moins_48h" && !late);
  const chosen = (draft.reason && !unavailable(draft.reason) ? FIELD_CANCEL_REASONS.find((r) => r.id === draft.reason) : null) ?? null;
  const tooLong = draft.comment.length > FIELD_CANCEL_COMMENT_MAX;

  const update = (next: Partial<CancelDraft>) => {
    setError(null);
    setConfirming(false);
    setStored({ ...draft, ...next });
  };

  async function send() {
    if (!chosen || busy) return;
    setBusy(true);
    setError(null);
    try {
      await sync.enqueue("LESSON_CANCEL_FIELD", { lessonId: lesson.id, reason: chosen.id, comment: draft.comment.replace(/\s+/g, " ").trim() });
      // The lesson now shows « Annulée » / « Absent » (overlay); this form goes away with it.
      onDone();
      clearStored();
    } catch (e) {
      setError(e instanceof Error ? e.message : "L'annulation n'a pas pu être enregistrée sur cet appareil. Réessayez.");
      setBusy(false);
    }
  }

  return (
    <Panel className="space-y-4">
      <fieldset>
        <legend className="text-sm font-bold text-ink">Motif</legend>
        <div className="mt-2 grid gap-2 @2xl:grid-cols-2">
          {FIELD_CANCEL_REASONS.map((reason) => {
            const disabled = unavailable(reason.id);
            const checked = chosen?.id === reason.id;
            const deadline = `${formatDateLong(lesson.freeCancellationUntil).toLowerCase()} à ${formatTime(lesson.freeCancellationUntil)}`;
            const why =
              reason.id === "absence_retard"
                ? `Possible à partir de ${formatTime(lesson.start)}, l'heure du rendez-vous.`
                : reason.id === "annulation_plus_48h"
                  ? `Délai d'annulation gratuite passé (le ${deadline}) : c'est une annulation < ${freeDelayHours(lesson)} h.`
                  : `Encore dans le délai d'annulation gratuite (jusqu'au ${deadline}) : c'est une annulation > ${freeDelayHours(lesson)} h.`;
            const hintId = `${uid}-${reason.id}-aide`;
            return (
              <label
                key={reason.id}
                className={cn(
                  "flex min-h-16 items-start gap-3 rounded-2xl border p-3.5 transition-colors has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-brand",
                  checked ? "border-brand bg-brand-soft" : "border-line-strong bg-surface hover:bg-subtle",
                  disabled ? "cursor-not-allowed opacity-60" : "cursor-pointer",
                )}
              >
                <input
                  type="radio"
                  name={`${uid}-motif`}
                  value={reason.id}
                  checked={checked}
                  disabled={disabled}
                  aria-describedby={hintId}
                  onChange={() => update({ reason: reason.id })}
                  className="mt-0.5 size-5 shrink-0 accent-brand"
                />
                <span className="min-w-0">
                  <span className="block text-sm font-bold text-ink">{reasonLabel(reason.id, lesson)}</span>
                  <span id={hintId} className="block text-sm text-ink-muted">
                    {disabled ? why : reason.hint}
                  </span>
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>

      <div className="space-y-1.5">
        <div className="flex items-baseline justify-between gap-3">
          <label htmlFor={`${uid}-commentaire`} className="text-sm font-semibold text-ink">
            Commentaire <span className="font-normal text-ink-subtle">(facultatif, lu par le secrétariat)</span>
          </label>
          <span id={`${uid}-compteur`} className={cn("text-xs tabular-nums", tooLong ? "font-semibold text-danger" : "text-ink-subtle")}>
            {draft.comment.length} / {FIELD_CANCEL_COMMENT_MAX}
            <span className="sr-only"> caractères</span>
          </span>
        </div>
        <textarea
          id={`${uid}-commentaire`}
          rows={3}
          value={draft.comment}
          aria-describedby={`${uid}-compteur`}
          aria-invalid={tooLong || undefined}
          autoCapitalize="sentences"
          placeholder="Ex. : élève prévenu par téléphone, 20 minutes d'attente au point de rendez-vous."
          onChange={(event) => update({ comment: event.target.value })}
          className={cn(inputStyles, "h-auto min-h-24 resize-y py-3 leading-relaxed")}
        />
      </div>

      {confirming && chosen ? (
        <div className="space-y-3 rounded-2xl border border-warning/30 bg-warning-soft p-4" role="group" aria-labelledby={`${uid}-confirmation`}>
          <p id={`${uid}-confirmation`} className="flex items-start gap-2 text-sm font-semibold text-ink">
            <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
            {reasonLabel(chosen.id, lesson)} pour la leçon de {formatTime(lesson.start)} avec {lesson.student.firstName} : {chosen.hint.charAt(0).toLowerCase()}
            {chosen.hint.slice(1)}
          </p>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button size="lg" variant="danger" className="min-h-14" loading={busy} onClick={() => void send()}>
              Confirmer {chosen.id === "absence_retard" ? "l'absence" : "l'annulation"}
            </Button>
            <Button size="lg" variant="secondary" className="min-h-14" onClick={() => setConfirming(false)} disabled={busy}>
              Revenir
            </Button>
          </div>
        </div>
      ) : (
        <Button
          size="lg"
          fullWidth
          variant="secondary"
          className="min-h-14"
          icon={<Ban className="size-5" aria-hidden />}
          disabled={!chosen || tooLong}
          onClick={() => setConfirming(true)}
        >
          {chosen?.id === "absence_retard" ? "Signaler l'absence" : "Signaler l'annulation"}
        </Button>
      )}
      {error && (
        <Alert tone="danger" role="alert" icon={CircleAlert} title="Rien n'a été enregistré">
          {error}
        </Alert>
      )}
      <p className="text-sm text-ink-muted">
        {sync.online
          ? "Les règles d'heures de l'auto-école s'appliquent à l'envoi ; le secrétariat voit l'annulation aussitôt."
          : "Hors connexion : l'annulation reste sur la tablette et part au secrétariat au retour du réseau, qui applique alors les règles d'heures."}
      </p>
    </Panel>
  );
}

// ---------------------------------------------------------------------------------------------

function NextLessonButton({ online, readOnly, onOpen, firstName }: { online: boolean; readOnly: boolean; onOpen: () => void; firstName: string }) {
  const uid = useId();
  if (readOnly) return null;
  return (
    <div>
      <Button
        size="lg"
        fullWidth
        className="min-h-14 sm:w-auto"
        icon={<CalendarPlus className="size-5" aria-hidden />}
        disabled={!online}
        aria-describedby={online ? undefined : uid}
        aria-haspopup="dialog"
        onClick={onOpen}
      >
        Planifier la prochaine leçon<span className="sr-only"> de {firstName}</span>
      </Button>
      {!online && (
        <p id={uid} className="mt-1.5 flex items-center gap-1.5 text-sm text-ink-muted">
          <CloudOff className="size-4 shrink-0" aria-hidden />
          En ligne seulement : vos créneaux libres dépendent du planning du bureau.
        </p>
      )}
    </div>
  );
}

function Panel({ children, className }: { children: ReactNode; className?: string }) {
  return <section className={cn("rounded-3xl border border-line/80 bg-surface p-4 shadow-card sm:p-5", className)}>{children}</section>;
}
