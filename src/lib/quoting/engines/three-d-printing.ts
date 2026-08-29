import { roundMinor } from "@/lib/money";
import { priceLine } from "../discount";
import type {
  QuoteBreakdown,
  QuoteEngine,
  QuoteInput,
  QuoteResult,
  QuoteWarning,
} from "../types";

/** Perimeter thickness assumed when estimating how much of the part is solid, in cm. */
const WALL_THICKNESS_CM = 0.12;

const DEFAULT_INFILL = 0.2;

/** Below this, a part is more likely a modelling error than a real order. */
const MIN_SENSIBLE_VOLUME_CM3 = 0.005;

/** Surface finishing, priced per cm2 of surface area, in minor units. */
const FINISHES: Record<string, { label: string; minorPerCm2: number }> = {
  standard: { label: "As printed", minorPerCm2: 0 },
  sanded: { label: "Sanded smooth", minorPerCm2: 1.5 },
  painted: { label: "Primed and painted", minorPerCm2: 4 },
};

export const finishOptions = Object.entries(FINISHES).map(([key, v]) => ({
  key,
  label: v.label,
}));

/**
 * Prices a single 3D-printed line item.
 *
 * The material term is physical and should be close to reality. The machine
 * time term is a heuristic -- volume divided by a throughput figure, plus a
 * fixed cost per layer -- not a slice. It lands in the right order of magnitude
 * and responds correctly to layer height and part height, but it cannot know
 * about travel moves, supports, or geometry-specific slowdowns. Operators are
 * expected to tune `throughputCm3PerHour` and `secondsPerLayer` per machine
 * against real jobs. Swapping in a real slicer later means replacing
 * `estimateHours` and nothing else.
 */
export class ThreeDPrintingEngine implements QuoteEngine {
  readonly serviceTypeKey = "3d_printing";

  quote(input: QuoteInput): QuoteResult {
    const { geometry, process, material } = input;
    const quantity = Math.max(1, Math.floor(input.quantity));
    const layerHeight = this.resolveLayerHeight(input);
    const infill = clamp(input.infill ?? DEFAULT_INFILL, 0, 1);
    const warnings: QuoteWarning[] = [];

    // --- Feasibility ------------------------------------------------------
    if (geometry.isClosed === false) {
      warnings.push({
        code: "MESH_NOT_CLOSED",
        severity: "error",
        message:
          "This mesh has holes, so its internal volume cannot be measured and it " +
          "cannot be sliced reliably. Repair it and re-upload, or send it to us for a manual quote.",
      });
    }

    if (!this.fitsBuildVolume(geometry, process)) {
      warnings.push({
        code: "EXCEEDS_BUILD_VOLUME",
        severity: "error",
        message:
          `At ${fmt(geometry.sizeX)} x ${fmt(geometry.sizeY)} x ${fmt(geometry.sizeZ)} mm this part ` +
          `does not fit the ${process.label} build volume of ` +
          `${fmt(process.buildVolumeX)} x ${fmt(process.buildVolumeY)} x ${fmt(process.buildVolumeZ)} mm, ` +
          "in any orientation. It would need to be split into sections.",
      });
    }

    if (geometry.volumeCm3 < MIN_SENSIBLE_VOLUME_CM3) {
      warnings.push({
        code: "VOLUME_TOO_SMALL",
        severity: "error",
        message:
          "This part has almost no volume. It is usually a sign the file was exported " +
          "in the wrong units, or contains only a surface rather than a solid.",
      });
    }

    if (geometry.isClosed === null) {
      warnings.push({
        code: "CLOSEDNESS_UNKNOWN",
        severity: "warning",
        message: "The mesh was too large to verify fully; we will check it before printing.",
      });
    }

    if (geometry.degenerateTriangles > 0) {
      warnings.push({
        code: "DEGENERATE_TRIANGLES",
        severity: "info",
        message:
          `${geometry.degenerateTriangles} zero-area triangle(s) were ignored. This is ` +
          "common in exported files and usually harmless.",
      });
    }

    // --- Cost -------------------------------------------------------------
    const printedVolumeCm3 = this.printedVolume(geometry, infill);
    const grams = printedVolumeCm3 * material.densityGPerCm3;
    const materialMinor = grams * material.pricePerGramMinor;

    const layerCount = Math.max(1, Math.ceil(geometry.sizeZ / layerHeight));
    const estimatedHours = this.estimateHours(printedVolumeCm3, layerCount, input, layerHeight);
    const machineMinor = estimatedHours * process.hourlyRateMinor;

    const finish = FINISHES[input.finish ?? "standard"] ?? FINISHES.standard;
    const finishingMinor = geometry.surfaceAreaCm2 * finish.minorPerCm2;

    if (this.isThinWalled(geometry)) {
      warnings.push({
        code: "THIN_WALLED",
        severity: "warning",
        message:
          "This part is thin relative to its surface area, so it will print nearly solid " +
          "and infill has little effect on the price.",
      });
    }

    const breakdown: QuoteBreakdown = {
      printedVolumeCm3,
      grams,
      estimatedHours,
      layerCount,
      setupMinor: process.setupFeeMinor,
      materialMinor: roundMinor(materialMinor),
      machineMinor: roundMinor(machineMinor),
      finishingMinor: roundMinor(finishingMinor),
    };

    const hasError = warnings.some((w) => w.severity === "error");
    if (hasError) {
      return {
        priceAvailable: false,
        requiresReview: true,
        unitPriceMinor: 0,
        lineTotalMinor: 0,
        quantityDiscount: 1,
        pricedAtQuantity: quantity,
        breakdown,
        warnings,
      };
    }

    // Setup is charged once per line, not per unit -- it is the cost of getting
    // the job on the machine, and it is what makes larger runs cheaper per part.
    const variableUnitMinor = materialMinor + machineMinor + finishingMinor;
    const pricing = priceLine(process.setupFeeMinor, variableUnitMinor, quantity);

    if (pricing.pricedAtQuantity > quantity) {
      warnings.push({
        code: "PRICED_AT_HIGHER_TIER",
        severity: "info",
        message:
          `You are being charged the ${pricing.pricedAtQuantity}-unit price, because at ` +
          "this quantity the bulk rate works out cheaper. You can raise the quantity to " +
          `${pricing.pricedAtQuantity} at no extra cost.`,
      });
    }

    return {
      priceAvailable: true,
      requiresReview: warnings.some((w) => w.severity === "warning"),
      unitPriceMinor: roundMinor(pricing.totalMinor / quantity),
      lineTotalMinor: pricing.totalMinor,
      quantityDiscount: pricing.discount,
      pricedAtQuantity: pricing.pricedAtQuantity,
      breakdown,
      warnings,
    };
  }

