import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight, CircleAlert, Plus } from "lucide-react";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { compact } from "@/features/relances/compact";
import { Tag } from "@/features/relances/ui";
import { cn } from "@/lib/cn";
import { dayKey, formatCurrency, formatDateShort, formatDayMonthShort, formatHours, formatRelativeDay, formatTime, initials, maskNeph } from "@/lib/format";
import { canBeReminded, isActiveStudent, studentBadges, studentIssues } from "@/lib/student-status";
import type { Instructor, StudentDirectoryRow } from "@/lib/types";
import { ExportLink, FiltersPopover, NephCell, RememberList, ReminderMode } from "./list-controls";
import { RowActions, type RowRights } from "./row-actions";
import { countStudents, selectStudents, STUDENT_FILTERS, studentsHref, trainingLabelOf, type StudentQuery, type StudentSort } from "./student-filters";
import { SelectionBar } from "./selection-bar";
import { StudentPageCheckbox, StudentRowCheckbox, StudentSelectionProvider } from "./student-selection";

const PER_PAGE = 10;

type Props = {
  rows: StudentDirectoryRow[];
  instructors: Instructor[];
  financers: string[];
  query: StudentQuery;
  showFinances: boolean;
  /** Automatique (true) or Manuel. */
  auto: boolean;
  canManageMode: boolean;
  rights: RowRights;
  /** Limit of the school's plan, when it is close. */
  notice: ReactNode;
  now: string;
};

type RowProps = Pick<Props, "auto" | "rights" | "showFinances" | "now"> & { row: StudentDirectoryRow; listKey: string };

/** « Il y a 2 jours »: the latest lesson given. */
function activityLabel(row: StudentDirectoryRow, now: string) {
  if (!row.lastLessonAt) return "Aucune activité";
  const days = Math.round((Date.parse(dayKey(now)) - Date.parse(dayKey(row.lastLessonAt))) / 86_400_000);
  return days <= 1 ? formatRelativeDay(row.lastLessonAt, now) : `Il y a ${days} jours`;
}

/** Stage under way (1 to 4) and its wording. */
function pathOf(row: StudentDirectoryRow): { step: number; label: string } {
  if (row.pipeline === "examen_planifie") return { step: 4, label: "Examen planifié" };
  if (row.readyForExam) return { step: 4, label: "Examen à planifier" };
  if (row.pipeline === "conduite") return { step: 4, label: "Conduite en cours" };
  if (row.pipeline === "code") return { step: 3, label: "Code en cours" };
  const incomplete = row.prospect || !row.neph || row.documents.validated < row.documents.total;
  return incomplete ? { step: 1, label: "Dossier incomplet" } : { step: 2, label: "Dossier complet" };
}

/** Second line of a cell. From 93rem (the office screen) every element of the table holds on one line. */
const SMALL = "text-xs min-[93rem]:text-[11px]";
const nameOf = (row: StudentDirectoryRow) => `${row.firstName} ${row.lastName}`;
const fileHref = (row: StudentDirectoryRow) => (row.prospect ? `/gestion/eleves/nouveau?prospect=${encodeURIComponent(row.id)}` : `/gestion/eleves/${row.id}`);

function Initials({ children, small }: { children: string; small?: boolean }) {
  return <span aria-hidden className={cn("flex shrink-0 items-center justify-center rounded-full font-bold text-brand-strong", small ? "size-[22px] bg-brand-soft lg:max-[112rem]:hidden text-[9px] ring-1 ring-brand/10" : "size-[29px] bg-[linear-gradient(135deg,#d9efec,#b9dfd9)] text-[11px] shadow-[inset_0_0_0_1px_rgb(17_33_30/0.06)]")}>{children}</span>;
}

/** Beside the NEPH, on one line: cut short, « accompagnée » and « supervisée » would read the same. */
const SHORT_TRAININGS: Partial<Record<string, string>> = { "Permis B automatique": "B automatique", "Conduite accompagnée": "Accompagnée", "Conduite supervisée": "Supervisée" };

