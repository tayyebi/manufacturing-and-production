import { MeshAccumulator } from "./mesh";
import type { Geometry } from "./types";
import { GeometryParseError } from "./types";

const BINARY_HEADER_BYTES = 80;
const BINARY_COUNT_BYTES = 4;
const BINARY_TRIANGLE_BYTES = 50; // 12 float32 + uint16 attribute count

/**
 * Binary and ASCII STL share the `solid` prefix often enough that sniffing the
 * first word is unreliable -- plenty of exporters write "solid" into the binary
 * header. The dependable test is arithmetic: read the triangle count where a
 * binary file would keep it and see whether the file is exactly the size that
 * count implies.
 */
export function isBinaryStl(buffer: Buffer): boolean {
  if (buffer.length < BINARY_HEADER_BYTES + BINARY_COUNT_BYTES) return false;
  const declared = buffer.readUInt32LE(BINARY_HEADER_BYTES);
  const expected =
    BINARY_HEADER_BYTES + BINARY_COUNT_BYTES + declared * BINARY_TRIANGLE_BYTES;
  return buffer.length === expected;
}

export function parseStl(buffer: Buffer): Geometry {
  return isBinaryStl(buffer) ? parseBinaryStl(buffer) : parseAsciiStl(buffer);
}

export function parseBinaryStl(buffer: Buffer): Geometry {
  const count = buffer.readUInt32LE(BINARY_HEADER_BYTES);
  const mesh = new MeshAccumulator();

  let offset = BINARY_HEADER_BYTES + BINARY_COUNT_BYTES;
  for (let i = 0; i < count; i++) {
    // Skip the stored normal: it is frequently wrong, and we derive our own.
    const v = offset + 12;
    mesh.addTriangle(
      buffer.readFloatLE(v), buffer.readFloatLE(v + 4), buffer.readFloatLE(v + 8),
      buffer.readFloatLE(v + 12), buffer.readFloatLE(v + 16), buffer.readFloatLE(v + 20),
      buffer.readFloatLE(v + 24), buffer.readFloatLE(v + 28), buffer.readFloatLE(v + 32),
    );
    offset += BINARY_TRIANGLE_BYTES;
  }

  return mesh.finish();
}

export function parseAsciiStl(buffer: Buffer): Geometry {
  const text = buffer.toString("utf8");
  if (!/^\s*solid\b/i.test(text)) {
    throw new GeometryParseError(
      "File is neither a valid binary STL nor an ASCII STL (no 'solid' keyword).",
    );
  }

  const mesh = new MeshAccumulator();
  // Vertices in document order; every three complete one facet. Reading them
  // positionally tolerates the formatting variations exporters introduce around
  // `facet`/`outer loop` far better than a strict line grammar would.
  const vertexPattern =
    /vertex\s+(-?[\d.eE+-]+)\s+(-?[\d.eE+-]+)\s+(-?[\d.eE+-]+)/g;

  const trio: number[] = [];
  let match: RegExpExecArray | null;
  while ((match = vertexPattern.exec(text)) !== null) {
    trio.push(Number(match[1]), Number(match[2]), Number(match[3]));
    if (trio.length === 9) {
      mesh.addTriangle(
        trio[0], trio[1], trio[2],
        trio[3], trio[4], trio[5],
        trio[6], trio[7], trio[8],
      );
      trio.length = 0;
    }
  }

  if (trio.length !== 0) {
    throw new GeometryParseError(
      "ASCII STL ends with an incomplete facet -- the file is truncated or corrupt.",
    );
  }

  return mesh.finish();
}
