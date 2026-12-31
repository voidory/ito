import { afterEach, describe, expect, it, vi } from "vitest";
import { backupFileName, saveBytes } from "./download";

describe("backup download (LIVE-2 finding: Export never saved a file)", () => {
  const day = new Date(2026, 11, 31);

  it("names a zip backup with its date", () => {
    expect(backupFileName(new Uint8Array([0x50, 0x4b, 3, 4]), "full", day)).toBe(
      "ito-backup-2026-12-31.ito.zip",
    );
  });

  it("names a core-only backup .ito.json and marks a partial one", () => {
    expect(backupFileName(new TextEncoder().encode("{}"), "targeted", day)).toBe(
      "ito-backup-2026-12-31-partial.ito.json",
    );
  });

  afterEach(() => vi.restoreAllMocks());

  it("hands the bytes to an anchor download with the file name", () => {
    const create = vi.fn(() => "blob:test");
    Object.assign(URL, { createObjectURL: create, revokeObjectURL: vi.fn() });
    const clicked: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      clicked.push(`${this.download}|${this.getAttribute("href")}`);
    });
    saveBytes(new Uint8Array([1, 2, 3]), "ito-backup.ito.zip", "application/zip");
    expect(create).toHaveBeenCalledOnce();
    expect(clicked).toEqual(["ito-backup.ito.zip|blob:test"]);
  });
});