function Identity({ row, rights, listKey }: Pick<RowProps, "row" | "rights" | "listKey">) {
  const training = trainingLabelOf(row);
  return (
    <div className="flex min-w-0 items-center gap-2">
      <Initials>{initials(row.firstName, row.lastName)}</Initials>
      <div className="min-w-0">
        <Link href={fileHref(row)} className="block text-[13px] leading-[1.35] font-bold text-ink transition-colors group-hover/row:text-brand">{nameOf(row)}</Link>
        <div className={cn(SMALL, "flex flex-wrap items-center gap-x-1.5 min-[93rem]:flex-nowrap leading-[1.4] font-medium text-ink-muted")}>
          {row.neph
            ? <NephCell key={listKey} studentId={row.id} name={nameOf(row)} masked={maskNeph(row.neph)} canReveal={rights.manage} />
            : !row.prospect && <span>NEPH {rights.manage ? <Link href={`${fileHref(row)}?onglet=dossier#neph`} className="text-warning underline-offset-2 hover:underline">à renseigner</Link> : "à renseigner"}</span>}
          <span title={training} className="font-semibold min-[93rem]:truncate"><span className="min-[93rem]:hidden">{training}</span><span className="max-[93rem]:hidden">{SHORT_TRAININGS[training] ?? training}</span>{row.prospect ? " ·\u00a0Prospect" : ""}</span>
        </div>
      </div>
    </div>
  );
}

function Path({ row }: { row: StudentDirectoryRow }) {
  const { step, label } = pathOf(row);
  return (
    <div className="max-w-[136px]">
      <div aria-hidden className="grid grid-cols-4 gap-[3px]">
        {[1, 2, 3, 4].map((n) => <span key={n} className={cn("h-1 rounded-full", n < step ? "bg-[#0b5a4e]" : n === step ? "bg-[#6dbbab]" : "bg-[#dde4e2]")} />)}
      </div>
      <p className={cn(SMALL, "mt-0.5 leading-[1.35] font-medium text-ink-muted")}>{label}</p>
    </div>
  );
}

function Hours({ row }: { row: StudentDirectoryRow }) {
  if (row.packageHours === null) return <p className={cn(SMALL, "font-medium text-ink-muted")}>{row.prospect ? "À renseigner" : "À déterminer"}</p>;
  const share = Math.min(100, (row.completedHours / row.packageHours) * 100);
  return (
    <div className="max-w-[60px]">
      <p className="text-[13px] font-semibold whitespace-nowrap text-ink-muted tabular-nums">{formatHours(row.completedHours).replace(/\sh$/, "")} / {formatHours(row.packageHours)}</p>
      <div aria-hidden className="mt-1 h-1 rounded-full bg-[#dde4e2]"><div className="h-full rounded-full bg-[#0b5a4e]" style={{ width: `${share}%` }} /></div>
    </div>
  );
}

function NextLesson({ row, now }: { row: StudentDirectoryRow; now: string }) {
  return (
    <>
      {row.nextLesson
        ? (
          <p className="flex flex-wrap gap-x-1.5 text-[13px] font-bold whitespace-nowrap text-ink tabular-nums">
            <span>{formatDayMonthShort(row.nextLesson)}</span>
            <span className="font-medium text-ink-muted">{formatTime(row.nextLesson)}</span>
          </p>
        )
        : <p className="text-[13px] font-bold text-[#8a4b1a]">Aucune</p>}
      <p className={cn(SMALL, "font-semibold text-ink-muted")}>{activityLabel(row, now)}</p>
    </>
  );
}

function Referent({ row }: { row: StudentDirectoryRow }) {
  return (
    <p className="flex items-center gap-1.5 text-[13px] leading-[1.3] text-ink-muted min-[93rem]:text-xs">
      <Initials small>{row.referent ? initials(row.referent.firstName, row.referent.lastName) : "?"}</Initials>
      {row.referent ? `${row.referent.firstName} ${row.referent.lastName}` : "Non affecté"}
    </p>
  );
}

function Money({ row, showFinances }: { row: StudentDirectoryRow; showFinances: boolean }) {
  return (
    <>
      {showFinances && <p className={cn("text-[13px] font-bold tabular-nums", row.overdue ? "text-danger" : "text-ink")}>{formatCurrency(row.amountDue ?? 0, { round: true })}</p>}
      <p className={cn(SMALL, "font-semibold text-ink-muted")}>{row.financer}</p>
    </>
  );
}

/** Cut only where it is too long; the whole text shows on hover. */
const ONE_LINE = "min-[93rem]:truncate min-[93rem]:text-[11px]";

