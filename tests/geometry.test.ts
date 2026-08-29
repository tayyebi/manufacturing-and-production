import { describe, expect, it } from "vitest";
import {
  GeometryParseError,
  isBinaryStl,
  parseGeometry,
  parseObj,
  parseStl,
} from "@/lib/geometry";
import {
  cube,
  degenerateTriangle,
  openCube,
  sphere,
  writeAsciiStl,
  writeBinaryStl,
  writeObj,
} from "./fixtures/mesh-fixtures";

describe("format detection", () => {
  it("identifies a binary STL by its exact arithmetic size", () => {
    expect(isBinaryStl(writeBinaryStl(cube()))).toBe(true);
  });

  it("does not mistake an ASCII STL for binary", () => {
    expect(isBinaryStl(writeAsciiStl(cube()))).toBe(false);
  });

  it("does not mistake a binary STL whose header starts with 'solid'", () => {
    // The classic trap: exporters that write "solid <name>" into the 80-byte
    // binary header, defeating any parser that sniffs the first word.
    const buffer = writeBinaryStl(cube(), "solid part-from-a-sloppy-exporter");
    expect(isBinaryStl(buffer)).toBe(true);
    expect(parseStl(buffer).volumeCm3).toBeCloseTo(1, 10);
  });
});

describe("a 10 mm cube", () => {
  const expectations = (label: string, buffer: Buffer, parse: (b: Buffer) => ReturnType<typeof parseStl>) => {
    describe(label, () => {
      const geometry = parse(buffer);

      it("has a volume of exactly 1 cm3", () => {
        expect(geometry.volumeCm3).toBeCloseTo(1, 10);
      });

      it("has a surface area of exactly 6 cm2", () => {
        expect(geometry.surfaceAreaCm2).toBeCloseTo(6, 10);
      });

      it("measures 10 x 10 x 10 mm", () => {
        expect(geometry.sizeX).toBeCloseTo(10, 10);
        expect(geometry.sizeY).toBeCloseTo(10, 10);
        expect(geometry.sizeZ).toBeCloseTo(10, 10);
      });

      it("has 12 triangles", () => {
        expect(geometry.triangleCount).toBe(12);
      });

      it("is closed", () => {
        expect(geometry.isClosed).toBe(true);
      });
    });
  };

  expectations("as binary STL", writeBinaryStl(cube()), parseStl);
  expectations("as ASCII STL", writeAsciiStl(cube()), parseStl);
  expectations("as OBJ", writeObj(cube()), parseObj);
});

describe("volume independence", () => {
  it("is unaffected by translation away from the origin", () => {
    // The tetrahedron sum is taken about the origin, so a mesh far from it is
    // the case where floating-point cancellation would show up first.
    const shifted = parseStl(writeBinaryStl(cube(10, [500, -300, 250])));
    expect(shifted.volumeCm3).toBeCloseTo(1, 6);
    expect(shifted.sizeX).toBeCloseTo(10, 6);
  });

  it("scales with the cube of linear size", () => {
    const big = parseStl(writeBinaryStl(cube(20)));
    expect(big.volumeCm3).toBeCloseTo(8, 9);
  });
});

describe("a sphere", () => {
  const radius = 10;
  const geometry = parseStl(writeBinaryStl(sphere(radius, 256, 128)));

  it("approaches 4/3 pi r^3", () => {
    const exact = ((4 / 3) * Math.PI * radius ** 3) / 1000;
    // A faceted sphere is inscribed in the true one, so it always under-reports;
    // the error falls off as the square of the segment count, which is why this
    // tolerance is meaningful rather than arbitrary. At 128x64 the shortfall is
    // ~0.10%; doubling both counts brings it under 0.03%.
    expect(geometry.volumeCm3).toBeLessThan(exact);
    expect(geometry.volumeCm3).toBeGreaterThan(exact * 0.9997);
  });

  it("is closed despite the degenerate triangles at the poles", () => {
    expect(geometry.isClosed).toBe(true);
  });

  it("has a bounding box of one diameter on each axis", () => {
    expect(geometry.sizeX).toBeCloseTo(2 * radius, 1);
    expect(geometry.sizeZ).toBeCloseTo(2 * radius, 6);
  });
});

