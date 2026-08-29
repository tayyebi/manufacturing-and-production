/**
 * Deletes staged uploads that never became an order. The quote builder uploads
 * as soon as a file is dropped, so every abandoned session leaves bytes behind.
 *
 * Run it from cron: `npm run sweep`.
 */
import { PrismaClient } from "@prisma/client";
import { LocalStorageDriver } from "../src/lib/storage";

try {
  process.loadEnvFile(".env");
} catch {
  // Environment supplied by the container.
}

const prisma = new PrismaClient();

const MAX_AGE_HOURS = Number(process.env.SWEEP_MAX_AGE_HOURS ?? 24);

async function main() {
  const cutoff = new Date(Date.now() - MAX_AGE_HOURS * 3600_000);

  const orphans = await prisma.uploadedFile.findMany({
    where: { orderItem: null, createdAt: { lt: cutoff } },
    select: { id: true, storageKey: true, sizeBytes: true },
  });

  if (orphans.length === 0) {
    console.log(`No staged uploads older than ${MAX_AGE_HOURS}h.`);
    return;
  }

  const storage = new LocalStorageDriver(process.env.UPLOAD_DIR ?? "./storage/uploads");
  let bytes = 0;

  for (const orphan of orphans) {
    // Remove the object first: a row with no object is a broken download, but
    // an object with no row is invisible and unreachable.
    await storage.delete(orphan.storageKey);
    await prisma.uploadedFile.delete({ where: { id: orphan.id } });
    bytes += orphan.sizeBytes;
  }

  console.log(
    `Swept ${orphans.length} staged upload(s), freeing ${(bytes / 1024 / 1024).toFixed(1)} MB.`,
  );
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
