import path from "node:path";
import { EXPECTED_AYAH_COUNTS, HTTP_CONFIG, TOTAL_SURAH } from "../config.js";
import { writeJsonFile } from "../exporters/json.js";
import { assertSurahId, KemenagSource } from "../sources/kemenag.js";
import type { Ayah } from "../types.js";
import { defaultSleep, runWithConcurrency } from "../utils/http.js";
import type { Logger } from "../utils/logger.js";

export function validateSurahAyahs(surahId: number, ayahs: readonly Ayah[]): void {
  assertSurahId(surahId);
  const expectedCount = EXPECTED_AYAH_COUNTS[surahId - 1] as number;

  if (ayahs.length !== expectedCount) {
    throw new Error(
      `Surah ${surahId} expected ${expectedCount} ayahs, received ${ayahs.length}.`,
    );
  }

  const seenAyahs = new Set<number>();
  for (const ayah of ayahs) {
    if (ayah.surah_id !== surahId) {
      throw new Error(
        `Surah ${surahId} contains ayah with mismatched surah_id ${ayah.surah_id}.`,
      );
    }
    if (!Number.isInteger(ayah.ayah) || ayah.ayah < 1 || ayah.ayah > expectedCount) {
      throw new Error(
        `Surah ${surahId} contains out-of-range ayah number ${ayah.ayah}.`,
      );
    }
    if (seenAyahs.has(ayah.ayah)) {
      throw new Error(`Surah ${surahId} contains duplicate ayah number ${ayah.ayah}.`);
    }
    seenAyahs.add(ayah.ayah);

    if (ayah.arabic.length === 0) {
      throw new Error(`Surah ${surahId} ayah ${ayah.ayah} has empty Arabic text.`);
    }
    if (ayah.surah.id !== surahId || ayah.surah.num_ayah !== expectedCount) {
      throw new Error(
        `Surah ${surahId} ayah ${ayah.ayah} has inconsistent nested surah metadata.`,
      );
    }
  }
}

export interface ExportAyahOptions {
  surahIds?: readonly number[];
  concurrency?: number;
  delayMs?: number;
  sleepImpl?: (ms: number) => Promise<void>;
}

export async function fetchAyahsForSurah(
  source: KemenagSource,
  surahId: number,
): Promise<Ayah[]> {
  assertSurahId(surahId);
  const ayahs = await source.fetchAyahsBySurah(surahId);
  validateSurahAyahs(surahId, ayahs);
  return ayahs;
}

export async function exportAyahs(
  source: KemenagSource,
  surahDir: string,
  logger: Logger,
  options: ExportAyahOptions = {},
): Promise<{ surahCount: number; ayahCount: number }> {
  const surahIds =
    options.surahIds && options.surahIds.length > 0
      ? options.surahIds
      : Array.from({ length: TOTAL_SURAH }, (_, i) => i + 1);

  for (const id of surahIds) {
    assertSurahId(id);
  }

  const concurrency = options.concurrency ?? HTTP_CONFIG.concurrency;
  const delayMs = options.delayMs ?? HTTP_CONFIG.requestDelayMs;
  const sleep = options.sleepImpl ?? defaultSleep;

  logger.info(
    `Fetching ayahs for ${surahIds.length} surah(s) (concurrency: ${concurrency}, delay: ${delayMs}ms)...`,
  );

  let completed = 0;
  let totalAyahs = 0;

  await runWithConcurrency(surahIds, concurrency, async (surahId, index) => {
    if (delayMs > 0 && index > 0) {
      await sleep(delayMs);
    }
    const ayahs = await fetchAyahsForSurah(source, surahId);
    const outputFile = path.join(surahDir, `${surahId}.json`);
    await writeJsonFile(outputFile, ayahs);

    completed += 1;
    totalAyahs += ayahs.length;
    logger.info(
      `[${completed}/${surahIds.length}] Saved surah ${surahId} (${ayahs.length} ayahs) -> ${outputFile}`,
    );
  });

  logger.info(
    `Finished exporting ${completed} surah file(s) with ${totalAyahs} total ayahs.`,
  );
  return { surahCount: completed, ayahCount: totalAyahs };
}
