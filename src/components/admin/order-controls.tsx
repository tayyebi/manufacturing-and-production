"use client";

import { useActionState } from "react";
import type { OrderStatus } from "@prisma/client";
import {
  addNoteAction,
  changeStatusAction,
  setOverrideAction,
  type ActionState,
} from "@/app/admin/actions";
import { ActionFeedback, SubmitButton } from "./form-bits";

const INITIAL: ActionState = {};

export function StatusForm({
  orderId,
  options,
  labels,
}: {
  orderId: string;
  options: OrderStatus[];
  labels: Record<string, string>;
}) {
  const [state, action] = useActionState(changeStatusAction, INITIAL);

  if (options.length === 0) {
    return (
      <p className="text-sm" style={{ color: "var(--color-ink-muted)" }}>
        This order has reached a final state. Nothing further to do.
      </p>
    );
  }

  return (
    <form action={action} className="space-y-3">
      <ActionFeedback state={state} />
      <input type="hidden" name="orderId" value={orderId} />
      <div>
        <label className="label" htmlFor="status">Move to</label>
        <select id="status" name="status" className="field" defaultValue={options[0]}>
          {options.map((option) => (
            <option key={option} value={option}>{labels[option]}</option>
          ))}
        </select>
      </div>
      <div>
        <label className="label" htmlFor="message">Message (optional)</label>
        <textarea
          id="message"
          name="message"
          rows={2}
          className="field resize-y"
          placeholder="Leave blank to use the standard wording for that status."
        />
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="notify" defaultChecked />
        Email the customer
      </label>
      <SubmitButton className="btn btn-primary w-full" pendingLabel="Updating…">
        Update status
      </SubmitButton>
    </form>
  );
}

export function NoteForm({ orderId }: { orderId: string }) {
  const [state, action] = useActionState(addNoteAction, INITIAL);

  return (
    <form action={action} className="space-y-3">
      <ActionFeedback state={state} />
      <input type="hidden" name="orderId" value={orderId} />
      <textarea
        name="message"
        rows={3}
        required
        className="field resize-y"
        placeholder="What happened, what you tried, what needs doing next."
      />
      <div className="flex items-center justify-between gap-3">
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="customerVisible" />
          Show to the customer
        </label>
        <SubmitButton className="btn btn-secondary" pendingLabel="Saving…">
          Add note
        </SubmitButton>
      </div>
    </form>
  );
}

export function OverrideForm({
  itemId,
  orderId,
  currentMajor,
  currency,
}: {
  itemId: string;
  orderId: string;
  currentMajor: string | null;
  currency: string;
}) {
  const [state, action] = useActionState(setOverrideAction, INITIAL);

  return (
    <form action={action} className="flex flex-wrap items-end gap-2">
      <input type="hidden" name="itemId" value={itemId} />
      <input type="hidden" name="orderId" value={orderId} />
      <div className="w-36">
        <label className="label" htmlFor={`price-${itemId}`}>
          Manual price ({currency})
        </label>
        <input
          id={`price-${itemId}`}
          name="price"
          type="text"
          inputMode="decimal"
          defaultValue={currentMajor ?? ""}
          placeholder="calculated"
          className="field tabular"
        />
      </div>
      <SubmitButton className="btn btn-secondary" pendingLabel="Saving…">Set</SubmitButton>
      {(state.error || state.ok) && (
        <p
          className="w-full text-xs"
          style={{ color: state.error ? "var(--color-danger)" : "var(--color-positive)" }}
        >
          {state.error ?? state.ok}
        </p>
      )}
    </form>
  );
}
