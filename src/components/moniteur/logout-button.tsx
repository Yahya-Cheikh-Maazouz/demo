"use client";

import { useActionState, useRef, useState, type FormEvent, type ReactNode } from "react";
import { unstable_rethrow } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { logout } from "@/features/auth/logout";
import { cn } from "@/lib/cn";
import { forgetOfflinePages } from "./offline-pages";
import { forgetActiveFieldSync, getActiveFieldSync } from "./sync/registry";
import { useOnline } from "./use-online";

type LogoutState = { failed: boolean };

/**
 * "Se déconnecter" of the instructor space. Disabled offline: the session could not end, and the
 * saved day must stay available. The pages saved for offline use (student names, phones) are
 * deleted once the sign-out went through, just before the redirect to /connexion (which deletes
 * them too). A network failure leaves both the session and the saved copies in place.
 * The instructor's local database (Terrain view: planning copy, sync queue, drafts, proofs) is
 * deleted at the same moment; when actions are still unsent, a warning asks first.
 */
export function LogoutButton({
  className,
  label,
  tone = "light",
  children,
}: {
  className: string;
  label?: string;
  /** "dark": in the sidebar. */
  tone?: "light" | "dark";
  children: ReactNode;
}) {
  const online = useOnline();
  const formRef = useRef<HTMLFormElement>(null);
  /** The instructor chose « Se déconnecter quand même »: the next submit goes through. */
  const confirmed = useRef(false);
  const [unsent, setUnsent] = useState(0);
  const [state, action, pending] = useActionState<LogoutState>(async () => {
    try {
      await logout();
    } catch (error) {
      try {
        // The sign-out answers with a redirect (rethrown below): the session is over.
        unstable_rethrow(error);
      } catch (redirect) {
        await forgetActiveFieldSync().catch(() => undefined);
        await forgetOfflinePages();
        throw redirect;
      }
      return { failed: true };
    }
    return { failed: false };
  }, { failed: false });

  /** Actions entered on this device and not applied by the server yet would be lost: ask first. */
  function onSubmit(event: FormEvent<HTMLFormElement>) {
    if (confirmed.current) {
      confirmed.current = false;
      return;
    }
    const engine = getActiveFieldSync();
    if (!engine) return;
    // The count reads the local database: submit again once it is known.
    event.preventDefault();
    void engine
      .unsentCount()
      .catch(() => 0)
      .then((count) => {
        if (count > 0) {
          setUnsent(count);
          return;
        }
        confirmed.current = true;
        formRef.current?.requestSubmit();
      });
  }

  return (
    <>
      <form ref={formRef} action={action} onSubmit={onSubmit} className="relative">
        <button
          type="submit"
          className={cn(className, "disabled:cursor-not-allowed disabled:opacity-40")}
          aria-label={label}
          title={online ? label : "Indisponible hors connexion"}
          disabled={!online || pending}
          aria-busy={pending || undefined}
        >
          {children}
        </button>
        {state.failed && (
          <p
            role="alert"
            className={cn(
              "text-xs font-medium text-danger",
              tone === "dark" ? "absolute right-0 bottom-full mb-2 w-56 rounded-xl bg-danger-soft p-2.5 shadow-raised" : "px-3 pt-1",
            )}
          >
            La déconnexion n&apos;a pas abouti : réessayez avec du réseau.
          </p>
        )}
      </form>
      <Dialog
        open={unsent > 0}
        onClose={() => setUnsent(0)}
        title="Des actions ne sont pas encore envoyées"
        description={`${unsent > 1 ? `${unsent} actions saisies` : "1 action saisie"} sur cet appareil (clôture signée, livret, schéma…) ${unsent > 1 ? "n'ont" : "n'a"} pas encore été ${unsent > 1 ? "transmises" : "transmise"} au secrétariat. Si vous vous déconnectez maintenant, ${unsent > 1 ? "elles seront effacées" : "elle sera effacée"} de cet appareil.`}
        footer={
          <>
            <Button
              variant="danger-ghost"
              onClick={() => {
                setUnsent(0);
                confirmed.current = true;
                formRef.current?.requestSubmit();
              }}
            >
              Se déconnecter quand même
            </Button>
            <Button
              onClick={() => {
                setUnsent(0);
                void getActiveFieldSync()?.syncNow();
              }}
            >
              Rester et synchroniser
            </Button>
          </>
        }
      />
    </>
  );
}
