import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { parseCliArgs, runCli } from "../src/cli.js";
import { HttpClient } from "../src/utils/http.js";
import { createSilentLogger, makeSurah } from "./helpers.js";

describe("CLI argument parsing", () => {
  it("parses supported commands and flags", () => {
    assert.equal(parseCliArgs([]).command, "help");
    assert.equal(parseCliArgs(["--help"]).command, "help");
    assert.equal(parseCliArgs(["surah"]).command, "surah");
    assert.equal(parseCliArgs(["--", "surah", "--id", "1"]).surahId, 1);
    assert.equal(parseCliArgs(["audio", "--download", "--force"]).download, true);
    assert.equal(parseCliArgs(["audio", "--download", "--force"]).force, true);
    assert.equal(parseCliArgs(["ayah", "--concurrency", "3", "--delay", "50"]).concurrency, 3);
    assert.equal(parseCliArgs(["all"]).command, "all");
    assert.equal(parseCliArgs(["validate"]).command, "validate");
  });

  it("rejects invalid commands, IDs, and flag combinations", () => {
    assert.throws(() => parseCliArgs(["unknown"]), /Unknown command/);
    assert.throws(() => parseCliArgs(["surah", "--id", "115"]), /Invalid surah ID/);
    assert.throws(() => parseCliArgs(["surah", "--download"]), /only be used with the 'audio'/);
    assert.throws(() => parseCliArgs(["audio", "--force"]), /only be used together with --download/);
    assert.throws(() => parseCliArgs(["all", "--id", "1"]), /cannot be used with/);
    assert.throws(() => parseCliArgs(["validate", "--id", "2"]), /cannot be used with/);
    assert.throws(() => parseCliArgs(["--bogus"]), /Unknown option/);
  });
});

describe("CLI execution", () => {
  it("prints help and returns exit code 0", async () => {
    const out: string[] = [];
    const code = await runCli(["help"], { stdout: (text) => out.push(text) });
    assert.equal(code, 0);
    assert.ok(out.join("\n").includes("quran-data-kemenag"));
  });

  it("prints single surah detail JSON for 'surah --id 1'", async () => {
    const out: string[] = [];
    const http = new HttpClient({
      maxRetries: 0,
      fetchImpl: async () =>
        new Response(JSON.stringify({ data: makeSurah(1) }), { status: 200 }),
    });

    const code = await runCli(["surah", "--id", "1"], {
      http,
      logger: createSilentLogger(),
      stdout: (text) => out.push(text),
    });

    assert.equal(code, 0);
    const parsed = JSON.parse(out.join("")) as { id: number; num_ayah: number };
    assert.equal(parsed.id, 1);
    assert.equal(parsed.num_ayah, 7);
  });

  it("generates single surah audio manifest without overwriting full manifest", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "quran-cli-audio-"));
    try {
      const code = await runCli(["audio", "--id", "1", "--out", tmpDir], {
        logger: createSilentLogger(),
      });
      assert.equal(code, 0);

      const content = await fs.readFile(path.join(tmpDir, "data", "audio", "audio-1.json"), "utf8");
      const parsed = JSON.parse(content) as { total_surah: number; total_ayah: number };
      assert.equal(parsed.total_surah, 1);
      assert.equal(parsed.total_ayah, 7);
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });

  it("returns exit code 1 on invalid CLI arguments", async () => {
    const logger = createSilentLogger();
    const code = await runCli(["nope"], { logger });
    assert.equal(code, 1);
    assert.ok(logger.messages.some((m) => m.startsWith("ERROR:")));
  });
});
