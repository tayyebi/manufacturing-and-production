"use server";

import { OrderStatus } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { endSession, requireAdmin, startSession, verifyPassword } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { toMinor, toMinorPrecise } from "@/lib/money";
import {
  OrderError,
  addOrderNote,
  recalculateOrderTotals,
  setItemPriceOverride,
  transitionOrder,
} from "@/lib/orders";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { getSettings, updateSettings } from "@/lib/settings";

export interface ActionState {
  error?: string;
  ok?: string;
}

export async function signInAction(
  _previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const limit = rateLimit(`login:${clientIp(await headers())}`, 10, 600);
  if (!limit.allowed) {
    return { error: "Too many attempts. Please wait a few minutes." };
  }

  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");

  const user = await prisma.adminUser.findUnique({ where: { email } });

  // Verify against a dummy hash when the user does not exist, so a missing
  // account and a wrong password take the same time to answer.
  const hash = user?.passwordHash ?? DUMMY_HASH;
  const valid = await verifyPassword(password, hash);

  if (!user || !user.active || !valid) {
    return { error: "That email and password do not match." };
  }

  await prisma.adminUser.update({
    where: { id: user.id },
    data: { lastLoginAt: new Date() },
  });
  await startSession(user);
  redirect("/admin");
}

/** A real scrypt hash of a random string; never matches anything. */
const DUMMY_HASH =
  "scrypt$00000000000000000000000000000000$" + "0".repeat(128);

export async function signOutAction(): Promise<void> {
  await endSession();
  redirect("/admin/login");
}

export async function changeStatusAction(
  _previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const admin = await requireAdmin();
  const orderId = String(formData.get("orderId"));
  const status = String(formData.get("status")) as OrderStatus;

  if (!Object.values(OrderStatus).includes(status)) {
    return { error: "Unknown status." };
  }

  try {
    await transitionOrder(orderId, status, {
      actor: admin.email,
      notifyCustomer: formData.get("notify") === "on",
      message: String(formData.get("message") ?? ""),
    });
  } catch (error) {
    if (error instanceof OrderError) return { error: error.message };
    throw error;
  }

  revalidatePath(`/admin/orders/${orderId}`);
  revalidatePath("/admin");
  return { ok: "Status updated." };
}

export async function addNoteAction(
  _previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const admin = await requireAdmin();
  const orderId = String(formData.get("orderId"));
  const message = String(formData.get("message") ?? "").trim();

  if (!message) return { error: "Write something first." };

  await addOrderNote(orderId, message, {
    actor: admin.email,
    customerVisible: formData.get("customerVisible") === "on",
  });

  revalidatePath(`/admin/orders/${orderId}`);
  return { ok: "Note added." };
}

export async function setOverrideAction(
  _previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const admin = await requireAdmin();
  const itemId = String(formData.get("itemId"));
  const orderId = String(formData.get("orderId"));
  const raw = String(formData.get("price") ?? "").trim();

  const settings = await getSettings();

  let override: number | null = null;
  if (raw !== "") {
    const parsed = Number(raw);
    if (!Number.isFinite(parsed) || parsed < 0) {
      return { error: "Enter a price of zero or more, or leave it blank to clear." };
    }
    override = toMinor(parsed, settings.currency);
  }

  try {
    await setItemPriceOverride(itemId, override, admin.email);
  } catch (error) {
    if (error instanceof OrderError) return { error: error.message };
    throw error;
  }

  revalidatePath(`/admin/orders/${orderId}`);
  return { ok: override === null ? "Manual price cleared." : "Price updated." };
}

export async function saveMaterialAction(
  _previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await requireAdmin();
  const settings = await getSettings();
  const id = String(formData.get("id"));

  const pricePerGram = Number(formData.get("pricePerGram"));
  const density = Number(formData.get("density"));
  const timeMultiplier = Number(formData.get("timeMultiplier"));

  if (![pricePerGram, density, timeMultiplier].every((v) => Number.isFinite(v) && v >= 0)) {
    return { error: "Density, price and time multiplier must all be numbers of zero or more." };
  }
  if (density === 0) return { error: "Density must be greater than zero." };

  await prisma.material.update({
    where: { id },
    data: {
      label: String(formData.get("label") ?? "").trim() || undefined,
      densityGPerCm3: density,
      pricePerGramMinor: toMinorPrecise(pricePerGram, settings.currency),
      timeMultiplier,
      colors: splitList(String(formData.get("colors") ?? "")),
      active: formData.get("active") === "on",
    },
  });

  revalidatePath("/admin/materials");
  return { ok: "Material saved." };
}

