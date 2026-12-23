"use client";

import { useState } from "react";
import { Send } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { inputStyles } from "@/components/ui/field";
import { useRun } from "@/features/relances/ui";
import { cn } from "@/lib/cn";
import { sendParentMessageAction } from "./actions";

export function ParentMessageForm({ childId }: { childId: string }) {
  const [body, setBody] = useState("");
  const { pending, error, run } = useRun();
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        run(() => sendParentMessageAction(childId, body), () => setBody(""));
      }}
      className="space-y-3"
    >
      <label className="block text-sm font-semibold text-ink">Votre message
        <textarea value={body} onChange={(e) => setBody(e.target.value)} maxLength={2000} rows={4} required className={cn(inputStyles, "mt-1.5 h-auto max-w-none py-2.5 font-normal")} />
      </label>
      {error && <Alert tone="danger">{error}</Alert>}
      <Button type="submit" disabled={pending || !body.trim()} icon={<Send className="size-4" aria-hidden />}>{pending ? "Envoi…" : "Envoyer à l’auto-école"}</Button>
    </form>
  );
}
