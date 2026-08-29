/** Catalog data the builder needs, flattened for the client. */
export interface CatalogMaterial {
  id: string;
  key: string;
  label: string;
  colors: string[];
  processIds: string[];
}

export interface CatalogProcess {
  id: string;
  key: string;
  label: string;
  description: string | null;
  layerHeights: number[];
  defaultLayerHeight: number;
  buildVolume: { x: number; y: number; z: number };
}

export interface CatalogService {
  id: string;
  key: string;
  label: string;
  processes: CatalogProcess[];
  materials: CatalogMaterial[];
}

export interface FinishOption {
  key: string;
  label: string;
}

export interface BuilderConfig {
  services: CatalogService[];
  finishes: FinishOption[];
  currency: string;
  locale: string;
  minimumOrderMinor: number;
  maxFilesPerOrder: number;
  maxUploadMb: number;
  leadTimeNote: string;
}

/** Measurements returned by the upload endpoint. */
export interface PartGeometry {
  volumeCm3: number;
  surfaceAreaCm2: number;
  sizeX: number;
  sizeY: number;
  sizeZ: number;
  triangleCount: number;
  isClosed: boolean | null;
}

export interface QuoteWarning {
  code: string;
  severity: "info" | "warning" | "error";
  message: string;
}

export interface LineQuote {
  fileId: string;
  priceAvailable: boolean;
  requiresReview: boolean;
  unitPriceMinor: number;
  lineTotalMinor: number;
  quantityDiscount: number;
  pricedAtQuantity: number;
  warnings: QuoteWarning[];
  breakdown: {
    printedVolumeCm3: number;
    grams: number;
    estimatedHours: number;
    layerCount: number;
    setupMinor: number;
    materialMinor: number;
    machineMinor: number;
    finishingMinor: number;
  };
}

export interface QuoteTotals {
  subtotalMinor: number;
  shippingMinor: number;
  taxMinor: number;
  totalMinor: number;
}

/** One configured part in the cart. */
export interface CartItem {
  localId: string;
  fileId: string;
  originalName: string;
  sizeBytes: number;
  extension: string;
  geometry: PartGeometry;
  /** Held only for the 3D preview; never re-sent. */
  source: ArrayBuffer | null;
  serviceId: string;
  processId: string;
  materialId: string;
  quantity: number;
  layerHeight: number;
  infill: number;
  color: string;
  finish: string;
}

/** A file being uploaded, or one that failed. */
export interface PendingUpload {
  localId: string;
  name: string;
  error?: string;
}
