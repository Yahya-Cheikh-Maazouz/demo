import Link from "next/link";
import { TriangleAlert } from "lucide-react";
import { getQuotaAlerts } from "@/lib/api/subscription-status";
import { cn } from "@/lib/cn";
import type { QuotaKey } from "@/lib/types";

/**
 * One discreet line where the gérant creates things (« 41 / 50 élèves inclus »), with the way to the
 * plans. Only shown to subscription managers, from 80 % usage onward.
 */
export async function QuotaNotice({ keys }: { keys?: QuotaKey[] }) {
  const alerts = await getQuotaAlerts();
  const quotas = alerts?.quotas.filter((q) => !keys || keys.includes(q.key)) ?? [];
  if (quotas.length === 0) return null;
  const reached = quotas.some((q) => q.used >= q.limit);

  return (
    <Link href="/gestion/abonnement#formules" className={cn("inline-flex items-baseline gap-1 text-xs hover:underline", reached ? "font-semibold text-danger" : "text-warning")}>
      <TriangleAlert className="size-3 shrink-0 self-center" aria-hidden />
      {quotas.map((q) => `${q.used} / ${q.limit} ${q.label.toLocaleLowerCase("fr-FR")}`).join(" · ")} {reached ? "· limite atteinte" : "inclus dans votre formule"}
    </Link>
  );
}
