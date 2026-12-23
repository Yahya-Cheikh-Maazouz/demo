"use client";

import { useEffect, useState, type ReactNode } from "react";
import { inputStyles } from "@/components/ui/field";
import { cn } from "@/lib/cn";
import { formatCurrency } from "@/lib/format";
import {
  EXAMPLE_VARIABLES, MIN_GAP_DAYS, reminderGroupOf, reminderLabels, reminderRhythms, reminderRulesErrors, reminderSequence, reminderTones, renderReminder,
  RHYTHMS, stepLabel, type ReminderReason, type ReminderRhythm, type ReminderRule, type ReminderRules, type ReminderSimulation,
} from "@/lib/student-reminders";
import { saveMailAddressAction, saveRulesAction, testRulesAction } from "./actions";
import { CompactButton, DialogFooter, ErrorNote, ModuleDialog, Tag, useRun } from "./ui";

const GROUPS: Array<{ title: string; reasons: ReminderReason[]; note?: string }> = [
  { title: "Paiements", reasons: ["echeance", "impaye"] },
  { title: "Forfaits", reasons: ["heures", "epuise"] },
  { title: "Dossier", reasons: ["pieces", "neph", "contrat", "avenant", "evaluation"], note: "Un seul message par élève pour tout ce qui manque" },
];
const OTHERS: ReminderReason[] = ["devis", "inactivite"];
const DAYS = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi"];
const COLUMNS = "md:grid-cols-[38px_163px_minmax(0,1fr)_56px_100px] md:gap-x-[9px]";
const SELECT = "flex min-h-8 items-center rounded-lg border border-line-strong bg-surface px-3 text-[13px] text-ink focus:border-brand focus:outline-none focus:ring-3 focus:ring-brand/20 disabled:cursor-not-allowed disabled:opacity-60 max-lg:min-h-11";

const daysText = (days: number) => `${Number.isFinite(days) ? days : "…"} jour${days > 1 ? "s" : ""}`;

/** What the preview says about each rule: when it starts, what its example lists, when it stops. */
const PREVIEW: Record<ReminderReason, { when: (rules: ReminderRules, days: ReactNode) => ReactNode; stops: string; elements?: string }> = {
  impaye: {
    when: (rules, days) => <>On relance l’élève dès qu’il doit <strong className="font-bold">{Number.isFinite(rules.minAmount) ? formatCurrency(rules.minAmount, { round: Number.isInteger(rules.minAmount) }) : "…"} ou plus</strong> depuis {days}.</>,
    stops: "dès que le paiement est enregistré.",
  },
  echeance: { when: (_, days) => <>On prévient l’élève {days} avant son échéance.</>, stops: "dès que l’échéance est réglée." },
  heures: {
    when: (rules) => <>On relance l’élève dès qu’il lui reste <strong className="font-bold">{Number.isFinite(rules.maxHours) ? rules.maxHours.toLocaleString("fr-FR") : "…"} h ou moins</strong>.</>,
    stops: "dès que des heures sont ajoutées.",
  },
  epuise: { when: () => <>On relance l’élève dès que son forfait est terminé.</>, stops: "dès que des heures sont ajoutées." },
  pieces: { when: (_, days) => <>On relance l’élève après {days} si une pièce manque.</>, stops: "dès que les pièces sont reçues." },
  neph: { when: (_, days) => <>On relance l’élève après {days} si son numéro NEPH manque.</>, stops: "dès que le numéro NEPH est enregistré.", elements: "numéro NEPH" },
  contrat: { when: (_, days) => <>On relance l’élève après {days} si son contrat n’est pas signé.</>, stops: "dès que le contrat est signé.", elements: "contrat à signer" },
  avenant: { when: (_, days) => <>On relance l’élève après {days} si son avenant n’est pas signé.</>, stops: "dès que l’avenant est signé.", elements: "avenant à signer" },
  evaluation: { when: (_, days) => <>Le bureau est prévenu après {days} si l’évaluation n’est pas finalisée.</>, stops: "dès que l’évaluation est finalisée." },
  devis: { when: (_, days) => <>On relance l’élève après {days} si son devis reste sans réponse.</>, stops: "dès que le devis est accepté ou refusé.", elements: "D-2026-0042" },
  inactivite: { when: (_, days) => <>On relance l’élève après {days} sans leçon.</>, stops: "dès qu’une leçon est prévue." },
};

