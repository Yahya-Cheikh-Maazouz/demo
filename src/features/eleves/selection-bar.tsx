"use client";

// Above the columns of the « Élèves » list once somebody is ticked: the group actions. Each one
// first shows who is concerned and who is left out, then waits for the confirmation.

import { useEffect, useRef, useState } from "react";
import { Archive, CircleAlert, CircleCheck, FileSignature, MessageSquare, ShieldCheck, Wallet, X } from "lucide-react";
import { inputStyles } from "@/components/ui/field";
import { CompactButton, DialogFooter, ErrorNote, ModuleDialog, useRun } from "@/features/relances/ui";
import { cn } from "@/lib/cn";
import type { GroupAction, GroupOutcome, GroupPlan } from "@/lib/student-group";
import { groupPlanAction, runGroupActionAction } from "./group-actions";
import { useStudentSelection } from "./student-selection";

const COMMANDS = [
  { action: "solde", label: "Relancer le solde", icon: Wallet, title: "Relancer le solde", confirm: "Envoyer la relance" },
  { action: "contrat", label: "Relancer le contrat", icon: FileSignature, title: "Relancer le contrat à signer", confirm: "Envoyer la relance" },
  { action: "message", label: "Envoyer un message", icon: MessageSquare, title: "Envoyer un message", confirm: "Envoyer le message" },
  { action: "archiver", label: "Archiver", icon: Archive, title: "Archiver les dossiers", confirm: "Archiver" },
] as const satisfies ReadonlyArray<{ action: GroupAction; [key: string]: unknown }>;

const students = (count: number) => `${count} élève${count > 1 ? "s" : ""}`;
const BUTTON =
  "inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-white/25 bg-white/10 px-2.5 text-[13px] font-semibold whitespace-nowrap text-white transition-colors hover:bg-white/20 focus-visible:ring-3 focus-visible:ring-white/60 focus-visible:outline-none aria-disabled:cursor-not-allowed aria-disabled:opacity-55 max-lg:min-h-11";

type Names = Record<string, string>;

export function SelectionBar({ names, canManage, canSeeDebts }: { names: Names; canManage: boolean; canSeeDebts: boolean }) {
  const { selectedIds, pageIds, keep } = useStudentSelection();
  const [open, setOpen] = useState<GroupAction | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const count = selectedIds.length;
  if (count === 0) return null;
  const elsewhere = selectedIds.filter((id) => !pageIds.includes(id)).length;
  return (
    <div data-selection-bar role="region" aria-label="Actions sur la sélection" className="z-20 flex min-h-[52px] flex-wrap items-center gap-x-3 gap-y-2 bg-[#0b4a41] px-3 py-2 text-white md:sticky md:top-(--staff-bar-height)">
      <div className="mr-auto min-w-0">
        <p role="status" className="text-[13px] leading-tight font-bold">{students(count)} sélectionné{count > 1 ? "s" : ""}{elsewhere > 0 && <span className="font-medium"> · dont {elsewhere} hors de cette page</span>}</p>
        <p className="mt-0.5 flex items-center gap-1 text-xs text-white/80"><ShieldCheck className="size-3.5" aria-hidden />Action groupée sécurisée</p>
      </div>
      {canManage && COMMANDS.map(({ action, label, icon: Icon }) => {
        const reason = action === "solde" && !canSeeDebts ? "Vous n’avez pas accès aux impayés." : null;
        return (
          <button key={action} type="button" aria-haspopup="dialog" aria-disabled={reason ? true : undefined} title={reason ?? undefined} onClick={() => (reason ? setNotice(reason) : setOpen(action))} className={BUTTON}>
            <Icon className="size-4" aria-hidden />{label}
          </button>
        );
      })}
      <button type="button" onClick={() => keep()} className={cn(BUTTON, "border-transparent bg-transparent")}><X className="size-4" aria-hidden />Annuler</button>
      {notice && <p role="alert" className="w-full text-xs font-medium">{notice}</p>}
      {open && <GroupDialog key={open} action={open} ids={selectedIds} names={names} onClose={() => setOpen(null)} onDone={(failed) => { setOpen(null); keep(failed); }} />}
    </div>
  );
}

