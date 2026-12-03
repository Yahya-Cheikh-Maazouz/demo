"use client";

// « Fiche de séance » of the Terrain view (client feedback of 23 Nov 2026, M11): the student card,
// the session goal and 4 tabs: 1. Séance & livret REMC, 2. Schémas, 3. Évaluation & examen blanc,
// 4. Clôturer & signer.
//
// Offline-first: the lesson and its student come from the tablet's local copy (IndexedDB, with the
// actions not sent yet applied) whenever it holds them; the server's data (`server`) is used until
// then, and for a lesson outside the copy's window (J-1 to J+7). Every write goes through the queue
// (useSync().enqueue / enqueueClosing), online or not. Online-only parts are server slots: the
// answer to a student's request (`request`), the AFFI card (`affi`) and the émargement of a lesson
// outside the window (`legacy`).

import { useState, useSyncExternalStore, type ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft, BookOpenCheck, CalendarClock, ClipboardCheck, Hourglass, PenLine, Shapes } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { useFieldLesson, useFieldSnapshot, useFieldStudent, useLessonOverlay, useLocalProof, useSync } from "@/components/moniteur/sync/use-sync";
import { STAFF_STATUS_META } from "@/features/evaluation/staff/meta";
import { InstructorFeedbackProvider, InstructorFeedbackRegion } from "@/features/moniteur/feedback";
import { dayHref } from "@/features/moniteur/lesson-status";
import { dayKey, formatDateLong, formatPercent } from "@/lib/format";
import { ClosingTab } from "./closing-tab";
import { DayStrip } from "./day-strip";
import { EvaluationTab } from "./evaluation-tab";
import { isSheetTab, terrainStatusOf, type SheetTab } from "./model";
import { RemcTab } from "./remc-tab";
import { SchemasTab } from "./schemas-tab";
import { SessionGoal, StudentCard } from "./sheet-header";
import { SheetTabs, panelId, tabId, type SheetTabItem } from "./sheet-tabs";
import type { TerrainInstructor, TerrainLessonServerData } from "./types";

const TABS_PREFIX = "fiche";

function subscribeHash(onChange: () => void) {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
}

/** The tab the URL asks for (« #cloture » from « Clôturer & signer » on the day), after hydration. */
function useHashTab(): SheetTab | null {
  const hash = useSyncExternalStore(
    subscribeHash,
    () => window.location.hash.slice(1),
    () => "",
  );
  return isSheetTab(hash) ? hash : null;
}

type LessonSheetProps = {
  server: TerrainLessonServerData;
  /** « Demande de l'élève »: confirm or refuse (online), for a lesson "a_confirmer". */
  request: ReactNode;
  /** AAC / CS student: AFFI prerequisites and the rendez-vous préalable (online); null otherwise. */
  affi: ReactNode;
  /** Émargement online of a lesson outside the tablet's window. */
  legacy: ReactNode;
};

