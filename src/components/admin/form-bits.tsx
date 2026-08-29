"use client";

import { useFormStatus } from "react-dom";
import type { ActionState } from "@/app/admin/actions";

export function SubmitButton({
  children,
  className = "btn btn-primary",
  pendingLabel,
}: {
  children: React.ReactNode;
  className?: string;
  pendingLabel?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className={className} disabled={pending}>
      {pending ? (pendingLabel ?? "Working…") : children}
    </button>
  );
}

/** Renders whatever the last action attempt returned, if anything. */
export function ActionFeedback({ state }: { state: ActionState }) {
  if (!state.error && !state.ok) return null;
  const error = Boolean(state.error);
  return (
    <p
      className="rounded-md px-3 py-2 text-sm"
      style={{
        backgroundColor: error ? "var(--color-danger-soft)" : "var(--color-positive-soft)",
        color: error ? "var(--color-danger)" : "var(--color-positive)",
      }}
    >
      {state.error ?? state.ok}
    </p>
  );
}
