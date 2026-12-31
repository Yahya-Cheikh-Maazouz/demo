// Completes the data of the demo schools, once per saved state (started by src/instrumentation.ts,
// after the saved state is back). The seeds of each module only run on a new state: what is added
// here also reaches a demo that has already been used.
//
// Rules: only the demo schools, only what is missing (a student who already has a contract, a mock
// exam or a message keeps theirs), nothing deleted or rewritten, and through the functions of the
// app, so balances, invoices, journals and signatures stay consistent. Fictional people and texts.

import { dayKey } from "@/lib/format";
import { addDays, parisDateTime, parisTime, weekdayOf } from "@/lib/paris-time";
import { isDriving } from "@/lib/planning-motifs";
import { REMC_COMPETENCES } from "@/lib/pedagogy";
import type { MockExamCriterionId, RemcCode, SchemaTemplateId, SchoolStatusAction, User } from "@/lib/types";
import { readAllBillingDocuments, readBillingFormOptions, readStudentQuotes, writeBillingOperation, writeCreateBillingDocument } from "./administratif";
import { readStudentCodeSessions, writeRegisterCodeSession } from "./code-sessions";
import {
  readContractDetail,
  readStudentContractSummary,
  writeCancelContract,
  writeChooseContractFormula,
  writeCreateContract,
  writeCreateContractAmendment,
  writeResolveContractHoursGap,
  writeRevertContract,
  writeSaveContractControl,
  writeSaveContractEvaluation,
  writeSaveContractPayment,
  writeSendContractForRemoteSignature,
  writeSignContractInPerson,
  writeSubmitContract,
  writeSubmitContractAmendment,
} from "./contracts";
import { placePast } from "./dashboard-seed";
import { USERS } from "./data";
import { readEvaluationsOverview, writeInviteEvaluation } from "./evaluation";
import { examResultsOf, seedExamResult } from "./exam-results";
import {
  SEED_SIGNATURE,
  SEED_STROKES,
  addMockExam,
  addObservation,
  addSchema,
  officeContext,
  seedLesson,
  writeLessonPreparation,
  writeSecretariatRequest,
} from "./instructor-office";
import { writeLessonReport, writeRequestSignature, writeSignLesson } from "./lesson-file";
import { pushGuardianMessage, writeChildMessage } from "./parent-space";
import { writeDeclarePresence } from "./planning-staff";
import { writeCreateSchool, writeSchoolStatus } from "./platform";
import {
  computeBalance,
  findUserById,
  fullName,
  readQuotas,
  recordPayment,
  settleInstallment,
  tenantState,
  writeLessonStatus,
  writeReviewLessonRequest,
  type StudentRecord,
  type TenantState,
} from "./store";
import { readStudentDirectory } from "./student-directory";
import { writePaperEvaluation } from "./student-dossier";
import { writeCreateStudent } from "./students-admin";
import { livretRecordOf, writeInternalStudentNote, writeSendMessage, writeStaffMessageToStudent } from "./student-space";

const g = globalThis as unknown as { __aeDemoFill?: { version: number } };

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;
const SCHOOLS = [
  { slug: "dupont", gerant: "u-gerant-dupont" },
  { slug: "conduite-plus", gerant: "u-gerant-cp" },
];

type School = { slug: string; now: Date; t: TenantState; gerant: User; office: string };

/** An account of the demo as the author of an action: its name and id only are read. */
const author = (id: string): User | null => {
  const account = findUserById(id);
  return account ? { ...account, permissions: [] } : null;
};

/** `days` ago at that Paris time, never after now. */
const ago = (now: Date, days: number, hour: number, minute = 0) => new Date(Math.min(parisTime(now, -days, hour, minute).getTime(), now.getTime() - 60_000));
const minutes = (date: Date, count: number, now: Date) => new Date(Math.min(date.getTime() + count * 60_000, now.getTime()));
const activeStudents = (t: TenantState) => [...t.students.values()].filter((s) => !s.profile.archived);
const studentsOf = (t: TenantState, instructorId: string) => activeStudents(t).filter((s) => s.profile.referentInstructor.id === instructorId);
const at = <T,>(list: readonly T[], index: number): T => list[index % list.length];

// ---------------------------------------------------------------------------
// Lessons: before the reports, the preparations and the schemas that hang on them

function lessons({ slug, now, t }: School): void {
  // The coming weeks, within the hours each student has already paid (2 h kept).
  for (const [i, s] of activeStudents(t).entries()) {
    const { availableHours, reservedHours } = computeBalance(t, s.profile.id, now);
    const count = Math.min(3, Math.floor((availableHours - reservedHours - 2) / 2));
    for (let j = 0; j < count; j++) {
      const first = 14 + ((i * 3 + j * 5) % 11);
      seedLesson(t, { studentId: s.profile.id, instructorId: s.profile.referentInstructor.id, type: "conduite", hours: 2 }, [first, first + 1, first + 2, first + 3], now);
    }
  }
  if (slug !== "dupont") return;

  // Hugo: one more lesson done, 2 h left with lessons already booked (« Forfait bientôt épuisé »).
  const past = (id: string, studentId: string, days: number[], hours = 2) => {
    const s = t.students.get(studentId);
    if (!s || s.profile.archived || t.lessons.some((l) => l.id === id)) return null;
    return placePast(t, now, { id, studentId, instructorId: s.profile.referentInstructor.id, type: "conduite", hours, days, starts: [10, 14, 16, 8, 18] });
  };
  if (computeBalance(t, "s-hugo", now).availableHours === 4) past("demo-hugo-1", "s-hugo", [-4, -5, -6, -8, -9, -10]);

  // Cancelled in time (not charged), and one absence (charged).
  for (const [studentId, days] of [["s-dupont-4", [-8, -9, -10, -11]], ["s-dupont-2", [-12, -13, -11, -10]]] as const) {
    const lesson = past(`demo-annulee-${studentId}`, studentId, [...days]);
    if (lesson) Object.assign(lesson, { status: "annule", cancellation: { at: new Date(Date.parse(lesson.start) - 72 * HOUR_MS).toISOString(), by: "eleve", late: false } });
  }
  const missed = past("demo-absence-1", "s-dupont-7", [-9, -10, -11, -12], 1);
  if (missed) {
    missed.status = "confirme";
    writeLessonStatus(slug, missed.id, "annule", minutes(new Date(missed.end), 30, now), { noShow: true });
  }
}

