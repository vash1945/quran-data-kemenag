import { createWriteStream } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { HTTP_CONFIG } from "../config.js";

export interface HttpClientOptions {
  timeoutMs?: number;
  maxRetries?: number;
  baseDelayMs?: number;
  fetchImpl?: typeof fetch;
  sleepImpl?: (ms: number) => Promise<void>;
  defaultHeaders?: Record<string, string>;
}

export interface DownloadOptions {
  skipExisting?: boolean;
  resume?: boolean;
  headers?: Record<string, string>;
}

export interface DownloadOutcome {
  status: "downloaded" | "skipped";
  bytes: number;
  resumedFrom: number;
}

export class HttpError extends Error {
  readonly url: string;
  readonly status: number;
  readonly statusText: string;
  readonly retryAfterMs?: number;

  constructor(
    url: string,
    status: number,
    statusText: string,
    retryAfterMs?: number,
  ) {
    super(`HTTP ${status} ${statusText} for ${url}`);
    this.name = "HttpError";
    this.url = url;
    this.status = status;
    this.statusText = statusText;
    this.retryAfterMs = retryAfterMs;
  }
}

export function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function parseRetryAfter(headerValue: string | null): number | undefined {
  if (!headerValue) {
    return undefined;
  }
  const seconds = Number(headerValue);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.ceil(seconds * 1000);
  }
  return undefined;
}

function isRetryableError(error: unknown): boolean {
  if (error instanceof HttpError) {
    return (
      error.status === 408 ||
      error.status === 429 ||
      (error.status >= 500 && error.status <= 599)
    );
  }
  return error instanceof Error;
}

function parseContentRangeTotal(headerValue: string | null): number | undefined {
  if (!headerValue) {
    return undefined;
  }
  const match = /^bytes\s+\d+-\d+\/(\d+)$/i.exec(headerValue.trim());
  if (!match || !match[1]) {
    return undefined;
  }
  const total = Number(match[1]);
  return Number.isSafeInteger(total) && total >= 0 ? total : undefined;
}

function parseContentRangeStart(headerValue: string | null): number | undefined {
  if (!headerValue) {
    return undefined;
  }
  const match = /^bytes\s+(\d+)-\d+\/(?:\d+|\*)$/i.exec(headerValue.trim());
  if (!match || !match[1]) {
    return undefined;
  }
  const start = Number(match[1]);
  return Number.isSafeInteger(start) && start >= 0 ? start : undefined;
}

async function getFileSizeIfExists(filePath: string): Promise<number | null> {
  try {
    const stat = await fs.stat(filePath);
    return stat.isFile() ? stat.size : null;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return null;
    }
    throw error;
  }
}

export class HttpClient {
  private readonly timeoutMs: number;
  private readonly maxRetries: number;
  private readonly baseDelayMs: number;
  private readonly fetchImpl: typeof fetch;
  private readonly sleepImpl: (ms: number) => Promise<void>;
  private readonly defaultHeaders: Record<string, string>;

  constructor(options: HttpClientOptions = {}) {
    this.timeoutMs = options.timeoutMs ?? HTTP_CONFIG.timeoutMs;
    this.maxRetries = options.maxRetries ?? HTTP_CONFIG.maxRetries;
    this.baseDelayMs = options.baseDelayMs ?? HTTP_CONFIG.baseDelayMs;
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.sleepImpl = options.sleepImpl ?? defaultSleep;
    this.defaultHeaders = options.defaultHeaders ?? {};
  }

  async fetchWithRetry(
    url: string,
    init: RequestInit = {},
    acceptedStatuses: readonly number[] = [200],
  ): Promise<Response> {
    let lastError: unknown;

    for (let attempt = 0; attempt <= this.maxRetries; attempt++) {
      const controller = new AbortController();
      const timeout = setTimeout(() => {
        controller.abort(new Error(`Request timed out after ${this.timeoutMs}ms`));
      }, this.timeoutMs);

      try {
        const mergedHeaders: Record<string, string> = {
          ...this.defaultHeaders,
          ...(init.headers as Record<string, string> | undefined),
        };

        const response = await this.fetchImpl(url, {
          ...init,
          headers: mergedHeaders,
          signal: controller.signal,
        });

        if (!acceptedStatuses.includes(response.status)) {
          const retryAfterMs = parseRetryAfter(response.headers.get("retry-after"));
          await response.body?.cancel().catch(() => undefined);
          throw new HttpError(
            url,
            response.status,
            response.statusText,
            retryAfterMs,
          );
        }

        return response;
      } catch (error) {
        lastError = error;
        const canRetry = attempt < this.maxRetries && isRetryableError(error);
        if (!canRetry) {
          throw error;
        }
        const retryDelay =
          error instanceof HttpError && error.retryAfterMs !== undefined
            ? error.retryAfterMs
            : this.baseDelayMs * Math.pow(2, attempt);
        await this.sleepImpl(retryDelay);
      } finally {
        clearTimeout(timeout);
      }
    }

    throw lastError instanceof Error
      ? lastError
      : new Error(`Request failed for ${url}`);
  }

