"use client";

import { formatMoney } from "@/lib/money";
import { PartViewer } from "./part-viewer";
import type { BuilderConfig, CartItem, LineQuote } from "./types";

const SEVERITY_TONE = {
  error: { bg: "var(--color-danger-soft)", fg: "var(--color-danger)" },
  warning: { bg: "var(--color-caution-soft)", fg: "var(--color-caution)" },
  info: { bg: "var(--color-surface)", fg: "var(--color-ink-muted)" },
} as const;

export function PartCard({
  item,
  config,
  quote,
  pending,
  onChange,
  onRemove,
}: {
  item: CartItem;
  config: BuilderConfig;
  quote: LineQuote | undefined;
  pending: boolean;
  onChange: (patch: Partial<CartItem>) => void;
  onRemove: () => void;
}) {
  const service = config.services.find((s) => s.id === item.serviceId);
  const process = service?.processes.find((p) => p.id === item.processId);
  const materials = (service?.materials ?? []).filter(
    (m) => m.processIds.length === 0 || m.processIds.includes(item.processId),
  );
  const material = materials.find((m) => m.id === item.materialId);

  const money = (minor: number) => formatMoney(minor, config.currency, config.locale);

  return (
    <div className="card overflow-hidden">
      <div className="grid gap-5 p-4 sm:grid-cols-[168px_1fr] sm:p-5">
        <div className="flex flex-col gap-2">
          <PartViewer
            source={item.source}
            extension={item.extension}
            className="h-40 w-full sm:h-[168px]"
          />
          <dl className="tabular text-[11px] leading-relaxed" style={{ color: "var(--color-ink-muted)" }}>
            <div className="flex justify-between">
              <dt>Size</dt>
              <dd>
                {fmt(item.geometry.sizeX)} &times; {fmt(item.geometry.sizeY)} &times;{" "}
                {fmt(item.geometry.sizeZ)} mm
              </dd>
            </div>
            <div className="flex justify-between">
              <dt>Volume</dt>
              <dd>{item.geometry.volumeCm3.toFixed(2)} cm&sup3;</dd>
            </div>
            <div className="flex justify-between">
              <dt>Triangles</dt>
              <dd>{item.geometry.triangleCount.toLocaleString()}</dd>
            </div>
          </dl>
        </div>

        <div className="min-w-0">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="truncate font-medium" title={item.originalName}>
                {item.originalName}
              </p>
              <p className="text-xs" style={{ color: "var(--color-ink-faint)" }}>
                {(item.sizeBytes / 1024).toFixed(0)} KB
                {process ? ` · fits ${process.label} build area` : ""}
              </p>
            </div>
            <button
              type="button"
              onClick={onRemove}
              className="btn btn-ghost -mr-2 -mt-1 px-2 py-1 text-xs"
              aria-label={`Remove ${item.originalName}`}
            >
              Remove
            </button>
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <Select
              label="Process"
              value={item.processId}
              onChange={(processId) => onChange({ processId })}
              options={(service?.processes ?? []).map((p) => ({ value: p.id, label: p.label }))}
            />
            <Select
              label="Material"
              value={item.materialId}
              onChange={(materialId) => onChange({ materialId })}
              options={materials.map((m) => ({ value: m.id, label: m.label }))}
            />
            {material && material.colors.length > 0 && (
              <Select
                label="Colour"
                value={item.color}
                onChange={(color) => onChange({ color })}
                options={material.colors.map((c) => ({ value: c, label: c }))}
              />
            )}
            <Select
              label="Layer height"
              value={String(item.layerHeight)}
              onChange={(value) => onChange({ layerHeight: Number(value) })}
              options={(process?.layerHeights ?? []).map((h) => ({
                value: String(h),
                label: `${h} mm${h === process?.defaultLayerHeight ? " (standard)" : ""}`,
              }))}
            />
            <Select
              label="Infill"
              value={String(item.infill)}
              onChange={(value) => onChange({ infill: Number(value) })}
              options={[0.1, 0.2, 0.35, 0.5, 0.8, 1].map((v) => ({
                value: String(v),
                label: `${Math.round(v * 100)}%${v === 0.2 ? " (standard)" : ""}`,
              }))}
            />
            <Select
              label="Finish"
              value={item.finish}
              onChange={(finish) => onChange({ finish })}
              options={config.finishes.map((f) => ({ value: f.key, label: f.label }))}
            />
            <div>
              <label className="label" htmlFor={`qty-${item.localId}`}>Quantity</label>
              <input
                id={`qty-${item.localId}`}
                type="number"
                min={1}
                max={10000}
                value={item.quantity}
                onChange={(e) => {
                  const parsed = Number.parseInt(e.target.value, 10);
                  onChange({ quantity: Number.isFinite(parsed) && parsed > 0 ? parsed : 1 });
                }}
                className="field tabular"
              />
            </div>
          </div>

          {quote?.warnings.map((warning) => (
            <p
              key={warning.code}
              className="mt-3 rounded-md px-3 py-2 text-xs leading-relaxed"
              style={{
                backgroundColor: SEVERITY_TONE[warning.severity].bg,
                color: SEVERITY_TONE[warning.severity].fg,
              }}
            >
              {warning.message}
            </p>
          ))}

          <div
            className="mt-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 pt-3"
            style={{ borderTop: "1px solid var(--color-line)" }}
          >
            {quote && !quote.priceAvailable ? (
              <span className="text-sm font-medium" style={{ color: "var(--color-caution)" }}>
                Manual quote needed
              </span>
            ) : (
              <>
                <span className="text-xs" style={{ color: "var(--color-ink-muted)" }}>
                  {quote && item.quantity > 1 && (
                    <>
                      <span className="tabular">{money(quote.unitPriceMinor)}</span> each
                      {quote.quantityDiscount < 1 &&
                        ` · ${Math.round((1 - quote.quantityDiscount) * 100)}% bulk discount`}
                    </>
                  )}
                  {quote && item.quantity === 1 && quote.breakdown.estimatedHours > 0 && (
                    <>~{formatHours(quote.breakdown.estimatedHours)} on the machine</>
                  )}
                </span>
                <span
                  className="tabular text-lg font-semibold transition-opacity"
                  style={{ opacity: pending ? 0.4 : 1 }}
                >
                  {quote ? money(quote.lineTotalMinor) : "--"}
                </span>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function Select({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
}) {
  return (
    <div>
      <label className="label">{label}</label>
      <select
        className="field"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={options.length <= 1 && options[0]?.value === value}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  );
}

function fmt(mm: number): string {
  return mm >= 100 ? mm.toFixed(0) : mm.toFixed(1);
}

function formatHours(hours: number): string {
  if (hours < 1) return `${Math.max(1, Math.round(hours * 60))} min`;
  return `${hours.toFixed(1)} h`;
}
