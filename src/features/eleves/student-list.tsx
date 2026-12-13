import Link from "next/link";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  BellRing,
  Check,
  CircleAlert,
  CircleCheck,
  CirclePause,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Filter,
  MoreHorizontal,
  Plus,
  CalendarPlus,
  Banknote,
  Settings2,
  ShieldCheck,
  UsersRound,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { ButtonLink, buttonStyles } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { cn } from "@/lib/cn";
import { dayKey, formatCurrency, formatDateShort, formatDayMonthShortYear, formatHours, formatTime, maskNeph } from "@/lib/format";
import { STUDENT_CONTRACT_STATE_LABELS } from "@/lib/contract-rules";
import { studentIssues, studentReminderReason, studentStatusOf } from "@/lib/student-status";
import { reminderReasons, type JournalEntry, type ReminderReason, type ReminderRules } from "@/lib/student-reminders";
import type { Instructor, StudentDirectoryRow } from "@/lib/types";
import { TRAINING_PROFILE_META } from "@/features/parcours/training-meta";
import { STUDENT_FILTERS, TRAINING_FILTERS, filterStudents, studentsHref, type StudentQuery, type StudentSort } from "./student-filters";
import { StudentExportButton } from "./student-export-button";
import { StudentPageCheckbox, StudentRowCheckbox, StudentSelectionCount, StudentSelectionProvider } from "./student-selection";
import { ArchiveButton } from "./archive-button";
import { ReminderModeToggle } from "./reminder-mode-toggle";
import { StudentReminderControl } from "./student-reminder-control";

type Props = {
  rows: StudentDirectoryRow[];
  instructors: Instructor[];
  query: StudentQuery;
  showFinances: boolean;
  reminders?: ReminderRules;
  canManageReminders: boolean;
  canAddStudents: boolean;
  canPlanLessons: boolean;
  canCollectPayments: boolean;
  now: string;
};

const selectStyles = "h-9 w-full min-w-0 rounded-lg border border-line-strong bg-surface px-2.5 text-sm text-ink focus:border-brand focus:outline-none focus:ring-4 focus:ring-brand/15";

function initials(firstName: string, lastName: string) {
  return `${firstName.slice(0, 1)}${lastName.slice(0, 1)}`.toLocaleUpperCase("fr-FR");
}

function StudentIdentity({ row }: { row: StudentDirectoryRow }) {
  const subtitle = row.contract.state !== "signe_verrouille"
    ? STUDENT_CONTRACT_STATE_LABELS[row.contract.state]
    : row.neph
      ? `NEPH ${maskNeph(row.neph)}`
      : "NEPH manquant";
  return (
    <div className="flex min-w-0 items-center gap-2">
      <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-brand-soft text-[11px] font-bold text-brand">
        {initials(row.firstName, row.lastName)}
      </span>
      <div className="min-w-0">
        <Link href={`/gestion/eleves/${row.id}`} className="block truncate text-sm font-semibold text-ink hover:text-brand hover:underline">
          {row.firstName} {row.lastName}
        </Link>
        <p className="truncate text-[11px] text-ink-subtle">Permis {TRAINING_PROFILE_META[row.training].short} · {subtitle}</p>
        <div className="mt-1 hidden xl:block 2xl:hidden"><JourneyProgress row={row} /></div>
      </div>
    </div>
  );
}

function StudentAlerts({ row, now, inactivityDays, lastReminder }: { row: StudentDirectoryRow; now: string; inactivityDays: number; lastReminder: JournalEntry | null }) {
  const items = studentIssues(row, now, inactivityDays);
  if (!items.length) return <>
    <Badge tone="success" icon={Check}>Dossier à jour</Badge>
    {lastReminder && <ReminderSummary entry={lastReminder} />}
  </>;
  return (
    <div className="min-w-0">
      <div className="grid min-w-0 gap-1">
        {items.map((item) => <Badge key={item.key} tone={item.tone} title={item.label} className="min-h-5 w-full justify-center whitespace-normal break-words rounded-lg px-1.5 py-0.5 text-center text-[9px] leading-tight">{item.label}</Badge>)}
      </div>
      {lastReminder && <ReminderSummary entry={lastReminder} />}
    </div>
  );
}

