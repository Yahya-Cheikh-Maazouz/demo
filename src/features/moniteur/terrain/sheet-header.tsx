"use client";

// Top of the lesson sheet (M11): the student card (initials, name, filière, status, time, meeting
// point, vehicle, NEPH masked, « Heures réalisées / évaluées », balance light, « Appeler »,
// « SMS RDV », « Itinéraire », « Démarrer la séance ») and « Objectif prioritaire de la séance »
// (the Bureau's preparation, else the last lesson's note) with the private preparation notes.

import { useState } from "react";
import { Car, CirclePlay, Clock3, IdCard, MapPin, MessageSquareText, NotebookPen, ShieldUser, Sparkles } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Button, buttonStyles } from "@/components/ui/button";
import { useStudentOverlay, useSync } from "@/components/moniteur/sync/use-sync";
import { FiliereBadge } from "@/features/moniteur/bureau/pieces";
import { hoursRatio } from "@/features/moniteur/bureau/meta";
import { callTarget } from "@/features/moniteur/lesson-card";
import { NephValue } from "@/features/profil/neph-value";
import { cn } from "@/lib/cn";
import { formatHours, formatRelativeDay, formatTime, formatTimeRange, initials } from "@/lib/format";
import type { FieldLesson, FieldStudent, InstructorStudent } from "@/lib/types";
import { rdvSmsText, smsHref, type TerrainStatus } from "./model";
import { BalanceLightBadge, CallButton, PendingNote, RouteLinks, TerrainStatusBadge, TOUCH } from "./pieces";

type StudentCardProps = {
  lesson: FieldLesson;
  student: FieldStudent | null;
  status: TerrainStatus;
  signed: boolean;
  now: string;
  instructorName: string;
  /** In the tablet's local copy: « Démarrer la séance » can be queued. */
  local: boolean;
  /** Operations of this lesson still on the device. */
  pending: number;
};

export function StudentCard({ lesson, student, status, signed, now, instructorName, local, pending }: StudentCardProps) {
  const sync = useSync();
  const studentOverlay = useStudentOverlay(lesson.studentId);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const person: InstructorStudent = lesson.student;
  const name = `${person.firstName} ${person.lastName}`;
  const call = callTarget(person);
  const dayLabel = formatRelativeDay(lesson.start, now);
  const off = status === "annulee" || status === "absent" || status === "excusee" || status === "a_replanifier";
  const canStart = local && status === "a_venir" && dayLabel === "Aujourd'hui";
  const delta = studentOverlay?.hoursDoneDelta ?? 0;

  async function start() {
    setStarting(true);
    setError(null);
    try {
      await sync.enqueue("LESSON_CHECKIN", { lessonId: lesson.id });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Le début de séance n'a pas pu être enregistré sur cet appareil.");
    } finally {
      setStarting(false);
    }
  }

  return (
    <section aria-labelledby="fiche-eleve" className="@container rounded-3xl border border-line/80 az-profil p-4 shadow-card sm:p-5">
      <div className="flex flex-col gap-4 @2xl:flex-row @2xl:items-start @2xl:justify-between">
        <div className="flex min-w-0 items-start gap-3.5">
          <Avatar initials={initials(person.firstName, person.lastName)} size="lg" />
          <div className="min-w-0">
            <h1 id="fiche-eleve" className="text-2xl leading-tight font-extrabold tracking-[-0.03em] text-ink sm:text-[1.75rem]">
              {name}
            </h1>
            <div className="mt-1.5 flex flex-wrap items-center gap-2">
              <FiliereBadge filiere={lesson.filiere} long />
              <TerrainStatusBadge status={status} signed={signed} />
              {lesson.checkedInAt && status === "en_cours" && <span className="text-xs font-semibold text-ink-muted">Démarrée à {formatTime(lesson.checkedInAt)}</span>}
            </div>
            <dl className="mt-3 grid gap-x-5 gap-y-1.5 text-sm text-ink-muted @lg:grid-cols-2">
              <div className="flex items-center gap-2">
                <dt>
                  <Clock3 className="size-4 text-ink-subtle" aria-hidden />
                  <span className="sr-only">Horaire</span>
                </dt>
                <dd className="tabular-nums">
                  {dayLabel} · {formatTimeRange(lesson.start, lesson.end)} ({formatHours(lesson.durationHours)}) · {lesson.kindLabel}
                </dd>
              </div>
              <div className="flex items-center gap-2">
                <dt>
                  <MapPin className="size-4 text-ink-subtle" aria-hidden />
                  <span className="sr-only">Lieu de rendez-vous</span>
                </dt>
                <dd className="font-semibold text-ink">{lesson.meetingPoint}</dd>
              </div>
              {lesson.vehicle && (
                <div className="flex items-center gap-2">
                  <dt>
                    <Car className="size-4 text-ink-subtle" aria-hidden />
                    <span className="sr-only">Véhicule</span>
                  </dt>
                  <dd>
                    {lesson.vehicle.label} · <span className="tabular-nums">{lesson.vehicle.plate}</span> · boîte{" "}
                    {lesson.vehicle.gearbox === "automatique" ? "automatique" : "manuelle"}
                  </dd>
                </div>
              )}
              <div className="flex items-center gap-2">
                <dt className="flex items-center gap-2">
                  <IdCard className="size-4 text-ink-subtle" aria-hidden />
                  <span>NEPH</span>
                </dt>
                <dd>
                  <NephValue neph={student?.neph ?? person.neph} size="lg" />
                </dd>
              </div>
            </dl>
          </div>
        </div>

        {student && (
          <div className="flex shrink-0 flex-col gap-2 @2xl:items-end">
            <div className="rounded-2xl border border-line bg-subtle/60 px-4 py-3 @2xl:text-right">
              <p className="text-[0.6875rem] font-bold tracking-[0.12em] text-ink-subtle uppercase">Heures réalisées / évaluées</p>
              <p className="mt-0.5 text-xl font-extrabold text-ink tabular-nums">{hoursRatio(student.hours)}</p>
              {delta > 0 && <p className="text-xs font-semibold text-success">+{formatHours(delta)} sur la tablette</p>}
            </div>
            {!off && <BalanceLightBadge balance={student.balance} />}
          </div>
        )}
      </div>

      {person.isMinor && !person.phone && (
        <p className="mt-3 flex items-start gap-2 rounded-2xl bg-subtle p-3 text-sm text-ink-muted">
          <ShieldUser className="mt-0.5 size-4 shrink-0 text-brand" aria-hidden />
          {person.guardianContact
            ? `Pas de contact direct avec ${person.firstName} : passez par son représentant légal, ${person.guardianContact.name}.`
            : `Pas de contact direct avec ${person.firstName} : passez par l'accueil.`}
        </p>
      )}

      <div className="mt-4 grid grid-cols-2 gap-2 @2xl:flex @2xl:flex-wrap">
        {canStart && (
          <Button className={cn(TOUCH, "col-span-2")} icon={<CirclePlay className="size-5" aria-hidden />} loading={starting} onClick={() => void start()}>
            Démarrer la séance
          </Button>
        )}
        {!off && <CallButton student={person} />}
        {!off && call && (
          <a
            href={smsHref(
              call.phone,
              rdvSmsText({
                firstName: person.firstName,
                start: lesson.start,
                meetingPoint: lesson.meetingPoint,
                dayLabel,
                instructor: instructorName,
                toGuardian: Boolean(call.guardianName),
              }),
            )}
            className={buttonStyles({ variant: "secondary", className: TOUCH })}
          >
            <MessageSquareText className="size-5" aria-hidden />
            SMS RDV
            <span className="sr-only">{call.guardianName ? ` au représentant légal, ${call.guardianName}` : ` à ${name}`}</span>
          </a>
        )}
        {!off && <RouteLinks place={lesson.meetingPoint} />}
      </div>
      {error && (
        <p role="alert" className="mt-2 text-sm font-medium text-danger">
          {error}
        </p>
      )}
      <PendingNote count={pending} className="mt-3 flex" />
    </section>
  );
}

