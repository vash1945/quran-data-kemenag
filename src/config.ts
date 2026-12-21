import path from "node:path";

export const TOTAL_SURAH = 114;
export const TOTAL_AYAH = 6236;

/**
 * Canonical ayah count per surah (1..114, Mushaf Standar / Hafs).
 * Sum must equal 6,236.
 */
export const EXPECTED_AYAH_COUNTS: readonly number[] = [
  7, 286, 200, 176, 120, 165, 206, 75, 129, 109,
  123, 111, 43, 52, 99, 128, 111, 110, 98, 135,
  112, 78, 118, 64, 77, 227, 93, 88, 69, 60,
  34, 30, 73, 54, 45, 83, 182, 88, 75, 85,
  54, 53, 89, 59, 37, 35, 38, 29, 18, 45,
  60, 49, 62, 55, 78, 96, 29, 22, 24, 13,
  14, 11, 11, 18, 12, 12, 30, 52, 52, 44,
  28, 28, 20, 56, 40, 31, 50, 40, 46, 42,
  29, 19, 36, 25, 22, 17, 19, 26, 30, 20,
  15, 21, 11, 8, 8, 19, 5, 8, 8, 11,
  11, 8, 3, 9, 5, 4, 7, 3, 6, 3,
  5, 4, 5, 6,
];

export const KEMENAG_CONFIG = {
  websiteUrl: "https://quran.kemenag.go.id/",
  apiBaseUrl: "https://web-api.qurankemenag.net",
  mediaBaseUrl: "https://media.qurankemenag.net",
  surahEndpoint: "/quran-surah",
  ayahEndpoint: "/quran-ayah",
  ayahQueryLimit: 1000,
  originHeader: "https://quran.kemenag.go.id",
} as const;

export const AUDIO_CONFIG = {
  qari: "Abu Bakr Ash-Shaatree",
  directoryName: "Abu_Bakr_Ash-Shaatree_aac64",
  format: "m4a",
  bitrate: "64kbps",
  baseUrl: "https://media.qurankemenag.net/audio/Abu_Bakr_Ash-Shaatree_aac64/",
  source: "https://quran.kemenag.go.id/",
  originalSource: "https://versebyversequran.com",
  licenseNote:
    "Redistribution rights are not explicitly confirmed. Do not redistribute audio binaries without verifying permission from the rights holders; prefer linking to original source URLs.",
} as const;

export const HTTP_CONFIG = {
  timeoutMs: 15_000,
  maxRetries: 3,
  baseDelayMs: 500,
  concurrency: 2,
  requestDelayMs: 200,
  audioDelayMs: 300,
} as const;

export interface AppPaths {
  dataDir: string;
  surahDir: string;
  surahListFile: string;
  audioDir: string;
  audioManifestFile: string;
  audioFilesDir: string;
}

export function resolvePaths(baseDir: string = process.cwd()): AppPaths {
  const dataDir = path.join(baseDir, "data");
  const surahDir = path.join(dataDir, "surah");
  const audioDir = path.join(dataDir, "audio");

  return {
    dataDir,
    surahDir,
    surahListFile: path.join(surahDir, "surah-list.json"),
    audioDir,
    audioManifestFile: path.join(audioDir, "audio-urls.json"),
    audioFilesDir: path.join(audioDir, AUDIO_CONFIG.directoryName),
  };
}
