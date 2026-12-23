"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { inputStyles } from "@/components/ui/field";
import { cn } from "@/lib/cn";
import { formatCurrency, formatDateShort, formatTime } from "@/lib/format";
import { DELIVERY_LABELS, type ReminderQueueItem, type ReminderReply, type RemindersDay } from "@/lib/student-reminders";
import { answerReplyAction, callDoneAction, notPaidAction, postponeAction, replyHandledAction, setModeAction } from "./actions";
import { PreparationDialog } from "./preparation-dialog";
import { compact, CompactButton, DialogFooter, ErrorNote, ModuleDialog, Tag, useRun } from "./ui";

const CARD = "rounded-xl border border-line-strong bg-surface";
const NAME = "font-semibold text-ink hover:text-brand";
const TASK_BUTTON = "min-h-[26px] px-2";

const fileHref = (studentId: string, tab?: string) => `/gestion/eleves/${studentId}${tab ? `?onglet=${tab}` : ""}`;

/** « Relances du jour »: what AutoZen prepared for today. Nothing leaves without a click. */
export function DayView({ day, canManage }: { day: RemindersDay; canManage: boolean }) {
  const [preparing, setPreparing] = useState<string | null>(null);
  const [calling, setCalling] = useState<ReminderQueueItem | null>(null);
  const { pending, error, run } = useRun();
  const counters = [
    [day.queue.length, "à envoyer"],
    [day.toHandle.length, "à traiter (appel ou décision)"],
    [day.postponed, "reportées à demain"],
    [day.stoppedToday, "arrêtées aujourd’hui"],
  ] as const;

  return (
    <div className="space-y-2">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl leading-7 font-bold tracking-tight text-ink">Relances du jour</h1>
          <p className="mt-1 text-[13px] text-ink">
            {day.enabled
              ? "L’application prépare le message. Vous l’envoyez depuis votre messagerie, puis vous confirmez."
              : "Les relances sont suspendues. Aucune relance n’est proposée tant que vous ne les reprenez pas."}
          </p>
        </div>
        {canManage && (
          <CompactButton tone={day.enabled ? "white" : "green"} disabled={pending} onClick={() => run(() => setModeAction(!day.enabled))}>
            {day.enabled ? "Tout suspendre" : "Reprendre"}
          </CompactButton>
        )}
      </header>

      <dl className="grid grid-cols-2 gap-[7px] pt-1 lg:grid-cols-4">
        {counters.map(([count, label]) => (
          <div key={label} className="flex min-h-[34px] flex-row-reverse items-center justify-end gap-2 rounded-lg border border-line-strong bg-surface px-3">
            <dt className="text-[13px] text-ink-muted">{label}</dt>
            <dd className="text-base font-bold text-ink tabular-nums">{count}</dd>
          </div>
        ))}
      </dl>
      {day.enabled && day.nextSlotAt && (
        <p className="rounded-lg bg-info-soft px-3 py-2 text-[13px] text-ink-muted">Hors jours et heures d’envoi : les messages pourront partir le {formatDateShort(day.nextSlotAt)} à {formatTime(day.nextSlotAt)}.</p>
      )}
      <ErrorNote>{error}</ErrorNote>

      {day.enabled && (
        <section aria-label="Relances à envoyer" className={cn(CARD, "px-3 pt-0.5 pb-0.5")}>
          {day.queue.length === 0
            ? <p className="px-2 py-5 text-center text-[13px] text-ink-muted">Rien à envoyer aujourd’hui.</p>
            : <TaskTable rows={day.queue} actions={(x) => (
                <>
                  <CompactButton tone="green" small className={TASK_BUTTON} aria-label={`${x.draft ? "Reprendre" : "Préparer"} la relance de ${x.name}`} onClick={() => setPreparing(x.caseId)}>{x.draft?.delivery === "ouvert" ? "Confirmer" : "Préparer"}</CompactButton>
                  <CompactButton small className={TASK_BUTTON} disabled={pending} aria-label={`Reporter à demain la relance de ${x.name}`} onClick={() => run(() => postponeAction(x.caseId))}>Demain</CompactButton>
                </>
              )} />}
        </section>
      )}

      {day.toHandle.length > 0 && (
        <Section title={`À traiter (${day.toHandle.length})`} help="Un appel après les relances, ou une décision du bureau.">
          <TaskTable rows={day.toHandle} actions={(x) => (
            <>
              {x.kind === "appel"
                ? <CompactButton tone="green" small className={TASK_BUTTON} onClick={() => setCalling(x)}>Appel effectué</CompactButton>
                : <Link href={x.group === "evaluation" ? fileHref(x.studentId, "livret") : `${fileHref(x.studentId)}/modifier`} className={compact("green", true, TASK_BUTTON)}>{x.group === "evaluation" ? "Voir l’évaluation" : "Corriger la fiche"}</Link>}
              <CompactButton small className={TASK_BUTTON} disabled={pending} aria-label={`Reporter à demain : ${x.name}`} onClick={() => run(() => postponeAction(x.caseId))}>Demain</CompactButton>
            </>
          )} />
        </Section>
      )}

      {day.payments.length > 0 && (
        <Section title={`Paiements à enregistrer (${day.payments.length})`} help="Vous avez indiqué que ces paiements sont reçus. La relance reste en attente jusqu’à leur saisie.">
          <ul>
            {day.payments.map((p) => (
              <li key={p.caseId} className="flex min-h-[42px] flex-wrap items-center justify-between gap-2 border-t border-line py-1.5 text-[13px]">
                <span><strong className="font-semibold text-ink">{p.name}</strong> · {formatCurrency(p.amount, { round: true })} · {p.reference ? `facture ${p.reference}` : "aucune facture dans AutoZen"}</span>
                <span className="flex gap-[7px]">
                  <Link href={fileHref(p.studentId, "finances")} className={compact("white", false, "px-2")}>Voir la fiche</Link>
                  <CompactButton className="px-2" disabled={pending} onClick={() => run(() => notPaidAction(p.caseId))}>Pas payé</CompactButton>
                </span>
              </li>
            ))}
          </ul>
        </Section>
      )}

      {day.replies.length > 0 && <Replies replies={day.replies} />}

      {day.later.length > 0 && (
        <details className={cn(CARD, "group px-4 py-3.5")}>
          <summary className="cursor-pointer text-[13px] font-semibold text-ink">Prochaines relances et relances arrêtées ({day.later.length})</summary>
          <ul className="mt-3">
            {day.later.map((x) => (
              <li key={x.key} className="flex min-h-[35px] flex-wrap items-center justify-between gap-x-4 border-t border-line py-1 text-[13px]">
                <span><Link href={fileHref(x.studentId)} className={NAME}>{x.name}</Link> · {x.summary}</span>
                <span>{x.next}</span>
              </li>
            ))}
          </ul>
        </details>
      )}

      {preparing && <PreparationDialog key={preparing} target={{ caseId: preparing }} onClose={() => setPreparing(null)} />}
      {calling && <CallDialog item={calling} onClose={() => setCalling(null)} />}
    </div>
  );
}

