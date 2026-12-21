import fs from "node:fs/promises";
import path from "node:path";

/**
 * Serializes data as UTF-8 pretty-printed JSON without escaping Arabic/Unicode
 * characters and writes atomically via a temporary file rename.
 */
export async function writeJsonFile(filePath: string, data: unknown): Promise<void> {
  const dir = path.dirname(filePath);
  await fs.mkdir(dir, { recursive: true });

  const json = `${JSON.stringify(data, null, 2)}\n`;
  const tmpPath = `${filePath}.tmp`;

  try {
    await fs.writeFile(tmpPath, json, { encoding: "utf8" });
    await fs.rename(tmpPath, filePath);
  } catch (error) {
    await fs.rm(tmpPath, { force: true }).catch(() => undefined);
    throw error;
  }
}

export async function readJsonFile<T = unknown>(filePath: string): Promise<T> {
  const raw = await fs.readFile(filePath, { encoding: "utf8" });
  try {
    return JSON.parse(raw) as T;
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`Invalid JSON in ${filePath}: ${reason}`);
  }
}

export async function fileExists(filePath: string): Promise<boolean> {
  try {
    const stat = await fs.stat(filePath);
    return stat.isFile();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return false;
    }
    throw error;
  }
}
