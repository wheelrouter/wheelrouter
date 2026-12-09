import { pathToFileURL } from "node:url";

import {
  simulateOffSessionAutoTopUp,
  type BillingAutoTopUpSimulation,
} from "../src/lib/billing-auto-top-up-simulation";

const ARGUMENTS_INVALID =
  "offline_auto_top_up_simulation_cli:arguments_invalid" as const;

const FIXTURE = Object.freeze({
  environment: "test_fixture",
  fixtureAccountRef: "fixture:account-001",
  fixtureWorkspaceRef: "fixture:workspace-001",
  fixtureAttemptRef: "fixture:attempt-001",
  previousBalanceMicroUsd: 6_000_000,
  balanceMicroUsd: 5_000_000,
  thresholdMicroUsd: 5_000_000,
  amountMicroUsd: 25_000_000,
  concurrentRequestCount: 3,
  replayRequestCount: 2,
  paymentOutcome: "captured",
  creditAttemptOutcomes: Object.freeze(["failed", "granted"] as const),
} as const);

/** Runs the deterministic fixture after rejecting every unsupported argument. */
export function runOffSessionAutoTopUpSimulation(
  args: readonly string[],
): BillingAutoTopUpSimulation {
  if (
    !Array.isArray(args) ||
    (args.length !== 0 && !(args.length === 1 && args[0] === "--json"))
  ) {
    throw new Error(ARGUMENTS_INVALID);
  }

  return simulateOffSessionAutoTopUp(FIXTURE);
}

/** Serializes only the simulator's stable, metadata-only result. */
export function serializeOffSessionAutoTopUpSimulation(
  result: BillingAutoTopUpSimulation,
): string {
  return `${JSON.stringify(result)}\n`;
}

function main(args: readonly string[]): void {
  try {
    const result = runOffSessionAutoTopUpSimulation(args);
    process.stdout.write(serializeOffSessionAutoTopUpSimulation(result));
  } catch {
    process.stderr.write(`${ARGUMENTS_INVALID}\n`);
    process.exitCode = 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2));
}
