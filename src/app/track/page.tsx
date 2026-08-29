import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";
import { Notice } from "@/components/ui";
import { prisma } from "@/lib/db";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { getSettings } from "@/lib/settings";

export const metadata: Metadata = { title: "Track an order" };

async function lookup(formData: FormData) {
  "use server";

  const limit = rateLimit(`track:${clientIp(await headers())}`, 12, 600);
  if (!limit.allowed) {
    redirect("/track?error=throttled");
  }

  const reference = String(formData.get("reference") ?? "").trim().toUpperCase();
  const email = String(formData.get("email") ?? "").trim().toLowerCase();

  if (!reference || !email) redirect("/track?error=missing");

  // Both must match. The reference alone is not enough to open someone's order.
  const order = await prisma.order.findFirst({
    where: { reference, customerEmail: email },
    select: { publicToken: true },
  });

  if (!order) redirect("/track?error=notfound");
  redirect(`/track/${order.publicToken}`);
}

const MESSAGES: Record<string, string> = {
  missing: "Please give us both the order reference and the email address you used.",
  notfound:
    "We could not find an order with that reference and email address. Check both, or use the link from your confirmation email.",
  throttled: "Too many lookups from this connection. Please wait a few minutes.",
};

// Live operator data: never prerender or cache it.
export const dynamic = "force-dynamic";

export default async function TrackLookupPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const [settings, { error }] = await Promise.all([getSettings(), searchParams]);

  return (
    <>
      <SiteHeader shopName={settings.shopName} />

      <main className="mx-auto max-w-md px-4 py-16 sm:px-6">
        <h1 className="text-2xl font-semibold tracking-tight">Track an order</h1>
        <p className="mt-2 text-sm" style={{ color: "var(--color-ink-muted)" }}>
          The quickest way in is the link from your confirmation email. Otherwise, enter your
          reference and the email you ordered with.
        </p>

        {error && MESSAGES[error] && (
          <div className="mt-5">
            <Notice tone="danger">{MESSAGES[error]}</Notice>
          </div>
        )}

        <form action={lookup} className="card mt-6 space-y-4 p-5">
          <div>
            <label className="label" htmlFor="reference">Order reference</label>
            <input
              id="reference"
              name="reference"
              required
              placeholder="MP-XXXXXX"
              autoCapitalize="characters"
              className="field tabular uppercase"
            />
          </div>
          <div>
            <label className="label" htmlFor="email">Email address</label>
            <input
              id="email"
              name="email"
              type="email"
              required
              autoComplete="email"
              className="field"
            />
          </div>
          <button type="submit" className="btn btn-primary w-full py-2.5">
            Find my order
          </button>
        </form>
      </main>

      <SiteFooter shopName={settings.shopName} />
    </>
  );
}
