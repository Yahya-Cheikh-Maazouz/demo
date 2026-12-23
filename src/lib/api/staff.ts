// Shared by the staff APIs written since « Automatisations » (relances.ts, dossier.ts): who asks,
// whether they may, and whether the school may still write. Server only.

import { redirect } from "next/navigation";
import { connection } from "next/server";
import * as store from "@/lib/mock/store";
import { can } from "@/lib/permissions";
import { requireStaff } from "@/lib/session";
import type { Permission, User } from "@/lib/types";
import { subscriptionBlock } from "./subscription-status";

const MUTATION_LATENCY_MS = 250;

type Failure = { ok: false; code: string; error: string };
const FORBIDDEN: Partial<Record<Permission, string>> = {
  "eleves.voir": "Vous n'avez pas accès aux dossiers élèves.",
  "eleves.gerer": "Vous n'avez pas le droit de suivre ou de modifier les dossiers élèves.",
  "documents.valider": "Vous n'avez pas le droit de contrôler les pièces.",
  "regles.gerer": "Vous n'avez pas le droit de modifier les règles de relance.",
  "impayes.voir": "Vous n'avez pas accès aux impayés.",
  "finances.voir": "Vous n'avez pas accès aux chiffres.",
};
export const forbidden = (permission: Permission): Failure => ({ ok: false, code: "interdit", error: FORBIDDEN[permission] ?? "Action non autorisée." });
export const INVALID: Failure = { ok: false, code: "invalide", error: "Cette action est introuvable. Rechargez la page." };

/** Student, scenario and message ids are opaque; anything else is refused before the mock. */
export const ID = /^[\w:.-]{1,200}$/;

export async function context() {
  const user = await requireStaff();
  // Cookies alone can be resolved during a prerender; connection() makes "now" a request-time value.
  await connection();
  return { user, tenant: user.tenantSlug, now: new Date() };
}

/** Reads throw on a missing right: pages check can() first. */
export async function readContext(permission: Permission) {
  const ctx = await context();
  if (store.readSubscriptionStatus(ctx.tenant, ctx.now) === "suspendu") redirect("/gestion/abonnement");
  if (!can(ctx.user, permission)) throw new Error(forbidden(permission).error);
  return ctx;
}

export type WriteContext = { user: User; tenant: string; actor: string; now: Date };

/** Rights, subscription and ids of a mutation, then the mutation itself. */
export async function write<T>(permission: Permission, ids: string[], run: (ctx: WriteContext) => T | Promise<T>): Promise<T | Failure> {
  const { user, tenant, now } = await context();
  if (!can(user, permission)) return forbidden(permission);
  if (ids.some((id) => typeof id !== "string" || !ID.test(id))) return INVALID;
  const blocked = subscriptionBlock(tenant, now);
  if (blocked) return blocked;
  await new Promise((resolve) => setTimeout(resolve, MUTATION_LATENCY_MS));
  return run({ user, tenant, actor: store.fullName(user), now });
}
