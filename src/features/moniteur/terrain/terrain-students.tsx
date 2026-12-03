"use client";

// « Mes élèves » of the Terrain view (client's PWA PDF, tablet bar « Planning · Mes élèves »): the
// students of the tablet's copy (lessons from yesterday to J+7), from the local database so it
// works offline in the car. For each: filière, the balance light (a word, never an amount), hours
// réalisées / évaluées, REMC progress, the last schemas, the next lesson's sheet. The full file
// (history, mock exams) stays in the Bureau view, online.

import Link from "next/link";
import { BookOpenCheck, ChevronRight, CloudOff, FolderOpen, Shapes, Users } from "lucide-react";
import { useFieldSnapshot, useSync } from "@/components/moniteur/sync/use-sync";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { LoadingLabel, Skeleton } from "@/components/ui/skeleton";
import { hoursRatio } from "@/features/moniteur/bureau/meta";
import { FiliereBadge } from "@/features/moniteur/bureau/pieces";
import { studentsHref } from "@/features/moniteur/bureau/params";
import { SchemaPreview } from "@/features/schemas/schema-preview";
import { formatPercent, formatRelativeDay, formatTime } from "@/lib/format";
import type { FieldLesson, FieldStudent } from "@/lib/types";
import { lessonHref } from "./model";
import { BalanceLightBadge } from "./pieces";

export function TerrainStudents() {
  const sync = useSync();
  const { ready, snapshot } = useFieldSnapshot();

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

  return (
    <ul className="grid gap-4 @3xl:grid-cols-2">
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

      <div className="mt-auto flex flex-col gap-2 pt-4 sm:flex-row">
        {sheet && (
          <Link
            href={lessonHref(sheet.id)}
            className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-brand px-4 text-sm font-bold text-on-brand transition-colors hover:bg-brand-strong"
          >
            {next ? "Fiche de la prochaine séance" : "Fiche de la dernière séance"}
            <ChevronRight className="size-4" aria-hidden />
          </Link>
        )}
        {online && (
          <Link
            href={studentsHref({ studentId: student.id })}
            className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl border border-line-strong bg-surface px-4 text-sm font-semibold text-ink transition-colors hover:bg-subtle"
          >
            <FolderOpen className="size-4" aria-hidden />
            Dossier complet (Bureau)
          </Link>
        )}
      </div>
    </article>
  );
}

export function TerrainStudentsSkeleton() {
  return (
    <div className="grid gap-4 @3xl:grid-cols-2">
      <LoadingLabel>Chargement de vos élèves…</LoadingLabel>
      {[0, 1, 2, 3].map((i) => (
        <Skeleton key={i} className="h-72 rounded-3xl" />
      ))}
    </div>
  );
}
