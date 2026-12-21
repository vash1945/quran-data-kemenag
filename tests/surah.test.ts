import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { readJsonFile } from "../src/exporters/json.js";
import {
  exportSurahList,
  fetchSurahDetail,
  validateSurahList,
} from "../src/services/surah.js";
import { KemenagSource } from "../src/sources/kemenag.js";
import type { Surah } from "../src/types.js";
import { HttpClient } from "../src/utils/http.js";
import { createSilentLogger, makeFullSurahList, makeSurah } from "./helpers.js";

describe("Surah service", () => {
  it("validates a complete 114-surah list summing to 6,236 ayahs", () => {
    const list = makeFullSurahList();
    assert.doesNotThrow(() => validateSurahList(list));
  });

  it("rejects incomplete surah lists and mismatched ayah counts", () => {
    const shortList = makeFullSurahList().slice(0, 113);
    assert.throws(() => validateSurahList(shortList), /Expected 114 surahs/);

    const wrongCount = makeFullSurahList();
    wrongCount[0] = { ...(wrongCount[0] as Surah), num_ayah: 8 };
    assert.throws(() => validateSurahList(wrongCount), /ayah count mismatch/);

    const duplicate = makeFullSurahList();
    duplicate[1] = { ...(duplicate[0] as Surah) };
    assert.throws(() => validateSurahList(duplicate), /Duplicate surah ID/);
  });

  it("fetches and exports surah-list.json", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "quran-surah-test-"));
    try {
      const http = new HttpClient({
        maxRetries: 0,
        fetchImpl: async () =>
          new Response(JSON.stringify({ data: makeFullSurahList() }), { status: 200 }),
      });
      const source = new KemenagSource(http);
      const output = path.join(tmpDir, "surah-list.json");

      const exported = await exportSurahList(source, output, createSilentLogger());
      assert.equal(exported.length, 114);

      const onDisk = await readJsonFile<Surah[]>(output);
      assert.equal(onDisk.length, 114);
      assert.equal(onDisk[0]?.id, 1);
      assert.equal(onDisk[113]?.id, 114);
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });

  it("fetches and validates single surah detail", async () => {
    const http = new HttpClient({
      maxRetries: 0,
      fetchImpl: async () =>
        new Response(JSON.stringify({ data: makeSurah(1) }), { status: 200 }),
    });
    const source = new KemenagSource(http);
    const detail = await fetchSurahDetail(source, 1);
    assert.equal(detail.id, 1);
    assert.equal(detail.num_ayah, 7);
  });
});
