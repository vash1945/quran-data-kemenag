#!/usr/bin/env node
import path from "node:path";
import { pathToFileURL } from "node:url";
import { HTTP_CONFIG, resolvePaths } from "./config.js";
import { exportAyahs } from "./services/ayah.js";
import { downloadAudioFiles, exportAudioManifest } from "./services/audio.js";
import { exportSurahList, fetchSurahDetail } from "./services/surah.js";
import { validateDataset } from "./services/validator.js";
import { assertSurahId, KemenagSource } from "./sources/kemenag.js";
import { HttpClient } from "./utils/http.js";
import { createLogger, type Logger } from "./utils/logger.js";

export type CliCommand = "surah" | "ayah" | "audio" | "all" | "validate" | "help";

export interface ParsedCliArgs {
  command: CliCommand;
  surahId?: number;
  download: boolean;
  force: boolean;
  quiet: boolean;
  concurrency?: number;
  delayMs?: number;
  outDir: string;
}

const VALID_COMMANDS = new Set<string>([
  "surah",
  "ayah",
  "audio",
  "all",
  "validate",
  "help",
]);

export function formatHelp(): string {
  return [
    "quran-data-kemenag - Fetch, validate, and export Kemenag Al-Qur'an data to JSON",
    "",
    "Usage:",
    "  pnpm start -- <command> [options]",
    "",
    "Commands:",
    "  surah     Fetch all 114 surahs into data/surah/surah-list.json",
    "            (use --id <1-114> to print a single surah detail as JSON)",
    "  ayah      Fetch ayahs for all 114 surahs into data/surah/<id>.json",
    "            (use --id <1-114> to fetch only one surah)",
    "  audio     Generate audio URL manifest at data/audio/audio-urls.json",
    "            (use --id <1-114> for a single surah manifest)",
    "            (use --download to download .m4a files; check licensing first)",
    "  all       Run surah, ayah, audio (URL manifest only), and validate",
    "  validate  Validate exported JSON files (114 surahs, 6,236 ayahs, audio URLs)",
    "  help      Show this help message",
    "",
    "Options:",
    "  --id <1-114>       Target a specific surah number",
    "  --download         Download audio files (only valid with 'audio')",
    "  --force            Re-download existing audio files when using --download",
    "  --concurrency <n>  Max concurrent HTTP requests (default: 2 ayah, 1 audio)",
    "  --delay <ms>       Delay between requests in milliseconds",
    "  --out <dir>        Base output directory (default: current directory)",
    "  --quiet            Suppress informational progress logs",
    "  -h, --help         Show this help message",
    "",
    "Examples:",
    "  pnpm start -- surah",
    "  pnpm start -- surah --id 1",
    "  pnpm start -- ayah --id 114",
    "  pnpm start -- audio",
    "  pnpm start -- audio --id 1 --download",
    "  pnpm start -- all",
    "  pnpm start -- validate",
  ].join("\n");
}

function parseIntegerOption(flag: string, value: string | undefined, min: number): number {
  if (value === undefined || value.startsWith("-")) {
    throw new Error(`Missing value for option ${flag}.`);
  }
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < min) {
    throw new Error(`Invalid value "${value}" for ${flag}. Expected integer >= ${min}.`);
  }
  return parsed;
}

export function parseCliArgs(argv: readonly string[]): ParsedCliArgs {
  const result: ParsedCliArgs = {
    command: "help",
    download: false,
    force: false,
    quiet: false,
    outDir: process.cwd(),
  };

  let commandSet = false;

  for (let i = 0; i < argv.length; i++) {
    const token = argv[i] as string;

    if (token === "--") {
      continue;
    }

    if (token === "-h" || token === "--help") {
      result.command = "help";
      return result;
    }

    if (token === "--download") {
      result.download = true;
      continue;
    }

    if (token === "--force") {
      result.force = true;
      continue;
    }

    if (token === "--quiet") {
      result.quiet = true;
      continue;
    }

    if (token === "--id") {
      const value = argv[++i];
      const surahId = parseIntegerOption("--id", value, 1);
      assertSurahId(surahId);
      result.surahId = surahId;
      continue;
    }

    if (token === "--concurrency") {
      const value = argv[++i];
      result.concurrency = parseIntegerOption("--concurrency", value, 1);
      continue;
    }

    if (token === "--delay") {
      const value = argv[++i];
      result.delayMs = parseIntegerOption("--delay", value, 0);
      continue;
    }

    if (token === "--out") {
      const value = argv[++i];
      if (!value || value.startsWith("-")) {
        throw new Error("Missing value for option --out.");
      }
      result.outDir = path.resolve(value);
      continue;
    }

    if (token.startsWith("-")) {
      throw new Error(`Unknown option: ${token}`);
    }

    if (!commandSet) {
      if (!VALID_COMMANDS.has(token)) {
        throw new Error(`Unknown command: ${token}. Run with --help to see available commands.`);
      }
      result.command = token as CliCommand;
      commandSet = true;
      continue;
    }

    throw new Error(`Unexpected positional argument: ${token}`);
  }

  if (result.download && result.command !== "audio") {
    throw new Error("Option --download can only be used with the 'audio' command.");
  }

  if (result.force && !result.download) {
    throw new Error("Option --force can only be used together with --download.");
  }

  if (result.surahId !== undefined && (result.command === "all" || result.command === "validate")) {
    throw new Error(`Option --id cannot be used with the '${result.command}' command.`);
  }

  return result;
}

