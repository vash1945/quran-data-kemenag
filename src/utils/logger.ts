export interface Logger {
  info(message: string): void;
  warn(message: string): void;
  error(message: string): void;
}

export function createLogger(quiet = false): Logger {
  return {
    info(message: string): void {
      if (!quiet) {
        console.log(`[INFO] ${message}`);
      }
    },
    warn(message: string): void {
      console.warn(`[WARN] ${message}`);
    },
    error(message: string): void {
      console.error(`[ERROR] ${message}`);
    },
  };
}
