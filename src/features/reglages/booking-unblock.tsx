"use client";

import { CircleCheck, Lock, LockOpen, ShieldCheck, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useActionState } from "react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { SubmitButton } from "@/components/ui/submit-button";
import { PAYMENT_CONTROL_LABELS } from "@/lib/contract-rules";
import { formatDate, formatHours, formatTime } from "@/lib/format";
import type { StudentBookingControl } from "@/lib/types";
import { bookingUnblockAction } from "./booking-unblock-actions";
import { INITIAL_SETTINGS_STATE } from "./settings-action-state";

type Props = {
  studentId: string;
  firstName: string;
  /** StudentFile.bookingControl, computed by the API. */
  control: StudentBookingControl;
  /** can(user, "regles.gerer"): the gérant by default. */
  canManage: boolean;
};

/**
 * « Contrôle selon les paiements » as it applies to one student (C13), in the staff student
 * file: open or blocked, why, and the gérant's manual unblock. Every value comes from the API.
 */
export function BookingControlPanel({ studentId, firstName, control, canManage }: Props) {
  const [state, formAction] = useActionState(bookingUnblockAction, INITIAL_SETTINGS_STATE);
  const unblocked = control.manualUnblock;

  return (
    <section aria-labelledby={`${studentId}-controle`} className="space-y-3 rounded-2xl border border-line p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id={`${studentId}-controle`} className="flex items-center gap-2 text-sm font-bold text-ink">
          <ShieldCheck className="size-4 text-brand" aria-hidden />
          Réservations en ligne
        </h3>
        {control.mode === "sans_blocage" ? (
          <Badge tone="neutral" icon={LockOpen}>
            Sans blocage
          </Badge>
        ) : control.blocked ? (
          <Badge tone="danger" icon={Lock}>
            Bloquées
          </Badge>
        ) : unblocked ? (
          <Badge tone="info" icon={LockOpen}>
            Débloquées par le gérant
          </Badge>
        ) : (
          <Badge tone="success" icon={CircleCheck}>
            Ouvertes
          </Badge>
        )}
      </div>

      <p className="text-sm text-ink-muted">
        {PAYMENT_CONTROL_LABELS[control.mode]} · crédit après réservations : {formatHours(control.bookableHours)} ·{" "}
        {control.paymentDue ? "un paiement reste dû" : "forfait soldé"}.
      </p>

      {control.mode === "controle_paiements" && control.blocked && (
        <p className="flex items-start gap-2 text-sm text-ink">
          <TriangleAlert className="mt-0.5 size-4 shrink-0 text-danger" aria-hidden />
          <span>
            {firstName} ne peut plus demander de leçon de conduite depuis son espace : son crédit ne couvre plus une heure et un paiement reste dû.
            Le secrétariat peut toujours réserver pour {firstName}.
          </span>
        </p>
      )}
      {control.alert && !control.blocked && control.mode === "controle_paiements" && (
        <p className="flex items-start gap-2 text-sm text-ink">
          <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
          Solde au seuil d&apos;alerte ou en dessous.
        </p>
      )}
      {unblocked && (
        <p className="text-sm text-ink-muted">
          Débloquées par {unblocked.by} le <time dateTime={unblocked.at}>{formatDate(unblocked.at)}</time> à {formatTime(unblocked.at)}.
        </p>
      )}

      {state.status === "success" && <Alert tone="success">{state.message}</Alert>}
      {state.status === "error" && (
        <Alert tone="danger" role="alert">
          {state.message}
        </Alert>
      )}

      {canManage && control.mode === "controle_paiements" && (unblocked || control.blocked) && (
        <form action={formAction} className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <input type="hidden" name="studentId" value={studentId} />
          {unblocked ? (
            <SubmitButton name="intent" value="retirer" variant="secondary" icon={<Lock className="size-4" aria-hidden />} pendingLabel="Enregistrement…">
              Retirer le déblocage
            </SubmitButton>
          ) : control.canUnblock ? (
            <>
              <SubmitButton name="intent" value="debloquer" icon={<LockOpen className="size-4" aria-hidden />} pendingLabel="Enregistrement…">
                Débloquer {firstName}
              </SubmitButton>
              <p className="text-sm text-ink-subtle">Réservation exceptionnelle, même avec un solde négatif. Inscrit au journal.</p>
            </>
          ) : (
            <p className="text-sm text-ink-muted">
              Le déblocage manuel est désactivé.{" "}
              <Link href="/gestion/reglages#regles" className="font-semibold text-brand underline-offset-2 hover:underline">
                Modifier les règles
              </Link>
            </p>
          )}
        </form>
      )}
    </section>
  );
}
