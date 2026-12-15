import { Suspense, type ReactNode } from "react";
import { ShieldCheck } from "lucide-react";
import { AccountMenu } from "@/components/top-bar";
import { Avatar } from "@/components/ui/avatar";
import { Skeleton } from "@/components/ui/skeleton";
import { getSuperAdmin } from "@/lib/api/admin";
import { initials } from "@/lib/format";
import { SidebarFrame } from "@/components/sidebar-frame";
import { AdminNav, AdminNavFallback } from "./admin-nav";
import { PlatformBrand } from "./platform-brand";

/** Avatar and name at the bottom of the sidebar, as in the staff space; logout lives in the top bar. */
async function SidebarUser() {
  const user = await getSuperAdmin();
  return (
    <div className="flex min-w-0 items-center gap-3 p-1.5 group-data-[collapsed]/sidebar:justify-center group-data-[collapsed]/sidebar:gap-0 group-data-[collapsed]/sidebar:p-0">
      <Avatar initials={initials(user.firstName, user.lastName)} solid />
      <span className="min-w-0 group-data-[collapsed]/sidebar:hidden">
        <span className="block truncate text-sm font-semibold text-ink">
          {user.firstName} {user.lastName}
        </span>
        <span className="block truncate text-xs text-ink-muted">Super-admin</span>
      </span>
    </div>
  );
}

/** Account menu of the top bar: the platform has no school or phone line, only the logout. */
async function AdminAccount() {
  const user = await getSuperAdmin();
  return <AccountMenu name={`${user.firstName} ${user.lastName}`} initials={initials(user.firstName, user.lastName)} role="Super-admin" />;
}

/**
 * Layout of the platform back-office (super-admin), after the client's reference prototype: light
 * sidebar labelled "Plateforme" from `lg` (« ☰ » reduces it to its icons), a top bar on every size as in the staff space
 * (account menu with the logout) and a bottom tab bar on a phone. Desktop
 * first (tables), but every page stays usable at 390 px.
 */
export function AdminShell({ children }: { children: ReactNode }) {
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
        brand={<PlatformBrand subtitle="Back-office" href="/admin" />}
        nav={
          <Suspense fallback={<AdminNavFallback variant="sidebar" />}>
            <AdminNav variant="sidebar" />
          </Suspense>
        }
        user={
          <div className="space-y-3">
            <p className="flex gap-3 rounded-2xl bg-surface/70 p-3 text-xs text-ink-muted group-data-[collapsed]/sidebar:hidden">
              <ShieldCheck className="size-5 shrink-0 text-brand" aria-hidden />
              <span>
                Chiffres d&apos;usage uniquement : le contenu des auto-écoles (élèves, paiements) n&apos;est jamais
                visible ici.
              </span>
            </p>
            <Suspense fallback={<div className="h-13 w-full rounded-xl bg-surface/60" />}>
              <SidebarUser />
            </Suspense>
          </div>
        }
      >
        <header className="sticky top-0 z-40 border-b border-line bg-canvas/95 pt-[env(safe-area-inset-top)] text-ink backdrop-blur-md print:hidden">
          <div className="flex h-14 items-center gap-2 px-4 sm:gap-3 sm:px-6">
            <div className="min-w-0 lg:hidden">
              <PlatformBrand href="/admin" subtitle="Back-office" />
            </div>
            <div className="ml-auto flex shrink-0 items-center">
              <Suspense fallback={<Skeleton className="h-11 w-11 rounded-xl sm:w-48" />}>
                <AdminAccount />
              </Suspense>
            </div>
          </div>
        </header>

        <main
          id="contenu"
          tabIndex={-1}
          data-premium-layout
          className="staff-density w-full px-4 pt-6 pb-[calc(6rem+env(safe-area-inset-bottom))] outline-none sm:px-6 lg:px-6 lg:pt-3 lg:pb-10"
        >
          {children}
        </main>
      </SidebarFrame>

      <nav
        aria-label="Navigation principale"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md lg:hidden"
      >
        <Suspense fallback={<AdminNavFallback variant="tabbar" />}>
          <AdminNav variant="tabbar" />
        </Suspense>
      </nav>
    </div>
  );
}
