// Plain-ESM copy of apply-sql-migrations.ts so it can run with `node` (no tsx)
// in the Railway deploy container, where tsx (a devDependency) may be pruned but
// `pg` (a runtime dependency) is present. Applied migration checksums provide
// idempotency; unrecorded duplicate-object errors fail closed because a
// matching object name does not prove an equivalent schema. Used as the
// Railway `deploy.preDeployCommand` so migrations run inside Railway's network
// where DATABASE_URL's internal host resolves. The complete ordered list also
// makes a fresh Railway Postgres service deployable without a separate Drizzle
// bootstrap command.
import { readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { Client } from 'pg'

const defaultFiles = [
  '0000_mysterious_hairball.sql',
  '0001_brave_sage.sql',
  '0002_nasty_marten_broadcloak.sql',
  '0003_cynical_radioactive_man.sql',
  '0004_shiny_dark_phoenix.sql',
  '0005_great_zuras.sql',
  '0006_lyrical_cammi.sql',
  '0007_bizarre_captain_stacy.sql',
  '0008_majestic_abomination.sql',
  '0009_glossy_the_santerians.sql',
  '0010_key_spend_controls.sql',
  '0011_key_disabled_state.sql',
  '0012_key_budget_reset_interval.sql',
  '0013_key_management_permission.sql',
  '0014_api_key_audit_events.sql',
  '0015_key_byok_limit_policy.sql',
  '0016_provider_credentials.sql',
  '0017_credit_wallet_controls.sql',
  '0018_stripe_ledger_references.sql',
  '0019_stripe_webhook_events.sql',
  '0020_provider_channels.sql',
  '0021_usage_app_attribution.sql',
  '0022_developer_apps.sql',
  '0023_app_public_profile.sql',
  '0024_api_key_auth_codes.sql',
  '0025_api_key_expiration.sql',
  '0026_usage_generation_details.sql',
  '0027_usage_observability_metadata.sql',
  '0028_usage_app_categories.sql',
  '0029_byok_policy_fields.sql',
  '0030_usage_byok_accounting.sql',
  '0031_usage_api_type.sql',
  '0032_workspaces.sql',
  '0033_observability_destinations.sql',
  '0034_guardrails.sql',
  '0035_presets.sql',
  '0036_generation_content.sql',
  '0037_auth_code_pkce.sql',
  '0038_dataset_request_logs.sql',
  '0039_provider_incidents.sql',
  '0040_usage_cache_accounting.sql',
  '0041_response_cache_entries.sql',
  '0042_usage_response_cache_source.sql',
  '0043_preset_audit_events.sql',
  '0044_api_key_workspace_id.sql',
  '0045_workspace_monthly_budget.sql',
  '0046_billing_payment_method_setup.sql',
  '0047_support_action_log.sql',
  '0048_support_closeout_log.sql',
  '0049_chat_rooms.sql',
  '0050_onboarding_wizard.sql',
  '0051_credit_wallet_auto_top_up_cooldown.sql',
  '0052_response_cache_streaming.sql',
  '0053_workspace_member_roles.sql',
  '0054_user_data_policy.sql',
  '0055_data_policy_provider_lists.sql',
  '0056_data_policy_prompt_injection_allowlist.sql',
  '0057_user_preference.sql',
  '0058_api_key_provisioning.sql',
  '0058_api_key_auth_code_workspace_id.sql',
  '0059_workspace_default_settings_backfill.sql',
  '0060_workspace_budget_intervals.sql',
  '0061_guardrail_enforce_zdr_xai.sql',
  '0062_api_key_openrouter_id.sql',
  '0063_api_key_workspace_foreign_key.sql',
  '0064_api_key_creator_user_id.sql',
  '0065_usage_workspace_snapshot.sql',
  '0066_credit_ledger_usage_debit_unique.sql',
  '0067_stream_accounting_state.sql',
  '0068_generation_feedback_and_route_attempts.sql',
  '0069_app_public_opt_in.sql',
  '0070_retire_legacy_chat_platform_keys.sql',
  '0071_usage_latency_nullable.sql',
  '0072_usage_latency_unknown_backfill.sql',
  '0073_inference_billing_contracts.sql',
  '0074_chat_room_workspace_scope.sql',
  '0075_inference_billing_reconciliation.sql',
  '0076_api_key_token_reservations.sql',
  '0077_billing_environment_isolation.sql',
  '0078_workspace_invitation_lifecycle.sql',
  '0079_credit_wallet_legacy_quarantine.sql',
  '0080_usage_event_unknown_embedding_cost.sql',
  '0081_financial_record_retention.sql',
  '0082_usage_event_unknown_stream_cost.sql',
  '0083_wallet_sign_in.sql',
  '0084_stripe_webhook_processing_lease.sql',
  '0085_gateway_files.sql',
  '0086_inference_admission.sql',
  '0087_responses_unknown_cost.sql',
  '0088_sub2api_user_link.sql',
  '0089_billing_credit_order.sql',
  '0090_sub2api_managed_identity.sql',
  '0091_native_usage_reconciliation.sql',
  '0092_native_cost_precision.sql',
  '0093_native_financial_adjustments.sql',
  '0094_chat_runtime_settings.sql',
  '0095_chat_server_tool_settings.sql',
  '0096_native_media_receipts.sql',
  '0097_workspace_viewer_roles.sql',
  '0098_observability_delivery_health.sql',
  '0099_fusion_runs.sql',
  '0100_provider_channel_billing_attribution.sql',
  '0101_observability_delivery_events.sql',
  '0102_observability_destination_audit_events.sql',
  '0103_usage_guardrail_audit_counts.sql',
  '0104_workspace_developer_billing_roles.sql',
  '0105_managed_spend_budget.sql',
  '0106_supplier_attempt_admission.sql',
  '0107_supplier_dispatch_intent.sql',
]

const nonTransactionalMigrations = new Set([
  '0062_api_key_openrouter_id.sql',
  '0066_credit_ledger_usage_debit_unique.sql',
  '0067_stream_accounting_state.sql',
])

const migrationDatabaseUrl = process.env.MIGRATION_DATABASE_URL?.trim()
const runtimeDatabaseUrl = process.env.DATABASE_URL?.trim()

if (process.env.NODE_ENV === 'production' && !migrationDatabaseUrl) {
  throw new Error(
    'MIGRATION_DATABASE_URL is required in production so migrations do not run through a pooled runtime connection.',
  )
}

const databaseUrl = migrationDatabaseUrl ?? runtimeDatabaseUrl

if (!databaseUrl) {
  throw new Error(
    'MIGRATION_DATABASE_URL or DATABASE_URL is required to apply SQL migrations.',
  )
}

const connectionUrl = new URL(databaseUrl)
const databaseHost = connectionUrl.hostname
const normalizedDatabaseHost = databaseHost
  .trim()
  .toLowerCase()
  .replace(/^\[(.*)\]$/, '$1')
const remoteDatabase = !['localhost', '127.0.0.1', '::1'].includes(
  normalizedDatabaseHost,
)

if (remoteDatabase) {
  const remoteAuthorization =
    process.env.MIGRATION_REMOTE_AUTHORIZATION?.trim()
  const expectedRemoteHost =
    process.env.MIGRATION_EXPECTED_REMOTE_HOST?.trim().toLowerCase()

  if (
    remoteAuthorization !== 'apply-approved-remote-migrations' ||
    expectedRemoteHost !== normalizedDatabaseHost
  ) {
    throw new Error(
      'Remote migration authorization is required and the expected host must match.',
    )
  }
}

if (remoteDatabase) {
  connectionUrl.searchParams.delete('uselibpqcompat')
  connectionUrl.searchParams.set('sslmode', 'verify-full')
}

const configuredMigrationFiles = process.env.MIGRATION_FILES
const files = (configuredMigrationFiles ?? defaultFiles.join(','))
  .split(',')
  .map((file) => file.trim())
  .filter(Boolean)

const defaultFilePositions = new Map(
  defaultFiles.map((file, index) => [file, index]),
)
let previousFilePosition = -1
const invalidFileSelection = files.some((file) => {
  const position = defaultFilePositions.get(file)
  if (position === undefined || position <= previousFilePosition) return true
  previousFilePosition = position
  return false
})
if (files.length === 0 || invalidFileSelection) {
  throw new Error(
    'MIGRATION_FILES must be a non-empty, unique, canonically ordered subset of the approved migration list.',
  )
}

const client = new Client({
  connectionString: connectionUrl.toString(),
  ssl: remoteDatabase ? { rejectUnauthorized: true } : false,
})

await client.connect()

try {
  await client.query(`set lock_timeout = '15s'`)
  await client.query(`set statement_timeout = '5min'`)
  await client.query(`
    create table if not exists "_ai_gateway_migrations" (
      "filename" text primary key,
      "checksum" text not null,
      "applied_at" timestamp with time zone not null default now()
    )
  `)
  await client.query(
    `select pg_advisory_lock(hashtext('ai-gateway-sql-migrations'))`,
  )

  for (const file of files) {
    const migrationPath = join(process.cwd(), 'drizzle', file)
    const sql = await readFile(migrationPath, 'utf8')
    const checksum = createHash('sha256').update(sql).digest('hex')
    const applied = await client.query(
      `select "checksum" from "_ai_gateway_migrations" where "filename" = $1`,
      [file],
    )

    if (applied.rowCount === 1) {
      if (applied.rows[0].checksum !== checksum) {
        throw new Error(`Applied migration ${file} has changed on disk.`)
      }

      console.log(`Skipped applied migration ${file}`)
      continue
    }

    const statements = sql
      .split('--> statement-breakpoint')
      .map((statement) => statement.trim())
      .filter(Boolean)
    const transactional = isTransactionCompatibleMigration(sql)

    if (!transactional && !nonTransactionalMigrations.has(file)) {
      throw new Error(
        `Migration ${file} requires non-transactional execution but is not explicitly allowlisted.`,
      )
    }

    if (transactional && nonTransactionalMigrations.has(file)) {
      throw new Error(
        `Migration ${file} is allowlisted as non-transactional but no longer requires it.`,
      )
    }

    if (transactional) await client.query('begin')

    try {
      for (const statement of statements) {
        if (transactional) await client.query('savepoint migration_statement')

        await client.query(statement)
        if (transactional) {
          await client.query('release savepoint migration_statement')
        }
      }

      await client.query(
        `insert into "_ai_gateway_migrations" ("filename", "checksum") values ($1, $2)`,
        [file, checksum],
      )
      if (transactional) await client.query('commit')
    } catch (error) {
      if (transactional) await client.query('rollback').catch(() => undefined)
      throw error
    }

    console.log(`Applied ${file}`)
  }
} finally {
  await client
    .query(`select pg_advisory_unlock(hashtext('ai-gateway-sql-migrations'))`)
    .catch(() => undefined)
  await client.end()
}

function isTransactionCompatibleMigration(sql) {
  return !(
    /\b(?:create|drop|reindex)\s+(?:unique\s+)?index\s+concurrently\b/i.test(
      sql,
    ) || /^\s*(?:begin|commit|rollback)\s*;/im.test(sql)
  )
}
