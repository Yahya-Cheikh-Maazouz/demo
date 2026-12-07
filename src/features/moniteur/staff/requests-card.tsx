import { Hourglass, MessageSquareShare } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { LoadingLabel, Skeleton } from "@/components/ui/skeleton";
import { getSecretariatRequests, getStaffUser, SECRETARIAT_REQUEST_RIGHT } from "@/lib/api/gestion";
import { isReadOnly } from "@/lib/api/subscription-status";
import { can } from "@/lib/permissions";
import { RequestList } from "./request-list";

const DECIDED_LIMIT = 4;

/**
 * « Demandes des moniteurs » of the gestion home (M8): catch-up slots proposed for a student and
 * unavailabilities declared from the instructors' Bureau view, to validate (the lesson or the
 * leave is created on the planning) or refuse with a comment. Needs "planning.voir" to be shown;
 * deciding needs the right of the request's kind ("planning.gerer" for a slot, "planning.forcer" to
 * validate it in conflict; "planning.indisponibilites" for an unavailability). Render inside <Suspense>.
 */
export async function InstructorRequestsCard() {
  const user = await getStaffUser();
  if (!can(user, "planning.voir")) return null;
  const [{ now, requests }, readOnly] = await Promise.all([getSecretariatRequests(), isReadOnly()]);
  const pending = requests.filter((r) => r.status === "en_attente");
  const decided = requests
    .filter((r) => r.status !== "en_attente")
    .sort((a, b) => (b.decidedAt ?? "").localeCompare(a.decidedAt ?? ""))
    .slice(0, DECIDED_LIMIT);

  return (
    <Card>
      <CardHeader
        title="Demandes des moniteurs"
        description="Créneaux de rattrapage proposés pour un élève et indisponibilités déclarées depuis la vue Bureau."
        icon={<MessageSquareShare className="size-5" aria-hidden />}
        compact
        action={
          pending.length > 0 ? (
            <Badge tone="warning" icon={Hourglass}>
              {pending.length} en attente
            </Badge>
          ) : undefined
        }
      />
      <CardBody compact disclosure="Consulter et traiter les demandes">
        <RequestList
          pending={pending}
          decided={decided}
          now={now}
          decide={{
            creneau_eleve: { allowed: can(user, SECRETARIAT_REQUEST_RIGHT.creneau_eleve), right: SECRETARIAT_REQUEST_RIGHT.creneau_eleve },
            indisponibilite: { allowed: can(user, SECRETARIAT_REQUEST_RIGHT.indisponibilite), right: SECRETARIAT_REQUEST_RIGHT.indisponibilite },
          }}
          canForce={can(user, "planning.forcer")}
          readOnly={readOnly}
        />
      </CardBody>
    </Card>
  );
}

export function InstructorRequestsCardSkeleton() {
  return (
    <Card className="p-5">
      <LoadingLabel>Chargement des demandes des moniteurs…</LoadingLabel>
      <div className="flex items-start gap-3">
        <Skeleton className="size-9 rounded-xl" />
        <div className="flex-1">
          <Skeleton className="h-5 w-56 max-w-full" />
          <Skeleton className="mt-2 h-4 w-80 max-w-full" />
        </div>
      </div>
      <Skeleton className="mt-6 h-64 w-full rounded-2xl sm:h-56" />
    </Card>
  );
}
