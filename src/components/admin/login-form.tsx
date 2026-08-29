"use client";

import { useActionState } from "react";
import { signInAction, type ActionState } from "@/app/admin/actions";
import { ActionFeedback, SubmitButton } from "./form-bits";

const INITIAL: ActionState = {};

export function LoginForm() {
  const [state, action] = useActionState(signInAction, INITIAL);

  return (
    <form action={action} className="card space-y-4 p-6">
      <ActionFeedback state={state} />
      <div>
        <label className="label" htmlFor="email">Email</label>
        <input id="email" name="email" type="email" required autoComplete="username"
               autoFocus className="field" />
      </div>
      <div>
        <label className="label" htmlFor="password">Password</label>
        <input id="password" name="password" type="password" required
               autoComplete="current-password" className="field" />
      </div>
      <SubmitButton className="btn btn-primary w-full py-2.5" pendingLabel="Signing in…">
        Sign in
      </SubmitButton>
    </form>
  );
}
