import type { Metadata } from "next";
import { Suspense, type ReactNode } from "react";
import { GraduationCap, History } from "lucide-react";
import { AccessDenied } from "@/components/gestion/access-denied";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { LoadingLabel, Skeleton } from "@/components/ui/skeleton";
import { ReadOnlyGate } from "@/features/abonnement/read-only-gate";
import { NewSessionForm } from "@/features/cours-code/new-session-form";
import { SessionSectionTabs } from "@/features/cours-code/session-section-tabs";
import { attendanceCounts } from "@/features/cours-code/session-meta";
import { StaffSessionList } from "@/features/cours-code/staff-session-list";
import { getCodeSessionsAdmin, getStaffUser } from "@/lib/api/gestion";
import { dayKey } from "@/lib/format";
import { addDays } from "@/lib/paris-time";
import { can } from "@/lib/permissions";

export const metadata: Metadata = { title: "Cours de code" };

function SessionSection({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-3 border-b border-line pb-2">
        <div className="min-w-0">
          <h2 className="text-base font-bold tracking-[-0.01em] text-ink">{title}</h2>
          <p className="text-sm text-ink-muted">{description}</p>
        </div>
      </div>
      {children}
    </div>
  );
}

async function CodeSessionsContent() {
  const user = await getStaffUser();
  if (!can(user, "planning.voir")) return <AccessDenied what="aux cours de code" />;
  const admin = await getCodeSessionsAdmin();
  const canManage = can(user, "planning.gerer");
  const today = dayKey(admin.now);

  const booked = admin.upcoming.reduce((sum, s) => sum + s.registeredCount, 0);
  const places = admin.upcoming.reduce((sum, s) => sum + s.capacity, 0);
  const sessionsToSign = [...admin.upcoming, ...admin.past].filter((s) => s.start <= admin.now && attendanceCounts(s.attendees).pending > 0);
  const toSign = sessionsToSign.length;
  const upcomingPanel = (
    <SessionSection
      title="Séances à venir"
      description={admin.upcoming.length > 0 ? "Les prochaines dates, dans l'ordre." : "Aucune séance programmée."}
    >
      <StaffSessionList
        sessions={admin.upcoming}
        now={admin.now}
        compact
        empty={
          <EmptyState
            icon={GraduationCap}
            title="Aucune séance programmée"
            description={canManage ? "Créez une séance pour ouvrir les inscriptions." : "Les prochaines séances apparaîtront ici."}
          />
        }
      />
    </SessionSection>
  );
  const attendancePanel = (
    <SessionSection
      title="Émargements à compléter"
      description={toSign > 0 ? "Les feuilles des séances commencées qui restent à renseigner." : "Toutes les feuilles sont à jour."}
    >
      <StaffSessionList
        sessions={sessionsToSign}
        now={admin.now}
        compact
        empty={<EmptyState icon={History} title="Aucun émargement en attente" description="Les feuilles à compléter apparaîtront ici." />}
      />
    </SessionSection>
  );
  const pastPanel = (
    <SessionSection title="Séances passées" description="Les plus récentes d'abord.">
      <StaffSessionList
        sessions={admin.past}
        now={admin.now}
        compact
        pageSize={8}
        empty={<EmptyState icon={History} title="Aucune séance passée" description="Les séances terminées apparaîtront ici." />}
      />
    </SessionSection>
  );
  const createPanel = canManage ? (
    <div className="space-y-3">
      <div>
        <h2 className="text-base font-bold tracking-[-0.01em] text-ink">Nouvelle séance</h2>
        <p className="text-sm text-ink-muted">Les conflits de moniteur, de salle ou de planning sont vérifiés avant création.</p>
      </div>
      <div className="rounded-2xl border border-line/80 bg-surface p-3 shadow-card sm:p-4">
        <ReadOnlyGate>
          <NewSessionForm
            themes={admin.themes}
            instructors={admin.instructors}
            offices={admin.offices}
            today={today}
            defaultDate={addDays(today, 1)}
          />
        </ReadOnlyGate>
      </div>
    </div>
  ) : undefined;

  return (
    <div className="space-y-3">
      <dl className="grid grid-cols-3 divide-x divide-line overflow-hidden rounded-xl border border-line/80 bg-surface shadow-card">
        <div className="min-w-0 px-2.5 py-2 sm:px-4">
          <dt className="truncate text-[0.6875rem] font-medium text-ink-muted sm:text-xs">Séances à venir</dt>
          <dd className="mt-0.5 text-lg leading-tight font-bold text-ink tabular-nums">{admin.upcoming.length}</dd>
        </div>
        <div className="min-w-0 px-2.5 py-2 sm:px-4">
          <dt className="truncate text-[0.6875rem] font-medium text-ink-muted sm:text-xs">Places réservées</dt>
          <dd className="mt-0.5 text-lg leading-tight font-bold text-ink tabular-nums">{booked} / {places}</dd>
        </div>
        <div className="min-w-0 px-2.5 py-2 sm:px-4">
          <dt className="truncate text-[0.6875rem] font-medium text-ink-muted sm:text-xs">À émarger</dt>
          <dd className="mt-0.5 text-lg leading-tight font-bold text-ink tabular-nums">{toSign}</dd>
        </div>
      </dl>

      <SessionSectionTabs
        upcomingCount={admin.upcoming.length}
        attendanceCount={toSign}
        pastCount={admin.past.length}
        canCreate={canManage}
        upcoming={upcomingPanel}
        attendance={attendancePanel}
        past={pastPanel}
        create={createPanel}
      />
    </div>
  );
}

function CodeSessionsSkeleton() {
  return (
    <div className="space-y-3">
      <LoadingLabel>Chargement des cours de code…</LoadingLabel>
      <Skeleton className="h-16 rounded-xl" />
      <Skeleton className="h-(--button-height) rounded-lg" />
      <Skeleton className="h-56 rounded-2xl" />
    </div>
  );
}

/** Code sessions in the classroom (« cours de code en salle »): planning.voir to see, planning.gerer to create and sign. */
export default function GestionCodeSessionsPage() {
  return (
    <>
      <PageHeader
        title="Cours de code"
        description="Séances, inscriptions et émargements."
      />
      <Suspense fallback={<CodeSessionsSkeleton />}>
        <CodeSessionsContent />
      </Suspense>
    </>
  );
}
