🇮🇩 Bahasa Indonesia | [English](README.en.md)

# quran-data-kemenag

Alat CLI berbasis TypeScript untuk mengambil, memvalidasi, dan mengekspor data Al-Qur'an dari Kementerian Agama Republik Indonesia (Kemenag) ke dalam format JSON UTF-8.

Proyek ini adalah implementasi ulang dari awal (*rewrite from scratch*) atas [`dyazincahya/quran-json-kemenag`](https://github.com/dyazincahya/quran-json-kemenag) tanpa PHP, menggunakan API bawaan Node.js dan TypeScript *strict mode*, dengan tetap menjaga kompatibilitas struktur JSON dari sumbernya.

> Proyek ini dikembangkan secara independen dan **bukan** produk resmi, tidak berafiliasi dengan, serta tidak didukung oleh Kementerian Agama Republik Indonesia maupun Lajnah Pentashihan Mushaf Al-Qur'an (LPMQ).

## Daftar Isi

- [Tujuan dan Ruang Lingkup](#tujuan-dan-ruang-lingkup)
- [Fitur yang Tersedia](#fitur-yang-tersedia)
- [Teknologi dan Persyaratan Sistem](#teknologi-dan-persyaratan-sistem)
- [Instalasi, Build, dan Pengujian](#instalasi-build-dan-pengujian)
- [Penggunaan CLI](#penggunaan-cli)
- [Arsitektur dan Struktur Proyek](#arsitektur-dan-struktur-proyek)
- [Format Dataset JSON](#format-dataset-json)
- [Sumber Data dan Endpoint API](#sumber-data-dan-endpoint-api)
- [Audio: Manifest URL dan Pengunduhan](#audio-manifest-url-dan-pengunduhan)
- [Validasi Dataset](#validasi-dataset)
- [Lisensi, Atribusi, dan Batasan Penggunaan Data](#lisensi-atribusi-dan-batasan-penggunaan-data)
- [Batasan Proyek](#batasan-proyek)

## Tujuan dan Ruang Lingkup

Proyek ini berfokus pada pengambilan, validasi, dan ekspor data Al-Qur'an dalam bentuk file JSON UTF-8 melalui CLI:

- Mengambil metadata 114 surah dan 6.236 ayat dari API publik Kemenag.
- Menyimpan data dalam format JSON UTF-8 yang konsisten tanpa mengubah teks Arab, spasi asli, atau metadata dari sumber.
- Memvalidasi jumlah surah, jumlah ayat per surah, kelengkapan metadata, duplikasi, dan konsistensi pola URL audio.
- Menghasilkan manifest URL audio beserta informasi qari, sumber asli, dan catatan lisensi tanpa menyimpan file audio biner.

Ruang lingkup proyek terbatas pada generator data dan CLI. Tidak tersedia server REST API, database, antarmuka web, data tafsir, maupun gambar halaman mushaf.

## Fitur yang Tersedia

- **Pengambil daftar dan detail surah (`surah`)** — Mengambil 114 surah dari API Kemenag, memvalidasi ID `1`–`114` dan jumlah ayat per surah terhadap jumlah kanonis (total 6.236 ayat), lalu menulis `data/surah/surah-list.json`. Dengan `--id`, menampilkan detail satu surah ke `stdout`.
- **Pengambil ayat (`ayah`)** — Mengambil ayat untuk satu surah atau seluruh 114 surah dengan pembatasan *concurrency* dan jeda antar request, serta memvalidasi kelengkapan dan ketiadaan duplikasi sebelum menyimpan ke `data/surah/<id>.json`.
- **Manifest URL audio (`audio`)** — Menghasilkan file JSON berisi URL audio untuk 6.236 ayat (atau satu surah dengan `--id`), lengkap dengan metadata qari, atribusi sumber asli, dan catatan lisensi.
- **Pengunduh audio opsional (`audio --download`)** — Mengunduh file `.m4a` secara *opt-in* dengan dukungan resume (`Range` header melalui file `.part`), melewati file lokal yang sudah ada dan tidak kosong, memeriksa HTTP status serta ukuran akhir terhadap `Content-Length`/`Content-Range` bila header tersedia, dan melakukan retry otomatis pada gangguan sementara.
- **Ekspor JSON atomik** — Menulis JSON UTF-8 terformat tanpa meng-escape karakter Arab/Unicode ke file `.tmp`, lalu me-rename ke nama akhir agar penulisan yang terputus tidak merusak file tujuan.
- **Validator dataset (`validate`)** — Memeriksa file `data/surah/surah-list.json`, `data/surah/1.json`–`114.json`, dan `data/audio/audio-urls.json` (jika tersedia).
- **Klien HTTP bawaan tanpa dependency runtime** — Menggunakan `fetch` native Node.js dengan timeout per request, retry *exponential backoff* (untuk error jaringan, `408`, `429`, dan `5xx`), dukungan header `Retry-After` numerik, dan pembatas *concurrency*.

## Teknologi dan Persyaratan Sistem

- **Node.js:** `>= 22.0.0`
- **Package manager:** PNPM (`pnpm-lock.yaml` menggunakan `lockfileVersion: '9.0'`)
- **Bahasa:** TypeScript (`^5.7.0`, `strict: true`, `noUncheckedIndexedAccess: true`)
- **Compiler:** `tsc`
- **Format modul:** ESM (`"type": "module"`)
- **Dependency runtime:** tidak ada (`devDependencies`: `@types/node` `^22.10.0` dan `typescript` `^5.7.0`)
- **Pengujian:** test runner bawaan Node.js (`node:test`)

## Instalasi, Build, dan Pengujian

### Instalasi Dependency

```bash
pnpm install --frozen-lockfile
```

### Build

Mengompilasi kode sumber di `src/` ke `dist/` menggunakan `tsconfig.json`:

```bash
pnpm build
```

Untuk mengompilasi kode sumber dan pengujian ke `dist-test/` menggunakan `tsconfig.test.json`:

```bash
pnpm build:test
```

Untuk menghapus direktori hasil kompilasi (`dist/` dan `dist-test/`):

```bash
pnpm clean
```

### Pengujian Otomatis

Menjalankan `build:test` diikuti seluruh pengujian di `tests/` menggunakan `node --test`:

```bash
pnpm test
```

Seluruh pengujian menggunakan mock HTTP sehingga tidak bergantung pada koneksi ke server eksternal. Daftar suite test:

- `tests/http.test.ts` — retry/backoff, `Retry-After`, timeout, JSON tidak valid, *concurrency limiter*, unduhan resumable (`206`, `416`, melewati file yang ada, pemeriksaan `Content-Length`).
- `tests/kemenag.test.ts` — parsing respons daftar/detail surah dan ayat, `arabic_words: null`, batas ID surah, dan pembentukan URL endpoint.
- `tests/surah.test.ts` — validasi 114 surah, deteksi duplikasi/selisih jumlah ayat, ekspor `surah-list.json`, detail surah tunggal.
- `tests/ayah.test.ts` — validasi jumlah dan integritas ayat, pelestarian karakter Arab, ekspor file ayat per surah.
- `tests/audio.test.ts` — format nama file/URL, manifest 114 surah / 6.236 URL, skip file yang ada, dan pelaporan kegagalan unduhan.
- `tests/exporter.test.ts` — encoding UTF-8 tanpa escape Unicode, penulisan atomik, penanganan JSON rusak.
- `tests/validator.test.ts` — dataset valid 114/6.236, deteksi duplikasi, JSON rusak, URL audio tidak konsisten, peringatan saat manifest audio tidak ada.
- `tests/cli.test.ts` — parsing argumen, kombinasi opsi tidak valid, `help`, `surah --id 1`, dan `audio --id 1`.

File pendukung fixture bersama berada di `tests/helpers.ts`.

## Penggunaan CLI

Jalankan build terlebih dahulu (`pnpm build`), lalu jalankan perintah melalui `pnpm start -- <perintah> [opsi]` atau langsung dengan `node dist/cli.js <perintah> [opsi]`.

| Perintah | Keterangan |
| --- | --- |
| `surah` | Mengambil 114 surah dan menyimpannya ke `data/surah/surah-list.json`. Dengan `--id <1-114>`, mencetak detail satu surah ke `stdout` dalam format JSON. |
| `ayah` | Mengambil ayat seluruh 114 surah ke `data/surah/<id>.json`. Dengan `--id <1-114>`, hanya mengambil surah yang ditentukan. |
| `audio` | Membuat manifest URL audio di `data/audio/audio-urls.json` (atau `data/audio/audio-<id>.json` jika menggunakan `--id`). Tambahkan `--download` untuk mengunduh file `.m4a`. |
| `all` | Menjalankan `surah`, `ayah`, `audio` (hanya manifest URL, tanpa mengunduh file audio), lalu `validate`. |
| `validate` | Memvalidasi file JSON di `data/`. |
| `help` | Menampilkan panduan penggunaan (`-h`, `--help`). |

### Opsi

| Opsi | Keterangan |
| --- | --- |
| `--id <1-114>` | Menargetkan satu nomor surah (hanya untuk `surah`, `ayah`, dan `audio`). |
| `--download` | Mengunduh file biner audio (hanya valid dengan perintah `audio`). |
| `--force` | Mengunduh ulang file audio meski sudah ada secara lokal (wajib bersama `--download`). |
| `--concurrency <n>` | Jumlah request paralel maksimum (default: `2` untuk `ayah`, `1` untuk `audio --download`). |
| `--delay <ms>` | Jeda antar request dalam milidetik (default: `200` untuk `ayah`, `300` untuk `audio --download`). |
| `--out <dir>` | Direktori dasar output (default: direktori kerja saat ini). |
| `--quiet` | Menyembunyikan log progres `[INFO]`. |
| `-h`, `--help` | Menampilkan bantuan CLI. |

### Contoh Perintah

```bash
# Menampilkan bantuan
pnpm start -- help

# Mengambil daftar 114 surah ke data/surah/surah-list.json
pnpm start -- surah

# Menampilkan detail Surah Al-Fatihah ke stdout
pnpm start -- surah --id 1

# Mengambil ayat Surah Al-Fatihah ke data/surah/1.json
pnpm start -- ayah --id 1

# Membuat manifest URL audio untuk seluruh 6.236 ayat
pnpm start -- audio

# Membuat manifest URL audio untuk satu surah (data/audio/audio-1.json)
pnpm start -- audio --id 1

# Mengunduh file audio Surah Al-Fatihah (periksa ketentuan lisensi terlebih dahulu)
pnpm start -- audio --id 1 --download

# Menjalankan alur lengkap (tanpa mengunduh biner audio) lalu memvalidasi
pnpm start -- all

# Menjalankan alur lengkap dengan jeda khusus dan direktori output alternatif
pnpm start -- all --concurrency 2 --delay 200 --out ./output

# Memvalidasi dataset yang sudah ada
pnpm start -- validate
```

## Arsitektur dan Struktur Proyek

Kode dibagi secara sederhana berdasarkan tanggung jawab agar mudah dipelihara tanpa abstraksi berlebih:

- `src/cli.ts` — parsing argumen, validasi kombinasi opsi, tampilan bantuan, dan dispatch perintah.
- `src/config.ts` — URL API dan media, konfigurasi audio/HTTP, resolusi path output, serta daftar jumlah ayat kanonis per surah (114 entri, total 6.236).
- `src/types.ts` — antarmuka TypeScript untuk `Surah`, `SurahSummary`, `Ayah`, `AudioManifest`, `AudioDownloadResult`, dan `ValidationReport`.
- `src/sources/kemenag.ts` — klien endpoint Kemenag beserta validasi tipe respons API saat runtime.
- `src/services/` — logika inti per domain: `surah.ts`, `ayah.ts`, `audio.ts`, dan `validator.ts`.
- `src/exporters/json.ts` — pembaca dan penulis JSON UTF-8 atomik.
- `src/utils/` — klien HTTP native dengan retry/timeout/resume (`http.ts`) dan logger konsol (`logger.ts`).

### Struktur Direktori

```text
quran-data-kemenag/
├── data/
│   ├── surah/                   # 115 file JSON: surah-list.json dan 1.json–114.json
│   └── audio/
│       └── audio-urls.json      # Manifest URL audio (6.236 entri)
├── src/                         # 11 file TypeScript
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
├── tests/                       # 9 file TypeScript (8 suite test + helpers.ts)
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

Direktori `dist/` dan `dist-test/` dibuat saat menjalankan perintah build/test. Jika `audio --download` dijalankan, file audio disimpan di `data/audio/Abu_Bakr_Ash-Shaatree_aac64/{sss}/{sss}{aaa}.m4a` (diabaikan melalui `.gitignore`).

## Format Dataset JSON

Seluruh file JSON menggunakan encoding UTF-8, indentasi 2 spasi, dan tidak meng-escape karakter Arab/Unicode.

### `data/surah/surah-list.json` (1 entri)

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

### `data/surah/1.json` (1 entri)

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

Catatan tipe dan skema sesuai implementasi aktual:

- Pada `Surah`, `updated_at` bersifat opsional atau dapat bernilai `null`.
- Pada `Ayah`, `quarter_hizb`, `footnotes`, `updated_at`, dan `arabic_words` dapat bernilai `null`. Pada ayat pembuka berupa huruf *muqatta'at* (misalnya Surah 2:1 dan 3:1), API Kemenag mengembalikan `arabic_words: null`.
- Spasi awal/akhir pada beberapa field (contoh: `" الفاتحة"` dan `"Al-Fātiḥah "`) dipertahankan apa adanya.

### `data/audio/audio-urls.json` (cuplikan)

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

## Sumber Data dan Endpoint API

Endpoint berikut diaudit dari proyek sumber dan digunakan oleh `src/sources/kemenag.ts` serta `src/config.ts`:

- **Situs web:** `https://quran.kemenag.go.id/`
- **Daftar surah:** `GET https://web-api.qurankemenag.net/quran-surah`
- **Detail surah:** `GET https://web-api.qurankemenag.net/quran-surah/{id}`
- **Daftar ayat per surah:** `GET https://web-api.qurankemenag.net/quran-ayah?start=0&limit=1000&surah={id}`
- **Pola URL audio:** `https://media.qurankemenag.net/audio/Abu_Bakr_Ash-Shaatree_aac64/{sss}{aaa}.m4a` (`sss` dan `aaa` adalah nomor surah dan ayat 3 digit dengan *zero-padding*)

Request ke API mengirim header `Accept: application/json` dan `Origin: https://quran.kemenag.go.id` tanpa kredensial API.

## Audio: Manifest URL dan Pengunduhan

Konfigurasi audio saat ini:

- **Qari:** Abu Bakr Ash-Shaatree
- **Direktori media:** `Abu_Bakr_Ash-Shaatree_aac64`
- **Format / Bitrate:** `.m4a` / `64kbps`
- **Host media:** `https://media.qurankemenag.net/`
- **Atribusi sumber asli:** `https://versebyversequran.com` (sesuai dokumentasi repository sumber)

Pembuatan manifest menghasilkan 6.236 entri URL mengikuti pola di atas. Hanya sebagian sampel URL yang telah diuji ketersediaannya secara langsung melalui HTTP `HEAD` (`001001.m4a` dan `114006.m4a`), bukan seluruh 6.236 URL.

Perilaku pengunduhan saat menggunakan `audio --download`:

- Secara default melewati file lokal yang sudah ada dan berukuran lebih dari 0 byte. Gunakan `--force` untuk mengunduh ulang.
- Mendukung resume melalui file `.part` dan header HTTP `Range`. Jika server mengembalikan `416 Range Not Satisfiable` atau awal `Content-Range` tidak sesuai, file `.part` dihapus dan unduhan diulang dari byte 0 (maksimal satu kali percobaan ulang).
- Memastikan file hasil unduhan tidak kosong dan, jika header `Content-Length` atau total `Content-Range` tersedia, mencocokkan ukuran akhir dengan nilai tersebut sebelum me-rename `.part` ke `.m4a`. Pengunduh **tidak** melakukan validasi isi/codec biner audio (misalnya *magic bytes* atau checksum eksternal).
- Default `concurrency: 1` dan `delay: 300` ms.
- Mencatat setiap file yang gagal dan mengembalikan *exit code* `1` bila terdapat kegagalan.

## Validasi Dataset

Jalankan validasi terhadap dataset di direktori `data/` (atau tambahkan `--out <dir>` untuk direktori lain):

```bash
pnpm start -- validate
```

Pemeriksaan yang dilakukan oleh [`src/services/validator.ts`](src/services/validator.ts):

- `data/surah/surah-list.json` ada, valid JSON, berisi 114 surah dengan ID `1`–`114`, tanpa duplikasi, memiliki `arabic`/`latin`/`translation` tidak kosong, dan total `num_ayah` sama dengan `6236`.
- `data/surah/1.json` sampai `114.json` ada, valid JSON, jumlah ayat per file cocok dengan daftar kanonis, nomor ayat berurutan `1..num_ayah` tanpa duplikasi, tidak ada ID ayat global duplikat, `arabic`/`kitabah`/`translation` tidak kosong, `juz` berada di rentang `1`–`30`, `page` berada di rentang `1`–`604`, dan metadata `surah` bersarang sesuai `surah-list.json`.
- Jika `data/audio/audio-urls.json` ada: memeriksa keberadaan `qari`, `base_url`, `source`, `original_source`, `license_note`, jumlah 114 surah dan 6.236 URL, konsistensi pola URL terhadap `base_url`, serta tidak ada URL duplikat. Jika file tidak ada, validator mengeluarkan peringatan tanpa menggagalkan pemeriksaan teks.

## Lisensi, Atribusi, dan Batasan Penggunaan Data

- **Kode sumber** proyek ini dilisensikan di bawah [MIT License](LICENSE).
- **Data pihak ketiga tidak tercakup oleh lisensi MIT.** Hak atas teks Al-Qur'an, terjemahan, transliterasi, catatan kaki, metadata, dan rekaman audio tetap menjadi milik pemegang hak masing-masing.
- **Teks, terjemahan, catatan kaki, dan metadata:** bersumber dari `quran.kemenag.go.id` yang dikelola oleh Lajnah Pentashihan Mushaf Al-Qur'an (LPMQ), Kementerian Agama Republik Indonesia. Pengguna perlu memeriksa ketentuan hak cipta dan standar tashih yang berlaku sebelum penggunaan komersial atau publikasi ulang skala besar, serta tidak mengubah teks Al-Qur'an.
- **Rekaman audio:** dihosting di `media.qurankemenag.net` dan diatribusikan ke `versebyversequran.com` sebagaimana tercatat di proyek sumber. Izin redistribusi massal untuk file audio biner belum terkonfirmasi secara eksplisit, sehingga alat ini secara default hanya mengekspor URL sumber asli.

Rincian tambahan tersedia di [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## Batasan Proyek

- Hanya mendukung satu qari (`Abu_Bakr_Ash-Shaatree_aac64`) sesuai audit repository sumber.
- Tidak mencakup endpoint tafsir, gambar mushaf, atau endpoint yang memerlukan autentikasi.
- Ketersediaan dan konsistensi pengambilan data langsung bergantung pada `web-api.qurankemenag.net` dan `media.qurankemenag.net`.
- Tidak seluruh 6.236 URL audio diuji satu per satu ke server media.
- Pengunduh audio tidak memverifikasi struktur internal/codec file `.m4a`, hanya HTTP status, ukuran non-nol, dan kecocokan ukuran header bila disediakan server.
- Tidak menyediakan server REST API, database, ataupun antarmuka web.
