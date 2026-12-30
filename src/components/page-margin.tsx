"use client";

import { usePathname } from "next/navigation";

/**
 * Outer margin of each page, in centimetres, from the client's list (30 Dec 2026): calendars 1, dashboards and the
 * student list 2, every other page 2.5. The first match wins.
 */
const MARGINS: ReadonlyArray<[RegExp, string]> = [
  [/^\/(gestion|moniteur)(\/eleves\/[^/]+)?\/planning(\/|$)/, "1"],
  [/^\/gestion(\/comptabilite|\/eleves(\/nouveau)?)?$/, "2"],
  [/^/, "2.5"],
];

/** Marker read by globals.css: the top bar and the page, which are siblings, take the same margin. */
export function PageMargin() {
  const pathname = usePathname();
  return <span hidden data-page-cm={MARGINS.find(([path]) => path.test(pathname))?.[1]} />;
}
