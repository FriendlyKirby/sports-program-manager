import { z } from "zod";
import { endsAfterStart, isLocalDateTime } from "./time";

// Shared input validation for server actions and route handlers. Forms post
// strings, so optional fields arrive as "" and are normalised to null here.

const requiredText = (label: string, max: number) =>
  z.string({ error: `${label} is required` }).trim().min(1, `${label} is required`).max(max, `${label} is too long`);

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Must be ${max} characters or fewer`)
    .optional()
    .transform((v) => (v ? v : null));

const ageGroup = z
  .string()
  .trim()
  .regex(/^U\d{1,2}$/, "Use a format like U10");

const localDateTime = (label: string) =>
  z.string().refine(isLocalDateTime, `${label} must be a valid date and time`);

export const uuid = z.uuid("Invalid id");

export const loginSchema = z.object({
  email: z.email("Enter a valid email"),
  password: z.string().min(6, "Password must be at least 6 characters"),
});

export const playerSchema = z.object({
  first_name: requiredText("First name", 60),
  last_name: requiredText("Last name", 60),
  age_group: ageGroup,
  // SENSITIVE fields: optional, never required to register a player.
  date_of_birth: z
    .string()
    .optional()
    .transform((v) => (v ? v : null))
    .pipe(z.iso.date("Use YYYY-MM-DD").nullable()),
  medical_notes: optionalText(500),
  guardian_full_name: requiredText("Guardian name", 100),
  guardian_email: z.email("Enter a valid guardian email").transform((v) => v.toLowerCase()),
  guardian_phone: optionalText(30),
});
export type PlayerInput = z.infer<typeof playerSchema>;

export const teamSchema = z.object({
  name: requiredText("Team name", 60),
  age_group: ageGroup,
  season: requiredText("Season", 40),
  coach_name: optionalText(80),
});

export const rosterAddSchema = z.object({
  team_id: uuid,
  player_id: uuid,
  jersey_number: z
    .string()
    .optional()
    .transform((v) => (v ? Number(v) : null))
    .pipe(z.number().int().min(0).max(99, "Jersey numbers go up to 99").nullable()),
});

export const sessionSchema = z
  .object({
    team_id: uuid,
    kind: z.enum(["practice", "game"], { error: "Choose practice or game" }),
    title: requiredText("Title", 100),
    starts_at: localDateTime("Start"),
    ends_at: localDateTime("End"),
    location: requiredText("Location", 120),
  })
  .refine((s) => endsAfterStart(s.starts_at, s.ends_at), {
    message: "End must be after start",
    path: ["ends_at"],
  });

export const attendanceSchema = z.object({
  session_id: uuid,
  records: z
    .array(z.object({ player_id: uuid, status: z.enum(["present", "absent", "excused"]) }))
    .min(1, "Mark at least one player"),
});

/** Attendance radios are named "status:<player_id>"; turn them into records. */
export function parseAttendanceForm(formData: FormData) {
  const records: { player_id: string; status: string }[] = [];
  for (const [key, value] of formData.entries()) {
    if (key.startsWith("status:")) records.push({ player_id: key.slice(7), status: String(value) });
  }
  return attendanceSchema.safeParse({ session_id: formData.get("session_id"), records });
}

export const paymentSchema = z.object({
  player_id: uuid,
  description: requiredText("Description", 120),
  // Staff type dollars ("185" or "185.50"); we store integer cents to avoid
  // floating-point money bugs.
  amount: z
    .string()
    .trim()
    .regex(/^\d{1,4}(\.\d{1,2})?$/, "Enter an amount like 185 or 185.50")
    .transform((v) => Math.round(Number(v) * 100))
    .pipe(z.number().int().min(100, "Minimum is $1.00").max(500000, "Maximum is $5,000")),
});

/** FormData -> plain object (string values only) for Zod. */
export function formToObject(formData: FormData): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of formData.entries()) {
    if (typeof value === "string") out[key] = value;
  }
  return out;
}

/** Field errors keyed by field name, for accessible inline error messages. */
export function fieldErrors(error: z.ZodError): Record<string, string[] | undefined> {
  return z.flattenError(error).fieldErrors as Record<string, string[] | undefined>;
}
