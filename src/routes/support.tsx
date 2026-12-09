import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import {
  Activity,
  ArrowRight,
  ReceiptText,
  ShieldCheck,
  TerminalSquare,
} from "lucide-react";

import { useI18n } from "#/lib/i18n";
import { createLocaleAlternateLinks } from "#/lib/locale-discovery";
import {
  localizeRouteFilterReasonCatalog,
  routeDiagnosticHeaders,
} from "#/lib/routing-policy/route-filter-reasons";
import { buildBillingPaidUsageSupportQueues } from "#/lib/billing-readiness";

export const Route = createFileRoute("/support")({
  head: () => ({
    links: [
      { href: "/support", rel: "canonical" },
      ...createLocaleAlternateLinks("/support"),
      { href: "/docs", rel: "help" },
      { href: "/status", rel: "related" },
      {
        href: "/openapi.json",
        rel: "alternate",
        title: "WheelRouter OpenAPI JSON",
        type: "application/json",
      },
      {
        href: "/openapi.yaml",
        rel: "alternate",
        title: "WheelRouter OpenAPI YAML",
        type: "application/yaml",
      },
    ],
    meta: [
      { title: "WheelRouter Support" },
      {
        name: "description",
        content:
          "Support entry point for WheelRouter docs, API reference, billing, status, and enterprise security readiness.",
      },
      { property: "og:title", content: "WheelRouter Support" },
      {
        property: "og:description",
        content:
          "Find the right support path for API integration, billing, incidents, and enterprise security questions.",
      },
      { property: "og:type", content: "website" },
      { property: "og:url", content: "/support" },
      { name: "twitter:card", content: "summary" },
      { name: "twitter:title", content: "WheelRouter Support" },
      {
        name: "twitter:description",
        content:
          "Docs, status, billing, and security support paths for an OpenRouter-style AI gateway.",
      },
    ],
    scripts: [
      {
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@type": "ContactPage",
          name: "WheelRouter Support",
          url: "/support",
          description:
            "Support entry point for WheelRouter docs, API reference, billing, status, and enterprise security readiness.",
        }),
      },
    ],
  }),
  component: SupportPage,
});

function SupportPage() {
  const { t } = useI18n();
  const localizedRouteFilterReasons = useMemo(
    () => localizeRouteFilterReasonCatalog(t),
    [t],
  );
  const closeoutExecutionControls = useMemo(
    () => supportCloseoutExecutionControls(t),
    [t],
  );
  const closeoutAuditBatchControls = useMemo(
    () => supportCloseoutAuditBatchControls(t),
    [t],
  );

  return (
    <main className="models-page support-page">
      <section className="docs-hero support-hero">
        <p className="eyebrow">{t("support.eyebrow")}</p>
        <h1>{t("support.title")}</h1>
        <p className="muted">{t("support.subtitle")}</p>
      </section>

      <section className="support-channel-grid">
        {supportChannels(t).map((channel) => (
          <Link
            className="support-channel-card"
            key={channel.title}
            to={channel.href}
          >
            <div>
              {channel.icon}
              <span>{channel.label}</span>
            </div>
            <h2>{channel.title}</h2>
            <p>{channel.body}</p>
            <strong>
              {t("support.open")}
              <ArrowRight size={18} />
            </strong>
          </Link>
        ))}
      </section>

      <nav className="public-resource-links support-resource-links" aria-label={t("support.resourcesLabel")}>
        <Link to="/docs">{t("common.docs")}</Link>
        <Link to="/status">{t("common.status")}</Link>
        <Link to="/dashboard">{t("common.dashboard")}</Link>
        <a href="/openapi.json">OpenAPI JSON</a>
        <a href="/openapi.yaml">OpenAPI YAML</a>
      </nav>

      <section className="support-readiness">
        <article>
          <p className="eyebrow">{t("support.readinessEyebrow")}</p>
          <h2>{t("support.readinessTitle")}</h2>
          <p>{t("support.readinessBody")}</p>
        </article>
        <div>
          {supportReadinessRows(t).map((row) => (
            <article key={row.title}>
              <span className={`status-pill compact ${row.status}`}>
                {row.label}
              </span>
              <div>
                <h3>{row.title}</h3>
                <p>{row.body}</p>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className="support-routing-triage">
        <div>
          <p className="eyebrow">{t("support.billingOpsEyebrow")}</p>
          <h2>{t("support.billingOpsTitle")}</h2>
          <p>{t("support.billingOpsBody")}</p>
        </div>
        <div className="support-billing-grid">
          {supportBillingOperations(t).map((item) => (
            <a href={item.href} key={item.href}>
              <span>{item.label}</span>
              <strong>{item.title}</strong>
              <p>{item.body}</p>
            </a>
          ))}
        </div>
        <div
          className="support-action-log-closeout-manifest"
          data-contract-marker="support-action-log-closeout-board"
        >
          <div>
            <h3>{t("support.actionLogCloseoutTitle")}</h3>
            <p>{t("support.actionLogCloseoutBody")}</p>
          </div>
          <div className="support-action-log-closeout-grid">
            {supportActionLogCloseoutQueues(t).map((queue) => (
              <article key={queue.status}>
                <span>{queue.label}</span>
                <strong>{queue.title}</strong>
                <p>{queue.body}</p>
                <dl>
                  <div>
                    <dt>{t("support.actionLogCloseoutStatus")}</dt>
                    <dd>{queue.status}</dd>
                  </div>
                  <div>
                    <dt>{t("support.actionLogCloseoutAction")}</dt>
                    <dd>{queue.action}</dd>
                  </div>
                  <div>
                    <dt>{t("support.actionLogCloseoutPayload")}</dt>
                    <dd>
                      <code>{queue.payload}</code>
                    </dd>
                  </div>
                </dl>
                <div className="support-action-log-closeout-links">
                  <a href={queue.href}>{t("support.actionLogCloseoutJson")}</a>
                  <a href={queue.markdownHref}>
                    {t("support.actionLogCloseoutMarkdown")}
                  </a>
                  <a href={queue.csvHref}>
                    {t("support.actionLogCloseoutCsv")}
                  </a>
                </div>
              </article>
            ))}
          </div>
        </div>
        <div
          className="support-action-log-closeout-manifest"
          data-contract-marker="support-closeout-reconciliation-board"
        >
          <div>
            <h3>{t("support.closeoutReconciliationTitle")}</h3>
            <p>{t("support.closeoutReconciliationBody")}</p>
          </div>
          <div className="support-action-log-closeout-grid">
            {supportCloseoutReconciliationQueues(t).map((queue) => (
              <article key={queue.status}>
                <span>{queue.label}</span>
                <strong>{queue.title}</strong>
                <p>{queue.body}</p>
                <dl>
                  <div>
                    <dt>{t("support.closeoutReconciliationStatus")}</dt>
                    <dd>{queue.status}</dd>
                  </div>
                  <div>
                    <dt>{t("support.closeoutReconciliationDecision")}</dt>
                    <dd>{queue.decision}</dd>
                  </div>
                  <div>
                    <dt>{t("support.closeoutReconciliationControl")}</dt>
                    <dd>
                      <code>{queue.control}</code>
                    </dd>
                  </div>
                </dl>
                <div className="support-action-log-closeout-links">
                  <a href={queue.href}>
                    {t("support.closeoutReconciliationJson")}
                  </a>
                  <a href={queue.markdownHref}>
                    {t("support.closeoutReconciliationMarkdown")}
                  </a>
                  <a href={queue.csvHref}>
                    {t("support.closeoutReconciliationCsv")}
                  </a>
                </div>
              </article>
            ))}
          </div>
        </div>
        <SupportCloseoutAuditBatchBoard
          controls={closeoutAuditBatchControls}
          t={t}
        />
        <SupportCloseoutBatchHistoryBoard t={t} />
        <SupportCloseoutLogReplayFilterBoard t={t} />
        <SupportApiKeyLimitReadinessDispatchBoard t={t} />
        <SupportApiKeyModelsProbeCloseoutBoard t={t} />
        <SupportApiKeyAuthenticatedSmokeCloseoutBoard t={t} />
        <SupportApiKeyRetryOutcomeBoard t={t} />
        <div
          className="support-action-log-closeout-manifest"
          data-contract-marker="support-ticket-attachment-coverage-receipt-filter-board"
        >
          <div>
            <h3>{t("support.ticketCoverageReceiptFilterTitle")}</h3>
            <p>{t("support.ticketCoverageReceiptFilterBody")}</p>
          </div>
          <div className="support-action-log-closeout-grid">
            {supportTicketAttachmentCoverageReceiptQueues(t).map((queue) => (
              <article
                data-support-ticket-attachment-coverage-receipt-filter={
                  queue.appliedStatus
                }
                key={queue.appliedStatus}
              >
                <span>{queue.label}</span>
                <strong>{queue.title}</strong>
                <p>{queue.body}</p>
                <dl>
                  <div>
                    <dt>{t("support.ticketCoverageReceiptFilterAction")}</dt>
                    <dd>{queue.actionType}</dd>
                  </div>
                  <div>
                    <dt>{t("support.ticketCoverageReceiptFilterStatus")}</dt>
                    <dd>{queue.appliedStatus}</dd>
                  </div>
                  <div>
                    <dt>{t("support.ticketCoverageReceiptFilterEvidence")}</dt>
                    <dd>
                      <code>{queue.evidence}</code>
                    </dd>
                  </div>
                </dl>
                <div className="support-action-log-closeout-links">
                  <a
                    data-support-ticket-attachment-coverage-receipt-export="json"
                    href={queue.href}
                  >
                    {t("support.ticketCoverageReceiptFilterJson")}
                  </a>
                  <a
                    data-support-ticket-attachment-coverage-receipt-export="markdown"
                    href={queue.markdownHref}
                  >
                    {t("support.ticketCoverageReceiptFilterMarkdown")}
                  </a>
                  <a
                    data-support-ticket-attachment-coverage-receipt-export="csv"
                    href={queue.csvHref}
                  >
                    {t("support.ticketCoverageReceiptFilterCsv")}
                  </a>
                </div>
              </article>
            ))}
          </div>
        </div>
        <SupportTicketReplayReceiptEvidenceBoard t={t} />
        <div
          className="support-closeout-execution-panel"
          data-contract-marker="support-closeout-execution-controls"
        >
          <div>
            <h3>{t("support.closeoutExecutionTitle")}</h3>
            <p>{t("support.closeoutExecutionBody")}</p>
          </div>
          <div className="support-closeout-execution-grid">
            {closeoutExecutionControls.map((control) => (
              <article
                data-execution-control={control.status}
                key={control.status}
              >
                <div className="support-closeout-execution-heading">
                  <span>{control.label}</span>
                  <strong>{control.title}</strong>
                </div>
                <p>{control.body}</p>
                <dl>
                  <div>
                    <dt>{t("support.closeoutExecutionDecision")}</dt>
                    <dd>{control.decision}</dd>
                  </div>
                  <div>
                    <dt>{t("support.closeoutExecutionAllowed")}</dt>
                    <dd>
                      <code>{control.allowed}</code>
                    </dd>
                  </div>
                  <div>
                    <dt>{t("support.closeoutExecutionPayload")}</dt>
                    <dd>
                      <code>{control.payload}</code>
                    </dd>
                  </div>
                  <div>
                    <dt>{t("support.closeoutExecutionEvidence")}</dt>
                    <dd>
                      <code>{control.evidence}</code>
                    </dd>
                  </div>
                </dl>
                <div className="support-closeout-execution-links">
                  <a href={control.reconciliationHref}>
                    {t("support.closeoutExecutionRefresh")}
                  </a>
                  <a href={control.receiptHref}>
                    {t("support.closeoutExecutionReceipt")}
                  </a>
                  <a href={control.actionLogHref}>
                    {t("support.closeoutExecutionActionLog")}
                  </a>
                  <a href={control.markdownHref}>
                    {t("support.closeoutExecutionMarkdown")}
                  </a>
                </div>
              </article>
            ))}
          </div>
          <SupportCloseoutPostConsole
            controls={closeoutExecutionControls}
            t={t}
          />
        </div>
        <div
          className="support-closeout-execution-panel"
          data-contract-marker="support-operator-execution-receipt-evidence-board"
        >
          <div>
            <h3>{t("support.operatorExecutionReceiptEvidenceTitle")}</h3>
            <p>{t("support.operatorExecutionReceiptEvidenceBody")}</p>
          </div>
          <div className="support-closeout-execution-grid">
            {supportOperatorExecutionReceiptEvidence(t).map((item) => (
              <article
                data-operator-execution-receipt-evidence={item.evidenceType}
                key={item.evidenceType}
              >
                <div className="support-closeout-execution-heading">
                  <span>{item.label}</span>
                  <strong>{item.title}</strong>
                </div>
                <p>{item.body}</p>
                <dl>
                  <div>
                    <dt>
                      {t("support.operatorExecutionReceiptEvidenceField")}
                    </dt>
                    <dd>
                      <code>{item.field}</code>
                    </dd>
                  </div>
                  <div>
                    <dt>{t("support.operatorExecutionReceiptEvidenceUse")}</dt>
                    <dd>{item.operatorUse}</dd>
                  </div>
                  <div>
                    <dt>
                      {t("support.operatorExecutionReceiptEvidenceAcceptance")}
                    </dt>
                    <dd>
                      <code>{item.acceptance}</code>
                    </dd>
                  </div>
                </dl>
                <div className="support-closeout-execution-links">
                  <a href={item.jsonHref}>
                    {t("support.operatorExecutionReceiptEvidenceJson")}
                  </a>
                  <a href={item.markdownHref}>
                    {t("support.operatorExecutionReceiptEvidenceMarkdown")}
                  </a>
                  <a href={item.csvHref}>
                    {t("support.operatorExecutionReceiptEvidenceCsv")}
                  </a>
                </div>
              </article>
            ))}
          </div>
          <SupportOperatorExecutionReceiptRowsBoard t={t} />
        </div>
        <div className="support-receipt-queue-manifest">
          <div>
            <h3>{t("support.receiptQueueManifestTitle")}</h3>
            <p>{t("support.receiptQueueManifestBody")}</p>
          </div>
          <div className="support-receipt-queue-grid">
            {supportReceiptQueues(t).map((queue) => (
              <article key={queue.title}>
                <span>{queue.label}</span>
                <strong>{queue.title}</strong>
                <p>{queue.body}</p>
                <dl>
                  <div>
                    <dt>{t("support.receiptQueueAction")}</dt>
                    <dd>{queue.action}</dd>
                  </div>
                  <div>
                    <dt>{t("support.receiptQueueEvidence")}</dt>
                    <dd>{queue.evidence}</dd>
                  </div>
                </dl>
                <div className="support-receipt-queue-links">
                  <a href={queue.href}>{t("support.receiptQueueJson")}</a>
                  <a href={queue.csvHref}>{t("support.receiptQueueCsv")}</a>
                  <a href={queue.ticketHref}>
                    {t("support.receiptQueueTicket")}
                  </a>
                  <a href={queue.reportHref}>
                    {t("support.receiptQueueReport")}
                  </a>
                </div>
              </article>
            ))}
          </div>
        </div>
        <div className="support-paid-usage-queue-manifest">
          <div>
            <h3>{t("support.paidUsageQueueManifestTitle")}</h3>
            <p>{t("support.paidUsageQueueManifestBody")}</p>
          </div>
          <section className="support-paid-usage-active-queue">
            <div>
              <span>{t("support.paidUsageActiveQueue")}</span>
              <strong>{t("support.paidUsageAllQueues")}</strong>
              <p>{t("support.paidUsageAllQueuesBody")}</p>
            </div>
            <dl>
              <div>
                <dt>{t("support.paidUsageQueueAction")}</dt>
                <dd>all</dd>
              </div>
              <div>
                <dt>{t("support.paidUsageQueueReason")}</dt>
                <dd>all</dd>
              </div>
            </dl>
            <div className="support-paid-usage-queue-links">
              <a href="/api/billing/alerts?severity=warning&follow_up=true&support_action=all&limit=50&offset=0">
                {t("support.paidUsageQueueJson")}
              </a>
              <a href="/api/billing/alerts?severity=warning&follow_up=true&support_action=all&limit=50&offset=0&format=csv">
                {t("support.paidUsageQueueCsv")}
              </a>
              <a href="/api/billing/investigation?severity=warning&escalation=follow_up&support_action=all&limit=10&format=markdown">
                {t("support.paidUsageQueueReport")}
              </a>
            </div>
          </section>
          <div className="support-paid-usage-queue-grid">
            {supportPaidUsageQueues(t).map((queue) => (
              <article key={queue.title}>
                <span>{queue.label}</span>
                <strong>{queue.title}</strong>
                <p>{queue.body}</p>
                <dl>
                  <div>
                    <dt>{t("support.paidUsageQueueAction")}</dt>
                    <dd>{queue.action}</dd>
                  </div>
                  <div>
                    <dt>{t("support.paidUsageQueueReason")}</dt>
                    <dd>{queue.reason}</dd>
                  </div>
                </dl>
                <div className="support-paid-usage-queue-links">
                  <a href={queue.href}>{t("support.paidUsageQueueJson")}</a>
                  <a href={queue.csvHref}>{t("support.paidUsageQueueCsv")}</a>
                  <a href={queue.reportHref}>
                    {t("support.paidUsageQueueReport")}
                  </a>
                </div>
              </article>
            ))}
          </div>
        </div>
        <div className="support-key-queue-manifest">
          <div>
            <h3>{t("support.keyQueueManifestTitle")}</h3>
            <p>{t("support.keyQueueManifestBody")}</p>
          </div>
          <div className="support-key-queue-grid">
            {supportKeyRiskQueues(t).map((queue) => (
              <article key={queue.reason}>
                <span>{queue.label}</span>
                <strong>{queue.title}</strong>
                <p>{queue.body}</p>
                <dl>
                  <div>
                    <dt>{t("support.paidUsageQueueAction")}</dt>
                    <dd>{queue.action}</dd>
                  </div>
                  <div>
                    <dt>{t("support.paidUsageQueueReason")}</dt>
                    <dd>{queue.reason}</dd>
                  </div>
                  <div>
                    <dt>{t("support.keyQueueRemediationDryRun")}</dt>
                    <dd>
                      <code>{queue.remediationPlanEndpoint}</code>
                      <br />
                      <code>{queue.remediationEndpoint}</code>
                    </dd>
                  </div>
                  <div>
                    <dt>{t("support.keyQueueOperatorApproval")}</dt>
                    <dd>
                      <code>operator_approval</code>
                      <br />
                      {t("support.keyQueueOperatorApprovalBody")}
                    </dd>
                  </div>
                  <div>
                    <dt>{t("support.keyQueueApprovalReceipt")}</dt>
                    <dd>
                      <code>approval_receipt_href</code>
                      <br />
                      {t("support.keyQueueApprovalReceiptBody")}
                    </dd>
                  </div>
                  <div>
                    <dt>{t("support.keyQueueReceiptClosure")}</dt>
                    <dd>
                      <code>remediation_receipt_closure</code>
                      <br />
                      {t("support.keyQueueReceiptClosureBody")}
                    </dd>
                  </div>
                  <div>
                    <dt>{t("support.keyQueueClosureAction")}</dt>
                    <dd>
                      <code>remediation_closure_action</code>
                      <br />
                      {t("support.keyQueueClosureActionBody")}
                    </dd>
                  </div>
                </dl>
                <div className="support-key-queue-links">
                  <a href={queue.dashboardHref}>
                    {t("support.keyQueueDashboard")}
                  </a>
                  <a href={queue.apiReferenceHref}>
                    {t("support.keyQueueRemediationDryRun")}
                  </a>
                  <a href={queue.remediationPlanHref}>
                    {t("support.keyQueueRemediationPlan")}
                  </a>
                  <a href={queue.remediationNextInputHref}>
                    {t("support.keyQueueRemediationNextInput")}
                  </a>
                  <a href={queue.approvalReceiptHref}>
                    {t("support.keyQueueApprovalReceipt")}
                  </a>
                  <a href={queue.keyRiskHref}>
                    {t("support.paidUsageQueueJson")}
                  </a>
                  <a href={queue.ticketHref}>{t("support.keyQueueTicket")}</a>
                  <a href={queue.csvHref}>{t("support.paidUsageQueueCsv")}</a>
                  <a href={queue.reportHref}>
                    {t("support.paidUsageQueueReport")}
                  </a>
                </div>
                <div className="support-key-queue-recent-events">
                  <span>{t("support.keyQueueRecentEvents")}</span>
                  <p>{t("support.keyQueueRecentEventsBody")}</p>
                  <div>
                    {queue.recentEvents.map((event) => (
                      <a href={event.href} key={event.action}>
                        <code>{event.source}</code>
                        {event.label}
                      </a>
                    ))}
                  </div>
                </div>
              </article>
            ))}
          </div>
        </div>
        <div className="support-runtime-guardrail-manifest">
          <div>
            <h3>{t("support.runtimeGuardrailEvidenceTitle")}</h3>
            <p>{t("support.runtimeGuardrailEvidenceBody")}</p>
          </div>
          <div
            className="support-runtime-guardrail-grid"
            data-contract-marker="support-runtime-guardrail-evidence"
          >
            {supportRuntimeGuardrailEvidence(t).map((queue) => (
              <article key={queue.code}>
                <span>{queue.label}</span>
                <strong>{queue.title}</strong>
                <p>{queue.body}</p>
                <dl>
                  <div>
                    <dt>{t("support.runtimeGuardrailCode")}</dt>
                    <dd>{queue.code}</dd>
                  </div>
                  <div>
                    <dt>{t("support.runtimeGuardrailAction")}</dt>
                    <dd>{queue.action}</dd>
                  </div>
                </dl>
                <div className="support-runtime-guardrail-links">
                  <a href={queue.href}>
                    {t("support.runtimeGuardrailJsonQueue")}
                  </a>
                  <a href={queue.csvHref}>
                    {t("support.runtimeGuardrailCsvQueue")}
                  </a>
                  <a href={queue.ticketHref}>
                    {t("support.runtimeGuardrailTicketDraft")}
                  </a>
                  <a href={queue.activityHref}>
                    {t("support.runtimeGuardrailActivityQueue")}
                  </a>
                  <a href={queue.reportHref}>
                    {t("support.runtimeGuardrailMarkdownReport")}
                  </a>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="support-routing-triage">
        <div>
          <p className="eyebrow">{t("support.routingEyebrow")}</p>
          <h2>{t("support.routingTitle")}</h2>
          <p>{t("support.routingBody")}</p>
        </div>
        <div className="support-diagnostic-grid">
          {routeSimulationSnapshots.map((snapshot) => (
            <article key={snapshot.name}>
              <code>{snapshot.name}</code>
              <p>{snapshot.description}</p>
            </article>
          ))}
        </div>
        <div className="support-diagnostic-grid">
          {routeDiagnosticHeaders.map((header) => (
            <article key={header.name}>
              <code>{header.name}</code>
              <p>{header.description}</p>
            </article>
          ))}
        </div>
        <div className="support-reason-grid">
          {localizedRouteFilterReasons.map((reason) => (
            <article key={reason.code}>
              <code>{reason.code}</code>
              <strong>{reason.label}</strong>
              <p>{reason.action}</p>
              <p className="support-reason-example">
                <strong>{t("support.routingExample")}</strong> {reason.example}
              </p>
            </article>
          ))}
        </div>
      </section>
    </main>
  );
}

const routeSimulationSnapshots = [
  {
    description:
      "Per-route input/output price snapshot plus max_price rejection details for support and SDK tooling.",
    name: "pricing",
  },
  {
    description:
      "Measured or missing telemetry source with latency, throughput, and uptime values used by the simulator.",
    name: "routing_signals",
  },
  {
    description:
      "Copyable Dashboard report section that joins selected route, policy outcome, pricing, telemetry, and filtered candidates.",
    name: "Dashboard Copy diagnosis",
  },
];

type SupportCloseoutExecutionControl = ReturnType<
  typeof supportCloseoutExecutionControls
>[number];

type SupportCloseoutAuditBatchControl = ReturnType<
  typeof supportCloseoutAuditBatchControls
>[number];

type SupportCloseoutBatchSubmitReceipt = {
  action: string | null;
  blockedCount: number;
  childReceipts: Array<{
    actionLogId: string;
    appliedStatus: string | null;
    blockedReasons: Array<string>;
    closeoutAction: string | null;
    closeoutStatus: string | null;
    id: string;
  }>;
  id: string | null;
  leadDecision: string | null;
  nextOperatorStep: string | null;
  recordedCount: number;
  requestedCount: number;
  selectedActionLogIds: Array<string>;
  selectedReceiptIds: Array<string>;
  skipped: Array<{
    actionLogId: string;
    closeoutReceiptId: string;
    reason: string;
    reconciliationStatus: string;
  }>;
  skippedCount: number;
  status: "blocked" | "error" | "recorded";
};

type SupportCloseoutBatchHistoryRow = {
  batchId: string;
  blockedCount: number;
  childAppliedStatuses: Array<string>;
  childCloseoutStatuses: Array<string>;
  childReceiptHrefs: Array<string>;
  childReceiptIds: Array<string>;
  closeTicketAllowedCount: number;
  createdAt: string | null;
  evidenceHrefs: Array<string>;
  leadDecision: string | null;
  nextOperatorStep: string | null;
  recordedCount: number;
  replayAuditStatus: string | null;
  replayBlockedCount: number;
  replayedSourceReceiptIds: Array<string>;
  replayRecordedCount: number;
  requestedCount: number;
  selectedActionLogIds: Array<string>;
  selectedReceiptIds: Array<string>;
  skippedCount: number;
  unresolvedBlockedReceiptIds: Array<string>;
};

type SupportCloseoutBatchHistoryReplayResult = {
  actionLogId: string;
  appliedStatus: string | null;
  blockedReasons: Array<string>;
  closeoutAction: string;
  closeoutReceiptHref: string | null;
  closeoutReceiptId: string | null;
  closeoutStatus: string;
  evidenceHrefs: Array<string>;
  status: "blocked" | "error" | "recorded";
};

type SupportCloseoutReplayHandoffResult = {
  appliedStatus: string | null;
  blockedReasons: Array<string>;
  closeoutDecision: string | null;
  durableEntryHrefs: Array<string>;
  durableEntryIds: Array<string>;
  receiptId: string | null;
  replayAuditStatus: string | null;
  sourceBatchId: string;
  status: "blocked" | "error" | "recorded";
};

type SupportCloseoutLogReplayRow = {
  closeoutAction: string | null;
  closeoutReceiptHref: string | null;
  closeoutStatus: string | null;
  createdAt: string | null;
  closureVerification: {
    closeoutLogFilterHref: string | null;
    externalTicketAction: string | null;
    readyForExternalClose: boolean;
    verificationStatus: string | null;
  } | null;
  externalTicketActionPacket: {
    action: string | null;
    allowed: boolean;
    evidenceHrefs: Array<string>;
    noteTemplate: string | null;
    readyForExternalClose: boolean;
    ticketState: string | null;
    verificationStatus: string | null;
  } | null;
  finalAuditGateReceiptId: string | null;
  finalAuditGateStatus: string | null;
  finalHandoffReceiptId: string | null;
  finalTicketDecision: string | null;
  finalTicketState: string | null;
  id: string;
  nextOperatorStep: string | null;
  replayAuditStatus: string | null;
  replayHandoffDecision: string | null;
  sourceBatchId: string | null;
  sourceChildReceiptIds: Array<string>;
  sourceCloseoutLogEntryIds: Array<string>;
};

type SupportApiKeyRetryOutcomeRow = {
  actionLogHref: string;
  applyStatus: string | null;
  createdAt: string | null;
  evidenceHrefs: Array<string>;
  id: string;
  nextOperatorStep: string | null;
  operatorSteps: Array<string>;
  queueName: string | null;
  retryAllowed: boolean;
  retryEndpoint: string | null;
  retryRecommendedAction: string | null;
  userMessage: string | null;
};

type SupportApiKeyRetryOutcomeSubmitResult = {
  actionLogId: string | null;
  appliedStatus: string | null;
  blockedReasons: Array<string>;
  closeTicketAllowed: boolean | null;
  closeoutStatus: string | null;
  nextOperatorStep: string | null;
  receiptActionLogHref: string | null;
  receiptActionLogId: string | null;
  retryCloseoutAction: SupportApiKeyRetryOutcomeCloseoutAction | null;
  retryAction: string | null;
  retryOutcome: string | null;
  sourceActionLogHref: string | null;
  status: "blocked" | "error" | "recorded";
  ticketHandoff: string;
};

type SupportApiKeyModelsProbeCloseoutRow = {
  actionLogHref: string;
  closeTicketAllowed: boolean | null;
  closeoutAction: SupportApiKeyRetryOutcomeCloseoutAction | null;
  closeoutStatus: string | null;
  createdAt: string | null;
  evidenceHrefs: Array<string>;
  id: string;
  nextOperatorStep: string | null;
  probeOk: boolean | null;
  probeStatus: number | null;
};

type SupportApiKeyAuthenticatedSmokeCloseoutRow = {
  actionLogHref: string;
  closeTicketAllowed: boolean | null;
  closeoutAction: SupportApiKeyRetryOutcomeCloseoutAction | null;
  closeoutStatus: string | null;
  createdAt: string | null;
  evidenceHrefs: Array<string>;
  id: string;
  missingSteps: Array<string>;
  nextOperatorStep: string | null;
  redactedFieldPaths: Array<string>;
  smokeStatus: string | null;
};

type SupportApiKeyAuthenticatedSmokeRedactionReviewPack = {
  closeoutBatchRequest: {
    body: Record<string, unknown> | null;
    followupExportHrefs: {
      closeoutLog: string | null;
      closeoutReconciliation: string | null;
      redactionReview: string | null;
    };
    nextOperatorStep: string | null;
    postBatchReconciliationExpectation: {
      expectedAuditGapCount: number;
      expectedCloseReadyCount: number;
      expectedEvidenceGapCount: number;
      expectedOperatorDecision: string | null;
      expectedReconciliationStatus: string | null;
      expectedReplayBlockedCount: number;
      nextOperatorStep: string | null;
      requiredSummaryFields: Array<string>;
      selectedActionLogIds: Array<string>;
      verificationHref: string | null;
    } | null;
    postBatchHandoff: {
      expectedAuditGapCount: number;
      expectedCloseReadyCount: number;
      expectedEvidenceGapCount: number;
      expectedReplayBlockedCount: number;
      handoffText: string | null;
      nextOperatorStep: string | null;
      selectedActionLogIds: Array<string>;
      verificationRequest: {
        expectedSummary: {
          auditAttachmentRequired: number;
          blockedNeedsReplay: number;
          closeReady: number;
          evidenceAttachmentRequired: number;
        };
        href: string | null;
        method: string | null;
      } | null;
      verificationHref: string | null;
      verificationGate: {
        failedStatus: string | null;
        failureConditions: Array<string>;
        passCondition: string | null;
        passedStatus: string | null;
        readyToVerify: boolean | null;
        requiredSummaryMatch: {
          auditAttachmentRequired: number;
          blockedNeedsReplay: number;
          closeReady: number;
          evidenceAttachmentRequired: number;
        };
      } | null;
    } | null;
    ready: boolean;
    selectedActionLogIds: Array<string>;
    selectedCount: number;
  } | null;
  exportHrefs: {
    csv: string | null;
    json: string | null;
    markdown: string | null;
  };
  reviewItems: Array<{
    actionLogId: string;
    closeTicketAllowed: boolean;
    closeoutStatus: string | null;
    operatorDecision: string | null;
    productionLaunchAllowed: boolean;
    productionLaunchStatus: string | null;
    redactedFieldCount: number;
    redactionStatus: string | null;
  }>;
  summary: {
    cleanEntries: number;
    closeReadyEntries: number;
    productionLaunchBlockedEntries: number;
    productionLaunchReadyEntries: number;
    redactedEntries: number;
    reviewRequiredEntries: number;
    totalEntries: number;
  };
};

type SupportApiKeyAuthenticatedSmokeProductionLaunchReviewPack = {
  exportHrefs: {
    blockedQueue: string | null;
    csv: string | null;
    json: string | null;
    markdown: string | null;
    readyQueue: string | null;
    redactionReview: string | null;
  };
  followup: {
    blockedActionLogIds: Array<string>;
    nextOperatorStep: string | null;
    readyToAttachActionLogIds: Array<string>;
  };
  reviewItems: Array<{
    actionLogId: string;
    blockerCodes: Array<string>;
    closeTicketAllowed: boolean;
    closeoutReconciliationHref: string | null;
    closeoutRequestBody: Record<string, unknown> | null;
    closeoutStatus: string | null;
    evidenceHrefs: Array<string>;
    launchEvidenceAllowed: boolean;
    missingRequiredEvidenceHrefs: Array<string>;
    nextOperatorStep: string | null;
    operatorDecision: string | null;
    productionLaunchStatus: string | null;
    redactionStatus: string | null;
    requiredEvidenceHrefs: Array<string>;
  }>;
  summary: {
    closeReadyEntries: number;
    launchEvidenceAllowedEntries: number;
    missingAuditVerificationBlockers: number;
    missingRequiredEvidenceBlockers: number;
    notApplicableEntries: number;
    notReadyForLaunchEntries: number;
    readyForLaunchEntries: number;
    redactedSecretBlockers: number;
    totalEntries: number;
    uniqueBlockerCodes: Array<string>;
    uniqueRequiredEvidenceHrefs: Array<string>;
  };
};

type SupportApiKeyAuthenticatedSmokePostBatchExpectation = NonNullable<
  NonNullable<
    SupportApiKeyAuthenticatedSmokeRedactionReviewPack["closeoutBatchRequest"]
  >["postBatchReconciliationExpectation"]
>;

type SupportApiKeyAuthenticatedSmokePostBatchClientGate = {
  failedConditions: Array<string>;
  passed: boolean | null;
  status: "failed" | "not_configured" | "passed" | "pending";
};

type SupportApiKeyLimitReadinessDispatchPack = {
  closeoutRequestPack: {
    body: Record<string, unknown> | null;
    needsRemediationActionLogIds: Array<string>;
    nextOperatorStep: string | null;
    ready: boolean;
    readyToCloseActionLogIds: Array<string>;
  };
  exportHrefs: {
    csv: string | null;
    json: string | null;
    markdown: string | null;
    remediationAudit: string | null;
    remediationPreview: string | null;
  };
  remediationRequestPack: {
    auditVerificationHref: string | null;
    dryRunBody: Record<string, unknown> | null;
    nextOperatorStep: string | null;
    previewHref: string | null;
    ready: boolean;
    reviewedApplyBody: Record<string, unknown> | null;
  };
  reviewItems: Array<{
    closeoutStatus: string | null;
    id: string;
    nextOperatorStep: string | null;
    operatorDecision: string | null;
    reviewStatus: string | null;
    riskCodes: Array<string>;
  }>;
  summary: {
    clearEntries: number;
    needsRemediationEntries: number;
    reviewRequiredEntries: number;
    totalEntries: number;
    uniqueRiskCodes: Array<string>;
  };
};

type SupportApiKeyLimitReadinessDispatchReceipt = {
  applyStatus: string | null;
  auditHref: string | null;
  blockedReasons: Array<string>;
  clearCount: number;
  closeoutHref: string | null;
  closeoutStatus: string | null;
  closeTicketAllowed: boolean | null;
  dispatchReady: boolean;
  nextOperatorStep: string | null;
  previewHref: string | null;
  readyWorkItems: Array<string>;
  remediationCount: number;
  executionGate: {
    auditVerificationRequired: boolean;
    blockedUntil: Array<string>;
    clearCloseoutReady: boolean;
    remediationApprovalRequired: boolean;
    ticketCloseAllowedNow: boolean;
  };
  status: "blocked" | "error" | "recorded";
  supportActionLogHref: string | null;
};

type SupportApiKeyRetryOutcomeCloseoutAction = {
  action: string | null;
  allowed: boolean;
  body: Record<string, unknown> | null;
  closeTicketAllowed: boolean | null;
  closeoutStatus: string | null;
  href: string | null;
  method: string;
  nextOperatorStep: string | null;
};

type SupportApiKeyRetryOutcomeCloseoutResult = {
  appliedStatus: string | null;
  blockedReasons: Array<string>;
  closeoutReceiptHref: string | null;
  durableEntryIds: Array<string>;
  receiptId: string | null;
  status: "blocked" | "error" | "recorded";
};

type SupportTicketReplayReceiptEvidenceSection = {
  evidenceHrefs: Array<string>;
  nextOperatorStep: string | null;
  receiptCount: number;
  recommendedTicketAction: string | null;
  sourceBatchIds: Array<string>;
  sourceChildReceiptIds: Array<string>;
};

type SupportTicketReplayReceiptEvidencePackage = {
  closeTicketReceiptCount: number;
  closeTicketReceipts: SupportTicketReplayReceiptEvidenceSection;
  holdTicketReceiptCount: number;
  holdTicketReceipts: SupportTicketReplayReceiptEvidenceSection;
  sourceBatchIds: Array<string>;
  sourceChildReceiptIds: Array<string>;
};

type SupportTicketReplayReceiptActionItem = {
  actionStatus: string | null;
  evidenceHrefs: Array<string>;
  executionReady: boolean;
  nextOperatorStep: string | null;
  operatorNote: string | null;
  persistedReceiptStatus: {
    blockedReasons: Array<string>;
    closeTicketAllowedCount: number;
    durableCloseoutLogEntryIds: Array<string>;
    durableEntryCount: number;
    lastRecordedAt: string | null;
    latestAppliedStatus: "blocked" | "recorded" | "not_recorded";
    latestBlockedReceiptHref: string | null;
    latestReceiptHref: string | null;
    latestRecordedReceiptHref: string | null;
    nextOperatorStep: string | null;
    receiptHrefs: Array<string>;
  };
  rank: number;
  receiptCount: number;
  recommendedTicketAction: string | null;
  replayHandoffDecision: "close_ticket" | "hold_ticket";
  requestBody: Record<string, unknown> | null;
  requestHref: string | null;
  requestMethod: string | null;
  sourceBatchIds: Array<string>;
  sourceChildReceiptIds: Array<string>;
};

type SupportTicketReplayReceiptActionPack = {
  blockedActions: number;
  closeTicketActions: number;
  durableReceiptEntries: number;
  executionReadyActions: number;
  holdTicketActions: number;
  items: Array<SupportTicketReplayReceiptActionItem>;
  nextOperatorStep: string | null;
  persistedBlockedActions: number;
  persistedNotRecordedActions: number;
  persistedRecordedActions: number;
  sourceBatchIds: Array<string>;
  sourceChildReceiptIds: Array<string>;
  totalActions: number;
};

type SupportTicketReplayReceiptActionSubmitResult = {
  appliedStatus: string | null;
  blockedReasons: Array<string>;
  closeoutReceiptHref: string | null;
  decision: "close_ticket" | "hold_ticket";
  durableEntryIds: Array<string>;
  receiptId: string | null;
};

type SupportTicketFinalHandoffItem = {
  closeTicketAllowed: boolean;
  evidenceHrefs: Array<string>;
  finalTicketDecision: "close_ticket" | "hold_ticket";
  nextOperatorStep: string | null;
  operatorNote: string | null;
  rank: number;
  requestBody: Record<string, unknown> | null;
  requestHref: string | null;
  requestMethod: string | null;
  sourceBatchIds: Array<string>;
  sourceChildReceiptIds: Array<string>;
};

type SupportTicketFinalHandoffPack = {
  closeTicketItems: number;
  holdTicketItems: number;
  items: Array<SupportTicketFinalHandoffItem>;
  nextOperatorStep: string | null;
  readyItems: number;
  totalItems: number;
};

type SupportTicketFinalHandoffApplyResult = {
  appliedStatus: string | null;
  blockedReasons: Array<string>;
  closeoutReceiptHrefs: Array<string>;
  decision: "close_ticket" | "hold_ticket";
  durableEntryIds: Array<string>;
  receiptId: string | null;
  ticketState: string | null;
};

type SupportTicketFinalTimelineEvent = {
  appliedStatus: string | null;
  closeoutReceiptHref: string | null;
  createdAt: string | null;
  evidenceHrefs: Array<string>;
  finalHandoffReceiptId: string | null;
  finalTicketDecision: string | null;
  finalTicketState: string | null;
  id: string;
  operatorNote: string | null;
  phase: string | null;
  replayHandoffDecision: string | null;
  sourceBatchId: string | null;
};

type SupportTicketFinalTimelineReceiptDrilldown = {
  attachmentCoverageRequestBody: Record<string, unknown> | null;
  attachmentPackCsvHref: string | null;
  attachmentPackHref: string | null;
  attachmentPackMarkdownHref: string | null;
  csvHref: string | null;
  eventCount: number;
  finalHandoffReceiptId: string;
  href: string;
  markdownHref: string | null;
};

type SupportTicketFinalTimelineAttachmentCoverageResult = {
  appliedStatus: string | null;
  blockedReasons: Array<string>;
  durableEntryHrefs: Array<string>;
  durableEntryIds: Array<string>;
  finalHandoffReceiptId: string | null;
  missingAttachmentHrefs: Array<string>;
  receiptId: string | null;
  requiredAttachmentHrefs: Array<string>;
  verifiedAttachmentHrefs: Array<string>;
};

type SupportAttachmentCoverageRepairRequest = {
  allowed: boolean;
  body: Record<string, unknown> | null;
  href: string;
  method: string;
  missingAttachmentHrefs: Array<string>;
  nextOperatorStep: string | null;
  requiredAttachmentHrefs: Array<string>;
  verifiedAttachmentHrefs: Array<string>;
};

type SupportAttachmentCoverageRepairRow = {
  blockedReasons: Array<string>;
  closeoutReceiptHref: string | null;
  finalHandoffReceiptId: string | null;
  id: string;
  repairRequest: SupportAttachmentCoverageRepairRequest | null;
};

type SupportTicketFinalTimelinePack = {
  drilldownViews: {
    receiptHrefs: Array<SupportTicketFinalTimelineReceiptDrilldown>;
  };
  events: Array<SupportTicketFinalTimelineEvent>;
  filters: {
    appliedStatus: string;
    finalHandoffReceiptId: string;
    finalTicketDecision: string;
    finalTicketState: string;
    replayHandoffDecision: string;
  };
  loadedView: string;
  summary: {
    blockedEvents: number;
    closeTicketEvents: number;
    finalApplyEvents: number;
    heldOpenEvents: number;
    totalEvents: number;
  };
};

type SupportTicketFinalAuditPackItem = {
  attachmentPackHrefs: Array<string>;
  closeoutReady: boolean;
  coverageReceiptHrefs: Array<string>;
  coverageStatus: string | null;
  evidenceHrefs: Array<string>;
  finalApplyEventCount: number;
  finalHandoffReceiptId: string;
  finalTicketDecision: string | null;
  finalTicketState: string | null;
  nextOperatorStep: string | null;
  operatorDecision: string | null;
  replayHandoffEventCount: number;
  timelineEventCount: number;
  timelineHrefs: Array<string>;
};

type SupportTicketFinalAuditTicketClosureGate = {
  closeAllowed: boolean;
  coverageRequired: boolean;
  failedConditions: Array<string>;
  gateStatus: string;
  holdRequired: boolean;
  nextOperatorStep: string | null;
  recommendedFinalTicketState: string | null;
  repairRequired: boolean;
};

type SupportTicketExternalBulkResultGate = {
  blockedEntries: number;
  closeAllowed: boolean;
  closeoutLogHref: string | null;
  closedEntries: number;
  gateStatus: string;
  heldOpenEntries: number;
  holdRequired: boolean;
  nextOperatorStep: string | null;
  recordedEntries: number;
  repairRequired: boolean;
  repairRequiredEntries: number;
  resultEntries: number;
};

type SupportTicketFinalAuditGateApplyRequest = {
  body: Record<string, unknown> | null;
  expectedReceiptStatus: string | null;
  href: string;
  method: string;
  nextOperatorStep: string | null;
};

type SupportTicketFinalAuditPack = {
  applyRequest: SupportTicketFinalAuditGateApplyRequest | null;
  auditItems: Array<SupportTicketFinalAuditPackItem>;
  closeReadyReceipts: number;
  externalTicketBulkResultGate: SupportTicketExternalBulkResultGate;
  heldOpenReceipts: number;
  missingCoverageReceipts: number;
  nextOperatorStep: string | null;
  ticketClosureGate: SupportTicketFinalAuditTicketClosureGate;
  totalReceipts: number;
  verifiedCoverageReceipts: number;
};

type SupportTicketFinalAuditGateApplyResult = {
  appliedStatus: string | null;
  blockedReasons: Array<string>;
  closeTicketAllowed: boolean | null;
  closureVerification: {
    closeoutLogFilterHref: string | null;
    externalTicketAction: string | null;
    readyForExternalClose: boolean | null;
    requiredEvidenceHrefs: Array<string>;
    verificationStatus: string | null;
  };
  externalTicketActionPacket: {
    action: string | null;
    allowed: boolean;
    evidenceHrefs: Array<string>;
    noteTemplate: string | null;
    readyForExternalClose: boolean;
    ticketState: string | null;
    verificationStatus: string | null;
  } | null;
  durableEntryHrefs: Array<string>;
  durableEntryIds: Array<string>;
  evidenceHrefs: Array<string>;
  gateStatus: string | null;
  nextOperatorStep: string | null;
  receiptId: string | null;
  ticketState: string | null;
};

type SupportCloseoutAuditSummaryLeadSummary = {
  auditGapReceipts: number;
  blockedReplayReceipts: number;
  closeReadyReceipts: number;
  closeTicketAllowedReceipts: number;
  dryRunReapplyReceipts: number;
  evidenceGapReceipts: number;
  executableControls: number;
  externalTicketActionAllowed: number;
  externalTicketActionAttachBlocked: number;
  externalTicketActionCloseTicket: number;
  externalTicketActionEvidenceHrefs: number;
  externalTicketActionHoldTicket: number;
  externalTicketActionPackets: number;
  externalTicketActionRepairBeforeClose: number;
  finalAuditGateBlocked: number;
  finalAuditGateCoverageRequired: number;
  finalAuditGateEmpty: number;
  finalAuditGateHoldOpen: number;
  finalAuditGateReadyToClose: number;
  finalAuditGateReceipts: number;
  finalAuditGateRepairRequired: number;
  supportLeadReviewRequired: boolean;
  totalReceipts: number;
  uniqueFinalAuditGateReceipts: number;
};

type SupportCloseoutAuditSummaryRowView = {
  actionLogHrefs: Array<string>;
  auditGapEntries: number;
  blockedReceipts: number;
  closeTicketAllowedEntries: number;
  closeoutReceiptHrefs: Array<string>;
  executableControls: number;
  externalTicketActionAllowed: number;
  externalTicketActionAttachBlocked: number;
  externalTicketActionCloseTicket: number;
  externalTicketActionEvidenceHrefs: number;
  externalTicketActionHoldTicket: number;
  externalTicketActionPackets: number;
  externalTicketActionRepairBeforeClose: number;
  finalAuditGateBlocked: number;
  finalAuditGateCoverageRequired: number;
  finalAuditGateEmpty: number;
  finalAuditGateHoldOpen: number;
  finalAuditGateReadyToClose: number;
  finalAuditGateReceiptHrefs: Array<string>;
  finalAuditGateReceipts: number;
  finalAuditGateRepairRequired: number;
  leadDecision: string;
  missingEvidenceEntries: number;
  nextOperatorStep: string | null;
  reconciliationStatus: string;
  recordedReceipts: number;
  sampleExternalTicketNoteTemplates: Array<string>;
  sampleFinalAuditGateReceiptIds: Array<string>;
  sampleReceiptIds: Array<string>;
  totalEntries: number;
};

type SupportCloseoutAuditSummaryExternalTicketBulkHandoffView = {
  actionRows: Array<{
    action: string;
    allowed: boolean;
    evidenceHrefs: Array<string>;
    finalAuditGateReceiptId: string | null;
    nextOperatorStep: string | null;
    rank: number;
    sourceActionLogId: string | null;
    sourceCloseoutLogEntryId: string | null;
    ticketNoteTemplate: string | null;
    ticketState: string | null;
    verificationStatus: string | null;
  }>;
  actionPacketCount: number;
  allowedActionCount: number;
  attachBlockedCount: number;
  closeTicketCount: number;
  evidenceHrefs: Array<string>;
  finalAuditGateReceiptIds: Array<string>;
  handoffText: string;
  holdTicketCount: number;
  nextOperatorStep: string | null;
  repairBeforeCloseCount: number;
  resultReceiptRequestBody: string;
  ticketNoteTemplates: Array<string>;
};

type SupportCloseoutAuditSummaryView = {
  exportHrefs: {
    csv: string | null;
    json: string | null;
    markdown: string | null;
  };
  externalTicketBulkHandoff: SupportCloseoutAuditSummaryExternalTicketBulkHandoffView;
  generatedAt: string | null;
  leadSummary: SupportCloseoutAuditSummaryLeadSummary;
  rows: Array<SupportCloseoutAuditSummaryRowView>;
  sourceReconciliationHref: string | null;
};

function SupportCloseoutAuditBatchBoard({
  controls,
  t,
}: {
  controls: ReadonlyArray<SupportCloseoutAuditBatchControl>;
  t: (key: string) => string;
}) {
  const [appliedStatus, setAppliedStatus] = useState("all");
  const [closeoutStatus, setCloseoutStatus] = useState("all");
  const [finalAuditGateStatus, setFinalAuditGateStatus] = useState("all");
  const [managementKey, setManagementKey] = useState("");
  const [selectedReceiptIds, setSelectedReceiptIds] = useState("");
  const [selectedActionLogIds, setSelectedActionLogIds] = useState("");
  const [evidenceHrefs, setEvidenceHrefs] = useState("");
  const [operatorNote, setOperatorNote] = useState("");
  const [selectAllMatching, setSelectAllMatching] = useState(false);
  const [isSubmittingBatch, setIsSubmittingBatch] = useState(false);
  const [batchReceipt, setBatchReceipt] =
    useState<SupportCloseoutBatchSubmitReceipt | null>(null);
  const [batchError, setBatchError] = useState<string | null>(null);
  const [auditSummary, setAuditSummary] =
    useState<SupportCloseoutAuditSummaryView | null>(null);
  const [auditSummaryError, setAuditSummaryError] = useState<string | null>(
    null,
  );
  const [isLoadingAuditSummary, setIsLoadingAuditSummary] = useState(false);
  const selectedControl =
    controls.find(
      (control) =>
        control.appliedStatus === appliedStatus &&
        control.closeoutStatus === closeoutStatus,
    ) ?? controls[0];

  const filteredHref = buildSupportCloseoutAuditHref({
    appliedStatus,
    closeoutStatus,
    finalAuditGateStatus,
    format: "support-closeout-audit-summary",
  });
  const markdownHref = buildSupportCloseoutAuditHref({
    appliedStatus,
    closeoutStatus,
    finalAuditGateStatus,
    format: "support-closeout-audit-summary-markdown",
  });
  const csvHref = buildSupportCloseoutAuditHref({
    appliedStatus,
    closeoutStatus,
    finalAuditGateStatus,
    format: "support-closeout-audit-summary-csv",
  });
  const hasBatchSelection =
    selectedReceiptIds.trim().length > 0 ||
    selectedActionLogIds.trim().length > 0 ||
    selectAllMatching;
  const canSubmitBatch =
    managementKey.trim().length > 0 &&
    Boolean(selectedControl) &&
    hasBatchSelection &&
    !isSubmittingBatch;
  const canLoadAuditSummary =
    managementKey.trim().length > 0 && !isLoadingAuditSummary;

  async function loadAuditSummary() {
    if (!canLoadAuditSummary) {
      setAuditSummaryError(t("support.closeoutPostRowsMissingKey"));
      return;
    }

    setIsLoadingAuditSummary(true);
    setAuditSummaryError(null);

    try {
      const response = await fetch(filteredHref, {
        headers: {
          Authorization: `Bearer ${managementKey.trim()}`,
        },
      });
      const payload = await response.json().catch(() => null);

      if (!response.ok) {
        throw new Error(readApiMessage(payload) ?? response.statusText);
      }

      setAuditSummary(readSupportCloseoutAuditSummary(payload));
    } catch (caught) {
      setAuditSummary(null);
      setAuditSummaryError(
        caught instanceof Error ? caught.message : String(caught),
      );
    } finally {
      setIsLoadingAuditSummary(false);
    }
  }

  async function submitCloseoutBatch() {
    if (!canSubmitBatch || !selectedControl) {
      return;
    }

    setIsSubmittingBatch(true);
    setBatchError(null);
    setBatchReceipt(null);

    try {
      const response = await fetch("/api/billing/support-tickets", {
        body: JSON.stringify({
          action: "apply_closeout_batch",
          applied_status: selectedControl.appliedStatus,
          closeout_status: selectedControl.closeoutStatus,
          evidence_hrefs: splitEvidenceHrefs(evidenceHrefs),
          lead_decision: selectedControl.decision,
          limit: 25,
          operator_note: operatorNote.trim() || null,
          select_all_matching: selectAllMatching,
          selected_action_log_ids: splitSelectorTokens(selectedActionLogIds),
          selected_receipt_ids: splitSelectorTokens(selectedReceiptIds),
          support_action: "review_budget",
        }),
        headers: {
          Authorization: `Bearer ${managementKey.trim()}`,
          "content-type": "application/json",
        },
        method: "POST",
      });
      const payload = await response.json().catch(() => null);

      if (!payload || typeof payload !== "object") {
        throw new Error(t("support.closeoutBatchInvalidResponse"));
      }

      if (!("object" in payload)) {
        throw new Error(readApiMessage(payload) ?? response.statusText);
      }

      setBatchReceipt(
        readCloseoutBatchSubmitReceipt(
          payload,
          response.ok
            ? "recorded"
            : response.status === 409
              ? "blocked"
              : "error",
        ),
      );
    } catch (caught) {
      setBatchError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setIsSubmittingBatch(false);
    }
  }

  return (
    <div
      className="support-closeout-audit-batch-panel"
      data-contract-marker="support-closeout-audit-batch-controls"
    >
      <div>
        <h3>{t("support.closeoutAuditBatchTitle")}</h3>
        <p>{t("support.closeoutAuditBatchBody")}</p>
      </div>
      <div
        className="support-closeout-audit-filters"
        data-closeout-audit-filter-controls="true"
      >
        <label>
          <span>{t("support.closeoutAuditAppliedStatus")}</span>
          <select
            aria-label={t("support.closeoutAuditAppliedStatus")}
            data-closeout-audit-filter="applied_status"
            onChange={(event) => setAppliedStatus(event.target.value)}
            value={appliedStatus}
          >
            <option value="all">{t("support.closeoutAuditFilterAll")}</option>
            <option value="recorded">
              {t("support.closeoutAuditFilterRecorded")}
            </option>
            <option value="blocked">
              {t("support.closeoutAuditFilterBlocked")}
            </option>
          </select>
        </label>
        <label>
          <span>{t("support.closeoutAuditCloseoutStatus")}</span>
          <select
            aria-label={t("support.closeoutAuditCloseoutStatus")}
            data-closeout-audit-filter="closeout_status"
            onChange={(event) => setCloseoutStatus(event.target.value)}
            value={closeoutStatus}
          >
            <option value="all">{t("support.closeoutAuditFilterAll")}</option>
            <option value="ready_to_close">
              {t("support.closeoutAuditFilterReady")}
            </option>
            <option value="missing_required_evidence">
              {t("support.closeoutAuditFilterEvidence")}
            </option>
            <option value="missing_audit_verification">
              {t("support.closeoutAuditFilterAudit")}
            </option>
            <option value="dry_run_only">
              {t("support.closeoutAuditFilterDryRun")}
            </option>
          </select>
        </label>
        <label>
          <span>{t("support.closeoutLogFinalAuditGateStatus")}</span>
          <select
            aria-label={t("support.closeoutLogFinalAuditGateStatus")}
            data-closeout-audit-filter="final_audit_gate_status"
            onChange={(event) => setFinalAuditGateStatus(event.target.value)}
            value={finalAuditGateStatus}
          >
            <option value="all">{t("support.closeoutAuditFilterAll")}</option>
            <option value="ready_to_close">
              {t("support.closeoutLogFinalAuditGateStatusReady")}
            </option>
            <option value="hold_open">
              {t("support.closeoutLogFinalAuditGateStatusHold")}
            </option>
            <option value="coverage_required">
              {t("support.closeoutLogFinalAuditGateStatusCoverage")}
            </option>
            <option value="repair_required">
              {t("support.closeoutLogFinalAuditGateStatusRepair")}
            </option>
            <option value="empty">
              {t("support.closeoutLogFinalAuditGateStatusEmpty")}
            </option>
          </select>
        </label>
        <div className="support-closeout-audit-links">
          <a data-closeout-audit-export="json" href={filteredHref}>
            {t("support.closeoutAuditJson")}
          </a>
          <a data-closeout-audit-export="markdown" href={markdownHref}>
            {t("support.closeoutAuditMarkdown")}
          </a>
          <a data-closeout-audit-export="csv" href={csvHref}>
            {t("support.closeoutAuditCsv")}
          </a>
        </div>
      </div>
      <div className="support-closeout-audit-preview">
        <span>{t("support.closeoutAuditFilteredQueue")}</span>
        <code data-closeout-audit-filtered-href={filteredHref}>
          {filteredHref}
        </code>
        <p>{selectedControl.body}</p>
      </div>
      <section
        className="support-closeout-audit-summary-panel"
        data-closeout-audit-summary-final-gate-metric="true"
        data-closeout-audit-summary-metrics="true"
        data-closeout-audit-summary-panel="true"
        data-closeout-audit-summary-rows="true"
      >
        <div className="support-closeout-audit-links">
          <button
            data-closeout-audit-summary-load="support-closeout-audit-summary"
            disabled={!canLoadAuditSummary}
            onClick={loadAuditSummary}
            type="button"
          >
            {isLoadingAuditSummary
              ? t("support.closeoutAuditSummaryLoading")
              : t("support.closeoutAuditSummaryLoad")}
          </button>
          {auditSummary?.sourceReconciliationHref ? (
            <a href={auditSummary.sourceReconciliationHref}>
              {t("support.closeoutAuditBatchReconcile")}
            </a>
          ) : null}
        </div>
        {auditSummaryError ? (
          <p data-closeout-audit-summary-error="true">{auditSummaryError}</p>
        ) : null}
        {auditSummary ? (
          <>
            <div
              className="support-closeout-audit-summary-metrics"
              data-closeout-audit-summary-metrics="true"
            >
              {[
                [
                  t("support.closeoutAuditSummaryTotalReceipts"),
                  auditSummary.leadSummary.totalReceipts,
                  "total_receipts",
                ],
                [
                  t("support.closeoutAuditSummaryCloseReady"),
                  auditSummary.leadSummary.closeReadyReceipts,
                  "close_ready_receipts",
                ],
                [
                  t("support.closeoutAuditSummaryBlockedReplay"),
                  auditSummary.leadSummary.blockedReplayReceipts,
                  "blocked_replay_receipts",
                ],
                [
                  t("support.closeoutAuditSummaryFinalGateReceipts"),
                  auditSummary.leadSummary.finalAuditGateReceipts,
                  "final_audit_gate_receipts",
                ],
                [
                  t("support.closeoutAuditSummaryFinalGateReady"),
                  auditSummary.leadSummary.finalAuditGateReadyToClose,
                  "final_audit_gate_ready_to_close",
                ],
                [
                  t("support.closeoutAuditSummaryFinalGateHold"),
                  auditSummary.leadSummary.finalAuditGateHoldOpen,
                  "final_audit_gate_hold_open",
                ],
                [
                  t("support.closeoutAuditSummaryFinalGateCoverage"),
                  auditSummary.leadSummary.finalAuditGateCoverageRequired,
                  "final_audit_gate_coverage_required",
                ],
                [
                  t("support.closeoutAuditSummaryFinalGateRepair"),
                  auditSummary.leadSummary.finalAuditGateRepairRequired,
                  "final_audit_gate_repair_required",
                ],
                [
                  t("support.closeoutAuditSummaryFinalGateEmpty"),
                  auditSummary.leadSummary.finalAuditGateEmpty,
                  "final_audit_gate_empty",
                ],
                [
                  t("support.closeoutAuditSummaryFinalGateBlocked"),
                  auditSummary.leadSummary.finalAuditGateBlocked,
                  "final_audit_gate_blocked",
                ],
                [
                  t("support.externalTicketActionPacket"),
                  auditSummary.leadSummary.externalTicketActionPackets,
                  "external_ticket_action_packets",
                ],
                [
                  t("support.externalTicketReadyForClose"),
                  auditSummary.leadSummary.externalTicketActionCloseTicket,
                  "external_ticket_action_close_ticket",
                ],
                [
                  t("support.closeoutAuditSummaryFinalGateHold"),
                  auditSummary.leadSummary.externalTicketActionHoldTicket,
                  "external_ticket_action_hold_ticket",
                ],
                [
                  t("support.closeoutAuditSummaryFinalGateRepair"),
                  auditSummary.leadSummary
                    .externalTicketActionRepairBeforeClose,
                  "external_ticket_action_repair_before_close",
                ],
                [
                  t("support.closeoutAuditSummaryFinalGateBlocked"),
                  auditSummary.leadSummary.externalTicketActionAttachBlocked,
                  "external_ticket_action_attach_blocked",
                ],
                [
                  t("support.externalTicketEvidenceCount"),
                  auditSummary.leadSummary.externalTicketActionEvidenceHrefs,
                  "external_ticket_action_evidence_hrefs",
                ],
              ].map(([label, value, metric]) => (
                <div
                  data-closeout-audit-summary-final-gate-metric={metric}
                  key={metric}
                >
                  <span>{label}</span>
                  <strong>{value}</strong>
                </div>
              ))}
            </div>
            <section
              className="support-closeout-audit-summary-bulk-handoff"
              data-closeout-audit-summary-external-ticket-bulk-handoff="true"
            >
              <h4>{t("support.externalTicketBulkHandoff")}</h4>
              <dl>
                <div>
                  <dt>{t("support.externalTicketActionPacket")}</dt>
                  <dd>
                    {auditSummary.externalTicketBulkHandoff.actionPacketCount}
                  </dd>
                </div>
                <div>
                  <dt>{t("support.externalTicketReadyForClose")}</dt>
                  <dd>
                    {auditSummary.externalTicketBulkHandoff.closeTicketCount}
                  </dd>
                </div>
                <div>
                  <dt>{t("support.externalTicketEvidenceCount")}</dt>
                  <dd>
                    {
                      auditSummary.externalTicketBulkHandoff.evidenceHrefs
                        .length
                    }
                  </dd>
                </div>
              </dl>
              <textarea
                data-closeout-audit-summary-external-ticket-bulk-handoff-text="true"
                readOnly
                rows={8}
                value={auditSummary.externalTicketBulkHandoff.handoffText}
              />
              {auditSummary.externalTicketBulkHandoff
                .resultReceiptRequestBody ? (
                <textarea
                  data-closeout-audit-summary-external-ticket-result-request="true"
                  readOnly
                  rows={8}
                  value={
                    auditSummary.externalTicketBulkHandoff
                      .resultReceiptRequestBody
                  }
                />
              ) : null}
              {auditSummary.externalTicketBulkHandoff.nextOperatorStep ? (
                <p data-closeout-audit-summary-external-ticket-next-step="true">
                  {auditSummary.externalTicketBulkHandoff.nextOperatorStep}
                </p>
              ) : null}
              {auditSummary.externalTicketBulkHandoff.actionRows.length > 0 ? (
                <div
                  className="support-closeout-audit-summary-action-rows"
                  data-closeout-audit-summary-external-ticket-action-rows="true"
                >
                  {auditSummary.externalTicketBulkHandoff.actionRows.map(
                    (row) => (
                      <article
                        data-closeout-audit-summary-external-ticket-action-row={
                          row.action
                        }
                        key={`${row.rank}:${row.finalAuditGateReceiptId ?? row.action}`}
                      >
                        <span>{row.rank}</span>
                        <strong>{row.action}</strong>
                        <dl>
                          <div>
                            <dt>{t("support.externalTicketState")}</dt>
                            <dd>{row.ticketState ?? "n/a"}</dd>
                          </div>
                          <div>
                            <dt>{t("support.externalTicketEvidenceCount")}</dt>
                            <dd>{row.evidenceHrefs.length}</dd>
                          </div>
                          <div>
                            <dt>{t("support.externalTicketAllowed")}</dt>
                            <dd>{row.allowed ? "yes" : "no"}</dd>
                          </div>
                          <div>
                            <dt>source_action_log_id</dt>
                            <dd>{row.sourceActionLogId ?? "n/a"}</dd>
                          </div>
                          <div>
                            <dt>source_closeout_log_entry_id</dt>
                            <dd>{row.sourceCloseoutLogEntryId ?? "n/a"}</dd>
                          </div>
                        </dl>
                        {row.ticketNoteTemplate ? (
                          <textarea
                            data-closeout-audit-summary-external-ticket-action-row-note="true"
                            readOnly
                            rows={4}
                            value={row.ticketNoteTemplate}
                          />
                        ) : null}
                      </article>
                    ),
                  )}
                </div>
              ) : null}
            </section>
            {auditSummary.rows.length > 0 ? (
              <div
                className="support-closeout-audit-summary-rows"
                data-closeout-audit-summary-rows="true"
              >
                {auditSummary.rows.map((row) => (
                  <article
                    data-closeout-audit-summary-row={row.reconciliationStatus}
                    key={row.reconciliationStatus}
                  >
                    <span>{row.leadDecision}</span>
                    <strong>{row.reconciliationStatus}</strong>
                    <dl>
                      <div>
                        <dt>
                          {t("support.closeoutAuditSummaryTotalReceipts")}
                        </dt>
                        <dd>{row.totalEntries}</dd>
                      </div>
                      <div>
                        <dt>
                          {t("support.closeoutAuditSummaryFinalGateReceipts")}
                        </dt>
                        <dd>{row.finalAuditGateReceipts}</dd>
                      </div>
                      <div>
                        <dt>
                          {t("support.closeoutAuditSummaryFinalGateReady")}
                        </dt>
                        <dd>{row.finalAuditGateReadyToClose}</dd>
                      </div>
                      <div>
                        <dt>
                          {t("support.closeoutAuditSummaryFinalGateHold")}
                        </dt>
                        <dd>{row.finalAuditGateHoldOpen}</dd>
                      </div>
                      <div>
                        <dt>
                          {t("support.closeoutAuditSummaryFinalGateEmpty")}
                        </dt>
                        <dd>{row.finalAuditGateEmpty}</dd>
                      </div>
                      <div>
                        <dt>{t("support.externalTicketActionPacket")}</dt>
                        <dd>{row.externalTicketActionPackets}</dd>
                      </div>
                      <div>
                        <dt>{t("support.externalTicketReadyForClose")}</dt>
                        <dd>{row.externalTicketActionCloseTicket}</dd>
                      </div>
                      <div>
                        <dt>{t("support.externalTicketEvidenceCount")}</dt>
                        <dd>{row.externalTicketActionEvidenceHrefs}</dd>
                      </div>
                    </dl>
                    {row.sampleExternalTicketNoteTemplates.length > 0 ? (
                      <textarea
                        data-closeout-audit-summary-external-ticket-note-template="true"
                        readOnly
                        rows={5}
                        value={row.sampleExternalTicketNoteTemplates.join(
                          "\n\n---\n\n",
                        )}
                      />
                    ) : null}
                    {row.finalAuditGateReceiptHrefs.length > 0 ? (
                      <div
                        className="support-closeout-audit-links"
                        data-closeout-audit-summary-row-gate-hrefs="true"
                      >
                        {row.finalAuditGateReceiptHrefs.map((href) => (
                          <a href={href} key={href}>
                            {href}
                          </a>
                        ))}
                      </div>
                    ) : null}
                    {row.nextOperatorStep ? (
                      <p>{row.nextOperatorStep}</p>
                    ) : null}
                  </article>
                ))}
              </div>
            ) : (
              <p data-closeout-audit-summary-empty="true">
                {t("support.closeoutAuditSummaryEmpty")}
              </p>
            )}
          </>
        ) : null}
      </section>
      <div className="support-closeout-audit-batch-grid">
        {controls.map((control) => (
          <article
            data-closeout-audit-batch-control={control.decision}
            key={control.decision}
          >
            <span>{control.label}</span>
            <strong>{control.title}</strong>
            <p>{control.body}</p>
            <dl>
              <div>
                <dt>{t("support.closeoutAuditLeadDecision")}</dt>
                <dd>{control.decision}</dd>
              </div>
              <div>
                <dt>{t("support.closeoutAuditBatchAction")}</dt>
                <dd>{control.action}</dd>
              </div>
              <div>
                <dt>{t("support.closeoutAuditBatchStatus")}</dt>
                <dd>{control.closeoutStatus}</dd>
              </div>
              <div>
                <dt>{t("support.closeoutAuditBatchEvidence")}</dt>
                <dd>
                  <code>{control.evidence}</code>
                </dd>
              </div>
            </dl>
            <div className="support-closeout-audit-links">
              <a href={control.summaryHref}>
                {t("support.closeoutAuditBatchSummary")}
              </a>
              <a href={control.reconciliationHref}>
                {t("support.closeoutAuditBatchReconcile")}
              </a>
              <a href={control.csvHref}>{t("support.closeoutAuditBatchCsv")}</a>
            </div>
          </article>
        ))}
      </div>
      <section
        className="support-closeout-batch-submit"
        data-closeout-batch-submit-panel="true"
      >
        <div>
          <h4>{t("support.closeoutBatchSubmitTitle")}</h4>
          <p>{t("support.closeoutBatchSubmitBody")}</p>
        </div>
        <div className="support-closeout-batch-submit-grid">
          <label>
            <span>{t("support.closeoutBatchManagementKey")}</span>
            <input
              autoComplete="off"
              onChange={(event) => setManagementKey(event.target.value)}
              placeholder="sk-agw_..."
              type="password"
              value={managementKey}
            />
          </label>
          <label>
            <span>{t("support.closeoutBatchSelectedReceipts")}</span>
            <textarea
              data-closeout-batch-selected-receipts="true"
              onChange={(event) => setSelectedReceiptIds(event.target.value)}
              placeholder="support_closeout_log.id"
              rows={3}
              value={selectedReceiptIds}
            />
          </label>
          <label>
            <span>{t("support.closeoutBatchSelectedActions")}</span>
            <textarea
              data-closeout-batch-selected-actions="true"
              onChange={(event) => setSelectedActionLogIds(event.target.value)}
              placeholder="support_action_log.id"
              rows={3}
              value={selectedActionLogIds}
            />
          </label>
          <label>
            <span>{t("support.closeoutBatchEvidenceHrefs")}</span>
            <textarea
              onChange={(event) => setEvidenceHrefs(event.target.value)}
              placeholder="/api/billing/support-tickets?format=support-closeout-log"
              rows={3}
              value={evidenceHrefs}
            />
          </label>
          <label>
            <span>{t("support.closeoutBatchOperatorNote")}</span>
            <textarea
              onChange={(event) => setOperatorNote(event.target.value)}
              placeholder={t("support.closeoutBatchOperatorNotePlaceholder")}
              rows={3}
              value={operatorNote}
            />
          </label>
          <label className="support-closeout-batch-checkbox">
            <input
              checked={selectAllMatching}
              data-closeout-batch-select-all="true"
              onChange={(event) => setSelectAllMatching(event.target.checked)}
              type="checkbox"
            />
            <span>{t("support.closeoutBatchSelectAll")}</span>
          </label>
          <div
            className="support-closeout-batch-preview"
            data-closeout-batch-request-preview="true"
          >
            <span>{t("support.closeoutBatchRequest")}</span>
            <code>
              action=apply_closeout_batch; lead_decision=
              {selectedControl?.decision}; applied_status=
              {selectedControl?.appliedStatus}; closeout_status=
              {selectedControl?.closeoutStatus}; select_all_matching=
              {String(selectAllMatching)}
            </code>
          </div>
        </div>
        <button
          className="button-link"
          data-closeout-batch-submit="apply_closeout_batch"
          disabled={!canSubmitBatch}
          onClick={submitCloseoutBatch}
          type="button"
        >
          {isSubmittingBatch
            ? t("support.closeoutBatchSubmitting")
            : t("support.closeoutBatchSubmit")}
        </button>
        {batchError ? (
          <p className="support-closeout-batch-error" role="alert">
            {batchError}
          </p>
        ) : null}
        {batchReceipt ? (
          <div
            className="support-closeout-batch-result"
            data-closeout-batch-result={batchReceipt.status}
            data-closeout-batch-receipt-id={batchReceipt.id ?? ""}
            role="status"
          >
            <strong>
              {batchReceipt.status === "recorded"
                ? t("support.closeoutBatchRecorded")
                : batchReceipt.status === "blocked"
                  ? t("support.closeoutBatchBlocked")
                  : t("support.closeoutBatchFailed")}
            </strong>
            <dl>
              <div>
                <dt>{t("support.closeoutBatchReceipt")}</dt>
                <dd>{batchReceipt.id ?? "n/a"}</dd>
              </div>
              <div>
                <dt>{t("support.closeoutBatchLeadDecision")}</dt>
                <dd>{batchReceipt.leadDecision ?? "n/a"}</dd>
              </div>
              <div>
                <dt>{t("support.closeoutBatchRequested")}</dt>
                <dd>{batchReceipt.requestedCount}</dd>
              </div>
              <div>
                <dt>{t("support.closeoutBatchRecordedCount")}</dt>
                <dd>{batchReceipt.recordedCount}</dd>
              </div>
              <div>
                <dt>{t("support.closeoutBatchBlockedCount")}</dt>
                <dd>{batchReceipt.blockedCount}</dd>
              </div>
              <div>
                <dt>{t("support.closeoutBatchSkippedCount")}</dt>
                <dd>{batchReceipt.skippedCount}</dd>
              </div>
            </dl>
            {batchReceipt.childReceipts.length > 0 ? (
              <div data-closeout-batch-child-receipts="true">
                <span>{t("support.closeoutBatchChildReceipts")}</span>
                <ul className="support-closeout-batch-list">
                  {batchReceipt.childReceipts.map((receipt) => (
                    <li key={receipt.id}>
                      <code>{receipt.id}</code> - {receipt.appliedStatus} -{" "}
                      {receipt.closeoutAction}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            {batchReceipt.skipped.length > 0 ? (
              <div data-closeout-batch-skipped="true">
                <span>{t("support.closeoutBatchSkippedRows")}</span>
                <ul className="support-closeout-batch-list">
                  {batchReceipt.skipped.map((row) => (
                    <li key={`${row.closeoutReceiptId}:${row.actionLogId}`}>
                      <code>{row.closeoutReceiptId}</code> -{" "}
                      {row.reconciliationStatus} - {row.reason}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            <div
              className="support-closeout-batch-handoff"
              data-closeout-batch-handoff="support-ticket"
            >
              <span>{t("support.closeoutBatchHandoff")}</span>
              <textarea
                readOnly
                rows={6}
                value={buildCloseoutBatchHandoff(batchReceipt)}
              />
            </div>
          </div>
        ) : null}
      </section>
    </div>
  );
}

function SupportCloseoutLogReplayFilterBoard({
  t,
}: {
  t: (key: string) => string;
}) {
  const [appliedStatus, setAppliedStatus] = useState("recorded");
  const [closeoutStatus, setCloseoutStatus] = useState("all");
  const [finalAuditGateReceiptId, setFinalAuditGateReceiptId] = useState("");
  const [finalAuditGateStatus, setFinalAuditGateStatus] = useState("all");
  const [finalTicketDecision, setFinalTicketDecision] = useState("all");
  const [finalTicketState, setFinalTicketState] = useState("all");
  const [replayHandoffDecision, setReplayHandoffDecision] =
    useState("close_ticket");
  const [managementKey, setManagementKey] = useState("");
  const [rows, setRows] = useState<Array<SupportCloseoutLogReplayRow>>([]);
  const [summary, setSummary] = useState<Record<string, unknown> | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const jsonHref = buildSupportCloseoutLogReplayHref({
    appliedStatus,
    closeoutStatus,
    finalAuditGateReceiptId,
    finalAuditGateStatus,
    finalTicketDecision,
    finalTicketState,
    format: "support-closeout-log",
    replayHandoffDecision,
  });
  const markdownHref = buildSupportCloseoutLogReplayHref({
    appliedStatus,
    closeoutStatus,
    finalAuditGateReceiptId,
    finalAuditGateStatus,
    finalTicketDecision,
    finalTicketState,
    format: "support-closeout-log-markdown",
    replayHandoffDecision,
  });
  const csvHref = buildSupportCloseoutLogReplayHref({
    appliedStatus,
    closeoutStatus,
    finalAuditGateReceiptId,
    finalAuditGateStatus,
    finalTicketDecision,
    finalTicketState,
    format: "support-closeout-log-csv",
    replayHandoffDecision,
  });
  const closeTicketHref = buildSupportCloseoutLogReplayHref({
    appliedStatus: "recorded",
    closeoutStatus: "all",
    finalAuditGateStatus: "all",
    finalTicketDecision: "close_ticket",
    finalTicketState: "closed",
    format: "support-closeout-log",
    replayHandoffDecision: "close_ticket",
  });
  const holdTicketHref = buildSupportCloseoutLogReplayHref({
    appliedStatus: "recorded",
    closeoutStatus: "all",
    finalAuditGateStatus: "all",
    finalTicketDecision: "hold_ticket",
    finalTicketState: "held_open",
    format: "support-closeout-log",
    replayHandoffDecision: "hold_ticket",
  });
  const blockedTicketHref = buildSupportCloseoutLogReplayHref({
    appliedStatus: "blocked",
    closeoutStatus: "all",
    finalAuditGateStatus: "all",
    finalTicketDecision,
    finalTicketState: "blocked",
    format: "support-closeout-log",
    replayHandoffDecision,
  });
  const externalBulkResultHref = buildSupportCloseoutLogReplayHref({
    actionType: "record_external_ticket_bulk_handoff_result",
    appliedStatus: "all",
    closeoutStatus: "all",
    finalAuditGateStatus: "all",
    finalTicketDecision: "all",
    finalTicketState: "all",
    format: "support-closeout-log",
    replayHandoffDecision: "all",
  });
  const handoff = buildSupportCloseoutLogReplayHandoff({
    blockedTicketHref,
    closeTicketHref,
    csvHref,
    finalTicketState,
    holdTicketHref,
    jsonHref,
    markdownHref,
    replayHandoffDecision,
  });

  async function loadCloseoutLogReplayRows() {
    if (managementKey.trim().length === 0) {
      setLoadError(t("support.closeoutLogReplayMissingKey"));
      return;
    }

    setIsLoading(true);
    setLoadError(null);

    try {
      const response = await fetch(jsonHref, {
        headers: {
          Authorization: `Bearer ${managementKey.trim()}`,
        },
      });
      const payload = await response.json().catch(() => null);

      if (!response.ok) {
        throw new Error(readApiMessage(payload) ?? response.statusText);
      }

      const nextRows = readSupportCloseoutLogReplayRows(payload);
      setRows(nextRows);
      setSummary(readSupportCloseoutLogReplaySummary(payload));

      if (nextRows.length === 0) {
        setLoadError(t("support.closeoutLogReplayEmpty"));
      }
    } catch (caught) {
      setRows([]);
      setSummary(null);
      setLoadError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <section
      className="support-closeout-batch-history-board"
      data-contract-marker="support-closeout-log-replay-filter-board"
    >
      <div>
        <h3>{t("support.closeoutLogReplayTitle")}</h3>
        <p>{t("support.closeoutLogReplayBody")}</p>
      </div>
      <div
        className="support-closeout-batch-history-controls"
        data-closeout-log-replay-controls="true"
      >
        <label>
          <span>{t("support.closeoutAuditAppliedStatus")}</span>
          <select
            aria-label={t("support.closeoutAuditAppliedStatus")}
            data-closeout-log-replay-filter="applied_status"
            onChange={(event) => setAppliedStatus(event.target.value)}
            value={appliedStatus}
          >
            <option value="all">{t("support.closeoutAuditFilterAll")}</option>
            <option value="recorded">
              {t("support.closeoutAuditFilterRecorded")}
            </option>
            <option value="blocked">
              {t("support.closeoutAuditFilterBlocked")}
            </option>
          </select>
        </label>
        <label>
          <span>{t("support.closeoutLogReplayDecision")}</span>
          <select
            aria-label={t("support.closeoutLogReplayDecision")}
            data-closeout-log-replay-filter="replay_handoff_decision"
            onChange={(event) => setReplayHandoffDecision(event.target.value)}
            value={replayHandoffDecision}
          >
            <option value="all">{t("support.closeoutLogReplayAll")}</option>
            <option value="close_ticket">
              {t("support.closeoutLogReplayCloseTicket")}
            </option>
            <option value="hold_ticket">
              {t("support.closeoutLogReplayHoldTicket")}
            </option>
          </select>
        </label>
        <label>
          <span>{t("support.closeoutLogReplayFinalTicketState")}</span>
          <select
            aria-label={t("support.closeoutLogReplayFinalTicketState")}
            data-closeout-log-replay-filter="final_ticket_state"
            onChange={(event) => setFinalTicketState(event.target.value)}
            value={finalTicketState}
          >
            <option value="all">
              {t("support.closeoutLogReplayAllStates")}
            </option>
            <option value="closed">
              {t("support.closeoutLogReplayClosed")}
            </option>
            <option value="held_open">
              {t("support.closeoutLogReplayHeldOpen")}
            </option>
            <option value="blocked">
              {t("support.closeoutLogReplayBlockedState")}
            </option>
          </select>
        </label>
        <label>
          <span>{t("support.closeoutExecutionDecision")}</span>
          <select
            aria-label={t("support.closeoutExecutionDecision")}
            data-closeout-log-replay-filter="final_ticket_decision"
            onChange={(event) => setFinalTicketDecision(event.target.value)}
            value={finalTicketDecision}
          >
            <option value="all">{t("support.closeoutLogReplayAll")}</option>
            <option value="close_ticket">
              {t("support.closeoutLogReplayCloseTicket")}
            </option>
            <option value="hold_ticket">
              {t("support.closeoutLogReplayHoldTicket")}
            </option>
          </select>
        </label>
        <label>
          <span>{t("support.closeoutAuditCloseoutStatus")}</span>
          <select
            aria-label={t("support.closeoutAuditCloseoutStatus")}
            data-closeout-log-replay-filter="closeout_status"
            onChange={(event) => setCloseoutStatus(event.target.value)}
            value={closeoutStatus}
          >
            <option value="all">{t("support.closeoutAuditFilterAll")}</option>
            <option value="ready_to_close">
              {t("support.closeoutAuditFilterReady")}
            </option>
            <option value="missing_required_evidence">
              {t("support.closeoutAuditFilterEvidence")}
            </option>
            <option value="missing_audit_verification">
              {t("support.closeoutAuditFilterAudit")}
            </option>
            <option value="dry_run_only">
              {t("support.closeoutAuditFilterDryRun")}
            </option>
          </select>
        </label>
        <label>
          <span>{t("support.closeoutLogFinalAuditGateStatus")}</span>
          <select
            aria-label={t("support.closeoutLogFinalAuditGateStatus")}
            data-closeout-log-replay-filter="final_audit_gate_status"
            onChange={(event) => setFinalAuditGateStatus(event.target.value)}
            value={finalAuditGateStatus}
          >
            <option value="all">{t("support.closeoutAuditFilterAll")}</option>
            <option value="ready_to_close">
              {t("support.closeoutLogFinalAuditGateReady")}
            </option>
            <option value="hold_open">
              {t("support.closeoutLogFinalAuditGateHold")}
            </option>
            <option value="coverage_required">
              {t("support.closeoutLogFinalAuditGateCoverage")}
            </option>
            <option value="repair_required">
              {t("support.closeoutLogFinalAuditGateRepair")}
            </option>
            <option value="empty">
              {t("support.closeoutLogFinalAuditGateEmpty")}
            </option>
          </select>
        </label>
        <label>
          <span>{t("support.closeoutLogFinalAuditGateReceipt")}</span>
          <input
            data-closeout-log-replay-filter="final_audit_gate_receipt_id"
            onChange={(event) => setFinalAuditGateReceiptId(event.target.value)}
            placeholder="all"
            value={finalAuditGateReceiptId}
          />
        </label>
        <label>
          <span>{t("support.closeoutBatchManagementKey")}</span>
          <input
            autoComplete="off"
            data-closeout-log-replay-management-key="true"
            onChange={(event) => setManagementKey(event.target.value)}
            placeholder="sk-agw_..."
            type="password"
            value={managementKey}
          />
        </label>
        <button
          className="button-link secondary"
          data-closeout-log-replay-load="support-closeout-log"
          disabled={isLoading || managementKey.trim().length === 0}
          onClick={loadCloseoutLogReplayRows}
          type="button"
        >
          {isLoading
            ? t("support.closeoutLogReplayLoading")
            : t("support.closeoutLogReplayLoad")}
        </button>
      </div>
      <div
        className="support-closeout-batch-history-export-row"
        data-closeout-log-replay-export-row="true"
      >
        <code data-closeout-log-replay-filtered-href={jsonHref}>
          {jsonHref}
        </code>
        <div className="support-closeout-audit-links">
          <a data-closeout-log-replay-export="json" href={jsonHref}>
            {t("support.closeoutAuditJson")}
          </a>
          <a data-closeout-log-replay-export="markdown" href={markdownHref}>
            {t("support.closeoutAuditMarkdown")}
          </a>
          <a data-closeout-log-replay-export="csv" href={csvHref}>
            {t("support.closeoutAuditCsv")}
          </a>
          <a
            data-closeout-log-replay-decision-view="close_ticket"
            href={closeTicketHref}
          >
            {t("support.closeoutLogReplayCloseTicket")}
          </a>
          <a
            data-closeout-log-replay-decision-view="hold_ticket"
            href={holdTicketHref}
          >
            {t("support.closeoutLogReplayHoldTicket")}
          </a>
          <a
            data-closeout-log-replay-ticket-state-view="closed"
            href={closeTicketHref}
          >
            {t("support.closeoutLogReplayClosed")}
          </a>
          <a
            data-closeout-log-replay-ticket-state-view="held_open"
            href={holdTicketHref}
          >
            {t("support.closeoutLogReplayHeldOpen")}
          </a>
          <a
            data-closeout-log-replay-ticket-state-view="blocked"
            href={blockedTicketHref}
          >
            {t("support.closeoutLogReplayBlockedState")}
          </a>
          <a
            data-closeout-log-replay-action-type-view="record_external_ticket_bulk_handoff_result"
            href={externalBulkResultHref}
          >
            External bulk results
          </a>
        </div>
      </div>
      <div
        className="support-closeout-batch-history-copy"
        data-closeout-log-replay-copy="ticket-evidence"
      >
        <span>{t("support.closeoutLogReplayEvidence")}</span>
        <textarea readOnly rows={7} value={handoff} />
      </div>
      {summary ? (
        <dl
          className="support-closeout-batch-history-summary"
          data-closeout-log-replay-summary="true"
        >
          <div>
            <dt>{t("support.closeoutBatchRequested")}</dt>
            <dd>{String(summary.total_entries ?? 0)}</dd>
          </div>
          <div>
            <dt>{t("support.closeoutLogReplayEntries")}</dt>
            <dd>{String(summary.replay_handoff_entries ?? 0)}</dd>
          </div>
          <div>
            <dt>{t("support.closeoutLogReplayCloseTicket")}</dt>
            <dd>{String(summary.replay_handoff_close_ticket_entries ?? 0)}</dd>
          </div>
          <div>
            <dt>{t("support.closeoutLogReplayHoldTicket")}</dt>
            <dd>{String(summary.replay_handoff_hold_ticket_entries ?? 0)}</dd>
          </div>
          <div>
            <dt>{t("support.closeoutExecutionDecision")}</dt>
            <dd>{String(summary.final_handoff_apply_entries ?? 0)}</dd>
          </div>
          <div>
            <dt>{t("support.closeoutLogFinalAuditGateStatus")}</dt>
            <dd>{String(summary.final_audit_gate_apply_entries ?? 0)}</dd>
          </div>
          <div>
            <dt>{t("support.closeoutLogFinalAuditGateReady")}</dt>
            <dd>
              {String(summary.final_audit_gate_ready_to_close_entries ?? 0)}
            </dd>
          </div>
          <div>
            <dt>{t("support.closeoutLogFinalAuditGateHold")}</dt>
            <dd>{String(summary.final_audit_gate_hold_open_entries ?? 0)}</dd>
          </div>
          <div>
            <dt>{t("support.closeoutLogReplayClosed")}</dt>
            <dd>{String(summary.final_ticket_closed_entries ?? 0)}</dd>
          </div>
          <div>
            <dt>{t("support.closeoutLogReplayHeldOpen")}</dt>
            <dd>{String(summary.final_ticket_held_open_entries ?? 0)}</dd>
          </div>
        </dl>
      ) : null}
      {loadError ? (
        <p className="support-closeout-batch-history-error" role="alert">
          {loadError}
        </p>
      ) : null}
      {rows.length > 0 ? (
        <div
          className="support-closeout-batch-history-grid"
          data-closeout-log-replay-rows="true"
        >
          {rows.map((row) => (
            <article
              data-closeout-log-replay-decision={
                row.replayHandoffDecision ?? "none"
              }
              data-closeout-log-replay-row={row.id}
              data-closeout-log-replay-ticket-state={
                row.finalTicketState ?? "none"
              }
              key={row.id}
            >
              <span>
                {row.replayHandoffDecision ?? "n/a"} /{" "}
                {row.replayAuditStatus ?? "n/a"} /{" "}
                {row.finalTicketState ?? "n/a"}
              </span>
              <strong>{row.id}</strong>
              <p>
                {row.nextOperatorStep ??
                  t("support.closeoutBatchHistoryNoStep")}
              </p>
              <dl>
                <div>
                  <dt>{t("support.closeoutLogFinalAuditGateStatus")}</dt>
                  <dd>{row.finalAuditGateStatus ?? "n/a"}</dd>
                </div>
                <div>
                  <dt>{t("support.closeoutLogFinalAuditGateReceipt")}</dt>
                  <dd>{row.finalAuditGateReceiptId ?? "n/a"}</dd>
                </div>
                <div data-closeout-log-final-audit-gate-closure-verification="true">
                  <dt>{t("support.ticketFinalAuditGateVerification")}</dt>
                  <dd>
                    {row.closureVerification?.verificationStatus ?? "n/a"} /{" "}
                    {row.closureVerification?.externalTicketAction ?? "n/a"}
                  </dd>
                </div>
                <div data-closeout-log-external-ticket-action-packet="true">
                  <dt>{t("support.externalTicketActionPacket")}</dt>
                  <dd>
                    {row.externalTicketActionPacket?.action ?? "n/a"} /{" "}
                    {String(row.externalTicketActionPacket?.allowed ?? false)}
                  </dd>
                </div>
                <div>
                  <dt>{t("support.externalTicketReadyForClose")}</dt>
                  <dd>
                    {String(
                      row.externalTicketActionPacket?.readyForExternalClose ??
                        false,
                    )}
                  </dd>
                </div>
                <div>
                  <dt>{t("support.externalTicketEvidenceCount")}</dt>
                  <dd>
                    {row.externalTicketActionPacket?.evidenceHrefs.length ?? 0}
                  </dd>
                </div>
                <div>
                  <dt>{t("support.closeoutExecutionDecision")}</dt>
                  <dd>{row.closeoutAction ?? "n/a"}</dd>
                </div>
                <div>
                  <dt>{t("support.closeoutAuditCloseoutStatus")}</dt>
                  <dd>{row.closeoutStatus ?? "n/a"}</dd>
                </div>
                <div>
                  <dt>{t("support.closeoutLogReplayFinalTicketState")}</dt>
                  <dd>{row.finalTicketState ?? "n/a"}</dd>
                </div>
                <div>
                  <dt>{t("support.closeoutExecutionDecision")}</dt>
                  <dd>{row.finalTicketDecision ?? "n/a"}</dd>
                </div>
                <div>
                  <dt>{t("support.finalHandoffReceipt")}</dt>
                  <dd>{row.finalHandoffReceiptId ?? "n/a"}</dd>
                </div>
                <div>
                  <dt>{t("support.closeoutBatchHistoryReplayAuditStatus")}</dt>
                  <dd>{row.replayAuditStatus ?? "n/a"}</dd>
                </div>
                <div>
                  <dt>{t("support.closeoutBatchReceipt")}</dt>
                  <dd>{row.sourceBatchId ?? "n/a"}</dd>
                </div>
                <div>
                  <dt>{t("support.closeoutBatchHistoryChildReceipts")}</dt>
                  <dd>{row.sourceChildReceiptIds.length}</dd>
                </div>
                <div>
                  <dt>{t("support.closeoutLogReplaySourceEntries")}</dt>
                  <dd>{row.sourceCloseoutLogEntryIds.length}</dd>
                </div>
              </dl>
              <div className="support-closeout-audit-links">
                {row.closeoutReceiptHref ? (
                  <a href={row.closeoutReceiptHref}>
                    {t("support.closeoutLogReplayReceipt")}
                  </a>
                ) : null}
                {row.closureVerification?.closeoutLogFilterHref ? (
                  <a
                    data-closeout-log-final-audit-gate-closure-filter="true"
                    href={row.closureVerification.closeoutLogFilterHref}
                  >
                    {t("support.ticketFinalAuditGateVerification")}
                  </a>
                ) : null}
              </div>
              {row.externalTicketActionPacket?.noteTemplate ? (
                <div
                  className="support-closeout-batch-history-copy"
                  data-closeout-log-external-ticket-note-template="true"
                >
                  <span>{t("support.externalTicketNoteTemplate")}</span>
                  <textarea
                    readOnly
                    rows={6}
                    value={row.externalTicketActionPacket.noteTemplate}
                  />
                </div>
              ) : null}
            </article>
          ))}
        </div>
      ) : (
        <div
          className="support-closeout-batch-history-empty"
          data-closeout-log-replay-empty="true"
        >
          <strong>{t("support.closeoutLogReplayEmptyTitle")}</strong>
          <p>{t("support.closeoutLogReplayEmptyBody")}</p>
        </div>
      )}
    </section>
  );
}

function SupportApiKeyLimitReadinessDispatchBoard({
  t,
}: {
  t: (key: string) => string;
}) {
  const [managementKey, setManagementKey] = useState("");
  const [applyStatus, setApplyStatus] = useState("recorded");
  const [dryRun, setDryRun] = useState(true);
  const [dispatchPack, setDispatchPack] =
    useState<SupportApiKeyLimitReadinessDispatchPack | null>(null);
  const [selectedActionLogIds, setSelectedActionLogIds] = useState("");
  const [evidenceHrefs, setEvidenceHrefs] = useState("");
  const [operatorNote, setOperatorNote] = useState("");
  const [isLoadingPack, setIsLoadingPack] = useState(false);
  const [packError, setPackError] = useState<string | null>(null);
  const [isSubmittingDispatch, setIsSubmittingDispatch] = useState(false);
  const [dispatchReceipt, setDispatchReceipt] =
    useState<SupportApiKeyLimitReadinessDispatchReceipt | null>(null);
  const reviewHref = buildApiKeyLimitReadinessReviewHref({
    applyStatus,
    format: "support-action-log-limit-readiness-review",
  });
  const markdownHref = buildApiKeyLimitReadinessReviewHref({
    applyStatus,
    format: "support-action-log-limit-readiness-review-markdown",
  });
  const csvHref = buildApiKeyLimitReadinessReviewHref({
    applyStatus,
    format: "support-action-log-limit-readiness-review-csv",
  });
  const dispatchLogHref =
    "/api/billing/support-tickets?format=support-action-log&support_action=api_key_limit_readiness_remediation_dispatch&apply_status=recorded";
  const selectedCount = splitSelectorTokens(selectedActionLogIds).length;
  const canSubmit =
    managementKey.trim().length > 0 &&
    Boolean(dispatchPack) &&
    selectedCount > 0 &&
    !isSubmittingDispatch;

  async function loadLimitReadinessPack() {
    if (managementKey.trim().length === 0) {
      setPackError(t("support.closeoutPostRowsMissingKey"));
      return;
    }

    setIsLoadingPack(true);
    setPackError(null);
    setDispatchReceipt(null);

    try {
      const response = await fetch(reviewHref, {
        headers: {
          Authorization: `Bearer ${managementKey.trim()}`,
        },
      });
      const payload = await response.json().catch(() => null);

      if (!response.ok) {
        throw new Error(readApiMessage(payload) ?? response.statusText);
      }

      const pack = readApiKeyLimitReadinessDispatchPack(payload);
      setDispatchPack(pack);

      const nextIds = uniqueStringValues([
        ...pack.closeoutRequestPack.readyToCloseActionLogIds,
        ...pack.closeoutRequestPack.needsRemediationActionLogIds,
      ]);

      if (nextIds.length === 0) {
        setSelectedActionLogIds("");
        setEvidenceHrefs("");
        setOperatorNote("");
        setPackError(t("support.apiKeyLimitReadinessDispatchRowsEmpty"));
        return;
      }

      setSelectedActionLogIds(nextIds.join("\n"));
      setEvidenceHrefs(
        uniqueStringValues([
          "/api/keys",
          reviewHref,
          markdownHref,
          csvHref,
          pack.exportHrefs.remediationPreview ?? "",
          pack.exportHrefs.remediationAudit ?? "",
        ]).join("\n"),
      );
      setOperatorNote(
        `${t("support.apiKeyLimitReadinessDispatchPrefilledNote")} clear=${pack.summary.clearEntries}; remediation=${pack.summary.needsRemediationEntries}`,
      );
    } catch (caught) {
      setDispatchPack(null);
      setSelectedActionLogIds("");
      setPackError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setIsLoadingPack(false);
    }
  }

  async function submitLimitReadinessDispatch() {
    if (!canSubmit) {
      return;
    }

    setIsSubmittingDispatch(true);
    setDispatchReceipt(null);
    setPackError(null);

    try {
      const response = await fetch("/api/billing/support-tickets", {
        body: JSON.stringify({
          action: "dispatch_limit_readiness_remediation",
          apply_status: applyStatus,
          dry_run: dryRun,
          evidence_hrefs: splitEvidenceHrefs(evidenceHrefs),
          limit: 50,
          operator_note: operatorNote.trim() || null,
          selected_action_log_ids: splitSelectorTokens(selectedActionLogIds),
        }),
        headers: {
          Authorization: `Bearer ${managementKey.trim()}`,
          "content-type": "application/json",
        },
        method: "POST",
      });
      const payload = await response.json().catch(() => null);

      if (!response.ok && response.status !== 409) {
        throw new Error(readApiMessage(payload) ?? response.statusText);
      }

      setDispatchReceipt(
        readApiKeyLimitReadinessDispatchReceipt(
          payload,
          response.ok
            ? "recorded"
            : response.status === 409
              ? "blocked"
              : "error",
        ),
      );
    } catch (caught) {
      setDispatchReceipt({
        applyStatus,
        auditHref: null,
        blockedReasons: [
          caught instanceof Error ? caught.message : String(caught),
        ],
        clearCount: 0,
        closeoutHref: null,
        closeoutStatus: null,
        closeTicketAllowed: null,
        dispatchReady: false,
        nextOperatorStep: caught instanceof Error ? caught.message : null,
        previewHref: null,
        readyWorkItems: [],
        remediationCount: 0,
        executionGate: {
          auditVerificationRequired: false,
          blockedUntil: ["dispatch_error"],
          clearCloseoutReady: false,
          remediationApprovalRequired: false,
          ticketCloseAllowedNow: false,
        },
        status: "error",
        supportActionLogHref: null,
      });
    } finally {
      setIsSubmittingDispatch(false);
    }
  }

  return (
    <section
      className="support-closeout-post-console"
      data-contract-marker="support-api-key-limit-readiness-dispatch-controls"
    >
      <div>
        <h3>{t("support.apiKeyLimitReadinessDispatchTitle")}</h3>
        <p>{t("support.apiKeyLimitReadinessDispatchBody")}</p>
      </div>
      <div
        className="support-closeout-post-grid"
        data-api-key-limit-readiness-dispatch-controls="true"
      >
        <label>
          <span>{t("support.closeoutPostManagementKey")}</span>
          <input
            autoComplete="off"
            data-api-key-limit-readiness-dispatch-management-key="true"
            onChange={(event) => setManagementKey(event.target.value)}
            placeholder="sk-agw_..."
            type="password"
            value={managementKey}
          />
        </label>
        <label>
          <span>{t("support.apiKeyLimitReadinessDispatchApplyStatus")}</span>
          <select
            data-api-key-limit-readiness-dispatch-apply-status="true"
            onChange={(event) => setApplyStatus(event.target.value)}
            value={applyStatus}
          >
            <option value="recorded">recorded</option>
            <option value="blocked">blocked</option>
            <option value="all">all</option>
          </select>
        </label>
        <label className="support-closeout-post-checkbox">
          <input
            checked={dryRun}
            data-api-key-limit-readiness-dispatch-dry-run="true"
            onChange={(event) => setDryRun(event.target.checked)}
            type="checkbox"
          />
          <span>{t("support.apiKeyLimitReadinessDispatchDryRun")}</span>
        </label>
        <div
          className="support-closeout-post-row-loader"
          data-api-key-limit-readiness-dispatch-prefill="support-action-log-limit-readiness-review"
        >
          <span>{t("support.apiKeyLimitReadinessDispatchRowsTitle")}</span>
          <button
            className="button-link secondary"
            data-api-key-limit-readiness-dispatch-load="support-action-log-limit-readiness-review"
            disabled={isLoadingPack || managementKey.trim().length === 0}
            onClick={loadLimitReadinessPack}
            type="button"
          >
            {isLoadingPack
              ? t("support.apiKeyLimitReadinessDispatchLoading")
              : t("support.apiKeyLimitReadinessDispatchLoad")}
          </button>
          {dispatchPack ? (
            <code data-api-key-limit-readiness-dispatch-pack="loaded">
              clear={dispatchPack.summary.clearEntries}; remediation=
              {dispatchPack.summary.needsRemediationEntries}; selected=
              {selectedCount}
            </code>
          ) : null}
          {packError ? (
            <p className="support-closeout-post-error" role="alert">
              {packError}
            </p>
          ) : null}
        </div>
        <label>
          <span>{t("support.apiKeyLimitReadinessDispatchSelected")}</span>
          <textarea
            data-api-key-limit-readiness-dispatch-selected-action-log-ids="true"
            onChange={(event) => setSelectedActionLogIds(event.target.value)}
            placeholder="support_action_log_id_..."
            rows={4}
            value={selectedActionLogIds}
          />
        </label>
        <label>
          <span>{t("support.closeoutPostEvidenceHrefs")}</span>
          <textarea
            data-api-key-limit-readiness-dispatch-evidence="true"
            onChange={(event) => setEvidenceHrefs(event.target.value)}
            placeholder="/api/keys"
            rows={4}
            value={evidenceHrefs}
          />
        </label>
        <label>
          <span>{t("support.closeoutPostOperatorNote")}</span>
          <textarea
            data-api-key-limit-readiness-dispatch-note="true"
            onChange={(event) => setOperatorNote(event.target.value)}
            placeholder={t(
              "support.apiKeyLimitReadinessDispatchNotePlaceholder",
            )}
            rows={3}
            value={operatorNote}
          />
        </label>
        <div
          className="support-closeout-post-preview"
          data-api-key-limit-readiness-dispatch-request-preview="true"
        >
          <span>{t("support.closeoutPostRequest")}</span>
          <code>
            action=dispatch_limit_readiness_remediation; apply_status=
            {applyStatus}; dry_run={String(dryRun)}; selected={selectedCount}
          </code>
        </div>
      </div>
      <div
        className="support-closeout-audit-links"
        data-api-key-limit-readiness-dispatch-exports="true"
      >
        <a href={reviewHref}>{t("support.apiKeyLimitReadinessDispatchJson")}</a>
        <a href={markdownHref}>
          {t("support.apiKeyLimitReadinessDispatchMarkdown")}
        </a>
        <a href={csvHref}>{t("support.apiKeyLimitReadinessDispatchCsv")}</a>
        <a href={dispatchLogHref}>
          {t("support.apiKeyLimitReadinessDispatchLog")}
        </a>
        {dispatchPack?.exportHrefs.remediationPreview ? (
          <a href={dispatchPack.exportHrefs.remediationPreview}>
            {t("support.apiKeyLimitReadinessDispatchPreview")}
          </a>
        ) : null}
        {dispatchPack?.exportHrefs.remediationAudit ? (
          <a href={dispatchPack.exportHrefs.remediationAudit}>
            {t("support.apiKeyLimitReadinessDispatchAudit")}
          </a>
        ) : null}
      </div>
      {dispatchPack ? (
        <div
          className="support-closeout-post-preview"
          data-api-key-limit-readiness-dispatch-pack-summary="true"
        >
          <dl>
            <div>
              <dt>{t("support.apiKeyLimitReadinessDispatchTotal")}</dt>
              <dd>{dispatchPack.summary.totalEntries}</dd>
            </div>
            <div>
              <dt>{t("support.apiKeyLimitReadinessDispatchClear")}</dt>
              <dd>{dispatchPack.summary.clearEntries}</dd>
            </div>
            <div>
              <dt>{t("support.apiKeyLimitReadinessDispatchReview")}</dt>
              <dd>{dispatchPack.summary.reviewRequiredEntries}</dd>
            </div>
            <div>
              <dt>{t("support.apiKeyLimitReadinessDispatchRemediation")}</dt>
              <dd>{dispatchPack.summary.needsRemediationEntries}</dd>
            </div>
          </dl>
          {dispatchPack.closeoutRequestPack.body ? (
            <label>
              <span>
                {t("support.apiKeyLimitReadinessDispatchCloseoutRequest")}
              </span>
              <textarea
                data-api-key-limit-readiness-dispatch-closeout-request="true"
                readOnly
                rows={7}
                value={JSON.stringify(
                  dispatchPack.closeoutRequestPack.body,
                  null,
                  2,
                )}
              />
            </label>
          ) : null}
          {dispatchPack.remediationRequestPack.dryRunBody ? (
            <label>
              <span>
                {t("support.apiKeyLimitReadinessDispatchRemediationDryRun")}
              </span>
              <textarea
                data-api-key-limit-readiness-dispatch-remediation-dry-run-request="true"
                readOnly
                rows={7}
                value={JSON.stringify(
                  dispatchPack.remediationRequestPack.dryRunBody,
                  null,
                  2,
                )}
              />
            </label>
          ) : null}
          {dispatchPack.remediationRequestPack.reviewedApplyBody ? (
            <label>
              <span>
                {t("support.apiKeyLimitReadinessDispatchRemediationApply")}
              </span>
              <textarea
                data-api-key-limit-readiness-dispatch-remediation-apply-request="true"
                readOnly
                rows={7}
                value={JSON.stringify(
                  dispatchPack.remediationRequestPack.reviewedApplyBody,
                  null,
                  2,
                )}
              />
            </label>
          ) : null}
          <p>
            {dispatchPack.remediationRequestPack.nextOperatorStep ??
              dispatchPack.closeoutRequestPack.nextOperatorStep}
          </p>
        </div>
      ) : null}
      <button
        className="button-link"
        data-api-key-limit-readiness-dispatch-submit="dispatch_limit_readiness_remediation"
        disabled={!canSubmit}
        onClick={submitLimitReadinessDispatch}
        type="button"
      >
        {isSubmittingDispatch
          ? t("support.apiKeyLimitReadinessDispatchSubmitting")
          : t("support.apiKeyLimitReadinessDispatchSubmit")}
      </button>
      {dispatchReceipt ? (
        <div
          className="support-closeout-post-result"
          data-api-key-limit-readiness-dispatch-result={dispatchReceipt.status}
        >
          <strong>{t("support.apiKeyLimitReadinessDispatchResult")}</strong>
          <dl>
            <div>
              <dt>{t("support.closeoutReconciliationStatus")}</dt>
              <dd>{dispatchReceipt.status}</dd>
            </div>
            <div>
              <dt>{t("support.apiKeyLimitReadinessDispatchClear")}</dt>
              <dd>{dispatchReceipt.clearCount}</dd>
            </div>
            <div>
              <dt>{t("support.apiKeyLimitReadinessDispatchRemediation")}</dt>
              <dd>{dispatchReceipt.remediationCount}</dd>
            </div>
            <div>
              <dt>{t("support.apiKeyLimitReadinessDispatchPersisted")}</dt>
              <dd>{dispatchReceipt.supportActionLogHref ?? "n/a"}</dd>
            </div>
            <div>
              <dt>{t("support.apiKeyLimitReadinessDispatchCloseoutHref")}</dt>
              <dd>{dispatchReceipt.closeoutHref ?? "n/a"}</dd>
            </div>
            <div>
              <dt>{t("support.apiKeyLimitReadinessDispatchGateCloseNow")}</dt>
              <dd>
                {String(dispatchReceipt.executionGate.ticketCloseAllowedNow)}
              </dd>
            </div>
            <div>
              <dt>{t("support.apiKeyLimitReadinessDispatchGateApproval")}</dt>
              <dd>
                {String(
                  dispatchReceipt.executionGate.remediationApprovalRequired,
                )}
              </dd>
            </div>
            <div>
              <dt>{t("support.apiKeyLimitReadinessDispatchGateAudit")}</dt>
              <dd>
                {String(
                  dispatchReceipt.executionGate.auditVerificationRequired,
                )}
              </dd>
            </div>
          </dl>
          <p data-api-key-limit-readiness-dispatch-execution-gate="true">
            {t("support.apiKeyLimitReadinessDispatchGateBlockedUntil")}:{" "}
            {dispatchReceipt.executionGate.blockedUntil.join(", ") || "none"}
          </p>
          <div className="support-closeout-audit-links">
            {dispatchReceipt.supportActionLogHref ? (
              <a href={dispatchReceipt.supportActionLogHref}>
                {t("support.apiKeyLimitReadinessDispatchPersisted")}
              </a>
            ) : null}
            {dispatchReceipt.closeoutHref ? (
              <a href={dispatchReceipt.closeoutHref}>
                {t("support.apiKeyLimitReadinessDispatchCloseoutHref")}
              </a>
            ) : null}
            {dispatchReceipt.previewHref ? (
              <a href={dispatchReceipt.previewHref}>
                {t("support.apiKeyLimitReadinessDispatchPreview")}
              </a>
            ) : null}
            {dispatchReceipt.auditHref ? (
              <a href={dispatchReceipt.auditHref}>
                {t("support.apiKeyLimitReadinessDispatchAudit")}
              </a>
            ) : null}
          </div>
          {dispatchReceipt.blockedReasons.length > 0 ? (
            <p>{dispatchReceipt.blockedReasons.join("; ")}</p>
          ) : null}
          {dispatchReceipt.nextOperatorStep ? (
            <p>{dispatchReceipt.nextOperatorStep}</p>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

function SupportApiKeyModelsProbeCloseoutBoard({
  t,
}: {
  t: (key: string) => string;
}) {
  const [managementKey, setManagementKey] = useState("");
  const [rows, setRows] = useState<Array<SupportApiKeyModelsProbeCloseoutRow>>(
    [],
  );
  const [selectedRowId, setSelectedRowId] = useState("");
  const [evidenceHrefs, setEvidenceHrefs] = useState("");
  const [operatorNote, setOperatorNote] = useState("");
  const [isLoadingRows, setIsLoadingRows] = useState(false);
  const [rowLoadError, setRowLoadError] = useState<string | null>(null);
  const [isSubmittingCloseout, setIsSubmittingCloseout] = useState(false);
  const [closeoutResult, setCloseoutResult] =
    useState<SupportApiKeyRetryOutcomeCloseoutResult | null>(null);
  const selectedRow =
    rows.find((row) => row.id === selectedRowId) ?? rows[0] ?? null;
  const selectedAction = selectedRow?.closeoutAction ?? null;
  const canSubmit =
    managementKey.trim().length > 0 &&
    Boolean(selectedRow) &&
    Boolean(selectedAction?.body) &&
    !isSubmittingCloseout;
  const jsonHref = buildApiKeyModelsProbeCloseoutHref({
    closeoutStatus: "all",
    format: "support-action-log",
  });
  const auditHref = buildApiKeyModelsProbeCloseoutHref({
    closeoutStatus: "missing_audit_verification",
    format: "support-action-log",
  });
  const readyHref = buildApiKeyModelsProbeCloseoutHref({
    closeoutStatus: "ready_to_close",
    format: "support-action-log",
  });

  async function loadProbeRows() {
    if (managementKey.trim().length === 0) {
      setRowLoadError(t("support.closeoutPostRowsMissingKey"));
      return;
    }

    setIsLoadingRows(true);
    setRowLoadError(null);
    setCloseoutResult(null);

    try {
      const response = await fetch(jsonHref, {
        headers: {
          Authorization: `Bearer ${managementKey.trim()}`,
        },
      });
      const payload = await response.json().catch(() => null);

      if (!response.ok) {
        throw new Error(readApiMessage(payload) ?? response.statusText);
      }

      const nextRows = readApiKeyModelsProbeCloseoutRows(payload);
      setRows(nextRows);

      if (nextRows.length === 0) {
        setSelectedRowId("");
        setEvidenceHrefs("");
        setOperatorNote("");
        setRowLoadError(t("support.apiKeyModelsProbeCloseoutRowsEmpty"));
        return;
      }

      applyProbeCloseoutRow(nextRows[0]);
    } catch (caught) {
      setRows([]);
      setSelectedRowId("");
      setRowLoadError(
        caught instanceof Error ? caught.message : String(caught),
      );
    } finally {
      setIsLoadingRows(false);
    }
  }

  function applyProbeCloseoutRow(row: SupportApiKeyModelsProbeCloseoutRow) {
    setSelectedRowId(row.id);
    setEvidenceHrefs(
      uniqueStringValues([
        ...row.evidenceHrefs,
        row.actionLogHref,
        row.probeOk ? "/v1/models" : auditHref,
      ]).join("\n"),
    );
    setOperatorNote(
      `${t("support.apiKeyModelsProbeCloseoutPrefilledNote")} ${row.closeoutStatus ?? "n/a"}`,
    );
    setCloseoutResult(null);
    setRowLoadError(null);
  }

  async function submitProbeCloseout() {
    if (!canSubmit || !selectedRow || !selectedAction?.body) {
      return;
    }

    setIsSubmittingCloseout(true);
    setCloseoutResult(null);

    try {
      const requestBody = {
        ...selectedAction.body,
        evidence_hrefs: splitEvidenceHrefs(evidenceHrefs),
        operator_note: operatorNote.trim() || null,
      };
      const response = await fetch("/api/billing/support-tickets", {
        body: JSON.stringify(requestBody),
        headers: {
          Authorization: `Bearer ${managementKey.trim()}`,
          "content-type": "application/json",
        },
        method: "POST",
      });
      const payload = await response.json().catch(() => null);

      if (!response.ok && response.status !== 409) {
        throw new Error(readApiMessage(payload) ?? response.statusText);
      }

      setCloseoutResult(
        readApiKeyRetryOutcomeCloseoutResult(
          payload,
          response.ok
            ? "recorded"
            : response.status === 409
              ? "blocked"
              : "error",
        ),
      );
    } catch (caught) {
      setCloseoutResult({
        appliedStatus: "error",
        blockedReasons: [
          caught instanceof Error ? caught.message : String(caught),
        ],
        closeoutReceiptHref: null,
        durableEntryIds: [],
        receiptId: null,
        status: "error",
      });
    } finally {
      setIsSubmittingCloseout(false);
    }
  }

  return (
    <section
      className="support-closeout-post-console"
      data-contract-marker="support-api-key-models-probe-closeout-controls"
    >
      <div>
        <h3>{t("support.apiKeyModelsProbeCloseoutTitle")}</h3>
        <p>{t("support.apiKeyModelsProbeCloseoutBody")}</p>
      </div>
      <div
        className="support-closeout-post-grid"
        data-api-key-models-probe-closeout-controls="true"
      >
        <label>
          <span>{t("support.closeoutPostManagementKey")}</span>
          <input
            autoComplete="off"
            data-api-key-models-probe-closeout-management-key="true"
            onChange={(event) => setManagementKey(event.target.value)}
            placeholder="sk-agw_..."
            type="password"
            value={managementKey}
          />
        </label>
        <div
          className="support-closeout-post-row-loader"
          data-api-key-models-probe-closeout-prefill="support-action-log"
        >
          <span>{t("support.apiKeyModelsProbeCloseoutRowsTitle")}</span>
          <button
            className="button-link secondary"
            data-api-key-models-probe-closeout-load="support-action-log"
            disabled={isLoadingRows || managementKey.trim().length === 0}
            onClick={loadProbeRows}
            type="button"
          >
            {isLoadingRows
              ? t("support.apiKeyModelsProbeCloseoutRowsLoading")
              : t("support.apiKeyModelsProbeCloseoutRowsLoad")}
          </button>
          <select
            aria-label={t("support.apiKeyModelsProbeCloseoutRowsSelect")}
            data-api-key-models-probe-closeout-row-select="true"
            disabled={rows.length === 0}
            onChange={(event) => {
              const nextRow = rows.find((row) => row.id === event.target.value);

              if (nextRow) {
                applyProbeCloseoutRow(nextRow);
              }
            }}
            value={selectedRowId}
          >
            {rows.length > 0 ? (
              rows.map((row) => (
                <option key={row.id} value={row.id}>
                  {row.closeoutStatus ?? "n/a"} - {row.id}
                </option>
              ))
            ) : (
              <option value="">
                {t("support.apiKeyModelsProbeCloseoutRowsSelect")}
              </option>
            )}
          </select>
          {selectedRow ? (
            <code data-api-key-models-probe-closeout-prefilled="true">
              status={selectedRow.closeoutStatus ?? "n/a"}; probe=
              {String(selectedRow.probeOk)}
            </code>
          ) : null}
          {rowLoadError ? (
            <p className="support-closeout-post-error" role="alert">
              {rowLoadError}
            </p>
          ) : null}
        </div>
        <label>
          <span>{t("support.closeoutPostEvidenceHrefs")}</span>
          <textarea
            data-api-key-models-probe-closeout-evidence="true"
            onChange={(event) => setEvidenceHrefs(event.target.value)}
            placeholder="/v1/models"
            rows={4}
            value={evidenceHrefs}
          />
        </label>
        <label>
          <span>{t("support.closeoutPostOperatorNote")}</span>
          <textarea
            data-api-key-models-probe-closeout-note="true"
            onChange={(event) => setOperatorNote(event.target.value)}
            placeholder={t("support.apiKeyModelsProbeCloseoutNotePlaceholder")}
            rows={3}
            value={operatorNote}
          />
        </label>
        <div
          className="support-closeout-post-preview"
          data-api-key-models-probe-closeout-request-preview="true"
        >
          <span>{t("support.closeoutPostRequest")}</span>
          <code>
            action=apply_closeout_action; closeout_action=
            {selectedAction?.action ?? "n/a"}; closeout_status=
            {selectedAction?.closeoutStatus ??
              selectedRow?.closeoutStatus ??
              "n/a"}
          </code>
          {selectedRow ? (
            <a href={selectedRow.actionLogHref}>
              {t("support.closeoutExecutionActionLog")}
            </a>
          ) : null}
        </div>
      </div>
      <div
        className="support-closeout-audit-links"
        data-api-key-models-probe-closeout-exports="true"
      >
        <a href={jsonHref}>{t("support.closeoutAuditJson")}</a>
        <a href={auditHref}>
          {t("support.apiKeyModelsProbeCloseoutAuditQueue")}
        </a>
        <a href={readyHref}>
          {t("support.apiKeyModelsProbeCloseoutReadyQueue")}
        </a>
      </div>
      <button
        className="button-link"
        data-api-key-models-probe-closeout-submit="apply_closeout_action"
        disabled={!canSubmit}
        onClick={submitProbeCloseout}
        type="button"
      >
        {isSubmittingCloseout
          ? t("support.closeoutPostSubmitting")
          : t("support.apiKeyModelsProbeCloseoutSubmit")}
      </button>
      {closeoutResult ? (
        <div
          className="support-closeout-post-result"
          data-api-key-models-probe-closeout-result={closeoutResult.status}
          role="status"
        >
          <strong>
            {closeoutResult.status === "recorded"
              ? t("support.closeoutPostRecorded")
              : closeoutResult.status === "blocked"
                ? t("support.closeoutPostBlocked")
                : t("support.closeoutPostFailed")}
          </strong>
          <dl>
            <div>
              <dt>{t("support.closeoutPostAppliedStatus")}</dt>
              <dd>{closeoutResult.appliedStatus ?? "n/a"}</dd>
            </div>
            <div>
              <dt>{t("support.closeoutPostReceipt")}</dt>
              <dd>{closeoutResult.receiptId ?? "n/a"}</dd>
            </div>
          </dl>
          {closeoutResult.closeoutReceiptHref ? (
            <a href={closeoutResult.closeoutReceiptHref}>
              {t("support.closeoutPostReceipt")}
            </a>
          ) : null}
          {closeoutResult.blockedReasons.length > 0 ? (
            <ul>
              {closeoutResult.blockedReasons.map((reason) => (
                <li key={reason}>{reason}</li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

function SupportApiKeyAuthenticatedSmokeCloseoutBoard({
  t,
}: {
  t: (key: string) => string;
}) {
  const [managementKey, setManagementKey] = useState("");
  const [rows, setRows] = useState<
    Array<SupportApiKeyAuthenticatedSmokeCloseoutRow>
  >([]);
  const [selectedRowId, setSelectedRowId] = useState("");
  const [evidenceHrefs, setEvidenceHrefs] = useState("");
  const [operatorNote, setOperatorNote] = useState("");
  const [isLoadingRows, setIsLoadingRows] = useState(false);
  const [rowLoadError, setRowLoadError] = useState<string | null>(null);
  const [isSubmittingCloseout, setIsSubmittingCloseout] = useState(false);
  const [closeoutResult, setCloseoutResult] =
    useState<SupportApiKeyRetryOutcomeCloseoutResult | null>(null);
  const [redactionReviewPack, setRedactionReviewPack] =
    useState<SupportApiKeyAuthenticatedSmokeRedactionReviewPack | null>(null);
  const [productionLaunchReviewPack, setProductionLaunchReviewPack] =
    useState<SupportApiKeyAuthenticatedSmokeProductionLaunchReviewPack | null>(
      null,
    );
  const [isLoadingRedactionReview, setIsLoadingRedactionReview] =
    useState(false);
  const [isLoadingProductionLaunchReview, setIsLoadingProductionLaunchReview] =
    useState(false);
  const [isSubmittingRedactionBatch, setIsSubmittingRedactionBatch] =
    useState(false);
  const [redactionReviewError, setRedactionReviewError] = useState<
    string | null
  >(null);
  const [productionLaunchReviewError, setProductionLaunchReviewError] =
    useState<string | null>(null);
  const [productionLaunchCloseoutResult, setProductionLaunchCloseoutResult] =
    useState<SupportApiKeyRetryOutcomeCloseoutResult | null>(null);
  const [
    productionLaunchReconciliationRows,
    setProductionLaunchReconciliationRows,
  ] = useState<Array<SupportCloseoutReconciliationRow>>([]);
  const [
    productionLaunchReconciliationActionLogId,
    setProductionLaunchReconciliationActionLogId,
  ] = useState<string | null>(null);
  const [
    isLoadingProductionLaunchReconciliation,
    setIsLoadingProductionLaunchReconciliation,
  ] = useState(false);
  const [
    submittingProductionLaunchActionLogId,
    setSubmittingProductionLaunchActionLogId,
  ] = useState<string | null>(null);
  const [redactionBatchResult, setRedactionBatchResult] =
    useState<SupportCloseoutBatchSubmitReceipt | null>(null);
  const [
    redactionBatchReconciliationRows,
    setRedactionBatchReconciliationRows,
  ] = useState<Array<SupportCloseoutReconciliationRow>>([]);
  const [
    redactionBatchReconciliationGate,
    setRedactionBatchReconciliationGate,
  ] = useState<SupportCloseoutReconciliationGateEvaluation | null>(null);
  const [
    isLoadingRedactionBatchReconciliation,
    setIsLoadingRedactionBatchReconciliation,
  ] = useState(false);
  const selectedRow =
    rows.find((row) => row.id === selectedRowId) ?? rows[0] ?? null;
  const selectedAction = selectedRow?.closeoutAction ?? null;
  const canSubmit =
    managementKey.trim().length > 0 &&
    Boolean(selectedRow) &&
    Boolean(selectedAction?.body) &&
    !isSubmittingCloseout;
  const jsonHref = buildApiKeyAuthenticatedSmokeCloseoutHref({
    closeoutStatus: "all",
    format: "support-action-log",
  });
  const auditHref = buildApiKeyAuthenticatedSmokeCloseoutHref({
    closeoutStatus: "missing_audit_verification",
    format: "support-action-log",
  });
  const evidenceHref = buildApiKeyAuthenticatedSmokeCloseoutHref({
    closeoutStatus: "missing_required_evidence",
    format: "support-action-log",
  });
  const readyHref = buildApiKeyAuthenticatedSmokeCloseoutHref({
    closeoutStatus: "ready_to_close",
    format: "support-action-log",
  });
  const redactedHref = buildApiKeyAuthenticatedSmokeCloseoutHref({
    format: "support-action-log",
    redactionStatus: "redacted",
  });
  const cleanHref = buildApiKeyAuthenticatedSmokeCloseoutHref({
    format: "support-action-log",
    redactionStatus: "clean",
  });
  const launchReadyHref = buildApiKeyAuthenticatedSmokeCloseoutHref({
    format: "support-action-log",
    productionLaunchStatus: "ready_for_launch",
  });
  const launchBlockedHref = buildApiKeyAuthenticatedSmokeCloseoutHref({
    format: "support-action-log",
    productionLaunchStatus: "not_ready_for_launch",
  });
  const markdownHref = buildApiKeyAuthenticatedSmokeCloseoutHref({
    closeoutStatus: "all",
    format: "support-action-log-markdown",
  });
  const csvHref = buildApiKeyAuthenticatedSmokeCloseoutHref({
    closeoutStatus: "all",
    format: "support-action-log-csv",
  });
  const redactionReviewHref = buildApiKeyAuthenticatedSmokeCloseoutHref({
    format: "support-action-log-redaction-review",
    redactionStatus: "redacted",
  });
  const redactionReviewMarkdownHref = buildApiKeyAuthenticatedSmokeCloseoutHref(
    {
      format: "support-action-log-redaction-review-markdown",
      redactionStatus: "redacted",
    },
  );
  const redactionReviewCsvHref = buildApiKeyAuthenticatedSmokeCloseoutHref({
    format: "support-action-log-redaction-review-csv",
    redactionStatus: "redacted",
  });
  const redactionReviewLaunchReadyHref =
    buildApiKeyAuthenticatedSmokeCloseoutHref({
      format: "support-action-log-redaction-review",
      productionLaunchStatus: "ready_for_launch",
      redactionStatus: "redacted",
    });
  const redactionReviewLaunchBlockedHref =
    buildApiKeyAuthenticatedSmokeCloseoutHref({
      format: "support-action-log-redaction-review",
      productionLaunchStatus: "not_ready_for_launch",
      redactionStatus: "redacted",
    });
  const redactionReviewCloseoutBatchHref =
    buildApiKeyAuthenticatedSmokeCloseoutHref({
      format: "support-action-log-redaction-review-closeout-batch",
      redactionStatus: "redacted",
    });
  const redactionReviewCloseoutBatchMarkdownHref =
    buildApiKeyAuthenticatedSmokeCloseoutHref({
      format: "support-action-log-redaction-review-closeout-batch-markdown",
      redactionStatus: "redacted",
    });
  const redactionReviewCloseoutBatchCsvHref =
    buildApiKeyAuthenticatedSmokeCloseoutHref({
      format: "support-action-log-redaction-review-closeout-batch-csv",
      redactionStatus: "redacted",
    });
  const productionLaunchReviewHref = buildApiKeyAuthenticatedSmokeCloseoutHref({
    format: "support-action-log-production-launch-review",
  });
  const productionLaunchReviewMarkdownHref =
    buildApiKeyAuthenticatedSmokeCloseoutHref({
      format: "support-action-log-production-launch-review-markdown",
    });
  const productionLaunchReviewCsvHref =
    buildApiKeyAuthenticatedSmokeCloseoutHref({
      format: "support-action-log-production-launch-review-csv",
    });
  const redactionBatchReconciliationSummary = {
    auditAttachmentRequired: redactionBatchReconciliationRows.filter(
      (row) => row.reconciliationStatus === "audit_attachment_required",
    ).length,
    blockedNeedsReplay: redactionBatchReconciliationRows.filter(
      (row) => row.reconciliationStatus === "blocked_needs_replay",
    ).length,
    closeReady: redactionBatchReconciliationRows.filter(
      (row) => row.reconciliationStatus === "close_ready",
    ).length,
    evidenceAttachmentRequired: redactionBatchReconciliationRows.filter(
      (row) => row.reconciliationStatus === "evidence_attachment_required",
    ).length,
    total: redactionBatchReconciliationRows.length,
  };
  const redactionBatchClientGate =
    evaluateApiKeyAuthenticatedSmokePostBatchClientGate({
      expectation:
        redactionReviewPack?.closeoutBatchRequest
          ?.postBatchReconciliationExpectation ?? null,
      summary: redactionBatchReconciliationSummary,
    });

  async function loadSmokeRows() {
    if (managementKey.trim().length === 0) {
      setRowLoadError(t("support.closeoutPostRowsMissingKey"));
      return;
    }

    setIsLoadingRows(true);
    setRowLoadError(null);
    setCloseoutResult(null);

    try {
      const response = await fetch(jsonHref, {
        headers: {
          Authorization: `Bearer ${managementKey.trim()}`,
        },
      });
      const payload = await response.json().catch(() => null);

      if (!response.ok) {
        throw new Error(readApiMessage(payload) ?? response.statusText);
      }

      const nextRows = readApiKeyAuthenticatedSmokeCloseoutRows(payload);
      setRows(nextRows);

      if (nextRows.length === 0) {
        setSelectedRowId("");
        setEvidenceHrefs("");
        setOperatorNote("");
        setRowLoadError(t("support.apiKeyAuthenticatedSmokeCloseoutRowsEmpty"));
        return;
      }

      applySmokeCloseoutRow(nextRows[0]);
    } catch (caught) {
      setRows([]);
      setSelectedRowId("");
      setRowLoadError(
        caught instanceof Error ? caught.message : String(caught),
      );
    } finally {
      setIsLoadingRows(false);
    }
  }

  function applySmokeCloseoutRow(
    row: SupportApiKeyAuthenticatedSmokeCloseoutRow,
  ) {
    const blockerHref =
      row.closeoutStatus === "missing_audit_verification"
        ? auditHref
        : row.closeoutStatus === "missing_required_evidence"
          ? evidenceHref
          : row.actionLogHref;

    setSelectedRowId(row.id);
    setEvidenceHrefs(
      uniqueStringValues([
        ...row.evidenceHrefs,
        "/api/keys",
        "/v1/models",
        row.actionLogHref,
        blockerHref,
      ]).join("\n"),
    );
    setOperatorNote(
      `${t("support.apiKeyAuthenticatedSmokeCloseoutPrefilledNote")} ${row.smokeStatus ?? "n/a"} / ${row.closeoutStatus ?? "n/a"}`,
    );
    setCloseoutResult(null);
    setRowLoadError(null);
  }

  async function loadRedactionReviewPack() {
    if (managementKey.trim().length === 0) {
      setRedactionReviewError(t("support.closeoutPostRowsMissingKey"));
      return;
    }

    setIsLoadingRedactionReview(true);
    setRedactionReviewError(null);
    setRedactionBatchResult(null);
    setRedactionBatchReconciliationRows([]);

    try {
      const batchResponse = await fetch(redactionReviewCloseoutBatchHref, {
        headers: {
          Authorization: `Bearer ${managementKey.trim()}`,
        },
      });
      const batchPayload = await batchResponse.json().catch(() => null);
      const batchPack = batchResponse.ok
        ? readApiKeyAuthenticatedSmokeRedactionReviewPack(batchPayload)
        : null;

      const reviewResponse = await fetch(redactionReviewHref, {
        headers: {
          Authorization: `Bearer ${managementKey.trim()}`,
        },
      });
      const reviewPayload = await reviewResponse.json().catch(() => null);
      const reviewPack = reviewResponse.ok
        ? readApiKeyAuthenticatedSmokeRedactionReviewPack(reviewPayload)
        : null;
      const mergedPack = mergeApiKeyAuthenticatedSmokeRedactionReviewPacks({
        batchPack,
        reviewPack,
      });

      if (!mergedPack) {
        throw new Error(
          readApiMessage(batchPayload) ??
            readApiMessage(reviewPayload) ??
            batchResponse.statusText ??
            reviewResponse.statusText,
        );
      }

      setRedactionReviewPack(mergedPack);
    } catch (caught) {
      setRedactionReviewPack(null);
      setRedactionReviewError(
        caught instanceof Error ? caught.message : String(caught),
      );
    } finally {
      setIsLoadingRedactionReview(false);
    }
  }

  async function loadProductionLaunchReviewPack() {
    if (managementKey.trim().length === 0) {
      setProductionLaunchReviewError(t("support.closeoutPostRowsMissingKey"));
      return;
    }

    setIsLoadingProductionLaunchReview(true);
    setProductionLaunchReviewError(null);
    setProductionLaunchCloseoutResult(null);
    setProductionLaunchReconciliationRows([]);
    setProductionLaunchReconciliationActionLogId(null);

    try {
      const response = await fetch(productionLaunchReviewHref, {
        headers: {
          Authorization: `Bearer ${managementKey.trim()}`,
        },
      });
      const payload = await response.json().catch(() => null);

      if (!response.ok) {
        throw new Error(readApiMessage(payload) ?? response.statusText);
      }

      setProductionLaunchReviewPack(
        readApiKeyAuthenticatedSmokeProductionLaunchReviewPack(payload),
      );
    } catch (caught) {
      setProductionLaunchReviewPack(null);
      setProductionLaunchReviewError(
        caught instanceof Error ? caught.message : String(caught),
      );
    } finally {
      setIsLoadingProductionLaunchReview(false);
    }
  }

  async function submitProductionLaunchCloseout(
    item: SupportApiKeyAuthenticatedSmokeProductionLaunchReviewPack["reviewItems"][number],
  ) {
    if (
      !item.closeoutRequestBody ||
      item.operatorDecision !== "attach_launch_evidence" ||
      managementKey.trim().length === 0 ||
      submittingProductionLaunchActionLogId
    ) {
      return;
    }

    setSubmittingProductionLaunchActionLogId(item.actionLogId);
    setProductionLaunchCloseoutResult(null);
    setProductionLaunchReviewError(null);

    try {
      const response = await fetch("/api/billing/support-tickets", {
        body: JSON.stringify({
          ...item.closeoutRequestBody,
          evidence_hrefs: uniqueStringValues([
            ...item.evidenceHrefs,
            ...item.requiredEvidenceHrefs,
            productionLaunchReviewPack?.exportHrefs.readyQueue ?? "",
            productionLaunchReviewPack?.exportHrefs.json ?? "",
          ]),
          operator_note: `Attach authenticated-smoke production launch evidence from action_log_id=${item.actionLogId}.`,
        }),
        headers: {
          Authorization: `Bearer ${managementKey.trim()}`,
          "content-type": "application/json",
        },
        method: "POST",
      });
      const payload = await response.json().catch(() => null);

      if (!response.ok && response.status !== 409) {
        throw new Error(readApiMessage(payload) ?? response.statusText);
      }

      const nextCloseoutResult = readApiKeyRetryOutcomeCloseoutResult(
        payload,
        response.ok
          ? "recorded"
          : response.status === 409
            ? "blocked"
            : "error",
      );
      setProductionLaunchCloseoutResult(nextCloseoutResult);
      await loadProductionLaunchCloseoutReconciliation({
        actionLogId: item.actionLogId,
        href: item.closeoutReconciliationHref,
        receiptId: nextCloseoutResult.receiptId,
        silent: true,
      });
    } catch (caught) {
      setProductionLaunchCloseoutResult({
        appliedStatus: "error",
        blockedReasons: [
          caught instanceof Error ? caught.message : String(caught),
        ],
        closeoutReceiptHref: null,
        durableEntryIds: [],
        receiptId: null,
        status: "error",
      });
    } finally {
      setSubmittingProductionLaunchActionLogId(null);
    }
  }

  async function loadProductionLaunchCloseoutReconciliation(input?: {
    actionLogId?: string | null;
    href?: string | null;
    receiptId?: string | null;
    silent?: boolean;
  }) {
    const actionLogId =
      input?.actionLogId ?? productionLaunchReconciliationActionLogId;
    const reviewItem = actionLogId
      ? productionLaunchReviewPack?.reviewItems.find(
          (item) => item.actionLogId === actionLogId,
        )
      : productionLaunchReviewPack?.reviewItems.find(
          (item) => item.operatorDecision === "attach_launch_evidence",
        );
    const reconciliationHref =
      input?.href ?? reviewItem?.closeoutReconciliationHref ?? null;
    const selectedActionLogId = actionLogId ?? reviewItem?.actionLogId ?? null;

    if (
      !reconciliationHref ||
      !selectedActionLogId ||
      managementKey.trim().length === 0
    ) {
      setProductionLaunchReviewError(t("support.closeoutPostRowsMissingKey"));
      return;
    }

    if (!input?.silent) {
      setIsLoadingProductionLaunchReconciliation(true);
    }

    setProductionLaunchReviewError(null);

    try {
      const response = await fetch(reconciliationHref, {
        headers: {
          Authorization: `Bearer ${managementKey.trim()}`,
        },
      });
      const payload = await response.json().catch(() => null);

      if (!response.ok) {
        throw new Error(readApiMessage(payload) ?? response.statusText);
      }

      const rows = readCloseoutReconciliationRows(payload).filter((row) => {
        if (input?.receiptId && row.closeoutReceiptId === input.receiptId) {
          return true;
        }

        return row.actionLogId === selectedActionLogId;
      });

      setProductionLaunchReconciliationActionLogId(selectedActionLogId);
      setProductionLaunchReconciliationRows(rows);
    } catch (caught) {
      setProductionLaunchReconciliationRows([]);
      setProductionLaunchReviewError(
        caught instanceof Error ? caught.message : String(caught),
      );
    } finally {
      setIsLoadingProductionLaunchReconciliation(false);
    }
  }

  async function loadRedactionBatchReconciliation(input?: {
    silent?: boolean;
  }) {
    const closeoutBatchRequest = redactionReviewPack?.closeoutBatchRequest;
    const reconciliationHref =
      closeoutBatchRequest?.postBatchReconciliationExpectation
        ?.verificationHref ??
      closeoutBatchRequest?.followupExportHrefs.closeoutReconciliation;

    if (!reconciliationHref || managementKey.trim().length === 0) {
      setRedactionReviewError(t("support.closeoutPostRowsMissingKey"));
      return;
    }

    if (!input?.silent) {
      setIsLoadingRedactionBatchReconciliation(true);
    }

    setRedactionReviewError(null);

    try {
      const response = await fetch(reconciliationHref, {
        headers: {
          Authorization: `Bearer ${managementKey.trim()}`,
        },
      });
      const payload = await response.json().catch(() => null);

      if (!response.ok) {
        throw new Error(readApiMessage(payload) ?? response.statusText);
      }

      const selectedActionLogIds = new Set([
        ...(closeoutBatchRequest?.selectedActionLogIds ?? []),
        ...(redactionBatchResult?.childReceipts.map(
          (receipt) => receipt.actionLogId,
        ) ?? []),
      ]);
      const rows = readCloseoutReconciliationRows(payload);
      setRedactionBatchReconciliationGate(
        readSupportCloseoutReconciliationGateEvaluation(payload),
      );

      setRedactionBatchReconciliationRows(
        selectedActionLogIds.size > 0
          ? rows.filter((row) => selectedActionLogIds.has(row.actionLogId))
          : rows,
      );
    } catch (caught) {
      setRedactionBatchReconciliationRows([]);
      setRedactionBatchReconciliationGate(null);
      setRedactionReviewError(
        caught instanceof Error ? caught.message : String(caught),
      );
    } finally {
      setIsLoadingRedactionBatchReconciliation(false);
    }
  }

  async function submitRedactionReviewBatch() {
    const batchBody = redactionReviewPack?.closeoutBatchRequest?.body;

    if (
      !batchBody ||
      managementKey.trim().length === 0 ||
      isSubmittingRedactionBatch
    ) {
      return;
    }

    setIsSubmittingRedactionBatch(true);
    setRedactionBatchResult(null);
    setRedactionBatchReconciliationRows([]);
    setRedactionReviewError(null);

    try {
      const response = await fetch("/api/billing/support-tickets", {
        body: JSON.stringify(batchBody),
        headers: {
          Authorization: `Bearer ${managementKey.trim()}`,
          "content-type": "application/json",
        },
        method: "POST",
      });
      const payload = await response.json().catch(() => null);

      if (!response.ok && response.status !== 409) {
        throw new Error(readApiMessage(payload) ?? response.statusText);
      }

      const receipt = readCloseoutBatchSubmitReceipt(
        payload,
        response.ok
          ? "recorded"
          : response.status === 409
            ? "blocked"
            : "error",
      );
      setRedactionBatchResult(receipt);
      await loadRedactionBatchReconciliation({ silent: true });
    } catch (caught) {
      setRedactionBatchResult({
        action: "apply_closeout_batch",
        blockedCount: 1,
        childReceipts: [],
        id: null,
        leadDecision: "close_ready",
        nextOperatorStep:
          caught instanceof Error ? caught.message : String(caught),
        recordedCount: 0,
        requestedCount:
          redactionReviewPack?.closeoutBatchRequest?.selectedCount ?? 0,
        selectedActionLogIds:
          redactionReviewPack?.closeoutBatchRequest?.selectedActionLogIds ?? [],
        selectedReceiptIds: [],
        skipped: [],
        skippedCount: 0,
        status: "error",
      });
    } finally {
      setIsSubmittingRedactionBatch(false);
    }
  }

  async function submitSmokeCloseout() {
    if (!canSubmit || !selectedRow || !selectedAction?.body) {
      return;
    }

    setIsSubmittingCloseout(true);
    setCloseoutResult(null);

    try {
      const requestBody = {
        ...selectedAction.body,
        evidence_hrefs: splitEvidenceHrefs(evidenceHrefs),
        operator_note: operatorNote.trim() || null,
      };
      const response = await fetch("/api/billing/support-tickets", {
        body: JSON.stringify(requestBody),
        headers: {
          Authorization: `Bearer ${managementKey.trim()}`,
          "content-type": "application/json",
        },
        method: "POST",
      });
      const payload = await response.json().catch(() => null);

      if (!response.ok && response.status !== 409) {
        throw new Error(readApiMessage(payload) ?? response.statusText);
      }

      setCloseoutResult(
        readApiKeyRetryOutcomeCloseoutResult(
          payload,
          response.ok
            ? "recorded"
            : response.status === 409
              ? "blocked"
              : "error",
        ),
      );
    } catch (caught) {
      setCloseoutResult({
        appliedStatus: "error",
        blockedReasons: [
          caught instanceof Error ? caught.message : String(caught),
        ],
        closeoutReceiptHref: null,
        durableEntryIds: [],
        receiptId: null,
        status: "error",
      });
    } finally {
      setIsSubmittingCloseout(false);
    }
  }

  return (
    <section
      className="support-closeout-post-console"
      data-contract-marker="support-api-key-authenticated-smoke-closeout-controls"
    >
      <div>
        <h3>{t("support.apiKeyAuthenticatedSmokeCloseoutTitle")}</h3>
        <p>{t("support.apiKeyAuthenticatedSmokeCloseoutBody")}</p>
      </div>
      <div
        className="support-closeout-post-grid"
        data-api-key-authenticated-smoke-closeout-controls="true"
      >
        <label>
          <span>{t("support.closeoutPostManagementKey")}</span>
          <input
            autoComplete="off"
            data-api-key-authenticated-smoke-closeout-management-key="true"
            onChange={(event) => setManagementKey(event.target.value)}
            placeholder="sk-agw_..."
            type="password"
            value={managementKey}
          />
        </label>
        <div
          className="support-closeout-post-row-loader"
          data-api-key-authenticated-smoke-closeout-prefill="support-action-log"
        >
          <span>{t("support.apiKeyAuthenticatedSmokeCloseoutRowsTitle")}</span>
          <button
            className="button-link secondary"
            data-api-key-authenticated-smoke-closeout-load="support-action-log"
            disabled={isLoadingRows || managementKey.trim().length === 0}
            onClick={loadSmokeRows}
            type="button"
          >
            {isLoadingRows
              ? t("support.apiKeyAuthenticatedSmokeCloseoutRowsLoading")
              : t("support.apiKeyAuthenticatedSmokeCloseoutRowsLoad")}
          </button>
          <select
            aria-label={t("support.apiKeyAuthenticatedSmokeCloseoutRowsSelect")}
            data-api-key-authenticated-smoke-closeout-row-select="true"
            disabled={rows.length === 0}
            onChange={(event) => {
              const nextRow = rows.find((row) => row.id === event.target.value);

              if (nextRow) {
                applySmokeCloseoutRow(nextRow);
              }
            }}
            value={selectedRowId}
          >
            {rows.length > 0 ? (
              rows.map((row) => (
                <option key={row.id} value={row.id}>
                  {row.smokeStatus ?? "n/a"} / {row.closeoutStatus ?? "n/a"} -{" "}
                  {row.id}
                </option>
              ))
            ) : (
              <option value="">
                {t("support.apiKeyAuthenticatedSmokeCloseoutRowsSelect")}
              </option>
            )}
          </select>
          {selectedRow ? (
            <code data-api-key-authenticated-smoke-closeout-prefilled="true">
              status={selectedRow.closeoutStatus ?? "n/a"}; smoke=
              {selectedRow.smokeStatus ?? "n/a"}; redacted=
              {selectedRow.redactedFieldPaths.length}
            </code>
          ) : null}
          {rowLoadError ? (
            <p className="support-closeout-post-error" role="alert">
              {rowLoadError}
            </p>
          ) : null}
        </div>
        <label>
          <span>{t("support.closeoutPostEvidenceHrefs")}</span>
          <textarea
            data-api-key-authenticated-smoke-closeout-evidence="true"
            onChange={(event) => setEvidenceHrefs(event.target.value)}
            placeholder="/api/keys&#10;/v1/models"
            rows={4}
            value={evidenceHrefs}
          />
        </label>
        <label>
          <span>{t("support.closeoutPostOperatorNote")}</span>
          <textarea
            data-api-key-authenticated-smoke-closeout-note="true"
            onChange={(event) => setOperatorNote(event.target.value)}
            placeholder={t(
              "support.apiKeyAuthenticatedSmokeCloseoutNotePlaceholder",
            )}
            rows={3}
            value={operatorNote}
          />
        </label>
        <div
          className="support-closeout-post-preview"
          data-api-key-authenticated-smoke-closeout-request-preview="true"
        >
          <span>{t("support.closeoutPostRequest")}</span>
          <code>
            action=apply_closeout_action; support_action=
            api_key_authenticated_smoke; closeout_action=
            {selectedAction?.action ?? "n/a"}; closeout_status=
            {selectedAction?.closeoutStatus ??
              selectedRow?.closeoutStatus ??
              "n/a"}
          </code>
          {selectedRow ? (
            <a href={selectedRow.actionLogHref}>
              {t("support.closeoutExecutionActionLog")}
            </a>
          ) : null}
        </div>
      </div>
      <div
        className="support-closeout-audit-links"
        data-api-key-authenticated-smoke-closeout-exports="true"
      >
        <a href={jsonHref}>{t("support.closeoutAuditJson")}</a>
        <a href={markdownHref}>{t("support.actionLogCloseoutMarkdown")}</a>
        <a href={csvHref}>{t("support.actionLogCloseoutCsv")}</a>
        <a href={auditHref}>
          {t("support.apiKeyAuthenticatedSmokeCloseoutAuditQueue")}
        </a>
        <a href={evidenceHref}>
          {t("support.apiKeyAuthenticatedSmokeCloseoutEvidenceQueue")}
        </a>
        <a href={readyHref}>
          {t("support.apiKeyAuthenticatedSmokeCloseoutReadyQueue")}
        </a>
        <a href={redactedHref}>
          {t("support.apiKeyAuthenticatedSmokeCloseoutRedactedQueue")}
        </a>
        <a href={cleanHref}>
          {t("support.apiKeyAuthenticatedSmokeCloseoutCleanQueue")}
        </a>
        <a href={launchReadyHref}>
          {t("support.apiKeyAuthenticatedSmokeCloseoutLaunchReadyQueue")}
        </a>
        <a href={launchBlockedHref}>
          {t("support.apiKeyAuthenticatedSmokeCloseoutLaunchBlockedQueue")}
        </a>
      </div>
      <div
        className="support-closeout-post-preview"
        data-api-key-authenticated-smoke-redaction-review-console="true"
      >
        <div>
          <span>
            {t("support.apiKeyAuthenticatedSmokeRedactionReviewTitle")}
          </span>
          <p>{t("support.apiKeyAuthenticatedSmokeRedactionReviewBody")}</p>
        </div>
        <div
          className="support-closeout-audit-links"
          data-api-key-authenticated-smoke-redaction-review-exports="true"
        >
          <a href={redactionReviewHref}>
            {t("support.apiKeyAuthenticatedSmokeRedactionReviewJson")}
          </a>
          <a href={redactionReviewMarkdownHref}>
            {t("support.apiKeyAuthenticatedSmokeRedactionReviewMarkdown")}
          </a>
          <a href={redactionReviewCsvHref}>
            {t("support.apiKeyAuthenticatedSmokeRedactionReviewCsv")}
          </a>
          <a href={redactionReviewLaunchReadyHref}>
            {t(
              "support.apiKeyAuthenticatedSmokeRedactionReviewLaunchReadyQueue",
            )}
          </a>
          <a href={redactionReviewLaunchBlockedHref}>
            {t(
              "support.apiKeyAuthenticatedSmokeRedactionReviewLaunchBlockedQueue",
            )}
          </a>
          <a
            data-api-key-authenticated-smoke-redaction-review-closeout-batch-export="json"
            href={redactionReviewCloseoutBatchHref}
          >
            {t("support.apiKeyAuthenticatedSmokeRedactionReviewBatchJson")}
          </a>
          <a
            data-api-key-authenticated-smoke-redaction-review-closeout-batch-export="markdown"
            href={redactionReviewCloseoutBatchMarkdownHref}
          >
            {t("support.apiKeyAuthenticatedSmokeRedactionReviewBatchMarkdown")}
          </a>
          <a
            data-api-key-authenticated-smoke-redaction-review-closeout-batch-export="csv"
            href={redactionReviewCloseoutBatchCsvHref}
          >
            {t("support.apiKeyAuthenticatedSmokeRedactionReviewBatchCsv")}
          </a>
          <a
            data-api-key-authenticated-smoke-production-launch-review-export="json"
            href={productionLaunchReviewHref}
          >
            {t("support.apiKeyAuthenticatedSmokeProductionLaunchReviewJson")}
          </a>
          <a
            data-api-key-authenticated-smoke-production-launch-review-export="markdown"
            href={productionLaunchReviewMarkdownHref}
          >
            {t(
              "support.apiKeyAuthenticatedSmokeProductionLaunchReviewMarkdown",
            )}
          </a>
          <a
            data-api-key-authenticated-smoke-production-launch-review-export="csv"
            href={productionLaunchReviewCsvHref}
          >
            {t("support.apiKeyAuthenticatedSmokeProductionLaunchReviewCsv")}
          </a>
        </div>
        <div
          className="support-closeout-post-preview"
          data-api-key-authenticated-smoke-production-launch-review-console="true"
        >
          <div>
            <span>
              {t("support.apiKeyAuthenticatedSmokeProductionLaunchReviewTitle")}
            </span>
            <p>
              {t("support.apiKeyAuthenticatedSmokeProductionLaunchReviewBody")}
            </p>
          </div>
          <button
            className="button-link secondary"
            data-api-key-authenticated-smoke-production-launch-review-load="support-action-log-production-launch-review"
            disabled={
              isLoadingProductionLaunchReview ||
              managementKey.trim().length === 0
            }
            onClick={loadProductionLaunchReviewPack}
            type="button"
          >
            {isLoadingProductionLaunchReview
              ? t(
                  "support.apiKeyAuthenticatedSmokeProductionLaunchReviewLoading",
                )
              : t("support.apiKeyAuthenticatedSmokeProductionLaunchReviewLoad")}
          </button>
          {productionLaunchReviewError ? (
            <p className="support-closeout-post-error" role="alert">
              {productionLaunchReviewError}
            </p>
          ) : null}
          {productionLaunchReviewPack ? (
            <div data-api-key-authenticated-smoke-production-launch-review-pack="loaded">
              <dl>
                <div>
                  <dt>
                    {t(
                      "support.apiKeyAuthenticatedSmokeProductionLaunchReviewTotal",
                    )}
                  </dt>
                  <dd>{productionLaunchReviewPack.summary.totalEntries}</dd>
                </div>
                <div>
                  <dt>
                    {t(
                      "support.apiKeyAuthenticatedSmokeProductionLaunchReviewReady",
                    )}
                  </dt>
                  <dd>
                    {productionLaunchReviewPack.summary.readyForLaunchEntries}
                  </dd>
                </div>
                <div>
                  <dt>
                    {t(
                      "support.apiKeyAuthenticatedSmokeProductionLaunchReviewBlocked",
                    )}
                  </dt>
                  <dd>
                    {
                      productionLaunchReviewPack.summary
                        .notReadyForLaunchEntries
                    }
                  </dd>
                </div>
                <div>
                  <dt>
                    {t(
                      "support.apiKeyAuthenticatedSmokeProductionLaunchReviewAttachable",
                    )}
                  </dt>
                  <dd>
                    {
                      productionLaunchReviewPack.summary
                        .launchEvidenceAllowedEntries
                    }
                  </dd>
                </div>
                <div>
                  <dt>
                    {t(
                      "support.apiKeyAuthenticatedSmokeProductionLaunchReviewRedactedBlockers",
                    )}
                  </dt>
                  <dd>
                    {productionLaunchReviewPack.summary.redactedSecretBlockers}
                  </dd>
                </div>
              </dl>
              <div className="support-closeout-audit-links">
                {productionLaunchReviewPack.exportHrefs.readyQueue ? (
                  <a href={productionLaunchReviewPack.exportHrefs.readyQueue}>
                    {t(
                      "support.apiKeyAuthenticatedSmokeProductionLaunchReviewReadyQueue",
                    )}
                  </a>
                ) : null}
                {productionLaunchReviewPack.exportHrefs.blockedQueue ? (
                  <a href={productionLaunchReviewPack.exportHrefs.blockedQueue}>
                    {t(
                      "support.apiKeyAuthenticatedSmokeProductionLaunchReviewBlockedQueue",
                    )}
                  </a>
                ) : null}
                {productionLaunchReviewPack.exportHrefs.redactionReview ? (
                  <a
                    href={
                      productionLaunchReviewPack.exportHrefs.redactionReview
                    }
                  >
                    {t(
                      "support.apiKeyAuthenticatedSmokeProductionLaunchReviewRedactionReview",
                    )}
                  </a>
                ) : null}
              </div>
              <textarea
                data-api-key-authenticated-smoke-production-launch-review-copy="operator_followup"
                readOnly
                rows={8}
                value={buildApiKeyAuthenticatedSmokeProductionLaunchHandoff(
                  productionLaunchReviewPack,
                )}
              />
              <div
                className="support-closeout-batch-history-table"
                data-api-key-authenticated-smoke-production-launch-review-items="true"
              >
                <table>
                  <thead>
                    <tr>
                      <th>
                        {t(
                          "support.apiKeyAuthenticatedSmokeProductionLaunchReviewActionLog",
                        )}
                      </th>
                      <th>
                        {t(
                          "support.apiKeyAuthenticatedSmokeProductionLaunchReviewDecision",
                        )}
                      </th>
                      <th>
                        {t(
                          "support.apiKeyAuthenticatedSmokeProductionLaunchReviewStatus",
                        )}
                      </th>
                      <th>
                        {t(
                          "support.apiKeyAuthenticatedSmokeProductionLaunchReviewBlockers",
                        )}
                      </th>
                      <th>
                        {t(
                          "support.apiKeyAuthenticatedSmokeProductionLaunchReviewCloseout",
                        )}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {productionLaunchReviewPack.reviewItems
                      .slice(0, 12)
                      .map((item) => (
                        <tr key={item.actionLogId}>
                          <td>{item.actionLogId}</td>
                          <td>{item.operatorDecision ?? "n/a"}</td>
                          <td>{item.productionLaunchStatus ?? "n/a"}</td>
                          <td>{item.blockerCodes.join(", ") || "none"}</td>
                          <td>
                            <button
                              className="button-link secondary"
                              data-api-key-authenticated-smoke-production-launch-review-submit="apply_closeout_action"
                              disabled={
                                !item.closeoutRequestBody ||
                                !item.closeoutReconciliationHref ||
                                item.operatorDecision !==
                                  "attach_launch_evidence" ||
                                Boolean(submittingProductionLaunchActionLogId)
                              }
                              onClick={() =>
                                submitProductionLaunchCloseout(item)
                              }
                              type="button"
                            >
                              {submittingProductionLaunchActionLogId ===
                              item.actionLogId
                                ? t(
                                    "support.apiKeyAuthenticatedSmokeProductionLaunchReviewSubmitting",
                                  )
                                : t(
                                    "support.apiKeyAuthenticatedSmokeProductionLaunchReviewSubmit",
                                  )}
                            </button>
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
              {productionLaunchCloseoutResult ? (
                <div
                  className="support-closeout-post-result"
                  data-api-key-authenticated-smoke-production-launch-review-result={
                    productionLaunchCloseoutResult.status
                  }
                  role="status"
                >
                  <strong>
                    {productionLaunchCloseoutResult.status === "recorded"
                      ? t("support.closeoutPostRecorded")
                      : productionLaunchCloseoutResult.status === "blocked"
                        ? t("support.closeoutPostBlocked")
                        : t("support.closeoutPostFailed")}
                  </strong>
                  <p>
                    {t(
                      "support.apiKeyAuthenticatedSmokeProductionLaunchReviewReceipt",
                    )}
                    : {productionLaunchCloseoutResult.receiptId ?? "n/a"}
                  </p>
                  {productionLaunchCloseoutResult.closeoutReceiptHref ? (
                    <a
                      href={productionLaunchCloseoutResult.closeoutReceiptHref}
                    >
                      {t(
                        "support.apiKeyAuthenticatedSmokeProductionLaunchReviewReceiptLink",
                      )}
                    </a>
                  ) : null}
                  {productionLaunchCloseoutResult.blockedReasons.length > 0 ? (
                    <p>
                      {productionLaunchCloseoutResult.blockedReasons.join("; ")}
                    </p>
                  ) : null}
                </div>
              ) : null}
              <button
                className="button-link secondary"
                data-api-key-authenticated-smoke-production-launch-review-reconciliation-load="support-closeout-reconciliation"
                disabled={
                  isLoadingProductionLaunchReconciliation ||
                  managementKey.trim().length === 0 ||
                  !productionLaunchReviewPack.reviewItems.some(
                    (item) => item.closeoutReconciliationHref,
                  )
                }
                onClick={() => loadProductionLaunchCloseoutReconciliation()}
                type="button"
              >
                {isLoadingProductionLaunchReconciliation
                  ? t(
                      "support.apiKeyAuthenticatedSmokeProductionLaunchReviewReconciliationLoading",
                    )
                  : t(
                      "support.apiKeyAuthenticatedSmokeProductionLaunchReviewReconciliationLoad",
                    )}
              </button>
              {productionLaunchReconciliationRows.length > 0 ? (
                <div
                  className="support-closeout-reconciliation-table"
                  data-api-key-authenticated-smoke-production-launch-review-reconciliation="loaded"
                >
                  <table>
                    <thead>
                      <tr>
                        <th>
                          {t(
                            "support.apiKeyAuthenticatedSmokeProductionLaunchReviewActionLog",
                          )}
                        </th>
                        <th>
                          {t(
                            "support.apiKeyAuthenticatedSmokeProductionLaunchReviewReconciliationStatus",
                          )}
                        </th>
                        <th>
                          {t(
                            "support.apiKeyAuthenticatedSmokeProductionLaunchReviewReconciliationDecision",
                          )}
                        </th>
                        <th>
                          {t(
                            "support.apiKeyAuthenticatedSmokeProductionLaunchReviewReceipt",
                          )}
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {productionLaunchReconciliationRows.map((row) => (
                        <tr key={row.id}>
                          <td>{row.actionLogId}</td>
                          <td>{row.reconciliationStatus}</td>
                          <td>{row.operatorDecision}</td>
                          <td>
                            {row.closeoutReceiptHref ? (
                              <a href={row.closeoutReceiptHref}>
                                {row.closeoutReceiptId ?? "receipt"}
                              </a>
                            ) : (
                              (row.closeoutReceiptId ?? "n/a")
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : productionLaunchReconciliationActionLogId ? (
                <p data-api-key-authenticated-smoke-production-launch-review-reconciliation="empty">
                  {t(
                    "support.apiKeyAuthenticatedSmokeProductionLaunchReviewReconciliationEmpty",
                  )}
                </p>
              ) : null}
              <p>
                {productionLaunchReviewPack.followup.nextOperatorStep ??
                  t(
                    "support.apiKeyAuthenticatedSmokeProductionLaunchReviewNoFollowup",
                  )}
              </p>
            </div>
          ) : null}
        </div>
        <button
          className="button-link secondary"
          data-api-key-authenticated-smoke-redaction-review-load="support-action-log-redaction-review"
          disabled={
            isLoadingRedactionReview || managementKey.trim().length === 0
          }
          onClick={loadRedactionReviewPack}
          type="button"
        >
          {isLoadingRedactionReview
            ? t("support.apiKeyAuthenticatedSmokeRedactionReviewLoading")
            : t("support.apiKeyAuthenticatedSmokeRedactionReviewLoad")}
        </button>
        {redactionReviewError ? (
          <p className="support-closeout-post-error" role="alert">
            {redactionReviewError}
          </p>
        ) : null}
        {redactionReviewPack ? (
          <div data-api-key-authenticated-smoke-redaction-review-pack="loaded">
            <dl>
              <div>
                <dt>
                  {t("support.apiKeyAuthenticatedSmokeRedactionReviewTotal")}
                </dt>
                <dd>{redactionReviewPack.summary.totalEntries}</dd>
              </div>
              <div>
                <dt>
                  {t("support.apiKeyAuthenticatedSmokeRedactionReviewRedacted")}
                </dt>
                <dd>{redactionReviewPack.summary.redactedEntries}</dd>
              </div>
              <div>
                <dt>
                  {t(
                    "support.apiKeyAuthenticatedSmokeRedactionReviewCloseReady",
                  )}
                </dt>
                <dd>{redactionReviewPack.summary.closeReadyEntries}</dd>
              </div>
              <div>
                <dt>
                  {t(
                    "support.apiKeyAuthenticatedSmokeRedactionReviewLaunchReady",
                  )}
                </dt>
                <dd>
                  {redactionReviewPack.summary.productionLaunchReadyEntries}
                </dd>
              </div>
              <div>
                <dt>
                  {t(
                    "support.apiKeyAuthenticatedSmokeRedactionReviewLaunchBlocked",
                  )}
                </dt>
                <dd>
                  {redactionReviewPack.summary.productionLaunchBlockedEntries}
                </dd>
              </div>
              <div>
                <dt>
                  {t("support.apiKeyAuthenticatedSmokeRedactionReviewSelected")}
                </dt>
                <dd>
                  {redactionReviewPack.closeoutBatchRequest?.selectedCount ?? 0}
                </dd>
              </div>
            </dl>
            <code data-api-key-authenticated-smoke-redaction-review-request-preview="true">
              action=apply_closeout_batch; selected=
              {redactionReviewPack.closeoutBatchRequest?.selectedActionLogIds.join(
                ",",
              ) || "n/a"}
            </code>
            {redactionReviewPack.closeoutBatchRequest?.body ? (
              <textarea
                data-api-key-authenticated-smoke-redaction-review-copy="body_template"
                readOnly
                rows={8}
                value={JSON.stringify(
                  redactionReviewPack.closeoutBatchRequest.body,
                  null,
                  2,
                )}
              />
            ) : null}
            <div className="support-closeout-audit-links">
              {redactionReviewPack.closeoutBatchRequest?.followupExportHrefs
                .closeoutLog ? (
                <a
                  href={
                    redactionReviewPack.closeoutBatchRequest.followupExportHrefs
                      .closeoutLog
                  }
                >
                  {t(
                    "support.apiKeyAuthenticatedSmokeRedactionReviewCloseoutLog",
                  )}
                </a>
              ) : null}
              {redactionReviewPack.closeoutBatchRequest?.followupExportHrefs
                .closeoutReconciliation ? (
                <a
                  href={
                    redactionReviewPack.closeoutBatchRequest.followupExportHrefs
                      .closeoutReconciliation
                  }
                >
                  {t(
                    "support.apiKeyAuthenticatedSmokeRedactionReviewReconciliation",
                  )}
                </a>
              ) : null}
              {redactionReviewPack.closeoutBatchRequest?.followupExportHrefs
                .redactionReview ? (
                <a
                  href={
                    redactionReviewPack.closeoutBatchRequest.followupExportHrefs
                      .redactionReview
                  }
                >
                  {t("support.apiKeyAuthenticatedSmokeRedactionReviewJson")}
                </a>
              ) : null}
            </div>
            <p>
              {redactionReviewPack.closeoutBatchRequest?.nextOperatorStep ??
                t("support.apiKeyAuthenticatedSmokeRedactionReviewNoBatch")}
            </p>
            {redactionReviewPack.closeoutBatchRequest
              ?.postBatchReconciliationExpectation ? (
              <div
                className="support-closeout-post-preview"
                data-api-key-authenticated-smoke-redaction-review-post-batch-expectation="true"
              >
                <span>
                  {t(
                    "support.apiKeyAuthenticatedSmokeRedactionReviewPostBatchExpectation",
                  )}
                </span>
                <dl>
                  <div>
                    <dt>
                      {t(
                        "support.apiKeyAuthenticatedSmokeRedactionReviewReconciliationCloseReady",
                      )}
                    </dt>
                    <dd>
                      {
                        redactionReviewPack.closeoutBatchRequest
                          .postBatchReconciliationExpectation
                          .expectedCloseReadyCount
                      }
                    </dd>
                  </div>
                  <div>
                    <dt>
                      {t(
                        "support.apiKeyAuthenticatedSmokeRedactionReviewReconciliationBlockedReplay",
                      )}
                    </dt>
                    <dd>
                      {
                        redactionReviewPack.closeoutBatchRequest
                          .postBatchReconciliationExpectation
                          .expectedReplayBlockedCount
                      }
                    </dd>
                  </div>
                  <div>
                    <dt>
                      {t(
                        "support.apiKeyAuthenticatedSmokeRedactionReviewReconciliationEvidenceGaps",
                      )}
                    </dt>
                    <dd>
                      {
                        redactionReviewPack.closeoutBatchRequest
                          .postBatchReconciliationExpectation
                          .expectedEvidenceGapCount
                      }
                    </dd>
                  </div>
                  <div>
                    <dt>
                      {t(
                        "support.apiKeyAuthenticatedSmokeRedactionReviewReconciliationAuditGaps",
                      )}
                    </dt>
                    <dd>
                      {
                        redactionReviewPack.closeoutBatchRequest
                          .postBatchReconciliationExpectation
                          .expectedAuditGapCount
                      }
                    </dd>
                  </div>
                </dl>
                {redactionReviewPack.closeoutBatchRequest
                  .postBatchReconciliationExpectation.verificationHref ? (
                  <a
                    href={
                      redactionReviewPack.closeoutBatchRequest
                        .postBatchReconciliationExpectation.verificationHref
                    }
                  >
                    {t(
                      "support.apiKeyAuthenticatedSmokeRedactionReviewPostBatchVerify",
                    )}
                  </a>
                ) : null}
                <p>
                  {redactionReviewPack.closeoutBatchRequest
                    .postBatchReconciliationExpectation.nextOperatorStep ??
                    t(
                      "support.apiKeyAuthenticatedSmokeRedactionReviewReconciliationLoad",
                    )}
                </p>
              </div>
            ) : null}
            {redactionReviewPack.closeoutBatchRequest?.postBatchHandoff ? (
              <div
                className="support-closeout-batch-history-copy"
                data-api-key-authenticated-smoke-redaction-review-service-post-batch-handoff="true"
              >
                <span>
                  {t(
                    "support.apiKeyAuthenticatedSmokeRedactionReviewPostBatchHandoff",
                  )}
                </span>
                {redactionReviewPack.closeoutBatchRequest.postBatchHandoff
                  .verificationHref ? (
                  <a
                    href={
                      redactionReviewPack.closeoutBatchRequest.postBatchHandoff
                        .verificationHref
                    }
                  >
                    {t(
                      "support.apiKeyAuthenticatedSmokeRedactionReviewPostBatchVerify",
                    )}
                  </a>
                ) : null}
                {redactionReviewPack.closeoutBatchRequest.postBatchHandoff
                  .verificationGate ? (
                  <p
                    data-api-key-authenticated-smoke-redaction-review-service-post-batch-verification-gate="true"
                    className="support-closeout-batch-history-copy"
                  >
                    {t(
                      "support.apiKeyAuthenticatedSmokeRedactionReviewPostBatchVerificationGate",
                    )}
                    {": "}
                    {redactionReviewPack.closeoutBatchRequest.postBatchHandoff
                      .verificationGate.readyToVerify === true
                      ? redactionReviewPack.closeoutBatchRequest
                          .postBatchHandoff.verificationGate.passedStatus
                      : redactionReviewPack.closeoutBatchRequest
                          .postBatchHandoff.verificationGate.failedStatus}
                    {" · "}
                    {
                      redactionReviewPack.closeoutBatchRequest.postBatchHandoff
                        .verificationGate.passCondition
                    }
                  </p>
                ) : null}
                <textarea
                  data-api-key-authenticated-smoke-redaction-review-service-post-batch-handoff-copy="true"
                  readOnly
                  rows={8}
                  value={
                    redactionReviewPack.closeoutBatchRequest.postBatchHandoff
                      .handoffText ??
                    [
                      "WheelRouter authenticated smoke redaction closeout batch handoff",
                      `expected_close_ready_count=${redactionReviewPack.closeoutBatchRequest.postBatchHandoff.expectedCloseReadyCount}`,
                      `expected_replay_blocked_count=${redactionReviewPack.closeoutBatchRequest.postBatchHandoff.expectedReplayBlockedCount}`,
                      `expected_evidence_gap_count=${redactionReviewPack.closeoutBatchRequest.postBatchHandoff.expectedEvidenceGapCount}`,
                      `expected_audit_gap_count=${redactionReviewPack.closeoutBatchRequest.postBatchHandoff.expectedAuditGapCount}`,
                      `verification_href=${redactionReviewPack.closeoutBatchRequest.postBatchHandoff.verificationHref ?? "n/a"}`,
                      `verification_method=${redactionReviewPack.closeoutBatchRequest.postBatchHandoff.verificationRequest?.method ?? "GET"}`,
                      `verification_expected_summary=close_ready:${redactionReviewPack.closeoutBatchRequest.postBatchHandoff.verificationRequest?.expectedSummary.closeReady ?? redactionReviewPack.closeoutBatchRequest.postBatchHandoff.expectedCloseReadyCount},blocked_needs_replay:${redactionReviewPack.closeoutBatchRequest.postBatchHandoff.verificationRequest?.expectedSummary.blockedNeedsReplay ?? 0},evidence_attachment_required:${redactionReviewPack.closeoutBatchRequest.postBatchHandoff.verificationRequest?.expectedSummary.evidenceAttachmentRequired ?? 0},audit_attachment_required:${redactionReviewPack.closeoutBatchRequest.postBatchHandoff.verificationRequest?.expectedSummary.auditAttachmentRequired ?? 0}`,
                      `verification_gate_ready=${redactionReviewPack.closeoutBatchRequest.postBatchHandoff.verificationGate?.readyToVerify ?? false}`,
                      `verification_pass_condition=${redactionReviewPack.closeoutBatchRequest.postBatchHandoff.verificationGate?.passCondition ?? "summary_matches_expected_zero_blockers"}`,
                      `verification_failure_conditions=${redactionReviewPack.closeoutBatchRequest.postBatchHandoff.verificationGate?.failureConditions.join(",") || "blocked_needs_replay_gt_0,evidence_attachment_required_gt_0,audit_attachment_required_gt_0,close_ready_mismatch"}`,
                      `verification_passed_status=${redactionReviewPack.closeoutBatchRequest.postBatchHandoff.verificationGate?.passedStatus ?? "accepted_for_ticket_closeout"}`,
                      `verification_failed_status=${redactionReviewPack.closeoutBatchRequest.postBatchHandoff.verificationGate?.failedStatus ?? "requires_replay_or_evidence_repair"}`,
                      `selected_action_log_ids=${redactionReviewPack.closeoutBatchRequest.postBatchHandoff.selectedActionLogIds.join(",") || "n/a"}`,
                      `next_operator_step=${redactionReviewPack.closeoutBatchRequest.postBatchHandoff.nextOperatorStep ?? "n/a"}`,
                    ].join("\n")
                  }
                />
              </div>
            ) : null}
            <button
              className="button-link"
              data-api-key-authenticated-smoke-redaction-review-submit="apply_closeout_batch"
              disabled={
                !redactionReviewPack.closeoutBatchRequest?.ready ||
                !redactionReviewPack.closeoutBatchRequest?.body ||
                managementKey.trim().length === 0 ||
                isSubmittingRedactionBatch
              }
              onClick={submitRedactionReviewBatch}
              type="button"
            >
              {isSubmittingRedactionBatch
                ? t("support.closeoutPostSubmitting")
                : t("support.apiKeyAuthenticatedSmokeRedactionReviewSubmit")}
            </button>
          </div>
        ) : null}
        {redactionBatchResult ? (
          <div
            data-api-key-authenticated-smoke-redaction-review-result={
              redactionBatchResult.status
            }
            role="status"
          >
            <strong>
              {redactionBatchResult.status === "recorded"
                ? t("support.closeoutPostRecorded")
                : redactionBatchResult.status === "blocked"
                  ? t("support.closeoutPostBlocked")
                  : t("support.closeoutPostFailed")}
            </strong>
            <dl>
              <div>
                <dt>
                  {t("support.apiKeyAuthenticatedSmokeRedactionReviewBatch")}
                </dt>
                <dd>{redactionBatchResult.id ?? "n/a"}</dd>
              </div>
              <div>
                <dt>
                  {t("support.apiKeyAuthenticatedSmokeRedactionReviewRecorded")}
                </dt>
                <dd>{redactionBatchResult.recordedCount}</dd>
              </div>
              <div>
                <dt>
                  {t("support.apiKeyAuthenticatedSmokeRedactionReviewBlocked")}
                </dt>
                <dd>{redactionBatchResult.blockedCount}</dd>
              </div>
            </dl>
            <textarea
              readOnly
              rows={8}
              value={buildCloseoutBatchHandoff(redactionBatchResult)}
            />
            <button
              className="button-link secondary"
              data-api-key-authenticated-smoke-redaction-review-reconciliation-load="support-closeout-reconciliation"
              disabled={
                isLoadingRedactionBatchReconciliation ||
                managementKey.trim().length === 0 ||
                !redactionReviewPack?.closeoutBatchRequest?.followupExportHrefs
                  .closeoutReconciliation
              }
              onClick={() => loadRedactionBatchReconciliation()}
              type="button"
            >
              {isLoadingRedactionBatchReconciliation
                ? t(
                    "support.apiKeyAuthenticatedSmokeRedactionReviewReconciliationLoading",
                  )
                : t(
                    "support.apiKeyAuthenticatedSmokeRedactionReviewReconciliationLoad",
                  )}
            </button>
            <div
              data-api-key-authenticated-smoke-redaction-review-reconciliation={
                redactionBatchReconciliationRows.length > 0 ? "loaded" : "empty"
              }
            >
              <dl>
                <div>
                  <dt>
                    {t(
                      "support.apiKeyAuthenticatedSmokeRedactionReviewReconciliationTotal",
                    )}
                  </dt>
                  <dd>{redactionBatchReconciliationSummary.total}</dd>
                </div>
                <div>
                  <dt>
                    {t(
                      "support.apiKeyAuthenticatedSmokeRedactionReviewReconciliationCloseReady",
                    )}
                  </dt>
                  <dd>{redactionBatchReconciliationSummary.closeReady}</dd>
                </div>
                <div>
                  <dt>
                    {t(
                      "support.apiKeyAuthenticatedSmokeRedactionReviewReconciliationBlockedReplay",
                    )}
                  </dt>
                  <dd>
                    {redactionBatchReconciliationSummary.blockedNeedsReplay}
                  </dd>
                </div>
                <div>
                  <dt>
                    {t(
                      "support.apiKeyAuthenticatedSmokeRedactionReviewReconciliationEvidenceGaps",
                    )}
                  </dt>
                  <dd>
                    {
                      redactionBatchReconciliationSummary.evidenceAttachmentRequired
                    }
                  </dd>
                </div>
                <div>
                  <dt>
                    {t(
                      "support.apiKeyAuthenticatedSmokeRedactionReviewReconciliationAuditGaps",
                    )}
                  </dt>
                  <dd>
                    {
                      redactionBatchReconciliationSummary.auditAttachmentRequired
                    }
                  </dd>
                </div>
                <div data-api-key-authenticated-smoke-redaction-review-reconciliation-gate="true">
                  <dt>
                    {t(
                      "support.apiKeyAuthenticatedSmokeRedactionReviewPostBatchVerificationGate",
                    )}
                  </dt>
                  <dd>
                    {redactionBatchReconciliationGate?.passed === true
                      ? (redactionBatchReconciliationGate.passedStatus ??
                        "accepted_for_ticket_closeout")
                      : (redactionBatchReconciliationGate?.failedStatus ??
                        "requires_replay_or_evidence_repair")}
                  </dd>
                </div>
                <div
                  data-api-key-authenticated-smoke-redaction-review-client-post-batch-gate={
                    redactionBatchClientGate.status
                  }
                >
                  <dt>
                    {t(
                      "support.apiKeyAuthenticatedSmokeRedactionReviewPostBatchClientGate",
                    )}
                  </dt>
                  <dd>
                    {redactionBatchClientGate.status === "passed"
                      ? t(
                          "support.apiKeyAuthenticatedSmokeRedactionReviewPostBatchClientGatePassed",
                        )
                      : redactionBatchClientGate.status === "failed"
                        ? t(
                            "support.apiKeyAuthenticatedSmokeRedactionReviewPostBatchClientGateFailed",
                          )
                        : t(
                            "support.apiKeyAuthenticatedSmokeRedactionReviewPostBatchClientGatePending",
                          )}
                  </dd>
                </div>
              </dl>
              {redactionBatchClientGate.failedConditions.length > 0 ? (
                <ul data-api-key-authenticated-smoke-redaction-review-client-post-batch-failures="true">
                  {redactionBatchClientGate.failedConditions.map(
                    (condition) => (
                      <li key={condition}>{condition}</li>
                    ),
                  )}
                </ul>
              ) : null}
              {redactionBatchReconciliationRows.length > 0 ? (
                <ul>
                  {redactionBatchReconciliationRows.map((row) => (
                    <li key={row.id}>
                      <a
                        href={
                          row.closeoutReceiptHref ?? row.actionLogHref ?? "#"
                        }
                      >
                        {row.actionLogId}
                      </a>{" "}
                      <code>{row.reconciliationStatus}</code>{" "}
                      <span>{row.operatorDecision}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p>
                  {t(
                    "support.apiKeyAuthenticatedSmokeRedactionReviewReconciliationEmpty",
                  )}
                </p>
              )}
            </div>
            <div
              className="support-closeout-batch-history-copy"
              data-api-key-authenticated-smoke-redaction-review-post-batch-handoff="true"
            >
              <span>
                {t(
                  "support.apiKeyAuthenticatedSmokeRedactionReviewPostBatchHandoff",
                )}
              </span>
              <textarea
                readOnly
                rows={8}
                value={buildApiKeyAuthenticatedSmokePostBatchHandoff({
                  expectation:
                    redactionReviewPack?.closeoutBatchRequest
                      ?.postBatchReconciliationExpectation ?? null,
                  receipt: redactionBatchResult,
                  clientGate: redactionBatchClientGate,
                  reconciliationGate: redactionBatchReconciliationGate,
                  reconciliationRows: redactionBatchReconciliationRows,
                  summary: redactionBatchReconciliationSummary,
                })}
              />
            </div>
          </div>
        ) : null}
      </div>
      <button
        className="button-link"
        data-api-key-authenticated-smoke-closeout-submit="apply_closeout_action"
        disabled={!canSubmit}
        onClick={submitSmokeCloseout}
        type="button"
      >
        {isSubmittingCloseout
          ? t("support.closeoutPostSubmitting")
          : t("support.apiKeyAuthenticatedSmokeCloseoutSubmit")}
      </button>
      {closeoutResult ? (
        <div
          className="support-closeout-post-result"
          data-api-key-authenticated-smoke-closeout-result={
            closeoutResult.status
          }
          role="status"
        >
          <strong>
            {closeoutResult.status === "recorded"
              ? t("support.closeoutPostRecorded")
              : closeoutResult.status === "blocked"
                ? t("support.closeoutPostBlocked")
                : t("support.closeoutPostFailed")}
          </strong>
          <dl>
            <div>
              <dt>{t("support.closeoutPostAppliedStatus")}</dt>
              <dd>{closeoutResult.appliedStatus ?? "n/a"}</dd>
            </div>
            <div>
              <dt>{t("support.closeoutPostReceipt")}</dt>
              <dd>{closeoutResult.receiptId ?? "n/a"}</dd>
            </div>
          </dl>
          {closeoutResult.closeoutReceiptHref ? (
            <a href={closeoutResult.closeoutReceiptHref}>
              {t("support.closeoutPostReceipt")}
            </a>
          ) : null}
          {closeoutResult.blockedReasons.length > 0 ? (
            <ul>
              {closeoutResult.blockedReasons.map((reason) => (
                <li key={reason}>{reason}</li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

function SupportApiKeyRetryOutcomeBoard({ t }: { t: (key: string) => string }) {
  const [managementKey, setManagementKey] = useState("");
  const [retryAction, setRetryAction] = useState("retry_create_key");
  const [retryOutcome, setRetryOutcome] = useState("key_created");
  const [actionLogId, setActionLogId] = useState("");
  const [evidenceHrefs, setEvidenceHrefs] = useState("");
  const [operatorNote, setOperatorNote] = useState("");
  const [rows, setRows] = useState<Array<SupportApiKeyRetryOutcomeRow>>([]);
  const [selectedRowId, setSelectedRowId] = useState("");
  const [isLoadingRows, setIsLoadingRows] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [rowLoadError, setRowLoadError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitResult, setSubmitResult] =
    useState<SupportApiKeyRetryOutcomeSubmitResult | null>(null);
  const [closeoutResult, setCloseoutResult] =
    useState<SupportApiKeyRetryOutcomeCloseoutResult | null>(null);
  const [isSubmittingCloseout, setIsSubmittingCloseout] = useState(false);

  const jsonHref = buildApiKeyRetryOutcomeActionLogHref({
    format: "support-action-log",
    retryAllowed: "true",
  });
  const markdownHref = buildApiKeyRetryOutcomeActionLogHref({
    format: "support-action-log-markdown",
    retryAllowed: "true",
  });
  const csvHref = buildApiKeyRetryOutcomeActionLogHref({
    format: "support-action-log-csv",
    retryAllowed: "true",
  });
  const refreshSessionHref = buildApiKeyRetryOutcomeActionLogHref({
    format: "support-action-log",
    retryAction: "refresh_session",
  });
  const selectedRow = rows.find((row) => row.id === selectedRowId) ?? null;
  const exactSourceHref = actionLogId.trim()
    ? buildApiKeyRetryOutcomeActionLogHref({
        actionLogId: actionLogId.trim(),
        format: "support-action-log",
      })
    : null;
  const canSubmit =
    managementKey.trim().length > 0 &&
    actionLogId.trim().length > 0 &&
    !isSubmitting;

  async function loadRetryOutcomeRows() {
    if (managementKey.trim().length === 0) {
      setRowLoadError(t("support.apiKeyRetryOutcomeMissingKey"));
      return;
    }

    setIsLoadingRows(true);
    setRowLoadError(null);

    try {
      const response = await fetch(jsonHref, {
        headers: {
          Authorization: `Bearer ${managementKey.trim()}`,
        },
      });
      const payload = await response.json().catch(() => null);

      if (!response.ok) {
        throw new Error(readApiMessage(payload) ?? response.statusText);
      }

      const nextRows = readApiKeyRetryOutcomeRows(payload);
      setRows(nextRows);

      if (nextRows.length === 0) {
        setSelectedRowId("");
        setRowLoadError(t("support.apiKeyRetryOutcomeEmpty"));
        return;
      }

      applyRetryOutcomeRow(nextRows[0]);
    } catch (caught) {
      setRows([]);
      setSelectedRowId("");
      setRowLoadError(
        caught instanceof Error ? caught.message : String(caught),
      );
    } finally {
      setIsLoadingRows(false);
    }
  }

  function applyRetryOutcomeRow(row: SupportApiKeyRetryOutcomeRow) {
    const recommendedAction = isApiKeyRetryActionValue(
      row.retryRecommendedAction,
    )
      ? row.retryRecommendedAction
      : "retry_create_key";

    setSelectedRowId(row.id);
    setActionLogId(row.id);
    setRetryAction(recommendedAction);
    setEvidenceHrefs(
      Array.from(new Set([row.actionLogHref, ...row.evidenceHrefs])).join("\n"),
    );
    setOperatorNote(
      `${t("support.apiKeyRetryOutcomePrefilledNote")} ${recommendedAction}`,
    );
    setSubmitError(null);
    setSubmitResult(null);
    setCloseoutResult(null);
  }

  async function submitRetryOutcome() {
    if (!canSubmit) {
      return;
    }

    setIsSubmitting(true);
    setSubmitError(null);
    setSubmitResult(null);
    setCloseoutResult(null);

    try {
      const response = await fetch("/api/billing/support-tickets", {
        body: JSON.stringify({
          action: "record_api_key_retry_outcome",
          evidence_hrefs: splitEvidenceHrefs(evidenceHrefs),
          operator_note: operatorNote.trim() || null,
          retry_action: retryAction,
          retry_outcome: retryOutcome,
          source_action_log_id: actionLogId.trim(),
        }),
        headers: {
          Authorization: `Bearer ${managementKey.trim()}`,
          "content-type": "application/json",
        },
        method: "POST",
      });
      const payload = await response.json().catch(() => null);

      if (!payload || typeof payload !== "object") {
        throw new Error(t("support.apiKeyRetryOutcomeInvalidResponse"));
      }

      if (!response.ok && response.status !== 409) {
        throw new Error(readApiMessage(payload) ?? response.statusText);
      }

      setSubmitResult(
        readApiKeyRetryOutcomeSubmitResult(
          payload,
          response.ok
            ? "recorded"
            : response.status === 409
              ? "blocked"
              : "error",
          actionLogId.trim(),
        ),
      );
    } catch (caught) {
      setSubmitResult(null);
      setSubmitError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setIsSubmitting(false);
    }
  }

  async function submitRetryOutcomeCloseout() {
    if (
      !submitResult?.retryCloseoutAction?.body ||
      managementKey.trim().length === 0
    ) {
      return;
    }

    setIsSubmittingCloseout(true);
    setSubmitError(null);
    setCloseoutResult(null);

    try {
      const response = await fetch(
        submitResult.retryCloseoutAction.href ?? "/api/billing/support-tickets",
        {
          body: JSON.stringify(submitResult.retryCloseoutAction.body),
          headers: {
            Authorization: `Bearer ${managementKey.trim()}`,
            "content-type": "application/json",
          },
          method: submitResult.retryCloseoutAction.method,
        },
      );
      const payload = await response.json().catch(() => null);

      if (!payload || typeof payload !== "object") {
        throw new Error(t("support.apiKeyRetryOutcomeInvalidResponse"));
      }

      if (!response.ok && response.status !== 409) {
        throw new Error(readApiMessage(payload) ?? response.statusText);
      }

      setCloseoutResult(
        readApiKeyRetryOutcomeCloseoutResult(
          payload,
          response.ok
            ? "recorded"
            : response.status === 409
              ? "blocked"
              : "error",
        ),
      );
    } catch (caught) {
      setCloseoutResult({
        appliedStatus: "error",
        blockedReasons: [
          caught instanceof Error ? caught.message : String(caught),
        ],
        closeoutReceiptHref: null,
        durableEntryIds: [],
        receiptId: null,
        status: "error",
      });
    } finally {
      setIsSubmittingCloseout(false);
    }
  }

  return (
    <section
      className="support-closeout-post-console"
      data-contract-marker="support-api-key-retry-outcome-controls"
    >
      <div>
        <h3>{t("support.apiKeyRetryOutcomeTitle")}</h3>
        <p>{t("support.apiKeyRetryOutcomeBody")}</p>
      </div>
      <div
        className="support-closeout-post-grid"
        data-api-key-retry-outcome-controls="true"
      >
        <label>
          <span>{t("support.closeoutPostManagementKey")}</span>
          <input
            autoComplete="off"
            data-api-key-retry-outcome-management-key="true"
            onChange={(event) => setManagementKey(event.target.value)}
            placeholder="sk-agw_..."
            type="password"
            value={managementKey}
          />
        </label>
        <div
          className="support-closeout-post-row-loader"
          data-api-key-retry-outcome-prefill="support-action-log"
        >
          <span>{t("support.apiKeyRetryOutcomeRowsTitle")}</span>
          <button
            className="button-link secondary"
            data-api-key-retry-outcome-load="support-action-log"
            disabled={isLoadingRows || managementKey.trim().length === 0}
            onClick={loadRetryOutcomeRows}
            type="button"
          >
            {isLoadingRows
              ? t("support.apiKeyRetryOutcomeRowsLoading")
              : t("support.apiKeyRetryOutcomeRowsLoad")}
          </button>
          <select
            aria-label={t("support.apiKeyRetryOutcomeRowsSelect")}
            data-api-key-retry-outcome-row-select="true"
            disabled={rows.length === 0}
            onChange={(event) => {
              const nextRow = rows.find((row) => row.id === event.target.value);

              if (nextRow) {
                applyRetryOutcomeRow(nextRow);
              }
            }}
            value={selectedRowId}
          >
            {rows.length > 0 ? (
              rows.map((row) => (
                <option key={row.id} value={row.id}>
                  {row.retryRecommendedAction ?? "n/a"} - {row.id}
                </option>
              ))
            ) : (
              <option value="">
                {t("support.apiKeyRetryOutcomeRowsSelect")}
              </option>
            )}
          </select>
          {selectedRow ? (
            <code data-api-key-retry-outcome-prefilled="true">
              {selectedRow.retryRecommendedAction ?? "n/a"}; allowed=
              {String(selectedRow.retryAllowed)}
            </code>
          ) : null}
          {rowLoadError ? (
            <p className="support-closeout-post-error" role="alert">
              {rowLoadError}
            </p>
          ) : null}
        </div>
        <label>
          <span>{t("support.apiKeyRetryOutcomeActionLogId")}</span>
          <input
            data-api-key-retry-outcome-action-log-id="true"
            onChange={(event) => setActionLogId(event.target.value)}
            placeholder="support_action_log.id"
            value={actionLogId}
          />
        </label>
        <label>
          <span>{t("support.apiKeyRetryOutcomeRetryAction")}</span>
          <select
            data-api-key-retry-outcome-action="true"
            onChange={(event) => setRetryAction(event.target.value)}
            value={retryAction}
          >
            <option value="check_readiness">check_readiness</option>
            <option value="refresh_session">refresh_session</option>
            <option value="retry_create_key">retry_create_key</option>
          </select>
        </label>
        <label>
          <span>{t("support.apiKeyRetryOutcomeResult")}</span>
          <select
            data-api-key-retry-outcome-result="true"
            onChange={(event) => setRetryOutcome(event.target.value)}
            value={retryOutcome}
          >
            <option value="key_created">key_created</option>
            <option value="readiness_blocked">readiness_blocked</option>
            <option value="retry_failed">retry_failed</option>
            <option value="session_refresh_required">
              session_refresh_required
            </option>
          </select>
        </label>
        <label>
          <span>{t("support.closeoutPostEvidenceHrefs")}</span>
          <textarea
            data-api-key-retry-outcome-evidence="true"
            onChange={(event) => setEvidenceHrefs(event.target.value)}
            placeholder="/api/keys"
            rows={3}
            value={evidenceHrefs}
          />
        </label>
        <label>
          <span>{t("support.closeoutPostOperatorNote")}</span>
          <textarea
            data-api-key-retry-outcome-note="true"
            onChange={(event) => setOperatorNote(event.target.value)}
            placeholder={t("support.apiKeyRetryOutcomeNotePlaceholder")}
            rows={3}
            value={operatorNote}
          />
        </label>
        <div
          className="support-closeout-post-preview"
          data-api-key-retry-outcome-request-preview="true"
        >
          <span>{t("support.closeoutPostRequest")}</span>
          <code>
            action=record_api_key_retry_outcome; retry_action={retryAction};
            retry_outcome={retryOutcome}; source_action_log_id=
            {actionLogId || "n/a"}
          </code>
          {exactSourceHref ? (
            <a href={exactSourceHref}>
              {t("support.apiKeyRetryOutcomeExactSource")}
            </a>
          ) : null}
        </div>
      </div>
      <div
        className="support-closeout-audit-links"
        data-api-key-retry-outcome-exports="true"
      >
        <a href={jsonHref}>{t("support.closeoutAuditJson")}</a>
        <a href={markdownHref}>{t("support.closeoutAuditMarkdown")}</a>
        <a href={csvHref}>{t("support.closeoutAuditCsv")}</a>
        <a href={refreshSessionHref}>
          {t("support.apiKeyRetryOutcomeRefreshSessionQueue")}
        </a>
      </div>
      <button
        className="button-link"
        data-api-key-retry-outcome-submit="record_api_key_retry_outcome"
        disabled={!canSubmit}
        onClick={submitRetryOutcome}
        type="button"
      >
        {isSubmitting
          ? t("support.apiKeyRetryOutcomeSubmitting")
          : t("support.apiKeyRetryOutcomeSubmit")}
      </button>
      {submitError ? (
        <p className="support-closeout-post-error" role="alert">
          {submitError}
        </p>
      ) : null}
      {submitResult ? (
        <div
          className="support-closeout-post-result"
          data-api-key-retry-outcome-result-status={submitResult.status}
          role="status"
        >
          <strong>
            {submitResult.status === "recorded"
              ? t("support.apiKeyRetryOutcomeRecorded")
              : submitResult.status === "blocked"
                ? t("support.apiKeyRetryOutcomeBlocked")
                : t("support.apiKeyRetryOutcomeFailed")}
          </strong>
          <dl>
            <div>
              <dt>{t("support.apiKeyRetryOutcomeActionLogId")}</dt>
              <dd>{submitResult.receiptActionLogId ?? "n/a"}</dd>
            </div>
            <div>
              <dt>{t("support.closeoutPostAppliedStatus")}</dt>
              <dd>{submitResult.appliedStatus ?? "n/a"}</dd>
            </div>
            <div>
              <dt>{t("support.apiKeyRetryOutcomeCloseAllowed")}</dt>
              <dd>{String(submitResult.closeTicketAllowed)}</dd>
            </div>
            <div>
              <dt>{t("support.actionLogCloseoutStatus")}</dt>
              <dd>{submitResult.closeoutStatus ?? "n/a"}</dd>
            </div>
          </dl>
          {submitResult.blockedReasons.length > 0 ? (
            <ul>
              {submitResult.blockedReasons.map((reason) => (
                <li key={reason}>{reason}</li>
              ))}
            </ul>
          ) : null}
          <div className="support-closeout-post-links">
            {submitResult.sourceActionLogHref ? (
              <a href={submitResult.sourceActionLogHref}>
                {t("support.apiKeyRetryOutcomeExactSource")}
              </a>
            ) : null}
            {submitResult.receiptActionLogHref ? (
              <a href={submitResult.receiptActionLogHref}>
                {t("support.closeoutExecutionActionLog")}
              </a>
            ) : null}
          </div>
          <div
            className="support-closeout-post-handoff"
            data-api-key-retry-outcome-handoff="support-ticket"
          >
            <span>{t("support.closeoutPostHandoff")}</span>
            <textarea readOnly rows={7} value={submitResult.ticketHandoff} />
          </div>
          {submitResult.retryCloseoutAction ? (
            <div
              className="support-closeout-post-preview"
              data-api-key-retry-outcome-closeout-preview="true"
            >
              <span>{t("support.apiKeyRetryOutcomeCloseoutAction")}</span>
              <code>
                action=apply_closeout_action; closeout_action=
                {submitResult.retryCloseoutAction.action ?? "n/a"}; allowed=
                {String(submitResult.retryCloseoutAction.allowed)}
              </code>
              {submitResult.retryCloseoutAction.nextOperatorStep ? (
                <p>{submitResult.retryCloseoutAction.nextOperatorStep}</p>
              ) : null}
              <button
                className="button-link"
                data-api-key-retry-outcome-closeout-submit="apply_closeout_action"
                disabled={
                  !submitResult.retryCloseoutAction.allowed ||
                  !submitResult.retryCloseoutAction.body ||
                  isSubmittingCloseout
                }
                onClick={submitRetryOutcomeCloseout}
                type="button"
              >
                {isSubmittingCloseout
                  ? t("support.apiKeyRetryOutcomeCloseoutSubmitting")
                  : t("support.apiKeyRetryOutcomeCloseoutSubmit")}
              </button>
            </div>
          ) : null}
          {closeoutResult ? (
            <div
              className="support-closeout-post-result"
              data-api-key-retry-outcome-closeout-result={closeoutResult.status}
              role="status"
            >
              <strong>{t("support.apiKeyRetryOutcomeCloseoutRecorded")}</strong>
              <dl>
                <div>
                  <dt>{t("support.closeoutPostAppliedStatus")}</dt>
                  <dd>{closeoutResult.appliedStatus ?? "n/a"}</dd>
                </div>
                <div>
                  <dt>{t("support.closeoutPostReceipt")}</dt>
                  <dd>{closeoutResult.receiptId ?? "n/a"}</dd>
                </div>
              </dl>
              {closeoutResult.closeoutReceiptHref ? (
                <a href={closeoutResult.closeoutReceiptHref}>
                  {t("support.closeoutPostReceipt")}
                </a>
              ) : null}
              {closeoutResult.blockedReasons.length > 0 ? (
                <ul>
                  {closeoutResult.blockedReasons.map((reason) => (
                    <li key={reason}>{reason}</li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

function SupportTicketReplayReceiptEvidenceBoard({
  t,
}: {
  t: (key: string) => string;
}) {
  const [managementKey, setManagementKey] = useState("");
  const [evidencePackage, setEvidencePackage] =
    useState<SupportTicketReplayReceiptEvidencePackage | null>(null);
  const [actionPack, setActionPack] =
    useState<SupportTicketReplayReceiptActionPack | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isActionPackLoading, setIsActionPackLoading] = useState(false);
  const [finalHandoff, setFinalHandoff] =
    useState<SupportTicketFinalHandoffPack | null>(null);
  const [isFinalHandoffLoading, setIsFinalHandoffLoading] = useState(false);
  const [finalTimeline, setFinalTimeline] =
    useState<SupportTicketFinalTimelinePack | null>(null);
  const [finalAuditPack, setFinalAuditPack] =
    useState<SupportTicketFinalAuditPack | null>(null);
  const [isFinalTimelineLoading, setIsFinalTimelineLoading] = useState(false);
  const [isFinalAuditPackLoading, setIsFinalAuditPackLoading] = useState(false);
  const [submittingActionDecision, setSubmittingActionDecision] = useState<
    "close_ticket" | "hold_ticket" | null
  >(null);
  const [submittingFinalHandoffDecision, setSubmittingFinalHandoffDecision] =
    useState<"close_ticket" | "hold_ticket" | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionPackError, setActionPackError] = useState<string | null>(null);
  const [finalHandoffError, setFinalHandoffError] = useState<string | null>(
    null,
  );
  const [finalTimelineError, setFinalTimelineError] = useState<string | null>(
    null,
  );
  const [finalAuditPackError, setFinalAuditPackError] = useState<string | null>(
    null,
  );
  const [actionSubmitResult, setActionSubmitResult] =
    useState<SupportTicketReplayReceiptActionSubmitResult | null>(null);
  const [finalHandoffApplyResult, setFinalHandoffApplyResult] =
    useState<SupportTicketFinalHandoffApplyResult | null>(null);
  const [
    finalTimelineAttachmentCoverageResult,
    setFinalTimelineAttachmentCoverageResult,
  ] = useState<SupportTicketFinalTimelineAttachmentCoverageResult | null>(null);
  const [
    submittingFinalTimelineAttachmentCoverageReceiptId,
    setSubmittingFinalTimelineAttachmentCoverageReceiptId,
  ] = useState<string | null>(null);
  const [coverageRepairRows, setCoverageRepairRows] = useState<
    Array<SupportAttachmentCoverageRepairRow>
  >([]);
  const [isCoverageRepairLoading, setIsCoverageRepairLoading] = useState(false);
  const [coverageRepairError, setCoverageRepairError] = useState<string | null>(
    null,
  );
  const [submittingCoverageRepairEntryId, setSubmittingCoverageRepairEntryId] =
    useState<string | null>(null);
  const [coverageRepairResult, setCoverageRepairResult] =
    useState<SupportTicketFinalTimelineAttachmentCoverageResult | null>(null);
  const [isSubmittingFinalAuditGate, setIsSubmittingFinalAuditGate] =
    useState(false);
  const [finalAuditGateResult, setFinalAuditGateResult] =
    useState<SupportTicketFinalAuditGateApplyResult | null>(null);

  const jsonHref = buildSupportTicketReplayReceiptEvidenceHref("ticket");
  const markdownHref = buildSupportTicketReplayReceiptEvidenceHref("markdown");
  const csvHref = buildSupportTicketReplayReceiptEvidenceHref("csv");
  const actionPackHref = buildSupportTicketReplayReceiptEvidenceHref(
    "support-ticket-action-pack",
  );
  const actionPackMarkdownHref = buildSupportTicketReplayReceiptEvidenceHref(
    "support-ticket-action-pack-markdown",
  );
  const actionPackCsvHref = buildSupportTicketReplayReceiptEvidenceHref(
    "support-ticket-action-pack-csv",
  );
  const finalHandoffHref = buildSupportTicketReplayReceiptEvidenceHref(
    "support-ticket-final-handoff",
  );
  const finalHandoffMarkdownHref = buildSupportTicketReplayReceiptEvidenceHref(
    "support-ticket-final-handoff-markdown",
  );
  const finalHandoffCsvHref = buildSupportTicketReplayReceiptEvidenceHref(
    "support-ticket-final-handoff-csv",
  );
  const finalTimelineHref = buildSupportTicketReplayReceiptEvidenceHref(
    "support-ticket-final-timeline",
  );
  const finalTimelineMarkdownHref = buildSupportTicketReplayReceiptEvidenceHref(
    "support-ticket-final-timeline-markdown",
  );
  const finalTimelineCsvHref = buildSupportTicketReplayReceiptEvidenceHref(
    "support-ticket-final-timeline-csv",
  );
  const finalAuditPackHref = buildSupportTicketReplayReceiptEvidenceHref(
    "support-ticket-final-audit-pack",
  );
  const finalAuditPackMarkdownHref =
    buildSupportTicketReplayReceiptEvidenceHref(
      "support-ticket-final-audit-pack-markdown",
    );
  const finalAuditPackCsvHref = buildSupportTicketReplayReceiptEvidenceHref(
    "support-ticket-final-audit-pack-csv",
  );
  const finalTimelineClosedHref = buildSupportTicketFinalTimelineHref({
    finalTicketState: "closed",
    format: "support-ticket-final-timeline",
  });
  const finalTimelineHeldOpenHref = buildSupportTicketFinalTimelineHref({
    finalTicketState: "held_open",
    format: "support-ticket-final-timeline",
  });
  const finalTimelineBlockedHref = buildSupportTicketFinalTimelineHref({
    appliedStatus: "blocked",
    finalTicketState: "blocked",
    format: "support-ticket-final-timeline",
  });
  const finalTimelineCloseDecisionHref = buildSupportTicketFinalTimelineHref({
    finalTicketDecision: "close_ticket",
    format: "support-ticket-final-timeline",
  });
  const finalTimelineHoldDecisionHref = buildSupportTicketFinalTimelineHref({
    finalTicketDecision: "hold_ticket",
    format: "support-ticket-final-timeline",
  });
  const closeTicketHref = buildSupportCloseoutLogReplayHref({
    appliedStatus: "recorded",
    closeoutStatus: "all",
    finalAuditGateStatus: "all",
    finalTicketDecision: "close_ticket",
    finalTicketState: "closed",
    format: "support-closeout-log",
    replayHandoffDecision: "close_ticket",
  });
  const holdTicketHref = buildSupportCloseoutLogReplayHref({
    appliedStatus: "recorded",
    closeoutStatus: "all",
    finalAuditGateStatus: "all",
    finalTicketDecision: "hold_ticket",
    finalTicketState: "held_open",
    format: "support-closeout-log-csv",
    replayHandoffDecision: "hold_ticket",
  });
  const coverageRepairHref = buildSupportTicketAttachmentCoverageRepairHref(
    "support-closeout-log",
  );
  const coverageRepairMarkdownHref =
    buildSupportTicketAttachmentCoverageRepairHref(
      "support-closeout-log-markdown",
    );
  const coverageRepairCsvHref = buildSupportTicketAttachmentCoverageRepairHref(
    "support-closeout-log-csv",
  );
  const copyHandoff = buildSupportTicketReplayReceiptEvidenceHandoff({
    closeTicketHref,
    csvHref,
    evidencePackage,
    holdTicketHref,
    jsonHref,
    markdownHref,
  });
  const displayedEvidencePackage =
    evidencePackage ?? emptySupportTicketReplayReceiptEvidencePackage();
  const displayedActionPack =
    actionPack ?? emptySupportTicketReplayReceiptActionPack();
  const displayedActionItems =
    displayedActionPack.items.length > 0
      ? displayedActionPack.items
      : emptySupportTicketReplayReceiptActionItems();
  const displayedFinalHandoff =
    finalHandoff ?? emptySupportTicketFinalHandoffPack();
  const displayedFinalHandoffItems =
    displayedFinalHandoff.items.length > 0
      ? displayedFinalHandoff.items
      : emptySupportTicketFinalHandoffItems();
  const displayedFinalTimeline =
    finalTimeline ?? emptySupportTicketFinalTimelinePack();
  const displayedFinalAuditPack =
    finalAuditPack ?? emptySupportTicketFinalAuditPack();
  const displayedFinalAuditItems =
    displayedFinalAuditPack.auditItems.length > 0
      ? displayedFinalAuditPack.auditItems
      : emptySupportTicketFinalAuditPackItems();
  const displayedFinalTimelineEvents =
    displayedFinalTimeline.events.length > 0
      ? displayedFinalTimeline.events
      : emptySupportTicketFinalTimelineEvents(
          displayedFinalTimeline.loadedView,
        );
  const displayedCoverageRepairRows =
    coverageRepairRows.length > 0
      ? coverageRepairRows
      : emptySupportAttachmentCoverageRepairRows();

  async function loadTicketReplayReceiptEvidence() {
    if (managementKey.trim().length === 0) {
      setLoadError(t("support.ticketReplayReceiptMissingKey"));
      return;
    }

    setIsLoading(true);
    setLoadError(null);

    try {
      const response = await fetch(jsonHref, {
        headers: {
          Authorization: `Bearer ${managementKey.trim()}`,
        },
      });
      const payload = await response.json().catch(() => null);

      if (!response.ok) {
        throw new Error(readApiMessage(payload) ?? response.statusText);
      }

      const nextEvidencePackage =
        readSupportTicketReplayReceiptEvidencePackage(payload);

      setEvidencePackage(nextEvidencePackage);

      if (!nextEvidencePackage) {
        setLoadError(t("support.ticketReplayReceiptEmpty"));
      }
    } catch (caught) {
      setEvidencePackage(null);
      setLoadError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setIsLoading(false);
    }
  }

  async function loadTicketReplayReceiptActionPack() {
    if (managementKey.trim().length === 0) {
      setActionPackError(t("support.ticketReplayActionMissingKey"));
      return;
    }

    setIsActionPackLoading(true);
    setActionPackError(null);

    try {
      const response = await fetch(actionPackHref, {
        headers: {
          Authorization: `Bearer ${managementKey.trim()}`,
        },
      });
      const payload = await response.json().catch(() => null);

      if (!response.ok) {
        throw new Error(readApiMessage(payload) ?? response.statusText);
      }

      const nextActionPack = readSupportTicketReplayReceiptActionPack(payload);

      setActionPack(nextActionPack);

      if (!nextActionPack || nextActionPack.items.length === 0) {
        setActionPackError(t("support.ticketReplayActionEmpty"));
      }
    } catch (caught) {
      setActionPack(null);
      setActionPackError(
        caught instanceof Error ? caught.message : String(caught),
      );
    } finally {
      setIsActionPackLoading(false);
    }
  }

  async function loadSupportTicketFinalHandoff() {
    if (managementKey.trim().length === 0) {
      setFinalHandoffError(t("support.ticketReplayActionMissingKey"));
      return;
    }

    setIsFinalHandoffLoading(true);
    setFinalHandoffError(null);

    try {
      const response = await fetch(finalHandoffHref, {
        headers: {
          Authorization: `Bearer ${managementKey.trim()}`,
        },
      });
      const payload = await response.json().catch(() => null);

      if (!response.ok) {
        throw new Error(readApiMessage(payload) ?? response.statusText);
      }

      const nextFinalHandoff = readSupportTicketFinalHandoffPack(payload);

      setFinalHandoff(nextFinalHandoff);

      if (!nextFinalHandoff || nextFinalHandoff.items.length === 0) {
        setFinalHandoffError("No final close/hold handoff items are ready.");
      }
    } catch (caught) {
      setFinalHandoff(null);
      setFinalHandoffError(
        caught instanceof Error ? caught.message : String(caught),
      );
    } finally {
      setIsFinalHandoffLoading(false);
    }
  }

  async function loadSupportTicketFinalTimeline(
    href: string,
    loadedView: string,
  ) {
    if (managementKey.trim().length === 0) {
      setFinalTimelineError(t("support.ticketReplayActionMissingKey"));
      return;
    }

    setIsFinalTimelineLoading(true);
    setFinalTimelineError(null);

    try {
      const response = await fetch(href, {
        headers: {
          Authorization: `Bearer ${managementKey.trim()}`,
        },
      });
      const payload = await response.json().catch(() => null);

      if (!response.ok) {
        throw new Error(readApiMessage(payload) ?? response.statusText);
      }

      const nextTimeline = readSupportTicketFinalTimelinePack(
        payload,
        loadedView,
      );

      setFinalTimeline(nextTimeline);

      if (!nextTimeline || nextTimeline.events.length === 0) {
        setFinalTimelineError(t("support.ticketFinalTimelineEmpty"));
      }
    } catch (caught) {
      setFinalTimeline(null);
      setFinalTimelineError(
        caught instanceof Error ? caught.message : String(caught),
      );
    } finally {
      setIsFinalTimelineLoading(false);
    }
  }

  async function loadSupportTicketFinalAuditPack() {
    if (managementKey.trim().length === 0) {
      setFinalAuditPackError(t("support.ticketReplayActionMissingKey"));
      return;
    }

    setIsFinalAuditPackLoading(true);
    setFinalAuditPackError(null);

    try {
      const response = await fetch(finalAuditPackHref, {
        headers: {
          Authorization: `Bearer ${managementKey.trim()}`,
        },
      });
      const payload = await response.json().catch(() => null);

      if (!response.ok) {
        throw new Error(readApiMessage(payload) ?? response.statusText);
      }

      const nextAuditPack = readSupportTicketFinalAuditPack(payload);

      setFinalAuditPack(nextAuditPack);

      if (!nextAuditPack || nextAuditPack.auditItems.length === 0) {
        setFinalAuditPackError(t("support.ticketFinalAuditEmpty"));
      }
    } catch (caught) {
      setFinalAuditPack(null);
      setFinalAuditPackError(
        caught instanceof Error ? caught.message : String(caught),
      );
    } finally {
      setIsFinalAuditPackLoading(false);
    }
  }

  async function submitTicketReplayReceiptAction(
    item: SupportTicketReplayReceiptActionItem,
  ) {
    if (managementKey.trim().length === 0) {
      setActionPackError(t("support.ticketReplayActionMissingKey"));
      return;
    }

    if (!item.requestBody) {
      setActionPackError(t("support.ticketReplayActionSubmitMissingRequest"));
      return;
    }

    setSubmittingActionDecision(item.replayHandoffDecision);
    setActionPackError(null);
    setActionSubmitResult(null);

    try {
      const response = await fetch(
        item.requestHref ?? "/api/billing/support-tickets",
        {
          body: JSON.stringify(item.requestBody),
          headers: {
            Authorization: `Bearer ${managementKey.trim()}`,
            "content-type": "application/json",
          },
          method: item.requestMethod ?? "POST",
        },
      );
      const payload = await response.json().catch(() => null);

      if (!response.ok) {
        throw new Error(readApiMessage(payload) ?? response.statusText);
      }

      const result = readSupportTicketReplayReceiptActionSubmitResult(
        item.replayHandoffDecision,
        payload,
      );

      setActionSubmitResult(result);
      await loadTicketReplayReceiptActionPack();
    } catch (caught) {
      setActionSubmitResult({
        appliedStatus: "error",
        blockedReasons: [
          caught instanceof Error ? caught.message : String(caught),
        ],
        closeoutReceiptHref: null,
        decision: item.replayHandoffDecision,
        durableEntryIds: [],
        receiptId: null,
      });
    } finally {
      setSubmittingActionDecision(null);
    }
  }

  async function submitSupportTicketFinalHandoff(
    item: SupportTicketFinalHandoffItem,
  ) {
    if (managementKey.trim().length === 0) {
      setFinalHandoffError(t("support.ticketReplayActionMissingKey"));
      return;
    }

    if (!item.requestBody) {
      setFinalHandoffError("Final handoff apply request is missing.");
      return;
    }

    setSubmittingFinalHandoffDecision(item.finalTicketDecision);
    setFinalHandoffError(null);
    setFinalHandoffApplyResult(null);

    try {
      const response = await fetch(
        item.requestHref ?? "/api/billing/support-tickets",
        {
          body: JSON.stringify(item.requestBody),
          headers: {
            Authorization: `Bearer ${managementKey.trim()}`,
            "content-type": "application/json",
          },
          method: item.requestMethod ?? "POST",
        },
      );
      const payload = await response.json().catch(() => null);

      if (!response.ok) {
        throw new Error(readApiMessage(payload) ?? response.statusText);
      }

      setFinalHandoffApplyResult(
        readSupportTicketFinalHandoffApplyResult(
          item.finalTicketDecision,
          payload,
        ),
      );
      await loadSupportTicketFinalHandoff();
    } catch (caught) {
      setFinalHandoffApplyResult({
        appliedStatus: "error",
        blockedReasons: [
          caught instanceof Error ? caught.message : String(caught),
        ],
        closeoutReceiptHrefs: [],
        decision: item.finalTicketDecision,
        durableEntryIds: [],
        receiptId: null,
        ticketState: null,
      });
    } finally {
      setSubmittingFinalHandoffDecision(null);
    }
  }

  async function submitFinalTimelineAttachmentCoverage(
    drilldown: SupportTicketFinalTimelineReceiptDrilldown,
  ) {
    if (managementKey.trim().length === 0) {
      setFinalTimelineError(t("support.ticketReplayActionMissingKey"));
      return;
    }

    if (!drilldown.attachmentCoverageRequestBody) {
      setFinalTimelineError(
        t("support.ticketFinalTimelineCoverageMissingRequest"),
      );
      return;
    }

    setSubmittingFinalTimelineAttachmentCoverageReceiptId(
      drilldown.finalHandoffReceiptId,
    );
    setFinalTimelineAttachmentCoverageResult(null);
    setFinalTimelineError(null);

    try {
      const response = await fetch("/api/billing/support-tickets", {
        body: JSON.stringify(drilldown.attachmentCoverageRequestBody),
        headers: {
          Authorization: `Bearer ${managementKey.trim()}`,
          "content-type": "application/json",
        },
        method: "POST",
      });
      const payload = await response.json().catch(() => null);

      if (!response.ok) {
        throw new Error(readApiMessage(payload) ?? response.statusText);
      }

      setFinalTimelineAttachmentCoverageResult(
        readSupportTicketFinalTimelineAttachmentCoverageResult(payload),
      );
      await loadSupportTicketFinalTimeline(
        drilldown.href,
        `receipt:${drilldown.finalHandoffReceiptId}`,
      );
    } catch (caught) {
      setFinalTimelineAttachmentCoverageResult({
        appliedStatus: "error",
        blockedReasons: [
          caught instanceof Error ? caught.message : String(caught),
        ],
        durableEntryHrefs: [],
        durableEntryIds: [],
        finalHandoffReceiptId: drilldown.finalHandoffReceiptId,
        missingAttachmentHrefs: [],
        receiptId: null,
        requiredAttachmentHrefs: [],
        verifiedAttachmentHrefs: [],
      });
    } finally {
      setSubmittingFinalTimelineAttachmentCoverageReceiptId(null);
    }
  }

  async function loadSupportTicketAttachmentCoverageRepairs() {
    if (managementKey.trim().length === 0) {
      setCoverageRepairError(t("support.ticketReplayActionMissingKey"));
      return;
    }

    setIsCoverageRepairLoading(true);
    setCoverageRepairError(null);

    try {
      const response = await fetch(coverageRepairHref, {
        headers: {
          Authorization: `Bearer ${managementKey.trim()}`,
        },
      });
      const payload = await response.json().catch(() => null);

      if (!response.ok) {
        throw new Error(readApiMessage(payload) ?? response.statusText);
      }

      const nextRows = readSupportAttachmentCoverageRepairRows(payload);

      setCoverageRepairRows(nextRows);

      if (nextRows.length === 0) {
        setCoverageRepairError(t("support.ticketCoverageRepairEmptyBody"));
      }
    } catch (caught) {
      setCoverageRepairRows([]);
      setCoverageRepairError(
        caught instanceof Error ? caught.message : String(caught),
      );
    } finally {
      setIsCoverageRepairLoading(false);
    }
  }

  async function submitSupportTicketAttachmentCoverageRepair(
    row: SupportAttachmentCoverageRepairRow,
  ) {
    if (managementKey.trim().length === 0) {
      setCoverageRepairError(t("support.ticketReplayActionMissingKey"));
      return;
    }

    if (!row.repairRequest?.body) {
      setCoverageRepairError(t("support.ticketCoverageRepairMissingRequest"));
      return;
    }

    setSubmittingCoverageRepairEntryId(row.id);
    setCoverageRepairResult(null);
    setCoverageRepairError(null);

    try {
      const response = await fetch(row.repairRequest.href, {
        body: JSON.stringify(row.repairRequest.body),
        headers: {
          Authorization: `Bearer ${managementKey.trim()}`,
          "content-type": "application/json",
        },
        method: row.repairRequest.method || "POST",
      });
      const payload = await response.json().catch(() => null);

      if (!response.ok) {
        throw new Error(readApiMessage(payload) ?? response.statusText);
      }

      setCoverageRepairResult(
        readSupportTicketFinalTimelineAttachmentCoverageResult(payload),
      );
      await loadSupportTicketAttachmentCoverageRepairs();
    } catch (caught) {
      setCoverageRepairResult({
        appliedStatus: "error",
        blockedReasons: [
          caught instanceof Error ? caught.message : String(caught),
        ],
        durableEntryHrefs: [],
        durableEntryIds: [],
        finalHandoffReceiptId: row.finalHandoffReceiptId,
        missingAttachmentHrefs: [],
        receiptId: null,
        requiredAttachmentHrefs: [],
        verifiedAttachmentHrefs: [],
      });
    } finally {
      setSubmittingCoverageRepairEntryId(null);
    }
  }

  async function submitSupportTicketFinalAuditGate() {
    const applyRequest = displayedFinalAuditPack.applyRequest;

    if (managementKey.trim().length === 0) {
      setFinalAuditPackError(t("support.ticketReplayActionMissingKey"));
      return;
    }

    if (!applyRequest?.body) {
      setFinalAuditPackError(t("support.ticketFinalAuditGateMissingRequest"));
      return;
    }

    setIsSubmittingFinalAuditGate(true);
    setFinalAuditGateResult(null);
    setFinalAuditPackError(null);

    try {
      const response = await fetch(
        applyRequest.href || "/api/billing/support-tickets",
        {
          body: JSON.stringify(applyRequest.body),
          headers: {
            Authorization: `Bearer ${managementKey.trim()}`,
            "content-type": "application/json",
          },
          method: applyRequest.method || "POST",
        },
      );
      const payload = await response.json().catch(() => null);

      if (!response.ok && !isRecord(payload)) {
        throw new Error(response.statusText);
      }

      setFinalAuditGateResult(
        readSupportTicketFinalAuditGateApplyResult(payload),
      );
      await loadSupportTicketFinalAuditPack();
    } catch (caught) {
      setFinalAuditGateResult({
        appliedStatus: "error",
        blockedReasons: [
          caught instanceof Error ? caught.message : String(caught),
        ],
        closeTicketAllowed: null,
        closureVerification: {
          closeoutLogFilterHref: null,
          externalTicketAction: null,
          readyForExternalClose: null,
          requiredEvidenceHrefs: [],
          verificationStatus: "blocked",
        },
        externalTicketActionPacket: null,
        durableEntryHrefs: [],
        durableEntryIds: [],
        evidenceHrefs: [],
        gateStatus: displayedFinalAuditPack.ticketClosureGate.gateStatus,
        nextOperatorStep: null,
        receiptId: null,
        ticketState: null,
      });
    } finally {
      setIsSubmittingFinalAuditGate(false);
    }
  }

  return (
    <section
      className="support-closeout-batch-history-board"
      data-contract-marker="support-ticket-replay-receipt-evidence-board"
    >
      <div>
        <h3>{t("support.ticketReplayReceiptTitle")}</h3>
        <p>{t("support.ticketReplayReceiptBody")}</p>
      </div>
      <div
        className="support-closeout-batch-history-controls"
        data-support-ticket-replay-receipt-controls="true"
      >
        <label>
          <span>{t("support.closeoutBatchManagementKey")}</span>
          <input
            autoComplete="off"
            data-support-ticket-replay-receipt-management-key="true"
            onChange={(event) => setManagementKey(event.target.value)}
            placeholder="sk-agw_..."
            type="password"
            value={managementKey}
          />
        </label>
        <button
          className="button-link secondary"
          data-support-ticket-replay-receipt-load="ticket"
          disabled={isLoading || managementKey.trim().length === 0}
          onClick={loadTicketReplayReceiptEvidence}
          type="button"
        >
          {isLoading
            ? t("support.ticketReplayReceiptLoading")
            : t("support.ticketReplayReceiptLoad")}
        </button>
      </div>
      <div
        className="support-closeout-batch-history-export-row"
        data-support-ticket-replay-receipt-export-row="true"
      >
        <code data-support-ticket-replay-receipt-href={jsonHref}>
          {jsonHref}
        </code>
        <div className="support-closeout-audit-links">
          <a data-support-ticket-replay-receipt-export="json" href={jsonHref}>
            {t("support.closeoutAuditJson")}
          </a>
          <a
            data-support-ticket-replay-receipt-export="markdown"
            href={markdownHref}
          >
            {t("support.closeoutAuditMarkdown")}
          </a>
          <a data-support-ticket-replay-receipt-export="csv" href={csvHref}>
            {t("support.closeoutAuditCsv")}
          </a>
          <a
            data-support-ticket-replay-receipt-view="close_ticket"
            href={closeTicketHref}
          >
            {t("support.closeoutLogReplayCloseTicket")}
          </a>
          <a
            data-support-ticket-replay-receipt-view="hold_ticket"
            href={holdTicketHref}
          >
            {t("support.closeoutLogReplayHoldTicket")}
          </a>
        </div>
      </div>
      <div
        className="support-closeout-batch-history-copy"
        data-support-ticket-replay-receipt-copy="ticket-evidence"
      >
        <span>{t("support.ticketReplayReceiptEvidence")}</span>
        <textarea readOnly rows={9} value={copyHandoff} />
      </div>
      <div
        className="support-closeout-batch-history-action-pack"
        data-contract-marker="support-ticket-replay-action-panel"
      >
        <div>
          <h4>{t("support.ticketReplayActionTitle")}</h4>
          <p>{t("support.ticketReplayActionBody")}</p>
        </div>
        <div
          className="support-closeout-batch-history-controls"
          data-support-ticket-replay-action-controls="true"
        >
          <button
            className="button-link secondary"
            data-support-ticket-replay-action-load="support-ticket-action-pack"
            disabled={isActionPackLoading || managementKey.trim().length === 0}
            onClick={loadTicketReplayReceiptActionPack}
            type="button"
          >
            {isActionPackLoading
              ? t("support.ticketReplayActionLoading")
              : t("support.ticketReplayActionLoad")}
          </button>
          <code data-support-ticket-replay-action-href={actionPackHref}>
            {actionPackHref}
          </code>
        </div>
        <div className="support-closeout-audit-links">
          <a
            data-support-ticket-replay-action-export="json"
            href={actionPackHref}
          >
            {t("support.closeoutAuditJson")}
          </a>
          <a
            data-support-ticket-replay-action-export="markdown"
            href={actionPackMarkdownHref}
          >
            {t("support.closeoutAuditMarkdown")}
          </a>
          <a
            data-support-ticket-replay-action-export="csv"
            href={actionPackCsvHref}
          >
            {t("support.closeoutAuditCsv")}
          </a>
          <a
            data-support-ticket-final-handoff-export="json"
            href={finalHandoffHref}
          >
            {t("support.ticketFinalHandoffJson")}
          </a>
          <a
            data-support-ticket-final-handoff-export="markdown"
            href={finalHandoffMarkdownHref}
          >
            {t("support.ticketFinalHandoffMarkdown")}
          </a>
          <a
            data-support-ticket-final-handoff-export="csv"
            href={finalHandoffCsvHref}
          >
            {t("support.ticketFinalHandoffCsv")}
          </a>
          <a
            data-support-ticket-final-timeline-export="json"
            href={finalTimelineHref}
          >
            {t("support.ticketFinalTimelineJson")}
          </a>
          <a
            data-support-ticket-final-timeline-export="markdown"
            href={finalTimelineMarkdownHref}
          >
            {t("support.ticketFinalTimelineMarkdown")}
          </a>
          <a
            data-support-ticket-final-timeline-export="csv"
            href={finalTimelineCsvHref}
          >
            {t("support.ticketFinalTimelineCsv")}
          </a>
          <a
            data-support-ticket-final-timeline-view="closed"
            href={finalTimelineClosedHref}
          >
            {t("support.ticketFinalTimelineClosed")}
          </a>
          <a
            data-support-ticket-final-timeline-view="held_open"
            href={finalTimelineHeldOpenHref}
          >
            {t("support.ticketFinalTimelineHeldOpen")}
          </a>
          <a
            data-support-ticket-final-timeline-view="blocked"
            href={finalTimelineBlockedHref}
          >
            {t("support.ticketFinalTimelineBlocked")}
          </a>
          <a
            data-support-ticket-final-timeline-view="close_ticket"
            href={finalTimelineCloseDecisionHref}
          >
            {t("support.ticketFinalTimelineCloseDecision")}
          </a>
          <a
            data-support-ticket-final-timeline-view="hold_ticket"
            href={finalTimelineHoldDecisionHref}
          >
            {t("support.ticketFinalTimelineHoldDecision")}
          </a>
        </div>
        <dl
          className="support-closeout-batch-history-summary"
          data-support-ticket-replay-action-summary="true"
        >
          <div>
            <dt>{t("support.ticketReplayActionTotal")}</dt>
            <dd>{displayedActionPack.totalActions}</dd>
          </div>
          <div>
            <dt>{t("support.ticketReplayActionReady")}</dt>
            <dd>{displayedActionPack.executionReadyActions}</dd>
          </div>
          <div>
            <dt>{t("support.ticketReplayActionClose")}</dt>
            <dd>{displayedActionPack.closeTicketActions}</dd>
          </div>
          <div>
            <dt>{t("support.ticketReplayActionHold")}</dt>
            <dd>{displayedActionPack.holdTicketActions}</dd>
          </div>
          <div>
            <dt>{t("support.ticketReplayActionPersisted")}</dt>
            <dd>{displayedActionPack.persistedRecordedActions}</dd>
          </div>
          <div>
            <dt>{t("support.ticketReplayActionBlocked")}</dt>
            <dd>{displayedActionPack.persistedBlockedActions}</dd>
          </div>
          <div>
            <dt>{t("support.ticketReplayActionDurableEntries")}</dt>
            <dd>{displayedActionPack.durableReceiptEntries}</dd>
          </div>
        </dl>
        <div
          className="support-closeout-batch-history-grid"
          data-support-ticket-replay-action-items="true"
        >
          {displayedActionItems.map((item) => {
            const alreadyRecorded =
              item.persistedReceiptStatus.latestAppliedStatus === "recorded";
            const isSubmittingAction =
              submittingActionDecision === item.replayHandoffDecision;
            const canSubmitAction =
              managementKey.trim().length > 0 &&
              item.executionReady &&
              Boolean(item.requestBody) &&
              !alreadyRecorded &&
              submittingActionDecision === null;
            const itemSubmitResult =
              actionSubmitResult?.decision === item.replayHandoffDecision
                ? actionSubmitResult
                : null;

            return (
              <article
                data-support-ticket-replay-action-item={
                  item.replayHandoffDecision
                }
                key={`${item.rank}:${item.replayHandoffDecision}`}
              >
                <span>{item.replayHandoffDecision}</span>
                <strong>{item.actionStatus ?? "n/a"}</strong>
                <div
                  className="support-closeout-batch-history-status"
                  data-support-ticket-replay-action-persisted-status={
                    item.persistedReceiptStatus.latestAppliedStatus
                  }
                >
                  <span>{item.persistedReceiptStatus.latestAppliedStatus}</span>
                  <small>
                    {t("support.ticketReplayActionDurableEntries")}:{" "}
                    {item.persistedReceiptStatus.durableEntryCount}
                  </small>
                </div>
                <p>{item.nextOperatorStep ?? item.operatorNote}</p>
                <dl>
                  <div>
                    <dt>{t("support.ticketReplayActionReady")}</dt>
                    <dd>{String(item.executionReady)}</dd>
                  </div>
                  <div>
                    <dt>{t("support.ticketReplayActionReceipts")}</dt>
                    <dd>{item.receiptCount}</dd>
                  </div>
                  <div>
                    <dt>{t("support.ticketReplayReceiptRecommendedAction")}</dt>
                    <dd>{item.recommendedTicketAction ?? "n/a"}</dd>
                  </div>
                  <div>
                    <dt>{t("support.ticketReplayActionLatestReceipt")}</dt>
                    <dd>
                      {item.persistedReceiptStatus.latestReceiptHref ? (
                        <a
                          data-support-ticket-replay-action-receipt-href={
                            item.replayHandoffDecision
                          }
                          href={item.persistedReceiptStatus.latestReceiptHref}
                        >
                          {item.persistedReceiptStatus.latestReceiptHref}
                        </a>
                      ) : (
                        "n/a"
                      )}
                    </dd>
                  </div>
                  <div>
                    <dt>{t("support.ticketReplayActionBlockers")}</dt>
                    <dd>
                      {item.persistedReceiptStatus.blockedReasons.join(" | ") ||
                        "n/a"}
                    </dd>
                  </div>
                </dl>
                <textarea
                  data-support-ticket-replay-action-copy={
                    item.replayHandoffDecision
                  }
                  readOnly
                  rows={8}
                  value={buildSupportTicketReplayReceiptActionHandoff(item)}
                />
                <div
                  className="support-closeout-batch-history-actions"
                  data-support-ticket-replay-action-execute-controls={
                    item.replayHandoffDecision
                  }
                >
                  <button
                    className="button-link secondary"
                    data-support-ticket-replay-action-submit={
                      item.replayHandoffDecision
                    }
                    disabled={!canSubmitAction}
                    onClick={() => submitTicketReplayReceiptAction(item)}
                    type="button"
                  >
                    {isSubmittingAction
                      ? t("support.ticketReplayActionSubmitting")
                      : alreadyRecorded
                        ? t("support.ticketReplayActionRecorded")
                        : t("support.ticketReplayActionSubmit")}
                  </button>
                  <button
                    className="button-link secondary"
                    data-support-ticket-replay-action-refresh={
                      item.replayHandoffDecision
                    }
                    disabled={
                      isActionPackLoading || submittingActionDecision !== null
                    }
                    onClick={loadTicketReplayReceiptActionPack}
                    type="button"
                  >
                    {t("support.ticketReplayActionRefresh")}
                  </button>
                </div>
                {itemSubmitResult ? (
                  <div
                    className="support-closeout-batch-history-result"
                    data-support-ticket-replay-action-result={
                      item.replayHandoffDecision
                    }
                    data-support-ticket-replay-action-result-status={
                      itemSubmitResult.appliedStatus ?? "unknown"
                    }
                  >
                    <strong>
                      {t("support.ticketReplayActionResult")}:{" "}
                      {itemSubmitResult.appliedStatus ?? "unknown"}
                    </strong>
                    <p>
                      {t("support.ticketReplayActionDurableEntries")}:{" "}
                      {itemSubmitResult.durableEntryIds.length}
                    </p>
                    {itemSubmitResult.closeoutReceiptHref ? (
                      <a
                        data-support-ticket-replay-action-result-receipt={
                          item.replayHandoffDecision
                        }
                        href={itemSubmitResult.closeoutReceiptHref}
                      >
                        {itemSubmitResult.closeoutReceiptHref}
                      </a>
                    ) : null}
                    {itemSubmitResult.blockedReasons.length > 0 ? (
                      <p>
                        {t("support.ticketReplayActionBlockers")}:{" "}
                        {itemSubmitResult.blockedReasons.join(" | ")}
                      </p>
                    ) : null}
                  </div>
                ) : null}
              </article>
            );
          })}
        </div>
        {actionPackError ? (
          <p className="support-closeout-batch-history-error" role="alert">
            {actionPackError}
          </p>
        ) : null}
        {!actionPack ? (
          <div
            className="support-closeout-batch-history-empty"
            data-support-ticket-replay-action-empty="true"
          >
            <strong>{t("support.ticketReplayActionEmptyTitle")}</strong>
            <p>{t("support.ticketReplayActionEmptyBody")}</p>
          </div>
        ) : null}
      </div>
      <div
        className="support-closeout-batch-history-action-pack"
        data-contract-marker="support-ticket-final-handoff-apply-console"
      >
        <div>
          <h4>Final ticket-state apply</h4>
          <p>
            Load the final handoff, apply close/hold, and persist the
            ticket-state receipt before support closes or holds the ticket.
          </p>
        </div>
        <div
          className="support-closeout-batch-history-controls"
          data-support-ticket-final-handoff-controls="true"
        >
          <button
            className="button-link secondary"
            data-support-ticket-final-handoff-load="support-ticket-final-handoff"
            disabled={
              isFinalHandoffLoading || managementKey.trim().length === 0
            }
            onClick={loadSupportTicketFinalHandoff}
            type="button"
          >
            {isFinalHandoffLoading
              ? "Loading final handoff"
              : "Load final handoff"}
          </button>
          <code data-support-ticket-final-handoff-href={finalHandoffHref}>
            {finalHandoffHref}
          </code>
        </div>
        <dl
          className="support-closeout-batch-history-summary"
          data-support-ticket-final-handoff-summary="true"
        >
          <div>
            <dt>Total</dt>
            <dd>{displayedFinalHandoff.totalItems}</dd>
          </div>
          <div>
            <dt>Ready</dt>
            <dd>{displayedFinalHandoff.readyItems}</dd>
          </div>
          <div>
            <dt>Close</dt>
            <dd>{displayedFinalHandoff.closeTicketItems}</dd>
          </div>
          <div>
            <dt>Hold</dt>
            <dd>{displayedFinalHandoff.holdTicketItems}</dd>
          </div>
        </dl>
        <div
          className="support-closeout-batch-history-grid"
          data-support-ticket-final-handoff-items="true"
        >
          {displayedFinalHandoffItems.map((item) => {
            const isSubmittingFinal =
              submittingFinalHandoffDecision === item.finalTicketDecision;
            const canApplyFinal =
              managementKey.trim().length > 0 &&
              Boolean(item.requestBody) &&
              submittingFinalHandoffDecision === null;
            const finalResult =
              finalHandoffApplyResult?.decision === item.finalTicketDecision
                ? finalHandoffApplyResult
                : null;

            return (
              <article
                data-support-ticket-final-handoff-item={
                  item.finalTicketDecision
                }
                key={`final:${item.rank}:${item.finalTicketDecision}`}
              >
                <span>{item.finalTicketDecision}</span>
                <strong>
                  {item.closeTicketAllowed ? "close allowed" : "hold open"}
                </strong>
                <p>{item.nextOperatorStep ?? item.operatorNote}</p>
                <dl>
                  <div>
                    <dt>Evidence</dt>
                    <dd>{item.evidenceHrefs.length}</dd>
                  </div>
                  <div>
                    <dt>Source batches</dt>
                    <dd>{item.sourceBatchIds.length}</dd>
                  </div>
                  <div>
                    <dt>Child receipts</dt>
                    <dd>{item.sourceChildReceiptIds.length}</dd>
                  </div>
                </dl>
                <textarea
                  data-support-ticket-final-handoff-copy={
                    item.finalTicketDecision
                  }
                  readOnly
                  rows={8}
                  value={buildSupportTicketFinalHandoffApplyHandoff(item)}
                />
                <div
                  className="support-closeout-batch-history-actions"
                  data-support-ticket-final-handoff-execute-controls={
                    item.finalTicketDecision
                  }
                >
                  <button
                    className="button-link secondary"
                    data-support-ticket-final-handoff-submit={
                      item.finalTicketDecision
                    }
                    disabled={!canApplyFinal}
                    onClick={() => submitSupportTicketFinalHandoff(item)}
                    type="button"
                  >
                    {isSubmittingFinal ? "Applying" : "Apply final state"}
                  </button>
                  <button
                    className="button-link secondary"
                    data-support-ticket-final-handoff-refresh={
                      item.finalTicketDecision
                    }
                    disabled={
                      isFinalHandoffLoading ||
                      submittingFinalHandoffDecision !== null
                    }
                    onClick={loadSupportTicketFinalHandoff}
                    type="button"
                  >
                    Refresh final handoff
                  </button>
                </div>
                {finalResult ? (
                  <div
                    className="support-closeout-batch-history-result"
                    data-support-ticket-final-handoff-result={
                      item.finalTicketDecision
                    }
                    data-support-ticket-final-handoff-result-status={
                      finalResult.appliedStatus ?? "unknown"
                    }
                    data-support-ticket-final-handoff-result-ticket-state={
                      finalResult.ticketState ?? "unknown"
                    }
                  >
                    <strong>
                      {finalResult.appliedStatus ?? "unknown"} /{" "}
                      {finalResult.ticketState ?? "unknown"}
                    </strong>
                    <p>Durable entries: {finalResult.durableEntryIds.length}</p>
                    {finalResult.closeoutReceiptHrefs.map((href) => (
                      <a
                        data-support-ticket-final-handoff-result-receipt={
                          item.finalTicketDecision
                        }
                        href={href}
                        key={href}
                      >
                        {href}
                      </a>
                    ))}
                    {finalResult.blockedReasons.length > 0 ? (
                      <p>{finalResult.blockedReasons.join(" | ")}</p>
                    ) : null}
                  </div>
                ) : null}
              </article>
            );
          })}
        </div>
        {finalHandoffError ? (
          <p className="support-closeout-batch-history-error" role="alert">
            {finalHandoffError}
          </p>
        ) : null}
        {!finalHandoff ? (
          <div
            className="support-closeout-batch-history-empty"
            data-support-ticket-final-handoff-empty="true"
          >
            <strong>Final handoff not loaded</strong>
            <p>Load the final handoff after replay receipts are recorded.</p>
          </div>
        ) : null}
      </div>
      <div
        className="support-closeout-batch-history-action-pack"
        data-contract-marker="support-ticket-final-audit-pack-console"
      >
        <div>
          <h4>{t("support.ticketFinalAuditTitle")}</h4>
          <p>{t("support.ticketFinalAuditBody")}</p>
        </div>
        <div
          className="support-closeout-batch-history-controls"
          data-support-ticket-final-audit-pack-controls="true"
        >
          <button
            className="button-link secondary"
            data-support-ticket-final-audit-pack-load="support-ticket-final-audit-pack"
            disabled={
              isFinalAuditPackLoading || managementKey.trim().length === 0
            }
            onClick={loadSupportTicketFinalAuditPack}
            type="button"
          >
            {isFinalAuditPackLoading
              ? t("support.ticketFinalAuditLoading")
              : t("support.ticketFinalAuditLoad")}
          </button>
          <code data-support-ticket-final-audit-pack-href={finalAuditPackHref}>
            {finalAuditPackHref}
          </code>
        </div>
        <div className="support-closeout-audit-links">
          <a
            data-support-ticket-final-audit-pack-export="json"
            href={finalAuditPackHref}
          >
            {t("support.ticketFinalAuditJson")}
          </a>
          <a
            data-support-ticket-final-audit-pack-export="markdown"
            href={finalAuditPackMarkdownHref}
          >
            {t("support.ticketFinalAuditMarkdown")}
          </a>
          <a
            data-support-ticket-final-audit-pack-export="csv"
            href={finalAuditPackCsvHref}
          >
            {t("support.ticketFinalAuditCsv")}
          </a>
        </div>
        <dl
          className="support-closeout-batch-history-summary"
          data-support-ticket-final-audit-pack-summary="true"
        >
          <div>
            <dt>{t("support.ticketFinalAuditReceipts")}</dt>
            <dd>{displayedFinalAuditPack.totalReceipts}</dd>
          </div>
          <div>
            <dt>{t("support.ticketFinalAuditCloseReady")}</dt>
            <dd>{displayedFinalAuditPack.closeReadyReceipts}</dd>
          </div>
          <div>
            <dt>{t("support.ticketFinalAuditHeldOpen")}</dt>
            <dd>{displayedFinalAuditPack.heldOpenReceipts}</dd>
          </div>
          <div>
            <dt>{t("support.ticketFinalAuditVerifiedCoverage")}</dt>
            <dd>{displayedFinalAuditPack.verifiedCoverageReceipts}</dd>
          </div>
          <div>
            <dt>{t("support.ticketFinalAuditMissingCoverage")}</dt>
            <dd>{displayedFinalAuditPack.missingCoverageReceipts}</dd>
          </div>
          <div>
            <dt>External results</dt>
            <dd>
              {
                displayedFinalAuditPack.externalTicketBulkResultGate
                  .resultEntries
              }
            </dd>
          </div>
        </dl>
        <dl
          className="support-closeout-batch-history-summary"
          data-support-ticket-final-audit-external-bulk-result-gate={
            displayedFinalAuditPack.externalTicketBulkResultGate.gateStatus
          }
        >
          <div>
            <dt>External gate</dt>
            <dd>
              {displayedFinalAuditPack.externalTicketBulkResultGate.gateStatus}
            </dd>
          </div>
          <div>
            <dt>Recorded</dt>
            <dd>
              {
                displayedFinalAuditPack.externalTicketBulkResultGate
                  .recordedEntries
              }
            </dd>
          </div>
          <div>
            <dt>Blocked</dt>
            <dd>
              {
                displayedFinalAuditPack.externalTicketBulkResultGate
                  .blockedEntries
              }
            </dd>
          </div>
          <div>
            <dt>Held open</dt>
            <dd>
              {
                displayedFinalAuditPack.externalTicketBulkResultGate
                  .heldOpenEntries
              }
            </dd>
          </div>
          <div>
            <dt>Repair</dt>
            <dd>
              {
                displayedFinalAuditPack.externalTicketBulkResultGate
                  .repairRequiredEntries
              }
            </dd>
          </div>
          {displayedFinalAuditPack.externalTicketBulkResultGate
            .closeoutLogHref ? (
            <div>
              <dt>Log</dt>
              <dd>
                <a
                  data-support-ticket-final-audit-external-bulk-result-log="true"
                  href={
                    displayedFinalAuditPack.externalTicketBulkResultGate
                      .closeoutLogHref
                  }
                >
                  external results
                </a>
              </dd>
            </div>
          ) : null}
        </dl>
        <dl
          className="support-closeout-batch-history-summary"
          data-support-ticket-final-audit-pack-ticket-closure-gate={
            displayedFinalAuditPack.ticketClosureGate.gateStatus
          }
        >
          <div>
            <dt>{t("support.ticketFinalAuditGateStatus")}</dt>
            <dd>{displayedFinalAuditPack.ticketClosureGate.gateStatus}</dd>
          </div>
          <div>
            <dt>{t("support.ticketFinalAuditGateCloseAllowed")}</dt>
            <dd>
              {String(displayedFinalAuditPack.ticketClosureGate.closeAllowed)}
            </dd>
          </div>
          <div>
            <dt>{t("support.ticketFinalAuditGateRecommendedState")}</dt>
            <dd>
              {displayedFinalAuditPack.ticketClosureGate
                .recommendedFinalTicketState ?? "n/a"}
            </dd>
          </div>
          <div>
            <dt>{t("support.ticketFinalAuditGateFailures")}</dt>
            <dd>
              {displayedFinalAuditPack.ticketClosureGate.failedConditions.join(
                " | ",
              ) || "none"}
            </dd>
          </div>
        </dl>
        <div
          className="support-closeout-batch-history-status"
          data-support-ticket-final-audit-pack-next-step="true"
        >
          <span>
            {displayedFinalAuditPack.nextOperatorStep ??
              t("support.closeoutBatchHistoryNoStep")}
          </span>
        </div>
        <div
          className="support-closeout-batch-history-submit-panel"
          data-support-ticket-final-audit-gate-apply="true"
          data-support-ticket-final-audit-gate-apply-status={
            displayedFinalAuditPack.applyRequest?.expectedReceiptStatus ??
            "missing"
          }
        >
          <button
            className="button-link"
            data-support-ticket-final-audit-gate-apply-submit="true"
            disabled={
              isSubmittingFinalAuditGate ||
              managementKey.trim().length === 0 ||
              !displayedFinalAuditPack.applyRequest?.body
            }
            onClick={submitSupportTicketFinalAuditGate}
            type="button"
          >
            {isSubmittingFinalAuditGate
              ? t("support.ticketFinalAuditGateApplying")
              : t("support.ticketFinalAuditGateApply")}
          </button>
          <code
            data-support-ticket-final-audit-gate-apply-request={
              displayedFinalAuditPack.applyRequest?.expectedReceiptStatus ??
              "missing"
            }
          >
            {displayedFinalAuditPack.applyRequest?.href ?? "n/a"}
          </code>
          <textarea
            data-support-ticket-final-audit-gate-apply-body="true"
            readOnly
            rows={6}
            value={JSON.stringify(
              displayedFinalAuditPack.applyRequest?.body ?? {},
              null,
              2,
            )}
          />
          {finalAuditGateResult ? (
            <div
              className="support-closeout-batch-history-result"
              data-support-ticket-final-audit-gate-result={
                finalAuditGateResult.appliedStatus ?? "unknown"
              }
              data-support-ticket-final-audit-gate-result-state={
                finalAuditGateResult.ticketState ?? "unknown"
              }
            >
              <strong>
                {finalAuditGateResult.appliedStatus ?? "unknown"} /{" "}
                {finalAuditGateResult.gateStatus ?? "unknown"}
              </strong>
              {finalAuditGateResult.receiptId ? (
                <p data-support-ticket-final-audit-gate-receipt-id="true">
                  {t("support.ticketFinalAuditGateReceiptId")}:{" "}
                  {finalAuditGateResult.receiptId}
                </p>
              ) : null}
              <p>
                {t("support.ticketFinalAuditGateCloseAllowed")}:{" "}
                {String(finalAuditGateResult.closeTicketAllowed)}
              </p>
              <p>
                {t("support.ticketFinalAuditGateDurableEntries")}:{" "}
                {finalAuditGateResult.durableEntryIds.length}
              </p>
              {finalAuditGateResult.nextOperatorStep ? (
                <p data-support-ticket-final-audit-gate-next-step="true">
                  {t("support.ticketFinalAuditGateNextStep")}:{" "}
                  {finalAuditGateResult.nextOperatorStep}
                </p>
              ) : null}
              <p data-support-ticket-final-audit-gate-closure-verification="true">
                {t("support.ticketFinalAuditGateVerification")}:{" "}
                {finalAuditGateResult.closureVerification.verificationStatus ??
                  "unknown"}{" "}
                /{" "}
                {finalAuditGateResult.closureVerification
                  .externalTicketAction ?? "unknown"}
              </p>
              {finalAuditGateResult.closureVerification
                .closeoutLogFilterHref ? (
                <a
                  data-support-ticket-final-audit-gate-closeout-filter="true"
                  href={
                    finalAuditGateResult.closureVerification
                      .closeoutLogFilterHref
                  }
                >
                  {
                    finalAuditGateResult.closureVerification
                      .closeoutLogFilterHref
                  }
                </a>
              ) : null}
              {finalAuditGateResult.externalTicketActionPacket ? (
                <div
                  className="support-closeout-audit-copy"
                  data-support-ticket-final-audit-gate-external-ticket-action-packet="true"
                >
                  <p>
                    {t("support.externalTicketActionPacket")}:{" "}
                    {finalAuditGateResult.externalTicketActionPacket.action ??
                      "unknown"}{" "}
                    /{" "}
                    {String(
                      finalAuditGateResult.externalTicketActionPacket.allowed,
                    )}
                  </p>
                  <p>
                    {t("support.externalTicketReadyForClose")}:{" "}
                    {String(
                      finalAuditGateResult.externalTicketActionPacket
                        .readyForExternalClose,
                    )}
                  </p>
                  <p>
                    {t("support.externalTicketEvidenceCount")}:{" "}
                    {
                      finalAuditGateResult.externalTicketActionPacket
                        .evidenceHrefs.length
                    }
                  </p>
                  {finalAuditGateResult.externalTicketActionPacket
                    .noteTemplate ? (
                    <textarea
                      data-support-ticket-final-audit-gate-external-ticket-note-template="true"
                      readOnly
                      rows={6}
                      value={
                        finalAuditGateResult.externalTicketActionPacket
                          .noteTemplate
                      }
                    />
                  ) : null}
                </div>
              ) : null}
              {finalAuditGateResult.blockedReasons.length > 0 ? (
                <p>{finalAuditGateResult.blockedReasons.join(" | ")}</p>
              ) : null}
              <div
                className="support-closeout-audit-links"
                data-support-ticket-final-audit-gate-required-evidence="true"
              >
                {finalAuditGateResult.closureVerification.requiredEvidenceHrefs
                  .slice(0, 6)
                  .map((href) => (
                    <a href={href} key={`required:${href}`}>
                      {t("support.ticketFinalAuditGateRequiredEvidence")}
                    </a>
                  ))}
              </div>
              <div
                className="support-closeout-audit-links"
                data-support-ticket-final-audit-gate-evidence="true"
              >
                {finalAuditGateResult.evidenceHrefs.slice(0, 6).map((href) => (
                  <a href={href} key={`evidence:${href}`}>
                    {t("support.ticketFinalAuditGateEvidence")}
                  </a>
                ))}
              </div>
              {finalAuditGateResult.durableEntryHrefs.map((href) => (
                <a
                  data-support-ticket-final-audit-gate-result-receipt="true"
                  href={href}
                  key={href}
                >
                  {href}
                </a>
              ))}
            </div>
          ) : null}
        </div>
        <div
          className="support-closeout-batch-history-grid"
          data-support-ticket-final-audit-pack-items="true"
        >
          {displayedFinalAuditItems.map((item) => (
            <article
              data-support-ticket-final-audit-pack-item={
                item.finalHandoffReceiptId
              }
              data-support-ticket-final-audit-pack-coverage={
                item.coverageStatus ?? "unknown"
              }
              data-support-ticket-final-audit-pack-operator-decision={
                item.operatorDecision ?? "unknown"
              }
              key={`final-audit:${item.finalHandoffReceiptId}`}
            >
              <span>{item.coverageStatus ?? "n/a"}</span>
              <strong>{item.operatorDecision ?? "n/a"}</strong>
              <p>
                {item.nextOperatorStep ??
                  t("support.closeoutBatchHistoryNoStep")}
              </p>
              <dl>
                <div>
                  <dt>{t("support.ticketFinalAuditReceipt")}</dt>
                  <dd>{item.finalHandoffReceiptId}</dd>
                </div>
                <div>
                  <dt>{t("support.ticketFinalAuditDecision")}</dt>
                  <dd>{item.finalTicketDecision ?? "n/a"}</dd>
                </div>
                <div>
                  <dt>{t("support.ticketFinalAuditState")}</dt>
                  <dd>{item.finalTicketState ?? "n/a"}</dd>
                </div>
                <div>
                  <dt>{t("support.ticketFinalAuditCloseoutReady")}</dt>
                  <dd>{String(item.closeoutReady)}</dd>
                </div>
                <div>
                  <dt>{t("support.ticketFinalAuditTimelineEvents")}</dt>
                  <dd>{item.timelineEventCount}</dd>
                </div>
                <div>
                  <dt>{t("support.ticketFinalAuditFinalApplyEvents")}</dt>
                  <dd>{item.finalApplyEventCount}</dd>
                </div>
                <div>
                  <dt>{t("support.ticketFinalAuditReplayEvents")}</dt>
                  <dd>{item.replayHandoffEventCount}</dd>
                </div>
              </dl>
              <textarea
                data-support-ticket-final-audit-pack-copy={
                  item.finalHandoffReceiptId
                }
                readOnly
                rows={8}
                value={buildSupportTicketFinalAuditPackHandoff(
                  item,
                  displayedFinalAuditPack.ticketClosureGate,
                )}
              />
              <div className="support-closeout-audit-links">
                {item.timelineHrefs.slice(0, 3).map((href) => (
                  <a
                    data-support-ticket-final-audit-pack-link="timeline"
                    href={href}
                    key={href}
                  >
                    {t("support.ticketFinalAuditTimeline")}
                  </a>
                ))}
                {item.attachmentPackHrefs.slice(0, 3).map((href) => (
                  <a
                    data-support-ticket-final-audit-pack-link="attachment-pack"
                    href={href}
                    key={href}
                  >
                    {t("support.ticketFinalAuditAttachmentPack")}
                  </a>
                ))}
                {item.coverageReceiptHrefs.slice(0, 3).map((href) => (
                  <a
                    data-support-ticket-final-audit-pack-link="coverage-receipt"
                    href={href}
                    key={href}
                  >
                    {t("support.ticketFinalAuditCoverageReceipt")}
                  </a>
                ))}
                {item.evidenceHrefs.slice(0, 3).map((href) => (
                  <a
                    data-support-ticket-final-audit-pack-link="evidence"
                    href={href}
                    key={href}
                  >
                    {t("support.ticketReplayReceiptEvidence")}
                  </a>
                ))}
              </div>
            </article>
          ))}
        </div>
        {finalAuditPackError ? (
          <p className="support-closeout-batch-history-error" role="alert">
            {finalAuditPackError}
          </p>
        ) : null}
        {!finalAuditPack ? (
          <div
            className="support-closeout-batch-history-empty"
            data-support-ticket-final-audit-pack-empty="true"
          >
            <strong>{t("support.ticketFinalAuditEmptyTitle")}</strong>
            <p>{t("support.ticketFinalAuditEmptyBody")}</p>
          </div>
        ) : null}
      </div>
      <div
        className="support-closeout-batch-history-action-pack"
        data-contract-marker="support-ticket-final-timeline-inline-console"
      >
        <div>
          <h4>{t("support.ticketFinalTimelineInlineTitle")}</h4>
          <p>{t("support.ticketFinalTimelineInlineBody")}</p>
        </div>
        <div
          className="support-closeout-batch-history-controls"
          data-support-ticket-final-timeline-inline-controls="true"
        >
          {[
            {
              href: finalTimelineClosedHref,
              label: t("support.ticketFinalTimelineClosed"),
              view: "closed",
            },
            {
              href: finalTimelineHeldOpenHref,
              label: t("support.ticketFinalTimelineHeldOpen"),
              view: "held_open",
            },
            {
              href: finalTimelineBlockedHref,
              label: t("support.ticketFinalTimelineBlocked"),
              view: "blocked",
            },
            {
              href: finalTimelineCloseDecisionHref,
              label: t("support.ticketFinalTimelineCloseDecision"),
              view: "close_ticket",
            },
            {
              href: finalTimelineHoldDecisionHref,
              label: t("support.ticketFinalTimelineHoldDecision"),
              view: "hold_ticket",
            },
          ].map((item) => (
            <button
              className="button-link secondary"
              data-support-ticket-final-timeline-inline-load={item.view}
              disabled={
                isFinalTimelineLoading || managementKey.trim().length === 0
              }
              key={item.view}
              onClick={() =>
                loadSupportTicketFinalTimeline(item.href, item.view)
              }
              type="button"
            >
              {isFinalTimelineLoading &&
              displayedFinalTimeline.loadedView === item.view
                ? t("support.ticketFinalTimelineLoading")
                : item.label}
            </button>
          ))}
        </div>
        {displayedFinalTimeline.drilldownViews.receiptHrefs.length > 0 ? (
          <div
            className="support-closeout-batch-history-controls"
            data-support-ticket-final-timeline-inline-receipt-controls="true"
          >
            <span>{t("support.ticketFinalTimelineReceiptDrilldowns")}</span>
            {displayedFinalTimeline.drilldownViews.receiptHrefs.map(
              (drilldown) => (
                <span
                  className="support-final-timeline-receipt-drilldown"
                  data-support-ticket-final-timeline-inline-receipt-event-count={
                    drilldown.eventCount
                  }
                  key={drilldown.finalHandoffReceiptId}
                >
                  <button
                    className="button-link secondary"
                    data-support-ticket-final-timeline-inline-receipt-href={
                      drilldown.href
                    }
                    data-support-ticket-final-timeline-inline-receipt-load={
                      drilldown.finalHandoffReceiptId
                    }
                    disabled={
                      isFinalTimelineLoading ||
                      managementKey.trim().length === 0
                    }
                    onClick={() =>
                      loadSupportTicketFinalTimeline(
                        drilldown.href,
                        `receipt:${drilldown.finalHandoffReceiptId}`,
                      )
                    }
                    type="button"
                  >
                    {isFinalTimelineLoading &&
                    displayedFinalTimeline.loadedView ===
                      `receipt:${drilldown.finalHandoffReceiptId}`
                      ? t("support.ticketFinalTimelineLoading")
                      : `${t("support.ticketFinalTimelineReceiptDrilldown")} ${drilldown.finalHandoffReceiptId}`}
                  </button>
                  <span>
                    {drilldown.eventCount}{" "}
                    {t("support.ticketFinalTimelineReceiptEvents")}
                  </span>
                  {drilldown.markdownHref ? (
                    <a
                      data-support-ticket-final-timeline-inline-receipt-export="markdown"
                      href={drilldown.markdownHref}
                    >
                      {t("support.ticketFinalTimelineReceiptMarkdown")}
                    </a>
                  ) : null}
                  {drilldown.csvHref ? (
                    <a
                      data-support-ticket-final-timeline-inline-receipt-export="csv"
                      href={drilldown.csvHref}
                    >
                      {t("support.ticketFinalTimelineReceiptCsv")}
                    </a>
                  ) : null}
                  {drilldown.attachmentPackHref ? (
                    <a
                      data-support-ticket-final-timeline-inline-receipt-attachment="json"
                      href={drilldown.attachmentPackHref}
                    >
                      {t("support.ticketFinalTimelineReceiptAttachmentPack")}
                    </a>
                  ) : null}
                  {drilldown.attachmentPackMarkdownHref ? (
                    <a
                      data-support-ticket-final-timeline-inline-receipt-attachment="markdown"
                      href={drilldown.attachmentPackMarkdownHref}
                    >
                      {t(
                        "support.ticketFinalTimelineReceiptAttachmentMarkdown",
                      )}
                    </a>
                  ) : null}
                  {drilldown.attachmentPackCsvHref ? (
                    <a
                      data-support-ticket-final-timeline-inline-receipt-attachment="csv"
                      href={drilldown.attachmentPackCsvHref}
                    >
                      {t("support.ticketFinalTimelineReceiptAttachmentCsv")}
                    </a>
                  ) : null}
                  {drilldown.attachmentCoverageRequestBody ? (
                    <>
                      <code
                        data-support-ticket-final-timeline-inline-receipt-attachment-coverage-request={JSON.stringify(
                          drilldown.attachmentCoverageRequestBody,
                        )}
                      >
                        {t(
                          "support.ticketFinalTimelineReceiptAttachmentCoverageRequest",
                        )}
                      </code>
                      <button
                        className="button-link secondary"
                        data-support-ticket-final-timeline-inline-receipt-attachment-coverage-submit={
                          drilldown.finalHandoffReceiptId
                        }
                        disabled={
                          managementKey.trim().length === 0 ||
                          submittingFinalTimelineAttachmentCoverageReceiptId !==
                            null
                        }
                        onClick={() =>
                          submitFinalTimelineAttachmentCoverage(drilldown)
                        }
                        type="button"
                      >
                        {submittingFinalTimelineAttachmentCoverageReceiptId ===
                        drilldown.finalHandoffReceiptId
                          ? t("support.ticketFinalTimelineCoverageRecording")
                          : t("support.ticketFinalTimelineCoverageRecord")}
                      </button>
                    </>
                  ) : null}
                  {finalTimelineAttachmentCoverageResult?.finalHandoffReceiptId ===
                  drilldown.finalHandoffReceiptId ? (
                    <div
                      className="support-closeout-batch-history-result"
                      data-support-ticket-final-timeline-inline-receipt-attachment-coverage-result={
                        drilldown.finalHandoffReceiptId
                      }
                      data-support-ticket-final-timeline-inline-receipt-attachment-coverage-result-status={
                        finalTimelineAttachmentCoverageResult.appliedStatus ??
                        "unknown"
                      }
                    >
                      <strong>
                        {t("support.ticketFinalTimelineCoverageResult")}:{" "}
                        {finalTimelineAttachmentCoverageResult.appliedStatus ??
                          "unknown"}
                      </strong>
                      <p>
                        {t("support.ticketFinalTimelineCoverageDurableEntries")}
                        :{" "}
                        {
                          finalTimelineAttachmentCoverageResult.durableEntryIds
                            .length
                        }
                      </p>
                      <p>
                        {t("support.ticketFinalTimelineCoverageMissing")}:{" "}
                        {
                          finalTimelineAttachmentCoverageResult
                            .missingAttachmentHrefs.length
                        }
                      </p>
                      {finalTimelineAttachmentCoverageResult.durableEntryHrefs.map(
                        (href) => (
                          <a
                            data-support-ticket-final-timeline-inline-receipt-attachment-coverage-result-href={
                              drilldown.finalHandoffReceiptId
                            }
                            href={href}
                            key={href}
                          >
                            {href}
                          </a>
                        ),
                      )}
                      {finalTimelineAttachmentCoverageResult.blockedReasons
                        .length > 0 ? (
                        <p>
                          {finalTimelineAttachmentCoverageResult.blockedReasons.join(
                            " | ",
                          )}
                        </p>
                      ) : null}
                    </div>
                  ) : null}
                </span>
              ),
            )}
          </div>
        ) : null}
        <dl
          className="support-closeout-batch-history-summary"
          data-support-ticket-final-timeline-inline-summary="true"
          data-support-ticket-final-timeline-inline-view={
            displayedFinalTimeline.loadedView
          }
        >
          <div>
            <dt>{t("support.ticketFinalTimelineLoadedView")}</dt>
            <dd>{displayedFinalTimeline.loadedView}</dd>
          </div>
          <div>
            <dt>{t("support.ticketFinalTimelineTotalEvents")}</dt>
            <dd>{displayedFinalTimeline.summary.totalEvents}</dd>
          </div>
          <div>
            <dt>{t("support.ticketFinalTimelineCloseEvents")}</dt>
            <dd>{displayedFinalTimeline.summary.closeTicketEvents}</dd>
          </div>
          <div>
            <dt>{t("support.ticketFinalTimelineHoldEvents")}</dt>
            <dd>{displayedFinalTimeline.summary.heldOpenEvents}</dd>
          </div>
          <div>
            <dt>{t("support.ticketFinalTimelineBlockedEvents")}</dt>
            <dd>{displayedFinalTimeline.summary.blockedEvents}</dd>
          </div>
        </dl>
        <div
          className="support-closeout-batch-history-status"
          data-support-ticket-final-timeline-inline-filters="true"
        >
          <span>
            applied_status={displayedFinalTimeline.filters.appliedStatus}
          </span>
          <span>
            final_ticket_state={displayedFinalTimeline.filters.finalTicketState}
          </span>
          <span>
            final_ticket_decision=
            {displayedFinalTimeline.filters.finalTicketDecision}
          </span>
          <span>
            final_handoff_receipt_id=
            {displayedFinalTimeline.filters.finalHandoffReceiptId}
          </span>
        </div>
        <div
          className="support-closeout-batch-history-grid"
          data-support-ticket-final-timeline-inline-events="true"
        >
          {displayedFinalTimelineEvents.map((event) => (
            <article
              data-support-ticket-final-timeline-inline-event={
                event.finalTicketState ?? event.phase ?? "empty"
              }
              key={`${displayedFinalTimeline.loadedView}:${event.id}`}
            >
              <span>{event.phase ?? displayedFinalTimeline.loadedView}</span>
              <strong>{event.finalTicketState ?? "n/a"}</strong>
              <p>
                {event.operatorNote ?? t("support.ticketFinalTimelineNoNote")}
              </p>
              <dl>
                <div>
                  <dt>{t("support.ticketFinalTimelineDecision")}</dt>
                  <dd>{event.finalTicketDecision ?? "n/a"}</dd>
                </div>
                <div>
                  <dt>{t("support.ticketFinalTimelineAppliedStatus")}</dt>
                  <dd>{event.appliedStatus ?? "n/a"}</dd>
                </div>
                <div>
                  <dt>{t("support.ticketFinalTimelineReceipt")}</dt>
                  <dd>{event.finalHandoffReceiptId ?? "n/a"}</dd>
                </div>
                <div>
                  <dt>{t("support.ticketFinalTimelineCreatedAt")}</dt>
                  <dd>{event.createdAt ?? "n/a"}</dd>
                </div>
              </dl>
              <div className="support-closeout-audit-links">
                {event.closeoutReceiptHref ? (
                  <a
                    data-support-ticket-final-timeline-inline-receipt={
                      event.finalHandoffReceiptId ?? event.id
                    }
                    href={event.closeoutReceiptHref}
                  >
                    {t("support.ticketFinalTimelineReceiptHref")}
                  </a>
                ) : null}
                {event.evidenceHrefs.slice(0, 3).map((href) => (
                  <a href={href} key={href}>
                    {t("support.ticketReplayReceiptEvidence")}
                  </a>
                ))}
              </div>
            </article>
          ))}
        </div>
        {finalTimelineError ? (
          <p className="support-closeout-batch-history-error" role="alert">
            {finalTimelineError}
          </p>
        ) : null}
        {!finalTimeline ? (
          <div
            className="support-closeout-batch-history-empty"
            data-support-ticket-final-timeline-inline-empty="true"
          >
            <strong>{t("support.ticketFinalTimelineEmptyTitle")}</strong>
            <p>{t("support.ticketFinalTimelineEmptyBody")}</p>
          </div>
        ) : null}
      </div>
      <div
        className="support-closeout-batch-history-action-pack"
        data-contract-marker="support-ticket-attachment-coverage-repair-console"
      >
        <div>
          <h4>{t("support.ticketCoverageRepairTitle")}</h4>
          <p>{t("support.ticketCoverageRepairBody")}</p>
        </div>
        <div
          className="support-closeout-batch-history-controls"
          data-support-ticket-attachment-coverage-repair-controls="true"
        >
          <button
            className="button-link secondary"
            data-support-ticket-attachment-coverage-repair-load="blocked"
            disabled={
              isCoverageRepairLoading || managementKey.trim().length === 0
            }
            onClick={loadSupportTicketAttachmentCoverageRepairs}
            type="button"
          >
            {isCoverageRepairLoading
              ? t("support.ticketCoverageRepairLoading")
              : t("support.ticketCoverageRepairLoad")}
          </button>
          <code
            data-support-ticket-attachment-coverage-repair-href={
              coverageRepairHref
            }
          >
            {coverageRepairHref}
          </code>
        </div>
        <div className="support-closeout-audit-links">
          <a
            data-support-ticket-attachment-coverage-repair-export="json"
            href={coverageRepairHref}
          >
            {t("support.ticketCoverageRepairJson")}
          </a>
          <a
            data-support-ticket-attachment-coverage-repair-export="markdown"
            href={coverageRepairMarkdownHref}
          >
            {t("support.ticketCoverageRepairMarkdown")}
          </a>
          <a
            data-support-ticket-attachment-coverage-repair-export="csv"
            href={coverageRepairCsvHref}
          >
            {t("support.ticketCoverageRepairCsv")}
          </a>
        </div>
        <div
          className="support-closeout-batch-history-grid"
          data-support-ticket-attachment-coverage-repair-items="true"
        >
          {displayedCoverageRepairRows.map((row) => {
            const isSubmittingRepair =
              submittingCoverageRepairEntryId === row.id;
            const canSubmitRepair =
              managementKey.trim().length > 0 &&
              row.repairRequest?.allowed === true &&
              Boolean(row.repairRequest.body) &&
              submittingCoverageRepairEntryId === null;

            return (
              <article
                data-support-ticket-attachment-coverage-repair-row={row.id}
                key={row.id}
              >
                <span>{row.finalHandoffReceiptId ?? "n/a"}</span>
                <strong>
                  {row.repairRequest?.allowed
                    ? t("support.ticketCoverageRepairSubmit")
                    : t("support.ticketCoverageRepairMissingRequest")}
                </strong>
                <p>
                  {row.repairRequest?.nextOperatorStep ??
                    row.blockedReasons.join(" | ") ??
                    "n/a"}
                </p>
                <dl>
                  <div>
                    <dt>{t("support.ticketCoverageRepairMissing")}</dt>
                    <dd>
                      {row.repairRequest?.missingAttachmentHrefs.length ?? 0}
                    </dd>
                  </div>
                  <div>
                    <dt>{t("support.ticketCoverageRepairRequired")}</dt>
                    <dd>
                      {row.repairRequest?.requiredAttachmentHrefs.length ?? 0}
                    </dd>
                  </div>
                  <div>
                    <dt>{t("support.ticketCoverageRepairVerified")}</dt>
                    <dd>
                      {row.repairRequest?.verifiedAttachmentHrefs.length ?? 0}
                    </dd>
                  </div>
                </dl>
                {row.closeoutReceiptHref ? (
                  <a
                    data-support-ticket-attachment-coverage-repair-receipt={
                      row.id
                    }
                    href={row.closeoutReceiptHref}
                  >
                    {row.closeoutReceiptHref}
                  </a>
                ) : null}
                <textarea
                  data-support-ticket-attachment-coverage-repair-request={
                    row.id
                  }
                  readOnly
                  rows={8}
                  value={JSON.stringify(row.repairRequest?.body ?? {}, null, 2)}
                />
                <div
                  className="support-closeout-batch-history-actions"
                  data-support-ticket-attachment-coverage-repair-execute-controls={
                    row.id
                  }
                >
                  <button
                    className="button-link secondary"
                    data-support-ticket-attachment-coverage-repair-submit={
                      row.id
                    }
                    disabled={!canSubmitRepair}
                    onClick={() =>
                      submitSupportTicketAttachmentCoverageRepair(row)
                    }
                    type="button"
                  >
                    {isSubmittingRepair
                      ? t("support.ticketCoverageRepairSubmitting")
                      : t("support.ticketCoverageRepairSubmit")}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
        {coverageRepairResult ? (
          <div
            className="support-closeout-batch-history-result"
            data-support-ticket-attachment-coverage-repair-result={
              coverageRepairResult.receiptId ?? "latest"
            }
            data-support-ticket-attachment-coverage-repair-result-status={
              coverageRepairResult.appliedStatus ?? "unknown"
            }
          >
            <strong>
              {t("support.ticketCoverageRepairResult")}:{" "}
              {coverageRepairResult.appliedStatus ?? "unknown"}
            </strong>
            <p>
              {t("support.ticketFinalTimelineCoverageDurableEntries")}:{" "}
              {coverageRepairResult.durableEntryIds.length}
            </p>
            <p>
              {t("support.ticketCoverageRepairMissing")}:{" "}
              {coverageRepairResult.missingAttachmentHrefs.length}
            </p>
            {coverageRepairResult.durableEntryHrefs.map((href) => (
              <a
                data-support-ticket-attachment-coverage-repair-result-href={
                  coverageRepairResult.receiptId ?? "latest"
                }
                href={href}
                key={href}
              >
                {href}
              </a>
            ))}
            {coverageRepairResult.blockedReasons.length > 0 ? (
              <p>{coverageRepairResult.blockedReasons.join(" | ")}</p>
            ) : null}
          </div>
        ) : null}
        {coverageRepairError ? (
          <p className="support-closeout-batch-history-error" role="alert">
            {coverageRepairError}
          </p>
        ) : null}
        {coverageRepairRows.length === 0 ? (
          <div
            className="support-closeout-batch-history-empty"
            data-support-ticket-attachment-coverage-repair-empty="true"
          >
            <strong>{t("support.ticketCoverageRepairEmptyTitle")}</strong>
            <p>{t("support.ticketCoverageRepairEmptyBody")}</p>
          </div>
        ) : null}
      </div>
      <dl
        className="support-closeout-batch-history-summary"
        data-support-ticket-replay-receipt-summary="true"
      >
        <div>
          <dt>{t("support.ticketReplayReceiptCloseCount")}</dt>
          <dd>{displayedEvidencePackage.closeTicketReceiptCount}</dd>
        </div>
        <div>
          <dt>{t("support.ticketReplayReceiptHoldCount")}</dt>
          <dd>{displayedEvidencePackage.holdTicketReceiptCount}</dd>
        </div>
        <div>
          <dt>{t("support.ticketReplayReceiptSourceBatches")}</dt>
          <dd>{displayedEvidencePackage.sourceBatchIds.length}</dd>
        </div>
        <div>
          <dt>{t("support.ticketReplayReceiptChildReceipts")}</dt>
          <dd>{displayedEvidencePackage.sourceChildReceiptIds.length}</dd>
        </div>
      </dl>
      <div
        className="support-closeout-batch-history-grid"
        data-support-ticket-replay-receipt-sections="true"
      >
        {[
          {
            decision: "close_ticket",
            section: displayedEvidencePackage.closeTicketReceipts,
          },
          {
            decision: "hold_ticket",
            section: displayedEvidencePackage.holdTicketReceipts,
          },
        ].map(({ decision, section }) => {
          return (
            <article
              data-support-ticket-replay-receipt-section={decision}
              key={decision}
            >
              <span>{decision}</span>
              <strong>{section.receiptCount}</strong>
              <p>
                {section.nextOperatorStep ??
                  t("support.closeoutBatchHistoryNoStep")}
              </p>
              <dl>
                <div>
                  <dt>{t("support.ticketReplayReceiptRecommendedAction")}</dt>
                  <dd>{section.recommendedTicketAction ?? "n/a"}</dd>
                </div>
                <div>
                  <dt>{t("support.ticketReplayReceiptSourceBatches")}</dt>
                  <dd>{section.sourceBatchIds.length}</dd>
                </div>
                <div>
                  <dt>{t("support.ticketReplayReceiptChildReceipts")}</dt>
                  <dd>{section.sourceChildReceiptIds.length}</dd>
                </div>
              </dl>
              <div className="support-closeout-audit-links">
                {section.evidenceHrefs.map((href) => (
                  <a href={href} key={href}>
                    {t("support.ticketReplayReceiptEvidence")}
                  </a>
                ))}
              </div>
            </article>
          );
        })}
      </div>
      {loadError ? (
        <p className="support-closeout-batch-history-error" role="alert">
          {loadError}
        </p>
      ) : null}
      {!evidencePackage ? (
        <div
          className="support-closeout-batch-history-empty"
          data-support-ticket-replay-receipt-empty="true"
        >
          <strong>{t("support.ticketReplayReceiptEmptyTitle")}</strong>
          <p>{t("support.ticketReplayReceiptEmptyBody")}</p>
        </div>
      ) : null}
    </section>
  );
}

function SupportCloseoutBatchHistoryBoard({
  t,
}: {
  t: (key: string) => string;
}) {
  const [appliedStatus, setAppliedStatus] = useState("all");
  const [closeoutStatus, setCloseoutStatus] = useState("all");
  const [replayAuditStatus, setReplayAuditStatus] = useState("all");
  const [managementKey, setManagementKey] = useState("");
  const [rows, setRows] = useState<Array<SupportCloseoutBatchHistoryRow>>([]);
  const [summary, setSummary] = useState<Record<string, unknown> | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [replayResult, setReplayResult] =
    useState<SupportCloseoutBatchHistoryReplayResult | null>(null);
  const [replayHandoffResult, setReplayHandoffResult] =
    useState<SupportCloseoutReplayHandoffResult | null>(null);
  const [replayingBatchId, setReplayingBatchId] = useState<string | null>(null);
  const [submittingReplayHandoffBatchId, setSubmittingReplayHandoffBatchId] =
    useState<string | null>(null);

  const jsonHref = buildSupportCloseoutBatchHistoryHref({
    appliedStatus,
    closeoutStatus,
    format: "support-closeout-batch-history",
    replayAuditStatus,
  });
  const markdownHref = buildSupportCloseoutBatchHistoryHref({
    appliedStatus,
    closeoutStatus,
    format: "support-closeout-batch-history-markdown",
    replayAuditStatus,
  });
  const csvHref = buildSupportCloseoutBatchHistoryHref({
    appliedStatus,
    closeoutStatus,
    format: "support-closeout-batch-history-csv",
    replayAuditStatus,
  });
  const replayedRecordedHref = buildSupportCloseoutBatchHistoryHref({
    appliedStatus: "all",
    closeoutStatus: "all",
    format: "support-closeout-batch-history",
    replayAuditStatus: "replayed_recorded",
  });
  const unresolvedBlockedHref = buildSupportCloseoutBatchHistoryHref({
    appliedStatus: "all",
    closeoutStatus: "all",
    format: "support-closeout-batch-history",
    replayAuditStatus: "unresolved_blocked",
  });
  const mixedReplayHref = buildSupportCloseoutBatchHistoryHref({
    appliedStatus: "all",
    closeoutStatus: "all",
    format: "support-closeout-batch-history",
    replayAuditStatus: "mixed_replay",
  });
  const closeoutReplayHandoff = buildSupportCloseoutBatchHistoryOperatorHandoff(
    {
      batchHistoryCsvHref: csvHref,
      batchHistoryHref: jsonHref,
      batchHistoryMarkdownHref: markdownHref,
      mixedReplayHref,
      replayedRecordedHref,
      unresolvedBlockedHref,
    },
  );

  async function loadBatchHistory() {
    if (managementKey.trim().length === 0) {
      setLoadError(t("support.closeoutBatchHistoryMissingKey"));
      return;
    }

    setIsLoading(true);
    setLoadError(null);

    try {
      const response = await fetch(jsonHref, {
        headers: {
          Authorization: `Bearer ${managementKey.trim()}`,
        },
      });
      const payload = await response.json().catch(() => null);

      if (!response.ok) {
        throw new Error(readApiMessage(payload) ?? response.statusText);
      }

      const nextRows = readSupportCloseoutBatchHistoryRows(payload);
      setRows(nextRows);
      setSummary(readSupportCloseoutBatchHistorySummary(payload));

      if (nextRows.length === 0) {
        setLoadError(t("support.closeoutBatchHistoryEmpty"));
      }
    } catch (caught) {
      setRows([]);
      setSummary(null);
      setLoadError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setIsLoading(false);
    }
  }

  async function replayBatchHistoryRow(row: SupportCloseoutBatchHistoryRow) {
    const request = buildSupportCloseoutBatchHistoryReplayRequest(
      row,
      jsonHref,
    );

    if (!request) {
      setReplayResult({
        actionLogId: "",
        appliedStatus: null,
        blockedReasons: [
          t("support.closeoutBatchHistoryReplayMissingActionLog"),
        ],
        closeoutAction: "attach_evidence",
        closeoutReceiptHref: null,
        closeoutReceiptId: null,
        closeoutStatus: "missing_required_evidence",
        evidenceHrefs: [],
        status: "error",
      });
      return;
    }

    if (managementKey.trim().length === 0) {
      setLoadError(t("support.closeoutBatchHistoryMissingKey"));
      return;
    }

    setReplayingBatchId(row.batchId);
    setLoadError(null);

    try {
      const response = await fetch("/api/billing/support-tickets", {
        body: JSON.stringify(request.body),
        headers: {
          Authorization: `Bearer ${managementKey.trim()}`,
          "content-type": "application/json",
        },
        method: "POST",
      });
      const payload = await response.json().catch(() => null);
      const record = isRecord(payload) ? payload : {};
      const status = response.ok
        ? "recorded"
        : response.status === 409
          ? "blocked"
          : "error";

      setReplayResult({
        actionLogId: request.actionLogId,
        appliedStatus:
          typeof record.applied_status === "string"
            ? record.applied_status
            : status,
        blockedReasons: readStringArray(record.blocked_reasons),
        closeoutAction: request.closeoutAction,
        closeoutReceiptHref:
          typeof record.closeout_receipt_href === "string"
            ? record.closeout_receipt_href
            : typeof record.id === "string"
              ? `${jsonHref.replace("support-closeout-batch-history", "support-closeout-log")}#${record.id}`
              : null,
        closeoutReceiptId: typeof record.id === "string" ? record.id : null,
        closeoutStatus: request.closeoutStatus,
        evidenceHrefs: request.evidenceHrefs,
        status,
      });

      await loadBatchHistory();
    } catch (caught) {
      setReplayResult({
        actionLogId: request.actionLogId,
        appliedStatus: null,
        blockedReasons: [
          caught instanceof Error ? caught.message : String(caught),
        ],
        closeoutAction: request.closeoutAction,
        closeoutReceiptHref: null,
        closeoutReceiptId: null,
        closeoutStatus: request.closeoutStatus,
        evidenceHrefs: request.evidenceHrefs,
        status: "error",
      });
    } finally {
      setReplayingBatchId(null);
    }
  }

  async function submitReplayHandoff(row: SupportCloseoutBatchHistoryRow) {
    if (managementKey.trim().length === 0) {
      setLoadError(t("support.closeoutBatchHistoryMissingKey"));
      return;
    }

    setSubmittingReplayHandoffBatchId(row.batchId);
    setLoadError(null);
    setReplayHandoffResult(null);

    try {
      const expectedDecision =
        row.replayAuditStatus === "replayed_recorded"
          ? "close_ticket"
          : "hold_ticket";
      const evidenceHrefs = uniqueStringValues([
        ...row.evidenceHrefs,
        ...row.childReceiptHrefs,
        jsonHref,
      ]);
      const response = await fetch("/api/billing/support-tickets", {
        body: JSON.stringify({
          action: "apply_closeout_replay_handoff",
          evidence_hrefs: evidenceHrefs,
          expected_decision: expectedDecision,
          operator_note: `Support batch history replay handoff for ${row.batchId}.`,
          replay_audit_status: row.replayAuditStatus,
          source_batch_id: row.batchId,
          source_child_receipt_ids: row.childReceiptIds,
          support_action: "review_budget",
        }),
        headers: {
          Authorization: `Bearer ${managementKey.trim()}`,
          "content-type": "application/json",
        },
        method: "POST",
      });
      const payload = await response.json().catch(() => null);
      const record = isRecord(payload) ? payload : {};
      const durableEntries = Array.isArray(record.durable_closeout_log_entries)
        ? record.durable_closeout_log_entries.filter(isRecord)
        : [];
      const status = response.ok
        ? "recorded"
        : response.status === 409
          ? "blocked"
          : "error";

      setReplayHandoffResult({
        appliedStatus:
          typeof record.applied_status === "string"
            ? record.applied_status
            : status,
        blockedReasons: readStringArray(record.blocked_reasons),
        closeoutDecision:
          typeof record.closeout_decision === "string"
            ? record.closeout_decision
            : expectedDecision,
        durableEntryHrefs: durableEntries.flatMap((entry) =>
          typeof entry.href === "string" ? [entry.href] : [],
        ),
        durableEntryIds: durableEntries.flatMap((entry) =>
          typeof entry.id === "string" ? [entry.id] : [],
        ),
        receiptId: typeof record.id === "string" ? record.id : null,
        replayAuditStatus:
          typeof record.replay_audit_status === "string"
            ? record.replay_audit_status
            : row.replayAuditStatus,
        sourceBatchId: row.batchId,
        status,
      });

      await loadBatchHistory();
    } catch (caught) {
      setReplayHandoffResult({
        appliedStatus: null,
        blockedReasons: [
          caught instanceof Error ? caught.message : String(caught),
        ],
        closeoutDecision: null,
        durableEntryHrefs: [],
        durableEntryIds: [],
        receiptId: null,
        replayAuditStatus: row.replayAuditStatus,
        sourceBatchId: row.batchId,
        status: "error",
      });
    } finally {
      setSubmittingReplayHandoffBatchId(null);
    }
  }

  return (
    <section
      className="support-closeout-batch-history-board"
      data-contract-marker="support-closeout-batch-history-board"
    >
      <div>
        <h3>{t("support.closeoutBatchHistoryTitle")}</h3>
        <p>{t("support.closeoutBatchHistoryBody")}</p>
      </div>
      <div
        className="support-closeout-batch-history-controls"
        data-closeout-batch-history-controls="true"
      >
        <label>
          <span>{t("support.closeoutAuditAppliedStatus")}</span>
          <select
            aria-label={t("support.closeoutAuditAppliedStatus")}
            data-closeout-batch-history-filter="applied_status"
            onChange={(event) => setAppliedStatus(event.target.value)}
            value={appliedStatus}
          >
            <option value="all">{t("support.closeoutAuditFilterAll")}</option>
            <option value="recorded">
              {t("support.closeoutAuditFilterRecorded")}
            </option>
            <option value="blocked">
              {t("support.closeoutAuditFilterBlocked")}
            </option>
          </select>
        </label>
        <label>
          <span>{t("support.closeoutBatchHistoryReplayAuditFilter")}</span>
          <select
            aria-label={t("support.closeoutBatchHistoryReplayAuditFilter")}
            data-closeout-batch-history-filter="replay_audit_status"
            onChange={(event) => setReplayAuditStatus(event.target.value)}
            value={replayAuditStatus}
          >
            <option value="all">
              {t("support.closeoutBatchHistoryReplayAuditAll")}
            </option>
            <option value="replayed_recorded">
              {t("support.closeoutBatchHistoryReplayAuditRecorded")}
            </option>
            <option value="unresolved_blocked">
              {t("support.closeoutBatchHistoryReplayAuditUnresolved")}
            </option>
            <option value="mixed_replay">
              {t("support.closeoutBatchHistoryReplayAuditMixed")}
            </option>
            <option value="no_replay_needed">
              {t("support.closeoutBatchHistoryReplayAuditNone")}
            </option>
          </select>
        </label>
        <label>
          <span>{t("support.closeoutAuditCloseoutStatus")}</span>
          <select
            aria-label={t("support.closeoutAuditCloseoutStatus")}
            data-closeout-batch-history-filter="closeout_status"
            onChange={(event) => setCloseoutStatus(event.target.value)}
            value={closeoutStatus}
          >
            <option value="all">{t("support.closeoutAuditFilterAll")}</option>
            <option value="ready_to_close">
              {t("support.closeoutAuditFilterReady")}
            </option>
            <option value="missing_required_evidence">
              {t("support.closeoutAuditFilterEvidence")}
            </option>
            <option value="missing_audit_verification">
              {t("support.closeoutAuditFilterAudit")}
            </option>
            <option value="dry_run_only">
              {t("support.closeoutAuditFilterDryRun")}
            </option>
          </select>
        </label>
        <label>
          <span>{t("support.closeoutBatchManagementKey")}</span>
          <input
            autoComplete="off"
            data-closeout-batch-history-management-key="true"
            onChange={(event) => setManagementKey(event.target.value)}
            placeholder="sk-agw_..."
            type="password"
            value={managementKey}
          />
        </label>
        <button
          className="button-link secondary"
          data-closeout-batch-history-load="support-closeout-batch-history"
          disabled={isLoading || managementKey.trim().length === 0}
          onClick={loadBatchHistory}
          type="button"
        >
          {isLoading
            ? t("support.closeoutBatchHistoryLoading")
            : t("support.closeoutBatchHistoryLoad")}
        </button>
      </div>
      <div
        className="support-closeout-batch-history-export-row"
        data-closeout-batch-history-export-row="true"
      >
        <code data-closeout-batch-history-filtered-href={jsonHref}>
          {jsonHref}
        </code>
        <div className="support-closeout-audit-links">
          <a data-closeout-batch-history-export="json" href={jsonHref}>
            {t("support.closeoutAuditJson")}
          </a>
          <a data-closeout-batch-history-export="markdown" href={markdownHref}>
            {t("support.closeoutAuditMarkdown")}
          </a>
          <a data-closeout-batch-history-export="csv" href={csvHref}>
            {t("support.closeoutAuditCsv")}
          </a>
          <button
            className="button-link secondary"
            data-closeout-batch-history-replay-submit="apply_closeout_action"
            disabled
            type="button"
          >
            {t("support.closeoutBatchHistoryReplay")}
          </button>
          <button
            className="button-link secondary"
            data-closeout-batch-history-replay-handoff-submit="apply_closeout_replay_handoff"
            disabled
            type="button"
          >
            {t("support.closeoutBatchHistoryReplayHandoffSubmit")}
          </button>
          <span
            aria-hidden="true"
            data-closeout-batch-history-replay-handoff-receipt-id=""
            data-closeout-batch-history-replay-handoff-result="idle"
          />
        </div>
      </div>
      <div
        className="support-closeout-batch-history-copy"
        data-closeout-batch-history-copy="ticket-evidence"
        data-closeout-batch-history-copy-handoff="closeout-replay"
      >
        <span>{t("support.closeoutBatchHistoryReplayHandoff")}</span>
        <textarea readOnly rows={8} value={closeoutReplayHandoff} />
        <div className="support-closeout-audit-links">
          <a
            data-closeout-batch-history-handoff-link="replayed_recorded"
            href={replayedRecordedHref}
          >
            {t("support.closeoutBatchHistoryReplayAuditRecorded")}
          </a>
          <a
            data-closeout-batch-history-handoff-link="unresolved_blocked"
            href={unresolvedBlockedHref}
          >
            {t("support.closeoutBatchHistoryReplayAuditUnresolved")}
          </a>
          <a
            data-closeout-batch-history-handoff-link="mixed_replay"
            href={mixedReplayHref}
          >
            {t("support.closeoutBatchHistoryReplayAuditMixed")}
          </a>
        </div>
      </div>
      {summary ? (
        <dl
          className="support-closeout-batch-history-summary"
          data-closeout-batch-history-summary="true"
        >
          <div>
            <dt>{t("support.closeoutBatchHistoryTotalBatches")}</dt>
            <dd>{String(summary.total_batches ?? 0)}</dd>
          </div>
          <div>
            <dt>{t("support.closeoutBatchHistoryChildReceipts")}</dt>
            <dd>{String(summary.total_child_receipts ?? 0)}</dd>
          </div>
          <div>
            <dt>{t("support.closeoutBatchHistoryBlocked")}</dt>
            <dd>{String(summary.blocked_child_receipts ?? 0)}</dd>
          </div>
          <div>
            <dt>{t("support.closeoutBatchHistoryReplayStatus")}</dt>
            <dd>{replayResult?.status ?? "n/a"}</dd>
          </div>
          <div>
            <dt>{t("support.closeoutBatchHistoryReplayAuditRecorded")}</dt>
            <dd>{String(summary.replayed_recorded_batches ?? 0)}</dd>
          </div>
          <div>
            <dt>{t("support.closeoutBatchHistoryReplayAuditUnresolved")}</dt>
            <dd>{String(summary.unresolved_blocked_batches ?? 0)}</dd>
          </div>
        </dl>
      ) : null}
      {loadError ? (
        <p className="support-closeout-batch-history-error" role="alert">
          {loadError}
        </p>
      ) : null}
      {rows.length > 0 ? (
        <div
          className="support-closeout-batch-history-grid"
          data-closeout-batch-history-rows="true"
        >
          {rows.map((row) => (
            <article
              data-closeout-batch-history-row={row.batchId}
              data-closeout-batch-history-replay={
                row.blockedCount > 0 ? "blocked-row-replay" : "close-ready"
              }
              data-closeout-batch-history-replay-audit={
                row.replayAuditStatus ?? "unknown"
              }
              key={row.batchId}
            >
              <span>
                {row.leadDecision ?? "n/a"} / {row.replayAuditStatus ?? "n/a"}
              </span>
              <strong>{row.batchId}</strong>
              <p>
                {row.nextOperatorStep ??
                  t("support.closeoutBatchHistoryNoStep")}
              </p>
              <dl>
                <div>
                  <dt>{t("support.closeoutBatchRequested")}</dt>
                  <dd>{row.requestedCount}</dd>
                </div>
                <div>
                  <dt>{t("support.closeoutBatchRecordedCount")}</dt>
                  <dd>{row.recordedCount}</dd>
                </div>
                <div>
                  <dt>{t("support.closeoutBatchBlockedCount")}</dt>
                  <dd>{row.blockedCount}</dd>
                </div>
                <div>
                  <dt>{t("support.closeoutBatchHistoryCloseAllowed")}</dt>
                  <dd>{row.closeTicketAllowedCount}</dd>
                </div>
                <div>
                  <dt>{t("support.closeoutBatchHistoryChildStatuses")}</dt>
                  <dd>{row.childCloseoutStatuses.join(", ") || "n/a"}</dd>
                </div>
                <div>
                  <dt>{t("support.closeoutBatchHistoryReplayAuditStatus")}</dt>
                  <dd>{row.replayAuditStatus ?? "n/a"}</dd>
                </div>
                <div>
                  <dt>{t("support.closeoutBatchHistoryReplayRecorded")}</dt>
                  <dd>{row.replayRecordedCount}</dd>
                </div>
                <div>
                  <dt>{t("support.closeoutBatchHistoryReplayBlocked")}</dt>
                  <dd>{row.replayBlockedCount}</dd>
                </div>
                <div>
                  <dt>{t("support.closeoutBatchHistoryUnresolvedBlocked")}</dt>
                  <dd>{row.unresolvedBlockedReceiptIds.length}</dd>
                </div>
              </dl>
              <div
                className="support-closeout-batch-history-copy"
                data-closeout-batch-history-copy="ticket-evidence"
              >
                <span>{t("support.closeoutBatchHistoryEvidence")}</span>
                <textarea
                  readOnly
                  rows={5}
                  value={buildSupportCloseoutBatchHistoryHandoff(row)}
                />
              </div>
              <div className="support-closeout-audit-links">
                {row.childReceiptHrefs.slice(0, 3).map((href) => (
                  <a href={href} key={href}>
                    {t("support.closeoutBatchHistoryChildReceipt")}
                  </a>
                ))}
                {row.blockedCount > 0 ? (
                  <button
                    className="button-link secondary"
                    data-closeout-batch-history-replay-submit="apply_closeout_action"
                    disabled={
                      replayingBatchId !== null ||
                      managementKey.trim().length === 0
                    }
                    onClick={() => replayBatchHistoryRow(row)}
                    type="button"
                  >
                    {replayingBatchId === row.batchId
                      ? t("support.closeoutBatchHistoryReplaying")
                      : t("support.closeoutBatchHistoryReplay")}
                  </button>
                ) : (
                  <a href={jsonHref}>
                    {t("support.closeoutBatchHistoryRefresh")}
                  </a>
                )}
                <button
                  className="button-link secondary"
                  data-closeout-batch-history-replay-handoff-submit="apply_closeout_replay_handoff"
                  data-closeout-batch-history-replay-handoff-decision={
                    row.replayAuditStatus === "replayed_recorded"
                      ? "close_ticket"
                      : "hold_ticket"
                  }
                  disabled={
                    submittingReplayHandoffBatchId !== null ||
                    managementKey.trim().length === 0 ||
                    !row.replayAuditStatus ||
                    row.replayAuditStatus === "no_replay_needed"
                  }
                  onClick={() => submitReplayHandoff(row)}
                  type="button"
                >
                  {submittingReplayHandoffBatchId === row.batchId
                    ? t("support.closeoutBatchHistoryReplayHandoffSubmitting")
                    : t("support.closeoutBatchHistoryReplayHandoffSubmit")}
                </button>
              </div>
              {replayResult?.actionLogId ? (
                <div
                  className="support-closeout-batch-history-replay-result"
                  data-closeout-batch-history-replay-result={
                    replayResult.status
                  }
                >
                  <span>{t("support.closeoutBatchHistoryReplayResult")}</span>
                  <textarea
                    readOnly
                    rows={6}
                    value={buildSupportCloseoutBatchHistoryReplayHandoff(
                      replayResult,
                    )}
                  />
                </div>
              ) : null}
              {replayHandoffResult?.sourceBatchId === row.batchId ? (
                <div
                  className="support-closeout-batch-history-replay-result"
                  data-closeout-batch-history-replay-handoff-result={
                    replayHandoffResult.status
                  }
                  data-closeout-batch-history-replay-handoff-receipt-id={
                    replayHandoffResult.receiptId ?? ""
                  }
                >
                  <span>
                    {t("support.closeoutBatchHistoryReplayHandoffResult")}
                  </span>
                  <textarea
                    readOnly
                    rows={7}
                    value={buildSupportCloseoutReplayHandoffResult(
                      replayHandoffResult,
                    )}
                  />
                </div>
              ) : null}
            </article>
          ))}
        </div>
      ) : (
        <div
          className="support-closeout-batch-history-empty"
          data-closeout-batch-history-empty="true"
        >
          <strong>{t("support.closeoutBatchHistoryEmptyTitle")}</strong>
          <p>{t("support.closeoutBatchHistoryEmptyBody")}</p>
        </div>
      )}
    </section>
  );
}

type SupportCloseoutPostResult = {
  actionLogHref: string | null;
  appliedStatus: string | null;
  blockedReasons: Array<string>;
  closeTicketHandoff: string;
  closeoutReceiptHref: string | null;
  closeoutReceiptId: string | null;
  closeTicketAllowed: boolean | null;
  reconciliationHref: string;
  reconciliationStatus: string | null;
  status: "blocked" | "error" | "recorded";
};

type SupportCloseoutReconciliationRow = {
  actionLogHref: string | null;
  actionLogId: string;
  closeoutAction: string;
  closeoutReceiptHref: string | null;
  closeoutReceiptId: string | null;
  closeoutStatus: string;
  closeTicketAllowed: boolean | null;
  evidenceHrefs: Array<string>;
  id: string;
  nextOperatorStep: string | null;
  operatorDecision: string;
  reconciliationStatus: string;
};

type SupportCloseoutReconciliationGateEvaluation = {
  failedConditions: Array<string>;
  failedStatus: string | null;
  nextOperatorStep: string | null;
  passCondition: string | null;
  passed: boolean | null;
  passedStatus: string | null;
  readyToVerify: boolean | null;
};

function SupportCloseoutPostConsole({
  controls,
  t,
}: {
  controls: ReadonlyArray<SupportCloseoutExecutionControl>;
  t: (key: string) => string;
}) {
  const executableControls = controls.filter(
    (control) => control.status !== "all_controls",
  );
  const [selectedStatus, setSelectedStatus] =
    useState<SupportCloseoutExecutionControl["status"]>("close_ready");
  const selectedControl =
    executableControls.find((control) => control.status === selectedStatus) ??
    executableControls[0];
  const [managementKey, setManagementKey] = useState("");
  const [actionLogId, setActionLogId] = useState("");
  const [evidenceHrefs, setEvidenceHrefs] = useState("");
  const [operatorNote, setOperatorNote] = useState("");
  const [reconciliationRows, setReconciliationRows] = useState<
    Array<SupportCloseoutReconciliationRow>
  >([]);
  const [selectedRowId, setSelectedRowId] = useState("");
  const [isLoadingRows, setIsLoadingRows] = useState(false);
  const [rowLoadError, setRowLoadError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [result, setResult] = useState<SupportCloseoutPostResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const canSubmit =
    managementKey.trim().length > 0 &&
    actionLogId.trim().length > 0 &&
    Boolean(selectedControl) &&
    !isSubmitting;
  const selectedRow =
    reconciliationRows.find((row) => row.id === selectedRowId) ?? null;
  const closeoutAction =
    selectedRow?.closeoutAction ??
    (selectedControl?.status === "blocked_needs_replay"
      ? "attach_evidence"
      : "close_ticket");
  const closeoutStatus =
    selectedRow?.closeoutStatus ??
    (selectedControl?.status === "blocked_needs_replay"
      ? "missing_required_evidence"
      : "ready_to_close");

  async function loadReconciliationRows() {
    if (managementKey.trim().length === 0) {
      setRowLoadError(t("support.closeoutPostRowsMissingKey"));
      return;
    }

    setIsLoadingRows(true);
    setRowLoadError(null);

    try {
      const response = await fetch(buildCloseoutPostRowsHref(), {
        headers: {
          Authorization: `Bearer ${managementKey.trim()}`,
        },
      });
      const payload = await response.json().catch(() => null);

      if (!response.ok) {
        throw new Error(readApiMessage(payload) ?? response.statusText);
      }

      const rows = readCloseoutReconciliationRows(payload);
      setReconciliationRows(rows);

      if (rows.length === 0) {
        setSelectedRowId("");
        setRowLoadError(t("support.closeoutPostRowsEmpty"));
        return;
      }

      applyCloseoutRow(rows[0]);
    } catch (caught) {
      setReconciliationRows([]);
      setSelectedRowId("");
      setRowLoadError(
        caught instanceof Error ? caught.message : String(caught),
      );
    } finally {
      setIsLoadingRows(false);
    }
  }

  function applyCloseoutRow(row: SupportCloseoutReconciliationRow) {
    setSelectedRowId(row.id);
    setActionLogId(row.actionLogId);
    setEvidenceHrefs(row.evidenceHrefs.join("\n"));
    setSelectedStatus(
      row.reconciliationStatus === "blocked_needs_replay"
        ? "blocked_needs_replay"
        : "close_ready",
    );
    setOperatorNote(
      `${t("support.closeoutPostPrefilledNote")} ${row.reconciliationStatus}`,
    );
    setError(null);
    setResult(null);
  }

  async function submitCloseoutAction() {
    if (!canSubmit || !selectedControl) {
      return;
    }

    setIsSubmitting(true);
    setError(null);
    setResult(null);

    try {
      const response = await fetch("/api/billing/support-tickets", {
        body: JSON.stringify({
          action: "apply_closeout_action",
          action_log_id: actionLogId.trim(),
          closeout_action: closeoutAction,
          closeout_status: closeoutStatus,
          evidence_hrefs: splitEvidenceHrefs(evidenceHrefs),
          operator_note: operatorNote.trim() || null,
        }),
        headers: {
          Authorization: `Bearer ${managementKey.trim()}`,
          "content-type": "application/json",
        },
        method: "POST",
      });
      const payload = await response.json().catch(() => null);

      if (!payload || typeof payload !== "object") {
        throw new Error(t("support.closeoutPostInvalidResponse"));
      }

      const receipt = payload as Record<string, unknown>;
      const reconciliationHref = buildCloseoutPostReconciliationHref({
        appliedStatus:
          typeof receipt.applied_status === "string"
            ? receipt.applied_status
            : response.ok
              ? "recorded"
              : "blocked",
        closeoutStatus,
      });
      let refreshedRows: Array<SupportCloseoutReconciliationRow> = [];
      let refreshedRow: SupportCloseoutReconciliationRow | null = null;
      let reconciliationStatus: string | null = null;

      if (response.ok || response.status === 409) {
        const reconciliationResponse = await fetch(reconciliationHref, {
          headers: {
            Authorization: `Bearer ${managementKey.trim()}`,
          },
        });
        const reconciliation = await reconciliationResponse
          .json()
          .catch(() => null);
        refreshedRows = readCloseoutReconciliationRows(reconciliation);
        refreshedRow = findRefreshedCloseoutRow({
          actionLogId: actionLogId.trim(),
          receiptId: typeof receipt.id === "string" ? receipt.id : null,
          rows: refreshedRows,
        });
        reconciliationStatus = readReconciliationStatus(
          reconciliation,
          typeof receipt.id === "string" ? receipt.id : null,
        );

        setReconciliationRows(refreshedRows);

        if (refreshedRow) {
          setSelectedRowId(refreshedRow.id);
        }
      }

      const nextResult: SupportCloseoutPostResult = {
        actionLogHref:
          typeof receipt.action_log_href === "string"
            ? receipt.action_log_href
            : (refreshedRow?.actionLogHref ?? null),
        appliedStatus:
          typeof receipt.applied_status === "string"
            ? receipt.applied_status
            : response.ok
              ? "recorded"
              : "blocked",
        blockedReasons: Array.isArray(receipt.blocked_reasons)
          ? receipt.blocked_reasons.filter(
              (reason): reason is string => typeof reason === "string",
            )
          : refreshedRow?.reconciliationStatus === "blocked_needs_replay"
            ? [refreshedRow.operatorDecision]
            : [],
        closeTicketHandoff: "",
        closeoutReceiptHref:
          refreshedRow?.closeoutReceiptHref ??
          (typeof receipt.id === "string"
            ? `${reconciliationHref.replace("support-closeout-reconciliation", "support-closeout-log")}#${receipt.id}`
            : null),
        closeoutReceiptId:
          typeof receipt.id === "string"
            ? receipt.id
            : (refreshedRow?.closeoutReceiptId ?? null),
        closeTicketAllowed:
          typeof receipt.close_ticket_allowed === "boolean"
            ? receipt.close_ticket_allowed
            : (refreshedRow?.closeTicketAllowed ?? null),
        reconciliationHref,
        reconciliationStatus:
          refreshedRow?.reconciliationStatus ?? reconciliationStatus,
        status: response.ok
          ? "recorded"
          : response.status === 409
            ? "blocked"
            : "error",
      };
      nextResult.closeTicketHandoff = buildCloseTicketHandoff({
        actionLogHref: nextResult.actionLogHref,
        actionLogId: actionLogId.trim(),
        blockedReasons: nextResult.blockedReasons,
        closeoutReceiptHref: nextResult.closeoutReceiptHref,
        closeoutReceiptId: nextResult.closeoutReceiptId,
        closeTicketAllowed: nextResult.closeTicketAllowed,
        evidenceHrefs:
          refreshedRow?.evidenceHrefs ?? splitEvidenceHrefs(evidenceHrefs),
        nextOperatorStep: refreshedRow?.nextOperatorStep ?? null,
        operatorDecision: refreshedRow?.operatorDecision ?? null,
        reconciliationHref,
        reconciliationStatus: nextResult.reconciliationStatus,
      });
      setResult(nextResult);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <section
      className="support-closeout-post-console"
      data-contract-marker="support-closeout-post-control"
      data-closeout-handoff="ticket-close"
    >
      <div>
        <h4>{t("support.closeoutPostTitle")}</h4>
        <p>{t("support.closeoutPostBody")}</p>
      </div>
      <div className="support-closeout-post-grid">
        <label>
          <span>{t("support.closeoutPostAction")}</span>
          <select
            onChange={(event) =>
              setSelectedStatus(
                event.target.value as SupportCloseoutExecutionControl["status"],
              )
            }
            value={selectedStatus}
          >
            {executableControls.map((control) => (
              <option key={control.status} value={control.status}>
                {control.title}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>{t("support.closeoutPostManagementKey")}</span>
          <input
            autoComplete="off"
            onChange={(event) => setManagementKey(event.target.value)}
            placeholder="sk-agw_..."
            type="password"
            value={managementKey}
          />
        </label>
        <div
          className="support-closeout-post-row-loader"
          data-closeout-row-prefill="support-closeout-reconciliation"
        >
          <span>{t("support.closeoutPostRowsTitle")}</span>
          <button
            className="button-link secondary"
            data-closeout-row-load="support-closeout-reconciliation"
            disabled={isLoadingRows || managementKey.trim().length === 0}
            onClick={loadReconciliationRows}
            type="button"
          >
            {isLoadingRows
              ? t("support.closeoutPostRowsLoading")
              : t("support.closeoutPostRowsLoad")}
          </button>
          <select
            aria-label={t("support.closeoutPostRowsSelect")}
            data-closeout-row-select="prefill-closeout-post"
            disabled={reconciliationRows.length === 0}
            onChange={(event) => {
              const nextRow = reconciliationRows.find(
                (row) => row.id === event.target.value,
              );

              if (nextRow) {
                applyCloseoutRow(nextRow);
              }
            }}
            value={selectedRowId}
          >
            {reconciliationRows.length > 0 ? (
              reconciliationRows.map((row) => (
                <option key={row.id} value={row.id}>
                  {row.reconciliationStatus} - {row.actionLogId}
                </option>
              ))
            ) : (
              <option value="">{t("support.closeoutPostRowsSelect")}</option>
            )}
          </select>
          {selectedRow ? (
            <code data-closeout-row-prefilled="true">
              {selectedRow.operatorDecision}; receipt=
              {selectedRow.closeoutReceiptId ?? "n/a"}
            </code>
          ) : null}
          {rowLoadError ? (
            <p className="support-closeout-post-error" role="alert">
              {rowLoadError}
            </p>
          ) : null}
        </div>
        <label>
          <span>{t("support.closeoutPostActionLogId")}</span>
          <input
            onChange={(event) => setActionLogId(event.target.value)}
            placeholder="support_action_log.id"
            value={actionLogId}
          />
        </label>
        <label>
          <span>{t("support.closeoutPostEvidenceHrefs")}</span>
          <textarea
            onChange={(event) => setEvidenceHrefs(event.target.value)}
            placeholder="/api/billing/support-tickets?format=operator-execution-receipt"
            rows={3}
            value={evidenceHrefs}
          />
        </label>
        <label>
          <span>{t("support.closeoutPostOperatorNote")}</span>
          <textarea
            onChange={(event) => setOperatorNote(event.target.value)}
            placeholder={t("support.closeoutPostOperatorNotePlaceholder")}
            rows={3}
            value={operatorNote}
          />
        </label>
        <div className="support-closeout-post-preview">
          <span>{t("support.closeoutPostRequest")}</span>
          <code>
            action=apply_closeout_action; closeout_action={closeoutAction};
            closeout_status={closeoutStatus}
          </code>
          <a href={selectedControl?.reconciliationHref}>
            {t("support.closeoutPostSourceQueue")}
          </a>
        </div>
      </div>
      <button
        className="button-link"
        data-closeout-post-submit="apply_closeout_action"
        disabled={!canSubmit}
        onClick={submitCloseoutAction}
        type="button"
      >
        {isSubmitting
          ? t("support.closeoutPostSubmitting")
          : t("support.closeoutPostSubmit")}
      </button>
      {error ? (
        <p className="support-closeout-post-error" role="alert">
          {error}
        </p>
      ) : null}
      {result ? (
        <div
          className="support-closeout-post-result"
          data-closeout-post-result={result.status}
          role="status"
        >
          <strong>
            {result.status === "recorded"
              ? t("support.closeoutPostRecorded")
              : result.status === "blocked"
                ? t("support.closeoutPostBlocked")
                : t("support.closeoutPostFailed")}
          </strong>
          <dl>
            <div>
              <dt>{t("support.closeoutPostReceipt")}</dt>
              <dd>{result.closeoutReceiptId ?? "n/a"}</dd>
            </div>
            <div>
              <dt>{t("support.closeoutPostAppliedStatus")}</dt>
              <dd>{result.appliedStatus ?? "n/a"}</dd>
            </div>
            <div>
              <dt>{t("support.closeoutPostReconciliationStatus")}</dt>
              <dd>{result.reconciliationStatus ?? "n/a"}</dd>
            </div>
            <div>
              <dt>{t("support.closeoutPostCloseAllowed")}</dt>
              <dd>{String(result.closeTicketAllowed)}</dd>
            </div>
          </dl>
          {result.blockedReasons.length > 0 ? (
            <ul>
              {result.blockedReasons.map((reason) => (
                <li key={reason}>{reason}</li>
              ))}
            </ul>
          ) : null}
          <div className="support-closeout-post-links">
            <a href={result.reconciliationHref}>
              {t("support.closeoutExecutionRefresh")}
            </a>
            {result.closeoutReceiptHref ? (
              <a href={result.closeoutReceiptHref}>
                {t("support.closeoutExecutionReceipt")}
              </a>
            ) : null}
            {result.actionLogHref ? (
              <a href={result.actionLogHref}>
                {t("support.closeoutExecutionActionLog")}
              </a>
            ) : null}
          </div>
          <div
            className="support-closeout-post-handoff"
            data-closeout-handoff="ticket-close"
          >
            <span>{t("support.closeoutPostHandoff")}</span>
            <textarea readOnly rows={7} value={result.closeTicketHandoff} />
          </div>
        </div>
      ) : null}
    </section>
  );
}

type OperatorExecutionReceiptItemStatus =
  | "all"
  | "blocked"
  | "completed"
  | "failed"
  | "pending";
type OperatorExecutionReceiptOverrideDraftStatus = Exclude<
  OperatorExecutionReceiptItemStatus,
  "all"
>;

type SupportOperatorExecutionReceiptRow = {
  dispatchId: string;
  effectiveEvidenceHref: string | null;
  expectedOutput: string | null;
  lane: string | null;
  operatorAction: string | null;
  overrideEvidenceHref: string | null;
  packRank: number;
  receiptStatus: string;
  sourceEvidenceHref: string | null;
  sourceItem: string | null;
  verificationCommand: string | null;
};

function SupportOperatorExecutionReceiptRowsBoard({
  t,
}: {
  t: (key: string) => string;
}) {
  const [managementKey, setManagementKey] = useState("");
  const [receiptStatus, setReceiptStatus] =
    useState<OperatorExecutionReceiptItemStatus>("all");
  const [rows, setRows] = useState<Array<SupportOperatorExecutionReceiptRow>>(
    [],
  );
  const [selectedDispatchId, setSelectedDispatchId] = useState("");
  const [overrideStatus, setOverrideStatus] =
    useState<OperatorExecutionReceiptOverrideDraftStatus>("completed");
  const [overrideEvidenceHref, setOverrideEvidenceHref] = useState("");
  const [overrideCompletionNote, setOverrideCompletionNote] = useState("");
  const [isLoadingRows, setIsLoadingRows] = useState(false);
  const [rowLoadError, setRowLoadError] = useState<string | null>(null);

  const selectedRow =
    rows.find((row) => row.dispatchId === selectedDispatchId) ?? null;
  const overrideDraft = selectedRow
    ? buildOperatorExecutionStatusOverrideDraft(selectedRow, {
        completionNote: overrideCompletionNote,
        evidenceHref: overrideEvidenceHref,
        receiptStatus: overrideStatus,
      })
    : null;
  const jsonHref = buildOperatorExecutionReceiptRowsHref(receiptStatus);
  const markdownHref = jsonHref.replace(
    "format=operator-execution-receipt",
    "format=operator-execution-receipt-markdown",
  );
  const csvHref = jsonHref.replace(
    "format=operator-execution-receipt",
    "format=operator-execution-receipt-csv",
  );

  function applyReceiptRow(row: SupportOperatorExecutionReceiptRow) {
    const nextEvidenceHref =
      row.effectiveEvidenceHref ??
      row.overrideEvidenceHref ??
      row.sourceEvidenceHref ??
      "";

    setSelectedDispatchId(row.dispatchId);
    setOverrideStatus(
      row.receiptStatus === "blocked" ||
        row.receiptStatus === "completed" ||
        row.receiptStatus === "failed" ||
        row.receiptStatus === "pending"
        ? row.receiptStatus
        : "completed",
    );
    setOverrideEvidenceHref(nextEvidenceHref);
    setOverrideCompletionNote(
      `Processed from operator execution receipt ${row.dispatchId}. Evidence: ${
        nextEvidenceHref || "n/a"
      }`,
    );
  }

  async function loadReceiptRows() {
    if (managementKey.trim().length === 0) {
      setRowLoadError(t("support.closeoutPostRowsMissingKey"));
      return;
    }

    setIsLoadingRows(true);
    setRowLoadError(null);

    try {
      const response = await fetch(jsonHref, {
        headers: {
          Authorization: `Bearer ${managementKey.trim()}`,
        },
      });
      const payload = await response.json().catch(() => null);

      if (!response.ok) {
        throw new Error(readApiMessage(payload) ?? response.statusText);
      }

      const nextRows = readOperatorExecutionReceiptRows(payload);
      setRows(nextRows);

      if (nextRows.length === 0) {
        setSelectedDispatchId("");
        setOverrideEvidenceHref("");
        setOverrideCompletionNote("");
        setRowLoadError(t("support.operatorExecutionReceiptRowsEmpty"));
        return;
      }

      applyReceiptRow(nextRows[0]);
    } catch (caught) {
      setRows([]);
      setSelectedDispatchId("");
      setOverrideEvidenceHref("");
      setOverrideCompletionNote("");
      setRowLoadError(
        caught instanceof Error ? caught.message : String(caught),
      );
    } finally {
      setIsLoadingRows(false);
    }
  }

  return (
    <section
      className="support-closeout-post-console"
      data-contract-marker="support-operator-execution-receipt-row-loader"
    >
      <div>
        <h3>{t("support.operatorExecutionReceiptRowsTitle")}</h3>
        <p>{t("support.operatorExecutionReceiptRowsBody")}</p>
      </div>
      <div className="support-closeout-post-grid">
        <label>
          <span>{t("support.closeoutPostManagementKey")}</span>
          <input
            autoComplete="off"
            data-operator-execution-receipt-management-key="true"
            onChange={(event) => setManagementKey(event.target.value)}
            placeholder="sk-agw_..."
            type="password"
            value={managementKey}
          />
        </label>
        <label>
          <span>{t("support.operatorExecutionReceiptRowsStatus")}</span>
          <select
            data-operator-execution-receipt-status-filter="true"
            onChange={(event) =>
              setReceiptStatus(
                event.target.value as OperatorExecutionReceiptItemStatus,
              )
            }
            value={receiptStatus}
          >
            {["all", "pending", "completed", "blocked", "failed"].map(
              (status) => (
                <option key={status} value={status}>
                  {status}
                </option>
              ),
            )}
          </select>
        </label>
        <div
          className="support-closeout-post-row-loader"
          data-operator-execution-receipt-prefill="operator-execution-receipt"
        >
          <span>{t("support.operatorExecutionReceiptRowsLoaded")}</span>
          <button
            className="button-link secondary"
            data-operator-execution-receipt-load="true"
            disabled={isLoadingRows || managementKey.trim().length === 0}
            onClick={loadReceiptRows}
            type="button"
          >
            {isLoadingRows
              ? t("support.operatorExecutionReceiptRowsLoading")
              : t("support.operatorExecutionReceiptRowsLoad")}
          </button>
          <select
            aria-label={t("support.operatorExecutionReceiptRowsSelect")}
            data-operator-execution-receipt-row-select="true"
            disabled={rows.length === 0}
            onChange={(event) => {
              const nextRow = rows.find(
                (row) => row.dispatchId === event.target.value,
              );
              if (nextRow) {
                applyReceiptRow(nextRow);
              }
            }}
            value={selectedDispatchId}
          >
            {rows.length > 0 ? (
              rows.map((row) => (
                <option key={row.dispatchId} value={row.dispatchId}>
                  #{row.packRank} {row.receiptStatus} - {row.dispatchId}
                </option>
              ))
            ) : (
              <option value="">
                {t("support.operatorExecutionReceiptRowsSelect")}
              </option>
            )}
          </select>
          {rowLoadError ? (
            <p className="support-closeout-post-error" role="alert">
              {rowLoadError}
            </p>
          ) : null}
        </div>
        <div
          className="support-closeout-post-preview"
          data-operator-execution-receipt-selected-row="true"
        >
          <span>{t("support.operatorExecutionReceiptRowsSelected")}</span>
          {selectedRow ? (
            <dl>
              <div>
                <dt>{t("support.operatorExecutionReceiptRowsAction")}</dt>
                <dd>{selectedRow.operatorAction ?? "n/a"}</dd>
              </div>
              <div>
                <dt>
                  {t("support.operatorExecutionReceiptRowsSourceEvidence")}
                </dt>
                <dd>
                  <code>{selectedRow.sourceEvidenceHref ?? "n/a"}</code>
                </dd>
              </div>
              <div>
                <dt>
                  {t("support.operatorExecutionReceiptRowsOverrideEvidence")}
                </dt>
                <dd>
                  <code>{selectedRow.overrideEvidenceHref ?? "n/a"}</code>
                </dd>
              </div>
              <div>
                <dt>
                  {t("support.operatorExecutionReceiptRowsEffectiveEvidence")}
                </dt>
                <dd>
                  <code>{selectedRow.effectiveEvidenceHref ?? "n/a"}</code>
                </dd>
              </div>
            </dl>
          ) : (
            <code>{t("support.operatorExecutionReceiptRowsNoSelection")}</code>
          )}
        </div>
        <div
          className="support-closeout-batch-history-copy"
          data-operator-execution-receipt-copy="evidence-handoff"
        >
          <span>{t("support.operatorExecutionReceiptRowsCopy")}</span>
          <textarea
            readOnly
            rows={8}
            value={
              selectedRow
                ? buildOperatorExecutionReceiptRowHandoff(selectedRow)
                : ""
            }
          />
        </div>
        <div
          className="support-closeout-post-preview"
          data-operator-execution-status-override-draft="true"
        >
          <span>{t("support.operatorExecutionStatusOverrideDraftTitle")}</span>
          <p>{t("support.operatorExecutionStatusOverrideDraftBody")}</p>
          <label>
            <span>
              {t("support.operatorExecutionStatusOverrideDraftStatus")}
            </span>
            <select
              data-operator-execution-status-override-status="true"
              disabled={!selectedRow}
              onChange={(event) =>
                setOverrideStatus(
                  event.target
                    .value as OperatorExecutionReceiptOverrideDraftStatus,
                )
              }
              value={overrideStatus}
            >
              {["pending", "completed", "blocked", "failed"].map((status) => (
                <option key={status} value={status}>
                  {status}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>
              {t("support.operatorExecutionStatusOverrideDraftEvidence")}
            </span>
            <input
              data-operator-execution-status-override-evidence="true"
              disabled={!selectedRow}
              onChange={(event) => setOverrideEvidenceHref(event.target.value)}
              value={overrideEvidenceHref}
            />
          </label>
          <label>
            <span>{t("support.operatorExecutionStatusOverrideDraftNote")}</span>
            <textarea
              data-operator-execution-status-override-note="true"
              disabled={!selectedRow}
              onChange={(event) =>
                setOverrideCompletionNote(event.target.value)
              }
              rows={3}
              value={overrideCompletionNote}
            />
          </label>
        </div>
        <div
          className="support-closeout-batch-history-copy"
          data-operator-execution-status-override-command="true"
        >
          <span>
            {t("support.operatorExecutionStatusOverrideDraftCommand")}
          </span>
          <textarea
            readOnly
            rows={5}
            value={overrideDraft?.updateCommand ?? ""}
          />
        </div>
        <div
          className="support-closeout-batch-history-copy"
          data-operator-execution-status-override-artifact="true"
        >
          <span>
            {t("support.operatorExecutionStatusOverrideDraftArtifact")}
          </span>
          <textarea
            readOnly
            rows={8}
            value={
              overrideDraft
                ? JSON.stringify(overrideDraft.artifactItem, null, 2)
                : ""
            }
          />
        </div>
        <div className="support-closeout-execution-links">
          <a data-operator-execution-receipt-export="json" href={jsonHref}>
            {t("support.operatorExecutionReceiptEvidenceJson")}
          </a>
          <a
            data-operator-execution-receipt-export="markdown"
            href={markdownHref}
          >
            {t("support.operatorExecutionReceiptEvidenceMarkdown")}
          </a>
          <a data-operator-execution-receipt-export="csv" href={csvHref}>
            {t("support.operatorExecutionReceiptEvidenceCsv")}
          </a>
        </div>
      </div>
    </section>
  );
}

function buildOperatorExecutionReceiptRowsHref(
  receiptStatus: OperatorExecutionReceiptItemStatus,
) {
  const search = new URLSearchParams({
    category: "api_key_risk",
    format: "operator-execution-receipt",
    receipt_item_status: receiptStatus,
    severity: "warning",
  });

  return `/api/billing/support-tickets?${search.toString()}`;
}

function readOperatorExecutionReceiptRows(
  payload: unknown,
): Array<SupportOperatorExecutionReceiptRow> {
  if (!isRecord(payload) || !Array.isArray(payload.receipt_items)) {
    return [];
  }

  return payload.receipt_items.filter(isRecord).map((item, index) => {
    const dispatchId =
      typeof item.dispatch_id === "string"
        ? item.dispatch_id
        : `receipt-${index + 1}`;

    return {
      dispatchId,
      effectiveEvidenceHref:
        typeof item.effective_evidence_href === "string"
          ? item.effective_evidence_href
          : typeof item.evidence_href === "string"
            ? item.evidence_href
            : null,
      expectedOutput:
        typeof item.expected_output === "string" ? item.expected_output : null,
      lane: typeof item.lane === "string" ? item.lane : null,
      operatorAction:
        typeof item.operator_action === "string" ? item.operator_action : null,
      overrideEvidenceHref:
        typeof item.override_evidence_href === "string"
          ? item.override_evidence_href
          : null,
      packRank: typeof item.pack_rank === "number" ? item.pack_rank : index + 1,
      receiptStatus:
        typeof item.receipt_status === "string"
          ? item.receipt_status
          : "pending",
      sourceEvidenceHref:
        typeof item.source_evidence_href === "string"
          ? item.source_evidence_href
          : null,
      sourceItem:
        typeof item.source_item === "string" ? item.source_item : null,
      verificationCommand:
        typeof item.verification_command === "string"
          ? item.verification_command
          : null,
    };
  });
}

function buildOperatorExecutionReceiptRowHandoff(
  row: SupportOperatorExecutionReceiptRow,
) {
  return [
    "WheelRouter operator execution receipt evidence",
    `dispatch_id: ${row.dispatchId}`,
    `pack_rank: ${row.packRank}`,
    `receipt_status: ${row.receiptStatus}`,
    `lane: ${row.lane ?? "n/a"}`,
    `operator_action: ${row.operatorAction ?? "n/a"}`,
    `source_evidence_href: ${row.sourceEvidenceHref ?? "n/a"}`,
    `override_evidence_href: ${row.overrideEvidenceHref ?? "n/a"}`,
    `effective_evidence_href: ${row.effectiveEvidenceHref ?? "n/a"}`,
    `verification_command: ${row.verificationCommand ?? "n/a"}`,
    `expected_output: ${row.expectedOutput ?? "n/a"}`,
    `source_item: ${row.sourceItem ?? "n/a"}`,
  ].join("\n");
}

function buildOperatorExecutionStatusOverrideDraft(
  row: SupportOperatorExecutionReceiptRow,
  input: {
    completionNote: string;
    evidenceHref: string;
    receiptStatus: OperatorExecutionReceiptOverrideDraftStatus;
  },
) {
  const evidenceHref =
    input.evidenceHref.trim() ||
    row.effectiveEvidenceHref ||
    row.overrideEvidenceHref ||
    row.sourceEvidenceHref ||
    ".artifacts/automation/openrouter-operator-execution-status-overrides-report.json";
  const completionNote = input.completionNote.trim();
  const updateCommandParts = [
    "./node_modules/.bin/tsx",
    "scripts/update-automation-execution-status-overrides.ts",
    "--dispatch-id",
    row.dispatchId,
    "--pack-rank",
    String(row.packRank),
    "--status",
    input.receiptStatus,
    "--evidence",
    evidenceHref,
  ];

  if (row.verificationCommand) {
    updateCommandParts.push("--verification-command", row.verificationCommand);
  }

  if (input.receiptStatus !== "pending") {
    updateCommandParts.push(
      "--note",
      completionNote ||
        `Processed from operator execution receipt ${row.dispatchId}.`,
    );
  }

  return {
    artifactItem: {
      completed_at:
        input.receiptStatus === "completed"
          ? "<generated by update script>"
          : null,
      completion_note:
        input.receiptStatus === "pending"
          ? null
          : completionNote ||
            `Processed from operator execution receipt ${row.dispatchId}.`,
      dispatch_id: row.dispatchId,
      evidence_href: evidenceHref,
      object: "automation_operator_execution_status_override_item",
      pack_rank: row.packRank,
      receipt_status: input.receiptStatus,
      verification_command:
        row.verificationCommand ??
        "./node_modules/.bin/tsx scripts/check-automation-execution-status-overrides.ts",
    },
    updateCommand: updateCommandParts.map(shellQuote).join(" "),
  };
}

function shellQuote(value: string) {
  if (/^[A-Za-z0-9_./:=@%+,-]+$/.test(value)) {
    return value;
  }

  return `'${value.replaceAll("'", "'\\''")}'`;
}

function buildSupportCloseoutAuditHref(input: {
  appliedStatus: string;
  closeoutStatus: string;
  finalAuditGateStatus?: string;
  format: string;
}) {
  const params = new URLSearchParams({
    applied_status: input.appliedStatus,
    category: "api_key_risk",
    closeout_status: input.closeoutStatus,
    format: input.format,
    severity: "warning",
    support_action: "review_budget",
  });

  if (input.finalAuditGateStatus && input.finalAuditGateStatus !== "all") {
    params.set("final_audit_gate_status", input.finalAuditGateStatus);
  }

  return `/api/billing/support-tickets?${params.toString()}`;
}

function buildSupportCloseoutBatchHistoryHref(input: {
  appliedStatus: string;
  closeoutStatus: string;
  format: string;
  replayAuditStatus?: string;
}) {
  const params = new URLSearchParams({
    applied_status: input.appliedStatus,
    category: "api_key_risk",
    closeout_status: input.closeoutStatus,
    format: input.format,
    limit: "25",
    severity: "warning",
    support_action: "review_budget",
  });

  if (input.replayAuditStatus && input.replayAuditStatus !== "all") {
    params.set("replay_audit_status", input.replayAuditStatus);
  }

  return `/api/billing/support-tickets?${params.toString()}`;
}

function buildSupportCloseoutLogReplayHref(input: {
  actionType?: string;
  appliedStatus: string;
  closeoutStatus: string;
  finalAuditGateReceiptId?: string;
  finalAuditGateStatus: string;
  finalTicketDecision: string;
  finalTicketState: string;
  format: string;
  replayHandoffDecision: string;
}) {
  const params = new URLSearchParams({
    applied_status: input.appliedStatus,
    action_type: input.actionType ?? "all",
    category: "api_key_risk",
    closeout_status: input.closeoutStatus,
    final_audit_gate_status: input.finalAuditGateStatus,
    final_ticket_decision: input.finalTicketDecision,
    final_ticket_state: input.finalTicketState,
    format: input.format,
    limit: "25",
    replay_handoff_decision: input.replayHandoffDecision,
    severity: "warning",
    support_action: "review_budget",
  });

  if (input.finalAuditGateReceiptId?.trim()) {
    params.set(
      "final_audit_gate_receipt_id",
      input.finalAuditGateReceiptId.trim(),
    );
  }

  return `/api/billing/support-tickets?${params.toString()}`;
}

function buildSupportTicketReplayReceiptEvidenceHref(format: string) {
  const params = new URLSearchParams({
    category: "api_key_risk",
    format,
    severity: "warning",
    support_action: "review_budget",
  });

  return `/api/billing/support-tickets?${params.toString()}`;
}

function buildSupportTicketFinalTimelineHref(input: {
  appliedStatus?: string;
  finalHandoffReceiptId?: string;
  finalTicketDecision?: string;
  finalTicketState?: string;
  format: string;
}) {
  const params = new URLSearchParams({
    category: "api_key_risk",
    format: input.format,
    severity: "warning",
    support_action: "review_budget",
  });

  if (input.appliedStatus) {
    params.set("applied_status", input.appliedStatus);
  }

  if (input.finalTicketDecision) {
    params.set("final_ticket_decision", input.finalTicketDecision);
  }

  if (input.finalHandoffReceiptId) {
    params.set("final_handoff_receipt_id", input.finalHandoffReceiptId);
  }

  if (input.finalTicketState) {
    params.set("final_ticket_state", input.finalTicketState);
  }

  return `/api/billing/support-tickets?${params.toString()}`;
}

function buildSupportTicketAttachmentCoverageRepairHref(format: string) {
  const params = new URLSearchParams({
    action_type: "record_final_timeline_attachment_coverage",
    applied_status: "blocked",
    category: "api_key_risk",
    closeout_status: "all",
    format,
    limit: "25",
    severity: "warning",
    support_action: "review_budget",
  });

  return `/api/billing/support-tickets?${params.toString()}`;
}

function buildApiKeyRetryOutcomeActionLogHref(input: {
  actionLogId?: string;
  format: string;
  retryAction?: string;
  retryAllowed?: "all" | "true" | "false";
}) {
  const params = new URLSearchParams({
    apply_status: "recorded",
    category: "api_key_risk",
    format: input.format,
    severity: "warning",
    support_action: "api_key_create_failure",
  });

  if (input.actionLogId) {
    params.set("action_log_id", input.actionLogId);
  }

  if (input.retryAction && input.retryAction !== "all") {
    params.set("retry_action", input.retryAction);
  }

  if (input.retryAllowed && input.retryAllowed !== "all") {
    params.set("retry_allowed", input.retryAllowed);
  }

  return `/api/billing/support-tickets?${params.toString()}`;
}

function buildApiKeyModelsProbeCloseoutHref(input: {
  actionLogId?: string | null;
  closeoutStatus?: string | null;
  format: string;
}) {
  const params = new URLSearchParams({
    apply_status: "recorded",
    category: "api_key_risk",
    format: input.format,
    severity: "warning",
    support_action: "api_key_models_probe_failure",
  });

  if (input.actionLogId) {
    params.set("action_log_id", input.actionLogId);
  }

  if (input.closeoutStatus && input.closeoutStatus !== "all") {
    params.set("closeout_status", input.closeoutStatus);
  }

  return `/api/billing/support-tickets?${params.toString()}`;
}

function buildApiKeyAuthenticatedSmokeCloseoutHref(input: {
  actionLogId?: string | null;
  closeoutStatus?: string | null;
  format: string;
  productionLaunchStatus?:
    | "all"
    | "not_applicable"
    | "not_ready_for_launch"
    | "ready_for_launch";
  redactionStatus?: "all" | "clean" | "redacted";
}) {
  const params = new URLSearchParams({
    apply_status: "recorded",
    category: "api_key_risk",
    format: input.format,
    severity: "warning",
    support_action: "api_key_authenticated_smoke",
  });

  if (input.actionLogId) {
    params.set("action_log_id", input.actionLogId);
  }

  if (input.closeoutStatus && input.closeoutStatus !== "all") {
    params.set("closeout_status", input.closeoutStatus);
  }

  if (input.redactionStatus && input.redactionStatus !== "all") {
    params.set("redaction_status", input.redactionStatus);
  }

  if (input.productionLaunchStatus && input.productionLaunchStatus !== "all") {
    params.set("production_launch_status", input.productionLaunchStatus);
  }

  return `/api/billing/support-tickets?${params.toString()}`;
}

function buildApiKeyLimitReadinessReviewHref(input: {
  applyStatus?: string | null;
  format: string;
}) {
  const params = new URLSearchParams({
    apply_status: input.applyStatus ?? "recorded",
    category: "api_key_risk",
    format: input.format,
    severity: "warning",
    support_action: "api_key_limit_readiness_review",
  });

  if (input.applyStatus === "all") {
    params.delete("apply_status");
  }

  return `/api/billing/support-tickets?${params.toString()}`;
}

function splitEvidenceHrefs(input: string) {
  return input
    .split(/[\n,]/)
    .map((href) => href.trim())
    .filter(Boolean);
}

function splitSelectorTokens(input: string) {
  return input
    .split(/[\s,]+/)
    .map((token) => token.trim())
    .filter(Boolean);
}

function readCloseoutBatchSubmitReceipt(
  payload: unknown,
  status: SupportCloseoutBatchSubmitReceipt["status"],
): SupportCloseoutBatchSubmitReceipt {
  const record =
    payload && typeof payload === "object"
      ? (payload as Record<string, unknown>)
      : {};

  return {
    action: typeof record.action === "string" ? record.action : null,
    blockedCount: readNumberField(record.blocked_count),
    childReceipts: Array.isArray(record.receipts)
      ? record.receipts.flatMap((receipt) => {
          if (!receipt || typeof receipt !== "object") {
            return [];
          }

          const child = receipt as Record<string, unknown>;
          const id = typeof child.id === "string" ? child.id : null;

          if (!id) {
            return [];
          }

          return [
            {
              actionLogId:
                typeof child.action_log_id === "string"
                  ? child.action_log_id
                  : "",
              appliedStatus:
                typeof child.applied_status === "string"
                  ? child.applied_status
                  : null,
              blockedReasons: readStringArray(child.blocked_reasons),
              closeoutAction:
                typeof child.closeout_action === "string"
                  ? child.closeout_action
                  : null,
              closeoutStatus:
                typeof child.closeout_status === "string"
                  ? child.closeout_status
                  : null,
              id,
            },
          ];
        })
      : [],
    id: typeof record.id === "string" ? record.id : null,
    leadDecision:
      typeof record.lead_decision === "string" ? record.lead_decision : null,
    nextOperatorStep:
      typeof record.next_operator_step === "string"
        ? record.next_operator_step
        : null,
    recordedCount: readNumberField(record.recorded_count),
    requestedCount: readNumberField(record.requested_count),
    selectedActionLogIds: readStringArray(record.selected_action_log_ids),
    selectedReceiptIds: readStringArray(record.selected_receipt_ids),
    skipped: Array.isArray(record.skipped)
      ? record.skipped.flatMap((skipped) => {
          if (!skipped || typeof skipped !== "object") {
            return [];
          }

          const row = skipped as Record<string, unknown>;
          return [
            {
              actionLogId:
                typeof row.action_log_id === "string" ? row.action_log_id : "",
              closeoutReceiptId:
                typeof row.closeout_receipt_id === "string"
                  ? row.closeout_receipt_id
                  : "",
              reason: typeof row.reason === "string" ? row.reason : "",
              reconciliationStatus:
                typeof row.reconciliation_status === "string"
                  ? row.reconciliation_status
                  : "",
            },
          ];
        })
      : [],
    skippedCount: readNumberField(record.skipped_count),
    status,
  };
}

function readNumberField(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

function readStringArray(value: unknown) {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];
}

function readSupportCloseoutAuditSummary(
  payload: unknown,
): SupportCloseoutAuditSummaryView {
  const record = isRecord(payload) ? payload : {};
  const leadSummary = isRecord(record.lead_summary) ? record.lead_summary : {};
  const externalTicketBulkHandoff = isRecord(
    record.external_ticket_bulk_handoff,
  )
    ? record.external_ticket_bulk_handoff
    : {};
  const exportHrefs = isRecord(record.export_hrefs) ? record.export_hrefs : {};

  return {
    exportHrefs: {
      csv: typeof exportHrefs.csv === "string" ? exportHrefs.csv : null,
      json: typeof exportHrefs.json === "string" ? exportHrefs.json : null,
      markdown:
        typeof exportHrefs.markdown === "string" ? exportHrefs.markdown : null,
    },
    externalTicketBulkHandoff: {
      actionRows: readExternalTicketBulkHandoffRows(
        externalTicketBulkHandoff.action_rows,
      ),
      actionPacketCount: readNumberField(
        externalTicketBulkHandoff.action_packet_count,
      ),
      allowedActionCount: readNumberField(
        externalTicketBulkHandoff.allowed_action_count,
      ),
      attachBlockedCount: readNumberField(
        externalTicketBulkHandoff.attach_blocked_count,
      ),
      closeTicketCount: readNumberField(
        externalTicketBulkHandoff.close_ticket_count,
      ),
      evidenceHrefs: readStringArray(externalTicketBulkHandoff.evidence_hrefs),
      finalAuditGateReceiptIds: readStringArray(
        externalTicketBulkHandoff.final_audit_gate_receipt_ids,
      ),
      handoffText:
        typeof externalTicketBulkHandoff.handoff_text === "string"
          ? externalTicketBulkHandoff.handoff_text
          : "",
      holdTicketCount: readNumberField(
        externalTicketBulkHandoff.hold_ticket_count,
      ),
      nextOperatorStep:
        typeof externalTicketBulkHandoff.next_operator_step === "string"
          ? externalTicketBulkHandoff.next_operator_step
          : null,
      repairBeforeCloseCount: readNumberField(
        externalTicketBulkHandoff.repair_before_close_count,
      ),
      resultReceiptRequestBody: readExternalTicketResultRequestBody(
        externalTicketBulkHandoff.result_receipt_request,
      ),
      ticketNoteTemplates: readStringArray(
        externalTicketBulkHandoff.ticket_note_templates,
      ),
    },
    generatedAt:
      typeof record.generated_at === "string" ? record.generated_at : null,
    leadSummary: {
      auditGapReceipts: readNumberField(leadSummary.audit_gap_receipts),
      blockedReplayReceipts: readNumberField(
        leadSummary.blocked_replay_receipts,
      ),
      closeReadyReceipts: readNumberField(leadSummary.close_ready_receipts),
      closeTicketAllowedReceipts: readNumberField(
        leadSummary.close_ticket_allowed_receipts,
      ),
      dryRunReapplyReceipts: readNumberField(
        leadSummary.dry_run_reapply_receipts,
      ),
      evidenceGapReceipts: readNumberField(leadSummary.evidence_gap_receipts),
      executableControls: readNumberField(leadSummary.executable_controls),
      externalTicketActionAllowed: readNumberField(
        leadSummary.external_ticket_action_allowed,
      ),
      externalTicketActionAttachBlocked: readNumberField(
        leadSummary.external_ticket_action_attach_blocked,
      ),
      externalTicketActionCloseTicket: readNumberField(
        leadSummary.external_ticket_action_close_ticket,
      ),
      externalTicketActionEvidenceHrefs: readNumberField(
        leadSummary.unique_external_ticket_action_evidence_hrefs,
      ),
      externalTicketActionHoldTicket: readNumberField(
        leadSummary.external_ticket_action_hold_ticket,
      ),
      externalTicketActionPackets: readNumberField(
        leadSummary.external_ticket_action_packets,
      ),
      externalTicketActionRepairBeforeClose: readNumberField(
        leadSummary.external_ticket_action_repair_before_close,
      ),
      finalAuditGateBlocked: readNumberField(
        leadSummary.final_audit_gate_blocked,
      ),
      finalAuditGateCoverageRequired: readNumberField(
        leadSummary.final_audit_gate_coverage_required,
      ),
      finalAuditGateEmpty: readNumberField(leadSummary.final_audit_gate_empty),
      finalAuditGateHoldOpen: readNumberField(
        leadSummary.final_audit_gate_hold_open,
      ),
      finalAuditGateReadyToClose: readNumberField(
        leadSummary.final_audit_gate_ready_to_close,
      ),
      finalAuditGateReceipts: readNumberField(
        leadSummary.final_audit_gate_receipts,
      ),
      finalAuditGateRepairRequired: readNumberField(
        leadSummary.final_audit_gate_repair_required,
      ),
      supportLeadReviewRequired:
        leadSummary.support_lead_review_required === true,
      totalReceipts: readNumberField(leadSummary.total_receipts),
      uniqueFinalAuditGateReceipts: readNumberField(
        leadSummary.unique_final_audit_gate_receipts,
      ),
    },
    rows: Array.isArray(record.rows)
      ? record.rows.flatMap((row) => {
          if (!isRecord(row)) {
            return [];
          }

          return [
            {
              actionLogHrefs: readStringArray(row.action_log_hrefs),
              auditGapEntries: readNumberField(row.audit_gap_entries),
              blockedReceipts: readNumberField(row.blocked_receipts),
              closeTicketAllowedEntries: readNumberField(
                row.close_ticket_allowed_entries,
              ),
              closeoutReceiptHrefs: readStringArray(row.closeout_receipt_hrefs),
              executableControls: readNumberField(row.executable_controls),
              externalTicketActionAllowed: readNumberField(
                row.external_ticket_action_allowed,
              ),
              externalTicketActionAttachBlocked: readNumberField(
                row.external_ticket_action_attach_blocked,
              ),
              externalTicketActionCloseTicket: readNumberField(
                row.external_ticket_action_close_ticket,
              ),
              externalTicketActionEvidenceHrefs: readNumberField(
                row.external_ticket_action_evidence_hrefs,
              ),
              externalTicketActionHoldTicket: readNumberField(
                row.external_ticket_action_hold_ticket,
              ),
              externalTicketActionPackets: readNumberField(
                row.external_ticket_action_packets,
              ),
              externalTicketActionRepairBeforeClose: readNumberField(
                row.external_ticket_action_repair_before_close,
              ),
              finalAuditGateBlocked: readNumberField(
                row.final_audit_gate_blocked,
              ),
              finalAuditGateCoverageRequired: readNumberField(
                row.final_audit_gate_coverage_required,
              ),
              finalAuditGateEmpty: readNumberField(row.final_audit_gate_empty),
              finalAuditGateHoldOpen: readNumberField(
                row.final_audit_gate_hold_open,
              ),
              finalAuditGateReadyToClose: readNumberField(
                row.final_audit_gate_ready_to_close,
              ),
              finalAuditGateReceiptHrefs: readStringArray(
                row.final_audit_gate_receipt_hrefs,
              ),
              finalAuditGateReceipts: readNumberField(
                row.final_audit_gate_receipts,
              ),
              finalAuditGateRepairRequired: readNumberField(
                row.final_audit_gate_repair_required,
              ),
              leadDecision:
                typeof row.lead_decision === "string"
                  ? row.lead_decision
                  : "n/a",
              missingEvidenceEntries: readNumberField(
                row.missing_evidence_entries,
              ),
              nextOperatorStep:
                typeof row.next_operator_step === "string"
                  ? row.next_operator_step
                  : null,
              reconciliationStatus:
                typeof row.reconciliation_status === "string"
                  ? row.reconciliation_status
                  : "unknown",
              recordedReceipts: readNumberField(row.recorded_receipts),
              sampleExternalTicketNoteTemplates: readStringArray(
                row.sample_external_ticket_note_templates,
              ),
              sampleFinalAuditGateReceiptIds: readStringArray(
                row.sample_final_audit_gate_receipt_ids,
              ),
              sampleReceiptIds: readStringArray(row.sample_receipt_ids),
              totalEntries: readNumberField(row.total_entries),
            },
          ];
        })
      : [],
    sourceReconciliationHref:
      typeof record.source_reconciliation_href === "string"
        ? record.source_reconciliation_href
        : null,
  };
}

function readExternalTicketBulkHandoffRows(payload: unknown) {
  if (!Array.isArray(payload)) {
    return [];
  }

  return payload.flatMap((item) => {
    if (!isRecord(item)) {
      return [];
    }

    return [
      {
        action: typeof item.action === "string" ? item.action : "unknown",
        allowed: item.allowed === true,
        evidenceHrefs: readStringArray(item.evidence_hrefs),
        finalAuditGateReceiptId:
          typeof item.final_audit_gate_receipt_id === "string"
            ? item.final_audit_gate_receipt_id
            : null,
        nextOperatorStep:
          typeof item.next_operator_step === "string"
            ? item.next_operator_step
            : null,
        rank: readNumberField(item.rank),
        sourceActionLogId:
          typeof item.source_action_log_id === "string"
            ? item.source_action_log_id
            : null,
        sourceCloseoutLogEntryId:
          typeof item.source_closeout_log_entry_id === "string"
            ? item.source_closeout_log_entry_id
            : null,
        ticketNoteTemplate:
          typeof item.ticket_note_template === "string"
            ? item.ticket_note_template
            : null,
        ticketState:
          typeof item.ticket_state === "string" ? item.ticket_state : null,
        verificationStatus:
          typeof item.verification_status === "string"
            ? item.verification_status
            : null,
      },
    ];
  });
}

function readExternalTicketResultRequestBody(payload: unknown) {
  if (!isRecord(payload) || !isRecord(payload.body)) {
    return "";
  }

  return JSON.stringify(payload.body, null, 2);
}

function buildCloseoutBatchHandoff(receipt: SupportCloseoutBatchSubmitReceipt) {
  return [
    `batch_receipt_id=${receipt.id ?? "n/a"}`,
    `lead_decision=${receipt.leadDecision ?? "n/a"}`,
    `requested_count=${receipt.requestedCount}`,
    `recorded_count=${receipt.recordedCount}`,
    `blocked_count=${receipt.blockedCount}`,
    `skipped_count=${receipt.skippedCount}`,
    `selected_receipt_ids=${receipt.selectedReceiptIds.join(",") || "n/a"}`,
    `selected_action_log_ids=${receipt.selectedActionLogIds.join(",") || "n/a"}`,
    `child_receipt_ids=${receipt.childReceipts.map((child) => child.id).join(",") || "n/a"}`,
    `next_operator_step=${receipt.nextOperatorStep ?? "n/a"}`,
  ].join("\n");
}

function mergeApiKeyAuthenticatedSmokeRedactionReviewPacks(input: {
  batchPack: SupportApiKeyAuthenticatedSmokeRedactionReviewPack | null;
  reviewPack: SupportApiKeyAuthenticatedSmokeRedactionReviewPack | null;
}): SupportApiKeyAuthenticatedSmokeRedactionReviewPack | null {
  const primaryPack = input.reviewPack ?? input.batchPack;

  if (!primaryPack) {
    return null;
  }

  const closeoutBatchRequest =
    input.batchPack?.closeoutBatchRequest ??
    input.reviewPack?.closeoutBatchRequest ??
    null;
  const postBatchHandoff =
    input.batchPack?.closeoutBatchRequest?.postBatchHandoff ??
    input.reviewPack?.closeoutBatchRequest?.postBatchHandoff ??
    null;

  return {
    ...primaryPack,
    closeoutBatchRequest: closeoutBatchRequest
      ? {
          ...closeoutBatchRequest,
          postBatchHandoff,
        }
      : null,
    exportHrefs: {
      csv:
        input.reviewPack?.exportHrefs.csv ??
        input.batchPack?.exportHrefs.csv ??
        null,
      json:
        input.reviewPack?.exportHrefs.json ??
        input.batchPack?.exportHrefs.json ??
        null,
      markdown:
        input.reviewPack?.exportHrefs.markdown ??
        input.batchPack?.exportHrefs.markdown ??
        null,
    },
    reviewItems: input.reviewPack?.reviewItems.length
      ? input.reviewPack.reviewItems
      : (input.batchPack?.reviewItems ?? []),
    summary:
      input.reviewPack?.summary ??
      input.batchPack?.summary ??
      primaryPack.summary,
  };
}

function evaluateApiKeyAuthenticatedSmokePostBatchClientGate(input: {
  expectation: SupportApiKeyAuthenticatedSmokePostBatchExpectation | null;
  summary: {
    auditAttachmentRequired: number;
    blockedNeedsReplay: number;
    closeReady: number;
    evidenceAttachmentRequired: number;
    total: number;
  };
}): SupportApiKeyAuthenticatedSmokePostBatchClientGate {
  if (!input.expectation) {
    return {
      failedConditions: [],
      passed: null,
      status: "not_configured",
    };
  }

  if (input.summary.total === 0) {
    return {
      failedConditions: [],
      passed: null,
      status: "pending",
    };
  }

  const failedConditions = [
    input.summary.closeReady !== input.expectation.expectedCloseReadyCount
      ? "close_ready_mismatch"
      : null,
    input.summary.blockedNeedsReplay !==
    input.expectation.expectedReplayBlockedCount
      ? "blocked_needs_replay_mismatch"
      : null,
    input.summary.evidenceAttachmentRequired !==
    input.expectation.expectedEvidenceGapCount
      ? "evidence_attachment_required_mismatch"
      : null,
    input.summary.auditAttachmentRequired !==
    input.expectation.expectedAuditGapCount
      ? "audit_attachment_required_mismatch"
      : null,
  ].filter((condition): condition is string => Boolean(condition));

  return {
    failedConditions,
    passed: failedConditions.length === 0,
    status: failedConditions.length === 0 ? "passed" : "failed",
  };
}

function buildApiKeyAuthenticatedSmokePostBatchHandoff(input: {
  clientGate: SupportApiKeyAuthenticatedSmokePostBatchClientGate;
  expectation: SupportApiKeyAuthenticatedSmokePostBatchExpectation | null;
  receipt: SupportCloseoutBatchSubmitReceipt;
  reconciliationGate: SupportCloseoutReconciliationGateEvaluation | null;
  reconciliationRows: Array<SupportCloseoutReconciliationRow>;
  summary: {
    auditAttachmentRequired: number;
    blockedNeedsReplay: number;
    closeReady: number;
    evidenceAttachmentRequired: number;
    total: number;
  };
}) {
  return [
    "WheelRouter authenticated smoke redaction post-batch reconciliation",
    `batch_receipt_id=${input.receipt.id ?? "n/a"}`,
    `batch_status=${input.receipt.status}`,
    `requested_count=${input.receipt.requestedCount}`,
    `recorded_count=${input.receipt.recordedCount}`,
    `blocked_count=${input.receipt.blockedCount}`,
    `expected_reconciliation_status=${input.expectation?.expectedReconciliationStatus ?? "n/a"}`,
    `expected_operator_decision=${input.expectation?.expectedOperatorDecision ?? "n/a"}`,
    `expected_close_ready_count=${input.expectation?.expectedCloseReadyCount ?? "n/a"}`,
    `expected_replay_blocked_count=${input.expectation?.expectedReplayBlockedCount ?? "n/a"}`,
    `expected_evidence_gap_count=${input.expectation?.expectedEvidenceGapCount ?? "n/a"}`,
    `expected_audit_gap_count=${input.expectation?.expectedAuditGapCount ?? "n/a"}`,
    `actual_reconciled_rows=${input.summary.total}`,
    `actual_close_ready=${input.summary.closeReady}`,
    `actual_replay_needed=${input.summary.blockedNeedsReplay}`,
    `actual_evidence_gaps=${input.summary.evidenceAttachmentRequired}`,
    `actual_audit_gaps=${input.summary.auditAttachmentRequired}`,
    `client_verification_status=${input.clientGate.status}`,
    `client_verification_passed=${input.clientGate.passed ?? "n/a"}`,
    `client_verification_failed_conditions=${input.clientGate.failedConditions.join(",") || "none"}`,
    `verification_gate_ready=${input.reconciliationGate?.readyToVerify ?? "n/a"}`,
    `verification_gate_passed=${input.reconciliationGate?.passed ?? "n/a"}`,
    `verification_pass_condition=${input.reconciliationGate?.passCondition ?? "n/a"}`,
    `verification_failed_conditions=${input.reconciliationGate?.failedConditions.join(",") || "none"}`,
    `verification_passed_status=${input.reconciliationGate?.passedStatus ?? "n/a"}`,
    `verification_failed_status=${input.reconciliationGate?.failedStatus ?? "n/a"}`,
    `verification_href=${input.expectation?.verificationHref ?? "n/a"}`,
    `selected_action_log_ids=${input.receipt.selectedActionLogIds.join(",") || "n/a"}`,
    `child_receipt_ids=${input.receipt.childReceipts.map((child) => child.id).join(",") || "n/a"}`,
    `reconciliation_statuses=${
      input.reconciliationRows
        .map((row) => `${row.actionLogId}:${row.reconciliationStatus}`)
        .join(",") || "n/a"
    }`,
    `next_operator_step=${input.expectation?.nextOperatorStep ?? input.receipt.nextOperatorStep ?? "n/a"}`,
  ].join("\n");
}

function readSupportCloseoutBatchHistoryRows(
  payload: unknown,
): Array<SupportCloseoutBatchHistoryRow> {
  if (!isRecord(payload) || !Array.isArray(payload.entries)) {
    return [];
  }

  return payload.entries.flatMap((entry) => {
    if (!isRecord(entry) || typeof entry.batch_id !== "string") {
      return [];
    }

    return [
      {
        batchId: entry.batch_id,
        blockedCount: readNumberField(entry.blocked_count),
        childAppliedStatuses: readStringArray(entry.child_applied_statuses),
        childCloseoutStatuses: readStringArray(entry.child_closeout_statuses),
        childReceiptHrefs: readStringArray(entry.child_receipt_hrefs),
        childReceiptIds: readStringArray(entry.child_receipt_ids),
        closeTicketAllowedCount: readNumberField(
          entry.close_ticket_allowed_count,
        ),
        createdAt:
          typeof entry.created_at === "string" ? entry.created_at : null,
        evidenceHrefs: readStringArray(entry.evidence_hrefs),
        leadDecision:
          typeof entry.lead_decision === "string" ? entry.lead_decision : null,
        nextOperatorStep:
          typeof entry.next_operator_step === "string"
            ? entry.next_operator_step
            : null,
        recordedCount: readNumberField(entry.recorded_count),
        replayAuditStatus:
          typeof entry.replay_audit_status === "string"
            ? entry.replay_audit_status
            : null,
        replayBlockedCount: readNumberField(entry.replay_blocked_count),
        replayedSourceReceiptIds: readStringArray(
          entry.replayed_source_receipt_ids,
        ),
        replayRecordedCount: readNumberField(entry.replay_recorded_count),
        requestedCount: readNumberField(entry.requested_count),
        selectedActionLogIds: readStringArray(entry.selected_action_log_ids),
        selectedReceiptIds: readStringArray(entry.selected_receipt_ids),
        skippedCount: readNumberField(entry.skipped_count),
        unresolvedBlockedReceiptIds: readStringArray(
          entry.unresolved_blocked_receipt_ids,
        ),
      },
    ];
  });
}

function readSupportCloseoutBatchHistorySummary(payload: unknown) {
  if (!isRecord(payload) || !isRecord(payload.summary)) {
    return null;
  }

  return payload.summary;
}

function readSupportCloseoutLogReplayRows(
  payload: unknown,
): Array<SupportCloseoutLogReplayRow> {
  if (!isRecord(payload) || !Array.isArray(payload.entries)) {
    return [];
  }

  return payload.entries.flatMap((entry) => {
    if (!isRecord(entry) || typeof entry.id !== "string") {
      return [];
    }

    return [
      {
        closeoutAction:
          typeof entry.closeout_action === "string"
            ? entry.closeout_action
            : null,
        closeoutReceiptHref:
          typeof entry.closeout_receipt_href === "string"
            ? entry.closeout_receipt_href
            : null,
        closeoutStatus:
          typeof entry.closeout_status === "string"
            ? entry.closeout_status
            : null,
        createdAt:
          typeof entry.created_at === "string" ? entry.created_at : null,
        finalAuditGateReceiptId:
          typeof entry.final_audit_gate_receipt_id === "string"
            ? entry.final_audit_gate_receipt_id
            : null,
        finalAuditGateStatus:
          typeof entry.final_audit_gate_status === "string"
            ? entry.final_audit_gate_status
            : null,
        closureVerification: isRecord(entry.ticket_closure_verification)
          ? {
              closeoutLogFilterHref:
                typeof entry.ticket_closure_verification
                  .closeout_log_filter_href === "string"
                  ? entry.ticket_closure_verification.closeout_log_filter_href
                  : null,
              externalTicketAction:
                typeof entry.ticket_closure_verification
                  .external_ticket_action === "string"
                  ? entry.ticket_closure_verification.external_ticket_action
                  : null,
              readyForExternalClose:
                entry.ticket_closure_verification.ready_for_external_close ===
                true,
              verificationStatus:
                typeof entry.ticket_closure_verification.verification_status ===
                "string"
                  ? entry.ticket_closure_verification.verification_status
                  : null,
            }
          : null,
        externalTicketActionPacket: isRecord(
          entry.external_ticket_action_packet,
        )
          ? {
              action:
                typeof entry.external_ticket_action_packet.action === "string"
                  ? entry.external_ticket_action_packet.action
                  : null,
              allowed: entry.external_ticket_action_packet.allowed === true,
              evidenceHrefs: readStringArray(
                entry.external_ticket_action_packet.evidence_hrefs,
              ),
              noteTemplate:
                typeof entry.external_ticket_action_packet
                  .ticket_note_template === "string"
                  ? entry.external_ticket_action_packet.ticket_note_template
                  : null,
              readyForExternalClose:
                entry.external_ticket_action_packet.ready_for_external_close ===
                true,
              ticketState:
                typeof entry.external_ticket_action_packet.ticket_state ===
                "string"
                  ? entry.external_ticket_action_packet.ticket_state
                  : null,
              verificationStatus:
                typeof entry.external_ticket_action_packet
                  .verification_status === "string"
                  ? entry.external_ticket_action_packet.verification_status
                  : null,
            }
          : null,
        finalHandoffReceiptId:
          typeof entry.final_handoff_receipt_id === "string"
            ? entry.final_handoff_receipt_id
            : null,
        finalTicketDecision:
          typeof entry.final_ticket_decision === "string"
            ? entry.final_ticket_decision
            : null,
        finalTicketState:
          typeof entry.final_ticket_state === "string"
            ? entry.final_ticket_state
            : null,
        id: entry.id,
        nextOperatorStep:
          typeof entry.next_operator_step === "string"
            ? entry.next_operator_step
            : null,
        replayAuditStatus:
          typeof entry.replay_audit_status === "string"
            ? entry.replay_audit_status
            : null,
        replayHandoffDecision:
          typeof entry.replay_handoff_decision === "string"
            ? entry.replay_handoff_decision
            : null,
        sourceBatchId:
          typeof entry.source_batch_id === "string"
            ? entry.source_batch_id
            : null,
        sourceChildReceiptIds: readStringArray(entry.source_child_receipt_ids),
        sourceCloseoutLogEntryIds: readStringArray(
          entry.source_closeout_log_entry_ids,
        ),
      },
    ];
  });
}

function readSupportCloseoutLogReplaySummary(payload: unknown) {
  if (!isRecord(payload) || !isRecord(payload.summary)) {
    return null;
  }

  return payload.summary;
}

function readSupportAttachmentCoverageRepairRows(
  payload: unknown,
): Array<SupportAttachmentCoverageRepairRow> {
  if (!isRecord(payload) || !Array.isArray(payload.entries)) {
    return [];
  }

  return payload.entries.flatMap((entry) => {
    if (!isRecord(entry) || typeof entry.id !== "string") {
      return [];
    }

    return [
      {
        blockedReasons: readStringArray(entry.blocked_reasons),
        closeoutReceiptHref:
          typeof entry.closeout_receipt_href === "string"
            ? entry.closeout_receipt_href
            : null,
        finalHandoffReceiptId:
          typeof entry.final_handoff_receipt_id === "string"
            ? entry.final_handoff_receipt_id
            : null,
        id: entry.id,
        repairRequest: readSupportAttachmentCoverageRepairRequest(
          entry.coverage_repair_request,
        ),
      },
    ];
  });
}

function readSupportAttachmentCoverageRepairRequest(
  value: unknown,
): SupportAttachmentCoverageRepairRequest | null {
  const record = isRecord(value) ? value : null;

  if (!record) {
    return null;
  }

  return {
    allowed: record.allowed === true,
    body: isRecord(record.body) ? record.body : null,
    href:
      typeof record.href === "string"
        ? record.href
        : "/api/billing/support-tickets",
    method: typeof record.method === "string" ? record.method : "POST",
    missingAttachmentHrefs: readStringArray(record.missing_attachment_hrefs),
    nextOperatorStep:
      typeof record.next_operator_step === "string"
        ? record.next_operator_step
        : null,
    requiredAttachmentHrefs: readStringArray(record.required_attachment_hrefs),
    verifiedAttachmentHrefs: readStringArray(record.verified_attachment_hrefs),
  };
}

function emptySupportAttachmentCoverageRepairRows(): Array<SupportAttachmentCoverageRepairRow> {
  return [
    {
      blockedReasons: [],
      closeoutReceiptHref: null,
      finalHandoffReceiptId: null,
      id: "coverage-repair-empty",
      repairRequest: null,
    },
  ];
}

function readSupportTicketReplayReceiptEvidencePackage(
  payload: unknown,
): SupportTicketReplayReceiptEvidencePackage | null {
  if (!isRecord(payload) || !Array.isArray(payload.evidence)) {
    return null;
  }

  const evidenceRecord = payload.evidence.find(
    (entry) =>
      isRecord(entry) && isRecord(entry.closeout_replay_receipt_evidence),
  );

  if (!isRecord(evidenceRecord)) {
    return null;
  }

  const packageRecord = evidenceRecord.closeout_replay_receipt_evidence;

  if (!isRecord(packageRecord)) {
    return null;
  }

  const summary = isRecord(packageRecord.summary)
    ? packageRecord.summary
    : packageRecord;
  const sections = Array.isArray(packageRecord.support_ticket_sections)
    ? packageRecord.support_ticket_sections
    : [];
  const closeTicketSection = sections.find(
    (section) =>
      isRecord(section) && section.replay_handoff_decision === "close_ticket",
  );
  const holdTicketSection = sections.find(
    (section) =>
      isRecord(section) && section.replay_handoff_decision === "hold_ticket",
  );

  return {
    closeTicketReceiptCount: readNumberField(
      summary.close_ticket_receipt_count,
    ),
    closeTicketReceipts:
      readSupportTicketReplayReceiptEvidenceSection(closeTicketSection),
    holdTicketReceiptCount: readNumberField(summary.hold_ticket_receipt_count),
    holdTicketReceipts:
      readSupportTicketReplayReceiptEvidenceSection(holdTicketSection),
    sourceBatchIds: readStringArray(summary.source_batch_ids),
    sourceChildReceiptIds: readStringArray(summary.source_child_receipt_ids),
  };
}

function readSupportTicketReplayReceiptEvidenceSection(
  value: unknown,
): SupportTicketReplayReceiptEvidenceSection {
  const record = isRecord(value) ? value : {};

  return {
    evidenceHrefs: readStringArray(record.evidence_hrefs),
    nextOperatorStep:
      typeof record.next_operator_step === "string"
        ? record.next_operator_step
        : null,
    receiptCount: readNumberField(record.receipt_count),
    recommendedTicketAction:
      typeof record.recommended_ticket_action === "string"
        ? record.recommended_ticket_action
        : null,
    sourceBatchIds: readStringArray(record.source_batch_ids),
    sourceChildReceiptIds: readStringArray(record.source_child_receipt_ids),
  };
}

function emptySupportTicketReplayReceiptEvidencePackage(): SupportTicketReplayReceiptEvidencePackage {
  const emptySection: SupportTicketReplayReceiptEvidenceSection = {
    evidenceHrefs: [],
    nextOperatorStep: null,
    receiptCount: 0,
    recommendedTicketAction: null,
    sourceBatchIds: [],
    sourceChildReceiptIds: [],
  };

  return {
    closeTicketReceiptCount: 0,
    closeTicketReceipts: emptySection,
    holdTicketReceiptCount: 0,
    holdTicketReceipts: emptySection,
    sourceBatchIds: [],
    sourceChildReceiptIds: [],
  };
}

function readSupportTicketReplayReceiptActionPack(
  payload: unknown,
): SupportTicketReplayReceiptActionPack | null {
  if (
    !isRecord(payload) ||
    payload.object !== "billing.support_ticket_replay_receipt_action_pack"
  ) {
    return null;
  }

  const summary = isRecord(payload.summary) ? payload.summary : {};
  const items = Array.isArray(payload.action_items)
    ? payload.action_items
        .map(readSupportTicketReplayReceiptActionItem)
        .filter((item): item is SupportTicketReplayReceiptActionItem =>
          Boolean(item),
        )
    : [];

  return {
    blockedActions: readNumberField(summary.blocked_actions),
    closeTicketActions: readNumberField(summary.close_ticket_actions),
    durableReceiptEntries: readNumberField(summary.durable_receipt_entries),
    executionReadyActions: readNumberField(summary.execution_ready_actions),
    holdTicketActions: readNumberField(summary.hold_ticket_actions),
    items,
    nextOperatorStep:
      typeof summary.next_operator_step === "string"
        ? summary.next_operator_step
        : null,
    persistedBlockedActions: readNumberField(summary.persisted_blocked_actions),
    persistedNotRecordedActions: readNumberField(
      summary.persisted_not_recorded_actions,
    ),
    persistedRecordedActions: readNumberField(
      summary.persisted_recorded_actions,
    ),
    sourceBatchIds: readStringArray(summary.source_batch_ids),
    sourceChildReceiptIds: readStringArray(summary.source_child_receipt_ids),
    totalActions: readNumberField(summary.total_actions),
  };
}

function readSupportTicketReplayReceiptActionSubmitResult(
  decision: "close_ticket" | "hold_ticket",
  payload: unknown,
): SupportTicketReplayReceiptActionSubmitResult {
  const record = isRecord(payload) ? payload : {};
  const durableEntries = Array.isArray(record.durable_closeout_log_entries)
    ? record.durable_closeout_log_entries.filter(isRecord)
    : [];
  const firstDurableEntry = durableEntries[0] ?? {};

  return {
    appliedStatus:
      typeof record.applied_status === "string" ? record.applied_status : null,
    blockedReasons: readStringArray(record.blocked_reasons),
    closeoutReceiptHref:
      typeof record.closeout_receipt_href === "string"
        ? record.closeout_receipt_href
        : typeof firstDurableEntry.closeout_receipt_href === "string"
          ? firstDurableEntry.closeout_receipt_href
          : null,
    decision,
    durableEntryIds: durableEntries
      .map((entry) => entry.id)
      .filter((id): id is string => typeof id === "string"),
    receiptId: typeof record.id === "string" ? record.id : null,
  };
}

function readSupportTicketFinalHandoffPack(
  payload: unknown,
): SupportTicketFinalHandoffPack | null {
  if (
    !isRecord(payload) ||
    payload.object !== "billing.support_ticket_final_handoff"
  ) {
    return null;
  }

  const summary = isRecord(payload.summary) ? payload.summary : {};
  const closeItems = Array.isArray(payload.close_ticket_items)
    ? payload.close_ticket_items
    : [];
  const holdItems = Array.isArray(payload.hold_ticket_items)
    ? payload.hold_ticket_items
    : [];
  const items = [...closeItems, ...holdItems]
    .map(readSupportTicketFinalHandoffItem)
    .filter((item): item is SupportTicketFinalHandoffItem => Boolean(item));

  return {
    closeTicketItems: readNumberField(summary.close_ticket_items),
    holdTicketItems: readNumberField(summary.hold_ticket_items),
    items,
    nextOperatorStep:
      typeof summary.next_operator_step === "string"
        ? summary.next_operator_step
        : null,
    readyItems: items.filter((item) => Boolean(item.requestBody)).length,
    totalItems: readNumberField(summary.total_items) || items.length,
  };
}

function readSupportTicketFinalHandoffItem(
  value: unknown,
): SupportTicketFinalHandoffItem | null {
  const record = isRecord(value) ? value : null;

  if (!record) {
    return null;
  }

  const finalHandoff = isRecord(record.final_handoff)
    ? record.final_handoff
    : {};
  const ticketAction = finalHandoff.ticket_action;

  if (ticketAction !== "close_ticket" && ticketAction !== "hold_ticket") {
    return null;
  }

  const request = isRecord(record.ticket_state_apply_request)
    ? record.ticket_state_apply_request
    : {};
  const body = isRecord(request.body) ? request.body : null;

  return {
    closeTicketAllowed: finalHandoff.close_ticket_allowed === true,
    evidenceHrefs: readStringArray(finalHandoff.evidence_hrefs),
    finalTicketDecision: ticketAction,
    nextOperatorStep:
      typeof finalHandoff.next_operator_step === "string"
        ? finalHandoff.next_operator_step
        : typeof record.next_operator_step === "string"
          ? record.next_operator_step
          : null,
    operatorNote:
      typeof finalHandoff.operator_note === "string"
        ? finalHandoff.operator_note
        : null,
    rank: readNumberField(record.rank),
    requestBody: body,
    requestHref: typeof request.href === "string" ? request.href : null,
    requestMethod: typeof request.method === "string" ? request.method : null,
    sourceBatchIds: readStringArray(finalHandoff.source_batch_ids),
    sourceChildReceiptIds: readStringArray(
      finalHandoff.source_child_receipt_ids,
    ),
  };
}

function readSupportTicketFinalHandoffApplyResult(
  decision: "close_ticket" | "hold_ticket",
  payload: unknown,
): SupportTicketFinalHandoffApplyResult {
  const record = isRecord(payload) ? payload : {};
  const durableEntries = Array.isArray(record.durable_closeout_log_entries)
    ? record.durable_closeout_log_entries.filter(isRecord)
    : [];

  return {
    appliedStatus:
      typeof record.applied_status === "string" ? record.applied_status : null,
    blockedReasons: readStringArray(record.blocked_reasons),
    closeoutReceiptHrefs: durableEntries
      .map((entry) => entry.closeout_receipt_href)
      .filter((href): href is string => typeof href === "string"),
    decision,
    durableEntryIds: durableEntries
      .map((entry) => entry.id)
      .filter((id): id is string => typeof id === "string"),
    receiptId: typeof record.id === "string" ? record.id : null,
    ticketState:
      typeof record.ticket_state === "string" ? record.ticket_state : null,
  };
}

function readSupportTicketFinalTimelineAttachmentCoverageResult(
  payload: unknown,
): SupportTicketFinalTimelineAttachmentCoverageResult {
  const record = isRecord(payload) ? payload : {};
  const durableEntries = Array.isArray(record.durable_closeout_log_entries)
    ? record.durable_closeout_log_entries.filter(isRecord)
    : [];

  return {
    appliedStatus:
      typeof record.applied_status === "string" ? record.applied_status : null,
    blockedReasons: readStringArray(record.blocked_reasons),
    durableEntryHrefs: durableEntries
      .map((entry) => entry.href)
      .filter((href): href is string => typeof href === "string"),
    durableEntryIds: durableEntries
      .map((entry) => entry.id)
      .filter((id): id is string => typeof id === "string"),
    finalHandoffReceiptId:
      typeof record.final_handoff_receipt_id === "string"
        ? record.final_handoff_receipt_id
        : null,
    missingAttachmentHrefs: readStringArray(record.missing_attachment_hrefs),
    receiptId: typeof record.id === "string" ? record.id : null,
    requiredAttachmentHrefs: readStringArray(record.required_attachment_hrefs),
    verifiedAttachmentHrefs: readStringArray(record.verified_attachment_hrefs),
  };
}

function readSupportTicketFinalTimelinePack(
  payload: unknown,
  loadedView: string,
): SupportTicketFinalTimelinePack | null {
  if (
    !isRecord(payload) ||
    payload.object !== "billing.support_ticket_final_timeline"
  ) {
    return null;
  }

  const summary = isRecord(payload.summary) ? payload.summary : {};
  const filters = isRecord(payload.filters) ? payload.filters : {};
  const drilldownViews = isRecord(payload.drilldown_views)
    ? payload.drilldown_views
    : {};
  const events = Array.isArray(payload.timeline_events)
    ? payload.timeline_events
        .map(readSupportTicketFinalTimelineEvent)
        .filter((event): event is SupportTicketFinalTimelineEvent =>
          Boolean(event),
        )
    : [];

  return {
    drilldownViews: {
      receiptHrefs: Array.isArray(drilldownViews.receipt_hrefs)
        ? drilldownViews.receipt_hrefs
            .map(readSupportTicketFinalTimelineReceiptDrilldown)
            .filter(
              (
                drilldown,
              ): drilldown is SupportTicketFinalTimelineReceiptDrilldown =>
                Boolean(drilldown),
            )
        : [],
    },
    events,
    filters: {
      appliedStatus:
        typeof filters.applied_status === "string"
          ? filters.applied_status
          : "all",
      finalHandoffReceiptId:
        typeof filters.final_handoff_receipt_id === "string"
          ? filters.final_handoff_receipt_id
          : "all",
      finalTicketDecision:
        typeof filters.final_ticket_decision === "string"
          ? filters.final_ticket_decision
          : "all",
      finalTicketState:
        typeof filters.final_ticket_state === "string"
          ? filters.final_ticket_state
          : "all",
      replayHandoffDecision:
        typeof filters.replay_handoff_decision === "string"
          ? filters.replay_handoff_decision
          : "all",
    },
    loadedView,
    summary: {
      blockedEvents: readNumberField(summary.blocked_events),
      closeTicketEvents: readNumberField(summary.close_ticket_events),
      finalApplyEvents: readNumberField(summary.final_apply_events),
      heldOpenEvents: readNumberField(summary.held_open_events),
      totalEvents: readNumberField(summary.total_events) || events.length,
    },
  };
}

function readSupportTicketFinalAuditPack(
  payload: unknown,
): SupportTicketFinalAuditPack | null {
  if (
    !isRecord(payload) ||
    payload.object !== "billing.support_ticket_final_audit_pack"
  ) {
    return null;
  }

  const summary = isRecord(payload.summary) ? payload.summary : {};
  const auditItems = Array.isArray(payload.audit_items)
    ? payload.audit_items
        .map(readSupportTicketFinalAuditPackItem)
        .filter((item): item is SupportTicketFinalAuditPackItem =>
          Boolean(item),
        )
    : [];

  return {
    applyRequest: readSupportTicketFinalAuditGateApplyRequest(
      payload.ticket_closure_gate_apply_request,
    ),
    auditItems,
    closeReadyReceipts: readNumberField(summary.close_ready_receipts),
    externalTicketBulkResultGate: readSupportTicketExternalBulkResultGate(
      payload.external_ticket_bulk_handoff_result_gate,
    ),
    heldOpenReceipts: readNumberField(summary.held_open_receipts),
    missingCoverageReceipts: readNumberField(summary.missing_coverage_receipts),
    nextOperatorStep:
      typeof summary.next_operator_step === "string"
        ? summary.next_operator_step
        : null,
    ticketClosureGate: readSupportTicketFinalAuditTicketClosureGate(
      payload.ticket_closure_gate,
    ),
    totalReceipts: readNumberField(summary.total_receipts) || auditItems.length,
    verifiedCoverageReceipts: readNumberField(
      summary.verified_coverage_receipts,
    ),
  };
}

function readSupportTicketExternalBulkResultGate(
  value: unknown,
): SupportTicketExternalBulkResultGate {
  const record = isRecord(value) ? value : {};

  return {
    blockedEntries: readNumberField(record.blocked_result_entries),
    closeAllowed: record.close_allowed === true,
    closeoutLogHref:
      typeof record.closeout_log_href === "string"
        ? record.closeout_log_href
        : null,
    closedEntries: readNumberField(record.closed_ticket_entries),
    gateStatus:
      typeof record.gate_status === "string"
        ? record.gate_status
        : "not_recorded",
    heldOpenEntries: readNumberField(record.held_open_ticket_entries),
    holdRequired: record.hold_required === true,
    nextOperatorStep:
      typeof record.next_operator_step === "string"
        ? record.next_operator_step
        : null,
    recordedEntries: readNumberField(record.recorded_result_entries),
    repairRequired: record.repair_required === true,
    repairRequiredEntries: readNumberField(record.repair_required_entries),
    resultEntries: readNumberField(record.result_entries),
  };
}

function readSupportTicketFinalAuditGateApplyRequest(
  value: unknown,
): SupportTicketFinalAuditGateApplyRequest | null {
  const record = isRecord(value) ? value : null;

  if (!record) {
    return null;
  }

  return {
    body: isRecord(record.body) ? record.body : null,
    expectedReceiptStatus:
      typeof record.expected_receipt_status === "string"
        ? record.expected_receipt_status
        : null,
    href:
      typeof record.href === "string"
        ? record.href
        : "/api/billing/support-tickets",
    method: typeof record.method === "string" ? record.method : "POST",
    nextOperatorStep:
      typeof record.next_operator_step === "string"
        ? record.next_operator_step
        : null,
  };
}

function readSupportTicketFinalAuditTicketClosureGate(
  value: unknown,
): SupportTicketFinalAuditTicketClosureGate {
  const record = isRecord(value) ? value : {};

  return {
    closeAllowed: record.close_allowed === true,
    coverageRequired: record.coverage_required === true,
    failedConditions: readStringArray(record.failed_conditions),
    gateStatus:
      typeof record.gate_status === "string" ? record.gate_status : "empty",
    holdRequired: record.hold_required === true,
    nextOperatorStep:
      typeof record.next_operator_step === "string"
        ? record.next_operator_step
        : null,
    recommendedFinalTicketState:
      typeof record.recommended_final_ticket_state === "string"
        ? record.recommended_final_ticket_state
        : null,
    repairRequired: record.repair_required === true,
  };
}

function readSupportTicketFinalAuditGateApplyResult(
  payload: unknown,
): SupportTicketFinalAuditGateApplyResult {
  const record = isRecord(payload) ? payload : {};
  const durableEntries = Array.isArray(record.durable_closeout_log_entries)
    ? record.durable_closeout_log_entries.filter(isRecord)
    : [];
  const closureVerification = isRecord(record.ticket_closure_verification)
    ? record.ticket_closure_verification
    : {};
  const externalTicketActionPacket = isRecord(
    record.external_ticket_action_packet,
  )
    ? record.external_ticket_action_packet
    : null;

  return {
    appliedStatus:
      typeof record.applied_status === "string" ? record.applied_status : null,
    blockedReasons: readStringArray(record.blocked_reasons),
    closeTicketAllowed:
      typeof record.close_ticket_allowed === "boolean"
        ? record.close_ticket_allowed
        : null,
    closureVerification: {
      closeoutLogFilterHref:
        typeof closureVerification.closeout_log_filter_href === "string"
          ? closureVerification.closeout_log_filter_href
          : null,
      externalTicketAction:
        typeof closureVerification.external_ticket_action === "string"
          ? closureVerification.external_ticket_action
          : null,
      readyForExternalClose:
        typeof closureVerification.ready_for_external_close === "boolean"
          ? closureVerification.ready_for_external_close
          : null,
      requiredEvidenceHrefs: readStringArray(
        closureVerification.required_evidence_hrefs,
      ),
      verificationStatus:
        typeof closureVerification.verification_status === "string"
          ? closureVerification.verification_status
          : null,
    },
    externalTicketActionPacket: externalTicketActionPacket
      ? {
          action:
            typeof externalTicketActionPacket.action === "string"
              ? externalTicketActionPacket.action
              : null,
          allowed: externalTicketActionPacket.allowed === true,
          evidenceHrefs: readStringArray(
            externalTicketActionPacket.evidence_hrefs,
          ),
          noteTemplate:
            typeof externalTicketActionPacket.ticket_note_template === "string"
              ? externalTicketActionPacket.ticket_note_template
              : null,
          readyForExternalClose:
            externalTicketActionPacket.ready_for_external_close === true,
          ticketState:
            typeof externalTicketActionPacket.ticket_state === "string"
              ? externalTicketActionPacket.ticket_state
              : null,
          verificationStatus:
            typeof externalTicketActionPacket.verification_status === "string"
              ? externalTicketActionPacket.verification_status
              : null,
        }
      : null,
    durableEntryHrefs: durableEntries
      .map((entry) => entry.href)
      .filter((href): href is string => typeof href === "string"),
    durableEntryIds: durableEntries
      .map((entry) => entry.id)
      .filter((id): id is string => typeof id === "string"),
    evidenceHrefs: readStringArray(record.evidence_hrefs),
    gateStatus:
      typeof record.gate_status === "string" ? record.gate_status : null,
    nextOperatorStep:
      typeof record.next_operator_step === "string"
        ? record.next_operator_step
        : null,
    receiptId: typeof record.id === "string" ? record.id : null,
    ticketState:
      typeof record.ticket_state === "string" ? record.ticket_state : null,
  };
}

function readSupportTicketFinalAuditPackItem(
  value: unknown,
): SupportTicketFinalAuditPackItem | null {
  const record = isRecord(value) ? value : null;

  if (!record || typeof record.final_handoff_receipt_id !== "string") {
    return null;
  }

  return {
    attachmentPackHrefs: readStringArray(record.attachment_pack_hrefs),
    closeoutReady: record.closeout_ready === true,
    coverageReceiptHrefs: readStringArray(record.coverage_receipt_hrefs),
    coverageStatus:
      typeof record.coverage_status === "string"
        ? record.coverage_status
        : null,
    evidenceHrefs: readStringArray(record.evidence_hrefs),
    finalApplyEventCount: readNumberField(record.final_apply_event_count),
    finalHandoffReceiptId: record.final_handoff_receipt_id,
    finalTicketDecision:
      typeof record.final_ticket_decision === "string"
        ? record.final_ticket_decision
        : null,
    finalTicketState:
      typeof record.final_ticket_state === "string"
        ? record.final_ticket_state
        : null,
    nextOperatorStep:
      typeof record.next_operator_step === "string"
        ? record.next_operator_step
        : null,
    operatorDecision:
      typeof record.operator_decision === "string"
        ? record.operator_decision
        : null,
    replayHandoffEventCount: readNumberField(record.replay_handoff_event_count),
    timelineEventCount: readNumberField(record.timeline_event_count),
    timelineHrefs: readStringArray(record.timeline_hrefs),
  };
}

function readSupportTicketFinalTimelineReceiptDrilldown(
  value: unknown,
): SupportTicketFinalTimelineReceiptDrilldown | null {
  const record = isRecord(value) ? value : null;

  if (
    !record ||
    typeof record.final_handoff_receipt_id !== "string" ||
    typeof record.href !== "string"
  ) {
    return null;
  }

  return {
    attachmentCoverageRequestBody: isRecord(
      record.attachment_coverage_request_body,
    )
      ? record.attachment_coverage_request_body
      : null,
    attachmentPackCsvHref:
      typeof record.attachment_pack_csv_href === "string"
        ? record.attachment_pack_csv_href
        : null,
    attachmentPackHref:
      typeof record.attachment_pack_href === "string"
        ? record.attachment_pack_href
        : null,
    attachmentPackMarkdownHref:
      typeof record.attachment_pack_markdown_href === "string"
        ? record.attachment_pack_markdown_href
        : null,
    csvHref: typeof record.csv_href === "string" ? record.csv_href : null,
    eventCount: readNumberField(record.event_count),
    finalHandoffReceiptId: record.final_handoff_receipt_id,
    href: record.href,
    markdownHref:
      typeof record.markdown_href === "string" ? record.markdown_href : null,
  };
}

function readSupportTicketFinalTimelineEvent(
  value: unknown,
): SupportTicketFinalTimelineEvent | null {
  const record = isRecord(value) ? value : null;

  if (!record) {
    return null;
  }

  return {
    appliedStatus:
      typeof record.applied_status === "string" ? record.applied_status : null,
    closeoutReceiptHref:
      typeof record.closeout_receipt_href === "string"
        ? record.closeout_receipt_href
        : null,
    createdAt: typeof record.created_at === "string" ? record.created_at : null,
    evidenceHrefs: readStringArray(record.evidence_hrefs),
    finalHandoffReceiptId:
      typeof record.final_handoff_receipt_id === "string"
        ? record.final_handoff_receipt_id
        : null,
    finalTicketDecision:
      typeof record.final_ticket_decision === "string"
        ? record.final_ticket_decision
        : null,
    finalTicketState:
      typeof record.final_ticket_state === "string"
        ? record.final_ticket_state
        : null,
    id: typeof record.id === "string" ? record.id : "timeline-event",
    operatorNote:
      typeof record.operator_note === "string" ? record.operator_note : null,
    phase: typeof record.phase === "string" ? record.phase : null,
    replayHandoffDecision:
      typeof record.replay_handoff_decision === "string"
        ? record.replay_handoff_decision
        : null,
    sourceBatchId:
      typeof record.source_batch_id === "string"
        ? record.source_batch_id
        : null,
  };
}

function readSupportTicketReplayReceiptActionItem(
  value: unknown,
): SupportTicketReplayReceiptActionItem | null {
  const record = isRecord(value) ? value : null;

  if (
    !record ||
    (record.replay_handoff_decision !== "close_ticket" &&
      record.replay_handoff_decision !== "hold_ticket")
  ) {
    return null;
  }

  const request = isRecord(record.ticket_action_request)
    ? record.ticket_action_request
    : {};
  const body = isRecord(request.body) ? request.body : null;
  const persistedReceiptStatus = readSupportTicketReplayActionStatus(
    record.persisted_receipt_status,
  );

  return {
    actionStatus:
      typeof record.action_status === "string" ? record.action_status : null,
    evidenceHrefs: readStringArray(record.evidence_hrefs),
    executionReady: record.execution_ready === true,
    nextOperatorStep:
      typeof record.next_operator_step === "string"
        ? record.next_operator_step
        : null,
    operatorNote:
      typeof record.operator_note === "string" ? record.operator_note : null,
    persistedReceiptStatus,
    rank: readNumberField(record.rank),
    receiptCount: readNumberField(record.receipt_count),
    recommendedTicketAction:
      typeof record.recommended_ticket_action === "string"
        ? record.recommended_ticket_action
        : null,
    replayHandoffDecision: record.replay_handoff_decision,
    requestBody: body,
    requestHref: typeof request.href === "string" ? request.href : null,
    requestMethod: typeof request.method === "string" ? request.method : null,
    sourceBatchIds: readStringArray(record.source_batch_ids),
    sourceChildReceiptIds: readStringArray(record.source_child_receipt_ids),
  };
}

function readSupportTicketReplayActionStatus(
  value: unknown,
): SupportTicketReplayReceiptActionItem["persistedReceiptStatus"] {
  const record = isRecord(value) ? value : {};
  const latestAppliedStatus =
    record.latest_applied_status === "recorded" ||
    record.latest_applied_status === "blocked"
      ? record.latest_applied_status
      : "not_recorded";

  return {
    blockedReasons: readStringArray(record.blocked_reasons),
    closeTicketAllowedCount: readNumberField(record.close_ticket_allowed_count),
    durableCloseoutLogEntryIds: readStringArray(
      record.durable_closeout_log_entry_ids,
    ),
    durableEntryCount: readNumberField(record.durable_entry_count),
    lastRecordedAt:
      typeof record.last_recorded_at === "string"
        ? record.last_recorded_at
        : null,
    latestAppliedStatus,
    latestBlockedReceiptHref:
      typeof record.latest_blocked_receipt_href === "string"
        ? record.latest_blocked_receipt_href
        : null,
    latestReceiptHref:
      typeof record.latest_receipt_href === "string"
        ? record.latest_receipt_href
        : null,
    latestRecordedReceiptHref:
      typeof record.latest_recorded_receipt_href === "string"
        ? record.latest_recorded_receipt_href
        : null,
    nextOperatorStep:
      typeof record.next_operator_step === "string"
        ? record.next_operator_step
        : null,
    receiptHrefs: readStringArray(record.receipt_hrefs),
  };
}

function emptySupportTicketReplayReceiptActionPack(): SupportTicketReplayReceiptActionPack {
  return {
    blockedActions: 0,
    closeTicketActions: 0,
    durableReceiptEntries: 0,
    executionReadyActions: 0,
    holdTicketActions: 0,
    items: [],
    nextOperatorStep: null,
    persistedBlockedActions: 0,
    persistedNotRecordedActions: 0,
    persistedRecordedActions: 0,
    sourceBatchIds: [],
    sourceChildReceiptIds: [],
    totalActions: 0,
  };
}

function emptySupportTicketReplayReceiptActionItems(): Array<SupportTicketReplayReceiptActionItem> {
  return [
    emptySupportTicketReplayReceiptActionItem("close_ticket"),
    emptySupportTicketReplayReceiptActionItem("hold_ticket"),
  ];
}

function emptySupportTicketFinalHandoffPack(): SupportTicketFinalHandoffPack {
  return {
    closeTicketItems: 0,
    holdTicketItems: 0,
    items: [],
    nextOperatorStep: null,
    readyItems: 0,
    totalItems: 0,
  };
}

function emptySupportTicketFinalHandoffItems(): Array<SupportTicketFinalHandoffItem> {
  return [
    emptySupportTicketFinalHandoffItem("close_ticket"),
    emptySupportTicketFinalHandoffItem("hold_ticket"),
  ];
}

function emptySupportTicketFinalTimelinePack(): SupportTicketFinalTimelinePack {
  return {
    drilldownViews: {
      receiptHrefs: [],
    },
    events: [],
    filters: {
      appliedStatus: "all",
      finalHandoffReceiptId: "all",
      finalTicketDecision: "all",
      finalTicketState: "all",
      replayHandoffDecision: "all",
    },
    loadedView: "not_loaded",
    summary: {
      blockedEvents: 0,
      closeTicketEvents: 0,
      finalApplyEvents: 0,
      heldOpenEvents: 0,
      totalEvents: 0,
    },
  };
}

function emptySupportTicketFinalAuditPack(): SupportTicketFinalAuditPack {
  return {
    applyRequest: null,
    auditItems: [],
    closeReadyReceipts: 0,
    externalTicketBulkResultGate: {
      blockedEntries: 0,
      closeAllowed: false,
      closeoutLogHref: null,
      closedEntries: 0,
      gateStatus: "not_recorded",
      heldOpenEntries: 0,
      holdRequired: false,
      nextOperatorStep:
        "Process external ticket bulk handoff results before relying on external closeout state.",
      recordedEntries: 0,
      repairRequired: false,
      repairRequiredEntries: 0,
      resultEntries: 0,
    },
    heldOpenReceipts: 0,
    missingCoverageReceipts: 0,
    nextOperatorStep: null,
    ticketClosureGate: {
      closeAllowed: false,
      coverageRequired: false,
      failedConditions: ["no_final_receipts"],
      gateStatus: "empty",
      holdRequired: false,
      nextOperatorStep:
        "Apply support-ticket-final-handoff first, then regenerate the final audit pack.",
      recommendedFinalTicketState: "blocked",
      repairRequired: false,
    },
    totalReceipts: 0,
    verifiedCoverageReceipts: 0,
  };
}

function emptySupportTicketFinalAuditPackItems(): Array<SupportTicketFinalAuditPackItem> {
  return [
    {
      attachmentPackHrefs: [],
      closeoutReady: false,
      coverageReceiptHrefs: [],
      coverageStatus: null,
      evidenceHrefs: [],
      finalApplyEventCount: 0,
      finalHandoffReceiptId: "final-audit-empty",
      finalTicketDecision: null,
      finalTicketState: null,
      nextOperatorStep:
        "Load the final audit pack before closing, holding, or repairing a support ticket.",
      operatorDecision: null,
      replayHandoffEventCount: 0,
      timelineEventCount: 0,
      timelineHrefs: [],
    },
  ];
}

function emptySupportTicketFinalTimelineEvents(
  loadedView: string,
): Array<SupportTicketFinalTimelineEvent> {
  return [
    {
      appliedStatus: null,
      closeoutReceiptHref: null,
      createdAt: null,
      evidenceHrefs: [],
      finalHandoffReceiptId: null,
      finalTicketDecision: null,
      finalTicketState: null,
      id: `empty:${loadedView}`,
      operatorNote: "Load a final timeline view to inspect ticket events.",
      phase: loadedView,
      replayHandoffDecision: null,
      sourceBatchId: null,
    },
  ];
}

function emptySupportTicketFinalHandoffItem(
  decision: "close_ticket" | "hold_ticket",
): SupportTicketFinalHandoffItem {
  return {
    closeTicketAllowed: decision === "close_ticket",
    evidenceHrefs: [],
    finalTicketDecision: decision,
    nextOperatorStep:
      decision === "close_ticket"
        ? "Load final handoff before closing the support ticket."
        : "Load final handoff before holding the support ticket open.",
    operatorNote: null,
    rank: decision === "close_ticket" ? 1 : 2,
    requestBody: null,
    requestHref: "/api/billing/support-tickets",
    requestMethod: "POST",
    sourceBatchIds: [],
    sourceChildReceiptIds: [],
  };
}

function emptySupportTicketReplayReceiptActionItem(
  decision: "close_ticket" | "hold_ticket",
): SupportTicketReplayReceiptActionItem {
  return {
    actionStatus:
      decision === "close_ticket" ? "ready_to_close" : "hold_required",
    evidenceHrefs: [],
    executionReady: false,
    nextOperatorStep:
      decision === "close_ticket"
        ? "Load the action pack before closing the support ticket."
        : "Load the action pack before holding the support ticket.",
    operatorNote: null,
    persistedReceiptStatus: {
      blockedReasons: [],
      closeTicketAllowedCount: 0,
      durableCloseoutLogEntryIds: [],
      durableEntryCount: 0,
      lastRecordedAt: null,
      latestAppliedStatus: "not_recorded",
      latestBlockedReceiptHref: null,
      latestReceiptHref: null,
      latestRecordedReceiptHref: null,
      nextOperatorStep: null,
      receiptHrefs: [],
    },
    rank: decision === "close_ticket" ? 1 : 2,
    receiptCount: 0,
    recommendedTicketAction:
      decision === "close_ticket"
        ? "attach_receipts_and_close_ticket"
        : "attach_receipts_and_hold_ticket",
    replayHandoffDecision: decision,
    requestBody: null,
    requestHref: "/api/billing/support-tickets",
    requestMethod: "POST",
    sourceBatchIds: [],
    sourceChildReceiptIds: [],
  };
}

function buildSupportCloseoutBatchHistoryHandoff(
  row: SupportCloseoutBatchHistoryRow,
) {
  return [
    `batch_id=${row.batchId}`,
    `lead_decision=${row.leadDecision ?? "n/a"}`,
    `created_at=${row.createdAt ?? "n/a"}`,
    `requested_count=${row.requestedCount}`,
    `recorded_count=${row.recordedCount}`,
    `blocked_count=${row.blockedCount}`,
    `skipped_count=${row.skippedCount}`,
    `close_ticket_allowed_count=${row.closeTicketAllowedCount}`,
    `replay_audit_status=${row.replayAuditStatus ?? "n/a"}`,
    `replay_recorded_count=${row.replayRecordedCount}`,
    `replay_blocked_count=${row.replayBlockedCount}`,
    `replayed_source_receipt_ids=${row.replayedSourceReceiptIds.join(",") || "n/a"}`,
    `unresolved_blocked_receipt_ids=${row.unresolvedBlockedReceiptIds.join(",") || "n/a"}`,
    `selected_receipt_ids=${row.selectedReceiptIds.join(",") || "n/a"}`,
    `selected_action_log_ids=${row.selectedActionLogIds.join(",") || "n/a"}`,
    `child_receipt_ids=${row.childReceiptIds.join(",") || "n/a"}`,
    `child_receipt_hrefs=${row.childReceiptHrefs.join(",") || "n/a"}`,
    `evidence_hrefs=${row.evidenceHrefs.join(",") || "n/a"}`,
    `next_operator_step=${row.nextOperatorStep ?? "n/a"}`,
  ].join("\n");
}

function buildSupportTicketReplayReceiptEvidenceHandoff(input: {
  closeTicketHref: string;
  csvHref: string;
  evidencePackage: SupportTicketReplayReceiptEvidencePackage | null;
  holdTicketHref: string;
  jsonHref: string;
  markdownHref: string;
}) {
  const evidencePackage = input.evidencePackage;

  return [
    "support_ticket_replay_receipt_evidence=true",
    `json=${input.jsonHref}`,
    `markdown=${input.markdownHref}`,
    `csv=${input.csvHref}`,
    `close_ticket_receipts=${input.closeTicketHref}`,
    `hold_ticket_receipts=${input.holdTicketHref}`,
    `close_ticket_count=${evidencePackage?.closeTicketReceiptCount ?? 0}`,
    `hold_ticket_count=${evidencePackage?.holdTicketReceiptCount ?? 0}`,
    `source_batch_ids=${evidencePackage?.sourceBatchIds.join(",") || "n/a"}`,
    `source_child_receipt_ids=${evidencePackage?.sourceChildReceiptIds.join(",") || "n/a"}`,
    `next_operator_step=${evidencePackage?.closeTicketReceipts.nextOperatorStep ?? evidencePackage?.holdTicketReceipts.nextOperatorStep ?? "Load this package, attach close/hold receipt evidence, then close or hold the support ticket according to replay_handoff_decision."}`,
  ].join("\n");
}

function buildSupportTicketReplayReceiptActionHandoff(
  item: SupportTicketReplayReceiptActionItem,
) {
  return [
    "support_ticket_replay_receipt_action=true",
    `rank=${item.rank}`,
    `replay_handoff_decision=${item.replayHandoffDecision}`,
    `recommended_ticket_action=${item.recommendedTicketAction ?? "n/a"}`,
    `action_status=${item.actionStatus ?? "n/a"}`,
    `persisted_applied_status=${item.persistedReceiptStatus.latestAppliedStatus}`,
    `persisted_durable_entry_count=${item.persistedReceiptStatus.durableEntryCount}`,
    `persisted_latest_receipt_href=${item.persistedReceiptStatus.latestReceiptHref ?? "n/a"}`,
    `persisted_blocked_reasons=${item.persistedReceiptStatus.blockedReasons.join(",") || "n/a"}`,
    `execution_ready=${String(item.executionReady)}`,
    `receipt_count=${item.receiptCount}`,
    `source_batch_ids=${item.sourceBatchIds.join(",") || "n/a"}`,
    `source_child_receipt_ids=${item.sourceChildReceiptIds.join(",") || "n/a"}`,
    `evidence_hrefs=${item.evidenceHrefs.join(",") || "n/a"}`,
    `request=${item.requestMethod ?? "POST"} ${item.requestHref ?? "/api/billing/support-tickets"}`,
    `request_body=${JSON.stringify(item.requestBody ?? {})}`,
    `operator_note=${item.operatorNote ?? "n/a"}`,
    `next_operator_step=${item.nextOperatorStep ?? "Attach replay receipt evidence before updating the support ticket."}`,
  ].join("\n");
}

function buildSupportTicketFinalHandoffApplyHandoff(
  item: SupportTicketFinalHandoffItem,
) {
  return [
    "support_ticket_final_handoff_apply=true",
    `rank=${item.rank}`,
    `final_ticket_decision=${item.finalTicketDecision}`,
    `close_ticket_allowed=${String(item.closeTicketAllowed)}`,
    `source_batch_ids=${item.sourceBatchIds.join(",") || "n/a"}`,
    `source_child_receipt_ids=${item.sourceChildReceiptIds.join(",") || "n/a"}`,
    `evidence_hrefs=${item.evidenceHrefs.join(",") || "n/a"}`,
    `request=${item.requestMethod ?? "POST"} ${item.requestHref ?? "/api/billing/support-tickets"}`,
    `request_body=${JSON.stringify(item.requestBody ?? {})}`,
    `operator_note=${item.operatorNote ?? "n/a"}`,
    `next_operator_step=${item.nextOperatorStep ?? "Post this final handoff apply request, attach the receipt, then close or hold the support ticket."}`,
  ].join("\n");
}

function buildSupportTicketFinalAuditPackHandoff(
  item: SupportTicketFinalAuditPackItem,
  ticketClosureGate: SupportTicketFinalAuditTicketClosureGate,
) {
  return [
    "support_ticket_final_audit_pack=true",
    `ticket_closure_gate_status=${ticketClosureGate.gateStatus}`,
    `ticket_closure_close_allowed=${String(ticketClosureGate.closeAllowed)}`,
    `ticket_closure_recommended_final_ticket_state=${ticketClosureGate.recommendedFinalTicketState ?? "n/a"}`,
    `ticket_closure_failed_conditions=${ticketClosureGate.failedConditions.join(",") || "none"}`,
    `final_handoff_receipt_id=${item.finalHandoffReceiptId}`,
    `coverage_status=${item.coverageStatus ?? "n/a"}`,
    `closeout_ready=${String(item.closeoutReady)}`,
    `operator_decision=${item.operatorDecision ?? "n/a"}`,
    `final_ticket_decision=${item.finalTicketDecision ?? "n/a"}`,
    `final_ticket_state=${item.finalTicketState ?? "n/a"}`,
    `timeline_event_count=${item.timelineEventCount}`,
    `final_apply_event_count=${item.finalApplyEventCount}`,
    `replay_handoff_event_count=${item.replayHandoffEventCount}`,
    `timeline_hrefs=${item.timelineHrefs.join(",") || "n/a"}`,
    `attachment_pack_hrefs=${item.attachmentPackHrefs.join(",") || "n/a"}`,
    `coverage_receipt_hrefs=${item.coverageReceiptHrefs.join(",") || "n/a"}`,
    `evidence_hrefs=${item.evidenceHrefs.join(",") || "n/a"}`,
    `next_operator_step=${item.nextOperatorStep ?? "Attach this audit evidence before closing, holding, or repairing the support ticket."}`,
  ].join("\n");
}

function buildSupportCloseoutLogReplayHandoff(input: {
  blockedTicketHref: string;
  closeTicketHref: string;
  csvHref: string;
  finalTicketState: string;
  holdTicketHref: string;
  jsonHref: string;
  markdownHref: string;
  replayHandoffDecision: string;
}) {
  return [
    "support_closeout_log_replay_handoff_filter=true",
    `replay_handoff_decision=${input.replayHandoffDecision}`,
    `final_ticket_state=${input.finalTicketState}`,
    `json=${input.jsonHref}`,
    `markdown=${input.markdownHref}`,
    `csv=${input.csvHref}`,
    `close_ticket_receipts=${input.closeTicketHref}`,
    `hold_ticket_receipts=${input.holdTicketHref}`,
    `blocked_final_handoff_receipts=${input.blockedTicketHref}`,
    "next_operator_step=Load the selected decision view, attach source_batch_id and source_child_receipt_ids evidence, then close or hold the support ticket according to replay_handoff_decision.",
  ].join("\n");
}

function buildSupportCloseoutBatchHistoryOperatorHandoff(input: {
  batchHistoryCsvHref: string;
  batchHistoryHref: string;
  batchHistoryMarkdownHref: string;
  mixedReplayHref: string;
  replayedRecordedHref: string;
  unresolvedBlockedHref: string;
}) {
  return [
    "object=billing.support_ticket_closeout_replay_handoff",
    `batch_history_href=${input.batchHistoryHref}`,
    `batch_history_markdown_href=${input.batchHistoryMarkdownHref}`,
    `batch_history_csv_href=${input.batchHistoryCsvHref}`,
    `replayed_recorded_href=${input.replayedRecordedHref}`,
    `unresolved_blocked_href=${input.unresolvedBlockedHref}`,
    `mixed_replay_href=${input.mixedReplayHref}`,
    "close_allowed_when=replayed_recorded",
    "hold_required_when=mixed_replay,unresolved_blocked",
    "required_evidence_fields=batch_id,replay_audit_status,replay_recorded_count,replay_blocked_count,replayed_source_receipt_ids,unresolved_blocked_receipt_ids,child_receipt_ids,child_receipt_hrefs,action_log_hrefs,next_operator_step",
    "operator_step=Close only after replayed_recorded rows show no unresolved_blocked_receipt_ids.",
    "operator_step=Hold unresolved_blocked and mixed_replay rows with child receipt evidence attached.",
  ].join("\n");
}

function buildSupportCloseoutBatchHistoryReplayRequest(
  row: SupportCloseoutBatchHistoryRow,
  historyHref: string,
) {
  const actionLogId = row.selectedActionLogIds[0];

  if (!actionLogId) {
    return null;
  }

  const closeoutStatus = readBatchReplayCloseoutStatus(row);
  const closeoutAction =
    closeoutStatus === "missing_audit_verification"
      ? "attach_audit_verification"
      : closeoutStatus === "dry_run_only"
        ? "rerun_apply"
        : "attach_evidence";
  const evidenceHrefs = uniqueStringValues([
    ...row.evidenceHrefs,
    ...row.childReceiptHrefs,
    historyHref,
  ]);

  return {
    actionLogId,
    closeoutAction,
    closeoutStatus,
    evidenceHrefs,
    body: {
      action: "apply_closeout_action",
      action_log_id: actionLogId,
      closeout_action: closeoutAction,
      closeout_status: closeoutStatus,
      evidence_hrefs: evidenceHrefs,
      operator_note: `Replay blocked batch history row ${row.batchId} from Support batch history.`,
      source_batch_id: row.batchId,
      source_child_receipt_ids: row.childReceiptIds,
    },
  };
}

function readBatchReplayCloseoutStatus(row: SupportCloseoutBatchHistoryRow) {
  if (row.childCloseoutStatuses.includes("missing_audit_verification")) {
    return "missing_audit_verification";
  }

  if (row.childCloseoutStatuses.includes("dry_run_only")) {
    return "dry_run_only";
  }

  return "missing_required_evidence";
}

function buildSupportCloseoutBatchHistoryReplayHandoff(
  result: SupportCloseoutBatchHistoryReplayResult,
) {
  return [
    `status=${result.status}`,
    `action_log_id=${result.actionLogId}`,
    `closeout_action=${result.closeoutAction}`,
    `closeout_status=${result.closeoutStatus}`,
    `applied_status=${result.appliedStatus ?? "n/a"}`,
    `closeout_receipt_id=${result.closeoutReceiptId ?? "n/a"}`,
    `closeout_receipt_href=${result.closeoutReceiptHref ?? "n/a"}`,
    `blocked_reasons=${result.blockedReasons.join("; ") || "n/a"}`,
    `evidence_hrefs=${result.evidenceHrefs.join(",") || "n/a"}`,
  ].join("\n");
}

function buildSupportCloseoutReplayHandoffResult(
  result: SupportCloseoutReplayHandoffResult,
) {
  return [
    `status=${result.status}`,
    `source_batch_id=${result.sourceBatchId}`,
    `receipt_id=${result.receiptId ?? "n/a"}`,
    `applied_status=${result.appliedStatus ?? "n/a"}`,
    `closeout_decision=${result.closeoutDecision ?? "n/a"}`,
    `replay_audit_status=${result.replayAuditStatus ?? "n/a"}`,
    `durable_entry_ids=${result.durableEntryIds.join(",") || "n/a"}`,
    `durable_entry_hrefs=${result.durableEntryHrefs.join(",") || "n/a"}`,
    `blocked_reasons=${result.blockedReasons.join("; ") || "n/a"}`,
  ].join("\n");
}

function uniqueStringValues(values: Array<string>) {
  return Array.from(new Set(values.filter(Boolean)));
}

function buildCloseoutPostReconciliationHref(input: {
  appliedStatus: string;
  closeoutStatus: string;
}) {
  const search = new URLSearchParams({
    applied_status: input.appliedStatus,
    category: "api_key_risk",
    closeout_status: input.closeoutStatus,
    format: "support-closeout-reconciliation",
    limit: "50",
    severity: "warning",
    support_action: "review_budget",
  });

  return `/api/billing/support-tickets?${search.toString()}`;
}

function buildCloseoutPostRowsHref() {
  const search = new URLSearchParams({
    category: "api_key_risk",
    format: "support-closeout-reconciliation",
    limit: "50",
    severity: "warning",
    support_action: "review_budget",
  });

  return `/api/billing/support-tickets?${search.toString()}`;
}

function readReconciliationStatus(payload: unknown, receiptId: string | null) {
  if (!payload || typeof payload !== "object" || !("entries" in payload)) {
    return null;
  }

  const entries = (payload as { entries?: unknown }).entries;

  if (!Array.isArray(entries)) {
    return null;
  }

  const entry = receiptId
    ? entries.find(
        (candidate) =>
          candidate &&
          typeof candidate === "object" &&
          "closeout_receipt_id" in candidate &&
          candidate.closeout_receipt_id === receiptId,
      )
    : entries[0];

  if (
    entry &&
    typeof entry === "object" &&
    "reconciliation_status" in entry &&
    typeof entry.reconciliation_status === "string"
  ) {
    return entry.reconciliation_status;
  }

  return null;
}

function readCloseoutReconciliationRows(
  payload: unknown,
): Array<SupportCloseoutReconciliationRow> {
  if (!payload || typeof payload !== "object" || !("entries" in payload)) {
    return [];
  }

  const entries = (payload as { entries?: unknown }).entries;

  if (!Array.isArray(entries)) {
    return [];
  }

  return entries.flatMap((entry) => {
    if (!entry || typeof entry !== "object") {
      return [];
    }

    const record = entry as Record<string, unknown>;
    const actionLogId =
      typeof record.action_log_id === "string" ? record.action_log_id : null;
    const reconciliationStatus =
      typeof record.reconciliation_status === "string"
        ? record.reconciliation_status
        : null;

    if (!actionLogId || !reconciliationStatus) {
      return [];
    }

    const evidenceHrefs = Array.isArray(record.evidence_hrefs)
      ? record.evidence_hrefs.filter(
          (href): href is string => typeof href === "string",
        )
      : [];
    const closeoutStatus =
      typeof record.closeout_status === "string"
        ? record.closeout_status
        : reconciliationStatus === "blocked_needs_replay"
          ? "missing_required_evidence"
          : "ready_to_close";
    const closeoutAction =
      typeof record.closeout_action === "string"
        ? record.closeout_action
        : reconciliationStatus === "blocked_needs_replay"
          ? "attach_evidence"
          : "close_ticket";

    return [
      {
        actionLogHref:
          typeof record.action_log_href === "string"
            ? record.action_log_href
            : null,
        actionLogId,
        closeoutAction,
        closeoutReceiptHref:
          typeof record.closeout_receipt_href === "string"
            ? record.closeout_receipt_href
            : null,
        closeoutReceiptId:
          typeof record.closeout_receipt_id === "string"
            ? record.closeout_receipt_id
            : null,
        closeoutStatus,
        closeTicketAllowed:
          typeof record.close_ticket_allowed === "boolean"
            ? record.close_ticket_allowed
            : null,
        evidenceHrefs,
        id:
          typeof record.id === "string"
            ? record.id
            : `${actionLogId}:${reconciliationStatus}`,
        nextOperatorStep:
          typeof record.next_operator_step === "string"
            ? record.next_operator_step
            : isRecord(record.execution_control) &&
                typeof record.execution_control.next_operator_step === "string"
              ? record.execution_control.next_operator_step
              : null,
        operatorDecision:
          typeof record.operator_decision === "string"
            ? record.operator_decision
            : reconciliationStatus,
        reconciliationStatus,
      },
    ];
  });
}

function readSupportCloseoutReconciliationGateEvaluation(
  payload: unknown,
): SupportCloseoutReconciliationGateEvaluation | null {
  if (!isRecord(payload) || !isRecord(payload.verification_gate_evaluation)) {
    return null;
  }

  const gate = payload.verification_gate_evaluation;

  return {
    failedConditions: readStringArray(gate.failed_conditions),
    failedStatus:
      typeof gate.failed_status === "string" ? gate.failed_status : null,
    nextOperatorStep:
      typeof gate.next_operator_step === "string"
        ? gate.next_operator_step
        : null,
    passCondition:
      typeof gate.pass_condition === "string" ? gate.pass_condition : null,
    passed: typeof gate.passed === "boolean" ? gate.passed : null,
    passedStatus:
      typeof gate.passed_status === "string" ? gate.passed_status : null,
    readyToVerify:
      typeof gate.ready_to_verify === "boolean" ? gate.ready_to_verify : null,
  };
}

function findRefreshedCloseoutRow(input: {
  actionLogId: string;
  receiptId: string | null;
  rows: Array<SupportCloseoutReconciliationRow>;
}) {
  return (
    (input.receiptId
      ? input.rows.find((row) => row.closeoutReceiptId === input.receiptId)
      : null) ??
    input.rows.find((row) => row.actionLogId === input.actionLogId) ??
    null
  );
}

function buildCloseTicketHandoff(input: {
  actionLogHref: string | null;
  actionLogId: string;
  blockedReasons: Array<string>;
  closeoutReceiptHref: string | null;
  closeoutReceiptId: string | null;
  closeTicketAllowed: boolean | null;
  evidenceHrefs: Array<string>;
  nextOperatorStep: string | null;
  operatorDecision: string | null;
  reconciliationHref: string;
  reconciliationStatus: string | null;
}) {
  const lines = [
    "WheelRouter support closeout handoff",
    `action_log_id: ${input.actionLogId}`,
    `closeout_receipt_id: ${input.closeoutReceiptId ?? "n/a"}`,
    `reconciliation_status: ${input.reconciliationStatus ?? "n/a"}`,
    `operator_decision: ${input.operatorDecision ?? "n/a"}`,
    `close_ticket_allowed: ${String(input.closeTicketAllowed)}`,
    `closeout_receipt_href: ${input.closeoutReceiptHref ?? "n/a"}`,
    `action_log_href: ${input.actionLogHref ?? "n/a"}`,
    `reconciliation_href: ${input.reconciliationHref}`,
  ];

  if (input.evidenceHrefs.length > 0) {
    lines.push("evidence_hrefs:");
    lines.push(...input.evidenceHrefs.map((href) => `- ${href}`));
  }

  if (input.blockedReasons.length > 0) {
    lines.push("blocked_reasons:");
    lines.push(...input.blockedReasons.map((reason) => `- ${reason}`));
  }

  if (input.nextOperatorStep) {
    lines.push(`next_operator_step: ${input.nextOperatorStep}`);
  }

  return lines.join("\n");
}

function readApiMessage(payload: unknown) {
  if (!payload || typeof payload !== "object") {
    return null;
  }

  const record = payload as Record<string, unknown>;

  return typeof record.message === "string" ? record.message : null;
}

function readApiKeyRetryOutcomeRows(
  payload: unknown,
): Array<SupportApiKeyRetryOutcomeRow> {
  if (!isRecord(payload) || !Array.isArray(payload.entries)) {
    return [];
  }

  return payload.entries.flatMap((entry) => {
    if (!isRecord(entry)) {
      return [];
    }

    const id = typeof entry.id === "string" ? entry.id : null;

    if (!id) {
      return [];
    }

    const retryGuidance = isRecord(entry.retry_guidance)
      ? entry.retry_guidance
      : null;
    const actionLogHref = buildApiKeyRetryOutcomeActionLogHref({
      actionLogId: id,
      format: "support-action-log",
    });

    return [
      {
        actionLogHref,
        applyStatus:
          typeof entry.apply_status === "string" ? entry.apply_status : null,
        createdAt:
          typeof entry.created_at === "string" ? entry.created_at : null,
        evidenceHrefs: readStringArray(entry.evidence_hrefs),
        id,
        nextOperatorStep:
          isRecord(entry.closeout_action) &&
          typeof entry.closeout_action.next_operator_step === "string"
            ? entry.closeout_action.next_operator_step
            : null,
        operatorSteps: retryGuidance
          ? readStringArray(retryGuidance.operator_steps)
          : [],
        queueName:
          typeof entry.queue_name === "string" ? entry.queue_name : null,
        retryAllowed:
          retryGuidance && typeof retryGuidance.retry_allowed === "boolean"
            ? retryGuidance.retry_allowed
            : false,
        retryEndpoint:
          retryGuidance && typeof retryGuidance.retry_endpoint === "string"
            ? retryGuidance.retry_endpoint
            : null,
        retryRecommendedAction:
          retryGuidance && typeof retryGuidance.recommended_action === "string"
            ? retryGuidance.recommended_action
            : null,
        userMessage:
          retryGuidance && typeof retryGuidance.user_message === "string"
            ? retryGuidance.user_message
            : null,
      },
    ];
  });
}

function readApiKeyModelsProbeCloseoutRows(
  payload: unknown,
): Array<SupportApiKeyModelsProbeCloseoutRow> {
  if (!isRecord(payload) || !Array.isArray(payload.entries)) {
    return [];
  }

  return payload.entries.flatMap((entry) => {
    if (!isRecord(entry)) {
      return [];
    }

    const id = typeof entry.id === "string" ? entry.id : null;

    if (!id) {
      return [];
    }

    const closeoutReadiness = isRecord(entry.closeout_readiness)
      ? entry.closeout_readiness
      : null;
    const receipt = isRecord(entry.receipt) ? entry.receipt : null;
    const probeReceipt =
      receipt && isRecord(receipt.probe_receipt) ? receipt.probe_receipt : null;
    const closeoutAction = readApiKeyRetryOutcomeCloseoutAction(
      entry.closeout_action,
    );
    const closeoutStatus =
      closeoutReadiness && typeof closeoutReadiness.status === "string"
        ? closeoutReadiness.status
        : null;
    const actionLogHref = buildApiKeyModelsProbeCloseoutHref({
      actionLogId: id,
      closeoutStatus,
      format: "support-action-log",
    });

    return [
      {
        actionLogHref,
        closeTicketAllowed:
          closeoutReadiness &&
          typeof closeoutReadiness.close_ticket_allowed === "boolean"
            ? closeoutReadiness.close_ticket_allowed
            : null,
        closeoutAction,
        closeoutStatus,
        createdAt:
          typeof entry.created_at === "string" ? entry.created_at : null,
        evidenceHrefs: readStringArray(entry.evidence_hrefs),
        id,
        nextOperatorStep:
          closeoutAction && typeof closeoutAction.nextOperatorStep === "string"
            ? closeoutAction.nextOperatorStep
            : null,
        probeOk:
          probeReceipt && typeof probeReceipt.ok === "boolean"
            ? probeReceipt.ok
            : null,
        probeStatus:
          probeReceipt && typeof probeReceipt.status === "number"
            ? probeReceipt.status
            : null,
      },
    ];
  });
}

function readApiKeyAuthenticatedSmokeCloseoutRows(
  payload: unknown,
): Array<SupportApiKeyAuthenticatedSmokeCloseoutRow> {
  if (!isRecord(payload) || !Array.isArray(payload.entries)) {
    return [];
  }

  return payload.entries.flatMap((entry) => {
    if (!isRecord(entry)) {
      return [];
    }

    const id = typeof entry.id === "string" ? entry.id : null;

    if (!id) {
      return [];
    }

    const closeoutReadiness = isRecord(entry.closeout_readiness)
      ? entry.closeout_readiness
      : null;
    const receipt = isRecord(entry.receipt) ? entry.receipt : null;
    const smokeContract =
      receipt && isRecord(receipt.smoke_contract)
        ? receipt.smoke_contract
        : null;
    const smokeSanitization =
      receipt && isRecord(receipt.smoke_result_sanitization)
        ? receipt.smoke_result_sanitization
        : null;
    const closeoutAction = readApiKeyRetryOutcomeCloseoutAction(
      entry.closeout_action,
    );
    const closeoutStatus =
      closeoutReadiness && typeof closeoutReadiness.status === "string"
        ? closeoutReadiness.status
        : null;
    const actionLogHref = buildApiKeyAuthenticatedSmokeCloseoutHref({
      actionLogId: id,
      closeoutStatus,
      format: "support-action-log",
    });

    return [
      {
        actionLogHref,
        closeTicketAllowed:
          closeoutReadiness &&
          typeof closeoutReadiness.close_ticket_allowed === "boolean"
            ? closeoutReadiness.close_ticket_allowed
            : null,
        closeoutAction,
        closeoutStatus,
        createdAt:
          typeof entry.created_at === "string" ? entry.created_at : null,
        evidenceHrefs: readStringArray(entry.evidence_hrefs),
        id,
        missingSteps: smokeContract
          ? readStringArray(smokeContract.missing_steps)
          : [],
        nextOperatorStep:
          closeoutAction && typeof closeoutAction.nextOperatorStep === "string"
            ? closeoutAction.nextOperatorStep
            : null,
        redactedFieldPaths: smokeSanitization
          ? readStringArray(smokeSanitization.redacted_field_paths)
          : [],
        smokeStatus:
          receipt && typeof receipt.smoke_status === "string"
            ? receipt.smoke_status
            : null,
      },
    ];
  });
}

function readApiKeyAuthenticatedSmokeRedactionReviewPack(
  payload: unknown,
): SupportApiKeyAuthenticatedSmokeRedactionReviewPack {
  const record = isRecord(payload) ? payload : {};
  const summary = isRecord(record.summary) ? record.summary : {};
  const exportHrefs = isRecord(record.export_hrefs) ? record.export_hrefs : {};
  const batchRequest = isRecord(record.closeout_batch_request)
    ? record.closeout_batch_request
    : null;
  const followupExportHrefs =
    batchRequest && isRecord(batchRequest.required_followup_export_hrefs)
      ? batchRequest.required_followup_export_hrefs
      : {};
  const postBatchExpectation =
    batchRequest && isRecord(batchRequest.post_batch_reconciliation_expectation)
      ? batchRequest.post_batch_reconciliation_expectation
      : null;
  const postBatchHandoff = isRecord(record.post_batch_handoff)
    ? record.post_batch_handoff
    : null;
  const postBatchHandoffVerificationRequest =
    postBatchHandoff && isRecord(postBatchHandoff.verification_request)
      ? postBatchHandoff.verification_request
      : null;
  const postBatchHandoffExpectedSummary =
    postBatchHandoffVerificationRequest &&
    isRecord(postBatchHandoffVerificationRequest.expected_summary)
      ? postBatchHandoffVerificationRequest.expected_summary
      : {};
  const postBatchHandoffVerificationGate =
    postBatchHandoff && isRecord(postBatchHandoff.verification_gate)
      ? postBatchHandoff.verification_gate
      : null;
  const postBatchHandoffGateSummaryMatch =
    postBatchHandoffVerificationGate &&
    isRecord(postBatchHandoffVerificationGate.required_summary_match)
      ? postBatchHandoffVerificationGate.required_summary_match
      : {};

  return {
    closeoutBatchRequest: batchRequest
      ? {
          body: isRecord(batchRequest.body_template)
            ? batchRequest.body_template
            : null,
          followupExportHrefs: {
            closeoutLog:
              typeof followupExportHrefs.closeout_log === "string"
                ? followupExportHrefs.closeout_log
                : null,
            closeoutReconciliation:
              typeof followupExportHrefs.closeout_reconciliation === "string"
                ? followupExportHrefs.closeout_reconciliation
                : null,
            redactionReview:
              typeof followupExportHrefs.support_action_log_redaction_review ===
              "string"
                ? followupExportHrefs.support_action_log_redaction_review
                : null,
          },
          nextOperatorStep:
            typeof batchRequest.next_operator_step === "string"
              ? batchRequest.next_operator_step
              : null,
          postBatchReconciliationExpectation: postBatchExpectation
            ? {
                expectedAuditGapCount: readNumberField(
                  postBatchExpectation.expected_audit_gap_count,
                ),
                expectedCloseReadyCount: readNumberField(
                  postBatchExpectation.expected_close_ready_count,
                ),
                expectedEvidenceGapCount: readNumberField(
                  postBatchExpectation.expected_evidence_gap_count,
                ),
                expectedOperatorDecision:
                  typeof postBatchExpectation.expected_operator_decision ===
                  "string"
                    ? postBatchExpectation.expected_operator_decision
                    : null,
                expectedReconciliationStatus:
                  typeof postBatchExpectation.expected_reconciliation_status ===
                  "string"
                    ? postBatchExpectation.expected_reconciliation_status
                    : null,
                expectedReplayBlockedCount: readNumberField(
                  postBatchExpectation.expected_replay_blocked_count,
                ),
                nextOperatorStep:
                  typeof postBatchExpectation.next_operator_step === "string"
                    ? postBatchExpectation.next_operator_step
                    : null,
                requiredSummaryFields: readStringArray(
                  postBatchExpectation.required_summary_fields,
                ),
                selectedActionLogIds: readStringArray(
                  postBatchExpectation.selected_action_log_ids,
                ),
                verificationHref:
                  typeof postBatchExpectation.verification_href === "string"
                    ? postBatchExpectation.verification_href
                    : null,
              }
            : null,
          postBatchHandoff: postBatchHandoff
            ? {
                expectedAuditGapCount: readNumberField(
                  postBatchHandoff.expected_audit_gap_count,
                ),
                expectedCloseReadyCount: readNumberField(
                  postBatchHandoff.expected_close_ready_count,
                ),
                expectedEvidenceGapCount: readNumberField(
                  postBatchHandoff.expected_evidence_gap_count,
                ),
                expectedReplayBlockedCount: readNumberField(
                  postBatchHandoff.expected_replay_blocked_count,
                ),
                handoffText:
                  typeof postBatchHandoff.handoff_text === "string"
                    ? postBatchHandoff.handoff_text
                    : null,
                nextOperatorStep:
                  typeof postBatchHandoff.next_operator_step === "string"
                    ? postBatchHandoff.next_operator_step
                    : null,
                selectedActionLogIds: readStringArray(
                  postBatchHandoff.selected_action_log_ids,
                ),
                verificationRequest: postBatchHandoffVerificationRequest
                  ? {
                      expectedSummary: {
                        auditAttachmentRequired: readNumberField(
                          postBatchHandoffExpectedSummary.audit_attachment_required,
                        ),
                        blockedNeedsReplay: readNumberField(
                          postBatchHandoffExpectedSummary.blocked_needs_replay,
                        ),
                        closeReady: readNumberField(
                          postBatchHandoffExpectedSummary.close_ready,
                        ),
                        evidenceAttachmentRequired: readNumberField(
                          postBatchHandoffExpectedSummary.evidence_attachment_required,
                        ),
                      },
                      href:
                        typeof postBatchHandoffVerificationRequest.href ===
                        "string"
                          ? postBatchHandoffVerificationRequest.href
                          : null,
                      method:
                        typeof postBatchHandoffVerificationRequest.method ===
                        "string"
                          ? postBatchHandoffVerificationRequest.method
                          : null,
                    }
                  : null,
                verificationHref:
                  typeof postBatchHandoff.verification_href === "string"
                    ? postBatchHandoff.verification_href
                    : null,
                verificationGate: postBatchHandoffVerificationGate
                  ? {
                      failedStatus:
                        typeof postBatchHandoffVerificationGate.failed_status ===
                        "string"
                          ? postBatchHandoffVerificationGate.failed_status
                          : null,
                      failureConditions: readStringArray(
                        postBatchHandoffVerificationGate.failure_conditions,
                      ),
                      passCondition:
                        typeof postBatchHandoffVerificationGate.pass_condition ===
                        "string"
                          ? postBatchHandoffVerificationGate.pass_condition
                          : null,
                      passedStatus:
                        typeof postBatchHandoffVerificationGate.passed_status ===
                        "string"
                          ? postBatchHandoffVerificationGate.passed_status
                          : null,
                      readyToVerify:
                        typeof postBatchHandoffVerificationGate.ready_to_verify ===
                        "boolean"
                          ? postBatchHandoffVerificationGate.ready_to_verify
                          : null,
                      requiredSummaryMatch: {
                        auditAttachmentRequired: readNumberField(
                          postBatchHandoffGateSummaryMatch.audit_attachment_required,
                        ),
                        blockedNeedsReplay: readNumberField(
                          postBatchHandoffGateSummaryMatch.blocked_needs_replay,
                        ),
                        closeReady: readNumberField(
                          postBatchHandoffGateSummaryMatch.close_ready,
                        ),
                        evidenceAttachmentRequired: readNumberField(
                          postBatchHandoffGateSummaryMatch.evidence_attachment_required,
                        ),
                      },
                    }
                  : null,
              }
            : null,
          ready: batchRequest.ready === true,
          selectedActionLogIds: readStringArray(
            batchRequest.selected_action_log_ids,
          ),
          selectedCount: readNumberField(batchRequest.selected_count),
        }
      : null,
    exportHrefs: {
      csv: typeof exportHrefs.csv === "string" ? exportHrefs.csv : null,
      json: typeof exportHrefs.json === "string" ? exportHrefs.json : null,
      markdown:
        typeof exportHrefs.markdown === "string" ? exportHrefs.markdown : null,
    },
    reviewItems: Array.isArray(record.review_items)
      ? record.review_items.flatMap((item) => {
          if (!isRecord(item) || typeof item.action_log_id !== "string") {
            return [];
          }

          return [
            {
              actionLogId: item.action_log_id,
              closeTicketAllowed: item.close_ticket_allowed === true,
              closeoutStatus:
                typeof item.closeout_status === "string"
                  ? item.closeout_status
                  : null,
              operatorDecision:
                typeof item.operator_decision === "string"
                  ? item.operator_decision
                  : null,
              productionLaunchAllowed:
                isRecord(item.production_launch_evidence) &&
                item.production_launch_evidence.launch_evidence_allowed ===
                  true,
              productionLaunchStatus:
                isRecord(item.production_launch_evidence) &&
                typeof item.production_launch_evidence.status === "string"
                  ? item.production_launch_evidence.status
                  : null,
              redactedFieldCount: readNumberField(item.redacted_field_count),
              redactionStatus:
                typeof item.redaction_status === "string"
                  ? item.redaction_status
                  : null,
            },
          ];
        })
      : [],
    summary: {
      cleanEntries: readNumberField(summary.clean_entries),
      closeReadyEntries: readNumberField(summary.close_ready_entries),
      productionLaunchBlockedEntries: readNumberField(
        summary.production_launch_blocked_entries,
      ),
      productionLaunchReadyEntries: readNumberField(
        summary.production_launch_ready_entries,
      ),
      redactedEntries: readNumberField(summary.redacted_entries),
      reviewRequiredEntries: readNumberField(summary.review_required_entries),
      totalEntries: readNumberField(summary.total_entries),
    },
  };
}

function readApiKeyAuthenticatedSmokeProductionLaunchReviewPack(
  payload: unknown,
): SupportApiKeyAuthenticatedSmokeProductionLaunchReviewPack {
  const record = isRecord(payload) ? payload : {};
  const summary = isRecord(record.summary) ? record.summary : {};
  const exportHrefs = isRecord(record.export_hrefs) ? record.export_hrefs : {};
  const followup = isRecord(record.operator_followup)
    ? record.operator_followup
    : {};

  return {
    exportHrefs: {
      blockedQueue:
        typeof exportHrefs.blocked_queue === "string"
          ? exportHrefs.blocked_queue
          : null,
      csv: typeof exportHrefs.csv === "string" ? exportHrefs.csv : null,
      json: typeof exportHrefs.json === "string" ? exportHrefs.json : null,
      markdown:
        typeof exportHrefs.markdown === "string" ? exportHrefs.markdown : null,
      readyQueue:
        typeof exportHrefs.ready_queue === "string"
          ? exportHrefs.ready_queue
          : null,
      redactionReview:
        typeof exportHrefs.redaction_review === "string"
          ? exportHrefs.redaction_review
          : null,
    },
    followup: {
      blockedActionLogIds: readStringArray(followup.blocked_action_log_ids),
      nextOperatorStep:
        typeof followup.next_operator_step === "string"
          ? followup.next_operator_step
          : null,
      readyToAttachActionLogIds: readStringArray(
        followup.ready_to_attach_action_log_ids,
      ),
    },
    reviewItems: Array.isArray(record.review_items)
      ? record.review_items.flatMap((item) => {
          if (!isRecord(item) || typeof item.action_log_id !== "string") {
            return [];
          }

          return [
            {
              actionLogId: item.action_log_id,
              blockerCodes: readStringArray(item.blocker_codes),
              closeTicketAllowed: item.close_ticket_allowed === true,
              closeoutReconciliationHref:
                typeof item.closeout_reconciliation_href === "string"
                  ? item.closeout_reconciliation_href
                  : null,
              closeoutRequestBody: isRecord(item.closeout_request_body)
                ? item.closeout_request_body
                : null,
              closeoutStatus:
                typeof item.closeout_status === "string"
                  ? item.closeout_status
                  : null,
              evidenceHrefs: readStringArray(item.evidence_hrefs),
              launchEvidenceAllowed: item.launch_evidence_allowed === true,
              missingRequiredEvidenceHrefs: readStringArray(
                item.missing_required_evidence_hrefs,
              ),
              nextOperatorStep:
                typeof item.next_operator_step === "string"
                  ? item.next_operator_step
                  : null,
              operatorDecision:
                typeof item.operator_decision === "string"
                  ? item.operator_decision
                  : null,
              productionLaunchStatus:
                typeof item.production_launch_status === "string"
                  ? item.production_launch_status
                  : null,
              redactionStatus:
                typeof item.redaction_status === "string"
                  ? item.redaction_status
                  : null,
              requiredEvidenceHrefs: readStringArray(
                item.required_evidence_hrefs,
              ),
            },
          ];
        })
      : [],
    summary: {
      closeReadyEntries: readNumberField(summary.close_ready_entries),
      launchEvidenceAllowedEntries: readNumberField(
        summary.launch_evidence_allowed_entries,
      ),
      missingAuditVerificationBlockers: readNumberField(
        summary.missing_audit_verification_blockers,
      ),
      missingRequiredEvidenceBlockers: readNumberField(
        summary.missing_required_evidence_blockers,
      ),
      notApplicableEntries: readNumberField(summary.not_applicable_entries),
      notReadyForLaunchEntries: readNumberField(
        summary.not_ready_for_launch_entries,
      ),
      readyForLaunchEntries: readNumberField(summary.ready_for_launch_entries),
      redactedSecretBlockers: readNumberField(summary.redacted_secret_blockers),
      totalEntries: readNumberField(summary.total_entries),
      uniqueBlockerCodes: readStringArray(summary.unique_blocker_codes),
      uniqueRequiredEvidenceHrefs: readStringArray(
        summary.unique_required_evidence_hrefs,
      ),
    },
  };
}

function buildApiKeyAuthenticatedSmokeProductionLaunchHandoff(
  pack: SupportApiKeyAuthenticatedSmokeProductionLaunchReviewPack,
) {
  return [
    "WheelRouter authenticated smoke production launch review",
    `ready_to_attach_action_log_ids=${pack.followup.readyToAttachActionLogIds.join(",") || "n/a"}`,
    `blocked_action_log_ids=${pack.followup.blockedActionLogIds.join(",") || "n/a"}`,
    `ready_for_launch_entries=${pack.summary.readyForLaunchEntries}`,
    `not_ready_for_launch_entries=${pack.summary.notReadyForLaunchEntries}`,
    `launch_evidence_allowed_entries=${pack.summary.launchEvidenceAllowedEntries}`,
    `redacted_secret_blockers=${pack.summary.redactedSecretBlockers}`,
    `missing_required_evidence_blockers=${pack.summary.missingRequiredEvidenceBlockers}`,
    `missing_audit_verification_blockers=${pack.summary.missingAuditVerificationBlockers}`,
    `unique_blocker_codes=${pack.summary.uniqueBlockerCodes.join(",") || "none"}`,
    `ready_queue_href=${pack.exportHrefs.readyQueue ?? "n/a"}`,
    `blocked_queue_href=${pack.exportHrefs.blockedQueue ?? "n/a"}`,
    `redaction_review_href=${pack.exportHrefs.redactionReview ?? "n/a"}`,
    `required_evidence_hrefs=${pack.summary.uniqueRequiredEvidenceHrefs.join(",") || "none"}`,
    `next_operator_step=${pack.followup.nextOperatorStep ?? "n/a"}`,
  ].join("\n");
}

function readApiKeyLimitReadinessDispatchPack(
  payload: unknown,
): SupportApiKeyLimitReadinessDispatchPack {
  const record = isRecord(payload) ? payload : {};
  const summary = isRecord(record.summary) ? record.summary : {};
  const exportHrefs = isRecord(record.export_hrefs) ? record.export_hrefs : {};
  const closeoutRequestPack = isRecord(record.closeout_request_pack)
    ? record.closeout_request_pack
    : {};
  const closeoutBatchRequest = isRecord(
    closeoutRequestPack.closeout_batch_request,
  )
    ? closeoutRequestPack.closeout_batch_request
    : {};
  const remediationRequestPack = isRecord(record.remediation_request_pack)
    ? record.remediation_request_pack
    : {};
  const previewRequest = isRecord(remediationRequestPack.preview_request)
    ? remediationRequestPack.preview_request
    : {};
  const dryRunRequestTemplate = isRecord(
    remediationRequestPack.dry_run_request_template,
  )
    ? remediationRequestPack.dry_run_request_template
    : {};
  const reviewedApplyRequestTemplate = isRecord(
    remediationRequestPack.reviewed_apply_request_template,
  )
    ? remediationRequestPack.reviewed_apply_request_template
    : {};
  const auditVerificationRequest = isRecord(
    remediationRequestPack.audit_verification_request,
  )
    ? remediationRequestPack.audit_verification_request
    : {};

  return {
    closeoutRequestPack: {
      body: isRecord(closeoutBatchRequest.body_template)
        ? closeoutBatchRequest.body_template
        : null,
      needsRemediationActionLogIds: readStringArray(
        closeoutRequestPack.needs_remediation_action_log_ids,
      ),
      nextOperatorStep:
        typeof closeoutRequestPack.next_operator_step === "string"
          ? closeoutRequestPack.next_operator_step
          : null,
      ready: closeoutBatchRequest.ready === true,
      readyToCloseActionLogIds: readStringArray(
        closeoutRequestPack.ready_to_close_action_log_ids,
      ),
    },
    exportHrefs: {
      csv: typeof exportHrefs.csv === "string" ? exportHrefs.csv : null,
      json: typeof exportHrefs.json === "string" ? exportHrefs.json : null,
      markdown:
        typeof exportHrefs.markdown === "string" ? exportHrefs.markdown : null,
      remediationAudit:
        typeof exportHrefs.remediation_audit === "string"
          ? exportHrefs.remediation_audit
          : null,
      remediationPreview:
        typeof exportHrefs.remediation_preview === "string"
          ? exportHrefs.remediation_preview
          : null,
    },
    remediationRequestPack: {
      auditVerificationHref:
        typeof auditVerificationRequest.href === "string"
          ? auditVerificationRequest.href
          : null,
      dryRunBody: isRecord(dryRunRequestTemplate.body_template)
        ? dryRunRequestTemplate.body_template
        : null,
      nextOperatorStep:
        typeof remediationRequestPack.next_operator_step === "string"
          ? remediationRequestPack.next_operator_step
          : null,
      previewHref:
        typeof previewRequest.href === "string" ? previewRequest.href : null,
      ready: remediationRequestPack.ready === true,
      reviewedApplyBody: isRecord(reviewedApplyRequestTemplate.body_template)
        ? reviewedApplyRequestTemplate.body_template
        : null,
    },
    reviewItems: Array.isArray(record.review_items)
      ? record.review_items.flatMap((item) => {
          if (!isRecord(item) || typeof item.action_log_id !== "string") {
            return [];
          }

          return [
            {
              closeoutStatus:
                typeof item.closeout_status === "string"
                  ? item.closeout_status
                  : null,
              id: item.action_log_id,
              nextOperatorStep:
                typeof item.next_operator_step === "string"
                  ? item.next_operator_step
                  : null,
              operatorDecision:
                typeof item.operator_decision === "string"
                  ? item.operator_decision
                  : null,
              reviewStatus:
                typeof item.review_status === "string"
                  ? item.review_status
                  : null,
              riskCodes: isRecord(item.key_limit_support)
                ? readStringArray(item.key_limit_support.risk_codes)
                : [],
            },
          ];
        })
      : [],
    summary: {
      clearEntries: readNumberField(summary.clear_entries),
      needsRemediationEntries: readNumberField(
        summary.needs_remediation_entries,
      ),
      reviewRequiredEntries: readNumberField(summary.review_required_entries),
      totalEntries: readNumberField(summary.total_entries),
      uniqueRiskCodes: readStringArray(summary.unique_risk_codes),
    },
  };
}

function readApiKeyLimitReadinessDispatchReceipt(
  payload: unknown,
  status: SupportApiKeyLimitReadinessDispatchReceipt["status"],
): SupportApiKeyLimitReadinessDispatchReceipt {
  const record = isRecord(payload) ? payload : {};
  const supportActionLog = isRecord(record.support_action_log)
    ? record.support_action_log
    : null;
  const closeoutReadiness =
    supportActionLog && isRecord(supportActionLog.closeout_readiness)
      ? supportActionLog.closeout_readiness
      : null;
  const clearDispatch = isRecord(record.clear_closeout_dispatch)
    ? record.clear_closeout_dispatch
    : {};
  const remediationDispatch = isRecord(record.remediation_dispatch)
    ? record.remediation_dispatch
    : {};
  const previewRequest = isRecord(remediationDispatch.preview_request)
    ? remediationDispatch.preview_request
    : {};
  const auditRequest = isRecord(remediationDispatch.audit_verification_request)
    ? remediationDispatch.audit_verification_request
    : {};
  const nextHeartbeatInput = isRecord(record.next_heartbeat_input)
    ? record.next_heartbeat_input
    : {};
  const executionGate = isRecord(record.dispatch_execution_gate)
    ? record.dispatch_execution_gate
    : {};

  return {
    applyStatus:
      typeof record.apply_status === "string" ? record.apply_status : null,
    auditHref: typeof auditRequest.href === "string" ? auditRequest.href : null,
    blockedReasons: readStringArray(record.blocked_reasons),
    clearCount: readStringArray(clearDispatch.action_log_ids).length,
    closeoutHref:
      supportActionLog && typeof supportActionLog.closeout_href === "string"
        ? supportActionLog.closeout_href
        : null,
    closeoutStatus:
      supportActionLog && typeof supportActionLog.closeout_status === "string"
        ? supportActionLog.closeout_status
        : closeoutReadiness && typeof closeoutReadiness.status === "string"
          ? closeoutReadiness.status
          : null,
    closeTicketAllowed:
      supportActionLog &&
      typeof supportActionLog.close_ticket_allowed === "boolean"
        ? supportActionLog.close_ticket_allowed
        : closeoutReadiness &&
            typeof closeoutReadiness.close_ticket_allowed === "boolean"
          ? closeoutReadiness.close_ticket_allowed
          : null,
    dispatchReady: record.dispatch_ready === true,
    nextOperatorStep:
      typeof record.next_operator_step === "string"
        ? record.next_operator_step
        : null,
    previewHref:
      typeof previewRequest.href === "string" ? previewRequest.href : null,
    readyWorkItems: readStringArray(nextHeartbeatInput.ready_work_items),
    remediationCount: readStringArray(remediationDispatch.action_log_ids)
      .length,
    executionGate: {
      auditVerificationRequired:
        executionGate.audit_verification_required === true,
      blockedUntil: readStringArray(executionGate.blocked_until),
      clearCloseoutReady: executionGate.clear_closeout_ready === true,
      remediationApprovalRequired:
        executionGate.remediation_approval_required === true,
      ticketCloseAllowedNow: executionGate.ticket_close_allowed_now === true,
    },
    status,
    supportActionLogHref:
      supportActionLog && typeof supportActionLog.href === "string"
        ? supportActionLog.href
        : null,
  };
}

function readApiKeyRetryOutcomeSubmitResult(
  payload: unknown,
  status: SupportApiKeyRetryOutcomeSubmitResult["status"],
  actionLogId: string,
): SupportApiKeyRetryOutcomeSubmitResult {
  const record = isRecord(payload) ? payload : {};
  const supportActionLog = isRecord(record.support_action_log)
    ? record.support_action_log
    : null;
  const closeoutRecommendation = isRecord(
    record.support_closeout_recommendation,
  )
    ? record.support_closeout_recommendation
    : null;
  const closeoutReadiness =
    supportActionLog && isRecord(supportActionLog.closeout_readiness)
      ? supportActionLog.closeout_readiness
      : null;
  const receiptActionLogId =
    supportActionLog && typeof supportActionLog.id === "string"
      ? supportActionLog.id
      : null;
  const sourceActionLogHref =
    typeof record.source_action_log_href === "string"
      ? record.source_action_log_href
      : buildApiKeyRetryOutcomeActionLogHref({
          actionLogId,
          format: "support-action-log",
        });
  const receiptActionLogHref =
    supportActionLog && typeof supportActionLog.href === "string"
      ? supportActionLog.href
      : null;
  const result: SupportApiKeyRetryOutcomeSubmitResult = {
    actionLogId,
    appliedStatus:
      typeof record.apply_status === "string" ? record.apply_status : null,
    blockedReasons: readStringArray(record.blocked_reasons),
    closeTicketAllowed:
      closeoutRecommendation &&
      typeof closeoutRecommendation.close_ticket_allowed === "boolean"
        ? closeoutRecommendation.close_ticket_allowed
        : closeoutReadiness &&
            typeof closeoutReadiness.close_ticket_allowed === "boolean"
          ? closeoutReadiness.close_ticket_allowed
          : null,
    closeoutStatus:
      supportActionLog && typeof supportActionLog.closeout_status === "string"
        ? supportActionLog.closeout_status
        : null,
    nextOperatorStep:
      typeof record.next_operator_step === "string"
        ? record.next_operator_step
        : null,
    receiptActionLogHref,
    receiptActionLogId,
    retryCloseoutAction: readApiKeyRetryOutcomeCloseoutAction(
      record.retry_closeout_action,
    ),
    retryAction:
      typeof record.retry_action === "string" ? record.retry_action : null,
    retryOutcome:
      typeof record.retry_outcome === "string" ? record.retry_outcome : null,
    sourceActionLogHref,
    status,
    ticketHandoff: "",
  };

  result.ticketHandoff = buildApiKeyRetryOutcomeTicketHandoff(result);

  return result;
}

function readApiKeyRetryOutcomeCloseoutAction(
  value: unknown,
): SupportApiKeyRetryOutcomeCloseoutAction | null {
  const record = isRecord(value) ? value : null;

  if (!record) {
    return null;
  }

  return {
    action: typeof record.action === "string" ? record.action : null,
    allowed: record.allowed === true,
    body: isRecord(record.request_body) ? record.request_body : null,
    closeTicketAllowed:
      typeof record.close_ticket_allowed === "boolean"
        ? record.close_ticket_allowed
        : null,
    closeoutStatus:
      typeof record.closeout_status === "string"
        ? record.closeout_status
        : null,
    href:
      typeof record.href === "string"
        ? record.href
        : "/api/billing/support-tickets",
    method: typeof record.method === "string" ? record.method : "POST",
    nextOperatorStep:
      typeof record.next_operator_step === "string"
        ? record.next_operator_step
        : null,
  };
}

function readApiKeyRetryOutcomeCloseoutResult(
  payload: unknown,
  status: SupportApiKeyRetryOutcomeCloseoutResult["status"],
): SupportApiKeyRetryOutcomeCloseoutResult {
  const record = isRecord(payload) ? payload : {};
  const durableEntries = Array.isArray(record.durable_closeout_log_entries)
    ? record.durable_closeout_log_entries.filter(isRecord)
    : [];
  const firstDurableEntry = durableEntries[0] ?? {};

  return {
    appliedStatus:
      typeof record.applied_status === "string" ? record.applied_status : null,
    blockedReasons: readStringArray(record.blocked_reasons),
    closeoutReceiptHref:
      typeof record.closeout_receipt_href === "string"
        ? record.closeout_receipt_href
        : typeof firstDurableEntry.closeout_receipt_href === "string"
          ? firstDurableEntry.closeout_receipt_href
          : null,
    durableEntryIds: durableEntries
      .map((entry) => entry.id)
      .filter((id): id is string => typeof id === "string"),
    receiptId: typeof record.id === "string" ? record.id : null,
    status,
  };
}

function buildApiKeyRetryOutcomeTicketHandoff(
  result: SupportApiKeyRetryOutcomeSubmitResult,
) {
  const lines = [
    "WheelRouter API key retry outcome handoff",
    `source_action_log_id: ${result.actionLogId ?? "n/a"}`,
    `retry_receipt_action_log_id: ${result.receiptActionLogId ?? "n/a"}`,
    `retry_action: ${result.retryAction ?? "n/a"}`,
    `retry_outcome: ${result.retryOutcome ?? "n/a"}`,
    `apply_status: ${result.appliedStatus ?? "n/a"}`,
    `close_ticket_allowed: ${String(result.closeTicketAllowed)}`,
    `closeout_status: ${result.closeoutStatus ?? "n/a"}`,
    `source_action_log_href: ${result.sourceActionLogHref ?? "n/a"}`,
    `retry_receipt_action_log_href: ${result.receiptActionLogHref ?? "n/a"}`,
  ];

  if (result.blockedReasons.length > 0) {
    lines.push("blocked_reasons:");
    lines.push(...result.blockedReasons.map((reason) => `- ${reason}`));
  }

  if (result.nextOperatorStep) {
    lines.push(`next_operator_step: ${result.nextOperatorStep}`);
  }

  return lines.join("\n");
}

function isApiKeyRetryActionValue(value: unknown): value is string {
  return (
    value === "check_readiness" ||
    value === "refresh_session" ||
    value === "retry_create_key"
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function supportBillingOperations(t: (key: string) => string) {
  // These links mirror the Billing page's machine-readable contract. Keeping
  // them together gives support and finance one stable launchpad for account
  // investigations without exposing private billing data on this public page.
  return [
    {
      body: t("support.billingOpsConsoleBody"),
      href: "/billing",
      label: t("support.billingOpsConsoleLabel"),
      title: t("support.billingOpsConsole"),
    },
    {
      body: t("support.billingOpsInvestigationBody"),
      href: "/api/billing/investigation",
      label: t("support.billingOpsInvestigationLabel"),
      title: t("support.billingOpsInvestigation"),
    },
    {
      body: t("support.billingOpsTicketManifestBody"),
      href: "/api/billing/support-tickets",
      label: t("support.billingOpsTicketManifestLabel"),
      title: t("support.billingOpsTicketManifest"),
    },
    {
      body: t("support.billingOpsTicketManifestReportBody"),
      href: "/api/billing/support-tickets?format=markdown",
      label: t("support.billingOpsTicketManifestReportLabel"),
      title: t("support.billingOpsTicketManifestReport"),
    },
    {
      body: t("support.billingOpsTicketManifestWarningsBody"),
      href: "/api/billing/support-tickets?severity=warning",
      label: t("support.billingOpsTicketManifestWarningsLabel"),
      title: t("support.billingOpsTicketManifestWarnings"),
    },
    {
      body: t("support.billingOpsTicketManifestWarningsCsvBody"),
      href: "/api/billing/support-tickets?severity=warning&format=csv",
      label: t("support.billingOpsTicketManifestWarningsCsvLabel"),
      title: t("support.billingOpsTicketManifestWarningsCsv"),
    },
    {
      body: t("support.billingOpsTicketManifestWarningsTicketBody"),
      href: "/api/billing/support-tickets?severity=warning&format=ticket",
      label: t("support.billingOpsTicketManifestWarningsTicketLabel"),
      title: t("support.billingOpsTicketManifestWarningsTicket"),
    },
    {
      body: t("support.billingOpsTicketManifestRunbookBody"),
      href: "/api/billing/support-tickets?severity=warning&format=runbook",
      label: t("support.billingOpsTicketManifestRunbookLabel"),
      title: t("support.billingOpsTicketManifestRunbook"),
    },
    {
      body: t("support.billingOpsTicketManifestNextInputBody"),
      href: "/api/billing/support-tickets?severity=warning&format=next-input",
      label: t("support.billingOpsTicketManifestNextInputLabel"),
      title: t("support.billingOpsTicketManifestNextInput"),
    },
    {
      body: t("support.billingOpsTicketManifestNextInputMarkdownBody"),
      href: "/api/billing/support-tickets?severity=warning&format=next-input-markdown",
      label: t("support.billingOpsTicketManifestNextInputMarkdownLabel"),
      title: t("support.billingOpsTicketManifestNextInputMarkdown"),
    },
    {
      body: t("support.billingOpsTicketManifestNextInputCsvBody"),
      href: "/api/billing/support-tickets?severity=warning&format=next-input-csv",
      label: t("support.billingOpsTicketManifestNextInputCsvLabel"),
      title: t("support.billingOpsTicketManifestNextInputCsv"),
    },
    {
      body: t("support.billingOpsTicketManifestRuntimeManifestBody"),
      href: "/api/billing/support-tickets?severity=warning&format=runtime-manifest",
      label: t("support.billingOpsTicketManifestRuntimeManifestLabel"),
      title: t("support.billingOpsTicketManifestRuntimeManifest"),
    },
    {
      body: t("support.billingOpsTicketManifestRuntimeBlockersBody"),
      href: "/api/billing/support-tickets?severity=warning&format=runtime-blockers",
      label: t("support.billingOpsTicketManifestRuntimeBlockersLabel"),
      title: t("support.billingOpsTicketManifestRuntimeBlockers"),
    },
    {
      body: t("support.billingOpsTicketManifestRuntimeBlockersMarkdownBody"),
      href: "/api/billing/support-tickets?severity=warning&format=runtime-blockers-markdown",
      label: t("support.billingOpsTicketManifestRuntimeBlockersMarkdownLabel"),
      title: t("support.billingOpsTicketManifestRuntimeBlockersMarkdown"),
    },
    {
      body: t("support.billingOpsTicketManifestRuntimeBlockersCsvBody"),
      href: "/api/billing/support-tickets?severity=warning&format=runtime-blockers-csv",
      label: t("support.billingOpsTicketManifestRuntimeBlockersCsvLabel"),
      title: t("support.billingOpsTicketManifestRuntimeBlockersCsv"),
    },
    {
      body: t("support.billingOpsTicketManifestRuntimeRemediationPlanBody"),
      href: "/api/billing/support-tickets?severity=warning&format=runtime-remediation-plan",
      label: t("support.billingOpsTicketManifestRuntimeRemediationPlanLabel"),
      title: t("support.billingOpsTicketManifestRuntimeRemediationPlan"),
    },
    {
      body: t(
        "support.billingOpsTicketManifestRuntimeRemediationPlanMarkdownBody",
      ),
      href: "/api/billing/support-tickets?severity=warning&format=runtime-remediation-plan-markdown",
      label: t(
        "support.billingOpsTicketManifestRuntimeRemediationPlanMarkdownLabel",
      ),
      title: t(
        "support.billingOpsTicketManifestRuntimeRemediationPlanMarkdown",
      ),
    },
    {
      body: t("support.billingOpsTicketManifestRuntimeRemediationPlanCsvBody"),
      href: "/api/billing/support-tickets?severity=warning&format=runtime-remediation-plan-csv",
      label: t(
        "support.billingOpsTicketManifestRuntimeRemediationPlanCsvLabel",
      ),
      title: t("support.billingOpsTicketManifestRuntimeRemediationPlanCsv"),
    },
    {
      body: t("support.billingOpsTicketManifestRoutingDiagnosticBody"),
      href: "/api/billing/support-tickets?severity=warning&format=routing-diagnostic",
      label: t("support.billingOpsTicketManifestRoutingDiagnosticLabel"),
      title: t("support.billingOpsTicketManifestRoutingDiagnostic"),
    },
    {
      body: t("support.billingOpsTicketManifestRoutingDiagnosticMarkdownBody"),
      href: "/api/billing/support-tickets?severity=warning&format=routing-diagnostic-markdown",
      label: t(
        "support.billingOpsTicketManifestRoutingDiagnosticMarkdownLabel",
      ),
      title: t("support.billingOpsTicketManifestRoutingDiagnosticMarkdown"),
    },
    {
      body: t("support.billingOpsTicketManifestRoutingDiagnosticCsvBody"),
      href: "/api/billing/support-tickets?severity=warning&format=routing-diagnostic-csv",
      label: t("support.billingOpsTicketManifestRoutingDiagnosticCsvLabel"),
      title: t("support.billingOpsTicketManifestRoutingDiagnosticCsv"),
    },
    {
      body: t("support.billingOpsTicketManifestRoutingDiagnosticTicketBody"),
      href: "/api/billing/support-tickets?severity=warning&format=routing-diagnostic-ticket",
      label: t("support.billingOpsTicketManifestRoutingDiagnosticTicketLabel"),
      title: t("support.billingOpsTicketManifestRoutingDiagnosticTicket"),
    },
    {
      body: t("support.billingOpsTicketManifestWorkOrderBody"),
      href: "/api/billing/support-tickets?severity=warning&format=work-order",
      label: t("support.billingOpsTicketManifestWorkOrderLabel"),
      title: t("support.billingOpsTicketManifestWorkOrder"),
    },
    {
      body: t("support.billingOpsTicketManifestWorkOrderMarkdownBody"),
      href: "/api/billing/support-tickets?severity=warning&format=work-order-markdown",
      label: t("support.billingOpsTicketManifestWorkOrderMarkdownLabel"),
      title: t("support.billingOpsTicketManifestWorkOrderMarkdown"),
    },
    {
      body: t("support.billingOpsTicketManifestWorkOrderCsvBody"),
      href: "/api/billing/support-tickets?severity=warning&format=work-order-csv",
      label: t("support.billingOpsTicketManifestWorkOrderCsvLabel"),
      title: t("support.billingOpsTicketManifestWorkOrderCsv"),
    },
    {
      body: t("support.billingOpsTicketManifestOperatorChecklistBody"),
      href: "/api/billing/support-tickets?severity=warning&format=operator-checklist&work_item_status=ready",
      label: t("support.billingOpsTicketManifestOperatorChecklistLabel"),
      title: t("support.billingOpsTicketManifestOperatorChecklist"),
    },
    {
      body: t("support.billingOpsTicketManifestOperatorChecklistMarkdownBody"),
      href: "/api/billing/support-tickets?severity=warning&format=operator-checklist-markdown&work_item_status=ready",
      label: t(
        "support.billingOpsTicketManifestOperatorChecklistMarkdownLabel",
      ),
      title: t("support.billingOpsTicketManifestOperatorChecklistMarkdown"),
    },
    {
      body: t("support.billingOpsTicketManifestOperatorChecklistJsonlBody"),
      href: "/api/billing/support-tickets?severity=warning&format=operator-checklist-jsonl&work_item_status=ready",
      label: t("support.billingOpsTicketManifestOperatorChecklistJsonlLabel"),
      title: t("support.billingOpsTicketManifestOperatorChecklistJsonl"),
    },
    {
      body: t("support.billingOpsTicketManifestOperatorChecklistCsvBody"),
      href: "/api/billing/support-tickets?severity=warning&format=operator-checklist-csv&work_item_status=ready",
      label: t("support.billingOpsTicketManifestOperatorChecklistCsvLabel"),
      title: t("support.billingOpsTicketManifestOperatorChecklistCsv"),
    },
    {
      body: t("support.billingOpsTicketManifestOperatorDispatchBody"),
      href: "/api/billing/support-tickets?severity=warning&format=operator-dispatch&work_item_status=ready",
      label: t("support.billingOpsTicketManifestOperatorDispatchLabel"),
      title: t("support.billingOpsTicketManifestOperatorDispatch"),
    },
    {
      body: t("support.billingOpsTicketManifestOperatorDispatchMarkdownBody"),
      href: "/api/billing/support-tickets?severity=warning&format=operator-dispatch-markdown&work_item_status=ready",
      label: t("support.billingOpsTicketManifestOperatorDispatchMarkdownLabel"),
      title: t("support.billingOpsTicketManifestOperatorDispatchMarkdown"),
    },
    {
      body: t("support.billingOpsTicketManifestOperatorDispatchJsonlBody"),
      href: "/api/billing/support-tickets?severity=warning&format=operator-dispatch-jsonl&work_item_status=ready",
      label: t("support.billingOpsTicketManifestOperatorDispatchJsonlLabel"),
      title: t("support.billingOpsTicketManifestOperatorDispatchJsonl"),
    },
    {
      body: t("support.billingOpsTicketManifestOperatorDispatchCsvBody"),
      href: "/api/billing/support-tickets?severity=warning&format=operator-dispatch-csv&work_item_status=ready",
      label: t("support.billingOpsTicketManifestOperatorDispatchCsvLabel"),
      title: t("support.billingOpsTicketManifestOperatorDispatchCsv"),
    },
    {
      body: t("support.billingOpsTicketManifestOperatorDispatchReportBody"),
      href: "/api/billing/support-tickets?severity=warning&format=operator-dispatch-report&work_item_status=ready",
      label: t("support.billingOpsTicketManifestOperatorDispatchReportLabel"),
      title: t("support.billingOpsTicketManifestOperatorDispatchReport"),
    },
    {
      body: t(
        "support.billingOpsTicketManifestOperatorDispatchReportMarkdownBody",
      ),
      href: "/api/billing/support-tickets?severity=warning&format=operator-dispatch-report-markdown&work_item_status=ready",
      label: t(
        "support.billingOpsTicketManifestOperatorDispatchReportMarkdownLabel",
      ),
      title: t(
        "support.billingOpsTicketManifestOperatorDispatchReportMarkdown",
      ),
    },
    {
      body: t("support.billingOpsTicketManifestOperatorDispatchReportCsvBody"),
      href: "/api/billing/support-tickets?severity=warning&format=operator-dispatch-report-csv&work_item_status=ready",
      label: t(
        "support.billingOpsTicketManifestOperatorDispatchReportCsvLabel",
      ),
      title: t("support.billingOpsTicketManifestOperatorDispatchReportCsv"),
    },
    {
      body: t("support.billingOpsTicketManifestOperatorBriefBody"),
      href: "/api/billing/support-tickets?severity=warning&format=operator-brief&work_item_status=ready",
      label: t("support.billingOpsTicketManifestOperatorBriefLabel"),
      title: t("support.billingOpsTicketManifestOperatorBrief"),
    },
    {
      body: t("support.billingOpsTicketManifestOperatorBriefMarkdownBody"),
      href: "/api/billing/support-tickets?severity=warning&format=operator-brief-markdown&work_item_status=ready",
      label: t("support.billingOpsTicketManifestOperatorBriefMarkdownLabel"),
      title: t("support.billingOpsTicketManifestOperatorBriefMarkdown"),
    },
    {
      body: t("support.billingOpsTicketManifestOperatorBriefCsvBody"),
      href: "/api/billing/support-tickets?severity=warning&format=operator-brief-csv&work_item_status=ready",
      label: t("support.billingOpsTicketManifestOperatorBriefCsvLabel"),
      title: t("support.billingOpsTicketManifestOperatorBriefCsv"),
    },
    {
      body: t("support.billingOpsTicketManifestOperatorReadyPackBody"),
      href: "/api/billing/support-tickets?severity=warning&format=operator-ready-pack&work_item_status=ready",
      label: t("support.billingOpsTicketManifestOperatorReadyPackLabel"),
      title: t("support.billingOpsTicketManifestOperatorReadyPack"),
    },
    {
      body: t("support.billingOpsTicketManifestOperatorReadyPackMarkdownBody"),
      href: "/api/billing/support-tickets?severity=warning&format=operator-ready-pack-markdown&work_item_status=ready",
      label: t(
        "support.billingOpsTicketManifestOperatorReadyPackMarkdownLabel",
      ),
      title: t("support.billingOpsTicketManifestOperatorReadyPackMarkdown"),
    },
    {
      body: t("support.billingOpsTicketManifestOperatorReadyPackCsvBody"),
      href: "/api/billing/support-tickets?severity=warning&format=operator-ready-pack-csv&work_item_status=ready",
      label: t("support.billingOpsTicketManifestOperatorReadyPackCsvLabel"),
      title: t("support.billingOpsTicketManifestOperatorReadyPackCsv"),
    },
    {
      body: t("support.billingOpsTicketManifestOperatorReadyPackReportBody"),
      href: "/api/billing/support-tickets?severity=warning&format=operator-ready-pack-report&work_item_status=ready",
      label: t("support.billingOpsTicketManifestOperatorReadyPackReportLabel"),
      title: t("support.billingOpsTicketManifestOperatorReadyPackReport"),
    },
    {
      body: t(
        "support.billingOpsTicketManifestOperatorReadyPackReportMarkdownBody",
      ),
      href: "/api/billing/support-tickets?severity=warning&format=operator-ready-pack-report-markdown&work_item_status=ready",
      label: t(
        "support.billingOpsTicketManifestOperatorReadyPackReportMarkdownLabel",
      ),
      title: t(
        "support.billingOpsTicketManifestOperatorReadyPackReportMarkdown",
      ),
    },
    {
      body: t("support.billingOpsTicketManifestOperatorReadyPackReportCsvBody"),
      href: "/api/billing/support-tickets?severity=warning&format=operator-ready-pack-report-csv&work_item_status=ready",
      label: t(
        "support.billingOpsTicketManifestOperatorReadyPackReportCsvLabel",
      ),
      title: t("support.billingOpsTicketManifestOperatorReadyPackReportCsv"),
    },
    {
      body: t("support.billingOpsTicketManifestOperatorApplyRequestPackBody"),
      href: "/api/billing/support-tickets?category=api_key_risk&severity=warning&format=operator-apply-request-pack",
      label: t("support.billingOpsTicketManifestOperatorApplyRequestPackLabel"),
      title: t("support.billingOpsTicketManifestOperatorApplyRequestPack"),
    },
    {
      body: t(
        "support.billingOpsTicketManifestOperatorApplyRequestPackMarkdownBody",
      ),
      href: "/api/billing/support-tickets?category=api_key_risk&severity=warning&format=operator-apply-request-pack-markdown",
      label: t(
        "support.billingOpsTicketManifestOperatorApplyRequestPackMarkdownLabel",
      ),
      title: t(
        "support.billingOpsTicketManifestOperatorApplyRequestPackMarkdown",
      ),
    },
    {
      body: t(
        "support.billingOpsTicketManifestOperatorApplyRequestPackCsvBody",
      ),
      href: "/api/billing/support-tickets?category=api_key_risk&severity=warning&format=operator-apply-request-pack-csv",
      label: t(
        "support.billingOpsTicketManifestOperatorApplyRequestPackCsvLabel",
      ),
      title: t("support.billingOpsTicketManifestOperatorApplyRequestPackCsv"),
    },
    {
      body: t("support.billingOpsTicketManifestOperatorApplyReceiptBody"),
      href: "/api/billing/support-tickets?category=api_key_risk&severity=warning",
      label: t("support.billingOpsTicketManifestOperatorApplyReceiptLabel"),
      title: t("support.billingOpsTicketManifestOperatorApplyReceipt"),
    },
    {
      body: t("support.billingOpsTicketManifestSupportActionLogBody"),
      href: "/api/billing/support-tickets?category=api_key_risk&severity=warning&format=support-action-log",
      label: t("support.billingOpsTicketManifestSupportActionLogLabel"),
      title: t("support.billingOpsTicketManifestSupportActionLog"),
    },
    {
      body: t("support.billingOpsTicketManifestSupportActionLogMarkdownBody"),
      href: "/api/billing/support-tickets?category=api_key_risk&severity=warning&format=support-action-log-markdown",
      label: t("support.billingOpsTicketManifestSupportActionLogMarkdownLabel"),
      title: t("support.billingOpsTicketManifestSupportActionLogMarkdown"),
    },
    {
      body: t("support.billingOpsTicketManifestSupportActionLogCsvBody"),
      href: "/api/billing/support-tickets?category=api_key_risk&severity=warning&format=support-action-log-csv",
      label: t("support.billingOpsTicketManifestSupportActionLogCsvLabel"),
      title: t("support.billingOpsTicketManifestSupportActionLogCsv"),
    },
    {
      body: t("support.billingOpsApiKeyCreateFailureLogBody"),
      href: "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=api_key_create_failure&apply_status=recorded&format=support-action-log",
      label: t("support.billingOpsApiKeyCreateFailureLogLabel"),
      title: t("support.billingOpsApiKeyCreateFailureLog"),
    },
    {
      body: t("support.billingOpsApiKeyCreateFailureMarkdownBody"),
      href: "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=api_key_create_failure&apply_status=recorded&format=support-action-log-markdown",
      label: t("support.billingOpsApiKeyCreateFailureMarkdownLabel"),
      title: t("support.billingOpsApiKeyCreateFailureMarkdown"),
    },
    {
      body: t("support.billingOpsApiKeyCreateFailureCsvBody"),
      href: "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=api_key_create_failure&apply_status=recorded&format=support-action-log-csv",
      label: t("support.billingOpsApiKeyCreateFailureCsvLabel"),
      title: t("support.billingOpsApiKeyCreateFailureCsv"),
    },
    {
      body: t("support.billingOpsApiKeyCreateFailureRetryableBody"),
      href: "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=api_key_create_failure&apply_status=recorded&retry_allowed=true&format=support-action-log",
      label: t("support.billingOpsApiKeyCreateFailureRetryableLabel"),
      title: t("support.billingOpsApiKeyCreateFailureRetryable"),
    },
    {
      body: t("support.billingOpsApiKeyCreateFailureRefreshSessionBody"),
      href: "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=api_key_create_failure&apply_status=recorded&retry_action=refresh_session&format=support-action-log",
      label: t("support.billingOpsApiKeyCreateFailureRefreshSessionLabel"),
      title: t("support.billingOpsApiKeyCreateFailureRefreshSession"),
    },
    {
      body: t("support.billingOpsApiKeyRetryOutcomeReceiptBody"),
      href: "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=api_key_create_failure&retry_allowed=true&format=support-action-log",
      label: t("support.billingOpsApiKeyRetryOutcomeReceiptLabel"),
      title: t("support.billingOpsApiKeyRetryOutcomeReceipt"),
    },
    {
      body: t("support.billingOpsApiKeyModelsProbeFailureLogBody"),
      href: "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=api_key_models_probe_failure&apply_status=recorded&format=support-action-log",
      label: t("support.billingOpsApiKeyModelsProbeFailureLogLabel"),
      title: t("support.billingOpsApiKeyModelsProbeFailureLog"),
    },
    {
      body: t("support.billingOpsApiKeyModelsProbeFailureMarkdownBody"),
      href: "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=api_key_models_probe_failure&apply_status=recorded&format=support-action-log-markdown",
      label: t("support.billingOpsApiKeyModelsProbeFailureMarkdownLabel"),
      title: t("support.billingOpsApiKeyModelsProbeFailureMarkdown"),
    },
    {
      body: t("support.billingOpsApiKeyModelsProbeFailureCsvBody"),
      href: "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=api_key_models_probe_failure&apply_status=recorded&format=support-action-log-csv",
      label: t("support.billingOpsApiKeyModelsProbeFailureCsvLabel"),
      title: t("support.billingOpsApiKeyModelsProbeFailureCsv"),
    },
    {
      body: t("support.billingOpsTicketManifestSupportCloseoutLogBody"),
      href: "/api/billing/support-tickets?category=api_key_risk&severity=warning&format=support-closeout-log&applied_status=recorded",
      label: t("support.billingOpsTicketManifestSupportCloseoutLogLabel"),
      title: t("support.billingOpsTicketManifestSupportCloseoutLog"),
    },
    {
      body: t("support.billingOpsTicketManifestSupportCloseoutLogMarkdownBody"),
      href: "/api/billing/support-tickets?category=api_key_risk&severity=warning&format=support-closeout-log-markdown&applied_status=recorded",
      label: t(
        "support.billingOpsTicketManifestSupportCloseoutLogMarkdownLabel",
      ),
      title: t("support.billingOpsTicketManifestSupportCloseoutLogMarkdown"),
    },
    {
      body: t("support.billingOpsTicketManifestSupportCloseoutLogCsvBody"),
      href: "/api/billing/support-tickets?category=api_key_risk&severity=warning&format=support-closeout-log-csv&applied_status=blocked",
      label: t("support.billingOpsTicketManifestSupportCloseoutLogCsvLabel"),
      title: t("support.billingOpsTicketManifestSupportCloseoutLogCsv"),
    },
    {
      body: t(
        "support.billingOpsTicketManifestSupportCloseoutLogReplayCloseBody",
      ),
      href: "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=support-closeout-log&applied_status=recorded&replay_handoff_decision=close_ticket",
      label: t(
        "support.billingOpsTicketManifestSupportCloseoutLogReplayCloseLabel",
      ),
      title: t("support.billingOpsTicketManifestSupportCloseoutLogReplayClose"),
    },
    {
      body: t(
        "support.billingOpsTicketManifestSupportCloseoutLogReplayHoldCsvBody",
      ),
      href: "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=support-closeout-log-csv&applied_status=recorded&replay_handoff_decision=hold_ticket",
      label: t(
        "support.billingOpsTicketManifestSupportCloseoutLogReplayHoldCsvLabel",
      ),
      title: t(
        "support.billingOpsTicketManifestSupportCloseoutLogReplayHoldCsv",
      ),
    },
    {
      body: t(
        "support.billingOpsTicketManifestSupportCloseoutAuditSummaryBody",
      ),
      href: "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=support-closeout-audit-summary&applied_status=all",
      label: t(
        "support.billingOpsTicketManifestSupportCloseoutAuditSummaryLabel",
      ),
      title: t("support.billingOpsTicketManifestSupportCloseoutAuditSummary"),
    },
    {
      body: t(
        "support.billingOpsTicketManifestSupportCloseoutAuditSummaryMarkdownBody",
      ),
      href: "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=support-closeout-audit-summary-markdown&applied_status=all",
      label: t(
        "support.billingOpsTicketManifestSupportCloseoutAuditSummaryMarkdownLabel",
      ),
      title: t(
        "support.billingOpsTicketManifestSupportCloseoutAuditSummaryMarkdown",
      ),
    },
    {
      body: t(
        "support.billingOpsTicketManifestSupportCloseoutAuditSummaryCsvBody",
      ),
      href: "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=support-closeout-audit-summary-csv&applied_status=all",
      label: t(
        "support.billingOpsTicketManifestSupportCloseoutAuditSummaryCsvLabel",
      ),
      title: t(
        "support.billingOpsTicketManifestSupportCloseoutAuditSummaryCsv",
      ),
    },
    {
      body: t(
        "support.billingOpsTicketManifestSupportCloseoutBatchHistoryBody",
      ),
      href: "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=support-closeout-batch-history&applied_status=all",
      label: t(
        "support.billingOpsTicketManifestSupportCloseoutBatchHistoryLabel",
      ),
      title: t("support.billingOpsTicketManifestSupportCloseoutBatchHistory"),
    },
    {
      body: t(
        "support.billingOpsTicketManifestSupportCloseoutBatchHistoryMarkdownBody",
      ),
      href: "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=support-closeout-batch-history-markdown&applied_status=all",
      label: t(
        "support.billingOpsTicketManifestSupportCloseoutBatchHistoryMarkdownLabel",
      ),
      title: t(
        "support.billingOpsTicketManifestSupportCloseoutBatchHistoryMarkdown",
      ),
    },
    {
      body: t(
        "support.billingOpsTicketManifestSupportCloseoutBatchHistoryCsvBody",
      ),
      href: "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=support-closeout-batch-history-csv&applied_status=all",
      label: t(
        "support.billingOpsTicketManifestSupportCloseoutBatchHistoryCsvLabel",
      ),
      title: t(
        "support.billingOpsTicketManifestSupportCloseoutBatchHistoryCsv",
      ),
    },
    {
      body: t(
        "support.billingOpsTicketManifestSupportCloseoutReconciliationBody",
      ),
      href: "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=support-closeout-reconciliation&applied_status=blocked",
      label: t(
        "support.billingOpsTicketManifestSupportCloseoutReconciliationLabel",
      ),
      title: t("support.billingOpsTicketManifestSupportCloseoutReconciliation"),
    },
    {
      body: t(
        "support.billingOpsTicketManifestSupportCloseoutReconciliationMarkdownBody",
      ),
      href: "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=support-closeout-reconciliation-markdown&applied_status=recorded",
      label: t(
        "support.billingOpsTicketManifestSupportCloseoutReconciliationMarkdownLabel",
      ),
      title: t(
        "support.billingOpsTicketManifestSupportCloseoutReconciliationMarkdown",
      ),
    },
    {
      body: t(
        "support.billingOpsTicketManifestSupportCloseoutReconciliationCsvBody",
      ),
      href: "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=support-closeout-reconciliation-csv&applied_status=all",
      label: t(
        "support.billingOpsTicketManifestSupportCloseoutReconciliationCsvLabel",
      ),
      title: t(
        "support.billingOpsTicketManifestSupportCloseoutReconciliationCsv",
      ),
    },
    {
      body: t("support.billingOpsTicketManifestOperatorExecutionReceiptBody"),
      href: "/api/billing/support-tickets?severity=warning&format=operator-execution-receipt&work_item_status=ready",
      label: t("support.billingOpsTicketManifestOperatorExecutionReceiptLabel"),
      title: t("support.billingOpsTicketManifestOperatorExecutionReceipt"),
    },
    {
      body: t(
        "support.billingOpsTicketManifestOperatorExecutionReceiptMarkdownBody",
      ),
      href: "/api/billing/support-tickets?severity=warning&format=operator-execution-receipt-markdown&work_item_status=ready",
      label: t(
        "support.billingOpsTicketManifestOperatorExecutionReceiptMarkdownLabel",
      ),
      title: t(
        "support.billingOpsTicketManifestOperatorExecutionReceiptMarkdown",
      ),
    },
    {
      body: t(
        "support.billingOpsTicketManifestOperatorExecutionReceiptCsvBody",
      ),
      href: "/api/billing/support-tickets?severity=warning&format=operator-execution-receipt-csv&work_item_status=ready",
      label: t(
        "support.billingOpsTicketManifestOperatorExecutionReceiptCsvLabel",
      ),
      title: t("support.billingOpsTicketManifestOperatorExecutionReceiptCsv"),
    },
    {
      body: t(
        "support.billingOpsTicketManifestOperatorExecutionStatusOverridesBody",
      ),
      href: "/api/billing/support-tickets?severity=warning&format=operator-execution-status-overrides&work_item_status=ready",
      label: t(
        "support.billingOpsTicketManifestOperatorExecutionStatusOverridesLabel",
      ),
      title: t(
        "support.billingOpsTicketManifestOperatorExecutionStatusOverrides",
      ),
    },
    {
      body: t(
        "support.billingOpsTicketManifestOperatorExecutionStatusOverridesMarkdownBody",
      ),
      href: "/api/billing/support-tickets?severity=warning&format=operator-execution-status-overrides-markdown&work_item_status=ready",
      label: t(
        "support.billingOpsTicketManifestOperatorExecutionStatusOverridesMarkdownLabel",
      ),
      title: t(
        "support.billingOpsTicketManifestOperatorExecutionStatusOverridesMarkdown",
      ),
    },
    {
      body: t(
        "support.billingOpsTicketManifestOperatorExecutionStatusOverridesCsvBody",
      ),
      href: "/api/billing/support-tickets?severity=warning&format=operator-execution-status-overrides-csv&work_item_status=ready",
      label: t(
        "support.billingOpsTicketManifestOperatorExecutionStatusOverridesCsvLabel",
      ),
      title: t(
        "support.billingOpsTicketManifestOperatorExecutionStatusOverridesCsv",
      ),
    },
    {
      body: t(
        "support.billingOpsTicketManifestOperatorExecutionStatusOverridesReportBody",
      ),
      href: "/api/billing/support-tickets?severity=warning&format=operator-execution-status-overrides-report&work_item_status=ready",
      label: t(
        "support.billingOpsTicketManifestOperatorExecutionStatusOverridesReportLabel",
      ),
      title: t(
        "support.billingOpsTicketManifestOperatorExecutionStatusOverridesReport",
      ),
    },
    {
      body: t(
        "support.billingOpsTicketManifestOperatorExecutionStatusOverridesReportMarkdownBody",
      ),
      href: "/api/billing/support-tickets?severity=warning&format=operator-execution-status-overrides-report-markdown&work_item_status=ready",
      label: t(
        "support.billingOpsTicketManifestOperatorExecutionStatusOverridesReportMarkdownLabel",
      ),
      title: t(
        "support.billingOpsTicketManifestOperatorExecutionStatusOverridesReportMarkdown",
      ),
    },
    {
      body: t(
        "support.billingOpsTicketManifestOperatorExecutionStatusOverridesReportCsvBody",
      ),
      href: "/api/billing/support-tickets?severity=warning&format=operator-execution-status-overrides-report-csv&work_item_status=ready",
      label: t(
        "support.billingOpsTicketManifestOperatorExecutionStatusOverridesReportCsvLabel",
      ),
      title: t(
        "support.billingOpsTicketManifestOperatorExecutionStatusOverridesReportCsv",
      ),
    },
    {
      body: t(
        "support.billingOpsTicketManifestOperatorExecutionStatusOverridesBriefBody",
      ),
      href: "/api/billing/support-tickets?severity=warning&format=operator-execution-status-overrides-brief&work_item_status=ready",
      label: t(
        "support.billingOpsTicketManifestOperatorExecutionStatusOverridesBriefLabel",
      ),
      title: t(
        "support.billingOpsTicketManifestOperatorExecutionStatusOverridesBrief",
      ),
    },
    {
      body: t(
        "support.billingOpsTicketManifestOperatorExecutionStatusOverridesBriefMarkdownBody",
      ),
      href: "/api/billing/support-tickets?severity=warning&format=operator-execution-status-overrides-brief-markdown&work_item_status=ready",
      label: t(
        "support.billingOpsTicketManifestOperatorExecutionStatusOverridesBriefMarkdownLabel",
      ),
      title: t(
        "support.billingOpsTicketManifestOperatorExecutionStatusOverridesBriefMarkdown",
      ),
    },
    {
      body: t(
        "support.billingOpsTicketManifestOperatorExecutionStatusOverridesBriefCsvBody",
      ),
      href: "/api/billing/support-tickets?severity=warning&format=operator-execution-status-overrides-brief-csv&work_item_status=ready",
      label: t(
        "support.billingOpsTicketManifestOperatorExecutionStatusOverridesBriefCsvLabel",
      ),
      title: t(
        "support.billingOpsTicketManifestOperatorExecutionStatusOverridesBriefCsv",
      ),
    },
    {
      body: t("support.billingOpsTicketManifestReceiptReportBody"),
      href: "/api/billing/support-tickets?category=receipt&format=markdown",
      label: t("support.billingOpsTicketManifestReceiptReportLabel"),
      title: t("support.billingOpsTicketManifestReceiptReport"),
    },
    {
      body: t("support.billingOpsFollowUpBody"),
      href: "/api/billing/investigation?severity=all&escalation=follow_up&limit=10",
      label: t("support.billingOpsFollowUpLabel"),
      title: t("support.billingOpsFollowUp"),
    },
    {
      body: t("support.billingOpsInvestigationReportBody"),
      href: "/api/billing/investigation?severity=all&escalation=follow_up&limit=10&format=markdown",
      label: t("support.billingOpsInvestigationReportLabel"),
      title: t("support.billingOpsInvestigationReport"),
    },
    {
      body: t("support.billingOpsLedgerBody"),
      href: "/api/billing/ledger?type=all&limit=50&offset=0",
      label: t("support.billingOpsLedgerLabel"),
      title: t("support.billingOpsLedger"),
    },
    {
      body: t("support.billingOpsLedgerCsvBody"),
      href: "/api/billing/ledger?type=all&limit=50&offset=0&format=csv",
      label: t("support.billingOpsLedgerCsvLabel"),
      title: t("support.billingOpsLedgerCsv"),
    },
    {
      body: t("support.billingOpsLedgerReportBody"),
      href: "/api/billing/investigation?escalation=all&limit=50&severity=all&support_action=all&receipt_evidence_status=all&receipt_support_action=all&format=markdown",
      label: t("support.billingOpsLedgerReportLabel"),
      title: t("support.billingOpsLedgerReport"),
    },
    {
      body: t("support.billingOpsReceiptsBody"),
      href: "/api/billing/receipts?limit=50&offset=0",
      label: t("support.billingOpsReceiptsLabel"),
      title: t("support.billingOpsReceipts"),
    },
    {
      body: t("support.billingOpsReceiptsCsvBody"),
      href: "/api/billing/receipts?limit=50&offset=0&format=csv",
      label: t("support.billingOpsReceiptsCsvLabel"),
      title: t("support.billingOpsReceiptsCsv"),
    },
    {
      body: t("support.billingOpsReceiptsReportBody"),
      href: "/api/billing/investigation?escalation=all&limit=50&severity=all&support_action=all&receipt_evidence_status=all&receipt_support_action=all&format=markdown",
      label: t("support.billingOpsReceiptsReportLabel"),
      title: t("support.billingOpsReceiptsReport"),
    },
    {
      body: t("support.billingOpsReceiptReconciliationBody"),
      href: "/api/billing/receipts?receipt_support_action=reconcile_stripe_receipt&limit=50&offset=0",
      label: t("support.billingOpsReceiptReconciliationLabel"),
      title: t("support.billingOpsReceiptReconciliation"),
    },
    {
      body: t("support.billingOpsReceiptLedgerReviewBody"),
      href: "/api/billing/receipts?receipt_support_action=review_ledger_receipt&receipt_evidence_status=ledger_only&limit=50&offset=0",
      label: t("support.billingOpsReceiptLedgerReviewLabel"),
      title: t("support.billingOpsReceiptLedgerReview"),
    },
    {
      body: t("support.billingOpsReceiptLinkedBody"),
      href: "/api/billing/receipts?receipt_support_action=view_stripe_receipt&receipt_evidence_status=linked&limit=50&offset=0",
      label: t("support.billingOpsReceiptLinkedLabel"),
      title: t("support.billingOpsReceiptLinked"),
    },
    {
      body: t("support.billingOpsGuardrailsBody"),
      href: "/api/billing/guardrails",
      label: t("support.billingOpsGuardrailsLabel"),
      title: t("support.billingOpsGuardrails"),
    },
    {
      body: t("support.billingOpsAlertsBody"),
      href: "/api/billing/alerts?severity=warning&follow_up=true&limit=50&offset=0",
      label: t("support.billingOpsAlertsLabel"),
      title: t("support.billingOpsAlerts"),
    },
    {
      body: t("support.billingOpsAlertsCsvBody"),
      href: "/api/billing/alerts?severity=warning&follow_up=true&limit=50&offset=0&format=csv",
      label: t("support.billingOpsAlertsCsvLabel"),
      title: t("support.billingOpsAlertsCsv"),
    },
    {
      body: t("support.billingOpsAlertsReportBody"),
      href: "/api/billing/investigation?escalation=follow_up&limit=50&severity=warning&support_action=all&receipt_evidence_status=all&receipt_support_action=all&format=markdown",
      label: t("support.billingOpsAlertsReportLabel"),
      title: t("support.billingOpsAlertsReport"),
    },
    {
      body: t("support.billingOpsAlertReasonsBody"),
      href: "/api/billing/alerts?severity=all&code=all&follow_up=true&limit=50&offset=0",
      label: t("support.billingOpsAlertReasonsLabel"),
      title: t("support.billingOpsAlertReasons"),
    },
    {
      body: t("support.billingOpsActivityBody"),
      href: "/activity?status=guardrail",
      label: t("support.billingOpsActivityLabel"),
      title: t("support.billingOpsActivity"),
    },
    {
      body: t("support.billingOpsExportBody"),
      href: "/api/billing/export?format=json&type=all",
      label: t("support.billingOpsExportLabel"),
      title: t("support.billingOpsExport"),
    },
    {
      body: t("support.billingOpsExportCsvBody"),
      href: "/api/billing/export?format=csv&type=all",
      label: t("support.billingOpsExportCsvLabel"),
      title: t("support.billingOpsExportCsv"),
    },
  ] as const;
}

function supportReceiptQueues(t: (key: string) => string) {
  // These queues mirror `/api/billing/receipts.support_queue`, so support
  // operators and external tools can share the same queue names and actions.
  return [
    {
      action: "all",
      body: t("support.receiptQueueAllBody"),
      csvHref:
        "/api/billing/receipts?receipt_evidence_status=all&receipt_support_action=all&limit=50&offset=0&format=csv",
      evidence: "all",
      href: "/api/billing/receipts?receipt_evidence_status=all&receipt_support_action=all&limit=50&offset=0",
      label: t("support.billingOpsReceiptAllLabel"),
      reportHref:
        "/api/billing/investigation?severity=all&escalation=all&limit=10&format=markdown&receipt_evidence_status=all&receipt_support_action=all",
      ticketHref:
        "/api/billing/receipts?receipt_evidence_status=all&receipt_support_action=all&limit=50&offset=0&format=ticket",
      title: t("support.billingOpsReceiptAll"),
    },
    {
      action: "reconcile_stripe_receipt",
      body: t("support.receiptQueueReconcileBody"),
      csvHref:
        "/api/billing/receipts?receipt_support_action=reconcile_stripe_receipt&limit=50&offset=0&format=csv",
      evidence: "pending_stripe_receipt",
      href: "/api/billing/receipts?receipt_support_action=reconcile_stripe_receipt&limit=50&offset=0",
      label: t("support.billingOpsReceiptReconciliationLabel"),
      reportHref:
        "/api/billing/investigation?severity=all&escalation=follow_up&limit=10&format=markdown&receipt_support_action=reconcile_stripe_receipt&receipt_evidence_status=pending_stripe_receipt",
      ticketHref:
        "/api/billing/receipts?receipt_support_action=reconcile_stripe_receipt&limit=50&offset=0&format=ticket",
      title: t("support.billingOpsReceiptReconciliation"),
    },
    {
      action: "review_ledger_receipt",
      body: t("support.receiptQueueLedgerBody"),
      csvHref:
        "/api/billing/receipts?receipt_support_action=review_ledger_receipt&receipt_evidence_status=ledger_only&limit=50&offset=0&format=csv",
      evidence: "ledger_only",
      href: "/api/billing/receipts?receipt_support_action=review_ledger_receipt&receipt_evidence_status=ledger_only&limit=50&offset=0",
      label: t("support.billingOpsReceiptLedgerReviewLabel"),
      reportHref:
        "/api/billing/investigation?severity=all&escalation=follow_up&limit=10&format=markdown&receipt_support_action=review_ledger_receipt&receipt_evidence_status=ledger_only",
      ticketHref:
        "/api/billing/receipts?receipt_support_action=review_ledger_receipt&receipt_evidence_status=ledger_only&limit=50&offset=0&format=ticket",
      title: t("support.billingOpsReceiptLedgerReview"),
    },
    {
      action: "view_stripe_receipt",
      body: t("support.receiptQueueLinkedBody"),
      csvHref:
        "/api/billing/receipts?receipt_support_action=view_stripe_receipt&receipt_evidence_status=linked&limit=50&offset=0&format=csv",
      evidence: "linked",
      href: "/api/billing/receipts?receipt_support_action=view_stripe_receipt&receipt_evidence_status=linked&limit=50&offset=0",
      label: t("support.billingOpsReceiptLinkedLabel"),
      reportHref:
        "/api/billing/investigation?severity=all&escalation=all&limit=10&format=markdown&receipt_support_action=view_stripe_receipt&receipt_evidence_status=linked",
      ticketHref:
        "/api/billing/receipts?receipt_support_action=view_stripe_receipt&receipt_evidence_status=linked&limit=50&offset=0&format=ticket",
      title: t("support.billingOpsReceiptLinked"),
    },
  ] as const;
}

function supportActionLogCloseoutQueues(t: (key: string) => string) {
  return [
    buildSupportActionLogCloseoutQueue({
      action: "close_ticket",
      applyStatus: "recorded",
      body: t("support.actionLogCloseoutReadyBody"),
      label: t("support.actionLogCloseoutReadyLabel"),
      status: "ready_to_close",
      title: t("support.actionLogCloseoutReady"),
      payload:
        "closeout_action.request_body.action=apply_closeout_action; closeout_action=close_ticket",
    }),
    buildSupportActionLogCloseoutQueue({
      action: "attach_evidence",
      applyStatus: "recorded",
      body: t("support.actionLogCloseoutEvidenceBody"),
      label: t("support.actionLogCloseoutEvidenceLabel"),
      status: "missing_required_evidence",
      title: t("support.actionLogCloseoutEvidence"),
      payload:
        "closeout_action.request_body.action=apply_closeout_action; closeout_action=attach_evidence",
    }),
    buildSupportActionLogCloseoutQueue({
      action: "rerun_apply",
      applyStatus: "dry_run_recorded",
      body: t("support.actionLogCloseoutDryRunBody"),
      label: t("support.actionLogCloseoutDryRunLabel"),
      status: "dry_run_only",
      title: t("support.actionLogCloseoutDryRun"),
      payload:
        "closeout_action.request_body.action=apply_closeout_action; closeout_action=rerun_apply",
    }),
  ] as const;
}

function supportCloseoutReconciliationQueues(t: (key: string) => string) {
  return [
    buildSupportCloseoutReconciliationQueue({
      appliedStatus: "blocked",
      body: t("support.closeoutReconciliationBlockedBody"),
      decision: "rerun_apply_then_replay",
      label: t("support.closeoutReconciliationBlockedLabel"),
      status: "blocked_needs_replay",
      title: t("support.closeoutReconciliationBlocked"),
    }),
    buildSupportCloseoutReconciliationQueue({
      appliedStatus: "recorded",
      body: t("support.closeoutReconciliationReadyBody"),
      decision: "attach_receipt_and_close_ticket",
      label: t("support.closeoutReconciliationReadyLabel"),
      status: "close_ready",
      title: t("support.closeoutReconciliationReady"),
    }),
    buildSupportCloseoutReconciliationQueue({
      appliedStatus: "all",
      body: t("support.closeoutReconciliationAllBody"),
      decision: "export_all_controls",
      label: t("support.closeoutReconciliationAllLabel"),
      status: "all",
      title: t("support.closeoutReconciliationAll"),
    }),
  ] as const;
}

function supportTicketAttachmentCoverageReceiptQueues(
  t: (key: string) => string,
) {
  return [
    buildSupportTicketAttachmentCoverageReceiptQueue({
      appliedStatus: "recorded",
      body: t("support.ticketCoverageReceiptFilterRecordedBody"),
      evidence:
        "durable_attachment_coverage_receipt_id + final_handoff_receipt_id + evidence_hrefs",
      label: t("support.ticketCoverageReceiptFilterRecordedLabel"),
      title: t("support.ticketCoverageReceiptFilterRecorded"),
    }),
    buildSupportTicketAttachmentCoverageReceiptQueue({
      appliedStatus: "blocked",
      body: t("support.ticketCoverageReceiptFilterBlockedBody"),
      evidence:
        "missing_attachment_hrefs + required_attachment_hrefs + blocked_reasons",
      label: t("support.ticketCoverageReceiptFilterBlockedLabel"),
      title: t("support.ticketCoverageReceiptFilterBlocked"),
    }),
    buildSupportTicketAttachmentCoverageReceiptQueue({
      appliedStatus: "all",
      body: t("support.ticketCoverageReceiptFilterAllBody"),
      evidence:
        "coverage receipt JSON, Markdown, CSV, and source closeout-log rows",
      label: t("support.ticketCoverageReceiptFilterAllLabel"),
      title: t("support.ticketCoverageReceiptFilterAll"),
    }),
  ] as const;
}

function buildSupportTicketAttachmentCoverageReceiptQueue(input: {
  appliedStatus: "all" | "blocked" | "recorded";
  body: string;
  evidence: string;
  label: string;
  title: string;
}) {
  const search = new URLSearchParams({
    action_type: "record_final_timeline_attachment_coverage",
    applied_status: input.appliedStatus,
    category: "api_key_risk",
    closeout_status: "all",
    format: "support-closeout-log",
    limit: "50",
    severity: "warning",
    support_action: "review_budget",
  });
  const markdownSearch = new URLSearchParams(search);
  const csvSearch = new URLSearchParams(search);
  markdownSearch.set("format", "support-closeout-log-markdown");
  csvSearch.set("format", "support-closeout-log-csv");

  return {
    actionType: "record_final_timeline_attachment_coverage",
    appliedStatus: input.appliedStatus,
    body: input.body,
    csvHref: `/api/billing/support-tickets?${csvSearch.toString()}#attachment-coverage-${input.appliedStatus}`,
    evidence: input.evidence,
    href: `/api/billing/support-tickets?${search.toString()}#attachment-coverage-${input.appliedStatus}`,
    label: input.label,
    markdownHref: `/api/billing/support-tickets?${markdownSearch.toString()}#attachment-coverage-${input.appliedStatus}`,
    title: input.title,
  };
}

function supportCloseoutAuditBatchControls(t: (key: string) => string) {
  return [
    buildSupportCloseoutAuditBatchControl({
      action: "batch_close_ticket",
      appliedStatus: "recorded",
      body: t("support.closeoutAuditBatchReadyBody"),
      closeoutStatus: "ready_to_close",
      decision: "close_ready",
      evidence: "closeout_receipt_hrefs + action_log_hrefs",
      label: t("support.closeoutAuditBatchReadyLabel"),
      title: t("support.closeoutAuditBatchReady"),
    }),
    buildSupportCloseoutAuditBatchControl({
      action: "assign_replay_owner",
      appliedStatus: "blocked",
      body: t("support.closeoutAuditBatchBlockedBody"),
      closeoutStatus: "missing_required_evidence",
      decision: "replay_blocked_receipts",
      evidence: "blocked_reasons + execution_control.request_body",
      label: t("support.closeoutAuditBatchBlockedLabel"),
      title: t("support.closeoutAuditBatchBlocked"),
    }),
    buildSupportCloseoutAuditBatchControl({
      action: "attach_audit_verification",
      appliedStatus: "recorded",
      body: t("support.closeoutAuditBatchAuditBody"),
      closeoutStatus: "missing_audit_verification",
      decision: "attach_audit_verification",
      evidence: "audit_verification_href + required_evidence_hrefs",
      label: t("support.closeoutAuditBatchAuditLabel"),
      title: t("support.closeoutAuditBatchAudit"),
    }),
  ] as const;
}

function buildSupportCloseoutAuditBatchControl(input: {
  action:
    | "assign_replay_owner"
    | "attach_audit_verification"
    | "batch_close_ticket";
  appliedStatus: "blocked" | "recorded";
  body: string;
  closeoutStatus:
    | "missing_audit_verification"
    | "missing_required_evidence"
    | "ready_to_close";
  decision:
    | "attach_audit_verification"
    | "close_ready"
    | "replay_blocked_receipts";
  evidence: string;
  label: string;
  title: string;
}) {
  const summaryHref = buildSupportCloseoutAuditHref({
    appliedStatus: input.appliedStatus,
    closeoutStatus: input.closeoutStatus,
    format: "support-closeout-audit-summary",
  });
  const reconciliationSearch = new URLSearchParams({
    applied_status: input.appliedStatus,
    category: "api_key_risk",
    closeout_status: input.closeoutStatus,
    format: "support-closeout-reconciliation",
    limit: "50",
    severity: "warning",
    support_action: "review_budget",
  });
  const csvSearch = new URLSearchParams({
    applied_status: input.appliedStatus,
    category: "api_key_risk",
    closeout_status: input.closeoutStatus,
    format: "support-closeout-audit-summary-csv",
    limit: "50",
    severity: "warning",
    support_action: "review_budget",
  });

  return {
    action: input.action,
    appliedStatus: input.appliedStatus,
    body: input.body,
    closeoutStatus: input.closeoutStatus,
    csvHref: `/api/billing/support-tickets?${csvSearch.toString()}#${input.decision}`,
    decision: input.decision,
    evidence: input.evidence,
    label: input.label,
    reconciliationHref: `/api/billing/support-tickets?${reconciliationSearch.toString()}#${input.decision}`,
    summaryHref: `${summaryHref}#${input.decision}`,
    title: input.title,
  };
}

function supportCloseoutExecutionControls(t: (key: string) => string) {
  return [
    buildSupportCloseoutExecutionControl({
      appliedStatus: "recorded",
      body: t("support.closeoutExecutionReadyBody"),
      closeoutStatus: "ready_to_close",
      decision: "attach_receipt_and_close_ticket",
      label: t("support.closeoutExecutionReadyLabel"),
      status: "close_ready",
      title: t("support.closeoutExecutionReady"),
    }),
    buildSupportCloseoutExecutionControl({
      appliedStatus: "blocked",
      body: t("support.closeoutExecutionBlockedBody"),
      closeoutStatus: "missing_required_evidence",
      decision: "rerun_apply_then_replay",
      label: t("support.closeoutExecutionBlockedLabel"),
      status: "blocked_needs_replay",
      title: t("support.closeoutExecutionBlocked"),
    }),
    buildSupportCloseoutExecutionControl({
      appliedStatus: "all",
      body: t("support.closeoutExecutionAllBody"),
      closeoutStatus: "all",
      decision: "export_all_controls",
      label: t("support.closeoutExecutionAllLabel"),
      status: "all_controls",
      title: t("support.closeoutExecutionAll"),
    }),
  ] as const;
}

function buildSupportCloseoutExecutionControl(input: {
  appliedStatus: "all" | "blocked" | "recorded";
  body: string;
  closeoutStatus: "all" | "missing_required_evidence" | "ready_to_close";
  decision:
    | "attach_receipt_and_close_ticket"
    | "export_all_controls"
    | "rerun_apply_then_replay";
  label: string;
  status: "all_controls" | "blocked_needs_replay" | "close_ready";
  title: string;
}) {
  const baseSearch = new URLSearchParams({
    applied_status: input.appliedStatus,
    category: "api_key_risk",
    closeout_status: input.closeoutStatus,
    format: "support-closeout-reconciliation",
    limit: "50",
    severity: "warning",
    support_action: "review_budget",
  });
  const markdownSearch = new URLSearchParams(baseSearch);
  const receiptSearch = new URLSearchParams(baseSearch);
  const actionLogSearch = new URLSearchParams({
    apply_status:
      input.appliedStatus === "blocked" ? "dry_run_recorded" : "recorded",
    category: "api_key_risk",
    closeout_status: input.closeoutStatus,
    format: "support-action-log",
    limit: "50",
    severity: "warning",
    support_action: "review_budget",
  });
  markdownSearch.set("format", "support-closeout-reconciliation-markdown");
  receiptSearch.set("format", "support-closeout-log");

  const allowed = input.status === "blocked_needs_replay" ? "true" : "false";
  const payload =
    input.status === "close_ready"
      ? "action=attach_receipt_and_close_ticket; closeout_receipt_href required"
      : input.status === "blocked_needs_replay"
        ? "action=apply_closeout_action; closeout_action=attach_evidence; evidence_hrefs[] required"
        : "action=export_all_controls; no POST replay";

  return {
    actionLogHref: `/api/billing/support-tickets?${actionLogSearch.toString()}#${input.status}`,
    allowed,
    body: input.body,
    decision: input.decision,
    evidence:
      input.status === "close_ready"
        ? "closeout_receipt_href + action_log_href"
        : "execution_control.request_body + blocked_reasons",
    label: input.label,
    markdownHref: `/api/billing/support-tickets?${markdownSearch.toString()}#${input.status}`,
    payload,
    receiptHref: `/api/billing/support-tickets?${receiptSearch.toString()}#${input.status}`,
    reconciliationHref: `/api/billing/support-tickets?${baseSearch.toString()}#${input.status}`,
    status: input.status,
    title: input.title,
  };
}

function supportOperatorExecutionReceiptEvidence(t: (key: string) => string) {
  const baseHref =
    "/api/billing/support-tickets?category=api_key_risk&severity=warning&format=operator-execution-receipt&receipt_item_status=all";
  const markdownHref =
    "/api/billing/support-tickets?category=api_key_risk&severity=warning&format=operator-execution-receipt-markdown&receipt_item_status=all";
  const csvHref =
    "/api/billing/support-tickets?category=api_key_risk&severity=warning&format=operator-execution-receipt-csv&receipt_item_status=all";

  return [
    {
      acceptance:
        "source_evidence_href includes support-action-log-redaction-review-closeout-batch",
      body: t("support.operatorExecutionReceiptEvidenceSourceBody"),
      evidenceType: "source_evidence_href",
      field: "source_evidence_href",
      jsonHref: `${baseHref}#source_evidence_href`,
      label: t("support.operatorExecutionReceiptEvidenceSourceLabel"),
      markdownHref: `${markdownHref}#source_evidence_href`,
      operatorUse: t("support.operatorExecutionReceiptEvidenceSourceUse"),
      title: t("support.operatorExecutionReceiptEvidenceSource"),
      csvHref: `${csvHref}#source_evidence_href`,
    },
    {
      acceptance:
        "override_evidence_href points at completion or blocker artifact when present",
      body: t("support.operatorExecutionReceiptEvidenceOverrideBody"),
      evidenceType: "override_evidence_href",
      field: "override_evidence_href",
      jsonHref: `${baseHref}#override_evidence_href`,
      label: t("support.operatorExecutionReceiptEvidenceOverrideLabel"),
      markdownHref: `${markdownHref}#override_evidence_href`,
      operatorUse: t("support.operatorExecutionReceiptEvidenceOverrideUse"),
      title: t("support.operatorExecutionReceiptEvidenceOverride"),
      csvHref: `${csvHref}#override_evidence_href`,
    },
    {
      acceptance:
        "effective_evidence_href equals override evidence when completed, otherwise source evidence",
      body: t("support.operatorExecutionReceiptEvidenceEffectiveBody"),
      evidenceType: "effective_evidence_href",
      field: "effective_evidence_href",
      jsonHref: `${baseHref}#effective_evidence_href`,
      label: t("support.operatorExecutionReceiptEvidenceEffectiveLabel"),
      markdownHref: `${markdownHref}#effective_evidence_href`,
      operatorUse: t("support.operatorExecutionReceiptEvidenceEffectiveUse"),
      title: t("support.operatorExecutionReceiptEvidenceEffective"),
      csvHref: `${csvHref}#effective_evidence_href`,
    },
  ] as const;
}

function buildSupportCloseoutReconciliationQueue(input: {
  appliedStatus: "all" | "blocked" | "recorded";
  body: string;
  decision:
    | "attach_receipt_and_close_ticket"
    | "export_all_controls"
    | "rerun_apply_then_replay";
  label: string;
  status: "all" | "blocked_needs_replay" | "close_ready";
  title: string;
}) {
  const search = new URLSearchParams({
    applied_status: input.appliedStatus,
    category: "api_key_risk",
    format: "support-closeout-reconciliation",
    limit: "50",
    severity: "warning",
    support_action: "review_budget",
  });
  const markdownSearch = new URLSearchParams(search);
  const csvSearch = new URLSearchParams(search);
  markdownSearch.set("format", "support-closeout-reconciliation-markdown");
  csvSearch.set("format", "support-closeout-reconciliation-csv");

  return {
    body: input.body,
    control:
      input.status === "close_ready"
        ? "execution_control.allowed=false; attach closeout_receipt_href"
        : "execution_control.allowed=true; POST execution_control.request_body",
    csvHref: `/api/billing/support-tickets?${csvSearch.toString()}#${input.status}`,
    decision: input.decision,
    href: `/api/billing/support-tickets?${search.toString()}#${input.status}`,
    label: input.label,
    markdownHref: `/api/billing/support-tickets?${markdownSearch.toString()}#${input.status}`,
    status: input.status,
    title: input.title,
  };
}

function buildSupportActionLogCloseoutQueue(input: {
  action: "attach_evidence" | "close_ticket" | "rerun_apply";
  applyStatus: "dry_run_recorded" | "recorded";
  body: string;
  label: string;
  payload: string;
  status: "dry_run_only" | "missing_required_evidence" | "ready_to_close";
  title: string;
}) {
  const search = new URLSearchParams({
    apply_status: input.applyStatus,
    category: "api_key_risk",
    closeout_status: input.status,
    format: "support-action-log",
    limit: "50",
    severity: "warning",
    support_action: "review_budget",
  });
  const markdownSearch = new URLSearchParams(search);
  const csvSearch = new URLSearchParams(search);
  markdownSearch.set("format", "support-action-log-markdown");
  csvSearch.set("format", "support-action-log-csv");

  return {
    action: input.action,
    body: input.body,
    csvHref: `/api/billing/support-tickets?${csvSearch.toString()}#${input.status}`,
    href: `/api/billing/support-tickets?${search.toString()}#${input.status}`,
    label: input.label,
    markdownHref: `/api/billing/support-tickets?${markdownSearch.toString()}#${input.status}`,
    payload: input.payload,
    status: input.status,
    title: input.title,
  };
}

function supportPaidUsageQueues(t: (key: string) => string) {
  return buildBillingPaidUsageSupportQueues().map((queue) => ({
    action: queue.action,
    body: t(queue.supportBodyKey),
    csvHref: queue.csvHref,
    href: queue.queueHref,
    label: t(queue.supportLabelKey),
    reason: queue.reason,
    reportHref: queue.reportHref,
    title: t(queue.supportTitleKey),
  }));
}

function supportKeyRiskQueues(t: (key: string) => string) {
  return [
    buildSupportKeyRiskQueue({
      action: "review_budget",
      body: t("support.keyQueueBudgetBody"),
      label: t("support.keyQueueBudgetLabel"),
      reason: "budget_exhausted",
      t,
      title: t("support.keyQueueBudget"),
    }),
    buildSupportKeyRiskQueue({
      action: "review_limit",
      body: t("support.keyQueueRateBody"),
      label: t("support.keyQueueRateLabel"),
      reason: "rate_limit_exhausted",
      t,
      title: t("support.keyQueueRate"),
    }),
    buildSupportKeyRiskQueue({
      action: "review_budget",
      body: t("support.keyQueueMissingBudgetBody"),
      label: t("support.keyQueueMissingBudgetLabel"),
      reason: "missing_monthly_budget",
      t,
      title: t("support.keyQueueMissingBudget"),
    }),
  ] as const;
}

function supportRuntimeGuardrailEvidence(t: (key: string) => string) {
  return [
    buildRuntimeGuardrailEvidenceQueue({
      body: t("support.runtimeGuardrailZdrBody"),
      code: "guardrail_zdr_required",
      label: t("support.runtimeGuardrailZdrLabel"),
      title: t("support.runtimeGuardrailZdr"),
    }),
    buildRuntimeGuardrailEvidenceQueue({
      body: t("support.runtimeGuardrailLimitBody"),
      code: "guardrail_request_limit_exceeded",
      label: t("support.runtimeGuardrailLimitLabel"),
      title: t("support.runtimeGuardrailLimit"),
    }),
    buildRuntimeGuardrailEvidenceQueue({
      body: t("support.runtimeGuardrailProviderBody"),
      code: "guardrail_provider_not_allowed",
      label: t("support.runtimeGuardrailProviderLabel"),
      title: t("support.runtimeGuardrailProvider"),
    }),
  ] as const;
}

function buildRuntimeGuardrailEvidenceQueue(input: {
  body: string;
  code:
    | "guardrail_provider_not_allowed"
    | "guardrail_request_limit_exceeded"
    | "guardrail_zdr_required";
  label: string;
  title: string;
}) {
  const search = new URLSearchParams({
    code: input.code,
    follow_up: "true",
    limit: "50",
    offset: "0",
    severity: "warning",
    support_action: "review_guardrail_activity",
  });
  const reportSearch = new URLSearchParams({
    code: input.code,
    escalation: "follow_up",
    format: "markdown",
    limit: "10",
    receipt_evidence_status: "all",
    receipt_support_action: "all",
    severity: "warning",
    support_action: "review_guardrail_activity",
  });

  return {
    action: "review_guardrail_activity",
    activityHref: `/activity?status=guardrail&q=${input.code}`,
    body: input.body,
    code: input.code,
    csvHref: `/api/billing/alerts?${search.toString()}&format=csv`,
    href: `/api/billing/alerts?${search.toString()}`,
    label: input.label,
    reportHref: `/api/billing/investigation?${reportSearch.toString()}`,
    ticketHref: `/api/billing/alerts?${search.toString()}&format=ticket`,
    title: input.title,
  };
}

function buildSupportKeyRiskQueue(input: {
  action: "review_budget" | "review_limit";
  body: string;
  label: string;
  reason:
    | "budget_exhausted"
    | "missing_monthly_budget"
    | "rate_limit_exhausted";
  t: (key: string) => string;
  title: string;
}) {
  const search = new URLSearchParams({
    code: input.reason,
    follow_up: "true",
    limit: "50",
    offset: "0",
    severity: "warning",
    support_action: input.action,
  });
  const reportSearch = new URLSearchParams({
    escalation: "follow_up",
    format: "markdown",
    limit: "10",
    receipt_evidence_status: "all",
    receipt_support_action: "all",
    severity: "warning",
    support_action: input.action,
  });

  return {
    action: input.action,
    approvalReceiptHref: `/api/billing/key-risk-remediation/audit?limit=25&offset=0&key_risk=${input.reason}&support_action=${input.action}#approval_receipt`,
    auditEvidenceHref: `/api/billing/key-risk-remediation/audit?limit=25&offset=0&key_risk=${input.reason}&support_action=${input.action}`,
    apiReferenceHref: "/api-reference",
    body: input.body,
    csvHref: `/api/billing/alerts?${search.toString()}&format=csv`,
    dashboardHref: "/dashboard#api-keys",
    href: `/api/billing/alerts?${search.toString()}`,
    keyRiskHref: `/api/billing/guardrails?key_risk=${input.reason}&support_action=${input.action}`,
    label: input.label,
    manifestHref: `/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=${input.action}&format=next-input`,
    manifestCsvHref: `/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=${input.action}&format=next-input-csv`,
    manifestMarkdownHref: `/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=${input.action}&format=next-input-markdown`,
    reason: input.reason,
    remediationPlanEndpoint: "GET /api/billing/key-risk-remediation",
    remediationPlanHref: `/api/billing/key-risk-remediation?key_risk=${input.reason}&support_action=${input.action}`,
    remediationNextInputHref: `/api/billing/key-risk-remediation?key_risk=${input.reason}&support_action=${input.action}#automation_next_input`,
    remediationEndpoint: "POST /api/billing/key-risk-remediation",
    reportHref: `/api/billing/investigation?${reportSearch.toString()}`,
    runbookHref: `/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=${input.action}&format=runbook`,
    runtimeManifestHref: `/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=${input.action}&format=runtime-manifest`,
    workOrderHref: `/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=${input.action}&format=work-order`,
    ticketHref: `/api/billing/guardrails?key_risk=${input.reason}&support_action=${input.action}&format=ticket`,
    title: input.title,
    recentEvents: [
      {
        action: "billing.key_risk_remediation.apply",
        href: `/api/billing/key-risk-remediation/audit?limit=25&offset=0&key_risk=${input.reason}&support_action=${input.action}`,
        label: input.t("support.keyQueueRecentEventApplyAudit"),
        source: "audit",
      },
      {
        action: "billing.key_risk_remediation.preview",
        href: `/api/billing/key-risk-remediation?key_risk=${input.reason}&support_action=${input.action}`,
        label: input.t("support.keyQueueRecentEventDryRun"),
        source: "remediation",
      },
      {
        action: "billing.support_ticket_manifest.next_input",
        href: `/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=${input.action}&format=next-input`,
        label: input.t("support.keyQueueRecentEventManifest"),
        source: "manifest",
      },
      {
        action: "billing.support_ticket_manifest.next_input.markdown",
        href: `/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=${input.action}&format=next-input-markdown`,
        label: input.t("support.keyQueueRecentEventManifestMarkdown"),
        source: "manifest",
      },
      {
        action: "billing.support_ticket_manifest.next_input.csv",
        href: `/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=${input.action}&format=next-input-csv`,
        label: input.t("support.keyQueueRecentEventManifestCsv"),
        source: "manifest",
      },
      {
        action: "billing.support_automation_runbook",
        href: `/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=${input.action}&format=runbook`,
        label: input.t("support.keyQueueRecentEventRunbook"),
        source: "manifest",
      },
      {
        action: "billing.automation_runtime_manifest",
        href: `/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=${input.action}&format=runtime-manifest`,
        label: input.t("support.keyQueueRecentEventRuntimeManifest"),
        source: "manifest",
      },
      {
        action: "billing.support_automation_work_order",
        href: `/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=${input.action}&format=work-order`,
        label: input.t("support.keyQueueRecentEventWorkOrder"),
        source: "manifest",
      },
      {
        action: "billing.support_operator_dispatch",
        href: `/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=${input.action}&format=operator-dispatch&work_item_status=ready`,
        label: input.t("support.keyQueueRecentEventOperatorDispatch"),
        source: "manifest",
      },
      {
        action: "billing.support_operator_dispatch.jsonl",
        href: `/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=${input.action}&format=operator-dispatch-jsonl&work_item_status=ready`,
        label: input.t("support.keyQueueRecentEventOperatorDispatchJsonl"),
        source: "manifest",
      },
      {
        action: "billing.support_operator_dispatch.report",
        href: `/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=${input.action}&format=operator-dispatch-report&work_item_status=ready`,
        label: input.t("support.keyQueueRecentEventOperatorDispatchReport"),
        source: "manifest",
      },
      {
        action: "billing.support_operator_brief",
        href: `/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=${input.action}&format=operator-brief&work_item_status=ready`,
        label: input.t("support.keyQueueRecentEventOperatorBrief"),
        source: "manifest",
      },
      {
        action: "billing.support_operator_ready_pack",
        href: `/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=${input.action}&format=operator-ready-pack&work_item_status=ready`,
        label: input.t("support.keyQueueRecentEventOperatorReadyPack"),
        source: "manifest",
      },
      {
        action: "billing.support_operator_ready_pack.report",
        href: `/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=${input.action}&format=operator-ready-pack-report&work_item_status=ready`,
        label: input.t("support.keyQueueRecentEventOperatorReadyPackReport"),
        source: "manifest",
      },
      {
        action: "billing.support_operator_apply_request_pack",
        href: `/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=${input.action}&format=operator-apply-request-pack`,
        label: input.t("support.keyQueueRecentEventOperatorApplyRequestPack"),
        source: "manifest",
      },
      {
        action: "billing.support_operator_apply_receipt",
        href: `/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=${input.action}`,
        label: input.t("support.keyQueueRecentEventOperatorApplyReceipt"),
        source: "manifest",
      },
      {
        action: "billing.support_action_log",
        href: `/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=${input.action}&format=support-action-log`,
        label: input.t("support.keyQueueRecentEventSupportActionLog"),
        source: "manifest",
      },
      {
        action: "billing.support_ticket_draft",
        href: `/api/billing/guardrails?key_risk=${input.reason}&support_action=${input.action}&format=ticket`,
        label: input.t("support.keyQueueRecentEventTicket"),
        source: "manifest",
      },
    ],
  };
}

function supportChannels(t: (key: string) => string) {
  // Support links point only to real product surfaces. When a ticketing system
  // is added later, this array can gain one external destination without
  // rewriting the page or duplicating routing copy.
  return [
    {
      body: t("support.apiBody"),
      href: "/api-reference",
      icon: <TerminalSquare size={30} />,
      label: t("support.apiLabel"),
      title: t("support.api"),
    },
    {
      body: t("support.billingBody"),
      href: "/billing",
      icon: <ReceiptText size={30} />,
      label: t("support.billingLabel"),
      title: t("support.billing"),
    },
    {
      body: t("support.statusBody"),
      href: "/status",
      icon: <Activity size={30} />,
      label: t("support.statusLabel"),
      title: t("support.status"),
    },
    {
      body: t("support.securityBody"),
      href: "/enterprise",
      icon: <ShieldCheck size={30} />,
      label: t("support.securityLabel"),
      title: t("support.security"),
    },
  ] as const;
}

function supportReadinessRows(t: (key: string) => string) {
  return [
    {
      body: t("support.readyDocsBody"),
      label: t("support.ready"),
      status: "ready",
      title: t("support.readyDocs"),
    },
    {
      body: t("support.readyStatusBody"),
      label: t("support.ready"),
      status: "ready",
      title: t("support.readyStatus"),
    },
    {
      body: t("support.readyBillingBody"),
      label: t("support.partial"),
      status: "slow",
      title: t("support.readyBilling"),
    },
    {
      body: t("support.readyHumanBody"),
      label: t("support.planned"),
      status: "slow",
      title: t("support.readyHuman"),
    },
  ] as const;
}
