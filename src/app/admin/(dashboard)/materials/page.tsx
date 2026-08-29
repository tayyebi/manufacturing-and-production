import type { Metadata } from "next";
import { MaterialForm, type MaterialRow } from "@/components/admin/catalog-forms";
import { prisma } from "@/lib/db";
import { toMajor } from "@/lib/money";
import { getSettings } from "@/lib/settings";

export const metadata: Metadata = { title: "Materials" };

// Live operator data: never prerender or cache it.
export const dynamic = "force-dynamic";

export default async function MaterialsPage() {
  const [settings, services] = await Promise.all([
    getSettings(),
    prisma.serviceType.findMany({
      orderBy: { sortOrder: "asc" },
      include: {
        materials: {
          orderBy: { sortOrder: "asc" },
          include: { processes: { select: { label: true } } },
        },
      },
    }),
  ]);

  return (
    <div>
      <h1 className="text-xl font-semibold tracking-tight">Materials</h1>
      <p className="mt-1 text-sm" style={{ color: "var(--color-ink-muted)" }}>
        These rates drive every quote. Prices are per gram of material actually laid down, so they
        already account for infill.
      </p>

      {services.map((service) => (
        <section key={service.id} className="mt-8">
          <h2 className="text-sm font-semibold uppercase tracking-wide"
              style={{ color: "var(--color-ink-muted)" }}>
            {service.label}
          </h2>
          <div className="mt-3 space-y-3">
            {service.materials.map((material) => {
              const row: MaterialRow = {
                id: material.id,
                key: material.key,
                label: material.label,
                density: Number(material.densityGPerCm3),
                pricePerGramMajor: toMajor(
                  Number(material.pricePerGramMinor),
                  settings.currency,
                ),
                timeMultiplier: Number(material.timeMultiplier),
                colors: material.colors,
                active: material.active,
                processLabels: material.processes.map((p) => p.label),
              };
              return <MaterialForm key={material.id} material={row} currency={settings.currency} />;
            })}
          </div>
        </section>
      ))}
    </div>
  );
}
