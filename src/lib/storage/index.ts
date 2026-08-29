import { createHash, randomBytes } from "node:crypto";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import { dirname, join, resolve, sep } from "node:path";
import { env } from "@/lib/env";

export interface StoredObject {
  storageKey: string;
  sizeBytes: number;
  sha256: string;
}

/**
 * Uploaded parts are addressed by an opaque generated key, never by anything
 * derived from the customer's filename. Swapping in S3 means implementing this
 * interface -- nothing above it knows where bytes live.
 */
export interface StorageDriver {
  put(data: Buffer, extension: string): Promise<StoredObject>;
  get(storageKey: string): Promise<Buffer>;
  delete(storageKey: string): Promise<void>;
}

export class LocalStorageDriver implements StorageDriver {
  constructor(private readonly root: string) {}

  async put(data: Buffer, extension: string): Promise<StoredObject> {
    const safeExtension = extension.replace(/[^a-z0-9]/gi, "").toLowerCase();
    // Shard by the first two characters so a busy shop does not end up with a
    // single directory holding a hundred thousand entries.
    const id = randomBytes(16).toString("hex");
    const storageKey = `${id.slice(0, 2)}/${id}${safeExtension ? `.${safeExtension}` : ""}`;

    const target = this.resolveKey(storageKey);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, data);

    return {
      storageKey,
      sizeBytes: data.byteLength,
      sha256: createHash("sha256").update(data).digest("hex"),
    };
  }

  async get(storageKey: string): Promise<Buffer> {
    return readFile(this.resolveKey(storageKey));
  }

  async delete(storageKey: string): Promise<void> {
    await unlink(this.resolveKey(storageKey)).catch((error: NodeJS.ErrnoException) => {
      // Deleting an object that is already gone is the desired end state.
      if (error.code !== "ENOENT") throw error;
    });
  }

  /**
   * Guards against a key escaping the storage root. Keys are generated, not
   * user-supplied, but this is the one place a path traversal could ever land
   * so it is checked rather than assumed.
   */
  private resolveKey(storageKey: string): string {
    const root = resolve(this.root);
    const target = resolve(join(root, storageKey));
    if (target !== root && !target.startsWith(root + sep)) {
      throw new Error("Refusing to access a storage key outside the storage root.");
    }
    return target;
  }
}

let driver: StorageDriver | undefined;

export function getStorage(): StorageDriver {
  driver ??= new LocalStorageDriver(env.uploadDir);
  return driver;
}
