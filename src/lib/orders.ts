import { OrderStatus, type Prisma } from "@prisma/client";
import { generatePublicToken, generateReference } from "@/lib/auth";
import { publicBaseUrl } from "@/lib/base-url";
import { prisma } from "@/lib/db";
import {
  newOrderNotification,
  orderConfirmation,
  sendMail,
  statusUpdate,
} from "@/lib/email";
import { roundMinor } from "@/lib/money";
import { getQuoteEngine, hasQuoteEngine, type QuoteResult } from "@/lib/quoting";
import { getSettings, type ShopSettings } from "@/lib/settings";
import { toMaterialSpec, toProcessSpec } from "@/lib/specs";
import type { OrderRequestInput, QuoteItemInput } from "@/lib/validation";

export class OrderError extends Error {
  constructor(message: string, readonly itemIndex?: number) {
    super(message);
    this.name = "OrderError";
  }
}

type FileRow = Prisma.UploadedFileGetPayload<{ include: { orderItem: true } }>;
type ProcessRow = Prisma.ProcessGetPayload<{ include: { serviceType: true; materials: true } }>;
type MaterialRow = Prisma.MaterialGetPayload<object>;

export interface PricedLine {
  input: QuoteItemInput;
  file: FileRow;
  process: ProcessRow;
  material: MaterialRow;
  quote: QuoteResult;
}

/**
 * The single pricing path. Both the live quote endpoint and order creation call
 * this, so the number a customer is shown and the number that gets stored can
 * never diverge -- and a client that posts its own price is simply ignored.
 */
export async function priceItems(items: QuoteItemInput[]): Promise<PricedLine[]> {
  if (items.length === 0) return [];

  // Bulk-load everything up front rather than querying per line.
  const [files, processes, materials] = await Promise.all([
    prisma.uploadedFile.findMany({
      where: { id: { in: unique(items.map((i) => i.fileId)) } },
      include: { orderItem: true },
    }),
    prisma.process.findMany({
      where: { id: { in: unique(items.map((i) => i.processId)) } },
      include: { serviceType: true, materials: true },
    }),
    prisma.material.findMany({
      where: { id: { in: unique(items.map((i) => i.materialId)) } },
    }),
  ]);

  const fileById = byId(files);
  const processById = byId(processes);
  const materialById = byId(materials);

  return items.map((input, index) => {
    const file = fileById.get(input.fileId);
    if (!file) {
      throw new OrderError(
        "That upload is no longer available. Please upload the file again.",
        index,
      );
    }

    const process = processById.get(input.processId);
    if (!process || !process.active) {
      throw new OrderError("That process is not available.", index);
    }

    const material = materialById.get(input.materialId);
    if (!material || !material.active) {
      throw new OrderError("That material is not available.", index);
    }

    if (material.serviceTypeId !== process.serviceTypeId) {
      throw new OrderError(
        `${material.label} is not offered for ${process.label}.`,
        index,
      );
    }

    // A material with no explicit process list is offered across the service.
    if (process.materials.length > 0 &&
        !process.materials.some((m) => m.id === material.id)) {
      throw new OrderError(
        `${material.label} cannot be run on ${process.label}.`,
        index,
      );
    }

    const serviceTypeKey = process.serviceType.key;
    if (!hasQuoteEngine(serviceTypeKey)) {
      throw new OrderError(
        `${process.serviceType.label} orders are not open for automatic quoting yet.`,
        index,
      );
    }

    if (material.colors.length > 0 && input.color && !material.colors.includes(input.color)) {
      throw new OrderError(`${material.label} is not stocked in ${input.color}.`, index);
    }

    const quote = getQuoteEngine(serviceTypeKey).quote({
      geometry: {
        volumeCm3: file.volumeCm3,
        surfaceAreaCm2: file.surfaceAreaCm2,
        sizeX: file.sizeX,
        sizeY: file.sizeY,
        sizeZ: file.sizeZ,
        boundingBox: {
          minX: 0, minY: 0, minZ: 0,
          maxX: file.sizeX, maxY: file.sizeY, maxZ: file.sizeZ,
        },
        triangleCount: file.triangleCount,
        isClosed: file.isClosed,
        degenerateTriangles: file.degenerateTriangles,
      },
      quantity: input.quantity,
      process: toProcessSpec(process),
      material: toMaterialSpec(material),
      layerHeight: input.layerHeight,
      infill: input.infill,
      color: input.color,
      finish: input.finish,
    });

    return { input, file, process, material, quote };
  });
}

export interface OrderTotals {
  subtotalMinor: number;
  shippingMinor: number;
  taxMinor: number;
  totalMinor: number;
}

