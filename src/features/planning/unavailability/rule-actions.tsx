"use client";

import { useRouter } from "next/navigation";
import { useActionState, useEffect, useId, useRef, useState, type ReactNode, type Ref } from "react";
import { Pencil, Power, PowerOff, Trash2 } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { SubmitButton } from "@/components/ui/submit-button";
import { cn } from "@/lib/cn";
import type { Planning, UnavailabilityRule } from "@/lib/types";
import { deleteUnavailabilityAction, setUnavailabilityActiveAction } from "./actions";
import { ImpactedLessons } from "./impacted-lessons";
import { ruleMotif, ruleResources, ruleWhen } from "./rule-format";
import { INITIAL_UNAVAILABILITY_STATE, type UnavailabilityActionState } from "./unavailability-state";

type RuleActionsProps = {
  rule: UnavailabilityRule;
  planning: Pick<Planning, "instructors" | "vehicles">;
  onEdit: (rule: UnavailabilityRule) => void;
  onDone: (message: string) => void;
  /** "row": a line of the rules list; "dialog": the footer of the rule dialog (with `closeButton`). */
  layout: "row" | "dialog";
  /** « Fermer » of the rule dialog, placed before « Modifier ». */
  closeButton?: ReactNode;
};

/**
 * « Modifier », « Désactiver » / « Réactiver » and « Supprimer la règle » of one unavailability rule
 * (I01 Administration, F-8). A reactivation that hits future lessons lists them and asks « Confirmer
 * et passer N RDV à replanifier »; a deletion is confirmed in our own dialog. Render only for people
 * with "planning.indisponibilites" (the API re-checks it: a refusal refreshes the page).
 */
