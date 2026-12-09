import { gunzipSync } from "node:zlib";

export const TYPESCRIPT_SDK_TARBALL_PARSER_LIMITS = Object.freeze({
  maxCompressedBytes: 16 * 1024 * 1024,
  maxUncompressedBytes: 40 * 1024 * 1024,
});

export const TYPESCRIPT_SDK_TARBALL_PARSER_ISSUES = Object.freeze({
  inputInvalid: Object.freeze({ code: "typescript_sdk_tarball_input_invalid", message: "TypeScript SDK tarball input is invalid." }),
  compressedSizeExceeded: Object.freeze({ code: "typescript_sdk_tarball_compressed_size_exceeded", message: "TypeScript SDK tarball compressed size exceeds the limit." }),
  uncompressedSizeExceeded: Object.freeze({ code: "typescript_sdk_tarball_uncompressed_size_exceeded", message: "TypeScript SDK tarball uncompressed size exceeds the limit." }),
  gzipInvalid: Object.freeze({ code: "typescript_sdk_tarball_gzip_invalid", message: "TypeScript SDK tarball gzip stream is invalid." }),
  archiveTruncated: Object.freeze({ code: "typescript_sdk_tarball_archive_truncated", message: "TypeScript SDK tar archive is truncated." }),
  headerChecksumInvalid: Object.freeze({ code: "typescript_sdk_tarball_header_checksum_invalid", message: "TypeScript SDK tar header checksum is invalid." }),
  headerMagicInvalid: Object.freeze({ code: "typescript_sdk_tarball_header_magic_invalid", message: "TypeScript SDK tar header format is invalid." }),
  entrySizeInvalid: Object.freeze({ code: "typescript_sdk_tarball_entry_size_invalid", message: "TypeScript SDK tar entry size is invalid." }),
  entryTypeInvalid: Object.freeze({ code: "typescript_sdk_tarball_entry_type_invalid", message: "TypeScript SDK tar entry type is unsupported." }),
  endMarkerInvalid: Object.freeze({ code: "typescript_sdk_tarball_end_marker_invalid", message: "TypeScript SDK tar end marker is invalid." }),
  trailingDataInvalid: Object.freeze({ code: "typescript_sdk_tarball_trailing_data_invalid", message: "TypeScript SDK tar contains trailing data." }),
} as const);

type Issue = (typeof TYPESCRIPT_SDK_TARBALL_PARSER_ISSUES)[keyof typeof TYPESCRIPT_SDK_TARBALL_PARSER_ISSUES];
type ParsedEntry = Readonly<{ path: string; type: "file"; size: number; link_target: null }>;

function rejected(issue: Issue) {
  return Object.freeze({ ready: false as const, issues: Object.freeze([issue]), entries: Object.freeze([]), package_manifest_bytes: null });
}

function asciiField(block: Buffer, offset: number, length: number): string | null {
  const field = block.subarray(offset, offset + length);
  const nul = field.indexOf(0);
  const content = field.subarray(0, nul === -1 ? field.length : nul);
  if ([...content].some(byte => byte < 0x20 || byte > 0x7e)) return null;
  return content.toString("ascii");
}

function octalField(block: Buffer, offset: number, length: number): number | null {
  const bytes = block.subarray(offset, offset + length);
  if ((bytes[0] ?? 0) & 0x80) return null;
  const text = bytes.toString("ascii");
  if (!/^[0-7]+(?:\0[ \0]*|[ \0]+)$/u.test(text)) return null;
  const digits = text.split(/[\0 ]/u, 1)[0];
  const value = Number.parseInt(digits, 8);
  return Number.isSafeInteger(value) ? value : null;
}

function zeroBlock(buffer: Buffer, offset: number): boolean {
  for (let index = offset; index < offset + 512; index += 1) if (buffer[index] !== 0) return false;
  return true;
}

