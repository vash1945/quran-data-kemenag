export interface SurahSummary {
  id: number;
  arabic: string;
  latin: string;
  transliteration: string;
  translation: string;
  num_ayah: number;
  page: number;
  location: string;
}

export interface Surah extends SurahSummary {
  updated_at?: string | null;
}

export interface Ayah {
  id: number;
  surah_id: number;
  ayah: number;
  page: number;
  quarter_hizb: number | null;
  juz: number;
  manzil: number;
  arabic: string;
  kitabah: string;
  latin: string;
  arabic_words: string[] | null;
  translation: string;
  footnotes: string | null;
  updated_at: string | null;
  surah: SurahSummary;
}

export interface KemenagApiResponse<T> {
  data: T;
}

export interface AudioEntry {
  surah_id: number;
  ayah: number;
  filename: string;
  url: string;
}

export interface SurahAudioManifest {
  surah_id: number;
  num_ayah: number;
  ayahs: AudioEntry[];
}

export interface AudioManifest {
  qari: string;
  format: string;
  bitrate: string;
  base_url: string;
  source: string;
  original_source: string;
  license_note: string;
  total_surah: number;
  total_ayah: number;
  surahs: SurahAudioManifest[];
}

export interface AudioDownloadResult {
  total: number;
  downloaded: number;
  skipped: number;
  failed: Array<{
    entry: AudioEntry;
    error: string;
  }>;
}

export interface ValidationIssue {
  scope: string;
  message: string;
}

export interface ValidationReport {
  valid: boolean;
  surahCount: number;
  ayahCount: number;
  audioUrlCount: number;
  checkedAudioManifest: boolean;
  errors: ValidationIssue[];
  warnings: ValidationIssue[];
}