// ---------------------------------------------------------------------------
// Instructor's space

const SCHEMAS: ReadonlyArray<{ id: SchemaTemplateId; title: string; caption: string }> = [
  { id: "priorite-droite", title: "Priorité à droite rue Saint-Maur", caption: "Ralentir avant l'intersection et regarder loin à droite avant de s'engager." },
  { id: "rangement-epi", title: "Rangement en épi", caption: "S'écarter à gauche avant de tourner pour entrer droit dans la place." },
  { id: "depassement", title: "Dépasser un cycliste", caption: "Laisser au moins 1 m en ville et 1,50 m hors agglomération, puis se rabattre avant la ligne continue." },
  { id: "stop", title: "Arrêt au stop", caption: "Arrêt complet à la ligne, contrôle à gauche, à droite, puis de nouveau à gauche." },
  { id: "sas-velo", title: "Feu rouge avec sas vélo", caption: "S'arrêter à la première ligne : l'espace devant est réservé aux cyclistes." },
  { id: "sortie-voie-rapide", title: "Sortie de voie rapide", caption: "Se déporter dès le début de la voie, freiner seulement une fois dessus." },
  { id: "tourne-gauche", title: "Tourner à gauche avec voie réservée", caption: "Se placer dans la voie du milieu, céder le passage en face, ne pas couper le virage." },
  { id: "passage-pieton", title: "Passage piéton masqué", caption: "Lever le pied dès le panneau et s'arrêter avant la ligne si une personne veut traverser." },
  { id: "demi-tour", title: "Marche arrière en arrondi", caption: "Allure au pas, regard vers l'arrière, contrôle de l'avant gauche en braquant." },
  { id: "cedez-passage", title: "Cédez le passage", caption: "Ralentir, choisir son intervalle, s'arrêter seulement si c'est nécessaire." },
  { id: "corridor-securite", title: "Véhicule arrêté sur la bande d'arrêt d'urgence", caption: "Ralentir et changer de voie ; si c'est impossible, s'écarter le plus possible." },
  { id: "zone-30", title: "Zone 30 et vélos en sens inverse", caption: "Allure adaptée, regarder à droite aux intersections, laisser sa place au cycliste." },
  { id: "passage-niveau", title: "Passage à niveau", caption: "Ne jamais s'engager si la file est arrêtée de l'autre côté." },
  { id: "giratoire-2-voies", title: "Giratoire à deux voies", caption: "Choisir sa voie avant l'entrée, clignotant à droite avant de sortir." },
  { id: "carrefour-feux", title: "Tourner à gauche au feu", caption: "Avancer au centre sans gêner et laisser passer les véhicules d'en face." },
  { id: "insertion-voie-rapide", title: "Insertion sur voie rapide", caption: "Accélérer sur toute la voie d'insertion et contrôler l'angle mort." },
  { id: "rangement-bataille-creneau", title: "Créneau entre deux voitures", caption: "S'aligner sur la voiture de devant, reculer lentement, contrôler autour de soi." },
];

const OBSERVATIONS: ReadonlyArray<{ tags: string[]; text: string }> = [
  { tags: ["Priorités à droite", "Allure adaptée"], text: "Les priorités à droite sont mieux repérées. L'allure reste un peu élevée à l'approche des petites rues." },
  { tags: ["Contrôles rétros", "Angle mort"], text: "Contrôles réguliers en ligne droite, à renforcer avant chaque changement de voie." },
  { tags: ["Dosage freinage"], text: "Freinage plus progressif que la semaine dernière, arrêts souples aux feux." },
  { tags: ["Créneau", "Placement chaussée"], text: "Créneau réussi en deux manœuvres. Bien regarder autour du véhicule avant de reculer." },
  { tags: ["Distances de sécurité"], text: "Distance de sécurité respectée sur voie rapide, regard porté loin devant." },
  { tags: ["Écoconduite", "Rétrogradage souple"], text: "Passage des rapports fluide et bon usage du frein moteur en descente." },
  { tags: ["Anticipation giratoire"], text: "Le choix de la voie avant le giratoire est acquis. Reste le clignotant à droite avant la sortie." },
];

type Skill = [RemcCode, string, number];
const REPORTS: ReadonlyArray<{ skills: Skill[]; comment: string; next: string }> = [
  { skills: [["C2", "c2-priorites", 70], ["C2", "c2-positionnement", 80]], comment: "Parcours en ville avec plusieurs intersections sans signalisation. Le regard à droite devient automatique, l'allure est encore à adapter plus tôt.", next: "Refaire une boucle de priorités à droite en zone 30." },
  { skills: [["C2", "c2-giratoires", 75], ["C2", "c2-information", 85]], comment: "Giratoires à deux voies : bon choix de la voie à l'entrée. Le clignotant de sortie arrive parfois trop tard.", next: "Enchaîner trois giratoires sans aide." },
  { skills: [["C1", "c1-manoeuvres", 65], ["C2", "c2-positionnement", 75]], comment: "Séance consacrée au créneau et au rangement en bataille. Les repères sont compris, il reste à ralentir en marche arrière.", next: "Créneau à gauche et rangement en épi." },
  { skills: [["C3", "c3-distances", 80], ["C2", "c2-allure", 80]], comment: "Circulation sur voie rapide : insertion franche, distances respectées. Bonne anticipation du trafic.", next: "Sortie de voie rapide et changement de direction." },
  { skills: [["C2", "c2-information", 90], ["C3", "c3-distances", 70]], comment: "Bonne lecture de la signalisation. À l'approche des passages piétons, lever le pied plus tôt.", next: "Parcours autour des écoles aux heures de sortie." },
  { skills: [["C2", "c2-allure", 60], ["C1", "c1-manoeuvres", 70]], comment: "Allure irrégulière en début de séance, bien mieux ensuite. Le demi-tour par marche arrière est propre.", next: "Garder une allure régulière sur un trajet plus long." },
];

