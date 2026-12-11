import { Ban, Hourglass } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { LoadingLabel, Skeleton } from "@/components/ui/skeleton";
import { FIELD_CANCELLATION_RIGHT, getFieldCancellations, getStaffUser } from "@/lib/api/gestion";
import { isReadOnly } from "@/lib/api/subscription-status";
import { can } from "@/lib/permissions";
import { FieldCancellationList } from "./field-cancellation-list";

const HANDLED_LIMIT = 3;

/**
 * « Annulations terrain » of the gestion home (client's PDF « Planning Moniteur sur le terrain »,
 * step 5: « remontée immédiate au secrétariat pour libérer ou traiter le créneau »): cancellations
 * and absences reported from the instructors' tablets, with the reason, the instructor's comment
 * and the hours charged by the school's rule; « Voir au planning », « Reprogrammer » and « Marquer
 * comme traitée ». Needs "planning.voir" to be shown, "planning.modifier" to mark. Render inside <Suspense>.
 */
export async function FieldCancellationsCard() {
  const user = await getStaffUser();
  if (!can(user, "planning.voir")) return null;
  const [{ now, notices }, readOnly] = await Promise.all([getFieldCancellations(), isReadOnly()]);
  const open = notices.filter((n) => !n.handled);
  const handled = notices.filter((n) => n.handled).slice(0, HANDLED_LIMIT);

  return (
    <Card>
      <CardHeader
        className="items-center! gap-1.5! px-2! pt-1.5! [&>div:first-child]:basis-32 [&>div:first-child]:items-center [&>div:first-child]:gap-1.5"
        title="Annulations terrain"
        icon={<Ban className="size-4" aria-hidden />}
        compact
        action={
          open.length > 0 ? (
            <Badge className="px-1.5! py-0.5!" tone="warning" icon={Hourglass}>
              {open.length} à traiter
            </Badge>
          ) : undefined
        }
      />
      <CardBody compact className="px-2! py-1!">
        <FieldCancellationList open={open} handled={handled} now={now} canHandle={can(user, FIELD_CANCELLATION_RIGHT)} handleRight={FIELD_CANCELLATION_RIGHT} readOnly={readOnly} />
      </CardBody>
    </Card>
  );
}

export function FieldCancellationsCardSkeleton() {
  return (
    <Card className="p-2">
      <LoadingLabel>Chargement des annulations terrain…</LoadingLabel>
      <div className="flex items-start gap-1.5">
        <Skeleton className="size-7 rounded-xl" />
        <div className="flex-1">
          <Skeleton className="h-5 w-48 max-w-full" />
          <Skeleton className="mt-1 h-4 w-80 max-w-full" />
        </div>
      </div>
      <Skeleton className="mt-1 h-6 w-full rounded-xl" />
    </Card>
  );
}