type Props = { saved: ReminderRules; schoolName: string; mailAddress: string | null; directSend: boolean; canEdit: boolean; mailboxOpen: boolean };

/** « Régler les relances ». Changes stay in this page until « Enregistrer ». */
export function ReminderRulesForm({ saved, schoolName, mailAddress, directSend, canEdit, mailboxOpen }: Props) {
  const [rules, setRules] = useState(saved);
  const [selected, setSelected] = useState<ReminderReason>("impaye");
  const [simulation, setSimulation] = useState<ReminderSimulation | null>(null);
  const [mailbox, setMailbox] = useState(mailboxOpen);
  const [done, setDone] = useState(false);
  const { pending, error, setError, run } = useRun();
  const errors = reminderRulesErrors(rules);
  // The mode has its own switch: it is not part of this form.
  const dirty = JSON.stringify({ ...rules, enabled: saved.enabled }) !== JSON.stringify(saved);

  useEffect(() => {
    if (!dirty) return;
    const unload = (event: BeforeUnloadEvent) => event.preventDefault();
    const leave = (event: MouseEvent) => {
      const link = (event.target as Element).closest("a[href]");
      if (!link || link.getAttribute("target") || window.confirm("Quitter sans enregistrer les modifications ?")) return;
      event.preventDefault();
      event.stopPropagation();
    };
    window.addEventListener("beforeunload", unload);
    document.addEventListener("click", leave, true);
    return () => {
      window.removeEventListener("beforeunload", unload);
      document.removeEventListener("click", leave, true);
    };
  }, [dirty]);

  function change(patch: Partial<ReminderRules>) {
    setDone(false);
    setRules((current) => ({ ...current, ...patch }));
  }
  const changeRule = (reason: ReminderReason, patch: Partial<ReminderRule>) => change({ rules: { ...rules.rules, [reason]: { ...rules.rules[reason], ...patch } } });

  function valid() {
    const messages = [...new Set(Object.values(errors))];
    if (messages.length > 0) setError(messages.join(" "));
    return messages.length === 0;
  }

  const row = (reason: ReminderReason) => (
    <RuleRow
      key={reason}
      reason={reason}
      rules={rules}
      errors={errors}
      selected={selected === reason}
      onSelect={() => setSelected(reason)}
      onRule={(patch) => changeRule(reason, patch)}
      onChange={change}
    />
  );
  const activeCount = (reasons: ReminderReason[]) => {
    const count = reasons.filter((r) => rules.rules[r].active).length;
    return `${count} active${count > 1 ? "s" : ""}`;
  };

  return (
    <div>
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl leading-7 font-bold tracking-tight text-ink">Régler les relances</h1>
          <p className="mt-1.5 text-[13px] text-ink">Choisissez quand relancer. AutoZen prépare le message, vous le vérifiez avant l’envoi.</p>
        </div>
        {canEdit ? (
          <div className="flex flex-wrap items-center gap-[7px]">
            <span role="status" className={cn("text-xs", dirty ? "text-warning" : "text-ink-muted")}>{dirty ? "Modifications non enregistrées" : done ? "Réglages enregistrés" : ""}</span>
            <CompactButton className="px-2" disabled={pending} onClick={() => valid() && run(() => testRulesAction(rules), ({ data }) => setSimulation(data.simulation))}>Tester sans envoyer</CompactButton>
            <CompactButton
              tone="green"
              className="px-2"
              disabled={pending}
              onClick={() => valid() && run(() => saveRulesAction(rules), ({ data }) => {
                setRules(data.rules);
                setDone(true);
              })}
            >
              {pending ? "Un instant…" : "Enregistrer"}
            </CompactButton>
          </div>
        ) : <p className="text-[13px] text-ink-muted">Lecture seule : ces réglages sont réservés au gérant.</p>}
      </header>
      <ErrorNote>{error}</ErrorNote>

      <div className="mt-4 grid items-start gap-x-4 gap-y-3 xl:grid-cols-[minmax(0,1fr)_360px]">
        <fieldset disabled={!canEdit} className="min-w-0 space-y-3">
          <legend className="sr-only">Règles de relance</legend>
          <div aria-hidden className={cn("grid px-4 text-[13px] font-semibold text-ink-muted max-md:hidden", COLUMNS)}>
            <span /><span>Situation</span><span>On relance quand…</span><span>Qui ?</span><span>Rythme</span>
          </div>
          {GROUPS.map((group) => (
            <section key={group.title} className="overflow-hidden rounded-xl border border-line-strong bg-surface">
              <div className="flex min-h-12 flex-wrap items-center justify-between gap-x-4 bg-[#f1f5f7] px-4">
                <h2 className="text-lg font-bold text-ink">{group.title}</h2>
                <span className="text-[13px] text-ink-muted">{group.note ?? activeCount(group.reasons)}</span>
              </div>
              {group.reasons.map(row)}
            </section>
          ))}
          <details className="overflow-hidden rounded-xl border border-line-strong bg-surface">
            <summary className="cursor-pointer bg-[#f1f5f7] px-4 py-2.5 text-[13px] font-semibold text-ink">Autres réglages <span className="ml-1 text-xs text-ink-muted">devis, élèves inactifs, jours et heures d’envoi</span></summary>
            {OTHERS.map(row)}
            <SendWindow rules={rules} errors={errors} onChange={change} />
          </details>
        </fieldset>
        <Preview
          key={selected}
          reason={selected}
          rules={rules}
          schoolName={schoolName}
          canEdit={canEdit}
          error={errors[`templates.${reminderGroupOf(selected)}`]}
          onRhythm={(rhythm) => changeRule(selected, { rhythm })}
          onTemplate={(patch) => {
            const group = reminderGroupOf(selected);
            change({ templates: { ...rules.templates, [group]: { ...rules.templates[group], ...patch } } });
          }}
          onMailbox={() => setMailbox(true)}
        />
      </div>

      <dl className="mt-3 grid gap-3 rounded-xl bg-[#f1f5f7] px-4 py-3 text-[13px] sm:grid-cols-3">
        {(["doux", "normal", "rapide"] as const).map((rhythm) => (
          <div key={rhythm}>
            <dt className="text-xs font-semibold text-ink">{RHYTHMS[rhythm].label}</dt>
            <dd className="mt-0.5 text-ink-muted">{RHYTHMS[rhythm].messages} messages, tous les {RHYTHMS[rhythm].gapDays} jours, puis appel</dd>
          </div>
        ))}
      </dl>

      {simulation && <SimulationDialog simulation={simulation} onClose={() => setSimulation(null)} />}
      {mailbox && <MailboxDialog address={mailAddress} directSend={directSend} canEdit={canEdit} onClose={() => setMailbox(false)} />}
    </div>
  );
}

