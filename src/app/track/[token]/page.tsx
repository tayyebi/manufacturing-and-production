import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { StatusBadge, StatusRail } from "@/components/order-status";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";
import { Notice } from "@/components/ui";
import { prisma } from "@/lib/db";
import { formatMoney } from "@/lib/money";
import { effectiveLineTotal } from "@/lib/orders";
import { getSettings } from "@/lib/settings";

export const metadata: Metadata = { title: "Order status", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function TrackPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ placed?: string }>;
}) {
  const { token } = await params;
  const { placed } = await searchParams;

  const [settings, order] = await Promise.all([
    getSettings(),
    prisma.order.findUnique({
      where: { publicToken: token },
      include: {
        items: { include: { file: true, material: true, process: true }, orderBy: { createdAt: "asc" } },
        // Internal notes and operator chatter never leave the admin panel.
        events: { where: { customerVisible: true }, orderBy: { createdAt: "desc" } },
      },
    }),
  ]);

  if (!order) notFound();

  const money = (minor: number) => formatMoney(minor, order.currency, settings.locale);
  const unpriced = order.items.some((item) => effectiveLineTotal(item) === 0);

  return (
    <>
      <SiteHeader shopName={settings.shopName} />

      <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
        {placed === "1" && (
          <div className="mb-6">
            <Notice tone="positive" title="Order received">
              Thank you. We have emailed a copy of this link to {order.customerEmail} -- bookmark
              it to check on the job at any time.
            </Notice>
          </div>
        )}

        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs uppercase tracking-wide" style={{ color: "var(--color-ink-faint)" }}>
              Order
            </p>
            <h1 className="tabular text-2xl font-semibold tracking-tight">{order.reference}</h1>
            <p className="mt-1 text-sm" style={{ color: "var(--color-ink-muted)" }}>
              Placed {formatDate(order.createdAt)} by {order.customerName}
            </p>
          </div>
          <StatusBadge status={order.status} />
        </div>

        <div className="card mt-6 p-5">
          <StatusRail status={order.status} />
        </div>

        {unpriced && (
          <div className="mt-6">
            <Notice tone="caution" title="Some parts still need a manual quote">
              We could not price every part automatically. We are looking at them now and will
              email you with a figure -- nothing is charged or made until you confirm.
            </Notice>
          </div>
        )}

        <section className="mt-8">
          <h2 className="text-sm font-semibold uppercase tracking-wide" style={{ color: "var(--color-ink-muted)" }}>
            Parts
          </h2>
          <div className="mt-3 space-y-3">
            {order.items.map((item) => {
              const total = effectiveLineTotal(item);
              return (
                <div key={item.id} className="card p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate font-medium">{item.file.originalName}</p>
                      <p className="mt-1 text-sm" style={{ color: "var(--color-ink-muted)" }}>
                        {item.process.label} &middot; {item.material.label}
                        {item.color ? ` · ${item.color}` : ""}
                        {item.layerHeight ? ` · ${item.layerHeight} mm layers` : ""}
                        {item.infill !== null ? ` · ${Math.round(item.infill * 100)}% infill` : ""}
                      </p>
                      <p className="tabular mt-1 text-xs" style={{ color: "var(--color-ink-faint)" }}>
                        {item.file.sizeX.toFixed(1)} &times; {item.file.sizeY.toFixed(1)} &times;{" "}
                        {item.file.sizeZ.toFixed(1)} mm &middot;{" "}
                        {item.file.volumeCm3.toFixed(2)} cm&sup3;
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="tabular text-sm" style={{ color: "var(--color-ink-muted)" }}>
                        &times;{item.quantity}
                      </p>
                      <p className="tabular font-semibold">
                        {total === 0 ? "To be quoted" : money(total)}
                      </p>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        <div className="mt-6 grid gap-6 sm:grid-cols-2">
          <section className="card p-5">
            <h2 className="font-semibold">Totals</h2>
            <dl className="mt-3 space-y-2 text-sm">
              <Row label="Parts">{money(order.subtotalMinor)}</Row>
              {order.shippingMinor > 0 && <Row label="Shipping">{money(order.shippingMinor)}</Row>}
              {order.taxMinor > 0 && <Row label="Tax">{money(order.taxMinor)}</Row>}
              <div className="flex items-baseline justify-between pt-2"
                   style={{ borderTop: "1px solid var(--color-line)" }}>
                <dt className="font-medium">Total</dt>
                <dd className="tabular text-lg font-semibold">{money(order.totalMinor)}</dd>
              </div>
            </dl>
            <p className="mt-3 text-xs" style={{ color: "var(--color-ink-faint)" }}>
              No payment has been taken. We will invoice you once the quote is confirmed.
            </p>
          </section>

          {(order.shippingLine1 || order.notes) && (
            <section className="card p-5">
              {order.shippingLine1 && (
                <>
                  <h2 className="font-semibold">Delivery</h2>
                  <address className="mt-2 text-sm not-italic leading-relaxed"
                           style={{ color: "var(--color-ink-muted)" }}>
                    {[
                      order.shippingLine1, order.shippingLine2, order.shippingCity,
                      order.shippingRegion, order.shippingPostalCode, order.shippingCountry,
                    ].filter(Boolean).join("\n").split("\n").map((line) => (
                      <span key={line} className="block">{line}</span>
                    ))}
                  </address>
                </>
              )}
              {order.notes && (
                <>
                  <h2 className={order.shippingLine1 ? "mt-4 font-semibold" : "font-semibold"}>
                    Your notes
                  </h2>
                  <p className="mt-2 whitespace-pre-wrap text-sm"
                     style={{ color: "var(--color-ink-muted)" }}>
                    {order.notes}
                  </p>
                </>
              )}
            </section>
          )}
        </div>

        <section className="mt-8">
          <h2 className="text-sm font-semibold uppercase tracking-wide" style={{ color: "var(--color-ink-muted)" }}>
            History
          </h2>
          <ol className="mt-3 space-y-3">
            {order.events.map((event) => (
              <li key={event.id} className="flex gap-3">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full"
                      style={{ background: "var(--color-line-strong)" }} />
                <div>
                  <p className="text-sm">{event.message}</p>
                  <p className="tabular text-xs" style={{ color: "var(--color-ink-faint)" }}>
                    {formatDate(event.createdAt)}
                  </p>
                </div>
              </li>
            ))}
          </ol>
        </section>
      </main>

      <SiteFooter shopName={settings.shopName} />
    </>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between">
      <dt style={{ color: "var(--color-ink-muted)" }}>{label}</dt>
      <dd className="tabular">{children}</dd>
    </div>
  );
}

function formatDate(date: Date): string {
  return new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}
