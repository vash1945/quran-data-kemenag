import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  assertSurahId,
  KemenagSource,
  parseAyahListResponse,
  parseSurahDetailResponse,
  parseSurahListResponse,
} from "../src/sources/kemenag.js";
import { HttpClient } from "../src/utils/http.js";
import { makeAyah, makeSurah } from "./helpers.js";

describe("Kemenag API parsing", () => {
  it("parses valid surah list response preserving raw spacing and Unicode", () => {
    const raw = {
      data: [
        {
          id: 1,
          arabic: " الفاتحة",
          latin: "Al-Fātiḥah ",
          transliteration: "Al-Fatihah",
          translation: "Pembuka",
          num_ayah: 7,
          page: 1,
          location: "Makkiyah",
          updated_at: "2025-09-17T12:46:01.000Z",
        },
      ],
    };

    const parsed = parseSurahListResponse(raw);
    assert.equal(parsed.length, 1);
    assert.equal(parsed[0]?.arabic, " الفاتحة");
    assert.equal(parsed[0]?.latin, "Al-Fātiḥah ");
  });

  it("rejects surah list response without data array", () => {
    assert.throws(() => parseSurahListResponse({}), /missing 'data' array/);
  });

  it("parses valid surah detail response", () => {
    const detail = parseSurahDetailResponse({ data: makeSurah(1) });
    assert.equal(detail.id, 1);
    assert.equal(detail.num_ayah, 7);
  });

  it("parses ayah list response and rejects mismatched surah_id", () => {
    const ayah = makeAyah(1, 1, 1, {
      arabic: "بِسْمِ اللّٰهِ الرَّحْمٰنِ الرَّحِيْمِ",
    });
    const parsed = parseAyahListResponse({ data: [ayah] }, 1);
    assert.equal(parsed[0]?.arabic, "بِسْمِ اللّٰهِ الرَّحْمٰنِ الرَّحِيْمِ");

    assert.throws(
      () => parseAyahListResponse({ data: [ayah] }, 2),
      /Unexpected surah_id 1/,
    );
  });

  it("allows nullable arabic_words as returned by live Kemenag API", () => {
    const ayah = makeAyah(2, 1, 8, { arabic: "الۤمۤ", arabic_words: null });
    const parsed = parseAyahListResponse({ data: [ayah] }, 2);
    assert.equal(parsed[0]?.arabic_words, null);
  });

  it("validates surah ID boundaries", () => {
    assert.doesNotThrow(() => assertSurahId(1));
    assert.doesNotThrow(() => assertSurahId(114));
    assert.throws(() => assertSurahId(0), /Invalid surah ID/);
    assert.throws(() => assertSurahId(115), /Invalid surah ID/);
    assert.throws(() => assertSurahId(1.5), /Invalid surah ID/);
  });

  it("builds correct Kemenag API request URLs", async () => {
    const requestedUrls: string[] = [];
    const http = new HttpClient({
      maxRetries: 0,
      fetchImpl: async (url) => {
        const href = String(url);
        requestedUrls.push(href);
        if (href.endsWith("/quran-surah")) {
          return new Response(JSON.stringify({ data: [makeSurah(1)] }), { status: 200 });
        }
        if (href.endsWith("/quran-surah/1")) {
          return new Response(JSON.stringify({ data: makeSurah(1) }), { status: 200 });
        }
        return new Response(JSON.stringify({ data: [makeAyah(1, 1, 1)] }), { status: 200 });
      },
    });

    const source = new KemenagSource(http);
    await source.fetchSurahList();
    await source.fetchSurahDetail(1);
    await source.fetchAyahsBySurah(1);

    assert.deepEqual(requestedUrls, [
      "https://web-api.qurankemenag.net/quran-surah",
      "https://web-api.qurankemenag.net/quran-surah/1",
      "https://web-api.qurankemenag.net/quran-ayah?start=0&limit=1000&surah=1",
    ]);
  });
});
