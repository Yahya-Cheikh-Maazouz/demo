import { Suspense, type ReactNode } from "react";
import { UserRound } from "lucide-react";
import { SubscriptionBanner } from "@/components/subscription-banner";
import { AccountMenu, CallAgencyButton } from "@/components/top-bar";
import { TenantBrand, TenantBrandSkeleton } from "@/components/tenant-brand";
import { Avatar } from "@/components/ui/avatar";
import { Skeleton } from "@/components/ui/skeleton";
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

async function Bell() {
  const mailbox = await getMailbox();
  const items = mailbox.received
    .filter((m) => !m.readAt)
    .slice(0, 5)
    .map((m) => ({ id: m.id, title: m.subject, from: m.correspondent.name, at: m.sentAt, href: `/eleve/messagerie?message=${m.id}` }));
  return <NotificationBell items={items} now={mailbox.now} />;
}

/** Account menu of the top bar, limited to what a student may open. */
async function StudentAccount() {
  const [profile, tenant] = await Promise.all([getStudentProfile(), getTenant()]);
  return (
    <AccountMenu
      name={`${profile.firstName} ${profile.lastName}`}
      initials={initials(profile.firstName, profile.lastName)}
      role={`Élève · ${profile.licence}`}
      subtitle={profile.licence}
      home={tenant ? { href: "/eleve", label: tenant.name, initials: tenant.logoInitials } : undefined}
      links={[{ label: "Mon profil", href: "/eleve/profil", icon: UserRound }]}
    />
  );
}

/** Avatar and name at the bottom of the sidebar, as in the staff space; logout lives in the top bar. */
async function SidebarUser() {
  const person = await getStudentProfile();
  return (
    <div className="flex min-w-0 items-center gap-3 p-1.5 group-data-[collapsed]/sidebar:justify-center group-data-[collapsed]/sidebar:gap-0 group-data-[collapsed]/sidebar:p-0">
      <Avatar initials={initials(person.firstName, person.lastName)} solid />
      <span className="min-w-0 group-data-[collapsed]/sidebar:hidden">
        <span className="block truncate text-sm font-semibold text-ink">
          {person.firstName} {person.lastName}
        </span>
        <span className="block truncate text-xs text-ink-muted">{person.licence}</span>
      </span>
    </div>
  );
}

/**
 * Layout of the student space (after the client's reference prototype): light grouped sidebar from
 * `lg` (« ☰ » reduces it to its icons); a top bar on every size, as in the staff space, with the
 * notifications, the call to the agency and the account menu (logout); a bottom tab bar + "Menu" on mobile.
 */
export function StudentShell({ children }: { children: ReactNode }) {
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
            <TenantBrand subtitle="Espace élève" href="/eleve" />
          </Suspense>
        }
        nav={
          <Suspense fallback={<StudentNavFallback variant="sidebar" />}>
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
          <div className="flex h-14 items-center gap-2 px-(--page-padding) sm:gap-3">
            <div className="min-w-0 lg:hidden">
              <Suspense fallback={<TenantBrandSkeleton />}>
                <TenantBrand href="/eleve" />
              </Suspense>
            </div>
            <div className="ml-auto flex shrink-0 items-center gap-1 sm:gap-2">
              <Suspense fallback={<Skeleton className="size-(--button-height) rounded-xl" />}>
                <Bell />
              </Suspense>
              <Suspense fallback={<Skeleton className="size-(--button-height) rounded-xl" />}>
                <CallAgencyButton />
              </Suspense>
              <Suspense fallback={<Skeleton className="h-(--button-height) w-11 rounded-xl sm:w-48" />}>
                <StudentAccount />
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
        <Suspense fallback={<StudentTabBarFallback menu={<MobileMenu unread={0} />} />}>
          <TabBar />
        </Suspense>
      </nav>
    </div>
  );
}
