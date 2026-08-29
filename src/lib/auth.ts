import { cookies } from "next/headers";
import { prisma } from "@/lib/db";
import { isSecureRequest } from "@/lib/base-url";
import {
  createSessionToken,
  readSessionToken as readSessionTokenImpl,
} from "@/lib/session";

const SESSION_COOKIE = "mp_session";
const SESSION_TTL_SECONDS = 60 * 60 * 12;

export { hashPassword, verifyPassword } from "@/lib/password";
export {
  createSessionToken,
  readSessionToken,
  generateReference,
  generatePublicToken,
} from "@/lib/session";
export type { SessionPayload } from "@/lib/session";

export async function startSession(user: { id: string; email: string }): Promise<void> {
  const token = createSessionToken({
    sub: user.id,
    email: user.email,
    exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS,
  });

  const store = await cookies();
  store.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    // Tied to the request scheme, not NODE_ENV: a secure cookie on a
    // plain-HTTP deployment is never sent back, and login just silently fails.
    secure: await isSecureRequest(),
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  });
}

export async function endSession(): Promise<void> {
  (await cookies()).delete(SESSION_COOKIE);
}

/** The signed-in admin, or null. Re-checks the DB so deactivating a user bites immediately. */
export async function getCurrentAdmin() {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;

  const payload = readSessionTokenImpl(token);
  if (!payload) return null;

  const user = await prisma.adminUser.findUnique({ where: { id: payload.sub } });
  return user?.active ? user : null;
}

export async function requireAdmin() {
  const admin = await getCurrentAdmin();
  if (!admin) throw new Error("UNAUTHORIZED");
  return admin;
}

export const SESSION_COOKIE_NAME = SESSION_COOKIE;
