import type { ReactNode } from "react";
import { Disclosure } from "@/components/ui/disclosure";
import Link from "next/link";
import { ArrowRight, BadgeCheck, Check, FileCheck, FilePlus2, FileText, Inbox, Info, SearchX, type LucideIcon } from "lucide-react";
import { AccessDenied } from "@/components/gestion/access-denied";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { LoadingLabel, Skeleton } from "@/components/ui/skeleton";
import { getEvaluationsOverview } from "@/lib/api/evaluation";
import { getStaffUser } from "@/lib/api/gestion";
import { formatDate, formatHours, formatPercent, initials } from "@/lib/format";
import { can } from "@/lib/permissions";
import { GRID_DOMAINS, GRID_MAX } from "@/lib/school-grid";
import type { EvaluationStatus, EvaluationsOverviewRow } from "@/lib/types";
import { rangeLabel } from "../meta";
import { ACCOMPANIMENT_LABEL, evaluationGridHref, quoteHref, REGISTER_STATES, STAFF_STATUS_META, studentEvaluationHref, TEMPLATE_SHORT, type RegisterQuery } from "./meta";
import { RegisterFilters } from "./register-filters";
import { TemplateLibrary } from "./template-library";
import { DashboardCard, DashboardCardHeader } from "@/features/tableau-de-bord/card-header";
import { EraseDraftButton } from "./erase-draft-button";
import { EvaluationStatusTabs } from "./evaluation-status-tabs";
import { SendEvaluationButton } from "./send-button";
import { StartEvaluationButton } from "./start-evaluation-button";

type Row = EvaluationsOverviewRow;
/** Followed in the tabs until the validation; then in « Évaluations enregistrées ». */
type PendingStatus = Exclude<EvaluationStatus, "validee">;

const SECTIONS: Record<PendingStatus, { id: string; title: string; description: string; empty: string; icon: LucideIcon }> = {
  a_realiser: {
    id: "a-realiser",
    title: "À réaliser",
    description:
      "L'élève passe le questionnaire depuis son espace élève : 28 critères, environ 15 min (plus 4 sur le cadre de l'accompagnement en AAC et en CS).",
    empty: "Tous les élèves ont passé leur évaluation.",
    icon: STAFF_STATUS_META.a_realiser.icon,
  },
  terminee: {
    id: "terminees",
    title: "Terminées · signature attendue",
    description: "Réponses verrouillées : l'élève doit encore relire son estimation et signer sa fiche. Le contrat reste verrouillé.",
    empty: "Aucune fiche n'attend la signature d'un élève.",
    icon: STAFF_STATUS_META.terminee.icon,
  },
  signee: {
    id: "a-valider",
    title: "Signées · à valider",
    description: "Fiche signée par l'élève : remplissez la grille des huit domaines puis verrouillez la fiche. Le contrat ne se signe qu'après cette validation.",
    empty: "Aucune fiche n'attend de validation.",
    icon: STAFF_STATUS_META.signee.icon,
  },
};

/** The lifecycle's order: à réaliser → terminée → signée. */
const ORDER: PendingStatus[] = ["a_realiser", "terminee", "signee"];
const LIBRARY_ID = "modeles";

const normalize = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

const stateOf = (row: Row): keyof typeof REGISTER_STATES => (row.paper ? "papier" : row.status !== "validee" ? row.status : row.tracking.sentAt ? "envoyee" : "a_envoyer");

/** The student (first and last name in either order) or the instructor of the grid, accents ignored. */
function matches(row: Row, query: RegisterQuery): boolean {
  const text = normalize(`${row.firstName} ${row.lastName} ${row.firstName} ${row.saved?.instructor ?? ""}`);
  return text.includes(normalize(query.q)) && (!query.etat || stateOf(row) === query.etat) && (!query.permis || row.templateId === query.permis);
}

/** Repeated or unknown values are ignored. */
function parseQuery(params: Record<string, string | string[] | undefined>): RegisterQuery {
  const one = (key: string) => (typeof params[key] === "string" ? params[key].trim() : "");
  const known = (value: string, options: object) => (Object.hasOwn(options, value) ? value : "");
  return { q: one("q").slice(0, 80), etat: known(one("etat"), REGISTER_STATES), permis: known(one("permis"), TEMPLATE_SHORT) };
}

/**
 * /gestion/evaluations, laid out as the client's demo video: « Nouvelle évaluation », the green card,
 * the eight domains, « Évaluations enregistrées » (locked grids, « Consulter »), then what the students
 * still have to do (À réaliser / Terminées / Signées) and the template library (read-only).
 * Needs "eleves.voir"; the quote hints need "administratif.gerer". Render inside <Suspense>.
 */
