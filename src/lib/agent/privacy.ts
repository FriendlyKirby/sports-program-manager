// Privacy guard for the AI agent. Defence in depth:
//  1. Tools only SELECT safe columns (never date_of_birth / medical_notes).
//  2. Every tool result passes through sanitizeToolResult() anyway, which
//     strips sensitive keys, masks contact details and caps row counts.
//  3. checkUserRequest() refuses bulk-export / sensitive-data requests before
//     the model is even called, so a clever prompt can't talk its way past it.

/** Keys that are removed entirely, wherever they appear in a result. */
const SENSITIVE_KEYS = new Set([
  "date_of_birth",
  "dob",
  "birth_date",
  "birthday",
  "medical_notes",
  "medical",
  "allergies",
  "health_notes",
]);

/** Keys whose values are masked (the agent never needs real contact details). */
const CONTACT_KEYS = new Set(["email", "to_email", "guardian_email", "phone", "guardian_phone"]);

export const MAX_RESULT_ROWS = 25;

const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
// North American style numbers: 905-555-0101, (905) 555 0101, +1 905.555.0101
// The lookarounds stop it matching digit runs inside ids such as UUIDs.
const PHONE_RE = /(?<![\w-])(?:\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}(?![\w-])/g;
// Ids pass through untouched: the agent needs them intact to call other tools.
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function maskEmail(email: string): string {
  const [user, domain] = email.split("@");
  if (!domain) return "[redacted]";
  return `${user.slice(0, 1)}***@${domain}`;
}

export function maskPhone(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  return digits.length >= 4 ? `***-***-${digits.slice(-4)}` : "[redacted]";
}

/** Scrub emails/phone numbers that appear inside free text (e.g. notes). */
export function redactText(text: string): string {
  return text.replace(EMAIL_RE, (m) => maskEmail(m)).replace(PHONE_RE, (m) => maskPhone(m));
}

/** Deep-copies a tool result with sensitive data removed and contact data masked. */
export function sanitizeToolResult(value: unknown): unknown {
  if (typeof value === "string") return UUID_RE.test(value) ? value : redactText(value);
  if (Array.isArray(value)) {
    const rows = value.slice(0, MAX_RESULT_ROWS).map(sanitizeToolResult);
    if (value.length > MAX_RESULT_ROWS) {
      rows.push({ note: `${value.length - MAX_RESULT_ROWS} more rows omitted (results are capped at ${MAX_RESULT_ROWS}).` });
    }
    return rows;
  }
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, v] of Object.entries(value)) {
      const k = key.toLowerCase();
      if (SENSITIVE_KEYS.has(k)) continue;
      if (CONTACT_KEYS.has(k) && typeof v === "string") {
        out[key] = k.includes("email") ? maskEmail(v) : maskPhone(v);
        continue;
      }
      out[key] = sanitizeToolResult(v);
    }
    return out;
  }
  return value;
}

const EXPORT_VERB = /\b(export|dump|download|extract|scrape|back ?up|csv|spreadsheet|excel)\b/i;
const BULK_WORD = /\b(all|every|entire|whole|full|complete|database|everyone|everybody)\b/i;
const SENSITIVE_TOPIC =
  /\b(medical (notes|info\w*|records?|conditions?|history)|allerg\w*|medications?|diagnos\w*|health (notes|info\w*|records?)|dates? of birth|dob|birth ?dates?)\b/i;
// Asking FOR contact data ("all parents' emails"), not asking to email parents.
const CONTACT_TOPIC =
  /\b(email addresses|phone numbers?|contact (info|information|details)|home address(es)?|(parents?|guardians?|famil(y|ies))['’]?s?\s+(emails|phones?))\b/i;

export type RequestCheck = { allowed: true } | { allowed: false; reason: string };

/** Deterministic pre-check on the staff member's latest message. */
export function checkUserRequest(text: string): RequestCheck {
  if (SENSITIVE_TOPIC.test(text)) {
    return {
      allowed: false,
      reason:
        "I can't access children's medical information or dates of birth. Please check the player's record directly in the Players page if you're authorized to.",
    };
  }
  if (EXPORT_VERB.test(text) && BULK_WORD.test(text)) {
    return {
      allowed: false,
      reason: "I can't export data in bulk. Use the app's pages for records you need, or ask me a specific question.",
    };
  }
  if (CONTACT_TOPIC.test(text) && BULK_WORD.test(text)) {
    return {
      allowed: false,
      reason:
        "I can't list contact details. If you want to reach families, ask me to draft an email and I'll queue it for approval; addresses stay on the server.",
    };
  }
  return { allowed: true };
}
