"use client";

// Tab 1 of the lesson sheet, « Séance & livret REMC » (M11): the student's grid C1–C4 with each
// sub-competency rated 0 Non abordé · 1 En cours · 2 À consolider · 3 Acquis (one tap, native radios),
// the competence % and the global % computed live as on the server (remcPercent), quick observation
// tags, a pedagogical comment (the keyboard's dictation works there) and « Enregistrer les
// observations », which queues REMC_SKILL_UPDATE (the changed levels, with the level shown before as
// `baseline`: a level changed meanwhile by someone else is never overwritten) and OBSERVATION_SAVE.
// Online or not, one path: the queue. Until then the taps stay on the device (draft).

import { useId, useMemo, useState } from "react";
import { Check, CircleAlert, CloudUpload, Mic, Plus, Save } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { inputStyles } from "@/components/ui/field";
import { TONE_SOFT, TONE_SOLID, type Tone } from "@/components/ui/tone";
import { useFieldDraft, useStudentOverlay, useSync } from "@/components/moniteur/sync/use-sync";
import { SOURCE_LABELS } from "@/features/moniteur/bureau/meta";
import { COMPETENCE_STATUS_META } from "@/features/suivi/competence-meta";
import { cn } from "@/lib/cn";
import { formatDate, formatPercent, formatTime } from "@/lib/format";
import { newOperationId } from "@/lib/offline";
import { OBSERVATION_LIMITS, OBSERVATION_TAGS, REMC_LEVELS, competenceStatusOf, isRemcLevel, remcPercent } from "@/lib/pedagogy";
import type { FieldObservation, RemcGrid, RemcLevel } from "@/lib/types";

const LEVEL_TONES: Record<RemcLevel, Tone> = { 0: "neutral", 1: "info", 2: "warning", 3: "success" };

type RemcDraft = { levels: Record<string, RemcLevel>; tags: string[]; freeTags: string; text: string; visible: boolean };

const EMPTY_DRAFT: RemcDraft = { levels: {}, tags: [], freeTags: "", text: "", visible: true };

/** A draft read back from the device may be anything: keep what is well-formed. */
function cleanDraft(value: RemcDraft): RemcDraft {
  const levels: Record<string, RemcLevel> = {};
  if (value && typeof value.levels === "object" && value.levels !== null) {
    for (const [id, level] of Object.entries(value.levels)) if (isRemcLevel(level)) levels[id] = level;
  }
  return {
    levels,
    tags: Array.isArray(value?.tags) ? value.tags.filter((t): t is string => typeof t === "string") : [],
    freeTags: typeof value?.freeTags === "string" ? value.freeTags : "",
    text: typeof value?.text === "string" ? value.text : "",
    visible: typeof value?.visible === "boolean" ? value.visible : true,
  };
}

/** Quick tags and the free ones, without duplicates (case ignored). */
function tagsOf(draft: RemcDraft): string[] {
  const out: string[] = [];
  for (const raw of [...draft.tags, ...draft.freeTags.split(",")]) {
    const tag = raw.replace(/\s+/g, " ").trim();
    if (tag && !out.some((t) => t.toLowerCase() === tag.toLowerCase())) out.push(tag);
  }
  return out;
}

type Notice = { tone: "success" | "danger"; text: string };

type RemcTabProps = {
  lessonId: string;
  studentId: string;
  firstName: string;
  grid: RemcGrid;
  observations: FieldObservation[];
  /** Why nothing can be saved here (cancelled lesson, read-only school…); null when editable. */
  lockedReason: string | null;
  /**
   * The student is in the tablet's local copy: saved levels show at once through its overlay.
   * Otherwise (a lesson outside the window) the saved levels are kept here until the server's grid
   * shows them.
   */
  local: boolean;
};

