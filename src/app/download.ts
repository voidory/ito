/**
 * LIVE-2 finding: "Export" built the backup bytes but never saved a file, so a
 * backup could not leave the browser. These helpers name the file and hand it
 * to the browser's download.
 */

/** `ito-backup-YYYY-MM-DD[-partial].ito.zip` (with PDFs) or `.ito.json` (without). */
export function backupFileName(
  bytes: Uint8Array,
  backupMode: "full" | "targeted",
  now: Date = new Date(),
): string {
  const pad = (n: number): string => String(n).padStart(2, "0");
  const day = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  // A zip starts with "PK"; the core-only backup is JSON text.
  const isZip = bytes.length > 1 && bytes[0] === 0x50 && bytes[1] === 0x4b;
  const partial = backupMode === "targeted" ? "-partial" : "";
  return `ito-backup-${day}${partial}.ito.${isZip ? "zip" : "json"}`;
}

/** Save bytes as a file through the browser's download. */
export function saveBytes(bytes: Uint8Array, fileName: string, type: string): void {
  const blob = new Blob([bytes as BlobPart], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Give the browser a moment to start the download before freeing the URL.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
