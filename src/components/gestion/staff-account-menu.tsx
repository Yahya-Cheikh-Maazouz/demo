import Link from "next/link";
import {
  Building2,
  ChevronDown,
  LogOut,
  Settings2,
  Tags,
  UsersRound,
  type LucideIcon,
} from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { logout } from "@/features/auth/logout";
import { initials } from "@/lib/format";
import { can } from "@/lib/permissions";
import type { Permission, User } from "@/lib/types";

type AccountLink = { label: string; href: string; icon: LucideIcon; visible: boolean };

/** Account and workspace navigation in the staff header. */
export function StaffAccountMenu({ user, schoolName, schoolInitials }: { user: User; schoolName: string; schoolInitials: string }) {
  const name = `${user.firstName} ${user.lastName}`;
  const settingsPermissions: Permission[] = ["identite.gerer", "tarifs.gerer", "regles.gerer", "equipe.gerer", "abonnement.gerer"];
  const settingsLinks: AccountLink[] = [
    { label: "Bureaux", href: "/gestion/reglages?section=lieux", icon: Building2, visible: can(user, "regles.gerer") },
    { label: "Équipe", href: "/gestion/reglages?section=droits", icon: UsersRound, visible: can(user, "equipe.gerer") },
    { label: "Offres & tarifs", href: "/gestion/reglages?section=facturation#formules", icon: Tags, visible: can(user, "tarifs.gerer") },
    {
      label: "Réglages",
      href: "/gestion/reglages",
      icon: Settings2,
      visible: settingsPermissions.some((permission) => can(user, permission)),
    },
  ];
  const links = settingsLinks.filter((item) => item.visible);

  return (
    <details className="group relative">
      <summary
        aria-label={`Menu du compte de ${name}`}
        title="Mon compte"
        className="flex min-h-(--button-height) cursor-pointer list-none items-center gap-2 rounded-xl px-1.5 text-left transition-colors hover:bg-subtle focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/20 [&::-webkit-details-marker]:hidden sm:gap-2.5 sm:px-2"
      >
        <span className="hidden min-w-0 text-right sm:block">
          <span className="block max-w-36 truncate text-sm font-semibold text-ink">{name}</span>
          <span className="block text-xs text-ink-muted">{user.role === "gerant" ? "Gérant" : "Assistante"}</span>
        </span>
        <Avatar initials={initials(user.firstName, user.lastName)} size="sm" solid />
        <ChevronDown className="hidden size-3.5 shrink-0 text-ink-subtle transition-transform group-open:rotate-180 sm:block" aria-hidden />
      </summary>

      <div className="invisible absolute top-full right-0 z-50 mt-2 w-[min(19rem,calc(100vw-1rem))] origin-top-right overflow-hidden rounded-2xl border border-line bg-surface opacity-0 shadow-raised transition-[opacity,translate,visibility] duration-150 starting:-translate-y-1 group-open:visible group-open:translate-y-0 group-open:opacity-100">
        <div className="flex items-center gap-2.5 border-b border-line bg-subtle/45 px-3 py-3">
          <Avatar initials={initials(user.firstName, user.lastName)} size="md" solid />
          <span className="min-w-0">
            <span className="block truncate text-sm font-bold text-ink">{name}</span>
            <span className="block truncate text-xs text-ink-muted">{user.role === "gerant" ? "Gérant" : "Assistante"} · {user.email}</span>
          </span>
        </div>

        <nav aria-label="Menu du compte" className="p-1.5">
          <Link href="/gestion" className="flex min-h-(--button-height) items-center gap-2.5 rounded-xl px-2.5 text-sm font-semibold text-brand transition-colors hover:bg-brand-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/30">
            <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-brand text-[10px] font-bold text-on-brand">{schoolInitials}</span>
            <span className="truncate">{schoolName}</span>
          </Link>

          {links.length > 0 && <div className="my-1.5 border-t border-line" />}
          {links.map(({ label, href, icon: Icon }) => (
            <Link key={label} href={href} className="flex min-h-(--button-height) items-center gap-2.5 rounded-xl px-2.5 text-sm font-medium text-ink-muted transition-colors hover:bg-subtle hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/30">
              <Icon className="size-4 shrink-0" aria-hidden />
              {label}
            </Link>
          ))}
        </nav>

        <div className="border-t border-line p-1.5">
          <form action={logout}>
            <button type="submit" className="flex min-h-(--button-height) w-full items-center gap-2.5 rounded-xl px-2.5 text-sm font-medium text-danger transition-colors hover:bg-danger-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-danger/30">
              <LogOut className="size-4" aria-hidden />
              Se déconnecter
            </button>
          </form>
        </div>
      </div>
    </details>
  );
}