function Status({ row, now }: { row: StudentDirectoryRow; now: string }) {
  return <div className="flex flex-col items-start gap-1">{studentBadges(row, now).map((b, i) => <Tag key={b.label} tone={b.tone} strong={i === 0} className={ONE_LINE}>{b.label}</Tag>)}</div>;
}

function Issues({ row }: { row: StudentDirectoryRow }) {
  const { last } = row.followUp;
  const issues = studentIssues(row);
  return (
    <div className="flex flex-col items-start gap-1">
      {issues.length === 0 && !last && <span className="text-[13px] text-ink-subtle"><span aria-hidden>—</span><span className="sr-only">Aucune relance ni blocage</span></span>}
      {issues.map((b) => <Tag key={b.label} tone={b.tone} className={ONE_LINE}><span title={b.label}>{b.label}</span></Tag>)}
      {last && (
        <p title={`Dernière relance · ${formatDateShort(last.date)} · ${last.channel} · ${last.result}`} className={cn(ONE_LINE, "max-w-full text-xs leading-[1.35] font-medium text-ink-muted")}>
          Relance du <span className="whitespace-nowrap">{formatDayMonthShort(last.date)}</span> · {last.channel} · {last.result}
        </p>
      )}
    </div>
  );
}

function Actions({ row, auto, rights, now }: Pick<RowProps, "row" | "auto" | "rights" | "now">) {
  const { last, paused } = row.followUp;
  return (
    <RowActions
      auto={auto}
      rights={rights}
      student={{
        id: row.id,
        name: nameOf(row),
        detail: row.fileReference ? `${trainingLabelOf(row)} · Dossier n° ${row.fileReference}` : `${trainingLabelOf(row)} · Prospect`,
        state: row.prospect ? "prospect" : row.archived ? "archive" : row.inactive ? "inactif" : "actif",
        remindable: canBeReminded(row),
        paused,
        lastReminder: last ? formatRelativeDay(last.date, now) : null,
        actionCount: row.actionCount,
        quote: row.prospect ? row.contract.reference : null,
      }}
    />
  );
}

const CELL = "px-1 py-1.5 align-middle first:pl-3 last:pr-3 not-last:min-[93rem]:whitespace-nowrap";

function DesktopRow({ row, auto, rights, showFinances, now, listKey }: RowProps) {
  return (
    <tr className="group/row border-t border-line first:border-t-0 transition-colors duration-150 odd:bg-surface even:bg-[#f2f4f4] hover:bg-brand-soft/60 has-checked:bg-brand-soft! has-checked:shadow-[inset_3px_0_0_var(--color-brand)]">
      <td className={CELL}>
        <div className="flex items-center gap-2">
          <StudentRowCheckbox id={row.id} name={nameOf(row)} />
          <Identity row={row} rights={rights} listKey={listKey} />
        </div>
      </td>
      <td className={CELL}><Path row={row} /></td>
      <td className={CELL}><Hours row={row} /></td>
      <td className={CELL}><NextLesson row={row} now={now} /></td>
      <td className={CELL}><Referent row={row} /></td>
      <td className={CELL}><Money row={row} showFinances={showFinances} /></td>
      <td className={CELL}><Status row={row} now={now} /></td>
      <td className={CELL}><Issues row={row} /></td>
      <td className={CELL}><Actions row={row} auto={auto} rights={rights} now={now} /></td>
    </tr>
  );
}

function PhoneCard({ row, auto, rights, showFinances, now, listKey }: RowProps) {
  return (
    <li className="space-y-2.5 border-t border-line p-3 first:border-t-0 even:bg-[#f2f4f4]">
      <div className="flex items-start justify-between gap-2">
        <Identity row={row} rights={rights} listKey={listKey} />
        <StudentRowCheckbox id={row.id} name={nameOf(row)} />
      </div>
      <div className="grid grid-cols-2 gap-x-3 gap-y-2.5 sm:grid-cols-3">
        <Path row={row} />
        <Hours row={row} />
        <div><NextLesson row={row} now={now} /></div>
        <div><Money row={row} showFinances={showFinances} /></div>
        <Status row={row} now={now} />
        <Issues row={row} />
      </div>
      <Referent row={row} />
      <Actions row={row} auto={auto} rights={rights} now={now} />
    </li>
  );
}

