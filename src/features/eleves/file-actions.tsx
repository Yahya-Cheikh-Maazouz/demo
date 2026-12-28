"use client";

// « Téléverser » and « Télécharger » of one document. Each line sends on its own: the progress, the
// cancelling and the retry of one never touch another. « Déposé » only shows once the server kept it.

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Download, RotateCw, Upload, X } from "lucide-react";
import { ACCEPT_ATTRIBUTE, checkFile, FILE_KIND_LABEL } from "@/features/documents/file-rules";
import { compact } from "@/features/relances/compact";
import { CompactButton, ErrorNote } from "@/features/relances/ui";
import { cn } from "@/lib/cn";
import { formatDate, formatFileSize, formatTime } from "@/lib/format";
import { studentFileHref } from "@/lib/student-dossier";
import type { PieceVersion } from "@/lib/types";

type Sending = { file: File; version: string; percent: number | null; error: string | null };

export function FileActions({ studentId, documentId, label, current, download, locked, why, depositOnly = false, onSent, className }: {
  studentId: string;
  documentId: string;
  label: string;
  /** Id of the version on screen, sent along so that one received meanwhile is not replaced unseen. */
  current: string | null;
  /** Null: nothing to download, `why` says it. */
  download: { href: string; name: string } | null;
  /** Why no file can be sent; null: it can. Undefined: the reader may not send any. */
  locked: string | null | undefined;
  why: string;
  /** « Déposer » alone, as on the lines of the administrative file. */
  depositOnly?: boolean;
  /** Told of the file kept, instead of reading the page again (which would drop a form being typed). */
  onSent?: (file: { id: string; fileName: string }) => void;
  className?: string;
}) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const request = useRef<XMLHttpRequest | null>(null);
  const [sending, setSending] = useState<Sending | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  useEffect(() => () => request.current?.abort(), []);
  const reread = () => !onSent && router.refresh();

  function send(file: File, version: string) {
    const fail = (error: string) => setSending({ file, version, percent: null, error });
    setNote(null);
    setDone(false);
    const problem = checkFile(file);
    if (problem) { setSending(null); return setNote(problem); }
    setSending({ file, version, percent: 0, error: null });
    const body = new FormData();
    body.set("file", file);
    body.set("version", version);
    body.set("replaces", current ?? "");
    const xhr = new XMLHttpRequest();
    request.current = xhr;
    xhr.open("POST", studentFileHref(studentId, documentId));
    xhr.responseType = "json";
    xhr.upload.onprogress = (e) => setSending((s) => s && { ...s, percent: e.lengthComputable ? Math.round((e.loaded / e.total) * 100) : s.percent });
    xhr.onerror = () => fail("Connexion perdue. Le fichier n'a pas été confirmé : réessayez.");
    xhr.onload = () => {
      const answer = xhr.response as { ok?: boolean; error?: string } | null;
      if (xhr.status === 200 && answer?.ok) { setSending(null); setDone(true); onSent?.({ id: version, fileName: file.name }); }
      else fail(answer?.error ?? "Le serveur n'a pas confirmé l'envoi. Réessayez.");
      reread();
    };
    xhr.send(body);
  }

  function cancel() {
    request.current?.abort();
    setSending(null);
    setNote("Envoi annulé.");
    // The whole file may already have been kept: show what is really there.
    reread();
  }

  const verb = depositOnly ? "Déposer" : "Téléverser";
  const busy = sending !== null && sending.error === null;
  return (
    <>
      <span className={cn("inline-flex items-center gap-1.5", className)}>
        {locked !== undefined && (
          <>
            <input ref={input} type="file" accept={ACCEPT_ATTRIBUTE} className="sr-only" tabIndex={-1} aria-label={`Fichier : ${label}`} onChange={(e) => {
              const file = e.target.files?.[0];
              // Emptied, so that the same file can be chosen again.
              e.target.value = "";
              if (file) send(file, crypto.randomUUID());
            }} />
            <CompactButton disabled={busy} aria-disabled={locked !== null || undefined} title={locked ?? `${verb} : ${label}`} aria-label={`${verb} : ${label}`} className={cn(locked !== null && "opacity-50")} onClick={() => (locked !== null ? setNote(locked) : input.current?.click())}>
              {!depositOnly && <Upload className="size-3.5" aria-hidden />}{verb}
            </CompactButton>
          </>
        )}
        {depositOnly ? null : download
          ? <a href={download.href} download title={`Télécharger : ${download.name}`} aria-label={`Télécharger : ${label} (${download.name})`} className={compact()}><Download className="size-3.5" aria-hidden />Télécharger</a>
          : <CompactButton aria-disabled title={why} aria-label={`Télécharger : ${label}. ${why}`} className="opacity-50" onClick={() => setNote(why)}><Download className="size-3.5" aria-hidden />Télécharger</CompactButton>}
      </span>
      {busy && (
        <div className="flex basis-full items-center gap-2 text-xs text-ink-muted">
          <span className="min-w-0 truncate">{sending.file.name}</span>
          <progress max={100} value={sending.percent ?? undefined} aria-label={`Envoi : ${label}`} className="h-1.5 min-w-12 flex-1 accent-brand" />
          <span className="tabular-nums">{sending.percent === 100 ? "Enregistrement…" : `${sending.percent ?? 0} %`}</span>
          <CompactButton onClick={cancel} aria-label={`Annuler l'envoi : ${label}`}><X className="size-3.5" aria-hidden />Annuler</CompactButton>
        </div>
      )}
      {sending?.error && (
        <div className="basis-full">
          <ErrorNote>{sending.error}</ErrorNote>
          <div className="mt-1.5 flex gap-1.5">
            <CompactButton tone="green" onClick={() => send(sending.file, sending.version)} aria-label={`Réessayer : ${label}`}><RotateCw className="size-3.5" aria-hidden />Réessayer</CompactButton>
            <CompactButton onClick={() => setSending(null)}>Abandonner</CompactButton>
          </div>
        </div>
      )}
      <p role="status" className={cn("basis-full text-xs", done ? "text-success" : "text-ink-muted", !note && !done && "sr-only")}>{done ? "Fichier enregistré." : note}</p>
    </>
  );
}

const about = (v: PieceVersion) => [FILE_KIND_LABEL[v.kind], v.size > 0 && formatFileSize(v.size), v.at && `${formatDate(v.at)} à ${formatTime(v.at)}`, v.by].filter(Boolean).join(" · ");

/** The versions replaced since: still there to be read, none can be put back or removed. */
export function FormerFiles({ studentId, documentId, files, title }: { studentId: string; documentId: string; files: PieceVersion[]; title: string }) {
  if (files.length === 0) return null;
  return (
    <details className="mt-1 text-xs text-ink-muted">
      <summary className="cursor-pointer font-medium text-brand">{title} ({files.length})</summary>
      <ul className="mt-1 space-y-1">
        {files.map((v) => <li key={v.id}><a href={studentFileHref(studentId, documentId, v.id)} download className="font-semibold break-all text-ink underline underline-offset-2">{v.fileName}</a> · {about(v)}</li>)}
      </ul>
    </details>
  );
}
