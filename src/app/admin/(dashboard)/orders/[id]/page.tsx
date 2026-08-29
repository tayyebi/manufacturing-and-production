import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { StatusForm, NoteForm, OverrideForm } from "@/components/admin/order-controls";
import { StatusBadge } from "@/components/order-status";
import { Badge, Notice } from "@/components/ui";
import { prisma } from "@/lib/db";
import { formatMoney, toMajor } from "@/lib/money";
import { ALLOWED_TRANSITIONS, effectiveLineTotal, humanStatus } from "@/lib/orders";
import { getSettings } from "@/lib/settings";

export const metadata: Metadata = { title: "Order", robots: { index: false } };

interface StoredWarning {
  code: string;
  severity: "info" | "warning" | "error";
  message: string;
}

// Live operator data: never prerender or cache it.
export const dynamic = "force-dynamic";

export default async function AdminOrderPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  const [settings, order] = await Promise.all([
    getSettings(),
    prisma.order.findUnique({
      where: { id },
      include: {
        items: {
          include: { file: true, material: true, process: true },
          orderBy: { createdAt: "asc" },
        },
        events: { orderBy: { createdAt: "desc" } },
      },
    }),
  ]);

  if (!order) notFound();

  const money = (minor: number) => formatMoney(minor, order.currency, settings.locale);
  const statusLabels = Object.fromEntries(
    Object.values(ALLOWED_TRANSITIONS[order.status]).map((s) => [s, humanStatus(s)]),
  );

  return (
    <div>
      <Link href="/admin" className="text-sm" style={{ color: "var(--color-ink-muted)" }}>
        &larr; All orders
      </Link>

      <div className="mt-3 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="tabular text-2xl font-semibold tracking-tight">{order.reference}</h1>
          <p className="mt-1 text-sm" style={{ color: "var(--color-ink-muted)" }}>
            {order.customerName}
            {order.company ? ` · ${order.company}` : ""} &middot;{" "}
            <a href={`mailto:${order.customerEmail}`} className="underline">
              {order.customerEmail}
            </a>
            {order.customerPhone ? ` · ${order.customerPhone}` : ""}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {order.needsReview && <Badge tone="caution">Needs review</Badge>}
          <StatusBadge status={order.status} />
        </div>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_300px]">
        <div className="space-y-6">
          <section>
            <h2 className="text-sm font-semibold uppercase tracking-wide"
                style={{ color: "var(--color-ink-muted)" }}>
              Parts
            </h2>
            <div className="mt-3 space-y-3">
              {order.items.map((item) => {
                const warnings = (item.warnings ?? []) as unknown as StoredWarning[];
                const overridden = item.priceOverrideMinor !== null;
                return (
                  <div key={item.id} className="card p-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-medium">{item.file.originalName}</p>
                        <p className="mt-1 text-sm" style={{ color: "var(--color-ink-muted)" }}>
                          {item.process.label} &middot; {item.material.label}
                          {item.color ? ` · ${item.color}` : ""} &middot; &times;{item.quantity}
                        </p>
                        <p className="tabular mt-1 text-xs" style={{ color: "var(--color-ink-faint)" }}>
                          {item.file.sizeX.toFixed(1)} &times; {item.file.sizeY.toFixed(1)} &times;{" "}
                          {item.file.sizeZ.toFixed(1)} mm &middot;{" "}
                          {item.file.volumeCm3.toFixed(2)} cm&sup3; &middot;{" "}
                          {item.file.triangleCount.toLocaleString()} tris &middot;{" "}
                          {item.file.isClosed === false ? "open mesh" : "closed"}
                          {item.layerHeight ? ` · ${item.layerHeight} mm layers` : ""}
                          {item.infill !== null ? ` · ${Math.round(item.infill * 100)}% infill` : ""}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="tabular font-semibold">{money(effectiveLineTotal(item))}</p>
                        {overridden && (
                          <p className="text-xs" style={{ color: "var(--color-caution)" }}>
                            manual, was {money(item.lineTotalMinor)}
                          </p>
                        )}
                        <a
                          href={`/api/files/${item.fileId}`}
                          className="mt-1 inline-block text-xs underline"
                          style={{ color: "var(--color-accent)" }}
                        >
                          Download file
                        </a>
                      </div>
                    </div>

                    {warnings.length > 0 && (
                      <ul className="mt-3 space-y-1.5">
                        {warnings.map((warning) => (
                          <li
                            key={warning.code}
                            className="rounded-md px-2.5 py-1.5 text-xs"
                            style={{
                              background:
                                warning.severity === "error"
                                  ? "var(--color-danger-soft)"
                                  : warning.severity === "warning"
                                    ? "var(--color-caution-soft)"
                                    : "var(--color-surface)",
                              color:
                                warning.severity === "error"
                                  ? "var(--color-danger)"
                                  : warning.severity === "warning"
                                    ? "var(--color-caution)"
                                    : "var(--color-ink-muted)",
                            }}
                          >
                            {warning.message}
                          </li>
                        ))}
                      </ul>
                    )}

                    <div className="mt-3 pt-3" style={{ borderTop: "1px solid var(--color-line)" }}>
                      <OverrideForm
                        itemId={item.id}
                        orderId={order.id}
                        currency={order.currency}
                        currentMajor={
                          item.priceOverrideMinor === null
                            ? null
                            : String(toMajor(item.priceOverrideMinor, order.currency))
                        }
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {(order.notes || order.shippingLine1) && (
            <section className="grid gap-4 sm:grid-cols-2">
              {order.shippingLine1 && (
                <div className="card p-4">
                  <h3 className="text-sm font-semibold">Ship to</h3>
                  <address className="mt-2 text-sm not-italic leading-relaxed"
                           style={{ color: "var(--color-ink-muted)" }}>
                    {[
                      order.shippingLine1, order.shippingLine2, order.shippingCity,
                      order.shippingRegion, order.shippingPostalCode, order.shippingCountry,
                    ].filter(Boolean).map((line) => <span key={line} className="block">{line}</span>)}
                  </address>
                </div>
              )}
              {order.notes && (
                <div className="card p-4">
                  <h3 className="text-sm font-semibold">Customer notes</h3>
                  <p className="mt-2 whitespace-pre-wrap text-sm"
                     style={{ color: "var(--color-ink-muted)" }}>
                    {order.notes}
                  </p>
                </div>
              )}
            </section>
          )}

          <section className="card p-4">
            <h3 className="text-sm font-semibold">Add a note</h3>
            <div className="mt-3">
              <NoteForm orderId={order.id} />
            </div>
          </section>

          <section>
            <h2 className="text-sm font-semibold uppercase tracking-wide"
                style={{ color: "var(--color-ink-muted)" }}>
              History
            </h2>
            <ol className="mt-3 space-y-3">
              {order.events.map((event) => (
                <li key={event.id} className="flex gap-3">
                  <span
                    className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full"
                    style={{
                      background: event.customerVisible
                        ? "var(--color-accent)"
                        : "var(--color-line-strong)",
                    }}
                  />
                  <div>
                    <p className="text-sm whitespace-pre-wrap">{event.message}</p>
                    <p className="tabular text-xs" style={{ color: "var(--color-ink-faint)" }}>
                      {event.createdAt.toISOString().slice(0, 16).replace("T", " ")} &middot;{" "}
                      {event.actor}
                      {!event.customerVisible && " · internal"}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          </section>
        </div>

        <div className="space-y-4">
          <section className="card p-4">
            <h3 className="text-sm font-semibold">Totals</h3>
            <dl className="mt-3 space-y-1.5 text-sm">
              <Row label="Parts">{money(order.subtotalMinor)}</Row>
              <Row label="Shipping">{money(order.shippingMinor)}</Row>
              <Row label="Tax">{money(order.taxMinor)}</Row>
              <div className="flex justify-between pt-2"
                   style={{ borderTop: "1px solid var(--color-line)" }}>
                <dt className="font-medium">Total</dt>
                <dd className="tabular font-semibold">{money(order.totalMinor)}</dd>
              </div>
            </dl>
          </section>

          <section className="card p-4">
            <h3 className="mb-3 text-sm font-semibold">Move this order on</h3>
            <StatusForm
              orderId={order.id}
              options={ALLOWED_TRANSITIONS[order.status]}
              labels={statusLabels}
            />
          </section>

          <section className="card p-4">
            <h3 className="text-sm font-semibold">Customer link</h3>
            <p className="mt-2 break-all text-xs" style={{ color: "var(--color-ink-muted)" }}>
              /track/{order.publicToken}
            </p>
            <Notice tone="neutral">
              <span className="text-xs">
                Anyone with this link can see the order. Share it only with the customer.
              </span>
            </Notice>
          </section>
        </div>
      </div>
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex justify-between">
      <dt style={{ color: "var(--color-ink-muted)" }}>{label}</dt>
      <dd className="tabular">{children}</dd>
    </div>
  );
}
