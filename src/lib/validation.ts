import { z } from "zod";

/** One configured line in the quote builder. */
export const quoteItemSchema = z.object({
  fileId: z.string().min(1),
  serviceTypeKey: z.string().min(1),
  processId: z.string().min(1),
  materialId: z.string().min(1),
  quantity: z.number().int().min(1).max(10_000),
  layerHeight: z.number().positive().max(10).optional(),
  infill: z.number().min(0).max(1).optional(),
  color: z.string().max(60).optional(),
  finish: z.string().max(60).optional(),
});

export type QuoteItemInput = z.infer<typeof quoteItemSchema>;

export const quoteRequestSchema = z.object({
  items: z.array(quoteItemSchema).min(1).max(50),
});

const trimmed = (max: number) => z.string().trim().max(max);

export const orderRequestSchema = z.object({
  items: z.array(quoteItemSchema).min(1).max(50),
  customer: z.object({
    name: trimmed(120).min(2, "Please give us a name we can address you by."),
    email: z.string().trim().email("That does not look like a valid email address."),
    phone: trimmed(40).optional().or(z.literal("")),
    company: trimmed(120).optional().or(z.literal("")),
  }),
  shipping: z
    .object({
      line1: trimmed(160).optional().or(z.literal("")),
      line2: trimmed(160).optional().or(z.literal("")),
      city: trimmed(80).optional().or(z.literal("")),
      region: trimmed(80).optional().or(z.literal("")),
      postalCode: trimmed(24).optional().or(z.literal("")),
      country: trimmed(80).optional().or(z.literal("")),
    })
    .optional(),
  notes: trimmed(4000).optional().or(z.literal("")),
});

export type OrderRequestInput = z.infer<typeof orderRequestSchema>;

/** Collapses a ZodError into one message per field, for form display. */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const result: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".");
    result[key] ??= issue.message;
  }
  return result;
}
