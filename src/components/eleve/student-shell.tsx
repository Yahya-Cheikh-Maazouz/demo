import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { ChevronRight, CircleHelp, LogOut } from "lucide-react";
import { SubscriptionBanner } from "@/components/subscription-banner";
import { TenantBrand, TenantBrandSkeleton } from "@/components/tenant-brand";
import { Avatar } from "@/components/ui/avatar";
import { Skeleton } from "@/components/ui/skeleton";
import { logout } from "@/features/auth/logout";
import { getMailbox, getStudentProfile, getTrainingTrack, getUnreadMessagesCount } from "@/lib/api/eleve";
import { SidebarFrame } from "@/components/sidebar-frame";
import { initials } from "@/lib/format";
import { getTenant } from "@/lib/tenant";
import { MobileMenu } from "./mobile-menu";
import { NotificationBell } from "./notification-bell";
import { StudentNav, StudentNavFallback, StudentTabBar, StudentTabBarFallback } from "./student-nav";

/** "Mon parcours" shows for an AAC or CS student (client's PDF, 4.B). */
async function navData() {
  const [unread, track] = await Promise.all([getUnreadMessagesCount(), getTrainingTrack()]);
  return { unread, parcours: track.profile !== "B" };
}

async function SidebarNav() {
  const { unread, parcours } = await navData();
  return <StudentNav variant="sidebar" unread={unread} parcours={parcours} />;
}

async function TabBar() {
  const { unread, parcours } = await navData();
  return <StudentTabBar unread={unread} menu={<MobileMenu unread={unread} parcours={parcours} />} />;
}

/** "Besoin d'aide ?" with the agency's phone number, at the bottom of the sidebar. */
async function HelpLine() {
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
        <span className="block text-sm font-semibold text-ink">Besoin d&apos;aide ?</span>
        <span className="block text-xs tabular-nums">{tenant.phone}</span>
      </span>
    </a>
  );
}

async function Bell() {
  const mailbox = await getMailbox();
  const items = mailbox.received
    .filter((m) => !m.readAt)
    .slice(0, 5)
    .map((m) => ({ id: m.id, title: m.subject, from: m.correspondent.name, at: m.sentAt, href: `/eleve/messagerie?message=${m.id}` }));
  return <NotificationBell items={items} now={mailbox.now} />;
}

/** Avatar, name and licence; links to the profile. */
async function UserChip() {
  const profile = await getStudentProfile();
  return (
    <div className="flex items-center gap-1">
      <Link
        href="/eleve/profil"
        className="flex items-center gap-3 rounded-full border border-line bg-surface py-1 pr-3 pl-1 shadow-card transition-colors hover:bg-subtle sm:rounded-2xl sm:pr-4"
        aria-label={`Mon profil (${profile.firstName} ${profile.lastName})`}
      >
        <Avatar initials={initials(profile.firstName, profile.lastName)} size="sm" solid />
        <span className="hidden min-w-0 sm:block">
          <span className="block truncate text-sm font-semibold text-ink">
            {profile.firstName} {profile.lastName}
          </span>
          <span className="block truncate text-xs text-ink-subtle">{profile.licence}</span>
        </span>
        <ChevronRight className="hidden size-4 text-ink-subtle sm:block" aria-hidden />
      </Link>
    </div>
  );
}

function LogoutButton() {
  return (
    <form action={logout}>
      <button type="submit" className="flex size-11 items-center justify-center rounded-full text-ink-subtle hover:bg-danger-soft hover:text-danger" aria-label="Se déconnecter" title="Se déconnecter">
        <LogOut className="size-5" aria-hidden />
      </button>
    </form>
  );
}

/** Name and logout at the bottom of the sidebar, as in the gestion space; reduced, only the logout stays. */
async function SidebarUser() {
  const person = await getStudentProfile();
  return (
    <div className="flex items-center gap-3 group-data-[collapsed]/sidebar:justify-center">
      <div className="flex min-w-0 flex-1 items-center gap-3 p-1.5 group-data-[collapsed]/sidebar:hidden">
        <Avatar initials={initials(person.firstName, person.lastName)} solid />
        <span className="min-w-0">
          <span className="block truncate text-sm font-semibold text-ink">
            {person.firstName} {person.lastName}
          </span>
          <span className="block truncate text-xs text-ink-muted">{person.licence}</span>
        </span>
      </div>
      <LogoutButton />
    </div>
  );
}

/**
 * Layout of the student space (after the client's reference prototype): light grouped sidebar from
 * `lg` (« ☰ » reduces it to its icons); below `lg` a top bar with the notifications and the profile,
 * and a bottom tab bar + "Menu" on mobile.
 */
export function StudentShell({ children }: { children: ReactNode }) {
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
        brand={
          <Suspense fallback={<TenantBrandSkeleton />}>
            <TenantBrand subtitle="Espace élève" href="/eleve" />
          </Suspense>
        }
        nav={
          <Suspense fallback={<StudentNavFallback variant="sidebar" />}>
            <SidebarNav />
          </Suspense>
        }
        user={
          <div className="space-y-2">
            <Suspense fallback={<div className="h-16 rounded-2xl bg-surface/60" />}>
              <HelpLine />
            </Suspense>
            <Suspense fallback={<div className="h-13 rounded-xl bg-surface/60" />}>
              <SidebarUser />
            </Suspense>
          </div>
        }
      >

        {/* Phone and tablet only: on a computer the sidebar holds the name, the logout and the unread count. */}
        <header className="sticky top-0 z-20 border-b border-line/70 bg-canvas/85 pt-[env(safe-area-inset-top)] backdrop-blur-md lg:hidden">
          <div className="flex h-16 items-center justify-between gap-3 px-4 sm:px-6">
            <div className="min-w-0">
              <Suspense fallback={<TenantBrandSkeleton />}>
                <TenantBrand href="/eleve" />
              </Suspense>
            </div>
            <div className="flex items-center gap-2">
              <Suspense fallback={<Skeleton className="size-11 rounded-full" />}>
                <Bell />
              </Suspense>
              <Suspense fallback={<Skeleton className="h-11 w-11 rounded-full sm:w-48 sm:rounded-2xl" />}>
                <UserChip />
              </Suspense>
            </div>
          </div>
        </header>

        <main
          id="contenu"
          tabIndex={-1}
          data-premium-layout
          className="w-full px-4 pt-4 pb-[calc(6rem+env(safe-area-inset-bottom))] outline-none sm:px-6 lg:px-6 lg:pt-6 lg:pb-12"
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
        <Suspense fallback={<StudentTabBarFallback menu={<MobileMenu unread={0} />} />}>
          <TabBar />
        </Suspense>
      </nav>
    </div>
  );
}
