import { headers } from "next/headers";

/**
 * The origin this deployment is actually reached on, used to build tracking
 * links in email.
 *
 * `APP_URL` wins when set, and setting it is recommended in production: it is
 * the only way to pin the origin. When it is not set we fall back to the
 * forwarded host, which lets one image serve any domain without a rebuild.
 *
 * The fallback trusts a request header, so it is deliberately second choice --
 * a forged Host on an order placed with someone else's email address would put
 * an attacker's domain into that person's confirmation link. Behind a proxy you
 * control that header is rewritten and safe; if you serve untrusted traffic
 * directly, set APP_URL.
 */
export async function publicBaseUrl(): Promise<string> {
  const configured = process.env.APP_URL?.trim();
  if (configured) return stripTrailingSlash(configured);

  try {
    const requestHeaders = await headers();
    // x-forwarded-host carries the original Host when a proxy is in front.
    const host = firstValue(requestHeaders.get("x-forwarded-host"))
      ?? requestHeaders.get("host");

    if (host) {
      const proto = firstValue(requestHeaders.get("x-forwarded-proto")) ?? "http";
      return stripTrailingSlash(`${proto}://${host}`);
    }
  } catch {
    // No request context -- a cron script, or a background job.
  }

  return "http://localhost:3000";
}

/**
 * Whether this request arrived over HTTPS, so session cookies can be marked
 * `secure` on any HTTPS deployment and left unmarked on a plain-HTTP one --
 * where a secure cookie would simply never come back and login would appear to
 * silently fail.
 */
export async function isSecureRequest(): Promise<boolean> {
  const configured = process.env.APP_URL?.trim();
  if (configured) return configured.startsWith("https://");

  try {
    const requestHeaders = await headers();
    return firstValue(requestHeaders.get("x-forwarded-proto")) === "https";
  } catch {
    return process.env.NODE_ENV === "production";
  }
}

/** Proxies may append rather than replace, giving "https, http". Take the first. */
function firstValue(header: string | null): string | null {
  if (!header) return null;
  const value = header.split(",")[0].trim();
  return value.length > 0 ? value : null;
}

function stripTrailingSlash(url: string): string {
  return url.replace(/\/$/, "");
}
