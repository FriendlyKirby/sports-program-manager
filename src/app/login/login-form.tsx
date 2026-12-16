"use client";

import { useActionState } from "react";
import { Field, FormMessage, SubmitButton } from "@/components/form-controls";
import { initialFormState } from "@/lib/types";
import { signIn } from "./actions";

export function LoginForm() {
  const [state, action] = useActionState(signIn, initialFormState);
  return (
    <form action={action} className="space-y-4" noValidate>
      <Field name="email" label="Email" type="email" autoComplete="email" required errors={state.fieldErrors?.email} />
      <Field
        name="password"
        label="Password"
        type="password"
        autoComplete="current-password"
        required
        errors={state.fieldErrors?.password}
      />
      <FormMessage state={state} />
      <SubmitButton pendingText="Signing in...">Sign in</SubmitButton>
    </form>
  );
}