/** Tax is charged on goods plus shipping, which is the common treatment. */
export function computeTotals(
  lineTotals: readonly number[],
  settings: Pick<ShopSettings, "flatShippingMinor" | "taxRatePercent">,
): OrderTotals {
  const subtotalMinor = lineTotals.reduce((sum, line) => sum + line, 0);
  const shippingMinor = settings.flatShippingMinor;
  const taxMinor = roundMinor(
    ((subtotalMinor + shippingMinor) * settings.taxRatePercent) / 100,
  );
  return {
    subtotalMinor,
    shippingMinor,
    taxMinor,
    totalMinor: subtotalMinor + shippingMinor + taxMinor,
  };
}

export interface CreatedOrder {
  id: string;
  reference: string;
  publicToken: string;
}

export async function createOrder(input: OrderRequestInput): Promise<CreatedOrder> {
  const settings = await getSettings();
  const lines = await priceItems(input.items);

  for (const [index, line] of lines.entries()) {
    if (line.file.orderItem) {
      throw new OrderError(
        "That file has already been submitted with another order. Please upload it again.",
        index,
      );
    }
  }

  const needsReview = lines.some((line) => !line.quote.priceAvailable || line.quote.requiresReview);
  const totals = computeTotals(lines.map((l) => l.quote.lineTotalMinor), settings);

  // Every item needing a manual quote makes the automatic minimum meaningless,
  // so the check only applies when we actually managed to price the whole job.
  const fullyPriced = lines.every((line) => line.quote.priceAvailable);
  if (fullyPriced && totals.subtotalMinor < settings.minimumOrderMinor) {
    throw new OrderError(
      `Orders start at ${settings.minimumOrderMinor / 100} ${settings.currency}. ` +
      "Please add another part or increase the quantity.",
    );
  }

  const order = await prisma.$transaction(async (tx) => {
    const created = await tx.order.create({
      data: {
        reference: generateReference(),
        publicToken: generatePublicToken(),
        status: OrderStatus.SUBMITTED,
        customerName: input.customer.name,
        customerEmail: input.customer.email.toLowerCase(),
        customerPhone: input.customer.phone || null,
        company: input.customer.company || null,
        shippingLine1: input.shipping?.line1 || null,
        shippingLine2: input.shipping?.line2 || null,
        shippingCity: input.shipping?.city || null,
        shippingRegion: input.shipping?.region || null,
        shippingPostalCode: input.shipping?.postalCode || null,
        shippingCountry: input.shipping?.country || null,
        notes: input.notes || null,
        currency: settings.currency,
        needsReview,
        ...totals,
        items: {
          create: lines.map((line) => ({
            serviceTypeId: line.process.serviceTypeId,
            processId: line.process.id,
            materialId: line.material.id,
            fileId: line.file.id,
            quantity: line.input.quantity,
            layerHeight: line.input.layerHeight ?? null,
            infill: line.input.infill ?? null,
            color: line.input.color || null,
            options: { finish: line.input.finish ?? "standard" },
            unitPriceMinor: line.quote.unitPriceMinor,
            lineTotalMinor: line.quote.lineTotalMinor,
            warnings: line.quote.warnings as unknown as Prisma.InputJsonValue,
          })),
        },
        events: {
          create: {
            kind: "created",
            message: "Order received.",
            customerVisible: true,
            toStatus: OrderStatus.SUBMITTED,
          },
        },
      },
    });
    return created;
  });

  // Mail is sent after the transaction commits: a mail outage must never lose
  // an order that the customer has already been told was placed.
  const baseUrl = await publicBaseUrl();
  const confirmation = orderConfirmation(order, settings.shopName, baseUrl);
  await Promise.all([
    sendMail({ ...confirmation, to: order.customerEmail }),
    sendMail(
      newOrderNotification({
        reference: order.reference,
        customerName: order.customerName,
        customerEmail: order.customerEmail,
        itemCount: lines.length,
        needsReview,
      }, baseUrl),
    ),
  ]);

  return { id: order.id, reference: order.reference, publicToken: order.publicToken };
}

/** Transitions an operator is allowed to make from each state. */
export const ALLOWED_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  [OrderStatus.SUBMITTED]: [OrderStatus.QUOTED, OrderStatus.ACCEPTED, OrderStatus.CANCELLED],
  [OrderStatus.QUOTED]: [OrderStatus.ACCEPTED, OrderStatus.SUBMITTED, OrderStatus.CANCELLED],
  [OrderStatus.ACCEPTED]: [OrderStatus.IN_PRODUCTION, OrderStatus.CANCELLED],
  [OrderStatus.IN_PRODUCTION]: [OrderStatus.SHIPPED, OrderStatus.COMPLETED, OrderStatus.CANCELLED],
  [OrderStatus.SHIPPED]: [OrderStatus.COMPLETED],
  [OrderStatus.COMPLETED]: [],
  [OrderStatus.CANCELLED]: [OrderStatus.SUBMITTED],
};

