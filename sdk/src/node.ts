export * from "./index.js";

export async function fileToBlob(path: string, type = "application/octet-stream") {
  const { readFile } = await import("node:fs/promises");
  const { basename } = await import("node:path");
  const bytes = await readFile(path);
  return new File([bytes], basename(path), { type });
}
