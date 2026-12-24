import { Suspense, type ReactNode } from "react";
import { UserRound } from "lucide-react";
import { SubscriptionBanner } from "@/components/subscription-banner";
import { AccountMenu, CallAgencyButton } from "@/components/top-bar";
import { TenantBrand, TenantBrandSkeleton } from "@/components/tenant-brand";
import { Avatar } from "@/components/ui/avatar";
import { Skeleton } from "@/components/ui/skeleton";
import { getPageAccount } from "@/features/parent/data";
import { SidebarFrame } from "@/components/sidebar-frame";
import { initials } from "@/lib/format";
import { getTenant } from "@/lib/tenant";
import { FollowedChild, FollowedChildCard } from "./child-switcher";
import { ParentMobileMenu } from "./mobile-menu";
import { ParentNav, ParentNavFallback, ParentTabBar, ParentTabBarFallback } from "./parent-nav";

/** "Vous suivez": the child shown in the space, with the switcher when there are several. */
async function SidebarChild() {
  const { children } = await getPageAccount();
  if (children.length === 0) return null;
  return (
    <Suspense fallback={<FollowedChildCard child={children[0]} variant="sidebar" />}>
      <FollowedChild linked={children} variant="sidebar" />
    </Suspense>
  );
}

/** Child switcher of the top bar, only for parents of several children. */
async function HeaderChild() {
  const { children } = await getPageAccount();
  if (children.length < 2) return null;
  return (
    <Suspense fallback={<Skeleton className="h-(--button-height) w-28 rounded-full" />}>
      <FollowedChild linked={children} variant="header" />
    </Suspense>
  );
}

/** Sidebar links; they keep ?enfant= only for a linked child. */
async function SidebarNav() {
  const { children } = await getPageAccount();
  return <ParentNav variant="sidebar" linked={children.map((c) => c.id)} />;
}

/** Mobile tab bar and its "Menu" sheet. */
async function TabBar() {
  const { children } = await getPageAccount();
  const linked = children.map((c) => c.id);
  return <ParentTabBar linked={linked} menu={<ParentMobileMenu linked={linked} />} />;
}

/** Account menu of the top bar, limited to what a parent may open. */
async function ParentAccount() {
  const [account, tenant] = await Promise.all([getPageAccount(), getTenant()]);
  return (
    <AccountMenu
      name={`${account.firstName} ${account.lastName}`}
      initials={initials(account.firstName, account.lastName)}
      role="Représentant légal"
      home={tenant ? { href: "/parent", label: tenant.name, initials: tenant.logoInitials } : undefined}
      links={[{ label: "Mon profil", href: "/parent/profil", icon: UserRound }]}
    />
  );
}

/** Avatar and name at the bottom of the sidebar, as in the staff space; logout lives in the top bar. */
async function SidebarUser() {
  const person = await getPageAccount();
  return (
    <div className="flex min-w-0 items-center gap-3 p-1.5 group-data-[collapsed]/sidebar:justify-center group-data-[collapsed]/sidebar:gap-0 group-data-[collapsed]/sidebar:p-0">
      <Avatar initials={initials(person.firstName, person.lastName)} solid />
      <span className="min-w-0 group-data-[collapsed]/sidebar:hidden">
        <span className="block truncate text-sm font-semibold text-ink">
          {person.firstName} {person.lastName}
        </span>
        <span className="block truncate text-xs text-ink-muted">Représentant légal</span>
      </span>
    </div>
  );
}

/**
 * Layout of the parent space, after the student space: light grouped sidebar from `lg` (with the
 * followed child; « ☰ » reduces it to its icons), a top bar on every size as in the staff space (child switcher,
 * call to the agency, account menu with the logout), and a bottom tab bar + "Menu" on mobile.
 */
export function ParentShell({ children }: { children: ReactNode }) {
  return (
    <div data-dense className="min-h-dvh">
      <a
        href="#contenu"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-surface focus:px-4 focus:py-2 focus:font-semibold focus:shadow-raised"
      >
        Aller au contenu
      </a>

      <SidebarFrame
        iconRail
        brand={
          <Suspense fallback={<TenantBrandSkeleton />}>
            <TenantBrand subtitle="Espace parent" href="/parent" />
          </Suspense>
        }
        nav={
          <>
            {/* Reduced sidebar: the child switcher of the top bar stays. */}
            <div className="pb-4 group-data-[collapsed]/sidebar:hidden">
              <Suspense fallback={<div className="h-[5.5rem] rounded-2xl bg-surface/60" />}>
                <SidebarChild />
              </Suspense>
            </div>
            <Suspense fallback={<ParentNavFallback variant="sidebar" />}>
              <SidebarNav />
            </Suspense>
          </>
        }
        user={
          <Suspense fallback={<div className="h-13 w-full rounded-xl bg-surface/60" />}>
            <SidebarUser />
          </Suspense>
        }
      >
        <header className="sticky top-0 z-40 bg-canvas/95 pt-[env(safe-area-inset-top)] text-ink backdrop-blur-md print:hidden">
          <div className="flex h-14 items-center gap-2 px-(--page-padding) sm:gap-3">
            <div className="min-w-0 lg:hidden">
              <Suspense fallback={<TenantBrandSkeleton />}>
                <TenantBrand href="/parent" />
              </Suspense>
            </div>
            <div className="ml-auto flex shrink-0 items-center gap-1 sm:gap-2">
              <Suspense fallback={null}>
                <HeaderChild />
              </Suspense>
              <Suspense fallback={<Skeleton className="size-(--button-height) rounded-xl" />}>
                <CallAgencyButton />
              </Suspense>
              <Suspense fallback={<Skeleton className="h-(--button-height) w-11 rounded-xl sm:w-48" />}>
                <ParentAccount />
              </Suspense>
            </div>
          </div>
        </header>

        <main
          id="contenu"
          tabIndex={-1}
          data-premium-layout
          className="staff-density w-full px-(--page-padding) pt-4 pb-[calc(6rem+env(safe-area-inset-bottom))] outline-none lg:pt-3 lg:pb-4"
        >
          <Suspense fallback={null}>
            <SubscriptionBanner />
          </Suspense>
          {children}
        </main>
      </SidebarFrame>

      <nav
        aria-label="Navigation principale"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md lg:hidden"
      >
        <Suspense fallback={<ParentTabBarFallback menu={<ParentMobileMenu linked={[]} />} />}>
          <TabBar />
        </Suspense>
      </nav>
    </div>
  );
}
