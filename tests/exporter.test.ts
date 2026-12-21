import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { readJsonFile, writeJsonFile } from "../src/exporters/json.js";

describe("JSON exporter", () => {
  it("writes valid UTF-8 JSON preserving Arabic without escaping and leaves no temp file", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "quran-export-test-"));
    try {
      const target = path.join(tmpDir, "nested", "sample.json");
      const payload = {
        arabic: "اَلْحَمْدُ لِلّٰهِ رَبِّ الْعٰلَمِيْنَۙ",
        translation: "Segala puji bagi Allah, Tuhan semesta alam",
      };

      await writeJsonFile(target, payload);

      const raw = await fs.readFile(target, "utf8");
      assert.ok(raw.includes("اَلْحَمْدُ لِلّٰهِ رَبِّ الْعٰلَمِيْنَۙ"));
      assert.ok(!raw.includes("\\u0627"));

      const parsed = await readJsonFile<typeof payload>(target);
      assert.deepEqual(parsed, payload);

      const entries = await fs.readdir(path.dirname(target));
      assert.deepEqual(entries, ["sample.json"]);
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });

  it("throws clear error when reading invalid JSON", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "quran-export-bad-"));
    try {
      const target = path.join(tmpDir, "bad.json");
      await fs.writeFile(target, "{broken", "utf8");
      await assert.rejects(() => readJsonFile(target), /Invalid JSON/);
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });
});
