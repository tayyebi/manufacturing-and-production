import type { Metadata } from "next";
import { QuoteBuilder } from "@/components/quote-builder/quote-builder";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";
import type { BuilderConfig } from "@/components/quote-builder/types";
import { prisma } from "@/lib/db";
import { env } from "@/lib/env";
import { finishOptions, hasQuoteEngine } from "@/lib/quoting";
import { getSettings } from "@/lib/settings";

export const metadata: Metadata = { title: "Get a price" };

// Catalog and settings are operator-editable, so never cache this page.
export const dynamic = "force-dynamic";

export default async function OrderPage() {
  const [settings, services] = await Promise.all([
    getSettings(),
    prisma.serviceType.findMany({
      where: { active: true },
      orderBy: { sortOrder: "asc" },
      include: {
        processes: { where: { active: true }, orderBy: { sortOrder: "asc" } },
        materials: {
          where: { active: true },
          orderBy: { sortOrder: "asc" },
          include: { processes: { select: { id: true } } },
        },
      },
    }),
  ]);

  const config: BuilderConfig = {
    services: services
      .filter((service) => hasQuoteEngine(service.key) && service.processes.length > 0)
      .map((service) => ({
        id: service.id,
        key: service.key,
        label: service.label,
        processes: service.processes.map((process) => ({
          id: process.id,
          key: process.key,
          label: process.label,
          description: process.description,
          layerHeights: process.layerHeights,
          defaultLayerHeight: process.defaultLayerHeight,
          buildVolume: {
            x: process.buildVolumeX,
            y: process.buildVolumeY,
            z: process.buildVolumeZ,
          },
        })),
        materials: service.materials.map((material) => ({
          id: material.id,
          key: material.key,
          label: material.label,
          colors: material.colors,
          processIds: material.processes.map((p) => p.id),
        })),
      })),
    finishes: finishOptions,
    currency: settings.currency,
    locale: settings.locale,
    minimumOrderMinor: settings.minimumOrderMinor,
    maxFilesPerOrder: env.maxFilesPerOrder,
    maxUploadMb: Math.round(env.maxUploadBytes / (1024 * 1024)),
    leadTimeNote: settings.leadTimeNote,
  };

  return (
    <>
      <SiteHeader shopName={settings.shopName} />
      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <QuoteBuilder config={config} />
      </main>
      <SiteFooter shopName={settings.shopName} />
    </>
  );
}