function GroupDialog({ action, ids, names, onClose, onDone }: { action: GroupAction; ids: string[]; names: Names; onClose: () => void; onDone: (failed: string[]) => void }) {
  const command = COMMANDS.find((c) => c.action === action)!;
  const [plan, setPlan] = useState<GroupPlan | null>(null);
  const [outcomes, setOutcomes] = useState<GroupOutcome[] | null>(null);
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const requestId = useRef<string>(null);
  // The selection as it was when the dialog opened: nobody else is added meanwhile.
  const [scope] = useState(ids);
  const { pending, error, setError, run } = useRun();
  const nameOf = (id: string) => names[id] ?? "Élève";

  useEffect(() => {
    let current = true;
    groupPlanAction(action, scope).then(
      (result) => {
        if (!current) return;
        if (result.ok) setPlan(result.data.plan);
        else setError(result.error);
      },
      () => current && setError("Le serveur n'a pas répondu. Fermez puis réessayez."),
    );
    return () => {
      current = false;
    };
  }, [action, scope, setError]);

  const failed = outcomes?.filter((o) => !o.ok) ?? [];
  const send = (targets: string[]) => {
    requestId.current ??= crypto.randomUUID();
    const input = { requestId: requestId.current, subject, body };
    run(() => runGroupActionAction(action, targets, input), ({ data }) =>
      setOutcomes((before) => [...(before ?? []).filter((o) => !data.outcomes.some((x) => x.studentId === o.studentId)), ...data.outcomes]));
  };
  const close = () => (outcomes ? onDone(failed.map((o) => o.studentId)) : onClose());
  const incomplete = action === "message" && (!subject.trim() || !body.trim());

  return (
    <ModuleDialog
      title={outcomes ? "Compte rendu" : command.title}
      description={outcomes ? `${command.title} · ${students(outcomes.length - failed.length)} sur ${outcomes.length}` : `${students(scope.length)} sélectionné${scope.length > 1 ? "s" : ""}${action === "archiver" ? "" : " · messagerie interne, un message séparé par élève"}`}
      onClose={close}
    >
      {!plan && !error && <p role="status" className="text-[13px] text-ink-muted">Vérification de la sélection…</p>}
      {outcomes ? (
        <ul className="divide-y divide-line rounded-lg border border-line text-[13px]">
          {outcomes.map((o) => (
            <li key={o.studentId} className="flex items-start gap-2 px-3 py-2">
              {o.ok ? <CircleCheck className="mt-0.5 size-4 shrink-0 text-success" aria-hidden /> : <CircleAlert className="mt-0.5 size-4 shrink-0 text-danger" aria-hidden />}
              <span><strong className="font-semibold">{nameOf(o.studentId)}</strong> · <span className="sr-only">{o.ok ? "Réussi : " : "Échec : "}</span>{o.detail}</span>
            </li>
          ))}
        </ul>
      ) : plan && (
        <div className="space-y-3 text-[13px]">
          {action === "message" && plan.targets.length > 0 && (
            <>
              <label className="block font-semibold">Objet<input data-autofocus value={subject} maxLength={120} onChange={(e) => setSubject(e.target.value)} className={cn(inputStyles, "mt-1 h-10! text-[13px]! font-normal max-sm:text-base!")} /></label>
              <label className="block font-semibold">Message<textarea value={body} rows={5} maxLength={2000} onChange={(e) => setBody(e.target.value)} className={cn(inputStyles, "mt-1 h-auto! py-2 text-[13px]! font-normal max-sm:text-base!")} /></label>
            </>
          )}
          <section>
            <h3 className="text-[13px]! font-bold">{plan.targets.length > 0 ? `${students(plan.targets.length)} concerné${plan.targets.length > 1 ? "s" : ""}` : "Aucun élève concerné"}</h3>
            {plan.targets.length > 0 && (
              <ul className="mt-1.5 divide-y divide-line rounded-lg border border-line">
                {plan.targets.map((x) => (
                  <li key={x.studentId} className="px-3 py-2">
                    <strong className="font-semibold">{nameOf(x.studentId)}</strong> <span className="text-ink-muted">· {action === "archiver" ? x.detail : `Destinataire : ${x.detail}`}</span>
                    {x.message && <details className="mt-0.5"><summary className="w-fit cursor-pointer font-semibold text-brand">Lire le message</summary><p className="mt-1 rounded-lg bg-subtle px-3 py-2 whitespace-pre-line">{x.message}</p></details>}
                  </li>
                ))}
              </ul>
            )}
          </section>
          {plan.excluded.length > 0 && (
            <section>
              <h3 className="text-[13px]! font-bold">{students(plan.excluded.length)} exclu{plan.excluded.length > 1 ? "s" : ""}</h3>
              <ul className="mt-1.5 divide-y divide-line rounded-lg border border-line bg-subtle">
                {plan.excluded.map((x) => <li key={x.studentId} className="px-3 py-2"><strong className="font-semibold">{nameOf(x.studentId)}</strong> <span className="text-ink-muted">· {x.reason}</span></li>)}
              </ul>
            </section>
          )}
          {action === "archiver" && plan.targets.length > 0 && <p className="text-ink-muted">Les dossiers, factures et historiques restent consultables dans l’onglet « Archivés ». Aucune relance ne partira plus.</p>}
        </div>
      )}
      <ErrorNote>{error}</ErrorNote>
      <DialogFooter>
        {outcomes ? (
          <>
            {failed.length > 0 && <CompactButton disabled={pending} onClick={() => send(failed.map((o) => o.studentId))}>{pending ? "Nouvel essai…" : `Réessayer pour ${students(failed.length)}`}</CompactButton>}
            <CompactButton tone="green" onClick={close}>Terminer</CompactButton>
          </>
        ) : (
          <>
            <CompactButton onClick={onClose}>{plan?.targets.length === 0 ? "Fermer" : "Annuler"}</CompactButton>
            {plan && plan.targets.length > 0 && (
              <CompactButton tone={action === "archiver" ? "danger" : "green"} disabled={pending || incomplete} onClick={() => send(plan.targets.map((x) => x.studentId))}>
                {pending ? "En cours…" : `${command.confirm} · ${students(plan.targets.length)}`}
              </CompactButton>
            )}
          </>
        )}
      </DialogFooter>
    </ModuleDialog>
  );
}
