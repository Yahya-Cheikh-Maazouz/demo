import type { ReactNode } from "react";
import { Ban, Lock, TriangleAlert } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { getSubscriptionNotice } from "@/lib/api/subscription-status";

/**
 * Banner shown at the top of every space when the school's subscription needs it. Render inside
 * <Suspense fallback={null}>.
 *
 * - Impayé (grace period): only the people who manage the subscription are warned; for everyone
 *   else nothing changes (spec, section 2).
 * - Lecture seule / suspendu: the managers get the details and `action` (e.g. a link to settle it);
 *   the rest of the staff (`staff`) is sent to the gérant; students, parents and instructors read a
 *   neutral note that says nothing of the school's billing.
 */
export async function SubscriptionBanner({ action, staff = false }: { action?: ReactNode; staff?: boolean } = {}) {
  const notice = await getSubscriptionNotice();
  if (!notice) return null;
  const { status, canManage, suspension } = notice;

  if (status === "impaye") {
    if (!canManage) return null;
    return (
      <Alert tone="warning" icon={TriangleAlert} title="Votre dernier prélèvement a échoué" className="mb-6" action={action}>
        Mettez à jour votre moyen de paiement avant la fin du délai de grâce. D&apos;ici là, rien ne change pour votre
        équipe, vos élèves et les parents.
      </Alert>
    );
  }

  if (status === "lecture_seule") {
    if (canManage) {
      return (
        <Alert tone="danger" icon={Lock} title="Espace en lecture seule" className="mb-6" action={action}>
          Le délai de grâce est dépassé : votre équipe, vos élèves et les parents consultent leurs informations, mais plus
          rien ne peut être modifié. Régularisez l&apos;abonnement pour tout rouvrir.
        </Alert>
      );
    }
    return (
      <Alert tone="info" icon={Lock} title="Espace en lecture seule" className="mb-6">
        {staff
          ? "Vous pouvez consulter les dossiers, mais aucune modification n'est possible pour le moment. Voyez avec le gérant de l'auto-école."
          : "L'espace en ligne est temporairement en lecture seule. Pour toute modification, contactez votre auto-école."}
      </Alert>
    );
  }

  if (status === "suspendu") {
    // Only the gérant is still signed in while the school is suspended.
    if (canManage && suspension === "plateforme") {
      return (
        <Alert tone="danger" icon={Ban} title="Espace suspendu par la plateforme" className="mb-6" action={action}>
          Votre équipe, vos élèves et les parents ne peuvent plus se connecter. Contactez le support de la plateforme pour
          en connaître la raison et rouvrir l&apos;espace.
        </Alert>
      );
    }
    if (canManage) {
      return (
        <Alert tone="danger" icon={Ban} title="Espace suspendu" className="mb-6" action={action}>
          Votre équipe, vos élèves et les parents ne peuvent plus se connecter. Régularisez l&apos;abonnement pour leur
          rouvrir l&apos;espace.
        </Alert>
      );
    }
    return (
      <Alert tone="info" icon={Lock} title="Espace suspendu" className="mb-6">
        L&apos;espace en ligne est momentanément indisponible. Pour toute demande, contactez votre auto-école.
      </Alert>
    );
  }

  return null;
}
