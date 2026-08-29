import type { Metadata } from "next";
import { SettingsForm, type SettingsRow } from "@/components/admin/catalog-forms";
import { RecalculateForm } from "@/components/admin/recalculate-form";
import { toMajor } from "@/lib/money";
import { getSettings } from "@/lib/settings";

export const metadata: Metadata = { title: "Settings" };

// Live operator data: never prerender or cache it.
export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const settings = await getSettings();

  const row: SettingsRow = {
    shopName: settings.shopName,
    shopEmail: settings.shopEmail,
    currency: settings.currency,
    locale: settings.locale,
    taxRatePercent: settings.taxRatePercent,
    flatShippingMajor: toMajor(settings.flatShippingMinor, settings.currency),
    minimumOrderMajor: toMajor(settings.minimumOrderMinor, settings.currency),
    leadTimeNote: settings.leadTimeNote,
  };

  return (
    <div className="max-w-3xl">
      <h1 className="text-xl font-semibold tracking-tight">Settings</h1>
      <p className="mt-1 text-sm" style={{ color: "var(--color-ink-muted)" }}>
        Shop-wide values. Changing the currency does not convert existing orders -- each order keeps
        the currency it was placed in.
      </p>

      <div className="mt-6">
        <SettingsForm settings={row} />
      </div>

      <section className="card mt-6 p-5">
        <h2 className="font-semibold">Recalculate open orders</h2>
        <p className="mt-1 text-sm" style={{ color: "var(--color-ink-muted)" }}>
          Tax and shipping are stored on each order as it is placed. After changing either, run this
          to bring submitted and quoted orders in line. Accepted and later orders are left alone --
          their price has already been agreed with the customer.
        </p>
        <RecalculateForm />
      </section>
    </div>
  );
}
