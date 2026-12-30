"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

const CHANNEL = "ae.actualiser";

/** Something was signed, refused or opened here: the other tabs of this browser read again at once. */
export function tellOtherTabs() {
  if (typeof BroadcastChannel === "undefined") return;
  const channel = new BroadcastChannel(CHANNEL);
  channel.postMessage(null);
  channel.close();
}

/** Back on this tab, or told by another one: what arrived meanwhile (a deposit, an answer, a signature) shows at once. */
export function RefreshOnReturn() {
  const router = useRouter();
  useEffect(() => {
    const onVisible = () => { if (document.visibilityState === "visible") router.refresh(); };
    const channel = typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel(CHANNEL);
    channel?.addEventListener("message", () => router.refresh());
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      channel?.close();
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [router]);
  return null;
}
