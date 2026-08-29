import { ThreeDPrintingEngine } from "./engines/three-d-printing";
import type { QuoteEngine } from "./types";

export * from "./types";
export { quantityDiscount, priceLine, DISCOUNT_TIERS } from "./discount";
export type { LinePricing } from "./discount";
export { finishOptions } from "./engines/three-d-printing";

/**
 * Engines keyed by ServiceType.key. Adding a manufacturing service is: seed the
 * ServiceType row, write an engine implementing QuoteEngine, register it here.
 */
const ENGINES = new Map<string, QuoteEngine>(
  [new ThreeDPrintingEngine()].map((engine) => [engine.serviceTypeKey, engine]),
);

export class UnknownServiceError extends Error {
  constructor(key: string) {
    super(`No quote engine is registered for service type "${key}".`);
    this.name = "UnknownServiceError";
  }
}

export function getQuoteEngine(serviceTypeKey: string): QuoteEngine {
  const engine = ENGINES.get(serviceTypeKey);
  if (!engine) throw new UnknownServiceError(serviceTypeKey);
  return engine;
}

export function hasQuoteEngine(serviceTypeKey: string): boolean {
  return ENGINES.has(serviceTypeKey);
}
