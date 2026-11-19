import type { ReactNode } from "react";
import { isReadOnly } from "@/lib/api/subscription-status";
import { ReadOnlyNotice } from "./read-only-notice";

/**
 * Renders `children` (an action that changes data), or `fallback` (by default a « Lecture seule »
 * note) while the school's space is read-only. The API still refuses the change (subscriptionBlock):
 * this only spares people from filling in something that will be refused. Server component: render
 * it inside the <Suspense> of the data it sits next to.
 */
export async function ReadOnlyGate({ children, fallback }: { children: ReactNode; fallback?: ReactNode }) {
  if (!(await isReadOnly())) return children;
  return fallback === undefined ? <ReadOnlyNotice /> : fallback;
}