export async function EvaluationsOverviewContent({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await getStaffUser();
  if (!can(user, "eleves.voir")) return <AccessDenied what="aux évaluations de départ" />;
  const [overview, params] = await Promise.all([getEvaluationsOverview(), searchParams]);
  const query = parseQuery(params);
  const filtered = Object.values(query).some(Boolean);
  const found = filtered ? overview.rows.filter((row) => matches(row, query)) : overview.rows;
  const canQuote = can(user, "administratif.gerer");
  // « Valider » only for those who may validate (the API checks it again); the others open the file.
  const canValidate = can(user, "eleves.gerer");
  const groups: Record<PendingStatus, Row[]> = { a_realiser: [], terminee: [], signee: [] };
  for (const row of found) if (row.status !== "validee" && !row.paper) groups[row.status].push(row);
  const saved = found.filter((row) => row.saved).sort((a, b) => b.saved!.date.localeCompare(a.saved!.date));
  const toStart = overview.rows
    .filter((row) => !row.saved)
    .sort((a, b) => a.lastName.localeCompare(b.lastName, "fr"))
    .map((row) => ({
      id: row.studentId,
      name: `${row.firstName} ${row.lastName} · ${TEMPLATE_SHORT[row.templateId]}${row.hasDraft ? " · brouillon en cours" : ""}`,
      hasDraft: row.hasDraft,
    }));

  const tabs = ORDER.map((status) => {
    const section = SECTIONS[status];
    const rows = groups[status];
    return {
      id: section.id,
      title: section.title,
      count: rows.length,
      panel: <StatusPanel status={status} rows={rows} filtered={filtered} canQuote={canQuote} canValidate={canValidate} />,
    };
  });
  const waiting = overview.rows.filter((row) => row.status !== "validee" && !row.paper).length;
  // Open on the sheets to validate, not on the names still to start.
  const opening = (["signee", "terminee"] as const).find((status) => groups[status].length > 0);

  return (
    <div className="space-y-3">
      <PageHeader
        eyebrow="Administratif · Formulaires"
        title="Documents administratifs"
        description="Créez, complétez et conservez les documents réglementaires de l'auto-école depuis un espace dédié."
        actions={canValidate && <StartEvaluationButton label="Nouvelle évaluation" students={toStart} />}
      />
      <DocumentCard action={canValidate && <StartEvaluationButton label="Commencer l'évaluation" variant="secondary" students={toStart} />} />
      <DomainsCard />
      <RegisterFilters query={query} count={filtered ? found.length : null} />
      <SavedEvaluations rows={saved} filtered={filtered} drafts={toStart.filter((student) => student.hasDraft)} canQuote={canQuote} canValidate={canValidate} />
      <DashboardCard labelledBy="evaluations-a-traiter">
        <DashboardCardHeader id="evaluations-a-traiter" icon={Inbox} title="Suivi des évaluations" chip={`${waiting} à traiter`} action={waiting === 0 && <span className="inline-flex items-center gap-1 text-xs font-semibold text-success"><Check aria-hidden className="size-3.5" />À jour</span>} />
        <EvaluationStatusTabs key={JSON.stringify(query)} tabs={tabs} initialId={opening && SECTIONS[opening].id} />
      </DashboardCard>
      <div>
        <Disclosure title={`Modèles par catégorie de permis (${overview.templates.length})`}>
          <section id={LIBRARY_ID} aria-label="Modèles par catégorie de permis" className="scroll-mt-24 space-y-4">
            <Alert tone="info" icon={Info} title="Questionnaire automatique">
              Choisi selon le permis et la boîte de vitesses. Le volet AAC / CS est hors score. Critères moto et remorque provisoires.
            </Alert>
            <TemplateLibrary templates={overview.templates} />
          </section>
        </Disclosure>
      </div>
    </div>
  );
}

const NO_MATCH = "Aucune évaluation ici ne correspond à votre recherche.";

type RowRights = { canQuote: boolean; canValidate: boolean };

const twoDigits = (n: number) => String(n).padStart(2, "0");

/** « Document 01 · Version 2 »: the mint card, with the eight domains around one path. */
function DocumentCard({ action }: { action: ReactNode }) {
  const figures = [
    [GRID_DOMAINS.length, "domaines"],
    [GRID_MAX, "points"],
    [45, "minutes environ"],
  ];
  return (
    <section aria-labelledby="fiche-evaluation" className="flex items-center justify-between gap-8 rounded-2xl border border-line az-menthe px-5 py-4 text-ink shadow-card sm:px-8">
      <div className="min-w-0 max-w-2xl">
        <p className="text-[11px] font-bold tracking-[0.14em] text-brand uppercase">Document 01 · Version 2</p>
        <h2 id="fiche-evaluation" className="mt-1.5 text-2xl leading-tight font-extrabold tracking-[-0.02em] sm:text-3xl">
          Fiche d&apos;évaluation de départ
        </h2>
        <p className="mt-2 text-sm text-ink-muted">
          Un parcours guidé conforme au REMC, avec sept domaines notés, un QCM de douze questions et une restitution présentant toujours les deux fourchettes de
          formation.
        </p>
        <ul className="my-4 flex flex-wrap gap-x-6 gap-y-1 text-sm">
          {figures.map(([value, label]) => (
            <li key={label}>
              <span className="mr-1 text-xl font-extrabold tabular-nums">{value}</span> {label}
            </li>
          ))}
        </ul>
        {action}
      </div>
      <div aria-hidden className="relative hidden size-52 shrink-0 rounded-full border border-line-strong lg:block">
        <p className="absolute inset-[27%] flex flex-col items-center justify-center rounded-full bg-brand-soft text-center whitespace-nowrap">
          <span className="text-lg leading-tight font-extrabold">{GRID_DOMAINS.length} domaines</span>
          <span className="text-[9px] font-bold tracking-[0.12em] text-ink-muted uppercase">Un seul parcours</span>
        </p>
        {GRID_DOMAINS.map(({ number }, index) => {
          const angle = (index * 2 * Math.PI) / GRID_DOMAINS.length;
          return (
            <span
              key={number}
              className="absolute flex size-8 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-white text-[11px] font-bold text-brand shadow-sm"
              style={{ left: `${(50 + 41 * Math.cos(angle)).toFixed(1)}%`, top: `${(50 + 41 * Math.sin(angle)).toFixed(1)}%` }}
            >
              {twoDigits(number)}
            </span>
          );
        })}
      </div>
    </section>
  );
}

/** « Structure de l'évaluation »: the eight domains observed. */
function DomainsCard() {
  return (
    <section aria-labelledby="domaines-observes" className="rounded-2xl border border-line bg-surface p-4 shadow-card">
      <p className="eyebrow">Structure de l&apos;évaluation</p>
      <div className="mt-1 flex flex-wrap items-baseline justify-between gap-x-4">
        <h2 id="domaines-observes" className="text-lg font-extrabold tracking-[-0.02em] text-ink">
          Les huit domaines observés
        </h2>
        <p className="text-sm text-ink-muted">Questionnaire · pratique · circulation</p>
      </div>
      <ol className="mt-3 grid grid-cols-2 gap-2 lg:grid-cols-4">
        {GRID_DOMAINS.map((domain) => (
          <li key={domain.id} className="rounded-xl border border-line bg-subtle/60 px-3 py-2.5">
            <p className="text-[11px] font-bold tracking-[0.08em] text-brand tabular-nums">{twoDigits(domain.number)}</p>
            <p className="mt-0.5 text-sm font-bold text-ink">{domain.short}</p>
            <p className="text-xs text-ink-muted">{domain.summary}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** « Évaluations enregistrées »: every locked grid, latest first, to consult and send to the student. */
function SavedEvaluations({ rows, filtered, drafts, canQuote, canValidate }: { rows: Row[]; filtered: boolean; drafts: Array<{ id: string; name: string }> } & RowRights) {
  return (
    <section id="validees" aria-labelledby="evaluations-enregistrees" className="scroll-mt-24 rounded-2xl border border-line bg-surface p-4 shadow-card">
      <p className="eyebrow">Activité locale</p>
      <div className="flex flex-wrap items-center justify-between gap-x-4">
        <h2 id="evaluations-enregistrees" className="text-lg font-extrabold tracking-[-0.02em] text-ink">
          Évaluations enregistrées
        </h2>
        {canValidate && <EraseDraftButton drafts={drafts} />}
      </div>
      {rows.length === 0 ? (
        <EmptyState icon={filtered ? SearchX : FileCheck} title={filtered ? NO_MATCH : "Aucune évaluation enregistrée pour l'instant."} />
      ) : (
        <ul className="mt-2 divide-y divide-line">
          {rows.map((row) => (
            <SavedRow key={row.studentId} row={row} saved={row.saved!} canQuote={canQuote} canValidate={canValidate} />
          ))}
        </ul>
      )}
    </section>
  );
}

function SavedRow({ row, saved, canQuote, canValidate }: { row: Row; saved: NonNullable<Row["saved"]> } & RowRights) {
  const name = `${row.firstName} ${row.lastName}`;
  const { sentAt, viewedAt, downloadedAt, invitedAt } = row.tracking;
  // Locked before the student's signature: no signed sheet yet, the grid itself is opened.
  const href = row.paper ? `/gestion/eleves/${encodeURIComponent(row.studentId)}?onglet=dossier` : row.sheetHref ?? (canValidate ? evaluationGridHref(row.studentId) : studentEvaluationHref(row.studentId));
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 py-2.5">
      <div className="min-w-0 flex-1 basis-64">
        <Link href={studentEvaluationHref(row.studentId)} className="font-bold text-ink underline-offset-4 hover:underline">
          {name}
        </Link>
        <p className="text-sm text-ink-muted">
          {formatDate(saved.date)} · {saved.instructor}
        </p>
        <p className="text-xs text-ink-muted">
          {row.paper ? "Compte rendu papier reporté dans le dossier" : row.status !== "validee" ? (
            <span className="font-semibold text-warning">{row.status === "a_realiser" ? "Questionnaire et signature de l'élève attendus" : "Signature de l'élève attendue"}</span>
          ) : sentAt ? (
            <>
              Envoyée le {formatDate(sentAt)} ·{" "}
              {downloadedAt ? `téléchargée le ${formatDate(downloadedAt)}` : viewedAt ? `consultée le ${formatDate(viewedAt)}` : "pas encore consultée"}
            </>
          ) : (
            <span className="font-semibold text-warning">Pas encore envoyée à l&apos;élève</span>
          )}
        </p>
      </div>
      <p className="font-bold text-brand tabular-nums">
        {formatHours(saved.hours)} · {saved.gearbox}
      </p>
      <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap">
        <ButtonLink href={href} variant="secondary">
          Consulter<span className="sr-only"> : {name}</span>
        </ButtonLink>
        {canQuote && row.quoteToPrepare && <QuoteLink studentId={row.studentId} name={name} />}
        {canValidate && row.status === "validee" && <SendEvaluationButton studentId={row.studentId} kind="fiche" again={sentAt !== null} name={name} />}
        {canValidate && row.status === "a_realiser" && !row.paper && <SendEvaluationButton studentId={row.studentId} kind="questionnaire" again={invitedAt !== null} name={name} />}
      </div>
    </li>
  );
}

function QuoteLink({ studentId, name }: { studentId: string; name: string }) {
  return (
    <ButtonLink href={quoteHref(studentId)} variant="secondary" icon={<FilePlus2 className="size-4" aria-hidden />} className="w-full sm:w-auto">
      Préparer le devis<span className="sr-only"> : {name}</span>
    </ButtonLink>
  );
}

function StatusPanel({ status, rows, filtered, canQuote, canValidate }: { status: PendingStatus; rows: Row[]; filtered: boolean } & RowRights) {
  const section = SECTIONS[status];
  return (
    <section id={section.id} aria-label={section.title} className="scroll-mt-24">
      {status !== "a_realiser" && <p className="max-w-3xl text-xs leading-5 text-ink-muted">{section.description}</p>}
      {rows.length === 0 ? <EmptyState icon={filtered ? SearchX : section.icon} title={filtered ? NO_MATCH : section.empty} /> : status === "a_realiser" ? (
        <ul aria-label="Élèves à démarrer" className="flex flex-wrap gap-1.5">
          {rows.map((row) => <li key={row.studentId}>
            <Link href={studentEvaluationHref(row.studentId)} title={`${row.firstName} ${row.lastName} · Permis ${TEMPLATE_SHORT[row.templateId]}`} aria-label={`Ouvrir le dossier de ${row.firstName} ${row.lastName}, permis ${TEMPLATE_SHORT[row.templateId]}, évaluation à démarrer`} className="inline-flex min-h-(--button-height) items-center gap-1.5 rounded-full border border-line bg-surface pr-3 pl-1 text-sm font-medium text-ink transition-[background-color,border-color,scale] duration-150 ease-out hover:border-brand/40 hover:bg-brand-soft active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-brand motion-reduce:active:scale-100">
              <span aria-hidden className="inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-brand-soft text-[10px] font-bold text-brand lg:size-5">{initials(row.firstName, row.lastName)}</span>
              {row.firstName} {row.lastName}
              {row.tracking.invitedAt && <span className="text-xs font-normal text-ink-muted">· {row.tracking.remindedAt ? "relancé" : "invité"}</span>}
            </Link>
          </li>)}
        </ul>
      ) : (
        <ul className="mt-3 divide-y divide-line border-t border-line">
          {rows.map((row) => <StudentRow key={row.studentId} row={row} canQuote={canQuote} canValidate={canValidate} />)}
        </ul>
      )}
    </section>
  );
}

function StudentRow({ row, canQuote, canValidate }: { row: Row } & RowRights) {
  const name = `${row.firstName} ${row.lastName}`;
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line py-2 last:border-0">
      <div className="min-w-0 flex-1 basis-56">
        <Link href={studentEvaluationHref(row.studentId)} className="font-semibold text-ink underline-offset-4 hover:underline">
          {name}
        </Link>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink-muted">
          <span title={row.templateLabel}>Permis : {TEMPLATE_SHORT[row.templateId]}</span>
          {row.status === "a_realiser" && <Badge tone="info">À démarrer</Badge>}
          {row.withAccompaniment && <Badge tone="info">{ACCOMPANIMENT_LABEL}</Badge>}
          {canQuote && row.quoteToPrepare && (
            <Badge tone="warning" icon={FilePlus2}>
              Devis à préparer
            </Badge>
          )}
          {canQuote && row.hasQuote && (
            <Badge tone="neutral" icon={FileText}>
              Devis en cours
            </Badge>
          )}
        </p>
      </div>
      <div className="min-w-0 basis-48 text-sm sm:text-right">
        <RowFacts row={row} />
      </div>
      <RowActions row={row} name={name} canQuote={canQuote} canValidate={canValidate} />
    </li>
  );
}

function RowFacts({ row }: { row: Row }) {
  const estimate =
    row.percent !== null && row.range ? (
      <p className="font-semibold text-ink tabular-nums">
        Score : {formatPercent(row.percent)} · {rangeLabel(row.range)}
        {row.packageHours !== null && <span className="font-normal text-ink-muted"> · forfait {formatHours(row.packageHours)}</span>}
      </p>
    ) : null;
  switch (row.status) {
    case "a_realiser":
    case "validee":
      return null;
    case "terminee":
      return (
        <>
          {estimate}
          {row.submittedAt && <p className="text-ink-muted">Terminée : {formatDate(row.submittedAt)}</p>}
        </>
      );
    case "signee":
      return (
        <>
          {estimate}
          {row.signedAt && <p className="text-ink-muted">Signature : {formatDate(row.signedAt)}</p>}
        </>
      );
  }
}

function RowActions({ row, name, canQuote, canValidate }: { row: Row; name: string } & RowRights) {
  const forName = <span className="sr-only"> : {name}</span>;
  switch (row.status) {
    case "signee":
      return (
        <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
          {canQuote && row.quoteToPrepare && <QuoteLink studentId={row.studentId} name={name} />}
          {canValidate ? (
            <ButtonLink href={evaluationGridHref(row.studentId)} icon={<BadgeCheck className="size-4" aria-hidden />} className="w-full sm:w-auto">
              Remplir la grille{forName}
            </ButtonLink>
          ) : (
            <ButtonLink
              href={studentEvaluationHref(row.studentId)}
              variant="ghost"
              icon={<ArrowRight className="size-4" aria-hidden />}
              className="w-full sm:w-auto"
            >
              Dossier{forName}
            </ButtonLink>
          )}
        </div>
      );
    case "validee":
      return null;
    case "terminee":
    case "a_realiser":
      return (
        <ButtonLink
          href={studentEvaluationHref(row.studentId)}
          variant="ghost"
          icon={<ArrowRight className="size-4" aria-hidden />}
          className="w-full sm:w-auto"
        >
          {row.status === "a_realiser" ? "Ouvrir le dossier" : "Dossier"}{forName}
        </ButtonLink>
      );
  }
}

export function EvaluationsOverviewSkeleton() {
  return (
    <div className="space-y-3">
      <LoadingLabel>Chargement des évaluations…</LoadingLabel>
      <Skeleton className="h-16 w-full sm:w-96" />
      <Skeleton className="h-64 rounded-2xl" />
      <Skeleton className="h-52 rounded-2xl" />
      <Skeleton className="h-48 rounded-2xl" />
    </div>
  );
}
