import path from "node:path";
import {
  AUDIO_CONFIG,
  EXPECTED_AYAH_COUNTS,
  resolvePaths,
  TOTAL_AYAH,
  TOTAL_SURAH,
  type AppPaths,
} from "../config.js";
import { fileExists, readJsonFile } from "../exporters/json.js";
import {
  parseAyahListResponse,
  parseSurahListResponse,
} from "../sources/kemenag.js";
import type {
  AudioManifest,
  Ayah,
  Surah,
  ValidationIssue,
  ValidationReport,
} from "../types.js";
import { buildAudioFilename, normalizeBaseUrl } from "./audio.js";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function validateUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

export async function validateDataset(
  baseDirOrPaths: string | AppPaths = process.cwd(),
): Promise<ValidationReport> {
  const paths =
    typeof baseDirOrPaths === "string"
      ? resolvePaths(baseDirOrPaths)
      : baseDirOrPaths;

  const errors: ValidationIssue[] = [];
  const warnings: ValidationIssue[] = [];
  const surahMap = new Map<number, Surah>();

  // 1. Validate surah-list.json
  if (!(await fileExists(paths.surahListFile))) {
    errors.push({
      scope: "surah-list",
      message: `Missing file: ${paths.surahListFile}`,
    });
  } else {
    try {
      const rawList = await readJsonFile<unknown>(paths.surahListFile);
      const surahs = parseSurahListResponse({ data: rawList });

      if (surahs.length !== TOTAL_SURAH) {
        errors.push({
          scope: "surah-list",
          message: `Expected ${TOTAL_SURAH} surahs, found ${surahs.length}.`,
        });
      }

      let declaredTotal = 0;
      for (const surah of surahs) {
        if (surah.id < 1 || surah.id > TOTAL_SURAH) {
          errors.push({
            scope: `surah-list/${surah.id}`,
            message: `Surah ID out of range: ${surah.id}.`,
          });
          continue;
        }
        if (surahMap.has(surah.id)) {
          errors.push({
            scope: `surah-list/${surah.id}`,
            message: `Duplicate surah ID: ${surah.id}.`,
          });
          continue;
        }
        surahMap.set(surah.id, surah);

        const expectedCount = EXPECTED_AYAH_COUNTS[surah.id - 1];
        if (surah.num_ayah !== expectedCount) {
          errors.push({
            scope: `surah-list/${surah.id}`,
            message: `Expected num_ayah=${expectedCount}, found ${surah.num_ayah}.`,
          });
        }
        if (surah.arabic.length === 0 || surah.translation.length === 0 || surah.latin.length === 0) {
          errors.push({
            scope: `surah-list/${surah.id}`,
            message: "Incomplete surah metadata (empty arabic, latin, or translation).",
          });
        }
        declaredTotal += surah.num_ayah;
      }

      for (let id = 1; id <= TOTAL_SURAH; id++) {
        if (!surahMap.has(id)) {
          errors.push({
            scope: `surah-list/${id}`,
            message: `Missing surah ${id} in surah-list.json.`,
          });
        }
      }

      if (declaredTotal !== TOTAL_AYAH) {
        errors.push({
          scope: "surah-list",
          message: `Sum of num_ayah is ${declaredTotal}, expected ${TOTAL_AYAH}.`,
        });
      }
    } catch (error) {
      errors.push({
        scope: "surah-list",
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }

  // 2. Validate individual surah JSON files (1..114)
  const seenGlobalAyahIds = new Set<number>();
  let totalAyahCount = 0;

  for (let surahId = 1; surahId <= TOTAL_SURAH; surahId++) {
    const filePath = path.join(paths.surahDir, `${surahId}.json`);
    const scope = `surah/${surahId}`;
    const expectedCount = EXPECTED_AYAH_COUNTS[surahId - 1] as number;

    if (!(await fileExists(filePath))) {
      errors.push({ scope, message: `Missing file: ${filePath}` });
      continue;
    }

    let ayahs: Ayah[];
    try {
      const rawAyahs = await readJsonFile<unknown>(filePath);
      ayahs = parseAyahListResponse({ data: rawAyahs }, surahId);
    } catch (error) {
      errors.push({
        scope,
        message: error instanceof Error ? error.message : String(error),
      });
      continue;
    }

    if (ayahs.length !== expectedCount) {
      errors.push({
        scope,
        message: `Expected ${expectedCount} ayahs, found ${ayahs.length}.`,
      });
    }

    const expectedSurahMeta = surahMap.get(surahId);
    const seenAyahNumbers = new Set<number>();

    for (const ayah of ayahs) {
      totalAyahCount += 1;

      if (seenGlobalAyahIds.has(ayah.id)) {
        errors.push({
          scope: `${scope}:${ayah.ayah}`,
          message: `Duplicate global ayah id ${ayah.id}.`,
        });
      } else {
        seenGlobalAyahIds.add(ayah.id);
      }

      if (ayah.ayah < 1 || ayah.ayah > expectedCount) {
        errors.push({
          scope: `${scope}:${ayah.ayah}`,
          message: `Ayah number ${ayah.ayah} out of expected range 1..${expectedCount}.`,
        });
      } else if (seenAyahNumbers.has(ayah.ayah)) {
        errors.push({
          scope: `${scope}:${ayah.ayah}`,
          message: `Duplicate ayah number ${ayah.ayah}.`,
        });
      } else {
        seenAyahNumbers.add(ayah.ayah);
      }

      if (ayah.arabic.length === 0) {
        errors.push({
          scope: `${scope}:${ayah.ayah}`,
          message: "Empty Arabic text.",
        });
      }
      if (ayah.kitabah.length === 0) {
        errors.push({
          scope: `${scope}:${ayah.ayah}`,
          message: "Empty kitabah text.",
        });
      }
      if (ayah.translation.length === 0) {
        errors.push({
          scope: `${scope}:${ayah.ayah}`,
          message: "Empty Indonesian translation.",
        });
      }
      if (ayah.juz < 1 || ayah.juz > 30) {
        errors.push({
          scope: `${scope}:${ayah.ayah}`,
          message: `Juz number out of range (1..30): ${ayah.juz}.`,
        });
      }
      if (ayah.page < 1 || ayah.page > 604) {
        errors.push({
          scope: `${scope}:${ayah.ayah}`,
          message: `Page number out of range (1..604): ${ayah.page}.`,
        });
      }

      if (
        expectedSurahMeta &&
        (ayah.surah.id !== expectedSurahMeta.id ||
          ayah.surah.num_ayah !== expectedSurahMeta.num_ayah)
      ) {
        errors.push({
          scope: `${scope}:${ayah.ayah}`,
          message: "Nested surah metadata does not match surah-list.json.",
        });
      }
    }

    for (let ayahNum = 1; ayahNum <= expectedCount; ayahNum++) {
      if (!seenAyahNumbers.has(ayahNum)) {
        errors.push({
          scope,
          message: `Missing ayah ${ayahNum} in surah ${surahId}.`,
        });
      }
    }
  }

  if (totalAyahCount !== TOTAL_AYAH) {
    errors.push({
      scope: "dataset",
      message: `Total ayahs across files is ${totalAyahCount}, expected ${TOTAL_AYAH}.`,
    });
  }

  // 3. Validate audio-urls.json (if present)
  let checkedAudioManifest = false;
  let audioUrlCount = 0;

  if (!(await fileExists(paths.audioManifestFile))) {
    warnings.push({
      scope: "audio",
      message: `Audio URL manifest not found (${paths.audioManifestFile}); skipping audio URL validation.`,
    });
  } else {
    checkedAudioManifest = true;
    try {
      const rawManifest = await readJsonFile<unknown>(paths.audioManifestFile);
      const manifestIssues = validateAudioManifest(rawManifest);
      errors.push(...manifestIssues.errors);
      audioUrlCount = manifestIssues.urlCount;
    } catch (error) {
      errors.push({
        scope: "audio",
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }

  return {
    valid: errors.length === 0,
    surahCount: surahMap.size,
    ayahCount: totalAyahCount,
    audioUrlCount,
    checkedAudioManifest,
    errors,
    warnings,
  };
}

export function validateAudioManifest(raw: unknown): {
  errors: ValidationIssue[];
  urlCount: number;
} {
  const errors: ValidationIssue[] = [];
  let urlCount = 0;

  if (!isRecord(raw)) {
    return {
      errors: [{ scope: "audio", message: "Audio manifest must be a JSON object." }],
      urlCount: 0,
    };
  }

  const manifest = raw as unknown as AudioManifest;
  if (typeof manifest.qari !== "string" || manifest.qari.trim().length === 0) {
    errors.push({ scope: "audio", message: "Missing or empty qari metadata." });
  }
  if (typeof manifest.base_url !== "string" || !validateUrl(manifest.base_url)) {
    errors.push({ scope: "audio", message: "Invalid or missing base_url." });
    return { errors, urlCount: 0 };
  }
  if (typeof manifest.source !== "string" || !validateUrl(manifest.source)) {
    errors.push({ scope: "audio", message: "Invalid or missing source URL." });
  }
  if (
    typeof manifest.original_source !== "string" ||
    !validateUrl(manifest.original_source)
  ) {
    errors.push({ scope: "audio", message: "Invalid or missing original_source URL." });
  }
  if (
    typeof manifest.license_note !== "string" ||
    manifest.license_note.trim().length === 0
  ) {
    errors.push({ scope: "audio", message: "Missing license_note metadata." });
  }
  if (!Array.isArray(manifest.surahs)) {
    errors.push({ scope: "audio", message: "Audio manifest missing surahs array." });
    return { errors, urlCount: 0 };
  }

  const baseUrl = normalizeBaseUrl(manifest.base_url);
  const seenSurahs = new Set<number>();
  const seenUrls = new Set<string>();

  if (manifest.surahs.length !== TOTAL_SURAH) {
    errors.push({
      scope: "audio",
      message: `Expected ${TOTAL_SURAH} surahs in audio manifest, found ${manifest.surahs.length}.`,
    });
  }

  for (const surah of manifest.surahs) {
    if (!isRecord(surah) || typeof surah.surah_id !== "number") {
      errors.push({ scope: "audio", message: "Invalid surah entry in audio manifest." });
      continue;
    }
    const surahId = surah.surah_id;
    const scope = `audio/${surahId}`;
    if (surahId < 1 || surahId > TOTAL_SURAH) {
      errors.push({ scope, message: `Surah ID out of range: ${surahId}.` });
      continue;
    }
    if (seenSurahs.has(surahId)) {
      errors.push({ scope, message: `Duplicate surah ID: ${surahId}.` });
      continue;
    }
    seenSurahs.add(surahId);

    const expectedCount = EXPECTED_AYAH_COUNTS[surahId - 1] as number;
    if (!Array.isArray(surah.ayahs) || surah.ayahs.length !== expectedCount) {
      errors.push({
        scope,
        message: `Expected ${expectedCount} audio entries, found ${Array.isArray(surah.ayahs) ? surah.ayahs.length : 0}.`,
      });
      continue;
    }

    const seenAyahs = new Set<number>();
    for (const entry of surah.ayahs) {
      urlCount += 1;
      if (!isRecord(entry) || typeof entry.ayah !== "number" || typeof entry.url !== "string") {
        errors.push({ scope, message: "Invalid audio entry object." });
        continue;
      }
      if (entry.surah_id !== surahId) {
        errors.push({
          scope: `${scope}:${entry.ayah}`,
          message: `Audio entry surah_id mismatch: ${String(entry.surah_id)}.`,
        });
      }
      if (seenAyahs.has(entry.ayah)) {
        errors.push({
          scope: `${scope}:${entry.ayah}`,
          message: `Duplicate audio ayah entry: ${entry.ayah}.`,
        });
      }
      seenAyahs.add(entry.ayah);

      const expectedFilename = buildAudioFilename(surahId, entry.ayah);
      const expectedUrl = `${baseUrl}${expectedFilename}`;
      if (!validateUrl(entry.url) || entry.url !== expectedUrl) {
        errors.push({
          scope: `${scope}:${entry.ayah}`,
          message: `Inconsistent audio URL: got "${entry.url}", expected "${expectedUrl}".`,
        });
      }
      if (seenUrls.has(entry.url)) {
        errors.push({
          scope: `${scope}:${entry.ayah}`,
          message: `Duplicate audio URL: ${entry.url}`,
        });
      }
      seenUrls.add(entry.url);
    }
  }

  if (manifest.total_surah !== TOTAL_SURAH) {
    errors.push({
      scope: "audio",
      message: `Manifest total_surah is ${String(manifest.total_surah)}, expected ${TOTAL_SURAH}.`,
    });
  }
  if (manifest.total_ayah !== TOTAL_AYAH) {
    errors.push({
      scope: "audio",
      message: `Manifest total_ayah is ${String(manifest.total_ayah)}, expected ${TOTAL_AYAH}.`,
    });
  }
  if (urlCount !== TOTAL_AYAH) {
    errors.push({
      scope: "audio",
      message: `Counted ${urlCount} audio URLs, expected ${TOTAL_AYAH}.`,
    });
  }
  if (
    manifest.format !== AUDIO_CONFIG.format &&
    typeof manifest.format !== "string"
  ) {
    errors.push({ scope: "audio", message: "Invalid audio format field." });
  }

  return { errors, urlCount };
}
