"use client";

// « + RDV », « + Ajouter » on a free gap and « Planifier la prochaine leçon » (M10, M11): the
// instructor picks one of their active students, the duration and the meeting point, then books one
// of their own free slots of the next 15 days with one tap. Online only (the API checks the
// planning's conflicts): offline, the dialog says so and books nothing.

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { CalendarCheck, CalendarPlus, CircleAlert, CloudOff, MapPin, RefreshCw } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Button, buttonStyles } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { inputStyles } from "@/components/ui/field";
import { Skeleton } from "@/components/ui/skeleton";
import { useSync } from "@/components/moniteur/sync/use-sync";
import { cn } from "@/lib/cn";
import { dayKey, formatDateLong, formatHours, formatTime, formatTimeRange } from "@/lib/format";
import type { FieldLesson, NextLessonSlots } from "@/lib/types";
import { bookLessonAction, nextLessonSlotsAction } from "./actions";
import { lessonHref, type DayGap } from "./model";
import type { TerrainStudentOption } from "./types";

/** « + RDV »: 1 h or 2 h (client's PDF); « Planifier la prochaine leçon » may keep 1 h 30. */
const DURATIONS = [1, 2] as const;
const MEETING_POINT_MAX = 120;
const NETWORK_ERROR = "Pas de réponse du serveur : le réseau a peut-être coupé. Vérifiez votre connexion, puis réessayez.";

type SlotsState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "ready"; data: NextLessonSlots }
  | { status: "error"; message: string };

type BookingState =
  | { status: "idle" }
  | { status: "booking"; start: string }
  | { status: "done"; lesson: FieldLesson; pendingPayment: boolean }
  | { status: "error"; message: string; fieldErrors?: Record<string, string> };

export type BookingDialogProps = {
  open: boolean;
  onClose: () => void;
  /** The instructor's active students (select of « + RDV »). */
  students: ReadonlyArray<TerrainStudentOption>;
  /** A fixed student (« Planifier la prochaine leçon »): no select. */
  studentId?: string | null;
  /** « + Ajouter » on a « Disponible » gap: only the slots inside it are proposed (all of them on request). */
  gap?: DayGap | null;
  /** Meeting points already used (suggestions of the field). */
  places: ReadonlyArray<string>;
  /** Meeting point proposed for a student (their last one), else the first suggestion. */
  placeFor?: (studentId: string) => string;
  defaultDuration?: number;
  title?: string;
};

const fullName = (s: { firstName: string; lastName: string }) => `${s.firstName} ${s.lastName}`;

/** Opens on a fresh form every time (the previous choice and result are not kept). */
export function BookingDialog(props: BookingDialogProps) {
  const { open, onClose, gap, studentId, title } = props;
  const [session, setSession] = useState(0);
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setSession((s) => s + 1);
  }
  const fixed = studentId ? props.students.find((s) => s.id === studentId) : null;
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={title ?? (fixed ? `Prochaine leçon de ${fullName(fixed)}` : "Nouveau rendez-vous")}
      description={
        gap
          ? `Créneau libre : ${formatTimeRange(gap.start, gap.end)}. Choisissez l'élève, la durée et le lieu, puis l'heure.`
          : "Vos créneaux libres des 15 prochains jours : un appui sur l'heure réserve la leçon."
      }
    >
      {open && <BookingBody key={session} {...props} />}
    </Dialog>
  );
}

