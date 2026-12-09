import { readBoundedEvidenceFile } from "./bounded-evidence-file-reader";

export const TYPESCRIPT_SDK_EVIDENCE_FILE_MAX_BYTES = 1024 * 1024;

function fail(): never {
  throw new Error("typescript_sdk_evidence_file_invalid");
}

export function readTypeScriptSdkEvidenceJson(
  path: string,
  maxBytes = TYPESCRIPT_SDK_EVIDENCE_FILE_MAX_BYTES,
): unknown {
  try {
    const bytes = readBoundedEvidenceFile(path, maxBytes);
    return JSON.parse(bytes.toString("utf8")) as unknown;
  } catch {
    return fail();
  }
}
