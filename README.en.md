[Bahasa Indonesia](README.md) | 🇬🇧 English

# quran-data-kemenag

A TypeScript CLI tool for fetching, validating, and exporting Al-Qur'an data from the Ministry of Religious Affairs of the Republic of Indonesia (Kementerian Agama RI / Kemenag) into UTF-8 JSON.

This project is an independent rewrite from scratch of [`dyazincahya/quran-json-kemenag`](https://github.com/dyazincahya/quran-json-kemenag) without PHP, using built-in Node.js APIs and strict TypeScript while keeping JSON schema compatibility with the source dataset.

> This is an independent project. It is **not** an official product of, nor affiliated with or endorsed by, Kementerian Agama Republik Indonesia or Lajnah Pentashihan Mushaf Al-Qur'an (LPMQ).

## Contents

- [Purpose and Scope](#purpose-and-scope)
- [Available Features](#available-features)
- [Technology Stack and Requirements](#technology-stack-and-requirements)
- [Installation, Build, and Testing](#installation-build-and-testing)
- [CLI Usage](#cli-usage)
- [Architecture and Project Structure](#architecture-and-project-structure)
- [JSON Dataset Format](#json-dataset-format)
- [Data Sources and API Endpoints](#data-sources-and-api-endpoints)
- [Audio: URL Manifest and Downloading](#audio-url-manifest-and-downloading)
- [Dataset Validation](#dataset-validation)
- [License, Attribution, and Data Usage Limitations](#license-attribution-and-data-usage-limitations)
- [Project Limitations](#project-limitations)

## Purpose and Scope

This project focuses on fetching, validating, and exporting Al-Qur'an data as UTF-8 JSON files through a CLI:

- Fetch metadata for all 114 surahs and all 6,236 ayahs from Kemenag's public API.
- Export consistent UTF-8 JSON without modifying Arabic text, original spacing, or source metadata.
- Validate surah count, per-surah ayah counts, metadata completeness, duplicates, and audio URL pattern consistency.
- Generate an audio URL manifest with qari metadata, original source attribution, and licensing notes instead of bundling binary audio files.

The scope is limited to data generation and the CLI. It does not include a REST API server, database, web interface, tafsir data, or mushaf page images.

## Available Features

- **Surah list and detail fetcher (`surah`)** — Fetches all 114 surahs from Kemenag's API, validates IDs `1`–`114` and per-surah ayah counts against the canonical count (total: 6,236 ayahs), and writes `data/surah/surah-list.json`. With `--id`, prints a single surah's detail JSON to `stdout`.
- **Ayah fetcher (`ayah`)** — Fetches ayahs for one surah or all 114 surahs with concurrency limiting and request delays, validating completeness and uniqueness before writing `data/surah/<id>.json`.
- **Audio URL manifest (`audio`)** — Generates a JSON file containing audio URLs for all 6,236 ayahs (or one surah with `--id`), along with qari metadata, original source attribution, and a licensing note.
- **Opt-in audio downloader (`audio --download`)** — Downloads `.m4a` files on request with resume support (`Range` header via `.part` files), skips existing non-empty local files, checks HTTP status and final file size against `Content-Length`/`Content-Range` when those headers are provided, and retries transient failures.
- **Atomic JSON export** — Writes pretty-printed UTF-8 JSON without escaping Arabic/Unicode characters to a `.tmp` file first, then renames it into place so interrupted writes do not corrupt the destination file.
- **Dataset validator (`validate`)** — Checks `data/surah/surah-list.json`, `data/surah/1.json`–`114.json`, and `data/audio/audio-urls.json` (when present).
- **Zero-dependency HTTP client** — Built on native Node.js `fetch` with per-request timeout, retry with exponential backoff (for network errors, `408`, `429`, and `5xx`), numeric `Retry-After` handling, and concurrency limiting.

## Technology Stack and Requirements

- **Node.js:** `>= 22.0.0`
- **Package manager:** PNPM (`pnpm-lock.yaml` uses `lockfileVersion: '9.0'`)
- **Language:** TypeScript (`^5.7.0`, `strict: true`, `noUncheckedIndexedAccess: true`)
- **Compiler:** `tsc`
- **Module format:** ESM (`"type": "module"`)
- **Runtime dependencies:** none (`devDependencies`: `@types/node` `^22.10.0` and `typescript` `^5.7.0`)
- **Testing:** Node.js built-in test runner (`node:test`)

## Installation, Build, and Testing

### Install Dependencies

```bash
pnpm install --frozen-lockfile
```

### Build

Compile source files in `src/` to `dist/` using `tsconfig.json`:

```bash
pnpm build
```

Compile both source and test files to `dist-test/` using `tsconfig.test.json`:

```bash
pnpm build:test
```

Remove compiled output directories (`dist/` and `dist-test/`):

```bash
pnpm clean
```

### Automated Tests

Run `build:test` followed by all suites under `tests/` using `node --test`:

```bash
pnpm test
```

All tests use mocked HTTP responses and do not require access to external servers. Test suites:

- `tests/http.test.ts` — retries/backoff, `Retry-After`, timeout handling, invalid JSON, concurrency limiter, resumable downloads (`206`, `416`, skipping existing files, `Content-Length` check).
- `tests/kemenag.test.ts` — surah list/detail and ayah list parsing, `arabic_words: null`, surah ID bounds, endpoint URL building.
- `tests/surah.test.ts` — 114-surah validation, duplicate and count mismatch detection, `surah-list.json` export, single surah detail.
- `tests/ayah.test.ts` — ayah count and integrity checks, Arabic text preservation, per-surah ayah export.
- `tests/audio.test.ts` — filename/URL formatting, 114-surah / 6,236-URL manifest, skipping existing files, and download failure reporting.
- `tests/exporter.test.ts` — UTF-8 output without Unicode escaping, atomic writes, malformed JSON handling.
- `tests/validator.test.ts` — valid 114/6,236 dataset fixture, duplicate detection, corrupted JSON, inconsistent audio URLs, warning when the audio manifest is absent.
- `tests/cli.test.ts` — argument parsing, invalid flag combinations, `help`, `surah --id 1`, and `audio --id 1`.

Shared test fixture helpers live in `tests/helpers.ts`.

## CLI Usage

Build the project first (`pnpm build`), then run commands via `pnpm start -- <command> [options]` or directly with `node dist/cli.js <command> [options]`.

| Command | Description |
| --- | --- |
| `surah` | Fetch all 114 surahs and write `data/surah/surah-list.json`. With `--id <1-114>`, prints a single surah's detail as JSON to `stdout`. |
| `ayah` | Fetch ayahs for all 114 surahs into `data/surah/<id>.json`. With `--id <1-114>`, fetches only the specified surah. |
| `audio` | Generate the audio URL manifest at `data/audio/audio-urls.json` (or `data/audio/audio-<id>.json` with `--id`). Add `--download` to download `.m4a` files. |
| `all` | Run `surah`, `ayah`, `audio` (URL manifest only, without downloading audio binaries), and `validate`. |
| `validate` | Validate JSON files under `data/`. |
| `help` | Show CLI usage information (`-h`, `--help`). |

### Options

| Option | Description |
| --- | --- |
| `--id <1-114>` | Target a single surah number (valid for `surah`, `ayah`, and `audio`). |
| `--download` | Download binary audio files (valid only with `audio`). |
| `--force` | Re-download audio files even if they already exist locally (requires `--download`). |
| `--concurrency <n>` | Maximum concurrent requests (default: `2` for `ayah`, `1` for `audio --download`). |
| `--delay <ms>` | Delay between requests in milliseconds (default: `200` for `ayah`, `300` for `audio --download`). |
| `--out <dir>` | Base output directory (default: current working directory). |
| `--quiet` | Suppress `[INFO]` progress logs. |
| `-h`, `--help` | Show CLI help. |

### Command Examples

```bash
# Show help
pnpm start -- help

# Fetch the list of 114 surahs into data/surah/surah-list.json
pnpm start -- surah

# Print Surah Al-Fatihah metadata to stdout
pnpm start -- surah --id 1

# Fetch ayahs for Surah Al-Fatihah into data/surah/1.json
pnpm start -- ayah --id 1

# Generate the audio URL manifest for all 6,236 ayahs
pnpm start -- audio

# Generate an audio URL manifest for a single surah (data/audio/audio-1.json)
pnpm start -- audio --id 1

# Download audio files for Surah Al-Fatihah (verify licensing first)
pnpm start -- audio --id 1 --download

# Run the full pipeline (without downloading audio binaries) and validate
pnpm start -- all

# Run the full pipeline with custom throttling and output directory
pnpm start -- all --concurrency 2 --delay 200 --out ./output

# Validate an existing dataset
pnpm start -- validate
```

## Architecture and Project Structure

Modules are split by responsibility without unnecessary abstraction:

- `src/cli.ts` — argument parsing, option validation, help text, and command dispatch.
- `src/config.ts` — API and media URLs, audio/HTTP defaults, output path resolution, and canonical per-surah ayah counts (114 entries summing to 6,236).
- `src/types.ts` — TypeScript interfaces for `Surah`, `SurahSummary`, `Ayah`, `AudioManifest`, `AudioDownloadResult`, and `ValidationReport`.
- `src/sources/kemenag.ts` — Kemenag endpoint client and runtime response validation.
- `src/services/` — domain logic: `surah.ts`, `ayah.ts`, `audio.ts`, and `validator.ts`.
- `src/exporters/json.ts` — atomic UTF-8 JSON reader and writer.
- `src/utils/` — native HTTP client with retry/timeout/resume (`http.ts`) and console logger (`logger.ts`).

### Directory Structure

```text
quran-data-kemenag/
├── data/
│   ├── surah/                   # 115 JSON files: surah-list.json and 1.json–114.json
│   └── audio/
│       └── audio-urls.json      # Audio URL manifest (6,236 entries)
├── src/                         # 11 TypeScript files
│   ├── cli.ts
│   ├── config.ts
│   ├── types.ts
│   ├── exporters/
│   │   └── json.ts
│   ├── services/
│   │   ├── audio.ts
│   │   ├── ayah.ts
│   │   ├── surah.ts
│   │   └── validator.ts
│   ├── sources/
│   │   └── kemenag.ts
│   └── utils/
│       ├── http.ts
│       └── logger.ts
├── tests/                       # 9 TypeScript files (8 test suites + helpers.ts)
│   ├── audio.test.ts
│   ├── ayah.test.ts
│   ├── cli.test.ts
│   ├── exporter.test.ts
│   ├── helpers.ts
│   ├── http.test.ts
│   ├── kemenag.test.ts
│   ├── surah.test.ts
│   └── validator.test.ts
├── LICENSE
├── README.en.md
├── README.md
├── THIRD_PARTY_NOTICES.md
├── package.json
├── pnpm-lock.yaml
├── tsconfig.json
└── tsconfig.test.json
```

`dist/` and `dist-test/` are created when running build and test commands. When `audio --download` is used, audio binaries are written to `data/audio/Abu_Bakr_Ash-Shaatree_aac64/{sss}/{sss}{aaa}.m4a` (excluded in `.gitignore`).

## JSON Dataset Format

All JSON files use UTF-8 encoding, 2-space indentation, and leave Arabic/Unicode characters unescaped.

### `data/surah/surah-list.json` (single entry)

```json
{
  "id": 1,
  "arabic": " الفاتحة",
  "latin": "Al-Fātiḥah ",
  "transliteration": "Al-Fatihah",
  "translation": "Pembuka",
  "num_ayah": 7,
  "page": 1,
  "location": "Makkiyah",
  "updated_at": "2025-09-17T12:46:01.000Z"
}
```

### `data/surah/1.json` (single entry)

```json
{
  "id": 1,
  "surah_id": 1,
  "ayah": 1,
  "page": 1,
  "quarter_hizb": 1,
  "juz": 1,
  "manzil": 1,
  "arabic": "بِسْمِ اللّٰهِ الرَّحْمٰنِ الرَّحِيْمِ",
  "kitabah": "بِسْمِ اللّٰهِ الرَّحْمٰنِ الرَّحِيْمِ",
  "latin": "Bismillāhir-raḥmānir-raḥīm(i). ",
  "arabic_words": [
    "بِسْمِ",
    "اللّٰهِ",
    "الرَّحْمٰنِ",
    "الرَّحِيْمِ"
  ],
  "translation": "Dengan nama Allah Yang Maha Pengasih lagi Maha Penyayang.",
  "footnotes": null,
  "updated_at": "2025-09-17T11:40:19.000Z",
  "surah": {
    "id": 1,
    "arabic": " الفاتحة",
    "latin": "Al-Fātiḥah ",
    "transliteration": "Al-Fatihah",
    "translation": "Pembuka",
    "num_ayah": 7,
    "page": 1,
    "location": "Makkiyah"
  }
}
```

Type and schema notes matching the actual implementation:

- On `Surah`, `updated_at` is optional and may be `null`.
- On `Ayah`, `quarter_hizb`, `footnotes`, `updated_at`, and `arabic_words` may be `null`. Opening *muqatta'at* ayahs (for example Surah 2:1 and 3:1) return `arabic_words: null` from the Kemenag API.
- Leading and trailing spaces present in source fields (such as `" الفاتحة"` and `"Al-Fātiḥah "`) are preserved verbatim.

### `data/audio/audio-urls.json` (excerpt)

```json
{
  "qari": "Abu Bakr Ash-Shaatree",
  "format": "m4a",
  "bitrate": "64kbps",
  "base_url": "https://media.qurankemenag.net/audio/Abu_Bakr_Ash-Shaatree_aac64/",
  "source": "https://quran.kemenag.go.id/",
  "original_source": "https://versebyversequran.com",
  "license_note": "Redistribution rights are not explicitly confirmed. Do not redistribute audio binaries without verifying permission from the rights holders; prefer linking to original source URLs.",
  "total_surah": 114,
  "total_ayah": 6236,
  "surahs": [
    {
      "surah_id": 1,
      "num_ayah": 7,
      "ayahs": [
        {
          "surah_id": 1,
          "ayah": 1,
          "filename": "001001.m4a",
          "url": "https://media.qurankemenag.net/audio/Abu_Bakr_Ash-Shaatree_aac64/001001.m4a"
        }
      ]
    }
  ]
}
```

## Data Sources and API Endpoints

The following endpoints were audited from the original project and are used by `src/sources/kemenag.ts` and `src/config.ts`:

- **Website:** `https://quran.kemenag.go.id/`
- **Surah list:** `GET https://web-api.qurankemenag.net/quran-surah`
- **Surah detail:** `GET https://web-api.qurankemenag.net/quran-surah/{id}`
- **Ayahs by surah:** `GET https://web-api.qurankemenag.net/quran-ayah?start=0&limit=1000&surah={id}`
- **Audio URL pattern:** `https://media.qurankemenag.net/audio/Abu_Bakr_Ash-Shaatree_aac64/{sss}{aaa}.m4a` (`sss` and `aaa` are zero-padded 3-digit surah and ayah numbers)

API requests send `Accept: application/json` and `Origin: https://quran.kemenag.go.id` with no API credentials.

## Audio: URL Manifest and Downloading

Current audio configuration:

- **Qari:** Abu Bakr Ash-Shaatree
- **Media directory:** `Abu_Bakr_Ash-Shaatree_aac64`
- **Format / Bitrate:** `.m4a` / `64kbps`
- **Media host:** `https://media.qurankemenag.net/`
- **Original attribution:** `https://versebyversequran.com` (as documented in the source repository)

The manifest generates 6,236 URL entries following the pattern above. Only sample URLs (`001001.m4a` and `114006.m4a`) were checked directly via HTTP `HEAD`, not all 6,236 remote files.

Downloader behavior when running `audio --download`:

- Skips existing local files with size greater than 0 bytes by default. Use `--force` to re-download.
- Supports resuming via `.part` files and HTTP `Range` requests. If the server returns `416 Range Not Satisfiable` or a mismatched `Content-Range` start offset, the `.part` file is removed and retried from byte 0 (at most one restart).
- Ensures the downloaded file is non-empty and, when `Content-Length` or `Content-Range` total is provided by the server, verifies the final byte count matches before renaming `.part` to `.m4a`. It does **not** inspect audio codec structure or binary integrity (such as magic bytes or external checksums).
- Defaults to `concurrency: 1` and `delay: 300` ms.
- Logs every failed download and exits with code `1` if any download fails.

## Dataset Validation

Run validation against the dataset under `data/` (or pass `--out <dir>` for another directory):

```bash
pnpm start -- validate
```

Checks performed by [`src/services/validator.ts`](src/services/validator.ts):

- `data/surah/surah-list.json` exists, is valid JSON, contains 114 surahs with IDs `1`–`114`, has no duplicates, has non-empty `arabic`/`latin`/`translation`, and sums `num_ayah` to `6236`.
- `data/surah/1.json` through `114.json` exist, are valid JSON, match canonical per-surah ayah counts, have contiguous ayah numbers `1..num_ayah` with no duplicates, have no duplicate global ayah IDs, contain non-empty `arabic`/`kitabah`/`translation`, keep `juz` within `1`–`30` and `page` within `1`–`604`, and match nested `surah` metadata against `surah-list.json`.
- If `data/audio/audio-urls.json` exists: checks required fields (`qari`, `base_url`, `source`, `original_source`, `license_note`), 114 surahs and 6,236 URLs, URL pattern consistency against `base_url`, and duplicate URLs. If missing, logs a warning without failing text validation.

## License, Attribution, and Data Usage Limitations

- **Source code** in this repository is licensed under the [MIT License](LICENSE).
- **Third-party data is not covered by the MIT License.** Rights to Al-Qur'an text, translations, transliterations, footnotes, metadata, and audio recordings remain with their respective rights holders.
- **Text, translations, footnotes, and metadata:** sourced from `quran.kemenag.go.id`, maintained by Lajnah Pentashihan Mushaf Al-Qur'an (LPMQ), Ministry of Religious Affairs of the Republic of Indonesia. Verify applicable copyright and tashih terms before commercial or large-scale republication, and do not alter the Quranic text.
- **Audio recordings:** hosted at `media.qurankemenag.net` and attributed to `versebyversequran.com` as recorded in the source project. Blanket redistribution rights for binary audio files are not explicitly confirmed, so this tool defaults to exporting original source URLs only.

See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for additional details.

## Project Limitations

- Supports only one qari (`Abu_Bakr_Ash-Shaatree_aac64`), matching the audited source repository.
- Does not cover tafsir endpoints, mushaf page images, or authenticated endpoints.
- Live data fetching depends on the availability and schema stability of `web-api.qurankemenag.net` and `media.qurankemenag.net`.
- Not all 6,236 audio URLs have been probed individually against the media server.
- The audio downloader does not validate internal `.m4a` codec structure; it checks HTTP status, non-empty size, and header byte-length match when provided.
- Does not provide a REST API server, database, or web interface.
