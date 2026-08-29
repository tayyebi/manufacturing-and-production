"use client";

import { useActionState } from "react";
import { recalculateOpenOrdersAction, type ActionState } from "@/app/admin/actions";
import { ActionFeedback, SubmitButton } from "./form-bits";

const INITIAL: ActionState = {};

export function RecalculateForm() {
  const [state, action] = useActionState(recalculateOpenOrdersAction, INITIAL);

  return (
    <form action={action} className="mt-4 flex items-center gap-3">
      <SubmitButton className="btn btn-secondary" pendingLabel="Recalculating…">
        Recalculate
      </SubmitButton>
      <ActionFeedback state={state} />
    </form>
  );
}
