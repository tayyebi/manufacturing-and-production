"use client";

import { formatMoney } from "@/lib/money";
import type { BuilderConfig, QuoteTotals } from "./types";

export function OrderSummary({
  config,
  totals,
  itemCount,
  reviewCount,
  pending,
  children,
}: {
  config: BuilderConfig;
  totals: QuoteTotals | null;
  itemCount: number;
  reviewCount: number;
  pending: boolean;
  children?: React.ReactNode;
}) {
  const money = (minor: number) => formatMoney(minor, config.currency, config.locale);
  const belowMinimum =
    totals !== null &&
    reviewCount === 0 &&
    totals.subtotalMinor < config.minimumOrderMinor;

  return (
    <div className="card sticky top-20 p-5">
      <h2 className="font-semibold">Summary</h2>

      <dl className="mt-4 space-y-2 text-sm" style={{ opacity: pending ? 0.55 : 1 }}>
        <Row label={`${itemCount} ${itemCount === 1 ? "part" : "parts"}`}>
          {totals ? money(totals.subtotalMinor) : "--"}
        </Row>
        {totals && totals.shippingMinor > 0 && (
          <Row label="Shipping">{money(totals.shippingMinor)}</Row>
        )}
        {totals && totals.taxMinor > 0 && <Row label="Tax">{money(totals.taxMinor)}</Row>}
        <div className="pt-2" style={{ borderTop: "1px solid var(--color-line)" }}>
          <div className="flex items-baseline justify-between">
            <dt className="font-medium">Total</dt>
            <dd className="tabular text-xl font-semibold">
              {totals ? money(totals.totalMinor) : "--"}
            </dd>
          </div>
        </div>
      </dl>

      {reviewCount > 0 && (
        <p
          className="mt-3 rounded-md px-3 py-2 text-xs leading-relaxed"
          style={{ background: "var(--color-caution-soft)", color: "var(--color-caution)" }}
        >
          {reviewCount} {reviewCount === 1 ? "part needs" : "parts need"} a manual quote, so
          this total is not the final figure. Submit anyway and we will price{" "}
          {reviewCount === 1 ? "it" : "them"} by hand and email you.
        </p>
      )}

      {belowMinimum && (
        <p
          className="mt-3 rounded-md px-3 py-2 text-xs leading-relaxed"
          style={{ background: "var(--color-caution-soft)", color: "var(--color-caution)" }}
        >
          Our minimum order is {money(config.minimumOrderMinor)}. Add another part or raise a
          quantity to continue.
        </p>
      )}

      <div className="mt-5">{children}</div>

      <p className="mt-4 text-xs leading-relaxed" style={{ color: "var(--color-ink-faint)" }}>
        No payment is taken online. We confirm the price and lead time with you before anything
        goes on a machine.
      </p>
    </div>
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
