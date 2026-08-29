import { env } from "@/lib/env";
import { isSupportedExtension, normalizeExtension } from "@/lib/geometry";

export class UploadRejected extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UploadRejected";
  }
}

/**
 * Container formats that are definitely not meshes. Neither STL nor OBJ has a
 * magic number of its own -- binary STL opens with a free-text header and OBJ is
 * plain text -- so a positive signature check is impossible. What we can do is
 * reject anything carrying a signature we recognise as something else, which
 * catches both mistakes (uploading the CAD project instead of the export) and
 * the obvious attempts to smuggle an executable or archive through.
 */
const FOREIGN_SIGNATURES: readonly { bytes: number[]; label: string }[] = [
  { bytes: [0x50, 0x4b, 0x03, 0x04], label: "a ZIP archive (3MF and many CAD files are ZIPs)" },
  { bytes: [0x25, 0x50, 0x44, 0x46], label: "a PDF" },
  { bytes: [0x7f, 0x45, 0x4c, 0x46], label: "an ELF executable" },
  { bytes: [0x4d, 0x5a], label: "a Windows executable" },
  { bytes: [0x89, 0x50, 0x4e, 0x47], label: "a PNG image" },
  { bytes: [0xff, 0xd8, 0xff], label: "a JPEG image" },
  { bytes: [0x1f, 0x8b], label: "a gzip archive" },
  { bytes: [0x42, 0x5a, 0x68], label: "a bzip2 archive" },
  { bytes: [0xfd, 0x37, 0x7a, 0x58, 0x5a], label: "an xz archive" },
  { bytes: [0x52, 0x61, 0x72, 0x21], label: "a RAR archive" },
  { bytes: [0xd0, 0xcf, 0x11, 0xe0], label: "a legacy Office document" },
];

function startsWith(buffer: Buffer, bytes: readonly number[]): boolean {
  if (buffer.length < bytes.length) return false;
  return bytes.every((byte, i) => buffer[i] === byte);
}

export interface ValidatedUpload {
  extension: string;
  mimeType: string;
}

/**
 * Checks everything cheap before the file is parsed or written. Parsing is the
 * real gate -- a file that will not parse never becomes an order line -- but
 * these checks produce far better messages than a parser error would.
 */
export function validateUpload(
  filename: string,
  buffer: Buffer,
  declaredMimeType: string | undefined,
): ValidatedUpload {
  if (buffer.byteLength === 0) {
    throw new UploadRejected("That file is empty.");
  }

  if (buffer.byteLength > env.maxUploadBytes) {
    const limitMb = Math.round(env.maxUploadBytes / (1024 * 1024));
    throw new UploadRejected(
      `That file is ${formatMb(buffer.byteLength)}, over the ${limitMb} MB limit. ` +
      "Try exporting at a coarser mesh resolution.",
    );
  }

  const extension = normalizeExtension(filename);
  if (!extension) {
    throw new UploadRejected("That file has no extension, so we cannot tell what format it is.");
  }
  if (!isSupportedExtension(extension)) {
    // parseGeometry produces the format-specific message; keep them consistent
    // by letting it speak, and only guard the obviously wrong cases here.
    throw new UploadRejected(
      `We cannot read ".${extension}" files. Please upload an STL or OBJ.`,
    );
  }

  for (const signature of FOREIGN_SIGNATURES) {
    if (startsWith(buffer, signature.bytes)) {
      throw new UploadRejected(
        `This file is named ".${extension}" but its contents are ${signature.label}. ` +
        "Please export your part as an STL or OBJ.",
      );
    }
  }

  return {
    extension,
    mimeType: declaredMimeType || "application/octet-stream",
  };
}

function formatMb(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