export function LessonSheet({ server, request, affi, legacy }: LessonSheetProps) {
  const sync = useSync();
  const { snapshot } = useFieldSnapshot();
  const localLesson = useFieldLesson(server.lesson.id);
  const localStudent = useFieldStudent(server.lesson.studentId);
  const overlay = useLessonOverlay(server.lesson.id);
  const localProof = useLocalProof(server.lesson.id);
  const hashTab = useHashTab();
  const [chosenTab, setChosenTab] = useState<SheetTab | null>(null);

  const lesson = localLesson ?? server.lesson;
  const student = localStudent ?? server.student;
  const local = localLesson !== null;
  const now = sync.clock || server.now;
  const today = dayKey(now);
  const instructor: TerrainInstructor = snapshot
    ? {
        firstName: snapshot.profile.instructor.firstName,
        lastName: snapshot.profile.instructor.lastName,
        teachingAuthorization: snapshot.profile.teachingAuthorization,
      }
    : server.instructor;
  const status = terrainStatusOf({ ...lesson, noShow: Boolean(lesson.noShow) }, now);
  const signed = Boolean(localProof || lesson.proof || lesson.signedAt);
  const readOnly = server.readOnly;
  const tab = chosenTab ?? hashTab ?? "livret";

  function select(next: SheetTab) {
    setChosenTab(next);
    // Kept in the address: a reload (or the page kept offline) opens the same tab.
    try {
      window.history.replaceState(window.history.state, "", `#${next}`);
    } catch {
      // Not essential.
    }
  }

  // Why a tab cannot write (said in the tab, never a silent no-op).
  const notActive = `${lesson.student.firstName} ne fait plus partie de vos élèves actifs : son dossier se complète à l'accueil.`;
  const readOnlyText = "L'espace de l'auto-école est en lecture seule : rien ne peut être enregistré pour le moment. Voyez avec l'accueil.";
  const recordLock = readOnly
    ? readOnlyText
    : !student
      ? notActive
      : lesson.status === "a_confirmer"
        ? "C'est une demande de l'élève : confirmez-la d'abord."
        : null;
  const remcLock =
    recordLock ??
    (lesson.status === "annule"
      ? lesson.noShow
        ? "Élève absent : le livret ne se remplit pas sur cette leçon."
        : "Leçon annulée : le livret ne se remplit pas sur cette leçon."
      : lesson.status === "a_replanifier"
        ? "Leçon retirée du planning (à replanifier) : le livret ne se remplit pas sur cette leçon."
        : null);

  const evaluationStatus = server.evaluation ? STAFF_STATUS_META[server.evaluation.status].label : "Bilan pratique · 31 points + E";
  const items: ReadonlyArray<SheetTabItem<SheetTab>> = [
    { id: "livret", title: "Séance & livret REMC", subtitle: student ? `Progression : ${formatPercent(student.remc.percent)}` : "Livret de l'élève", icon: BookOpenCheck },
    {
      id: "schemas",
      title: "Schémas",
      subtitle: student ? `${student.schemas.length} ${student.schemas.length > 1 ? "schémas enregistrés" : "schéma enregistré"}` : "Schémas tactiles",
      icon: Shapes,
    },
    { id: "evaluation", title: "Évaluation & examen blanc", subtitle: evaluationStatus, icon: ClipboardCheck },
    {
      id: "cloture",
      title: "Clôturer & signer",
      subtitle:
        lesson.status === "effectue"
          ? signed
            ? "Clôturée & signée"
            : "Effectuée"
          : lesson.status === "annule"
            ? lesson.noShow
              ? "Élève absent"
              : "Annulée"
            : lesson.status === "a_replanifier"
              ? "À replanifier par le secrétariat"
              : "Double signature · annulation",
      icon: PenLine,
    },
  ];

  const panel = (id: SheetTab, children: ReactNode) => (
    <div
      role="tabpanel"
      id={panelId(TABS_PREFIX, id)}
      aria-labelledby={tabId(TABS_PREFIX, id)}
      hidden={tab !== id}
      tabIndex={0}
      className="rounded-3xl outline-none focus-visible:ring-4 focus-visible:ring-brand/15"
    >
      {children}
    </div>
  );

  const unavailable = (text: string) => (
    <section className="rounded-3xl border border-line/80 bg-surface p-4 text-sm text-ink-muted shadow-card sm:p-5">
      <p>{text}</p>
    </section>
  );

  const lessonDay = dayKey(lesson.start);

  return (
    <InstructorFeedbackProvider>
      {/* data-terrain-wide: the shell gives the Terrain screens the width of a tablet. A lesson the
          office changed while offline is announced by the shell's ScheduleConflictNotice, above. */}
      <div data-terrain="" data-terrain-wide="" className="@container">
        <Link
          href={dayHref(lessonDay, today)}
          className="-ml-2 mb-2 inline-flex min-h-12 items-center gap-1.5 rounded-xl px-2 text-sm font-semibold text-ink-muted transition-colors hover:bg-subtle hover:text-ink"
        >
          <ArrowLeft className="size-4" aria-hidden />
          {lessonDay === today ? "Ma journée" : `Journée du ${formatDateLong(lesson.start).toLowerCase()}`}
        </Link>
        {/* « Séances du jour »: from one student to the next without leaving the sheet (offline too). */}
        <DayStrip lessonId={lesson.id} day={lessonDay} now={now} />

        {overlay?.officeReview && (
          <Alert tone="warning" title="Transmis au secrétariat pour arbitrage" className="mb-4">
            {overlay.officeReview}
          </Alert>
        )}
        {!local && !server.outsideWindow && sync.available && !sync.online && snapshot !== null && (
          <Alert tone="neutral" icon={Hourglass} title="Pas encore sur la tablette" className="mb-4">
            Cette leçon n&apos;était pas dans la dernière copie de votre planning : la fiche affiche ce que le serveur savait à votre dernière connexion.
          </Alert>
        )}
        {/* Confirmations of the online actions (request, AFFI, émargement): it brings its own margin. */}
        <InstructorFeedbackRegion />

        <div className="space-y-4 sm:space-y-5">
          <StudentCard
            lesson={lesson}
            student={student}
            status={status}
            signed={signed}
            now={now}
            instructorName={`${instructor.firstName} ${instructor.lastName}`}
            local={local}
            pending={overlay?.pending ?? 0}
          />
          {lesson.status === "a_replanifier" && (
            <Alert tone="warning" icon={CalendarClock} title="Retirée du planning par le secrétariat">
              Une indisponibilité (véhicule, moniteur ou agence) a retiré cette leçon du planning : ne vous rendez pas au rendez-vous. Le
              secrétariat la replanifie et la nouvelle séance apparaîtra dans votre journée.
            </Alert>
          )}
          {lesson.status !== "annule" && lesson.status !== "a_replanifier" && <SessionGoal lesson={lesson} />}

          {lesson.status === "a_confirmer" && request && (
            <section aria-labelledby="demande-eleve" className="rounded-3xl border border-brand/25 bg-surface p-4 shadow-card sm:p-5">
              <h2 id="demande-eleve" className="flex items-center gap-2 font-bold text-ink">
                <Hourglass className="size-5 text-brand" aria-hidden />
                Demande de l&apos;élève
              </h2>
              <div className="mt-3">{request}</div>
            </section>
          )}

          <SheetTabs items={items} active={tab} onSelect={select} idPrefix={TABS_PREFIX} label="Fiche de séance" />

          {panel(
            "livret",
            student ? (
              <RemcTab
                key={student.id}
                lessonId={lesson.id}
                studentId={student.id}
                firstName={student.firstName}
                grid={student.remc}
                observations={student.observations}
                lockedReason={remcLock}
                local={localStudent !== null}
              />
            ) : (
              unavailable(notActive)
            ),
          )}
          {panel(
            "schemas",
            student ? (
              <SchemasTab
                key={student.id}
                lessonId={lesson.id}
                studentId={student.id}
                firstName={student.firstName}
                schemas={student.schemas}
                lockedReason={recordLock}
                local={localStudent !== null}
              />
            ) : (
              unavailable(notActive)
            ),
          )}
          {panel(
            "evaluation",
            <EvaluationTab
              lessonId={lesson.id}
              student={student ? { id: student.id, firstName: student.firstName, lastName: student.lastName, filiere: student.filiere } : null}
              evaluation={server.evaluation}
              mockExams={student?.mockExams ?? []}
              lockedReason={recordLock}
              readOnly={readOnly}
            />,
          )}
          {panel(
            "cloture",
            <ClosingTab
              lesson={lesson}
              student={student}
              local={local}
              now={now}
              instructor={instructor}
              readOnly={readOnly}
              outsideWindow={server.outsideWindow}
              legacy={legacy}
            />,
          )}

          {lesson.status !== "a_confirmer" && affi}
        </div>
      </div>
    </InstructorFeedbackProvider>
  );
}
