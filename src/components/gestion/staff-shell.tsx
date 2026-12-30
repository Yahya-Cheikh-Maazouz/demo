import { Suspense, type ReactNode } from "react";
import { CreditCard } from "lucide-react";
import { SubscriptionBanner } from "@/components/subscription-banner";
import { TenantBrand, TenantBrandSkeleton } from "@/components/tenant-brand";
import { Avatar } from "@/components/ui/avatar";
import { ButtonLink } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { HiddenOnPath } from "@/features/abonnement/hidden-on-path";
import { getGestionUser, getStudentDirectory } from "@/lib/api/gestion";
import { getPendingReplies } from "@/lib/api/relances";
import { getDashboardAlerts } from "@/lib/api/tableau-de-bord";
import { getSubscriptionStatus } from "@/lib/api/subscription-status";
import { formatCurrency, formatDayMonthShortYear, formatTime, initials } from "@/lib/format";
import { can } from "@/lib/permissions";
import { getTenant } from "@/lib/tenant";
import type { Permission, Role, SubscriptionStatus, User } from "@/lib/types";
import { PageMargin } from "@/components/page-margin";
import { SidebarFrame } from "@/components/sidebar-frame";
import { StaffDensity } from "@/components/gestion/staff-density";
import { StaffNotifications } from "@/components/gestion/staff-notifications";
import { StaffPhone, type IncomingCallPreview } from "@/components/gestion/staff-phone";
import { StaffAccountMenu } from "@/components/gestion/staff-account-menu";
import { GlobalStudentSearch } from "./global-student-search";
import { StaffNav, type StaffSection } from "./staff-nav";

const ROLE_LABELS: Partial<Record<Role, string>> = { gerant: "Gérant", assistante: "Assistante", comptable: "Comptable" };

/** Any of these opens the Réglages section (each section then checks its own right). */
export const SETTINGS_PERMISSIONS: Permission[] = ["identite.gerer", "tarifs.gerer", "regles.gerer", "equipe.gerer", "abonnement.gerer"];

/**
 * Sections the person may open, in navigation order. While the school is suspended, only the
 * subscription page is left (to settle it).
 */
export function staffSections(user: User, status?: SubscriptionStatus | null): StaffSection[] {
  if (user.role === "comptable") {
    return can(user, "comptabilite.voir")
      ? ["comptabilite", "compta-documents", "compta-finances", "compta-statistiques", "compta-aide"]
      : [];
  }
  const sections: StaffSection[] = [];
  const suspended = status === "suspendu";
  // The home's « À traiter » tasks (late-cancellation proofs, starting evaluations, no-shows) are about students.
  if (!suspended && can(user, "eleves.voir")) sections.push("accueil");
  if (!suspended && can(user, "planning.voir")) sections.push("planning");
  if (!suspended && can(user, "planning.voir")) sections.push("cours-code");
  if (!suspended && can(user, "eleves.voir")) sections.push("eleves");
  if (!suspended && can(user, "eleves.voir")) sections.push("evaluations");
  if (!suspended && can(user, "caisse.encaisser")) sections.push("caisse");
  if (!suspended && can(user, "administratif.gerer")) sections.push("administratif");
  if (!suspended && can(user, "contrats.gerer")) sections.push("contrats");
  if (!suspended && can(user, "eleves.gerer")) sections.push("automatisations");
  if (!suspended && SETTINGS_PERMISSIONS.some((p) => can(user, p))) sections.push("reglages");
  if (can(user, "abonnement.gerer")) sections.push("abonnement");
  return sections;
}

async function SidebarNav() {
  const [user, status] = await Promise.all([getGestionUser(), getSubscriptionStatus()]);
  const sections = staffSections(user, status);
  // Every file of the list, archived ones and prospects included (the « Tous » tab).
  const counts = sections.includes("eleves") ? { eleves: (await getStudentDirectory()).rows.length } : undefined;
  return <StaffNav sections={sections} variant="sidebar" counts={counts} />;
}

async function TabbarNav() {
  const [user, status] = await Promise.all([getGestionUser(), getSubscriptionStatus()]);
  return <StaffNav sections={staffSections(user, status)} variant="tabbar" />;
}

/**
 * The subscription banner, with a link to settle it for the people who manage the subscription.
 * Hidden on the subscription page itself, which already says all of it.
 */
async function StaffSubscriptionBanner() {
  const user = await getGestionUser();
  if (user.role === "comptable") return null;
  return (
    <HiddenOnPath path="/gestion/abonnement">
      <SubscriptionBanner
        staff
        action={
          can(user, "abonnement.gerer") ? (
            <ButtonLink href="/gestion/abonnement" variant="secondary" icon={<CreditCard className="size-4" aria-hidden />}>
              Gérer l&apos;abonnement
            </ButtonLink>
          ) : undefined
        }
      />
    </HiddenOnPath>
  );
}

async function GlobalStudentSearchSlot() {
  const user = await getGestionUser();
  return can(user, "eleves.voir") ? <GlobalStudentSearch showInvoices={can(user, "finances.voir")} /> : null;
}

function NavSkeleton() {
  return (
    <div className="space-y-2 px-1">
      <div className="h-11 rounded-xl bg-surface/60" />
      <div className="h-11 rounded-xl bg-surface/60" />
      <div className="h-11 rounded-xl bg-surface/60" />
    </div>
  );
}

