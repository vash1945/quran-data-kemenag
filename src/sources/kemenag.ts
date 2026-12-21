import { KEMENAG_CONFIG } from "../config.js";
import type { Ayah, Surah, SurahSummary } from "../types.js";
import { HttpClient } from "../utils/http.js";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function assertPositiveInt(value: unknown, field: string, context: string): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1) {
    throw new Error(`Invalid ${field} in ${context}: expected positive integer`);
  }
  return value;
}

function assertNullableNumber(value: unknown, field: string, context: string): void {
  if (value !== null && (typeof value !== "number" || !Number.isFinite(value))) {
    throw new Error(`Invalid ${field} in ${context}: expected number or null`);
  }
}

function assertString(value: unknown, field: string, context: string): string {
  if (typeof value !== "string") {
    throw new Error(`Invalid ${field} in ${context}: expected string`);
  }
  return value;
}

function assertNullableString(value: unknown, field: string, context: string): void {
  if (value !== null && value !== undefined && typeof value !== "string") {
    throw new Error(`Invalid ${field} in ${context}: expected string or null`);
  }
}

export function validateSurahSummary(raw: unknown, context: string): SurahSummary {
  if (!isRecord(raw)) {
    throw new Error(`Invalid surah object in ${context}: expected object`);
  }
  assertPositiveInt(raw["id"], "id", context);
  assertString(raw["arabic"], "arabic", context);
  assertString(raw["latin"], "latin", context);
  assertString(raw["transliteration"], "transliteration", context);
  assertString(raw["translation"], "translation", context);
  assertPositiveInt(raw["num_ayah"], "num_ayah", context);
  assertPositiveInt(raw["page"], "page", context);
  assertString(raw["location"], "location", context);
  return raw as unknown as SurahSummary;
}

export function parseSurahListResponse(payload: unknown): Surah[] {
  if (!isRecord(payload) || !Array.isArray(payload["data"])) {
    throw new Error("Invalid surah list API response: missing 'data' array");
  }
  return payload["data"].map((item, index) => {
    const context = `surah-list[${index}]`;
    validateSurahSummary(item, context);
    assertNullableString((item as Record<string, unknown>)["updated_at"], "updated_at", context);
    return item as Surah;
  });
}

export function parseSurahDetailResponse(payload: unknown): Surah {
  if (!isRecord(payload) || !isRecord(payload["data"])) {
    throw new Error("Invalid surah detail API response: missing 'data' object");
  }
  validateSurahSummary(payload["data"], "surah-detail");
  assertNullableString(payload["data"]["updated_at"], "updated_at", "surah-detail");
  return payload["data"] as unknown as Surah;
}

export function parseAyahListResponse(payload: unknown, expectedSurahId?: number): Ayah[] {
  if (!isRecord(payload) || !Array.isArray(payload["data"])) {
    throw new Error("Invalid ayah list API response: missing 'data' array");
  }
  return payload["data"].map((item, index) => {
    const context = `ayah-list[${index}]`;
    if (!isRecord(item)) {
      throw new Error(`Invalid ayah object in ${context}: expected object`);
    }
    assertPositiveInt(item["id"], "id", context);
    const surahId = assertPositiveInt(item["surah_id"], "surah_id", context);
    if (expectedSurahId !== undefined && surahId !== expectedSurahId) {
      throw new Error(
        `Unexpected surah_id ${surahId} in ${context}: expected ${expectedSurahId}`,
      );
    }
    assertPositiveInt(item["ayah"], "ayah", context);
    assertPositiveInt(item["page"], "page", context);
    assertNullableNumber(item["quarter_hizb"], "quarter_hizb", context);
    assertPositiveInt(item["juz"], "juz", context);
    assertPositiveInt(item["manzil"], "manzil", context);
    assertString(item["arabic"], "arabic", context);
    assertString(item["kitabah"], "kitabah", context);
    assertString(item["latin"], "latin", context);
    if (
      item["arabic_words"] !== null &&
      (!Array.isArray(item["arabic_words"]) ||
        !item["arabic_words"].every((word) => typeof word === "string"))
    ) {
      throw new Error(`Invalid arabic_words in ${context}: expected string array or null`);
    }
    assertString(item["translation"], "translation", context);
    assertNullableString(item["footnotes"], "footnotes", context);
    assertNullableString(item["updated_at"], "updated_at", context);
    validateSurahSummary(item["surah"], `${context}.surah`);

    return item as unknown as Ayah;
  });
}

export interface KemenagSourceOptions {
  baseUrl?: string;
  originHeader?: string;
  ayahQueryLimit?: number;
}

export class KemenagSource {
  private readonly baseUrl: string;
  private readonly originHeader: string;
  private readonly ayahQueryLimit: number;
  private readonly http: HttpClient;

  constructor(http: HttpClient, options: KemenagSourceOptions = {}) {
    this.http = http;
    this.baseUrl = (options.baseUrl ?? KEMENAG_CONFIG.apiBaseUrl).replace(/\/+$/, "");
    this.originHeader = options.originHeader ?? KEMENAG_CONFIG.originHeader;
    this.ayahQueryLimit = options.ayahQueryLimit ?? KEMENAG_CONFIG.ayahQueryLimit;
  }

  private get headers(): Record<string, string> {
    return {
      Accept: "application/json",
      Origin: this.originHeader,
    };
  }

  async fetchSurahList(): Promise<Surah[]> {
    const url = `${this.baseUrl}${KEMENAG_CONFIG.surahEndpoint}`;
    const payload = await this.http.getJson<unknown>(url, this.headers);
    return parseSurahListResponse(payload);
  }

  async fetchSurahDetail(surahId: number): Promise<Surah> {
    assertSurahId(surahId);
    const url = `${this.baseUrl}${KEMENAG_CONFIG.surahEndpoint}/${surahId}`;
    const payload = await this.http.getJson<unknown>(url, this.headers);
    const surah = parseSurahDetailResponse(payload);
    if (surah.id !== surahId) {
      throw new Error(`Surah detail ID mismatch: requested ${surahId}, got ${surah.id}`);
    }
    return surah;
  }

  async fetchAyahsBySurah(surahId: number): Promise<Ayah[]> {
    assertSurahId(surahId);
    const params = new URLSearchParams({
      start: "0",
      limit: String(this.ayahQueryLimit),
      surah: String(surahId),
    });
    const url = `${this.baseUrl}${KEMENAG_CONFIG.ayahEndpoint}?${params.toString()}`;
    const payload = await this.http.getJson<unknown>(url, this.headers);
    return parseAyahListResponse(payload, surahId);
  }
}

export function assertSurahId(surahId: number): void {
  if (!Number.isInteger(surahId) || surahId < 1 || surahId > 114) {
    throw new Error(`Invalid surah ID: ${surahId}. Expected integer between 1 and 114.`);
  }
}
