import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { HttpClient, HttpError, runWithConcurrency } from "../src/utils/http.js";

describe("HttpClient", () => {
  it("retries transient 5xx responses with exponential backoff", async () => {
    let calls = 0;
    const delays: number[] = [];

    const client = new HttpClient({
      maxRetries: 3,
      baseDelayMs: 100,
      sleepImpl: async (ms) => {
        delays.push(ms);
      },
      fetchImpl: async () => {
        calls += 1;
        if (calls < 3) {
          return new Response("server error", { status: 503, statusText: "Service Unavailable" });
        }
        return new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      },
    });

    const data = await client.getJson<{ ok: boolean }>("https://example.test/api");
    assert.deepEqual(data, { ok: true });
    assert.equal(calls, 3);
    assert.deepEqual(delays, [100, 200]);
  });

  it("does not retry non-retryable 404 responses", async () => {
    let calls = 0;
    const client = new HttpClient({
      maxRetries: 3,
      sleepImpl: async () => undefined,
      fetchImpl: async () => {
        calls += 1;
        return new Response("not found", { status: 404, statusText: "Not Found" });
      },
    });

    await assert.rejects(
      () => client.getJson("https://example.test/missing"),
      (err: unknown) => err instanceof HttpError && err.status === 404,
    );
    assert.equal(calls, 1);
  });

  it("respects numeric Retry-After header on 429", async () => {
    let calls = 0;
    const delays: number[] = [];

    const client = new HttpClient({
      maxRetries: 2,
      baseDelayMs: 50,
      sleepImpl: async (ms) => {
        delays.push(ms);
      },
      fetchImpl: async () => {
        calls += 1;
        if (calls === 1) {
          return new Response("rate limited", {
            status: 429,
            statusText: "Too Many Requests",
            headers: { "retry-after": "2" },
          });
        }
        return new Response(JSON.stringify({ done: 1 }), { status: 200 });
      },
    });

    const data = await client.getJson<{ done: number }>("https://example.test/limited");
    assert.deepEqual(data, { done: 1 });
    assert.deepEqual(delays, [2000]);
  });

  it("aborts requests exceeding timeout", async () => {
    const client = new HttpClient({
      timeoutMs: 25,
      maxRetries: 0,
      fetchImpl: async (_url, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            reject(new Error("aborted"));
          });
        }),
    });

    await assert.rejects(() => client.getJson("https://example.test/slow"), /aborted/);
  });

  it("rejects invalid JSON responses", async () => {
    const client = new HttpClient({
      maxRetries: 0,
      fetchImpl: async () => new Response("{not-json", { status: 200 }),
    });

    await assert.rejects(
      () => client.getJson("https://example.test/bad-json"),
      /Invalid JSON response/,
    );
  });

  it("downloads file, skips existing, and resumes partial .part file via Range header", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "quran-http-test-"));
    try {
      const target = path.join(tmpDir, "001001.m4a");
      const partPath = `${target}.part`;
      await fs.writeFile(partPath, Buffer.from("ABC"));

      const receivedRanges: Array<string | null> = [];
      let fetchCalls = 0;

      const client = new HttpClient({
        maxRetries: 0,
        fetchImpl: async (_url, init) => {
          fetchCalls += 1;
          const headers = new Headers(init?.headers);
          const range = headers.get("range");
          receivedRanges.push(range);

          assert.equal(range, "bytes=3-");
          return new Response(Buffer.from("DEFG"), {
            status: 206,
            headers: {
              "content-range": "bytes 3-6/7",
              "content-length": "4",
            },
          });
        },
      });

      const first = await client.downloadFile("https://example.test/001001.m4a", target);
      assert.equal(first.status, "downloaded");
      assert.equal(first.bytes, 7);
      assert.equal(first.resumedFrom, 3);
      assert.equal(await fs.readFile(target, "utf8"), "ABCDEFG");
      assert.deepEqual(receivedRanges, ["bytes=3-"]);

      // Second call skips existing file without calling fetch
      const second = await client.downloadFile("https://example.test/001001.m4a", target);
      assert.equal(second.status, "skipped");
      assert.equal(second.bytes, 7);
      assert.equal(fetchCalls, 1);
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });

  it("restarts download cleanly when server returns 416 for stale .part file", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "quran-http-416-"));
    try {
      const target = path.join(tmpDir, "001002.m4a");
      await fs.writeFile(`${target}.part`, Buffer.from("STALE_DATA_LONG"));

      let call = 0;
      const client = new HttpClient({
        maxRetries: 0,
        fetchImpl: async (_url, init) => {
          call += 1;
          const range = new Headers(init?.headers).get("range");
          if (call === 1) {
            assert.equal(range, "bytes=15-");
            return new Response(null, { status: 416, statusText: "Range Not Satisfiable" });
          }
          assert.equal(range, null);
          return new Response(Buffer.from("OK123"), {
            status: 200,
            headers: { "content-length": "5" },
          });
        },
      });

      const outcome = await client.downloadFile("https://example.test/001002.m4a", target);
      assert.equal(outcome.status, "downloaded");
      assert.equal(outcome.bytes, 5);
      assert.equal(await fs.readFile(target, "utf8"), "OK123");
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });

  it("fails download if Content-Length does not match written bytes", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "quran-http-trunc-"));
    try {
      const target = path.join(tmpDir, "001003.m4a");
      const client = new HttpClient({
        maxRetries: 0,
        fetchImpl: async () =>
          new Response(Buffer.from("123"), {
            status: 200,
            headers: { "content-length": "10" },
          }),
      });

      await assert.rejects(
        () => client.downloadFile("https://example.test/001003.m4a", target),
        /Incomplete download/,
      );
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });
});

describe("runWithConcurrency", () => {
  it("preserves result order and respects max concurrency", async () => {
    let active = 0;
    let peak = 0;

    const results = await runWithConcurrency([1, 2, 3, 4, 5], 2, async (item) => {
      active += 1;
      peak = Math.max(peak, active);
      await new Promise((resolve) => setTimeout(resolve, 10));
      active -= 1;
      return item * 10;
    });

    assert.deepEqual(results, [10, 20, 30, 40, 50]);
    assert.ok(peak <= 2, `Expected peak concurrency <= 2, got ${peak}`);
  });
});
