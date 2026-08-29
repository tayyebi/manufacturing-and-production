import nodemailer, { type Transporter } from "nodemailer";
import { env } from "@/lib/env";

let transporter: Transporter | undefined;

/**
 * Uses SMTP when configured. Without SMTP_HOST it falls back to nodemailer's
 * stream transport and logs the message -- so development and CI never need a
 * mail server, and a misconfigured production box fails loudly in the log
 * rather than silently dropping mail.
 */
function getTransporter(): Transporter {
  if (transporter) return transporter;

  if (env.smtp.host) {
    transporter = nodemailer.createTransport({
      host: env.smtp.host,
      port: env.smtp.port,
      secure: env.smtp.port === 465,
      auth: env.smtp.user
        ? { user: env.smtp.user, pass: env.smtp.password }
        : undefined,
    });
  } else {
    transporter = nodemailer.createTransport({ jsonTransport: true });
  }

  return transporter;
}

export interface Mail {
  to: string;
  subject: string;
  text: string;
}

/** Never throws: a mail failure must not roll back an order that was placed. */
export async function sendMail(mail: Mail): Promise<boolean> {
  try {
    const info = await getTransporter().sendMail({
      from: env.smtp.from,
      to: mail.to,
      subject: mail.subject,
      text: mail.text,
    });

    if (!env.smtp.host) {
      console.info(
        `[email] SMTP is not configured; message not sent.\n` +
        `  to: ${mail.to}\n  subject: ${mail.subject}\n${indent(mail.text)}`,
      );
    }
    return Boolean(info);
  } catch (error) {
    console.error(`[email] Failed to send "${mail.subject}" to ${mail.to}:`, error);
    return false;
  }
}

function indent(text: string): string {
  return text.split("\n").map((line) => `  | ${line}`).join("\n");
}

export function trackingUrl(baseUrl: string, publicToken: string): string {
  return `${baseUrl}/track/${publicToken}`;
}

export function orderConfirmation(order: {
  reference: string;
  customerName: string;
  publicToken: string;
}, shopName: string, baseUrl: string): Mail {
  return {
    to: "",
    subject: `${shopName}: we have your order ${order.reference}`,
    text: [
      `Hello ${order.customerName},`,
      "",
      `Thank you -- we have received your order ${order.reference}.`,
      "",
      "We are reviewing the files now and will confirm the price and lead time shortly.",
      "",
      "You can follow the job here at any time:",
      trackingUrl(baseUrl, order.publicToken),
      "",
      "-- " + shopName,
    ].join("\n"),
  };
}

export function statusUpdate(order: {
  reference: string;
  customerName: string;
  publicToken: string;
}, message: string, shopName: string, baseUrl: string): Mail {
  return {
    to: "",
    subject: `${shopName}: update on order ${order.reference}`,
    text: [
      `Hello ${order.customerName},`,
      "",
      message,
      "",
      "Full details:",
      trackingUrl(baseUrl, order.publicToken),
      "",
      "-- " + shopName,
    ].join("\n"),
  };
}

export function newOrderNotification(order: {
  reference: string;
  customerName: string;
  customerEmail: string;
  itemCount: number;
  needsReview: boolean;
}, baseUrl: string): Mail {
  return {
    to: env.smtp.notifyTo,
    subject:
      `New order ${order.reference} from ${order.customerName}` +
      (order.needsReview ? " [needs review]" : ""),
    text: [
      `${order.itemCount} item(s) from ${order.customerName} <${order.customerEmail}>.`,
      order.needsReview
        ? "At least one item could not be priced automatically and needs a manual quote."
        : "All items were priced automatically.",
      "",
      `${baseUrl}/admin/orders`,
    ].join("\n"),
  };
}
