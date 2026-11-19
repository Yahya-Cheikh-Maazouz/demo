"use client";

import { useEffect } from "react";

/**
 * "Télécharger" from the list: opens the print dialog once the document is shown (where
 * "Enregistrer au format PDF" saves it), then drops ?imprimer from the URL so a reload does not
 * print again.
 */
export function AutoPrint({ fileName }: { fileName: string }) {
  useEffect(() => {
    const url = new URL(window.location.href);
    url.searchParams.delete("imprimer");
    window.history.replaceState(window.history.state, "", url);
    const previousTitle = document.title;
    const timer = window.setTimeout(() => {
      document.title = fileName;
      window.addEventListener("afterprint", () => (document.title = previousTitle), { once: true });
      window.print();
    }, 300);
    return () => window.clearTimeout(timer);
  }, [fileName]);
  return null;
}
