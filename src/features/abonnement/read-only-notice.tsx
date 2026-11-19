import type { ReactNode } from "react";
import { Lock } from "lucide-react";
import { cn } from "@/lib/cn";

const DEFAULT_TEXT = "L'espace en ligne est temporairement en lecture seule : cette action n'est pas disponible. Pour toute demande, contactez votre auto-école.";

/**
 * Short note that replaces an action (booking, émargement, payment…) while the school's space is
 * read-only or suspended. The word « Lecture seule » and the lock say it, never the color alone.
 * Usable from server and client components.
 */
export function ReadOnlyNotice({ children, className }: { children?: ReactNode; className?: string }) {
  return (
    <p
      data-read-only-notice=""
      className={cn("flex items-start gap-3 rounded-2xl border border-line bg-subtle p-4 text-sm text-ink-muted", className)}
    >
      <Lock className="mt-0.5 size-4 shrink-0 text-ink" aria-hidden />
      <span>
        <strong className="font-semibold text-ink">Lecture seule.</strong> {children ?? DEFAULT_TEXT}
      </span>
    </p>
  );
}