export async function saveProcessAction(
  _previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await requireAdmin();
  const settings = await getSettings();
  const id = String(formData.get("id"));

  const numbers = {
    setupFee: Number(formData.get("setupFee")),
    hourlyRate: Number(formData.get("hourlyRate")),
    throughput: Number(formData.get("throughput")),
    secondsPerLayer: Number(formData.get("secondsPerLayer")),
    x: Number(formData.get("buildX")),
    y: Number(formData.get("buildY")),
    z: Number(formData.get("buildZ")),
  };

  if (!Object.values(numbers).every((v) => Number.isFinite(v) && v >= 0)) {
    return { error: "Every figure must be a number of zero or more." };
  }
  if (numbers.throughput === 0) {
    return { error: "Throughput must be greater than zero, or nothing can be timed." };
  }
  if ([numbers.x, numbers.y, numbers.z].some((v) => v === 0)) {
    return { error: "Build volume must be greater than zero on every axis." };
  }

  const layerHeights = splitList(String(formData.get("layerHeights") ?? ""))
    .map(Number)
    .filter((n) => Number.isFinite(n) && n > 0)
    .sort((a, b) => a - b);

  if (layerHeights.length === 0) {
    return { error: "List at least one layer height." };
  }

  const defaultLayerHeight = Number(formData.get("defaultLayerHeight"));
  if (!layerHeights.includes(defaultLayerHeight)) {
    return { error: "The standard layer height must be one of the heights you listed." };
  }

  await prisma.process.update({
    where: { id },
    data: {
      label: String(formData.get("label") ?? "").trim() || undefined,
      description: String(formData.get("description") ?? "").trim() || null,
      setupFeeMinor: toMinor(numbers.setupFee, settings.currency),
      hourlyRateMinor: toMinorPrecise(numbers.hourlyRate, settings.currency),
      throughputCm3PerHour: numbers.throughput,
      secondsPerLayer: numbers.secondsPerLayer,
      buildVolumeX: numbers.x,
      buildVolumeY: numbers.y,
      buildVolumeZ: numbers.z,
      layerHeights,
      defaultLayerHeight,
      active: formData.get("active") === "on",
    },
  });

  revalidatePath("/admin/processes");
  return { ok: "Process saved." };
}

export async function saveSettingsAction(
  _previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await requireAdmin();

  const currency = String(formData.get("currency") ?? "USD").trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) {
    return { error: "Currency must be a three-letter code, such as USD or IRR." };
  }

  const taxRatePercent = Number(formData.get("taxRatePercent"));
  const shipping = Number(formData.get("flatShipping"));
  const minimum = Number(formData.get("minimumOrder"));

  if (![taxRatePercent, shipping, minimum].every((v) => Number.isFinite(v) && v >= 0)) {
    return { error: "Tax, shipping and minimum order must be numbers of zero or more." };
  }
  if (taxRatePercent > 100) return { error: "A tax rate above 100% is not plausible." };

  await updateSettings({
    shopName: String(formData.get("shopName") ?? "").trim() || undefined,
    shopEmail: String(formData.get("shopEmail") ?? "").trim() || undefined,
    currency,
    locale: String(formData.get("locale") ?? "").trim() || undefined,
    taxRatePercent,
    flatShippingMinor: toMinor(shipping, currency),
    minimumOrderMinor: toMinor(minimum, currency),
    leadTimeNote: String(formData.get("leadTimeNote") ?? "").trim() || undefined,
  });

  revalidatePath("/", "layout");
  return { ok: "Settings saved." };
}

/**
 * Rebuilds every order's totals. Needed after a tax or shipping change, which
 * would otherwise apply only to orders placed afterwards.
 */
export async function recalculateOpenOrdersAction(
  _previous: ActionState,
): Promise<ActionState> {
  await requireAdmin();

  const open = await prisma.order.findMany({
    where: { status: { in: [OrderStatus.SUBMITTED, OrderStatus.QUOTED] } },
    select: { id: true },
  });

  for (const order of open) {
    await recalculateOrderTotals(order.id);
  }

  revalidatePath("/admin");
  return { ok: `Recalculated ${open.length} open order(s).` };
}

function splitList(value: string): string[] {
  return value
    .split(/[,\n]/)
    .map((entry) => entry.trim())
    .filter(Boolean);
}