export function RemcTab({ lessonId, studentId, firstName, grid, observations, lockedReason, local }: RemcTabProps) {
  const uid = useId();
  const sync = useSync();
  const overlay = useStudentOverlay(studentId);
  const [stored, setStored, clearStored] = useFieldDraft<RemcDraft>(`terrain:remc:${lessonId}`, EMPTY_DRAFT);
  const draft = cleanDraft(stored);
  const [committed, setCommitted] = useState<Record<string, RemcLevel>>({});
  const [notice, setNotice] = useState<Notice | null>(null);
  const [saving, setSaving] = useState(false);
  const editable = lockedReason === null;

  // The level each sub-competency shows before this screen's taps: the grid (local overlay
  // included), or what was just saved for a student outside the local copy. It is the `baseline`.
  const levelOf = useMemo(() => {
    const map = new Map<string, RemcLevel>();
    for (const c of grid.competences) for (const s of c.skills) map.set(s.id, local ? s.level : (committed[s.id] ?? s.level));
    return map;
  }, [grid, committed, local]);

  // Changes against what the grid shows now (a level saved since, or synced, is no longer a change).
  const changes = Object.entries(draft.levels)
    .filter(([id, level]) => levelOf.has(id) && levelOf.get(id) !== level)
    .map(([skillId, level]) => ({ skillId, level, baseline: levelOf.get(skillId) as RemcLevel }));
  const shown = (skillId: string, level: RemcLevel) => draft.levels[skillId] ?? levelOf.get(skillId) ?? level;
  const competences = grid.competences.map((c) => {
    const levels = c.skills.map((s) => shown(s.id, s.level));
    return { ...c, livePercent: remcPercent(levels) };
  });
  const globalPercent = remcPercent(grid.competences.flatMap((c) => c.skills.map((s) => shown(s.id, s.level))));
  const tags = tagsOf(draft);
  const text = draft.text.trim();
  const hasObservation = tags.length > 0 || text.length > 0;
  const dirty = changes.length > 0 || hasObservation;

  const update = (next: Partial<RemcDraft>) => {
    setNotice(null);
    setStored({ ...draft, ...next });
  };

  function setLevel(skillId: string, level: RemcLevel) {
    const levels = { ...draft.levels };
    if (levelOf.get(skillId) === level) delete levels[skillId];
    else levels[skillId] = level;
    update({ levels });
  }

  async function save() {
    if (!editable || saving) return;
    if (!dirty) {
      setNotice({ tone: "danger", text: "Rien à enregistrer : changez un niveau, choisissez un mot-clé ou écrivez un commentaire." });
      return;
    }
    if (tags.length > OBSERVATION_LIMITS.tagsMax) {
      setNotice({ tone: "danger", text: `${OBSERVATION_LIMITS.tagsMax} mots-clés au plus.` });
      return;
    }
    if (tags.some((t) => t.length > OBSERVATION_LIMITS.tagMax)) {
      setNotice({ tone: "danger", text: `Un mot-clé fait ${OBSERVATION_LIMITS.tagMax} caractères au plus.` });
      return;
    }
    if (text.length > OBSERVATION_LIMITS.textMax) {
      setNotice({ tone: "danger", text: "Le commentaire fait 2 000 caractères au plus." });
      return;
    }
    setSaving(true);
    try {
      if (changes.length > 0) {
        await sync.enqueue("REMC_SKILL_UPDATE", { studentId, lessonId, changes });
        if (!local) setCommitted((current) => ({ ...current, ...Object.fromEntries(changes.map((c) => [c.skillId, c.level])) }));
      }
      if (hasObservation) {
        await sync.enqueue("OBSERVATION_SAVE", { studentId, lessonId, tags, text, visibleToStudent: draft.visible, observationId: newOperationId() });
      }
      setStored({ ...EMPTY_DRAFT, visible: draft.visible });
      clearStored();
      const what = [changes.length > 0 ? `${changes.length} niveau${changes.length > 1 ? "x" : ""}` : null, hasObservation ? "vos observations" : null]
        .filter(Boolean)
        .join(" et ");
      setNotice({
        tone: "success",
        text: sync.online
          ? `Enregistré sur la tablette : ${what}. Envoi au bureau en cours.`
          : `Enregistré sur la tablette : ${what}. Envoi automatique au retour du réseau.`,
      });
    } catch (error) {
      setNotice({ tone: "danger", text: error instanceof Error ? error.message : "L'enregistrement a échoué sur cet appareil. Réessayez." });
    } finally {
      setSaving(false);
    }
  }

  const chip =
    "inline-flex min-h-12 cursor-pointer items-center gap-1.5 rounded-full border px-4 text-sm font-semibold transition-colors has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-brand";

  return (
    <div className="grid gap-5 @3xl:grid-cols-[minmax(0,1fr)_19rem] @3xl:items-start @5xl:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="min-w-0 space-y-4">
        <section aria-labelledby={`${uid}-global`} className="rounded-3xl border border-line/80 bg-surface p-4 shadow-card sm:p-5">
          <div className="flex items-baseline justify-between gap-3">
            <h3 id={`${uid}-global`} className="font-bold text-ink">
              Progression globale REMC (cumulée)
            </h3>
            <p className="text-2xl font-extrabold tracking-[-0.02em] text-brand tabular-nums" aria-live="polite">
              {formatPercent(globalPercent)}
            </p>
          </div>
          <span aria-hidden className="mt-3 block h-2.5 overflow-hidden rounded-full bg-subtle">
            <span className="block h-full rounded-full bg-brand transition-[width] duration-300" style={{ width: `${globalPercent}%` }} />
          </span>
          <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-muted" aria-label="Échelle des niveaux">
            {REMC_LEVELS.map((l) => (
              <li key={l.level} className="inline-flex items-center gap-1.5">
                <span aria-hidden className={cn("inline-flex size-5 items-center justify-center rounded-md text-[11px] font-bold", TONE_SOFT[LEVEL_TONES[l.level]])}>
                  {l.level}
                </span>
                {l.label}
              </li>
            ))}
          </ul>
          {grid.updatedAt && (
            <p className="mt-2 text-xs text-ink-subtle">
              Dernière mise à jour le {formatDate(grid.updatedAt)}
              {grid.updatedBy ? ` par ${grid.updatedBy}` : ""}
              {overlay && Object.keys(overlay.remcLevels).length > 0 ? " · niveaux de la tablette en attente d'envoi" : ""}
            </p>
          )}
        </section>

        {competences.map((c) => {
          const status = COMPETENCE_STATUS_META[competenceStatusOf(c.livePercent)];
          const headingId = `${uid}-${c.code}`;
          return (
            <section key={c.code} aria-labelledby={headingId} className="@container rounded-3xl border border-line/80 bg-surface p-4 shadow-card sm:p-5">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <span aria-hidden className="rounded-lg bg-ink px-2 py-1 text-xs font-extrabold text-surface">
                  {c.code}
                </span>
                <h3 id={headingId} className="min-w-0 flex-1 font-bold text-ink">
                  <span className="sr-only">{c.code} : </span>
                  {c.title}
                </h3>
                <span className="text-lg font-extrabold text-ink tabular-nums">{formatPercent(c.livePercent)}</span>
                <Badge tone={status.tone} icon={status.icon}>
                  {status.label}
                </Badge>
              </div>
              <ul className="mt-3 divide-y divide-line">
                {c.skills.map((skill) => {
                  const value = shown(skill.id, skill.level);
                  const changed = value !== levelOf.get(skill.id);
                  const labelId = `${uid}-${skill.id}`;
                  return (
                    <li key={skill.id} className="flex flex-col gap-2 py-3 @lg:flex-row @lg:items-center @lg:gap-4">
                      <p id={labelId} className="min-w-0 flex-1 text-sm font-medium text-ink">
                        {skill.label}
                        {changed && (
                          <span className="ml-2 inline-flex items-center gap-1 rounded-full bg-warning-soft px-2 py-0.5 text-[11px] font-semibold text-warning">
                            <CircleAlert className="size-3" aria-hidden />
                            Modifié, à enregistrer
                          </span>
                        )}
                      </p>
                      {editable ? (
                        <div role="radiogroup" aria-labelledby={labelId} className="grid shrink-0 grid-cols-4 gap-1.5 @lg:w-100">
                          {REMC_LEVELS.map((l) => {
                            const checked = value === l.level;
                            const tone = LEVEL_TONES[l.level];
                            return (
                              <label
                                key={l.level}
                                className={cn(
                                  "flex min-h-12 cursor-pointer flex-col items-center justify-center rounded-xl border px-1 py-1 text-center leading-tight transition-colors has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-brand",
                                  checked ? cn(TONE_SOLID[tone], "border-transparent text-white shadow-sm") : "border-line-strong bg-surface text-ink-muted hover:bg-subtle",
                                )}
                              >
                                <input
                                  type="radio"
                                  name={`${uid}-${skill.id}`}
                                  value={l.level}
                                  checked={checked}
                                  onChange={() => setLevel(skill.id, l.level)}
                                  className="sr-only"
                                />
                                <span className="inline-flex items-center gap-1 text-sm font-extrabold tabular-nums">
                                  {checked && <Check className="size-3.5" aria-hidden />}
                                  {l.level}
                                </span>
                                <span className="text-[11px] font-semibold">{l.label}</span>
                              </label>
                            );
                          })}
                        </div>
                      ) : (
                        <span className={cn("inline-flex shrink-0 items-center gap-1.5 self-start rounded-full px-3 py-1 text-sm font-semibold @lg:self-auto", TONE_SOFT[LEVEL_TONES[value]])}>
                          <span className="tabular-nums">{value}</span> {REMC_LEVELS[value].label}
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
      </div>

      <aside aria-labelledby={`${uid}-obs`} className="space-y-4 @3xl:sticky @3xl:top-24">
        <section className="rounded-3xl border border-line/80 bg-surface p-4 shadow-card sm:p-5">
          <h3 id={`${uid}-obs`} className="font-bold text-ink">
            Observations rapides de séance
          </h3>
          {editable ? (
            <div className="mt-3 space-y-4">
              <fieldset>
                <legend className="text-sm text-ink-muted">Touchez les mots-clés travaillés pendant la leçon :</legend>
                <ul className="mt-2 flex flex-wrap gap-2">
                  {OBSERVATION_TAGS.map((tag) => {
                    const checked = draft.tags.includes(tag);
                    return (
                      <li key={tag}>
                        <label className={cn(chip, checked ? "border-brand bg-brand text-on-brand" : "border-line-strong bg-surface text-ink hover:bg-subtle")}>
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => update({ tags: checked ? draft.tags.filter((t) => t !== tag) : [...draft.tags, tag] })}
                            className="sr-only"
                          />
                          {checked ? <Check className="size-4" aria-hidden /> : <Plus className="size-4 text-ink-subtle" aria-hidden />}
                          {tag}
                        </label>
                      </li>
                    );
                  })}
                </ul>
              </fieldset>
              <div className="space-y-1.5">
                <label htmlFor={`${uid}-libres`} className="text-sm font-semibold text-ink">
                  Autres mots-clés <span className="font-normal text-ink-subtle">(séparés par des virgules)</span>
                </label>
                <input
                  id={`${uid}-libres`}
                  className={inputStyles}
                  value={draft.freeTags}
                  autoComplete="off"
                  enterKeyHint="done"
                  placeholder="Ex. : Tunnel, Insertion A16"
                  onChange={(event) => update({ freeTags: event.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor={`${uid}-commentaire`} className="text-sm font-semibold text-ink">
                  Commentaire pédagogique
                </label>
                <textarea
                  id={`${uid}-commentaire`}
                  rows={4}
                  value={draft.text}
                  maxLength={OBSERVATION_LIMITS.textMax}
                  autoCapitalize="sentences"
                  spellCheck
                  aria-describedby={`${uid}-dictee`}
                  placeholder="Ce qui a été travaillé, les progrès, ce qu'il reste à consolider…"
                  onChange={(event) => update({ text: event.target.value })}
                  className={cn(inputStyles, "h-auto min-h-28 resize-y py-3 leading-relaxed")}
                />
                <p id={`${uid}-dictee`} className="flex items-start gap-1.5 text-sm text-ink-subtle">
                  <Mic className="mt-0.5 size-4 shrink-0" aria-hidden />
                  Dictée vocale : touchez le micro du clavier de la tablette.
                </p>
              </div>
              <label className="flex min-h-12 cursor-pointer items-start gap-3 rounded-xl py-1 text-sm text-ink">
                <input
                  type="checkbox"
                  checked={draft.visible}
                  onChange={(event) => update({ visible: event.target.checked })}
                  className="mt-0.5 size-5 shrink-0 accent-brand"
                />
                <span>
                  <span className="font-semibold">Visible par {firstName}</span>
                  <span className="block text-ink-subtle">Dans son suivi pédagogique. Sinon, l&apos;observation reste entre vous et l&apos;auto-école.</span>
                </span>
              </label>

              {dirty && (
                <p className="flex items-start gap-2 rounded-xl bg-warning-soft px-3 py-2.5 text-sm font-medium text-warning">
                  <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
                  {`Pas encore enregistré : ${[
                    changes.length > 0 ? `${changes.length} ${changes.length > 1 ? "niveaux modifiés" : "niveau modifié"}` : null,
                    hasObservation ? "des observations" : null,
                  ]
                    .filter(Boolean)
                    .join(", ")}. Gardé sur la tablette en attendant.`}
                </p>
              )}
              <Button size="lg" fullWidth className="min-h-14" icon={<Save className="size-5" aria-hidden />} loading={saving} onClick={() => void save()}>
                Enregistrer les observations
              </Button>
              <div aria-live="polite">
                {notice && (
                  <p
                    role={notice.tone === "danger" ? "alert" : undefined}
                    className={cn(
                      "flex items-start gap-2 rounded-xl px-3 py-2.5 text-sm font-medium",
                      notice.tone === "success" ? "bg-success-soft text-success" : "bg-danger-soft text-danger",
                    )}
                  >
                    {notice.tone === "success" ? <CloudUpload className="mt-0.5 size-4 shrink-0" aria-hidden /> : <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />}
                    {notice.text}
                  </p>
                )}
              </div>
            </div>
          ) : (
            <p className="mt-2 text-sm text-ink-muted">{lockedReason}</p>
          )}
        </section>

        {observations.length > 0 && (
          <section aria-labelledby={`${uid}-historique`} className="rounded-3xl border border-line/80 bg-surface p-4 shadow-card sm:p-5">
            <h3 id={`${uid}-historique`} className="font-bold text-ink">
              Dernières observations
            </h3>
            <ul className="mt-3 space-y-3">
              {observations.slice(0, 3).map((o) => {
                const local = overlay?.observations.some((x) => x.id === o.id) ?? false;
                return (
                  <li key={o.id} className="rounded-2xl bg-subtle p-3 text-sm">
                    <p className="text-xs font-semibold text-ink-muted">
                      {formatDate(o.date)} à {formatTime(o.date)} · {SOURCE_LABELS[o.source]}
                      {o.visibleToStudent ? " · visible par l'élève" : ""}
                    </p>
                    {o.tags.length > 0 && <p className="mt-1 font-semibold text-ink">{o.tags.join(" · ")}</p>}
                    {o.text && <p className="mt-1 text-ink">{o.text}</p>}
                    {local && (
                      <p className="mt-1.5 inline-flex items-center gap-1 text-xs font-semibold text-warning">
                        <CloudUpload className="size-3.5" aria-hidden />
                        Sur la tablette, en attente d&apos;envoi
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        )}
      </aside>
    </div>
  );
}
