// Tab « Livret » of the student file, above the lessons: the four competences, the milestones, the
// two exams, the evaluations.

import Link from "next/link";
import type { ReactNode } from "react";
import { CarFront, Check, Clock, FileText, MoreHorizontal, Plus } from "lucide-react";
import { JourneyStepDate } from "@/features/parcours/journey-step-date";
import { TrainingEditButton } from "@/features/parcours/training-form";
import { SendEvaluationButton } from "@/features/evaluation/staff/send-button";
import { quoteHref } from "@/features/evaluation/staff/meta";
import { StudentEvaluationCard } from "@/features/evaluation/staff/student-evaluation-card";
import { compact } from "@/features/relances/compact";
import { cn } from "@/lib/cn";
import { ageAt, dayKey, formatDateShort, formatDuration, formatTime } from "@/lib/format";
import { motifsOf } from "@/lib/planning-motifs";
import type { AffiReadiness, ExamResult, Lesson, StaffEvaluation, StaffFieldRecord, StudentFile, StudentTheoryHistory, TrainingStepId, TrainingTrack } from "@/lib/types";
import { HashDetails } from "./hash-details";
import { REMC_CODES, REMC_LOOK } from "./remc-look";

const CARD = "rounded-xl border border-line bg-surface shadow-card";
const CHIP = "inline-flex min-h-[23px] items-center rounded-md border border-line-strong bg-surface px-1.5 text-[13px] text-ink-muted tabular-nums";
const SMALL_ACTION = "az-btn border border-line-strong bg-surface text-ink hover:bg-subtle focus-visible:outline-2 focus-visible:outline-brand";

const BADGE = {
  done: "bg-success-soft text-brand",
  planned: "bg-info-soft text-[#3d5a80]",
  todo: "bg-info-soft text-[#3d5a80]",
  warning: "bg-warning-soft text-warning",
  danger: "bg-danger-soft text-danger",
} as const;
const State = ({ tone, children }: { tone: keyof typeof BADGE; children: ReactNode }) => <span className={cn("shrink-0 rounded-md px-1.5 py-0.5 text-xs font-medium", BADGE[tone])}>{children}</span>;

/** « d'Arthur », « de Jules ». */
const of = (name: string) => (/^[aeiouyhàâäéèêëîïôöùûü]/i.test(name) ? `d’${name}` : `de ${name}`);

function Ring({ value, code }: { value: number | null; code: keyof typeof REMC_LOOK }) {
  const length = 2 * Math.PI * 19;
  return (
    <span role="img" aria-label={value === null ? `${code} : pas encore évaluée` : `${code} : ${value} %`} className="relative flex size-[46px] shrink-0 items-center justify-center text-xs font-bold tabular-nums" style={{ color: REMC_LOOK[code].color }}>
      <svg viewBox="0 0 44 44" className="absolute inset-0 size-full -rotate-90" aria-hidden="true">
        <circle cx="22" cy="22" r="19" fill="none" stroke="var(--color-line)" strokeWidth="3.5" />
        {value !== null && value > 0 && <circle cx="22" cy="22" r="19" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeDasharray={length} strokeDashoffset={length * (1 - value / 100)} />}
      </svg>
      <span aria-hidden>{value === null ? "—" : `${value} %`}</span>
    </span>
  );
}

type Step = { label: string; id: TrainingStepId | null; date: string | null; done: boolean; doneLabel?: "Terminé" | "Validé"; planned?: string | null };
type LivretData = {
  file: StudentFile;
  training: { track: TrainingTrack; readiness: AffiReadiness; exams: ExamResult[] };
  record: StaffFieldRecord | null;
  evaluation: StaffEvaluation | null;
  theory: StudentTheoryHistory | null;
};

const byStart = (a: Lesson, b: Lesson) => a.start.localeCompare(b.start);
const attended = (l: Lesson) => l.status === "effectue" && !l.noShow;