function ReminderSummary({ entry }: { entry: JournalEntry }) {
  return <p className="mt-1 line-clamp-2 text-[9px] leading-snug text-ink-subtle" title={`Dernière relance · ${formatDateShort(entry.date)} · ${entry.channel} · ${entry.result}`}>
    Dernière relance · {formatDateShort(entry.date)} · {entry.channel} · {entry.simulation ? "Simulation locale" : entry.result}
  </p>;
}

function StudentAutomatedActions({ row, reminders, now, canManageStudents, canPlanLessons, canCollectPayments }: { row: StudentDirectoryRow; reminders?: ReminderRules; now: string; canManageStudents: boolean; canPlanLessons: boolean; canCollectPayments: boolean }) {
  const reason = studentReminderReason(row, now, reminders?.inactivityDays ?? 28);
  const automaticRule = Boolean(reason && reminders?.enabled && reminders[reason]?.automatic);
  const label = automaticRule ? "Suivi auto" : reason ? "À préparer" : "Aucune relance";

  return (
    <div className="flex min-w-0 items-center justify-between gap-0.5">
      <div className="min-w-0">
        <p className="flex min-w-0 items-center gap-1 truncate text-[10px] font-medium text-ink-muted" title={automaticRule ? "Règle activée ; moteur d’envoi indisponible." : label}>
          {automaticRule && <ShieldCheck className="size-3 shrink-0 text-brand" aria-hidden />}
          <span className="truncate">{label}</span>
        </p>
        <StudentReminderControl
          studentId={row.id}
          firstName={row.firstName}
          email={row.email}
          phone={row.phone}
          reason={reason}
          automatic={automaticRule}
          canManage={canManageStudents}
          hasHistory={Boolean(row.lastReminder)}
          compact
          defaultChannel={reason ? reminders?.[reason]?.channel ?? "E-mail" : "E-mail"}
        />
      </div>
      <StudentRowMenu row={row} canManageStudents={canManageStudents} canPlanLessons={canPlanLessons} canCollectPayments={canCollectPayments} />
    </div>
  );
}

function JourneyProgress({ row }: { row: StudentDirectoryRow }) {
  const stage = row.readyForExam || row.pipeline === "examen_planifie" ? 4 : row.pipeline === "conduite" ? 3 : row.pipeline === "code" ? 2 : 1;
  const label = row.readyForExam && row.pipeline !== "examen_planifie"
    ? "Prêt · examen à planifier"
    : row.pipeline === "inscrit" ? "Inscription en cours" : `${row.pipelineLabel} en cours`;
  return (
    <div className="min-w-0 space-y-1">
      <div className="flex gap-1" aria-label={`Étape ${stage} sur 4`}>
        {Array.from({ length: 4 }, (_, index) => <span key={index} className={cn("h-1.5 flex-1 rounded-full", index < stage ? index === stage - 1 ? "bg-brand/55" : "bg-brand" : "bg-line")} />)}
      </div>
      <p className="truncate text-[11px] font-medium text-ink-muted">{label}</p>
    </div>
  );
}

function HoursProgress({ row }: { row: StudentDirectoryRow }) {
  const purchased = Math.max(0, row.balance.paidHours);
  const completed = Math.max(0, row.completedHours);
  const percent = purchased > 0 ? Math.min(100, Math.round((completed / purchased) * 100)) : 0;
  return (
    <div className="min-w-0 space-y-1">
      <p className="whitespace-nowrap text-xs font-semibold tabular-nums text-ink">{formatHours(completed)} <span className="font-normal text-ink-subtle">/ {formatHours(purchased)}</span></p>
      <div className="h-1 overflow-hidden rounded-full bg-subtle" aria-label={`${percent} % du forfait consommé`}><div className={cn("h-full rounded-full", row.lowCredit ? "bg-warning" : "bg-brand")} style={{ width: `${percent}%` }} /></div>
    </div>
  );
}

function daysSince(iso: string | null, now: string) {
  if (!iso) return null;
  return Math.max(0, Math.floor((Date.parse(`${dayKey(now)}T00:00:00Z`) - Date.parse(`${dayKey(iso)}T00:00:00Z`)) / 86_400_000));
}

function lastLessonLabel(row: StudentDirectoryRow, now: string) {
  const days = daysSince(row.lastLessonAt, now);
  if (days === null) return "Aucune leçon";
  if (days === 0) return "Aujourd’hui";
  if (days === 1) return "Il y a 1 jour";
  return `Il y a ${days} jours`;
}

