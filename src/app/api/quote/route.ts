import { NextResponse } from "next/server";
import { OrderError, computeTotals, priceItems } from "@/lib/orders";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { getSettings } from "@/lib/settings";
import { quoteRequestSchema } from "@/lib/validation";

export const runtime = "nodejs";

/** Stateless. The quote builder calls this on every option change. */
export async function POST(request: Request) {
  const limit = rateLimit(`quote:${clientIp(request.headers)}`, 300, 60);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: "Too many quote requests. Please slow down." },
      { status: 429, headers: { "Retry-After": String(limit.retryAfterSeconds) } },
    );
  }

  const parsed = quoteRequestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid quote request." }, { status: 400 });
  }

  try {
    const [lines, settings] = await Promise.all([
      priceItems(parsed.data.items),
      getSettings(),
    ]);

    const totals = computeTotals(lines.map((l) => l.quote.lineTotalMinor), settings);

    return NextResponse.json({
      currency: settings.currency,
      locale: settings.locale,
      minimumOrderMinor: settings.minimumOrderMinor,
      lines: lines.map((line) => ({
        fileId: line.input.fileId,
        priceAvailable: line.quote.priceAvailable,
        requiresReview: line.quote.requiresReview,
        unitPriceMinor: line.quote.unitPriceMinor,
        lineTotalMinor: line.quote.lineTotalMinor,
        quantityDiscount: line.quote.quantityDiscount,
        pricedAtQuantity: line.quote.pricedAtQuantity,
        warnings: line.quote.warnings,
        breakdown: line.quote.breakdown,
      })),
      totals,
    });
  } catch (error) {
    if (error instanceof OrderError) {
      return NextResponse.json(
        { error: error.message, itemIndex: error.itemIndex },
        { status: 400 },
      );
    }
    console.error("[quote] Unexpected failure:", error);
    return NextResponse.json({ error: "Could not calculate a price." }, { status: 500 });
  }
}