const PREPARATIONS: ReadonlyArray<{ objective: string; notes: string }> = [
  { objective: "Priorités à droite et circulation en zone 30", notes: "Boucle dans les petites rues du quartier, puis passage devant une école." },
  { objective: "Tourner à gauche avec et sans voie réservée", notes: "Commencer aux feux, finir sur l'avenue avec la voie du milieu." },
  { objective: "Rangement en épi et créneau à droite", notes: "Parking calme pour les repères, puis rue avec circulation." },
  { objective: "Insertion et sortie de voie rapide", notes: "Deux passages, revoir l'angle mort avant de partir." },
  { objective: "Partager la route avec les cyclistes et les piétons", notes: "Rue à double sens cyclable, sas vélo au feu, passages piétons." },
  { objective: "Conduite en autonomie vers une adresse connue", notes: "Laisser l'élève choisir l'itinéraire, intervenir le moins possible." },
];

const EXAMS: Record<string, Array<{ id: string; days: number; scores: Record<MockExamCriterionId, number>; fatal?: boolean; report: string }>> = {
  dupont: [
    { id: "u-jules", days: 6, scores: { vehicule: 2, route: 5.5, partage: 5, autonomie: 3, courtoisie: 3 }, report: "Bonne tenue du véhicule. Les priorités à droite et l'allure en ville font perdre des points : à reprendre avant de présenter l'examen." },
    { id: "s-nina", days: 8, scores: { vehicule: 3, route: 7, partage: 7.5, autonomie: 5, courtoisie: 3.5 }, report: "Conduite souple et sûre. Observation régulière, bonne prise de décision au giratoire." },
    { id: "s-sarah", days: 5, scores: { vehicule: 2.5, route: 7, partage: 6.5, autonomie: 4, courtoisie: 3 }, report: "Parcours régulier, freinage encore un peu tardif aux feux. Niveau suffisant pour l'examen." },
    { id: "s-tom", days: 4, scores: { vehicule: 2.5, route: 6.5, partage: 6, autonomie: 4, courtoisie: 3 }, report: "Placement corrigé depuis la dernière séance. Attention aux vélos avant de tourner à droite." },
    { id: "s-dupont-6", days: 7, scores: { vehicule: 3, route: 7.5, partage: 7, autonomie: 4.5, courtoisie: 3.5 }, report: "Très bon parcours, manœuvre réussie du premier coup." },
    { id: "s-dupont-8", days: 9, scores: { vehicule: 2, route: 5, partage: 5.5, autonomie: 3, courtoisie: 2.5 }, report: "Hésitations aux intersections et allure trop faible sur voie rapide. Prévoir deux séances avant l'examen." },
    { id: "s-mehdi", days: 3, scores: { vehicule: 2.5, route: 6, partage: 6, autonomie: 3.5, courtoisie: 3 }, fatal: true, report: "Bon niveau d'ensemble, mais un stop non marqué : erreur éliminatoire. À retravailler dès la prochaine leçon." },
  ],
  "conduite-plus": [
    { id: "u-ines", days: 6, scores: { vehicule: 2.5, route: 6, partage: 6, autonomie: 3.5, courtoisie: 3 }, report: "Bonne progression. Garder un regard plus lointain et anticiper les feux." },
    { id: "s-theo", days: 4, scores: { vehicule: 3, route: 7, partage: 7, autonomie: 4.5, courtoisie: 3 }, report: "Parcours maîtrisé, bonne gestion des giratoires. Niveau attendu pour l'examen." },
    { id: "s-yanis", days: 7, scores: { vehicule: 2, route: 5, partage: 5, autonomie: 2.5, courtoisie: 3 }, report: "Contrôles oubliés avant deux changements de voie. À reprendre avant la date d'examen." },
  ],
};

/** A demo left alone for days: the lessons nobody closed. Today's stay to close, and Léa's, whose closing shows the AFFI. */
function closings({ slug, now, t, gerant }: School): void {
  const today = dayKey(now.toISOString());
  for (const l of t.lessons.filter((l) => dayKey(l.start) < today && l.id !== "s-lea-j0")) {
    if (l.status === "confirme") writeDeclarePresence(slug, gerant, l.id, "signee", minutes(new Date(l.end), 15, now));
    // Never confirmed, or never paid: it did not take place, nothing is charged.
    else if (l.status === "a_confirmer") writeReviewLessonRequest(slug, l.id, "refuse", now);
    else if (l.status === "attente_paiement") writeLessonStatus(slug, l.id, "annule", new Date(Date.parse(l.start) - 72 * HOUR_MS));
  }
}

function records({ slug, now, t }: School): void {
  const { state } = officeContext(slug, now);
  let next = 0;
  for (const { id: instructorId } of t.staff.instructors) {
    for (const [i, s] of studentsOf(t, instructorId).entries()) {
      const id = s.profile.id;
      const done = t.lessons
        .filter((l) => l.studentId === id && l.instructor?.id === instructorId && isDriving(l) && l.status === "effectue" && !state.lessonFiles?.get(l.id)?.sealed)
        .sort((a, b) => b.start.localeCompare(a.start));
      const drawn = new Set(state.schemas.filter((x) => x.studentId === id).map((x) => x.templateId));
      for (let j = 0; j < 3; j++) {
        const schema = at(SCHEMAS, next++);
        if (drawn.has(schema.id)) continue;
        const lesson = done[j];
        const createdAt = lesson ? minutes(new Date(lesson.end), 5, now) : ago(now, 1, 17, 10 + j);
        addSchema(t, state, instructorId, s, { studentId: id, lessonId: lesson?.id ?? null, templateId: schema.id, title: schema.title, caption: schema.caption, strokes: SEED_STROKES[schema.id] }, "tablette", createdAt.toISOString());
      }
      if (done.length > 0 && livretRecordOf(t, s, now).observations.length < 2) {
        addObservation(t, instructorId, s, { studentId: id, lessonId: null, ...at(OBSERVATIONS, i), visibleToStudent: true }, "tablette", ago(now, 2 + (i % 5), 18, 20).toISOString(), now);
      }
    }
  }
  for (const exam of EXAMS[slug] ?? []) {
    const s = t.students.get(exam.id);
    if (!s || s.profile.archived || state.mockExams.some((x) => x.studentId === exam.id)) continue;
    addMockExam(t, state, s.profile.referentInstructor.id, s, { studentId: exam.id, lessonId: null, scores: exam.scores, eliminatingError: Boolean(exam.fatal), report: exam.report }, "bureau", ago(now, exam.days, 11, 30).toISOString());
  }
}

