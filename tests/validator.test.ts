import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { EXPECTED_AYAH_COUNTS, resolvePaths, TOTAL_AYAH, TOTAL_SURAH } from "../src/config.js";
import { writeJsonFile } from "../src/exporters/json.js";
import { buildAudioManifest } from "../src/services/audio.js";
import { validateDataset } from "../src/services/validator.js";
import { makeAyah, makeAyahsForSurah, makeFullSurahList } from "./helpers.js";

async function writeValidFixtureDataset(baseDir: string): Promise<void> {
  const paths = resolvePaths(baseDir);
  await writeJsonFile(paths.surahListFile, makeFullSurahList());

  let globalId = 1;
  for (let surahId = 1; surahId <= TOTAL_SURAH; surahId++) {
    const ayahs = makeAyahsForSurah(surahId, globalId);
    globalId += EXPECTED_AYAH_COUNTS[surahId - 1] as number;
    await writeJsonFile(path.join(paths.surahDir, `${surahId}.json`), ayahs);
  }

  await writeJsonFile(paths.audioManifestFile, buildAudioManifest());
}

describe("Dataset validator", () => {
  it("passes on a complete, valid 114-surah / 6,236-ayah dataset with audio manifest", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "quran-valid-"));
    try {
      await writeValidFixtureDataset(tmpDir);
      const report = await validateDataset(tmpDir);

      assert.equal(report.valid, true, JSON.stringify(report.errors));
      assert.equal(report.surahCount, TOTAL_SURAH);
      assert.equal(report.ayahCount, TOTAL_AYAH);
      assert.equal(report.audioUrlCount, TOTAL_AYAH);
      assert.equal(report.checkedAudioManifest, true);
      assert.equal(report.errors.length, 0);
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });

  it("detects duplicate ayah, corrupted JSON, and inconsistent audio URL", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "quran-invalid-"));
    try {
      await writeValidFixtureDataset(tmpDir);
      const paths = resolvePaths(tmpDir);

      // Duplicate ayah in surah 1
      const surah1 = makeAyahsForSurah(1, 1);
      surah1[6] = makeAyah(1, 6, 7);
      await writeJsonFile(path.join(paths.surahDir, "1.json"), surah1);

      // Corrupted JSON in surah 114
      await fs.writeFile(path.join(paths.surahDir, "114.json"), "{invalid", "utf8");

      // Inconsistent audio URL
      const manifest = buildAudioManifest();
      const firstEntry = manifest.surahs[0]?.ayahs[0];
      if (firstEntry) {
        firstEntry.url = "https://example.invalid/wrong.m4a";
      }
      await writeJsonFile(paths.audioManifestFile, manifest);

      const report = await validateDataset(tmpDir);
      assert.equal(report.valid, false);
      assert.ok(report.errors.some((e) => e.scope.startsWith("surah/1")));
      assert.ok(report.errors.some((e) => e.scope === "surah/114"));
      assert.ok(report.errors.some((e) => e.scope.startsWith("audio/1")));
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });

  it("warns instead of failing when audio manifest is absent", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "quran-no-audio-"));
    try {
      await writeValidFixtureDataset(tmpDir);
      await fs.rm(resolvePaths(tmpDir).audioManifestFile);

      const report = await validateDataset(tmpDir);
      assert.equal(report.valid, true);
      assert.equal(report.checkedAudioManifest, false);
      assert.equal(report.warnings.length, 1);
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });
});
