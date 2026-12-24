"use client";

import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useLessonSheet, type LessonSheetData } from "./lesson-sheet";

/** « Nouveau RDV » of the dashboard's header (D1): the planning's booking form, in place, for today. */
export function NewLessonButton(props: LessonSheetData) {
  const sheet = useLessonSheet(props);
  return (
    <>
      <Button aria-haspopup="dialog" icon={<Plus className="size-4" aria-hidden />} onClick={sheet.openCreate}>
        Nouveau RDV
      </Button>
      {sheet.dialogs}
    </>
  );
}
