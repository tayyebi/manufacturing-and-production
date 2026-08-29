import type { Metadata } from "next";
import { ProcessForm, type ProcessRow } from "@/components/admin/catalog-forms";
import { Notice } from "@/components/ui";
import { prisma } from "@/lib/db";
import { toMajor } from "@/lib/money";
import { getSettings } from "@/lib/settings";

export const metadata: Metadata = { title: "Processes" };

// Live operator data: never prerender or cache it.
export const dynamic = "force-dynamic";

export default async function ProcessesPage() {
  const [settings, services] = await Promise.all([
    getSettings(),
    prisma.serviceType.findMany({
      orderBy: { sortOrder: "asc" },
      include: { processes: { orderBy: { sortOrder: "asc" } } },
    }),
  ]);

  return (
    <div>
      <h1 className="text-xl font-semibold tracking-tight">Processes</h1>

      <div className="mt-3">
        <Notice tone="neutral" title="About the time estimate">
          Machine time is estimated as volume divided by throughput, plus a fixed cost per layer.
          It is a heuristic, not a slice. Tune throughput and seconds-per-layer against a few real
          jobs and it will track them closely; expect it to be least accurate on parts with heavy
          support or lots of travel.
        </Notice>
      </div>

      {services.map((service) => (
        <section key={service.id} className="mt-8">
          <h2 className="text-sm font-semibold uppercase tracking-wide"
              style={{ color: "var(--color-ink-muted)" }}>
            {service.label}
          </h2>
          <div className="mt-3 space-y-3">
            {service.processes.map((process) => {
              const row: ProcessRow = {
                id: process.id,
                key: process.key,
                label: process.label,
                description: process.description,
                setupFeeMajor: toMajor(process.setupFeeMinor, settings.currency),
                hourlyRateMajor: toMajor(
                  Number(process.hourlyRateMinor),
                  settings.currency,
                ),
                throughput: Number(process.throughputCm3PerHour),
                secondsPerLayer: Number(process.secondsPerLayer),
                buildVolume: {
                  x: process.buildVolumeX,
                  y: process.buildVolumeY,
                  z: process.buildVolumeZ,
                },
                layerHeights: process.layerHeights,
                defaultLayerHeight: process.defaultLayerHeight,
                active: process.active,
              };
              return <ProcessForm key={process.id} process={row} currency={settings.currency} />;
            })}
          </div>
        </section>
      ))}
    </div>
  );
}