/** The milestones, from what happened (never from the date that was aimed at). */
export function journeySteps({ file, training: { track, exams }, record, evaluation, theory }: LivretData): Step[] {
  const lessons = [...file.history, ...file.upcoming].filter((l) => l.status !== "annule").sort(byStart);
  const first = (motif: Lesson["type"], done: boolean) => lessons.find((l) => motifsOf(l).includes(motif) && (done ? attended(l) : l.start >= file.now))?.start ?? null;
  const firstCode = [first("code", true), ...(theory?.entries.filter((e) => e.attendance === "present").map((e) => e.start) ?? []), track.codeObtainedAt].filter((d) => d !== null).sort()[0] ?? null;
  const mock = [first("examen_blanc", true), ...(record?.mockExams.map((e) => e.date) ?? [])].filter((d) => d !== null).sort()[0] ?? null;
  const evaluated = evaluation?.status === "validee" ? (evaluation.validation?.validatedAt ?? null) : (evaluation?.paper?.date ?? null);
  const drive = first("conduite", true);
  const meeting = first("rdv_pedagogique", true);
  const passed = exams.find((e) => e.result === "admis")?.date ?? null;
  const steps: Step[] = [
    { id: null, label: "Inscription", date: file.profile.enrolledAt, done: true },
    { id: "evaluation_initiale", label: "Évaluation initiale", date: evaluated, done: evaluation?.status === "validee" || Boolean(evaluation?.paper), planned: first("evaluation", false) },
    { id: "code", label: "Entrée en code", date: firstCode, done: firstCode !== null, planned: theory?.entries.filter((e) => e.start > file.now).map((e) => e.start).sort()[0] },
    { id: "conduite", label: "Entrée en conduite", date: drive, done: drive !== null, planned: first("conduite", false) },
    { id: "rdv_pedagogique", label: "Rendez-vous pédagogique", date: meeting, done: meeting !== null, doneLabel: "Validé", planned: first("rdv_pedagogique", false) },
    { id: "livret_remc", label: "Bilan intermédiaire", date: mock, done: mock !== null, doneLabel: "Validé", planned: first("examen_blanc", false) },
    { id: "examen_code", label: "Examen théorique", date: track.codeObtainedAt, done: track.codeObtainedAt !== null, doneLabel: "Validé" },
    { id: null, label: "Examen pratique", date: passed, done: passed !== null, doneLabel: "Validé", planned: first("examen", false) },
  ];
  if (track.profile !== "B") {
    steps.splice(6, 0,
      { id: "affi", label: "Attestation AFFI", date: track.affi?.validatedAt ?? null, done: track.affi !== null, doneLabel: "Validé" },
      { id: "rdv_prealable", label: "Rendez-vous préalable", date: track.rdvPrealable?.date ?? null, done: track.rdvPrealable !== null, doneLabel: "Validé" });
  }
  return steps;
}

