"use client";

// « Absences et annulations » of the student file (tab « Livret »): the lessons that did not take
// place, what each one did to the balance, and the correction of an absence.

import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { AbsenceDialog } from "@/features/planning/agenda/absence-dialog";
import { hoursBetween, staffLessonStatus } from "@/features/planning/staff/lesson-outcome";
import { CompactButton } from "@/features/relances/ui";
import { formatDate, formatDateLong, formatDuration, formatTime, formatTimeRange } from "@/lib/format";
import { absenceOf, instructorLabel, motifsLabel } from "@/lib/planning-motifs";
import type { Lesson } from "@/lib/types";

const at = (iso: string) => `${formatDate(iso)} à ${formatTime(iso)}`;

/** Who decided, when, and the rule behind a cancellation. */
function origin(lesson: Lesson): string | null {
  const last = [...(lesson.history ?? [])].reverse().find((h) => h.action === "absence" || h.action === "correction");
  if (absenceOf(lesson) && last) return `${last.detail} ${last.by}, le ${at(last.at)}.`;
  const c = lesson.cancellation;
  if (!c) return null;
  const who = c.field ? `${c.field.reportedBy}, sur la tablette` : c.staffReason ? c.staffReason.by : c.by === "eleve" ? "L'élève, depuis son espace" : "L'agence";
  if (absenceOf(lesson)) return `${who}, le ${at(c.at)}.`;
  return `${who}, le ${at(c.at)}. Annulation gratuite jusqu'à ${formatDuration(hoursBetween(lesson.freeCancellationUntil, lesson.start))} avant la séance.`;
}

export function LessonAbsences({ lessons, studentName, available, canDecide }: { lessons: Lesson[]; studentName: string; available: number; canDecide: boolean }) {
  const [editing, setEditing] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const lesson = lessons.find((l) => l.id === editing);
  const absences = lessons.filter((l) => absenceOf(l) !== null).length;
  if (lessons.length === 0) return null;

  return (
    <section aria-labelledby="absences-titre" className="rounded-xl border border-line bg-surface shadow-card">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 px-3.5 py-3 sm:px-5">
        <h3 id="absences-titre" className="text-base font-bold text-ink">Absences et annulations</h3>
        <p className="text-sm text-ink-muted">{absences} absence{absences > 1 ? "s" : ""} · {lessons.length - absences} annulation{lessons.length - absences > 1 ? "s" : ""}</p>
      </div>
      <p role="status" className={notice ? "border-t border-line bg-success-soft px-3.5 py-2 text-sm font-semibold text-success sm:px-5" : "sr-only"}>{notice}</p>
      <ul className="divide-y divide-line border-t border-line">
        {lessons.map((l) => {
          const status = staffLessonStatus(l);
          const charged = l.chargedHours ?? 0;
          const why = origin(l);
          return (
            <li key={l.id} id={`lecon-${l.id}`} className="flex scroll-mt-60 flex-wrap items-center gap-x-4 gap-y-2 px-3.5 py-3 sm:px-5">
              <div className="min-w-0 flex-1 basis-64 text-sm">
                <p className="font-semibold text-ink first-letter:uppercase">{formatDateLong(l.start)} · {formatTimeRange(l.start, l.end)}</p>
                <p className="text-ink-muted">{motifsLabel(l)} · {instructorLabel(l)} · {charged > 0 ? `${formatDuration(charged)} décomptée${charged > 1 ? "s" : ""}` : "Aucune heure décomptée"}</p>
                {why && <p className="text-ink-muted">{why}</p>}
              </div>
              <Badge tone={status.tone} icon={status.icon}>{status.label}</Badge>
              {canDecide && absenceOf(l) !== null && <CompactButton onClick={() => { setNotice(""); setEditing(l.id); }}>Corriger<span className="sr-only"> l&apos;absence du {formatDate(l.start)}</span></CompactButton>}
            </li>
          );
        })}
      </ul>
      {lesson && (
        <AbsenceDialog
          key={`${lesson.id}-${absenceOf(lesson)}`}
          open
          onClose={() => setEditing(null)}
          lesson={lesson}
          studentName={studentName}
          available={available}
          initial={absenceOf(lesson) === "excusee" ? "absent" : "excusee"}
          onDone={(message) => { setEditing(null); setNotice(message); }}
        />
      )}
    </section>
  );
}