function NumberField({ label, value, unit, min, step = 1, invalid, onChange }: { label: string; value: number; unit: string; min: number; step?: number; invalid: boolean; onChange: (value: number) => void }) {
  return (
    <span className={cn("mx-1 inline-flex min-h-8 items-center gap-1 rounded-lg border bg-surface px-3 text-[13px] font-semibold text-ink focus-within:border-brand focus-within:ring-3 focus-within:ring-brand/20 max-lg:min-h-11", invalid ? "border-danger" : "border-[#b9c4c2]")}>
      <input
        type="number"
        inputMode="decimal"
        aria-label={label}
        aria-invalid={invalid || undefined}
        min={min}
        step={step}
        value={Number.isFinite(value) ? value : ""}
        onChange={(event) => onChange(event.target.valueAsNumber)}
        className="w-8 bg-transparent text-right outline-none [appearance:textfield] max-sm:text-base [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
      />
      <span aria-hidden>{unit}</span>
    </span>
  );
}

function RhythmOptions() {
  return reminderRhythms.map((rhythm) => <option key={rhythm} value={rhythm}>{RHYTHMS[rhythm].label}</option>);
}

type RowProps = {
  reason: ReminderReason;
  rules: ReminderRules;
  errors: Record<string, string>;
  selected: boolean;
  onSelect: () => void;
  onRule: (patch: Partial<ReminderRule>) => void;
  onChange: (patch: Partial<ReminderRules>) => void;
};

