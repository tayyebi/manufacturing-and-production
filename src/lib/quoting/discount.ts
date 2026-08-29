import { roundMinor } from "@/lib/money";

/** Multiplier applied to the variable (per-unit) portion of a line. */
const TIERS: readonly { minQuantity: number; multiplier: number }[] = [
  { minQuantity: 100, multiplier: 0.75 },
  { minQuantity: 50, multiplier: 0.8 },
  { minQuantity: 25, multiplier: 0.85 },
  { minQuantity: 10, multiplier: 0.9 },
  { minQuantity: 5, multiplier: 0.95 },
  { minQuantity: 1, multiplier: 1 },
];

export function quantityDiscount(quantity: number): number {
  return TIERS.find((tier) => quantity >= tier.minQuantity)?.multiplier ?? 1;
}

export const DISCOUNT_TIERS = TIERS;

export interface LinePricing {
  totalMinor: number;
  /**
   * The quantity the charged price corresponds to. Greater than the ordered
   * quantity when a larger run would genuinely have cost less.
   */
  pricedAtQuantity: number;
  discount: number;
}

/**
 * Prices a line, guaranteeing the total never falls as the quantity rises.
 *
 * Applied naively, a tier boundary is a trap: at these rates 24 units cost more
 * than 25, so a customer is punished for ordering fewer parts. Rather than
 * smooth the tiers into something harder to advertise, we quote the cheapest
 * total available at the ordered quantity *or any higher tier* -- if 25 is
 * cheaper than 24, the customer ordering 24 simply pays the 25 price.
 *
 * That makes the result provably monotonic: the cap is non-decreasing in
 * quantity (it minimises over a shrinking set of thresholds) and the raw price
 * rises within a tier, so their minimum can never step downward.
 */
export function priceLine(
  setupMinor: number,
  variableUnitMinor: number,
  quantity: number,
): LinePricing {
  const candidates = [
    quantity,
    ...TIERS.map((tier) => tier.minQuantity).filter((t) => t > quantity),
  ];

  let best: LinePricing | null = null;
  for (const candidate of candidates) {
    const discount = quantityDiscount(candidate);
    const totalMinor = roundMinor(setupMinor + variableUnitMinor * candidate * discount);
    if (best === null || totalMinor < best.totalMinor) {
      best = { totalMinor, pricedAtQuantity: candidate, discount };
    }
  }
  return best as LinePricing;
}