function StudentRowMenu({ row, canManageStudents, canPlanLessons, canCollectPayments }: { row: StudentDirectoryRow; canManageStudents: boolean; canPlanLessons: boolean; canCollectPayments: boolean }) {
  return (
    <details className="group relative">
      <summary
        className={cn(buttonStyles({ variant: "ghost", size: "sm" }), "size-8 cursor-pointer list-none p-0 [&::-webkit-details-marker]:hidden")}
        aria-label={`Actions pour ${row.firstName} ${row.lastName}`}
        title="Actions"
      >
        <MoreHorizontal className="size-4" aria-hidden />
      </summary>
      <div className="absolute right-0 top-full z-30 mt-1 flex min-w-48 flex-col rounded-xl border border-line bg-surface p-1.5 shadow-raised">
        <Link href={`/gestion/eleves/${row.id}`} className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-ink hover:bg-subtle">
          <UsersRound className="size-3.5 text-ink-subtle" aria-hidden /> Ouvrir le dossier
        </Link>
        {!row.archived && canPlanLessons && <>
          <Link href={`/gestion/planning?vue=semaine&nouveau=1&eleve=${encodeURIComponent(row.id)}`} className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-ink hover:bg-subtle">
            <CalendarPlus className="size-3.5 text-ink-subtle" aria-hidden /> Planifier une leçon
          </Link>
        </>}
        {!row.archived && canCollectPayments && <>
          <Link href={`/gestion/caisse?eleve=${encodeURIComponent(row.id)}`} className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-ink hover:bg-subtle">
            <Banknote className="size-3.5 text-ink-subtle" aria-hidden /> Enregistrer un paiement
          </Link>
        </>}
        {canManageStudents && <div className="mt-1 border-t border-line pt-1">
          <ArchiveButton studentId={row.id} archived={row.archived} name={`${row.firstName} ${row.lastName}`} />
        </div>}
      </div>
    </details>
  );
}