const skillLabel = (code: RemcCode, id: string) => REMC_COMPETENCES.find((c) => c.code === code)!.skills.find((s) => s.id === id)!.label;

/** Reports of the lessons done: signed by both, except the last ones, left to write or to sign. */
function reports({ slug, now, t }: School): void {
  const { state } = officeContext(slug, now);
  const recent = new Date(now.getTime() - 7 * DAY_MS).toISOString();
  for (const instructor of t.staff.instructors) {
    const actor = { name: fullName(instructor), instructorId: instructor.id };
    const todo = t.lessons
      .filter((l) => l.instructor?.id === instructor.id && isDriving(l) && l.status === "effectue" && !state.proofs.has(l.id) && !state.lessonFiles?.get(l.id)?.signatures.instructor)
      .filter((l) => !state.conflicts.some((c) => c.lessonId === l.id))
      .sort((a, b) => b.start.localeCompare(a.start));
    const asked = new Set(t.lessons.filter((l) => state.lessonFiles?.get(l.id)?.requested).map((l) => l.studentId));
    const toWrite = Math.min(4, Math.ceil(todo.filter((l) => l.start >= recent).length / 3));
    let kept = 0;
    for (const [i, lesson] of todo.entries()) {
      const { comment, next, ...model } = at(REPORTS, i);
      // A report already written keeps its text and its skills.
      const text = lesson.report?.observations || comment;
      const known = (lesson.report?.competences ?? []).map(({ code }): Skill => [code, REMC_COMPETENCES.find((c) => c.code === code)!.skills[0].id, 75]);
      const skills = known.length > 0 ? known : model.skills;
      // Each student with an account has one report to sign: the latest.
      const signs = !asked.has(lesson.studentId) && findUserById(lesson.studentId)?.role === "eleve";
      const when = lesson.start < recent ? ago(now, 1, 18, 10) : minutes(new Date(lesson.end), 40, now);
      if (!signs && lesson.start < recent) {
        // Older than the instructor's list: the report alone, as before the signatures existed.
        lesson.report ??= { competences: REMC_COMPETENCES.filter((c) => skills.some(([code]) => code === c.code)).map(({ code, label }) => ({ code, label })), observations: comment, author: actor.name, at: lesson.end };
        continue;
      }
      // The last ones stay for the instructor to write.
      if (!signs && kept < toWrite) {
        kept++;
        continue;
      }
      const written = writeLessonReport(slug, lesson.id, { skills: skills.map(([code, id, percent]) => ({ code, label: skillLabel(code, id), percent })), comment: text, nextGoal: next }, actor, when);
      if (!written.ok) continue;
      writeSignLesson(slug, lesson.id, { role: "instructor", id: instructor.id, name: actor.name }, SEED_SIGNATURE, when);
      if (signs) {
        asked.add(lesson.studentId);
        writeRequestSignature(slug, lesson.id, actor, when);
      } else {
        writeSignLesson(slug, lesson.id, { role: "student", id: lesson.studentId, name: fullName(t.students.get(lesson.studentId)!.profile) }, SEED_SIGNATURE, minutes(when, 90, now));
      }
    }
  }
}

/** Ten days of lessons prepared, one in four left to prepare; then a slot and an absence waiting for the office. */
function office({ slug, now, t }: School): void {
  const { state } = officeContext(slug, now);
  const until = new Date(now.getTime() + 10 * DAY_MS).toISOString();
  const today = dayKey(now.toISOString());
  const openDay = (offset: number) => addDays(today, weekdayOf(addDays(today, offset)) === 0 ? offset + 1 : offset);
  for (const [n, instructor] of t.staff.instructors.entries()) {
    t.lessons
      .filter((l) => l.instructor?.id === instructor.id && isDriving(l) && (l.status === "confirme" || l.status === "attente_paiement") && l.start > now.toISOString() && l.start < until && !l.objective && !state.preparations.has(l.id))
      .sort((a, b) => a.start.localeCompare(b.start))
      .forEach((lesson, i) => {
        if (i % 4 !== 3) writeLessonPreparation(slug, instructor.id, lesson.id, { ...at(PREPARATIONS, i), sendToTablet: true }, now);
      });
    if (state.requests.some((r) => r.instructorId === instructor.id && r.status === "en_attente")) continue;
    const student = studentsOf(t, instructor.id).find((s) => computeBalance(t, s.profile.id, now).afterReservationsHours >= 2);
    if (student) {
      writeSecretariatRequest(slug, instructor.id, { kind: "creneau_eleve", studentId: student.profile.id, date: openDay(9 + n), startTime: "17:00", endTime: "19:00", object: `Créneau supplémentaire : ${fullName(student.profile)}`, details: "Séance de manœuvres demandée par l'élève avant son examen blanc." }, now);
    }
    writeSecretariatRequest(slug, instructor.id, { kind: "indisponibilite", studentId: null, date: openDay(16 + n), startTime: "14:00", endTime: "18:00", object: "Formation continue", details: "Demi-journée de formation, déjà convenue avec la direction." }, now);
  }
}

// ---------------------------------------------------------------------------
// Notes and messages