/** One rule read as a sentence. A click shows it in the preview; only the switch turns it on. */
function RuleRow({ reason, rules, errors, selected, onSelect, onRule, onChange }: RowProps) {
  const rule = rules.rules[reason];
  const label = reminderLabels[reason];
  const problem = errors[`rules.${reason}`] ?? (reason === "impaye" ? errors.minAmount : reason === "heures" ? errors.maxHours : undefined);
  const days = <NumberField label={`${label} : nombre de jours`} value={rule.days} unit={rule.days > 1 ? "jours" : "jour"} min={1} invalid={Boolean(errors[`rules.${reason}`])} onChange={(value) => onRule({ days: value })} />;
  const sentence: Record<ReminderReason, ReactNode> = {
    echeance: <>l’échéance est dans{days}</>,
    impaye: <>il doit<NumberField label="Montant minimum en euros" value={rules.minAmount} unit="€" min={1} step={0.01} invalid={Boolean(errors.minAmount)} onChange={(minAmount) => onChange({ minAmount })} />ou plus depuis{days}</>,
    heures: <>il reste<NumberField label="Heures restantes" value={rules.maxHours} unit="h" min={0.5} step={0.5} invalid={Boolean(errors.maxHours)} onChange={(maxHours) => onChange({ maxHours })} />ou moins</>,
    epuise: "il ne reste plus d’heures",
    pieces: <>une pièce manque depuis{days}</>,
    neph: <>il manque depuis{days}</>,
    contrat: <>il attend depuis{days}</>,
    avenant: <>il attend depuis{days}</>,
    evaluation: <>elle attend depuis{days}</>,
    devis: <>il attend une réponse depuis{days}</>,
    inactivite: <>il n’a pas eu de leçon depuis{days}</>,
  };
  return (
    <div
      onClick={onSelect}
      onFocus={onSelect}
      className={cn("relative grid min-h-[52px] cursor-pointer items-center border-t border-line px-4 py-1.5 text-[13px] text-ink max-md:grid-cols-[38px_minmax(0,1fr)_auto] max-md:gap-x-2.5 max-md:gap-y-1.5", COLUMNS, selected && "bg-[#ebf6f0] before:absolute before:inset-y-0 before:left-0 before:w-1 before:bg-[#006b4a]")}
    >
      <button
        type="button"
        role="switch"
        aria-checked={rule.active}
        aria-label={`Activer la règle ${label}`}
        // Turning a rule on or off does not change the previewed one.
        onClick={(event) => {
          event.stopPropagation();
          onRule({ active: !rule.active });
        }}
        onFocus={(event) => event.stopPropagation()}
        className={cn("relative h-[22px] w-[38px] rounded-full transition-colors before:absolute before:-inset-2.5 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-brand/30 disabled:opacity-60", rule.active ? "bg-[#006b4a]" : "bg-[#7f8d8a]")}
      >
        <span aria-hidden className={cn("absolute top-[3px] left-[3px] size-4 rounded-full bg-white transition-transform", rule.active && "translate-x-4")} />
      </button>
      <button type="button" aria-pressed={selected} title="Voir l’aperçu" className="justify-self-start text-left focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-brand/30">
        <Tag tone={reminderTones[reason]} strong>{label}</Tag>
      </button>
      <div className="max-md:col-span-3 max-md:row-start-2">
        {sentence[reason]}
        {problem && <p role="alert" className="mt-1 text-xs font-medium text-danger">{problem}</p>}
      </div>
      <span className={cn("font-semibold max-md:justify-self-end", reason === "evaluation" && "text-[#3d5a80]")}>{reason === "evaluation" ? "Bureau" : "Élève"}</span>
      {reason === "echeance"
        ? <span className="px-2.5 font-semibold max-md:col-span-3">Une fois</span>
        : <select aria-label={`Rythme : ${label}`} value={rule.rhythm} onChange={(e) => onRule({ rhythm: e.target.value as ReminderRhythm })} className={cn(SELECT, "w-full max-md:col-span-3")}><RhythmOptions /></select>}
    </div>
  );
}

