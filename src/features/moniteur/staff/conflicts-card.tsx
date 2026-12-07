import { RefreshCcwDot, Scale } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { LoadingLabel, Skeleton } from "@/components/ui/skeleton";
import { getStaffUser, getSyncConflicts } from "@/lib/api/gestion";
import { isReadOnly } from "@/lib/api/subscription-status";
import { can } from "@/lib/permissions";
import { ConflictList } from "./conflict-list";

const RESOLVED_LIMIT = 3;

/**
 * « Conflits de synchronisation » of the gestion home (M12): an instructor's tablet sent, after
 * being offline, a closing, a cancellation or REMC levels about something the office had changed
 * meanwhile. Nothing was overwritten: keep the office version or accept the tablet's. Needs
 * "planning.voir" to be shown; deciding needs the conflict's `decisionRight` (a closing or an
 * absence "planning.presence", a cancellation "planning.annuler", the rest "planning.gerer").
 * Render inside <Suspense>.
 */
export async function SyncConflictsCard() {
  const user = await getStaffUser();
  if (!can(user, "planning.voir")) return null;
  const [{ conflicts }, readOnly] = await Promise.all([getSyncConflicts(), isReadOnly()]);
  const open = conflicts.filter((c) => c.status === "ouvert");
  const resolved = conflicts.filter((c) => c.status === "resolu").slice(0, RESOLVED_LIMIT);
  // A lesson moved by the office waits for the instructor's confirmation on the tablet: not the office's to decide.
  const toDecide = open.filter((c) => c.code === "CONFLICT_REVIEW").length;

  return (
    <Card>
      <CardHeader
        title="Conflits de synchronisation"
        description="Saisies des tablettes des moniteurs sur des leçons déjà traitées au bureau. Rien n'est écrasé sans votre décision."
        icon={<RefreshCcwDot className="size-5" aria-hidden />}
        compact
        action={
          toDecide > 0 ? (
            <Badge tone="warning" icon={Scale}>
              {toDecide} à arbitrer
            </Badge>
          ) : undefined
        }
      />
      <CardBody compact disclosure="Comparer les versions et décider">
        <ConflictList
          open={open}
          resolved={resolved}
          decidable={open.filter((c) => can(user, c.decisionRight)).map((c) => c.id)}
          readOnly={readOnly}
        />
      </CardBody>
    </Card>
  );
}

export function SyncConflictsCardSkeleton() {
  return (
    <Card className="p-5">
      <LoadingLabel>Chargement des conflits de synchronisation…</LoadingLabel>
      <div className="flex items-start gap-3">
        <Skeleton className="size-9 rounded-xl" />
        <div className="flex-1">
          <Skeleton className="h-5 w-60 max-w-full" />
          <Skeleton className="mt-2 h-4 w-80 max-w-full" />
        </div>
      </div>
      <Skeleton className="mt-6 h-56 w-full rounded-2xl" />
    </Card>
  );
}
