import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { env } from "@/lib/env";
import { GeometryParseError, parseGeometry } from "@/lib/geometry";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { getStorage } from "@/lib/storage";
import { UploadRejected, validateUpload } from "@/lib/upload-validation";

export const runtime = "nodejs";

/**
 * Accepts one part file, measures it, and stages it. The geometry returned here
 * is the same geometry every later quote is computed from -- the browser never
 * measures anything itself, so a tampered client cannot manufacture a price.
 */
export async function POST(request: Request) {
  const limit = rateLimit(`upload:${clientIp(request.headers)}`, 60, 600);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: "Too many uploads. Please wait a moment and try again." },
      { status: 429, headers: { "Retry-After": String(limit.retryAfterSeconds) } },
    );
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json({ error: "Malformed upload." }, { status: 400 });
  }

  const file = formData.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "No file was included." }, { status: 400 });
  }

  // Check the declared size before reading the body into memory.
  if (file.size > env.maxUploadBytes) {
    const limitMb = Math.round(env.maxUploadBytes / (1024 * 1024));
    return NextResponse.json(
      { error: `That file is over the ${limitMb} MB limit.` },
      { status: 413 },
    );
  }

  const buffer = Buffer.from(await file.arrayBuffer());

  let validated;
  try {
    validated = validateUpload(file.name, buffer, file.type);
  } catch (error) {
    if (error instanceof UploadRejected) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    throw error;
  }

  let geometry;
  try {
    geometry = parseGeometry(buffer, file.name);
  } catch (error) {
    if (error instanceof GeometryParseError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    console.error("[upload] Unexpected parse failure:", error);
    return NextResponse.json(
      { error: "We could not read that file. Please check it opens in your CAD tool and re-export it." },
      { status: 400 },
    );
  }

  const stored = await getStorage().put(buffer, validated.extension);

  const record = await prisma.uploadedFile.create({
    data: {
      storageKey: stored.storageKey,
      originalName: file.name.slice(0, 255),
      extension: validated.extension,
      mimeType: validated.mimeType,
      sizeBytes: stored.sizeBytes,
      sha256: stored.sha256,
      volumeCm3: geometry.volumeCm3,
      surfaceAreaCm2: geometry.surfaceAreaCm2,
      sizeX: geometry.sizeX,
      sizeY: geometry.sizeY,
      sizeZ: geometry.sizeZ,
      triangleCount: geometry.triangleCount,
      isClosed: geometry.isClosed,
      degenerateTriangles: geometry.degenerateTriangles,
    },
  });

  return NextResponse.json({
    fileId: record.id,
    originalName: record.originalName,
    sizeBytes: record.sizeBytes,
    geometry: {
      volumeCm3: geometry.volumeCm3,
      surfaceAreaCm2: geometry.surfaceAreaCm2,
      sizeX: geometry.sizeX,
      sizeY: geometry.sizeY,
      sizeZ: geometry.sizeZ,
      triangleCount: geometry.triangleCount,
      isClosed: geometry.isClosed,
    },
  });
}
