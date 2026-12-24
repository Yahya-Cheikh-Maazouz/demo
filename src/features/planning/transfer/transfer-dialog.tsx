"use client";

// « Transférer des élèves »: absent instructor, replacement, period and students; then the lessons
// concerned with their conflicts, an explicit confirmation, and the personal links to pass on.

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, Check, CircleCheck, Copy, ExternalLink, TriangleAlert } from "lucide-react";
import { PINNED_ACTIONS } from "@/components/ui/dialog";
import { Field, inputStyles } from "@/components/ui/field";
import { compact } from "@/features/relances/compact";
import { CompactButton, ErrorNote, ModuleDialog, Tag, useRun } from "@/features/relances/ui";
import { cn } from "@/lib/cn";
import { dayKey, formatDate, formatDateMediumWithWeekday, formatTimeRange } from "@/lib/format";
import type { AccessLink, AccessState, TransferInput, TransferLesson, TransferMode, TransferPlan, TransferView } from "@/lib/lesson-transfer";
import { addDays } from "@/lib/paris-time";
import type { PlanningInstructor } from "@/lib/types";
import { agendaHref, ALL_INSTRUCTORS, noonOf } from "../agenda/agenda-range";
import { previewTransferAction, recentTransfersAction, transferLessonsAction } from "./actions";

/** Only chooses the default type of transfer: never sent to the server. */
const REASONS = ["Maladie", "Congés", "Formation", "Départ de l'agence", "Autre"] as const;
const PERIOD_DAYS = 7;
const FIELD = cn(inputStyles, "max-w-none");
const BOX = "size-4 shrink-0 accent-brand";
const STATE: Record<AccessState, { tone: "success" | "neutral" | "warning"; label: string }> = {
  valide: { tone: "success", label: "Actif" },
  expire: { tone: "neutral", label: "Expiré" },
  retire: { tone: "warning", label: "Retiré" },
};

