export {};

const args = process.argv.slice(2);
const emitJson = args.includes("--json");
const olderThanMinutes = readPositiveInteger("--older-than-minutes=", 15);
const limit = readPositiveInteger("--limit=", 100);
const before = new Date(Date.now() - olderThanMinutes * 60_000);

const { auditOldPendingStreamingUsage } =
  await import("#/lib/stream-accounting-audit.server");
const result = await auditOldPendingStreamingUsage({ before, limit });
const output = {
  before: before.toISOString(),
  object: "stream_accounting_audit",
  older_than_minutes: olderThanMinutes,
  ...result,
};

if (emitJson) console.log(JSON.stringify(output, null, 2));
else {
  console.log(
    `Stream accounting audit found ${result.scanned} old pending candidate(s).`,
  );
}

function readPositiveInteger(prefix: string, fallback: number) {
  const raw = args.find((arg) => arg.startsWith(prefix))?.slice(prefix.length);
  if (raw === undefined) return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error(`${prefix.slice(0, -1)} must be a positive integer.`);
  }
  return value;
}
