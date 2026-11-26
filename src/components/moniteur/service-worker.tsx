"use client";

import { useEffect } from "react";
import { usePathname, useSearchParams } from "next/navigation";

const SW_URL = `/moniteur/sw.js${process.env.NODE_ENV === "production" ? "" : "?mode=dev"}`;

function saveCopy(url: string, force: boolean) {
  if (!("serviceWorker" in navigator) || !navigator.onLine) return () => {};
  let cancelled = false;
  void navigator.serviceWorker.ready.then((registration) => {
    if (!cancelled) registration.active?.postMessage({ type: "cache-page", url, force });
  });
  return () => {
    cancelled = true;
  };
}

/** After a change (émargement, livret, demande…), refreshes the saved copy of the current screen. */
export function refreshOfflineCopy() {
  saveCopy(`${window.location.pathname}${window.location.search}`, true);
}

/** Gap between two pages kept in advance: one server render at a time, the screen stays responsive. */
const PRECACHE_GAP_MS = 600;

/**
 * Keeps a copy of instructor pages not visited yet (the sheets of the day's lessons, after a
 * snapshot download), so they open offline in the car. The worker only accepts /moniteur pages.
 */
export function precacheOfflinePages(urls: string[]) {
  urls.forEach((url, index) => setTimeout(() => saveCopy(url, true), index * PRECACHE_GAP_MS));
}

/**
 * Registers the instructor PWA's service worker (scope /moniteur, this space only) and asks it to
 * keep a copy of every screen shown, so the day stays visible offline. Render inside <Suspense>:
 * it reads the pathname and the search params.
 */
export function ServiceWorkerRegistrar() {
  const pathname = usePathname();
  const search = useSearchParams().toString();

  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register(SW_URL, { scope: "/moniteur", updateViaCache: "none" }).catch(() => {
      // Unsupported or blocked (private browsing): the space works online as usual.
    });
  }, []);

  useEffect(() => {
    // The Bureau view is online only (student files, private notes on an office PC): never copied.
    if (pathname === "/moniteur/bureau" || pathname.startsWith("/moniteur/bureau/")) return;
    saveCopy(`${pathname}${search ? `?${search}` : ""}`, false);
  }, [pathname, search]);

  return null;
}
