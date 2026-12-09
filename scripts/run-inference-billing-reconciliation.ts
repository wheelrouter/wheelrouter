import {
  reconciliationExitCode,
  runInferenceBillingReconciliation,
} from "#/lib/inference-billing/reconciliation.server";

if (!process.argv.includes("--execute")) {
  console.log(
    JSON.stringify({
      executed: false,
      summary: { deferred: 0, failed: 0, manual: 0, processed: 0 },
    }),
  );
} else {
  try {
    const result = await runInferenceBillingReconciliation();
    console.log(JSON.stringify({ executed: true, ...result }));
    process.exitCode = reconciliationExitCode(result.summary);
  } catch (error) {
    console.error(
      JSON.stringify({
        error: error instanceof Error ? error.message : "reconciliation_failed",
        executed: true,
        summary: { deferred: 0, failed: 1, manual: 0, processed: 0 },
      }),
    );
    process.exitCode = 1;
  }
}
