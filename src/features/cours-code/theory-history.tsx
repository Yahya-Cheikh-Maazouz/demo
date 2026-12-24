import Link from "next/link";
import {
  CalendarClock,
  CircleCheck,
  CircleDashed,
  CircleSlash,
  ClipboardCheck,
  ClipboardList,
  GraduationCap,
  type LucideIcon,
} from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { LoadingLabel, Skeleton } from "@/components/ui/skeleton";
import type { Tone } from "@/components/ui/tone";
import { getStaffUser, getStudentTheoryHistory } from "@/lib/api/gestion";
import { formatDateShort } from "@/lib/format";
import { can } from "@/lib/permissions";
import type { TheoryHistoryEntry } from "@/lib/types";
import { formatSessionStart } from "./session-meta";

/**
 * Where a student stands on one official theme:
 * - "suivi": present at a session on this theme
 * - "inscrit": registered to an upcoming session on it (not followed yet)
 * - "manque": absent, no other session followed nor planned
 * - "non_emarge": the session is over but its attendance sheet was not filled in
 * - "non_aborde": never registered to a session on it
 */
type ThemeStatus = "suivi" | "inscrit" | "manque" | "non_emarge" | "non_aborde";

const THEME_META: Record<ThemeStatus, { label: string; tone: Tone; icon: LucideIcon }> = {
  suivi: { label: "Suivi", tone: "success", icon: CircleCheck },
  inscrit: { label: "Inscrit", tone: "info", icon: CalendarClock },
  manque: { label: "Manqué", tone: "danger", icon: CircleSlash },
  non_emarge: { label: "Non émargé", tone: "warning", icon: ClipboardList },
  non_aborde: { label: "Non abordé", tone: "neutral", icon: CircleDashed },
};

/** "1 thème suivi", "3 thèmes suivis" (0 takes the singular in French). */
const amount = (n: number, singular: string, plural: string) => `${n} ${n > 1 ? plural : singular}`;

/** Entries are newest first: the first match is the latest session on the theme. */
function themeStatus(theme: string, entries: TheoryHistoryEntry[], now: string): { status: ThemeStatus; entry?: TheoryHistoryEntry } {
  const onTheme = entries.filter((e) => e.theme === theme);
  const followed = onTheme.find((e) => e.attendance === "present");
  if (followed) return { status: "suivi", entry: followed };
  const planned = onTheme.find((e) => e.attendance === null && e.start > now);
  if (planned) return { status: "inscrit", entry: planned };
  const unsigned = onTheme.find((e) => e.attendance === null && e.start <= now);
  if (unsigned) return { status: "non_emarge", entry: unsigned };
  const missed = onTheme.find((e) => e.attendance === "absent");
  if (missed) return { status: "manque", entry: missed };
  return { status: "non_aborde" };
}

function EntryBadge({ entry, now }: { entry: TheoryHistoryEntry; now: string }) {
  switch (entry.attendance) {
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
      return entry.start > now ? (
        <Badge tone="info" icon={CalendarClock}>
          À venir
        </Badge>
      ) : (
        <Badge tone="warning" icon={ClipboardList}>
          Non émargé
        </Badge>
      );
  }
}

/**
 * « Formation théorique » of the student file (staff): the official themes followed in the
 * classroom, missed or not covered yet, then every session the student registered to, so the gérant
 * can check every theme was covered before the code exam. Render inside <Suspense> with
 * <TheoryHistoryCardSkeleton />; the page has already checked eleves.voir.
 */
