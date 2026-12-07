"use client";

// « Vue Bureau / Vue Terrain » (client feedback of 23 Nov 2026, M1): one instructor account, two
// views of the same space. Terrain = /moniteur (tablet / phone, the PWA's start_url, touch first),
// Bureau = /moniteur/bureau (PC, 4 tabs). The screen picks the view: no switch to learn. Rights do
// not change with the view: the API checks every call.

import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";

const TERRAIN_HOME = "/moniteur";
const BUREAU_HOME = "/moniteur/bureau";

/** A large screen with a mouse or trackpad: a PC, where the Bureau fits. */
const isPc = () => window.matchMedia("(min-width: 64rem) and (pointer: fine)").matches;

/** The view is picked once per page load, when the space is entered. */
let entryHandled = false;

/**
 * Entering the space on « Ma journée » (/moniteur: the PWA's start_url and the page after sign-in),
 * a PC opens the Bureau instead; a tablet or a phone stays on the Terrain. Later visits to « Ma
 * journée » in the same session stay there. Render inside <Suspense> (it reads the pathname).
 */
export function EntryView() {
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    if (entryHandled) return;
    entryHandled = true;
    if (pathname === TERRAIN_HOME && window.location.search === "" && isPc()) router.replace(BUREAU_HOME);
  }, [pathname, router]);

  return null;
}