function Milestones({ steps, data, canEdit }: { steps: Step[]; data: LivretData; canEdit: boolean }) {
  const done = steps.filter((s) => s.done).length;
  const { track } = data.training;
  return (
    <section aria-labelledby="etapes-titre" className={cn(CARD, "px-4 pt-4 pb-2.5")}>
      <div className="mb-2 flex items-center justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-ink-muted">Parcours et étapes</p>
          <h3 id="etapes-titre" className="text-base font-bold text-ink">Étapes du parcours</h3>
        </div>
        <div className="w-28">
          <p className="mb-1.5 text-right text-xs text-ink-muted"><strong className="text-brand">{done} / {steps.length}</strong> validées</p>
          <div className="h-1 rounded-full bg-line"><div className="h-full rounded-full bg-brand" style={{ width: `${(done / steps.length) * 100}%` }} /></div>
        </div>
      </div>
      {/* On a computer the date buttons are as tall as the date chips next to them. */}
      <ol className="[--button-gap:0.25rem] [--button-padding-x:0.375rem] [--button-radius:0.375rem] lg:[--button-height:1.5rem]">
        {steps.map((step, i) => {
          const target = step.id ? (track.plannedStepDates[step.id] ?? null) : null;
          const booked = !step.done && (step.planned ?? null);
          return (
            <li key={step.label} className="relative flex min-h-[42px] flex-wrap items-center gap-x-2 gap-y-1 py-1">
              {i < steps.length - 1 && <span aria-hidden className="absolute top-1/2 left-2 h-full border-l border-dashed border-line-strong" />}
              <span className={cn("relative flex size-[17px] shrink-0 items-center justify-center rounded-full border", step.done ? "border-brand bg-brand text-on-brand" : "border-ink-subtle/60 bg-surface")}>{step.done && <Check className="size-3" strokeWidth={3} aria-hidden />}</span>
              <span className="min-w-0 flex-1 pl-0.5 text-sm font-semibold text-ink">{step.label}</span>
              {step.done ? step.date && <span className={CHIP}>{formatDateShort(step.date)}</span>
                : booked ? <span className={CHIP}>{formatDateShort(booked)}</span>
                  : step.id && canEdit ? <JourneyStepDate studentId={data.file.profile.id} stepId={step.id} label={step.label} date={target} minDate={dayKey(data.file.now)} />
                    : target && <span className={CHIP}>{formatDateShort(target)}</span>}
              <State tone={step.done ? "done" : booked || target ? "planned" : "todo"}>{step.done ? (step.doneLabel ?? "Terminé") : booked || target ? "Planifié" : "À planifier"}</State>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function ExamBlock({ id, title, name, icon, date, state, children }: { id: string; title: string; name: string; icon: ReactNode; date: string | null; state: ReactNode; children?: ReactNode }) {
  return (
    <section aria-labelledby={id} className="overflow-hidden rounded-lg border border-line shadow-card">
      <h4 id={id} className="border-b border-line bg-subtle px-2.5 py-2.5 text-[15px] font-bold text-ink">{title}</h4>
      <div className="flex items-start gap-2 px-2.5 py-2.5">
        <span aria-hidden className="flex size-[30px] shrink-0 items-center justify-center rounded-md bg-subtle text-ink">{icon}</span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold text-ink">{name}</p>
          <p className="mt-1 text-xs font-medium text-ink">{date ?? "Date non renseignée"}</p>
          {children && <div className="mt-2 flex flex-wrap items-center gap-1.5">{children}</div>}
        </div>
        {state}
      </div>
    </section>
  );
}

function Exams({ data, rights, blockers }: { data: LivretData; rights: { edit: boolean; plan: boolean }; blockers: string[] }) {
  const { file, training: { track, exams } } = data;
  const { profile, now } = file;
  const coming = file.upcoming.filter((l) => motifsOf(l).includes("examen")).sort(byStart)[0];
  const last = exams.at(-1);
  const target = track.plannedStepDates.examen_code ?? null;
  const planning = `/gestion/planning?vue=semaine&nouveau=1&motif=examen&eleve=${encodeURIComponent(profile.id)}`;
  // The same answer as the server's: an exam is not booked while something is missing.
  const blocked = blockers.length > 0;
  const reason = blocked && (!track.codeObtainedAt || (last?.result !== "admis" && !coming)) && (
    <p className="rounded-md bg-warning-soft px-2 py-1.5 text-xs text-warning"><strong>Réservation bloquée :</strong> {blockers.join(", ")}. <Link href={`/gestion/eleves/${profile.id}?onglet=dossier`} className="font-semibold underline">Compléter le dossier</Link></p>
  );
  const disabled = <button type="button" disabled className={cn(SMALL_ACTION, "cursor-not-allowed opacity-60")}><Plus className="size-3.5" aria-hidden />Programmer l’examen</button>;
  return (
    <section aria-labelledby="examens-titre" className={cn(CARD, "space-y-2.5 p-4")}>
      <h3 id="examens-titre" className="text-base font-bold text-ink">Examens</h3>
      <ExamBlock
        id="examen-code" title="Examen théorique (Code)" name="Examen théorique" icon={<FileText className="size-4" />}
        date={track.codeObtainedAt ? formatDateShort(track.codeObtainedAt) : target && formatDateShort(target)}
        state={track.codeObtainedAt ? <State tone="done">Réussi</State> : target ? <State tone="planned">Planifié</State> : <State tone="todo">À planifier</State>}
      >
        {rights.edit && (track.codeObtainedAt ? (
          <TrainingEditButton
            trigger="Modifier la date" studentId={profile.id} firstName={profile.firstName} age={ageAt(profile.birthDate, now)} profile={profile.training} gearbox={profile.gearbox}
            codeObtainedOn={dayKey(track.codeObtainedAt)} today={dayKey(now)} affiValidated={track.affi !== null}
          />
        ) : <>
          {blocked && !target ? disabled : <JourneyStepDate studentId={profile.id} stepId="examen_code" label="Examen théorique" date={target} minDate={dayKey(now)} empty="Programmer l’examen" change="Modifier la date" />}
          <TrainingEditButton
            trigger="Saisir la réussite" studentId={profile.id} firstName={profile.firstName} age={ageAt(profile.birthDate, now)} profile={profile.training} gearbox={profile.gearbox}
            codeObtainedOn={null} today={dayKey(now)} affiValidated={track.affi !== null}
          />
        </>)}
      </ExamBlock>
      <ExamBlock
        id="examen-conduite" title="Examen pratique (Conduite)" name="Examen pratique" icon={<CarFront className="size-4" />}
        date={coming ? `${formatDateShort(coming.start)} à ${formatTime(coming.start)}` : last ? formatDateShort(last.date) : null}
        state={coming ? <State tone="planned">Planifié</State> : last?.result === "admis" ? <State tone="done">Réussi</State> : last ? <State tone="danger">Ajourné</State> : <State tone="todo">À planifier</State>}
      >
        {rights.plan && (coming
          ? <Link href={`/gestion/planning?vue=jour&date=${dayKey(coming.start)}&rdv=${encodeURIComponent(coming.id)}`} className={SMALL_ACTION}>Modifier la date</Link>
          : last?.result !== "admis" && (blocked ? disabled : <Link href={planning} className={SMALL_ACTION}><Plus className="size-3.5" aria-hidden />Programmer l’examen</Link>))}
      </ExamBlock>
      {reason}
    </section>
  );
}

const ROW = "grid cursor-pointer list-none grid-cols-[34px_minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 px-5 py-3 hover:bg-subtle/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand md:grid-cols-[34px_minmax(0,1fr)_146px_130px_36px] max-sm:px-3 [&::-webkit-details-marker]:hidden";

function EvaluationRow({ done, title, subtitle, when, detail, state }: { done: boolean; title: string; subtitle: string; when: string; detail?: string; state: string }) {
  return (
    <>
      <span aria-hidden className={cn("flex size-[34px] items-center justify-center rounded-lg", done ? "bg-success-soft text-brand" : "bg-warning-soft text-warning")}>{done ? <Check className="size-4" /> : <Clock className="size-4" />}</span>
      <span className="min-w-0"><span className="block text-sm font-bold text-ink">{title}</span><span className="mt-0.5 block text-[13px] text-ink-muted">{subtitle}</span></span>
      <span className="text-[13px] font-medium text-ink max-md:col-start-2"><span className="block">{when}</span>{detail && <span className="block text-ink-muted">{detail}</span>}</span>
      <span className={cn("rounded-md px-2 py-1 text-center text-sm font-medium max-md:col-start-2 max-md:justify-self-start", done ? "bg-success-soft text-brand" : "bg-warning-soft text-warning")}>{state}</span>
      <span className="az-btn-icon border border-line-strong text-ink max-md:col-start-3 max-md:row-start-1"><MoreHorizontal className="size-4" aria-hidden /><span className="sr-only">Voir le détail et les actions</span></span>
    </>
  );
}

function Evaluations({ data, evaluation, canQuote }: { data: LivretData; evaluation: StaffEvaluation; canQuote: boolean }) {
  const { result, validation, tracking, status, paper } = evaluation;
  const { file } = data;
  const meeting = [...file.history].find((l) => motifsOf(l).includes("evaluation") && attended(l));
  const hours = validation?.finalHours ?? paper?.hours ?? null;
  const gap = hours !== null ? hours - file.balance.packageHours : 0;
  return (
    <section aria-labelledby="evaluations-titre" className={cn(CARD, "overflow-hidden")}>
      <div className="flex items-center justify-between border-b border-line bg-subtle px-5 py-3 max-sm:px-3">
        <h3 id="evaluations-titre" className="text-[15px] font-bold tracking-[0.06em] text-ink-muted uppercase">Évaluations</h3>
        <span className="text-[13px] font-bold text-ink-muted">2</span>
      </div>
      <HashDetails summaryClassName={ROW} summary={
        <EvaluationRow
          done={result !== null} title="Évaluation en ligne" subtitle={result ? "Questionnaire rempli par l’élève" : tracking.invitedAt ? "Questionnaire transmis à l’élève" : "Questionnaire à transmettre à l’élève"}
          when={result ? formatDateShort(result.submittedAt) : "En attente"} detail={result ? formatTime(result.submittedAt) : undefined} state={result ? "Complétée" : "À compléter"}
        />
      }>
        <div className="flex flex-wrap items-center gap-2 border-t border-line bg-subtle/50 px-5 py-3 text-[13px] text-ink-muted max-sm:px-3">
          <p className="min-w-0 flex-1">{result ? "Les réponses et le résultat sont dans le détail de l’évaluation de départ, ci-dessous." : tracking.invitedAt ? `Invitation envoyée le ${formatDateShort(tracking.invitedAt)}${tracking.remindedAt ? `, relancée le ${formatDateShort(tracking.remindedAt)}` : ""}.` : "L’élève n’a pas encore reçu le lien du questionnaire."}</p>
          {evaluation.canInvite && <SendEvaluationButton studentId={file.profile.id} kind="questionnaire" again={tracking.invitedAt !== null} />}
        </div>
      </HashDetails>
      <HashDetails className="border-t border-line" summaryClassName={ROW} summary={
        <EvaluationRow
          done={status === "validee" || paper !== null} title="Évaluation de départ" subtitle={paper ? `Compte rendu papier · ${paper.evaluator}` : validation?.validatedBy ?? evaluation.lockedGrid?.validatedBy ?? "Moniteur à désigner"}
          when={paper ? formatDateShort(paper.date) : validation ? formatDateShort(meeting?.start ?? validation.validatedAt) : "En attente"}
          detail={validation ? `${formatTime(meeting?.start ?? validation.validatedAt)}${meeting ? ` · ${formatDuration(meeting.durationHours)}` : ""}` : undefined}
          state={paper ? `Reportée · ${formatDuration(paper.hours)}` : status === "validee" && hours !== null ? `Validée · ${formatDuration(hours)}` : status === "signee" ? "À valider" : status === "terminee" ? "À signer" : "À réaliser"}
        />
      }>
        <div className="border-t border-line bg-subtle/50 p-3"><StudentEvaluationCard studentId={file.profile.id} evaluation={evaluation} /></div>
      </HashDetails>
      {gap > 0 && (
        <p className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-warning-soft/60 px-5 py-2 text-[13px] text-ink max-sm:px-3">
          <span><strong>{formatDuration(hours!)} estimées</strong>{file.balance.packageHours > 0 ? <> pour {formatDuration(file.balance.packageHours)} souscrites : {formatDuration(gap)} à proposer à l’élève.</> : " : formule à proposer à l’élève."}</span>
          {canQuote && <Link href={quoteHref(file.profile.id)} className={compact()}>Préparer un devis</Link>}
        </p>
      )}
    </section>
  );
}

export function StudentLivretOverview({ data, blockers, rights }: { data: LivretData; blockers: string[]; rights: { edit: boolean; plan: boolean; quote: boolean } }) {
  const { profile } = data.file;
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-subtle px-3 py-2">
        <div className="flex flex-wrap items-center gap-2.5">
          <h2 className="text-[22px]! leading-tight font-bold tracking-tight text-ink">Progression {of(profile.firstName)}</h2>
          <span className="rounded-full bg-[#dff0ea] px-2 py-0.5 text-[13px] font-semibold text-brand">Livret REMC</span>
        </div>
        {rights.plan && <Link href={`/gestion/planning?vue=semaine&nouveau=1&eleve=${encodeURIComponent(profile.id)}`} className={compact("green", "min-h-(--button-height)")}><Plus className="size-4" aria-hidden />Ajouter un rendez-vous</Link>}
      </div>
      <ul aria-label="Progression des quatre compétences REMC" className="grid grid-cols-1 gap-3 @md:grid-cols-2 @[50rem]:grid-cols-4">
        {REMC_CODES.map((code) => (
          <li key={code} className="flex min-w-0 items-center justify-between gap-2 rounded-xl border border-line bg-surface px-3 py-2.5 shadow-card">
            <span className="min-w-0">
              <span className="block text-sm leading-tight font-bold" style={{ color: REMC_LOOK[code].color }}>{code} · {REMC_LOOK[code].name}</span>
              <span className="mt-1 block text-xs leading-[1.3] text-ink-muted">{REMC_LOOK[code].text}</span>
            </span>
            <Ring code={code} value={data.record?.remc.updatedAt ? (data.record.remc.competences.find((c) => c.code === code)?.percent ?? null) : null} />
          </li>
        ))}
      </ul>
      <div className="grid items-start gap-3.5 @[50rem]:grid-cols-2">
        <Milestones steps={journeySteps(data)} data={data} canEdit={rights.edit} />
        <Exams data={data} rights={rights} blockers={blockers} />
      </div>
      {data.evaluation && <Evaluations data={data} evaluation={data.evaluation} canQuote={rights.quote && data.evaluation.canPrepareQuote} />}
    </>
  );
}
