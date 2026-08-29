import { NextResponse } from "next/server";
import { getCurrentAdmin } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { getStorage } from "@/lib/storage";

export const runtime = "nodejs";

/**
 * Streams a stored part back. Admin only -- customer part files are the
 * customer's intellectual property and are never reachable by URL guessing.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  if (!(await getCurrentAdmin())) {
    return NextResponse.json({ error: "Not authorised." }, { status: 401 });
  }

  const { id } = await params;
  const file = await prisma.uploadedFile.findUnique({ where: { id } });
  if (!file) {
    return NextResponse.json({ error: "File not found." }, { status: 404 });
  }

  let data: Buffer;
  try {
    data = await getStorage().get(file.storageKey);
  } catch (error) {
    console.error(`[files] Missing object for ${file.id}:`, error);
    return NextResponse.json(
      { error: "The stored file is missing. Ask the customer to re-send it." },
      { status: 410 },
    );
  }

  return new NextResponse(new Uint8Array(data), {
    headers: {
      "Content-Type": "application/octet-stream",
      "Content-Length": String(data.byteLength),
      // Quote the filename: customer-supplied names contain spaces and commas.
      "Content-Disposition": `attachment; filename="${sanitizeFilename(file.originalName)}"`,
      "Cache-Control": "private, no-store",
    },
  });
}

/** Strips anything that could break out of the quoted header value. */
function sanitizeFilename(name: string): string {
  return name.replace(/["\\\r\n]/g, "_").slice(0, 200) || "part";
}
