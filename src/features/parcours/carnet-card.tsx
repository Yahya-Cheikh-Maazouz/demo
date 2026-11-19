import { ArrowRight, Lock, LockOpen, NotebookPen } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { formatDate } from "@/lib/format";
import type { AffiRecord } from "@/lib/types";

/** The client's wording (PDF, 4.B): shown as long as the AFFI is not validated. */
export const CARNET_LOCKED_TEXT = "Accessible après l'obtention de l'AFFI";

export const CARNET_HREF = "/eleve/parcours/carnet";

/**
 * "Carnet de bord" on "Mon parcours": locked with the km counter until the instructor validates
 * the AFFI (the API's `carnetUnlocked` flag), then a link to the log book. The log book itself
 * (trips, km counter) is built on /eleve/parcours/carnet.
 */
export function CarnetCard({ unlocked, affi }: { unlocked: boolean; affi: AffiRecord | null }) {
  return (
    <Card className="flex h-full flex-col p-5 sm:p-6">
      <div className="flex items-start justify-between gap-3">
        <span
          className={
            unlocked
              ? "flex size-11 shrink-0 items-center justify-center rounded-2xl bg-brand text-on-brand shadow-sm"
              : "flex size-11 shrink-0 items-center justify-center rounded-2xl bg-subtle text-ink-subtle"
          }
        >
          <NotebookPen className="size-5" aria-hidden />
        </span>
        {unlocked ? (
          <Badge tone="success" icon={LockOpen}>
            Ouvert
          </Badge>
        ) : (
          <Badge icon={Lock}>Verrouillé</Badge>
        )}
      </div>
      <p className="eyebrow mt-4">Mes trajets</p>
      <h2 className="mt-1 text-lg font-extrabold tracking-[-0.02em] text-ink">Carnet de bord</h2>
      <p className="mt-1 text-sm text-ink-muted">Vos trajets avec vos accompagnateurs et le compteur de kilomètres.</p>

      <dl className="mt-4 rounded-2xl border border-line bg-subtle/60 px-4 py-3">
        <dt className="text-xs font-bold tracking-[0.12em] text-ink-subtle uppercase">Compteur de kilomètres</dt>
        <dd className="mt-1 flex items-center gap-2 font-bold text-ink">
          {unlocked ? (
            "Prêt pour votre premier trajet"
          ) : (
            <>
              <Lock className="size-4 shrink-0 text-ink-subtle" aria-hidden />
              <span className="text-ink-muted">Verrouillé</span>
            </>
          )}
        </dd>
      </dl>

      <div className="mt-auto pt-5">
        {unlocked ? (
          <>
            {affi && <p className="mb-3 text-sm text-ink-muted">Ouvert depuis l&apos;AFFI du {formatDate(affi.validatedAt)}.</p>}
            <ButtonLink href={CARNET_HREF} fullWidth icon={<ArrowRight className="size-4" aria-hidden />} className="flex-row-reverse">
              Ouvrir mon carnet
            </ButtonLink>
          </>
        ) : (
          <p className="flex items-start gap-2 rounded-2xl bg-subtle px-4 py-3 text-sm font-semibold text-ink">
            <Lock className="mt-0.5 size-4 shrink-0 text-ink-subtle" aria-hidden />
            {CARNET_LOCKED_TEXT}. Il s&apos;ouvre dès que votre moniteur·rice la valide.
          </p>
        )}
      </div>
    </Card>
  );
}
