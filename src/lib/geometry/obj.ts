import { MeshAccumulator } from "./mesh";
import type { Geometry } from "./types";
import { GeometryParseError } from "./types";

/**
 * Wavefront OBJ. We need only `v` and `f`; materials, normals, texture
 * coordinates and grouping have no bearing on volume or extents.
 */
export function parseObj(buffer: Buffer): Geometry {
  const text = buffer.toString("utf8");
  const mesh = new MeshAccumulator();

  // Flat XYZ triples, 1-indexed by OBJ convention (index 0 left unused).
  const vx: number[] = [0];
  const vy: number[] = [0];
  const vz: number[] = [0];

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line.length === 0 || line.startsWith("#")) continue;

    if (line.startsWith("v ")) {
      const parts = line.split(/\s+/);
      vx.push(Number(parts[1]));
      vy.push(Number(parts[2]));
      vz.push(Number(parts[3]));
      continue;
    }

    if (!line.startsWith("f ")) continue;

    const refs = line.split(/\s+/).slice(1);
    if (refs.length < 3) continue;

    const indices = refs.map((ref) => resolveIndex(ref, vx.length - 1));
    // Fan-triangulate. Correct for convex faces, and OBJ faces are conventionally
    // convex and planar; concave n-gons are rare enough in exported part files
    // that the volume error is not worth a full ear-clipping pass.
    for (let i = 1; i + 1 < indices.length; i++) {
      const a = indices[0];
      const b = indices[i];
      const c = indices[i + 1];
      mesh.addTriangle(
        vx[a], vy[a], vz[a],
        vx[b], vy[b], vz[b],
        vx[c], vy[c], vz[c],
      );
    }
  }

  return mesh.finish();
}

/** OBJ indices are 1-based, and may be negative (relative to the end). */
function resolveIndex(ref: string, vertexCount: number): number {
  const raw = Number(ref.split("/")[0]);
  if (!Number.isInteger(raw) || raw === 0) {
    throw new GeometryParseError(`Malformed OBJ face index: "${ref}".`);
  }
  const index = raw > 0 ? raw : vertexCount + raw + 1;
  if (index < 1 || index > vertexCount) {
    throw new GeometryParseError(
      `OBJ face references vertex ${raw}, which does not exist.`,
    );
  }
  return index;
}