  private resolveLayerHeight(input: QuoteInput): number {
    const { process } = input;
    if (input.layerHeight && process.layerHeights.includes(input.layerHeight)) {
      return input.layerHeight;
    }
    return process.defaultLayerHeight;
  }

  /**
   * A hollow print is a shell of solid perimeter plus a partially filled core.
   * Estimating the shell from surface area x wall thickness means thin parts
   * correctly come out near-solid instead of being under-priced by a flat
   * infill multiplier.
   */
  private printedVolume(geometry: { volumeCm3: number; surfaceAreaCm2: number }, infill: number): number {
    const shellVolume = Math.min(
      geometry.volumeCm3,
      geometry.surfaceAreaCm2 * WALL_THICKNESS_CM,
    );
    const coreVolume = Math.max(0, geometry.volumeCm3 - shellVolume);
    return shellVolume + coreVolume * infill;
  }

  private isThinWalled(geometry: { volumeCm3: number; surfaceAreaCm2: number }): boolean {
    return geometry.surfaceAreaCm2 * WALL_THICKNESS_CM > geometry.volumeCm3 * 0.85;
  }

  private estimateHours(
    printedVolumeCm3: number,
    layerCount: number,
    input: QuoteInput,
    layerHeight: number,
  ): number {
    const { process, material } = input;
    // Thicker layers lay down more per pass, so throughput scales with the ratio
    // to the height the quoted throughput figure was measured at.
    const throughput =
      process.throughputCm3PerHour * (layerHeight / process.defaultLayerHeight);
    const extrusionHours = throughput > 0 ? printedVolumeCm3 / throughput : 0;
    const overheadHours = (layerCount * process.secondsPerLayer) / 3600;
    return (extrusionHours + overheadHours) * material.timeMultiplier;
  }

  /**
   * Compares sorted extents against the sorted build volume, which is exactly
   * the freedom a slicer has: the part may be rotated onto any axis, but not
   * placed diagonally (that would need a real packing check and is not a
   * promise we want to make automatically).
   */
  private fitsBuildVolume(
    geometry: { sizeX: number; sizeY: number; sizeZ: number },
    process: { buildVolumeX: number; buildVolumeY: number; buildVolumeZ: number },
  ): boolean {
    const part = [geometry.sizeX, geometry.sizeY, geometry.sizeZ].sort((a, b) => a - b);
    const machine = [
      process.buildVolumeX,
      process.buildVolumeY,
      process.buildVolumeZ,
    ].sort((a, b) => a - b);
    return part.every((dimension, i) => dimension <= machine[i]);
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function fmt(mm: number): string {
  return mm.toFixed(1);
}
