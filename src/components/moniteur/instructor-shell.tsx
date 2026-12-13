import { Suspense, type ReactNode } from "react";
import { CircleHelp, LogOut } from "lucide-react";
import { SidebarFrame, type SidebarBreakpoint } from "@/components/sidebar-frame";
import { SubscriptionBanner } from "@/components/subscription-banner";
import { TenantBrand, TenantBrandSkeleton } from "@/components/tenant-brand";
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
 * Instructor's name and today's date, at the top right. Also renders the session marker the
 * service worker looks for before keeping a copy of the page (public/moniteur/sw.js): it is only
 * there once the instructor's session has been checked.
 */
async function Identity() {
  const [user, now] = await Promise.all([getInstructorUser(), getNow()]);
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <span hidden data-moniteur-session={user.id} />
      {/* Phones and tablets: the avatar only, the sync badge needs the room (its full words from `sm`). */}
      <span className="hidden min-w-0 text-right lg:block">
        <span className="block truncate text-sm font-bold text-ink">
          {user.firstName} {user.lastName}
        </span>
        <span className="block truncate text-xs text-ink-subtle">{formatDateLong(now)}</span>
        {/* Terrain: the day's vehicle under the name (M9), from the tablet's copy. */}
        <TerrainVehicle className="block truncate text-xs text-ink-subtle tabular-nums" />
      </span>
      <Avatar initials={initials(user.firstName, user.lastName)} size="md" solid />
    </div>
  );
}

function IdentitySkeleton() {
  return (
    <div className="flex items-center gap-2.5">
      <span className="hidden space-y-1.5 lg:block">
        <Skeleton className="ml-auto h-3.5 w-24" />
        <Skeleton className="h-3 w-28" />
      </span>
      <Skeleton className="size-10 rounded-full" />
    </div>
  );
}

/** Instructor and logout, at the bottom of the sidebar. */
async function SidebarUser() {
  const user = await getInstructorUser();
  return (
    <div className="flex items-center gap-3 group-data-[collapsed]/sidebar:justify-center">
      <div className="flex min-w-0 flex-1 items-center gap-3 p-1.5 group-data-[collapsed]/sidebar:hidden">
        <Avatar initials={initials(user.firstName, user.lastName)} solid />
        <span className="min-w-0">
          <span className="block truncate text-sm font-semibold text-ink">
            {user.firstName} {user.lastName}
          </span>
          <span className="block truncate text-xs text-ink-muted">Moniteur</span>
        </span>
      </div>
      <LogoutButton
        label="Se déconnecter"
        tone="dark"
        className="flex size-11 items-center justify-center rounded-full text-ink-subtle hover:bg-danger-soft hover:text-danger"
      >
        <LogOut className="size-5" aria-hidden />
      </LogoutButton>
    </div>
  );
}

/** "Besoin de l'accueil ?" with the agency's phone number. */
async function AgencyLine() {
  const tenant = await getTenant();
  if (!tenant) return null;
  return (
    <a
      href={`tel:${tenant.phone.replace(/\s/g, "")}`}
      title="Appeler l'accueil"
      className="flex items-center gap-3 rounded-2xl bg-surface/70 p-3 text-ink-muted transition-colors hover:bg-surface hover:text-ink group-data-[collapsed]/sidebar:justify-center group-data-[collapsed]/sidebar:p-0"
    >
      <CircleHelp className="size-5 shrink-0 text-brand" aria-hidden />
      <span className="min-w-0 group-data-[collapsed]/sidebar:sr-only">
        <span className="block text-sm font-semibold text-ink">Appeler l&apos;accueil</span>
        <span className="block text-xs tabular-nums">{tenant.phone}</span>
      </span>
    </a>
  );
}

/**
 * Layout of the instructor PWA, phone first (used in the car): top bar with the school, the
 * instructor and the date, a bottom tab bar with big targets and a "Plus" sheet; a light grouped
 * sidebar from `xl` (from `lg` in the Bureau view, a PC): a landscape tablet (1024–1279 px) keeps
 * the whole width for the Terrain screens, with the bottom bar like the client's tablet. Content
 * stays in one comfortable column. Registers the service worker.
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
    <div className="group/shell min-h-dvh">
      <a
        href="#contenu"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-surface focus:px-4 focus:py-2 focus:font-semibold focus:shadow-raised"
      >
        Aller au contenu
      </a>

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
          <div className="space-y-2">
            <Suspense fallback={<div className="h-16 rounded-2xl bg-surface/60" />}>
              <AgencyLine />
            </Suspense>
            <Suspense fallback={<div className="h-14" />}>
              <SidebarUser />
            </Suspense>
          </div>
        }
      >
        <header className="sticky top-0 z-20 border-b border-line/70 bg-canvas/90 pt-[env(safe-area-inset-top)] backdrop-blur-md">
          {/* From `md` the header spans the tablet: the sync badge, « Dernière synchro » and « File d'attente (N) » need the room. */}
          <div className="mx-auto flex h-16 max-w-2xl items-center justify-between gap-3 px-4 sm:px-6 xl:pointer-fine:max-w-none lg:group-has-[[data-bureau]]/shell:max-w-none lg:h-20 lg:px-10">
            <div className="min-w-0 xl:hidden lg:group-has-[[data-bureau]]/shell:hidden">
              <Suspense fallback={<TenantBrandSkeleton />}>
                <TenantBrand href="/moniteur" />
              </Suspense>
            </div>
            <p className="eyebrow hidden xl:block lg:group-has-[[data-bureau]]/shell:block">Espace moniteur</p>
            <div className="flex shrink-0 items-center gap-2 sm:gap-3 group-data-[sidebar-mode=hidden]/sidebar:ml-auto">
              {/* Network / sync state and « File d'attente (N) » (M9); hidden in the Bureau view. */}
              <SyncBadge />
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
          className="mx-auto w-full max-w-2xl px-4 pt-5 pb-[calc(6.5rem+env(safe-area-inset-bottom))] outline-none xl:pointer-fine:max-w-none has-[[data-bureau]]:max-w-none sm:px-6 lg:pt-6 xl:pb-14 lg:has-[[data-bureau]]:px-8 lg:has-[[data-bureau]]:pb-14 xl:has-[[data-bureau]]:px-10"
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
