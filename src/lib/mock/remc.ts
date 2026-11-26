// REMC sub-competency grid of a student (client feedback of 23 Nov 2026, M11): C1 to C4, each with
// 3 to 5 sub-competencies rated 0 to 3 (src/lib/pedagogy.ts). The grid is the source of truth: the
// livret's C1–C4 % and statuses (student « Suivi pédagogique », parent, staff, AFFI prerequisites)
// are derived from it by student-space.ts.
//
// The levels live in the student's livret record (StudentRecord.livret.skills), next to the former
// C1–C4 % (kept in sync for the old readers) and the comments. This file only imports types from
// store.ts and holds no state: student-space.ts (the livret's owner) calls it, so there is no import
// cycle. Pages go through src/lib/api, never this file.

import {
  REMC_COMPETENCES,
  competenceStatusOf,
  isRemcLevel,
  remcPercent,
  remcSkillsFor,
} from "@/lib/pedagogy";
import type { RemcCode, RemcGrid, RemcLevel, RemcSummary, TrainingGearbox } from "@/lib/types";

/** One sub-competency as stored. */
export type RemcSkillRecord = { level: RemcLevel; updatedAt: string | null; updatedBy: string | null };

/** The stored grid: sub-competency id → level. Sub-competencies never rated are absent (level 0). */
export type RemcSkillsRecord = Record<string, RemcSkillRecord>;

const CODES: RemcCode[] = ["C1", "C2", "C3", "C4"];

/**
 * Hand-written grids of the demo students (dupont), so the tablet shows a realistic spread. The
 * others are seeded from their livret % (levelsForPercent). Léa: C1–C3 acquired, C4 at 67 % (one
 * sub-competency more and the AFFI can be signed during the demo); Nina: everything acquired (AFFI
 * done); Jules: a B student half-way.
 */
const REMC_SEEDS: Record<string, Record<string, RemcLevel>> = {
  "s-lea": {
    "c1-installation": 3,
    "c1-demarrage": 3,
    "c1-vitesses": 3,
    "c1-manoeuvres": 2,
    "c2-information": 3,
    "c2-positionnement": 3,
    "c2-priorites": 2,
    "c2-giratoires": 2,
    "c2-allure": 3,
    "c3-distances": 3,
    "c3-voie-rapide": 2,
    "c3-vulnerables": 3,
    "c3-meteo": 1,
    "c4-itineraire": 2,
    "c4-risques": 2,
    "c4-ecoconduite": 2,
  },
  "s-nina": {
    "c1-installation": 3,
    "c1-demarrage": 3,
    "c1-vitesses": 3,
    "c1-manoeuvres": 3,
    "c2-information": 3,
    "c2-positionnement": 3,
    "c2-priorites": 3,
    "c2-giratoires": 3,
    "c2-allure": 2,
    "c3-distances": 3,
    "c3-voie-rapide": 3,
    "c3-vulnerables": 3,
    "c3-meteo": 2,
    "c4-itineraire": 3,
    "c4-risques": 2,
    "c4-ecoconduite": 3,
  },
  "u-jules": {
    "c1-installation": 3,
    "c1-demarrage": 3,
    "c1-vitesses": 2,
    "c1-manoeuvres": 2,
    "c2-information": 3,
    "c2-positionnement": 2,
    "c2-priorites": 2,
    "c2-giratoires": 2,
    "c2-allure": 1,
    "c3-distances": 2,
    "c3-voie-rapide": 1,
    "c3-vulnerables": 2,
    "c3-meteo": 1,
    "c4-itineraire": 1,
    "c4-risques": 1,
    "c4-ecoconduite": 1,
  },
};

/**
 * Levels of `count` sub-competencies whose % is as close as possible to `percent`: the points are
 * spread evenly, the first (basic) sub-competencies getting the extra point.
 */
export function levelsForPercent(percent: number, count: number): RemcLevel[] {
  const clamped = Math.min(100, Math.max(0, percent));
  const total = Math.round((clamped / 100) * count * 3);
  const base = Math.floor(total / count);
  const extra = total % count;
  return Array.from({ length: count }, (_, i) => Math.min(3, base + (i < extra ? 1 : 0)) as RemcLevel);
}

/** Level of a sub-competency (0 when never rated). */
function levelOf(skills: RemcSkillsRecord, id: string): RemcLevel {
  const level = Object.hasOwn(skills, id) ? skills[id].level : 0;
  return isRemcLevel(level) ? level : 0;
}

/**
 * First grid of a student: the hand-written demo grid when there is one, else levels spread from
 * the livret's C1–C4 %. `last` (the latest comment) dates the seeded levels.
 */
