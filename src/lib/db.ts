import { PrismaClient } from "@prisma/client";

// Next.js dev-mode hot reload re-evaluates modules; without this the process
// accumulates one connection pool per reload until Postgres refuses more.
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
