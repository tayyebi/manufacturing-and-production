import { parseObj } from "./obj";
import { parseStl } from "./stl";
import type { Geometry } from "./types";
import { GeometryParseError } from "./types";

export * from "./types";
export { parseStl, isBinaryStl } from "./stl";
export { parseObj } from "./obj";
export { MeshAccumulator } from "./mesh";

/** Formats the quote builder accepts today. */
export const SUPPORTED_EXTENSIONS = ["stl", "obj"] as const;

/** Recognised but not yet implemented -- worth a clearer message than "unknown". */
const KNOWN_UNSUPPORTED: Record<string, string> = {
  "3mf": "3MF",
  step: "STEP",
  stp: "STEP",
  iges: "IGES",
  igs: "IGES",
  ply: "PLY",
  "3ds": "3DS",
  f3d: "Fusion 360",
  sldprt: "SolidWorks",
};

export function normalizeExtension(filename: string): string {
  const dot = filename.lastIndexOf(".");
  return dot === -1 ? "" : filename.slice(dot + 1).toLowerCase();
}

export function isSupportedExtension(extension: string): boolean {
  return (SUPPORTED_EXTENSIONS as readonly string[]).includes(extension);
}

/** Parses by extension. Throws GeometryParseError for anything unreadable. */
export function parseGeometry(buffer: Buffer, filename: string): Geometry {
  const extension = normalizeExtension(filename);

  switch (extension) {
    case "stl":
      return parseStl(buffer);
    case "obj":
      return parseObj(buffer);
    default: {
      const known = KNOWN_UNSUPPORTED[extension];
      if (known) {
        throw new GeometryParseError(
          `${known} files are not supported yet. Please export your part as STL or OBJ.`,
        );
      }
      throw new GeometryParseError(
        `Unsupported file type ".${extension}". Accepted formats: ${SUPPORTED_EXTENSIONS.join(", ")}.`,
      );
    }
  }
}