function BookingBody({ onClose, students, studentId, gap, places, placeFor, defaultDuration }: BookingDialogProps) {
  const sync = useSync();
  const uid = useId();
  const initialStudent = studentId ?? (students.length === 1 ? students[0].id : "");
  const initialDuration = DURATIONS.find((d) => d === defaultDuration) ?? defaultDuration ?? 1;
  const [student, setStudent] = useState(initialStudent);
  const [duration, setDuration] = useState<number>(initialDuration);
  const [place, setPlace] = useState(() => (initialStudent ? placeFor?.(initialStudent) : undefined) ?? places[0] ?? "");
  const [slots, setSlots] = useState<SlotsState>(() => (initialStudent && sync.online ? { status: "loading" } : { status: "idle" }));
  const [booking, setBooking] = useState<BookingState>({ status: "idle" });
  const [showAll, setShowAll] = useState(false);
  const request = useRef(0);
  const resultRef = useRef<HTMLDivElement>(null);
  const durations: number[] = DURATIONS.some((d) => d === initialDuration) ? [...DURATIONS] : [...DURATIONS, initialDuration].sort((a, b) => a - b);

  const fetchSlots = useCallback(async (sid: string, hours: number) => {
    const id = ++request.current;
    let next: SlotsState;
    try {
      const result = await nextLessonSlotsAction(sid, hours);
      next = result.ok ? { status: "ready", data: result.data } : { status: "error", message: result.error };
    } catch {
      next = { status: "error", message: NETWORK_ERROR };
    }
    if (id === request.current) setSlots(next);
  }, []);

  // First list for a student given by the caller (the next lesson of the student of the sheet).
  const [initialLoad] = useState(() => (initialStudent && sync.online ? { student: initialStudent, duration: initialDuration } : null));
  useEffect(() => {
    if (initialLoad) void fetchSlots(initialLoad.student, initialLoad.duration);
  }, [fetchSlots, initialLoad]);

  useEffect(() => {
    if (booking.status === "done" || booking.status === "error") resultRef.current?.focus();
  }, [booking]);

  const reload = (sid: string, hours: number) => {
    setBooking({ status: "idle" });
    setShowAll(false);
    if (!sid || !sync.online) {
      request.current++;
      setSlots({ status: "idle" });
      return;
    }
    setSlots({ status: "loading" });
    void fetchSlots(sid, hours);
  };

  const chosen = students.find((s) => s.id === student) ?? null;

  const visible = useMemo(() => {
    if (slots.status !== "ready") return [];
    const all = slots.data.slots;
    if (!gap || showAll) return all;
    return all.filter((s) => s.start >= gap.start && s.end <= gap.end);
  }, [slots, gap, showAll]);

  const byDay = useMemo(() => {
    const groups = new Map<string, typeof visible>();
    for (const slot of visible) {
      const key = dayKey(slot.start);
      groups.set(key, [...(groups.get(key) ?? []), slot]);
    }
    return [...groups.entries()];
  }, [visible]);

  async function book(start: string) {
    if (!student || booking.status === "booking") return;
    setBooking({ status: "booking", start });
    let next: BookingState;
    try {
      const result = await bookLessonAction({ studentId: student, start, durationHours: duration, meetingPoint: place });
      if (result.ok) {
        next = { status: "done", lesson: result.data.lesson, pendingPayment: result.data.pendingPayment };
        // The day (local copy) shows the new lesson once downloaded again.
        void sync.syncNow().catch(() => undefined);
      } else {
        next = { status: "error", message: result.error, fieldErrors: result.fieldErrors };
        // Taken meanwhile: the list is read again.
        if (result.code === "conflit" || result.code === "date_passee") void fetchSlots(student, duration);
      }
    } catch {
      next = { status: "error", message: NETWORK_ERROR };
    }
    setBooking(next);
  }

  if (booking.status === "done") {
    const { lesson, pendingPayment } = booking;
    return (
      <div ref={resultRef} tabIndex={-1} className="space-y-4 outline-none">
        <Alert tone="success" icon={CalendarCheck} title="Leçon réservée">
          {fullName(lesson.student)} · {formatDateLong(lesson.start)}, {formatTimeRange(lesson.start, lesson.end)} · {lesson.meetingPoint}. Elle
          apparaît dans votre journée et dans l&apos;espace de l&apos;élève.
        </Alert>
        {pendingPayment && (
          <Alert tone="warning" title="Paiement à régulariser">
            Feu rouge : l&apos;élève doit passer à l&apos;accueil avant la leçon.
          </Alert>
        )}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" size="lg" onClick={onClose}>
            Fermer
          </Button>
          <Link href={lessonHref(lesson.id)} className={buttonStyles({ size: "lg" })} onClick={onClose}>
            Voir la fiche
          </Link>
        </div>
      </div>
    );
  }

  const offline = !sync.online;
  const studentFieldId = `${uid}-eleve`;
  const placeFieldId = `${uid}-lieu`;
  const placeListId = `${uid}-lieux`;
  const placeError = booking.status === "error" ? booking.fieldErrors?.meetingPoint : undefined;

  return (
    <div className="space-y-5">
      {offline && (
        <Alert tone="warning" icon={CloudOff} title="Hors connexion">
          La prise de rendez-vous se fait en ligne : vos créneaux libres dépendent du planning du bureau. Vos autres saisies restent
          possibles et partiront au retour du réseau.
        </Alert>
      )}

      {studentId ? null : (
        <div className="space-y-1.5">
          <label htmlFor={studentFieldId} className="text-sm font-semibold text-ink">
            Élève <span className="font-normal text-ink-subtle">(vos élèves actifs)</span>
          </label>
          <select
            id={studentFieldId}
            className={inputStyles}
            value={student}
            disabled={offline}
            onChange={(event) => {
              const next = event.target.value;
              setStudent(next);
              if (next) setPlace(placeFor?.(next) ?? place);
              reload(next, duration);
            }}
          >
            <option value="">Choisissez un élève</option>
            {students.map((s) => (
              <option key={s.id} value={s.id}>
                {fullName(s)} ({s.filiere})
              </option>
            ))}
          </select>
          {chosen && <p className="text-sm text-ink-muted">Solde : {chosen.balance.label}</p>}
        </div>
      )}

      <fieldset>
        <legend className="text-sm font-semibold text-ink">Durée</legend>
        <div className="mt-1.5 grid grid-cols-2 gap-2 sm:max-w-xs">
          {durations.map((hours) => {
            const checked = duration === hours;
            return (
              <label
                key={hours}
                className={cn(
                  "flex h-12 cursor-pointer items-center justify-center rounded-xl border text-base font-bold tabular-nums transition-colors has-focus-visible:ring-4 has-focus-visible:ring-brand/20",
                  checked ? "border-brand bg-brand text-on-brand" : "border-line-strong bg-surface text-ink hover:bg-subtle",
                  offline && "pointer-events-none opacity-50",
                )}
              >
                <input
                  type="radio"
                  name={`${uid}-duree`}
                  value={hours}
                  checked={checked}
                  disabled={offline}
                  onChange={() => {
                    setDuration(hours);
                    reload(student, hours);
                  }}
                  className="sr-only"
                />
                {formatHours(hours)}
              </label>
            );
          })}
        </div>
      </fieldset>

      <div className="space-y-1.5">
        <label htmlFor={placeFieldId} className="text-sm font-semibold text-ink">
          Lieu de rendez-vous
        </label>
        <div className="relative">
          <MapPin className="pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-ink-subtle" aria-hidden />
          <input
            id={placeFieldId}
            list={placeListId}
            className={cn(inputStyles, "pl-11")}
            value={place}
            maxLength={MEETING_POINT_MAX}
            disabled={offline}
            autoComplete="off"
            placeholder="Agence, gare, lycée, domicile…"
            aria-invalid={placeError ? true : undefined}
            aria-describedby={placeError ? `${placeFieldId}-erreur` : `${placeFieldId}-aide`}
            onChange={(event) => setPlace(event.target.value)}
          />
          <datalist id={placeListId}>
            {places.map((p) => (
              <option key={p} value={p} />
            ))}
          </datalist>
        </div>
        {placeError ? (
          <p id={`${placeFieldId}-erreur`} className="text-sm font-medium text-danger">
            {placeError}
          </p>
        ) : (
          <p id={`${placeFieldId}-aide`} className="text-sm text-ink-subtle">
            Vide : votre point de rendez-vous habituel.
          </p>
        )}
      </div>

      <section aria-labelledby={`${uid}-creneaux`} aria-busy={slots.status === "loading" || undefined}>
        <div className="flex items-center justify-between gap-3">
          <h3 id={`${uid}-creneaux`} className="text-sm font-semibold text-ink">
            {gap && !showAll ? "Créneaux libres dans ce trou" : "Vos créneaux libres (15 jours)"}
          </h3>
          {slots.status === "error" && (
            <Button variant="ghost" size="sm" icon={<RefreshCw className="size-4" aria-hidden />} onClick={() => reload(student, duration)}>
              Réessayer
            </Button>
          )}
        </div>

        <div className="mt-2" aria-live="polite">
          {slots.status === "idle" && (
            <p className="rounded-2xl bg-subtle p-4 text-sm text-ink-muted">
              {offline ? "Les créneaux s'affichent en ligne." : "Choisissez l'élève pour voir vos créneaux libres."}
            </p>
          )}
          {slots.status === "loading" && (
            <div className="space-y-2">
              <p className="sr-only" role="status">
                Recherche de vos créneaux libres…
              </p>
              <Skeleton className="h-4 w-40" />
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                {[0, 1, 2, 3, 4, 5].map((i) => (
                  <Skeleton key={i} className="h-12 rounded-xl" />
                ))}
              </div>
            </div>
          )}
          {slots.status === "error" && (
            <Alert tone="danger" role="alert">
              {slots.message}
            </Alert>
          )}
          {slots.status === "ready" &&
            (visible.length === 0 ? (
              <div className="space-y-3 rounded-2xl bg-subtle p-4 text-sm text-ink-muted">
                <p>
                  {gap && !showAll
                    ? `Aucun créneau de ${formatHours(duration)} ne tient dans ce trou pour ${chosen ? chosen.firstName : "cet élève"} (véhicule, planning de l'élève).`
                    : "Aucun créneau libre sur les 15 prochains jours : proposez-en un au secrétariat depuis la vue Bureau."}
                </p>
                {gap && !showAll && slots.data.slots.length > 0 && (
                  <Button variant="secondary" onClick={() => setShowAll(true)}>
                    Voir tous mes créneaux libres
                  </Button>
                )}
              </div>
            ) : (
              <div className="space-y-4">
                {byDay.map(([day, daySlots]) => (
                  <div key={day}>
                    <p className="text-sm font-bold text-ink">{formatDateLong(daySlots[0].start)}</p>
                    <ul className="mt-1.5 grid grid-cols-3 gap-2 sm:grid-cols-4">
                      {daySlots.map((slot) => {
                        const busy = booking.status === "booking" && booking.start === slot.start;
                        return (
                          <li key={slot.start}>
                            <Button
                              variant="secondary"
                              size="lg"
                              fullWidth
                              loading={busy}
                              disabled={offline || booking.status === "booking"}
                              className="tabular-nums"
                              onClick={() => void book(slot.start)}
                            >
                              {formatTime(slot.start)}
                              <span className="sr-only">
                                {`, réserver ${formatDateLong(slot.start).toLowerCase()}, ${formatTimeRange(slot.start, slot.end)}${chosen ? ` pour ${fullName(chosen)}` : ""}`}
                              </span>
                            </Button>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ))}
                {slots.data.truncated && <p className="text-sm text-ink-subtle">Les premiers créneaux seulement : affinez la durée pour en voir d&apos;autres.</p>}
              </div>
            ))}
        </div>
      </section>

      {booking.status === "error" && (
        <div ref={resultRef} tabIndex={-1} className="rounded-2xl outline-none">
          <Alert tone="danger" role="alert" icon={CircleAlert} title="La leçon n'a pas été réservée">
            <span className="whitespace-pre-line">{booking.message}</span>
          </Alert>
        </div>
      )}

      <p className="flex items-start gap-2 text-sm text-ink-subtle">
        <CalendarPlus className="mt-0.5 size-4 shrink-0" aria-hidden />
        Leçon de conduite avec vous et un véhicule libre de la bonne boîte. L&apos;élève la voit aussitôt dans son espace.
      </p>
    </div>
  );
}
