"use client";

import type { ReactNode } from "react";
import { useFormStatus } from "react-dom";
import type { FormState } from "@/lib/types";
import { buttonClass } from "./ui";

// Accessible form building blocks: every input has a <label>, errors are
// linked with aria-describedby and flagged with aria-invalid, and the overall
// result is announced through a live region.

const inputClass =
  "mt-1 block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm shadow-sm aria-[invalid=true]:border-red-500";

interface BaseProps {
  name: string;
  label: string;
  errors?: string[];
  hint?: string;
  required?: boolean;
}

function describedBy(name: string, errors?: string[], hint?: string) {
  const ids = [hint ? `${name}-hint` : null, errors?.length ? `${name}-error` : null].filter(Boolean);
  return ids.length ? ids.join(" ") : undefined;
}

function FieldMessages({ name, errors, hint }: { name: string; errors?: string[]; hint?: string }) {
  return (
    <>
      {hint && (
        <p id={`${name}-hint`} className="mt-1 text-xs text-slate-500">
          {hint}
        </p>
      )}
      {errors?.length ? (
        <p id={`${name}-error`} className="mt-1 text-xs text-red-700">
          {errors[0]}
        </p>
      ) : null}
    </>
  );
}

function LabelText({ label, required }: { label: string; required?: boolean }) {
  return (
    <span className="text-sm font-medium text-slate-800">
      {label}
      {required && <span aria-hidden="true"> *</span>}
    </span>
  );
}

export function Field({
  name,
  label,
  errors,
  hint,
  required,
  type = "text",
  defaultValue,
  ...rest
}: BaseProps & {
  type?: string;
  defaultValue?: string | number | null;
  autoComplete?: string;
  inputMode?: "decimal" | "numeric" | "text" | "email" | "tel";
  min?: string;
  max?: string;
}) {
  return (
    <div>
      <label htmlFor={name}>
        <LabelText label={label} required={required} />
      </label>
      <input
        id={name}
        name={name}
        type={type}
        required={required}
        defaultValue={defaultValue ?? undefined}
        aria-invalid={errors?.length ? true : undefined}
        aria-describedby={describedBy(name, errors, hint)}
        className={inputClass}
        {...rest}
      />
      <FieldMessages name={name} errors={errors} hint={hint} />
    </div>
  );
}

export function TextAreaField({ name, label, errors, hint, required, defaultValue }: BaseProps & { defaultValue?: string | null }) {
  return (
    <div>
      <label htmlFor={name}>
        <LabelText label={label} required={required} />
      </label>
      <textarea
        id={name}
        name={name}
        rows={3}
        required={required}
        defaultValue={defaultValue ?? undefined}
        aria-invalid={errors?.length ? true : undefined}
        aria-describedby={describedBy(name, errors, hint)}
        className={inputClass}
      />
      <FieldMessages name={name} errors={errors} hint={hint} />
    </div>
  );
}

export function SelectField({
  name,
  label,
  errors,
  hint,
  required,
  defaultValue,
  options,
  placeholder,
}: BaseProps & { defaultValue?: string; options: { value: string; label: string }[]; placeholder?: string }) {
  return (
    <div>
      <label htmlFor={name}>
        <LabelText label={label} required={required} />
      </label>
      <select
        id={name}
        name={name}
        required={required}
        defaultValue={defaultValue ?? ""}
        aria-invalid={errors?.length ? true : undefined}
        aria-describedby={describedBy(name, errors, hint)}
        className={inputClass}
      >
        {placeholder && (
          <option value="" disabled>
            {placeholder}
          </option>
        )}
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <FieldMessages name={name} errors={errors} hint={hint} />
    </div>
  );
}

export function SubmitButton({ children, pendingText = "Saving...", className = buttonClass }: { children: ReactNode; pendingText?: string; className?: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} aria-disabled={pending} className={className}>
      {pending ? pendingText : children}
    </button>
  );
}

/** Announces the result of a form submission to screen readers. */
export function FormMessage({ state }: { state: FormState }) {
  return (
    <div aria-live="polite" className="min-h-5 text-sm">
      {state.message && <p className={state.ok ? "text-green-700" : "text-red-700"}>{state.message}</p>}
    </div>
  );
}
