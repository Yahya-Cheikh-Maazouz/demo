"use client";

import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";

/** « Imprimer »: the print dialog (« Enregistrer au format PDF » saves it), the slip's name as file name. */
export function PrintSlipButton({ fileName }: { fileName: string }) {
  function print() {
    const previousTitle = document.title;
    document.title = fileName;
    window.addEventListener("afterprint", () => (document.title = previousTitle), { once: true });
    window.print();
  }
  return (
    <Button onClick={print} className="w-full sm:w-auto" icon={<Printer className="size-4" aria-hidden />}>
      Imprimer
    </Button>
  );
}
