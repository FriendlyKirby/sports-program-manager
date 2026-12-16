"use client";

import { useActionState } from "react";
import { Field, FormMessage, SelectField, SubmitButton } from "@/components/form-controls";
import { initialFormState } from "@/lib/types";
import { addToRoster, createTeam } from "./actions";

export function CreateTeamForm() {
  const [state, action] = useActionState(createTeam, initialFormState);
  const e = state.fieldErrors ?? {};
  return (
    <form action={action} className="space-y-4" noValidate>
      <Field name="name" label="Team name" required errors={e.name} />
      <Field name="age_group" label="Age group" required errors={e.age_group} hint="e.g. U12" />
      <Field name="season" label="Season" required errors={e.season} hint="e.g. Winter 2027" />
      <Field name="coach_name" label="Coach" errors={e.coach_name} />
      <FormMessage state={state} />
      <SubmitButton>Create team</SubmitButton>
    </form>
  );
}

export function AddToRosterForm({ teamId, players }: { teamId: string; players: { id: string; name: string }[] }) {
  const [state, action] = useActionState(addToRoster, initialFormState);
  const e = state.fieldErrors ?? {};
  return (
    <form action={action} className="space-y-4" noValidate>
      <input type="hidden" name="team_id" value={teamId} />
      <SelectField
        name="player_id"
        label="Player"
        required
        placeholder="Choose a player"
        options={players.map((p) => ({ value: p.id, label: p.name }))}
        errors={e.player_id}
      />
      <Field name="jersey_number" label="Jersey number" type="number" min="0" max="99" errors={e.jersey_number} />
      <FormMessage state={state} />
      <SubmitButton pendingText="Adding...">Add to roster</SubmitButton>
    </form>
  );
}
