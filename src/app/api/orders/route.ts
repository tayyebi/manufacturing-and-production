import { NextResponse } from "next/server";
import { OrderError, createOrder } from "@/lib/orders";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { fieldErrors, orderRequestSchema } from "@/lib/validation";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const limit = rateLimit(`order:${clientIp(request.headers)}`, 10, 600);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: "Too many orders submitted from this connection. Please contact us directly." },
      { status: 429, headers: { "Retry-After": String(limit.retryAfterSeconds) } },
    );
  }

  const parsed = orderRequestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Please check the highlighted fields.", fields: fieldErrors(parsed.error) },
      { status: 400 },
    );
  }

  try {
    const order = await createOrder(parsed.data);
    return NextResponse.json(
      {
        reference: order.reference,
        // The tracking token is the customer's only key to this order.
        trackingPath: `/track/${order.publicToken}`,
      },
      { status: 201 },
    );
  } catch (error) {
    if (error instanceof OrderError) {
      return NextResponse.json(
        { error: error.message, itemIndex: error.itemIndex },
        { status: 400 },
      );
    }
    console.error("[orders] Unexpected failure:", error);
    return NextResponse.json(
      { error: "Something went wrong placing that order. Please try again." },
      { status: 500 },
    );
  }
}