const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count > 1 ? many : one}`;
const fullName = (i?: PlanningInstructor) => (i ? `${i.firstName} ${i.lastName}` : "");
const period = (start: string, end: string) => (start === end ? `le ${formatDate(noonOf(start))}` : `du ${formatDate(noonOf(start))} au ${formatDate(noonOf(end))}`);

type TransferDialogProps = { instructors: PlanningInstructor[]; todayKey: string; defaultFromId: string | null; onClose: () => void };

export function TransferDialog({ instructors, todayKey, defaultFromId, onClose }: TransferDialogProps) {
  const [fromId, setFromId] = useState(defaultFromId ?? "");
  // With two instructors, the replacement is known as soon as the absent one is.
  const only = (id: string) => {
    const others = instructors.filter((i) => i.id !== id);
    return id && others.length === 1 ? others[0].id : "";
  };
  const [toId, setToId] = useState(only(defaultFromId ?? ""));
  const [reason, setReason] = useState<(typeof REASONS)[number]>("Maladie");
  const [mode, setMode] = useState<TransferMode>("temporaire");
  const [start, setStart] = useState(todayKey);
  const [end, setEnd] = useState(addDays(todayKey, PERIOD_DAYS));
  const [studentIds, setStudentIds] = useState<string[] | null>(null);
  const [excluded, setExcluded] = useState<string[]>([]);
  const [choices, setChoices] = useState<Record<string, string>>({});
  const [step, setStep] = useState<"choix" | "confirmation">("choix");
  const [checked, setChecked] = useState<{ key: string; plan: TransferPlan | null; error: string | null } | null>(null);
  const [visit, setVisit] = useState(0);
  const [recent, setRecent] = useState<TransferView[]>([]);
  const [result, setResult] = useState<TransferView | null>(null);
  const requestId = useRef<string>(null);
  const content = useRef<HTMLDivElement>(null);
  const { pending, error, setError, run } = useRun();

  const from = instructors.find((i) => i.id === fromId);
  const to = instructors.find((i) => i.id === toId);
  const complete = Boolean(from && to && fromId !== toId && start && end && start <= end);
  const input: TransferInput = { fromId, toId, start, end, studentIds, choices, excluded };
  const key = complete ? JSON.stringify([input, visit]) : "";

  useEffect(() => {
    if (!key) return;
    let current = true;
    // The date fields change at every keystroke.
    const timer = setTimeout(() => {
      previewTransferAction(JSON.parse(key)[0] as TransferInput).then(
        (answer) => current && setChecked(answer.ok ? { key, plan: answer.data, error: null } : { key, plan: null, error: answer.error }),
        () => current && setChecked({ key, plan: null, error: "Le serveur n'a pas répondu. Vérifiez votre connexion puis réessayez." }),
      );
    }, 200);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [key]);

  useEffect(() => {
    let current = true;
    recentTransfersAction().then((answer) => current && answer.ok && setRecent(answer.data), () => undefined);
    // A lesson corrected in another tab: checked again on return.
    const onVisible = () => document.visibilityState === "visible" && setVisit((n) => n + 1);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      current = false;
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  // One dialog for the three steps (unmounting it would close everything): the next one is read from its title.
  const phase = result ? "resultat" : step;
  const shown = useRef(phase);
  useEffect(() => {
    if (shown.current === phase) return;
    shown.current = phase;
    const dialog = content.current?.closest("dialog");
    dialog?.firstElementChild?.scrollTo(0, 0);
    dialog?.querySelector("h2")?.focus();
  }, [phase]);

  const fresh = checked?.key === key;
  const plan = complete ? (checked?.plan ?? null) : null;
  const kept = plan?.lessons.filter((l) => !l.excluded) ?? [];
  const conflicts = kept.filter((l) => l.issues.length > 0);
  const students = new Set(kept.map((l) => l.studentId)).size;
  const ready = fresh && kept.length > 0 && conflicts.length === 0;

  /** Another scope: the choices made lesson by lesson no longer apply. */
  function rescope(change: () => void, keepStudents = false) {
    change();
    setExcluded([]);
    setChoices({});
    if (!keepStudents) setStudentIds(null);
    setStep("choix");
    setError(null);
  }
  const toggle = (list: string[], id: string) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  const pickStudent = (id: string) => {
    const all = plan?.students.map((s) => s.id) ?? [];
    const next = toggle(studentIds ?? all, id);
    rescope(() => setStudentIds(next.length === all.length ? null : next), true);
  };

  function confirm() {
    requestId.current ??= crypto.randomUUID();
    const confirmation = { requestId: requestId.current, confirmed: kept.map((l) => l.id), mode };
    run(() => transferLessonsAction(input, confirmation), ({ data }) => setResult(data));
  }

  if (result) {
    return (
      <ModuleDialog pinned className="sm:max-w-[720px]!" title="Transfert effectué" description={`${plural(result.lessons, "leçon")} · ${result.from} → ${result.to} · ${period(result.start, result.end)}`} onClose={onClose}>
        <div key={phase} ref={content} className="space-y-3 text-[13px]">
          <p role="status" className="flex items-start gap-2 rounded-lg bg-success-soft px-3 py-2 font-medium text-success">
            <CircleCheck className="mt-0.5 size-4 shrink-0" aria-hidden />
            <span>
              Plannings et fiches à jour. {mode === "definitif" ? `${result.to} devient le moniteur référent.` : "Le moniteur référent ne change pas."} Aucune présence n&apos;est validée.
              {result.lessons < kept.length && ` ${plural(kept.length - result.lessons, "leçon n'a", "leçons n'ont")} pas pu être transférée${kept.length - result.lessons > 1 ? "s" : ""}.`}
            </span>
          </p>
          <section>
            <h3 className="text-sm! font-bold">Liens d&apos;accès personnels</h3>
            <p className="mt-0.5 text-ink-muted">Chaque lien ne s&apos;ouvre qu&apos;avec le compte de la personne. Les élèves l&apos;ont déjà dans leur messagerie ; transmettez le sien au remplaçant.</p>
            <LinkList links={result.links} />
          </section>
        </div>
        <div className={cn(PINNED_ACTIONS, "mt-4")}>
          <CompactButton tone="green" onClick={onClose}>Terminer</CompactButton>
        </div>
      </ModuleDialog>
    );
  }

  if (step === "confirmation" && plan) {
    const left = plan.lessons.filter((l) => l.excluded);
    return (
      <ModuleDialog pinned className="sm:max-w-[720px]!" title="Confirmer le transfert" description={`${fullName(from)} → ${fullName(to)} · ${period(start, end)}`} onClose={onClose}>
        <div key={phase} ref={content} className="space-y-3 text-[13px]">
          <p className="rounded-lg border border-brand/25 bg-brand-soft px-3 py-2 text-ink">
            <strong className="font-bold">{plural(kept.length, "leçon")} de {plural(students, "élève")}</strong> {kept.length > 1 ? "passent" : "passe"} de {fullName(from)} à {[...new Set(kept.map((l) => l.instructor))].join(", ")}.{" "}
            {mode === "temporaire" ? "Remplacement temporaire : le moniteur référent ne change pas." : `Changement définitif : ${fullName(to)} devient le moniteur référent de ces élèves.`}
          </p>
          <ul className="divide-y divide-line rounded-lg border border-line">
            {kept.map((l) => <li key={l.id} className="px-3 py-2"><LessonLine lesson={l} /></li>)}
          </ul>
          {left.length > 0 && <p className="text-ink-muted">Non transférée{left.length > 1 ? "s" : ""}, à la charge de {fullName(from)} : {left.map((l) => `${l.studentName}, ${formatDateMediumWithWeekday(l.start)} ${formatTimeRange(l.start, l.end)}`).join(" ; ")}.</p>}
          <p className="text-ink-muted">Les horaires et les heures des élèves ne changent pas. Chaque élève reçoit un message avec un lien vers ses leçons, sans le motif de l&apos;absence.</p>
          <ErrorNote>{error ?? (fresh ? null : checked?.error)}</ErrorNote>
        </div>
        <div className={cn(PINNED_ACTIONS, "mt-4")}>
          <CompactButton onClick={() => { setStep("choix"); setError(null); }} disabled={pending}><ArrowLeft className="size-4" aria-hidden />Revenir à la liste</CompactButton>
          <CompactButton tone="green" disabled={pending || !ready} onClick={confirm}>{pending ? "Transfert…" : `Transférer ${plural(kept.length, "leçon")}`}</CompactButton>
        </div>
      </ModuleDialog>
    );
  }

  const blocked = !complete
    ? "Choisissez les deux moniteurs et la période."
    : !plan ? null
    : kept.length === 0 ? "Aucune leçon à transférer."
    : conflicts.length > 0 ? `${plural(conflicts.length, "conflit")} à corriger ou à exclure.`
    : null;

  return (
    <ModuleDialog pinned className="sm:max-w-[860px]!" title="Transférer des élèves" description="Confiez les leçons à venir d'un moniteur absent à un remplaçant." onClose={onClose}>
      <div key={phase} ref={content} className="space-y-4 text-[13px]">
        <div className="grid grid-cols-2 gap-x-3 gap-y-2.5 sm:grid-cols-12">
          <Field label="Moniteur absent" required className="col-span-2 sm:col-span-4">
            {({ id }) => (
              <select id={id} data-autofocus required value={fromId} onChange={(e) => { const next = e.target.value; rescope(() => { setFromId(next); if (!toId || toId === next) setToId(only(next)); }); }} className={FIELD}>
                <option value="">Choisir</option>
                {instructors.map((i) => <option key={i.id} value={i.id}>{fullName(i)}</option>)}
              </select>
            )}
          </Field>
          <Field label="Remplaçant" required className="col-span-2 sm:col-span-4">
            {({ id }) => (
              <select id={id} required value={toId} onChange={(e) => rescope(() => setToId(e.target.value), true)} className={FIELD}>
                <option value="">Choisir</option>
                {instructors.filter((i) => i.id !== fromId).map((i) => <option key={i.id} value={i.id}>{fullName(i)}</option>)}
              </select>
            )}
          </Field>
          <Field label="Motif de l'absence" className="col-span-2 sm:col-span-4">
            {({ id }) => (
              <select id={id} aria-describedby="transfert-motif" value={reason} onChange={(e) => { const next = e.target.value as typeof reason; setReason(next); setMode(next === "Départ de l'agence" ? "definitif" : "temporaire"); }} className={FIELD}>
                {REASONS.map((x) => <option key={x}>{x}</option>)}
              </select>
            )}
          </Field>
          <Field label="Du" required className="sm:col-span-3">
            {({ id }) => <input id={id} type="date" required min={todayKey} value={start} onChange={(e) => rescope(() => { setStart(e.target.value); if (e.target.value > end) setEnd(e.target.value); })} className={cn(FIELD, "px-2.5")} />}
          </Field>
          <Field label="Au" required className="sm:col-span-3">
            {({ id }) => <input id={id} type="date" required min={start || todayKey} value={end} onChange={(e) => rescope(() => setEnd(e.target.value))} className={cn(FIELD, "px-2.5")} />}
          </Field>
          <fieldset className="col-span-2 sm:col-span-6">
            <legend className="text-sm font-semibold text-ink">Type de remplacement</legend>
            <div className="mt-1.5 grid grid-cols-2 gap-2 lg:mt-1">
              <ModeOption checked={mode === "temporaire"} onChange={() => setMode("temporaire")} title="Temporaire" detail="Référent inchangé" />
              <ModeOption checked={mode === "definitif"} onChange={() => setMode("definitif")} title="Définitif" detail="Référent remplacé" />
            </div>
          </fieldset>
        </div>
        <p id="transfert-motif" className="text-xs text-ink-muted">Le motif sert seulement à proposer le type de remplacement : il n&apos;est ni enregistré, ni transmis. Pour bloquer aussi les nouvelles réservations, ajoutez une indisponibilité au moniteur.</p>

        {complete && !plan && !checked?.error && <p role="status" className="text-ink-muted">Recherche des leçons…</p>}
        {fresh && checked?.error && <ErrorNote>{checked.error}</ErrorNote>}
        {plan && plan.students.length > 0 && (
          <fieldset>
            <legend className="text-sm font-bold text-ink">Élèves concernés</legend>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              <StudentChip checked={studentIds === null} onChange={() => rescope(() => setStudentIds(studentIds === null ? [] : null), true)}>Tous les élèves ({plan.students.length})</StudentChip>
              {plan.students.map((s) => (
                <StudentChip key={s.id} checked={studentIds === null || studentIds.includes(s.id)} onChange={() => pickStudent(s.id)}>{s.name} · {plural(s.lessons, "leçon")}</StudentChip>
              ))}
            </div>
          </fieldset>
        )}
        {plan && (
          <section aria-busy={!fresh || undefined}>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm! font-bold">Leçons concernées</h3>
              <Tag tone="neutral">{plural(kept.length, "à transférer", "à transférer")}</Tag>
              {conflicts.length > 0 && <Tag tone="danger" strong>{plural(conflicts.length, "conflit")}</Tag>}
              {plan.lessons.length > kept.length && <Tag tone="warning">{plural(plan.lessons.length - kept.length, "exclue")}</Tag>}
            </div>
            {plan.lessons.length === 0 ? (
              <p className="mt-1.5 rounded-lg border border-dashed border-line-strong px-3 py-3 text-ink-muted">{plan.students.length === 0 ? `Aucune leçon à venir pour ${fullName(from)} sur cette période.` : "Cochez au moins un élève."}</p>
            ) : (
              <ul className={cn("mt-1.5 divide-y divide-line rounded-lg border border-line transition-opacity", !fresh && "opacity-60")}>
                {plan.lessons.map((l) => (
                  <li key={l.id} data-transfer-lesson={l.id} className={cn("px-3 py-2", l.excluded ? "bg-subtle" : l.issues.length > 0 && "bg-danger-soft/50")}>
                    <label className="flex cursor-pointer items-start gap-2.5 max-lg:min-h-11 max-lg:items-center">
                      <input type="checkbox" className={cn(BOX, "mt-0.5")} checked={!l.excluded} onChange={() => setExcluded(toggle(excluded, l.id))} />
                      <span className="min-w-0 flex-1"><LessonLine lesson={l} from={fullName(from)} /></span>
                    </label>
                    {(l.issues.length > 0 || choices[l.id]) && !l.excluded && (
                      <div className="mt-1.5 ml-6.5 space-y-1.5">
                        {l.issues.map((issue) => <p key={issue} className="flex items-start gap-1.5 font-medium text-danger"><TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />{issue}</p>)}
                        <div className="flex flex-wrap items-center gap-2">
                          {(l.others.length > 0 || choices[l.id]) && (
                            <select aria-label={`Autre moniteur pour ${l.studentName}`} value={choices[l.id] ?? ""} onChange={(e) => { const next = { ...choices }; if (e.target.value) next[l.id] = e.target.value; else delete next[l.id]; setChoices(next); }} className={cn(FIELD, "h-8! w-auto text-[13px]! max-lg:h-11!")}>
                              <option value="">Avec {fullName(to)}</option>
                              {l.others.map((o) => <option key={o.id} value={o.id}>Avec {o.name}</option>)}
                            </select>
                          )}
                          <a href={`${agendaHref({ view: "jour", date: dayKey(l.start), instructor: ALL_INSTRUCTORS, motif: null, rdv: l.id })}&action=edit`} target="_blank" rel="noreferrer" className={compact("white", true)}>Modifier l&apos;horaire<ExternalLink className="size-3.5" aria-hidden /><span className="sr-only">(nouvel onglet)</span></a>
                          <CompactButton small onClick={() => setExcluded(toggle(excluded, l.id))}>Exclure cette leçon</CompactButton>
                        </div>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {plan.kept > 0 && <p className="mt-1.5 text-xs text-ink-muted">{plural(plan.kept, "leçon déjà commencée, réalisée ou signée reste", "leçons déjà commencées, réalisées ou signées restent")} à {fullName(from)}.</p>}
          </section>
        )}
        {recent.length > 0 && (
          <details className="rounded-lg border border-line">
            <summary className="cursor-pointer px-3 py-2 font-semibold text-ink max-lg:py-3">Derniers transferts et liens d&apos;accès</summary>
            <ul className="divide-y divide-line border-t border-line">
              {recent.map((x) => (
                <li key={x.id} className="px-3 py-2">
                  <p><strong className="font-semibold">{x.from} → {x.to}</strong> · {plural(x.lessons, "leçon")} · {period(x.start, x.end)}</p>
                  <p className="text-xs text-ink-muted">Fait le {formatDate(x.at)} par {x.by} · {x.mode === "definitif" ? "changement définitif" : "remplacement temporaire"}</p>
                  <LinkList links={x.links} />
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
      <div className={cn(PINNED_ACTIONS, "mt-4")}>
        {blocked && <p id="transfert-blocage" className="mr-auto min-w-0 text-[13px] text-ink-muted max-sm:w-full">{blocked}</p>}
        <CompactButton onClick={onClose}>Annuler</CompactButton>
        <CompactButton tone="green" aria-describedby={blocked ? "transfert-blocage" : undefined} disabled={!ready} onClick={() => setStep("confirmation")}>Continuer{kept.length > 0 && ` avec ${plural(kept.length, "leçon")}`}</CompactButton>
      </div>
    </ModuleDialog>
  );
}

function LessonLine({ lesson, from }: { lesson: TransferLesson; from?: string }) {
  return (
    <>
      <span className="block"><strong className="font-semibold text-ink">{lesson.studentName}</strong> · {formatDateMediumWithWeekday(lesson.start)}, {formatTimeRange(lesson.start, lesson.end)}</span>
      <span className="block text-xs break-words text-ink-muted">
        {[lesson.motifs, lesson.place, lesson.vehicle].filter(Boolean).join(" · ")}
        {lesson.excluded ? ` · Exclue : reste à ${from}` : lesson.issues.length === 0 && ` · Avec ${lesson.instructor}`}
      </span>
    </>
  );
}

function ModeOption({ checked, onChange, title, detail }: { checked: boolean; onChange: () => void; title: string; detail: string }) {
  return (
    <label className={cn("flex min-h-10 cursor-pointer items-center gap-2.5 rounded-xl border px-3 py-1 has-focus-visible:ring-3 has-focus-visible:ring-brand/30 max-lg:min-h-11", checked ? "border-brand bg-brand-soft" : "border-line-strong hover:bg-subtle")}>
      <input type="radio" name="transfert-type" checked={checked} onChange={onChange} className={BOX} />
      <span className="leading-tight"><span className="block font-semibold text-ink">{title}</span><span className="block text-xs text-ink-muted">{detail}</span></span>
    </label>
  );
}

function StudentChip({ checked, onChange, children }: { checked: boolean; onChange: () => void; children: ReactNode }) {
  return (
    <label className={cn("inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 font-medium has-focus-visible:ring-3 has-focus-visible:ring-brand/30 max-lg:min-h-11", checked ? "border-brand/50 bg-brand-soft text-ink" : "border-line-strong text-ink-muted hover:bg-subtle")}>
      <input type="checkbox" checked={checked} onChange={onChange} className={BOX} />
      {children}
    </label>
  );
}

function LinkList({ links }: { links: AccessLink[] }) {
  return (
    <ul className="mt-1.5 divide-y divide-line rounded-lg border border-line">
      {links.map((link) => <LinkRow key={link.path} link={link} />)}
    </ul>
  );
}

/** A withdrawn or expired link is no longer copied: it would open nothing. */
function LinkRow({ link }: { link: AccessLink }) {
  const [status, setStatus] = useState<"idle" | "copied" | "manual">("idle");
  const url = `${window.location.origin}${link.path}`;
  const state = STATE[link.state];
  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setStatus("copied");
    } catch {
      setStatus("manual");
    }
  }
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 px-3 py-2">
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1"><strong className="font-semibold text-ink">{link.name}</strong><span className="text-ink-muted">{link.role === "moniteur" ? "Remplaçant" : "Élève"}</span><Tag tone={state.tone}>{state.label}</Tag></p>
        <p className="text-xs text-ink-muted">{link.state === "valide" ? `${plural(link.lessons, "leçon")} · valable jusqu'au ${formatDate(link.expiresAt)}` : link.state === "expire" ? `Depuis le ${formatDate(link.expiresAt)}` : "Leçons réaffectées ou annulées depuis"}</p>
      </div>
      {link.state === "valide" && <CompactButton small onClick={copy} aria-label={`Copier le lien de ${link.name}`}>{status === "copied" ? <Check className="size-3.5" aria-hidden /> : <Copy className="size-3.5" aria-hidden />}{status === "copied" ? "Lien copié" : "Copier le lien"}</CompactButton>}
      {status === "manual" && <input readOnly value={url} aria-label={`Lien de ${link.name}, à copier`} onFocus={(e) => e.currentTarget.select()} className={cn(FIELD, "h-9! text-xs!")} />}
      <span role="status" className="sr-only">{status === "copied" ? "Lien copié dans le presse-papiers." : ""}</span>
    </li>
  );
}
