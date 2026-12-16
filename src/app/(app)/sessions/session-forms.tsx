"use client";

import { useActionState } from "react";
import { Field, FormMessage, SelectField, SubmitButton } from "@/components/form-controls";
import { initialFormState, type AttendanceStatus } from "@/lib/types";
import { createSession, saveAttendance } from "./actions";

export function CreateSessionForm({ teams }: { teams: { id: string; name: string }[] }) {
  const [state, action] = useActionState(createSession, initialFormState);
  const e = state.fieldErrors ?? {};
  return (
    <form action={action} className="space-y-4" noValidate>
      <SelectField name="team_id" label="Team" required placeholder="Choose a team" options={teams.map((t) => ({ value: t.id, label: t.name }))} errors={e.team_id} />
      <SelectField
        name="kind"
        label="Type"
        required
        defaultValue="practice"
        options={[
          { value: "practice", label: "Practice" },
          { value: "game", label: "Game" },
        ]}
        errors={e.kind}
      />
      <Field name="title" label="Title" required errors={e.title} hint='e.g. "Hawks practice"' />
      <Field name="starts_at" label="Starts" type="datetime-local" required errors={e.starts_at} hint="Mississauga (Eastern) time" />
      <Field name="ends_at" label="Ends" type="datetime-local" required errors={e.ends_at} />
      <Field name="location" label="Location" required errors={e.location} />
      <FormMessage state={state} />
      <SubmitButton>Create session</SubmitButton>
    </form>
  );
}

const STATUSES: { value: AttendanceStatus; label: string }[] = [
  { value: "present", label: "Present" },
  { value: "absent", label: "Absent" },
  { value: "excused", label: "Excused" },
];

export function AttendanceForm({
  sessionId,
  players,
}: {
  sessionId: string;
  players: { id: string; name: string; status: AttendanceStatus | null }[];
}) {
  const [state, action] = useActionState(saveAttendance, initialFormState);
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="session_id" value={sessionId} />
      {players.map((p) => (
        // One radio group per player; the legend gives each group its accessible name.
        <fieldset key={p.id} className="flex flex-wrap items-center gap-4 border-b border-slate-100 pb-3">
          <legend className="float-left w-48 text-sm font-medium">{p.name}</legend>
          {STATUSES.map((s) => (
            <label key={s.value} className="flex items-center gap-1.5 text-sm">
              <input type="radio" name={`status:${p.id}`} value={s.value} defaultChecked={p.status === s.value} />
              {s.label}
            </label>
          ))}
        </fieldset>
      ))}
      <FormMessage state={state} />
      <SubmitButton>Save attendance</SubmitButton>
    </form>
  );
}
