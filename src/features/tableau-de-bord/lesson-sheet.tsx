"use client";

import { useState } from "react";
import { agendaHref, ALL_INSTRUCTORS } from "@/features/planning/agenda/agenda-range";
import { LessonFormDialog, type LessonFormMode } from "@/features/planning/agenda/lesson-form";
import { LessonPanel } from "@/features/planning/agenda/lesson-panel";
import type { PlanningPermissions } from "@/features/planning/agenda/planning-permissions";
import { dayKey } from "@/lib/format";
import type { Planning, PlanningStudent, SavedLessons } from "@/lib/types";
import { useDashboardToast } from "./dashboard-toast";

export type LessonSheetData = {
  planning: Planning;
  students: PlanningStudent[];
  permissions: PlanningPermissions;
  todayKey: string;
};

/** « Voir sur le planning »: the day view of every instructor, the RDV outlined. */
export const planningLessonHref = (start: string, lessonId: string) =>
  agendaHref({ view: "jour", date: dayKey(start), instructor: ALL_INSTRUCTORS, motif: null, rdv: lessonId });

/**
 * The planning's own lesson sheet (LessonPanel) and booking form (LessonFormDialog) on the
 * dashboard, in place (D6–D7): a lesson opens its sheet; « Modifier le rendez-vous » and
 * « Replanifier » open the form from it; « Nouveau RDV » opens the form for today. Every success
 * shows a confirmation with « Voir sur le planning » (the server actions refresh the page).
 * Returns the openers and the dialogs to render.
 */
export function useLessonSheet({ planning, students, permissions, todayKey }: LessonSheetData) {
  const toast = useDashboardToast();
  const [panel, setPanel] = useState<{ lessonId: string; open: boolean } | null>(null);
  const [form, setForm] = useState<{ key: number; mode: LessonFormMode } | null>(null);
  const [formOpen, setFormOpen] = useState(false);

  const findLesson = (id: string) => planning.lessons.find((l) => l.id === id) ?? planning.toReplan.find((l) => l.id === id) ?? null;
  const panelLesson = panel ? findLesson(panel.lessonId) : null;
  const closePanel = () => setPanel((previous) => (previous ? { ...previous, open: false } : previous));

  function openForm(mode: LessonFormMode) {
    setForm((previous) => ({ key: (previous?.key ?? 0) + 1, mode }));
    setFormOpen(true);
  }

  function openLessonForm(kind: "edit" | "replan", lessonId: string) {
    const lesson = findLesson(lessonId);
    if (!lesson) return;
    closePanel();
    openForm({ kind, lesson });
  }

  function handleSaved(saved: SavedLessons) {
    setFormOpen(false);
    toast({ message: saved.message, planningHref: planningLessonHref(saved.start, saved.lessonId) });
  }

  const dialogs = (
    <>
      <LessonPanel
        key={panelLesson?.id ?? "aucun"}
        lesson={panelLesson}
        open={Boolean(panel?.open && panelLesson)}
        onClose={closePanel}
        now={planning.now}
        permissions={permissions}
        onEdit={(lessonId) => openLessonForm("edit", lessonId)}
        onReplan={(lessonId) => openLessonForm("replan", lessonId)}
        onDone={(message, options) => {
          const lesson = panelLesson;
          closePanel();
          toast({ message, planningHref: lesson && !options?.removed ? planningLessonHref(lesson.start, lesson.id) : undefined });
        }}
      />
      {form && (
        <LessonFormDialog
          key={`rdv-${form.key}`}
          open={formOpen}
          onClose={() => setFormOpen(false)}
          mode={form.mode}
          planning={planning}
          students={students}
          permissions={permissions}
          onSaved={handleSaved}
        />
      )}
    </>
  );

  return {
    openLesson: (lessonId: string) => setPanel({ lessonId, open: true }),
    openCreate: () => openForm({ kind: "create", dayKey: todayKey }),
    selectedId: panel?.open ? panel.lessonId : null,
    dialogs,
  };
}