function SendWindow({ rules, errors, onChange }: { rules: ReminderRules; errors: Record<string, string>; onChange: (patch: Partial<ReminderRules>) => void }) {
  const hours = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => <option key={i} value={from + i}>{from + i} h</option>);
  return (
    <div className="space-y-2 border-t border-line px-4 py-3 text-[13px] text-ink">
      <p className="text-ink-muted">Les prospects, les dossiers archivés et les élèves en pause ne sont jamais relancés.</p>
      <div role="group" aria-label="Jours d’envoi" className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <span className="font-semibold">Jours d’envoi</span>
        {DAYS.map((day, i) => (
          <label key={day} className="flex min-h-7 items-center gap-1.5 max-lg:min-h-11">
            <input
              type="checkbox"
              checked={rules.sendDays.includes(i + 1)}
              onChange={(e) => onChange({ sendDays: e.target.checked ? [...rules.sendDays, i + 1].sort() : rules.sendDays.filter((d) => d !== i + 1) })}
              className="size-4 accent-[#006b4a]"
            />
            {day}
          </label>
        ))}
        <span className="text-ink-muted">Jamais le dimanche</span>
      </div>
      {errors.sendDays && <p role="alert" className="text-xs font-medium text-danger">{errors.sendDays}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold">Heures d’envoi</span> de
        <select aria-label="Heure de début" value={rules.fromHour} onChange={(e) => onChange({ fromHour: Number(e.target.value) })} className={SELECT}>{hours(0, 23)}</select>
        à
        <select aria-label="Heure de fin" value={rules.toHour} onChange={(e) => onChange({ toHour: Number(e.target.value) })} className={SELECT}>{hours(1, 24)}</select>
      </div>
      {errors.hours && <p role="alert" className="text-xs font-medium text-danger">{errors.hours}</p>}
    </div>
  );
}

type PreviewProps = {
  reason: ReminderReason;
  rules: ReminderRules;
  schoolName: string;
  canEdit: boolean;
  error: string | undefined;
  onRhythm: (rhythm: ReminderRhythm) => void;
  onTemplate: (patch: { subject?: string; message?: string }) => void;
  onMailbox: () => void;
};

