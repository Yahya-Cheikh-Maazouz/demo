import Link from "next/link";
import {
  ArrowRight,
  BellRing,
  BookOpenCheck,
  Check,
  CircleAlert,
  Clock3,
  Mail,
  MessageSquareText,
  ShieldCheck,
  UserRound,
  UsersRound,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { ButtonLink, buttonStyles } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { TrainingBadge } from "@/features/parcours/training-badge";
import { cn } from "@/lib/cn";
import { formatCurrency, formatDateShort, formatDayMonthShortYear, formatHours, formatTime, maskNeph } from "@/lib/format";
import { reminderLabels, type ReminderReason, type ReminderRules } from "@/lib/student-reminders";
import type { Instructor, StudentDirectoryRow } from "@/lib/types";
import { STUDENT_FILTERS, TRAINING_FILTERS, administrativeReasons, filterStudents, studentsHref, type StudentQuery } from "./student-filters";
import { StudentExportButton } from "./student-export-button";

type Props = {
  rows: StudentDirectoryRow[];
  instructors: Instructor[];
  query: StudentQuery;
  showFinances: boolean;
  reminders?: ReminderRules;
  canManageReminders: boolean;
};

const selectStyles = "h-11 w-full min-w-0 rounded-xl border border-line-strong bg-surface px-3 text-sm text-ink focus:border-brand focus:outline-none focus:ring-4 focus:ring-brand/15 staff:lg:h-10";

const reasonFor = (row: StudentDirectoryRow): ReminderReason | null => {
  if (row.archived) return null;
  if (row.overdue) return "impaye";
  if (row.lowCredit) return "heures";
  if (row.documents.missing || row.documents.refused || row.documents.toReview || !row.neph) return "pieces";
  if (row.contract.state !== "signe_verrouille") return "contrat";
  return null;
};

function alertItems(row: StudentDirectoryRow) {
  return [
    ...(row.overdue ? [{ label: "Paiement en retard", tone: "danger" as const }] : []),
    ...(row.lowCredit ? [{ label: "Forfait bientôt épuisé", tone: "warning" as const }] : []),
    ...(row.documents.missing ? [{ label: `${row.documents.missing} pièce${row.documents.missing > 1 ? "s" : ""} manquante${row.documents.missing > 1 ? "s" : ""}`, tone: "warning" as const }] : []),
    ...(row.documents.refused ? [{ label: "Pièce à remplacer", tone: "danger" as const }] : []),
    ...(row.documents.toReview ? [{ label: "Pièce à contrôler", tone: "info" as const }] : []),
    ...(!row.neph ? [{ label: row.nephStatus === "a_demander" ? "NEPH à demander" : "NEPH en attente", tone: "info" as const }] : []),
    ...(row.contract.state !== "signe_verrouille" ? [{ label: administrativeReasons(row).find((item) => item === "À signer" || item.includes("contrat")) ?? "Contrat à finaliser", tone: "info" as const }] : []),
    ...(row.blocked ? [{ label: "Réservation bloquée", tone: "danger" as const }] : []),
  ];
}

function reminderHref(row: StudentDirectoryRow, reason: ReminderReason, channel: "E-mail" | "SMS") {
  const subject = `Point sur votre formation`;
  const details = reminderLabels[reason].toLocaleLowerCase("fr-FR");
  const body = `Bonjour ${row.firstName},\n\nNous faisons le point sur votre formation : ${details}.\nPouvez-vous revenir vers l’auto-école afin que nous organisions la suite ?\n\nBonne journée,\nVotre auto-école`;
  if (channel === "SMS" && row.phone) return `sms:${encodeURIComponent(row.phone)}?body=${encodeURIComponent(body)}`;
  if (row.email) return `mailto:${row.email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  if (row.phone) return `sms:${encodeURIComponent(row.phone)}?body=${encodeURIComponent(body)}`;
  return null;
}

function initials(row: StudentDirectoryRow) {
  return `${row.firstName.slice(0, 1)}${row.lastName.slice(0, 1)}`.toLocaleUpperCase("fr-FR");
}

function StudentIdentity({ row }: { row: StudentDirectoryRow }) {
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-brand-soft text-[11px] font-bold text-brand">
        {initials(row)}
      </span>
      <div className="min-w-0">
        <Link href={`/gestion/eleves/${row.id}`} className="font-semibold text-ink hover:text-brand hover:underline">
          {row.firstName} {row.lastName}
        </Link>
        <p className="truncate text-xs text-ink-subtle">
          {row.neph ? `NEPH ${maskNeph(row.neph)}` : row.isMinor ? "Mineur · NEPH à renseigner" : "NEPH à renseigner"}
          {row.isNew ? " · Nouveau" : ""}
        </p>
      </div>
    </div>
  );
}

function StudentAlerts({ row, compact = false }: { row: StudentDirectoryRow; compact?: boolean }) {
  const items = alertItems(row);
  if (!items.length) return <Badge tone="success" icon={Check}>Dossier à jour</Badge>;
  const displayed = compact ? items.slice(0, 2) : items.slice(0, 3);
  return (
    <div className="flex flex-wrap gap-1">
      {displayed.map((item) => <Badge key={item.label} tone={item.tone} className="px-2 py-0.5 text-[11px]">{item.label}</Badge>)}
      {items.length > displayed.length && <Badge className="px-2 py-0.5 text-[11px]">+{items.length - displayed.length}</Badge>}
    </div>
  );
}

function StudentActions({ row, reminders }: { row: StudentDirectoryRow; reminders?: ReminderRules }) {
  const reason = reasonFor(row);
  if (!reason) {
    return (
      <Link href={`/gestion/eleves/${row.id}`} className="inline-flex items-center gap-1 text-xs font-semibold text-brand hover:underline">
        Voir le dossier <ArrowRight className="size-3.5" aria-hidden />
      </Link>
    );
  }
  const configuredChannel = reminders?.[reason]?.channel ?? "E-mail";
  const channel = configuredChannel === "SMS" && row.phone ? "SMS" : row.email ? "E-mail" : row.phone ? "SMS" : configuredChannel;
  const href = reminderHref(row, reason, channel);
  return (
    <div className="flex flex-wrap items-center gap-2">
      {reminders?.[reason]?.automatic ? (
        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-success" title="Règle enregistrée. L’envoi automatique n’est pas connecté dans cette version.">
          <ShieldCheck className="size-3.5" aria-hidden /> Règle · {channel} · {reminders[reason].days} j
        </span>
      ) : <span className="text-[11px] text-ink-subtle">Relance manuelle</span>}
      {href ? (
        <a href={href} className={buttonStyles({ size: "sm" })}>
          {channel === "SMS" ? <MessageSquareText className="size-3.5" aria-hidden /> : <Mail className="size-3.5" aria-hidden />}
          Préparer
        </a>
      ) : <span className="text-xs text-ink-subtle">Aucun contact</span>}
    </div>
  );
}

function HoursProgress({ row }: { row: StudentDirectoryRow }) {
  const purchased = Math.max(0, row.balance.paidHours);
  const completed = Math.max(0, row.completedHours);
  const percent = purchased > 0 ? Math.min(100, Math.round((completed / purchased) * 100)) : 0;
  return (
    <div className="min-w-28 space-y-1">
      <div className="flex items-baseline justify-between gap-2 text-xs tabular-nums">
        <span className="font-semibold text-ink">{formatHours(completed)} <span className="font-normal text-ink-subtle">/ {formatHours(purchased)}</span></span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-subtle" aria-label={`${percent} % du forfait consommé`}>
        <div className={cn("h-full rounded-full", row.lowCredit ? "bg-warning" : "bg-brand")} style={{ width: `${percent}%` }} />
      </div>
      <p className="text-[11px] text-ink-subtle">{formatHours(row.balance.afterReservationsHours)} disponibles</p>
    </div>
  );
}

function StudentRowDesktop({ row, showFinances, reminders }: { row: StudentDirectoryRow; showFinances: boolean; reminders?: ReminderRules }) {
  const nextInstructor = row.nextInstructor ?? row.referent;
  return (
    <tr className="group border-t border-line/80 align-middle hover:bg-subtle/50">
      <td className="min-w-48 px-3 py-2.5"><StudentIdentity row={row} /></td>
      <td className="min-w-36 px-3 py-2.5"><TrainingBadge profile={row.training} phase={row.phase} className="px-2 py-0.5 text-[11px]" /></td>
      <td className="px-3 py-2.5"><HoursProgress row={row} /></td>
      <td className="min-w-36 px-3 py-2.5 text-xs">
        {row.nextLesson ? <><p className="font-semibold text-ink">{formatDayMonthShortYear(row.nextLesson)}</p><p className="mt-0.5 text-ink-muted">{formatTime(row.nextLesson)}</p></> : <span className="text-ink-subtle">Aucune prévue</span>}
      </td>
      <td className="min-w-32 px-3 py-2.5 text-xs">
        <span className="inline-flex items-center gap-1.5 text-ink-muted"><UserRound className="size-3.5 shrink-0" aria-hidden />{nextInstructor ? `${nextInstructor.firstName} ${nextInstructor.lastName}` : "Non affecté"}</span>
      </td>
      <td className="min-w-28 px-3 py-2.5 text-xs">
        {showFinances && row.amountDue !== null ? <><p className={cn("font-semibold tabular-nums", row.overdue ? "text-danger" : row.amountDue > 0 ? "text-warning" : "text-ink")}>{formatCurrency(row.amountDue)}</p><p className="text-ink-subtle">{row.overdue ? "En retard" : "Reste dû"}</p></> : <><p className="font-medium">{row.financer || "Personnel"}</p><p className="text-ink-subtle">Financeur</p></>}
      </td>
      <td className="min-w-32 px-3 py-2.5">
        <Badge tone={row.archived ? "neutral" : row.readyForExam ? "success" : row.pipeline === "examen_planifie" ? "info" : "neutral"}>
          {row.archived ? "Archivé" : row.readyForExam ? "Prêt à l’examen" : row.pipelineLabel}
        </Badge>
      </td>
      <td className="min-w-52 max-w-72 px-3 py-2.5"><StudentAlerts row={row} /></td>
      <td className="min-w-44 px-3 py-2.5"><StudentActions row={row} reminders={reminders} /></td>
    </tr>
  );
}

function StudentCardMobile({ row, showFinances, reminders }: { row: StudentDirectoryRow; showFinances: boolean; reminders?: ReminderRules }) {
  const nextInstructor = row.nextInstructor ?? row.referent;
  return (
    <li className="rounded-2xl border border-line bg-surface p-3 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <StudentIdentity row={row} />
        <Badge tone={row.readyForExam ? "success" : "neutral"}>{row.readyForExam ? "Prêt examen" : row.pipelineLabel}</Badge>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-3 rounded-xl bg-subtle/60 p-3 text-xs">
        <div><p className="mb-1 text-ink-subtle">Formation</p><TrainingBadge profile={row.training} phase={row.phase} className="px-2 py-0.5 text-[11px]" /></div>
        <div><p className="mb-1 text-ink-subtle">Heures</p><HoursProgress row={row} /></div>
        <div><p className="mb-1 text-ink-subtle">Prochaine leçon</p><p className="font-medium">{row.nextLesson ? `${formatDateShort(row.nextLesson)} · ${formatTime(row.nextLesson)}` : "Aucune prévue"}</p></div>
        <div><p className="mb-1 text-ink-subtle">Moniteur</p><p className="font-medium">{nextInstructor ? `${nextInstructor.firstName} ${nextInstructor.lastName}` : "Non affecté"}</p></div>
        <div><p className="mb-1 text-ink-subtle">{showFinances ? "Reste dû" : "Financeur"}</p><p className="font-semibold">{showFinances && row.amountDue !== null ? formatCurrency(row.amountDue) : row.financer || "Personnel"}</p></div>
      </div>
      <div className="mt-3 space-y-2"><StudentAlerts row={row} compact /><StudentActions row={row} reminders={reminders} /></div>
    </li>
  );
}

export function StudentList({ rows, instructors, query, showFinances, reminders, canManageReminders }: Props) {
  const visible = filterStudents(rows, query);
  const activeRows = rows.filter((row) => !row.archived);
  const awaitingAction = activeRows.filter((row) => reasonFor(row));
  const configuredRules = reminders ? Object.values(reminders).filter((rule) => rule.automatic).length : 0;
  const financers = [...new Set(rows.map((row) => row.financer).filter(Boolean))].sort((a, b) => a.localeCompare(b, "fr"));
  const perPage = 20;
  const lastPage = Math.max(1, Math.ceil(visible.length / perPage));
  const page = Math.min(query.page ?? 1, lastPage);
  const pageRows = visible.slice((page - 1) * perPage, page * perPage);
  const resetHref = studentsHref({ ...query, filter: "tous", training: "toutes", instructor: "", financer: "", page: 1, q: "" });

  return (
    <div className="min-w-0 space-y-3">
      <Card className="overflow-hidden rounded-2xl border-brand/15 bg-gradient-to-r from-brand-soft/75 via-surface to-surface shadow-sm">
        <div className="flex flex-col gap-3 p-3 sm:flex-row sm:items-center sm:justify-between sm:px-4">
          <div className="flex min-w-0 items-start gap-3">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-brand text-on-brand shadow-sm"><BellRing className="size-4" aria-hidden /></span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-semibold text-ink">Relances automatiques</h2>
                <Badge tone="info">Mode démonstration</Badge>
              </div>
              <p className="mt-0.5 text-xs text-ink-muted">Les règles se gèrent dans les paramètres. Aucun e-mail ni SMS n’est envoyé automatiquement.</p>
            </div>
          </div>
          <div className="flex shrink-0 items-center justify-between gap-3 sm:justify-end">
            <div className="text-right text-xs">
              <p className="font-semibold text-ink">{canManageReminders ? `${configuredRules} règle${configuredRules > 1 ? "s" : ""} activée${configuredRules > 1 ? "s" : ""}` : "Règles gérées par la gérante"}</p>
              <p className="text-ink-subtle">{awaitingAction.length} dossier{awaitingAction.length > 1 ? "s" : ""} à suivre</p>
            </div>
            {canManageReminders && <ButtonLink href="/gestion/reglages?section=reservations" variant="secondary" size="sm">Gérer les règles</ButtonLink>}
          </div>
        </div>
      </Card>

      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <nav aria-label="Filtrer par statut" className="flex max-w-full gap-1.5 overflow-x-auto pb-1">
          {STUDENT_FILTERS.map(({ key, label }) => {
            const target = { ...query, filter: key, page: 1 };
            const active = query.filter === key;
            return (
              <Link key={key} href={studentsHref(target)} aria-current={active || undefined} className={cn(
                "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition-colors",
                active ? "border-brand bg-brand text-on-brand" : "border-line bg-surface text-ink-muted hover:bg-subtle",
              )}>
                {label}<span className={cn("tabular-nums", active ? "text-on-brand/80" : "text-ink-subtle")}>{filterStudents(rows, target).length}</span>
              </Link>
            );
          })}
        </nav>
        <div className="flex shrink-0 items-center gap-2">
          <StudentExportButton rows={visible} />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-line bg-surface p-2.5">
        <span className="mr-1 inline-flex items-center gap-1.5 text-xs font-semibold text-ink-muted"><BookOpenCheck className="size-4 text-brand" aria-hidden />Formation</span>
        {TRAINING_FILTERS.map(({ key, label, title }) => {
          const target = { ...query, training: key, page: 1 };
          const active = query.training === key;
          return <Link key={key} href={studentsHref(target)} title={title} aria-current={active || undefined} className={cn(
            "inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold",
            active ? "bg-brand-soft text-brand" : "text-ink-muted hover:bg-subtle",
          )}>{label}<span className="tabular-nums text-ink-subtle">{filterStudents(rows, target).length}</span></Link>;
        })}
        <span aria-hidden className="mx-1 hidden h-5 border-l border-line sm:block" />
        <form action="/gestion/eleves" className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
          {query.filter !== "tous" && <input type="hidden" name="filtre" value={query.filter} />}
          {query.training !== "toutes" && <input type="hidden" name="formation" value={query.training} />}
          <label className="min-w-40 flex-1 sm:max-w-56">
            <span className="sr-only">Moniteur référent</span>
            <select name="moniteur" aria-label="Filtrer par moniteur" className={selectStyles} defaultValue={query.instructor}>
              <option value="">Tous les moniteurs</option><option value="non_affecte">Non affecté</option>
              {instructors.map((instructor) => <option key={instructor.id} value={instructor.id}>{instructor.firstName} {instructor.lastName}</option>)}
            </select>
          </label>
          <label className="min-w-40 flex-1 sm:max-w-56">
            <span className="sr-only">Financeur</span>
            <select name="financeur" aria-label="Filtrer par financeur" className={selectStyles} defaultValue={query.financer}>
              <option value="">Tous les financeurs</option>{financers.map((financer) => <option key={financer} value={financer}>{financer}</option>)}
            </select>
          </label>
          <button type="submit" className={buttonStyles({ variant: "secondary", size: "sm" })}>Appliquer</button>
          {(query.instructor || query.financer) && <Link href={studentsHref({ ...query, instructor: "", financer: "", page: 1 })} className="px-1 text-xs font-semibold text-brand hover:underline">Effacer</Link>}
        </form>
      </div>

      <Card className="overflow-hidden rounded-2xl">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-subtle/45 px-3 py-2.5 sm:px-4">
          <div className="flex items-center gap-2 text-sm">
            <span className="flex size-7 items-center justify-center rounded-lg bg-brand-soft text-brand"><UsersRound className="size-4" aria-hidden /></span>
            <h2 className="font-semibold text-ink">Élèves suivis</h2>
            <Badge>{visible.length}</Badge>
          </div>
          <p className="text-xs text-ink-subtle">Recherche générale disponible dans la barre supérieure</p>
        </div>
        {visible.length === 0 ? (
          <div className="p-4"><EmptyState icon={CircleAlert} title="Aucun élève trouvé" description="Modifiez les filtres ou réinitialisez la sélection." action={<ButtonLink href={resetHref} variant="secondary">Réinitialiser les filtres</ButtonLink>} /></div>
        ) : (
          <>
            <div className="hidden overflow-x-auto lg:block">
              <table className="w-full min-w-[1320px] border-collapse text-left">
                <caption className="sr-only">Liste des élèves avec parcours, heures, prochaine leçon, solde et relances</caption>
                <thead className="bg-subtle/70 text-[11px] uppercase tracking-wide text-ink-subtle">
                  <tr>
                    <th className="px-3 py-2 font-semibold">Élève</th>
                    <th className="px-3 py-2 font-semibold">Parcours</th>
                    <th className="px-3 py-2 font-semibold">Heures</th>
                    <th className="px-3 py-2 font-semibold">Prochaine leçon</th>
                    <th className="px-3 py-2 font-semibold">Moniteur</th>
                    <th className="px-3 py-2 font-semibold">{showFinances ? "Solde dû" : "Financeur"}</th>
                    <th className="px-3 py-2 font-semibold">Statut</th>
                    <th className="px-3 py-2 font-semibold">Relances & alertes</th>
                    <th className="px-3 py-2 font-semibold">Action</th>
                  </tr>
                </thead>
                <tbody>{pageRows.map((row) => <StudentRowDesktop key={row.id} row={row} showFinances={showFinances} reminders={reminders} />)}</tbody>
              </table>
            </div>
            <ul className="space-y-2 p-2.5 lg:hidden">
              {pageRows.map((row) => <StudentCardMobile key={row.id} row={row} showFinances={showFinances} reminders={reminders} />)}
            </ul>
          </>
        )}
        {visible.length > 0 && <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-surface px-3 py-2.5 text-xs text-ink-muted sm:px-4">
          <p>{(page - 1) * perPage + 1}–{Math.min(page * perPage, visible.length)} sur {visible.length} élèves</p>
          {lastPage > 1 && <nav aria-label="Pages des élèves" className="flex items-center gap-2">
            {page > 1 && <ButtonLink variant="secondary" size="sm" href={studentsHref({ ...query, page: page - 1 })}>Précédente</ButtonLink>}
            <span className="tabular-nums">{page} / {lastPage}</span>
            {page < lastPage && <ButtonLink variant="secondary" size="sm" href={studentsHref({ ...query, page: page + 1 })}>Suivante</ButtonLink>}
          </nav>}
        </div>}
      </Card>

      <p className="flex items-start gap-1.5 px-1 text-[11px] text-ink-subtle"><Clock3 className="mt-0.5 size-3.5 shrink-0" aria-hidden />Les messages préparés s’ouvrent dans votre application de messagerie et restent à valider par vous ; ils ne sont pas enregistrés comme relances dans le dossier.</p>
    </div>
  );
}