const NOTES = [
  "Préfère les leçons en fin de journée, après 17 h.",
  "Point de rendez-vous habituel devant l'agence. Prévenir par message en cas de retard.",
  "A demandé un point sur l'échéancier : expliqué au téléphone, tout est clair.",
  "Lunettes obligatoires pour conduire : le vérifier au début de chaque leçon.",
  "Souhaite passer l'examen au printemps. Prévoir un examen blanc avant de réserver une place.",
  "Disponible pendant les vacances scolaires, y compris le matin.",
  "Stress avant les manœuvres : commencer chaque séance par un parcours connu.",
  "Rappeler la semaine prochaine pour les pièces du dossier.",
];

function notes({ slug, now, t, office }: School): void {
  for (const [i, s] of activeStudents(t).entries()) {
    if (s.internalNotes?.length) continue;
    if (i % 3 === 0) writeInternalStudentNote(slug, s.profile.id, fullName(s.profile.referentInstructor), { body: at(NOTES, i + 3) }, ago(now, 12 + (i % 6), 18, 15));
    writeInternalStudentNote(slug, s.profile.id, office, { body: at(NOTES, i) }, ago(now, 2 + (i % 7), 10, 5 + i));
  }
}

type Exchange = { days: number; hour: number; from: "eleve" | "ecole"; to?: "moniteur" | "ecole"; subject: string; body: string };
const EXCHANGES: Record<string, Exchange[]> = {
  "u-jules": [
    { days: 6, hour: 18, from: "eleve", to: "moniteur", subject: "Leçon de samedi", body: "Bonjour, est-ce possible de travailler les créneaux samedi ? Merci !" },
    { days: 5, hour: 9, from: "ecole", subject: "Re : Leçon de samedi", body: "Bonjour, oui, c'est noté : la première heure sera consacrée aux manœuvres." },
    { days: 2, hour: 12, from: "eleve", to: "ecole", subject: "Attestation d'inscription", body: "Bonjour, pouvez-vous me préparer une attestation d'inscription pour mon employeur ?" },
    { days: 1, hour: 10, from: "ecole", subject: "Re : Attestation d'inscription", body: "Bonjour, elle est prête : vous pouvez la retirer à l'agence aux heures d'ouverture." },
  ],
  "s-lea": [
    { days: 4, hour: 17, from: "eleve", to: "moniteur", subject: "Conduite accompagnée", body: "Bonjour, combien de kilomètres faut-il faire avec ma mère avant le premier rendez-vous ?" },
    { days: 3, hour: 9, from: "ecole", subject: "Re : Conduite accompagnée", body: "Bonjour, le premier rendez-vous pédagogique se fait après environ 1 000 km. Pensez à remplir votre carnet." },
  ],
  "s-nina": [
    { days: 5, hour: 19, from: "eleve", to: "ecole", subject: "Changement d'horaire", body: "Bonjour, je termine plus tard le jeudi. Peut-on décaler mes leçons à 18 h ?" },
    { days: 4, hour: 10, from: "ecole", subject: "Re : Changement d'horaire", body: "Bonjour, oui, à partir de la semaine prochaine. Vos prochaines leçons sont dans votre planning." },
  ],
  "s-thea": [
    { days: 1, hour: 18, from: "eleve", to: "ecole", subject: "Cours de code", body: "Bonjour, dois-je m'inscrire aux cours de code ou est-ce que je peux venir directement ?" },
    { days: 0, hour: 9, from: "ecole", subject: "Re : Cours de code", body: "Bonjour, réservez votre place dans « Mon planning » : la salle compte 15 places." },
  ],
  "u-ines": [
    { days: 5, hour: 18, from: "eleve", to: "moniteur", subject: "Prochaine leçon", body: "Bonjour, est-ce que l'on peut refaire le giratoire de la dernière fois ?" },
    { days: 4, hour: 9, from: "ecole", subject: "Re : Prochaine leçon", body: "Bonjour, oui, votre moniteur l'a prévu au programme de votre prochaine leçon." },
  ],
};

const FAMILY: Array<{ parentId: string; childId: string; exchange: Array<{ days: number; hour: number; from: "parent" | "ecole"; subject?: string; body: string }> }> = [
  {
    parentId: "u-parent-fontaine",
    childId: "s-lea",
    exchange: [
      { days: 6, hour: 10, from: "ecole", subject: "Rendez-vous préalable", body: "Bonjour, Léa approche de la fin de sa formation initiale. Nous vous proposerons bientôt une date pour le rendez-vous préalable, avec l'accompagnateur." },
      { days: 5, hour: 20, from: "parent", body: "Bonjour, merci. Le samedi matin nous convient le mieux." },
      { days: 4, hour: 9, from: "ecole", subject: "Rendez-vous préalable", body: "C'est noté. Le contrat de Léa vous attend aussi dans vos documents pour signature." },
    ],
  },
  {
    parentId: "u-parent-marchand",
    childId: "s-thea",
    exchange: [
      { days: 1, hour: 19, from: "ecole", subject: "Bienvenue", body: "Bonjour, l'inscription de Théa est enregistrée. Il manque encore votre pièce d'identité et un justificatif de domicile." },
      { days: 0, hour: 8, from: "parent", body: "Bonjour, je dépose les deux documents cette semaine. Quand commencent les leçons ?" },
      { days: 0, hour: 10, from: "ecole", subject: "Bienvenue", body: "Les premières leçons sont dans le planning de Théa. Un avenant de 10 heures vous attend également dans vos documents." },
    ],
  },
];

function messages({ slug, now, t }: School): void {
  for (const [id, exchange] of Object.entries(EXCHANGES)) {
    const s = t.students.get(id);
    if (!s || s.messages?.some((m) => m.direction === "envoye")) continue;
    for (const m of exchange) {
      const when = ago(now, m.days, m.hour, 20);
      if (m.from === "eleve") writeSendMessage(id, { to: m.to!, subject: m.subject, body: m.body }, when);
      else writeStaffMessageToStudent(slug, id, { subject: m.subject, body: m.body }, when);
    }
  }
  for (const { parentId, childId, exchange } of FAMILY) {
    const s = t.students.get(childId);
    if (!s || s.guardianMessages?.length) continue;
    for (const m of exchange) {
      const when = ago(now, m.days, m.hour, 35);
      if (m.from === "parent") writeChildMessage(parentId, childId, m.body, when);
      else pushGuardianMessage(t, s, { subject: m.subject!, body: m.body, direction: "recu" }, when);
    }
  }
}

