import { Phone } from "lucide-react";
import { getTenant } from "@/lib/tenant";

/** "Le secrétariat 01 43 55 12 34", next to the title. Render inside <Suspense>. */
export async function SecretariatPill() {
  const tenant = await getTenant();
  if (!tenant) return null;
  return (
    <a
      href={`tel:${tenant.phone.replace(/\s/g, "")}`}
      className="flex items-center gap-3 rounded-2xl border border-line bg-surface px-4 py-2.5 shadow-card transition-colors hover:bg-subtle"
    >
      <Phone className="size-5 text-brand" aria-hidden />
      <span>
        <span className="block text-xs text-ink-muted">Le secrétariat</span>
        <span className="block font-bold text-brand tabular-nums">{tenant.phone}</span>
      </span>
    </a>
  );
}
