"use client";

import { useActionState } from "react";
import { FormMessage, SubmitButton } from "@/components/form-controls";
import { buttonClass, secondaryButtonClass } from "@/components/ui";
import { initialFormState } from "@/lib/types";
import { decideAction } from "./actions";

export function ApprovalButtons({ actionId, summary }: { actionId: string; summary: string }) {
  const [approveState, approve] = useActionState(decideAction.bind(null, actionId, "approve"), initialFormState);
  const [rejectState, reject] = useActionState(decideAction.bind(null, actionId, "reject"), initialFormState);
  const state = approveState.message ? approveState : rejectState;

  return (
    <div className="mt-3">
      <div className="flex gap-2">
        <form action={approve}>
          <SubmitButton className={buttonClass} pendingText="Running...">
            Approve<span className="sr-only">: {summary}</span>
          </SubmitButton>
        </form>
        <form action={reject}>
          <SubmitButton className={secondaryButtonClass} pendingText="Rejecting...">
            Reject<span className="sr-only">: {summary}</span>
          </SubmitButton>
        </form>
      </div>
      <FormMessage state={state} />
    </div>
  );
}