function Preview({ reason, rules, schoolName, canEdit, error, onRhythm, onTemplate, onMailbox }: PreviewProps) {
  const [editing, setEditing] = useState(false);
  const { rhythm, days } = rules.rules[reason];
  const group = reminderGroupOf(reason);
  const template = rules.templates[group];
  const { when, stops, elements } = PREVIEW[reason];
  const office = reason === "evaluation";
  const example = renderReminder(template, { ...EXAMPLE_VARIABLES, ...(elements ? { elements } : {}), ecole: schoolName });
  const first = reason === "echeance" ? `${daysText(days)} avant` : reason === "heures" || reason === "epuise" ? "le jour même" : `${daysText(days)} après`;
  // The evaluation is a single task of the office, shown until it is done.
  const steps = office ? [{ label: "Tâche du bureau", at: first, call: true }] : reminderSequence(rhythm).map((step, i) => ({ label: stepLabel(step, rhythm), at: i === 0 ? first : `${step.afterDays} jours plus tard`, call: step.kind === "appel" }));

  return (
    <aside aria-label={`Aperçu : ${reminderLabels[reason]}`} className="divide-y divide-line overflow-hidden rounded-xl border border-[#a9d3c6] bg-surface text-[13px] text-ink xl:sticky xl:top-16 xl:row-start-1 xl:col-start-2 xl:mt-[31px]">
      <div className="bg-[#ebf6f0] px-4 py-3.5">
        <Tag tone={reminderTones[reason]}>{reminderLabels[reason]}</Tag>
        <p className="mt-2 text-sm leading-[1.5]">{when(rules, <strong className="font-bold">{daysText(days)}</strong>)}</p>
      </div>
      <div className="px-4 py-3.5">
        <h2 className="text-[15px] font-bold">Rythme</h2>
        {reason !== "echeance" && !office && (
          <div role="group" aria-label="Rythme" className="mt-2.5 grid grid-cols-4 rounded-lg bg-[#e6ebea] p-[3px]">
            {reminderRhythms.map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={rhythm === value}
                disabled={!canEdit}
                onClick={() => onRhythm(value)}
                className={cn("min-h-8 rounded-md font-semibold focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-brand/30 disabled:cursor-not-allowed max-lg:min-h-10", rhythm === value ? "bg-[#006b4a] text-white" : "text-ink-muted enabled:hover:text-ink")}
              >
                {RHYTHMS[value].label}
              </button>
            ))}
          </div>
        )}
        <ol className="mt-3">
          {steps.map((step, i) => (
            <li key={i} className="relative flex min-h-[31px] items-start justify-between gap-3 pl-6">
              {i < steps.length - 1 && <span aria-hidden className="absolute top-4 bottom-[-2px] left-[6px] w-px bg-line-strong" />}
              <span aria-hidden className={cn("absolute top-1 left-[2px] size-[10px] rounded-full", step.call ? "bg-[#f5ab1b]" : "bg-brand")} />
              <span className="font-semibold">{step.label}</span>
              <span className="text-ink-muted">{step.at}</span>
            </li>
          ))}
        </ol>
        {office && <p className="text-xs text-ink-muted">Aucun message ne part à l’élève.</p>}
        {!office && RHYTHMS[rhythm].gapDays > 0 && RHYTHMS[rhythm].gapDays < MIN_GAP_DAYS && (
          <p className="text-xs text-ink-muted">Un élève ne reçoit jamais deux messages à moins de {MIN_GAP_DAYS} jours : la file du jour décale la suite si besoin.</p>
        )}
      </div>
      <div className="px-4 py-3.5">
        <h2 className="text-[15px] font-bold">{office ? "Texte de la tâche" : group === "dossier" ? "Message commun à tout le dossier" : "Exemple de message"}</h2>
        {editing ? (
          <div className="mt-2.5 space-y-2">
            <label className="block font-semibold">Objet
              <input value={template.subject} maxLength={120} onChange={(e) => onTemplate({ subject: e.target.value })} className={cn(inputStyles, "mt-1 font-normal")} />
            </label>
            <label className="block font-semibold">Message
              <textarea value={template.message} maxLength={2000} rows={11} onChange={(e) => onTemplate({ message: e.target.value })} className={cn(inputStyles, "mt-1 h-auto py-2 font-normal")} />
            </label>
            <p className="text-xs text-ink-muted">Remplacés pour chaque élève : {"{prenom}, {montant}, {date}, {heures}, {elements}, {ecole}"}.</p>
          </div>
        ) : (
          <div className="mt-2.5 rounded-lg border border-line-strong bg-[#f8f9fc] px-3 py-2.5 leading-[1.45]">
            <p className="font-semibold">{example.subject}</p>
            <p className="break-words whitespace-pre-wrap text-ink-muted">{example.message}</p>
          </div>
        )}
        {error && <p role="alert" className="mt-1.5 text-xs font-medium text-danger">{error}</p>}
        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          {canEdit && <CompactButton className="px-2" onClick={() => setEditing(!editing)}>{editing ? "Voir l’exemple" : "Modifier le message"}</CompactButton>}
          {!office && <button type="button" onClick={onMailbox} className="text-[#5b3f8c] underline underline-offset-2 max-lg:min-h-11">Régler ma messagerie</button>}
        </div>
      </div>
      <p className="px-4 py-3 leading-[1.5]"><strong className="font-bold">S’arrête tout seul</strong> {stops}</p>
    </aside>
  );
}

