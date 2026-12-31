import Link from "next/link";
import type { ReactNode } from "react";
import { ChevronDown, LogOut, Phone, type LucideIcon } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { logout } from "@/features/auth/logout";
import { getTenant } from "@/lib/tenant";

/** Row of the account menu; the instructor space reuses it for its own logout control. */
export const ACCOUNT_MENU_ITEM =
  "flex min-h-10 w-full items-center gap-2.5 rounded-xl px-2.5 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2";
export const ACCOUNT_MENU_LOGOUT = `${ACCOUNT_MENU_ITEM} font-medium text-danger hover:bg-danger-soft focus-visible:ring-danger/30`;

/** A direct call to the agency's front desk, in the top bar of the student, parent and instructor spaces. */
export async function CallAgencyButton() {
  const tenant = await getTenant();
  if (!tenant) return null;
  return (
    <a
      href={`tel:${tenant.phone.replace(/\s/g, "")}`}
      aria-label={`Appeler l'auto-école (${tenant.phone})`}
      title={`Appeler l'auto-école · ${tenant.phone}`}
      className="flex size-(--button-height) shrink-0 items-center justify-center rounded-xl text-brand transition-colors hover:bg-subtle focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/20"
    >
      <Phone className="size-6" strokeWidth={1.9} aria-hidden />
    </a>
  );
}

type AccountMenuProps = {
  name: string;
  initials: string;
  /** Second line of the menu's header, e.g. « Élève · B · Boîte manuelle ». */
  role: string;
  /** Line under the name in the bar; the role when left out. */
  subtitle?: ReactNode;
  home?: { href: string; label: string; initials: string };
  links?: { label: string; href: string; icon: LucideIcon }[];
  /** A space with its own logout (the instructor's clears the offline copy) passes it here. */
  logoutControl?: ReactNode;
  /** Width from which the name shows next to the avatar; the instructor's tablet needs the room for its sync badge. */
  nameFrom?: "sm" | "lg" | "xl";
};

/** Account menu of the top bar, after the staff one: who is signed in, what the role may open, and logout. */
export function AccountMenu({ name, initials, role, subtitle, home, links = [], logoutControl, nameFrom = "sm" }: AccountMenuProps) {
  return (
    <details className="group relative">
      <summary
        aria-label={`Menu du compte de ${name}`}
        title="Mon compte"
        className="flex min-h-(--button-height) cursor-pointer list-none items-center gap-2 rounded-xl px-1.5 text-left transition-colors hover:bg-subtle focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/20 [&::-webkit-details-marker]:hidden sm:gap-2.5 sm:px-2"
      >
        <span className={`hidden min-w-0 text-right ${{ sm: "sm:block", lg: "lg:block", xl: "xl:block" }[nameFrom]}`}>
          <span className="block max-w-40 truncate text-sm font-semibold text-ink">{name}</span>
          <span className="block max-w-40 truncate text-xs text-ink-muted">{subtitle ?? role}</span>
        </span>
        <Avatar initials={initials} size="sm" solid />
        <ChevronDown className="hidden size-3.5 shrink-0 text-ink-subtle transition-transform group-open:rotate-180 sm:block" aria-hidden />
      </summary>

      <div className="invisible absolute top-full right-0 z-50 mt-2 w-[min(19rem,calc(100vw-1rem))] origin-top-right max-h-[calc(100dvh-4.5rem)] overflow-y-auto rounded-2xl border border-line bg-surface opacity-0 shadow-raised transition-[opacity,translate,visibility] duration-150 starting:-translate-y-1 group-open:visible group-open:translate-y-0 group-open:opacity-100">
        <div className="flex items-center gap-2.5 border-b border-line bg-subtle/45 px-3 py-3">
          <Avatar initials={initials} size="md" solid />
          <span className="min-w-0">
            <span className="block truncate text-sm font-bold text-ink">{name}</span>
            <span className="block truncate text-xs text-ink-muted">{role}</span>
          </span>
        </div>

        {(home || links.length > 0) && (
          <nav aria-label="Menu du compte" className="p-1.5">
            {home && (
              <Link href={home.href} className={`${ACCOUNT_MENU_ITEM} font-semibold text-brand hover:bg-brand-soft focus-visible:ring-brand/30`}>
                <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-brand text-[10px] font-bold text-on-brand">{home.initials}</span>
                <span className="truncate">{home.label}</span>
              </Link>
            )}
            {links.map(({ label, href, icon: Icon }) => (
              <Link key={href} href={href} className={`${ACCOUNT_MENU_ITEM} font-medium text-ink-muted hover:bg-subtle hover:text-ink focus-visible:ring-brand/30`}>
                <Icon className="size-4 shrink-0" aria-hidden />
                {label}
              </Link>
            ))}
          </nav>
        )}

        <div className="border-t border-line p-1.5">
          {logoutControl ?? (
            <form action={logout}>
              <button type="submit" className={ACCOUNT_MENU_LOGOUT}>
                <LogOut className="size-4" aria-hidden />
                Se déconnecter
              </button>
            </form>
          )}
        </div>
      </div>
    </details>
  );
}
