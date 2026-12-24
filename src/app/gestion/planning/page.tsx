import type { Metadata } from "next";
import { Suspense } from "react";
import { AccessDenied } from "@/components/gestion/access-denied";
import { LoadingLabel, Skeleton } from "@/components/ui/skeleton";
import { AgendaBoard } from "@/features/planning/agenda/agenda-board";
import { agendaHref, agendaRange, ALL_INSTRUCTORS, parseAgendaQuery } from "@/features/planning/agenda/agenda-range";
import { AgendaTabs } from "@/features/planning/agenda/agenda-tabs";
import { planningPermissions } from "@/features/planning/agenda/planning-permissions";
import { rdvPermisHref } from "@/features/planning/rdvpermis/href";
import { parseRdvPermisTab, RdvPermisPanel, RdvPermisPanelSkeleton } from "@/features/planning/rdvpermis/rdvpermis-panel";
import { getPlanning, getPlanningStudents, getStaffNow, getStaffUser } from "@/lib/api/gestion";
import { dayKey } from "@/lib/format";
import { can } from "@/lib/permissions";

export const metadata: Metadata = { title: "Planning" };

function PlanningTitle() {
  return <h1 data-bar-title="" className="text-2xl leading-tight font-extrabold tracking-[-0.03em] text-ink">Planning</h1>;
}

type Params = Awaited<PageProps<"/gestion/planning">["searchParams"]>;

async function PlanningContent({ params }: { params: Params }) {
  const user = await getStaffUser();
  const permissions = planningPermissions(user);
  if (!permissions.canView) {
    return (
      <div className="space-y-6">
        <PlanningTitle />
        <AccessDenied what="au planning" />
      </div>
    );
  }

  const todayKey = dayKey(await getStaffNow());
  const query = parseAgendaQuery(params, todayKey);

  // RdvPermis (P8): a tab of the same bar, with its own sub-tabs; the panel checks "planning.rdvpermis".
  if (params.vue === "rdvpermis") {
    const base = { date: query.date, instructor: query.instructor };
    return (
      <div className="space-y-1">
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
          <PlanningTitle />
          <AgendaTabs
            active="rdvpermis"
            showRdvPermis={permissions.canRdvPermis}
            hrefs={{
              semaine: agendaHref({ ...base, view: "semaine" }),
              jour: agendaHref({ ...base, view: "jour" }),
              mois: agendaHref({ ...base, view: "mois" }),
              rdvpermis: rdvPermisHref("reserver"),
            }}
          />
        </div>
        <RdvPermisPanel tab={parseRdvPermisTab(params.onglet)} searchParams={params} />
      </div>
    );
  }

  const range = agendaRange(query);
  // The booking form's students (with their balance pill) for whoever may create or edit.
  const loadStudents = can(user, "planning.gerer") || can(user, "planning.modifier");
  const [planning, students] = await Promise.all([
    getPlanning(range.from, range.to, { instructorId: query.instructor === ALL_INSTRUCTORS ? null : query.instructor }),
    loadStudents ? getPlanningStudents() : Promise.resolve([]),
  ]);

  return <AgendaBoard key={`${params.rdv ?? ""}:${params.action ?? ""}:${params.recherche ?? ""}`} query={query} todayKey={todayKey} planning={planning} students={students} permissions={permissions} />;
}

/** The size of the board: header with the four indicators, toolbar, legend, then the hour grid. */
function PlanningSkeleton() {
  return (
    <div className="space-y-1">
      <LoadingLabel>Chargement du planning…</LoadingLabel>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
          <PlanningTitle />
          <Skeleton className="h-(--button-height) w-64 max-w-full rounded-xl" />
        </div>
        <div className="flex max-w-full flex-wrap items-center gap-1">
          <Skeleton className="h-9 w-28" />
          <Skeleton className="h-9 w-24" />
          <Skeleton className="h-9 w-20" />
          <Skeleton className="h-(--button-height) w-24" />
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-1 rounded-xl border border-line bg-surface p-1 xl:flex-nowrap">
        {["w-20", "w-9", "w-9", "w-44", "w-44", "w-28", "w-28", "min-w-32 flex-[1_1_9rem]", "w-24"].map((width, i) => (
          <Skeleton key={i} className={`h-11 lg:h-9 ${width}`} />
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-1 lg:flex-nowrap lg:overflow-hidden">
        {["w-32", "w-20", "w-20", "w-28", "w-16", "w-24", "w-40", "w-24", "w-28"].map((width, i) => (
          <Skeleton key={i} className={`h-11 rounded-full lg:h-9 ${width}`} />
        ))}
      </div>
      <Skeleton className="h-[clamp(30rem,calc(100dvh-14rem),58rem)] rounded-2xl" />
    </div>
  );
}

/** RdvPermis: the title, the view tabs, then the panel (sub-tabs, banner, the tab's lists). */
function RdvPermisSkeleton({ params }: { params: Params }) {
  return (
    <div className="space-y-1">
      <LoadingLabel>Chargement de RdvPermis…</LoadingLabel>
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
        <PlanningTitle />
        <Skeleton className="h-(--button-height) w-64 max-w-full rounded-xl" />
      </div>
      <RdvPermisPanelSkeleton tab={parseRdvPermisTab(params.onglet)} />
    </div>
  );
}

/**
 * Reads the view first (no I/O): the loading state then has the size of what comes, the hour grid
 * or the RdvPermis lists. Before that (the prerendered shell), the agenda's, the default view.
 */
async function PlanningView({ searchParams }: { searchParams: PageProps<"/gestion/planning">["searchParams"] }) {
  const params = await searchParams;
  const rdvpermis = params.vue === "rdvpermis";
  return (
    <Suspense key={rdvpermis ? "rdvpermis" : "agenda"} fallback={rdvpermis ? <RdvPermisSkeleton params={params} /> : <PlanningSkeleton />}>
      <PlanningContent params={params} />
    </Suspense>
  );
}

export default function GestionPlanningPage({ searchParams }: PageProps<"/gestion/planning">) {
  return (
    <Suspense fallback={<PlanningSkeleton />}>
      <PlanningView searchParams={searchParams} />
    </Suspense>
  );
}
