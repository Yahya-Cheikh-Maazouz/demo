// The e-mail that asks for documents, laid out like « Liste (PDF) »: same head, same columns, same
// colours, with what is already received and what is not required. It is made from the text of the
// message, the only thing typed and recorded: the numbered list becomes the table, an address alone
// on its line becomes the button. Inline styles only, a mailbox drops the rest. Shared by the server
// and the browser.

import { formatDateShort } from "@/lib/format";
import {
  askOf, isAwaited, PIECE_STATUS_LABELS, PIECES_TITLE, piecesHeading, PRIORITY_LABELS, publicPieceLabel,
  type DossierPiece, type PiecePriority, type StudentDossier,
} from "@/lib/student-dossier";

/** Always next to the word itself. */
export const PRIORITY_COLORS: Record<PiecePriority, string> = { critique: "#b91c1c", haute: "#b45309", conditionnelle: "#4a5c58" };
const MUTED = "#4a5c58";
const SUBTLE = "#64746f";
const SUCCESS = "#15803d";

const ADDRESS = /^https?:\/\/[^\s<>"]+$/;
const NUMBER = /^\d+\. /;
const esc = (text: string) => text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

/** A message without a table. */
export const plainMailHtml = (text: string) => `<div style="color:#11211e;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.45">${esc(text).replace(/\r?\n/g, "<br>")}</div>`;

function button(url: string, brand: string): string {
  const href = `href="${esc(url)}" target="_blank" rel="noopener noreferrer"`;
  const color = /^#[0-9a-f]{6}$/i.test(brand) ? brand : "#0f766e";
  return (
    `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 6px;border-collapse:separate"><tr><td style="border-radius:6px;background-color:${color}">` +
    `<a ${href} style="display:inline-block;padding:10px 18px;color:#ffffff;font-weight:bold;text-decoration:none">Déposer mes documents</a></td></tr></table>` +
    `<div style="font-size:12px;word-break:break-all"><a ${href} style="color:${MUTED};text-decoration:underline">${esc(url)}</a></div>`
  );
}

/** One block per line, as a mailbox writes them. */
const textHtml = (lines: string[], brand: string) =>
  lines.join("\n").trim() && lines.join("\n").trim().split("\n").map((line) => (ADDRESS.test(line.trim()) ? button(line.trim(), brand) : `<div>${esc(line) || "<br>"}</div>`)).join("");

/** Where the table goes: over the numbered list, or in a message without one (a reminder) before the link, else before the signature. */
function placeOf(lines: string[]): [from: number, to: number] {
  const from = lines.findIndex((line) => line.startsWith("1. "));
  if (from >= 0) {
    const rest = lines.slice(from).findIndex((line) => !NUMBER.test(line));
    return [from, rest < 0 ? lines.length : from + rest];
  }
  const link = lines.findIndex((line) => ADDRESS.test(line.trim()));
  const at = Math.max(1, link > 0 ? link - 1 : lines.length - 1);
  return [at, at];
}

const COLUMNS = ["N°", "Pièce", "Priorité", "Statut", "Reçu"];
const head = (label: string) =>
  `<th scope="col" align="left" style="padding:0 10px 6px 0;border-bottom:1px solid #c9d6d3;color:${SUBTLE};font-size:11px;font-weight:bold;text-align:left;text-transform:uppercase">${label}</th>`;
const cell = (html: string, style = "") => `<td valign="top" style="padding:6px 10px 6px 0;border-bottom:1px solid #e1e9e7;vertical-align:top;${style}">${html}</td>`;

export type RequestMail = Pick<StudentDossier, "schoolName" | "profile" | "age" | "counts" | "pieces" | "brand">;

/** What a student reads of a document: the medical one is not named once it is asked for. */
export const toStudent = (p: DossierPiece): DossierPiece => (p.id === "doc-medical" && p.need !== "non_requis" ? { ...p, label: publicPieceLabel(p), detail: "Vue avec l’agence" } : p);

type Row = { label: string; detail: string; piece: DossierPiece | null };

const statusOf = (p: DossierPiece) => (p.need === "a_determiner" ? "À déterminer" : p.need === "non_requis" ? "Non requis" : PIECE_STATUS_LABELS[p.status]);

/** The message around its list, and the list completed with the state of each document. One still awaited but unticked in the request stays out of the table. */
function readRequest(message: string, d: RequestMail, asked: ReadonlyArray<string>) {
  const lines = message.trim().split("\n");
  const [from, to] = placeOf(lines);
  const pieces = d.pieces.filter((p) => asked.includes(p.id));
  const shown = d.pieces.filter((p) => pieces.includes(p) || (p.need !== "non_requis" && !isAwaited(p)));
  const typed = lines.slice(from, to).map((line) => line.replace(NUMBER, ""));
  const rows: Row[] = shown.map((piece) => {
    const ask = askOf(piece.id);
    // What was added by hand at the end of a line stays; « à corriger » is already the state.
    const added = (pieces.includes(piece) && typed.find((line) => line.startsWith(ask))?.slice(ask.length).replace(" (à corriger)", "")) || "";
    const { label, detail } = toStudent(piece);
    return { label: label + added, detail, piece };
  });
  const others: Row[] = typed.filter((line) => !pieces.some((p) => line.startsWith(askOf(p.id)))).map((label) => ({ label, detail: "", piece: null }));
  const notRequired = d.pieces.filter((p) => p.need === "non_requis" && !pieces.includes(p));
  const { done, total } = d.counts.pieces;
  return {
    before: lines.slice(0, from), rows: [...rows, ...others], notRequired, after: lines.slice(to),
    validated: `${done}/${total} pièces validées${notRequired.length > 0 ? ` • ${notRequired.length} non requise${notRequired.length > 1 ? "s" : ""}` : ""}.`,
  };
}

/** `asked`: the documents of the message, by id. `date`: the day written in its head. */
export function requestMailHtml(message: string, d: RequestMail, asked: ReadonlyArray<string>, date: string): string {
  const { before, rows, notRequired, after, validated } = readRequest(message, d, asked);
  const row = ({ label, detail, piece: p }: Row, rank: number | null) => {
    const color = rank === null ? `;color:${SUBTLE}` : "";
    return (
      `<tr>${cell(rank === null ? "" : String(rank), "font-weight:bold")}` +
      cell(`${rank === null ? `<span style="color:${MUTED}">${esc(label)}</span>` : `<strong>${esc(label)}</strong>`}${p ? `<div style="color:${MUTED};font-size:12px">${esc(detail)}</div>` : ""}`) +
      cell(p ? PRIORITY_LABELS[p.priority] : "", `white-space:nowrap${color || (p ? `;color:${PRIORITY_COLORS[p.priority]}` : "")}`) +
      cell(p ? statusOf(p) : "", `white-space:nowrap${color || (p?.status === "valide" ? `;color:${SUCCESS}` : "")}`) +
      `${cell(rank === null ? "—" : p?.receivedAt ? formatDateShort(p.receivedAt) : "", "white-space:nowrap")}</tr>`
    );
  };
  const table =
    `<div style="margin:14px 0"><div style="font-size:19px;font-weight:bold;line-height:1.3">${PIECES_TITLE}</div>` +
    `<div style="margin-top:4px;color:${MUTED};font-size:12px">${esc(piecesHeading(d, date))}</div>` +
    `<table cellpadding="0" cellspacing="0" width="100%" style="width:100%;margin-top:10px;border-collapse:collapse;font-size:14px;line-height:1.3"><thead><tr>${COLUMNS.map(head).join("")}</tr></thead>` +
    `<tbody>${rows.map((r, i) => row(r, i + 1)).join("")}` +
    (notRequired.length > 0
      ? `<tr><td colspan="${COLUMNS.length}" style="padding:18px 0 4px;color:${SUBTLE};font-size:11px;font-weight:bold;text-transform:uppercase">Non requises pour ce dossier (${notRequired.length})</td></tr>` +
        notRequired.map((p) => row({ label: p.label, detail: p.detail, piece: p }, null)).join("")
      : "") +
    `</tbody></table><div style="margin-top:12px"><strong>${validated}</strong></div></div>`;
  return `<div style="max-width:680px;color:#11211e;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.45">${textHtml(before, d.brand)}${table}${textHtml(after, d.brand)}</div>`;
}