async function SidebarUser() {
  const user = await getGestionUser();
  return (
    <div className="group-data-[collapsed]/sidebar:justify-center group-data-[collapsed]/sidebar:gap-0 group-data-[collapsed]/sidebar:p-0 flex min-w-0 items-center gap-3 p-1.5">
      <Avatar initials={initials(user.firstName, user.lastName)} solid />
      {/* Reduced sidebar: only the avatar stays. Logout lives in the top bar. */}
      <span className="min-w-0 group-data-[collapsed]/sidebar:hidden">
        <span className="block truncate text-sm font-semibold text-ink">
          {user.firstName} {user.lastName}
        </span>
        <span className="block truncate text-xs text-ink-muted">{ROLE_LABELS[user.role] ?? user.email}</span>
      </span>
    </div>
  );
}

async function HeaderUser() {
  const [user, status, tenant] = await Promise.all([getGestionUser(), getSubscriptionStatus(), getTenant()]);
  const canSeeAlerts = staffSections(user, status).includes("accueil");
  const canSeeStudents = can(user, "eleves.voir");
  const [alerts, directory, replies] = await Promise.all([
    canSeeAlerts ? getDashboardAlerts() : Promise.resolve(null),
    canSeeStudents ? getStudentDirectory() : Promise.resolve(null),
    user.role === "comptable" ? Promise.resolve([]) : getPendingReplies(),
  ]);
  const callable = directory?.rows.filter((row) => !row.archived && !row.prospect && row.phone.trim()) ?? [];
  const callRow = callable.find((row) => row.nextLesson && (row.amountDue ?? 0) > 0) ?? callable[0] ?? null;
  const callStudent: IncomingCallPreview | null = callRow ? {
    id: callRow.id,
    name: `${callRow.firstName} ${callRow.lastName}`,
    initials: initials(callRow.firstName, callRow.lastName),
    phone: callRow.phone,
    permit: `Permis ${callRow.training}`,
    nextLesson: callRow.nextLesson
      ? `${formatDayMonthShortYear(callRow.nextLesson)} · ${formatTime(callRow.nextLesson)}`
      : null,
    dueLabel: callRow.amountDue === null ? "Non consultable" : callRow.amountDue > 0 ? formatCurrency(callRow.amountDue, { round: true }) : null,
    dueTone: callRow.amountDue !== null && callRow.amountDue > 0,
  } : null;
  return (
    <div className="flex shrink-0 items-center gap-2 sm:gap-3">
      {alerts && <StaffNotifications alerts={alerts} replies={replies} />}
      {tenant && user.role !== "comptable" && <StaffPhone student={callStudent} />}
      <StaffAccountMenu user={user} roleLabel={ROLE_LABELS[user.role] ?? ""} schoolName={tenant?.name ?? "Espace gestion"} schoolInitials={tenant?.logoInitials ?? "EG"} />
    </div>
  );
}

/**
 * Layout of the gérant / assistante space: sidebar from `lg` (« ☰ » reduces it to its icons), top
 * bar + bottom tab bar below. Desktop first (the planning needs width), but every page stays usable
 * on a phone. The page takes the whole width beside the sidebar, up to a 23-inch screen.
 */
export function StaffShell({ children }: { children: ReactNode }) {
  return (
    <div data-space="staff" className="min-h-dvh [--staff-bar-height:calc(3.5rem+env(safe-area-inset-top))] [&_#tdb-alertes]:scroll-mt-20 print:[&>div>aside]:hidden print:[&>div>div]:pl-0!">
      <a
        href="#contenu"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-surface focus:px-4 focus:py-2 focus:font-semibold focus:shadow-raised"
      >
        Aller au contenu
      </a>

      <Suspense fallback={null}>
        <PageMargin />
      </Suspense>
      <SidebarFrame
        iconRail
        brand={
          <Suspense fallback={<TenantBrandSkeleton />}>
            <TenantBrand subtitle="Espace gestion" href="/gestion" />
          </Suspense>
        }
        nav={
          <Suspense fallback={<NavSkeleton />}>
            <SidebarNav />
          </Suspense>
        }
        user={
          <Suspense fallback={<div className="h-13 w-full rounded-xl bg-surface/60" />}>
            <SidebarUser />
          </Suspense>
        }
      >
        <header className="sticky top-0 z-40 bg-canvas/95 pt-[env(safe-area-inset-top)] text-ink backdrop-blur-md print:hidden">
          <div className="flex h-14 items-center gap-1 px-2 sm:gap-3 sm:px-(--page-padding)">
            <div className="min-w-0 shrink-0 max-sm:[&_a>span:last-child]:sr-only lg:hidden">
              <Suspense fallback={<Skeleton className="size-9" />}>
                <TenantBrand href="/gestion" />
              </Suspense>
            </div>
            <div className="ml-auto flex min-w-0 flex-1 items-center justify-end gap-1 sm:gap-2">
              <Suspense fallback={<Skeleton className="h-9 min-w-0 max-w-56 flex-1 rounded-full" />}>
                <GlobalStudentSearchSlot />
              </Suspense>
              <Suspense fallback={<Skeleton className="size-8 rounded-full" />}>
                <HeaderUser />
              </Suspense>
            </div>
          </div>
        </header>

        <main
          id="contenu"
          tabIndex={-1}
          data-premium-layout
          className="w-full overflow-x-clip px-(--page-padding) pt-6 pb-[calc(6rem+env(safe-area-inset-bottom))] outline-none lg:pt-3 lg:pb-4"
        >
          <Suspense fallback={null}>
            <StaffSubscriptionBanner />
          </Suspense>
          <Suspense fallback={<div aria-hidden className="staff-density min-h-96" />}>
            <StaffDensity>{children}</StaffDensity>
          </Suspense>
        </main>
      </SidebarFrame>

      <nav
        aria-label="Navigation principale"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md lg:hidden print:hidden"
      >
        <Suspense fallback={<div className="h-15" />}>
          <TabbarNav />
        </Suspense>
      </nav>
    </div>
  );
}
