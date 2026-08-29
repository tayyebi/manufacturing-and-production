import type { Material, Process } from "@prisma/client";
import type { MaterialSpec, ProcessSpec } from "@/lib/quoting";

/** Prisma Decimal columns arrive as objects; engines want plain numbers. */
function num(value: unknown): number {
  if (typeof value === "number") return value;
  if (value && typeof (value as { toNumber?: () => number }).toNumber === "function") {
    return (value as { toNumber: () => number }).toNumber();
  }
  return Number(value);
}

export function toProcessSpec(process: Process): ProcessSpec {
  return {
    key: process.key,
    label: process.label,
    setupFeeMinor: process.setupFeeMinor,
    hourlyRateMinor: num(process.hourlyRateMinor),
    throughputCm3PerHour: num(process.throughputCm3PerHour),
    secondsPerLayer: num(process.secondsPerLayer),
    buildVolumeX: process.buildVolumeX,
    buildVolumeY: process.buildVolumeY,
    buildVolumeZ: process.buildVolumeZ,
    layerHeights: process.layerHeights,
    defaultLayerHeight: process.defaultLayerHeight,
  };
}

export function toMaterialSpec(material: Material): MaterialSpec {
  return {
    key: material.key,
    label: material.label,
    densityGPerCm3: num(material.densityGPerCm3),
    pricePerGramMinor: num(material.pricePerGramMinor),
    timeMultiplier: num(material.timeMultiplier),
    colors: material.colors,
  };
}