export function seedRemcSkills(
  studentId: string,
  gearbox: TrainingGearbox,
  progress: readonly number[],
  last: { author: string; at: string } | undefined,
): RemcSkillsRecord {
  const skills: RemcSkillsRecord = {};
  const seeded = Object.hasOwn(REMC_SEEDS, studentId) ? REMC_SEEDS[studentId] : null;
  CODES.forEach((code, index) => {
    const defs = remcSkillsFor(code, gearbox);
    const spread = levelsForPercent(progress[index] ?? 0, defs.length);
    defs.forEach((def, i) => {
      const level = seeded && Object.hasOwn(seeded, def.id) ? seeded[def.id] : spread[i];
      skills[def.id] = level > 0 && last ? { level, updatedAt: last.at, updatedBy: last.author } : { level, updatedAt: null, updatedBy: null };
    });
  });
  return skills;
}

/** C1–C4 % derived from the grid, in order (the livret's `progress`). */
export function derivedProgress(skills: RemcSkillsRecord, gearbox: TrainingGearbox): [number, number, number, number] {
  const [c1, c2, c3, c4] = CODES.map((code) => remcPercent(remcSkillsFor(code, gearbox).map((s) => levelOf(skills, s.id))));
  return [c1, c2, c3, c4];
}

/** Global % (« Progression globale REMC (cumulée) »): every sub-competency counts the same. */
export function derivedGlobalPercent(skills: RemcSkillsRecord, gearbox: TrainingGearbox): number {
  return remcPercent(CODES.flatMap((code) => remcSkillsFor(code, gearbox).map((s) => levelOf(skills, s.id))));
}

/** The full grid, as the API returns it. */
export function remcGridView(skills: RemcSkillsRecord, gearbox: TrainingGearbox): RemcGrid {
  let updatedAt: string | null = null;
  let updatedBy: string | null = null;
  const competences = REMC_COMPETENCES.map((c) => {
    const defs = remcSkillsFor(c.code, gearbox);
    const list = defs.map((def) => {
      const stored = Object.hasOwn(skills, def.id) ? skills[def.id] : null;
      if (stored?.updatedAt && (!updatedAt || stored.updatedAt > updatedAt)) {
        updatedAt = stored.updatedAt;
        updatedBy = stored.updatedBy;
      }
      return { id: def.id, label: def.label, level: levelOf(skills, def.id), updatedAt: stored?.updatedAt ?? null, updatedBy: stored?.updatedBy ?? null };
    });
    const percent = remcPercent(list.map((s) => s.level));
    return { code: c.code, label: c.label, title: c.title, percent, status: competenceStatusOf(percent), skills: list };
  });
  return { percent: derivedGlobalPercent(skills, gearbox), competences, updatedAt, updatedBy };
}

/** The grid without its sub-competencies (cards). */
export function remcSummaryOf(grid: RemcGrid): RemcSummary {
  return {
    percent: grid.percent,
    competences: grid.competences.map(({ code, label, title, percent, status }) => ({ code, label, title, percent, status })),
  };
}

/** Label of a sub-competency of the grid (any gearbox), or its id. */
export function remcSkillLabel(skillId: string): string {
  for (const c of REMC_COMPETENCES) {
    const skill = c.skills.find((s) => s.id === skillId);
    if (skill) return `${c.code} · ${skill.label}`;
  }
  return skillId;
}

/** The competence of a sub-competency, or null for an unknown id. */
export function remcCodeOf(skillId: string): RemcCode | null {
  return REMC_COMPETENCES.find((c) => c.skills.some((s) => s.id === skillId))?.code ?? null;
}

/** The sub-competency ids of a student's grid (their gearbox). */
export function remcSkillIds(gearbox: TrainingGearbox): Set<string> {
  return new Set(CODES.flatMap((code) => remcSkillsFor(code, gearbox).map((s) => s.id)));
}

/**
 * The former % editor of the PWA (C1–C4 in %): for each competence whose % changed, its
 * sub-competencies are set to the spread of the new % (levelsForPercent).
 */
export function applyPercentEdit(
  skills: RemcSkillsRecord,
  gearbox: TrainingGearbox,
  progress: readonly number[],
  author: string,
  at: string,
): void {
  const current = derivedProgress(skills, gearbox);
  CODES.forEach((code, index) => {
    if (progress[index] === current[index]) return;
    const defs = remcSkillsFor(code, gearbox);
    const levels = levelsForPercent(progress[index], defs.length);
    defs.forEach((def, i) => {
      skills[def.id] = { level: levels[i], updatedAt: at, updatedBy: author };
    });
  });
}

/** Level of a sub-competency, for the conflict checks of REMC_SKILL_UPDATE. */
export function remcLevelOf(skills: RemcSkillsRecord, skillId: string): RemcLevel {
  return levelOf(skills, skillId);
}
