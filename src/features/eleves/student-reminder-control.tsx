"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { BellRing, History, Mail, MessageSquareText } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { inputStyles } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { reminderLabels, reminderReasons, type ReminderChannel, type ReminderReason } from "@/lib/student-reminders";
import { INITIAL_STUDENT_FILE_STATE } from "./action-state";
import { prepareStudentReminderAction } from "./student-reminder-action";

type Props = {
  studentId: string;
  firstName: string;
  email: string;
  phone: string;
  reason: ReminderReason | null;
  automatic: boolean;
  canManage: boolean;
  hasHistory: boolean;
  compact?: boolean;
  defaultChannel: ReminderChannel;
};

type ManualReminderFormProps = {
  studentId: string;
  firstName: string;
  email: string;
  phone: string;
  initialReason: ReminderReason | null;
  defaultChannel: ReminderChannel;
  canEmail: boolean;
  canSms: boolean;
  onClose: () => void;
};

function template(firstName: string, reason: ReminderReason) {
  return `Bonjour ${firstName},\n\nNous faisons le point sur votre formation : ${reminderLabels[reason].toLocaleLowerCase("fr-FR")}.\nPouvez-vous revenir vers l’auto-école afin que nous organisions la suite ?\n\nBonne journée,\nVotre auto-école`;
}

function draftHref(channel: ReminderChannel, email: string, phone: string, message: string) {
  if (channel === "SMS" && phone) return `sms:${encodeURIComponent(phone)}?body=${encodeURIComponent(message)}`;
  if (channel === "E-mail" && email) return `mailto:${email}?subject=${encodeURIComponent("Point sur votre formation")}&body=${encodeURIComponent(message)}`;
  return null;
}

export function StudentReminderControl(props: Props) {
  if (props.reason && (props.automatic || !props.canManage)) {
    return <Link href={`/gestion/eleves/${props.studentId}?onglet=historique#relances`} title="Voir l’historique des relances" className="inline-flex min-w-0 items-center gap-1 text-[11px] font-semibold text-brand hover:underline">
      <History className="size-3.5 shrink-0" aria-hidden /> <span className="truncate">Voir l’historique</span>
    </Link>;
  }
  if (!props.reason) {
    if (props.hasHistory) return <Link href={`/gestion/eleves/${props.studentId}?onglet=historique#relances`} title="Voir l’historique des relances" className="inline-flex min-w-0 items-center gap-1 text-[11px] font-semibold text-brand hover:underline">
      <History className="size-3.5 shrink-0" aria-hidden /> <span className="truncate">Voir l’historique</span>
    </Link>;
    return <Link href={`/gestion/eleves/${props.studentId}`} className="inline-flex min-w-0 items-center gap-1 text-[11px] font-semibold text-brand hover:underline">
      <History className="size-3.5 shrink-0" aria-hidden /> <span className="truncate">Voir la fiche</span>
    </Link>;
  }
  return <ManualReminderDialog {...props} />;
}

function ManualReminderDialog({ studentId, firstName, email, phone, reason: initialReason, defaultChannel, compact = false }: Props) {
  const [open, setOpen] = useState(false);
  const [formInstance, setFormInstance] = useState(0);
  const canEmail = Boolean(email.trim());
  const canSms = Boolean(phone.trim());
  const openDialog = () => {
    setFormInstance((current) => current + 1);
    setOpen(true);
  };
  return <>
    <Button
      variant="secondary"
      size="sm"
      className={compact ? "h-8 gap-1 rounded-lg px-2 text-xs staff:h-8 staff:gap-1 staff:px-2 staff:text-xs" : undefined}
      icon={<BellRing className={compact ? "size-3" : "size-3.5"} aria-hidden />}
      onClick={openDialog}
    >Relancer</Button>
    <Dialog open={open} onClose={() => setOpen(false)} title={`Relancer ${firstName}`} description="Choisissez le motif et le canal. La relance sera consignée comme préparée ; l’envoi restera à confirmer dans votre messagerie.">
      <ManualReminderForm key={formInstance} studentId={studentId} firstName={firstName} email={email} phone={phone} initialReason={initialReason} defaultChannel={defaultChannel} canEmail={canEmail} canSms={canSms} onClose={() => setOpen(false)} />
    </Dialog>
  </>;
}