export interface CliDependencies {
  http?: HttpClient;
  logger?: Logger;
  stdout?: (text: string) => void;
}

export async function runCli(
  argv: readonly string[],
  deps: CliDependencies = {},
): Promise<number> {
  const stdout = deps.stdout ?? ((text: string) => console.log(text));

  let args: ParsedCliArgs;
  try {
    args = parseCliArgs(argv);
  } catch (error) {
    const logger = deps.logger ?? createLogger(false);
    logger.error(error instanceof Error ? error.message : String(error));
    logger.info("Run with --help for usage information.");
    return 1;
  }

  if (args.command === "help") {
    stdout(formatHelp());
    return 0;
  }

  const logger = deps.logger ?? createLogger(args.quiet);
  const paths = resolvePaths(args.outDir);
  const http = deps.http ?? new HttpClient();
  const source = new KemenagSource(http);

  try {
    switch (args.command) {
      case "surah": {
        if (args.surahId !== undefined) {
          const detail = await fetchSurahDetail(source, args.surahId);
          stdout(JSON.stringify(detail, null, 2));
        } else {
          await exportSurahList(source, paths.surahListFile, logger);
        }
        return 0;
      }

      case "ayah": {
        const surahIds = args.surahId !== undefined ? [args.surahId] : undefined;
        await exportAyahs(source, paths.surahDir, logger, {
          surahIds,
          concurrency: args.concurrency ?? HTTP_CONFIG.concurrency,
          delayMs: args.delayMs ?? HTTP_CONFIG.requestDelayMs,
        });
        return 0;
      }

      case "audio": {
        const surahIds = args.surahId !== undefined ? [args.surahId] : undefined;
        const manifestFile =
          args.surahId !== undefined
            ? path.join(paths.audioDir, `audio-${args.surahId}.json`)
            : paths.audioManifestFile;

        const manifest = await exportAudioManifest(manifestFile, logger, surahIds);

        if (args.download) {
          const result = await downloadAudioFiles(
            http,
            manifest,
            paths.audioFilesDir,
            logger,
            {
              concurrency: args.concurrency ?? 1,
              delayMs: args.delayMs ?? HTTP_CONFIG.audioDelayMs,
              skipExisting: !args.force,
              resume: true,
            },
          );
          if (result.failed.length > 0) {
            logger.error(`${result.failed.length} audio download(s) failed.`);
            return 1;
          }
        }
        return 0;
      }

      case "all": {
        await exportSurahList(source, paths.surahListFile, logger);
        await exportAyahs(source, paths.surahDir, logger, {
          concurrency: args.concurrency ?? HTTP_CONFIG.concurrency,
          delayMs: args.delayMs ?? HTTP_CONFIG.requestDelayMs,
        });
        await exportAudioManifest(paths.audioManifestFile, logger);
        const report = await validateDataset(paths);
        printValidationReport(report, logger);
        return report.valid ? 0 : 1;
      }

      case "validate": {
        const report = await validateDataset(paths);
        printValidationReport(report, logger);
        return report.valid ? 0 : 1;
      }
    }
  } catch (error) {
    logger.error(error instanceof Error ? error.message : String(error));
    return 1;
  }
}

function printValidationReport(
  report: Awaited<ReturnType<typeof validateDataset>>,
  logger: Logger,
): void {
  logger.info(
    `Validation summary: ${report.surahCount} surahs, ${report.ayahCount} ayahs` +
      (report.checkedAudioManifest ? `, ${report.audioUrlCount} audio URLs` : "") +
      `.`,
  );

  for (const warning of report.warnings) {
    logger.warn(`[${warning.scope}] ${warning.message}`);
  }

  if (report.errors.length > 0) {
    const preview = report.errors.slice(0, 20);
    for (const issue of preview) {
      logger.error(`[${issue.scope}] ${issue.message}`);
    }
    if (report.errors.length > preview.length) {
      logger.error(
        `...and ${report.errors.length - preview.length} more validation error(s).`,
      );
    }
    logger.error(`Validation FAILED with ${report.errors.length} error(s).`);
  } else {
    logger.info("Validation PASSED: dataset is complete and consistent.");
  }
}

function isExecutedDirectly(): boolean {
  const entry = process.argv[1];
  if (!entry) {
    return false;
  }
  return pathToFileURL(path.resolve(entry)).href === import.meta.url;
}

if (isExecutedDirectly()) {
  runCli(process.argv.slice(2)).then((code) => {
    process.exitCode = code;
  });
}