function SimulationDialog({ simulation, onClose }: { simulation: ReminderSimulation; onClose: () => void }) {
  return (
    <ModuleDialog title="Tester sans envoyer" description="Ce que ces réglages proposeraient aujourd’hui. Rien n’est envoyé ni enregistré." onClose={onClose}>
      {simulation.length === 0 && <p className="text-[13px] text-ink-muted">Aucune règle active.</p>}
      <div className="divide-y divide-line text-[13px]">
        {simulation.map(({ reason, students }) => (
          <section key={reason} className="py-2">
            <h3 className="flex items-center gap-2"><Tag tone={reminderTones[reason]} strong>{reminderLabels[reason]}</Tag><span className="text-ink-muted">{students.length === 0 ? "Aucun élève" : `${students.length} élève${students.length > 1 ? "s" : ""}`}</span></h3>
            <ul>
              {students.map((s, i) => (
                <li key={`${s.studentId}-${i}`} className="mt-1 flex flex-wrap justify-between gap-x-3"><span><strong className="font-semibold">{s.name}</strong> · {s.summary}</span><span className="text-ink-muted">{s.action}</span></li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      <DialogFooter><CompactButton onClick={onClose}>Fermer</CompactButton></DialogFooter>
    </ModuleDialog>
  );
}

function MailboxDialog({ address, directSend, canEdit, onClose }: { address: string | null; directSend: boolean; canEdit: boolean; onClose: () => void }) {
  const [value, setValue] = useState(address ?? "");
  const { pending, error, run } = useRun();
  return (
    <ModuleDialog title="Régler ma messagerie" description="AutoZen ouvre le message dans le compte Gmail de l’école. Vous l’envoyez, puis vous le confirmez." onClose={onClose}>
      <p className={cn("rounded-lg px-3 py-2 text-[13px]", directSend ? "bg-success-soft text-brand" : "bg-info-soft text-ink-muted")}>
        {directSend ? "Envoi direct connecté : chaque message part après votre clic sur « Envoyer »." : "Envoi direct non connecté : il demande une configuration technique du serveur. Gmail reste utilisable tout de suite."}
      </p>
      <label className="mt-3 block text-[13px] font-semibold text-ink">Adresse Gmail de l’école
        <input data-autofocus type="email" autoComplete="email" value={value} disabled={!canEdit} onChange={(e) => setValue(e.target.value)} placeholder="contact@votre-ecole.fr" className={cn(inputStyles, "mt-1 font-normal")} />
      </label>
      {!canEdit && <p className="mt-2 text-[13px] text-ink-muted">Seul le gérant peut modifier cette adresse.</p>}
      <ErrorNote>{error}</ErrorNote>
      <DialogFooter>
        <CompactButton onClick={onClose}>{canEdit ? "Annuler" : "Fermer"}</CompactButton>
        {canEdit && <CompactButton tone="green" disabled={pending} onClick={() => run(() => saveMailAddressAction(value), onClose)}>Enregistrer</CompactButton>}
      </DialogFooter>
    </ModuleDialog>
  );
}
