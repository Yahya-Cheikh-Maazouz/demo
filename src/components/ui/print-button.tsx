"use client";

import type { ComponentProps } from "react";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";

type PrintButtonProps = { fileName: string; label?: string; printScope?: "annex" | "amendments" } & Pick<ComponentProps<typeof Button>, "className" | "variant" | "icon">;

/**
 * Opens the print dialog, where "Enregistrer au format PDF" saves the document.
 * The document title becomes the suggested file name for the time of the dialog.
 */
export function PrintButton({ fileName, label = "Télécharger en PDF", icon = <Download className="size-4" aria-hidden />, printScope, ...button }: PrintButtonProps) {
  function print() {
    const previousTitle = document.title;
    const previousScope = document.documentElement.dataset.contractPrintScope;
    document.title = fileName;
    if (printScope) document.documentElement.dataset.contractPrintScope = printScope;
    else delete document.documentElement.dataset.contractPrintScope;
    window.addEventListener(
      "afterprint",
      () => {
        document.title = previousTitle;
        if (previousScope) document.documentElement.dataset.contractPrintScope = previousScope;
        else delete document.documentElement.dataset.contractPrintScope;
      },
      { once: true },
    );
    window.print();
  }

  return (
    <Button {...button} onClick={print} icon={icon}>
      {label}
    </Button>
  );
}