function Section({ id, title, help, children }: { id?: string; title: string; help?: string; children: ReactNode }) {
  return (
    <section id={id} className={cn(CARD, "scroll-mt-20 px-4 pt-3 pb-3")}>
      <h2 className="text-lg leading-7 font-bold text-ink">{title}</h2>
      {help && <p className="mt-1 mb-2.5 text-[13px] text-ink">{help}</p>}
      {children}
    </section>
  );
}

const HEAD = "px-2 text-left font-semibold";

function TaskTable<R extends ReminderQueueItem>({ rows, actions }: { rows: R[]; actions: (row: R) => ReactNode }) {
  return (
    <table className="w-full border-collapse text-[13px] max-md:block">
      <thead className="bg-[#f1f5f4] text-xs tracking-[0.03em] text-ink-muted uppercase max-md:hidden">
        <tr className="h-7">
          <th scope="col" className={cn(HEAD, "w-[11.2%]")}>Élève</th>
          <th scope="col" className={cn(HEAD, "w-[27.5%]")}>Motif</th>
          <th scope="col" className={cn(HEAD, "w-[7.4%] whitespace-nowrap")}>À faire</th>
          <th scope="col" className={HEAD}>Autre relance</th>
          <th scope="col" className="w-px"><span className="sr-only">Actions</span></th>
        </tr>
      </thead>
      <tbody className="max-md:block">
        {rows.map((x) => (
          <tr key={x.caseId} className="border-b border-line last:border-0 max-md:block max-md:py-2.5 md:h-[29px] md:[&>td]:px-2">
            <td className="whitespace-nowrap max-md:block"><Link href={fileHref(x.studentId)} className={NAME}>{x.name}</Link></td>
            <td className="max-md:mt-1 max-md:block"><Tag tone={x.tone}>{x.summary}</Tag></td>
            <td className="whitespace-nowrap max-md:mt-1 max-md:block">{x.action}</td>
            <td className="text-xs font-semibold text-ink-muted max-md:mt-1 max-md:block">
              {x.draft && <Tag tone={x.draft.delivery === "echec" ? "danger" : "info"} className="mr-2">{DELIVERY_LABELS[x.draft.delivery]} · {x.draft.by}</Tag>}
              {x.others ?? (x.draft ? null : <span className="max-md:hidden">—</span>)}
            </td>
            <td className="max-md:mt-2 max-md:block"><span className="flex gap-[3px] md:justify-end">{actions(x)}</span></td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function CallDialog({ item, onClose }: { item: ReminderQueueItem; onClose: () => void }) {
  const [note, setNote] = useState("");
  const { pending, error, run } = useRun();
  return (
    <ModuleDialog title="Appel effectué" description={<>{item.name} · {item.summary}</>} onClose={onClose}>
      <label className="block text-[13px] font-semibold text-ink-muted">Compte rendu (facultatif)
        <textarea data-autofocus value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} rows={3} className={cn(inputStyles, "mt-1 h-auto py-2 font-normal")} />
      </label>
      <ErrorNote>{error}</ErrorNote>
      <DialogFooter>
        <CompactButton onClick={onClose}>Annuler</CompactButton>
        <CompactButton tone="green" disabled={pending} onClick={() => run(() => callDoneAction(item.caseId, note), onClose)}>Noter l’appel</CompactButton>
      </DialogFooter>
    </ModuleDialog>
  );
}

/** Answers to the reminders, readable and answerable in both modes. */
function Replies({ replies }: { replies: ReminderReply[] }) {
  const waiting = replies.filter((r) => !r.handled);
  const handled = replies.filter((r) => r.handled);
  return (
    <Section id="reponses" title={`Réponses reçues (${waiting.length})`}>
      {waiting.length === 0 && <p className="mt-1 text-[13px] text-ink-muted">Toutes les réponses sont traitées.</p>}
      <ul className="mt-1">{waiting.map((r) => <Reply key={r.id} reply={r} />)}</ul>
      {handled.length > 0 && (
        <details>
          <summary className="cursor-pointer text-[13px] font-semibold text-ink">Réponses traitées ({handled.length})</summary>
          <ul className="mt-2">{handled.map((r) => <Reply key={r.id} reply={r} />)}</ul>
        </details>
      )}
    </Section>
  );
}

function Reply({ reply: r }: { reply: ReminderReply }) {
  const [answering, setAnswering] = useState(false);
  const [body, setBody] = useState("");
  const { pending, error, run } = useRun();
  return (
    <li className="border-t border-line py-2 text-[13px]">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <p><Link href={fileHref(r.studentId, "historique")} className={NAME}>{r.name}</Link>{r.from !== r.name && <> · {r.from}</>} · <span className="text-ink-muted">{r.channel}, le {formatDateShort(r.at)} à {formatTime(r.at)} · en réponse à « {r.reminder} »</span></p>
          <p className="mt-1 whitespace-pre-wrap break-words text-ink">{r.body}</p>
          {r.handled && <p className="mt-1 text-xs text-ink-muted">Traitée par {r.handled.by}, le {formatDateShort(r.handled.at)}</p>}
        </div>
        {!r.handled && !answering && (
          <span className="flex gap-1.5">
            {r.address
              ? <a href={`mailto:${encodeURIComponent(r.address)}?subject=${encodeURIComponent(`Re : ${r.subject}`)}`} className={compact("green", true)}>Répondre par e-mail</a>
              : <CompactButton tone="green" small onClick={() => setAnswering(true)}>Répondre</CompactButton>}
            <CompactButton small disabled={pending} onClick={() => run(() => replyHandledAction(r.id))}>Marquer traitée</CompactButton>
          </span>
        )}
      </div>
      {answering && !r.handled && (
        <div className="mt-2">
          <label className="block font-semibold text-ink-muted">Votre réponse dans la messagerie interne
            <textarea autoFocus value={body} onChange={(e) => setBody(e.target.value)} maxLength={2000} rows={3} className={cn(inputStyles, "mt-1 h-auto py-2 font-normal")} />
          </label>
          <DialogFooter>
            <CompactButton onClick={() => setAnswering(false)}>Annuler</CompactButton>
            <CompactButton tone="green" disabled={pending || !body.trim()} onClick={() => run(() => answerReplyAction(r.id, body), () => setAnswering(false))}>Envoyer la réponse</CompactButton>
          </DialogFooter>
        </div>
      )}
      <ErrorNote>{error}</ErrorNote>
    </li>
  );
}
