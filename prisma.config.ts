import { defineConfig } from "prisma/config";

// A Prisma config file opts out of Prisma's own .env loading, so we do it here.
// Node's built-in loader means no dotenv dependency.
try {
  process.loadEnvFile(".env");
} catch {
  // No .env (CI, or env supplied by the container) -- the real environment wins.
}

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    seed: "tsx prisma/seed.ts",
  },
});
