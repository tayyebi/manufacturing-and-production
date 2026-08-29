import type { Geometry } from "@/lib/geometry";

/** Plain-number view of a Process row. Keeps engines pure and DB-free. */
export interface ProcessSpec {
  key: string;
  label: string;
  setupFeeMinor: number;
  hourlyRateMinor: number;
  throughputCm3PerHour: number;
  secondsPerLayer: number;
  buildVolumeX: number;
  buildVolumeY: number;
  buildVolumeZ: number;
  layerHeights: number[];
  defaultLayerHeight: number;
}

/** Plain-number view of a Material row. */
export interface MaterialSpec {
  key: string;
  label: string;
  densityGPerCm3: number;
  pricePerGramMinor: number;
  timeMultiplier: number;
  colors: string[];
}

export interface QuoteInput {
  geometry: Geometry;
  quantity: number;
  process: ProcessSpec;
  material: MaterialSpec;
  layerHeight?: number;
  /** 0..1. Fraction of the hollow interior that gets filled. */
  infill?: number;
  color?: string;
  finish?: string;
}

export type WarningSeverity = "info" | "warning" | "error";

export interface QuoteWarning {
  code: string;
  severity: WarningSeverity;
  message: string;
}

export interface QuoteBreakdown {
  /** Volume of material actually laid down, after shell + infill. */
  printedVolumeCm3: number;
  grams: number;
  estimatedHours: number;
  layerCount: number;
  setupMinor: number;
  materialMinor: number;
  machineMinor: number;
  finishingMinor: number;
}

export interface QuoteResult {
  /**
   * False when a warning of severity "error" fired. The price fields are zero
   * in that case: an unprintable or unmeasurable part gets a human quote, not
   * a confidently wrong number.
   */
  priceAvailable: boolean;
  requiresReview: boolean;
  unitPriceMinor: number;
  lineTotalMinor: number;
  quantityDiscount: number;
  /** Quantity the charged price corresponds to; see priceLine(). */
  pricedAtQuantity: number;
  breakdown: QuoteBreakdown;
  warnings: QuoteWarning[];
}

export interface QuoteEngine {
  readonly serviceTypeKey: string;
  quote(input: QuoteInput): QuoteResult;
}
