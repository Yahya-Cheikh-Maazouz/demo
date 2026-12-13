import { Suspense, type ReactNode } from "react";
import { LogOut, ShieldCheck } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Skeleton } from "@/components/ui/skeleton";
import { logout } from "@/features/auth/logout";
import { getSuperAdmin } from "@/lib/api/admin";
import { initials } from "@/lib/format";
import { SidebarFrame } from "@/components/sidebar-frame";
import { AdminNav, AdminNavFallback } from "./admin-nav";
import { PlatformBrand } from "./platform-brand";

function LogoutButton() {
  return (
    <form action={logout}>
      <button
        type="submit"
        className="flex size-11 items-center justify-center rounded-full text-ink-subtle hover:bg-danger-soft hover:text-danger"
        aria-label="Se déconnecter"
        title="Se déconnecter"
      >
        <LogOut className="size-5" aria-hidden />
      </button>
    </form>
  );
}

async function SidebarUser() {
  const user = await getSuperAdmin();
  return (
    <div className="flex items-center gap-3 group-data-[collapsed]/sidebar:justify-center">
      <div className="flex min-w-0 flex-1 items-center gap-3 p-1.5 group-data-[collapsed]/sidebar:hidden">
        <Avatar initials={initials(user.firstName, user.lastName)} solid />
        <span className="min-w-0">
          <span className="block truncate text-sm font-semibold text-ink">
            {user.firstName} {user.lastName}
          </span>
          <span className="block truncate text-xs text-ink-muted">Super-admin</span>
        </span>
      </div>
      <LogoutButton />
    </div>
  );
}

async function HeaderUser() {
  const user = await getSuperAdmin();
  return (
    <div className="flex items-center gap-1">
      <span className="hidden text-right sm:block">
        <span className="block text-sm font-semibold text-ink">
          {user.firstName} {user.lastName}
        </span>
        <span className="block text-xs text-ink-subtle">Super-admin</span>
      </span>
      <Avatar initials={initials(user.firstName, user.lastName)} size="sm" solid className="ml-2" />
      <LogoutButton />
    </div>
  );
}

/**
 * Layout of the platform back-office (super-admin), after the client's reference prototype: light
 * sidebar labelled "Plateforme" from `lg` (« ☰ » reduces it to its icons), a top bar and a bottom tab bar on a phone. Desktop
 * first (tables), but every page stays usable at 390 px.
 */
export function AdminShell({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-dvh">
      <a
        href="#contenu"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-surface focus:px-4 focus:py-2 focus:font-semibold focus:shadow-raised"
      >
        Aller au contenu
      </a>

      <SidebarFrame
        iconRail
        hiddenContentPad="lg:pt-16"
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
        <header className="sticky top-0 z-20 border-b border-line/70 bg-canvas/85 pt-[env(safe-area-inset-top)] backdrop-blur-md lg:hidden">
          <div className="flex h-16 w-full items-center justify-between gap-3 px-4 sm:px-6">
            <PlatformBrand href="/admin" subtitle="Back-office" />
            <Suspense fallback={<Skeleton className="size-11 rounded-full sm:w-48 sm:rounded-2xl" />}>
              <HeaderUser />
            </Suspense>
          </div>
        </header>

        <main
          id="contenu"
          tabIndex={-1}
          data-premium-layout
          className="w-full px-4 pt-6 pb-[calc(6rem+env(safe-area-inset-bottom))] outline-none sm:px-6 lg:px-6 lg:pt-6 lg:pb-12"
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
