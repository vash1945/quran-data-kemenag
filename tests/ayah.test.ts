import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { readJsonFile } from "../src/exporters/json.js";
import { exportAyahs, validateSurahAyahs } from "../src/services/ayah.js";
import { KemenagSource } from "../src/sources/kemenag.js";
import type { Ayah } from "../src/types.js";
import { HttpClient } from "../src/utils/http.js";
import { createSilentLogger, makeAyah, makeAyahsForSurah } from "./helpers.js";

describe("Ayah service", () => {
  it("validates exact ayah count and metadata for a surah", () => {
    const ayahs = makeAyahsForSurah(1);
    assert.doesNotThrow(() => validateSurahAyahs(1, ayahs));
  });

  it("rejects missing, duplicate, or empty-Arabic ayahs", () => {
    const ayahs = makeAyahsForSurah(1);
    assert.throws(() => validateSurahAyahs(1, ayahs.slice(0, 6)), /expected 7 ayahs/);

    const dup = [...ayahs];
    dup[6] = makeAyah(1, 6, 7);
    assert.throws(() => validateSurahAyahs(1, dup), /duplicate ayah number 6/);

    const emptyArabic = [...ayahs];
    emptyArabic[0] = makeAyah(1, 1, 1, { arabic: "" });
    assert.throws(() => validateSurahAyahs(1, emptyArabic), /empty Arabic text/);
  });

  it("exports ayah JSON files preserving Arabic characters", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "quran-ayah-test-"));
    try {
      const http = new HttpClient({
        maxRetries: 0,
        fetchImpl: async (url) => {
          const id = Number(new URL(String(url)).searchParams.get("surah"));
          return new Response(JSON.stringify({ data: makeAyahsForSurah(id) }), {
            status: 200,
          });
        },
      });
      const source = new KemenagSource(http);
      const result = await exportAyahs(source, tmpDir, createSilentLogger(), {
        surahIds: [1, 114],
        concurrency: 2,
        delayMs: 0,
      });

      assert.deepEqual(result, { surahCount: 2, ayahCount: 13 });
      const rawText = await fs.readFile(path.join(tmpDir, "1.json"), "utf8");
      assert.ok(rawText.includes("بِسْمِ اللّٰهِ الرَّحْمٰنِ الرَّحِيْمِ"));

      const parsed = await readJsonFile<Ayah[]>(path.join(tmpDir, "114.json"));
      assert.equal(parsed.length, 6);
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });
});
