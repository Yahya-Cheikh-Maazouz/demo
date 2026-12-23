"use client";

import { useEffect } from "react";
import { recordSheetViewAction } from "./actions";

/** The student's sheet page: « Consultée » for the school once shown (« Téléchargée »: the route of the file). Renders nothing. */
export function SheetTracker() {
  useEffect(() => void recordSheetViewAction(), []);
  return null;
}
