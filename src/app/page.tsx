import Link from "next/link";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";
import { prisma } from "@/lib/db";
import { formatMoney } from "@/lib/money";
import { hasQuoteEngine } from "@/lib/quoting";
import { getSettings } from "@/lib/settings";

// Reads operator-editable settings and the live catalogue, so it must never be
// prerendered: a static build would both freeze the content and require a
// database at image-build time, which the Docker builder stage does not have.
export const dynamic = "force-dynamic";

export default async function HomePage() {
  const [settings, services] = await Promise.all([
    getSettings(),
    prisma.serviceType.findMany({
      where: { active: true },
      orderBy: { sortOrder: "asc" },
      include: {
        processes: { where: { active: true }, orderBy: { sortOrder: "asc" } },
        materials: { where: { active: true }, orderBy: { sortOrder: "asc" } },
      },
    }),
  ]);

  const printing = services.find((s) => s.key === "3d_printing");
  const cheapest = printing?.materials.reduce<number | null>((min, m) => {
    const rate = Number(m.pricePerGramMinor);
    return min === null || rate < min ? rate : min;
  }, null) ?? null;

  return (
    <>
      <SiteHeader shopName={settings.shopName} />

      <main className="mx-auto max-w-6xl px-4 sm:px-6">
        <section className="py-16 sm:py-24">
          <p
            className="text-xs font-semibold uppercase tracking-[0.14em]"
            style={{ color: "var(--color-accent)" }}
          >
            Made to order
          </p>
          <h1 className="mt-3 max-w-2xl text-4xl font-semibold tracking-tight sm:text-5xl">
            Upload a part. Get a price in seconds.
          </h1>
          <p
            className="mt-5 max-w-xl text-lg leading-relaxed"
            style={{ color: "var(--color-ink-muted)" }}
          >
            Drop in an STL or OBJ and we will measure it, quote it, and make it.
            No account, no back-and-forth to find out what it costs.
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Link href="/order" className="btn btn-primary px-5 py-2.5">
              Get a price
            </Link>
            <Link href="/track" className="btn btn-secondary px-5 py-2.5">
              Track an order
            </Link>
          </div>

          <dl className="mt-14 grid gap-x-10 gap-y-6 sm:grid-cols-3">
            <Stat label="Instant quoting" value="STL and OBJ" note="Measured server-side, priced on the spot" />
            <Stat
              label="Materials from"
              value={cheapest !== null ? `${formatMoney(Math.round(cheapest), settings.currency, settings.locale)}/g` : "--"}
              note={`${printing?.materials.length ?? 0} stocks in ${printing?.processes.length ?? 0} processes`}
            />
            <Stat label="Lead time" value="3-5 days" note={settings.leadTimeNote} />
          </dl>
        </section>

        <section className="pb-4">
          <h2 className="text-sm font-semibold uppercase tracking-wide" style={{ color: "var(--color-ink-muted)" }}>
            What we make
          </h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            {services.map((service) => {
              const open = hasQuoteEngine(service.key) && service.processes.length > 0;
              return (
                <div key={service.id} className="card p-5">
                  <div className="flex items-start justify-between gap-3">
                    <h3 className="font-semibold">{service.label}</h3>
                    {open ? (
                      <span className="chip" style={{ background: "var(--color-positive-soft)", color: "var(--color-positive)" }}>
                        Open
                      </span>
                    ) : (
                      <span className="chip" style={{ background: "var(--color-surface)", color: "var(--color-ink-muted)" }}>
                        Coming soon
                      </span>
                    )}
                  </div>
                  {service.blurb && (
                    <p className="mt-2 text-sm leading-relaxed" style={{ color: "var(--color-ink-muted)" }}>
                      {service.blurb}
                    </p>
                  )}
                  {service.processes.length > 0 && (
                    <p className="mt-3 text-sm">
                      {service.processes.map((p) => p.label).join(" &middot; ")}
                    </p>
                  )}
                  {open && (
                    <Link
                      href="/order"
                      className="mt-4 inline-block text-sm font-medium"
                      style={{ color: "var(--color-accent)" }}
                    >
                      Start a quote &rarr;
                    </Link>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        <section className="py-16">
          <h2 className="text-sm font-semibold uppercase tracking-wide" style={{ color: "var(--color-ink-muted)" }}>
            How it works
          </h2>
          <ol className="mt-5 grid gap-6 sm:grid-cols-3">
            {[
              { n: "01", t: "Upload", d: "Drop your STL or OBJ in. We measure its volume and dimensions." },
              { n: "02", t: "Configure", d: "Pick a process, material, layer height and infill. The price updates as you go." },
              { n: "03", t: "Order", d: "Leave your details and track the job from queue to shipped." },
            ].map((step) => (
              <li key={step.n}>
                <span className="tabular text-sm" style={{ color: "var(--color-accent)" }}>{step.n}</span>
                <p className="mt-1.5 font-medium">{step.t}</p>
                <p className="mt-1 text-sm leading-relaxed" style={{ color: "var(--color-ink-muted)" }}>
                  {step.d}
                </p>
              </li>
            ))}
          </ol>
        </section>
      </main>

      <SiteFooter shopName={settings.shopName} />
    </>
  );
}

function Stat({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <div>
      <dt className="text-xs font-medium uppercase tracking-wide" style={{ color: "var(--color-ink-faint)" }}>
        {label}
      </dt>
      <dd className="mt-1 text-2xl font-semibold tracking-tight">{value}</dd>
      <p className="mt-1 text-sm" style={{ color: "var(--color-ink-muted)" }}>{note}</p>
    </div>
  );
}
