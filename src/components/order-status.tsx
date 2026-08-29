import { OrderStatus } from "@prisma/client";
import { Badge } from "@/components/ui";
import { humanStatus } from "@/lib/orders";

const TONE: Record<OrderStatus, "neutral" | "accent" | "positive" | "caution" | "danger"> = {
  [OrderStatus.SUBMITTED]: "neutral",
  [OrderStatus.QUOTED]: "caution",
  [OrderStatus.ACCEPTED]: "accent",
  [OrderStatus.IN_PRODUCTION]: "accent",
  [OrderStatus.SHIPPED]: "positive",
  [OrderStatus.COMPLETED]: "positive",
  [OrderStatus.CANCELLED]: "danger",
};

export function StatusBadge({ status }: { status: OrderStatus }) {
  return <Badge tone={TONE[status]}>{humanStatus(status)}</Badge>;
}

/** The happy path, in order. Cancelled orders leave the rail entirely. */
const RAIL: OrderStatus[] = [
  OrderStatus.SUBMITTED,
  OrderStatus.QUOTED,
  OrderStatus.ACCEPTED,
  OrderStatus.IN_PRODUCTION,
  OrderStatus.SHIPPED,
  OrderStatus.COMPLETED,
];

export function StatusRail({ status }: { status: OrderStatus }) {
  if (status === OrderStatus.CANCELLED) return null;
  const reached = RAIL.indexOf(status);

  return (
    <ol className="flex flex-wrap items-center gap-x-2 gap-y-2">
      {RAIL.map((step, index) => {
        const done = index <= reached;
        return (
          <li key={step} className="flex items-center gap-2">
            <span
              className="flex items-center gap-1.5 text-xs font-medium"
              style={{ color: done ? "var(--color-ink)" : "var(--color-ink-faint)" }}
            >
              <span
                className="inline-block h-1.5 w-1.5 rounded-full"
                style={{
                  background: done ? "var(--color-accent)" : "var(--color-line-strong)",
                }}
              />
              {humanStatus(step)}
            </span>
            {index < RAIL.length - 1 && (
              <span
                className="h-px w-4"
                style={{
                  background: index < reached ? "var(--color-accent)" : "var(--color-line)",
                }}
              />
            )}
          </li>
        );
      })}
    </ol>
  );
}
