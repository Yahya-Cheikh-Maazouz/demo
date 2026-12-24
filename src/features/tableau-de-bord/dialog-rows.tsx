import Link from "next/link";
import { ArrowRight } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";

// Lists shown in the dashboard's dialogs (students of a status, registrations of a month, invoices
// and payments of a month, people behind an alert): one row per item, a link when the person may
// open its page.

export function DialogRowList({ label, empty, children, count }: { label?: string; empty: string; count: number; children: ReactNode }) {
  if (count === 0) return <p className="rounded-2xl bg-subtle px-4 py-3 text-sm text-ink-muted">{empty}</p>;
  return (
    <ul aria-label={label} className="-mx-2 divide-y divide-line">
      {children}
    </ul>
  );
}

type DialogRowProps = {
  title: ReactNode;
  detail?: ReactNode;
  /** Figure on the right (an amount). */
  figure?: ReactNode;
  href?: string | null;
  /** Read after the row by screen readers when it is a link (« ouvrir le dossier »). */
  srAction?: string;
};

export function DialogRow({ title, detail, figure, href, srAction }: DialogRowProps) {
  const body = (
    <>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold break-words text-ink">{title}</span>
        {detail && <span className="mt-0.5 block text-sm text-ink-muted">{detail}</span>}
      </span>
      {figure !== undefined && <span className="shrink-0 text-right font-bold text-ink tabular-nums">{figure}</span>}
    </>
  );
  return (
    <li>
      {href ? (
        <Link href={href} className="flex min-h-(--button-height) items-center gap-3 rounded-xl px-2 py-2.5 transition-colors hover:bg-subtle">
          {body}
          <ArrowRight className="size-4 shrink-0 text-ink-subtle" aria-hidden />
          {srAction && <span className="sr-only">: {srAction}</span>}
        </Link>
      ) : (
        <div className="flex min-h-12 items-center gap-3 px-2 py-2.5">{body}</div>
      )}
    </li>
  );
}

/** « Fermer » at the bottom of a dashboard dialog, after an optional link. */
export function DialogFooter({ onClose, children }: { onClose: () => void; children?: ReactNode }) {
  return (
    <>
      <Button variant="secondary" onClick={onClose}>
        Fermer
      </Button>
      {children}
    </>
  );
}
