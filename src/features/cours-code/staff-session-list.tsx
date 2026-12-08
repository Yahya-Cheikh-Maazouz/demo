import Link from "next/link";
import { ChevronRight, CircleSlash, ClipboardCheck, ClipboardList, Radio, type LucideIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { formatDayOfMonth, formatMonthShort, formatTimeRange, formatWeekdayShort } from "@/lib/format";
import type { CodeSessionAttendance, StaffCodeSession } from "@/lib/types";
import { attendanceCounts, formatSessionDuration, remainingPlaces } from "./session-meta";

/** Badge of one registered student on an attendance sheet; `started`: the sheet is open. */
export function AttendanceBadge({ attendance, started }: { attendance: CodeSessionAttendance | null; started: boolean }) {
  switch (attendance) {
    case "present":
      return (
        <Badge tone="success" icon={ClipboardCheck}>
          Présent
        </Badge>
      );
    case "absent":
      return (
        <Badge tone="danger" icon={CircleSlash}>
          Absent
        </Badge>
      );
    case null:
      return started ? (
        <Badge tone="warning" icon={ClipboardList}>
          À renseigner
        </Badge>
      ) : (
        <Badge tone="neutral">Inscrit</Badge>
      );
  }
}

/** « Émargement à compléter · 3/9 » or « Émargé · 8 présents sur 9 », for a session that has started. */
export function SheetStatus({ session }: { session: StaffCodeSession }) {
  const counts = attendanceCounts(session.attendees);
  if (counts.total === 0) return <Badge tone="neutral">Aucun élève sur la feuille</Badge>;
  if (counts.pending > 0) {
    return (
      <Badge tone="warning" icon={ClipboardList}>
        Émargement à compléter · {counts.total - counts.pending}/{counts.total}
      </Badge>
    );
  }
  return (
    <Badge tone="success" icon={ClipboardCheck}>
      Émargé · {counts.present} {counts.present > 1 ? "présents" : "présent"} sur {counts.total}
    </Badge>
  );
}

function Filling({ session }: { session: StaffCodeSession }) {
  const full = remainingPlaces(session) === 0;
  const ratio = session.capacity > 0 ? Math.min(1, session.registeredCount / session.capacity) : 0;
  return (
    <span className="flex items-center gap-2">
      <span aria-hidden className="h-1.5 w-16 overflow-hidden rounded-full bg-subtle">
        <span className={`block h-full rounded-full ${full ? "bg-warning" : "bg-brand"}`} style={{ width: `${Math.round(ratio * 100)}%` }} />
      </span>
      <span className="text-sm text-ink tabular-nums">
        <span className="font-bold">{session.registeredCount}</span>/{session.capacity} inscrits
      </span>
      {full && (
        <Badge tone="warning" icon={CircleSlash}>
          Complet
        </Badge>
      )}
    </span>
  );
}

/**
 * Upcoming or past code sessions of the staff page: date, theme, time, instructor, room and office,
 * registrations and, once started, the attendance sheet's progress. Each row opens the session's
 * attendance sheet (/gestion/cours-code/[id]). `now`: the API's.
 */
export function StaffSessionList({
  sessions,
  now,
  empty,
}: {
  sessions: StaffCodeSession[];
  now: string;
  empty: { icon: LucideIcon; title: string; description: string };
}) {
  if (sessions.length === 0) return <EmptyState icon={empty.icon} title={empty.title} description={empty.description} />;
  return (
    <ul className="grid gap-3 2xl:grid-cols-2">
      {sessions.map((session) => {
        const started = session.start <= now;
        const inProgress = started && session.end > now;
        return (
          <li
            key={session.id}
            className="relative flex min-w-0 flex-wrap items-center gap-4 rounded-2xl border border-line p-4 transition-colors focus-within:ring-4 focus-within:ring-brand/20 hover:bg-subtle"
          >
            <span className="flex w-14 shrink-0 flex-col items-center rounded-xl bg-brand-soft py-2 text-brand">
              <span className="text-[0.6875rem] font-bold uppercase">{formatWeekdayShort(session.start)}</span>
              <span className="text-xl leading-none font-extrabold tabular-nums">{formatDayOfMonth(session.start)}</span>
              <span className="text-[0.6875rem] font-semibold">{formatMonthShort(session.start)}</span>
            </span>
            <div className="grid min-w-0 flex-1 gap-2 max-sm:contents xl:max-2xl:grid-cols-[minmax(0,1fr)_auto] xl:max-2xl:items-center">
              <div className="min-w-0 flex-1">
                <p className="font-bold text-ink">
                  <Link
                    href={`/gestion/cours-code/${session.id}`}
                    className="after:absolute after:inset-0 after:rounded-2xl focus-visible:outline-none"
                  >
                    {session.theme}
                  </Link>
                </p>
                <p className="text-sm text-ink-muted">
                  {formatTimeRange(session.start, session.end)} · {formatSessionDuration(session.durationHours)} · {session.instructor.firstName}{" "}
                  {session.instructor.lastName}
                </p>
                <p className="text-sm text-ink-subtle">
                  {session.room} · {session.office}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 max-sm:order-last max-sm:basis-full max-sm:*:whitespace-normal xl:max-2xl:justify-end">
                {inProgress && (
                  <Badge tone="info" icon={Radio}>
                    En cours
                  </Badge>
                )}
                <Filling session={session} />
                {started && <SheetStatus session={session} />}
              </div>
            </div>
            <ChevronRight className="size-5 shrink-0 text-ink-subtle" aria-hidden />
          </li>
        );
      })}
    </ul>
  );
}
