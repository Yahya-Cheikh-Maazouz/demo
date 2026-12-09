"use client";

import type { ComponentProps } from "react";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";

type PrintButtonProps = { fileName: string; label?: string } & Pick<ComponentProps<typeof Button>, "className" | "variant" | "size" | "icon">;

/**
 * Opens the print dialog, where "Enregistrer au format PDF" saves the document.
 * The document title becomes the suggested file name for the time of the dialog.
 */
export function PrintButton({ fileName, label = "Télécharger en PDF", icon = <Download className="size-4" aria-hidden />, ...button }: PrintButtonProps) {
  function print() {
    const previousTitle = document.title;
    document.title = fileName;
    window.addEventListener("afterprint", () => (document.title = previousTitle), { once: true });
    window.print();
  }

  return (
    <Button {...button} onClick={print} icon={icon}>
      {label}
    </Button>
  );
}
