"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { EmptyState, Notice } from "@/components/ui";
import { DetailsForm, EMPTY_DETAILS, type CustomerDetails } from "./details-form";
import { OrderSummary } from "./order-summary";
import { PartCard } from "./part-card";
import type {
  BuilderConfig,
  CartItem,
  LineQuote,
  PendingUpload,
  QuoteTotals,
} from "./types";

type Stage = "configure" | "details";

export function QuoteBuilder({ config }: { config: BuilderConfig }) {
  const router = useRouter();
  const [items, setItems] = useState<CartItem[]>([]);
  const [uploads, setUploads] = useState<PendingUpload[]>([]);
  const [quotes, setQuotes] = useState<Record<string, LineQuote>>({});
  const [totals, setTotals] = useState<QuoteTotals | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [stage, setStage] = useState<Stage>("configure");
  const [details, setDetails] = useState<CustomerDetails>(EMPTY_DETAILS);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [dragging, setDragging] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // --- uploading --------------------------------------------------------
  const addFiles = useCallback(
    async (fileList: FileList | File[]) => {
      const incoming = Array.from(fileList);
      const room = config.maxFilesPerOrder - items.length - uploads.length;

      if (room <= 0) {
        setQuoteError(`An order can hold at most ${config.maxFilesPerOrder} files.`);
        return;
      }
      const accepted = incoming.slice(0, room);
      if (accepted.length < incoming.length) {
        setQuoteError(
          `Only the first ${accepted.length} file(s) were added -- an order can hold ` +
          `${config.maxFilesPerOrder}.`,
        );
      }

      await Promise.all(accepted.map(uploadOne));
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [config.maxFilesPerOrder, items.length, uploads.length],
  );

  async function uploadOne(file: File) {
    const localId = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    setUploads((current) => [...current, { localId, name: file.name }]);

    try {
      const body = new FormData();
      body.append("file", file);
      const response = await fetch("/api/upload", { method: "POST", body });
      const payload = await response.json();

      if (!response.ok) {
        setUploads((current) =>
          current.map((u) => (u.localId === localId ? { ...u, error: payload.error } : u)),
        );
        return;
      }

      // Kept in memory purely to drive the 3D preview.
      const source = await file.arrayBuffer();
      setUploads((current) => current.filter((u) => u.localId !== localId));
      setItems((current) => [
        ...current,
        normalizeItem(
          {
            localId,
            fileId: payload.fileId,
            originalName: payload.originalName,
            sizeBytes: payload.sizeBytes,
            extension: extensionOf(payload.originalName),
            geometry: payload.geometry,
            source,
            serviceId: "",
            processId: "",
            materialId: "",
            quantity: 1,
            layerHeight: 0,
            infill: 0.2,
            color: "",
            finish: "standard",
          },
          config,
        ),
      ]);
    } catch {
      setUploads((current) =>
        current.map((u) =>
          u.localId === localId
            ? { ...u, error: "Upload failed. Check your connection and try again." }
            : u,
        ),
      );
    }
  }

  // --- live quoting -----------------------------------------------------
  // Keyed on exactly the fields that affect price, so cosmetic re-renders and
  // typing in the details form never trigger a request.
  const quoteKey = useMemo(
    () =>
      JSON.stringify(
        items.map((i) => [
          i.fileId, i.processId, i.materialId, i.quantity,
          i.layerHeight, i.infill, i.color, i.finish,
        ]),
      ),
    [items],
  );

  useEffect(() => {
    if (items.length === 0) {
      setQuotes({});
      setTotals(null);
      setQuoteError(null);
      return;
    }

    const controller = new AbortController();
    setQuoting(true);

    const timer = setTimeout(async () => {
      try {
        const response = await fetch("/api/quote", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            items: items.map((i) => ({
              fileId: i.fileId,
              serviceTypeKey: serviceKeyOf(i, config),
              processId: i.processId,
              materialId: i.materialId,
              quantity: i.quantity,
              layerHeight: i.layerHeight,
              infill: i.infill,
              color: i.color || undefined,
              finish: i.finish,
            })),
          }),
        });

        const payload = await response.json();
        if (!response.ok) {
          setQuoteError(payload.error ?? "Could not calculate a price.");
          return;
        }

        setQuoteError(null);
        setQuotes(
          Object.fromEntries((payload.lines as LineQuote[]).map((line) => [line.fileId, line])),
        );
        setTotals(payload.totals);
      } catch (error) {
        if ((error as Error).name !== "AbortError") {
          setQuoteError("Could not reach the pricing service.");
        }
      } finally {
        setQuoting(false);
      }
    }, 300);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quoteKey]);

  // --- mutations --------------------------------------------------------
  const updateItem = (localId: string, patch: Partial<CartItem>) => {
    setItems((current) =>
      current.map((item) =>
        item.localId === localId ? normalizeItem({ ...item, ...patch }, config) : item,
      ),
    );
  };

  const removeItem = (localId: string) => {
    setItems((current) => current.filter((item) => item.localId !== localId));
  };

  // --- submitting -------------------------------------------------------
  async function submit() {
    setSubmitting(true);
    setSubmitError(null);
    setFieldErrors({});

    try {
      const response = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: items.map((i) => ({
            fileId: i.fileId,
            serviceTypeKey: serviceKeyOf(i, config),
            processId: i.processId,
            materialId: i.materialId,
            quantity: i.quantity,
            layerHeight: i.layerHeight,
            infill: i.infill,
            color: i.color || undefined,
            finish: i.finish,
          })),
          customer: {
            name: details.name,
            email: details.email,
            phone: details.phone,
            company: details.company,
          },
          shipping: {
            line1: details.line1,
            line2: details.line2,
            city: details.city,
            region: details.region,
            postalCode: details.postalCode,
            country: details.country,
          },
          notes: details.notes,
        }),
      });

      const payload = await response.json();
      if (!response.ok) {
        setSubmitError(payload.error ?? "Could not place that order.");
        setFieldErrors(payload.fields ?? {});
        return;
      }

      router.push(`${payload.trackingPath}?placed=1`);
    } catch {
      setSubmitError("Could not reach the server. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  const reviewCount = items.filter((i) => quotes[i.fileId]?.priceAvailable === false).length;
  const belowMinimum =
    totals !== null && reviewCount === 0 && totals.subtotalMinor < config.minimumOrderMinor;
  const canContinue = items.length > 0 && !quoting && !belowMinimum;

  if (config.services.length === 0) {
    return (
      <Notice tone="caution" title="Online ordering is closed">
        No services are currently open for automatic quoting. Please contact us directly.
      </Notice>
    );
  }

  return (
    <div>
      <div className="mb-6 flex items-center gap-3">
        <StageDot active={stage === "configure"} done={stage === "details"} label="1. Parts" />
        <div className="h-px flex-1" style={{ background: "var(--color-line)" }} />
        <StageDot active={stage === "details"} done={false} label="2. Details" />
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="space-y-4">
          {stage === "configure" ? (
            <>
              <DropZone
                dragging={dragging}
                config={config}
                onDraggingChange={setDragging}
                onFiles={addFiles}
                inputRef={fileInputRef}
                disabled={items.length + uploads.length >= config.maxFilesPerOrder}
              />

              {quoteError && <Notice tone="danger">{quoteError}</Notice>}

              {uploads.map((upload) => (
                <div key={upload.localId} className="card px-4 py-3 text-sm">
                  <div className="flex items-center justify-between gap-3">
                    <span className="truncate">{upload.name}</span>
                    {upload.error ? (
                      <button
                        type="button"
                        className="btn btn-ghost px-2 py-1 text-xs"
                        onClick={() =>
                          setUploads((c) => c.filter((u) => u.localId !== upload.localId))
                        }
                      >
                        Dismiss
                      </button>
                    ) : (
                      <span style={{ color: "var(--color-ink-muted)" }}>Measuring&hellip;</span>
                    )}
                  </div>
                  {upload.error && (
                    <p className="mt-1.5 text-xs" style={{ color: "var(--color-danger)" }}>
                      {upload.error}
                    </p>
                  )}
                </div>
              ))}

              {items.length === 0 && uploads.length === 0 && (
                <EmptyState title="No parts yet">
                  Add an STL or OBJ above and we will measure it and price it right away.
                </EmptyState>
              )}

              {items.map((item) => (
                <PartCard
                  key={item.localId}
                  item={item}
                  config={config}
                  quote={quotes[item.fileId]}
                  pending={quoting}
                  onChange={(patch) => updateItem(item.localId, patch)}
                  onRemove={() => removeItem(item.localId)}
                />
              ))}
            </>
          ) : (
            <>
              {submitError && <Notice tone="danger">{submitError}</Notice>}
              <DetailsForm
                details={details}
                errors={fieldErrors}
                config={config}
                onChange={(patch) => setDetails((current) => ({ ...current, ...patch }))}
              />
            </>
          )}
        </div>

        <div>
          <OrderSummary
            config={config}
            totals={totals}
            itemCount={items.length}
            reviewCount={reviewCount}
            pending={quoting}
          >
            {stage === "configure" ? (
              <button
                type="button"
                className="btn btn-primary w-full py-2.5"
                disabled={!canContinue}
                onClick={() => setStage("details")}
              >
                {items.length === 0 ? "Add a part to continue" : "Continue"}
              </button>
            ) : (
              <div className="space-y-2">
                <button
                  type="button"
                  className="btn btn-primary w-full py-2.5"
                  disabled={submitting}
                  onClick={submit}
                >
                  {submitting ? "Placing order…" : "Place order"}
                </button>
                <button
                  type="button"
                  className="btn btn-secondary w-full"
                  disabled={submitting}
                  onClick={() => setStage("configure")}
                >
                  Back to parts
                </button>
              </div>
            )}
          </OrderSummary>
        </div>
      </div>
    </div>
  );
}

function DropZone({
  dragging,
  config,
  onDraggingChange,
  onFiles,
  inputRef,
  disabled,
}: {
  dragging: boolean;
  config: BuilderConfig;
  onDraggingChange: (value: boolean) => void;
  onFiles: (files: FileList | File[]) => void;
  inputRef: React.RefObject<HTMLInputElement | null>;
  disabled: boolean;
}) {
  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        if (!disabled) onDraggingChange(true);
      }}
      onDragLeave={() => onDraggingChange(false)}
      onDrop={(e) => {
        e.preventDefault();
        onDraggingChange(false);
        if (!disabled && e.dataTransfer.files.length > 0) onFiles(e.dataTransfer.files);
      }}
      className="rounded-lg px-6 py-10 text-center transition-colors"
      style={{
        border: `1.5px dashed ${dragging ? "var(--color-accent)" : "var(--color-line-strong)"}`,
        backgroundColor: dragging ? "var(--color-accent-soft)" : "transparent",
        opacity: disabled ? 0.55 : 1,
      }}
    >
      <p className="font-medium">Drop your parts here</p>
      <p className="mt-1 text-sm" style={{ color: "var(--color-ink-muted)" }}>
        STL or OBJ, up to {config.maxUploadMb} MB each, {config.maxFilesPerOrder} per order.
      </p>
      <button
        type="button"
        className="btn btn-secondary mt-4"
        disabled={disabled}
        onClick={() => inputRef.current?.click()}
      >
        Choose files
      </button>
      <input
        ref={inputRef}
        type="file"
        multiple
        accept=".stl,.obj"
        className="hidden"
        onChange={(e) => {
          if (e.target.files) onFiles(e.target.files);
          e.target.value = "";
        }}
      />
    </div>
  );
}

