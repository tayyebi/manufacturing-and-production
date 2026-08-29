"use client";

import { useActionState } from "react";
import {
  saveMaterialAction,
  saveProcessAction,
  saveSettingsAction,
  type ActionState,
} from "@/app/admin/actions";
import { ActionFeedback, SubmitButton } from "./form-bits";

const INITIAL: ActionState = {};

export interface MaterialRow {
  id: string;
  label: string;
  key: string;
  density: number;
  pricePerGramMajor: number;
  timeMultiplier: number;
  colors: string[];
  active: boolean;
  processLabels: string[];
}

export function MaterialForm({ material, currency }: { material: MaterialRow; currency: string }) {
  const [state, action] = useActionState(saveMaterialAction, INITIAL);

  return (
    <form action={action} className="card p-4">
      <input type="hidden" name="id" value={material.id} />

      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-medium">
          {material.label}{" "}
          <span className="tabular text-xs" style={{ color: "var(--color-ink-faint)" }}>
            {material.key}
          </span>
        </h3>
        <span className="text-xs" style={{ color: "var(--color-ink-faint)" }}>
          {material.processLabels.join(", ") || "all processes"}
        </span>
      </div>

      <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Input label="Name" name="label" defaultValue={material.label} />
        <Input
          label={`Price per gram (${currency})`}
          name="pricePerGram"
          defaultValue={material.pricePerGramMajor}
          step="0.0001"
        />
        <Input label="Density (g/cm³)" name="density" defaultValue={material.density} step="0.01" />
        <Input
          label="Time multiplier"
          name="timeMultiplier"
          defaultValue={material.timeMultiplier}
          step="0.05"
          hint="1 = normal speed"
        />
        <div className="sm:col-span-2 lg:col-span-3">
          <Input label="Colours (comma separated)" name="colors"
                 defaultValue={material.colors.join(", ")} type="text" />
        </div>
        <label className="flex items-end gap-2 pb-2 text-sm">
          <input type="checkbox" name="active" defaultChecked={material.active} />
          Offered
        </label>
      </div>

      <div className="mt-3 flex items-center gap-3">
        <SubmitButton className="btn btn-secondary">Save</SubmitButton>
        <ActionFeedback state={state} />
      </div>
    </form>
  );
}

export interface ProcessRow {
  id: string;
  key: string;
  label: string;
  description: string | null;
  setupFeeMajor: number;
  hourlyRateMajor: number;
  throughput: number;
  secondsPerLayer: number;
  buildVolume: { x: number; y: number; z: number };
  layerHeights: number[];
  defaultLayerHeight: number;
  active: boolean;
}

export function ProcessForm({ process, currency }: { process: ProcessRow; currency: string }) {
  const [state, action] = useActionState(saveProcessAction, INITIAL);

  return (
    <form action={action} className="card p-4">
      <input type="hidden" name="id" value={process.id} />

      <h3 className="font-medium">
        {process.label}{" "}
        <span className="tabular text-xs" style={{ color: "var(--color-ink-faint)" }}>
          {process.key}
        </span>
      </h3>

      <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Input label="Name" name="label" defaultValue={process.label} type="text" />
        <Input label={`Setup fee (${currency})`} name="setupFee"
               defaultValue={process.setupFeeMajor} step="0.01" />
        <Input label={`Machine rate (${currency}/h)`} name="hourlyRate"
               defaultValue={process.hourlyRateMajor} step="0.01" />
        <Input label="Throughput (cm³/h)" name="throughput" defaultValue={process.throughput}
               step="0.1" hint="measured at the standard layer height" />
        <Input label="Seconds per layer" name="secondsPerLayer"
               defaultValue={process.secondsPerLayer} step="0.5"
               hint="travel and z-moves" />
        <Input label="Build X (mm)" name="buildX" defaultValue={process.buildVolume.x} step="1" />
        <Input label="Build Y (mm)" name="buildY" defaultValue={process.buildVolume.y} step="1" />
        <Input label="Build Z (mm)" name="buildZ" defaultValue={process.buildVolume.z} step="1" />
        <Input label="Layer heights (mm)" name="layerHeights" type="text"
               defaultValue={process.layerHeights.join(", ")} />
        <Input label="Standard layer height" name="defaultLayerHeight"
               defaultValue={process.defaultLayerHeight} step="0.01" />
        <div className="sm:col-span-2">
          <Input label="Description" name="description" type="text"
                 defaultValue={process.description ?? ""} />
        </div>
        <label className="flex items-end gap-2 pb-2 text-sm">
          <input type="checkbox" name="active" defaultChecked={process.active} />
          Offered
        </label>
      </div>

      <div className="mt-3 flex items-center gap-3">
        <SubmitButton className="btn btn-secondary">Save</SubmitButton>
        <ActionFeedback state={state} />
      </div>
    </form>
  );
}

export interface SettingsRow {
  shopName: string;
  shopEmail: string;
  currency: string;
  locale: string;
  taxRatePercent: number;
  flatShippingMajor: number;
  minimumOrderMajor: number;
  leadTimeNote: string;
}

export function SettingsForm({ settings }: { settings: SettingsRow }) {
  const [state, action] = useActionState(saveSettingsAction, INITIAL);

  return (
    <form action={action} className="card space-y-4 p-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <Input label="Shop name" name="shopName" type="text" defaultValue={settings.shopName} />
        <Input label="Contact email" name="shopEmail" type="text" defaultValue={settings.shopEmail} />
        <Input label="Currency code" name="currency" type="text" defaultValue={settings.currency}
               hint="Three letters, e.g. USD or IRR" />
        <Input label="Locale" name="locale" type="text" defaultValue={settings.locale}
               hint="Formats prices and dates, e.g. en-US" />
        <Input label="Tax rate (%)" name="taxRatePercent"
               defaultValue={settings.taxRatePercent} step="0.01" />
        <Input label="Flat shipping" name="flatShipping"
               defaultValue={settings.flatShippingMajor} step="0.01" />
        <Input label="Minimum order" name="minimumOrder"
               defaultValue={settings.minimumOrderMajor} step="0.01"
               hint="0 for no minimum" />
        <div className="sm:col-span-2">
          <Input label="Lead time note" name="leadTimeNote" type="text"
                 defaultValue={settings.leadTimeNote}
                 hint="Shown on the order form" />
        </div>
      </div>

      <div className="flex items-center gap-3">
        <SubmitButton>Save settings</SubmitButton>
        <ActionFeedback state={state} />
      </div>
    </form>
  );
}

function Input({
  label,
  name,
  defaultValue,
  step,
  type = "number",
  hint,
}: {
  label: string;
  name: string;
  defaultValue: string | number;
  step?: string;
  type?: string;
  hint?: string;
}) {
  const id = `${name}-${label.replace(/\W+/g, "")}`;
  return (
    <div>
      <label className="label" htmlFor={id}>{label}</label>
      <input
        id={id}
        name={name}
        type={type}
        step={step}
        min={type === "number" ? 0 : undefined}
        defaultValue={defaultValue}
        className={type === "number" ? "field tabular" : "field"}
      />
      {hint && (
        <p className="mt-1 text-xs" style={{ color: "var(--color-ink-faint)" }}>{hint}</p>
      )}
    </div>
  );
}