export function parseTypeScriptSdkTarball(
  input: unknown,
  limits: Readonly<{ maxCompressedBytes?: number; maxUncompressedBytes?: number }> = {},
) {
  if (!Buffer.isBuffer(input)) return rejected(TYPESCRIPT_SDK_TARBALL_PARSER_ISSUES.inputInvalid);
  const maxCompressedBytes = limits.maxCompressedBytes ?? TYPESCRIPT_SDK_TARBALL_PARSER_LIMITS.maxCompressedBytes;
  const maxUncompressedBytes = limits.maxUncompressedBytes ?? TYPESCRIPT_SDK_TARBALL_PARSER_LIMITS.maxUncompressedBytes;
  if (!Number.isSafeInteger(maxCompressedBytes) || maxCompressedBytes <= 0 || !Number.isSafeInteger(maxUncompressedBytes) || maxUncompressedBytes <= 0) return rejected(TYPESCRIPT_SDK_TARBALL_PARSER_ISSUES.inputInvalid);
  if (input.length > maxCompressedBytes) return rejected(TYPESCRIPT_SDK_TARBALL_PARSER_ISSUES.compressedSizeExceeded);

  let archive: Buffer;
  try {
    archive = gunzipSync(input, { maxOutputLength: maxUncompressedBytes });
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ERR_BUFFER_TOO_LARGE") return rejected(TYPESCRIPT_SDK_TARBALL_PARSER_ISSUES.uncompressedSizeExceeded);
    return rejected(TYPESCRIPT_SDK_TARBALL_PARSER_ISSUES.gzipInvalid);
  }
  if (archive.length > maxUncompressedBytes) return rejected(TYPESCRIPT_SDK_TARBALL_PARSER_ISSUES.uncompressedSizeExceeded);

  const entries: ParsedEntry[] = [];
  let manifest: Buffer | null = null;
  let offset = 0;
  let foundEnd = false;
  while (offset < archive.length) {
    if (archive.length - offset < 512) return rejected(TYPESCRIPT_SDK_TARBALL_PARSER_ISSUES.archiveTruncated);
    if (zeroBlock(archive, offset)) {
      if (archive.length - offset < 1024 || !zeroBlock(archive, offset + 512)) return rejected(TYPESCRIPT_SDK_TARBALL_PARSER_ISSUES.endMarkerInvalid);
      offset += 1024;
      foundEnd = true;
      break;
    }

    const header = archive.subarray(offset, offset + 512);
    if (
      !header.subarray(257, 263).equals(Buffer.from("ustar\0", "ascii")) ||
      !header.subarray(263, 265).equals(Buffer.from("00", "ascii"))
    ) return rejected(TYPESCRIPT_SDK_TARBALL_PARSER_ISSUES.headerMagicInvalid);
    const expectedChecksum = octalField(header, 148, 8);
    if (expectedChecksum === null) return rejected(TYPESCRIPT_SDK_TARBALL_PARSER_ISSUES.headerChecksumInvalid);
    let checksum = 0;
    for (let index = 0; index < 512; index += 1) checksum += index >= 148 && index < 156 ? 0x20 : (header[index] ?? 0);
    if (checksum !== expectedChecksum) return rejected(TYPESCRIPT_SDK_TARBALL_PARSER_ISSUES.headerChecksumInvalid);
    const size = octalField(header, 124, 12);
    if (size === null || size > maxUncompressedBytes) return rejected(TYPESCRIPT_SDK_TARBALL_PARSER_ISSUES.entrySizeInvalid);
    const typeflag = header[156];
    if (typeflag !== 0 && typeflag !== 0x30) return rejected(TYPESCRIPT_SDK_TARBALL_PARSER_ISSUES.entryTypeInvalid);
    const name = asciiField(header, 0, 100);
    const prefix = asciiField(header, 345, 155);
    const link = asciiField(header, 157, 100);
    if (name === null || prefix === null || link === null || link !== "") return rejected(TYPESCRIPT_SDK_TARBALL_PARSER_ISSUES.entryTypeInvalid);
    const path = prefix ? `${prefix}/${name}` : name;
    const contentStart = offset + 512;
    const paddedSize = Math.ceil(size / 512) * 512;
    if (contentStart + paddedSize > archive.length) return rejected(TYPESCRIPT_SDK_TARBALL_PARSER_ISSUES.archiveTruncated);
    const bytes = Buffer.from(archive.subarray(contentStart, contentStart + size));
    entries.push(Object.freeze({ path, type: "file" as const, size, link_target: null }));
    if (path === "package/package.json") manifest = bytes;
    offset = contentStart + paddedSize;
  }
  if (!foundEnd) return rejected(TYPESCRIPT_SDK_TARBALL_PARSER_ISSUES.endMarkerInvalid);
  for (let index = offset; index < archive.length; index += 1) if (archive[index] !== 0) return rejected(TYPESCRIPT_SDK_TARBALL_PARSER_ISSUES.trailingDataInvalid);
  return Object.freeze({ ready: true as const, issues: Object.freeze([]), entries: Object.freeze(entries), package_manifest_bytes: manifest });
}
