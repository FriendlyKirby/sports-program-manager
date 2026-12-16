"use client";

import { useActionState } from "react";
import { Field, FormMessage, SubmitButton, TextAreaField } from "@/components/form-controls";
import { initialFormState, type FormState, type Guardian, type Player } from "@/lib/types";

interface Props {
  action: (prev: FormState, formData: FormData) => Promise<FormState>;
  player?: Player;
  guardian?: Guardian;
  submitLabel: string;
}

export function PlayerForm({ action, player, guardian, submitLabel }: Props) {
  const [state, formAction] = useActionState(action, initialFormState);
  const e = state.fieldErrors ?? {};

  return (
    <form action={formAction} className="space-y-6" noValidate>
      <fieldset className="grid gap-4 sm:grid-cols-3">
        <legend className="mb-2 text-base font-semibold">Player</legend>
        <Field name="first_name" label="First name" required defaultValue={player?.first_name} errors={e.first_name} />
        <Field name="last_name" label="Last name" required defaultValue={player?.last_name} errors={e.last_name} />
        <Field name="age_group" label="Age group" required defaultValue={player?.age_group} errors={e.age_group} hint="e.g. U10" />
      </fieldset>

      <fieldset className="grid gap-4 sm:grid-cols-3">
        <legend className="mb-2 text-base font-semibold">Guardian</legend>
        <Field name="guardian_full_name" label="Full name" required defaultValue={guardian?.full_name} errors={e.guardian_full_name} />
        <Field name="guardian_email" label="Email" type="email" required defaultValue={guardian?.email} errors={e.guardian_email} hint="Siblings share a guardian by email." />
        <Field name="guardian_phone" label="Phone" type="tel" defaultValue={guardian?.phone} errors={e.guardian_phone} />
      </fieldset>

      <fieldset className="grid gap-4 rounded-md border border-amber-300 bg-amber-50 p-4 sm:grid-cols-2">
        <legend className="px-1 text-base font-semibold text-amber-900">Sensitive information (optional)</legend>
        <p className="text-sm text-amber-900 sm:col-span-2">
          Only collect what you need. These fields are never shown in lists and are never available to the AI assistant.
        </p>
        <Field name="date_of_birth" label="Date of birth" type="date" defaultValue={player?.date_of_birth} errors={e.date_of_birth} />
        <TextAreaField name="medical_notes" label="Medical notes" defaultValue={player?.medical_notes} errors={e.medical_notes} hint="e.g. allergies, inhaler. Max 500 characters." />
      </fieldset>

      <FormMessage state={state} />
      <SubmitButton>{submitLabel}</SubmitButton>
    </form>
  );
}
