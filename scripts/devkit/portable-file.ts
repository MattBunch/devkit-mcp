import { closeSync, constants, fstatSync, openSync, readSync } from "node:fs";
import { parsePortable, PortableError, portableByteLimit } from "@devkit/core";

export async function readPortable(path: string) {
  let bytes: Buffer;
  try {
    const fd = openSync(path, constants.O_RDONLY | constants.O_NONBLOCK);
    try {
      if (!fstatSync(fd).isFile()) {
        throw new Error("Expected a regular file");
      }
      const buffer = Buffer.alloc(portableByteLimit + 1);
      let size = 0;
      while (size < buffer.length) {
        const length = readSync(fd, buffer, size, buffer.length - size, null);
        if (length === 0) {
          break;
        }
        size += length;
      }
      bytes = buffer.subarray(0, size);
    } finally {
      closeSync(fd);
    }
  } catch {
    throw new PortableError(
      "manifest_unreadable",
      "Provide a readable DevKit selection file.",
    );
  }
  return parsePortable(bytes);
}
