import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

export interface OutgoingEmail {
  to: string;
  subject: string;
  text: string;
}

export type EmailResult = { status: "sent" | "logged" | "failed"; error?: string };

/**
 * Sends an email through Resend's REST API when RESEND_API_KEY is set.
 * Fallback (no key): nothing leaves the server; the email is written to the
 * email_outbox table with status "logged" and printed to the server console.
 * Either way every email is recorded in email_outbox for auditing.
 *
 * We call the REST endpoint with fetch instead of adding the SDK: it's one
 * request, and it keeps the integration easy to read and to mock.
 */
export async function sendEmail(supabase: SupabaseClient, original: OutgoingEmail): Promise<EmailResult> {
  const apiKey = process.env.RESEND_API_KEY;
  // Safety valve for demos: send everything to one inbox you control instead
  // of the real (fictional) guardian addresses.
  const redirectTo = process.env.EMAIL_REDIRECT_TO;
  const email = redirectTo
    ? { ...original, to: redirectTo, text: `[Demo redirect - originally to ${original.to}]

${original.text}` }
    : original;
  let result: EmailResult;
  let providerMessageId: string | null = null;

  if (!apiKey) {
    console.info(`[email:log] to=${email.to} subject="${email.subject}"`);
    result = { status: "logged" };
  } else {
    try {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          // Resend's free tier can send from onboarding@resend.dev to your own
          // address; verify a domain to email real parents.
          from: process.env.EMAIL_FROM || "Courtside <onboarding@resend.dev>",
          to: [email.to],
          subject: email.subject,
          text: email.text,
        }),
        signal: AbortSignal.timeout(10_000),
      });
      const body = (await res.json().catch(() => ({}))) as { id?: string; message?: string };
      if (res.ok) {
        providerMessageId = body.id ?? null;
        result = { status: "sent" };
      } else {
        result = { status: "failed", error: body.message ?? `Resend returned HTTP ${res.status}` };
      }
    } catch (err) {
      result = { status: "failed", error: err instanceof Error ? err.message : "Network error" };
    }
  }

  const { error } = await supabase.from("email_outbox").insert({
    to_email: email.to,
    subject: email.subject,
    body: email.text,
    provider: apiKey ? "resend" : "log",
    status: result.status,
    provider_message_id: providerMessageId,
    error: result.error ?? null,
  });
  if (error) console.error("[email] could not write outbox row:", error.message);

  return result;
}