  async getJson<T>(url: string, headers: Record<string, string> = {}): Promise<T> {
    const response = await this.fetchWithRetry(url, {
      method: "GET",
      headers: {
        Accept: "application/json",
        ...headers,
      },
    });

    const text = await response.text();
    try {
      return JSON.parse(text) as T;
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      throw new Error(`Invalid JSON response from ${url}: ${reason}`);
    }
  }

  async head(url: string, headers: Record<string, string> = {}): Promise<Response> {
    return this.fetchWithRetry(url, {
      method: "HEAD",
      headers,
    });
  }

  async downloadFile(
    url: string,
    destinationPath: string,
    options: DownloadOptions = {},
  ): Promise<DownloadOutcome> {
    const skipExisting = options.skipExisting ?? true;
    const resume = options.resume ?? true;

    const existingSize = await getFileSizeIfExists(destinationPath);
    if (skipExisting && existingSize !== null && existingSize > 0) {
      return {
        status: "skipped",
        bytes: existingSize,
        resumedFrom: 0,
      };
    }

    await fs.mkdir(path.dirname(destinationPath), { recursive: true });
    const partPath = `${destinationPath}.part`;

    let resumedFrom = 0;
    let restartedOnce = false;

    for (;;) {
      const partSize = resume ? await getFileSizeIfExists(partPath) : null;
      const startByte = partSize !== null && partSize > 0 ? partSize : 0;

      const requestHeaders: Record<string, string> = {
        ...options.headers,
      };
      if (startByte > 0) {
        requestHeaders["Range"] = `bytes=${startByte}-`;
      }

      const acceptedStatuses = startByte > 0 ? [200, 206, 416] : [200];
      const response = await this.fetchWithRetry(
        url,
        {
          method: "GET",
          headers: requestHeaders,
        },
        acceptedStatuses,
      );

      if (response.status === 416) {
        await response.body?.cancel().catch(() => undefined);
        await fs.rm(partPath, { force: true });
        if (restartedOnce) {
          throw new HttpError(url, 416, "Range Not Satisfiable");
        }
        restartedOnce = true;
        continue;
      }

      if (!response.body) {
        throw new Error(`Empty response body for ${url}`);
      }

      const isPartial = response.status === 206;
      if (isPartial) {
        const rangeStart = parseContentRangeStart(
          response.headers.get("content-range"),
        );
        if (rangeStart !== undefined && rangeStart !== startByte) {
          await response.body.cancel().catch(() => undefined);
          await fs.rm(partPath, { force: true });
          if (restartedOnce) {
            throw new Error(
              `Unexpected Content-Range start ${rangeStart} (expected ${startByte}) for ${url}`,
            );
          }
          restartedOnce = true;
          continue;
        }
        resumedFrom = startByte;
      } else {
        resumedFrom = 0;
      }

      const writeStream = createWriteStream(partPath, {
        flags: isPartial ? "a" : "w",
      });
      const nodeReadable = Readable.fromWeb(
        response.body as import("node:stream/web").ReadableStream<Uint8Array>,
      );

      await pipeline(nodeReadable, writeStream);

      const finalPartSize = await getFileSizeIfExists(partPath);
      if (finalPartSize === null || finalPartSize <= 0) {
        await fs.rm(partPath, { force: true });
        throw new Error(`Downloaded file is empty for ${url}`);
      }

      const expectedTotal = isPartial
        ? parseContentRangeTotal(response.headers.get("content-range"))
        : (() => {
            const raw = response.headers.get("content-length");
            if (!raw) return undefined;
            const parsed = Number(raw);
            return Number.isSafeInteger(parsed) && parsed >= 0
              ? parsed
              : undefined;
          })();

      if (expectedTotal !== undefined && finalPartSize !== expectedTotal) {
        throw new Error(
          `Incomplete download for ${url}: got ${finalPartSize} bytes, expected ${expectedTotal} bytes`,
        );
      }

      await fs.rename(partPath, destinationPath);
      return {
        status: "downloaded",
        bytes: finalPartSize,
        resumedFrom,
      };
    }
  }
}

export async function runWithConcurrency<T, R>(
  items: readonly T[],
  limit: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  if (limit < 1 || !Number.isInteger(limit)) {
    throw new Error(`Concurrency limit must be a positive integer, got ${limit}`);
  }

  const results = new Array<R>(items.length);
  let nextIndex = 0;

  async function runWorker(): Promise<void> {
    while (nextIndex < items.length) {
      const current = nextIndex++;
      const item = items[current] as T;
      results[current] = await worker(item, current);
    }
  }

  const workerCount = Math.min(limit, items.length);
  const workers: Array<Promise<void>> = [];
  for (let i = 0; i < workerCount; i++) {
    workers.push(runWorker());
  }
  await Promise.all(workers);

  return results;
}
