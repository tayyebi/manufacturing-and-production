/** All linear dimensions are millimetres -- the de facto unit for STL/OBJ parts. */
export interface BoundingBox {
  minX: number;
  minY: number;
  minZ: number;
  maxX: number;
  maxY: number;
  maxZ: number;
}

export interface Geometry {
  /** Enclosed volume. Only meaningful when `isClosed` is true. */
  volumeCm3: number;
  surfaceAreaCm2: number;
  /** Extents in mm, largest-first ordering is NOT applied -- these are raw axes. */
  sizeX: number;
  sizeY: number;
  sizeZ: number;
  boundingBox: BoundingBox;
  triangleCount: number;
  /**
   * Whether every edge is shared by an even number of faces, i.e. the mesh has
   * no boundary. An open mesh has no well-defined interior, so its volume --
   * and therefore any price derived from it -- is meaningless. Callers must
   * check this before trusting `volumeCm3`.
   *
   * `null` means the check was skipped (mesh too large to verify cheaply).
   */
  isClosed: boolean | null;
  /** Number of degenerate (zero-area) triangles that were skipped. */
  degenerateTriangles: number;
}

export class GeometryParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GeometryParseError";
  }
}