/** Default customer-facing wording for each transition. */
const STATUS_MESSAGES: Record<OrderStatus, string> = {
  [OrderStatus.SUBMITTED]: "Your order has been reopened and is back with us for review.",
  [OrderStatus.QUOTED]: "We have priced your order. Please review the quote and confirm.",
  [OrderStatus.ACCEPTED]: "Your order is confirmed and queued for production.",
  [OrderStatus.IN_PRODUCTION]: "Your parts are on the machine.",
  [OrderStatus.SHIPPED]: "Your order has shipped.",
  [OrderStatus.COMPLETED]: "Your order is complete. Thank you.",
  [OrderStatus.CANCELLED]: "Your order has been cancelled.",
};

export interface TransitionOptions {
  actor: string;
  notifyCustomer?: boolean;
  /** Overrides the default wording for this status. */
  message?: string;
}

export async function transitionOrder(
  orderId: string,
  toStatus: OrderStatus,
  options: TransitionOptions,
): Promise<void> {
  const order = await prisma.order.findUnique({ where: { id: orderId } });
  if (!order) throw new OrderError("Order not found.");

  if (order.status === toStatus) return;

  if (!ALLOWED_TRANSITIONS[order.status].includes(toStatus)) {
    throw new OrderError(
      `An order cannot go from ${humanStatus(order.status)} to ${humanStatus(toStatus)}.`,
    );
  }

  const message = options.message?.trim() || STATUS_MESSAGES[toStatus];

  await prisma.$transaction([
    prisma.order.update({ where: { id: orderId }, data: { status: toStatus } }),
    prisma.orderEvent.create({
      data: {
        orderId,
        kind: "status",
        message,
        customerVisible: true,
        actor: options.actor,
        fromStatus: order.status,
        toStatus,
      },
    }),
  ]);

  if (options.notifyCustomer) {
    const [settings, baseUrl] = await Promise.all([getSettings(), publicBaseUrl()]);
    const mail = statusUpdate(order, message, settings.shopName, baseUrl);
    await sendMail({ ...mail, to: order.customerEmail });
  }
}

export async function addOrderNote(
  orderId: string,
  message: string,
  options: { actor: string; customerVisible: boolean },
): Promise<void> {
  await prisma.orderEvent.create({
    data: {
      orderId,
      kind: "note",
      message,
      customerVisible: options.customerVisible,
      actor: options.actor,
    },
  });
}

/**
 * Sets or clears an operator's manual price for one line, then rebuilds the
 * order totals. Passing null restores the engine's own figure.
 */
export async function setItemPriceOverride(
  itemId: string,
  overrideMinor: number | null,
  actor: string,
): Promise<void> {
  const item = await prisma.orderItem.findUnique({
    where: { id: itemId },
    include: { order: true, file: true },
  });
  if (!item) throw new OrderError("Order item not found.");

  await prisma.orderItem.update({
    where: { id: itemId },
    data: { priceOverrideMinor: overrideMinor },
  });

  await recalculateOrderTotals(item.orderId);

  await prisma.orderEvent.create({
    data: {
      orderId: item.orderId,
      kind: "price",
      message:
        overrideMinor === null
          ? `Manual price cleared on "${item.file.originalName}"; the calculated price applies again.`
          : `Manual price set on "${item.file.originalName}".`,
      customerVisible: false,
      actor,
    },
  });
}

/** Effective price of a line: the operator's override when present. */
export function effectiveLineTotal(item: {
  lineTotalMinor: number;
  priceOverrideMinor: number | null;
}): number {
  return item.priceOverrideMinor ?? item.lineTotalMinor;
}

export async function recalculateOrderTotals(orderId: string): Promise<OrderTotals> {
  const [order, settings] = await Promise.all([
    prisma.order.findUnique({ where: { id: orderId }, include: { items: true } }),
    getSettings(),
  ]);
  if (!order) throw new OrderError("Order not found.");

  const totals = computeTotals(order.items.map(effectiveLineTotal), settings);
  await prisma.order.update({ where: { id: orderId }, data: totals });
  return totals;
}

export function humanStatus(status: OrderStatus): string {
  return status
    .toLowerCase()
    .split("_")
    .map((word) => word[0].toUpperCase() + word.slice(1))
    .join(" ");
}

function unique(values: string[]): string[] {
  return [...new Set(values)];
}

function byId<T extends { id: string }>(rows: T[]): Map<string, T> {
  return new Map(rows.map((row) => [row.id, row]));
}
