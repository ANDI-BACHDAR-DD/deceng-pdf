const UNITS = ["B", "KB", "MB", "GB"] as const;

/** 1 KB is 1,024 bytes, as in the limits of upload portals and in the file manager of Windows. */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  let value = bytes;
  let unit = 0;
  while (unit < UNITS.length - 1 && Math.round(value) >= 1024) {
    value /= 1024;
    unit += 1;
  }
  const digits = unit < 2 ? 0 : value < 100 ? 2 : 1;
  return `${value.toFixed(digits)} ${UNITS[unit]}`;
}

/** Share of the original size that is gone, in percent. Zero when the result is not smaller. */
export function savedPercent(originalBytes: number, outputBytes: number): number {
  if (!(originalBytes > 0) || outputBytes >= originalBytes) return 0;
  return Math.round((1 - Math.max(0, outputBytes) / originalBytes) * 1000) / 10;
}

export function plural(count: number, one: string, many = `${one}s`): string {
  return `${count.toLocaleString("en-US")} ${count === 1 ? one : many}`;
}
