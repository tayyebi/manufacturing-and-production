import type { BoundingBox, Geometry } from "./types";
import { GeometryParseError } from "./types";

/** Grid used to snap vertices before hashing, in mm. STL stores float32, so
 *  shared vertices are usually bit-identical; this only guards against noise. */
const QUANTUM = 1e-4;

const MM3_PER_CM3 = 1000;
const MM2_PER_CM2 = 100;

function fnv1a(...values: number[]): number {
  let h = 0x811c9dc5;
  for (const v of values) {
    // Mix all four bytes of each 32-bit input.
    for (let shift = 0; shift < 32; shift += 8) {
      h ^= (v >>> shift) & 0xff;
      h = Math.imul(h, 0x01000193);
    }
  }
  return h >>> 0;
}

/**
 * Streams triangles and accumulates every quantity we need in a single pass,
 * with O(1) memory regardless of mesh size.
 *
 * Closedness is detected by XOR-accumulating a hash of each *undirected* edge.
 * In a mesh with no boundary every edge is used an even number of times, so the
 * accumulator returns to zero. A boundary edge appears once and leaves it dirty.
 * This is a mod-2 test: it can be fooled by a hash collision or by pathological
 * even-count boundaries, but it never reports a genuinely closed mesh as open.
 */
export class MeshAccumulator {
  private signedVolumeMm3 = 0;
  private areaMm2 = 0;
  private triangles = 0;
  private degenerate = 0;
  private edgeParity = 0;

  private minX = Infinity;
  private minY = Infinity;
  private minZ = Infinity;
  private maxX = -Infinity;
  private maxY = -Infinity;
  private maxZ = -Infinity;

  addTriangle(
    ax: number, ay: number, az: number,
    bx: number, by: number, bz: number,
    cx: number, cy: number, cz: number,
  ): void {
    if (
      !Number.isFinite(ax) || !Number.isFinite(ay) || !Number.isFinite(az) ||
      !Number.isFinite(bx) || !Number.isFinite(by) || !Number.isFinite(bz) ||
      !Number.isFinite(cx) || !Number.isFinite(cy) || !Number.isFinite(cz)
    ) {
      throw new GeometryParseError("Mesh contains a non-finite vertex coordinate.");
    }

    this.triangles++;

    if (ax < this.minX) this.minX = ax;
    if (bx < this.minX) this.minX = bx;
    if (cx < this.minX) this.minX = cx;
    if (ax > this.maxX) this.maxX = ax;
    if (bx > this.maxX) this.maxX = bx;
    if (cx > this.maxX) this.maxX = cx;

    if (ay < this.minY) this.minY = ay;
    if (by < this.minY) this.minY = by;
    if (cy < this.minY) this.minY = cy;
    if (ay > this.maxY) this.maxY = ay;
    if (by > this.maxY) this.maxY = by;
    if (cy > this.maxY) this.maxY = cy;

    if (az < this.minZ) this.minZ = az;
    if (bz < this.minZ) this.minZ = bz;
    if (cz < this.minZ) this.minZ = cz;
    if (az > this.maxZ) this.maxZ = az;
    if (bz > this.maxZ) this.maxZ = bz;
    if (cz > this.maxZ) this.maxZ = cz;

    // Signed volume of the tetrahedron (origin, a, b, c): a . (b x c) / 6.
    // Summed over a closed, consistently-wound surface this telescopes to the
    // enclosed volume; the sign depends only on winding, so we abs() at the end.
    const crossX = by * cz - bz * cy;
    const crossY = bz * cx - bx * cz;
    const crossZ = bx * cy - by * cx;
    this.signedVolumeMm3 += (ax * crossX + ay * crossY + az * crossZ) / 6;

    // Area from the cross product of two edge vectors.
    const e1x = bx - ax, e1y = by - ay, e1z = bz - az;
    const e2x = cx - ax, e2y = cy - ay, e2z = cz - az;
    const nx = e1y * e2z - e1z * e2y;
    const ny = e1z * e2x - e1x * e2z;
    const nz = e1x * e2y - e1y * e2x;
    const doubleArea = Math.sqrt(nx * nx + ny * ny + nz * nz);
    this.areaMm2 += doubleArea / 2;

    const va = this.vertexHash(ax, ay, az);
    const vb = this.vertexHash(bx, by, bz);
    const vc = this.vertexHash(cx, cy, cz);

    if (doubleArea === 0 || va === vb || vb === vc || va === vc) {
      // A sliver or repeated vertex contributes no volume and would corrupt the
      // edge parity with a self-edge. Count it and leave it out of the topology.
      this.degenerate++;
      return;
    }

    this.edgeParity ^= edgeHash(va, vb);
    this.edgeParity ^= edgeHash(vb, vc);
    this.edgeParity ^= edgeHash(vc, va);
  }

  private vertexHash(x: number, y: number, z: number): number {
    return fnv1a(
      Math.round(x / QUANTUM) | 0,
      Math.round(y / QUANTUM) | 0,
      Math.round(z / QUANTUM) | 0,
    );
  }

  finish(): Geometry {
    if (this.triangles === 0) {
      throw new GeometryParseError("Mesh contains no triangles.");
    }

    const boundingBox: BoundingBox = {
      minX: this.minX, minY: this.minY, minZ: this.minZ,
      maxX: this.maxX, maxY: this.maxY, maxZ: this.maxZ,
    };

    const solidTriangles = this.triangles - this.degenerate;
    const isClosed = solidTriangles > 0 && this.edgeParity === 0;

    return {
      volumeCm3: Math.abs(this.signedVolumeMm3) / MM3_PER_CM3,
      surfaceAreaCm2: this.areaMm2 / MM2_PER_CM2,
      sizeX: this.maxX - this.minX,
      sizeY: this.maxY - this.minY,
      sizeZ: this.maxZ - this.minZ,
      boundingBox,
      triangleCount: this.triangles,
      isClosed,
      degenerateTriangles: this.degenerate,
    };
  }
}

/** Symmetric in its arguments, so (a,b) and (b,a) hash alike and cancel. */
function edgeHash(a: number, b: number): number {
  const lo = a < b ? a : b;
  const hi = a < b ? b : a;
  return fnv1a(lo | 0, hi | 0);
}
