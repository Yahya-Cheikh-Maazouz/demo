import { Disclosure } from "@/components/ui/disclosure";
import type { Metadata } from "next";
import { Suspense } from "react";
import { CalendarClock, CalendarPlus, ClipboardList, GraduationCap, History, Users, type LucideIcon } from "lucide-react";
import { AccessDenied } from "@/components/gestion/access-denied";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { LoadingLabel, Skeleton } from "@/components/ui/skeleton";
import { ReadOnlyGate } from "@/features/abonnement/read-only-gate";
import { NewSessionForm } from "@/features/cours-code/new-session-form";
import { attendanceCounts } from "@/features/cours-code/session-meta";
import { StaffSessionList } from "@/features/cours-code/staff-session-list";
import { getCodeSessionsAdmin, getStaffUser } from "@/lib/api/gestion";
import { dayKey } from "@/lib/format";
import { addDays } from "@/lib/paris-time";
import { can } from "@/lib/permissions";

export const metadata: Metadata = { title: "Cours de code" };

function Stat({ icon: Icon, label, value, hint }: { icon: LucideIcon; label: string; value: string; hint: string }) {
  return (
    <li className="flex items-center gap-3 rounded-2xl border border-line/80 bg-surface p-4 shadow-card">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand">
        <Icon className="size-5" aria-hidden />
      </span>
      <div className="min-w-0">
        <p className="text-sm text-ink-muted">{label}</p>
        <p className="font-bold text-ink tabular-nums">{value}</p>
        <p className="text-xs text-ink-subtle">{hint}</p>
      </div>
    </li>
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
  const toSign = [...admin.upcoming, ...admin.past].filter((s) => s.start <= admin.now && attendanceCounts(s.attendees).pending > 0).length;

  const lists = (
    <div className="min-w-0 space-y-6 xl:col-span-2">
      <Card>
        <CardHeader
          title="Séances à venir"
          description={
            admin.upcoming.length > 0
              ? `${admin.upcoming.length} ${admin.upcoming.length > 1 ? "séances programmées" : "séance programmée"}, les plus proches d'abord`
              : "Aucune séance programmée"
          }
          icon={<CalendarClock className="size-5" aria-hidden />}
        />
        <CardBody>
          <StaffSessionList
            sessions={admin.upcoming}
            now={admin.now}
            empty={{
              icon: GraduationCap,
              title: "Aucune séance programmée",
              description: canManage
                ? "Créez une séance : les élèves pourront s'y inscrire depuis leur planning."
                : "Les séances créées par l'auto-école apparaîtront ici.",
            }}
          />
        </CardBody>
      </Card>

      <Disclosure title={`Séances passées (${admin.past.length})`}>
        <Card>
          <CardHeader
            title="Séances passées"
            description="Les plus récentes d'abord, avec leur feuille d'émargement"
            icon={<History className="size-5" aria-hidden />}
          />
          <CardBody>
            <StaffSessionList
              sessions={admin.past}
              now={admin.now}
              empty={{ icon: History, title: "Aucune séance passée", description: "Les séances terminées et leur émargement apparaîtront ici." }}
            />
          </CardBody>
        </Card>
      </Disclosure>
    </div>
  );

  return (
    <div className="space-y-6">
      <ul className="grid gap-3 sm:grid-cols-3">
        <Stat
          icon={CalendarClock}
          label="Séances à venir"
          value={String(admin.upcoming.length)}
          hint={admin.upcoming.length > 0 ? "Ouvertes aux inscriptions" : "Aucune séance programmée"}
        />
        <Stat icon={Users} label="Places réservées" value={`${booked} / ${places}`} hint="Sur les séances à venir" />
        <Stat
          icon={ClipboardList}
          label="Émargements à compléter"
          value={String(toSign)}
          hint={toSign > 0 ? "Séances commencées avec des élèves non pointés" : "Toutes les feuilles sont à jour"}
        />
      </ul>

      {canManage ? (
        <div className="grid items-start gap-4 xl:gap-5 xl:grid-cols-3">
          {lists}
          <Card id="nouvelle-seance" className="scroll-mt-24 xl:sticky xl:top-8 xl:self-start">
            <CardHeader
              title="Nouvelle séance"
              description="Refusée si le moniteur a déjà une leçon, une autre séance ou un congé à ce moment-là."
              icon={<CalendarPlus className="size-5" aria-hidden />}
            />
            <CardBody>
              <ReadOnlyGate>
                <NewSessionForm
                  themes={admin.themes}
                  instructors={admin.instructors}
                  offices={admin.offices}
                  today={today}
                  defaultDate={addDays(today, 1)}
                />
              </ReadOnlyGate>
            </CardBody>
          </Card>
        </div>
      ) : (
        <div className="grid items-start gap-4 xl:gap-5 xl:grid-cols-3">{lists}</div>
      )}
    </div>
  );
}

function CodeSessionsSkeleton() {
  return (
    <div className="space-y-6">
      <LoadingLabel>Chargement des cours de code…</LoadingLabel>
      <div className="grid gap-3 sm:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-[5.25rem] rounded-2xl" />
        ))}
      </div>
      <div className="grid items-start gap-4 xl:gap-5 xl:grid-cols-3">
        <div className="space-y-6 xl:col-span-2">
          <Skeleton className="h-[36rem] rounded-3xl" />
          <Skeleton className="h-72 rounded-3xl" />
        </div>
        <Skeleton className="h-[40rem] rounded-3xl" />
      </div>
    </div>
  );
}

/** Code sessions in the classroom (« cours de code en salle »): planning.voir to see, planning.gerer to create and sign. */
export default function GestionCodeSessionsPage() {
  return (
    <>
      <PageHeader
        eyebrow="Formation théorique"
        title="Cours de code"
        description="Séances en salle, inscriptions des élèves et feuilles d'émargement."
      />
      <Suspense fallback={<CodeSessionsSkeleton />}>
        <CodeSessionsContent />
      </Suspense>
    </>
  );
}
