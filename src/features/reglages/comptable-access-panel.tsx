"use client";

import { useActionState, useId } from "react";
import { ShieldCheck, UserRoundPlus } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { SubmitButton } from "@/components/ui/submit-button";
import type { TeamMember } from "@/lib/types";
import { inviteComptableAction, revokeComptableAction, updateComptableAccessAction, type ComptableAccessActionState } from "./comptable-access-actions";

// Not in the actions file: a "use server" file only exports async functions.
const EMPTY_COMPTABLE_ACCESS_STATE: ComptableAccessActionState = { message: "", error: false, attempt: 0 };

export function ComptableAccessPanel({ members, offices }: { members: TeamMember[]; offices: string[] }) {
  const accounts = members.filter((member) => member.role === "comptable");
  const id = useId();
  return (
    <section aria-labelledby={`${id}-title`} className="mt-5 border-t border-line pt-5">
      <div className="mb-3 flex items-start gap-3"><span className="grid size-9 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand"><ShieldCheck className="size-5" aria-hidden /></span><div><h3 id={`${id}-title`} className="font-semibold text-ink">Accès Comptable</h3><p className="mt-1 text-sm text-ink-muted">Compte nominatif, agences autorisées et permission d’export indépendante. Le Comptable garde uniquement la lecture financière.</p></div></div>
      <Card><CardHeader title="Créer un accès" description="Le compte commence sans permission d’export. Sans agence sélectionnée, il ne reçoit aucune donnée." icon={<UserRoundPlus className="size-5" aria-hidden />} /><CardBody>
        <InviteForm offices={offices} />
      </CardBody></Card>
      <div className="mt-3 space-y-3">
        {accounts.length === 0 ? <p className="rounded-xl border border-dashed border-line px-3 py-4 text-sm text-ink-muted">Aucun accès Comptable n’est encore configuré.</p> : accounts.map((member) => <MemberAccessForm key={member.id} member={member} offices={offices} />)}
      </div>
    </section>
  );
}

function InviteForm({ offices }: { offices: string[] }) {
  const [state, action] = useActionState(inviteComptableAction, EMPTY_COMPTABLE_ACCESS_STATE);
  return <form action={action} className="grid gap-3 sm:grid-cols-2">
    <label className="grid gap-1 text-xs font-semibold text-ink-muted">Prénom<input name="firstName" required maxLength={60} autoComplete="given-name" className="h-9 rounded-xl border border-line-strong bg-surface px-3 text-sm font-normal text-ink" /></label>
    <label className="grid gap-1 text-xs font-semibold text-ink-muted">Nom<input name="lastName" required maxLength={60} autoComplete="family-name" className="h-9 rounded-xl border border-line-strong bg-surface px-3 text-sm font-normal text-ink" /></label>
    <label className="grid gap-1 text-xs font-semibold text-ink-muted">E-mail nominatif<input name="email" type="email" required maxLength={254} autoComplete="email" className="h-9 rounded-xl border border-line-strong bg-surface px-3 text-sm font-normal text-ink" /></label>
    <label className="grid gap-1 text-xs font-semibold text-ink-muted">Cabinet (facultatif)<input name="cabinet" maxLength={120} className="h-9 rounded-xl border border-line-strong bg-surface px-3 text-sm font-normal text-ink" /></label>
    <fieldset className="sm:col-span-2"><legend className="text-xs font-semibold text-ink-muted">Agences autorisées</legend><div className="mt-1 flex flex-wrap gap-2">{offices.length ? offices.map((office) => <label key={office} className="flex min-h-9 items-center gap-2 rounded-xl border border-line px-3 text-sm"><input type="checkbox" name="office" value={office} className="size-4 accent-brand" />{office}</label>) : <p className="text-sm text-warning">Aucune agence n’est déclarée pour cette auto-école.</p>}</div></fieldset>
    <div className="sm:col-span-2 flex flex-wrap items-center gap-3"><SubmitButton className="az-btn min-h-9 border border-brand bg-brand px-4 text-sm font-semibold text-on-brand">Créer l’accès</SubmitButton><span className="text-xs text-ink-muted">Permission d’export : désactivée par défaut.</span></div>
    {state.message && <p role={state.error ? "alert" : "status"} className={`sm:col-span-2 text-sm ${state.error ? "text-danger" : "text-success"}`}>{state.message}</p>}
    {state.provisionalPassword && <Alert tone="warning" className="sm:col-span-2" title="Mot de passe provisoire, affiché une seule fois"><code className="font-mono text-base font-bold tracking-wider text-ink select-all">{state.provisionalPassword}</code><span className="mt-1 block">Aucun e-mail n’est envoyé : transmettez-le à la personne par un canal sûr.</span></Alert>}
  </form>;
}

function MemberAccessForm({ member, offices }: { member: TeamMember; offices: string[] }) {
  const [state, action] = useActionState(updateComptableAccessAction, EMPTY_COMPTABLE_ACCESS_STATE);
  const [revoke, revokeAction] = useActionState(revokeComptableAction, EMPTY_COMPTABLE_ACCESS_STATE);
  return <Card className={member.status === "desactive" ? "opacity-70" : undefined}><CardBody>
    <div className="flex flex-wrap items-start justify-between gap-3"><div><h4 className="font-semibold text-ink">{member.firstName} {member.lastName}</h4><p className="text-sm text-ink-muted">{member.email}{member.cabinet ? ` · ${member.cabinet}` : ""}</p></div><span className="rounded-full bg-subtle px-2.5 py-1 text-xs font-semibold text-ink-muted">{member.status === "actif" ? "Actif" : member.status === "invitation" ? "Invitation" : "Révoqué"}</span></div>
    {member.status !== "desactive" ? <div className="mt-3 grid gap-3 border-t border-line pt-3">
      <form action={action} className="grid gap-3">
        <input type="hidden" name="memberId" value={member.id} />
        <fieldset><legend className="text-xs font-semibold text-ink-muted">Agences autorisées</legend><div className="mt-1 flex flex-wrap gap-2">{offices.map((office) => <label key={office} className="flex min-h-9 items-center gap-2 rounded-xl border border-line px-3 text-sm"><input type="checkbox" name="office" value={office} defaultChecked={member.offices?.includes(office)} className="size-4 accent-brand" />{office}</label>)}</div>{!member.offices?.length && <p className="mt-1 text-xs text-warning">Aucune donnée financière ne sera accessible tant qu’une agence n’est pas choisie.</p>}</fieldset>
        <label className="flex min-h-9 items-center gap-2 rounded-xl border border-line px-3 text-sm"><input type="checkbox" name="export" defaultChecked={member.permissions.includes("comptabilite.exporter")} className="size-4 accent-brand" />Autoriser l’export comptable CSV</label>
        <div><SubmitButton className="az-btn min-h-9 border border-brand bg-brand px-4 text-sm font-semibold text-on-brand">Enregistrer l’accès</SubmitButton></div>
        {state.message && <p role={state.error ? "alert" : "status"} className={`text-sm ${state.error ? "text-danger" : "text-success"}`}>{state.message}</p>}
      </form>
      <form action={revokeAction} className="flex flex-wrap items-center gap-2"><input type="hidden" name="memberId" value={member.id} /><Button type="submit" variant="secondary">Révoquer l’accès</Button>{revoke.message && <p role={revoke.error ? "alert" : "status"} className={`text-sm ${revoke.error ? "text-danger" : "text-success"}`}>{revoke.message}</p>}</form>
    </div> : <p className="mt-2 text-sm text-ink-muted">Les sessions suivantes sont refusées. Réactivation possible uniquement par le gérant.</p>}
  </CardBody></Card>;
}

