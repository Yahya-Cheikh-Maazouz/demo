"use client";

// « Mes élèves » of the Terrain view (client's PWA PDF, tablet bar « Planning · Mes élèves »): the
// students of the tablet's copy (lessons from yesterday to J+7), from the local database so it
// works offline in the car. For each: filière, the balance light (a word, never an amount), hours
// réalisées / évaluées, REMC progress, the last schemas, the next lesson's sheet. The full file
// (history, mock exams) stays in the Bureau view, online. On a computer, as « Ma journée »: one line
// per student on the left, the selected student's card on the right.

import { useState } from "react";
import Link from "next/link";
import { BookOpenCheck, ChevronRight, CloudOff, FolderOpen, Shapes, Users } from "lucide-react";
import { useFieldSnapshot, useSync } from "@/components/moniteur/sync/use-sync";
import { Avatar } from "@/components/ui/avatar";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { LoadingLabel, Skeleton } from "@/components/ui/skeleton";
import { hoursRatio } from "@/features/moniteur/bureau/meta";
import { FiliereBadge } from "@/features/moniteur/bureau/pieces";
import { studentsHref } from "@/features/moniteur/bureau/params";
import { SchemaPreview } from "@/features/schemas/schema-preview";
import { TONE_SOLID } from "@/components/ui/tone";
import { cn } from "@/lib/cn";
import { formatPercent, formatRelativeDay, formatTime, initials } from "@/lib/format";
import type { FieldLesson, FieldStudent } from "@/lib/types";
import { BALANCE_LOOK, lessonHref } from "./model";
import { BalanceLightBadge, useDeskLayout } from "./pieces";

export function TerrainStudents() {
  const sync = useSync();
  const { ready, snapshot } = useFieldSnapshot();
  const desk = useDeskLayout();
  const [pickedId, setPickedId] = useState<string | null>(null);

  if (!snapshot) {
    if (!ready || sync.online) return <TerrainStudentsSkeleton />;
    return (
      <Card>
        <EmptyState
          icon={CloudOff}
          title="Pas encore de copie sur cet appareil"
          description="Ouvrez « Ma journée » une fois avec du réseau : vos élèves de la semaine s'enregistrent alors sur la tablette."
        />
      </Card>
    );
  }

  const now = sync.clock || snapshot.now;
  // The next lesson of each student (else the latest one of the window), to sort and to open its sheet.
  const lessonsOf = new Map<string, FieldLesson[]>();
  for (const lesson of snapshot.lessons) {
    if (lesson.status === "a_confirmer") continue;
    lessonsOf.set(lesson.studentId, [...(lessonsOf.get(lesson.studentId) ?? []), lesson]);
  }
  const rows = snapshot.students
    .map((student) => {
      const lessons = lessonsOf.get(student.id) ?? [];
      // Not a cancelled lesson, nor one the office took out of the planning (« À replanifier »).
      const next = lessons.find((l) => l.end > now && l.status !== "annule" && l.status !== "a_replanifier") ?? null;
      const last = [...lessons].reverse().find((l) => l.start <= now) ?? null;
      return { student, next, last };
    })
    .sort((a, b) => (a.next?.start ?? "9999").localeCompare(b.next?.start ?? "9999") || a.student.lastName.localeCompare(b.student.lastName, "fr"));

  if (rows.length === 0) {
    return (
      <Card>
        <EmptyState icon={Users} title="Aucun élève cette semaine" description="Vos élèves apparaissent ici dès qu'ils ont une leçon avec vous d'hier à dans 7 jours." />
      </Card>
    );
  }

  if (desk) {
    const focus = rows.find((r) => r.student.id === pickedId) ?? rows[0];
    return (
      <div className="grid grid-cols-[minmax(0,1fr)_minmax(20rem,25rem)] items-start gap-4">
        <ul aria-label="Élèves de la semaine" className="space-y-1.5">
          {rows.map(({ student, next }) => (
            <li key={student.id}>
              <StudentRow student={student} next={next} now={now} selected={student.id === focus.student.id} onSelect={() => setPickedId(student.id)} />
            </li>
          ))}
        </ul>
        <div className="sticky top-[4.5rem]">
          <StudentCard student={focus.student} next={focus.next} last={focus.last} now={now} online={sync.online} />
        </div>
      </div>
    );
  }

  return (
    <ul className="grid gap-4">
      {rows.map(({ student, next, last }) => (
        <li key={student.id} className="flex">
          <StudentCard student={student} next={next} last={last} now={now} online={sync.online} />
        </li>
      ))}
    </ul>
  );
}

