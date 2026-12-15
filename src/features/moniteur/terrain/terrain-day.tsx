"use client";

// « Ma journée » of the Terrain view (M10): « ‹ Hier · Aujourd'hui (6 h de conduite) · Demain › »,
// « + RDV », the lessons in time order as big cards, the free gaps « Disponible » with « + Ajouter ».
// Reads the tablet's local copy (IndexedDB, with the actions not sent yet) for the days it holds
// (J-1 to J+7), the server's day otherwise. Offline, the day changes without the network; « + RDV »
// and « + Ajouter » wait for it. On a computer (wide screen, mouse) the day is an agenda: one line
// per lesson on the left (« Liste », or « Horaire » where a line's height follows its length), the
// selected lesson's card with its actions on the right.

import { Fragment, useMemo, useState, type MouseEvent } from "react";
import Link from "next/link";
import { CalendarCheck2, CalendarOff, CalendarPlus, ChevronLeft, ChevronRight, Clock3, CloudOff, Coffee, List, PenLine, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { LoadingLabel, Skeleton } from "@/components/ui/skeleton";
import { SyncLastSync, SyncNowButton } from "@/components/moniteur/sync/sync-badge";
import { useFieldSnapshot, useSync } from "@/components/moniteur/sync/use-sync";
import { ReadOnlyNotice } from "@/features/abonnement/read-only-notice";
import { dayHref } from "@/features/moniteur/lesson-status";
import { LESSON_TYPE_META } from "@/features/planning/lesson-meta";
import { cn } from "@/lib/cn";
import { dayKey, formatDateLong, formatDayOfMonth, formatHours, formatRelativeDay, formatTime, formatTimeRange, formatWeekdayShort } from "@/lib/format";
import { addDays, parisDateTime } from "@/lib/paris-time";
import type { FieldSnapshot, InstructorDay, InstructorLeave, InstructorLesson } from "@/lib/types";
import { BookingDialog } from "./booking-dialog";
import { DayLessonCard, DayLessonRow, type DayItem } from "./day-lesson-card";
import { balanceOf, drivingLabel, freeGaps, isDrivingLesson, isOffLesson, lessonHref, plural, type DayGap } from "./model";
import { TOUCH, useDeskLayout } from "./pieces";
import type { TerrainStudentOption } from "./types";

/** How far ahead « + Ajouter » is offered (the API's free slots cover 15 days). */
const BOOKING_DAYS = 14;

/** Noon of a Paris calendar day, to format it. */
const middayOf = (date: string) => parisDateTime(date, 12).toISOString();

/** « Mer. 25 » */
function shortDay(date: string) {
  const iso = middayOf(date);
  const weekday = formatWeekdayShort(iso);
  return `${weekday.charAt(0).toUpperCase()}${weekday.slice(1)} ${formatDayOfMonth(iso)}`;
}

/** « Hier », « Aujourd'hui », « Demain », else « Mer. 25 ». */
function navLabel(date: string, today: string) {
  const relative = formatRelativeDay(middayOf(date), middayOf(today));
  return relative === "Hier" || relative === "Aujourd'hui" || relative === "Demain" ? relative : shortDay(date);
}

/** « Toute la journée », « Jusqu'à 14:00 », « À partir de 10:00 » or « 10:00 – 14:00 ». */
function leaveRange(leave: InstructorLeave, date: string): string {
  const dayStart = parisDateTime(date, 0).toISOString();
  const dayEnd = parisDateTime(addDays(date, 1), 0).toISOString();
  const fromBefore = leave.start <= dayStart;
  const toAfter = leave.end >= dayEnd;
  if (fromBefore && toAfter) return "Toute la journée";
  if (fromBefore) return `Jusqu'à ${formatTime(leave.end)}`;
  if (toAfter) return `À partir de ${formatTime(leave.start)}`;
  return formatTimeRange(leave.start, leave.end);
}

function itemsFromSnapshot(snapshot: FieldSnapshot, date: string): DayItem[] {
  const students = new Map(snapshot.students.map((s) => [s.id, s]));
  return snapshot.lessons
    .filter((l) => dayKey(l.start) === date)
    .map((l) => {
      const s = students.get(l.studentId) ?? null;
      return {
        id: l.id,
        start: l.start,
        end: l.end,
        durationHours: l.durationHours,
        type: l.type,
        motifs: l.motifs,
        kindLabel: l.kindLabel,
        status: l.status,
        noShow: Boolean(l.noShow),
        checkedInAt: l.checkedInAt,
        meetingPoint: l.meetingPoint,
        vehicle: l.vehicle,
        student: l.student,
        filiere: l.filiere,
        goal: l.goal,
        remc: s ? s.remc : null,
        balance: l.status === "a_confirmer" ? null : balanceOf(l.light, s?.balance ?? null),
        fileIncomplete: l.status !== "a_confirmer" && Boolean(s?.fileIncomplete),
        signed: Boolean(l.proof || l.signedAt),
        fieldCancelReason: l.cancellation?.field?.reason ?? null,
        local: true,
      };
    });
}

function itemsFromServer(lessons: InstructorLesson[], students: ReadonlyMap<string, TerrainStudentOption>): DayItem[] {
  return lessons.map((l) => {
    const s = students.get(l.student.id) ?? null;
    return {
      id: l.id,
      start: l.start,
      end: l.end,
      durationHours: l.durationHours,
      type: l.type,
      motifs: l.motifs,
      kindLabel: LESSON_TYPE_META[l.type].label,
      status: l.status,
      noShow: Boolean(l.noShow),
      checkedInAt: null,
      meetingPoint: l.meetingPoint,
      vehicle: l.vehicle,
      student: l.student,
      filiere: s?.filiere ?? null,
      goal: l.objective ? { text: l.objective, source: "preparation" as const } : null,
      remc: s ? s.remc : null,
      balance: l.status === "a_confirmer" ? null : balanceOf(l.light, s?.balance ?? null),
      fileIncomplete: l.status !== "a_confirmer" && Boolean(s?.fileIncomplete),
      signed: Boolean(l.signedAt),
      fieldCancelReason: l.cancellation?.field?.reason ?? null,
      local: false,
    };
  });
}

/** Meeting points already used, most frequent first. */
function placesOf(lessons: ReadonlyArray<{ meetingPoint: string }>): string[] {
  const counts = new Map<string, number>();
  for (const l of lessons) {
    const place = l.meetingPoint.trim();
    if (place) counts.set(place, (counts.get(place) ?? 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([place]) => place);
}

type TerrainDayProps = {
  /** The server's day for `requestedDate` (today when null). */
  day: InstructorDay;
  requestedDate: string | null;
  students: TerrainStudentOption[];
  readOnly: boolean;
};

type Entry = { kind: "lesson"; item: DayItem } | { kind: "gap"; gap: DayGap };

export function TerrainDay({ day, requestedDate, students, readOnly }: TerrainDayProps) {
  const sync = useSync();
  const { ready, snapshot } = useFieldSnapshot();
  // The device clock once the engine runs (a page kept offline may be old), else the API's.
  const now = sync.clock || day.now;
  const today = sync.clock ? dayKey(sync.clock) : day.today;

  // Offline, the day changes here, without the server (the URL stays the one the tablet kept).
  const [offlineDate, setOfflineDate] = useState<string | null>(null);
  const [serverDate, setServerDate] = useState(day.date);
  if (serverDate !== day.date) {
    setServerDate(day.date);
    setOfflineDate(null);
  }
  const date = offlineDate ?? (requestedDate ? day.date : today);
  const isToday = date === today;

  const [booking, setBooking] = useState<{ gap: DayGap | null } | null>(null);
  const agenda = useDeskLayout();
  const [pickedId, setPickedId] = useState<string | null>(null);
  const [tall, setTall] = useState(false);

  const studentById = useMemo(() => new Map(students.map((s) => [s.id, s])), [students]);
  const inWindow = snapshot !== null && date >= snapshot.from && date <= snapshot.to;
  const serverMatches = day.date === date;
  const source: "local" | "server" | "none" = inWindow ? "local" : serverMatches ? "server" : "none";

  const items = useMemo(() => {
    if (source === "local" && snapshot) return itemsFromSnapshot(snapshot, date);
    if (source === "server") return itemsFromServer(day.lessons, studentById);
    return [];
  }, [source, snapshot, date, day.lessons, studentById]);

  // Leaves are only known from the server's day.
  const leaves = useMemo(() => (serverMatches ? day.leaves : []), [serverMatches, day.leaves]);
  const gaps = useMemo(() => {
    if (!serverMatches || date < today || date > addDays(today, BOOKING_DAYS)) return [];
    // A lesson « À replanifier » frees its slot (the office re-plans it).
    const busy = [...items.filter((i) => !isOffLesson(i.status)), ...leaves];
    return freeGaps(date, busy, isToday ? now : "");
  }, [serverMatches, date, today, items, leaves, isToday, now]);

  const entries: Entry[] = useMemo(
    () =>
      [...items.map((item) => ({ kind: "lesson" as const, item, at: item.start })), ...gaps.map((gap) => ({ kind: "gap" as const, gap, at: gap.start }))]
        .sort((a, b) => a.at.localeCompare(b.at))
        .map((entry): Entry => (entry.kind === "lesson" ? { kind: "lesson", item: entry.item } : { kind: "gap", gap: entry.gap })),
    [items, gaps],
  );

  // The agenda's card: the lesson picked, else the one under way or next, else the first one.
  const dayLessons = entries.flatMap((e) => (e.kind === "lesson" ? [e.item] : []));
  const focus =
    dayLessons.find((i) => i.id === pickedId) ??
    dayLessons.find((i) => !isOffLesson(i.status) && i.end > now) ??
    dayLessons.find((i) => !isOffLesson(i.status)) ??
    dayLessons[0];
  // « Maintenant » goes before the first entry still to come.
  const nowIndex = isToday && now ? entries.findIndex((e) => (e.kind === "lesson" ? e.item.start : e.gap.start) > now) : -1;
  const nowLine = (
    <li aria-hidden className="flex items-center gap-2 py-0.5 text-xs font-bold text-danger tabular-nums">
      <span className="w-[4.75rem] pl-1">{formatTime(now)}</span>
      <span className="h-px flex-1 bg-danger/50" />
    </li>
  );

  // Started lessons of the previous days still to sign (server), minus those closed on this device.
  const toClose = useMemo(() => {
    if (!isToday || day.today !== today) return [];
    const local = snapshot ? new Map(snapshot.lessons.map((l) => [l.id, l])) : null;
    return day.toClose.filter((l) => {
      const mine = local?.get(l.id);
      return !mine || mine.status === "confirme" || mine.status === "attente_paiement";
    });
  }, [isToday, day.today, day.toClose, today, snapshot]);

  const places = useMemo(() => placesOf([...(snapshot?.lessons ?? []), ...day.lessons]), [snapshot, day.lessons]);
  const placeFor = (studentId: string) => {
    const all = [...(snapshot?.lessons ?? []), ...day.lessons].filter((l) => l.studentId === studentId).sort((a, b) => b.start.localeCompare(a.start));
    return all[0]?.meetingPoint ?? places[0] ?? "";
  };

  const active = items.filter((i) => !isOffLesson(i.status) && i.status !== "a_confirmer");
  const drivingHours = active.filter(isDrivingLesson).reduce((sum, i) => sum + i.durationHours, 0);
  const requests = items.filter((i) => i.status === "a_confirmer").length;
  const toReplan = items.filter((i) => i.status === "a_replanifier").length;
  const off = items.length - active.length - requests - toReplan;
  const summary =
    active.length === 0
      ? items.length > 0
        ? "Aucune leçon à assurer ce jour-là."
        : "Aucune leçon prévue ce jour-là."
      : [
          plural(active.length, "leçon", "leçons"),
          off > 0 ? plural(off, "annulée", "annulées") : null,
          toReplan > 0 ? `${toReplan} à replanifier` : null,
          requests > 0 ? plural(requests, "demande à confirmer", "demandes à confirmer") : null,
        ]
          .filter(Boolean)
          .join(" · ");

  const profile = snapshot?.profile ?? null;
  const canBook = sync.online && !readOnly && students.length > 0;
  const bookHint = readOnly
    ? null
    : !sync.online
      ? "Hors connexion : la prise de rendez-vous revient avec le réseau."
      : students.length === 0
        ? "Aucun élève actif : les rendez-vous se prennent depuis le planning du bureau."
        : null;

  /** Offline: the day changes on the device (a server page would not load). */
  const goOffline = (target: string) => (event: MouseEvent<HTMLAnchorElement>) => {
    if (navigator.onLine) return;
    event.preventDefault();
    setOfflineDate(target);
  };

  const previous = addDays(date, -1);
  const next = addDays(date, 1);
  // Own classes (not buttonStyles + overrides: `cn` does not merge Tailwind classes).
  const cell =
    "inline-flex min-h-14 select-none items-center justify-center gap-1.5 rounded-2xl px-2 text-base font-semibold transition-[background-color,transform] duration-150 active:scale-[0.98]";
  const sideCell = cn(cell, "border border-line-strong bg-surface text-ink hover:bg-subtle");

  return (
    <div data-terrain="" className="@container">
      <div className="mb-4 flex flex-col gap-3 sm:mb-5 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <p className="eyebrow mb-2">Vue Terrain · Ma journée</p>
          <h1 className="text-[1.75rem] leading-tight font-extrabold tracking-[-0.03em] text-ink sm:text-4xl">{formatDateLong(middayOf(date))}</h1>
          <p className="mt-1.5 text-base text-ink-muted">{source === "none" ? "Jour non enregistré sur cet appareil." : summary}</p>
          {profile && (
            <p className="mt-1 text-sm text-ink-subtle">
              {profile.instructor.firstName} {profile.instructor.lastName}
              {profile.vehicle && (
                <>
                  {" "}
                  · {profile.vehicle.label} <span className="tabular-nums">({profile.vehicle.plate})</span>
                </>
              )}
            </p>
          )}
        </div>
        {/* Phones only: from md the header badge shows the last sync and the button. */}
        <div className="flex items-center gap-2 sm:flex-col sm:items-end md:hidden">
          <SyncLastSync className="text-sm" />
          <SyncNowButton className="min-h-12" />
        </div>
      </div>

      <div className="mb-6">
        <div className="flex flex-col gap-2 sm:flex-row">
          <nav aria-label="Changer de jour" className="grid flex-1 grid-cols-[1fr_1.6fr_1fr] gap-2 xl:pointer-fine:max-w-lg">
            {/* The visible label starts the accessible name (WCAG 2.5.3), the full date follows. */}
            <Link href={dayHref(previous, today)} onClick={goOffline(previous)} className={sideCell}>
              <ChevronLeft className="size-5 shrink-0" aria-hidden />
              {navLabel(previous, today)}
              <span className="sr-only">, jour précédent : {formatDateLong(middayOf(previous)).toLowerCase()}</span>
            </Link>
            {isToday ? (
              <p
                aria-current="date"
                className="flex min-h-14 flex-col items-center justify-center rounded-2xl bg-brand-soft px-2 text-center leading-tight text-brand"
              >
                <span className="text-base font-extrabold">{navLabel(date, today)}</span>
                <span className="text-xs font-semibold tabular-nums">({drivingLabel(drivingHours)})</span>
              </p>
            ) : (
              <Link href="/moniteur" onClick={goOffline(today)} className={cn(cell, "flex-col gap-0 bg-subtle leading-tight text-ink hover:bg-line")}>
                <span className="text-base font-extrabold">{navLabel(date, today)}</span>
                <span className="text-xs font-semibold text-ink-muted tabular-nums">
                  ({drivingLabel(drivingHours)})<span className="sr-only">. Revenir à aujourd&apos;hui</span>
                </span>
              </Link>
            )}
            <Link href={dayHref(next, today)} onClick={goOffline(next)} className={sideCell}>
              {navLabel(next, today)}
              <span className="sr-only">, jour suivant : {formatDateLong(middayOf(next)).toLowerCase()}</span>
              <ChevronRight className="size-5 shrink-0" aria-hidden />
            </Link>
          </nav>
          {agenda && (
            <div role="group" aria-label="Affichage de la journée" className="ml-auto flex items-center gap-0.5 self-center rounded-xl border border-line bg-surface p-px shadow-sm">
              {(
                [
                  [false, "Liste", List],
                  [true, "Horaire", Clock3],
                ] as const
              ).map(([value, label, ViewIcon]) => (
                <button
                  key={label}
                  type="button"
                  aria-pressed={tall === value}
                  onClick={() => setTall(value)}
                  className={cn(
                    "inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-bold transition-colors",
                    tall === value ? "bg-brand-soft text-brand" : "text-ink-muted hover:bg-subtle hover:text-ink",
                  )}
                >
                  <ViewIcon className="size-3.5" aria-hidden />
                  {label}
                </button>
              ))}
            </div>
          )}
          {!readOnly && (
            <Button
              size="lg"
              fullWidth
              className="min-h-14 sm:w-44 xl:pointer-fine:w-36"
              icon={<CalendarPlus className="size-5" aria-hidden />}
              disabled={!canBook}
              aria-describedby={bookHint ? "terrain-rdv-aide" : undefined}
              aria-haspopup="dialog"
              onClick={() => setBooking({ gap: null })}
            >
              + RDV
              <span className="sr-only"> : réserver une leçon pour un de vos élèves</span>
            </Button>
          )}
        </div>
        {readOnly ? (
          <ReadOnlyNotice className="mt-3">
            L&apos;espace de l&apos;auto-école est en lecture seule : aucun rendez-vous ne peut être pris pour le moment.
          </ReadOnlyNotice>
        ) : (
          bookHint && (
            <p id="terrain-rdv-aide" className="mt-2 flex items-center gap-1.5 text-sm text-ink-muted">
              {!sync.online && <CloudOff className="size-4 shrink-0" aria-hidden />}
              {bookHint}
            </p>
          )
        )}
      </div>

      {toClose.length > 0 && (
        <section aria-label="À clôturer" className="mb-6 rounded-3xl border border-warning/30 bg-surface p-4 shadow-card sm:p-5">
          <p className="eyebrow">À clôturer</p>
          <h2 className="mt-1.5 text-lg font-extrabold tracking-[-0.02em] text-ink">
            {toClose.length > 1 ? `${toClose.length} leçons des jours précédents attendent leur clôture` : "Une leçon d'un jour précédent attend sa clôture"}
          </h2>
          <ul aria-label="Leçons à clôturer" className="mt-3 divide-y divide-line">
            {toClose.map((lesson) => (
              <li key={lesson.id}>
                <Link
                  href={lessonHref(lesson.id, "cloture")}
                  className="-mx-2 flex min-h-14 items-center gap-3 rounded-xl px-2 py-2 transition-colors hover:bg-subtle"
                >
                  <PenLine className="size-5 shrink-0 text-warning" aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold text-ink">
                      {lesson.student.firstName} {lesson.student.lastName}
                    </span>
                    <span className="block text-sm text-ink-muted">
                      {formatRelativeDay(lesson.start, middayOf(today))} · {formatTimeRange(lesson.start, lesson.end)} · {LESSON_TYPE_META[lesson.type].label}
                    </span>
                  </span>
                  <ChevronRight className="size-5 shrink-0 text-ink-subtle" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {leaves.length > 0 && (
        <ul aria-label="Indisponibilités du jour" className="mb-4 space-y-2">
          {leaves.map((leave) => (
            <li key={leave.id} className="flex items-center gap-3 rounded-2xl border border-dashed border-warning/40 bg-warning-soft px-4 py-3">
              <CalendarOff className="size-5 shrink-0 text-warning" aria-hidden />
              <div className="min-w-0">
                <p className="font-semibold text-ink">Indisponible · {leave.reason}</p>
                <p className="text-sm text-ink-muted">{leaveRange(leave, date)}</p>
              </div>
            </li>
          ))}
        </ul>
      )}

      {source === "none" ? (
        ready || !sync.online ? (
          <Card>
            <EmptyState
              icon={CloudOff}
              title="Ce jour n'est pas sur la tablette"
              description="Hors connexion, la tablette garde la veille et les 7 prochains jours. Ce jour s'affichera au retour du réseau."
              action={
                <Button variant="secondary" size="lg" onClick={() => setOfflineDate(today)}>
                  Revenir à aujourd&apos;hui
                </Button>
              }
            />
          </Card>
        ) : (
          <DayListSkeleton />
        )
      ) : entries.length === 0 ? (
        <Card>
          <EmptyState
            icon={leaves.length > 0 ? Coffee : CalendarCheck2}
            title={leaves.length > 0 ? "Pas de leçon : vous êtes indisponible" : "Aucune leçon ce jour-là"}
            description="Les demandes des élèves arrivent dans « Demandes » : une fois confirmées, elles apparaissent ici."
          />
        </Card>
      ) : agenda ? (
        <div className="grid grid-cols-[minmax(0,1fr)_minmax(20rem,25rem)] items-start gap-4">
          <ol aria-label={`Leçons du ${formatDateLong(middayOf(date)).toLowerCase()}`} className="space-y-1.5">
            {entries.map((entry, index) => (
              <Fragment key={entry.kind === "lesson" ? entry.item.id : `libre-${entry.gap.start}`}>
                {index === nowIndex && nowLine}
                {entry.kind === "lesson" ? (
                  <li>
                    <DayLessonRow item={entry.item} now={now} selected={entry.item.id === focus?.id} tall={tall} onSelect={() => setPickedId(entry.item.id)} />
                  </li>
                ) : (
                  <li
                    style={tall ? { minHeight: `${((Date.parse(entry.gap.end) - Date.parse(entry.gap.start)) / 3_600_000) * 3.5}rem` } : undefined}
                    className="grid grid-cols-[4rem_minmax(0,1fr)_auto] items-center gap-3 rounded-xl border border-dashed border-line-strong bg-subtle/40 py-1 pr-1 pl-[15px]"
                  >
                    <span className="text-sm font-semibold text-ink-muted tabular-nums">{formatTime(entry.gap.start)}</span>
                    <span className="text-sm text-ink-muted tabular-nums">
                      <span className="font-bold text-ink">Disponible</span> · {formatTimeRange(entry.gap.start, entry.gap.end)} ·{" "}
                      {formatHours((Date.parse(entry.gap.end) - Date.parse(entry.gap.start)) / 3_600_000)}
                    </span>
                    {!readOnly && (
                      <Button
                        variant="ghost"
                        size="sm"
                        icon={<Plus className="size-4" aria-hidden />}
                        disabled={!canBook}
                        aria-describedby={bookHint ? "terrain-rdv-aide" : undefined}
                        aria-haspopup="dialog"
                        onClick={() => setBooking({ gap: entry.gap })}
                      >
                        Ajouter
                        <span className="sr-only"> un rendez-vous entre {formatTimeRange(entry.gap.start, entry.gap.end)}</span>
                      </Button>
                    )}
                  </li>
                )}
              </Fragment>
            ))}
            {nowIndex === -1 && isToday && now && entries.length > 0 && nowLine}
          </ol>
          <div className="sticky top-[4.5rem]">{focus && <DayLessonCard key={focus.id} item={focus} now={now} isToday={isToday} />}</div>
        </div>
      ) : (
        <ol aria-label={`Leçons du ${formatDateLong(middayOf(date)).toLowerCase()}`} className="grid items-start gap-4">
          {entries.map((entry) =>
            entry.kind === "lesson" ? (
              <li key={entry.item.id}>
                <DayLessonCard item={entry.item} now={now} isToday={isToday} />
              </li>
            ) : (
              <li
                key={`libre-${entry.gap.start}`}
                className="flex flex-col gap-3 rounded-3xl border border-dashed border-line-strong bg-subtle/50 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5"
              >
                <div>
                  <p className="font-bold text-ink">Disponible</p>
                  <p className="text-sm text-ink-muted tabular-nums">
                    {formatTimeRange(entry.gap.start, entry.gap.end)} · {formatHours((Date.parse(entry.gap.end) - Date.parse(entry.gap.start)) / 3_600_000)}
                  </p>
                </div>
                {!readOnly && (
                  <Button
                    variant="secondary"
                    size="lg"
                    className={TOUCH}
                    icon={<Plus className="size-5" aria-hidden />}
                    disabled={!canBook}
                    aria-describedby={bookHint ? "terrain-rdv-aide" : undefined}
                    aria-haspopup="dialog"
                    onClick={() => setBooking({ gap: entry.gap })}
                  >
                    Ajouter
                    <span className="sr-only"> un rendez-vous entre {formatTimeRange(entry.gap.start, entry.gap.end)}</span>
                  </Button>
                )}
              </li>
            ),
          )}
        </ol>
      )}

      <BookingDialog
        open={booking !== null}
        onClose={() => setBooking(null)}
        students={students}
        gap={booking?.gap ?? null}
        places={places}
        placeFor={placeFor}
        defaultDuration={1}
      />
    </div>
  );
}

function DayListSkeleton() {
  return (
    <div>
      <LoadingLabel>Chargement de la copie de votre journée…</LoadingLabel>
      <div className="grid items-start gap-4 @5xl:grid-cols-[minmax(0,1fr)_25rem]">
        {[0, 1].map((i) => (
          <Skeleton key={i} className="h-64 rounded-3xl" />
        ))}
      </div>
    </div>
  );
}

/** Skeleton of the whole route (server render), the size of the header, the day bar and two cards. */
export function TerrainDaySkeleton() {
  return (
    <div data-terrain="" className="@container">
      <LoadingLabel>Chargement de votre journée…</LoadingLabel>
      <Skeleton className="mb-2 h-3 w-40" />
      <Skeleton className="h-9 w-64 max-w-full" />
      <Skeleton className="mt-2.5 h-5 w-48" />
      <div className="mt-5 mb-6 flex flex-col gap-2 sm:flex-row">
        <div className="grid flex-1 grid-cols-[1fr_1.6fr_1fr] gap-2">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-14 rounded-2xl" />
          ))}
        </div>
        <Skeleton className="h-14 rounded-xl sm:w-44" />
      </div>
      <div className="grid items-start gap-4 @5xl:grid-cols-[minmax(0,1fr)_25rem]">
        {[0, 1].map((i) => (
          <Skeleton key={i} className="h-64 rounded-3xl" />
        ))}
      </div>
    </div>
  );
}
