import { validateProductionReleaseBaseUrl } from "../src/lib/production-release-base-url";

const ISSUE = "production_release_base_url_invalid" as const;

function readUrlArgument(argv: readonly string[]): string | null {
  if (argv.length !== 2 || argv[0] !== "--url") return null;
  return argv[1] ?? null;
}

try {
  const input = readUrlArgument(process.argv.slice(2));
  const validation = validateProductionReleaseBaseUrl(input);
  const ready = validation.ok;

  process.stdout.write(
    `${JSON.stringify({ ready, issues: ready ? [] : [ISSUE] })}\n`,
  );
  if (!ready) process.exitCode = 1;
} catch {
  process.stdout.write(`${JSON.stringify({ ready: false, issues: [ISSUE] })}\n`);
  process.exitCode = 1;
}