function StudentRowDesktop({ row, showFinances, reminders, now, canManageStudents, canPlanLessons, canCollectPayments }: { row: StudentDirectoryRow; showFinances: boolean; reminders?: ReminderRules; now: string; canManageStudents: boolean; canPlanLessons: boolean; canCollectPayments: boolean }) {
  const nextInstructor = row.nextInstructor ?? row.referent;
  const inactivityDays = reminders?.inactivityDays ?? 28;
  const status = studentStatusOf(row, now, inactivityDays);
  return (
    <tr className="group border-t border-line/80 align-middle hover:bg-subtle/45">
      <td className="w-[3%] overflow-hidden px-1.5 py-2 text-center"><StudentRowCheckbox id={row.id} name={`${row.firstName} ${row.lastName}`} /></td>
      <td className="w-[23%] overflow-hidden px-2 py-2 2xl:w-[17%]"><StudentIdentity row={row} /></td>
      <td className="hidden w-[11%] overflow-hidden px-2 py-2 2xl:table-cell"><JourneyProgress row={row} /></td>
      <td className="w-[9%] overflow-hidden px-2 py-2 2xl:w-[8%]"><HoursProgress row={row} /></td>
      <td className="w-[10%] overflow-hidden px-2 py-2 text-xs 2xl:w-[10%]">
        {row.nextLesson ? <><p className="font-semibold text-ink">{formatDayMonthShortYear(row.nextLesson)}</p><p className="text-ink-muted">{formatTime(row.nextLesson)}</p></> : <><p className="font-medium text-ink-muted">Aucune</p><p className="text-[11px] text-ink-subtle">{lastLessonLabel(row, now)}</p></>}
      </td>
      <td className="w-[12%] overflow-hidden px-2 py-2 2xl:w-[11%]">
        {nextInstructor ? <span className="inline-flex items-center gap-1.5 text-xs text-ink-muted"><span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-subtle text-[9px] font-semibold">{initials(nextInstructor.firstName, nextInstructor.lastName)}</span><span className="truncate">{nextInstructor.firstName} {nextInstructor.lastName}</span></span> : <span className="text-xs text-ink-subtle">Non affecté</span>}
      </td>
      <td className="w-[8%] overflow-hidden px-2 py-2 text-xs 2xl:w-[7%]">
        {showFinances && row.amountDue !== null ? <><p className={cn("whitespace-nowrap font-semibold tabular-nums", row.overdue ? "text-danger" : row.amountDue > 0 ? "text-warning" : "text-ink")}>{formatCurrency(row.amountDue, { round: true })}</p><p className="truncate text-[11px] text-ink-subtle">{row.financer || "Personnel"}</p></> : <><p className="truncate font-medium">{row.financer || "Personnel"}</p><p className="text-[11px] text-ink-subtle">Financeur</p></>}
      </td>
      <td className="w-[7%] overflow-hidden px-1 py-2 text-center 2xl:w-[7%]"><Badge tone={status.tone} className="max-w-full whitespace-normal break-words rounded-full px-1.5 py-0.5 text-center text-[9px]">{status.label}</Badge></td>
      <td className="w-[16%] overflow-hidden px-1.5 py-2 2xl:w-[15%]"><StudentAlerts row={row} now={now} inactivityDays={inactivityDays} lastReminder={row.lastReminder} /></td>
      <td className="w-[12%] overflow-hidden px-1 py-2 2xl:w-[11%]">
        <StudentAutomatedActions row={row} reminders={reminders} now={now} canManageStudents={canManageStudents} canPlanLessons={canPlanLessons} canCollectPayments={canCollectPayments} />
      </td>
    </tr>
  );
}

function StudentCardMobile({ row, showFinances, reminders, now, canManageStudents, canPlanLessons, canCollectPayments }: { row: StudentDirectoryRow; showFinances: boolean; reminders?: ReminderRules; now: string; canManageStudents: boolean; canPlanLessons: boolean; canCollectPayments: boolean }) {
  const nextInstructor = row.nextInstructor ?? row.referent;
  const inactivityDays = reminders?.inactivityDays ?? 28;
  const status = studentStatusOf(row, now, inactivityDays);
  const reason = studentReminderReason(row, now, inactivityDays);
  const automaticRule = Boolean(reason && reminders?.enabled && reminders[reason]?.automatic);
  return (
    <li className="rounded-xl border border-line bg-surface p-3 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-2"><StudentRowCheckbox id={row.id} name={`${row.firstName} ${row.lastName}`} /><StudentIdentity row={row} /></div>
        <div className="flex shrink-0 items-center gap-1"><Badge tone={status.tone} className="rounded-full">{status.label}</Badge><StudentRowMenu row={row} canManageStudents={canManageStudents} canPlanLessons={canPlanLessons} canCollectPayments={canCollectPayments} /></div>
      </div>
      <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-2 rounded-lg bg-subtle/60 p-2.5 text-xs">
        <div><p className="mb-1 text-ink-subtle">Parcours</p><JourneyProgress row={row} /></div>
        <div><p className="mb-1 text-ink-subtle">Heures</p><HoursProgress row={row} /></div>
        <div><p className="mb-1 text-ink-subtle">Prochaine leçon</p><p className="font-medium">{row.nextLesson ? `${formatDateShort(row.nextLesson)} · ${formatTime(row.nextLesson)}` : `Aucune · ${lastLessonLabel(row, now)}`}</p></div>
        <div><p className="mb-1 text-ink-subtle">Moniteur</p><p className="font-medium">{nextInstructor ? `${nextInstructor.firstName} ${nextInstructor.lastName}` : "Non affecté"}</p></div>
        <div><p className="mb-1 text-ink-subtle">{showFinances ? "Solde dû" : "Financeur"}</p><p className="font-semibold">{showFinances && row.amountDue !== null ? formatCurrency(row.amountDue, { round: true }) : row.financer || "Personnel"}</p></div>
      </div>
      <div className="mt-2 space-y-2">
        <StudentAlerts row={row} now={now} inactivityDays={inactivityDays} lastReminder={row.lastReminder} />
        <div className="flex items-center justify-between gap-2 border-t border-line pt-2">
          <span className="text-[11px] font-medium text-ink-muted">{automaticRule ? "Suivi auto" : "Mode manuel"}</span>
          <StudentReminderControl studentId={row.id} firstName={row.firstName} email={row.email} phone={row.phone} reason={reason} automatic={automaticRule} canManage={canManageStudents} hasHistory={Boolean(row.lastReminder)} defaultChannel={reason ? reminders?.[reason]?.channel ?? "E-mail" : "E-mail"} />
        </div>
      </div>
    </li>
  );
}

function FiltersMenu({ query, instructors, financers }: { query: StudentQuery; instructors: Instructor[]; financers: string[] }) {
  return (
    <details className="group relative">
      <summary className={cn(buttonStyles({ variant: "secondary", size: "sm" }), "cursor-pointer list-none [&::-webkit-details-marker]:hidden")}><Filter className="size-3.5" aria-hidden />Filtres</summary>
      <div className="absolute right-0 z-30 mt-2 w-[min(22rem,calc(100vw-2rem))] rounded-xl border border-line bg-surface p-3 shadow-raised">
        <div className="space-y-3">
          <fieldset>
            <legend className="mb-1.5 text-xs font-semibold text-ink">Formation</legend>
            <div className="flex flex-wrap gap-1.5">{TRAINING_FILTERS.map(({ key, label, title }) => <Link key={key} href={studentsHref({ ...query, training: key, page: 1 })} title={title} aria-current={query.training === key || undefined} className={cn("inline-flex h-7 items-center rounded-full border px-2.5 text-xs font-medium", query.training === key ? "border-brand bg-brand-soft text-brand" : "border-line text-ink-muted hover:bg-subtle")}>{label}</Link>)}</div>
          </fieldset>
          <form action="/gestion/eleves" className="space-y-2">
            {query.filter !== "tous" && <input type="hidden" name="filtre" value={query.filter} />}
            {query.training !== "toutes" && <input type="hidden" name="formation" value={query.training} />}
            {query.sort !== "nom" && <input type="hidden" name="tri" value={query.sort} />}
            {query.direction !== "asc" && <input type="hidden" name="sens" value={query.direction} />}
            {query.q && <input type="hidden" name="q" value={query.q} />}
            <label className="block space-y-1 text-xs font-semibold text-ink">Moniteur
              <select name="moniteur" aria-label="Filtrer par moniteur" className={selectStyles} defaultValue={query.instructor}>
                <option value="">Tous les moniteurs</option><option value="non_affecte">Non affecté</option>
                {instructors.map((instructor) => <option key={instructor.id} value={instructor.id}>{instructor.firstName} {instructor.lastName}</option>)}
              </select>
            </label>
            <label className="block space-y-1 text-xs font-semibold text-ink">Financeur
              <select name="financeur" aria-label="Filtrer par financeur" className={selectStyles} defaultValue={query.financer}>
                <option value="">Tous les financeurs</option>{financers.map((financer) => <option key={financer} value={financer}>{financer}</option>)}
              </select>
            </label>
            <div className="flex items-center justify-between gap-2 pt-1">
              <button type="submit" className={buttonStyles({ variant: "primary", size: "sm" })}>Appliquer</button>
              {(query.instructor || query.financer || query.training !== "toutes") && <Link href={studentsHref({ ...query, instructor: "", financer: "", training: "toutes", page: 1 })} className="text-xs font-semibold text-brand hover:underline">Effacer les filtres</Link>}
            </div>
          </form>
        </div>
      </div>
    </details>
  );
}

function SortHeader({ label, sort, query }: { label: string; sort: StudentSort; query: StudentQuery }) {
  const active = query.sort === sort;
  const nextDirection = active && query.direction === "asc" ? "desc" : "asc";
  const Icon = !active ? ArrowUpDown : query.direction === "asc" ? ArrowUp : ArrowDown;
  return <Link href={studentsHref({ ...query, sort, direction: nextDirection, page: 1 })} className="inline-flex items-center gap-1 hover:text-ink">{label}<Icon className="size-3" aria-hidden /></Link>;
}

function sortRows(rows: StudentDirectoryRow[], query: StudentQuery) {
  const direction = query.direction === "asc" ? 1 : -1;
  return [...rows].sort((a, b) => {
    if (query.sort === "heures") return direction * (a.completedHours - b.completedHours);
    if (query.sort === "solde") return direction * ((a.amountDue ?? -1) - (b.amountDue ?? -1));
    return direction * `${a.lastName} ${a.firstName}`.localeCompare(`${b.lastName} ${b.firstName}`, "fr");
  });
}

function paginationItems(current: number, last: number): Array<number | "ellipsis-start" | "ellipsis-end"> {
  if (last <= 5) return Array.from({ length: last }, (_, index) => index + 1);
  const pages = [...new Set([1, current - 1, current, current + 1, last])]
    .filter((page) => page >= 1 && page <= last)
    .sort((a, b) => a - b);
  const items: Array<number | "ellipsis-start" | "ellipsis-end"> = [];
  pages.forEach((page, index) => {
    if (index > 0 && page - pages[index - 1] > 1) {
      items.push(index === 1 ? "ellipsis-start" : "ellipsis-end");
    }
    items.push(page);
  });
  return items;
}

export function StudentList({ rows, instructors, query, showFinances, reminders, canManageReminders, canAddStudents, canPlanLessons, canCollectPayments, now }: Props) {
  const visible = sortRows(filterStudents(rows, query), query);
  const activeRows = rows.filter((row) => !row.archived);
  const configuredRules = reminders ? reminderReasons.filter((reason) => reminders[reason].automatic).length : 0;
  const reminderMode = !reminders
    ? { label: "État indisponible", tone: "neutral" as const, icon: CircleAlert }
    : reminders.enabled && configuredRules > 0
      ? { label: "Automatique actif", tone: "success" as const, icon: CircleCheck }
      : reminders.enabled
        ? { label: "À configurer", tone: "warning" as const, icon: CircleAlert }
        : { label: "Mode manuel", tone: "neutral" as const, icon: CirclePause };
  const reminderSummary = !reminders
    ? "L’accès aux règles dépend de vos autorisations."
    : reminders.enabled && configuredRules > 0
      ? `${configuredRules} règle${configuredRules > 1 ? "s" : ""} activée${configuredRules > 1 ? "s" : ""} · envoi réel non connecté`
      : reminders.enabled
        ? "Aucune règle automatique activée · choisissez les motifs à suivre."
        : configuredRules > 0
          ? `${configuredRules} règle${configuredRules > 1 ? "s" : ""} conservée${configuredRules > 1 ? "s" : ""} · automatisation en pause`
          : "Relances gérées manuellement · aucune règle automatique activée.";
  const financers = [...new Set(rows.map((row) => row.financer).filter(Boolean))].sort((a, b) => a.localeCompare(b, "fr"));
  const perPage = 20;
  const lastPage = Math.max(1, Math.ceil(visible.length / perPage));
  const page = Math.min(query.page ?? 1, lastPage);
  const pageRows = visible.slice((page - 1) * perPage, page * perPage);
  const resetHref = studentsHref({ ...query, filter: "tous", training: "toutes", instructor: "", financer: "", page: 1, q: "" });

  return (
    <StudentSelectionProvider pageIds={pageRows.map((row) => row.id)}>
      <div className="min-w-0 space-y-2.5">
        <header className="flex min-w-0 flex-wrap items-center justify-between gap-2.5">
          <div className="flex min-w-0 items-baseline gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-ink">Élèves</h1>
            <span className="text-sm text-ink-muted">{activeRows.length} élèves actifs</span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 xl:justify-end">
            <FiltersMenu query={query} instructors={instructors} financers={financers} />
            <StudentExportButton rows={visible} />
            {canAddStudents && <ButtonLink href="/gestion/eleves/nouveau" variant="primary" size="sm" icon={<Plus className="size-4" aria-hidden />}>Ajouter un élève</ButtonLink>}
          </div>
        </header>

        <Card className={cn(
          "grid min-w-0 grid-cols-[2.25rem_minmax(0,1fr)] items-center gap-x-3 gap-y-2 rounded-xl border px-3 py-2.5 shadow-sm sm:grid-cols-[2.25rem_minmax(0,1fr)_auto]",
          reminders?.enabled && configuredRules > 0 ? "border-success/25 bg-success-soft" : "border-line bg-surface",
        )}>
          <span className={cn("relative flex size-9 shrink-0 items-center justify-center rounded-xl", reminders?.enabled && configuredRules > 0 ? "bg-brand text-on-brand shadow-sm" : "bg-subtle text-ink-muted")}>
            <BellRing className="size-[18px]" aria-hidden />
            {reminders?.enabled && configuredRules > 0 && <span aria-hidden className="absolute -right-1 -top-1 size-2.5 rounded-full border-2 border-surface bg-success" />}
          </span>
          <div className="min-w-0">
            <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
              <h2 className="text-sm font-bold text-ink">Suivi des relances</h2>
              <Badge tone={reminderMode.tone} icon={reminderMode.icon} className="rounded-full px-2 py-0.5 text-[10px]">{reminderMode.label}</Badge>
              <span className="text-[10px] font-semibold text-ink-subtle">{reminders ? `${configuredRules} règle${configuredRules > 1 ? "s" : ""} configurée${configuredRules > 1 ? "s" : ""}` : "Règles masquées selon les autorisations"}</span>
            </div>
            <p className="mt-0.5 text-[11px] leading-snug text-ink-muted">{reminderSummary}</p>
          </div>
          {canManageReminders && <div className="col-span-2 flex flex-wrap items-center justify-between gap-2 border-t border-line/80 pt-2 sm:col-span-1 sm:items-start sm:justify-end sm:border-t-0 sm:pt-0">
            <ReminderModeToggle enabled={Boolean(reminders?.enabled)} />
            <Link href="/gestion/reglages?section=reservations" className={buttonStyles({ variant: "secondary", size: "sm", className: "h-9 rounded-lg px-2.5 text-xs" })}>
              <Settings2 className="size-3.5" aria-hidden /> Configurer
            </Link>
          </div>}
        </Card>

        <nav aria-label="Filtrer les élèves par statut" className="flex max-w-full gap-1.5 overflow-x-auto pb-0.5">
          {STUDENT_FILTERS.map(({ key, label }) => {
            const target = { ...query, filter: key, page: 1 };
            const active = query.filter === key;
            const count = filterStudents(rows, { ...target, training: "toutes", instructor: "", financer: "", q: "" }).length;
            return <Link key={key} href={studentsHref(target)} aria-current={active || undefined} className={cn("inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition-colors", active ? "border-ink bg-ink text-white" : "border-line bg-surface text-ink-muted hover:bg-subtle")}>
              {label}<span className={cn("tabular-nums", active ? "text-white/75" : "text-ink-subtle")}>{count}</span>
            </Link>;
          })}
          <span title="Les prospects ne sont pas encore gérés dans les données de cette application" className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-dashed border-line px-3 text-xs font-medium text-ink-subtle">Prospect <span>0</span></span>
        </nav>

        <Card className="overflow-hidden rounded-xl">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-subtle/35 px-3 py-2">
            <div className="flex items-center gap-2 text-xs text-ink-muted">
              <span className="flex size-6 items-center justify-center rounded-md bg-brand-soft text-brand"><UsersRound className="size-3.5" aria-hidden /></span>
              <span className="font-semibold text-ink">{visible.length ? `${visible.length} élèves` : "Aucun élève"}</span>
              <StudentSelectionCount />
            </div>
            <span className="text-[11px] text-ink-subtle">Recherche par nom, téléphone ou NEPH depuis le champ en haut de page</span>
          </div>

          {visible.length === 0 ? (
            <div className="p-4"><EmptyState icon={CircleAlert} title="Aucun élève trouvé" description="Modifiez les filtres ou réinitialisez la sélection." action={<ButtonLink href={resetHref} variant="secondary">Réinitialiser les filtres</ButtonLink>} /></div>
          ) : (
            <>
              <div className="hidden min-w-0 overflow-x-hidden xl:block">
                <table className="w-full table-fixed border-collapse text-left">
                  <caption className="sr-only">Liste des élèves avec parcours, heures, prochaine leçon, moniteur, solde, statut et actions de suivi</caption>
                  <thead className="sticky top-0 z-10 bg-subtle text-[10px] uppercase tracking-wide text-ink-subtle shadow-[0_1px_0_0_var(--color-line)]">
                    <tr>
                      <th className="w-[3%] px-1.5 py-2 text-center"><StudentPageCheckbox /></th>
                      <th className="w-[23%] overflow-hidden px-2 py-2 font-semibold 2xl:w-[17%]"><SortHeader label="Élève" sort="nom" query={query} /></th>
                      <th className="hidden w-[11%] overflow-hidden px-2 py-2 font-semibold 2xl:table-cell">Parcours</th>
                      <th className="w-[9%] overflow-hidden px-2 py-2 font-semibold 2xl:w-[8%]"><SortHeader label="Heures" sort="heures" query={query} /></th>
                      <th className="w-[10%] overflow-hidden px-2 py-2 font-semibold">Prochaine leçon</th>
                      <th className="w-[12%] overflow-hidden px-2 py-2 font-semibold 2xl:w-[11%]">Moniteur</th>
                      <th className="w-[8%] overflow-hidden px-2 py-2 font-semibold 2xl:w-[7%]">{showFinances ? <SortHeader label="Solde" sort="solde" query={query} /> : "Financeur"}</th>
                      <th className="w-[7%] overflow-hidden px-1 py-2 text-center font-semibold">Statut</th>
                      <th className="w-[16%] overflow-hidden px-1.5 py-2 font-semibold 2xl:w-[15%]">Relances & blocages</th>
                      <th className="w-[12%] overflow-hidden px-1 py-2 font-semibold 2xl:w-[11%]">Action / relances auto</th>
                    </tr>
                  </thead>
                <tbody>{pageRows.map((row) => <StudentRowDesktop key={row.id} row={row} showFinances={showFinances} reminders={reminders} now={now} canManageStudents={canAddStudents} canPlanLessons={canPlanLessons} canCollectPayments={canCollectPayments} />)}</tbody>
                </table>
              </div>
              <ul className="space-y-2 p-2 xl:hidden">
                {pageRows.map((row) => <StudentCardMobile key={row.id} row={row} showFinances={showFinances} reminders={reminders} now={now} canManageStudents={canAddStudents} canPlanLessons={canPlanLessons} canCollectPayments={canCollectPayments} />)}
              </ul>
            </>
          )}
          {visible.length > 0 && <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-surface px-3 py-2 text-xs text-ink-muted">
            <p className="tabular-nums">{(page - 1) * perPage + 1}–{Math.min(page * perPage, visible.length)} sur {visible.length} élèves <span className="text-ink-subtle">· {perPage} par page</span></p>
            {lastPage > 1 && <nav aria-label="Pages des élèves" className="flex items-center gap-1">
              <Link
                aria-label="Page précédente"
                aria-disabled={page === 1}
                tabIndex={page === 1 ? -1 : undefined}
                href={studentsHref({ ...query, page: Math.max(1, page - 1) })}
                className={cn("inline-flex size-8 items-center justify-center rounded-lg border border-line text-ink-muted hover:bg-subtle focus-visible:outline-2 focus-visible:outline-brand", page === 1 && "pointer-events-none opacity-40")}
              ><ChevronLeft className="size-4" aria-hidden /></Link>
              {paginationItems(page, lastPage).map((item) => item === "ellipsis-start" || item === "ellipsis-end"
                ? <span key={item} aria-hidden className="px-1 text-ink-subtle">…</span>
                : <Link
                  key={item}
                  aria-label={`Page ${item}`}
                  aria-current={page === item ? "page" : undefined}
                  href={studentsHref({ ...query, page: item })}
                  className={cn("inline-flex size-8 items-center justify-center rounded-lg border text-xs font-semibold tabular-nums focus-visible:outline-2 focus-visible:outline-brand", page === item ? "border-brand bg-brand text-on-brand" : "border-line text-ink-muted hover:bg-subtle")}
                >{item}</Link>)}
              <Link
                aria-label="Page suivante"
                aria-disabled={page === lastPage}
                tabIndex={page === lastPage ? -1 : undefined}
                href={studentsHref({ ...query, page: Math.min(lastPage, page + 1) })}
                className={cn("inline-flex size-8 items-center justify-center rounded-lg border border-line text-ink-muted hover:bg-subtle focus-visible:outline-2 focus-visible:outline-brand", page === lastPage && "pointer-events-none opacity-40")}
              ><ChevronRight className="size-4" aria-hidden /></Link>
            </nav>}
          </div>}
        </Card>

        <p className="flex items-start gap-1.5 px-1 text-[10px] text-ink-subtle"><Clock3 className="mt-0.5 size-3 shrink-0" aria-hidden />Les relances préparées manuellement sont consignées dans l’historique de la fiche élève. L’envoi réel nécessite un connecteur de messagerie.</p>
      </div>
    </StudentSelectionProvider>
  );
}
