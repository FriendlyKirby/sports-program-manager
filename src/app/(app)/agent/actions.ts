"use server";

import { revalidatePath } from "next/cache";
import { requireStaff } from "@/lib/auth";
import { decidePendingAction, type Decision } from "@/lib/agent/approval";
import { uuid } from "@/lib/validators";
import type { FormState } from "@/lib/types";

// Used with useActionState; the (prevState, formData) arguments it appends aren't needed.
export async function decideAction(actionId: string, decision: Decision): Promise<FormState> {
  const { supabase, user } = await requireStaff();
  if (!uuid.safeParse(actionId).success || !["approve", "reject"].includes(decision)) {
    return { ok: false, message: "Invalid request." };
  }
  const result = await decidePendingAction({ supabase, userId: user.id }, actionId, decision);
  revalidatePath("/agent");
  revalidatePath("/sessions");
  return result;
}
