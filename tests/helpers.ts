import { EXPECTED_AYAH_COUNTS, TOTAL_SURAH } from "../src/config.js";
import type { Ayah, Surah, SurahSummary } from "../src/types.js";
import type { Logger } from "../src/utils/logger.js";

export function createSilentLogger(): Logger & { messages: string[] } {
  const messages: string[] = [];
  return {
    messages,
    info(msg: string) {
      messages.push(`INFO: ${msg}`);
    },
    warn(msg: string) {
      messages.push(`WARN: ${msg}`);
    },
    error(msg: string) {
      messages.push(`ERROR: ${msg}`);
    },
  };
}

export function makeSurahSummary(id: number): SurahSummary {
  const numAyah = EXPECTED_AYAH_COUNTS[id - 1] ?? 1;
  return {
    id,
    arabic: "الفاتحة",
    latin: `Surah ${id}`,
    transliteration: `Surah ${id}`,
    translation: `Terjemahan Surah ${id}`,
    num_ayah: numAyah,
    page: Math.min(id, 604),
    location: id <= 90 ? "Makkiyah" : "Madaniyah",
  };
}

export function makeSurah(id: number): Surah {
  return {
    ...makeSurahSummary(id),
    updated_at: null,
  };
}

export function makeFullSurahList(): Surah[] {
  return Array.from({ length: TOTAL_SURAH }, (_, i) => makeSurah(i + 1));
}

export function makeAyah(
  surahId: number,
  ayahNum: number,
  globalId: number,
  overrides: Partial<Ayah> = {},
): Ayah {
  return {
    id: globalId,
    surah_id: surahId,
    ayah: ayahNum,
    page: 1,
    quarter_hizb: 1,
    juz: 1,
    manzil: 1,
    arabic: "بِسْمِ اللّٰهِ الرَّحْمٰنِ الرَّحِيْمِ",
    kitabah: "بِسْمِ اللّٰهِ الرَّحْمٰنِ الرَّحِيْمِ",
    latin: "Bismillāhir-raḥmānir-raḥīm(i). ",
    arabic_words: ["بِسْمِ", "اللّٰهِ", "الرَّحْمٰنِ", "الرَّحِيْمِ"],
    translation: "Dengan nama Allah Yang Maha Pengasih lagi Maha Penyayang.",
    footnotes: null,
    updated_at: null,
    surah: makeSurahSummary(surahId),
    ...overrides,
  };
}

export function makeAyahsForSurah(surahId: number, startingGlobalId = 1): Ayah[] {
  const count = EXPECTED_AYAH_COUNTS[surahId - 1] as number;
  return Array.from({ length: count }, (_, idx) =>
    makeAyah(surahId, idx + 1, startingGlobalId + idx),
  );
}
