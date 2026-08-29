"use client";

import type { BuilderConfig } from "./types";

export interface CustomerDetails {
  name: string;
  email: string;
  phone: string;
  company: string;
  line1: string;
  line2: string;
  city: string;
  region: string;
  postalCode: string;
  country: string;
  notes: string;
}

export const EMPTY_DETAILS: CustomerDetails = {
  name: "", email: "", phone: "", company: "",
  line1: "", line2: "", city: "", region: "", postalCode: "", country: "",
  notes: "",
};

export function DetailsForm({
  details,
  errors,
  config,
  onChange,
}: {
  details: CustomerDetails;
  errors: Record<string, string>;
  config: BuilderConfig;
  onChange: (patch: Partial<CustomerDetails>) => void;
}) {
  const set = (key: keyof CustomerDetails) => (value: string) => onChange({ [key]: value });

  return (
    <div className="space-y-6">
      <section className="card p-5">
        <h2 className="font-semibold">Your details</h2>
        <p className="mt-1 text-sm" style={{ color: "var(--color-ink-muted)" }}>
          No account needed. We will email you a link to follow the job.
        </p>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Field label="Name" required value={details.name} onChange={set("name")}
                 error={errors["customer.name"]} autoComplete="name" />
          <Field label="Email" required type="email" value={details.email} onChange={set("email")}
                 error={errors["customer.email"]} autoComplete="email" />
          <Field label="Phone" value={details.phone} onChange={set("phone")}
                 error={errors["customer.phone"]} autoComplete="tel" />
          <Field label="Company" value={details.company} onChange={set("company")}
                 error={errors["customer.company"]} autoComplete="organization" />
        </div>
      </section>

      <section className="card p-5">
        <h2 className="font-semibold">Delivery</h2>
        <p className="mt-1 text-sm" style={{ color: "var(--color-ink-muted)" }}>
          Leave blank if you would rather collect, or sort this out with us later.
        </p>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Field label="Address" value={details.line1} onChange={set("line1")}
                   autoComplete="address-line1" />
          </div>
          <div className="sm:col-span-2">
            <Field label="Address line 2" value={details.line2} onChange={set("line2")}
                   autoComplete="address-line2" />
          </div>
          <Field label="City" value={details.city} onChange={set("city")}
                 autoComplete="address-level2" />
          <Field label="Region / State" value={details.region} onChange={set("region")}
                 autoComplete="address-level1" />
          <Field label="Postal code" value={details.postalCode} onChange={set("postalCode")}
                 autoComplete="postal-code" />
          <Field label="Country" value={details.country} onChange={set("country")}
                 autoComplete="country-name" />
        </div>
      </section>

      <section className="card p-5">
        <h2 className="font-semibold">Anything we should know?</h2>
        <p className="mt-1 text-sm" style={{ color: "var(--color-ink-muted)" }}>
          Tolerances that matter, a deadline, how the part will be used. {config.leadTimeNote}
        </p>
        <textarea
          className="field mt-4 min-h-28 resize-y"
          value={details.notes}
          maxLength={4000}
          onChange={(e) => onChange({ notes: e.target.value })}
          placeholder="Optional"
        />
      </section>
    </div>
  );
}

function Field({
  label,
  value,
  onChange,
  error,
  required = false,
  type = "text",
  autoComplete,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  required?: boolean;
  type?: string;
  autoComplete?: string;
}) {
  const id = `field-${label.toLowerCase().replace(/[^a-z]+/g, "-")}`;
  return (
    <div>
      <label className="label" htmlFor={id}>
        {label}
        {required && <span style={{ color: "var(--color-accent)" }}> *</span>}
      </label>
      <input
        id={id}
        type={type}
        value={value}
        required={required}
        autoComplete={autoComplete}
        aria-invalid={Boolean(error)}
        onChange={(e) => onChange(e.target.value)}
        className="field"
        style={error ? { borderColor: "var(--color-danger)" } : undefined}
      />
      {error && (
        <p className="mt-1 text-xs" style={{ color: "var(--color-danger)" }}>{error}</p>
      )}
    </div>
  );
}
