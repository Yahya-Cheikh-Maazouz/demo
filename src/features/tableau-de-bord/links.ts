// Links of the dashboard cards: a link is only shown when the person may open its page (the page
// would answer « Accès refusé » otherwise). Pure: safe on the server and the client.

import { can } from "@/lib/permissions";
import type { User } from "@/lib/types";

/** Whether the person may open a /gestion page the API pointed to (an in-page anchor always). */
export function canOpen(user: Pick<User, "permissions">, href: string): boolean {
  if (href.startsWith("/gestion/administratif")) return can(user, "administratif.gerer");
  if (href.startsWith("/gestion/eleves")) return can(user, "eleves.voir");
  if (href.startsWith("/gestion/planning")) return can(user, "planning.voir");
  return true;
}

/** `href` when the person may open it, else null (the row is shown without a link). */
export function openableHref(user: Pick<User, "permissions">, href: string | null): string | null {
  return href && canOpen(user, href) ? href : null;
}

/** « 1 inscription », « 2 inscriptions ». */
export function plural(count: number, one: string, many: string): string {
  return `${count} ${count > 1 ? many : one}`;
}
