import { Suspense, type ReactNode } from "react";
import { LogOut } from "lucide-react";
import { PageMargin } from "@/components/page-margin";
import { SidebarFrame, type SidebarBreakpoint } from "@/components/sidebar-frame";
import { SubscriptionBanner } from "@/components/subscription-banner";
import { TenantBrand, TenantBrandSkeleton } from "@/components/tenant-brand";
import { ACCOUNT_MENU_LOGOUT, AccountMenu, CallAgencyButton } from "@/components/top-bar";
import { Avatar } from "@/components/ui/avatar";
import { Skeleton } from "@/components/ui/skeleton";
import { getInstructorUser, getNow, getPendingRequestsCount } from "@/lib/api/moniteur";
import { formatDateLong, initials } from "@/lib/format";
import { getTenant } from "@/lib/tenant";
import { InstallInvite } from "./install-invite";
import { InstructorNav, InstructorNavFallback, InstructorTabBar, InstructorTabBarFallback } from "./instructor-nav";
import { LogoutButton } from "./logout-button";
import { MoreMenu } from "./more-menu";
import { OfflineBanner } from "./offline-banner";
import { ServiceWorkerRegistrar } from "./service-worker";
import { ScheduleConflictNotice } from "./sync/schedule-conflict-notice";
import { SyncBadge } from "./sync/sync-badge";
import { SyncMount } from "./sync/sync-mount";
import { TerrainVehicle } from "./sync/terrain-vehicle";
import { EntryView } from "./entry-view";

async function SidebarNav() {
  const pending = await getPendingRequestsCount();
  return <InstructorNav variant="sidebar" pending={pending} />;
}

async function TabBar() {
  const [pending, tenant] = await Promise.all([getPendingRequestsCount(), getTenant()]);
  return <InstructorTabBar pending={pending} menu={<MoreMenu pending={pending} agencyPhone={tenant?.phone ?? null} />} />;
}

/**
 * Account menu of the top bar (name, today's date, the day's vehicle, logout), as in the staff space.
 * Also renders the session marker the service worker looks for before keeping a copy of the page
 * (public/moniteur/sw.js): it is only there once the instructor's session has been checked.
 */
async function Identity() {
  const [user, now, tenant] = await Promise.all([getInstructorUser(), getNow(), getTenant()]);
  return (
    <>
      <span hidden data-moniteur-session={user.id} />
      <AccountMenu
        name={`${user.firstName} ${user.lastName}`}
        initials={initials(user.firstName, user.lastName)}
        role="Moniteur"
        nameFrom="xl"
        subtitle={
          <>
            {formatDateLong(now)}
            {/* Terrain: the day's vehicle under the name (M9), from the tablet's copy. */}
            <TerrainVehicle className="block truncate tabular-nums" />
          </>
        }
        home={tenant ? { href: "/moniteur", label: tenant.name, initials: tenant.logoInitials } : undefined}
        logoutControl={
          // The instructor's own logout: it clears the offline copy and warns about unsent actions.
          <LogoutButton label="Se déconnecter" className={ACCOUNT_MENU_LOGOUT}>
            <LogOut className="size-4" aria-hidden />
            Se déconnecter
          </LogoutButton>
        }
      />
    </>
  );
}

function IdentitySkeleton() {
  return (
    <div className="flex items-center gap-2.5">
      <span className="hidden space-y-1.5 lg:block">
        <Skeleton className="ml-auto h-3.5 w-24" />
        <Skeleton className="h-3 w-28" />
      </span>
      <Skeleton className="size-(--button-height) rounded-full" />
    </div>
  );
}

/** Avatar and name at the bottom of the sidebar, as in the staff space; logout lives in the top bar. */
async function SidebarUser() {
  const user = await getInstructorUser();
  return (
    <div className="flex min-w-0 items-center gap-3 p-1.5 group-data-[collapsed]/sidebar:justify-center group-data-[collapsed]/sidebar:gap-0 group-data-[collapsed]/sidebar:p-0">
      <Avatar initials={initials(user.firstName, user.lastName)} solid />
      <span className="min-w-0 group-data-[collapsed]/sidebar:hidden">
        <span className="block truncate text-sm font-semibold text-ink">
          {user.firstName} {user.lastName}
        </span>
        <span className="block truncate text-xs text-ink-muted">Moniteur</span>
      </span>
    </div>
  );
}

/**
 * Layout of the instructor PWA, phone first (used in the car): top bar with the school, the
 * instructor and the date, a bottom tab bar with big targets and a "Plus" sheet; a light grouped
 * sidebar from `xl` (from `lg` in the Bureau view, a PC): a landscape tablet (1024–1279 px) keeps
 * the whole width for the Terrain screens, with the bottom bar like the client's tablet. Content
 * takes the width of the screen from `md`. Registers the service worker.
 */
