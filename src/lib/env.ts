/**
 * Central place for process configuration. Values are read lazily so that
 * importing a module never crashes a build for want of a runtime secret.
 */

function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(
      `Missing required environment variable ${name}. See .env.example.`,
    );
  }
  return value;
}

function optional(name: string, fallback: string): string {
  return process.env[name] || fallback;
}

function integer(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export const env = {
  get databaseUrl(): string {
    return required("DATABASE_URL");
  },
  /** Signs session cookies. Rotating it logs every admin out. */
  get appSecret(): string {
    return required("APP_SECRET");
  },
  /**
   * Configured public origin, or "" when unset. Prefer publicBaseUrl() from
   * lib/base-url, which falls back to the request's forwarded host so one
   * image can serve any domain.
   */
  get appUrl(): string {
    return optional("APP_URL", "").replace(/\/$/, "");
  },
  get uploadDir(): string {
    return optional("UPLOAD_DIR", "./storage/uploads");
  },
  get maxUploadBytes(): number {
    return integer("MAX_UPLOAD_MB", 50) * 1024 * 1024;
  },
  get maxFilesPerOrder(): number {
    return integer("MAX_FILES_PER_ORDER", 10);
  },
  get isProduction(): boolean {
    return process.env.NODE_ENV === "production";
  },
  smtp: {
    get host(): string | undefined {
      return process.env.SMTP_HOST;
    },
    get port(): number {
      return integer("SMTP_PORT", 587);
    },
    get user(): string | undefined {
      return process.env.SMTP_USER;
    },
    get password(): string | undefined {
      return process.env.SMTP_PASSWORD;
    },
    get from(): string {
      return optional("MAIL_FROM", "orders@example.com");
    },
    /** Where new-order notifications go. Defaults to the from address. */
    get notifyTo(): string {
      return optional("MAIL_NOTIFY_TO", optional("MAIL_FROM", "orders@example.com"));
    },
  },
};