// ---------------------------------------------------------------------------
// Contracts

type ContractPlan = { id: string; days: number; hour: number; goal: "brouillon" | "a_signer" | "signe" | "annule"; signed?: Array<"etablissement" | "eleve">; remote?: boolean };
const CONTRACTS: Record<string, ContractPlan[]> = {
  dupont: [
    { id: "s-dupont-7", days: 9, hour: 10, goal: "annule" },
    { id: "s-dupont-4", days: 3, hour: 11, goal: "a_signer" },
    { id: "s-lea", days: 2, hour: 14, goal: "a_signer", signed: ["etablissement", "eleve"], remote: true },
    { id: "u-jules", days: 1, hour: 11, goal: "a_signer", signed: ["etablissement"], remote: true },
    { id: "s-thea", days: 1, hour: 17, goal: "signe" },
  ],
  // Its insurance number is missing on purpose (school-identity.ts): these contracts stay drafts to complete.
  "conduite-plus": [
    { id: "s-cp-1", days: 8, hour: 10, goal: "annule" },
    { id: "s-theo", days: 3, hour: 11, goal: "a_signer" },
    { id: "s-manon", days: 2, hour: 15, goal: "brouillon" },
    { id: "u-ines", days: 1, hour: 14, goal: "a_signer" },
  ],
};

/** The steps of the office, in their order. Null: a step was refused, the draft stays to complete. */
function contract({ slug, now, gerant }: School, s: StudentRecord, plan: ContractPlan): string | null {
  if (!s.package) return null;
  const wanted = s.package.hours;
  const start = ago(now, plan.days, plan.hour);
  const { profile } = s;
  profile.birthPlace ??= slug === "dupont" ? "Paris 12e (75)" : "Lyon 3e (69)";
  if (profile.legalGuardian) profile.legalGuardian.quality ??= "mere";
  const created = writeCreateContract(slug, gerant, profile.id, start);
  if (!created.ok) return null;
  const { id } = created.data.contract;
  const read = () => readContractDetail(slug, ["contrats.gerer", "contrats.signer"], false, id, start)!;
  const step = (count: number) => minutes(start, count, now);

  const choices = read().formulaChoices.filter((f) => f.compatible && f.formula.drivingHours > 0).map((f) => f.formula);
  const formula = choices.sort((a, b) => Math.abs(a.drivingHours - wanted) - Math.abs(b.drivingHours - wanted))[0];
  if (!formula || !writeChooseContractFormula(slug, gerant, id, formula.id, step(4)).ok) return null;
  if (plan.goal === "brouillon") return id;
  const evaluation = read().evaluationManualAllowed
    ? { mode: "bureau" as const, date: s.paperEvaluation?.date ?? dayKey(start.toISOString()), hours: formula.drivingHours, practicalPoints: null }
    : { mode: "auto" as const };
  if (!writeSaveContractEvaluation(slug, gerant, id, { evaluation, startDate: dayKey(now.toISOString()), durationMonths: 12 }, step(8)).ok) return null;
  if (read().contract.hoursGap) writeResolveContractHoursGap(slug, gerant, id, "garder", step(10));
  if (!writeSaveContractPayment(slug, gerant, id, { split: 3, method: "carte", followUp: "lien_relances" }, step(12)).ok) return null;
  if (!writeSaveContractControl(slug, gerant, id, { conclusionMode: "locaux", specialConditions: "" }, step(15)).ok) return null;
  if (plan.goal === "annule") {
    writeCancelContract(slug, gerant, id, "L'élève change de formule : un nouveau contrat sera préparé.", step(60));
    return id;
  }
  if (!writeSubmitContract(slug, gerant, id, { reread: true, version: read().version, channel: plan.remote ? "distance" : "face_a_face" }, step(20)).ok) return null;
  const signers = plan.goal === "signe" ? read().contract.signers.map((x) => x.role) : (plan.signed ?? []);
  for (const [i, role] of signers.entries()) {
    writeSignContractInPerson(slug, gerant, true, id, null, { role, signature: SEED_SIGNATURE, acknowledged: true }, step(25 + i * 4));
  }
  return id;
}

function contracts(school: School): void {
  const { slug, now, t, gerant } = school;
  for (const plan of CONTRACTS[slug] ?? []) {
    const s = t.students.get(plan.id);
    if (!s || s.profile.archived || readStudentContractSummary(t, plan.id, now).state !== "a_creer") continue;
    const id = contract(school, s, plan);
    // Théa: contract signed by all, first instalment paid, lessons and code booked, an amendment for her father to sign.
    if (!id || plan.id !== "s-thea" || readStudentContractSummary(t, plan.id, now).state !== "signe_verrouille") continue;
    if (s.payments.length === 0) {
      recordPayment(t, plan.id, now, "Frais de dossier", t.settings.pricing.registrationFee, 0, "carte");
      const first = s.installments.find((i) => i.status !== "payee");
      if (first) settleInstallment(t, s, first, now, "carte");
      for (const days of [[2, 3, 4, 5], [6, 7, 8, 9, 10], [11, 12, 13, 14, 15]]) {
        if (computeBalance(t, plan.id, now).afterReservationsHours >= 2) seedLesson(t, { studentId: plan.id, instructorId: s.profile.referentInstructor.id, type: "conduite", hours: 2 }, days, now);
      }
    }
    for (const session of readStudentCodeSessions(slug, plan.id, now).upcoming.filter((x) => !x.registered).slice(0, 3)) writeRegisterCodeSession(plan.id, session.id, now);
    const amendment = writeCreateContractAmendment(slug, gerant, id, {
      kind: "ajout_heures",
      reason: "Ajout de 10 h de conduite pour atteindre le volume conseillé par l'évaluation de départ",
      hours: 10,
      payment: { split: 2, method: "carte", followUp: "lien_relances" },
    }, now);
    if (!amendment.ok) continue;
    const { amendmentId } = amendment.data;
    if (!writeSubmitContractAmendment(slug, gerant, id, amendmentId, now).ok) continue;
    for (const role of ["etablissement", "eleve"] as const) writeSignContractInPerson(slug, gerant, true, id, amendmentId, { role, signature: SEED_SIGNATURE, acknowledged: true }, now);
    writeSendContractForRemoteSignature(slug, gerant, id, amendmentId, ["representant_legal"], now);
  }
}

