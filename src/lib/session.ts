import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { env } from "@/lib/env";

// Kept free of next/headers so the token format can be exercised directly.

export interface SessionPayload {
  sub: string;
  email: string;
  /** Unix seconds. */
  exp: number;
}

function sign(data: string): string {
  return createHmac("sha256", env.appSecret).update(data).digest("base64url");
}

/** `<base64url payload>.<hmac>`. Stateless: no server-side session store. */
export function createSessionToken(payload: SessionPayload): string {
  const body = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  return `${body}.${sign(body)}`;
}

/** Returns null for anything tampered with, malformed, or expired. */
export function readSessionToken(token: string): SessionPayload | null {
  const [body, signature] = token.split(".");
  if (!body || !signature) return null;

  const expected = Buffer.from(sign(body), "utf8");
  const provided = Buffer.from(signature, "utf8");
  if (expected.length !== provided.length || !timingSafeEqual(expected, provided)) {
    return null;
  }

  try {
    const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as SessionPayload;
    if (typeof payload.exp !== "number" || payload.exp * 1000 < Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}

/** Order reference shown to humans, e.g. MP-7QK3ZX. */
export function generateReference(): string {
  // No I, O, 0 or 1, so it survives being read aloud down a phone.
  const alphabet = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
  const bytes = randomBytes(6);
  let out = "";
  for (const byte of bytes) out += alphabet[byte % alphabet.length];
  return `MP-${out}`;
}

/** Secret in the tracking URL. Long enough that guessing is not a threat. */
export function generatePublicToken(): string {
  return randomBytes(24).toString("base64url");
}
