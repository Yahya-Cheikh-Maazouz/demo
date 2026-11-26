"use client";

// Tab 2 of the lesson sheet, « Schémas » (M11): the drawing canvas (src/features/schemas/
// schema-editor.tsx) and the gallery of the student's schemas, synced to the office and visible to
// the student. « Enregistrer dans le dossier élève » queues a SCHEMA_SAVE operation (with a client
// id), online or not; the drawing in progress stays on the device (draft) if the tablet sleeps.

import { useId, useState } from "react";
import { CloudUpload, Shapes } from "lucide-react";
import { useFieldDraft, useStudentOverlay, useSync } from "@/components/moniteur/sync/use-sync";
import { SOURCE_LABELS } from "@/features/moniteur/bureau/meta";
import { SchemaEditor, emptySchemaDraft, type SchemaDraft, type SchemaSaveResult } from "@/features/schemas/schema-editor";
import { SchemaLegend, SchemaPreview } from "@/features/schemas/schema-preview";
import { formatDate, formatTime } from "@/lib/format";
import { newOperationId } from "@/lib/offline";
import { SCHEMA_TEMPLATES, isSchemaTemplateId, isSchemaTool } from "@/lib/pedagogy";
import type { FieldSchema } from "@/lib/types";

/** A draft read back from the device may be anything: keep what is well-formed. */
function cleanDraft(value: SchemaDraft): SchemaDraft {
  if (!value || !isSchemaTemplateId(value.templateId)) return emptySchemaDraft();
  const strokes = Array.isArray(value.strokes)
    ? value.strokes.filter((s) => s && isSchemaTool(s.tool) && Array.isArray(s.points) && s.points.length > 0)
    : [];
  return {
    templateId: value.templateId,
    title: typeof value.title === "string" ? value.title : "",
    titleTouched: value.titleTouched === true,
    strokes,
  };
}

type SchemasTabProps = {
  lessonId: string;
  studentId: string;
  firstName: string;
  schemas: FieldSchema[];
  /** Why nothing can be saved here (read-only school, student no longer active…); null when possible. */
  lockedReason: string | null;
  /** The student is in the local copy: a saved schema shows in the gallery at once (overlay). */
  local: boolean;
};

export function SchemasTab({ lessonId, studentId, firstName, schemas, lockedReason, local }: SchemasTabProps) {
  const uid = useId();
  const sync = useSync();
  const overlay = useStudentOverlay(studentId);
  const [stored, setStored, clearStored] = useFieldDraft<SchemaDraft>(`terrain:schema:${lessonId}`, emptySchemaDraft(SCHEMA_TEMPLATES[0].id));
  const draft = cleanDraft(stored);
  // A student outside the local copy: the schemas saved here, until the server's list shows them.
  const [saved, setSaved] = useState<FieldSchema[]>([]);
  const pendingIds = new Set(overlay?.schemas.map((s) => s.id) ?? []);
  const gallery = local ? schemas : [...saved.filter((s) => !schemas.some((x) => x.id === s.id)), ...schemas];

  async function save(value: SchemaDraft): Promise<SchemaSaveResult> {
    const schemaId = newOperationId();
    const input = { studentId, lessonId, templateId: value.templateId, title: value.title, strokes: value.strokes };
    await sync.enqueue("SCHEMA_SAVE", { ...input, schemaId });
    if (!local) {
      const schema: FieldSchema = { ...input, id: schemaId, caption: "", createdAt: new Date().toISOString(), author: "", source: "tablette" };
      setSaved((current) => [schema, ...current]);
    }
    // A blank page on the same background for the next schema.
    setStored(emptySchemaDraft(value.templateId));
    clearStored();
    return {
      ok: true,
      message: sync.online
        ? `Schéma « ${value.title} » enregistré : envoi au dossier de ${firstName} en cours.`
        : `Schéma « ${value.title} » enregistré sur la tablette : il part au dossier de ${firstName} au retour du réseau.`,
    };
  }

  return (
    <div className="grid gap-5 @3xl:grid-cols-[minmax(0,1fr)_17rem] @3xl:items-start @5xl:grid-cols-[minmax(0,1fr)_20rem]">
      <section aria-label="Dessiner un schéma" className="min-w-0 rounded-3xl border border-line/80 bg-surface p-4 shadow-card sm:p-5">
        <SchemaEditor value={draft} onChange={setStored} onSave={save} disabledReason={lockedReason} />
      </section>

      <section aria-labelledby={`${uid}-galerie`} className="rounded-3xl border border-line/80 bg-surface p-4 shadow-card sm:p-5 @3xl:sticky @3xl:top-24">
        <h3 id={`${uid}-galerie`} className="font-bold text-ink">
          Schémas enregistrés ({gallery.length})
        </h3>
        <p className="mt-0.5 text-sm text-ink-muted">Envoyés au bureau et visibles par {firstName} dans son suivi pédagogique.</p>
        <SchemaLegend className="mt-2" />
        {gallery.length === 0 ? (
          <div className="mt-4 flex flex-col items-center rounded-2xl border border-dashed border-line-strong px-4 py-8 text-center">
            <Shapes className="size-6 text-ink-subtle" aria-hidden />
            <p className="mt-2 text-sm text-ink-muted">Aucun schéma pour cet élève. Dessinez sur le fond choisi puis enregistrez-le.</p>
          </div>
        ) : (
          <ul className="mt-4 grid gap-3 sm:grid-cols-2 @3xl:grid-cols-1">
            {gallery.map((schema) => {
              const waiting = pendingIds.has(schema.id) || (!local && saved.some((s) => s.id === schema.id) && !schemas.some((s) => s.id === schema.id));
              return (
                <li key={schema.id} className="rounded-2xl border border-line p-2.5">
                  <SchemaPreview schema={schema} />
                  <p className="mt-2 text-sm font-bold text-ink">{schema.title}</p>
                  {schema.caption && <p className="text-sm text-ink-muted">{schema.caption}</p>}
                  <p className="mt-0.5 text-xs text-ink-subtle">
                    {formatDate(schema.createdAt)} à {formatTime(schema.createdAt)} · {SOURCE_LABELS[schema.source]}
                    {schema.lessonId === lessonId ? " · cette leçon" : ""}
                  </p>
                  {waiting && (
                    <p className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-warning">
                      <CloudUpload className="size-3.5" aria-hidden />
                      Sur la tablette, en attente d&apos;envoi
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
