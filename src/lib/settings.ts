import { prisma } from "@/lib/db";

/** Every operator-tunable value that is not a material or machine rate. */
export interface ShopSettings {
  shopName: string;
  shopEmail: string;
  currency: string;
  locale: string;
  /** Percent, e.g. 9 for 9%. */
  taxRatePercent: number;
  flatShippingMinor: number;
  minimumOrderMinor: number;
  /** Shown on the order form; free text. */
  leadTimeNote: string;
}

export const DEFAULT_SETTINGS: ShopSettings = {
  shopName: "Manufacturing & Production",
  shopEmail: "orders@example.com",
  currency: "USD",
  locale: "en-US",
  taxRatePercent: 0,
  flatShippingMinor: 0,
  minimumOrderMinor: 0,
  leadTimeNote: "Most orders ship within 3-5 working days.",
};

const NUMERIC_KEYS = new Set<keyof ShopSettings>([
  "taxRatePercent",
  "flatShippingMinor",
  "minimumOrderMinor",
]);

export async function getSettings(): Promise<ShopSettings> {
  const rows = await prisma.setting.findMany();
  const settings = { ...DEFAULT_SETTINGS };

  for (const row of rows) {
    const key = row.key as keyof ShopSettings;
    if (!(key in settings)) continue;
    if (NUMERIC_KEYS.has(key)) {
      const parsed = Number(row.value);
      if (Number.isFinite(parsed)) {
        (settings[key] as number) = parsed;
      }
    } else {
      (settings[key] as string) = row.value;
    }
  }

  return settings;
}

export async function updateSettings(patch: Partial<ShopSettings>): Promise<void> {
  const entries = Object.entries(patch).filter(([key]) => key in DEFAULT_SETTINGS);

  await prisma.$transaction(
    entries.map(([key, value]) =>
      prisma.setting.upsert({
        where: { key },
        create: { key, value: String(value) },
        update: { value: String(value) },
      }),
    ),
  );
}