// ---------------------------------------------------------------------------
// Quote, evaluations, exam results

/** Quotes seeded before a quote needed an evaluation: the paper report goes to the file, dated before the first one. */
function paperEvaluations({ slug, now, t, office }: School): void {
  const evaluated = new Set(readBillingFormOptions(slug, now).clients.filter((c) => c.file?.evaluation).map((c) => c.id));
  const quotes = readAllBillingDocuments(slug, now).filter((d) => d.kind === "devis").sort((a, b) => a.issuedAt.localeCompare(b.issuedAt));
  for (const [id, s] of t.students) {
    const first = quotes.find((q) => q.client.kind === "eleve" && q.client.refId === id);
    if (!first || s.profile.archived || evaluated.has(id)) continue;
    const before = addDays(dayKey(first.issuedAt), -1);
    // The date and hours the contract already names, unless the quote came before.
    const { contractId } = readStudentContractSummary(t, id, now);
    const named = contractId ? readContractDetail(slug, [], false, contractId, now)?.contract.evaluation : null;
    const enrolled = dayKey(s.profile.enrolledAt);
    const day = enrolled < before ? enrolled : before;
    const date = named && named.date <= before ? named.date : weekdayOf(day) === 0 ? addDays(day, -1) : day;
    const hours = named?.hours ?? s.package?.hours ?? 20;
    const saved = writePaperEvaluation(slug, office, id, { date, hours: String(hours), evaluator: fullName(s.profile.referentInstructor), role: "moniteur", support: "voiture", confirmed: true }, parisDateTime(date, 18));
    if (!saved.ok) throw new Error(`${id} : ${saved.error}`);
  }
}

/** Contracts of the demo made before those reports: same date as the file, then signed again as they were. */
function contractDates({ slug, now, t, gerant }: School): void {
  for (const { id: studentId } of CONTRACTS[slug] ?? []) {
    const paper = t.students.get(studentId)?.paperEvaluation;
    const { contractId: id } = readStudentContractSummary(t, studentId, now);
    if (!paper || !id) continue;
    const read = () => readContractDetail(slug, ["contrats.gerer", "contrats.signer"], false, id, now)!;
    const { status, evaluation, training: { startDate, durationMonths }, payment: { split, method, followUp, customDates }, signers } = read().contract;
    if (evaluation?.source !== "bureau" || evaluation.date === paper.date || !startDate || (status !== "brouillon" && status !== "a_signer")) continue;
    if (status === "a_signer") writeRevertContract(slug, gerant, id, now);
    const steps = [writeSaveContractEvaluation(slug, gerant, id, { evaluation: { mode: "bureau", date: paper.date, hours: evaluation.hours, practicalPoints: evaluation.practicalScore?.points ?? null }, startDate, durationMonths }, now)];
    if (status === "a_signer") {
      // The first instalment falls on the day of the signature.
      if (split && method && followUp && !customDates) steps.push(writeSaveContractPayment(slug, gerant, id, { split, method, followUp }, now));
      steps.push(writeSubmitContract(slug, gerant, id, { reread: true, version: read().version, channel: signers.some((x) => x.remoteRequest) ? "distance" : "face_a_face" }, now));
      for (const { role, signature } of signers) if (signature) steps.push(writeSignContractInPerson(slug, gerant, true, id, null, { role, signature: signature.drawing, acknowledged: true }, now));
    }
    for (const step of steps) if (!step.ok) throw new Error(`${studentId} : ${step.error}`);
  }
}

/** A quote sent to Nina's space, waiting for her signature. */
function quote({ slug, now, gerant }: School): void {
  const nina = readBillingFormOptions(slug, now).clients.find((c) => c.id === "s-nina");
  if (!nina) return;
  const title = "Heures de conduite supplémentaires";
  const quotes = readStudentQuotes(slug, "s-nina", now);
  let number = quotes.find((q) => q.title === title && !q.sentAt)?.number;
  if (quotes.length === 0) {
    const created = writeCreateBillingDocument(slug, gerant, {
      kind: "devis",
      client: { kind: "eleve", refId: "s-nina", name: nina.name, address: nina.address ?? "", email: nina.email ?? null, phone: nina.phone ?? null },
      issuedOn: dayKey(now.toISOString()),
      title,
      lines: [{ label: "Leçon de conduite, boîte manuelle (1 h)", quantity: 5, unitPriceHt: 5000, vatRate: 2000 }],
      validityDays: 30,
      note: null,
      draft: false,
    }, now);
    if (created.ok) number = created.data.document.number;
  }
  if (number) writeBillingOperation(slug, gerant, number, { op: "envoyer" }, now);
}

