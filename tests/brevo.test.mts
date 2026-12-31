// The e-mails sent by the server through Brevo: what it receives, and what the office reads when it refuses.
import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { canSendMail, sendMail } from "@/lib/brevo";

const mail = { to: ["nina@auto.fr"], school: "Auto-école Dupont", replyTo: "bureau@auto.fr", subject: "Pièces", body: "Bonjour Nina <3" };
const realFetch = globalThis.fetch;
let calls: Array<{ url: string; key: string | null; body: Record<string, unknown> }>;
const answer = (reply: () => Response) => {
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    calls.push({ url, key: new Headers(init.headers).get("api-key"), body: JSON.parse(init.body as string) });
    return reply();
  }) as typeof fetch;
};

beforeEach(() => {
  calls = [];
  process.env.BREVO_API_KEY = "cle";
  process.env.MAIL_FROM = "envoi@auto.fr";
  answer(() => Response.json({ messageId: "1" }, { status: 201 }));
});
afterEach(() => {
  globalThis.fetch = realFetch;
  delete process.env.BREVO_API_KEY;
  delete process.env.MAIL_FROM;
});

test("le mail part au nom de l'école, avec son tableau et sa pièce jointe", async () => {
  const attachments = [{ name: "liste.pdf", content: "JVBERg==" }];
  assert.equal(await sendMail({ ...mail, html: "<table></table>", attachments }), null);
  assert.deepEqual(calls, [{
    url: "https://api.brevo.com/v3/smtp/email", key: "cle",
    body: {
      sender: { email: "envoi@auto.fr", name: "Auto-école Dupont" }, to: [{ email: "nina@auto.fr" }], replyTo: { email: "bureau@auto.fr", name: "Auto-école Dupont" },
      subject: "Pièces", textContent: "Bonjour Nina <3", htmlContent: "<table></table>", attachment: attachments,
    },
  }]);
});

test("sans tableau, le texte est protégé ; sans adresse de réponse, elle n'est pas envoyée", async () => {
  await sendMail({ ...mail, replyTo: null });
  assert.match(calls[0].body.htmlContent as string, /Bonjour Nina &#60;3/);
  assert.equal("replyTo" in calls[0].body, false);
  assert.equal("attachment" in calls[0].body, false);
});

test("une adresse de démonstration est refusée sans rien envoyer", async () => {
  for (const to of ["nina.petit@exemple.fr", "a@example.com", "b@ecole.test"]) assert.match((await sendMail({ ...mail, to: ["ok@auto.fr", to] }))!, /adresse de démonstration/);
  assert.equal(calls.length, 0);
});

test("un refus donne sa raison, une panne se dit, et sans réglages rien n'est envoyé d'ici", async () => {
  answer(() => Response.json({ code: "unauthorized", message: "Key not found" }, { status: 401 }));
  assert.equal(await sendMail(mail), "Le service d'envoi a refusé l'e-mail (401 : Key not found).");
  answer(() => new Response("panne", { status: 502 }));
  assert.equal(await sendMail(mail), "Le service d'envoi a refusé l'e-mail (502).");
  answer(() => { throw new Error("réseau"); });
  assert.equal(await sendMail(mail), "Le service d'envoi n'a pas répondu.");
  assert.equal(canSendMail(), true);
  delete process.env.MAIL_FROM;
  assert.equal(canSendMail(), false);
});
