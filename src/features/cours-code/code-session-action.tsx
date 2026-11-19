"use client";

import { useActionState } from "react";
import { BadgeCheck, CircleSlash, Lock, UserMinus, UserPlus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SubmitButton } from "@/components/ui/submit-button";
import { INITIAL_CODE_SESSION_STATE, type CodeSessionActionKind } from "./action-state";
import { codeSessionAction } from "./student-actions";

/**
 * Action cell of a code session (student, section 2). One component for every state, so the
 * message of the last action stays visible after refresh() re-renders the row with its new state
 * (« S'inscrire » → « Inscrit »). `context` names the session for screen readers
 * (« Signalisation, mer. 18 nov. 18:00 »): the buttons repeat on every row.
 */
export function CodeSessionAction({
  sessionId,
  kind,
  context,
  size = "md",
}: {
  sessionId: string;
  kind: CodeSessionActionKind;
  context: string;
  size?: "sm" | "md";
}) {
  const [state, formAction] = useActionState(codeSessionAction, INITIAL_CODE_SESSION_STATE);
  const registered = kind === "inscrit" || kind === "inscrit_clos" || kind === "inscrit_lecture_seule";

  return (
    <div className="flex flex-col items-start gap-1.5">
      <div className="flex flex-wrap items-center gap-2">
        {registered && (
          <Badge tone="success" icon={BadgeCheck}>
            Inscrit
          </Badge>
        )}
        <KindControl kind={kind} sessionId={sessionId} context={context} size={size} formAction={formAction} />
      </div>
      {state.status === "error" && (
        <p key={state.attempt} role="alert" className="max-w-xs text-sm font-medium text-danger">
          {state.message}
        </p>
      )}
      {state.status === "success" && (
        <p key={state.attempt} role="status" className="max-w-xs text-sm text-success">
          {state.message}
        </p>
      )}
    </div>
  );
}

function KindControl({
  kind,
  sessionId,
  context,
  size,
  formAction,
}: {
  kind: CodeSessionActionKind;
  sessionId: string;
  context: string;
  size: "sm" | "md";
  formAction: (formData: FormData) => void;
}) {
  switch (kind) {
    case "inscrire":
      return (
        <form action={formAction}>
          <input type="hidden" name="sessionId" value={sessionId} />
          <input type="hidden" name="intent" value="inscrire" />
          <SubmitButton size={size} icon={<UserPlus className="size-4" aria-hidden />} pendingLabel="Inscription…" aria-label={`S'inscrire : ${context}`}>
            S&apos;inscrire
          </SubmitButton>
        </form>
      );
    case "inscrit":
      return (
        <form action={formAction}>
          <input type="hidden" name="sessionId" value={sessionId} />
          <input type="hidden" name="intent" value="desinscrire" />
          <SubmitButton
            size={size}
            variant="secondary"
            icon={<UserMinus className="size-4" aria-hidden />}
            pendingLabel="Désinscription…"
            aria-label={`Se désinscrire : ${context}`}
          >
            Se désinscrire
          </SubmitButton>
        </form>
      );
    case "complet":
      return (
        <Button size={size} variant="secondary" disabled icon={<CircleSlash className="size-4" aria-hidden />} aria-label={`Complet : ${context}`}>
          Complet
        </Button>
      );
    case "inscrit_clos":
      return <Note icon>Désinscription close</Note>;
    case "commencee":
      return <Note>Séance commencée</Note>;
    case "indisponible":
      return <Note icon>Inscription indisponible</Note>;
    case "inscrit_lecture_seule":
      return null;
  }
}

function Note({ children, icon }: { children: string; icon?: boolean }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-sm text-ink-muted">
      {icon && <Lock className="size-3.5 shrink-0" aria-hidden />}
      {children}
    </span>
  );
}