/** A student still at the code: enrolled last week, no driving yet. Only when a place is left after them. */
function newcomer({ slug, now, t, gerant }: School): void {
  const email = "adele.renaud@exemple.fr";
  const quota = readQuotas(slug, now).find((q) => q.key === "students");
  if (slug !== "dupont" || !quota || quota.limit - quota.used < 2 || [...t.students.values()].some((s) => s.profile.email === email)) return;
  const enrolled = ago(now, 6, 11);
  const created = writeCreateStudent(slug, gerant, {
    firstName: "Adèle", lastName: "Renaud", birthDate: "2006-09-18", birthPlace: "Paris 10e (75)", gender: "Femme",
    neph: null, nephStatus: "demande_en_cours", email, phone: "06 39 98 41 26", phoneSecondary: null,
    address: { line1: "31 rue du Faubourg du Temple", postalCode: "75010", city: "Paris" },
    office: t.settings.offices[0], training: "B", gearbox: "manuelle", studentType: "Particulier", financer: "Personnel", accelerated: false,
    legalGuardian: null, referentInstructorId: t.staff.instructors[0].id, restrictedToReferent: false,
    availabilities: [{ day: "Mercredi", from: "14:00", to: "18:00" }, { day: "Samedi", from: "09:00", to: "12:00" }],
    contactChannels: ["sms", "email"], contactConsent: true, enrolledOn: dayKey(enrolled.toISOString()), initialState: "actif",
  }, enrolled);
  // Shown in the server log by fillDemo.
  if (!created.ok) throw new Error(`${created.error} ${JSON.stringify(created.fieldErrors ?? {})}`);
  const { studentId } = created.data;
  writeInternalStudentNote(slug, studentId, fullName(gerant), { body: "Commence par le code en salle. Première leçon de conduite à prévoir quand elle dépasse 35 bonnes réponses." }, ago(now, 5, 10));
  for (const days of [[2, 3, 4], [6, 7, 8], [9, 10, 11]]) seedLesson(t, { studentId, instructorId: t.staff.instructors[0].id, type: "code", hours: 1 }, days, now);
}

function evaluations({ slug, now, t, gerant }: School): void {
  if (slug !== "conduite-plus") return;
  const by = fullName(gerant);
  for (const id of ["s-theo", "s-cp-2", "s-manon"]) if (t.students.has(id)) writeInviteEvaluation(slug, id, by, ago(now, 3, 10));
  if (t.students.has("s-manon")) writeInviteEvaluation(slug, "s-manon", by, ago(now, 1, 9));
  // A first attempt failed for the two students who already have a new exam date.
  for (const [id, days] of [["s-theo", 24], ["s-cp-2", 31]] as const) {
    if (!t.students.has(id) || examResultsOf(t).some((r) => r.studentId === id)) continue;
    const date = ago(now, days, 10);
    seedExamResult(t, { studentId: id, lessonId: null, date: date.toISOString(), result: "ajourne", recordedAt: minutes(date, 360, now).toISOString(), recordedBy: by });
  }
}

// ---------------------------------------------------------------------------
// Back-office of the platform: one school in each state of the subscription

const PLATFORM_SCHOOLS: Array<{ slug: string; name: string; siret: string; days: number; trialDays: 0 | 14; planId: string; actions: Array<[SchoolStatusAction, number]> }> = [
  { slug: "tilleuls-demo", name: "Auto-école des Tilleuls (démo)", siret: "90000100900019", days: 4, trialDays: 14, planId: "essentiel", actions: [] },
  { slug: "horizon-demo", name: "Auto-école Horizon (démo)", siret: "90000200700012", days: 33, trialDays: 0, planId: "essentiel", actions: [["echec_paiement", 3]] },
  { slug: "belvedere-demo", name: "Auto-école du Belvédère (démo)", siret: "90000300500015", days: 50, trialDays: 0, planId: "essentiel", actions: [["echec_paiement", 20], ["fin_delai_grace", 6]] },
  { slug: "platanes-demo", name: "Auto-école des Platanes (démo)", siret: "90000400300019", days: 26, trialDays: 0, planId: "essentiel", actions: [["suspendre", 12]] },
];

function platform(now: Date): void {
  const support = author(USERS.find((u) => u.role === "super_admin")?.id ?? "");
  if (!support) return;
  for (const { slug, name, siret, days, trialDays, planId, actions } of PLATFORM_SCHOOLS) {
    const created = writeCreateSchool(support, { slug, name, siret, trialDays, planId, gerantEmail: `gerant@${slug}.exemple.fr` }, ago(now, days, 10));
    if (!created.ok) continue;
    for (const [action, before] of actions) writeSchoolStatus(support, slug, action, ago(now, before, 9));
  }
}

// ---------------------------------------------------------------------------

/** The order matters: Théa's lessons come with her contract, the schemas before the signatures that freeze them. */
const STEPS: Array<{ since: number; step: (school: School) => void }> = [
  { since: 4, step: paperEvaluations },
  { since: 1, step: contracts },
  { since: 4, step: contractDates },
  { since: 1, step: lessons },
  { since: 1, step: records },
  { since: 4, step: closings },
  { since: 4, step: reports },
  { since: 1, step: office },
  { since: 1, step: notes },
  { since: 1, step: messages },
  { since: 1, step: evaluations },
  { since: 2, step: quote },
  { since: 2, step: newcomer },
];
/** `since`: a state already filled only plays the steps added after it. Raise it with a new step. */
const VERSION = 4;

export function fillDemo(now: Date): void {
  const fill = (g.__aeDemoFill ??= { version: 0 });
  if (fill.version >= VERSION) return;
  const from = fill.version;
  // Marked first: a step that fails is not played again over what it has already added.
  fill.version = VERSION;
  const run = (name: string, step: () => void) => {
    try {
      step();
    } catch (error) {
      console.error(`Données de démo : étape « ${name} » non terminée`, error);
    }
  };
  for (const { slug, gerant: gerantId } of SCHOOLS) {
    const gerant = author(gerantId);
    if (!gerant) continue;
    // Every module's own seed first, on today's date.
    const t = tenantState(slug, now);
    officeContext(slug, now);
    readEvaluationsOverview(slug, now);
    readStudentDirectory(slug, now, true);
    const assistante = [...t.team.values()].find((m) => m.role === "assistante" && m.status === "actif");
    const school: School = { slug, now, t, gerant, office: assistante ? fullName(assistante) : fullName(gerant) };
    for (const { since, step } of STEPS) if (since > from) run(`${slug} · ${step.name}`, () => step(school));
    // The journals are read newest first: the past entries take their place.
    t.audit.sort((a, b) => b.at.localeCompare(a.at));
  }
  if (from < 1) run("plateforme", () => platform(now));
}