/** The Bureau view (marker in its static frame) keeps the sidebar from `lg`, the Terrain view from `xl`. */
const SIDEBAR_FROM_XL_OR_BUREAU: SidebarBreakpoint = {
  show: "xl:flex lg:group-has-[[data-bureau]]/shell:flex",
  hide: "xl:hidden lg:group-has-[[data-bureau]]/shell:hidden",
  toggle: "xl:flex lg:group-has-[[data-bureau]]/shell:flex",
  pad: "xl:pl-64 lg:group-has-[[data-bureau]]/shell:pl-64",
  railPad: "xl:pl-[4.5rem] lg:group-has-[[data-bureau]]/shell:pl-[4.5rem]",
};

export function InstructorShell({ children }: { children: ReactNode }) {
  // `group/shell` + `has-[[data-bureau]]`: the Bureau view (marker in its static frame) keeps the sidebar from `lg`.
  return (
    <div data-dense-pc className="group/shell min-h-dvh">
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
        breakpoint={SIDEBAR_FROM_XL_OR_BUREAU}
        hiddenContentPad="lg:pt-16"
        brand={
          <Suspense fallback={<TenantBrandSkeleton />}>
            <TenantBrand subtitle="Espace moniteur" href="/moniteur" />
          </Suspense>
        }
        nav={
          <Suspense fallback={<InstructorNavFallback variant="sidebar" />}>
            <SidebarNav />
          </Suspense>
        }
        user={
          <Suspense fallback={<div className="h-13 w-full rounded-xl bg-surface/60" />}>
            <SidebarUser />
          </Suspense>
        }
      >
        <header className="sticky top-0 z-20 bg-canvas/90 pt-[env(safe-area-inset-top)] backdrop-blur-md">
          {/* From `md` the header spans the tablet: the sync badge, « Dernière synchro » and « File d'attente (N) » need the room. */}
          <div className="mx-auto flex h-16 max-w-2xl items-center justify-between gap-3 px-(--page-padding) md:max-w-none lg:h-20 lg:pointer-fine:h-14">
            <div className="min-w-0 max-sm:[&_a>span:last-child]:sr-only xl:hidden lg:group-has-[[data-bureau]]/shell:hidden">
              <Suspense fallback={<TenantBrandSkeleton />}>
                <TenantBrand href="/moniteur" />
              </Suspense>
            </div>
            <p data-space-name="" className="eyebrow hidden xl:block lg:group-has-[[data-bureau]]/shell:block">Espace moniteur</p>
            <div className="flex shrink-0 items-center gap-2 sm:gap-3 group-data-[sidebar-mode=hidden]/sidebar:ml-auto">
              {/* Network / sync state and « File d'attente (N) » (M9); hidden in the Bureau view. */}
              <SyncBadge />
              {/* From `sm` the header is one narrow column with the sync badge's full words: the call shows on a phone, and where the header is wide (computer, Bureau). */}
              <div className="contents sm:hidden xl:pointer-fine:contents lg:group-has-[[data-bureau]]/shell:contents">
                <Suspense fallback={<Skeleton className="size-(--button-height) rounded-xl" />}>
                  <CallAgencyButton />
                </Suspense>
              </div>
              <Suspense fallback={<IdentitySkeleton />}>
                <Identity />
              </Suspense>
            </div>
          </div>
          <OfflineBanner />
        </header>

        <main
          id="contenu"
          tabIndex={-1}
          data-premium-layout
          className="mx-auto w-full max-w-2xl px-(--page-padding) pt-5 pb-[calc(6.5rem+env(safe-area-inset-bottom))] outline-none md:max-w-none lg:pt-6 xl:pb-6 lg:pointer-fine:pt-3 lg:has-[[data-bureau]]:pb-6"
        >
          <Suspense fallback={null}>
            <SubscriptionBanner />
          </Suspense>
          <InstallInvite />
          {/* « Vue Bureau / Vue Terrain » (M1): a PC entering the space opens the Bureau. */}
          <Suspense fallback={null}>
            <EntryView />
          </Suspense>
          {/* A lesson the office changed while the tablet was offline: confirm or remove the entries. */}
          <ScheduleConflictNotice />
          {children}
        </main>
      </SidebarFrame>

      <nav
        aria-label="Navigation principale"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md xl:hidden lg:group-has-[[data-bureau]]/shell:hidden"
      >
        <Suspense fallback={<InstructorTabBarFallback menu={<MoreMenu pending={0} agencyPhone={null} />} />}>
          <TabBar />
        </Suspense>
      </nav>

      <Suspense fallback={null}>
        <ServiceWorkerRegistrar />
      </Suspense>
      {/* Offline-first engine of the Terrain view (local copy, sync queue): src/lib/offline. */}
      <Suspense fallback={null}>
        <SyncMount />
      </Suspense>
    </div>
  );
}
