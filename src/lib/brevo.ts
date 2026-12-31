// E-mails sent by the server itself, through Brevo (https://developers.brevo.com/reference/send-transac-email).
// The schools connect nothing. Two settings, on the server only: BREVO_API_KEY, and MAIL_FROM, an
// address checked in Brevo (« Expéditeurs »). The mail bears the name of the school, and the replies
// go to its own address. Without them, the message opens in the mailbox of the person.

import { plainMailHtml } from "@/lib/request-mail";

export type OutgoingMail = {
  to: string[];
  /** The name the student reads, and where the answer goes. */
  school: string;
  replyTo: string | null;
  subject: string;
  body: string;
  /** The same message with its table; left out, the text alone. */
  html?: string;
  /** `content` in base64. */
  attachments?: { name: string; content: string }[];
};

export const canSendMail = () => Boolean(process.env.BREVO_API_KEY && process.env.MAIL_FROM);

/** The people of the demo and the reserved domains: nothing arrives there, and returned mail gets a Brevo account suspended. */
const UNDELIVERABLE = /@(exemple\.fr|example\.(com|org|net)|[\w.-]+\.(invalid|test|local|example))$/i;

/** An error to show, or null once Brevo accepted the mail: accepted, not yet delivered. */
export async function sendMail({ to, school, replyTo, subject, body, html, attachments }: OutgoingMail): Promise<string | null> {
  const demo = to.find((email) => UNDELIVERABLE.test(email));
  if (demo) return `${demo} est une adresse de démonstration : mettez une vraie adresse e-mail dans la fiche de l'élève.`;
  try {
    const response = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json", "api-key": process.env.BREVO_API_KEY! },
      body: JSON.stringify({
        sender: { email: process.env.MAIL_FROM, name: school.slice(0, 70) },
        to: to.map((email) => ({ email })),
        ...(replyTo && { replyTo: { email: replyTo, name: school.slice(0, 70) } }),
        subject, textContent: body, htmlContent: html ?? plainMailHtml(body),
        ...(attachments && { attachment: attachments }),
      }),
      signal: AbortSignal.timeout(15_000),
    });
    if (response.ok) return null;
    // Its reason tells what to set right: the key, the sender, the address of the server.
    const { message } = (await response.json().catch(() => ({}))) as { message?: string };
    return `Le service d'envoi a refusé l'e-mail (${response.status}${message ? ` : ${message}` : ""}).`;
  } catch {
    return "Le service d'envoi n'a pas répondu.";
  }
}
