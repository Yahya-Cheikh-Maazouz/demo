// Colours of a document's priority and state, the same on the line and in the request.

import type { PiecePriority, PieceState } from "@/lib/student-dossier";

export type TagTone = "success" | "warning" | "danger" | "info" | "neutral";

export const PIECE_PRIORITY_TONES: Record<PiecePriority, TagTone> = { critique: "danger", haute: "warning", conditionnelle: "neutral" };
export const PIECE_STATE_TONES: Record<PieceState, TagTone> = {
  a_reclamer: "danger", a_confirmer: "warning", en_attente: "warning", a_controler: "info", validee: "success", a_corriger: "danger", non_requis: "neutral", a_determiner: "warning",
};