describe("meshes we must not price", () => {
  it("flags an open mesh rather than reporting a plausible volume", () => {
    const geometry = parseStl(writeBinaryStl(openCube()));
    // The number it computes is meaningless -- what matters is the flag that
    // stops it reaching a customer as a price.
    expect(geometry.isClosed).toBe(false);
  });

  it("rejects a file with no triangles", () => {
    expect(() => parseStl(writeBinaryStl([]))).toThrow(GeometryParseError);
  });

  it("counts degenerate triangles instead of letting them corrupt topology", () => {
    const geometry = parseStl(writeBinaryStl([...cube(), ...degenerateTriangle()]));
    expect(geometry.degenerateTriangles).toBe(1);
    expect(geometry.triangleCount).toBe(13);
    expect(geometry.isClosed).toBe(true);
    expect(geometry.volumeCm3).toBeCloseTo(1, 10);
  });

  it("rejects a truncated ASCII STL", () => {
    // Cut the file mid-facet, after a vertex count that is not a multiple of
    // three. Cutting on a facet boundary would leave a shorter but perfectly
    // valid mesh, which is not what we are trying to catch.
    const lines = writeAsciiStl(cube()).toString("utf8").split("\n");
    const kept: string[] = [];
    let vertices = 0;
    for (const line of lines) {
      if (line.includes("vertex")) {
        if (vertices === 34) break;
        vertices++;
      }
      kept.push(line);
    }
    const truncated = Buffer.from(kept.join("\n"), "utf8");
    expect(() => parseStl(truncated)).toThrow(GeometryParseError);
    expect(() => parseStl(truncated)).toThrow(/incomplete facet/);
  });

  it("rejects a file that is not a mesh at all", () => {
    expect(() => parseStl(Buffer.from("this is just some text", "utf8")))
      .toThrow(GeometryParseError);
  });
});

describe("OBJ specifics", () => {
  it("fan-triangulates a quad face", () => {
    const obj = [
      "v 0 0 0", "v 10 0 0", "v 10 10 0", "v 0 10 0",
      "f 1 2 3 4",
    ].join("\n");
    const geometry = parseObj(Buffer.from(obj, "utf8"));
    expect(geometry.triangleCount).toBe(2);
    expect(geometry.surfaceAreaCm2).toBeCloseTo(1, 10);
  });

  it("resolves negative (relative) vertex indices", () => {
    const obj = ["v 0 0 0", "v 10 0 0", "v 10 10 0", "f -3 -2 -1"].join("\n");
    expect(parseObj(Buffer.from(obj, "utf8")).triangleCount).toBe(1);
  });

  it("ignores normals and texture coordinates in face references", () => {
    const obj = [
      "v 0 0 0", "v 10 0 0", "v 10 10 0",
      "vt 0 0", "vn 0 0 1",
      "f 1/1/1 2/1/1 3/1/1",
    ].join("\n");
    expect(parseObj(Buffer.from(obj, "utf8")).triangleCount).toBe(1);
  });

  it("rejects a face referencing a vertex that does not exist", () => {
    const obj = ["v 0 0 0", "v 10 0 0", "v 10 10 0", "f 1 2 99"].join("\n");
    expect(() => parseObj(Buffer.from(obj, "utf8"))).toThrow(GeometryParseError);
  });
});

describe("dispatch by filename", () => {
  it("routes .stl and .obj to their parsers", () => {
    expect(parseGeometry(writeBinaryStl(cube()), "part.STL").volumeCm3).toBeCloseTo(1, 10);
    expect(parseGeometry(writeObj(cube()), "part.obj").volumeCm3).toBeCloseTo(1, 10);
  });

  it("names the format when it is recognised but unimplemented", () => {
    expect(() => parseGeometry(Buffer.alloc(10), "part.3mf")).toThrow(/3MF/);
    expect(() => parseGeometry(Buffer.alloc(10), "part.step")).toThrow(/STEP/);
  });

  it("rejects an unknown extension", () => {
    expect(() => parseGeometry(Buffer.alloc(10), "part.docx")).toThrow(GeometryParseError);
  });
});
