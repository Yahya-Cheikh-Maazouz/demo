// Tab « Bilan » of the student file: the last six months, the team's memo, the ANTS steps.

import Link from "next/link";
import type { ReactNode } from "react";
import { Calendar, Check, Clock, Sparkles, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/cn";
import { formatDuration, formatRelativeDay, formatTime } from "@/lib/format";
import { ANTS_STATUS_LABELS, type StudentDossier } from "@/lib/student-dossier";
import type { Lesson, StudentFile, StudentInternalNote } from "@/lib/types";
import { StudentInternalNotes } from "./student-internal-notes";

const CARD = "rounded-xl border border-line bg-surface shadow-card";
const plural = (n: number, one: string) => `${n} ${one}${n > 1 ? "s" : ""}`;

/** Asked by the student or for them, not the school's own cancellations. */
function cancelledByStudent({ status, noShow, cancellation: c }: Lesson): boolean {
  return status === "annule" && !noShow && c !== undefined && (c.by === "eleve" || c.staffReason?.kind === "eleve" || Boolean(c.field?.reason.startsWith("annulation_")));
}

/**
 * Six months, current one included. Présence: lessons attended out of those planned (absences and
 * the student's cancellations count against it). Assiduité: planned lessons without an absence.
 */
export function attendanceOf(lessons: Lesson[], now: string) {
  const from = new Date(Date.UTC(Number(now.slice(0, 4)), Number(now.slice(5, 7)) - 6, 1)).toISOString();
  const past = lessons.filter((l) => l.start >= from && l.start <= now);
  const attended = past.filter((l) => l.status === "effectue" && !l.noShow).length;
  const absences = past.filter((l) => l.noShow).length;
  const cancelled = past.filter(cancelledByStudent).length;
  const total = attended + absences + cancelled;
  return { attended, absences, cancelled, total, presence: total ? Math.round((attended / total) * 100) : null, regularity: total ? Math.round(((total - absences) / total) * 100) : null };
}

function Figure({ icon: Icon, tone, label, value, hint }: { icon: LucideIcon; tone: string; label: string; value: string; hint: string }) {
  return (
    <div className="flex min-w-0 items-center gap-2 px-3 py-1.5 sm:border-l sm:border-line sm:first:border-l-0">
      <span className={cn("flex size-[30px] shrink-0 items-center justify-center rounded-lg", tone)}><Icon className="size-4" aria-hidden /></span>
      <dl className="min-w-0">
        <dt className="text-xs font-medium text-ink-muted">{label}</dt>
        <dd className="text-lg leading-tight font-bold text-ink tabular-nums">{value}</dd>
        <dd className="text-sm text-ink-muted">{hint}</dd>
      </dl>
    </div>
  );
}

/** A new student: nothing happened yet, so there is nothing to sum up. */
export function EmptyRecap() {
  return (
    <section aria-labelledby="recap-titre" className={cn(CARD, "flex min-h-[340px] flex-col items-center justify-center bg-radial-[circle_at_50%_38%] from-brand-soft to-surface to-45% px-5 py-10 text-center")}>
      <span aria-hidden className="flex size-16 items-center justify-center rounded-2xl border border-brand/15 bg-brand-soft text-brand shadow-card"><Sparkles className="size-7" /></span>
      <p className="mt-5 text-[11px] font-semibold tracking-[0.12em] text-brand uppercase">Synthèse · nouveau compte</p>
      <h2 id="recap-titre" className="mt-1.5 text-lg font-bold text-ink">Aucune activité pour le moment</h2>
      <p className="mt-1 text-[13px] text-ink-muted">La synthèse se construira à partir des premières leçons, évaluations et actions enregistrées.</p>
      <p className="mt-6 flex w-full max-w-[470px] items-center gap-6 text-xs font-semibold text-ink-muted before:h-px before:flex-1 before:bg-line after:h-px after:flex-1 after:bg-line max-sm:gap-3">
        <span className="max-w-[270px]">Les données seront ajoutées uniquement après une action réelle.</span>
      </p>
    </section>
  );
}

export function StudentRecap({ file }: { file: Pick<StudentFile, "stats" | "now" | "history" | "balance"> }) {
  const { stats, now, balance } = file;
  const a = attendanceOf(file.history, now);
  const target = balance.packageHours;
  const sixMonths = stats.hoursByMonth.reduce((sum, m) => sum + m.hours, 0);
  // What was driven before the first month is where the curve starts: its end is the real total.
  const before = stats.completedHours - sixMonths;
  const total = stats.completedHours;
  const months = stats.hoursByMonth.map((m, i, all) => ({ label: m.month, hours: all.slice(0, i + 1).reduce((sum, x) => sum + x.hours, before) }));
  const top = Math.ceil(Math.max(target, total, 4) / 4) * 4;
  const x = (i: number) => ((i + 0.5) / months.length) * 100;
  const y = (hours: number) => 100 - (hours / top) * 100;
  const line = months.map((m, i) => `${x(i)},${y(m.hours)}`).join(" ");
  const summary = `${plural(a.attended, "séance")} suivie${a.attended > 1 ? "s" : ""} sur ${a.total}`;
  const steady = a.presence === null ? null : a.presence >= 85;

  return (
    <section aria-labelledby="recap-titre" className={cn(CARD, "overflow-hidden")}>
      <div className="flex items-start justify-between gap-3 bg-linear-to-r from-[#f3f8f7] to-transparent px-3.5 py-1.5">
        <div>
          <h2 id="recap-titre" className="text-lg font-bold text-ink">Récapitulatif</h2>
          <p className="text-sm text-ink-muted">Présence, volume de conduite et assiduité observés sur les six derniers mois.</p>
        </div>
        <span className={cn("inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[13px] font-semibold", steady === null ? "border-line-strong bg-subtle text-ink-muted" : steady ? "border-success/25 bg-success-soft text-brand" : "border-warning/30 bg-warning-soft text-warning")}>
          <span className="size-2 rounded-full bg-current" aria-hidden />{steady === null ? "À démarrer" : steady ? "Rythme régulier" : "Rythme à suivre"}
        </span>
      </div>
      <div className="grid border-y border-line sm:grid-cols-3">
        <Figure icon={Check} tone="bg-success-soft text-brand" label="Présence" value={a.presence === null ? "—" : `${a.presence} %`} hint={a.total ? summary : "Pas encore de séance"} />
        <Figure icon={Clock} tone="bg-info-soft text-info" label="Heures effectuées" value={formatDuration(sixMonths)} hint="Durant les 6 derniers mois" />
        <Figure icon={Calendar} tone="bg-[#f1ebfa] text-[#6b46a8]" label="Assiduité" value={a.regularity === null ? "—" : `${a.regularity} %`} hint={a.absences ? plural(a.absences, "absence") : "Aucune absence"} />
      </div>
      <div className="px-3.5 pt-1.5 pb-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-ink">{target > 0 ? `Progression vers les ${formatDuration(target)}` : "Heures de conduite cumulées"}</h3>
            <p className="text-xs font-medium text-ink-muted">{a.total ? `${summary} · ${plural(a.absences, "absence")} · ${plural(a.cancelled, "annulation")}` : "La courbe commencera à la première leçon."}</p>
          </div>
          <span className="rounded-full bg-success-soft px-2.5 py-0.5 text-xs font-semibold text-brand">{formatDuration(total)} réalisées{target > 0 && ` sur ${formatDuration(target)}`}</span>
        </div>
        <div
          role="img" aria-label={`Heures cumulées : ${months.map((m) => `${m.label} ${formatDuration(m.hours)}`).join(", ")}.${target > 0 ? ` Objectif ${formatDuration(target)}.` : ""}`}
          className="mt-4 grid grid-cols-[34px_1fr] gap-x-1 text-xs text-ink-muted"
        >
          <div className="relative h-24">
            {[0, 1, 2, 3, 4].map((i) => <span key={i} className="absolute right-0 -translate-y-1/2 tabular-nums" style={{ top: `${i * 25}%` }}>{top - (i * top) / 4} h</span>)}
          </div>
          <div className="relative h-24">
            {[25, 50, 75, 100].map((p) => <span key={p} className="absolute inset-x-0 border-t border-line" style={{ top: `${p}%` }} />)}
            {target > 0 && <><span className="absolute inset-x-0 border-t border-dashed border-brand/60" style={{ top: `${y(target)}%` }} /><span className="absolute right-0 -translate-y-[125%]" style={{ top: `${y(target)}%` }}>Objectif {formatDuration(target)}</span></>}
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full" aria-hidden>
              <polygon points={`${x(0)},100 ${line} ${x(months.length - 1)},100`} fill="var(--color-brand)" fillOpacity="0.13" />
              <polyline points={line} fill="none" stroke="var(--color-brand)" strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
            </svg>
            {months.map((m, i) => <span key={m.label} title={`${m.label} · ${formatDuration(m.hours)}`} className="absolute size-[7px] -translate-1/2 rounded-full bg-brand" style={{ left: `${x(i)}%`, top: `${y(m.hours)}%` }} />)}
            <strong className="absolute -translate-x-full -translate-y-[130%] font-bold text-ink tabular-nums" style={{ left: `${x(months.length - 1)}%`, top: `${y(total)}%` }}>{formatDuration(total)}</strong>
          </div>
          <span />
          <div className="mt-1 grid grid-cols-6 text-center">{months.map((m) => <span key={m.label} className="first-letter:uppercase">{m.label}</span>)}</div>
        </div>
        <p className="mt-2 flex flex-wrap justify-between gap-x-4 text-xs text-ink-muted">
          <span>Dernier RDV : {stats.lastLesson ? `${formatRelativeDay(stats.lastLesson.start, now)} à ${formatTime(stats.lastLesson.start)}` : "aucun"}</span>
          <span>Prochain RDV : {stats.nextLesson ? `${formatRelativeDay(stats.nextLesson.start, now)} à ${formatTime(stats.nextLesson.start)}` : "aucun"}</span>
        </p>
      </div>
    </section>
  );
}

function BilanCard({ id, title, subtitle, badge, children }: { id: string; title: string; subtitle: string; badge: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-titre`} className={cn(CARD, "scroll-mt-60 px-4 py-3.5")}>
      <div className="mb-2.5 flex items-start justify-between gap-3">
        <div>
          <h2 id={`${id}-titre`} className="text-lg font-bold text-ink">{title}</h2>
          <p className="text-xs font-semibold text-ink-muted">{subtitle}</p>
        </div>
        <span className="rounded-full bg-brand-soft px-2 py-0.5 text-xs font-semibold text-brand">{badge}</span>
      </div>
      {children}
    </section>
  );
}

export function TeamMemo({ studentId, notes, canManage }: { studentId: string; notes: StudentInternalNote[]; canManage: boolean }) {
  return <BilanCard id="memo" title="Mémo équipe" subtitle="Note de suivi interne" badge="Interne"><StudentInternalNotes studentId={studentId} notes={notes} canManage={canManage} /></BilanCard>;
}

const ANTS_STEPS = ["Préparer", "Déposer", "Instruction", "NEPH reçu"];
/** The step under way (0 to 3); 4: everything is done. */
const CURRENT_STEP: Record<StudentDossier["status"], number> = { a_constituer: 0, incomplet: 1, en_instruction: 2, valide: 4 };

export function PrefectureSteps({ dossier }: { dossier: StudentDossier }) {
  // Accepted, but the number is still to be typed: the last step is under way.
  const current = dossier.status === "valide" && !dossier.nephMasked ? 3 : CURRENT_STEP[dossier.status];
  return (
    <BilanCard id="ants" title="Démarches préfecture" subtitle="Inscription au permis auprès de France Titres" badge="ANTS">
      <ol className="grid grid-cols-4 gap-1">
        {ANTS_STEPS.map((label, i) => (
          <li key={label} aria-current={i === current ? "step" : undefined} className="flex flex-col items-center gap-1.5 text-center">
            <span className={cn("flex size-[26px] items-center justify-center rounded-full border text-sm font-medium", i < current ? "border-brand bg-brand text-on-brand" : i === current ? "border-brand bg-brand-soft font-bold text-brand" : "border-line-strong text-ink-muted")}>
              {i < current ? <Check className="size-4" aria-label="fait" /> : i + 1}
            </span>
            <span className={cn("text-[13px]", i === current ? "font-bold text-brand" : "text-ink-muted")}>{label}</span>
          </li>
        ))}
      </ol>
      <p className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-2.5 text-[13px] text-ink-muted">
        <span>{ANTS_STATUS_LABELS[dossier.status]} · {dossier.pieces.filter((p) => p.status === "valide").length} / {dossier.pieces.length} pièces contrôlées</span>
        <Link href={`/gestion/eleves/${dossier.studentId}?onglet=dossier`} className="font-semibold text-brand hover:underline">Ouvrir le dossier ANTS</Link>
      </p>
    </BilanCard>
  );
}
