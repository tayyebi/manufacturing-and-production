import { describe, expect, it } from "vitest";
import type { Geometry } from "@/lib/geometry";
import { parseStl } from "@/lib/geometry";
import {
  UnknownServiceError,
  getQuoteEngine,
  hasQuoteEngine,
  quantityDiscount,
} from "@/lib/quoting";
import type { MaterialSpec, ProcessSpec, QuoteInput } from "@/lib/quoting";
import { formatMoney, minorUnitExponent, roundMinor, toMinor } from "@/lib/money";
import { cube, openCube, writeBinaryStl } from "./fixtures/mesh-fixtures";

const engine = getQuoteEngine("3d_printing");

const FDM: ProcessSpec = {
  key: "fdm",
  label: "FDM",
  setupFeeMinor: 500,          // $5.00 per line
  hourlyRateMinor: 300,        // $3.00 per machine hour
  throughputCm3PerHour: 10,
  secondsPerLayer: 6,
  buildVolumeX: 220,
  buildVolumeY: 220,
  buildVolumeZ: 250,
  layerHeights: [0.1, 0.2, 0.3],
  defaultLayerHeight: 0.2,
};

const PLA: MaterialSpec = {
  key: "pla",
  label: "PLA",
  densityGPerCm3: 1.24,
  pricePerGramMinor: 5,        // $0.05 per gram
  timeMultiplier: 1,
  colors: ["black", "white"],
};

/** Geometry stand-in, so pricing tests state their inputs instead of deriving them. */
function geometry(overrides: Partial<Geometry> = {}): Geometry {
  return {
    volumeCm3: 1,
    surfaceAreaCm2: 6,
    sizeX: 10,
    sizeY: 10,
    sizeZ: 10,
    boundingBox: { minX: 0, minY: 0, minZ: 0, maxX: 10, maxY: 10, maxZ: 10 },
    triangleCount: 12,
    isClosed: true,
    degenerateTriangles: 0,
    ...overrides,
  };
}

function quote(overrides: Partial<QuoteInput> = {}) {
  return engine.quote({
    geometry: geometry(),
    quantity: 1,
    process: FDM,
    material: PLA,
    infill: 0.2,
    ...overrides,
  });
}

describe("the worked example: one 10 mm PLA cube at 20% infill", () => {
  const result = quote();

  // Hand-computed, term by term:
  //   shell   = min(1, 6 cm2 x 0.12 cm)      = 0.72 cm3
  //   core    = 1 - 0.72                     = 0.28 cm3
  //   printed = 0.72 + 0.28 x 0.20           = 0.776 cm3
  //   grams   = 0.776 x 1.24                 = 0.96224 g
  //   material= 0.96224 x 5                  = 4.8112 minor
  //   layers  = ceil(10 mm / 0.2 mm)         = 50
  //   extrude = 0.776 / 10                   = 0.0776 h
  //   overhead= 50 x 6 s / 3600              = 0.083333 h
  //   machine = 0.160933 h x 300             = 48.28 minor
  //   line    = 500 + (4.8112 + 48.28) x 1   = 553.0912 -> 553

  it("lays down the shell plus the filled core", () => {
    expect(result.breakdown.printedVolumeCm3).toBeCloseTo(0.776, 12);
  });

  it("converts printed volume to mass at the material density", () => {
    expect(result.breakdown.grams).toBeCloseTo(0.96224, 12);
  });

  it("prices material at the per-gram rate", () => {
    expect(result.breakdown.materialMinor).toBe(5); // 4.8112 rounded
  });

  it("counts layers from part height and layer height", () => {
    expect(result.breakdown.layerCount).toBe(50);
  });

  it("adds per-layer overhead to extrusion time", () => {
    expect(result.breakdown.estimatedHours).toBeCloseTo(0.16093333, 7);
  });

  it("prices machine time at the hourly rate", () => {
    expect(result.breakdown.machineMinor).toBe(48);
  });

  it("totals the line without compounding the intermediate rounding", () => {
    expect(result.lineTotalMinor).toBe(553);
    expect(result.unitPriceMinor).toBe(553);
  });

  it("is priceable with no blocking warnings", () => {
    expect(result.priceAvailable).toBe(true);
    expect(result.requiresReview).toBe(false);
  });
});

describe("setup fee", () => {
  it("is charged once per line, not once per unit", () => {
    const one = quote({ quantity: 1 });
    const four = quote({ quantity: 4 });
    // Below the first discount tier, so the only non-linear term is setup.
    expect(quantityDiscount(4)).toBe(1);
    const variable = one.lineTotalMinor - FDM.setupFeeMinor;
    expect(four.lineTotalMinor).toBe(FDM.setupFeeMinor + variable * 4);
  });

  it("makes the per-unit price fall as the run grows, even with no discount", () => {
    expect(quote({ quantity: 4 }).unitPriceMinor)
      .toBeLessThan(quote({ quantity: 1 }).unitPriceMinor);
  });
});

