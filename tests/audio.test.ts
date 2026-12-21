import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { TOTAL_AYAH, TOTAL_SURAH } from "../src/config.js";
import {
  buildAudioFilename,
  buildAudioManifest,
  buildAudioUrl,
  downloadAudioFiles,
} from "../src/services/audio.js";
import { HttpClient } from "../src/utils/http.js";
import { createSilentLogger } from "./helpers.js";

describe("Audio service", () => {
  it("builds padded audio filenames and URLs", () => {
    assert.equal(buildAudioFilename(1, 1), "001001.m4a");
    assert.equal(buildAudioFilename(114, 6), "114006.m4a");
    assert.equal(
      buildAudioUrl(2, 286),
      "https://media.qurankemenag.net/audio/Abu_Bakr_Ash-Shaatree_aac64/002286.m4a",
    );
  });

  it("builds full audio manifest with 114 surahs, 6,236 URLs, and licensing metadata", () => {
    const manifest = buildAudioManifest();
    assert.equal(manifest.total_surah, TOTAL_SURAH);
    assert.equal(manifest.total_ayah, TOTAL_AYAH);
    assert.equal(manifest.surahs.length, TOTAL_SURAH);
    assert.equal(manifest.qari, "Abu Bakr Ash-Shaatree");
    assert.equal(manifest.original_source, "https://versebyversequran.com");
    assert.ok(manifest.license_note.length > 0);

    const lastSurah = manifest.surahs[113];
    assert.equal(lastSurah?.ayahs[5]?.filename, "114006.m4a");
  });

  it("downloads audio files, skips existing ones, and records failures", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "quran-audio-test-"));
    try {
      const existingDir = path.join(tmpDir, "108");
      await fs.mkdir(existingDir, { recursive: true });
      await fs.writeFile(path.join(existingDir, "108001.m4a"), Buffer.from("EXISTING"));

      const http = new HttpClient({
        maxRetries: 0,
        fetchImpl: async (url) => {
          if (String(url).endsWith("108003.m4a")) {
            return new Response("missing", { status: 404, statusText: "Not Found" });
          }
          return new Response(Buffer.from("AUDIO_BYTES"), {
            status: 200,
            headers: { "content-length": "11" },
          });
        },
      });

      const manifest = buildAudioManifest([108]);
      const result = await downloadAudioFiles(
        http,
        manifest,
        tmpDir,
        createSilentLogger(),
        {
          concurrency: 1,
          delayMs: 0,
          skipExisting: true,
        },
      );

      assert.equal(result.total, 3);
      assert.equal(result.skipped, 1);
      assert.equal(result.downloaded, 1);
      assert.equal(result.failed.length, 1);
      assert.equal(result.failed[0]?.entry.filename, "108003.m4a");
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });
});