function StageDot({ active, done, label }: { active: boolean; done: boolean; label: string }) {
  return (
    <span
      className="text-sm font-medium"
      style={{
        color: active
          ? "var(--color-accent)"
          : done
            ? "var(--color-ink)"
            : "var(--color-ink-faint)",
      }}
    >
      {label}
    </span>
  );
}

/**
 * Forces an item's dependent fields back into a valid combination after any
 * change -- switching process can strand a material, and switching material can
 * strand a colour. Doing it in one place means no control can produce a
 * selection the server would reject.
 */
function normalizeItem(item: CartItem, config: BuilderConfig): CartItem {
  const service =
    config.services.find((s) => s.id === item.serviceId) ?? config.services[0];

  const process =
    service.processes.find((p) => p.id === item.processId) ?? service.processes[0];

  const materials = service.materials.filter(
    (m) => m.processIds.length === 0 || m.processIds.includes(process.id),
  );
  const material = materials.find((m) => m.id === item.materialId) ?? materials[0];

  const layerHeight = process.layerHeights.includes(item.layerHeight)
    ? item.layerHeight
    : process.defaultLayerHeight;

  const color =
    material && material.colors.includes(item.color)
      ? item.color
      : (material?.colors[0] ?? "");

  const finish = config.finishes.some((f) => f.key === item.finish)
    ? item.finish
    : "standard";

  return {
    ...item,
    serviceId: service.id,
    processId: process.id,
    materialId: material?.id ?? "",
    layerHeight,
    color,
    finish,
    quantity: Math.max(1, Math.min(10_000, Math.floor(item.quantity) || 1)),
  };
}

function serviceKeyOf(item: CartItem, config: BuilderConfig): string {
  return config.services.find((s) => s.id === item.serviceId)?.key ?? "";
}

function extensionOf(filename: string): string {
  const dot = filename.lastIndexOf(".");
  return dot === -1 ? "" : filename.slice(dot + 1).toLowerCase();
}
