// Around the API call of a Server Action: refreshes the page after a success, and a failure that is
// not a refusal becomes a message instead of an error page.

import { refresh } from "next/cache";
import { unstable_rethrow } from "next/navigation";

const NO_ANSWER = { ok: false as const, code: "reseau", error: "Le serveur n'a pas répondu. Vérifiez votre connexion puis réessayez." };

export async function answer<R extends { ok: boolean }>(call: () => Promise<R>, refreshed = true): Promise<R | typeof NO_ANSWER> {
  try {
    const result = await call();
    if (refreshed && result.ok) refresh();
    return result;
  } catch (error) {
    unstable_rethrow(error);
    return NO_ANSWER;
  }
}
