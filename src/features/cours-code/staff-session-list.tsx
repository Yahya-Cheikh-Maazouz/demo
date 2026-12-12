"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { ChevronRight, CircleSlash, ClipboardCheck, ClipboardList, Radio } from "lucide-react";
import { Badge } from "@/components/ui/badge";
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
  compact = false,
  pageSize,
}: {
  sessions: StaffCodeSession[];
  now: string;
  empty: ReactNode;
  compact?: boolean;
  /** When set, keep long histories to a few rows at a time. */
  pageSize?: number;
}) {
  const [page, setPage] = useState(0);
  if (sessions.length === 0) return empty;
  const safePageSize = pageSize ? Math.max(1, pageSize) : sessions.length;
  const pageCount = Math.ceil(sessions.length / safePageSize);
  const currentPage = Math.min(page, pageCount - 1);
  const visibleSessions = sessions.slice(currentPage * safePageSize, (currentPage + 1) * safePageSize);
  return (
    <div className="space-y-2.5">
      <ul className={`grid ${compact ? "gap-2" : "gap-3 2xl:grid-cols-2"}`}>
        {visibleSessions.map((session) => {
          const started = session.start <= now;
          const inProgress = started && session.end > now;
          return (
            <li
              key={session.id}
              className={`relative flex min-w-0 flex-wrap items-center rounded-xl border border-line transition-colors focus-within:ring-4 focus-within:ring-brand/20 hover:bg-subtle ${compact ? "gap-2.5 p-2.5" : "gap-4 rounded-2xl p-4"}`}
            >
              <span className={`flex shrink-0 flex-col items-center rounded-lg bg-brand-soft text-brand ${compact ? "w-11 py-1.5" : "w-14 rounded-xl py-2"}`}>
                <span className="text-[0.6875rem] font-bold uppercase">{formatWeekdayShort(session.start)}</span>
                <span className={`${compact ? "text-lg" : "text-xl"} leading-none font-extrabold tabular-nums`}>{formatDayOfMonth(session.start)}</span>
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
      {pageCount > 1 && (
        <nav aria-label="Pagination des séances passées" className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-2">
          <p className="text-sm text-ink-muted tabular-nums">
            {currentPage * safePageSize + 1}–{Math.min((currentPage + 1) * safePageSize, sessions.length)} sur {sessions.length} séances
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setPage((value) => Math.max(0, value - 1))}
              disabled={currentPage === 0}
              className="h-10 rounded-lg border border-line-strong px-3 text-sm font-semibold text-ink transition-colors hover:bg-subtle focus-visible:outline-2 focus-visible:outline-brand focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Précédent
            </button>
            <span className="text-sm text-ink-muted tabular-nums" aria-live="polite">
              {currentPage + 1} / {pageCount}
            </span>
            <button
              type="button"
              onClick={() => setPage((value) => Math.min(pageCount - 1, value + 1))}
              disabled={currentPage >= pageCount - 1}
              className="h-10 rounded-lg border border-line-strong px-3 text-sm font-semibold text-ink transition-colors hover:bg-subtle focus-visible:outline-2 focus-visible:outline-brand focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Suivant
            </button>
          </div>
        </nav>
      )}
    </div>
  );
}
