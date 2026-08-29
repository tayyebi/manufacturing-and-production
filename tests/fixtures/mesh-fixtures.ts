/**
 * Meshes with analytically known properties, plus writers for each container
 * format. Generating them here (rather than committing binaries) keeps the
 * expected values and the geometry that produces them in one readable place.
 */

export type Triangle = readonly [
  number, number, number,
  number, number, number,
  number, number, number,
];

/** Axis-aligned cube from the origin to (size, size, size), wound outward. */
export function cube(size = 10, origin: readonly [number, number, number] = [0, 0, 0]): Triangle[] {
  const [ox, oy, oz] = origin;
  const s = size;
  const v: readonly [number, number, number][] = [
    [ox, oy, oz],         [ox + s, oy, oz],         [ox + s, oy + s, oz],         [ox, oy + s, oz],
    [ox, oy, oz + s],     [ox + s, oy, oz + s],     [ox + s, oy + s, oz + s],     [ox, oy + s, oz + s],
  ];
  const faces: readonly [number, number, number][] = [
    [0, 2, 1], [0, 3, 2], // bottom, -Z
    [4, 5, 6], [4, 6, 7], // top, +Z
    [0, 1, 5], [0, 5, 4], // front, -Y
    [2, 3, 7], [2, 7, 6], // back, +Y
    [0, 4, 7], [0, 7, 3], // left, -X
    [1, 2, 6], [1, 6, 5], // right, +X
  ];
  return faces.map(([a, b, c]) => [...v[a], ...v[b], ...v[c]] as unknown as Triangle);
}

/** The same cube with its top face removed -- a mesh with a boundary. */
export function openCube(size = 10): Triangle[] {
  const all = cube(size);
  return [...all.slice(0, 2), ...all.slice(4)];
}

/** UV sphere centred on the origin. Volume converges to 4/3 pi r^3 from below. */
export function sphere(radius = 10, segments = 64, rings = 32): Triangle[] {
  const point = (ring: number, seg: number): readonly [number, number, number] => {
    const phi = (Math.PI * ring) / rings;
    const theta = (2 * Math.PI * seg) / segments;
    return [
      radius * Math.sin(phi) * Math.cos(theta),
      radius * Math.sin(phi) * Math.sin(theta),
      radius * Math.cos(phi),
    ];
  };

  const triangles: Triangle[] = [];
  for (let ring = 0; ring < rings; ring++) {
    for (let seg = 0; seg < segments; seg++) {
      const nextSeg = (seg + 1) % segments;
      const a = point(ring, seg);
      const b = point(ring + 1, seg);
      const c = point(ring + 1, nextSeg);
      const d = point(ring, nextSeg);
      // Poles collapse to a point, so one of the two triangles degenerates there.
      if (ring !== 0) triangles.push([...a, ...b, ...d] as unknown as Triangle);
      if (ring !== rings - 1) triangles.push([...b, ...c, ...d] as unknown as Triangle);
    }
  }
  return triangles;
}

/** A single triangle with zero area -- all three vertices identical. */
export function degenerateTriangle(): Triangle[] {
  return [[1, 1, 1, 1, 1, 1, 1, 1, 1]];
}

export function writeBinaryStl(triangles: readonly Triangle[], header = "fixture"): Buffer {
  const buffer = Buffer.alloc(84 + triangles.length * 50);
  buffer.write(header.slice(0, 79), 0, "ascii");
  buffer.writeUInt32LE(triangles.length, 80);

  let offset = 84;
  for (const t of triangles) {
    // Deliberately write a zero normal: real exporters often do, and the parser
    // must derive its own rather than trusting this field.
    buffer.writeFloatLE(0, offset);
    buffer.writeFloatLE(0, offset + 4);
    buffer.writeFloatLE(0, offset + 8);
    for (let i = 0; i < 9; i++) {
      buffer.writeFloatLE(t[i], offset + 12 + i * 4);
    }
    buffer.writeUInt16LE(0, offset + 48);
    offset += 50;
  }
  return buffer;
}

export function writeAsciiStl(triangles: readonly Triangle[], name = "fixture"): Buffer {
  const lines: string[] = [`solid ${name}`];
  for (const t of triangles) {
    lines.push("  facet normal 0 0 0");
    lines.push("    outer loop");
    lines.push(`      vertex ${t[0]} ${t[1]} ${t[2]}`);
    lines.push(`      vertex ${t[3]} ${t[4]} ${t[5]}`);
    lines.push(`      vertex ${t[6]} ${t[7]} ${t[8]}`);
    lines.push("    endloop");
    lines.push("  endfacet");
  }
  lines.push(`endsolid ${name}`);
  return Buffer.from(lines.join("\n"), "utf8");
}

export function writeObj(triangles: readonly Triangle[]): Buffer {
  const lines: string[] = ["# fixture"];
  let index = 1;
  const faces: string[] = [];
  for (const t of triangles) {
    lines.push(`v ${t[0]} ${t[1]} ${t[2]}`);
    lines.push(`v ${t[3]} ${t[4]} ${t[5]}`);
    lines.push(`v ${t[6]} ${t[7]} ${t[8]}`);
    faces.push(`f ${index} ${index + 1} ${index + 2}`);
    index += 3;
  }
  return Buffer.from([...lines, ...faces].join("\n"), "utf8");
}