describe("quantity discounts", () => {
  it("steps down at the documented tiers", () => {
    expect(quantityDiscount(1)).toBe(1);
    expect(quantityDiscount(4)).toBe(1);
    expect(quantityDiscount(5)).toBe(0.95);
    expect(quantityDiscount(10)).toBe(0.9);
    expect(quantityDiscount(25)).toBe(0.85);
    expect(quantityDiscount(50)).toBe(0.8);
    expect(quantityDiscount(100)).toBe(0.75);
    expect(quantityDiscount(10_000)).toBe(0.75);
  });

  it("applies to the variable portion only", () => {
    const result = quote({ quantity: 10 });
    // 500 + 53.0912 x 10 x 0.9 = 977.8208 -> 978
    expect(result.quantityDiscount).toBe(0.9);
    expect(result.lineTotalMinor).toBe(978);
    expect(result.unitPriceMinor).toBe(98);
  });

  it("never charges more for fewer parts, at any quantity", () => {
    // The trap this guards: naive tiers made 24 units cost 1647 and 25 cost
    // 1628, so ordering one fewer part cost the customer more.
    let previous = 0;
    for (let quantity = 1; quantity <= 120; quantity++) {
      const total = quote({ quantity }).lineTotalMinor;
      expect(total, `total fell going from ${quantity - 1} to ${quantity} units`)
        .toBeGreaterThanOrEqual(previous);
      previous = total;
    }
  });

  it("charges the next tier's price when that tier is cheaper", () => {
    const twentyFour = quote({ quantity: 24 });
    const twentyFive = quote({ quantity: 25 });
    expect(twentyFour.lineTotalMinor).toBe(twentyFive.lineTotalMinor);
    expect(twentyFour.pricedAtQuantity).toBe(25);
    expect(twentyFive.pricedAtQuantity).toBe(25);
  });

  it("tells the customer they can have the extra parts for free", () => {
    const warning = quote({ quantity: 24 }).warnings.find(
      (w) => w.code === "PRICED_AT_HIGHER_TIER",
    );
    expect(warning?.severity).toBe("info");
    expect(warning?.message).toContain("25");
  });

  it("does not claim a higher tier when the ordered quantity is already best", () => {
    expect(quote({ quantity: 10 }).pricedAtQuantity).toBe(10);
    expect(quote({ quantity: 10 }).warnings.map((w) => w.code))
      .not.toContain("PRICED_AT_HIGHER_TIER");
  });
});

describe("layer height", () => {
  it("costs more at finer layers: more of them, and slower throughput", () => {
    const fine = quote({ layerHeight: 0.1 });
    const coarse = quote({ layerHeight: 0.3 });
    expect(fine.breakdown.layerCount).toBe(100);
    expect(coarse.breakdown.layerCount).toBe(34); // ceil(10 / 0.3)
    expect(fine.lineTotalMinor).toBeGreaterThan(coarse.lineTotalMinor);
  });

  it("falls back to the process default when asked for a height it cannot do", () => {
    expect(quote({ layerHeight: 0.05 }).breakdown.layerCount)
      .toBe(quote({ layerHeight: undefined }).breakdown.layerCount);
  });
});

describe("infill", () => {
  it("moves the price monotonically", () => {
    const prices = [0, 0.2, 0.5, 1].map((infill) => quote({ infill }).lineTotalMinor);
    expect(prices).toEqual([...prices].sort((a, b) => a - b));
  });

  it("at 100% consumes the whole solid volume", () => {
    expect(quote({ infill: 1 }).breakdown.printedVolumeCm3).toBeCloseTo(1, 12);
  });

  it("at 0% still pays for the shell", () => {
    expect(quote({ infill: 0 }).breakdown.printedVolumeCm3).toBeCloseTo(0.72, 12);
  });

  it("is clamped to a sane range", () => {
    expect(quote({ infill: 5 }).breakdown.printedVolumeCm3).toBeCloseTo(1, 12);
    expect(quote({ infill: -2 }).breakdown.printedVolumeCm3).toBeCloseTo(0.72, 12);
  });

  it("barely matters for a thin-walled part, and says so", () => {
    // A 1 cm3 part with 20 cm2 of surface is nearly all perimeter.
    const thin = { geometry: geometry({ surfaceAreaCm2: 20 }) };
    const hollow = quote({ ...thin, infill: 0 });
    const solid = quote({ ...thin, infill: 1 });
    expect(hollow.breakdown.printedVolumeCm3).toBeCloseTo(1, 12);
    expect(solid.breakdown.printedVolumeCm3).toBeCloseTo(1, 12);
    expect(hollow.warnings.map((w) => w.code)).toContain("THIN_WALLED");
  });
});

describe("material choice", () => {
  it("scales material cost linearly with density and price", () => {
    const base = quote().breakdown.materialMinor;
    const dense = quote({
      material: { ...PLA, densityGPerCm3: PLA.densityGPerCm3 * 2 },
    }).breakdown.materialMinor;
    expect(dense).toBe(base * 2);
  });

  it("scales machine time by the material's time multiplier", () => {
    const slow = quote({ material: { ...PLA, timeMultiplier: 2 } });
    expect(slow.breakdown.estimatedHours)
      .toBeCloseTo(quote().breakdown.estimatedHours * 2, 12);
  });
});