/** « Objectif prioritaire de la séance » and the instructor's private preparation notes. */
export function SessionGoal({ lesson }: { lesson: FieldLesson }) {
  return (
    <section aria-labelledby="objectif-seance" className="rounded-3xl border border-brand/20 bg-brand-soft/60 p-4 shadow-card sm:p-5">
      <h2 id="objectif-seance" className="flex items-center gap-2 text-[0.6875rem] font-bold tracking-[0.14em] text-brand uppercase">
        <Sparkles className="size-4 shrink-0" aria-hidden />
        <span>
          Objectif prioritaire de la séance
          {lesson.goal && <span className="font-semibold tracking-normal normal-case"> · {lesson.goal.source === "preparation" ? "préparé au bureau" : "rappel de la leçon précédente"}</span>}
        </span>
      </h2>
      <p className={cn("mt-2 text-base leading-relaxed pc:text-sm", lesson.goal ? "font-medium text-ink" : "text-ink-muted")}>
        {lesson.goal?.text ?? "Pas d'objectif préparé pour cette séance. Vous pouvez le fixer depuis la vue Bureau ; notez vos observations dans l'onglet 1."}
      </p>
      {lesson.prepNotes && (
        <details className="group mt-3 rounded-2xl bg-surface/80">
          <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 rounded-2xl px-3.5 py-2 text-sm font-semibold text-ink focus-visible:outline-2 focus-visible:outline-brand [&::-webkit-details-marker]:hidden">
            <NotebookPen className="size-4 shrink-0 text-brand" aria-hidden />
            Mes notes de préparation (privées)
            <span className="ml-auto text-xs font-normal text-ink-subtle group-open:hidden">Afficher</span>
            <span className="ml-auto hidden text-xs font-normal text-ink-subtle group-open:inline">Masquer</span>
          </summary>
          <p className="px-3.5 pb-3.5 text-sm whitespace-pre-line text-ink">{lesson.prepNotes}</p>
        </details>
      )}
    </section>
  );
}
