/**
 * Idempotent. Safe to run on every boot: everything is an upsert keyed on a
 * natural unique, so re-running never duplicates rows, and rates an operator
 * has since edited in the admin panel are left alone (see `seedMaterial`).
 */
import { PrismaClient } from "@prisma/client";
import { hashPassword } from "../src/lib/password";
import { DEFAULT_SETTINGS } from "../src/lib/settings";

try {
  process.loadEnvFile(".env");
} catch {
  // Environment supplied by the container.
}

const prisma = new PrismaClient();

async function main() {
  console.log("Seeding reference data...");

  const printing = await prisma.serviceType.upsert({
    where: { key: "3d_printing" },
    create: {
      key: "3d_printing",
      label: "3D Printing",
      blurb: "Upload a part, pick a material, and get a price straight away.",
      sortOrder: 10,
    },
    update: { label: "3D Printing" },
  });

  const fdm = await prisma.process.upsert({
    where: { serviceTypeId_key: { serviceTypeId: printing.id, key: "fdm" } },
    create: {
      serviceTypeId: printing.id,
      key: "fdm",
      label: "FDM",
      description:
        "Fused deposition. The workhorse: tough, economical, good for functional parts and larger pieces.",
      setupFeeMinor: 500,
      hourlyRateMinor: 250,
      throughputCm3PerHour: 12,
      secondsPerLayer: 8,
      buildVolumeX: 220,
      buildVolumeY: 220,
      buildVolumeZ: 250,
      layerHeights: [0.12, 0.16, 0.2, 0.28],
      defaultLayerHeight: 0.2,
      sortOrder: 10,
    },
    update: {},
  });

  const sla = await prisma.process.upsert({
    where: { serviceTypeId_key: { serviceTypeId: printing.id, key: "sla" } },
    create: {
      serviceTypeId: printing.id,
      key: "sla",
      label: "SLA Resin",
      description:
        "Stereolithography. Much finer detail and a smooth surface, at a higher price and a smaller build area.",
      setupFeeMinor: 800,
      hourlyRateMinor: 600,
      throughputCm3PerHour: 4,
      secondsPerLayer: 9,
      buildVolumeX: 145,
      buildVolumeY: 145,
      buildVolumeZ: 175,
      layerHeights: [0.025, 0.05, 0.1],
      defaultLayerHeight: 0.05,
      sortOrder: 20,
    },
    update: {},
  });

  const materials = [
    {
      key: "pla", label: "PLA", processIds: [fdm.id],
      densityGPerCm3: 1.24, pricePerGramMinor: 3.5, timeMultiplier: 1,
      colors: ["Black", "White", "Grey", "Red", "Blue", "Green"], sortOrder: 10,
    },
    {
      key: "petg", label: "PETG", processIds: [fdm.id],
      densityGPerCm3: 1.27, pricePerGramMinor: 4.5, timeMultiplier: 1.1,
      colors: ["Black", "White", "Clear", "Grey"], sortOrder: 20,
    },
    {
      key: "abs", label: "ABS", processIds: [fdm.id],
      densityGPerCm3: 1.04, pricePerGramMinor: 4.0, timeMultiplier: 1.1,
      colors: ["Black", "White", "Grey"], sortOrder: 30,
    },
    {
      key: "tpu", label: "TPU (flexible)", processIds: [fdm.id],
      densityGPerCm3: 1.21, pricePerGramMinor: 9.0, timeMultiplier: 1.8,
      colors: ["Black", "White"], sortOrder: 40,
    },
    {
      key: "resin_standard", label: "Standard Resin", processIds: [sla.id],
      densityGPerCm3: 1.1, pricePerGramMinor: 12, timeMultiplier: 1,
      colors: ["Grey", "Black", "Clear"], sortOrder: 50,
    },
    {
      key: "resin_tough", label: "Tough Resin", processIds: [sla.id],
      densityGPerCm3: 1.15, pricePerGramMinor: 18, timeMultiplier: 1.2,
      colors: ["Grey"], sortOrder: 60,
    },
  ];

  for (const material of materials) {
    const { processIds, ...fields } = material;
    await prisma.material.upsert({
      where: { serviceTypeId_key: { serviceTypeId: printing.id, key: material.key } },
      create: {
        ...fields,
        serviceTypeId: printing.id,
        processes: { connect: processIds.map((id) => ({ id })) },
      },
      // Rates are deliberately not overwritten -- an operator who has tuned
      // pricing in the admin panel should not have it reset by a redeploy.
      update: { processes: { connect: processIds.map((id) => ({ id })) } },
    });
  }

  for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
    await prisma.setting.upsert({
      where: { key },
      create: { key, value: String(value) },
      update: {}, // Same reasoning: never clobber an operator's setting.
    });
  }

  await seedAdmin();

  console.log(
    `Done: ${materials.length} materials, 2 processes, ` +
    `${Object.keys(DEFAULT_SETTINGS).length} settings.`,
  );
}

async function seedAdmin() {
  const email = process.env.SEED_ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.SEED_ADMIN_PASSWORD;

  if (!email || !password) {
    console.log("SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD not set; skipping admin creation.");
    return;
  }

  const existing = await prisma.adminUser.findUnique({ where: { email } });
  if (existing) {
    console.log(`Admin ${email} already exists; leaving the password unchanged.`);
    return;
  }

  await prisma.adminUser.create({
    data: { email, name: "Administrator", passwordHash: await hashPassword(password) },
  });
  console.log(`Created admin ${email}.`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