describe("finishing", () => {
  it("prices per cm2 of surface area", () => {
    // 6 cm2 x 1.5 minor = 9
    expect(quote({ finish: "sanded" }).breakdown.finishingMinor).toBe(9);
    expect(quote({ finish: "painted" }).breakdown.finishingMinor).toBe(24);
  });

  it("treats an unknown finish as the standard one rather than failing", () => {
    expect(quote({ finish: "gold-plated" }).breakdown.finishingMinor).toBe(0);
  });
});

describe("parts we refuse to auto-quote", () => {
  it("refuses an open mesh and returns no price", () => {
    const result = quote({ geometry: geometry({ isClosed: false }) });
    expect(result.priceAvailable).toBe(false);
    expect(result.requiresReview).toBe(true);
    expect(result.lineTotalMinor).toBe(0);
    expect(result.unitPriceMinor).toBe(0);
    expect(result.warnings.map((w) => w.code)).toContain("MESH_NOT_CLOSED");
  });

  it("refuses a part too big for the machine in every orientation", () => {
    const result = quote({
      geometry: geometry({ sizeX: 300, sizeY: 100, sizeZ: 100 }),
    });
    expect(result.priceAvailable).toBe(false);
    expect(result.warnings.map((w) => w.code)).toContain("EXCEEDS_BUILD_VOLUME");
  });

  it("accepts a part that only fits once rotated", () => {
    // 240 mm exceeds the 220 mm bed axes but fits the 250 mm Z.
    const result = quote({
      geometry: geometry({ sizeX: 240, sizeY: 100, sizeZ: 100 }),
    });
    expect(result.warnings.map((w) => w.code)).not.toContain("EXCEEDS_BUILD_VOLUME");
    expect(result.priceAvailable).toBe(true);
  });

  it("refuses a part with essentially no volume", () => {
    const result = quote({
      geometry: geometry({ volumeCm3: 0.0001, surfaceAreaCm2: 0.01 }),
    });
    expect(result.priceAvailable).toBe(false);
    expect(result.warnings.map((w) => w.code)).toContain("VOLUME_TOO_SMALL");
  });

  it("still reports the breakdown so an operator has a starting point", () => {
    const result = quote({ geometry: geometry({ isClosed: false }) });
    expect(result.breakdown.grams).toBeGreaterThan(0);
  });

  it("notes ignored degenerate triangles without blocking the quote", () => {
    const result = quote({ geometry: geometry({ degenerateTriangles: 3 }) });
    expect(result.priceAvailable).toBe(true);
    const warning = result.warnings.find((w) => w.code === "DEGENERATE_TRIANGLES");
    expect(warning?.severity).toBe("info");
  });
});

describe("end to end from a real file", () => {
  it("prices a parsed binary STL the same as the hand-computed cube", () => {
    const parsed = parseStl(writeBinaryStl(cube(10)));
    expect(quote({ geometry: parsed }).lineTotalMinor).toBe(553);
  });

  it("refuses a parsed mesh that has a hole in it", () => {
    const parsed = parseStl(writeBinaryStl(openCube(10)));
    expect(quote({ geometry: parsed }).priceAvailable).toBe(false);
  });
});

describe("engine registry", () => {
  it("resolves the 3d printing engine", () => {
    expect(hasQuoteEngine("3d_printing")).toBe(true);
    expect(getQuoteEngine("3d_printing").serviceTypeKey).toBe("3d_printing");
  });

  it("fails loudly for a service with no engine yet", () => {
    expect(hasQuoteEngine("cnc_milling")).toBe(false);
    expect(() => getQuoteEngine("cnc_milling")).toThrow(UnknownServiceError);
  });
});

describe("money", () => {
  it("knows which currencies have no minor unit", () => {
    expect(minorUnitExponent("USD")).toBe(2);
    expect(minorUnitExponent("irr")).toBe(0);
    expect(minorUnitExponent("KWD")).toBe(3);
  });

  it("round-trips major to minor", () => {
    expect(toMinor(12.5, "USD")).toBe(1250);
    expect(toMinor(250_000, "IRR")).toBe(250_000);
  });

  it("rounds half away from zero in both directions", () => {
    expect(roundMinor(0.5)).toBe(1);
    expect(roundMinor(-0.5)).toBe(-1);
    expect(roundMinor(2.4)).toBe(2);
  });

  it("formats without inventing decimal places", () => {
    expect(formatMoney(1250, "USD")).toBe("$12.50");
    expect(formatMoney(250_000, "IRR")).not.toContain(".");
  });

  it("falls back rather than throwing on a non-ISO code", () => {
    expect(formatMoney(1234, "XYZZY")).toContain("XYZZY");
  });
});