function SortHeader({ label, sort, query }: { label: string; sort: StudentSort; query: StudentQuery }) {
  const active = query.sort === sort;
  const direction = active && query.direction === "asc" ? "desc" : "asc";
  const Icon = !active ? ArrowUpDown : query.direction === "asc" ? ArrowUp : ArrowDown;
  return <Link href={studentsHref({ ...query, sort, direction, page: 1 })} scroll={false} className="inline-flex items-center gap-1 hover:text-brand">{label}<Icon className="size-3" aria-hidden /></Link>;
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

const PAGE_LINK = "az-btn-icon tabular-nums";

export function StudentList({ rows, instructors, financers, query, showFinances, auto, canManageMode, rights, notice, now }: Props) {
  const visible = selectStudents(rows, query, rights.manage);
  const active = rows.filter(isActiveStudent).length;
  const lastPage = Math.max(1, Math.ceil(visible.length / PER_PAGE));
  const page = Math.min(query.page ?? 1, lastPage);
  const pageRows = visible.slice((page - 1) * PER_PAGE, page * PER_PAGE);
  const listKey = studentsHref({ ...query, page });
  const ariaSort = (sort: StudentSort) => (query.sort !== sort ? undefined : query.direction === "asc" ? "ascending" : "descending");

  return (
    <StudentSelectionProvider pageIds={pageRows.map((row) => row.id)}>
      <RememberList href={listKey} />
      <div className="min-w-0">
        <header>
          <div data-bar-title="" className="flex flex-wrap items-baseline gap-x-2.5">
            <h1 className="text-[26px] leading-8 font-bold tracking-tight text-ink">Élèves</h1>
            <span className="text-xs text-ink-muted">{active} élève{active > 1 ? "s" : ""} actif{active > 1 ? "s" : ""}</span>
            {notice}
          </div>
          <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
            <ReminderMode enabled={auto} canManage={canManageMode} />
            <div className="flex flex-wrap items-center gap-2">
              <FiltersPopover query={query} instructors={instructors} financers={financers} />
              <ExportLink query={query} total={visible.length} />
              {/* Everybody sees the button; the enrolment page and the server refuse without the right. */}
              <Link href="/gestion/eleves/nouveau" className={compact("green")}><Plus className="size-4" aria-hidden />Ajouter un élève</Link>
            </div>
          </div>
        </header>

        <nav aria-label="Filtrer les élèves par statut" className="mt-2 flex max-w-full gap-3 overflow-x-auto pl-1.5 xl:max-[93rem]:gap-1.5">
          {STUDENT_FILTERS.map(({ key, label }) => {
            const current = query.filter === key;
            return (
              <Link
                key={key}
                href={studentsHref({ ...query, filter: key, page: 1 })}
                scroll={false}
                aria-current={current || undefined}
                className={cn("-ml-1.5 inline-flex min-h-(--button-height) shrink-0 items-center gap-1 border-b-[3px] px-1.5 text-[13px] whitespace-nowrap transition-colors max-lg:min-h-11 xl:max-[93rem]:text-xs", current ? "border-[#f5ab1b] text-sm font-bold text-ink" : "border-transparent text-ink-muted hover:text-ink")}
              >
                <span>{label} · <span className={cn("tabular-nums", !current && "text-xs font-bold")}>{countStudents(rows, key)}</span></span>
              </Link>
            );
          })}
        </nav>

        <section aria-label="Liste des élèves" className="mt-2 overflow-clip rounded-2xl border border-line bg-surface shadow-card has-data-selection-bar:[--selection-bar:52px]">
          <SelectionBar names={Object.fromEntries(rows.map((row) => [row.id, nameOf(row)]))} canManage={rights.manage} canSeeDebts={rights.debts} />
          {visible.length === 0 ? (
            <div className="p-4">
              <EmptyState icon={CircleAlert} title="Aucun élève trouvé" description="Modifiez la recherche ou les filtres." action={<ButtonLink href="/gestion/eleves" variant="secondary">Tout réinitialiser</ButtonLink>} />
            </div>
          ) : (
            <>
              {/* From 1280 px the table fits: no scroll of its own, so its header can stay under the top bar. */}
              <div className="relative overflow-x-auto max-lg:not-print:hidden xl:overflow-visible">
                <table className="w-full min-w-[900px] print:min-w-[1240px] table-fixed border-collapse text-left">
                  <caption className="sr-only">Élèves : parcours, heures, prochaine leçon, moniteur, solde, statut et relances</caption>
                  <thead className="z-10 bg-surface text-[11px] leading-[1.25] text-ink uppercase shadow-[inset_0_-1px_0_var(--color-line)] xl:sticky xl:top-[calc(var(--staff-bar-height)+var(--selection-bar,0px))]">
                    <tr className="h-10 [&>th]:font-bold">
                      <th scope="col" aria-sort={ariaSort("nom")} className={cn(CELL, "w-[18.3%] min-[93rem]:w-[21.4%]")}><span className="flex items-center gap-2"><StudentPageCheckbox /><SortHeader label="Élève" sort="nom" query={query} /></span></th>
                      <th scope="col" className={cn(CELL, "w-[7.9%] min-[93rem]:w-[9.5%]")}>Parcours</th>
                      <th scope="col" aria-sort={ariaSort("heures")} className={cn(CELL, "w-[7.7%] min-[93rem]:w-[6.9%]")}><SortHeader label="Heures" sort="heures" query={query} /></th>
                      <th scope="col" className={cn(CELL, "w-[8.4%] min-[93rem]:w-[10.3%]")}>Prochaine leçon</th>
                      <th scope="col" className={cn(CELL, "w-[7.8%] min-[93rem]:w-[8.6%]")}>Moniteur</th>
                      <th scope="col" aria-sort={showFinances ? ariaSort("solde") : undefined} className={cn(CELL, "w-[7%] min-[93rem]:w-[6%]")}>{showFinances ? <SortHeader label="Solde" sort="solde" query={query} /> : "Financement"}</th>
                      <th scope="col" className={cn(CELL, "w-[11.3%] min-[93rem]:w-[10.5%]")}>Statut</th>
                      <th scope="col" className={cn(CELL, "w-[12.4%] min-[93rem]:w-[13%]")}>Relances & blocages</th>
                      <th scope="col" className={cn(CELL, "w-[11.5rem] min-[93rem]:w-[9.5rem]")}>{auto ? "Action automatisée" : "Relance manuelle"}</th>
                    </tr>
                  </thead>
                  <tbody>{pageRows.map((row) => <DesktopRow key={row.id} row={row} auto={auto} rights={rights} showFinances={showFinances} now={now} listKey={listKey} />)}</tbody>
                </table>
              </div>
              <ul className="lg:hidden print:hidden">{pageRows.map((row) => <PhoneCard key={row.id} row={row} auto={auto} rights={rights} showFinances={showFinances} now={now} listKey={listKey} />)}</ul>
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-[#fafbfb] px-3.5 py-1.5 text-[13px] text-ink-muted">
                <p className="tabular-nums">{(page - 1) * PER_PAGE + 1}–{Math.min(page * PER_PAGE, visible.length)} sur {visible.length} élève{visible.length > 1 ? "s" : ""}</p>
                <nav aria-label="Pages des élèves" className="flex items-center gap-1">
                  <Link aria-label="Page précédente" aria-disabled={page === 1} tabIndex={page === 1 ? -1 : undefined} href={studentsHref({ ...query, page: Math.max(1, page - 1) })} className={cn(PAGE_LINK, "hover:bg-subtle", page === 1 && "pointer-events-none opacity-40")}><ChevronLeft className="size-4" aria-hidden /></Link>
                  {paginationItems(page, lastPage).map((item) => typeof item === "string"
                    ? <span key={item} aria-hidden className="px-1">…</span>
                    : <Link key={item} aria-label={`Page ${item}`} aria-current={page === item ? "page" : undefined} href={studentsHref({ ...query, page: item })} className={cn(PAGE_LINK, page === item ? "bg-brand text-on-brand" : "hover:bg-subtle")}>{item}</Link>)}
                  <Link aria-label="Page suivante" aria-disabled={page === lastPage} tabIndex={page === lastPage ? -1 : undefined} href={studentsHref({ ...query, page: Math.min(lastPage, page + 1) })} className={cn(PAGE_LINK, "hover:bg-subtle", page === lastPage && "pointer-events-none opacity-40")}><ChevronRight className="size-4" aria-hidden /></Link>
                </nav>
              </div>
            </>
          )}
        </section>
      </div>
    </StudentSelectionProvider>
  );
}
