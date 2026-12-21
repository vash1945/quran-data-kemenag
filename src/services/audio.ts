import path from "node:path";
import {
  AUDIO_CONFIG,
  EXPECTED_AYAH_COUNTS,
  HTTP_CONFIG,
  TOTAL_SURAH,
} from "../config.js";
import { writeJsonFile } from "../exporters/json.js";
import { assertSurahId } from "../sources/kemenag.js";
import type {
  AudioDownloadResult,
  AudioEntry,
  AudioManifest,
  SurahAudioManifest,
} from "../types.js";
import { defaultSleep, HttpClient, runWithConcurrency } from "../utils/http.js";
import type { Logger } from "../utils/logger.js";

export function pad3(value: number): string {
  return String(value).padStart(3, "0");
}

export function normalizeBaseUrl(baseUrl: string): string {
  return baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`;
}

export function buildAudioFilename(surahId: number, ayahNumber: number): string {
  assertSurahId(surahId);
  if (!Number.isInteger(ayahNumber) || ayahNumber < 1) {
    throw new Error(`Invalid ayah number: ${ayahNumber}`);
  }
  return `${pad3(surahId)}${pad3(ayahNumber)}.${AUDIO_CONFIG.format}`;
}

export function buildAudioUrl(
  surahId: number,
  ayahNumber: number,
  baseUrl: string = AUDIO_CONFIG.baseUrl,
): string {
  const filename = buildAudioFilename(surahId, ayahNumber);
  return `${normalizeBaseUrl(baseUrl)}${filename}`;
}

export function buildAudioManifest(
  surahIds?: readonly number[],
  baseUrl: string = AUDIO_CONFIG.baseUrl,
): AudioManifest {
  const normalizedBaseUrl = normalizeBaseUrl(baseUrl);
  const targets =
    surahIds && surahIds.length > 0
      ? surahIds
      : Array.from({ length: TOTAL_SURAH }, (_, i) => i + 1);

  const surahs: SurahAudioManifest[] = [];
  let totalAyah = 0;

  for (const surahId of targets) {
    assertSurahId(surahId);
    const numAyah = EXPECTED_AYAH_COUNTS[surahId - 1] as number;
    const ayahs: AudioEntry[] = [];

    for (let ayah = 1; ayah <= numAyah; ayah++) {
      const filename = buildAudioFilename(surahId, ayah);
      ayahs.push({
        surah_id: surahId,
        ayah,
        filename,
        url: `${normalizedBaseUrl}${filename}`,
      });
    }

    surahs.push({
      surah_id: surahId,
      num_ayah: numAyah,
      ayahs,
    });
    totalAyah += numAyah;
  }

  return {
    qari: AUDIO_CONFIG.qari,
    format: AUDIO_CONFIG.format,
    bitrate: AUDIO_CONFIG.bitrate,
    base_url: normalizedBaseUrl,
    source: AUDIO_CONFIG.source,
    original_source: AUDIO_CONFIG.originalSource,
    license_note: AUDIO_CONFIG.licenseNote,
    total_surah: surahs.length,
    total_ayah: totalAyah,
    surahs,
  };
}

export async function exportAudioManifest(
  outputFile: string,
  logger: Logger,
  surahIds?: readonly number[],
): Promise<AudioManifest> {
  const manifest = buildAudioManifest(surahIds);
  await writeJsonFile(outputFile, manifest);
  logger.info(
    `Saved audio URL manifest (${manifest.total_surah} surah(s), ${manifest.total_ayah} ayah URLs) to ${outputFile}`,
  );
  logger.info(`Qari: ${manifest.qari} | Original source: ${manifest.original_source}`);
  logger.warn(manifest.license_note);
  return manifest;
}

export interface DownloadAudioOptions {
  concurrency?: number;
  delayMs?: number;
  skipExisting?: boolean;
  resume?: boolean;
  sleepImpl?: (ms: number) => Promise<void>;
}

export async function downloadAudioFiles(
  http: HttpClient,
  manifest: AudioManifest,
  audioFilesDir: string,
  logger: Logger,
  options: DownloadAudioOptions = {},
): Promise<AudioDownloadResult> {
  const concurrency = options.concurrency ?? 1;
  const delayMs = options.delayMs ?? HTTP_CONFIG.audioDelayMs;
  const skipExisting = options.skipExisting ?? true;
  const resume = options.resume ?? true;
  const sleep = options.sleepImpl ?? defaultSleep;

  const entries: AudioEntry[] = manifest.surahs.flatMap((s) => s.ayahs);

  logger.warn(AUDIO_CONFIG.licenseNote);
  logger.info(
    `Starting audio download for ${entries.length} file(s) to ${audioFilesDir} (concurrency: ${concurrency}, delay: ${delayMs}ms)...`,
  );

  let downloaded = 0;
  let skipped = 0;
  const failed: AudioDownloadResult["failed"] = [];

  await runWithConcurrency(entries, concurrency, async (entry, index) => {
    const destination = path.join(audioFilesDir, pad3(entry.surah_id), entry.filename);
    try {
      const outcome = await http.downloadFile(entry.url, destination, {
        skipExisting,
        resume,
      });

      if (outcome.status === "skipped") {
        skipped += 1;
      } else {
        downloaded += 1;
        if (delayMs > 0 && index < entries.length - 1) {
          await sleep(delayMs);
        }
      }

      const processed = downloaded + skipped + failed.length;
      if (processed === entries.length || processed % 50 === 0 || outcome.status === "downloaded") {
        if (entries.length <= 20 || processed % 50 === 0 || processed === entries.length) {
          logger.info(
            `[${processed}/${entries.length}] ${outcome.status} ${entry.filename} (${outcome.bytes} bytes)`,
          );
        }
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      failed.push({ entry, error: message });
      logger.error(`Failed to download ${entry.filename} (${entry.url}): ${message}`);
    }
  });

  logger.info(
    `Audio download complete: ${downloaded} downloaded, ${skipped} skipped, ${failed.length} failed.`,
  );

  return {
    total: entries.length,
    downloaded,
    skipped,
    failed,
  };
}
