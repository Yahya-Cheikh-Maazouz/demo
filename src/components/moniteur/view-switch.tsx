"use client";

// « Vue Bureau / Vue Terrain » (client feedback of 23 Nov 2026, M1): one instructor account, two
// views of the same space. Terrain = /moniteur (tablet / phone, the PWA's start_url, touch first),
// Bureau = /moniteur/bureau (PC, 4 tabs). The choice is remembered on the device in a cookie: a UI
// preference only (never a token nor personal data). Rights do not change with the view: the API
// checks every call.

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useId, useState, useSyncExternalStore } from "react";
import { Monitor, TabletSmartphone, type LucideIcon } from "lucide-react";
import { buttonStyles } from "@/components/ui/button";
import { cn } from "@/lib/cn";

export type InstructorView = "bureau" | "terrain";

/** Cookie of the preferred view on this device. */
export const VIEW_COOKIE = "ae_vue_moniteur";
const VIEW_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

export const TERRAIN_HOME = "/moniteur";
export const BUREAU_HOME = "/moniteur/bureau";

export const isBureauPath = (pathname: string) => pathname === BUREAU_HOME || pathname.startsWith(`${BUREAU_HOME}/`);
export const viewOfPath = (pathname: string): InstructorView => (isBureauPath(pathname) ? "bureau" : "terrain");

/** The view chosen on this device, or null when none was chosen yet. */
export function readViewPreference(): InstructorView | null {
  const match = document.cookie.match(new RegExp(`(?:^|;\\s*)${VIEW_COOKIE}=(bureau|terrain)(?:;|$)`));
  return match ? (match[1] as InstructorView) : null;
}

export function writeViewPreference(view: InstructorView) {
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${VIEW_COOKIE}=${view}; Path=/; Max-Age=${VIEW_COOKIE_MAX_AGE}; SameSite=Lax${secure}`;
}

const VIEWS: Array<{ view: InstructorView; href: string; label: string; device: string; icon: LucideIcon }> = [
  { view: "bureau", href: BUREAU_HOME, label: "Bureau", device: "PC", icon: Monitor },
  { view: "terrain", href: TERRAIN_HOME, label: "Terrain", device: "Tablette", icon: TabletSmartphone },
];

/**
 * The switch at the top of the instructor navigation (dark sidebar, or the « Plus » sheet). `view`:
 * the view shown, null while the pathname is unknown (static shell).
 */
export function ViewSwitch({ view, dark, onNavigate }: { view: InstructorView | null; dark: boolean; onNavigate?: () => void }) {
  // The sidebar and the « Plus » sheet may both be in the page.
  const titleId = useId();
  return (
    <div role="group" aria-labelledby={titleId}>
      <p id={titleId} className={cn("px-3 pb-2 text-[10px] font-bold tracking-[0.16em] uppercase", dark ? "text-white/60" : "text-ink-muted")}>
        Vue
      </p>
      <ul className={cn("grid grid-cols-2 gap-1 rounded-2xl p-1", dark ? "bg-white/6" : "border border-line bg-subtle/60")}>
        {VIEWS.map(({ view: v, href, label, device, icon: Icon }) => {
          const current = v === view;
          return (
            <li key={v}>
              <Link
                href={href}
                aria-current={current ? "true" : undefined}
                onClick={() => {
                  writeViewPreference(v);
                  onNavigate?.();
                }}
                className={cn(
                  "flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-xl px-2 py-1.5 text-sm font-semibold transition-colors",
                  dark && "focus-visible:outline-brand-bright",
                  dark
                    ? current
                      ? "bg-white/12 text-white"
                      : "text-white/70 hover:bg-white/6 hover:text-white"
                    : current
                      ? "bg-surface text-brand shadow-card"
                      : "text-ink-muted hover:text-ink",
                )}
              >
                <span className="flex items-center gap-1.5">
                  <Icon className={cn("size-4 shrink-0", dark && current && "text-brand-bright")} aria-hidden />
                  <span>
                    <span className="sr-only">Vue </span>
                    {label}
                  </span>
                </span>
                <span className={cn("text-[11px] font-medium", dark ? "text-white/55" : "text-ink-subtle")}>{device}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

const noSubscription = () => () => {};

/** No view chosen yet, on a large screen with a mouse or trackpad: a PC, where the Bureau fits. */
function suggestBureau(): boolean {
  try {
    return readViewPreference() === null && window.matchMedia("(min-width: 64rem) and (pointer: fine)").matches;
  } catch {
    return false;
  }
}

/** The view preference is applied once per page load, when the space is entered. */
let entryHandled = false;

/**
 * Applies the remembered view when the space is entered on « Ma journée » (/moniteur: the PWA's
 * start_url and the page after sign-in): « Bureau » opens /moniteur/bureau instead. Later visits to
 * « Ma journée » in the same session stay there. Without a choice yet, on a PC, suggests the Bureau
 * view once (both answers are remembered). Render inside <Suspense> (it reads the pathname).
 */
export function ViewPreference() {
  const pathname = usePathname();
  const router = useRouter();
  const eligible = useSyncExternalStore(noSubscription, suggestBureau, () => false);
  const [closed, setClosed] = useState(false);

  useEffect(() => {
    if (entryHandled) return;
    entryHandled = true;
    if (pathname === TERRAIN_HOME && window.location.search === "" && readViewPreference() === "bureau") router.replace(BUREAU_HOME);
  }, [pathname, router]);

  if (!eligible || closed || isBureauPath(pathname)) return null;

  const stay = () => {
    writeViewPreference("terrain");
    setClosed(true);
    // The focused button leaves with the suggestion: move the focus to the content, not <body>.
    requestAnimationFrame(() => document.getElementById("contenu")?.focus());
  };

  return (
    <aside
      aria-labelledby="suggestion-vue-titre"
      className="mb-5 flex flex-col gap-3 rounded-3xl border border-brand/20 bg-brand-soft p-4 sm:flex-row sm:items-center sm:gap-4"
    >
      <span className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-brand text-on-brand">
        <Monitor className="size-5" aria-hidden />
      </span>
      <div className="min-w-0 flex-1 text-sm">
        <p id="suggestion-vue-titre" className="font-semibold text-ink">
          Vous êtes sur un ordinateur : passez à la vue Bureau
        </p>
        <p className="mt-0.5 text-ink-muted">
          Votre semaine à préparer, vos élèves, les examens blancs et vos demandes au secrétariat, sur grand écran. La vue Terrain
          reste celle de la tablette, dans la voiture. Vous pourrez changer de vue à tout moment dans le menu.
        </p>
      </div>
      <div className="flex shrink-0 flex-wrap gap-2">
        <Link href={BUREAU_HOME} onClick={() => writeViewPreference("bureau")} className={buttonStyles({ size: "md" })}>
          Ouvrir la vue Bureau
        </Link>
        <button type="button" onClick={stay} className={buttonStyles({ variant: "secondary", size: "md" })}>
          Rester sur la vue Terrain
        </button>
      </div>
    </aside>
  );
}
