import { EXPECTED_AYAH_COUNTS, TOTAL_AYAH, TOTAL_SURAH } from "../config.js";
import { writeJsonFile } from "../exporters/json.js";
import { assertSurahId, KemenagSource } from "../sources/kemenag.js";
import type { Surah } from "../types.js";
import type { Logger } from "../utils/logger.js";

export function validateSurahList(surahs: readonly Surah[]): void {
  if (surahs.length !== TOTAL_SURAH) {
    throw new Error(
      `Expected ${TOTAL_SURAH} surahs, received ${surahs.length}.`,
    );
  }

  const seen = new Set<number>();
  let totalAyah = 0;

  for (const surah of surahs) {
    assertSurahId(surah.id);
    if (seen.has(surah.id)) {
      throw new Error(`Duplicate surah ID detected: ${surah.id}.`);
    }
    seen.add(surah.id);

    const expectedCount = EXPECTED_AYAH_COUNTS[surah.id - 1];
    if (surah.num_ayah !== expectedCount) {
      throw new Error(
        `Surah ${surah.id} ayah count mismatch: expected ${expectedCount}, got ${surah.num_ayah}.`,
      );
    }

    totalAyah += surah.num_ayah;
  }

  if (totalAyah !== TOTAL_AYAH) {
    throw new Error(
      `Total ayah count mismatch: expected ${TOTAL_AYAH}, got ${totalAyah}.`,
    );
  }
}

export async function fetchSurahList(source: KemenagSource): Promise<Surah[]> {
  const surahs = await source.fetchSurahList();
  validateSurahList(surahs);
  return surahs;
}

export async function fetchSurahDetail(
  source: KemenagSource,
  surahId: number,
): Promise<Surah> {
  assertSurahId(surahId);
  const surah = await source.fetchSurahDetail(surahId);
  const expectedCount = EXPECTED_AYAH_COUNTS[surahId - 1];
  if (surah.num_ayah !== expectedCount) {
    throw new Error(
      `Surah ${surahId} ayah count mismatch: expected ${expectedCount}, got ${surah.num_ayah}.`,
    );
  }
  return surah;
}

export async function exportSurahList(
  source: KemenagSource,
  outputFile: string,
  logger: Logger,
): Promise<Surah[]> {
  logger.info("Fetching list of 114 surahs from Kemenag API...");
  const surahs = await fetchSurahList(source);
  await writeJsonFile(outputFile, surahs);
  logger.info(`Saved ${surahs.length} surahs (${TOTAL_AYAH} ayahs total) to ${outputFile}`);
  return surahs;
}