export async function TheoryHistoryCard({ studentId, compact = false }: { studentId: string; compact?: boolean }) {
  const [history, user] = await Promise.all([getStudentTheoryHistory(studentId), getStaffUser()]);
  if (!history) return null;
  const { now, entries, themes } = history;
  const rows = themes.map((theme) => ({ theme, ...themeStatus(theme, entries, now) }));
  const count = (status: ThemeStatus) => rows.filter((r) => r.status === status).length;
  const followed = count("suivi");
  const ratio = themes.length > 0 ? followed / themes.length : 0;

  return (
    <Card className={compact ? "overflow-hidden rounded-2xl" : undefined}>
      <CardHeader compact={compact}
        title="Formation théorique"
        description={`Cours de code en salle · ${followed}/${themes.length} thèmes officiels suivis`}
        icon={<GraduationCap className="size-5" aria-hidden />}
        action={
          can(user, "planning.voir") ? (
            <Link href="/gestion/cours-code" className="inline-flex min-h-(--button-height) items-center text-sm font-semibold text-brand hover:underline">
              Voir les séances
            </Link>
          ) : undefined
        }
      />
      <CardBody compact={compact} className={compact ? "space-y-2.5" : "space-y-5"}>
        <div>
          <div aria-hidden className="h-2 overflow-hidden rounded-full bg-subtle">
            <div className="h-full rounded-full bg-success" style={{ width: `${Math.round(ratio * 100)}%` }} />
          </div>
          <p className="mt-2 text-sm text-ink-muted">
            <span className="font-semibold text-ink">{amount(followed, "thème suivi", "thèmes suivis")}</span> ·{" "}
            {amount(count("inscrit"), "prévu", "prévus")} · {amount(count("manque"), "manqué", "manqués")} ·{" "}
            {amount(count("non_aborde"), "non abordé", "non abordés")}
            {count("non_emarge") > 0 && <> · {amount(count("non_emarge"), "non émargé", "non émargés")}</>}
          </p>
        </div>

        {themes.length > 0 && followed === themes.length && (
          <Alert tone="success" title="Tous les thèmes officiels ont été suivis en salle." />
        )}

        <div>
          <h3 className="text-sm font-bold text-ink">Thèmes officiels</h3>
          <ul className="mt-2 divide-y divide-line rounded-2xl border border-line">
            {rows.map(({ theme, status, entry }) => {
              const meta = THEME_META[status];
              return (
            <li key={theme} className={`flex flex-wrap items-center justify-between gap-x-3 gap-y-1 ${compact ? "px-2.5 py-1.5" : "px-4 py-2.5"}`}>
                  <span className="min-w-0 text-sm font-medium text-ink">{theme}</span>
                  <span className="flex items-center gap-2">
                    {entry && <span className="text-xs text-ink-subtle tabular-nums">{formatDateShort(entry.start)}</span>}
                    <Badge tone={meta.tone} icon={meta.icon}>
                      {meta.label}
                    </Badge>
                  </span>
                </li>
              );
            })}
          </ul>
        </div>

        <div>
          <h3 className="text-sm font-bold text-ink">Séances suivies et inscriptions</h3>
          {entries.length === 0 ? (
            <p className="mt-2 text-sm text-ink-muted">Aucune inscription à un cours de code pour le moment.</p>
          ) : (
            <ul className="mt-2 space-y-2">
              {entries.map((entry) => (
                <li key={entry.sessionId} className={`flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-xl bg-subtle ${compact ? "px-2.5 py-1.5" : "px-4 py-2.5"}`}>
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold text-ink">{entry.theme}</span>
                    <span className="block text-xs text-ink-muted">
                      {formatSessionStart(entry.start)} · {entry.instructor.firstName} {entry.instructor.lastName}
                    </span>
                  </span>
                  <EntryBadge entry={entry} now={now} />
                </li>
              ))}
            </ul>
          )}
        </div>
      </CardBody>
    </Card>
  );
}

export function TheoryHistoryCardSkeleton() {
  return (
    <Card>
      <LoadingLabel>Chargement de la formation théorique…</LoadingLabel>
      <div className="flex items-start gap-3 px-5 pt-5">
        <Skeleton className="size-9 rounded-xl" />
        <div className="flex-1 space-y-2">
          <Skeleton className="h-5 w-48" />
          <Skeleton className="h-4 w-72 max-w-full" />
        </div>
      </div>
      <div className="space-y-4 px-5 py-5">
        <Skeleton className="h-2 w-full rounded-full" />
        <Skeleton className="h-4 w-80 max-w-full" />
        <Skeleton className="h-[30rem] rounded-2xl" />
        <Skeleton className="h-40 rounded-2xl" />
      </div>
    </Card>
  );
}
