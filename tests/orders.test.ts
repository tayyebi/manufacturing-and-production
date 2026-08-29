import { beforeAll, describe, expect, it } from "vitest";
import { OrderStatus } from "@prisma/client";
import { ALLOWED_TRANSITIONS, computeTotals, effectiveLineTotal, humanStatus } from "@/lib/orders";
import { hashPassword, verifyPassword } from "@/lib/password";
import {
  createSessionToken,
  generatePublicToken,
  generateReference,
  readSessionToken,
} from "@/lib/session";

beforeAll(() => {
  process.env.APP_SECRET = "test-secret-for-session-signing";
});

describe("order totals", () => {
  const noTax = { flatShippingMinor: 0, taxRatePercent: 0 };

  it("sums the lines", () => {
    expect(computeTotals([100, 250, 75], noTax)).toEqual({
      subtotalMinor: 425, shippingMinor: 0, taxMinor: 0, totalMinor: 425,
    });
  });

  it("is zero for an empty order rather than NaN", () => {
    expect(computeTotals([], noTax).totalMinor).toBe(0);
  });

  it("charges tax on goods plus shipping", () => {
    // (1000 + 500) x 9% = 135
    const totals = computeTotals([1000], { flatShippingMinor: 500, taxRatePercent: 9 });
    expect(totals.taxMinor).toBe(135);
    expect(totals.totalMinor).toBe(1635);
  });

  it("rounds tax to whole minor units", () => {
    // 333 x 7.5% = 24.975
    expect(computeTotals([333], { flatShippingMinor: 0, taxRatePercent: 7.5 }).taxMinor).toBe(25);
  });

  it("always has total equal to its parts", () => {
    for (const rate of [0, 5, 9, 20, 23.5]) {
      for (const shipping of [0, 499, 1200]) {
        const totals = computeTotals([1234, 5678], {
          flatShippingMinor: shipping,
          taxRatePercent: rate,
        });
        expect(totals.totalMinor).toBe(
          totals.subtotalMinor + totals.shippingMinor + totals.taxMinor,
        );
      }
    }
  });
});

describe("manual price overrides", () => {
  it("uses the calculated price when there is no override", () => {
    expect(effectiveLineTotal({ lineTotalMinor: 900, priceOverrideMinor: null })).toBe(900);
  });

  it("lets the operator's price win", () => {
    expect(effectiveLineTotal({ lineTotalMinor: 900, priceOverrideMinor: 1500 })).toBe(1500);
  });

  it("honours an override of zero rather than treating it as absent", () => {
    // Zero is a real decision -- a free reprint of a failed part.
    expect(effectiveLineTotal({ lineTotalMinor: 900, priceOverrideMinor: 0 })).toBe(0);
  });
});

describe("status transitions", () => {
  it("never allows a status to move to itself", () => {
    for (const [from, targets] of Object.entries(ALLOWED_TRANSITIONS)) {
      expect(targets).not.toContain(from);
    }
  });

  it("treats COMPLETED as final", () => {
    expect(ALLOWED_TRANSITIONS[OrderStatus.COMPLETED]).toEqual([]);
  });

  it("lets an order be cancelled from any state before it ships", () => {
    for (const status of [
      OrderStatus.SUBMITTED, OrderStatus.QUOTED,
      OrderStatus.ACCEPTED, OrderStatus.IN_PRODUCTION,
    ]) {
      expect(ALLOWED_TRANSITIONS[status]).toContain(OrderStatus.CANCELLED);
    }
  });

  it("does not allow cancelling something already shipped", () => {
    expect(ALLOWED_TRANSITIONS[OrderStatus.SHIPPED]).not.toContain(OrderStatus.CANCELLED);
  });

  it("cannot skip straight from submitted to shipped", () => {
    expect(ALLOWED_TRANSITIONS[OrderStatus.SUBMITTED]).not.toContain(OrderStatus.SHIPPED);
  });

  it("can reach COMPLETED from SUBMITTED by some route", () => {
    const seen = new Set<OrderStatus>([OrderStatus.SUBMITTED]);
    const queue: OrderStatus[] = [OrderStatus.SUBMITTED];
    while (queue.length > 0) {
      for (const next of ALLOWED_TRANSITIONS[queue.shift()!]) {
        if (!seen.has(next)) {
          seen.add(next);
          queue.push(next);
        }
      }
    }
    expect(seen).toContain(OrderStatus.COMPLETED);
  });

  it("renders every status as readable text", () => {
    expect(humanStatus(OrderStatus.IN_PRODUCTION)).toBe("In Production");
    expect(humanStatus(OrderStatus.SUBMITTED)).toBe("Submitted");
  });
});

describe("passwords", () => {
  it("verifies a correct password", async () => {
    const hash = await hashPassword("correct horse battery staple");
    expect(await verifyPassword("correct horse battery staple", hash)).toBe(true);
  });

  it("rejects a wrong password", async () => {
    const hash = await hashPassword("correct horse battery staple");
    expect(await verifyPassword("Correct horse battery staple", hash)).toBe(false);
  });

  it("salts, so the same password hashes differently every time", async () => {
    const [a, b] = await Promise.all([hashPassword("same"), hashPassword("same")]);
    expect(a).not.toBe(b);
    expect(await verifyPassword("same", a)).toBe(true);
    expect(await verifyPassword("same", b)).toBe(true);
  });

  it("refuses a malformed stored hash instead of throwing", async () => {
    for (const stored of ["", "garbage", "scrypt$", "bcrypt$aa$bb", "scrypt$zz"]) {
      expect(await verifyPassword("anything", stored)).toBe(false);
    }
  });
});

describe("session tokens", () => {
  const payload = { sub: "user-1", email: "a@example.com", exp: future() };

  it("round-trips a valid token", () => {
    expect(readSessionToken(createSessionToken(payload))).toEqual(payload);
  });

  it("rejects a token whose payload was edited", () => {
    const [, signature] = createSessionToken(payload).split(".");
    const forged = Buffer.from(
      JSON.stringify({ ...payload, sub: "user-2" }),
      "utf8",
    ).toString("base64url");
    expect(readSessionToken(`${forged}.${signature}`)).toBeNull();
  });

  it("rejects a token with a rewritten signature", () => {
    const [body] = createSessionToken(payload).split(".");
    expect(readSessionToken(`${body}.aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa`)).toBeNull();
  });

  it("rejects an expired token", () => {
    const expired = createSessionToken({ ...payload, exp: Math.floor(Date.now() / 1000) - 1 });
    expect(readSessionToken(expired)).toBeNull();
  });

  it("rejects structurally broken input without throwing", () => {
    for (const token of ["", ".", "no-dot", "a.b.c", "...."]) {
      expect(readSessionToken(token)).toBeNull();
    }
  });
});

describe("identifiers", () => {
  it("formats references so they can be read aloud", () => {
    for (let i = 0; i < 200; i++) {
      const reference = generateReference();
      expect(reference).toMatch(/^MP-[2-9A-HJ-NP-Z]{6}$/);
      // No characters that get confused when spoken or typed.
      expect(reference.slice(3)).not.toMatch(/[IO01]/);
    }
  });

  it("makes tracking tokens long and URL-safe", () => {
    const tokens = new Set<string>();
    for (let i = 0; i < 500; i++) {
      const token = generatePublicToken();
      expect(token).toMatch(/^[A-Za-z0-9_-]{32}$/);
      tokens.add(token);
    }
    expect(tokens.size).toBe(500);
  });
});

function future(): number {
  return Math.floor(Date.now() / 1000) + 3600;
}