export function RuleActions({ rule, planning, onEdit, onDone, layout, closeButton }: RuleActionsProps) {
  const router = useRouter();
  const ids = { impacted: useId() };

  const [toggleState, toggleAction] = useActionState(async (previous: UnavailabilityActionState, formData: FormData) => {
    const next = await setUnavailabilityActiveAction(previous, formData);
    if (next.status === "success") onDone(next.message ?? (formData.get("active") === "1" ? "Règle réactivée." : "Règle désactivée."));
    if (next.code === "interdit" || next.code === "introuvable") router.refresh();
    return next;
  }, INITIAL_UNAVAILABILITY_STATE);
  /** Attempt whose answer the person dismissed (confirmation closed, or error read and acted upon). */
  const [dismissed, setDismissed] = useState<number | null>(null);
  const toggleAttempt = toggleState.attempt ?? 0;
  const confirming = toggleState.status === "error" && toggleState.code === "confirmation_requise" && dismissed !== toggleAttempt;
  const toggleError = toggleState.status === "error" && toggleState.code !== "confirmation_requise" ? toggleState.message : null;
  const impacted = toggleState.impacted ?? [];
  // The confirmation opens on the server's answer: « Réactiver » was disabled while pending, so the
  // browser has no element to give the focus back to. Left without saving (Escape, « Annuler »), it
  // goes back to « Réactiver »; a success is the caller's (onDone).
  const toggleRef = useRef<HTMLButtonElement>(null);
  const wasConfirming = useRef(false);
  useEffect(() => {
    if (wasConfirming.current && !confirming && toggleState.status !== "success") toggleRef.current?.focus();
    wasConfirming.current = confirming;
  }, [confirming, toggleState.status]);

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteState, deleteAction] = useActionState(async (previous: UnavailabilityActionState, formData: FormData) => {
    const next = await deleteUnavailabilityAction(previous, formData);
    if (next.status === "success") {
      setDeleteOpen(false);
      onDone(next.message ?? "Règle supprimée.");
    }
    if (next.code === "interdit" || next.code === "introuvable") router.refresh();
    return next;
  }, INITIAL_UNAVAILABILITY_STATE);
  /** Attempt when the confirmation was opened: older errors are not shown again. */
  const [deleteOpenedAt, setDeleteOpenedAt] = useState(0);
  const deleteError = deleteState.status === "error" && (deleteState.attempt ?? 0) > deleteOpenedAt ? deleteState.message : null;

  function openDelete() {
    setDeleteOpenedAt(deleteState.attempt ?? 0);
    setDeleteOpen(true);
  }

  const what = `${ruleMotif(rule)} · ${ruleResources(rule, planning)}`;
  const count = impacted.length;

  return (
    <div className={cn(layout === "dialog" ? "mt-6" : "mt-3")}>
      {toggleError && (
        <Alert tone="danger" role="alert" className="mb-3">
          {toggleError}
        </Alert>
      )}
      <div
        className={cn(
          "flex gap-2",
          layout === "dialog" ? "flex-col-reverse sm:flex-row sm:flex-wrap sm:justify-end" : "flex-wrap",
        )}
      >
        {layout === "dialog" ? (
          <>
            <DeleteButton onOpen={openDelete} />
            <ToggleForm rule={rule} action={toggleAction} buttonRef={toggleRef} />
            {closeButton}
            <EditButton rule={rule} onEdit={onEdit} primary />
          </>
        ) : (
          <>
            <EditButton rule={rule} onEdit={onEdit} />
            <ToggleForm rule={rule} action={toggleAction} buttonRef={toggleRef} />
            <DeleteButton onOpen={openDelete} />
          </>
        )}
      </div>

      {/* Reactivation that displaces lessons: list them, then confirm (I03). */}
      <Dialog
        open={confirming}
        onClose={() => setDismissed(toggleAttempt)}
        title="Réactiver la règle ?"
        description={`${count} rendez-vous à venir ${count > 1 ? "passeront" : "passera"} au statut « À replanifier ».`}
      >
        <div className="space-y-3">
          {toggleState.listChanged && (
            <Alert tone="warning" role="alert" title="La liste a changé depuis votre vérification.">
              Un rendez-vous a été réservé ou déplacé entre-temps : rien n&apos;a été enregistré. Vérifiez la nouvelle liste avant de confirmer.
            </Alert>
          )}
          <p className="text-sm text-ink-muted">
            <span className="font-semibold text-ink">{what}</span>
            <br />
            {ruleWhen(rule)}
          </p>
          <p id={ids.impacted} className="text-sm font-semibold text-ink">
            {count > 1 ? `Rendez-vous concernés (${count})` : "Rendez-vous concerné"}
          </p>
          <ImpactedLessons lessons={impacted} labelledBy={ids.impacted} />
          <p className="text-sm text-ink-muted">
            Leur horaire d&apos;origine est conservé : vous les replanifiez depuis le planning. Les séances passées, effectuées ou annulées ne
            changent pas.
          </p>
        </div>
        <form action={toggleAction} className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <input type="hidden" name="ruleId" value={rule.id} />
          <input type="hidden" name="active" value="1" />
          <input type="hidden" name="confirm" value="1" />
          {/* Exactly the lessons listed above: one booked meanwhile makes the server ask again. */}
          <input type="hidden" name="confirmed" value={impacted.map((lesson) => lesson.lessonId).join(",")} />
          <Button variant="secondary" onClick={() => setDismissed(toggleAttempt)}>
            Annuler
          </Button>
          <SubmitButton pendingLabel="Réactivation…">
            {count > 1 ? `Confirmer et passer ${count} RDV à replanifier` : "Confirmer et passer 1 RDV à replanifier"}
          </SubmitButton>
        </form>
      </Dialog>

      {/* « Supprimer la règle »: our own confirmation (never the browser's). */}
      <Dialog
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        title="Supprimer la règle ?"
        description={what}
      >
        <div className="space-y-3 text-sm text-ink-muted">
          <p>{ruleWhen(rule)}.</p>
          <p>
            La règle disparaît du planning et les créneaux qu&apos;elle bloquait redeviennent disponibles. Les rendez-vous déjà « À
            replanifier » le restent : vous décidez de leur nouvel horaire. La suppression est tracée dans le journal.
          </p>
          {rule.active && <p>Pour suspendre la règle sans la perdre, désactivez-la plutôt.</p>}
          {deleteError && (
            <Alert tone="danger" role="alert">
              {deleteError}
            </Alert>
          )}
        </div>
        <form action={deleteAction} className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <input type="hidden" name="ruleId" value={rule.id} />
          <Button variant="secondary" onClick={() => setDeleteOpen(false)}>
            Annuler
          </Button>
          <SubmitButton variant="danger" icon={<Trash2 className="size-4" aria-hidden />} pendingLabel="Suppression…">
            Supprimer la règle
          </SubmitButton>
        </form>
      </Dialog>
    </div>
  );

}

function EditButton({ rule, onEdit, primary }: { rule: UnavailabilityRule; onEdit: (rule: UnavailabilityRule) => void; primary?: boolean }) {
  return (
    <Button variant={primary ? "primary" : "secondary"} icon={<Pencil className="size-4" aria-hidden />} onClick={() => onEdit(rule)}>
      Modifier
    </Button>
  );
}

function DeleteButton({ onOpen }: { onOpen: () => void }) {
  return (
    <Button variant="danger-ghost" icon={<Trash2 className="size-4" aria-hidden />} onClick={onOpen} aria-haspopup="dialog">
      Supprimer la règle
    </Button>
  );
}

/** « Désactiver » frees the capacity at once; « Réactiver » may first ask to confirm the displaced lessons. */
function ToggleForm({
  rule,
  action,
  buttonRef,
}: {
  rule: UnavailabilityRule;
  action: (formData: FormData) => void;
  buttonRef: Ref<HTMLButtonElement>;
}) {
  return (
    <form action={action} className="contents">
      <input type="hidden" name="ruleId" value={rule.id} />
      <input type="hidden" name="active" value={rule.active ? "0" : "1"} />
      <input type="hidden" name="confirm" value="0" />
      <SubmitButton
        ref={buttonRef}
        variant="secondary"
        icon={rule.active ? <PowerOff className="size-4" aria-hidden /> : <Power className="size-4" aria-hidden />}
        pendingLabel={rule.active ? "Désactivation…" : "Réactivation…"}
      >
        {rule.active ? "Désactiver" : "Réactiver"}
      </SubmitButton>
    </form>
  );
}
