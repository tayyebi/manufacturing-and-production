import { OrderStatus } from "@prisma/client";
import type { Metadata } from "next";
import Link from "next/link";
import { StatusBadge } from "@/components/order-status";
import { Badge, EmptyState } from "@/components/ui";
import { prisma } from "@/lib/db";
import { formatMoney } from "@/lib/money";
import { humanStatus } from "@/lib/orders";
import { getSettings } from "@/lib/settings";

export const metadata: Metadata = { title: "Orders" };

const OPEN_STATUSES = [
  OrderStatus.SUBMITTED,
  OrderStatus.QUOTED,
  OrderStatus.ACCEPTED,
  OrderStatus.IN_PRODUCTION,
  OrderStatus.SHIPPED,
];

// Live operator data: never prerender or cache it.
export const dynamic = "force-dynamic";

export default async function OrdersPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const { status } = await searchParams;
  const filter = Object.values(OrderStatus).find((s) => s === status);

  const [settings, orders, counts] = await Promise.all([
    getSettings(),
    prisma.order.findMany({
      where: filter ? { status: filter } : { status: { in: OPEN_STATUSES } },
      orderBy: { createdAt: "desc" },
      take: 200,
      include: { _count: { select: { items: true } } },
    }),
    prisma.order.groupBy({ by: ["status"], _count: true }),
  ]);

  const countFor = (s: OrderStatus) =>
    counts.find((c) => c.status === s)?._count ?? 0;

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-semibold tracking-tight">
          {filter ? humanStatus(filter) : "Open orders"}
        </h1>
        <p className="tabular text-sm" style={{ color: "var(--color-ink-muted)" }}>
          {orders.length} shown
        </p>
      </div>

      <nav className="mt-4 flex flex-wrap gap-1.5">
        <FilterLink href="/admin" active={!filter} label="Open" />
        {Object.values(OrderStatus).map((s) => (
          <FilterLink
            key={s}
            href={`/admin?status=${s}`}
            active={filter === s}
            label={`${humanStatus(s)} (${countFor(s)})`}
          />
        ))}
      </nav>

      {orders.length === 0 ? (
        <div className="mt-6">
          <EmptyState title="Nothing here">
            {filter
              ? `No orders are currently ${humanStatus(filter).toLowerCase()}.`
              : "No open orders. New ones will appear here as they come in."}
          </EmptyState>
        </div>
      ) : (
        <div className="card mt-6 overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr style={{ borderBottom: "1px solid var(--color-line)" }}>
                <Th>Reference</Th>
                <Th>Customer</Th>
                <Th align="right">Parts</Th>
                <Th align="right">Total</Th>
                <Th>Status</Th>
                <Th>Placed</Th>
              </tr>
            </thead>
            <tbody>
              {orders.map((order) => (
                <tr
                  key={order.id}
                  style={{ borderBottom: "1px solid var(--color-line)" }}
                  className="transition-colors hover:bg-[var(--color-surface)]"
                >
                  <td className="px-4 py-3">
                    <Link
                      href={`/admin/orders/${order.id}`}
                      className="tabular font-medium"
                      style={{ color: "var(--color-accent)" }}
                    >
                      {order.reference}
                    </Link>
                    {order.needsReview && (
                      <span className="ml-2">
                        <Badge tone="caution">Review</Badge>
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <div className="max-w-56 truncate">{order.customerName}</div>
                    <div
                      className="max-w-56 truncate text-xs"
                      style={{ color: "var(--color-ink-faint)" }}
                    >
                      {order.customerEmail}
                    </div>
                  </td>
                  <td className="tabular px-4 py-3 text-right">{order._count.items}</td>
                  <td className="tabular px-4 py-3 text-right">
                    {formatMoney(order.totalMinor, order.currency, settings.locale)}
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge status={order.status} />
                  </td>
                  <td
                    className="tabular whitespace-nowrap px-4 py-3 text-xs"
                    style={{ color: "var(--color-ink-muted)" }}
                  >
                    {order.createdAt.toISOString().slice(0, 16).replace("T", " ")}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function FilterLink({ href, active, label }: { href: string; active: boolean; label: string }) {
  return (
    <Link
      href={href}
      className="chip"
      style={{
        background: active ? "var(--color-accent-soft)" : "var(--color-surface)",
        color: active ? "var(--color-accent)" : "var(--color-ink-muted)",
      }}
    >
      {label}
    </Link>
  );
}

function Th({ children, align = "left" }: { children: React.ReactNode; align?: "left" | "right" }) {
  return (
    <th
      className={`px-4 py-2.5 text-xs font-medium uppercase tracking-wide text-${align}`}
      style={{ color: "var(--color-ink-faint)" }}
    >
      {children}
    </th>
  );
}
