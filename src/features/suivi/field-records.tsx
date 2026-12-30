// Pedagogical records written by the instructors on the tablet (« Terrain ») or at the office
// (« Bureau »), as the staff student file (« Suivi terrain ») and the student space (« Suivi
// pédagogique ») read them: the annotated schemas and the history of observations. Server-safe (no
// hooks): render them from Server Components. The mock exams have their own components
// (src/features/examens-blancs, and the student's cards in ./field-follow-up.tsx).

import { Building2, Eye, EyeOff, MessageSquareText, Tablet, type LucideIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { SchemaLegend, SchemaPreview } from "@/features/schemas/schema-preview";
import { cn } from "@/lib/cn";
import { formatDate } from "@/lib/format";
import type { FieldObservation, FieldSchema, FieldSource } from "@/lib/types";

/** Who reads: the staff sees the source and whether the student sees the observation; the student does not. */
export type FieldAudience = "staff" | "student";

const SOURCE_META: Record<FieldSource, { staff: string; student: string; icon: LucideIcon }> = {
  tablette: { staff: "Tablette terrain", student: "pendant la leçon", icon: Tablet },
  bureau: { staff: "Bureau", student: "au bureau", icon: Building2 },
};

/** « Tablette terrain · Sophie Laurent » (staff) or « Sophie Laurent, pendant la leçon » (student). */
function byline(source: FieldSource, author: string, audience: FieldAudience): string {
  const meta = SOURCE_META[source];
  return audience === "staff" ? `${meta.staff} · ${author}` : `${author}, ${meta.student}`;
}

type SchemaGalleryProps = {
  /** Newest first, as the API returns them. */
  schemas: FieldSchema[];
  audience: FieldAudience;
  /** Level of each schema's title (the figure caption), so the page keeps a sequential outline. */
  headingLevel?: "h3" | "h4";
  className?: string;
  columns?: "three" | "two";
};

/**
 * The annotated schemas (background + strokes drawn as data), each with its title, caption, date
 * and author, and the legend of the three tools in words once above the gallery. Render an empty
 * state yourself when `schemas` is empty.
 */
export function SchemaGallery({ schemas, audience, headingLevel: Heading = "h3", className, columns = "three" }: SchemaGalleryProps) {
  return (
    <div className={className}>
      <SchemaLegend />
      <ul className={cn("mt-3 grid gap-4 sm:grid-cols-2", columns === "three" && "lg:grid-cols-3")}>
        {schemas.map((schema) => {
          const titleId = `schema-${schema.id}`;
          return (
            <li key={schema.id}>
              <figure aria-labelledby={titleId} className="h-full rounded-2xl border border-line bg-surface p-3">
                <SchemaPreview schema={schema} />
                <figcaption className="mt-2.5 text-sm">
                  <Heading id={titleId} className="font-bold text-ink">
                    {schema.title}
                  </Heading>
                  {schema.caption && <p className="mt-0.5 text-ink-muted">{schema.caption}</p>}
                  <p className="mt-1 text-xs text-ink-subtle">
                    <time dateTime={schema.createdAt}>{formatDate(schema.createdAt)}</time> · {byline(schema.source, schema.author, audience)}
                  </p>
                </figcaption>
              </figure>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

type ObservationListProps = {
  /** Newest first, as the API returns them. */
  observations: FieldObservation[];
  audience: FieldAudience;
  /** Level of each observation's date heading. */
  headingLevel?: "h3" | "h4";
  className?: string;
};

/**
 * History of observations & reports: date, author and where it was written, the quick tags, the
 * text; for the staff, whether the student sees it (« Visible par l'élève » / « Privée »), in
 * words and with an icon. Render an empty state yourself when `observations` is empty.
 */
export function ObservationList({ observations, audience, headingLevel: Heading = "h3", className }: ObservationListProps) {
  return (
    <ul className={cn("space-y-3", className)}>
      {observations.map((observation) => {
        const source = SOURCE_META[observation.source];
        return (
          <li key={observation.id}>
            <article
              aria-labelledby={`observation-${observation.id}`}
              className={cn("rounded-2xl border border-line bg-surface p-3.5 sm:p-4", audience === "student" && "shadow-card")}
            >
              <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1.5">
                <div className="flex min-w-0 items-start gap-2.5">
                  <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand">
                    <source.icon className="size-4" aria-hidden />
                  </span>
                  <div className="min-w-0">
                    <Heading id={`observation-${observation.id}`} className="text-sm font-bold text-ink">
                      <time dateTime={observation.date}>{formatDate(observation.date)}</time>
                    </Heading>
                    <p className="text-xs text-ink-subtle">{byline(observation.source, observation.author, audience)}</p>
                  </div>
                </div>
                {audience === "staff" &&
                  (observation.visibleToStudent ? (
                    <Badge tone="info" icon={Eye}>
                      Visible par l&apos;élève
                    </Badge>
                  ) : (
                    <Badge tone="neutral" icon={EyeOff}>
                      Privée
                    </Badge>
                  ))}
              </div>
              {observation.tags.length > 0 && (
                <ul aria-label="Points travaillés" className="mt-2.5 flex flex-wrap gap-1.5">
                  {observation.tags.map((tag) => (
                    <li key={tag}>
                      <Badge tone="brand">{tag}</Badge>
                    </li>
                  ))}
                </ul>
              )}
              {observation.text ? (
                <p className="mt-2.5 text-sm whitespace-pre-line text-ink">{observation.text}</p>
              ) : (
                <p className="mt-2.5 flex items-center gap-1.5 text-xs text-ink-subtle">
                  <MessageSquareText className="size-3.5" aria-hidden />
                  Pas de commentaire écrit.
                </p>
              )}
            </article>
          </li>
        );
      })}
    </ul>
  );
}