function StudentCard({ student, next, last, now, online }: { student: FieldStudent; next: FieldLesson | null; last: FieldLesson | null; now: string; online: boolean }) {
  const name = `${student.firstName} ${student.lastName}`;
  const titleId = `eleve-terrain-${student.id}`;
  const sheet = next ?? last;
  const schemas = student.schemas.slice(0, 2);
  return (
    <article aria-labelledby={titleId} className="flex w-full flex-col rounded-3xl border border-line/80 bg-surface p-4 shadow-card sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id={titleId} className="flex flex-wrap items-center gap-2 text-lg font-extrabold tracking-[-0.02em] text-ink">
            {name}
            <FiliereBadge filiere={student.filiere} />
          </h2>
          <p className="mt-0.5 text-sm text-ink-muted tabular-nums">
            {next ? (
              <>
                Prochaine leçon : {formatRelativeDay(next.start, now)} à {formatTime(next.start)}
              </>
            ) : (
              "Pas d'autre leçon d'ici 7 jours"
            )}
          </p>
        </div>
        <BalanceLightBadge balance={student.balance} />
      </div>

      <dl className="mt-4 grid grid-cols-2 gap-2">
        <div className="rounded-2xl bg-subtle/70 px-3.5 py-2.5">
          <dt className="text-[0.6875rem] font-bold tracking-[0.12em] text-ink-subtle uppercase">Heures réalisées / évaluées</dt>
          <dd className="mt-0.5 text-lg font-extrabold text-ink tabular-nums">{hoursRatio(student.hours)}</dd>
        </div>
        <div className="rounded-2xl bg-subtle/70 px-3.5 py-2.5">
          <dt className="flex items-center gap-1.5 text-[0.6875rem] font-bold tracking-[0.12em] text-ink-subtle uppercase">
            <BookOpenCheck className="size-3.5" aria-hidden />
            Livret REMC
          </dt>
          <dd className="mt-0.5 text-lg font-extrabold text-ink tabular-nums">{formatPercent(student.remc.percent)}</dd>
        </div>
      </dl>

      {schemas.length > 0 ? (
        <ul className="mt-3 grid grid-cols-2 gap-2" aria-label={`Derniers schémas de ${student.firstName}`}>
          {schemas.map((schema) => (
            <li key={schema.id}>
              <SchemaPreview schema={schema} />
              <p className="mt-1 truncate text-xs font-semibold text-ink">{schema.title}</p>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-3 flex items-center gap-2 text-sm text-ink-muted">
          <Shapes className="size-4 text-ink-subtle" aria-hidden />
          Aucun schéma pour l&apos;instant.
        </p>
      )}

      <div className="mt-auto flex flex-col gap-2 pt-4 sm:flex-row xl:pointer-fine:flex-wrap">
        {sheet && (
          <Link
            href={lessonHref(sheet.id)}
            className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-brand px-4 xl:pointer-fine:flex-none text-sm font-bold text-on-brand transition-colors hover:bg-brand-strong"
          >
            {next ? "Fiche de la prochaine séance" : "Fiche de la dernière séance"}
            <ChevronRight className="size-4" aria-hidden />
          </Link>
        )}
        {online && (
          <Link
            href={studentsHref({ studentId: student.id })}
            className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl border border-line-strong xl:pointer-fine:flex-none bg-surface px-4 text-sm font-semibold text-ink transition-colors hover:bg-subtle"
          >
            <FolderOpen className="size-4" aria-hidden />
            Dossier complet (Bureau)
          </Link>
        )}
      </div>
    </article>
  );
}

/** A student as one line of the computer list: name and balance, next lesson, hours, REMC. Selecting it shows the card beside. */
function StudentRow({ student, next, now, selected, onSelect }: { student: FieldStudent; next: FieldLesson | null; now: string; selected: boolean; onSelect: () => void }) {
  const look = BALANCE_LOOK[student.balance.color];
  const label = "block text-[0.6875rem] font-bold tracking-[0.1em] text-ink-subtle uppercase";
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onSelect}
      className={cn(
        "grid w-full grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_6rem] items-center @6xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_6.5rem_6rem] gap-3 rounded-xl border px-3 py-2 text-left transition-colors",
        selected ? "border-brand/40 bg-brand-soft/60 ring-2 ring-brand/15" : "border-line/80 bg-surface shadow-sm hover:bg-subtle/70",
      )}
    >
      <span className="flex min-w-0 items-center gap-2.5">
        <Avatar initials={initials(student.firstName, student.lastName)} size="sm" />
        <span className="min-w-0">
          <span className="flex items-center gap-1.5">
            <span className="truncate font-bold text-ink">
              {student.firstName} {student.lastName}
            </span>
            <FiliereBadge filiere={student.filiere} />
          </span>
          <span className="flex items-center gap-1.5 text-xs text-ink-muted">
            <span aria-hidden className={cn("size-2 shrink-0 rounded-full", TONE_SOLID[look.tone])} />
            <span className="sr-only">{look.spoken} : </span>
            <span className="truncate">{student.balance.label}</span>
          </span>
        </span>
      </span>
      <span className="min-w-0">
        <span className={label}>Prochaine leçon</span>
        <span className="block truncate text-sm font-semibold text-ink tabular-nums">
          {next ? `${formatRelativeDay(next.start, now)} à ${formatTime(next.start)}` : "Aucune d'ici 7 jours"}
        </span>
      </span>
      {/* Narrower pages: the name first, the hours stay in the card beside the list. */}
      <span className="hidden @6xl:block">
        <span className={label}>Heures</span>
        <span className="block text-sm font-bold text-ink tabular-nums">{hoursRatio(student.hours)}</span>
      </span>
      <span>
        <span className={label}>Livret REMC</span>
        <span className="flex items-center gap-2 text-sm font-bold text-ink tabular-nums">
          {formatPercent(student.remc.percent)}
          <span aria-hidden className="h-1.5 flex-1 overflow-hidden rounded-full bg-subtle">
            <span className="block h-full rounded-full bg-brand" style={{ width: `${Math.min(100, student.remc.percent)}%` }} />
          </span>
        </span>
      </span>
    </button>
  );
}

export function TerrainStudentsSkeleton() {
  return (
    <div className="grid gap-4 @3xl:grid-cols-2 @5xl:grid-cols-3">
      <LoadingLabel>Chargement de vos élèves…</LoadingLabel>
      {[0, 1, 2, 3].map((i) => (
        <Skeleton key={i} className="h-72 rounded-3xl" />
      ))}
    </div>
  );
}
