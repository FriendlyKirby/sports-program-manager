"use client";

import { useActionState } from "react";
import { Field, FormMessage, SelectField, SubmitButton } from "@/components/form-controls";
import { initialFormState } from "@/lib/types";
import { createPayment } from "./actions";

export function PaymentForm({ players }: { players: { id: string; name: string }[] }) {
  const [state, action] = useActionState(createPayment, initialFormState);
  const e = state.fieldErrors ?? {};
  return (
    <form action={action} className="space-y-4" noValidate>
      <SelectField name="player_id" label="Player" required placeholder="Choose a player" options={players.map((p) => ({ value: p.id, label: p.name }))} errors={e.player_id} />
      <Field name="description" label="Description" required defaultValue="Winter 2027 registration" errors={e.description} />
      <Field name="amount" label="Amount (CAD)" required inputMode="decimal" errors={e.amount} hint="e.g. 185 or 185.50" />
      <FormMessage state={state} />
      <SubmitButton>Add fee</SubmitButton>
    </form>
  );
}
