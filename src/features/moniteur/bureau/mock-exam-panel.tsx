"use client";

import { useRouter } from "next/navigation";
import { MockExamForm, type MockExamStudentOption } from "@/features/examens-blancs/mock-exam-form";
import type { MockExam } from "@/lib/types";
import { examsHref } from "./params";

/**
 * The mock-exam form of the Bureau (tab 3): choosing a student puts it in the URL, so the archive
 * next to the form shows that student's exams (the scores already typed stay).
 */
export function MockExamPanel({ students, defaultStudentId, editing }: { students: MockExamStudentOption[]; defaultStudentId: string | null; editing: MockExam | null }) {
  const router = useRouter();
  return (
    <MockExamForm
      students={students}
      editing={editing}
      defaultStudentId={defaultStudentId}
      onStudentChange={(studentId) => router.replace(examsHref(studentId), { scroll: false })}
    />
  );
}