function ManualReminderForm({ studentId, firstName, email, phone, initialReason, defaultChannel, canEmail, canSms, onClose }: ManualReminderFormProps) {
  const [state, formAction] = useActionState(prepareStudentReminderAction, INITIAL_STUDENT_FILE_STATE);
  const [reason, setReason] = useState<ReminderReason | "">(initialReason ?? "");
  const availableDefault = defaultChannel === "SMS" && canSms ? "SMS" : canEmail ? "E-mail" : "SMS";
  const [channel, setChannel] = useState<ReminderChannel>(availableDefault);
  const [message, setMessage] = useState(initialReason ? template(firstName, initialReason) : "");
  const preparedHref = reason ? draftHref(channel, email, phone, message) : null;
  const noContact = !canEmail && !canSms;

  return <form action={formAction} className="mt-4 space-y-3">
    <input type="hidden" name="studentId" value={studentId} />
    <label className="block space-y-1.5 text-sm font-semibold text-ink">Motif
      <select name="reason" required value={reason} onChange={(event) => {
        const next = event.target.value as ReminderReason | "";
        setReason(next);
        if (next) setMessage(template(firstName, next));
      }} className={inputStyles}>
        <option value="">Choisir un motif</option>
        {reminderReasons.map((item) => <option key={item} value={item}>{reminderLabels[item]}</option>)}
      </select>
    </label>
    {canEmail && canSms ? <label className="block space-y-1.5 text-sm font-semibold text-ink">Canal
      <select name="channel" value={channel} onChange={(event) => setChannel(event.target.value as ReminderChannel)} className={inputStyles}>
        <option value="E-mail">E-mail · {email}</option><option value="SMS">SMS · {phone}</option>
      </select>
    </label> : <input type="hidden" name="channel" value={canEmail ? "E-mail" : "SMS"} />}
    {noContact && <Alert tone="warning">Ajoutez un e-mail ou un numéro de téléphone à la fiche avant de préparer une relance.</Alert>}
    <label className="block space-y-1.5 text-sm font-semibold text-ink">Message
      <textarea name="message" required maxLength={2000} rows={5} value={message} onChange={(event) => setMessage(event.target.value)} className={`${inputStyles} h-auto py-2.5`} placeholder="Choisissez un motif pour préparer un message…" />
    </label>
    <label className="block space-y-1.5 text-sm font-semibold text-ink">Commentaire interne <span className="font-normal text-ink-subtle">· facultatif</span>
      <textarea name="comment" maxLength={500} rows={2} className={`${inputStyles} h-auto py-2.5`} placeholder="Contexte ou note pour l’équipe…" />
    </label>
    {state.status === "error" && state.message && <Alert tone="danger" role="alert">{state.message}</Alert>}
    {state.status === "success" && state.message && <Alert tone="success">{state.message}</Alert>}
    <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
      <Button variant="secondary" onClick={onClose}>Fermer</Button>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center">
        {state.status === "success" && <>
          <Link href={`/gestion/eleves/${studentId}?onglet=historique#relances`} onClick={onClose} className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-line-strong px-3 text-sm font-semibold text-ink hover:bg-subtle">
            <History className="size-4" aria-hidden /> Historique
          </Link>
          {preparedHref && <a href={preparedHref} className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-line-strong px-3 text-sm font-semibold text-ink hover:bg-subtle">
            {channel === "SMS" ? <MessageSquareText className="size-4" aria-hidden /> : <Mail className="size-4" aria-hidden />} Ouvrir {channel}
          </a>}
        </>}
        {state.status !== "success" && <SubmitButton pendingLabel="Enregistrement…" disabled={noContact || !reason}>Enregistrer et préparer</SubmitButton>}
      </div>
    </div>
  </form>;
}
