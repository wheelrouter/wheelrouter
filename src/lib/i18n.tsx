import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useRouter, useRouterState } from "@tanstack/react-router";
import { buildLocaleHref } from "./locale-href";
import { Check, ChevronDown, Globe2 } from "lucide-react";

import { chatModelPickerMessages } from "#/components/chat/model-picker-messages";

type Locale = "en" | "zh-CN";

type Messages = Record<string, string>;

const messages: Record<Locale, Messages> = {
  en: {
    "activityHome.workspaceLabel": "WORKSPACE",
    "activityHome.subtitle": "Your usage across models on WheelRouter",
    "activityHome.range.24h": "Past 24 Hours",
    "activityHome.range.7d": "Past 7 Days",
    "activityHome.range.30d": "Past 1 Month",
    "activityHome.timezone": "Display timezone",
    "activityHome.filters": "Filter activity",
    "activityHome.allProviders": "All providers",
    "activityHome.status": "Status",
    "activityHome.allStatuses": "All statuses",
    "activityHome.clearFilters": "Clear filters",
    "activityHome.guardrails": "Guardrails",
    "activityHome.connectTitle": "Send these requests to Langfuse, Datadog, or LangSmith",
    "activityHome.connectBody": "Forward request traces to your observability tools from workspace settings.",
    "activityHome.connectAction": "Connect a tool",
    "activityHome.dismiss": "Dismiss",
    "activityHome.totalSpend": "Total spend",
    "activityHome.blendedCost": "Blended $/1M",
    "activityHome.topKeys": "Top API Keys",
    "activityHome.topApps": "Top Apps",
    "activityHome.usageByModel": "Usage by model",
    "activityHome.emptyWindow": "No data in this window",
    "activityHome.noComparison": "— No prior comparison data",
    "activityHome.guardrailTitle": "Set up Guardrails",
    "activityHome.guardrailBody": "Protect your API usage with content filters, spending limits, and usage policies. Recorded enforcement activity appears here.",
    "activityHome.configure": "Configure",
    "activityHome.enforcement": "Guardrail activity by model",
    "activityHome.rangeLabel": "Displayed range (bucket boundaries remain UTC)",
    ...chatModelPickerMessages.en,
    "chatReference.flagship": "Flagship models",
    "chatReference.roleplay": "Best roleplay models",
    "chatReference.coding": "Best coding models",
    "chatReference.recent": "Recently used",
    "chatReference.reasoning": "Reasoning models",
    "chatReference.switchWorkspace": "Switch workspace",
    "chatReference.defaultWorkspace": "Default Workspace",
    "chatReference.workspaceError": "Could not load workspaces",
    "chatReference.viewMode": "View mode",
    "chatReference.list": "List",
    "chatReference.columns": "Side by side",
    "chatReference.settings": "Chat settings",
    "chatReference.ask": "Ask anything...",
    "chatReference.send": "Send message",
    "chatReference.stop": "Stop response",
    "chatReference.disclaimer":
      "Responses are AI-generated and can be inaccurate. Review all outputs before relying on them.",
    "chatCredits.title": "Insufficient credits",
    "chatCredits.body": "Add credits to continue using paid models.",
    "chatCredits.buy": "Buy credits",
    "chatCredits.or": "or",
    "chatCredits.free": "Continue with free models",
    "chatCredits.close": "Close",
    "chatCredits.noFreeModels":
      "No free models are available in this workspace. Connect a provider with free models or buy credits.",
    "chatReference.deleteConfirm":
      "Delete the selected chats? This cannot be undone.",
    "chatReference.deleteSelected": "Delete selected",
    "chatReference.prompt.carWash.title": "Car Wash Test",
    "chatReference.prompt.carWash.subtitle": "Should you walk or drive?",
    "chatReference.prompt.carWash.text":
      "The car wash is 50 meters away. Should I walk or drive there to wash my car?",
    "chatReference.prompt.decimal.title": "9.9 vs 9.11",
    "chatReference.prompt.decimal.subtitle": "Which one is larger?",
    "chatReference.prompt.decimal.text":
      "Which number is larger, 9.9 or 9.11? Explain why.",
    "chatReference.prompt.strawberry.title": "Strawberry Test",
    "chatReference.prompt.strawberry.subtitle": "How many r’s are in the word?",
    "chatReference.prompt.strawberry.text":
      "How many times does the letter r occur in strawberry?",
    "chatReference.prompt.poem.title": "Poem Riddle",
    "chatReference.prompt.poem.subtitle": "Compose a 12-line poem…",
    "chatReference.prompt.poem.text":
      "Compose a 12-line poem that describes a familiar object without naming it. Let me guess the object.",
    "chatReference.prompt.anagram.title": "Word Puzzle",
    "chatReference.prompt.anagram.subtitle": "Rearrange the letters…",
    "chatReference.prompt.anagram.text":
      "Rearrange the letters in LISTEN to form another English word and explain its meaning.",
    "workspaceUi.webhookOnly":
      "Webhook, OpenTelemetry Collector, Datadog, Grafana Cloud, New Relic, and PostHog Cloud runtime delivery are available. This does not indicate production validation.",
    "workspaceUi.addWebhook": "Add Webhook",
    "workspaceUi.addOtlp": "Add OpenTelemetry Collector",
    "workspaceUi.otlpEndpoint": "OTLP/HTTP logs endpoint",
    "workspaceUi.otlpEndpointHint":
      "Use a public HTTPS endpoint on port 443 ending in /v1/logs.",
    "workspaceUi.otlpAuthorization": "Authorization (optional)",
    "workspaceUi.otlpAuthorizationHint":
      "Enter the complete Authorization value. It is never displayed again.",
    "workspaceUi.addGrafana": "Add Grafana Cloud",
    "workspaceUi.grafanaEndpoint": "Grafana Cloud OTLP logs endpoint",
    "workspaceUi.grafanaEndpointHint":
      "Use your Grafana Cloud https://otlp-gateway-prod-<region>.grafana.net/otlp/v1/logs endpoint.",
    "workspaceUi.grafanaAuthorization": "Authorization",
    "workspaceUi.grafanaAuthorizationHint":
      "Enter the complete Basic Authorization value. It is never displayed again.",
    "workspaceUi.addPostHog": "Add PostHog Cloud",
    "workspaceUi.postHogEndpoint": "PostHog Cloud batch endpoint",
    "workspaceUi.postHogEndpointHint":
      "Use exactly https://us.i.posthog.com/batch/ or https://eu.i.posthog.com/batch/.",
    "workspaceUi.postHogProjectKey": "PostHog project key",
    "workspaceUi.postHogProjectKeyHint":
      "Enter the write-only phc_ project key. It is cleared after every save attempt and never displayed again.",
    "workspaceUi.addNewRelic": "Add New Relic",
    "workspaceUi.newRelicEndpoint": "New Relic HTTP Logs endpoint",
    "workspaceUi.newRelicEndpointHint":
      "Use exactly https://log-api.newrelic.com/log/v1 or https://log-api.eu.newrelic.com/log/v1.",
    "workspaceUi.newRelicApiKey": "New Relic API key",
    "workspaceUi.newRelicApiKeyHint":
      "This write-only API key is never shown again after saving.",
    "workspaceUi.webhookSigningSecret": "Signing secret (optional)",
    "workspaceUi.webhookSigningSecretHint":
      "Use 32–512 characters. This secret is never displayed again.",
    "workspaceUi.webhookPrivacy":
      "Only request metadata is sent. Prompt and response content are excluded.",
    "workspaceUi.destinationsLoadError":
      "Could not load destinations. Refresh the page to try again.",
    "workspaceUi.deliveryPending": "No delivery attempted yet",
    "workspaceUi.deliveryHealthy": "Last delivery succeeded",
    "workspaceUi.deliveryFailed": "Last delivery failed",
    "workspaceUi.deliveryAt": "Last attempt",
    "workspaceUi.deliveryError.timeout": "Timed out",
    "workspaceUi.deliveryError.rejected": "Endpoint rejected the event",
    "workspaceUi.deliveryError.network": "Network unavailable",
    "workspaceUi.deliveryError.unknown": "Unknown delivery error",
    "workspaceUi.recentDeliveries": "Recent deliveries",
    "workspaceUi.deliveryHistoryLoading": "Loading recent deliveries…",
    "workspaceUi.refreshDestinations": "Refresh destinations",
    "workspaceUi.retryDestinations": "Retry loading destinations",
    "workspaceUi.destinationsLoading": "Loading destinations…",
    "workspaceUi.destinationsEmpty": "No destinations configured yet.",
    "workspaceUi.refreshDeliveryHistory": "Refresh deliveries",
    "workspaceUi.refreshDestinationChanges": "Refresh changes",
    "workspaceUi.retryHistory": "Retry loading history",
    "workspaceUi.deliveryHistoryEmpty": "No deliveries recorded yet.",
    "workspaceUi.deliveryHistoryError": "Could not load recent deliveries. Try again later.",
    "workspaceUi.deliveryHistoryMoreError": "Could not load more deliveries. Try again.",
    "workspaceUi.deliveryHistoryDelivered": "Delivered",
    "workspaceUi.deliveryHistoryFailed": "Failed",
    "workspaceUi.deliveryAttempts": "Attempts",
    "workspaceUi.deliveryTimeUnknown": "Unknown time",
    "workspaceUi.enableDestination": "Enable",
    "workspaceUi.disableDestination": "Disable",
    "workspaceUi.deleteDestination": "Delete",
    "workspaceUi.deleteDestinationConfirmLabel": "Delete destination confirmation",
    "workspaceUi.deleteDestinationConfirm":
      "Delete this destination? This cannot be undone.",
    "workspaceUi.confirmDeleteDestination": "Confirm delete",
    "workspaceUi.destinationActionError":
      "Could not update this destination. Please try again.",
    "workspaceUi.destinationChanges": "Destination changes",
    "workspaceUi.destinationChangesLoading": "Loading destination changes…",
    "workspaceUi.destinationChangesEmpty": "No destination changes recorded yet.",
    "workspaceUi.destinationChangesError":
      "Could not load destination changes. Try again later.",
    "workspaceUi.destinationChangesMoreError":
      "Could not load more destination changes. Try again.",
    "workspaceUi.destinationChangesActionFilter": "Action",
    "workspaceUi.destinationChangesDestinationFilter": "Destination",
    "workspaceUi.destinationChangesAllActions": "All actions",
    "workspaceUi.destinationChangesAllDestinations": "All destinations",
    "workspaceUi.loadMore": "Load more",
    "workspaceUi.destinationChangesActor": "Actor ID",
    "workspaceUi.destinationChangesActorUnknown": "Unknown",
    "workspaceUi.destinationChangesDestination": "Destination ID",
    "workspaceUi.destinationChange.created": "Created",
    "workspaceUi.destinationChange.enabled": "Enabled",
    "workspaceUi.destinationChange.disabled": "Disabled",
    "workspaceUi.destinationChange.deleted": "Deleted",
    "workspaceUi.destinationChange.unknown": "Other change",
    "workspaceUi.logsLoadError": "Could not load logs. Please try again.",
    "workspaceUi.usageLoadError":
      "Could not load workspace usage. Please try again.",

    "workspaceUi.select": "Select",
    "workspaceUi.selectAll": "Select all keys",
    "workspaceUi.selected": "selected",
    "workspaceUi.clearSelection": "Clear selection",
    "workspaceUi.total": "TOTAL",
    "workspaceUi.interval.daily": "Daily",
    "workspaceUi.interval.weekly": "Weekly",
    "workspaceUi.interval.monthly": "Monthly",
    "workspaceUi.interval.lifetime": "Lifetime",
    "workspaceUi.period": "Period",
    "workspaceUi.amount": "Amount (USD)",
    "workspaceUi.saveError": "Could not save. Please try again.",
    "workspaceUi.budgetsData": "Budgets & data",
    "workspaceUi.budgetsDesc": "Manage spending limits and data sharing.",
    "workspaceUi.budget": "Workspace budget",
    "workspaceUi.budgetDesc":
      "Set daily, weekly, monthly, or lifetime spending limits.",
    "workspaceUi.noBudget":
      "No limit set — this workspace can spend any amount.",
    "workspaceUi.addBudget": "Add budget",
    "workspaceUi.edit": "Edit",
    "workspaceUi.remove": "Remove",
    "workspaceUi.cancel": "Cancel",
    "workspaceUi.settingsDesc":
      "Manage your workspace identity, spending controls, and integrations.",
    "workspaceUi.videoUnavailable":
      "Video delivery webhooks are not available on this gateway yet.",
    "workspaceUi.manageMembers": "Manage members",
    "workspaceUi.providers": "Providers",
    "workspaceUi.byokDesc": "Use your own provider API keys on WheelRouter.",
    "workspaceUi.searchProviders": "Search providers…",
    "workspaceUi.availableProviders": "Available providers",
    "workspaceUi.configured": "Configured",
    "workspaceUi.notConfigured": "Not configured",
    "workspaceUi.providerKeys": "Provider Keys",
    "workspaceUi.costTier": "Cost Tier",
    "workspaceUi.lowDefault": "Low (Default)",
    "workspaceUi.autoRouterUnavailable":
      "Automatic model selection is not enabled yet. Default provider sorting and the default model can be configured below.",
    "workspaceUi.searchName": "Search by name…",
    "workspaceUi.guardrailCreateHint":
      "After creating the guardrail, configure its policies and assign API keys from the table.",
    "workspaceUi.guardrailAllowedModels": "Allowed models (comma-separated)",
    "workspaceUi.guardrailBlockedModels": "Blocked models (comma-separated)",
    "workspaceUi.guardrailAllowedProviders":
      "Allowed providers (comma-separated)",
    "workspaceUi.guardrailBlockedProviders":
      "Blocked providers (comma-separated)",
    "workspaceUi.guardrailBlankAll": "Blank = allow all",
    "workspaceUi.guardrailBlankNone": "Blank = block none",
    "workspaceUi.guardrailManageAssignments": "Manage",
    "workspaceUi.guardrailNoneAssigned": "None assigned",
    "workspaceUi.guardrailMembersUnit": "members",
    "workspaceUi.guardrailKeysUnit": "keys",
    "workspaceUi.guardrailInvalidLimit":
      "Enter a valid non-negative monthly spend limit.",
    "workspaceUi.guardrailSaveFailed": "Could not save this guardrail.",
    "workspaceUi.guardrailAssignmentFailed":
      "Could not update this assignment.",

    "workspaceUi.keysDesc": "Create and manage your API keys.",
    "workspaceUi.refresh": "Refresh files",
    "workspaceUi.upload": "Upload",
    "workspaceUi.close": "Close",
    "workspaceUi.uploadFile": "Upload file",
    "workspaceUi.filesApi": "Files API",
    "workspaceUi.filesDesc":
      "Upload files, reference them in sandbox containers, and retrieve files produced by shell and bash tools.",
    "workspaceUi.filesUnavailableTitle":
      "Workspace file storage is not connected",
    "workspaceUi.filesUnavailable":
      "Workspace file storage has not been set up. Uploading and browsing workspace files will be available once storage is connected.",
    "workspaceUi.toolsUnavailable":
      "Available tools can be enabled here. Tools without a certified execution service stay disabled and show their blocker.",
    "workspaceUi.serverTools": "Server Tools",
    "workspaceUi.classifiersDesc":
      "Tag every generation with structured metadata for AI usage reporting. View aggregated charts in the Activity page. Create up to 10 classifiers per workspace.",
    "workspaceUi.noClassifiers": "No classifiers configured",
    "workspaceUi.createClassifier": "Create classifier",
    "workspaceUi.classifiersUnavailable":
      "The classification service is not connected yet. Classifiers will be available once automatic generation tagging is enabled.",
    "workspaceUi.destinationUnavailable":
      "Destination delivery is not connected yet.",
    "workspaceUi.overviewDesc":
      "Manage your API keys, routing rules, guardrails, and configurations in this workspace.",
    "workspaceUi.toolGroup.web": "WEB ACCESS",
    "workspaceUi.toolGroup.multi": "MULTI-MODEL",
    "workspaceUi.toolGroup.code": "CODE EXECUTION",
    "workspaceUi.toolGroup.editing": "FILES AND EDITING",
    "workspaceUi.toolGroup.utilities": "UTILITIES",

    "common.openNavigation": "Open navigation",
    "common.closeNavigation": "Close navigation",
    "workspaceUi.navigation": "Workspace navigation",
    "workspaceUi.defaultWorkspace": "Default Workspace",
    "workspaceUi.files": "Files",
    "workspaceUi.tools": "Tools",
    "workspaceUi.toolsDesc":
      "Configure server tools and plugins for your workspace.",
    "workspaceUi.weekUsage": "This Week’s Usage",
    "workspaceUi.viewActivity": "View Activity",
    "workspaceUi.noGuardrails": "No guardrails",

    "creditsFlow.buy": "Buy Credits",
    "creditsFlow.card": "Card",
    "creditsFlow.crypto": "Crypto",
    "creditsFlow.methods": "Payment methods",
    "creditsFlow.moreMethods": "Other payment methods",
    "creditsFlow.notAvailable": "Not available",
    "creditsFlow.cashAppUnavailable":
      "Cash App Pay is not available in this payment integration. It requires an eligible US Stripe merchant account. Choose Card or Google Pay to continue.",
    "creditsFlow.googlePayHint":
      "Continue to Stripe’s secure checkout to use Google Pay when available for your browser and wallet. No charge is made by opening checkout.",
    "creditsFlow.cryptoOneTime":
      "Crypto is a one-time purchase and cannot be saved for auto top-up. Choose an amount to check availability and continue.",
    "creditsFlow.cryptoContinue": "Continue with crypto",
    "creditsFlow.add": "Add Credits",
    "creditsFlow.auto": "Auto Top-Up",
    "creditsFlow.amount": "Amount (USD)",
    "creditsFlow.total": "Total due",
    "creditsFlow.purchase": "Purchase",
    "creditsFlow.addMethod": "Add a Payment Method",
    "creditsFlow.changeMethod": "Change Payment Method",
    "creditsFlow.oneTime": "Use one-time payment methods",
    "creditsFlow.autoHint":
      "To activate auto-top-up, you need a payment method that supports offline charging.",
    "creditsFlow.threshold": "When balance falls below (USD)",
    "creditsFlow.usage": "View Usage",
    "creditsFlow.redeem": "Redeem Promo Code",
    "creditsFlow.amountRange":
      "Enter a whole-dollar amount from $5 to $10,000.",
    "creditsFlow.continue": "Continue",
    "creditsFlow.loading": "Loading…",
    "creditsFlow.saveMethod": "Save payment method",
    "creditsFlow.testMode": "Test mode — no real charges",
    "creditsFlow.confirmFailed":
      "Could not confirm payment details. Please try again.",
    "creditsFlow.secureWalletHint":
      "Google Pay requires HTTPS. Use Stripe’s secure checkout for wallets available on your device.",
    "creditsFlow.secureCheckout": "Open secure checkout",
    "creditsFlow.retry": "Try again",
    "creditsFlow.payment_not_configured":
      "Payments have not been set up for this site. Adding a payment method and buying credits will be available once payment setup is complete.",
    "creditsFlow.payment_unavailable":
      "The payment form could not be loaded. Please try again or choose another payment method.",
    "creditsFlow.crypto_not_available":
      "Crypto payments are not available for this site. Close this window and turn off Use crypto to pay by card.",
    "creditsFlow.processing":
      "Payment information submitted. Refresh to see the confirmed payment method or credit balance.",
    "creditsFlow.paymentStatusChecking":
      "Payment received. Checking your current balance and payment status…",
    "creditsFlow.paymentStatusFailed":
      "We could not refresh your payment status. Do not pay again; check the existing payment status instead.",
    "creditsFlow.paymentStatusReady":
      "Payment status and balance are current.",
    "creditsFlow.checkPaymentStatus": "Check payment status again",
    "dashboard.onboardingRefreshPending": "Refreshing setup guide…",
    "dashboard.onboardingRefreshFailed":
      "Setup guide refresh failed. Your API key was still created.",
    "dashboard.onboardingRefreshRetry": "Retry",
    "dashboard.onboardingRefreshReady": "Setup guide is current.",
    "creditsFlow.cryptoPending":
      "Crypto payments may take several minutes to confirm. Credits are added after payment is confirmed.",
    "billing.purchasesDisabledTitle": "Granted credits only",
    "billing.purchasesDisabledBody": "Purchases, card setup and automatic top-ups are closed. Use your granted credits; contact support if you need more.",
    "creditsFlow.saved": "Saved",
    "creditsFlow.saveFailed":
      "Could not save these settings. Please check the amounts and try again.",
    "creditsFlow.refresh": "Refresh balance and transactions",
    "creditsFlow.available": "TOTAL AVAILABLE",
    "creditsFlow.balanceHint": "Your available pay-as-you-go credits.",
    "creditsFlow.payg": "Pay-as-you-go balance",
    "creditsFlow.history": "History",
    "creditsFlow.back": "Back to Credits",
    "creditsFlow.export": "Export CSV",
    "creditsFlow.date": "Date",
    "creditsFlow.type": "Type",
    "creditsFlow.description": "Description",
    "creditsFlow.transactions": "transactions",
    "creditsFlow.previous": "Previous",
    "creditsFlow.next": "Next",
    "creditsFlow.historyError":
      "Unable to load transactions. Please refresh and try again.",
    "creditsFlow.startBuilding": "START BUILDING WITH AI GATEWAY",
    "creditsFlow.redeemTitle": "Redeem your WheelRouter credits",
    "creditsFlow.redeemBody":
      "Redeem your promotional code to add credits to your account.",
    "creditsFlow.promoCode": "Promotional code",
    "creditsFlow.recipient": "Credits will be added to",
    "creditsFlow.redeemButton": "Redeem code",
    "creditsFlow.invalidPromo":
      "This code is invalid, expired, or unavailable for this account.",
    "creditsFlow.usedPromo": "This code has already been redeemed.",
    "creditsFlow.redeemed": "{amount} in credits added to your account.",
    "creditsFlow.type.all": "All",
    "creditsFlow.type.topup": "Top-up",
    "creditsFlow.type.debit": "Usage",
    "creditsFlow.type.grant": "Grant",
    "creditsFlow.type.adjustment": "Adjustment",
    "creditsFlow.type.refund": "Refund",
    "creditsFlow.type.dispute": "Dispute",
    "accountParity.overview": "Overview",
    "accountParity.trends": "Trends",
    "accountParity.explore": "Explore",
    "accountParity.unavailable": "Not configured for this service yet",
    "accountParity.notificationsSubtitle": "Choose which events notify you.",
    "accountParity.budgetSpend": "Budget & Spend",
    "accountParity.chat": "Chat",
    "profileSummary.last30": "Last 30 days",
    "requestLog.tokens": "Tokens",
    "requestLog.cost": "Cost",
    "requestLog.generations": "Generations",
    "requestLog.sessions": "Sessions",
    "requestLog.date": "Date",
    "requestLog.model": "Model",
    "requestLog.provider": "Final Provider",
    "requestLog.generation": "Generation ID",
    "requestLog.status": "Status",
    "requestLog.key": "Key",
    "requestLog.latency": "Latency",
    "requestLog.session": "Session",
    "requestLog.requests": "Requests",
    "requestLog.empty": "No results",
    "requestLog.pageSessions":
      "Sessions represented in the current page of filtered request logs.",
    "requestLog.active": "Active",
    "requestLog.disabled": "Disabled",
    "requestLog.expired": "Expired",

    "profileSummary.saveError":
      "Unable to save your profile. Please try again.",
    "profileSummary.email": "Email address",
    "profileSummary.save": "Save",
    "profileSummary.close": "Close",
    "profileSummary.period": "Date range",
    "profileSummary.tokens": "Tokens",
    "profileSummary.spend": "Spend",
    "profileSummary.requests": "Requests",
    "profileSummary.fullActivity": "View full activity",
    "profileSummary.topModels": "Top models",
    "profileSummary.daily": "Daily usage",
    "profileSummary.empty": "No usage in this period",
    "profileSummary.loading": "Loading usage…",
    "profileSummary.error": "Unable to load usage. Please try again.",

    "accountMenu.personal": "Personal",
    "accountMenu.theme": "Appearance",
    "accountMenu.light": "Light",
    "accountMenu.dark": "Dark",
    "accountMenu.system": "System",
    "workspaceList.name": "Name",
    "workspaceList.description": "Description",
    "workspaceList.budget": "Budget",
    "workspaceList.keys": "Keys",
    "workspaceList.actions": "Actions",
    "workspaceList.noDescription": "No description",
    "workspaceList.noLimit": "No limit",
    "workspaceList.daily": "/ day",
    "workspaceList.weekly": "/ week",
    "workspaceList.monthly": "/ month",
    "workspaceList.lifetime": "lifetime",
    "workspaceList.open": "Open workspace",
    "workspaceList.empty":
      "No workspaces yet. Create a workspace to get started.",
    "workspaceList.subtitle":
      "Manage your workspaces and their configurations.",
    "workspaceList.new": "New Workspace",

    "common.dashboard": "Workspaces",
    "common.home": "Home",
    "common.workspaces": "Workspaces",
    "common.operatorConsole": "Operator console",
    "common.myWorkspaces": "Workspaces",
    "common.docs": "Docs",
    "common.examples": "Examples",
    "common.chat": "Chat",
    "common.compare": "Compare",
    "common.data": "Data",
    "common.datasets": "Datasets",
    "common.downloadCsv": "CSV",
    "common.downloadJson": "JSON",
    "common.downloadJsonl": "JSONL",
    "common.enterprise": "Enterprise",
    "common.fusion": "Fusion",
    "common.benchmarks": "Benchmarks",
    "common.labs": "Labs",
    "common.models": "Models",
    "common.providers": "Providers",
    "common.previous": "Previous",
    "common.next": "Next",
    "common.retry": "Retry",
    "apps.pageStatus": "Page {page} of {total}",
    "providerDetail.notFoundEyebrow": "Provider",
    "providerDetail.notFoundTitle": "Provider not found",
    "providerDetail.models": "Models",
    "providerDetail.dataPolicy": "Data policy",
    "providerDetail.dataPolicy.standard": "Standard",
    "providerDetail.dataPolicy.configurable": "Configurable",
    "providerDetail.dataPolicy.zero-data-retention": "Zero data retention",
    "providerDetail.regions": "Regions",
    "providerDetail.capabilities": "Capabilities",
    "providerDetail.feature.streaming": "Streaming",
    "providerDetail.feature.tools": "Tool calling",
    "providerDetail.feature.structuredOutputs": "Structured outputs",
    "providerDetail.feature.byok": "BYOK",
    "providerDetail.feature.zeroDataRetention": "Zero data retention",
    "providerDetail.feature.implicitCaching": "Prompt caching",
    "providerDetail.modelsTitle": "Models from this provider",
    "providerDetail.noModels": "No models from this provider yet.",
    "providerDetail.endpoints": "Endpoints",
    "providerDetail.bestLatency": "Best latency",
    "providerDetail.availableEndpoints": "Configured routes",
    "providerDetail.availableEndpointsBody":
      "Routes enabled by endpoint status. Observed telemetry is reported separately.",
    "providerDetail.observedAvailable": "observed available",
    "providerDetail.observedUnavailable": "observed unavailable",
    "providerDetail.sampleInsufficient": "telemetry sample insufficient",
    "providerDetail.lowestInput": "Lowest input",
    "providerDetail.lowestInputBody":
      "Lowest prompt-token price across this provider's local model endpoints.",
    "providerDetail.lowestOutput": "Lowest output",
    "providerDetail.lowestOutputBody":
      "Lowest completion-token price across this provider's local model endpoints.",
    "providerDetail.routingPolicies": "Shared/BYOK/ZDR",
    "providerDetail.routingPoliciesBody":
      "Counts show shared-credit, BYOK, and zero-data-retention endpoint coverage.",
    "providerDetail.endpointMatrix": "Endpoint matrix",
    "providerDetail.providersApi": "Providers API",
    "providerDetail.noEndpoints": "No endpoint rows for this provider yet.",
    "common.pricing": "Pricing",
    "common.playground": "Playground",
    "common.rankings": "Rankings",
    "common.roadmap": "Roadmap",
    "common.sdk": "SDK",
    "common.stateOfAi": "State of AI",
    "common.status": "Status",
    "common.support": "Support",
    "common.signIn": "Sign in",
    "common.signOut": "Sign out",
    "common.signUp": "Sign Up",
    "legal.documents": "Legal documents",
    "legal.updated": "Last updated:",
    "legal.contents": "On this page",
    "legal.providerPolicies": "Provider policy directory",
    "legal.provider": "Provider",
    "legal.readTerms": "Read terms",
    "legal.readPrivacy": "Read privacy policy",
    "legal.checkProvider": "Check with provider",
    "legal.questions": "Questions?",
    "legal.supportBody": "For account, billing, or privacy questions, visit",
    "authEntry.signUp": "Sign Up",
    "authEntry.signIn": "Sign In",
    "authEntry.close": "Close modal",
    "authEntry.social": "Sign in options",
    "authEntry.with": "Sign in with",
    "authEntry.unavailable": "Currently unavailable",
    "authEntry.or": "or",
    "authEntry.firstName": "First name",
    "authEntry.lastName": "Last name",
    "authEntry.optional": "Optional",
    "authEntry.email": "Email address",
    "authEntry.emailPlaceholder": "Enter your email address",
    "authEntry.password": "Password",
    "authEntry.passwordPlaceholder": "Create a password",
    "authEntry.signInPasswordPlaceholder": "Enter your password",
    "authEntry.showPassword": "Show password",
    "authEntry.hidePassword": "Hide password",
    "authEntry.agree": "I agree to the",
    "authEntry.acceptTerms": "Please read and accept the terms to continue.",
    "authEntry.and": "and",
    "authEntry.terms": "Terms of Service",
    "authEntry.privacy": "Privacy Policy",
    "authEntry.models": "Model Terms",
    "authEntry.continue": "Continue",
    "authEntry.pending": "Please wait…",
    "authEntry.haveAccount": "Already have an account?",
    "authEntry.needAccount": "Don’t have an account?",
    "authEntry.forgot": "Forgot password?",
    "authEntry.error": "Unable to continue. Please try again.",
    "authEntry.invitationRequired":
      "This account needs an invitation before its first sign-in. Ask a workspace administrator to invite this email, then try again.",
    "authEntry.wallet.missing":
      "Open this page in a browser with MetaMask installed, or in the MetaMask app browser.",
    "authEntry.wallet.rejected":
      "Wallet connection or signature was cancelled. You can try again.",
    "authEntry.wallet.pending":
      "MetaMask already has a connection or signature request waiting. Open the extension to approve or cancel it, then click MetaMask here again. Refreshing this page does not cancel wallet requests.",
    "authEntry.wallet.failed":
      "Wallet sign-in failed. Reconnect MetaMask and try again.",
    "authEntry.verifyEmail":
      "Check your email to verify your account, then sign in.",
    "common.createAccount": "Create account",
    "common.modelCatalog": "Model catalog",
    "common.allModels": "All models",
    "common.announcements": "Announcements",
    "common.activity": "Activity",
    "common.apps": "Apps",
    "common.apiReference": "API Reference",
    "common.copy": "Copy",
    "common.bearerKeyRequired": "Bearer API key required",
    "home.eyebrow": "Independent AI SaaS infrastructure",
    "home.title": "WheelRouter",
    "home.subtitle":
      "TanStack Start, Better Auth, PostgreSQL, and a foundation ready for API keys, provider routing, usage, and billing.",
    "home.checking": "Checking session...",
    "home.searchModels": "Search models",
    "palette.title": "Search",
    "common.search": "Search",
    "palette.placeholder": "Search models and pages…",
    "palette.empty": "No results",
    "palette.recoveryChat": "Chat failure next fix",
    "palette.recoveryPlayground": "Playground failure next fix",
    "palette.recoveryFusion": "Fusion route handoff",
    "palette.recoveryDocs": "Docs first-success recovery",
    "home.heroTitle": "The Unified Interface For AI Models",
    "home.heroSubtitle":
      "One OpenAI-compatible API for model discovery, provider routing, credits, usage analytics, and bring-your-own provider keys.",
    "home.stepCreateKey": "1. Create key",
    "home.stepPlayground": "2. Try Playground",
    "home.stepCopyCode": "3. Copy SDK code",
    "home.openDashboard": "Open Dashboard",
    "home.openWorkspaces": "Open Workspaces",
    "home.getApiKey": "Get API Key",
    "home.exploreModels": "Explore Models",
    "home.statSdk": "Compatible SDK",
    "home.statProviders": "Providers wired",
    "home.statModels": "Public catalog models",
    "home.statByok": "Encrypted vault",
    "home.statBuild": "Current build",
    "home.metricsLabel": "Gateway metrics",
    "home.featuredAgentsEyebrow": "Featured Agents",
    "home.featuredAgentsTitle": "Apps building on the gateway.",
    "home.viewApps": "View apps",
    "home.featureOneApi": "One API for Any Model",
    "home.featureOneApiBody":
      "Call models through a single OpenAI-compatible interface, with catalog pages, docs, and examples built into the product.",
    "home.featureRouting": "Provider Routing",
    "home.featureRoutingBody":
      "Route by provider order, allowlists, price ceilings, fallbacks, aliases, and multi-model retry chains.",
    "home.featureUsage": "Usage and Spend Control",
    "home.featureUsageBody":
      "Track requests, tokens, cost, latency, credits, key limits, audit events, and billing history from the dashboard.",
    "home.featureByok": "BYOK and Data Policies",
    "home.featureByokBody":
      "Store provider keys in an encrypted vault today, with routing policies and enterprise controls on the roadmap.",
    "home.trustEyebrow": "Trust surfaces",
    "home.trustTitle": "Verify the gateway before production traffic.",
    "home.trustStatus": "Live status",
    "home.trustStatusBody":
      "Check provider health, incident history, JSON status, and RSS feeds.",
    "home.trustPricing": "Transparent pricing",
    "home.trustPricingBody":
      "Review credit packs, BYOK policy, and current per-model token rates.",
    "home.trustApi": "API contract",
    "home.trustApiBody":
      "Inspect OpenAI-compatible endpoints, examples, errors, and OpenAPI files.",
    "home.trustDatasets": "Public datasets",
    "home.trustDatasetsBody":
      "Download daily model, provider, and app datasets with citation headers.",
    "home.featuredModelsEyebrow": "Featured Models",
    "home.featuredModelsTitle": "Start with reliable default models.",
    "home.viewModels": "View models",
    "home.announcementsEyebrow": "Recent Announcements",
    "home.announcementsTitle": "What changed in the gateway.",
    "home.agentCoding": "Coding Agent",
    "home.agentCodingTag": "coding",
    "home.agentResearch": "Research Agent",
    "home.agentResearchTag": "research",
    "home.agentSupport": "Support Copilot",
    "home.agentSupportTag": "support",
    "home.announcementPlaygroundTitle": "Shareable Playground handoff",
    "home.announcementPlaygroundBody":
      "Chat, Models, Compare, Pricing, and model detail pages now hand selected models into Playground with safe share links.",
    "home.announcementAppsTitle": "Public app directory and attribution",
    "home.announcementAppsBody":
      "Register client apps, verify ownership, and publish public app ranking pages.",
    "home.announcementRoutingTitle": "OpenRouter-style routing policy",
    "home.announcementRoutingBody":
      "Provider order, allowlists, fallbacks, price ceilings, and data-policy filters are now in the gateway path.",
    "home.announcementBillingTitle": "Credits wallet and receipts",
    "home.announcementBillingBody":
      "Stripe events, credit ledger, receipts, low-balance settings, and billing exports are ready for production configuration.",
    "home.footerBody":
      "A self-hostable AI gateway for model discovery, routing, credits, and developer-friendly compatibility.",
    "home.footerProduct": "Product",
    "home.footerDevelopers": "Developers",
    "home.footerCompany": "Company",
    "home.footerConnect": "Connect",
    "announcements.eyebrow": "Announcements",
    "announcements.title": "Follow the gateway release track.",
    "announcements.subtitle":
      "Release notes for public product surfaces, compatibility changes, routing policy, billing readiness, and developer experience.",
    "announcements.summaryLabel": "Announcement summary",
    "announcements.summaryPosts": "Published updates",
    "announcements.summaryLatest": "Latest milestone",
    "announcements.summaryStatus": "Operations link",
    "announcements.summaryStatusValue": "Status",
    "announcements.readMore": "View surface",
    "announcements.labelPlatform": "Platform",
    "announcements.labelRouting": "Routing",
    "announcements.labelBilling": "Billing",
    "support.eyebrow": "Support",
    "support.routingEyebrow": "Routing triage",
    "support.routingTitle": "Provider policy conflicts",
    "support.routingBody":
      "Use these reason codes with Dashboard simulations and openrouter_metadata.filtered_routes to explain why a provider was skipped before fallback. Copy the Dashboard diagnosis when price limits, capability policy, or provider availability affect routing.",
    "support.routingExample": "Example",
    "apiReference.routingReasons": "Filtered route reasons",
    "apiReference.routingReasonCode": "Reason code",
    "apiReference.routingReasonMeaning": "Meaning",
    "apiReference.routingReasonAction": "Operator action",
    "routing.filterReason.data_policy_mismatch.label":
      "Data policy requires a stricter provider",
    "routing.filterReason.data_policy_mismatch.action":
      "Use a ZDR-capable route or relax data_collection/zdr for non-sensitive traffic.",
    "routing.filterReason.data_policy_mismatch.example":
      "provider.zdr=true excludes an endpoint that does not advertise zero-data-retention support.",
    "routing.filterReason.distillable_text_required.label":
      "Distillable-text policy not supported",
    "routing.filterReason.distillable_text_required.action":
      "Choose a provider that supports distillable text.",
    "routing.filterReason.distillable_text_required.example":
      "The request requires distillable text, but this endpoint does not publish that capability.",
    "routing.filterReason.max_price_exceeded.label":
      "Price cap would be exceeded",
    "routing.filterReason.max_price_exceeded.action":
      "Raise max_price or choose a cheaper model/provider before retrying the request.",
    "routing.filterReason.max_price_exceeded.example":
      "provider.max_price.completion is below the endpoint output-token price.",
    "routing.filterReason.model_parameter_unsupported.label":
      "Requested parameter is unsupported",
    "routing.filterReason.model_parameter_unsupported.action":
      "Remove unsupported request parameters or route to a model that explicitly supports them.",
    "routing.filterReason.model_parameter_unsupported.example":
      "provider.require_parameters=true excludes an endpoint that does not support a requested parameter.",
    "routing.filterReason.prompt_cache_control_unsupported.label":
      "Prompt cache control is unsupported",
    "routing.filterReason.prompt_cache_control_unsupported.action":
      "Disable cache_control or use an Anthropic cache route.",
    "routing.filterReason.prompt_cache_control_unsupported.example":
      "The request includes cache_control, but the endpoint has no certified prompt-cache support.",
    "routing.filterReason.provider_capability_missing.label":
      "Provider capability is missing",
    "routing.filterReason.provider_capability_missing.action":
      "Pick a provider with the requested tool or JSON capability.",
    "routing.filterReason.provider_capability_missing.example":
      "The request includes tools or JSON output, but the endpoint lacks that capability.",
    "routing.filterReason.provider_ignored.label":
      "Provider is ignored by policy",
    "routing.filterReason.provider_ignored.action":
      "Relax provider.ignore or pick another provider if the user intentionally blocked this route.",
    "routing.filterReason.provider_ignored.example":
      "provider.ignore includes this provider slug.",
    "routing.filterReason.provider_not_in_only.label":
      "Provider is outside the only list",
    "routing.filterReason.provider_not_in_only.action":
      "Add the provider to only or clear the provider-only constraint.",
    "routing.filterReason.provider_not_in_only.example":
      "provider.only names other providers and excludes this provider.",
    "routing.filterReason.provider_not_in_order.label":
      "Provider is outside the order list",
    "routing.filterReason.provider_not_in_order.action":
      "Add the provider to order or remove the custom order constraint.",
    "routing.filterReason.provider_not_in_order.example":
      "A strict provider.order excludes routes that are not listed.",
    "routing.filterReason.provider_unavailable.label":
      "Provider is currently unavailable",
    "routing.filterReason.provider_unavailable.action":
      "Check the provider status page and recent health before escalating to provider support.",
    "routing.filterReason.provider_unavailable.example":
      "The endpoint is disabled or currently fails the provider health check.",
    "routing.filterReason.quantization_mismatch.label":
      "Quantization does not match policy",
    "routing.filterReason.quantization_mismatch.action":
      "Relax quantizations or choose a matching model.",
    "routing.filterReason.quantization_mismatch.example":
      "provider.quantizations does not include the endpoint quantization.",
    "support.title": "Hello, how can we help you?",
    "support.subtitle":
      "Find answers in the documentation, review account and billing details, check provider status, or prepare for an enterprise rollout.",
    "support.resourcesLabel": "Support resources",
    "support.open": "Open",
    "support.api": "API and SDK integration",
    "support.apiBody":
      "Check authentication, OpenAI-compatible endpoints, request parameters, routing headers, and copyable SDK examples.",
    "support.apiLabel": "Developers",
    "support.billing": "Credits and billing",
    "support.billingBody":
      "Review wallet balance, ledger entries, top-up status, Stripe references, receipts, and low-balance settings.",
    "support.billingLabel": "Account",
    "support.status": "Provider status",
    "support.statusBody":
      "See provider health, weighted latency, upstream error rates, recent incidents, and feature availability.",
    "support.statusLabel": "Operations",
    "support.security": "Security and enterprise",
    "support.securityBody":
      "Review identity, policy, privacy, audit, workspace, and commercial readiness before larger rollouts.",
    "support.securityLabel": "Enterprise",
    "support.readinessEyebrow": "Support readiness",
    "support.readinessTitle":
      "Make support observable before adding a ticket queue.",
    "support.readinessBody":
      "A commercial gateway needs self-serve answers, account evidence, live status, and eventually human escalation with audit context.",
    "support.ready": "Ready",
    "support.partial": "Partial",
    "support.planned": "Planned",
    "support.readyDocs": "Self-serve docs",
    "support.readyDocsBody":
      "Docs, API reference, examples, playground, and model pages cover the first integration path.",
    "support.readyStatus": "Status visibility",
    "support.readyStatusBody":
      "The public status page exposes provider health and incident context for login-free checks.",
    "support.readyBilling": "Billing evidence",
    "support.readyBillingBody":
      "Billing surfaces show ledger, Stripe references, receipts, and exports while production Stripe is still being finalized.",
    "support.readyHuman": "Human escalation",
    "support.readyHumanBody":
      "A dedicated support inbox, ticket ids, SLA timers, and admin support console are planned for commercial release.",
    "support.billingOpsEyebrow": "Billing operations",
    "support.billingOpsTitle": "Account billing investigation links",
    "support.billingOpsBody":
      "Use these authenticated surfaces to inspect credits, invoices, receipts, budget risk, and reconciliation exports during support or finance reviews.",
    "support.billingOpsConsole": "Billing console",
    "support.billingOpsConsoleBody":
      "Review wallet balance, top-up controls, spend guardrails, attribution, receipt links, and scoped export URLs.",
    "support.billingOpsConsoleLabel": "Console",
    "support.billingOpsInvestigation": "Investigation API",
    "support.billingOpsInvestigationBody":
      "Open one account snapshot with wallet state, warning alerts, key risk, recent ledger rows, and receipts.",
    "support.billingOpsInvestigationLabel": "Snapshot",
    "support.billingOpsTicketManifest": "Ticket manifest",
    "support.billingOpsTicketManifestBody":
      "List every billing support-ticket draft queue with ticket, CSV, report, and resolve links in one authenticated manifest.",
    "support.billingOpsTicketManifestLabel": "Tickets",
    "support.billingOpsTicketManifestReport": "Ticket manifest report",
    "support.billingOpsTicketManifestReportBody":
      "Download a Markdown handoff report that groups billing support-ticket queues with ticket, CSV, report, and resolve links.",
    "support.billingOpsTicketManifestReportLabel": "Markdown",
    "support.billingOpsTicketManifestWarnings": "Warning ticket manifest",
    "support.billingOpsTicketManifestWarningsBody":
      "Open only warning-level billing support queues for faster payment, receipt, budget, and API-key risk triage.",
    "support.billingOpsTicketManifestWarningsLabel": "Warnings",
    "support.billingOpsTicketManifestWarningsCsv": "Warning ticket CSV",
    "support.billingOpsTicketManifestWarningsCsvBody":
      "Export warning-level billing support queues as CSV for spreadsheets, batch ticket imports, or finance handoff.",
    "support.billingOpsTicketManifestWarningsCsvLabel": "CSV",
    "support.billingOpsTicketManifestWarningsTicket": "Warning ticket draft",
    "support.billingOpsTicketManifestWarningsTicketBody":
      "Generate one vendor-typed billing support ticket draft for the filtered warning queue manifest.",
    "support.billingOpsTicketManifestWarningsTicketLabel": "Ticket",
    "support.billingOpsTicketManifestRunbook": "Automation runbook",
    "support.billingOpsTicketManifestRunbookBody":
      "Generate the next heartbeat task package with priority queues, acceptance criteria, export links, and focused verification commands.",
    "support.billingOpsTicketManifestRunbookLabel": "Runbook",
    "support.billingOpsTicketManifestNextInput": "Heartbeat next input",
    "support.billingOpsTicketManifestNextInputBody":
      "Generate a machine-consumable input package that forces the next 15-minute heartbeat to complete 50+ meaningful product or verification items.",
    "support.billingOpsTicketManifestNextInputLabel": "Next input",
    "support.billingOpsTicketManifestNextInputMarkdown": "Next-input Markdown",
    "support.billingOpsTicketManifestNextInputMarkdownBody":
      "Download the heartbeat next-input package as a Markdown handoff with ready and blocked work items, entrypoints, and verification commands.",
    "support.billingOpsTicketManifestNextInputMarkdownLabel": "Markdown",
    "support.billingOpsTicketManifestNextInputCsv": "Next-input CSV",
    "support.billingOpsTicketManifestNextInputCsvBody":
      "Download the heartbeat next-input package as a CSV queue for operators, spreadsheets, or follow-up automation.",
    "support.billingOpsTicketManifestNextInputCsvLabel": "CSV",
    "support.billingOpsTicketManifestRuntimeManifest": "Runtime manifest",
    "support.billingOpsTicketManifestRuntimeManifestBody":
      "Merge runtime blockers, support queue tasking, entrypoints, and next heartbeat input into one machine-consumable automation package.",
    "support.billingOpsTicketManifestRuntimeManifestLabel": "Runtime",
    "support.billingOpsTicketManifestRuntimeBlockers": "Runtime blockers",
    "support.billingOpsTicketManifestRuntimeBlockersBody":
      "Open the current runtime blocker package with failed checks, actions, evidence, and verification commands.",
    "support.billingOpsTicketManifestRuntimeBlockersLabel": "Blockers JSON",
    "support.billingOpsTicketManifestRuntimeBlockersMarkdown":
      "Runtime blockers Markdown",
    "support.billingOpsTicketManifestRuntimeBlockersMarkdownBody":
      "Download the runtime blocker package as a Markdown handoff for support and the next heartbeat.",
    "support.billingOpsTicketManifestRuntimeBlockersMarkdownLabel":
      "Blockers Markdown",
    "support.billingOpsTicketManifestRuntimeBlockersCsv":
      "Runtime blockers CSV",
    "support.billingOpsTicketManifestRuntimeBlockersCsvBody":
      "Export runtime blocker rows as CSV for queue import and environment follow-up.",
    "support.billingOpsTicketManifestRuntimeBlockersCsvLabel": "Blockers CSV",
    "support.billingOpsTicketManifestRuntimeRemediationPlan":
      "Runtime remediation plan",
    "support.billingOpsTicketManifestRuntimeRemediationPlanBody":
      "Turn runtime blockers into a ranked remediation plan with support-ticket evidence, expected signals, and next heartbeat input.",
    "support.billingOpsTicketManifestRuntimeRemediationPlanLabel":
      "Remediation JSON",
    "support.billingOpsTicketManifestRuntimeRemediationPlanMarkdown":
      "Runtime remediation Markdown",
    "support.billingOpsTicketManifestRuntimeRemediationPlanMarkdownBody":
      "Download the remediation plan as a Markdown handoff for support and environment owners.",
    "support.billingOpsTicketManifestRuntimeRemediationPlanMarkdownLabel":
      "Remediation Markdown",
    "support.billingOpsTicketManifestRuntimeRemediationPlanCsv":
      "Runtime remediation CSV",
    "support.billingOpsTicketManifestRuntimeRemediationPlanCsvBody":
      "Export prioritized remediation rows as CSV for operator queues and follow-up tracking.",
    "support.billingOpsTicketManifestRuntimeRemediationPlanCsvLabel":
      "Remediation CSV",
    "support.billingOpsTicketManifestRoutingDiagnostic":
      "Routing diagnostic package",
    "support.billingOpsTicketManifestRoutingDiagnosticBody":
      "Export a routing support package with simulation request template, support_diagnostic fields, 50 ready checks, and next heartbeat input.",
    "support.billingOpsTicketManifestRoutingDiagnosticLabel": "Diagnostic JSON",
    "support.billingOpsTicketManifestRoutingDiagnosticMarkdown":
      "Routing diagnostic Markdown",
    "support.billingOpsTicketManifestRoutingDiagnosticMarkdownBody":
      "Download the routing diagnostic as a Markdown support handoff with request template, expected fields, and ticket evidence.",
    "support.billingOpsTicketManifestRoutingDiagnosticMarkdownLabel":
      "Diagnostic Markdown",
    "support.billingOpsTicketManifestRoutingDiagnosticCsv":
      "Routing diagnostic CSV",
    "support.billingOpsTicketManifestRoutingDiagnosticCsvBody":
      "Export routing diagnostic checklist rows as CSV for operator queues and support ticket follow-up.",
    "support.billingOpsTicketManifestRoutingDiagnosticCsvLabel":
      "Diagnostic CSV",
    "support.billingOpsTicketManifestRoutingDiagnosticTicket":
      "Routing diagnostic ticket",
    "support.billingOpsTicketManifestRoutingDiagnosticTicketBody":
      "Generate a support-ticket draft that attaches the routing diagnostic package, request template, expected fields, checklist rows, and next heartbeat input.",
    "support.billingOpsTicketManifestRoutingDiagnosticTicketLabel":
      "Diagnostic ticket",
    "support.billingOpsTicketManifestWorkOrder": "Automation work order",
    "support.billingOpsTicketManifestWorkOrderBody":
      "Generate a ranked 50+ item execution plan with evidence links, expected outputs, blockers, and next heartbeat input.",
    "support.billingOpsTicketManifestWorkOrderLabel": "Work order",
    "support.billingOpsTicketManifestWorkOrderMarkdown": "Work order Markdown",
    "support.billingOpsTicketManifestWorkOrderMarkdownBody":
      "Download the ranked 50+ item work order as a ticket-ready Markdown handoff for support or finance operators.",
    "support.billingOpsTicketManifestWorkOrderMarkdownLabel": "Markdown",
    "support.billingOpsTicketManifestWorkOrderCsv": "Work order CSV",
    "support.billingOpsTicketManifestWorkOrderCsvBody":
      "Download the ranked 50+ item work order as a CSV checklist with evidence links and next heartbeat input.",
    "support.billingOpsTicketManifestWorkOrderCsvLabel": "CSV",
    "support.billingOpsTicketManifestOperatorChecklist":
      "Ready operator checklist",
    "support.billingOpsTicketManifestOperatorChecklistBody":
      "Open the status-filtered operator checklist that marks ready, blocked, and completed work items for the next 15-minute heartbeat.",
    "support.billingOpsTicketManifestOperatorChecklistLabel": "Ready",
    "support.billingOpsTicketManifestOperatorChecklistMarkdown":
      "Ready checklist Markdown",
    "support.billingOpsTicketManifestOperatorChecklistMarkdownBody":
      "Download the ready work items as a Markdown operator handoff with status reasons, owner hints, evidence links, and verification commands.",
    "support.billingOpsTicketManifestOperatorChecklistMarkdownLabel":
      "Checklist Markdown",
    "support.billingOpsTicketManifestOperatorChecklistJsonl":
      "Ready checklist JSONL",
    "support.billingOpsTicketManifestOperatorChecklistJsonlBody":
      "Download one ready work item per JSONL line for queue ingestion, automated retries, and the next heartbeat handoff.",
    "support.billingOpsTicketManifestOperatorChecklistJsonlLabel":
      "Checklist JSONL",
    "support.billingOpsTicketManifestOperatorChecklistCsv":
      "Ready checklist CSV",
    "support.billingOpsTicketManifestOperatorChecklistCsvBody":
      "Download the ready work items as a CSV queue with owner hints, verification commands, evidence links, and next heartbeat input.",
    "support.billingOpsTicketManifestOperatorChecklistCsvLabel":
      "Checklist CSV",
    "support.billingOpsTicketManifestOperatorDispatch":
      "Operator dispatch plan",
    "support.billingOpsTicketManifestOperatorDispatchBody":
      "Group ready work items into lane-based execution batches with source ranks, evidence links, next API handoff, and verification commands.",
    "support.billingOpsTicketManifestOperatorDispatchLabel": "Dispatch",
    "support.billingOpsTicketManifestOperatorDispatchMarkdown":
      "Dispatch Markdown",
    "support.billingOpsTicketManifestOperatorDispatchMarkdownBody":
      "Download the lane-based dispatch plan as a Markdown handoff for support, finance, or automation operators.",
    "support.billingOpsTicketManifestOperatorDispatchMarkdownLabel":
      "Dispatch Markdown",
    "support.billingOpsTicketManifestOperatorDispatchJsonl": "Dispatch JSONL",
    "support.billingOpsTicketManifestOperatorDispatchJsonlBody":
      "Stream one queued dispatch item per JSONL line for automated queue ingestion and retry workers.",
    "support.billingOpsTicketManifestOperatorDispatchJsonlLabel":
      "Dispatch JSONL",
    "support.billingOpsTicketManifestOperatorDispatchCsv": "Dispatch CSV",
    "support.billingOpsTicketManifestOperatorDispatchCsvBody":
      "Export queued dispatch rows with lanes, source ranks, evidence, owners, and verification commands.",
    "support.billingOpsTicketManifestOperatorDispatchCsvLabel": "Dispatch CSV",
    "support.billingOpsTicketManifestOperatorDispatchReport": "Dispatch report",
    "support.billingOpsTicketManifestOperatorDispatchReportBody":
      "Summarize ready lanes, verification commands, risks, entrypoints, and next heartbeat input for the next 15-minute operator run.",
    "support.billingOpsTicketManifestOperatorDispatchReportLabel":
      "Dispatch report",
    "support.billingOpsTicketManifestOperatorDispatchReportMarkdown":
      "Dispatch report Markdown",
    "support.billingOpsTicketManifestOperatorDispatchReportMarkdownBody":
      "Download the lane report as a Markdown handoff with risks, mitigations, and the next API to consume.",
    "support.billingOpsTicketManifestOperatorDispatchReportMarkdownLabel":
      "Report Markdown",
    "support.billingOpsTicketManifestOperatorDispatchReportCsv":
      "Dispatch report CSV",
    "support.billingOpsTicketManifestOperatorDispatchReportCsvBody":
      "Export one row per execution lane with owner hints, source ranks, evidence links, and verification commands.",
    "support.billingOpsTicketManifestOperatorDispatchReportCsvLabel":
      "Report CSV",
    "support.billingOpsTicketManifestOperatorBrief": "Operator brief",
    "support.billingOpsTicketManifestOperatorBriefBody":
      "Open the compact next-heartbeat brief with the first ready lane, dispatch id, support links, risks, and verification commands.",
    "support.billingOpsTicketManifestOperatorBriefLabel": "Brief",
    "support.billingOpsTicketManifestOperatorBriefMarkdown":
      "Operator brief Markdown",
    "support.billingOpsTicketManifestOperatorBriefMarkdownBody":
      "Download the compact operator brief as a Markdown handoff for the next 15-minute heartbeat.",
    "support.billingOpsTicketManifestOperatorBriefMarkdownLabel":
      "Brief Markdown",
    "support.billingOpsTicketManifestOperatorBriefCsv": "Operator brief CSV",
    "support.billingOpsTicketManifestOperatorBriefCsvBody":
      "Export top execution lanes as a compact CSV queue with dispatch ids, evidence, and verification commands.",
    "support.billingOpsTicketManifestOperatorBriefCsvLabel": "Brief CSV",
    "support.billingOpsTicketManifestOperatorReadyPack": "Operator ready pack",
    "support.billingOpsTicketManifestOperatorReadyPackBody":
      "Open the first 20 ready dispatch items with lane context, evidence, verification commands, blockers, and next heartbeat input.",
    "support.billingOpsTicketManifestOperatorReadyPackLabel": "Ready pack",
    "support.billingOpsTicketManifestOperatorReadyPackMarkdown":
      "Operator ready pack Markdown",
    "support.billingOpsTicketManifestOperatorReadyPackMarkdownBody":
      "Download the ready pack as a Markdown handoff for the next 15-minute heartbeat.",
    "support.billingOpsTicketManifestOperatorReadyPackMarkdownLabel":
      "Ready pack Markdown",
    "support.billingOpsTicketManifestOperatorReadyPackCsv":
      "Operator ready pack CSV",
    "support.billingOpsTicketManifestOperatorReadyPackCsvBody":
      "Export ready execution items as CSV for support or automation queues.",
    "support.billingOpsTicketManifestOperatorReadyPackCsvLabel":
      "Ready pack CSV",
    "support.billingOpsTicketManifestOperatorReadyPackReport":
      "Ready pack report",
    "support.billingOpsTicketManifestOperatorReadyPackReportBody":
      "Open the ready-pack acceptance report with lane coverage, verification coverage, blockers, and the next heartbeat handoff.",
    "support.billingOpsTicketManifestOperatorReadyPackReportLabel":
      "Ready report",
    "support.billingOpsTicketManifestOperatorReadyPackReportMarkdown":
      "Ready pack report Markdown",
    "support.billingOpsTicketManifestOperatorReadyPackReportMarkdownBody":
      "Download the ready-pack acceptance report as a Markdown handoff before the next 15-minute heartbeat.",
    "support.billingOpsTicketManifestOperatorReadyPackReportMarkdownLabel":
      "Ready report Markdown",
    "support.billingOpsTicketManifestOperatorReadyPackReportCsv":
      "Ready pack report CSV",
    "support.billingOpsTicketManifestOperatorReadyPackReportCsvBody":
      "Export lane coverage and acceptance checks as CSV for automation queues.",
    "support.billingOpsTicketManifestOperatorReadyPackReportCsvLabel":
      "Ready report CSV",
    "support.billingOpsTicketManifestOperatorApplyRequestPack":
      "Apply request pack",
    "support.billingOpsTicketManifestOperatorApplyRequestPackBody":
      "Open API-key closure apply and audit verification requests with close, re-open, and wait decisions for support tooling.",
    "support.billingOpsTicketManifestOperatorApplyRequestPackLabel":
      "Apply pack",
    "support.billingOpsTicketManifestOperatorApplyRequestPackMarkdown":
      "Apply request pack Markdown",
    "support.billingOpsTicketManifestOperatorApplyRequestPackMarkdownBody":
      "Download the API-key closure apply request pack as a Markdown handoff for operators.",
    "support.billingOpsTicketManifestOperatorApplyRequestPackMarkdownLabel":
      "Apply Markdown",
    "support.billingOpsTicketManifestOperatorApplyRequestPackCsv":
      "Apply request pack CSV",
    "support.billingOpsTicketManifestOperatorApplyRequestPackCsvBody":
      "Export one row per API-key closure action with apply request, audit verification request, evidence, and next step.",
    "support.billingOpsTicketManifestOperatorApplyRequestPackCsvLabel":
      "Apply CSV",
    "support.billingOpsTicketManifestOperatorApplyReceipt": "Apply receipt API",
    "support.billingOpsTicketManifestOperatorApplyReceiptBody":
      "POST an apply_operator_request body here to persist a structured close, re-open, or wait receipt into the durable support action log.",
    "support.billingOpsTicketManifestOperatorApplyReceiptLabel": "POST receipt",
    "support.billingOpsTicketManifestSupportActionLog": "Support action log",
    "support.billingOpsTicketManifestSupportActionLogBody":
      "Open persisted operator apply receipts with actor, evidence, audit verification, and durable action-log ids for support closeout.",
    "support.billingOpsTicketManifestSupportActionLogLabel": "Action log",
    "support.billingOpsTicketManifestSupportActionLogMarkdown":
      "Support action log Markdown",
    "support.billingOpsTicketManifestSupportActionLogMarkdownBody":
      "Download persisted support actions as a Markdown handoff for operator review and ticket closeout.",
    "support.billingOpsTicketManifestSupportActionLogMarkdownLabel":
      "Log Markdown",
    "support.billingOpsTicketManifestSupportActionLogCsv":
      "Support action log CSV",
    "support.billingOpsTicketManifestSupportActionLogCsvBody":
      "Export persisted support actions as CSV for support queues, audit review, and billing operations.",
    "support.billingOpsTicketManifestSupportActionLogCsvLabel": "Log CSV",
    "support.billingOpsApiKeyCreateFailureLog": "API key create failure intake",
    "support.billingOpsApiKeyCreateFailureLogBody":
      "Open only Dashboard-submitted API key creation failure receipts with actor, workspace, controls, and support diagnostic evidence.",
    "support.billingOpsApiKeyCreateFailureLogLabel": "Key failures",
    "support.billingOpsApiKeyCreateFailureMarkdown": "API key failure Markdown",
    "support.billingOpsApiKeyCreateFailureMarkdownBody":
      "Download recorded API key creation failure diagnostics as a support handoff for retry, auth, and workspace investigation.",
    "support.billingOpsApiKeyCreateFailureMarkdownLabel": "Failure Markdown",
    "support.billingOpsApiKeyCreateFailureCsv": "API key failure CSV",
    "support.billingOpsApiKeyCreateFailureCsvBody":
      "Export API key creation failure receipts as CSV for support queues and operator follow-up.",
    "support.billingOpsApiKeyCreateFailureCsvLabel": "Failure CSV",
    "support.billingOpsApiKeyCreateFailureRetryable":
      "Retryable API key failures",
    "support.billingOpsApiKeyCreateFailureRetryableBody":
      "Open recorded create-key failure receipts whose retry guidance allows the user or support operator to retry safely.",
    "support.billingOpsApiKeyCreateFailureRetryableLabel": "Retryable",
    "support.billingOpsApiKeyCreateFailureRefreshSession":
      "Refresh-session key failures",
    "support.billingOpsApiKeyCreateFailureRefreshSessionBody":
      "Open recorded create-key failures whose guidance asks the user to refresh the session before retrying.",
    "support.billingOpsApiKeyCreateFailureRefreshSessionLabel":
      "Refresh session",
    "support.billingOpsApiKeyRetryOutcomeReceipt":
      "API key retry outcome receipt",
    "support.billingOpsApiKeyRetryOutcomeReceiptBody":
      "Record whether the guided API key retry created the key or remained blocked, then return closeout evidence for the support ticket.",
    "support.billingOpsApiKeyRetryOutcomeReceiptLabel": "Retry outcome",
    "support.billingOpsApiKeyModelsProbeFailureLog":
      "API key models probe failures",
    "support.billingOpsApiKeyModelsProbeFailureLogBody":
      "Open Dashboard-submitted /v1/models probe receipts with endpoint status, model count, key last4, and non-secret support evidence.",
    "support.billingOpsApiKeyModelsProbeFailureLogLabel": "Models probes",
    "support.billingOpsApiKeyModelsProbeFailureMarkdown":
      "Models probe failure Markdown",
    "support.billingOpsApiKeyModelsProbeFailureMarkdownBody":
      "Download recorded API key /v1/models probe failures as a Markdown handoff for catalog, auth, and gateway readiness review.",
    "support.billingOpsApiKeyModelsProbeFailureMarkdownLabel": "Probe Markdown",
    "support.billingOpsApiKeyModelsProbeFailureCsv": "Models probe failure CSV",
    "support.billingOpsApiKeyModelsProbeFailureCsvBody":
      "Export API key /v1/models probe receipts as CSV for support queues and endpoint availability follow-up.",
    "support.billingOpsApiKeyModelsProbeFailureCsvLabel": "Probe CSV",
    "support.apiKeyRetryOutcomeTitle": "API key retry outcome console",
    "support.apiKeyRetryOutcomeBody":
      "Load retryable API key creation failures, prefill the exact source action-log id, and record whether the guided retry created the key or still needs support follow-up.",
    "support.apiKeyRetryOutcomeRowsTitle": "Retryable failure receipts",
    "support.apiKeyRetryOutcomeRowsLoad": "Load retryable failures",
    "support.apiKeyRetryOutcomeRowsLoading": "Loading failures...",
    "support.apiKeyRetryOutcomeRowsSelect": "Select source action-log row",
    "support.apiKeyRetryOutcomeMissingKey":
      "Enter a management key before loading retryable API key failures.",
    "support.apiKeyRetryOutcomeEmpty":
      "No retryable API key failure receipts matched the current queue.",
    "support.apiKeyRetryOutcomePrefilledNote":
      "Retry outcome prepared from source action log:",
    "support.apiKeyRetryOutcomeActionLogId": "Source action-log id",
    "support.apiKeyRetryOutcomeRetryAction": "Retry action",
    "support.apiKeyRetryOutcomeResult": "Retry outcome",
    "support.apiKeyRetryOutcomeNotePlaceholder":
      "Describe what happened when support or the user retried API key creation.",
    "support.apiKeyRetryOutcomeExactSource": "Exact source log",
    "support.apiKeyRetryOutcomeRefreshSessionQueue": "Refresh-session queue",
    "support.apiKeyRetryOutcomeSubmit": "Record retry outcome",
    "support.apiKeyRetryOutcomeSubmitting": "Recording outcome...",
    "support.apiKeyRetryOutcomeInvalidResponse":
      "Retry outcome response was not valid JSON.",
    "support.apiKeyRetryOutcomeRecorded": "Retry outcome recorded",
    "support.apiKeyRetryOutcomeBlocked": "Retry outcome blocked",
    "support.apiKeyRetryOutcomeFailed": "Retry outcome failed",
    "support.apiKeyRetryOutcomeCloseAllowed": "Close ticket allowed",
    "support.apiKeyRetryOutcomeCloseoutAction": "Retry closeout action",
    "support.apiKeyRetryOutcomeCloseoutSubmit": "Apply retry closeout",
    "support.apiKeyRetryOutcomeCloseoutSubmitting":
      "Applying retry closeout...",
    "support.apiKeyRetryOutcomeCloseoutRecorded":
      "Retry closeout receipt recorded",
    "support.billingOpsTicketManifestSupportCloseoutLog":
      "Closeout receipt history",
    "support.billingOpsTicketManifestSupportCloseoutLogBody":
      "Review recorded support closeout receipts with their source action-log evidence.",
    "support.billingOpsTicketManifestSupportCloseoutLogLabel": "Closeout log",
    "support.billingOpsTicketManifestSupportCloseoutLogMarkdown":
      "Closeout receipt Markdown",
    "support.billingOpsTicketManifestSupportCloseoutLogMarkdownBody":
      "Download recorded closeout receipts as a support-ticket audit handoff.",
    "support.billingOpsTicketManifestSupportCloseoutLogMarkdownLabel":
      "Closeout Markdown",
    "support.billingOpsTicketManifestSupportCloseoutLogCsv":
      "Blocked closeout CSV",
    "support.billingOpsTicketManifestSupportCloseoutLogCsvBody":
      "Export blocked closeout receipts with reasons so operators can fix evidence gaps.",
    "support.billingOpsTicketManifestSupportCloseoutLogCsvLabel": "Blocked CSV",
    "support.billingOpsTicketManifestSupportCloseoutLogReplayClose":
      "Replay close-ticket receipts",
    "support.billingOpsTicketManifestSupportCloseoutLogReplayCloseBody":
      "Filter durable replay handoff receipts to close-ticket decisions ready for support lead attachment.",
    "support.billingOpsTicketManifestSupportCloseoutLogReplayCloseLabel":
      "Replay close",
    "support.billingOpsTicketManifestSupportCloseoutLogReplayHoldCsv":
      "Replay hold-ticket CSV",
    "support.billingOpsTicketManifestSupportCloseoutLogReplayHoldCsvBody":
      "Export replay handoff hold-ticket receipts so unresolved child evidence stays visible in the support queue.",
    "support.billingOpsTicketManifestSupportCloseoutLogReplayHoldCsvLabel":
      "Replay hold CSV",
    "support.billingOpsTicketManifestSupportCloseoutAuditSummary":
      "Closeout audit summary",
    "support.billingOpsTicketManifestSupportCloseoutAuditSummaryBody":
      "Summarize recorded and blocked closeout receipts for support lead review, grouped by close-ready, replay, evidence, and audit gaps.",
    "support.billingOpsTicketManifestSupportCloseoutAuditSummaryLabel":
      "Audit summary",
    "support.billingOpsTicketManifestSupportCloseoutAuditSummaryMarkdown":
      "Closeout audit Markdown",
    "support.billingOpsTicketManifestSupportCloseoutAuditSummaryMarkdownBody":
      "Download a support-lead handoff with close-ready counts, replay queues, evidence gaps, and receipt links.",
    "support.billingOpsTicketManifestSupportCloseoutAuditSummaryMarkdownLabel":
      "Audit Markdown",
    "support.billingOpsTicketManifestSupportCloseoutAuditSummaryCsv":
      "Closeout audit CSV",
    "support.billingOpsTicketManifestSupportCloseoutAuditSummaryCsvBody":
      "Export lead review rows with status counts, sample receipts, action logs, and next operator steps.",
    "support.billingOpsTicketManifestSupportCloseoutAuditSummaryCsvLabel":
      "Audit CSV",
    "support.billingOpsTicketManifestSupportCloseoutBatchHistory":
      "Batch closeout history",
    "support.billingOpsTicketManifestSupportCloseoutBatchHistoryBody":
      "Review persisted batch closeout receipts with child outcomes, selected rows, and ticket evidence links.",
    "support.billingOpsTicketManifestSupportCloseoutBatchHistoryLabel":
      "Batch history",
    "support.billingOpsTicketManifestSupportCloseoutBatchHistoryMarkdown":
      "Batch closeout Markdown",
    "support.billingOpsTicketManifestSupportCloseoutBatchHistoryMarkdownBody":
      "Download batch-level closeout evidence as a support-ticket handoff with child receipt links.",
    "support.billingOpsTicketManifestSupportCloseoutBatchHistoryMarkdownLabel":
      "Batch Markdown",
    "support.billingOpsTicketManifestSupportCloseoutBatchHistoryCsv":
      "Batch closeout CSV",
    "support.billingOpsTicketManifestSupportCloseoutBatchHistoryCsvBody":
      "Export batch-level closeout rows with recorded, blocked, selected, and evidence counts for support audit.",
    "support.billingOpsTicketManifestSupportCloseoutBatchHistoryCsvLabel":
      "Batch CSV",
    "support.closeoutAuditBatchTitle": "Closeout audit batch board",
    "support.closeoutAuditBatchBody":
      "Filter closeout audit receipts, export the same lead summary contract, and route close-ready or blocked receipts into a batch support action.",
    "support.closeoutAuditAppliedStatus": "Receipt status",
    "support.closeoutAuditCloseoutStatus": "Closeout state",
    "support.closeoutAuditFilterAll": "All",
    "support.closeoutAuditFilterRecorded": "Recorded",
    "support.closeoutAuditFilterBlocked": "Blocked",
    "support.closeoutAuditFilterReady": "Ready to close",
    "support.closeoutAuditFilterEvidence": "Evidence missing",
    "support.closeoutAuditFilterAudit": "Audit missing",
    "support.closeoutAuditFilterDryRun": "Dry-run only",
    "support.closeoutAuditJson": "Filtered JSON",
    "support.closeoutAuditMarkdown": "Filtered Markdown",
    "support.closeoutAuditCsv": "Filtered CSV",
    "support.closeoutAuditFilteredQueue": "Filtered audit queue",
    "support.closeoutAuditLeadDecision": "Lead decision",
    "support.closeoutAuditBatchAction": "Batch action",
    "support.closeoutAuditBatchStatus": "Closeout status",
    "support.closeoutAuditBatchEvidence": "Required evidence",
    "support.closeoutAuditBatchSummary": "Audit summary",
    "support.closeoutAuditBatchReconcile": "Reconcile rows",
    "support.closeoutAuditBatchCsv": "Batch CSV",
    "support.closeoutAuditSummaryLoad": "Load summary",
    "support.closeoutAuditSummaryLoading": "Loading summary...",
    "support.closeoutAuditSummaryEmpty":
      "No audit summary rows match this filter.",
    "support.closeoutAuditSummaryTotalReceipts": "Total receipts",
    "support.closeoutAuditSummaryCloseReady": "Close-ready",
    "support.closeoutAuditSummaryBlockedReplay": "Replay blockers",
    "support.closeoutAuditSummaryFinalGateReceipts": "Final gate receipts",
    "support.closeoutAuditSummaryFinalGateReady": "Gate ready",
    "support.closeoutAuditSummaryFinalGateHold": "Gate hold",
    "support.closeoutAuditSummaryFinalGateCoverage": "Gate coverage",
    "support.closeoutAuditSummaryFinalGateRepair": "Gate repair",
    "support.closeoutAuditSummaryFinalGateEmpty": "Gate empty",
    "support.closeoutAuditSummaryFinalGateBlocked": "Gate blocked",
    "support.closeoutBatchSubmitTitle": "Apply batch closeout",
    "support.closeoutBatchSubmitBody":
      "Select audited closeout rows, submit the batch action with a management key, and copy the resulting receipt into the support ticket.",
    "support.closeoutBatchManagementKey": "Management key",
    "support.closeoutBatchSelectedReceipts": "Selected receipt IDs",
    "support.closeoutBatchSelectedActions": "Selected action log IDs",
    "support.closeoutBatchEvidenceHrefs": "Evidence hrefs",
    "support.closeoutBatchOperatorNote": "Operator note",
    "support.closeoutBatchOperatorNotePlaceholder":
      "Describe the batch evidence attached to these ticket closeouts.",
    "support.closeoutBatchSelectAll":
      "Apply to all rows matching the selected filter",
    "support.closeoutBatchRequest": "Batch request",
    "support.closeoutBatchSubmit": "Apply batch",
    "support.closeoutBatchSubmitting": "Applying batch...",
    "support.closeoutBatchInvalidResponse":
      "Batch closeout endpoint returned an invalid response.",
    "support.closeoutBatchRecorded": "Batch receipt recorded",
    "support.closeoutBatchBlocked": "Batch closeout blocked",
    "support.closeoutBatchFailed": "Batch closeout failed",
    "support.closeoutBatchReceipt": "Batch receipt",
    "support.closeoutBatchLeadDecision": "Lead decision",
    "support.closeoutBatchRequested": "Requested",
    "support.closeoutBatchRecordedCount": "Recorded",
    "support.closeoutBatchBlockedCount": "Blocked",
    "support.closeoutBatchSkippedCount": "Skipped",
    "support.closeoutBatchChildReceipts": "Child receipts",
    "support.closeoutBatchSkippedRows": "Skipped rows",
    "support.closeoutBatchHandoff": "Support-ticket handoff",
    "support.closeoutBatchHistoryTitle": "Batch history console",
    "support.closeoutBatchHistoryBody":
      "Load persisted batch closeout history, inspect child receipt outcomes, copy ticket evidence, and identify blocked rows that need replay.",
    "support.closeoutBatchHistoryLoad": "Load history",
    "support.closeoutBatchHistoryLoading": "Loading history...",
    "support.closeoutBatchHistoryMissingKey":
      "Enter a management key before loading batch history.",
    "support.closeoutBatchHistoryEmpty":
      "No batch closeout history matched the selected filters.",
    "support.closeoutBatchHistoryEmptyTitle": "No loaded batch rows",
    "support.closeoutBatchHistoryEmptyBody":
      "Use the filters and management key to load persisted batch closeout receipts, or export the same queue as JSON, Markdown, or CSV.",
    "support.closeoutBatchHistoryTotalBatches": "Batches",
    "support.closeoutBatchHistoryChildReceipts": "Child receipts",
    "support.closeoutBatchHistoryBlocked": "Blocked children",
    "support.closeoutBatchHistoryCloseAllowed": "Close allowed",
    "support.closeoutBatchHistoryChildStatuses": "Child statuses",
    "support.closeoutBatchHistoryEvidence": "Copyable ticket evidence",
    "support.closeoutBatchHistoryChildReceipt": "Child receipt",
    "support.closeoutBatchHistoryReplayAuditFilter": "Replay audit",
    "support.closeoutBatchHistoryReplayAuditAll": "All replay states",
    "support.closeoutBatchHistoryReplayAuditRecorded": "Replay recorded",
    "support.closeoutBatchHistoryReplayAuditUnresolved": "Unresolved blocked",
    "support.closeoutBatchHistoryReplayAuditMixed": "Mixed replay",
    "support.closeoutBatchHistoryReplayAuditNone": "No replay needed",
    "support.closeoutBatchHistoryReplayAuditStatus": "Replay audit",
    "support.closeoutBatchHistoryReplayRecorded": "Replay recorded",
    "support.closeoutBatchHistoryReplayBlocked": "Replay blocked",
    "support.closeoutBatchHistoryUnresolvedBlocked": "Unresolved blocked",
    "support.closeoutBatchHistoryReplay": "Replay blocked rows",
    "support.closeoutBatchHistoryReplaying": "Replaying...",
    "support.closeoutBatchHistoryReplayMissingActionLog":
      "This batch row does not include a replayable action log id.",
    "support.closeoutBatchHistoryReplayResult": "Replay receipt handoff",
    "support.closeoutBatchHistoryReplayStatus": "Replay status",
    "support.closeoutBatchHistoryRefresh": "Refresh batch",
    "support.closeoutBatchHistoryNoStep":
      "Attach child receipt evidence before closing the support ticket.",
    "support.closeoutBatchHistoryReplayHandoff": "Close or hold replay handoff",
    "support.closeoutBatchHistoryReplayHandoffSubmit": "Apply replay handoff",
    "support.closeoutBatchHistoryReplayHandoffSubmitting":
      "Applying handoff...",
    "support.closeoutBatchHistoryReplayHandoffResult":
      "Durable replay handoff receipt",
    "support.closeoutLogReplayTitle": "Replay closeout-log filters",
    "support.closeoutLogReplayBody":
      "Load durable replay handoff closeout-log rows by close or hold decision, then export the same evidence as JSON, Markdown, or CSV for support-ticket closeout.",
    "support.closeoutLogReplayDecision": "Replay decision",
    "support.closeoutLogReplayAll": "All replay decisions",
    "support.closeoutLogReplayCloseTicket": "Close ticket",
    "support.closeoutLogReplayHoldTicket": "Hold ticket",
    "support.closeoutLogReplayFinalTicketState": "Final ticket state",
    "support.closeoutLogReplayAllStates": "All final states",
    "support.closeoutLogReplayClosed": "Closed",
    "support.closeoutLogReplayHeldOpen": "Held open",
    "support.closeoutLogReplayBlockedState": "Blocked",
    "support.closeoutLogFinalAuditGateStatus": "Final audit gate",
    "support.closeoutLogFinalAuditGateReceipt": "Final audit gate receipt",
    "support.closeoutLogFinalAuditGateReady": "Ready to close",
    "support.closeoutLogFinalAuditGateHold": "Hold open",
    "support.closeoutLogFinalAuditGateCoverage": "Coverage required",
    "support.closeoutLogFinalAuditGateRepair": "Repair required",
    "support.closeoutLogFinalAuditGateEmpty": "No gate evidence",
    "support.closeoutLogReplaySourceEntries": "Source entries",
    "support.finalHandoffReceipt": "Final receipt",
    "support.closeoutLogReplayLoad": "Load replay receipts",
    "support.closeoutLogReplayLoading": "Loading replay receipts...",
    "support.closeoutLogReplayMissingKey":
      "Enter a management key before loading replay closeout receipts.",
    "support.closeoutLogReplayEmpty":
      "No replay handoff closeout receipts matched the selected filters.",
    "support.closeoutLogReplayEmptyTitle": "No loaded replay receipts",
    "support.closeoutLogReplayEmptyBody":
      "Use the decision filter to isolate close-ticket or hold-ticket receipts, or export the same queue directly.",
    "support.closeoutLogReplayEvidence": "Replay decision evidence",
    "support.closeoutLogReplayEntries": "Replay receipts",
    "support.closeoutLogReplayReceipt": "Receipt",
    "support.externalTicketActionPacket": "External ticket action",
    "support.externalTicketAllowed": "External action allowed",
    "support.externalTicketBulkHandoff": "External ticket bulk handoff",
    "support.externalTicketReadyForClose": "External close ready",
    "support.externalTicketEvidenceCount": "External evidence links",
    "support.externalTicketNoteTemplate": "External ticket note",
    "support.externalTicketState": "External ticket state",
    "support.ticketReplayReceiptTitle":
      "Support-ticket replay receipt evidence",
    "support.ticketReplayReceiptBody":
      "Load the support-ticket draft receipt package, compare close-ticket versus hold-ticket replay evidence, and copy the exact handoff text for the operator queue.",
    "support.ticketReplayReceiptLoad": "Load ticket evidence",
    "support.ticketReplayReceiptLoading": "Loading ticket evidence...",
    "support.ticketReplayReceiptMissingKey":
      "Enter a management key before loading support-ticket replay evidence.",
    "support.ticketReplayReceiptEmpty":
      "The support-ticket draft did not include replay receipt evidence.",
    "support.ticketReplayReceiptEmptyTitle": "No loaded ticket evidence",
    "support.ticketReplayReceiptEmptyBody":
      "Use the management key to load the ticket draft, or export JSON, Markdown, and CSV evidence directly.",
    "support.ticketReplayReceiptEvidence": "Ticket evidence",
    "support.ticketReplayReceiptCloseCount": "Close receipts",
    "support.ticketReplayReceiptHoldCount": "Hold receipts",
    "support.ticketReplayReceiptSourceBatches": "Source batches",
    "support.ticketReplayReceiptChildReceipts": "Child receipts",
    "support.ticketReplayReceiptRecommendedAction": "Recommended action",
    "support.ticketReplayReceiptNextStep": "Next operator step",
    "support.ticketReplayActionTitle": "Final close/hold action pack",
    "support.ticketReplayActionBody":
      "Load the server-prepared action pack that turns replay receipt evidence into copyable close-ticket or hold-ticket request bodies.",
    "support.ticketReplayActionLoad": "Load action pack",
    "support.ticketReplayActionLoading": "Loading action pack...",
    "support.ticketReplayActionMissingKey":
      "Enter a management key before loading the replay action pack.",
    "support.ticketReplayActionEmpty":
      "No replay receipt action items are ready for this support ticket.",
    "support.ticketReplayActionEmptyTitle": "No loaded action pack",
    "support.ticketReplayActionEmptyBody":
      "Load the action pack after ticket evidence is available, or export the same close/hold actions directly.",
    "support.ticketReplayActionTotal": "Actions",
    "support.ticketReplayActionReady": "Ready",
    "support.ticketReplayActionClose": "Close actions",
    "support.ticketReplayActionHold": "Hold actions",
    "support.ticketReplayActionReceipts": "Receipts",
    "support.ticketReplayActionPersisted": "Recorded actions",
    "support.ticketReplayActionBlocked": "Blocked actions",
    "support.ticketReplayActionDurableEntries": "Durable entries",
    "support.ticketReplayActionLatestReceipt": "Latest receipt",
    "support.ticketReplayActionBlockers": "Blockers",
    "support.ticketReplayActionSubmit": "Submit receipt action",
    "support.ticketReplayActionSubmitting": "Submitting...",
    "support.ticketReplayActionRecorded": "Recorded",
    "support.ticketReplayActionRefresh": "Refresh status",
    "support.ticketReplayActionResult": "Receipt action result",
    "support.ticketReplayActionSubmitMissingRequest":
      "Load a valid replay action pack before submitting this receipt action.",
    "support.ticketFinalHandoffJson": "Final handoff JSON",
    "support.ticketFinalHandoffMarkdown": "Final handoff Markdown",
    "support.ticketFinalHandoffCsv": "Final handoff CSV",
    "support.ticketFinalTimelineJson": "Final timeline JSON",
    "support.ticketFinalTimelineMarkdown": "Final timeline Markdown",
    "support.ticketFinalTimelineCsv": "Final timeline CSV",
    "support.ticketFinalTimelineClosed": "Closed timeline",
    "support.ticketFinalTimelineHeldOpen": "Held-open timeline",
    "support.ticketFinalTimelineBlocked": "Blocked timeline",
    "support.ticketFinalTimelineCloseDecision": "Close decision timeline",
    "support.ticketFinalTimelineHoldDecision": "Hold decision timeline",
    "support.ticketFinalTimelineInlineTitle": "Final timeline drilldown",
    "support.ticketFinalTimelineInlineBody":
      "Load the filtered final ticket timeline in-place before closing, holding, or repairing a support ticket.",
    "support.ticketFinalTimelineReceiptDrilldowns":
      "Receipt-specific drilldowns",
    "support.ticketFinalTimelineReceiptDrilldown": "Load receipt",
    "support.ticketFinalTimelineReceiptEvents": "events",
    "support.ticketFinalTimelineReceiptMarkdown": "Markdown",
    "support.ticketFinalTimelineReceiptCsv": "CSV",
    "support.ticketFinalTimelineReceiptAttachmentPack": "Attachment pack",
    "support.ticketFinalTimelineReceiptAttachmentMarkdown":
      "Attachment Markdown",
    "support.ticketFinalTimelineReceiptAttachmentCsv": "Attachment CSV",
    "support.ticketFinalTimelineReceiptAttachmentCoverageRequest":
      "Coverage request",
    "support.ticketFinalTimelineCoverageRecord": "Record coverage",
    "support.ticketFinalTimelineCoverageRecording": "Recording...",
    "support.ticketFinalTimelineCoverageResult": "Coverage receipt",
    "support.ticketFinalTimelineCoverageDurableEntries": "Durable entries",
    "support.ticketFinalTimelineCoverageMissing": "Missing attachments",
    "support.ticketFinalTimelineCoverageMissingRequest":
      "Load a final timeline attachment coverage request before recording coverage.",
    "support.ticketFinalAuditTitle": "Final audit pack",
    "support.ticketFinalAuditBody":
      "Load receipt-level final audit evidence, review coverage status and operator decisions, then close, hold, or repair the support ticket from one packet.",
    "support.ticketFinalAuditLoad": "Load final audit",
    "support.ticketFinalAuditLoading": "Loading final audit...",
    "support.ticketFinalAuditEmpty":
      "No final audit receipts matched this support-ticket queue.",
    "support.ticketFinalAuditEmptyTitle": "Final audit not loaded",
    "support.ticketFinalAuditEmptyBody":
      "Load the final audit pack after final handoff and attachment coverage receipts are recorded.",
    "support.ticketFinalAuditJson": "Final audit JSON",
    "support.ticketFinalAuditMarkdown": "Final audit Markdown",
    "support.ticketFinalAuditCsv": "Final audit CSV",
    "support.ticketFinalAuditReceipts": "Audit receipts",
    "support.ticketFinalAuditCloseReady": "Close-ready",
    "support.ticketFinalAuditHeldOpen": "Held open",
    "support.ticketFinalAuditVerifiedCoverage": "Verified coverage",
    "support.ticketFinalAuditMissingCoverage": "Missing coverage",
    "support.ticketFinalAuditGateStatus": "Closure gate",
    "support.ticketFinalAuditGateCloseAllowed": "Close allowed",
    "support.ticketFinalAuditGateRecommendedState": "Recommended state",
    "support.ticketFinalAuditGateFailures": "Gate blockers",
    "support.ticketFinalAuditGateApply": "Apply closure gate",
    "support.ticketFinalAuditGateApplying": "Applying closure gate...",
    "support.ticketFinalAuditGateDurableEntries": "Durable entries",
    "support.ticketFinalAuditGateVerification": "Closure verification",
    "support.ticketFinalAuditGateReceiptId": "Gate receipt",
    "support.ticketFinalAuditGateNextStep": "Next step",
    "support.ticketFinalAuditGateRequiredEvidence": "Required evidence",
    "support.ticketFinalAuditGateEvidence": "Evidence",
    "support.ticketFinalAuditGateMissingRequest":
      "Final audit gate apply request is missing. Load the final audit pack again.",
    "support.ticketFinalAuditReceipt": "Final receipt",
    "support.ticketFinalAuditDecision": "Decision",
    "support.ticketFinalAuditState": "Ticket state",
    "support.ticketFinalAuditCloseoutReady": "Closeout ready",
    "support.ticketFinalAuditTimelineEvents": "Timeline events",
    "support.ticketFinalAuditFinalApplyEvents": "Final apply events",
    "support.ticketFinalAuditReplayEvents": "Replay events",
    "support.ticketFinalAuditTimeline": "Timeline",
    "support.ticketFinalAuditAttachmentPack": "Attachment pack",
    "support.ticketFinalAuditCoverageReceipt": "Coverage receipt",
    "support.ticketCoverageReceiptFilterTitle": "Attachment coverage receipts",
    "support.ticketCoverageReceiptFilterBody":
      "Filter recorded and blocked final timeline attachment coverage receipts, then attach JSON, Markdown, or CSV evidence to the support ticket.",
    "support.ticketCoverageReceiptFilterAction": "Action type",
    "support.ticketCoverageReceiptFilterStatus": "Applied status",
    "support.ticketCoverageReceiptFilterEvidence": "Evidence fields",
    "support.ticketCoverageReceiptFilterJson": "Coverage JSON",
    "support.ticketCoverageReceiptFilterMarkdown": "Coverage Markdown",
    "support.ticketCoverageReceiptFilterCsv": "Coverage CSV",
    "support.ticketCoverageReceiptFilterRecorded": "Recorded coverage",
    "support.ticketCoverageReceiptFilterRecordedBody":
      "Attach verified coverage receipts before closing the final support ticket.",
    "support.ticketCoverageReceiptFilterRecordedLabel": "Recorded",
    "support.ticketCoverageReceiptFilterBlocked": "Blocked coverage",
    "support.ticketCoverageReceiptFilterBlockedBody":
      "Review missing attachment hrefs and rerun coverage recording after evidence is attached.",
    "support.ticketCoverageReceiptFilterBlockedLabel": "Blocked",
    "support.ticketCoverageReceiptFilterAll": "All coverage receipts",
    "support.ticketCoverageReceiptFilterAllBody":
      "Export the complete coverage receipt trail for audit and support handoff review.",
    "support.ticketCoverageReceiptFilterAllLabel": "All receipts",
    "support.ticketCoverageRepairTitle": "Blocked coverage repair",
    "support.ticketCoverageRepairBody":
      "Load blocked attachment coverage receipts, review the server-built repair request, and record verified coverage without hand-editing JSON.",
    "support.ticketCoverageRepairLoad": "Load repair requests",
    "support.ticketCoverageRepairLoading": "Loading repair requests...",
    "support.ticketCoverageRepairJson": "Repair JSON",
    "support.ticketCoverageRepairMarkdown": "Repair Markdown",
    "support.ticketCoverageRepairCsv": "Repair CSV",
    "support.ticketCoverageRepairMissing": "Missing attachments",
    "support.ticketCoverageRepairRequired": "Required attachments",
    "support.ticketCoverageRepairVerified": "Verified attachments",
    "support.ticketCoverageRepairSubmit": "Submit repair",
    "support.ticketCoverageRepairSubmitting": "Submitting repair...",
    "support.ticketCoverageRepairResult": "Repair receipt",
    "support.ticketCoverageRepairEmptyTitle": "No repair requests loaded",
    "support.ticketCoverageRepairEmptyBody":
      "Enter a management key and load blocked coverage receipts to generate repair requests.",
    "support.ticketCoverageRepairMissingRequest":
      "This blocked receipt does not expose a repair request yet.",
    "support.ticketFinalTimelineLoading": "Loading timeline...",
    "support.ticketFinalTimelineEmpty":
      "No final timeline events matched this filter.",
    "support.ticketFinalTimelineEmptyTitle": "Timeline not loaded",
    "support.ticketFinalTimelineEmptyBody":
      "Choose a final timeline view after entering a management key.",
    "support.ticketFinalTimelineLoadedView": "Loaded view",
    "support.ticketFinalTimelineTotalEvents": "Total events",
    "support.ticketFinalTimelineCloseEvents": "Close events",
    "support.ticketFinalTimelineHoldEvents": "Hold events",
    "support.ticketFinalTimelineBlockedEvents": "Blocked events",
    "support.ticketFinalTimelineDecision": "Decision",
    "support.ticketFinalTimelineAppliedStatus": "Applied status",
    "support.ticketFinalTimelineReceipt": "Final receipt",
    "support.ticketFinalTimelineCreatedAt": "Created at",
    "support.ticketFinalTimelineReceiptHref": "Receipt href",
    "support.ticketFinalTimelineNoNote": "No operator note recorded.",
    "support.closeoutAuditBatchReady": "Close-ready batch",
    "support.closeoutAuditBatchReadyBody":
      "Open recorded ready_to_close receipts, attach receipt links to the support queue, and close the ticket batch after lead review.",
    "support.closeoutAuditBatchReadyLabel": "Close batch",
    "support.closeoutAuditBatchBlocked": "Blocked replay assignment",
    "support.closeoutAuditBatchBlockedBody":
      "Open blocked missing-evidence receipts, assign replay ownership, and reuse each execution_control.request_body after evidence is attached.",
    "support.closeoutAuditBatchBlockedLabel": "Replay batch",
    "support.closeoutAuditBatchAudit": "Audit verification batch",
    "support.closeoutAuditBatchAuditBody":
      "Open recorded receipts that still need audit verification and attach verification evidence before closeout.",
    "support.closeoutAuditBatchAuditLabel": "Audit batch",
    "support.billingOpsTicketManifestSupportCloseoutReconciliation":
      "Closeout reconciliation",
    "support.billingOpsTicketManifestSupportCloseoutReconciliationBody":
      "Reconcile recorded and blocked closeout receipts into close-ready or replay execution controls.",
    "support.billingOpsTicketManifestSupportCloseoutReconciliationLabel":
      "Reconcile",
    "support.billingOpsTicketManifestSupportCloseoutReconciliationMarkdown":
      "Closeout reconciliation Markdown",
    "support.billingOpsTicketManifestSupportCloseoutReconciliationMarkdownBody":
      "Download close-ready and blocked replay decisions as a support-ticket handoff.",
    "support.billingOpsTicketManifestSupportCloseoutReconciliationMarkdownLabel":
      "Reconcile Markdown",
    "support.billingOpsTicketManifestSupportCloseoutReconciliationCsv":
      "Closeout reconciliation CSV",
    "support.billingOpsTicketManifestSupportCloseoutReconciliationCsvBody":
      "Export closeout execution controls for support queue reconciliation.",
    "support.billingOpsTicketManifestSupportCloseoutReconciliationCsvLabel":
      "Reconcile CSV",
    "support.actionLogCloseoutTitle": "Action log closeout board",
    "support.actionLogCloseoutBody":
      "Use persisted apply receipts to decide whether an API-key risk ticket can close, needs more evidence, or must be re-run from dry-run mode.",
    "support.actionLogCloseoutStatus": "Closeout status",
    "support.actionLogCloseoutAction": "Operator action",
    "support.actionLogCloseoutPayload": "Action payload",
    "support.actionLogCloseoutJson": "Log JSON",
    "support.actionLogCloseoutMarkdown": "Log Markdown",
    "support.actionLogCloseoutCsv": "Log CSV",
    "support.actionLogCloseoutReady": "Ready to close",
    "support.actionLogCloseoutReadyBody":
      "Recorded non-dry-run receipts with required evidence and audit verification can be used as support ticket closeout evidence.",
    "support.actionLogCloseoutReadyLabel": "Closeable",
    "support.actionLogCloseoutEvidence": "Evidence missing",
    "support.actionLogCloseoutEvidenceBody":
      "Recorded receipts with missing required evidence must attach proof before the queue can be closed.",
    "support.actionLogCloseoutEvidenceLabel": "Evidence",
    "support.actionLogCloseoutDryRun": "Dry-run receipts",
    "support.actionLogCloseoutDryRunBody":
      "Dry-run receipts prove operator intent but need an approved non-dry-run apply before support closes the ticket.",
    "support.actionLogCloseoutDryRunLabel": "Dry-run",
    "support.apiKeyLimitReadinessDispatchTitle":
      "API-key limit readiness dispatch",
    "support.apiKeyLimitReadinessDispatchBody":
      "Load recorded API-key limit readiness reviews, split clear rows from remediation rows, and persist a dispatch receipt into support_action_log.",
    "support.apiKeyLimitReadinessDispatchApplyStatus": "Source apply status",
    "support.apiKeyLimitReadinessDispatchDryRun": "Record dispatch as dry-run",
    "support.apiKeyLimitReadinessDispatchRowsTitle":
      "Limit readiness review pack",
    "support.apiKeyLimitReadinessDispatchLoad": "Load readiness review",
    "support.apiKeyLimitReadinessDispatchLoading":
      "Loading readiness review...",
    "support.apiKeyLimitReadinessDispatchRowsEmpty":
      "No limit-readiness review receipts matched this filter.",
    "support.apiKeyLimitReadinessDispatchSelected": "Selected action-log ids",
    "support.apiKeyLimitReadinessDispatchPrefilledNote":
      "Prepared API-key limit readiness dispatch:",
    "support.apiKeyLimitReadinessDispatchNotePlaceholder":
      "Describe readiness evidence, operator selection, and remediation approval context.",
    "support.apiKeyLimitReadinessDispatchJson": "Review JSON",
    "support.apiKeyLimitReadinessDispatchMarkdown": "Review Markdown",
    "support.apiKeyLimitReadinessDispatchCsv": "Review CSV",
    "support.apiKeyLimitReadinessDispatchLog": "Dispatch log",
    "support.apiKeyLimitReadinessDispatchPreview": "Remediation preview",
    "support.apiKeyLimitReadinessDispatchAudit": "Remediation audit",
    "support.apiKeyLimitReadinessDispatchTotal": "Total receipts",
    "support.apiKeyLimitReadinessDispatchClear": "Clear rows",
    "support.apiKeyLimitReadinessDispatchReview": "Review rows",
    "support.apiKeyLimitReadinessDispatchRemediation": "Remediation rows",
    "support.apiKeyLimitReadinessDispatchCloseoutRequest":
      "Clear closeout request",
    "support.apiKeyLimitReadinessDispatchRemediationDryRun":
      "Remediation dry-run request",
    "support.apiKeyLimitReadinessDispatchRemediationApply":
      "Remediation reviewed apply request",
    "support.apiKeyLimitReadinessDispatchSubmit": "Submit dispatch",
    "support.apiKeyLimitReadinessDispatchSubmitting": "Submitting dispatch...",
    "support.apiKeyLimitReadinessDispatchResult": "Dispatch receipt",
    "support.apiKeyLimitReadinessDispatchPersisted": "Persisted action log",
    "support.apiKeyLimitReadinessDispatchCloseoutHref": "Closeout href",
    "support.apiKeyLimitReadinessDispatchGateCloseNow": "Can close now",
    "support.apiKeyLimitReadinessDispatchGateApproval": "Approval required",
    "support.apiKeyLimitReadinessDispatchGateAudit": "Audit required",
    "support.apiKeyLimitReadinessDispatchGateBlockedUntil": "Blocked until",
    "support.closeoutReconciliationTitle": "Closeout reconciliation board",
    "support.closeoutReconciliationBody":
      "Compare durable closeout receipts, separate close-ready tickets from blocked replays, and copy the next authenticated execution control.",
    "support.closeoutReconciliationStatus": "Reconciliation status",
    "support.closeoutReconciliationDecision": "Operator decision",
    "support.closeoutReconciliationControl": "Execution control",
    "support.closeoutReconciliationJson": "Reconcile JSON",
    "support.closeoutReconciliationMarkdown": "Reconcile Markdown",
    "support.closeoutReconciliationCsv": "Reconcile CSV",
    "support.closeoutReconciliationBlocked": "Blocked replays",
    "support.closeoutReconciliationBlockedBody":
      "Blocked receipts expose replay controls so operators can fix reasons and POST the corrected closeout action.",
    "support.closeoutReconciliationBlockedLabel": "Replay",
    "support.closeoutReconciliationReady": "Close-ready receipts",
    "support.closeoutReconciliationReadyBody":
      "Recorded close-ticket receipts are ready to attach as final support-ticket closeout evidence.",
    "support.closeoutReconciliationReadyLabel": "Close-ready",
    "support.closeoutReconciliationAll": "All controls",
    "support.closeoutReconciliationAllBody":
      "Export every closeout receipt decision for queue reconciliation, audit, and next heartbeat planning.",
    "support.closeoutReconciliationAllLabel": "All",
    "support.closeoutExecutionTitle": "Authenticated closeout controls",
    "support.closeoutExecutionBody":
      "Use this operator panel to decide whether a reconciled API-key risk receipt should be attached and closed, replayed with evidence, or exported for audit.",
    "support.closeoutExecutionDecision": "Decision",
    "support.closeoutExecutionAllowed": "POST allowed",
    "support.closeoutExecutionPayload": "Payload",
    "support.closeoutExecutionEvidence": "Evidence",
    "support.closeoutExecutionRefresh": "Refresh reconciliation",
    "support.closeoutExecutionReceipt": "Receipt log",
    "support.closeoutExecutionActionLog": "Action log",
    "support.closeoutExecutionMarkdown": "Markdown export",
    "support.closeoutExecutionReady": "Attach and close",
    "support.closeoutExecutionReadyBody":
      "Close-ready receipts are not replayed. Attach the closeout receipt href to the support ticket and close the queue.",
    "support.closeoutExecutionReadyLabel": "Close-ready",
    "support.closeoutExecutionBlocked": "Replay with evidence",
    "support.closeoutExecutionBlockedBody":
      "Blocked reconciliation rows keep the POST payload visible so operators can add missing evidence and replay the closeout action.",
    "support.closeoutExecutionBlockedLabel": "Replay",
    "support.closeoutExecutionAll": "Export control set",
    "support.closeoutExecutionAllBody":
      "Export every control state before a handoff, audit review, or next heartbeat slice consumes the queue.",
    "support.closeoutExecutionAllLabel": "Export",
    "support.operatorExecutionReceiptEvidenceTitle":
      "Execution receipt evidence board",
    "support.operatorExecutionReceiptEvidenceBody":
      "Review operator receipt evidence without losing the original executable API, the completion override proof, or the effective evidence used for queue status.",
    "support.operatorExecutionReceiptEvidenceField": "Receipt field",
    "support.operatorExecutionReceiptEvidenceUse": "Operator use",
    "support.operatorExecutionReceiptEvidenceAcceptance": "Acceptance",
    "support.operatorExecutionReceiptEvidenceJson": "Receipt JSON",
    "support.operatorExecutionReceiptEvidenceMarkdown": "Receipt Markdown",
    "support.operatorExecutionReceiptEvidenceCsv": "Receipt CSV",
    "support.operatorExecutionReceiptEvidenceSource": "Original source API",
    "support.operatorExecutionReceiptEvidenceSourceBody":
      "Use the source evidence when an operator needs to reopen the exact API or export that was packed into the work item.",
    "support.operatorExecutionReceiptEvidenceSourceLabel": "Source",
    "support.operatorExecutionReceiptEvidenceSourceUse":
      "Open the executable support API, Markdown export, or CSV export that the ready pack assigned.",
    "support.operatorExecutionReceiptEvidenceOverride": "Override proof",
    "support.operatorExecutionReceiptEvidenceOverrideBody":
      "Use override evidence to inspect the completion, blocked, or failed proof recorded after an operator processed the packed item.",
    "support.operatorExecutionReceiptEvidenceOverrideLabel": "Override",
    "support.operatorExecutionReceiptEvidenceOverrideUse":
      "Attach the status override report or blocker artifact when closing or reopening the queue.",
    "support.operatorExecutionReceiptEvidenceEffective": "Effective evidence",
    "support.operatorExecutionReceiptEvidenceEffectiveBody":
      "Use effective evidence for the current queue state because it resolves to override proof when present and source evidence otherwise.",
    "support.operatorExecutionReceiptEvidenceEffectiveLabel": "Effective",
    "support.operatorExecutionReceiptEvidenceEffectiveUse":
      "Check which evidence the automation will consume for receipt filtering, archive, and next-input generation.",
    "support.operatorExecutionReceiptRowsTitle": "Live receipt row evidence",
    "support.operatorExecutionReceiptRowsBody":
      "Load execution receipt rows by status, select a packed work item, and copy the source, override, and effective evidence handoff for support closeout.",
    "support.operatorExecutionReceiptRowsStatus": "Receipt status",
    "support.operatorExecutionReceiptRowsLoaded": "Receipt rows",
    "support.operatorExecutionReceiptRowsLoad": "Load receipt rows",
    "support.operatorExecutionReceiptRowsLoading": "Loading rows...",
    "support.operatorExecutionReceiptRowsSelect": "Select receipt row",
    "support.operatorExecutionReceiptRowsEmpty":
      "No execution receipt rows matched this status filter.",
    "support.operatorExecutionReceiptRowsSelected": "Selected evidence",
    "support.operatorExecutionReceiptRowsAction": "Operator action",
    "support.operatorExecutionReceiptRowsSourceEvidence": "Source evidence",
    "support.operatorExecutionReceiptRowsOverrideEvidence": "Override evidence",
    "support.operatorExecutionReceiptRowsEffectiveEvidence":
      "Effective evidence",
    "support.operatorExecutionReceiptRowsNoSelection":
      "Load receipt rows and select one item.",
    "support.operatorExecutionReceiptRowsCopy": "Copyable evidence handoff",
    "support.operatorExecutionStatusOverrideDraftTitle":
      "Status override draft",
    "support.operatorExecutionStatusOverrideDraftBody":
      "Turn the selected receipt row into a copyable status override update for the next operator heartbeat.",
    "support.operatorExecutionStatusOverrideDraftStatus": "Override status",
    "support.operatorExecutionStatusOverrideDraftEvidence": "Override evidence",
    "support.operatorExecutionStatusOverrideDraftNote": "Completion note",
    "support.operatorExecutionStatusOverrideDraftCommand": "Update command",
    "support.operatorExecutionStatusOverrideDraftArtifact":
      "Artifact item preview",
    "support.closeoutPostTitle": "Guarded closeout POST",
    "support.closeoutPostBody":
      "Submit a management-key authenticated closeout action, then refresh reconciliation evidence before closing the support queue.",
    "support.closeoutPostAction": "Closeout action",
    "support.closeoutPostManagementKey": "Management key",
    "support.closeoutPostRowsTitle": "Live reconciliation rows",
    "support.closeoutPostRowsLoad": "Load rows",
    "support.closeoutPostRowsLoading": "Loading rows...",
    "support.closeoutPostRowsSelect": "Select reconciliation row",
    "support.closeoutPostRowsMissingKey":
      "Enter a management key before loading reconciliation rows.",
    "support.closeoutPostRowsEmpty":
      "No closeout reconciliation rows are ready for prefill.",
    "support.closeoutPostPrefilledNote":
      "Prefilled from support-closeout-reconciliation row:",
    "support.closeoutPostActionLogId": "Action log ID",
    "support.closeoutPostEvidenceHrefs": "Evidence hrefs",
    "support.closeoutPostOperatorNote": "Operator note",
    "support.closeoutPostOperatorNotePlaceholder":
      "Describe the receipt evidence attached to this closeout.",
    "support.closeoutPostRequest": "Request",
    "support.closeoutPostSourceQueue": "Source queue",
    "support.closeoutPostSubmit": "Submit closeout",
    "support.closeoutPostSubmitting": "Submitting...",
    "support.closeoutPostInvalidResponse":
      "Closeout endpoint returned an invalid response.",
    "support.closeoutPostRecorded": "Closeout receipt recorded",
    "support.closeoutPostBlocked": "Closeout blocked",
    "support.closeoutPostFailed": "Closeout failed",
    "support.closeoutPostReceipt": "Receipt",
    "support.closeoutPostAppliedStatus": "Applied status",
    "support.closeoutPostReconciliationStatus": "Reconciliation",
    "support.closeoutPostCloseAllowed": "Close allowed",
    "support.closeoutPostHandoff": "Ticket-close handoff",
    "support.apiKeyModelsProbeCloseoutTitle": "API key models probe closeout",
    "support.apiKeyModelsProbeCloseoutBody":
      "Load Dashboard-submitted /v1/models probe receipts, attach endpoint evidence, and submit the guarded closeout action without copying JSON.",
    "support.apiKeyModelsProbeCloseoutRowsTitle": "Models probe receipts",
    "support.apiKeyModelsProbeCloseoutRowsLoad": "Load probes",
    "support.apiKeyModelsProbeCloseoutRowsLoading": "Loading probes...",
    "support.apiKeyModelsProbeCloseoutRowsSelect": "Select probe receipt",
    "support.apiKeyModelsProbeCloseoutRowsEmpty":
      "No API key models probe failure receipts are ready for closeout.",
    "support.apiKeyModelsProbeCloseoutPrefilledNote":
      "Prefilled from models probe action-log row:",
    "support.apiKeyModelsProbeCloseoutNotePlaceholder":
      "Describe /v1/models endpoint evidence or the reason the probe ticket stays open.",
    "support.apiKeyModelsProbeCloseoutAuditQueue": "Needs audit evidence",
    "support.apiKeyModelsProbeCloseoutReadyQueue": "Ready to close",
    "support.apiKeyModelsProbeCloseoutSubmit": "Submit probe closeout",
    "support.apiKeyAuthenticatedSmokeCloseoutTitle":
      "API key authenticated smoke closeout",
    "support.apiKeyAuthenticatedSmokeCloseoutBody":
      "Load full Dashboard create-key smoke receipts, verify /api/keys, /v1/models, and redaction evidence, then submit the guarded closeout action.",
    "support.apiKeyAuthenticatedSmokeCloseoutRowsTitle":
      "Authenticated smoke receipts",
    "support.apiKeyAuthenticatedSmokeCloseoutRowsLoad": "Load smoke receipts",
    "support.apiKeyAuthenticatedSmokeCloseoutRowsLoading":
      "Loading smoke receipts...",
    "support.apiKeyAuthenticatedSmokeCloseoutRowsSelect":
      "Select smoke receipt",
    "support.apiKeyAuthenticatedSmokeCloseoutRowsEmpty":
      "No authenticated API key smoke receipts are ready for closeout.",
    "support.apiKeyAuthenticatedSmokeCloseoutPrefilledNote":
      "Prefilled from authenticated smoke action-log row:",
    "support.apiKeyAuthenticatedSmokeCloseoutNotePlaceholder":
      "Describe /api/keys, /v1/models, and support-action-log evidence, or why this smoke remains open.",
    "support.apiKeyAuthenticatedSmokeCloseoutAuditQueue":
      "Needs audit evidence",
    "support.apiKeyAuthenticatedSmokeCloseoutEvidenceQueue":
      "Needs endpoint evidence",
    "support.apiKeyAuthenticatedSmokeCloseoutReadyQueue": "Ready to close",
    "support.apiKeyAuthenticatedSmokeCloseoutRedactedQueue": "Redacted secrets",
    "support.apiKeyAuthenticatedSmokeCloseoutCleanQueue": "Clean receipts",
    "support.apiKeyAuthenticatedSmokeCloseoutLaunchReadyQueue":
      "Launch-ready evidence",
    "support.apiKeyAuthenticatedSmokeCloseoutLaunchBlockedQueue":
      "Launch-blocked evidence",
    "support.apiKeyAuthenticatedSmokeCloseoutSubmit": "Submit smoke closeout",
    "support.apiKeyAuthenticatedSmokeRedactionReviewTitle":
      "Redaction review closeout batch",
    "support.apiKeyAuthenticatedSmokeRedactionReviewBody":
      "Load the redacted authenticated-smoke review pack, inspect close-ready rows, then submit its generated batch closeout request.",
    "support.apiKeyAuthenticatedSmokeRedactionReviewLoad":
      "Load redaction review",
    "support.apiKeyAuthenticatedSmokeRedactionReviewLoading":
      "Loading redaction review...",
    "support.apiKeyAuthenticatedSmokeRedactionReviewJson": "Review JSON",
    "support.apiKeyAuthenticatedSmokeRedactionReviewMarkdown":
      "Review Markdown",
    "support.apiKeyAuthenticatedSmokeRedactionReviewCsv": "Review CSV",
    "support.apiKeyAuthenticatedSmokeRedactionReviewLaunchReadyQueue":
      "Review launch-ready",
    "support.apiKeyAuthenticatedSmokeRedactionReviewLaunchBlockedQueue":
      "Review launch-blocked",
    "support.apiKeyAuthenticatedSmokeRedactionReviewBatchJson": "Batch JSON",
    "support.apiKeyAuthenticatedSmokeRedactionReviewBatchMarkdown":
      "Batch Markdown",
    "support.apiKeyAuthenticatedSmokeRedactionReviewBatchCsv": "Batch CSV",
    "support.apiKeyAuthenticatedSmokeProductionLaunchReviewJson":
      "Launch review JSON",
    "support.apiKeyAuthenticatedSmokeProductionLaunchReviewMarkdown":
      "Launch review Markdown",
    "support.apiKeyAuthenticatedSmokeProductionLaunchReviewCsv":
      "Launch review CSV",
    "support.apiKeyAuthenticatedSmokeProductionLaunchReviewTitle":
      "Production launch review",
    "support.apiKeyAuthenticatedSmokeProductionLaunchReviewBody":
      "Load authenticated-smoke launch evidence, split attachable rows from blockers, and copy the operator handoff before production launch.",
    "support.apiKeyAuthenticatedSmokeProductionLaunchReviewLoad":
      "Load launch review",
    "support.apiKeyAuthenticatedSmokeProductionLaunchReviewLoading":
      "Loading launch review...",
    "support.apiKeyAuthenticatedSmokeProductionLaunchReviewTotal":
      "Total receipts",
    "support.apiKeyAuthenticatedSmokeProductionLaunchReviewReady":
      "Ready for launch",
    "support.apiKeyAuthenticatedSmokeProductionLaunchReviewBlocked":
      "Blocked for launch",
    "support.apiKeyAuthenticatedSmokeProductionLaunchReviewAttachable":
      "Attachable evidence",
    "support.apiKeyAuthenticatedSmokeProductionLaunchReviewRedactedBlockers":
      "Redaction blockers",
    "support.apiKeyAuthenticatedSmokeProductionLaunchReviewReadyQueue":
      "Ready evidence queue",
    "support.apiKeyAuthenticatedSmokeProductionLaunchReviewBlockedQueue":
      "Blocked evidence queue",
    "support.apiKeyAuthenticatedSmokeProductionLaunchReviewRedactionReview":
      "Open redaction review",
    "support.apiKeyAuthenticatedSmokeProductionLaunchReviewActionLog":
      "Action log",
    "support.apiKeyAuthenticatedSmokeProductionLaunchReviewDecision":
      "Decision",
    "support.apiKeyAuthenticatedSmokeProductionLaunchReviewStatus":
      "Launch status",
    "support.apiKeyAuthenticatedSmokeProductionLaunchReviewBlockers":
      "Blockers",
    "support.apiKeyAuthenticatedSmokeProductionLaunchReviewCloseout":
      "Closeout",
    "support.apiKeyAuthenticatedSmokeProductionLaunchReviewSubmit":
      "Attach launch evidence",
    "support.apiKeyAuthenticatedSmokeProductionLaunchReviewSubmitting":
      "Attaching...",
    "support.apiKeyAuthenticatedSmokeProductionLaunchReviewReceipt":
      "Closeout receipt",
    "support.apiKeyAuthenticatedSmokeProductionLaunchReviewReceiptLink":
      "Open receipt evidence",
    "support.apiKeyAuthenticatedSmokeProductionLaunchReviewReconciliationLoad":
      "Refresh reconciliation",
    "support.apiKeyAuthenticatedSmokeProductionLaunchReviewReconciliationLoading":
      "Refreshing reconciliation...",
    "support.apiKeyAuthenticatedSmokeProductionLaunchReviewReconciliationStatus":
      "Reconciliation",
    "support.apiKeyAuthenticatedSmokeProductionLaunchReviewReconciliationDecision":
      "Closeout decision",
    "support.apiKeyAuthenticatedSmokeProductionLaunchReviewReconciliationEmpty":
      "No reconciliation rows are available for this launch evidence yet.",
    "support.apiKeyAuthenticatedSmokeProductionLaunchReviewNoFollowup":
      "No launch-review follow-up is available.",
    "support.apiKeyAuthenticatedSmokeRedactionReviewTotal": "Total receipts",
    "support.apiKeyAuthenticatedSmokeRedactionReviewRedacted":
      "Redacted receipts",
    "support.apiKeyAuthenticatedSmokeRedactionReviewCloseReady":
      "Close-ready receipts",
    "support.apiKeyAuthenticatedSmokeRedactionReviewLaunchReady":
      "Launch evidence ready",
    "support.apiKeyAuthenticatedSmokeRedactionReviewLaunchBlocked":
      "Launch evidence blocked",
    "support.apiKeyAuthenticatedSmokeRedactionReviewSelected":
      "Selected for batch",
    "support.apiKeyAuthenticatedSmokeRedactionReviewCloseoutLog":
      "Closeout log",
    "support.apiKeyAuthenticatedSmokeRedactionReviewReconciliation":
      "Reconciliation",
    "support.apiKeyAuthenticatedSmokeRedactionReviewNoBatch":
      "No close-ready redacted receipts are selected for batch closeout.",
    "support.apiKeyAuthenticatedSmokeRedactionReviewPostBatchExpectation":
      "Expected reconciliation after batch",
    "support.apiKeyAuthenticatedSmokeRedactionReviewPostBatchVerify":
      "Open expected reconciliation",
    "support.apiKeyAuthenticatedSmokeRedactionReviewSubmit":
      "Submit redaction batch",
    "support.apiKeyAuthenticatedSmokeRedactionReviewBatch": "Batch receipt",
    "support.apiKeyAuthenticatedSmokeRedactionReviewRecorded": "Recorded",
    "support.apiKeyAuthenticatedSmokeRedactionReviewBlocked": "Blocked",
    "support.apiKeyAuthenticatedSmokeRedactionReviewReconciliationLoad":
      "Refresh batch reconciliation",
    "support.apiKeyAuthenticatedSmokeRedactionReviewReconciliationLoading":
      "Loading batch reconciliation...",
    "support.apiKeyAuthenticatedSmokeRedactionReviewReconciliationTotal":
      "Reconciled rows",
    "support.apiKeyAuthenticatedSmokeRedactionReviewReconciliationCloseReady":
      "Close-ready",
    "support.apiKeyAuthenticatedSmokeRedactionReviewReconciliationBlockedReplay":
      "Replay needed",
    "support.apiKeyAuthenticatedSmokeRedactionReviewReconciliationEvidenceGaps":
      "Evidence gaps",
    "support.apiKeyAuthenticatedSmokeRedactionReviewReconciliationAuditGaps":
      "Audit gaps",
    "support.apiKeyAuthenticatedSmokeRedactionReviewReconciliationEmpty":
      "No reconciliation rows matched this redaction batch yet.",
    "support.apiKeyAuthenticatedSmokeRedactionReviewPostBatchHandoff":
      "Post-batch reconciliation handoff",
    "support.apiKeyAuthenticatedSmokeRedactionReviewPostBatchVerificationGate":
      "Verification gate",
    "support.apiKeyAuthenticatedSmokeRedactionReviewPostBatchClientGate":
      "Client verification",
    "support.apiKeyAuthenticatedSmokeRedactionReviewPostBatchClientGatePassed":
      "Matches expected close-ready rows with zero blockers",
    "support.apiKeyAuthenticatedSmokeRedactionReviewPostBatchClientGateFailed":
      "Mismatch or blocker count requires replay",
    "support.apiKeyAuthenticatedSmokeRedactionReviewPostBatchClientGatePending":
      "Load reconciliation rows to verify",
    "support.billingOpsTicketManifestOperatorExecutionReceipt":
      "Execution receipt",
    "support.billingOpsTicketManifestOperatorExecutionReceiptBody":
      "Open a 50-item execution receipt with evidence links, verification commands, and completion-note fields for the next heartbeat.",
    "support.billingOpsTicketManifestOperatorExecutionReceiptLabel":
      "Receipt JSON",
    "support.billingOpsTicketManifestOperatorExecutionReceiptMarkdown":
      "Execution receipt Markdown",
    "support.billingOpsTicketManifestOperatorExecutionReceiptMarkdownBody":
      "Download the execution receipt as a Markdown handoff for operator signoff and next-heartbeat status updates.",
    "support.billingOpsTicketManifestOperatorExecutionReceiptMarkdownLabel":
      "Receipt Markdown",
    "support.billingOpsTicketManifestOperatorExecutionReceiptCsv":
      "Execution receipt CSV",
    "support.billingOpsTicketManifestOperatorExecutionReceiptCsvBody":
      "Export pending receipt rows as CSV with evidence and verification commands.",
    "support.billingOpsTicketManifestOperatorExecutionReceiptCsvLabel":
      "Receipt CSV",
    "support.billingOpsTicketManifestOperatorExecutionStatusOverrides":
      "Status overrides",
    "support.billingOpsTicketManifestOperatorExecutionStatusOverridesBody":
      "Open machine-updatable status overrides for marking receipt rows completed, blocked, or failed with evidence.",
    "support.billingOpsTicketManifestOperatorExecutionStatusOverridesLabel":
      "Overrides JSON",
    "support.billingOpsTicketManifestOperatorExecutionStatusOverridesMarkdown":
      "Status overrides Markdown",
    "support.billingOpsTicketManifestOperatorExecutionStatusOverridesMarkdownBody":
      "Download the status override handoff with update commands for the next heartbeat operator.",
    "support.billingOpsTicketManifestOperatorExecutionStatusOverridesMarkdownLabel":
      "Overrides Markdown",
    "support.billingOpsTicketManifestOperatorExecutionStatusOverridesCsv":
      "Status overrides CSV",
    "support.billingOpsTicketManifestOperatorExecutionStatusOverridesCsvBody":
      "Export status override rows as CSV for queue import and support signoff.",
    "support.billingOpsTicketManifestOperatorExecutionStatusOverridesCsvLabel":
      "Overrides CSV",
    "support.billingOpsTicketManifestOperatorExecutionStatusOverridesReport":
      "Status overrides report",
    "support.billingOpsTicketManifestOperatorExecutionStatusOverridesReportBody":
      "Verify override parity, update-command coverage, and status coverage before refreshing execution receipts.",
    "support.billingOpsTicketManifestOperatorExecutionStatusOverridesReportLabel":
      "Overrides report",
    "support.billingOpsTicketManifestOperatorExecutionStatusOverridesReportMarkdown":
      "Status overrides report Markdown",
    "support.billingOpsTicketManifestOperatorExecutionStatusOverridesReportMarkdownBody":
      "Download the override parity report as a Markdown acceptance handoff.",
    "support.billingOpsTicketManifestOperatorExecutionStatusOverridesReportMarkdownLabel":
      "Overrides report Markdown",
    "support.billingOpsTicketManifestOperatorExecutionStatusOverridesReportCsv":
      "Status overrides report CSV",
    "support.billingOpsTicketManifestOperatorExecutionStatusOverridesReportCsvBody":
      "Export override acceptance checks and status coverage as CSV.",
    "support.billingOpsTicketManifestOperatorExecutionStatusOverridesReportCsvLabel":
      "Overrides report CSV",
    "support.billingOpsTicketManifestOperatorExecutionStatusOverridesBrief":
      "Status overrides brief",
    "support.billingOpsTicketManifestOperatorExecutionStatusOverridesBriefBody":
      "Open the operator handoff that turns override report status into next actions, support ticket evidence, and heartbeat input.",
    "support.billingOpsTicketManifestOperatorExecutionStatusOverridesBriefLabel":
      "Overrides brief",
    "support.billingOpsTicketManifestOperatorExecutionStatusOverridesBriefMarkdown":
      "Status overrides brief Markdown",
    "support.billingOpsTicketManifestOperatorExecutionStatusOverridesBriefMarkdownBody":
      "Download the brief as a Markdown handoff for support and operator signoff.",
    "support.billingOpsTicketManifestOperatorExecutionStatusOverridesBriefMarkdownLabel":
      "Brief Markdown",
    "support.billingOpsTicketManifestOperatorExecutionStatusOverridesBriefCsv":
      "Status overrides brief CSV",
    "support.billingOpsTicketManifestOperatorExecutionStatusOverridesBriefCsvBody":
      "Export brief next actions as CSV for queue import.",
    "support.billingOpsTicketManifestOperatorExecutionStatusOverridesBriefCsvLabel":
      "Brief CSV",
    "support.billingOpsTicketManifestReceiptReport": "Receipt ticket report",
    "support.billingOpsTicketManifestReceiptReportBody":
      "Download the receipt-only Markdown handoff for invoice evidence, ledger-only receipts, and Stripe reconciliation work.",
    "support.billingOpsTicketManifestReceiptReportLabel": "Receipts",
    "support.billingOpsFollowUp": "Follow-up queue",
    "support.billingOpsFollowUpBody":
      "Open the support-filtered investigation snapshot for accounts that need billing follow-up.",
    "support.billingOpsFollowUpLabel": "Queue",
    "support.billingOpsInvestigationReport": "Investigation report",
    "support.billingOpsInvestigationReportBody":
      "Download a ticket-ready Markdown report with wallet, usage, key risk, alerts, ledger, receipt, and follow-up links.",
    "support.billingOpsInvestigationReportLabel": "Markdown",
    "support.billingOpsLedger": "Ledger API",
    "support.billingOpsLedgerBody":
      "Pull immutable wallet-impacting events with type, pagination, date windows, and Stripe references.",
    "support.billingOpsLedgerLabel": "Ledger",
    "support.billingOpsLedgerCsv": "Ledger CSV",
    "support.billingOpsLedgerCsvBody":
      "Download the paginated wallet ledger as spreadsheet-ready CSV with receipt evidence and support links.",
    "support.billingOpsLedgerCsvLabel": "CSV",
    "support.billingOpsLedgerReport": "Ledger report",
    "support.billingOpsLedgerReportBody":
      "Open a Markdown handoff for ledger review with receipt evidence and support links preserved.",
    "support.billingOpsLedgerReportLabel": "Markdown",
    "support.billingOpsReceipts": "Receipts API",
    "support.billingOpsReceiptsBody":
      "List customer-facing receipt and invoice records with date-window and Stripe reference filters.",
    "support.billingOpsReceiptsLabel": "Receipts",
    "support.billingOpsReceiptsCsv": "Receipts CSV",
    "support.billingOpsReceiptsCsvBody":
      "Download customer receipt and invoice history as a spreadsheet-ready CSV attachment.",
    "support.billingOpsReceiptsCsvLabel": "CSV",
    "support.billingOpsReceiptsReport": "Receipts report",
    "support.billingOpsReceiptsReportBody":
      "Open a Markdown handoff for the full receipt evidence queue with JSON and CSV links preserved.",
    "support.billingOpsReceiptsReportLabel": "Markdown",
    "support.billingOpsReceiptReconciliation": "Receipt reconciliation queue",
    "support.billingOpsReceiptReconciliationBody":
      "Open ledger rows with Stripe invoice or payment intent references that still need receipt links.",
    "support.billingOpsReceiptReconciliationLabel": "Reconcile",
    "support.billingOpsReceiptLedgerReview": "Ledger receipt review",
    "support.billingOpsReceiptLedgerReviewBody":
      "Open positive ledger-only receipt rows so support can decide whether they need Stripe evidence.",
    "support.billingOpsReceiptLedgerReviewLabel": "Ledger review",
    "support.billingOpsReceiptLinked": "Linked receipt checks",
    "support.billingOpsReceiptLinkedBody":
      "Open receipt rows already linked to Stripe receipts for customer-facing evidence checks.",
    "support.billingOpsReceiptLinkedLabel": "Linked",
    "support.billingOpsReceiptAll": "All receipt support queues",
    "support.billingOpsReceiptAllLabel": "All queues",
    "support.receiptQueueManifestTitle": "Receipt support queue manifest",
    "support.receiptQueueManifestBody":
      "Each queue mirrors the receipts API `support_queue` object so support, finance, and tooling use the same action names.",
    "support.receiptQueueAction": "Action",
    "support.receiptQueueEvidence": "Evidence",
    "support.receiptQueueJson": "JSON",
    "support.receiptQueueCsv": "CSV",
    "support.receiptQueueTicket": "Ticket draft",
    "support.receiptQueueReport": "Report",
    "support.receiptQueueReconcileBody":
      "Use when Stripe references exist but receipt URLs still need reconciliation.",
    "support.receiptQueueLedgerBody":
      "Use when wallet-only credit rows need a support decision before customer sharing.",
    "support.receiptQueueLinkedBody":
      "Use when support needs to verify customer-facing Stripe receipt evidence.",
    "support.receiptQueueAllBody":
      "Start here when support needs the full receipt evidence queue before choosing a reconciliation path.",
    "support.paidUsageQueueManifestTitle": "Paid usage support queues",
    "support.paidUsageQueueManifestBody":
      "Each queue maps paid-usage readiness blockers to the alerts API support_action filter, so support can separate environment setup, Stripe customer creation, and payment-method follow-up.",
    "support.paidUsageActiveQueue": "Active paid usage queue",
    "support.paidUsageAllQueues": "All paid usage queues",
    "support.paidUsageAllQueuesBody":
      "Start here when support needs the complete paid-usage follow-up queue before choosing an environment, customer, or payment-method path.",
    "support.paidUsageQueueAction": "Action",
    "support.paidUsageQueueReason": "Reason",
    "support.paidUsageQueueJson": "JSON",
    "support.paidUsageQueueCsv": "CSV",
    "support.paidUsageQueueReport": "Report",
    "support.paidUsageQueueConfigureStripe": "Stripe checkout setup",
    "support.paidUsageQueueConfigureStripeBody":
      "Use when paid credit purchases are blocked because the environment is missing Stripe Checkout configuration.",
    "support.paidUsageQueueConfigureStripeLabel": "Environment",
    "support.paidUsageQueueCustomer": "Stripe customer creation",
    "support.paidUsageQueueCustomerBody":
      "Use when an account needs a checkout/top-up path to create the Stripe customer record before paid usage can proceed.",
    "support.paidUsageQueueCustomerLabel": "Customer",
    "support.paidUsageQueuePaymentMethod": "Payment method setup",
    "support.paidUsageQueuePaymentMethodBody":
      "Use when paid usage or off-session recovery is blocked because the account has no saved Stripe payment method.",
    "support.paidUsageQueuePaymentMethodLabel": "Payment",
    "support.keyQueueManifestTitle": "API key risk queues",
    "support.keyQueueManifestBody":
      "Key-level budget and quota findings mirror Dashboard guardrails so support can route a ticket to the exact budget or limit workflow.",
    "support.keyQueueDashboard": "Dashboard",
    "support.keyQueueRemediationDryRun": "Remediation dry-run",
    "support.keyQueueRemediationPlan": "Plan JSON",
    "support.keyQueueRemediationNextInput": "Next input",
    "support.keyQueueOperatorApproval": "Operator approval",
    "support.keyQueueOperatorApprovalBody":
      "Real apply requires reviewer, approved_at, approval_note, and approved_patch_ids.",
    "support.keyQueueApprovalReceipt": "Approval receipt",
    "support.keyQueueApprovalReceiptBody":
      "Reload audit evidence after apply and attach approval_receipt to the support ticket.",
    "support.keyQueueReceiptClosure": "Receipt closure gate",
    "support.keyQueueReceiptClosureBody":
      "Close only after receipt_summary proves every approved patch has an approval_receipt; re-open if any receipt is missing.",
    "support.keyQueueClosureAction": "Closure action",
    "support.keyQueueClosureActionBody":
      "Use remediation_closure_action.action and operator_apply_request to wait, close, or re-open based on close_allowed and missing_approval_receipts.",
    "support.keyQueueTicket": "Ticket draft",
    "support.keyQueueRecentEvents": "Recent events",
    "support.keyQueueRecentEventsBody":
      "Machine-readable evidence links mirrored in support-ticket recent_events for the next heartbeat.",
    "support.keyQueueRecentEventApplyAudit": "Apply audit evidence",
    "support.keyQueueRecentEventDryRun": "Dry-run remediation plan",
    "support.keyQueueRecentEventManifest": "Next-input manifest",
    "support.keyQueueRecentEventManifestMarkdown": "Next-input Markdown",
    "support.keyQueueRecentEventManifestCsv": "Next-input CSV",
    "support.keyQueueRecentEventRunbook": "Automation runbook",
    "support.keyQueueRecentEventRuntimeManifest": "Runtime manifest",
    "support.keyQueueRecentEventWorkOrder": "Work order",
    "support.keyQueueRecentEventOperatorDispatch": "Operator dispatch",
    "support.keyQueueRecentEventOperatorDispatchJsonl": "Dispatch JSONL",
    "support.keyQueueRecentEventOperatorDispatchReport": "Dispatch report",
    "support.keyQueueRecentEventOperatorBrief": "Operator brief",
    "support.keyQueueRecentEventOperatorReadyPack": "Operator ready pack",
    "support.keyQueueRecentEventOperatorReadyPackReport":
      "Operator ready pack report",
    "support.keyQueueRecentEventOperatorApplyRequestPack":
      "Operator apply request pack",
    "support.keyQueueRecentEventOperatorApplyReceipt":
      "Operator apply receipt API",
    "support.keyQueueRecentEventSupportActionLog": "Durable support action log",
    "support.keyQueueRecentEventTicket": "Ticket draft",
    "support.keyQueueBudget": "Budget exhausted keys",
    "support.keyQueueBudgetBody":
      "Keys whose monthly budget is fully consumed. Review whether to raise the cap, reset the budget window, or disable the key.",
    "support.keyQueueBudgetLabel": "Budget",
    "support.keyQueueRate": "Rate-limit exhausted keys",
    "support.keyQueueRateBody":
      "Keys with no remaining requests in the current minute window. Review quota pressure before raising RPM.",
    "support.keyQueueRateLabel": "Quota",
    "support.keyQueueMissingBudget": "Unlimited active keys",
    "support.keyQueueMissingBudgetBody":
      "Active keys without a monthly budget cap. Add spend controls before production usage expands.",
    "support.keyQueueMissingBudgetLabel": "Guardrail",
    "support.runtimeGuardrailEvidenceTitle":
      "Runtime guardrail evidence queues",
    "support.runtimeGuardrailEvidenceBody":
      "Use these queues when a generation is blocked by request-time policy. They preserve the alert code, support action, Activity filter, and Markdown handoff link for ticket evidence.",
    "support.runtimeGuardrailCode": "Code",
    "support.runtimeGuardrailAction": "Action",
    "support.runtimeGuardrailJsonQueue": "JSON",
    "support.runtimeGuardrailCsvQueue": "CSV",
    "support.runtimeGuardrailTicketDraft": "Ticket draft",
    "support.runtimeGuardrailActivityQueue": "Activity",
    "support.runtimeGuardrailMarkdownReport": "Report",
    "support.runtimeGuardrailZdr": "ZDR policy blocks",
    "support.runtimeGuardrailZdrBody":
      "Use when a request required zero-data-retention routing but no eligible provider remained after policy filtering.",
    "support.runtimeGuardrailZdrLabel": "ZDR",
    "support.runtimeGuardrailLimit": "Request limit blocks",
    "support.runtimeGuardrailLimitBody":
      "Use when request-level max price, token, or throughput constraints prevented the gateway from selecting a provider.",
    "support.runtimeGuardrailLimitLabel": "Limit",
    "support.runtimeGuardrailProvider": "Provider policy blocks",
    "support.runtimeGuardrailProviderBody":
      "Use when allow or deny provider policy blocked a generation before fallback could continue.",
    "support.runtimeGuardrailProviderLabel": "Provider",
    "support.billingOpsGuardrails": "Guardrails API",
    "support.billingOpsGuardrailsBody":
      "Inspect low balance, auto top-up, wallet runway, key budgets, and per-key quota risk.",
    "support.billingOpsGuardrailsLabel": "Risk",
    "support.billingOpsAlerts": "Alerts API",
    "support.billingOpsAlertsBody":
      "Fetch pollable warning and info alerts, support follow-up totals, and reason-code breakdowns for support queues and future notification jobs.",
    "support.billingOpsAlertsLabel": "Alerts",
    "support.billingOpsAlertsCsv": "Alerts CSV",
    "support.billingOpsAlertsCsvBody":
      "Download the current warning follow-up alert queue as a spreadsheet-ready CSV attachment.",
    "support.billingOpsAlertsCsvLabel": "CSV",
    "support.billingOpsAlertsReport": "Alerts report",
    "support.billingOpsAlertsReportBody":
      "Open a Markdown handoff for the current warning follow-up alert queue with support actions preserved.",
    "support.billingOpsAlertsReportLabel": "Markdown",
    "support.billingOpsAlertReasons": "Follow-up reasons",
    "support.billingOpsAlertReasonsBody":
      "Open the all-severity follow-up queue so support can group cases by alert code before drilling into one reason.",
    "support.billingOpsAlertReasonsLabel": "Reasons",
    "support.billingOpsActivity": "Guardrail Activity",
    "support.billingOpsActivityBody":
      "Open the filtered Activity ledger for budget, credit, quota, and rate-limit blocks with key and workspace context.",
    "support.billingOpsActivityLabel": "Blocks",
    "support.billingOpsExport": "Billing export",
    "support.billingOpsExportBody":
      "Download CSV or JSON ledger exports scoped by type and billing period for reconciliation.",
    "support.billingOpsExportLabel": "Export",
    "support.billingOpsExportCsv": "Billing CSV export",
    "support.billingOpsExportCsvBody":
      "Download the full wallet ledger as a spreadsheet-ready CSV for finance reconciliation.",
    "support.billingOpsExportCsvLabel": "CSV",
    "data.eyebrow": "WheelRouter Data",
    "data.title": "WheelRouter Data",
    "data.subtitle":
      "Clear routing controls help teams use AI models with confidence while keeping data choices visible.",
    "data.principleTitle": "How We Think About Data",
    "data.principleBody":
      "We do not sell prompt data. Routing metadata is used to deliver requests, measure usage, protect the service, and improve reliability.",
    "data.principleCommitment":
      "We are an API gateway, not a data broker — and we treat customer data protection as a core product responsibility.",
    "data.policiesTitle": "Data controls",
    "data.policiesSubtitle":
      "Understand what is available now and what remains on the commercial roadmap.",
    "data.exploreProviders": "Explore providers",
    "data.resourcesLabel": "Data resources",
    "data.stageLive": "Live",
    "data.stageStarted": "Started",
    "data.stagePartial": "Partial",
    "data.stagePlanned": "Planned",
    "data.byok": "Bring your own keys",
    "data.byokBody":
      "Encrypted provider credentials are started so users can route traffic through their own accounts instead of shared gateway credits.",
    "data.zdr": "Zero-data-retention routing",
    "data.zdrBody":
      'Requests can express `zdr: true` and `data_collection: "deny"` so the router filters for compatible providers.',
    "data.policyRouting": "Policy-aware routing",
    "data.routingBodyCard":
      "Provider order, allowlists, deny lists, fallback control, max price, data collection, and quantization filters are part of the route path.",
    "data.logging": "Input/output logging controls",
    "data.loggingBody":
      "Per-account retention windows, prompt logging controls, and redaction hooks are planned before public production.",
    "data.audit": "Audit evidence",
    "data.auditBody":
      "Usage events, key audit, billing ledger, request trace headers, and status signals provide the first operating record.",
    "data.enterprise": "Enterprise data controls",
    "data.enterpriseBody":
      "Workspace policies, regional routing, export/delete flows, SSO/SAML, and compliance packets remain on the enterprise roadmap.",
    "data.routingEyebrow": "Request contract",
    "data.routingTitle": "Data policy travels with the request.",
    "data.routingBody":
      "The gateway keeps the OpenAI-compatible request shape while accepting OpenRouter-style provider policy controls.",
    "data.readyProvider": "Provider metadata",
    "data.readyProviderBody":
      "Catalog and provider pages expose BYOK, ZDR, no-training, shared-credit, feature, and region signals.",
    "data.readyRequest": "Request policy",
    "data.readyRequestBody":
      "Route parsing supports data collection, ZDR, provider lists, fallbacks, max price, and compatibility filters.",
    "data.readyAccount": "Account controls",
    "data.readyAccountBody":
      "BYOK vault, API key limits, usage export, and billing ledger exist; retention controls are still planned.",
    "data.readyEnterprise": "Enterprise controls",
    "data.readyEnterpriseBody":
      "Workspace enforcement, managed policy, regional guarantees, legal terms, and security review evidence are future commercial gates.",
    "stateAi.eyebrow": "State of AI",
    "stateAi.title": "A transparent snapshot of this gateway.",
    "stateAi.subtitle":
      "OpenRouter publishes broad ecosystem reports. This page tracks the local WheelRouter honestly: catalog size, provider coverage, ranking signals, policy readiness, and developer surfaces.",
    "stateAi.models": "Catalog models",
    "stateAi.modelsBody":
      "Models are counted from the gateway catalog currently shipped in this repository.",
    "stateAi.providers": "Providers",
    "stateAi.providersBody":
      "Providers are counted only when a local provider profile exists for routing and metadata.",
    "stateAi.freeModels": "Free models",
    "stateAi.freeModelsBody":
      "Free means both input and output token prices are listed as zero in the catalog.",
    "stateAi.imageInput": "Image-input models",
    "stateAi.imageInputBody":
      "Multimodal coverage is counted from declared model input capabilities.",
    "stateAi.signalRankings": "Demand signals",
    "stateAi.signalRankingsBody":
      "Rankings summarize {models} catalog models across {providers} providers, with daily dataset links for follow-up analysis.",
    "stateAi.signalProviders": "Provider coverage",
    "stateAi.signalProvidersBody":
      "{streaming} providers declare streaming support and {byok} providers support BYOK-style routing in local metadata.",
    "stateAi.signalData": "Policy posture",
    "stateAi.signalDataBody":
      "Data policy and status pages expose BYOK, zero-data-retention intent, provider metadata, incidents, and public OpenAPI discovery.",
    "stateAi.signalDocs": "Developer readiness",
    "stateAi.signalDocsBody":
      "{tools} models declare tool-calling parameters. The largest context window in the catalog is {context} tokens.",
    "stateAi.stageLive": "Live",
    "stateAi.stagePartial": "Partial",
    "stateAi.sourcesEyebrow": "Traceable sources",
    "stateAi.sourcesTitle": "Every number links back to product surfaces.",
    "stateAi.sourcesBody":
      "Use the catalog, provider directory, rankings, datasets, and status feeds to verify the snapshot before making routing or product decisions.",
    "stateAi.openRankings": "Open rankings",
    "stateAi.openModels": "Open models",
    "stateAi.openProviders": "Open providers",
    "stateAi.openData": "Open data policy",
    "stateAi.openStatus": "Open status",
    "sdk.eyebrow": "SDK",
    "sdk.title": "Use familiar SDKs before gateway-owned packages arrive.",
    "sdk.subtitle":
      "WheelRouter is OpenAI-compatible today. Dedicated TypeScript, Python, Vercel AI SDK, and CLI packages should be generated from a stable API contract.",
    "sdk.stageLive": "Live",
    "sdk.stagePlanned": "Planned",
    "sdk.openai": "OpenAI SDK drop-in",
    "sdk.openaiBody":
      "Use the official OpenAI SDK with a gateway API key and `/v1` base URL for models and chat completions.",
    "sdk.typescript": "WheelRouter TypeScript SDK",
    "sdk.typescriptBody":
      "A typed SDK should be generated after OpenAPI covers models, chat, keys, billing, usage, and app attribution.",
    "sdk.vercel": "Vercel AI SDK provider",
    "sdk.vercelBody":
      "A provider package is planned after streaming, tool calls, structured outputs, and provider options pass certification.",
    "sdk.python": "WheelRouter Python SDK",
    "sdk.pythonBody":
      "Python helpers should wrap the same OpenAPI contract while keeping OpenAI-compatible examples first-class.",
    "sdk.cli": "Gateway CLI",
    "sdk.cliBody":
      "A CLI is planned for smoke tests, key management, usage exports, and production readiness checks.",
    "sdk.dropInEyebrow": "Drop-in path",
    "sdk.dropInTitle": "Change the base URL first.",
    "sdk.dropInBody":
      "The lowest-risk integration path is to keep the OpenAI SDK call shape and replace only the API key and base URL.",
    "sdk.agentEyebrow": "Agent runtime",
    "sdk.agentTitle": "Use the SDK as your agent transport.",
    "sdk.agentBody":
      'The standalone Agent SDK package is still planned, but agent loops can run today on the OpenAI-compatible SDK: send tools, execute tool calls in your app, append role:"tool" results, and keep routing/billing/trace evidence in the gateway.',
    "sdk.agentDocsAction": "Read Agent docs",
    "sdk.agentToolLoop": "Tool loop",
    "sdk.agentToolLoopBody":
      'Use tools[] and tool_choice on chat completions, then continue with role:"tool" messages keyed by tool_call_id.',
    "sdk.agentRouting": "Run controls",
    "sdk.agentRoutingBody":
      "Apply latest-model aliases, provider filters, max_price, BYOK credentials, and data policy per agent run.",
    "sdk.agentBoundary": "Package boundary",
    "sdk.agentBoundaryBody":
      "The gateway handles compatible transport, routing, billing, activity, and structured-output checks; your app owns memory, tools, retries, and UX.",
    "sdk.setupLabel": "SDK setup snippets",
    "sdk.setupInstallEyebrow": "Install",
    "sdk.setupHeadersEyebrow": "Headers",
    "sdk.installJavaScript": "JavaScript package",
    "sdk.installJavaScriptBody":
      "Use the official OpenAI package now. Gateway-owned TypeScript packages should be generated after the public contract is stable.",
    "sdk.installPython": "Python package and env",
    "sdk.installPythonBody":
      "Python clients use the same OpenAI SDK shape with a gateway key and `/v1` base URL.",
    "sdk.headers": "Attribution headers",
    "sdk.headersBody":
      "Send app attribution headers so future app rankings, activity logs, and support debugging can group traffic correctly.",
    "sdk.integrationLabel": "SDK integration path",
    "sdk.integrationModels": "Choose the model",
    "sdk.integrationModelsBody":
      "Confirm model ids, aliases, context windows, and price before pasting SDK snippets.",
    "sdk.integrationPlayground": "Verify live behavior",
    "sdk.integrationPlaygroundBody":
      "Use Playground to test routing controls and streaming before shipping code.",
    "sdk.integrationExamples": "Copy production patterns",
    "sdk.integrationExamplesBody":
      "Use examples for attribution headers, fallback routing, privacy controls, and max-price guardrails.",
    "sdk.integrationApi": "Check the contract",
    "sdk.integrationApiBody":
      "Use the API reference and OpenAPI file when generating typed clients or integration tests.",
    "labs.eyebrow": "Labs",
    "labs.experimentsIntro":
      "Explore experimental features and tools. These are works in progress and may change or be removed at any time.",
    "labs.experiments": "Experiments",
    "labs.modelFusion": "Model Fusion",
    "labs.modelFusionDescription":
      "Run multiple models side-by-side, analyze their strengths, and fuse the best answer.",
    "labs.costSimulator": "Cost Simulator",
    "labs.costSimulatorDescription":
      "See what your recent generations on one model would have cost on another, using effective pricing.",
    "labs.spawnDescription":
      "Deploy any AI coding agent on any cloud provider with a single command. No Terraform, no YAML — just pick an agent and a cloud.",
    "labs.costSimulatorDestination": "Cost Simulator",
    "labs.spawnDestination": "Spawn — agent and cloud setup",
    "labs.title":
      "Experimental gateway capabilities before they become product.",
    "labs.subtitle":
      "Labs tracks high-impact OpenRouter-style surfaces as they move from design to alpha, beta, and production readiness.",
    "labs.start": "Open dashboard",
    "labs.readRoadmap": "Read roadmap",
    "labs.tryPlayground": "Try Playground",
    "labs.stageAlpha": "Alpha",
    "labs.stageBeta": "Beta",
    "labs.stageDesign": "Design",
    "labs.stageLive": "Live",
    "labs.routing": "Routing Lab",
    "labs.routingBody":
      "Provider order, fallback chains, price ceilings, privacy filters, and future latency-aware routing are tested here before becoming default behavior.",
    "labs.billing": "Billing Lab",
    "labs.billingBody":
      "Credits, Stripe events, receipts, invoices, low-balance controls, and ledger reconciliation are hardened against real payment workflows.",
    "labs.compatibility": "Compatibility Lab",
    "labs.compatibilityBody":
      "OpenAI-compatible request and response shapes, streaming, structured output, and tool-call behavior move through certification tests here.",
    "labs.localization": "Localization Lab",
    "labs.localizationBody":
      "Browser-language detection, explicit locale links, Chinese and English copy, and future regional content rules are validated as a product surface.",
    "labs.observability": "Observability Lab",
    "labs.observabilityBody":
      "Provider health, latency windows, status pages, request traces, and public reliability summaries are prepared for production operations.",
    "labs.timelineTitle": "Promotion path",
    "labs.timelineBody":
      "A lab starts as a product hypothesis, then receives smoke checks, data contracts, billing and policy review, and finally production documentation.",
    "labs.timelineDesign": "Design",
    "labs.timelineDesignBody":
      "Define user value, API contract, data model, and operational risk.",
    "labs.timelineAlpha": "Alpha",
    "labs.timelineAlphaBody":
      "Ship behind explicit controls with logs, tests, and rollback paths.",
    "labs.timelineBeta": "Beta",
    "labs.timelineBetaBody":
      "Expose in public pages once behavior is stable enough for early users.",
    "labs.timelineStable": "Stable",
    "labs.timelineStableBody":
      "Document, price, monitor, and support as a commercial feature.",
    "fusion.eyebrow": "Fusion routing",
    "fusion.title": "Compose the best model path for every request.",
    "fusion.subtitle":
      "Fusion is the gateway layer that combines model catalog data, routing policy, spend controls, provider health, and privacy preferences into one OpenAI-compatible request path.",
    "fusion.tryPlayground": "Try in Playground",
    "fusion.compareModels": "Compare models",
    "fusion.stepCatalogTitle": "Start from model intent",
    "fusion.stepCatalogBody":
      "Use aliases, model metadata, pricing, context windows, and provider capability profiles before choosing a route.",
    "fusion.stepPolicyTitle": "Apply request policy",
    "fusion.stepPolicyBody":
      "Honor provider order, allow/ignore lists, fallback settings, max price, ZDR, and data collection preferences.",
    "fusion.stepRouteTitle": "Route through adapters",
    "fusion.stepRouteBody":
      "Normalize provider requests through adapter contracts while preserving OpenAI-compatible responses and errors.",
    "fusion.stepMeasureTitle": "Measure every decision",
    "fusion.stepMeasureBody":
      "Record latency, tokens, cost, upstream errors, app attribution, and credit ledger effects for later analysis.",
    "fusion.stepPrivacyTitle": "Keep policy visible",
    "fusion.stepPrivacyBody":
      "Expose privacy and data-retention constraints in catalog pages, status pages, and request-level controls.",
    "fusion.policyEyebrow": "Policy engine",
    "fusion.policyTitle":
      "Routing should be explicit, explainable, and testable.",
    "fusion.policyBody":
      "OpenRouter-style routing is not just fallback. It is a stable contract between developers, billing, privacy policy, provider health, and model capability checks.",
    "fusion.availableToday": "Available today",
    "fusion.todayOrder":
      "Provider order, allowlists, ignore lists, and fallback control.",
    "fusion.todayFallbacks": "Model aliases and multi-model fallback routes.",
    "fusion.todayMaxPrice": "Prompt and completion max-price guards.",
    "fusion.todayPrivacy":
      "Data collection, ZDR, quantization, and required-parameter filters.",
    "fusion.next": "Next in roadmap",
    "fusion.nextCache": "Prompt and response caching with savings visibility.",
    "fusion.nextTransforms":
      "Message transforms and structured output certification.",
    "fusion.nextEvals": "Eval-driven automatic provider selection.",
    "fusion.nextRegional": "Regional and enterprise policy routing.",
    "fusion.requestEyebrow": "Request shape",
    "fusion.requestTitle": "One policy object travels with the API call.",
    "fusion.requestBody":
      "The app keeps the request OpenAI-compatible while adding optional routing controls understood by the gateway.",
    "enterprise.eyebrow": "Enterprise AI gateway",
    "enterprise.title": "Operate model access with team controls and policy.",
    "enterprise.subtitle":
      "A commercial AI gateway needs more than API compatibility: it needs identity, workspaces, policy routing, audit trails, billing evidence, and global language support.",
    "enterprise.start": "Start private alpha",
    "enterprise.stagePartial": "Partial",
    "enterprise.stagePlanned": "Planned",
    "enterprise.stageStarted": "Started",
    "enterprise.identity": "Identity and login",
    "enterprise.identityBody":
      "Email/password and Google OAuth are live when credentials are configured; WeChat, Slack, account linking, and later SSO/SAML stay on the enterprise roadmap.",
    "enterprise.workspace": "Workspaces and teams",
    "enterprise.workspaceBody":
      "Team membership, roles, shared billing, workspace API keys, and admin-level policy controls are planned.",
    "enterprise.policy": "Managed routing policy",
    "enterprise.policyBody":
      "Provider order, fallback, max price, ZDR, data collection, quantization, and required-parameter filters are already part of the gateway path.",
    "enterprise.audit": "Audit and observability",
    "enterprise.auditBody":
      "Usage events, key audit, provider health, billing ledger, and smoke checks form the first operating record.",
    "enterprise.privacy": "Privacy controls",
    "enterprise.privacyBody":
      "Data policy metadata, BYOK, ZDR routing, and no-training labels are started; retention windows and export/delete controls are next.",
    "enterprise.global": "Global readiness",
    "enterprise.globalBody":
      "Browser language detection and English/Chinese UI are live; localized docs, emails, taxes, and regional routing remain planned.",
    "enterprise.readinessEyebrow": "Commercial readiness",
    "enterprise.readinessTitle":
      "What must be true before larger customers rely on it.",
    "enterprise.readinessBody":
      "The product should expose honest readiness instead of hiding roadmap gaps. This makes engineering, support, and sales expectations line up.",
    "enterprise.ready": "Ready",
    "enterprise.partial": "Partial",
    "enterprise.planned": "Planned",
    "enterprise.readyApi": "OpenAI-compatible API",
    "enterprise.readyApiBody":
      "Models, chat completions, routing headers, API keys, usage accounting, and smoke checks are working for private alpha traffic.",
    "enterprise.readyBilling": "Billing evidence",
    "enterprise.readyBillingBody":
      "Credits, ledger, Stripe webhook references, receipts, exports, and top-up controls exist, with production Stripe configuration still required.",
    "enterprise.readyIdentity": "Enterprise identity",
    "enterprise.readyIdentityBody":
      "Better Auth is installed; email/password works, and Google OAuth is enabled when GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, and VITE_AUTH_SOCIAL_PROVIDERS=google are set.",
    "enterprise.readyCompliance": "Compliance package",
    "enterprise.readyComplianceBody":
      "Retention, deletion/export, admin audit review, incident playbooks, DPA/security docs, and regional routing are planned for later versions.",
    "chat.eyebrow": "Chat",
    "chat.title": "Try models through one gateway chat surface.",
    "chat.subtitle":
      "A public chat entry point for exploring supported models before moving into the developer Playground and OpenAI-compatible API.",
    "chat.openPlayground": "Open Playground",
    "chat.user": "User",
    "chat.samplePrompt": "Which model should I use for a short coding task?",
    "chat.sampleAnswer":
      "Start with a fast default model, then compare price, context, latency, and privacy policy before routing production traffic.",
    "chat.modelPicker": "Model picker",
    "chat.modelPickerTitle": "Start with gateway defaults.",
    "chat.endpointJson": "Endpoint JSON",
    "chat.featureModels": "Model discovery",
    "chat.featureModelsBody":
      "Browse pricing, context windows, capabilities, provider readiness, aliases, and related models before sending traffic.",
    "chat.featureRouting": "Routing-aware chat",
    "chat.featureRoutingBody":
      "The Playground exposes provider sort, max price, fallback, attribution, and streaming controls for realistic testing.",
    "chat.featureCredits": "Credits and usage",
    "chat.featureCreditsBody":
      "Every production call can be traced into usage events, cost attribution, credit ledger entries, and billing exports.",
    "chat.featureCode": "Code handoff",
    "chat.featureCodeBody":
      "Once the chat works, copy curl, Python, or JavaScript snippets that use the same `/v1/chat/completions` path.",
    "chat.featureAttribution": "App attribution",
    "chat.featureAttributionBody":
      "Use HTTP-Referer and X-OpenRouter-Title headers so apps, rankings, and usage reports can explain where traffic came from.",
    "chat.newChat": "New chat",
    "chat.searchRooms": "Search rooms...",
    "chat.rooms": "rooms",
    "chat.select": "Select",
    "chat.noMatchingRooms": "No matching rooms",
    "chat.newRoomTitle": "New chat",
    "chat.roomSyncSaving": "Saving rooms...",
    "chat.roomSyncSaved": "Saved to account",
    "chat.roomSyncLoaded": "Account rooms loaded",
    "chat.roomSyncLocalOnly": "Local only",
    "chat.roomSyncSessionOnly": "Session only",
    "chat.roomSyncFailed": "Room sync unavailable",
    "chat.roomCreated": "Room created",
    "chat.roomRename": "Rename room",
    "chat.roomRenameInput": "Room title",
    "chat.roomRenameSave": "Save room title",
    "chat.roomRenameCancel": "Cancel rename",
    "chat.roomRenameEmpty": "Room title is required",
    "chat.roomRenamed": "Room renamed",
    "chat.roomDelete": "Delete room",
    "chat.roomDeleting": "Deleting room...",
    "chat.roomDeleted": "Room deleted",
    "chat.roomDeletedLocalOnly":
      "Room removed locally; account delete will retry when sync is available",
    "chat.addModel": "Add Model",
    "chat.modelPickerChooserTitle": "Choose gateway models",
    "chat.modelPickerSelectedCount": "{selected}/{max} models selected",
    "chat.modelPickerOpenCatalog": "Open catalog",
    "chat.modelPickerSearch": "Search gateway models",
    "chat.modelPickerSearchPlaceholder":
      "Search model, provider, capability, parameter...",
    "chat.modelPickerContext": "Context",
    "chat.modelPickerPrice": "Price",
    "chat.modelPickerSelected": "Selected",
    "chat.modelPickerUse": "Use model",
    "chat.modelPickerNoResults":
      "No matching models. Try provider, price, coding, vision, or stream.",
    "chat.modelPickerModelsCount": "models",
    "chat.modelPickerBrowseAll": "Browse all models",
    "chat.autoRouterDesc":
      "Picks the best model for each request automatically",
    "chat.modelPickerInputPrice": "Input price",
    "chat.modelPickerOutputPrice": "Output price",
    "chat.toggleSidebar": "Toggle sidebar",
    "chat.savedKeyReady": "Saved Playground key loaded",
    "chat.launchEyebrow": "First request",
    "chat.launchTitle": "Start a real gateway chat",
    "chat.launchBody":
      "Pick a model group, create or paste a WheelRouter platform key, then send one prompt through /v1/chat/completions.",
    "chat.launchAddModel": "Add model",
    "chat.launchOpenModels": "Browse models",
    "chat.launchCreateKey": "Create platform key",
    "chat.launchCurrentModel": "Current model",
    "chat.firstRequestStepModel": "Choose model",
    "chat.firstRequestStepKey": "Gateway key",
    "chat.firstRequestStepProvider": "Provider runtime",
    "chat.firstRequestStepPrompt": "Send prompt",
    "chat.sessionRoom": "Room",
    "chat.sessionFirstRequest": "First request",
    "chat.sessionReadyChecks": "ready",
    "chat.composerEndpoint": "/v1/chat/completions",
    "chat.composerKeyReady": "Signed-in session",
    "chat.composerKeyMissing": "Sign in required",
    "chat.composerSendHint": "Command Enter to send",
    "chat.platformKeyRule":
      "Chat uses your signed-in server session. API keys are only needed for external clients and Playground.",
    "chat.platformKeyRuleReady":
      "The browser sends the session cookie; the internal inference credential remains server-side.",
    "chat.keyGuideEyebrow": "Session",
    "chat.keyGuideMissingTitle": "Sign in to use Chat",
    "chat.keyGuideMissingBody":
      "Chat uses your account session. Create an API key only when calling the gateway from code or Playground.",
    "chat.keyGuideReadyTitle": "Session ready",
    "chat.keyGuideReadyBody":
      "Choose a model and send a message. The server will authorize the request and record usage.",
    "chat.keyGuideCreateKey": "Open Dashboard",
    "chat.dashboardHandoffStatus": "Dashboard key loaded for first chat test",
    "chat.dashboardHandoffRoomTitle": "Dashboard key test",
    "chat.dashboardHandoffEyebrow": "Dashboard handoff",
    "chat.dashboardHandoffTitle": "Run your first chat request",
    "chat.dashboardHandoffBody":
      "Chat will use your signed-in server session and selected {model}. Fill or send the prepared test prompt to verify the full gateway path.",
    "chat.dashboardHandoffKey": "Key",
    "chat.dashboardHandoffKeyBrowser": "kept server-side",
    "chat.dashboardHandoffEndpoint": "Endpoint",
    "chat.dashboardHandoffKeyType": "Key type",
    "chat.dashboardHandoffPlatformKey": "Server session credential",
    "chat.dashboardHandoffUsePrompt": "Fill test prompt",
    "chat.dashboardHandoffSend": "Send first test",
    "chat.dashboardHandoffDismiss": "Dismiss",
    "chat.dashboardHandoffPromptReady": "First-test prompt loaded.",
    "chat.dashboardHandoffCleared": "Dashboard handoff dismissed.",
    "chat.emptyPrompt": "Type a message first.",
    "chat.missingKeyStatus": "API key required",
    "chat.missingKeyMessage":
      "Add a WheelRouter API key first. You can create one in Dashboard or paste the one-time key from the create-key receipt here.",
    "chat.sending": "Sending...",
    "chat.assistantThinking": "Running the selected model...",
    "chat.assistantStreaming": "Streaming response...",
    "chat.sent": "Model response ready",
    "chat.requestFailed": "Request failed",
    "chat.failureRecoveryTitle": "Recovery check",
    "chat.failureTitle.api_key_invalid": "Use a WheelRouter API key",
    "chat.failureTitle.model_scope": "This key cannot use the selected model",
    "chat.failureTitle.provider_not_configured":
      "Provider runtime is not configured",
    "chat.failureTitle.rate_limited": "This key is rate limited",
    "chat.failureTitle.upstream_unreachable":
      "Gateway reached your key, but the provider is unreachable",
    "chat.failureTitle.unknown": "The request needs review",
    "chat.failureBody.api_key_invalid":
      "Chat accepts platform keys created in WheelRouter, not raw upstream provider keys. Create or paste an sk-agw key, then retry.",
    "chat.failureBody.model_scope":
      "The selected model is outside this key's allowed model scope. Update the key scope or choose an allowed model.",
    "chat.failureBody.provider_not_configured":
      "The gateway does not have the server-side provider credential or base URL needed for this model.",
    "chat.failureBody.rate_limited":
      "The key's RPM or budget guardrail blocked this request. Review the key limits before retrying.",
    "chat.failureBody.upstream_unreachable":
      "Authentication and model selection reached the gateway, but the upstream provider request timed out or failed. Check local network, proxy, OPENAI_BASE_URL, or provider status.",
    "chat.failureBody.unknown":
      "Copy the recovery packet and retry in Playground so support can compare the request, model, key scope, and gateway response.",
    "chat.failurePrimaryAction.api_key_invalid":
      "Create or paste a platform key",
    "chat.failurePrimaryAction.model_scope": "Repair this key's model scope",
    "chat.failurePrimaryAction.provider_not_configured":
      "Ask an operator to configure provider runtime",
    "chat.failurePrimaryAction.rate_limited":
      "Review limits or wait before retrying",
    "chat.failurePrimaryAction.upstream_unreachable":
      "Refresh provider status and retry",
    "chat.failurePrimaryAction.unknown": "Copy the recovery packet for support",
    "chat.failureNextFixLabel": "Next fix",
    "chat.failureNextFix.api_key_invalid":
      "Create or paste a WheelRouter platform key, then retry the same message.",
    "chat.failureNextFix.model_scope":
      "Repair this key's model scope or switch to an allowed catalog model.",
    "chat.failureNextFix.provider_not_configured":
      "Open provider runtime settings and configure the missing credential or base URL.",
    "chat.failureNextFix.rate_limited":
      "Review RPM, budget, and key limits before replaying the request.",
    "chat.failureNextFix.upstream_unreachable":
      "Refresh provider preflight and retry after the upstream route is healthy.",
    "chat.failureNextFix.unknown":
      "Copy the recovery packet and replay the request in Playground for isolation.",
    "chat.providerFailureNextFix.payment_required":
      "Add Billing credits or raise the key credit limit before retrying.",
    "chat.providerFailureNextFix.provider_quota":
      "Repair BYOK provider quota or select another healthy provider route before retrying.",
    "chat.providerFailureNextFix.rate_limit":
      "Wait {retry_after} seconds, then retry the same request.",
    "chat.streamEvidenceLocal":
      "Stream details stay on this device and are included when you choose Copy recovery packet.",
    "chat.streamGeneration": "Generation",
    "chat.streamReceivedBytes": "Bytes received",
    "chat.streamDataEvents": "Data events",
    "chat.streamParsedJson": "Parsed JSON frames",
    "chat.streamDoneReceived": "DONE received",
    "chat.streamContentType": "Content type",
    "chat.streamContentEncoding": "Content encoding header",
    "chat.streamTransportError": "Stream read error",
    "chat.streamNoReadError": "None observed",
    "chat.streamNotReported": "Not reported",
    "chat.failureStatus": "HTTP",
    "chat.failureNetwork": "network",
    "chat.failureCode": "Code",
    "chat.failureProviderKind": "Provider failure",
    "chat.failureProviderRequestId": "Provider request ID",
    "chat.failureRetryAfter": "Retry after (seconds)",
    "chat.failureRetryable": "Retryable",
    "chat.failureMessage": "Message",
    "chat.failureModel": "Model",
    "chat.failureProvider": "Provider",
    "chat.failureSupport": "Support receipt",
    "chat.failureSupportPending": "pending",
    "chat.failureEndpoint": "Endpoint",
    "chat.providerRuntimeRepairEyebrow": "Provider runtime",
    "chat.providerRuntimeRepairTitle": "Runtime repair path",
    "chat.providerRuntimeRepairProvider": "Provider",
    "chat.providerRuntimeRepairStatus": "Status",
    "chat.providerRuntimeRepairBlocker": "Blocker",
    "chat.providerRuntimeRepairConfigured": "Configured",
    "chat.providerRuntimeRepairUnknownValue": "unknown",
    "chat.providerRuntimeRepairUnknown":
      "Provider preflight has not returned a runtime detail yet. Refresh provider status before retrying.",
    "chat.providerRuntimeRepairConfigure": "Open provider runtime settings",
    "chat.providerRuntimeRepairLimits": "Review key limits",
    "chat.providerRuntimeRepairRefresh": "Refresh provider preflight",
    "chat.providerRuntimeRepairYes": "yes",
    "chat.providerRuntimeRepairNo": "no",
    "chat.copyFailureRecovery": "Copy recovery packet",
    "chat.failureRecoveryCopied": "Chat failure recovery packet copied",
    "chat.failureAction.createKey": "Create platform key",
    "chat.failureAction.openPlayground": "Open Playground",
    "chat.failureAction.repairScope": "Repair key scope",
    "chat.failureAction.reviewModel": "Review model",
    "chat.failureAction.openApiReference": "API reference",
    "chat.failureAction.openStatus": "Provider status",
    "chat.failureAction.reviewLimits": "Review key limits",
    "chat.failureAction.openBilling": "Billing",
    "chat.failureAction.openByok": "BYOK",
    "chat.failureAction.openSupport": "Support",
    "chat.failureAction.refreshProvider": "Refresh provider",
    "chat.failureAction.retryFirstRequest": "Retry first request",
    "chat.billingRecoveryTitle": "Credits and request recovery",
    "chat.billingRecoveryBody":
      "Use this checklist when the first request fails: resolve credits and budgets before changing the model.",
    "chat.billingRecoveryReady": "Ready",
    "chat.billingRecoveryReview": "Review",
    "chat.billingRecoveryNeedsAction": "Needs action",
    "chat.billingRecoveryUnknown": "unknown",
    "chat.billingRecoveryCreditsTitle": "Credits balance",
    "chat.billingRecoveryCreditsReady":
      "Balance {balance} can cover the current estimate {cost}. Retry the request after provider checks pass.",
    "chat.billingRecoveryCreditsNeedsAction":
      "Balance {balance} may not cover the current estimate {cost}. Add credits before retrying.",
    "chat.billingRecoveryAutoTopUpTitle": "Auto top-up",
    "chat.billingRecoveryAutoTopUpBody":
      "If balance keeps falling below the threshold, open auto top-up ops and confirm payment method plus amount.",
    "chat.billingRecoveryBudgetTitle": "Budget and quota",
    "chat.billingRecoveryBudgetReady":
      "No quota-style failure was detected; keep this as a secondary check if retry still fails.",
    "chat.billingRecoveryBudgetNeedsAction":
      "The response looks like a quota, budget, or rate-limit block. Review workspace and key limits.",
    "chat.billingRecoveryByokTitle": "BYOK provider quota",
    "chat.billingRecoveryByokReady":
      "No provider quota blocker was detected. Keep BYOK as a fallback route if shared credits fail.",
    "chat.billingRecoveryByokNeedsAction":
      "The provider returned a quota-style blocker. Check BYOK credentials or upstream provider quota before retrying.",
    "chat.billingRecoveryModelTitle": "Model route",
    "chat.billingRecoveryModelReady":
      "The failure does not look model-scope related. Keep the selected model unless retry evidence changes.",
    "chat.billingRecoveryModelNeedsAction":
      "The selected model may be unavailable for this key. Choose another local catalog model and retry.",
    "chat.billingRecoveryUsageTitle": "Usage evidence",
    "chat.billingRecoveryUsageReady":
      "Usage is a secondary check when provider execution succeeds.",
    "chat.billingRecoveryUsageNeedsAction":
      "Open Usage to compare this failed attempt with the latest successful generation evidence.",
    "chat.consumerFailureTitle.api_key_invalid":
      "Your provider key isn't working",
    "chat.consumerFailureTitle.provider_not_configured":
      "This model isn't connected yet",
    "chat.consumerFailureTitle.upstream_unreachable":
      "Couldn't reach the AI provider",
    "chat.consumerFailureTitle.rate_limited": "Too many requests",
    "chat.consumerFailureTitle.model_scope": "This model isn't available",
    "chat.consumerFailureTitle.unknown": "Something went wrong",
    "chat.consumerFailureBody.api_key_invalid":
      "The AI model couldn't be reached because the provider key is invalid or expired. Fix the key in Settings and try again.",
    "chat.consumerFailureBody.provider_not_configured":
      "The gateway hasn't configured this model's provider. Choose another model or ask the administrator to connect it.",
    "chat.consumerFailureBody.upstream_unreachable":
      "There was a network problem connecting to the AI provider. This is usually temporary — wait a moment and retry.",
    "chat.consumerFailureBody.rate_limited":
      "You've hit the request limit. Wait a moment, then try again.",
    "chat.consumerFailureBody.model_scope":
      "Your key doesn't have access to this model, or the model is temporarily unavailable. Try a different model or update your key.",
    "chat.consumerFailureBody.unknown":
      "The request didn't complete. Try again — if this keeps happening, contact support.",
    "chat.consumerFailureAction.fixKey": "Fix provider key",
    "chat.consumerFailureAction.retry": "Retry",
    "chat.consumerFailureAction.addCredits": "Add credits",
    "chat.consumerFailureAction.changeModel": "Change model",
    "chat.consumerFailureAction.contactSupport": "Contact support",
    "chat.consumerFailureDetails": "Details",
    "chat.copy": "Copy",
    "chat.copied": "Copied",
    "chat.copyCode": "Copy code",
    "chat.copyConversation": "Copy conversation",
    "chat.conversationCopied": "Conversation copied",
    "chat.copyMessage": "Copy message",
    "chat.jumpToEnd": "Jump to end",
    "chat.jumpToStart": "Jump to top",
    "chat.editMessage": "Edit message",
    "chat.deleteMessage": "Delete message",
    "chat.messageMore": "More options",
    "chat.messageMetadata": "Metadata",
    "chat.reportFeedback": "Report feedback",
    "chat.messageCancel": "Cancel",
    "chat.messageSave": "Save",
    "chat.messageClose": "Close",
    "chat.messageCopyFailed":
      "Could not copy. Please select and copy the text manually.",
    "chat.messageDeleteConfirm":
      "Delete this message from the conversation? This cannot be undone.",
    "chat.messageModel": "Model",
    "chat.messageCreated": "Created",
    "chat.messageTokens": "Tokens",
    "chat.messageUnavailable": "Not available",
    "chat.messageViewUsage": "View usage and cost",
    "chat.regenerate": "Regenerate",
    "chat.editSave": "Save & resend",
    "chat.editCancel": "Cancel",
    "chat.branchFromHere": "Branch from here",
    "chat.branchSuffix": "(branch)",
    "chat.roomBranched": "Branched into a new chat",
    "chat.retryFirstRequest": "Retry",
    "chat.retryingFirstRequest": "Retrying the first request...",
    "chat.retryNoPrompt": "Could not find the last user message to retry.",
    "chat.requestCancelling": "Stopping request...",
    "chat.requestCancelled": "Request stopped",
    "chat.requestLifecycleTitle": "Request progress",
    "chat.requestLifecycleStatus.running": "Running",
    "chat.requestLifecycleStatus.completed": "Completed",
    "chat.requestLifecycleStatus.blocked": "Blocked",
    "chat.requestLifecycleStatus.cancelled": "Stopped",
    "chat.requestLifecyclePhase": "Phase",
    "chat.requestLifecyclePhase.preparing": "Preparing request",
    "chat.requestLifecyclePhase.calling_gateway": "Calling gateway",
    "chat.requestLifecyclePhase.waiting_provider": "Waiting for provider",
    "chat.requestLifecyclePhase.streaming": "Streaming response",
    "chat.requestLifecyclePhase.finalizing": "Finalizing response",
    "chat.requestLifecyclePhase.completed": "Completed",
    "chat.requestLifecyclePhase.blocked": "Blocked",
    "chat.requestLifecyclePhase.cancelled": "Stopped by user",
    "chat.requestLifecycleElapsed": "Elapsed",
    "chat.requestLifecycleModel": "Model",
    "chat.requestLifecycleEndpoint": "Endpoint",
    "chat.requestStop": "Stop",
    "chat.providerPreflightTitle": "Provider runtime",
    "chat.providerPreflightFixture": "Test provider — simulated replies",
    "chat.providerPreflightFixtureBody":
      "This instance connects to a controlled test provider. Replies are fixed test data, not output from the selected model. Use an instance configured with a real upstream provider.",
    "chat.providerPreflightModelNotListed": "Selected model not listed",
    "chat.providerPreflightModelNotListedBody":
      "The upstream account's model list does not include this model. Select a listed model or verify model access before sending.",
    "chat.providerPreflightChecking": "Checking provider...",
    "chat.providerPreflightCheckingBody":
      "Chat is checking whether the selected provider can answer real model requests.",
    "chat.providerPreflightReady": "Ready for real requests",
    "chat.providerPreflightReadyBody":
      "The provider model-list endpoint responded; when it supplies exact IDs, the selected model was listed. This is not a completed chat request.",
    "chat.providerPreflightNotConfigured": "Provider not configured",
    "chat.providerPreflightNotConfiguredBody":
      "The selected model needs a server-side provider key or base URL before it can answer.",
    "chat.providerPreflightAuthFailed": "Provider key rejected",
    "chat.providerPreflightAuthFailedBody":
      "A provider key is present, but the upstream provider rejected it. Check the server env value.",
    "chat.providerPreflightRateLimited": "Provider rate limited",
    "chat.providerPreflightRateLimitedBody":
      "The upstream provider is reachable but currently rate limiting this credential.",
    "chat.providerPreflightUnreachable": "Provider unreachable",
    "chat.providerPreflightUnreachableBody":
      "The platform API key flow can work, but this machine cannot reach the upstream provider right now.",
    "chat.providerPreflightUnhealthy": "Provider unhealthy",
    "chat.providerPreflightUnhealthyBody":
      "The upstream provider responded with an unhealthy HTTP status during preflight.",
    "chat.providerPreflightRetry": "Retry check",
    "chat.providerPreflightFailed": "Provider preflight failed",
    "chat.providerPreflightOpenStatus": "Open status",
    "chat.emptyResponse": "The model returned an empty response.",
    "chat.you": "You",
    "chat.apiKey": "API key",
    "chat.apiKeyPlaceholder": "Paste API key or use the saved Playground key",
    "chat.messagePlaceholder": "Ask anything...",
    "chat.composerPlaceholder": "Start a new message...",
    "chat.createArtifact": "Create Artifact...",
    "chat.params": "Parameters & tools",
    "chat.roomSettings": "Room settings",
    "chat.roomSettingsParameters": "Parameters",
    "chat.displayPreferences": "Display preferences",
    "chat.displayPreferencesDescription":
      "Adjust conversation density and reading width on this device.",
    "chat.displayDensity": "Conversation density",
    "chat.displayDensityComfortable": "Comfortable",
    "chat.displayDensityCompact": "Compact",
    "chat.displayLineWidth": "Reading width",
    "chat.displayLineWidthStandard": "Standard",
    "chat.displayLineWidthWide": "Wide",
    "chat.displayPreferencesClose": "Close",
    "chat.sessionZdrTitle": "Zero data retention",
    "chat.sessionZdrDescription":
      "Require a ZDR-capable route and deny provider data collection for new requests in this session.",
    "chat.sessionZdrEnabled": "Required",
    "chat.sessionZdrDisabled": "Standard routing",
    "chat.sessionHistoryTitle": "Save chat history",
    "chat.sessionHistoryDescription":
      "Save room changes to this browser and, when signed in, your account.",
    "chat.sessionHistoryEnabled": "Saved",
    "chat.sessionHistoryDisabled": "Session only",
    "chat.sessionHistoryExistingUnchanged":
      "Turning this off does not delete existing saved history or change provider retention, usage, billing, or audit records.",
    "chat.sessionHistoryDelete": "Delete saved history",
    "chat.sessionHistoryConfirmDelete":
      "Delete all saved Chat rooms in this account or Workspace? Conversation content will be removed, but usage, billing, audit records, and Provider copies are unaffected.",
    "chat.sessionHistoryDeleteConfirm": "Delete history",
    "chat.savedHistoryDeleted": "Saved Chat history deleted",
    "chat.savedHistoryDeleteFailed": "Could not delete saved Chat history",
    "chat.sessionHistoryExport": "Export account history",
    "chat.sessionHistoryExportSignInRequired":
      "Sign in to export account history.",
    "chat.sessionHistoryExporting": "Exporting account history…",
    "chat.sessionHistoryExported": "Account history exported",
    "chat.sessionHistoryExportFailed": "Could not export account history",
    "chat.roomSettingsDuplicate": "Duplicate room",
    "chat.roomSettingsExport": "Export room",
    "chat.roomSettingsGetMarkdown": "Get Markdown",
    "chat.roomSettingsImport": "Import room",
    "chat.roomSettingsClearModels": "Clear models",
    "chat.roomSettingsClearChat": "Clear chat",
    "chat.roomSettingsConfirmClearModels":
      "Remove every selected model from this room?",
    "chat.roomSettingsConfirmClearChat":
      "Delete every message from this room? This cannot be undone.",
    "chat.roomSettingsCancel": "Cancel",
    "chat.roomSettingsConfirm": "Confirm",
    "chat.roomDuplicated": "Room duplicated",
    "chat.roomModelsCleared": "Models cleared",
    "chat.roomMessagesCleared": "Chat cleared",
    "chat.roomExported": "Room exported.",
    "chat.roomMarkdownExported": "Markdown downloaded.",
    "chat.roomExportSensitiveNotice":
      "This file contains conversation content. Review it before sharing.",
    "chat.roomImportReview": "Review import",
    "chat.roomImportMessages": "messages",
    "chat.roomImportModels": "models",
    "chat.roomImportSyncNotice":
      "Importing creates a new room in the current workspace and syncs it to your account.",
    "chat.roomImportConfirm": "Import room",
    "chat.roomImported": "Room imported",
    "chat.roomImportReadFailed": "Could not read this file.",
    "chat.roomImportError.invalid_json": "This file is not valid JSON.",
    "chat.roomImportError.invalid_size": "The import file must be 1 MB or smaller.",
    "chat.roomImportError.invalid_object": "This is not a WheelRouter room export.",
    "chat.roomImportError.unsupported_version": "This room export version is not supported.",
    "chat.roomImportError.invalid_exported_at": "The export date is invalid.",
    "chat.roomImportError.invalid_title": "The room title is invalid.",
    "chat.roomImportError.invalid_models": "The exported model selection is invalid.",
    "chat.roomImportError.invalid_messages": "The exported messages are invalid.",
    "chat.advancedParamsTitle": "Inference parameters",
    "chat.advancedParamsReset": "Reset",
    "chat.advancedParamsTemperature": "Temperature",
    "chat.advancedParamsTopP": "Top P",
    "chat.advancedParamsMaxTokens": "Max tokens",
    "chat.advancedParamsFrequencyPenalty": "Frequency penalty",
    "chat.advancedParamsPresencePenalty": "Presence penalty",
    "chat.advancedParamsSeed": "Seed",
    "chat.advancedParamsSeedPlaceholder": "Optional",
    "chat.advancedParamsStop": "Stop sequences",
    "chat.advancedParamsStopPlaceholder": "Comma or newline separated",
    "chat.systemPromptTitle": "System prompt",
    "chat.systemPromptPlaceholder": "e.g. You are a concise senior engineer. Answer with code first.",
    "chat.systemPromptHint": "Sent as a system message on every request in this conversation.",
    "chat.attach": "Attach file",
    "chat.addContent": "Add content",
    "chat.attachFiles": "Attach files",
    "chat.attachments": "Attachments",
    "chat.attachmentReady": "Ready",
    "chat.attachmentReading": "Preparing attachment…",
    "chat.removeAttachment": "Remove attachment",
    "chat.attachmentLimits": "Choose any local file",
    "chat.attachment_count_exceeded": "You can attach up to 4 files.",
    "chat.attachment_file_too_large":
      "Each attachment must be 5 MB or smaller.",
    "chat.attachment_total_too_large":
      "Attachments must be 10 MB or smaller in total.",
    "chat.attachment_type_unsupported":
      "Choose a supported image, PDF, text, or code file.",
    "chat.attachment_read_failed":
      "The attachment could not be read. Try adding it again.",
    "chat.attachment_model_unsupported":
      "The selected model does not support this attachment type.",
    "chat.generateImage": "Generate image",
    "chat.createArtifactMenu": "Create Artifact",
    "chat.featureUnavailable": "Not available in Chat yet",
    "chat.serverTools": "Server tools",
    "chat.memory": "Chat memory",
    "chat.memoryToggle": "Use conversation history",
    "chat.memoryMessages": "Conversation messages to include",
    "chat.memorySummary":
      "Sends the latest {count} messages from this room with each request.",
    "chat.memoryDisabled": "Only the current message is sent.",
    "chat.workspaceFiles": "Attach an uploaded workspace file",
    "chat.configure": "Configure",
    "chat.enableTool": "Enable",
    "chat.openTool": "Open",
    "chat.toolWebSearch": "Web Search",
    "chat.toolWebSearchBody": "Search the web for current information",
    "chat.toolWebFetch": "Web Fetch",
    "chat.toolWebFetchBody": "Retrieve content from URLs",
    "chat.toolImageGeneration": "Image Generation",
    "chat.toolImageGenerationBody": "Generate images from text",
    "chat.toolDatetime": "Datetime",
    "chat.toolDatetimeBody": "Current date and time info",
    "chat.toolFusion": "Fusion",
    "chat.toolFusionBody": "Open the multi-model consensus workspace",
    "chat.toolAdvisor": "Advisor",
    "chat.toolAdvisorBody": "Consult a stronger model for guidance",
    "chat.toolSubagent": "Subagent",
    "chat.toolSubagentBody": "Delegate tasks to smaller, faster models",
    "chat.toolShell": "Shell",
    "chat.toolShellBody": "Run commands in an isolated sandbox",
    "chat.reasoningTools": "Selected models and tools",
    "chat.voice": "Voice input",
    "chat.flagshipModels": "Flagship models",
    "chat.flagshipSubtitle": "Best overall quality and instruction following.",
    "chat.roleplayModels": "Best roleplay models",
    "chat.roleplaySubtitle": "Strong persona and narrative coherence.",
    "chat.codingModels": "Best coding models",
    "chat.codingSubtitle": "Optimised for code generation and review.",
    "chat.reasoningModels": "Reasoning models",
    "chat.reasoningSubtitle": "Step-by-step logic, maths, and hard analysis.",
    "chat.fastModels": "Fast models",
    "chat.fastSubtitle": "Low-latency options for quick replies.",
    "chat.categoryFlagship": "Flagship",
    "chat.categoryRoleplay": "Roleplay",
    "chat.categoryCoding": "Coding",
    "chat.categoryReasoning": "Reasoning",
    "chat.promptCompareTitle": "Compare models",
    "chat.promptCompareSubtitle": "Pick the best for your task",
    "chat.promptCompareText":
      "Which model should I use for a short coding task, and why?",
    "chat.promptCodingTitle": "Fix code",
    "chat.promptCodingSubtitle": "Review and improve a function",
    "chat.promptCodingText":
      "Review this function and suggest a safer implementation.",
    "chat.promptReasoningTitle": "Reasoning test",
    "chat.promptReasoningSubtitle": "Decimal comparison, step by step",
    "chat.promptReasoningText":
      "Explain whether 9.9 or 9.11 is larger, step by step.",
    "chat.promptCreativeTitle": "Creative draft",
    "chat.promptCreativeSubtitle": "Write a short product message",
    "chat.promptCreativeText":
      "Write a concise product launch message for an AI gateway.",
    "chat.suggestionCarWash": "Car Wash Test",
    "chat.suggestionCarWashPrompt": "Should you walk or drive?",
    "chat.suggestionDecimal": "9.9 vs 9.11",
    "chat.suggestionDecimalPrompt": "Which one is larger?",
    "chat.suggestionStrawberry": "Strawberry Test",
    "chat.suggestionStrawberryPrompt":
      "How many r's are in the word strawberry?",
    "chat.suggestionPoem": "Poem Riddle",
    "chat.suggestionPoemPrompt": "Compose a 12-line poem",
    "chat.suggestionCompare": "Compare models",
    "chat.suggestionComparePrompt":
      "Which model should I use for a short coding task, and why?",
    "chat.suggestionCoding": "Fix code",
    "chat.suggestionCodingPrompt":
      "Review this function and suggest a safer implementation.",
    "chat.suggestionReasoning": "Reasoning test",
    "chat.suggestionReasoningPrompt":
      "Explain whether 9.9 or 9.11 is larger, step by step.",
    "chat.suggestionCreative": "Creative draft",
    "chat.suggestionCreativePrompt":
      "Write a concise product launch message for an AI gateway.",
    "chat.firstSuccessEvidence": "First success evidence",
    "chat.firstSuccessPending":
      "Appears after the first successful model reply",
    "chat.copyEvidence": "Copy evidence",
    "chat.firstSuccessCopied": "Chat first-success evidence copied",
    "chat.openActivity": "Activity",
    "chat.openBilling": "Billing",
    "chat.openApiKeys": "API keys",
    "chat.usageLedgerEyebrow": "Usage ledger",
    "chat.usageLedgerTitle": "This reply is ready for billing review",
    "chat.usageLedgerCopy": "Copy ledger result",
    "chat.usageLedgerCopied": "Chat usage ledger result copied",
    "chat.usageLedgerGeneration": "Generation",
    "chat.usageLedgerUsage": "Usage",
    "chat.usageLedgerBillingStatus": "Billing status",
    "chat.usageLedgerSupportReceipt": "Support receipt",
    "chat.usageLedgerLinked": "Linked to usage ledger",
    "chat.usageLedgerPending": "Waiting for provider usage",
    "chat.usageLedgerSupportPending":
      "Save support evidence after a failure or success",
    "chat.usageLedgerOpenActivity": "Open activity",
    "chat.usageLedgerOpenBilling": "Open billing",
    "chat.usageLedgerOpenReceipt": "Open receipt",
    "chat.usageLedgerOpenSupportExport": "Support export",
    "chat.usageLedgerTotalTokens": "{total} tokens",
    "chat.usageLedgerPromptCompletionTokens":
      "prompt {prompt} / completion {completion}",
    "chat.usageLedgerUsagePending": "Usage not returned by provider",
    "chat.firstResponseProofTitle": "First response proof",
    "chat.firstResponseProofSuccess": "The first model reply is working",
    "chat.firstResponseProofBlocked": "The first model reply is blocked",
    "chat.firstResponseProofPending": "Send a message to prove the path",
    "chat.firstResponseCopyProof": "Copy proof",
    "chat.firstResponseStatus": "Status",
    "chat.firstResponseModel": "Model",
    "chat.firstResponseProviderStatus": "Provider runtime",
    "chat.firstResponseProviderBlocker": "Blocker",
    "chat.firstResponseNoBlocker": "none",
    "chat.firstResponseReceipt": "Support receipt",
    "chat.firstResponseNextStep": "Next step",
    "chat.firstResponseNextUse": "Use this key in Chat, Playground, or the API",
    "chat.firstResponseNextSend":
      "Paste a WheelRouter platform key and send a prompt",
    "chat.supportEvidenceTitle": "Support evidence",
    "chat.supportEvidenceSaving": "Saving support evidence...",
    "chat.supportEvidenceSaved": "Support evidence saved",
    "chat.supportEvidenceFailed": "Support evidence was not saved",
    "chat.supportEvidenceOpenReceipt": "Receipt",
    "chat.supportEvidenceOpenExport": "Support export",
    "chat.balanceLabel": "Balance: {balance}",
    "chat.costLabel": "Est. platform charge: {cost}",
    "chat.insufficientBalance": "Insufficient balance —",
    "chat.rechargeLink": "Add credits",
    "models.eyebrow": "Model catalog",
    "models.title": "Compare models before you route traffic.",
    "models.subtitle":
      "Public catalog for supported gateway models, pricing, context windows, and fallback behavior.",
    "models.referenceCatalog": "OpenRouter reference catalog",
    "models.referenceEyebrow": "Discovery reference",
    "models.referenceTitle": "Browse the current OpenRouter model catalog.",
    "models.referenceSubtitle":
      "Discovery metadata only. A model is not routable here unless it is explicitly marked Available here.",
    "models.referenceSource": "OpenRouter source",
    "models.referenceSyncedAt": "Snapshot synced {date}",
    "models.referenceDiscoveryOnly": "Discovery only",
    "models.referenceNotRoutable": "Not routable here",
    "models.referenceAvailableHere": "Available here",
    "models.referenceShowing": "Showing {visible} of {total} reference models",
    "models.referenceSearchPlaceholder": "Search reference models...",
    "models.referenceAllOutputs": "All outputs",
    "models.referenceContext": "Context",
    "models.referenceInputPrice": "Input / 1M",
    "models.referenceOutputPrice": "Output / 1M",
    "models.referenceOfficialDetails": "Official details",
    "models.referenceApi": "Discovery API",
    "models.referenceBack": "Routable catalog",
    "authEmail.restartLogin":
      "This sign-in request has expired or was opened in another browser. Start again using a sign-in button below in this browser.",
    "authEmail.oauthDenied":
      "Sign-in was cancelled. You can choose a sign-in method below to try again.",
    "authEmail.oauthFailed":
      "We could not complete sign-in. Please try again using a sign-in button below.",
    "authEmail.expired":
      "This email link has expired. Request a new link from the sign-in or password recovery form.",
    "authEmail.invalid":
      "This email link is invalid or has already been used. Request a new link.",
    "authEmail.verified":
      "Email verification is complete. Sign in to continue.",
    "modelSelection.loading": "Loading models for your account…",
    "modelSelection.signed_out":
      "Preview models are available. Sign in to send messages and load models available to your account.",
    "modelSelection.error":
      "Unable to confirm model access. Refresh to try again.",
    "modelSelection.empty":
      "No callable text models are available to this account.",
    "modelSelection.eligible":
      "Available to your account. A successful live request has not been verified by this catalog.",
    "modelSelection.unavailable":
      "Currently not callable. Choose an available model or update your access",
    "modelSelection.refresh": "Refresh model access",
    "models.catalogView": "Model catalog view",
    "models.filters": "Model filters",
    "models.catalogViewAll": "OpenRouter public catalog",
    "models.catalogViewCallable": "Callable here ({count})",
    "models.catalogUnifiedBody":
      "{total} unique models: {available} are eligible in the current gateway catalog; the rest are public discovery metadata. Eligibility is not proof of a successful live request.",
    "models.catalogEvidenceScope":
      "Count basis: public snapshot plus current gateway-eligible catalog",
    "models.catalogEvidenceObserved": "Public catalog observed {time}",
    "models.catalogEvidenceEligible": "Eligible",
    "models.catalogEvidenceDiscovered": "Discovered only",
    "models.catalogEvidenceLiveUnknown": "Live verification unknown",
    "models.catalogEligibilityLoading":
      "Checking Workspace model eligibility...",
    "models.catalogEligibilityUnavailable":
      "Workspace eligibility is unknown. Sign in or retry the callable catalog; public rows remain discovery-only.",
    "models.catalogLoading": "Loading the unified model catalog...",
    "models.catalogLoadFailed": "The discovery catalog could not be loaded.",
    "models.catalogAvailabilityAll": "All availability",
    "models.catalogAvailabilityAvailable": "Available now",
    "models.catalogAvailabilityDiscovery": "Discovery only",
    "models.availability": "Availability",
    "models.directoryDiscover": "Discover Models",
    "models.directorySearch": "Search models...",
    "models.directoryVariants": "Model variants",
    "models.directoryPinned": "Pinned",
    "models.directoryList": "List",
    "models.directoryTable": "Table",
    "models.directoryInputs": "Input modalities",
    "models.directoryContext": "Context length",
    "models.directoryPrompt": "Prompt pricing",
    "models.directoryOutput": "Output pricing",
    "models.directoryDiscounted": "Discounted",
    "models.directorySeries": "Series",
    "models.directoryCategories": "Categories",
    "models.directoryDistillable": "Distillable",
    "models.directoryZdr": "Zero data retention",
    "models.directoryRegion": "In-region routing",
    "models.directoryAge": "Model age",
    "models.directoryDays": "Last {days} days",
    "models.directoryReset": "Reset filters",
    "models.directoryUnpublished":
      "This filter requires provider metadata that is not published in the current catalog.",
    "models.directoryEmpty": "No models match these filters.",
    "models.directoryCopy": "Copy {model} ID",
    "models.directoryCopied": "Copied",
    "models.directoryCopySuccess": "{model} ID copied",
    "models.directoryCopyFailed":
      "Could not copy {model} ID. Copy it manually from the model details.",
    "models.directoryPin": "Pin {model}",
    "models.directoryAvailability": "Model availability",
    "models.variant.all": "All variants",
    "models.variant.standard": "Standard",
    "models.variant.free": "Free",
    "models.variant.extended": "Extended",
    "models.variant.thinking": "Thinking",
    "models.variant.batch": "Batch",
    "models.catalogAuthor": "Author",
    "models.catalogAuthorAll": "All authors",
    "models.catalogSortNewest": "Newest",
    "models.catalogSortPrice": "Input price: low to high",
    "models.catalogSortContext": "Context: high to low",
    "models.search": "Search",
    "models.searchPlaceholder": "Search model, provider, family...",
    "models.searchExamples": "Example model searches",
    "models.provider": "Provider",
    "models.allProviders": "All providers",
    "models.sort": "Sort",
    "models.capability": "Capability",
    "models.outputModality": "Output modality",
    "models.inputModality": "Input modality",
    "models.modalityAll": "All",
    "models.modality.text": "Text",
    "models.modality.image": "Image",
    "models.modality.file": "File",
    "models.modality.embeddings": "Embeddings",
    "models.modality.audio": "Audio",
    "models.modality.rerank": "Rerank",
    "models.modality.speech": "Speech",
    "models.modality.transcription": "Transcription",
    "models.modality.video": "Video",
    "models.byAuthor": "by {author}",
    "models.categories": "Categories",
    "models.category.reasoning": "Reasoning",
    "models.category.coding": "Coding",
    "models.category.multimodal": "Multimodal",
    "models.category.fast": "Fast",
    "models.category.text": "Text",
    "models.supportedParams": "Supported parameters",
    "models.param.tools": "Tools",
    "models.param.structured_outputs": "Structured outputs",
    "models.param.response_format": "Response format",
    "models.param.reasoning": "Reasoning",
    "models.capability.all": "All capabilities",
    "models.capability.vision": "Vision input",
    "models.capability.streaming": "Streaming",
    "models.capability.structured": "Structured outputs",
    "models.capability.byok": "BYOK",
    "models.capability.zdr": "Zero data retention",
    "models.summaryModels": "Models",
    "models.summaryProviders": "Providers",
    "models.summaryLowestInput": "Lowest input",
    "models.summaryLargestContext": "Largest context",
    "models.filterSummary": "Showing {visible} of {total} models.",
    "models.activeFilters": "Active filters",
    "models.activeSearch": "Search: {value}",
    "models.activeProvider": "Provider: {value}",
    "models.activeCapability": "Capability: {value}",
    "models.activeSort": "Sort: {value}",
    "models.activeMaxInput": "Input <= ${value}/M",
    "models.activeMaxOutput": "Output <= ${value}/M",
    "models.activeMinContext": "Context >= {value}",
    "models.removeFilter": "Remove {filter}",
    "models.comparisonEyebrow": "Compare at a glance",
    "models.comparisonTitle": "Model comparison table",
    "models.comparisonBody":
      "Scan price, context, capability, and provider health before opening a model card.",
    "models.compareSelectionSummary":
      "{selected}/{max} selected for comparison",
    "models.compareSelected": "Compare selected",
    "models.tableSelect": "Select",
    "models.tableModel": "Model",
    "models.tableStatus": "Status",
    "models.tableAction": "Action",
    "models.quickFilters": "Quick filters",
    "models.quickBudget": "Budget",
    "models.quickLongContext": "Long context",
    "models.quickVision": "Vision",
    "models.clearFilters": "Clear filters",
    "models.noActiveFilters": "No active filters",
    "models.providerLatency": "Latency",
    "models.providerErrors": "Errors",
    "models.primaryRoute": "Primary",
    "models.fallbackRoute": "Fallback",
    "models.lowestInput": "Lowest input price",
    "models.lowestOutput": "Lowest output price",
    "models.largestContext": "Largest context",
    "models.lowestLatency": "Lowest latency",
    "models.lowestErrors": "Lowest error rate",
    "models.maxInputPrice": "Max input $/M",
    "models.maxOutputPrice": "Max output $/M",
    "models.minContext": "Min context",
    "models.input": "Input",
    "models.output": "Output",
    "models.context": "Context",
    "models.contextNotPublished": "Context not published",
    "models.modalities": "Modalities",
    "models.viewDetails": "View details",
    "models.endpointJson": "Endpoint JSON",
    "models.empty": "No models match the current filters.",
    "models.emptyEyebrow": "No exact match",
    "models.emptyTitle": "Try a broader model search.",
    "models.emptyBody":
      "No models match the current filters. Clear filters or browse providers to find an available route.",
    "models.emptyWithQuery":
      'No models match "{query}". Try a provider name, family name, or capability instead.',
    "modelDetail.notFoundEyebrow": "Model not found",
    "modelDetail.notFoundTitle": "This model is not in the gateway catalog.",
    "modelDetail.backToModels": "Back to models",
    "modelDetail.subtitle":
      "{modelId} routes to {upstreamModel} through the {provider} adapter.",
    "modelDetail.useInDashboard": "Use in Dashboard",
    "modelDetail.allModels": "All models",
    "modelDetail.inputPriceBody":
      "Per-million prompt token rate before gateway routing.",
    "modelDetail.outputPriceBody":
      "Per-million generated token rate before gateway routing.",
    "modelDetail.contextBody":
      "Maximum supported context window in the current registry.",
    "modelDetail.providerPolicy": "Data policy",
    "modelDetail.providerPolicyBody":
      "Provider-level retention and privacy policy classification.",
    "modelDetail.pricing": "Pricing",
    "modelDetail.capabilities": "Capabilities",
    "modelDetail.contextWindow": "Context window",
    "modelDetail.quantization": "Quantization",
    "modelDetail.supportedParameters": "Supported parameters",
    "modelDetail.supportedParametersBody":
      "Sampling and feature parameters this model accepts in chat and completion requests.",
    "modelDetail.supportedParametersEmpty":
      "No supported parameters are specified for this model.",
    "modelDetail.supportedParametersCount": "{count} parameters",
    "modelDetail.routing": "Routing",
    "modelDetail.endpoints": "Endpoints",
    "modelDetail.availableEndpoints": "Configured routes",
    "modelDetail.lowestInput": "Lowest input",
    "modelDetail.lowestOutput": "Lowest output",
    "modelDetail.bestLatency": "Best latency",
    "modelDetail.provider": "Provider",
    "modelDetail.route": "Route",
    "modelDetail.price": "Price",
    "modelDetail.latency": "Latency",
    "modelDetail.privacy": "Privacy",
    "modelDetail.billing": "Billing",
    "modelDetail.api": "API",
    "modelDetail.endpointJson": "Endpoint JSON",
    "modelDetail.preflightShortcuts": "API preflight",
    "modelDetail.preflightAvailable": "Available only",
    "modelDetail.preflightSharedCredits": "Shared credits",
    "modelDetail.preflightZdr": "ZDR",
    "modelDetail.preflightDataPolicy": "Configurable policy",
    "modelDetail.primaryUpstream": "Primary upstream",
    "modelDetail.fallback": "Fallback",
    "modelDetail.noneConfigured": "None configured",
    "modelDetail.aliases": "Aliases",
    "modelDetail.providerReadiness": "Provider readiness",
    "modelDetail.requestShape": "Request shape",
    "modelDetail.modelId": "Model id",
    "modelDetail.attribution": "Attribution",
    "modelDetail.credits": "Credits",
    "modelDetail.creditsBody":
      "Successful calls debit the wallet after usage is recorded.",
    "modelDetail.compatibleCall": "OpenAI-compatible call",
    "modelDetail.sdkTitle": "Use this model from your app.",
    "modelDetail.sdkCurl": "curl",
    "modelDetail.sdkPython": "Python",
    "modelDetail.sdkJavaScript": "JavaScript",
    "modelDetail.relatedModels": "Related models",
    "modelDetail.ready": "Ready",
    "modelDetail.planned": "Planned",
    "modelDetail.configuredSampleInsufficient":
      "Configured · telemetry sample insufficient",
    "modelDetail.unavailable": "Unavailable",
    "modelDetail.inputShort": "in",
    "modelDetail.outputShort": "out",
    "modelDetail.contextShort": "ctx",
    "modelDetail.uptimeShort": "uptime",
    "modelDetail.globalRegion": "global",
    "modelDetail.byokReady": "BYOK",
    "modelDetail.sharedCredentials": "shared credentials",
    "modelDetail.sharedCredits": "shared credits",
    "modelDetail.directBilling": "direct billing",
    "modelDetail.zdrReady": "ZDR",
    "modelDetail.standardRetention": "standard retention",
    "modelDetail.tryProvider": "Try this provider",
    "modelDetail.featureStreaming": "Streaming",
    "modelDetail.featureStreamingReady": "Provider supports streaming routes.",
    "modelDetail.featureStreamingPlanned":
      "Streaming certification is not enabled for this provider yet.",
    "modelDetail.featureVision": "Vision input",
    "modelDetail.featureVisionReady":
      "The model can receive image inputs through compatible adapters.",
    "modelDetail.featureVisionPlanned":
      "This model is text-only in the current registry.",
    "modelDetail.featureStructured": "Structured outputs",
    "modelDetail.featureStructuredReady":
      "Structured output routing is supported by the provider profile.",
    "modelDetail.featureStructuredPlanned":
      "Structured output compatibility tests are still planned.",
    "modelDetail.featureByok": "BYOK",
    "modelDetail.featureByokReady":
      "Bring-your-own-key routing can be enabled for this provider.",
    "modelDetail.featureByokPlanned":
      "This provider currently runs through shared gateway credentials.",
    "playground.eyebrow": "Chat playground",
    "playground.title": "Test the gateway before writing code.",
    "playground.subtitle":
      "Paste a WheelRouter key, choose a model, and send a real OpenAI-compatible chat completion through `/v1`.",
    "playground.apiKey": "API key",
    "playground.keyLoadedFromDashboard":
      "Loaded the one-time key from Dashboard. It is stored only in this browser so you can run the first request.",
    "playground.clearSavedKey": "Clear saved key",
    "playground.savedKeyCleared": "Saved Playground key cleared.",
    "playground.activityRecoveryEyebrow": "Activity recovery",
    "playground.activityRecoveryTitle": "Continue with the recorded model",
    "playground.activityRecoveryBody":
      "This model and generation ID came from your server-owned Activity detail. For privacy, the original prompt and API key were not placed in the URL; enter a fresh prompt before running.",
    "playground.activityRecoveryGeneration": "Source generation",
    "playground.activityRecoveryModel": "Recorded model",
    "playground.activityRecoveryBack": "Back to generation detail",
    "playground.dashboardFirstRunEyebrow": "Dashboard handoff",
    "playground.dashboardFirstRunTitle": "Run the first request with this key",
    "playground.dashboardFirstRunBody":
      "The Dashboard-created key is loaded. Send the same OpenAI-compatible chat request now, or copy the request body for support evidence.",
    "playground.dashboardFirstRunModel": "Model",
    "playground.dashboardFirstRunEndpoint": "Endpoint",
    "playground.dashboardFirstRunRun": "Run first request",
    "playground.dashboardFirstRunCopyRequest": "Copy request body",
    "playground.dashboardSecondModelEyebrow": "Second model handoff",
    "playground.dashboardSecondModelTitle": "Run the next model with this key",
    "playground.dashboardSecondModelBody":
      "Dashboard created a scoped key for this recommended model. Run the prepared request now, or copy it for launch evidence.",
    "playground.dashboardSecondModelModel": "Next model",
    "playground.dashboardSecondModelEndpoint": "Endpoint",
    "playground.dashboardSecondModelRun": "Run next model",
    "playground.dashboardSecondModelCopyRequest": "Copy next-model body",
    "playground.scopeRepairReturnEyebrow": "Key scope repaired",
    "playground.scopeRepairReturnTitle": "Retry the selected model",
    "playground.scopeRepairReturnBody":
      "Dashboard saved the key scope update. Run the same chat request again to confirm this key can use the model.",
    "playground.scopeRepairReturnModel": "Model",
    "playground.scopeRepairReturnEndpoint": "Endpoint",
    "playground.scopeRepairReturnRun": "Retry model request",
    "playground.scopeRepairReturnCopyRequest": "Copy retry body",
    "playground.fusionRecoveryEyebrow": "Fusion recovery",
    "playground.fusionRecoveryTitle": "Isolate this failed Fusion route",
    "playground.fusionRecoveryBody":
      "Fusion opened this Playground with the failed model and provider selected. Run one request to confirm whether the route can recover outside the multi-model fan-out.",
    "playground.fusionRecoveryModel": "Fusion model",
    "playground.fusionRecoveryProvider": "Provider",
    "playground.fusionRecoveryRun": "Run isolation request",
    "playground.fusionRecoveryCopyDebug": "Copy debug report",
    "playground.model": "Model",
    "playground.maxTokens": "Max tokens",
    "playground.reset": "Reset chat",
    "playground.resetSettings": "Reset settings",
    "playground.streaming": "Streaming output",
    "playground.temperature": "Temperature",
    "playground.emptyTitle": "Ready to test a model",
    "playground.emptyBody":
      "Create a key in Dashboard, paste it here, and run the first request without leaving the browser.",
    "playground.promptPlaceholder": "Ask a short question...",
    "playground.copyCurl": "Copy curl",
    "playground.copyPython": "Copy Python",
    "playground.copyJavaScript": "Copy JS",
    "playground.copyFetch": "Copy fetch",
    "playground.copyShareLink": "Copy share link",
    "playground.copyJson": "Copy JSON",
    "playground.copyProviderJson": "Copy provider JSON",
    "playground.copyHeaders": "Copy headers",
    "playground.copyEnv": "Copy .env",
    "playground.copySdkConfig": "Copy SDK config",
    "playground.copyUsage": "Copy usage",
    "playground.copyDebugReport": "Copy debug report",
    "playground.copyFirstSuccessEvidence": "Copy first-success evidence",
    "playground.copyFirstSuccessSupportHandoff": "Copy support handoff",
    "playground.copied": "Copied.",
    "playground.copyFailed": "Copy failed.",
    "playground.run": "Run",
    "playground.running": "Running...",
    "playground.stop": "Stop",
    "playground.stopped": "Stopped.",
    "playground.completed": "Completed.",
    "playground.usage": "Usage",
    "playground.promptTokens": "prompt",
    "playground.completionTokens": "completion",
    "playground.totalTokens": "total",
    "playground.estimatedRunCost": "est. cost",
    "playground.firstSuccessEvidenceEyebrow": "First success evidence",
    "playground.firstSuccessEvidenceTitle": "This model request is traceable",
    "playground.firstSuccessEvidenceBody":
      "Use this sanitized receipt to prove the first Playground request reached the gateway, selected a provider, and produced usage evidence.",
    "playground.firstSuccessGeneration": "Generation",
    "playground.firstSuccessProvider": "Provider",
    "playground.firstSuccessRoute": "Route",
    "playground.firstSuccessCost": "Estimated cost",
    "playground.firstSuccessSource": "Source",
    "playground.firstSuccessSourceFirstRun": "First run",
    "playground.firstSuccessSourceScopeRepair": "Scope repair retry",
    "playground.firstSuccessSupportEyebrow": "Support handoff",
    "playground.firstSuccessSupportTitle": "Ready for usage and billing review",
    "playground.firstSuccessSupportBody":
      "Copy a redacted operator packet with the request body, routing receipt, and Dashboard receipt links for support or your own launch checklist.",
    "playground.firstSuccessSupportActivity": "Open usage activity",
    "playground.firstSuccessSupportCredits": "Open credits ledger",
    "playground.firstSuccessSupportKeys": "Open API keys",
    "playground.failureRecoveryEyebrow": "Request recovery",
    "playground.failureRecoveryTitle": "Fix this Playground request",
    "playground.failureRecoveryBody":
      "The gateway returned an error. Check credits, auto top-up, budget limits, and model routing before changing the request body.",
    "playground.failureRecoveryCode": "Error code",
    "playground.failureRecoveryProviderRequestId": "Provider request ID",
    "playground.failureRecoveryGenerationId": "Generation ID",
    "playground.failureRecoveryRouteAttempts": "Route attempts",
    "playground.failureRecoveryUsageEvidence": "Open Usage evidence",
    "playground.failureRecoveryRetryAfter": "Retry after (seconds)",
    "playground.failureRecoveryRetryable": "Retryable",
    "playground.failureNextFixLabel": "Next fix",
    "playground.failureNextFix.auth":
      "Create or rotate a Dashboard API key, then replay this request.",
    "playground.failureNextFix.credits":
      "Add billing credits or enable auto top-up before retrying.",
    "playground.failureNextFix.quota":
      "Review workspace budget and key limits before changing the prompt.",
    "playground.failureNextFix.model_scope":
      "Pick an allowed catalog model or repair this key's model scope.",
    "playground.failureNextFix.unknown":
      "Keep the request body unchanged and inspect the support message first.",
    "playground.providerFailureNextFix.payment_required":
      "Add Billing credits or raise the key credit limit before retrying.",
    "playground.providerFailureNextFix.provider_quota":
      "Repair BYOK provider quota or select another healthy provider route before retrying.",
    "playground.providerFailureNextFix.rate_limit":
      "Wait {retry_after} seconds, then replay this request unchanged.",
    "playground.billingRecoveryTitle": "Credits and billing checks",
    "playground.billingRecoveryBody":
      "These links match the same first-call recovery path used by Chat and Workspaces.",
    "playground.billingRecoveryReady": "Ready",
    "playground.billingRecoveryReview": "Review",
    "playground.billingRecoveryNeedsAction": "Needs action",
    "playground.billingRecoveryUnknown": "unknown",
    "playground.billingRecoveryCreditsTitle": "Credits balance",
    "playground.billingRecoveryCreditsReady":
      "Balance {balance} is not the detected blocker for this estimated {cost} request.",
    "playground.billingRecoveryCreditsNeedsAction":
      "Balance {balance} may not cover this estimated {cost} request. Add credits before retrying.",
    "playground.billingRecoveryAutoTopUpTitle": "Auto top-up",
    "playground.billingRecoveryAutoTopUpBody":
      "Open auto top-up ops to confirm payment method, threshold, and amount if the request is blocked by low balance.",
    "playground.billingRecoveryBudgetTitle": "Budget and quota",
    "playground.billingRecoveryBudgetReady":
      "No quota-style failure was detected, but keep workspace and key limits in the checklist.",
    "playground.billingRecoveryBudgetNeedsAction":
      "This looks like a quota, budget, or rate-limit block. Review workspace and key limits.",
    "playground.billingRecoveryByokTitle": "BYOK provider quota",
    "playground.billingRecoveryByokReady":
      "No provider quota blocker was detected. Keep BYOK as the provider-account fallback route.",
    "playground.billingRecoveryByokNeedsAction":
      "The provider returned a quota-style blocker. Check BYOK credentials or upstream provider quota before retrying.",
    "playground.billingRecoveryModelTitle": "Model route",
    "playground.billingRecoveryModelReady":
      "The error does not look model-scope related. Keep this model unless retry evidence changes.",
    "playground.billingRecoveryModelNeedsAction":
      "This key may not be allowed to call the selected model. Pick a catalog model or repair key scope.",
    "playground.billingRecoveryUsageTitle": "Usage evidence",
    "playground.billingRecoveryUsageReady":
      "Usage is a secondary check when provider execution succeeds.",
    "playground.billingRecoveryUsageNeedsAction":
      "Open Usage to compare this failed attempt with the latest successful generation evidence.",
    "playground.modelScopeFailureEyebrow": "Key scope recovery",
    "playground.modelScopeFailureTitle":
      "This key cannot run the selected model",
    "playground.modelScopeFailureBody":
      "The request reached the gateway, but the API key appears to be limited to a different model set. Select a model allowed by this key, or edit the key scope in Dashboard.",
    "playground.modelScopeFailureModel": "Requested model",
    "playground.modelScopeFailureStatus": "HTTP status",
    "playground.modelScopeFailureEndpoint": "Endpoint",
    "playground.modelScopeFailureActionSelect":
      "Select the same model that was shown in the key creation receipt.",
    "playground.modelScopeFailureActionEdit":
      "Open API Keys and add this model to the key allowlist.",
    "playground.modelScopeFailureActionCreate":
      "Create a new scoped key for this model if you want a clean first test.",
    "playground.modelScopeFailureOpenKeys": "Open API Keys",
    "playground.modelScopeFailureRepairKey": "Add model to key",
    "playground.modelScopeFailureCreateKey": "Create scoped key",
    "playground.modelScopeFailureCopy": "Copy recovery packet",
    "playground.waitingForStream": "Waiting for streamed tokens...",
    "playground.keyRequired": "Paste a WheelRouter API key first.",
    "playground.promptRequired": "Write a prompt first.",
    "playground.requestFailed": "Gateway request failed.",
    "playground.emptyResponse": "The provider returned an empty response.",
    "playground.requestSummary": "Request summary",
    "playground.requestPreview": "Request preview",
    "playground.headersPreview": "Headers",
    "playground.bodyPreview": "Body",
    "playground.baseUrl": "Base URL",
    "playground.chatEndpoint": "Chat endpoint",
    "playground.copyBaseUrl": "Copy base URL",
    "playground.copyChatEndpoint": "Copy chat endpoint",
    "playground.copyModelId": "Copy model ID",
    "playground.estimatedMaxCost": "Estimated max cost",
    "playground.providerSort": "Provider sort",
    "playground.providerOnly": "Provider only",
    "playground.providerAny": "Any provider",
    "playground.routingPreset": "Routing preset",
    "playground.routingPresetCustom": "Custom routing",
    "playground.fallbacks": "Allow fallbacks",
    "playground.fallbacksOn": "Enabled",
    "playground.fallbacksOff": "Disabled",
    "playground.dataPolicy": "Data policy",
    "playground.dataAllow": "Allow provider data policy",
    "playground.dataDeny": "Deny provider data collection",
    "playground.zdr": "Require ZDR",
    "playground.zdrOn": "Required",
    "playground.zdrOff": "Not required",
    "playground.sortPrice": "Lowest price",
    "playground.sortLatency": "Lowest latency",
    "playground.sortThroughput": "Highest throughput",
    "playground.maxInputPrice": "Max input $/M",
    "playground.maxOutputPrice": "Max output $/M",
    "playground.appUrl": "HTTP-Referer",
    "playground.appTitle": "X-OpenRouter-Title",
    "routingPreset.balanced": "Balanced",
    "routingPreset.balancedBody":
      "Use fallbacks and price-aware routing for a safe default path.",
    "routingPreset.cheapest": "Cheapest",
    "routingPreset.cheapestBody":
      "Prefer lower-cost providers and cap starter token prices.",
    "routingPreset.fastest": "Fastest",
    "routingPreset.fastestBody":
      "Prefer the lowest-latency provider while keeping fallback enabled.",
    "routingPreset.privacy": "Privacy",
    "routingPreset.privacyBody":
      "Disable fallback and require data-collection denial plus ZDR.",
    "compare.eyebrow": "Model comparison",
    "compare.title": "Choose the right model before you ship.",
    "compare.subtitle":
      "Compare price, context, provider, fallback, and compatibility across gateway models.",
    "compare.selectModels": "Select models",
    "compare.selectHint": "Choose up to four models for a side-by-side view.",
    "compare.pickerResultCount": "Showing {visible} of {total} models",
    "compare.selectionSummary": "Comparing {selected} of {max} models.",
    "compare.resetSelection": "Reset selection",
    "compare.defaultSelection": "Default comparison set",
    "compare.provider": "Provider",
    "compare.inputPrice": "Input price",
    "compare.outputPrice": "Output price",
    "compare.context": "Context",
    "compare.modalities": "Modalities",
    "compare.streaming": "Streaming",
    "compare.structured": "Structured outputs",
    "compare.byok": "BYOK",
    "compare.dataPolicy": "Data policy",
    "compare.fallback": "Fallback",
    "compare.upstream": "Upstream model",
    "compare.details": "Model details",
    "compare.endpointJson": "Endpoint JSON",
    "compare.yes": "Yes",
    "compare.no": "No",
    "compare.planned": "Planned",
    "compare.selected": "Selected",
    "compare.selectedBody":
      "Choose a focused set before comparing production tradeoffs.",
    "compare.cheapestInput": "Cheapest input",
    "compare.largestContext": "Largest context",
    "compare.bestFallback": "Best fallback",
    "compare.bestFallbackBody":
      "Most configured fallback routes among selected models.",
    "compare.fastestProvider": "Fastest provider",
    "compare.latency": "Latency",
    "compare.errorRate": "Error rate",
    "compare.tagVision": "Vision",
    "compare.tagStreaming": "Streaming",
    "compare.tagStructured": "Structured",
    "compare.tagByok": "BYOK",
    "compare.tagZdr": "ZDR",
    "rankings.eyebrow": "Model rankings",
    "rankings.title": "See what is getting real traffic.",
    "rankings.subtitle":
      "Public 30 day aggregate across gateway usage. No user, API key, or prompt data is exposed.",
    "rankings.emptyEyebrow": "No ranking data",
    "rankings.emptyTitle": "No public usage yet",
    "rankings.emptyBody":
      "Rankings will populate after successful gateway requests. Clear filters or try a model in Playground to generate traffic.",
    "rankings.requests": "Requests",
    "rankings.tokens": "Tokens",
    "rankings.cost": "Cost",
    "rankings.errorRate": "Error rate",
    "rankings.avgLatency": "Avg latency",
    "rankings.lastUsed": "Last used",
    "rankings.facet": "Ranking",
    "rankings.facet.top": "Top Models",
    "rankings.facet.market": "Market Share",
    "rankings.facet.tools": "Tool Calls",
    "rankings.facet.images": "Images",
    "rankings.facet.audio": "Audio Input",
    "rankings.facet.imageOutput": "Image Output",
    "rankings.imageOutputEyebrow": "Image generation",
    "rankings.imageOutputComingSoon": "Image output models are coming soon",
    "rankings.imageOutputComingSoonBody":
      "No catalog model currently advertises image-output capability — this ranking will populate as image-generation models are added.",
    "rankings.marketShare": "Market share",
    "rankings.filterProvider": "Provider",
    "rankings.allProviders": "All providers",
    "rankings.sortRequests": "Most requests",
    "rankings.sortTokens": "Most tokens",
    "rankings.sortCost": "Highest cost",
    "rankings.sortLatency": "Lowest latency",
    "rankings.sortErrors": "Lowest error rate",
    "rankings.filterSummary": "Showing {visible} of {total} ranked models.",
    "rankings.clearFilters": "Clear filters",
    "rankings.endpointJson": "Endpoint JSON",
    "rankings.summaryWindow": "Window",
    "rankings.summaryWindowValue": "30 days",
    "rankings.summaryWindowBody":
      "Rankings are derived from successful gateway traffic in the rolling window.",
    "rankings.summaryModels": "Ranked models",
    "rankings.summaryModelsBody":
      "Distinct model and provider pairs with public usage.",
    "rankings.summaryRequests": "Requests",
    "rankings.summaryRequestsBody":
      "Total requests represented by the current public ranking dataset.",
    "rankings.summaryLeader": "Leading provider",
    "rankings.summaryLeaderBody":
      "Provider with the largest request share in this window.",
    "rankings.methodology": "Methodology",
    "rankings.methodologyTitle": "Rankings come from gateway usage.",
    "rankings.topModelsTitle": "Top models",
    "rankings.leaderboardTitle": "LLM Leaderboard",
    "rankings.leaderboardBody": "Most popular models on the gateway, by usage.",
    "rankings.by": "by",
    "rankings.showMore": "Show more",
    "rankings.showLess": "Show less",
    "rankings.byCategory": "Top by category",
    "rankings.marketShareTitle": "Provider market share",
    "rankings.usageOverTime": "Usage over time",
    "rankings.scale": "Scale",
    "rankings.scaleLinear": "Linear",
    "rankings.scaleLog": "Log",
    "rankings.range": "Time range",
    "rankings.range.today": "Today",
    "rankings.range.week": "This Week",
    "rankings.range.month": "This Month",
    "rankings.range.year": "This Year",
    "rankings.methodologyBody":
      "The page uses aggregated WheelRouter usage events from the latest completed UTC-day window, matching the public datasets rather than partial same-day traffic. Market share is request share by provider; image rankings filter models with image input; tool and audio rankings stay empty until the gateway records those modalities separately.",
    "docs.eyebrow": "Developer docs",
    "docs.title": "OpenAI-compatible gateway quickstart",
    "docs.subtitle":
      "Create an API key in Dashboard, set your SDK base URL to this gateway, and call any supported model through `/v1`.",
    "docs.python": "Python SDK",
    "docs.javascript": "JavaScript SDK",
    "docs.streaming": "Streaming",
    "docs.chat": "Chat Completions",
    "docs.headers": "Response Headers",
    "docs.errors": "Error Codes",
    "docs.publicDatasets": "Public datasets",
    "docs.publicDatasetsBody":
      "Export OpenRouter-style model, provider, and public app datasets. Daily exports support UTC windows up to 30 days; `/datasets/app-rankings` is a filterable ranking endpoint that includes token-weighted `top_model`/`top_provider` attribution plus token evidence. Dataset calls require a bearer key, support json/csv/jsonl formats, return OpenAI-compatible parameter errors for invalid `format`, `limit`, `start_date`, or `end_date`, and return `dataset_rate_limit_exceeded` or `dataset_daily_quota_exceeded` when the 30 requests/minute per-key or 500 requests/day per-account quota is exhausted.",
    "docs.incidentOps": "Incident operations",
    "docs.incidentOpsBody":
      "Management keys can create, update, delete, resolve, filter, and page through provider incidents shown on the public Status page. Provider must be `gateway` or a configured provider id, and resolved time cannot be earlier than start time. This is a gateway operations API, separate from the OpenRouter-compatible model/runtime surface.",
    "docs.statusJson": "Status JSON",
    "docs.statusJsonBody":
      "Public machine-readable status summary for monitors, external dashboards, and uptime widgets.",
    "docs.usageExport": "Usage Export",
    "docs.stripeWebhook": "Stripe Webhook Test",
    "docs.stepKey": "Create a gateway key",
    "docs.stepKeyBody":
      "Use Dashboard to create an `sk-agw_...` key with model and spend limits.",
    "docs.stepBaseUrl": "Point your SDK at `/v1`",
    "docs.stepBaseUrlBody":
      "Set the OpenAI SDK base URL to this gateway and keep the same chat completions shape.",
    "docs.stepHeaders": "Send app attribution",
    "docs.stepHeadersBody":
      "Add `HTTP-Referer` and `X-OpenRouter-Title` so app rankings and exports group traffic correctly.",
    "docs.firstSuccessSignup": "Sign up or sign in",
    "docs.firstSuccessSignupBody":
      "Use email/password auth, then land in Dashboard/Workspaces as the signed-in home.",
    "docs.firstSuccessSignupAction": "Open sign in",
    "docs.firstSuccessWorkspace": "Choose a workspace",
    "docs.firstSuccessWorkspaceBody":
      "Use Dashboard/Workspaces to keep keys, billing credits, privacy, preferences, and settings in one place.",
    "docs.firstSuccessWorkspaceAction": "Open Workspaces",
    "docs.firstSuccessApiKey": "Create an API key",
    "docs.firstSuccessApiKeyBody":
      "Create an `sk-agw_...` platform key from Dashboard API Keys, then use its one-time secret in Chat, Playground, or the API.",
    "docs.firstSuccessApiKeyAction": "Open API Keys",
    "docs.firstSuccessCredits": "Confirm billing credits",
    "docs.firstSuccessCreditsBody":
      "Check wallet balance, spend limits, and workspace budget coverage before sending the first paid request.",
    "docs.firstSuccessCreditsAction": "Open Billing credits",
    "docs.firstSuccessModels": "Pick a model",
    "docs.firstSuccessModelsBody":
      "Compare catalog models, provider health, context, and price before locking the first request route.",
    "docs.firstSuccessModelsAction": "Browse Models",
    "docs.firstSuccessVerify": "Send the first request",
    "docs.firstSuccessVerifyBody":
      "Run the key in Chat or Playground, then inspect activity, credits, and generation evidence from Dashboard.",
    "docs.firstSuccessVerifyAction": "Open Playground",
    "docs.firstSuccessRecovery": "Prepare recovery handoff",
    "docs.firstSuccessRecoveryBody":
      "If setup stalls, use Chat, Playground, or Fusion failure recovery to copy a focused, secret-free support packet.",
    "docs.firstSuccessRecoveryAction": "Open recovery sources",
    "docs.firstSuccessRecoveryChat": "Chat next fix",
    "docs.firstSuccessRecoveryChatBody":
      "Chat failures copy `chat_failure_recovery` with a `next_fix` support instruction.",
    "docs.firstSuccessRecoveryPlayground": "Playground next fix",
    "docs.firstSuccessRecoveryPlaygroundBody":
      "Playground failures copy `playground_failure_recovery` with auth, credits, quota, and model-scope repair guidance.",
    "docs.firstSuccessRecoveryFusion": "Fusion next fix",
    "docs.firstSuccessRecoveryFusionBody":
      "Fusion failures copy route-level handoffs for failed candidate routes.",
    "docs.keyLimitRecovery": "API key limits and recovery",
    "docs.keyLimitRecoveryBody":
      "Mirror OpenRouter limit debugging without inventing provider capacity: inspect the authenticated key, preserve per-key usage fields, and hand users back to Dashboard billing or API key controls.",
    "docs.journeyLabel": "Developer journey",
    "docs.journeyModels": "Pick a model",
    "docs.journeyModelsBody":
      "Compare prices, context windows, modalities, and provider health before choosing a route.",
    "docs.journeyPlayground": "Test the request",
    "docs.journeyPlaygroundBody":
      "Open the Playground with safe shareable settings, then copy curl, Python, or JavaScript.",
    "docs.journeyApi": "Wire the API",
    "docs.journeyApiBody":
      "Use the reference for OpenAI-compatible paths, headers, errors, and routing controls.",
    "docs.journeyOps": "Monitor production",
    "docs.journeyOpsBody":
      "Watch status, incidents, datasets, and quota headers before sending real traffic.",
    "docs.dashboardHandoffMapEyebrow": "Dashboard handoffs",
    "docs.dashboardHandoffMapTitle":
      "Open the real control surface from each guide.",
    "docs.dashboardHandoffMapBody":
      "OpenRouter-style docs should not strand users in prose. These links send each supported or planned guide to the current Dashboard, Chat, Playground, or model catalog surface that exists today.",
    "docs.dashboardHandoffChatBody":
      "Use Chat for the first conversational smoke test after a Dashboard API key is created, then return to Dashboard usage and billing evidence.",
    "docs.productionChecklist": "Production checklist",
    "docs.productionChecklistTitle": "Before sending real traffic.",
    "docs.productionChecklistBody":
      "Verify model ids, routing behavior, health feeds, and billing controls before an app depends on the gateway.",
    "docs.productionModel": "Lock model ids",
    "docs.productionModelBody":
      "Confirm pricing, context window, modalities, provider coverage, and endpoint JSON before hard-coding ids.",
    "docs.productionPlayground": "Replay the request",
    "docs.productionPlaygroundBody":
      "Run the exact model and routing policy in Playground, then copy SDK snippets from the verified request.",
    "docs.productionStatus": "Wire health checks",
    "docs.productionStatusBody":
      "Subscribe to status JSON/RSS and incident APIs before routing customer traffic.",
    "docs.productionBilling": "Set spend controls",
    "docs.productionBillingBody":
      "Top up credits, review BYOK policy, and configure per-key budgets before production calls.",
    "docs.requestBuilder": "Request Builder",
    "docs.requestBuilderBody":
      "OpenRouter-compatible request controls supported by this gateway today.",
    "docs.messageTransforms": "Message transforms",
    "docs.messageTransformsBody":
      "Messages, Responses, and OpenAI-compatible chat requests are normalized into the shared chat runtime so auth, BYOK, provider routing, billing, usage evidence, and support diagnostics stay consistent.",
    "docs.workspaces": "Workspaces",
    "docs.workspacesBody":
      "Dashboard/Workspaces is the signed-in home for teams, scoped API keys, billing credits, budgets, privacy, preferences, and settings. Use this guide to hand users to the real panels without treating the legacy /workbench redirect as canonical.",
    "docs.mcp": "MCP",
    "docs.mcpBody":
      "Use Workspaces as the current MCP handoff point: create a scoped API key, configure an OpenAI-compatible /v1 base URL in the local tool, and use model discovery for available gateway models. Packaged MCP connector/server distribution is still planned separately.",
    "docs.byok": "Bring your own key",
    "docs.byokBody":
      "BYOK lets workspaces route through encrypted provider credentials while keeping provider filters, usage split, shared-credit fallback, key limits, and platform-fee policy visible in one place.",
    "docs.plugins": "Plugins",
    "docs.pluginsBody":
      "Use OpenRouter-compatible plugin schema in requests for web search, web fetch, file parsing, response healing, context compression, routing, and Fusion. This documents the request/control-plane contract available today; packaged third-party connector distribution remains a follow-up.",
    "docs.routingPresets": "Routing presets",
    "docs.routingPresetsBody":
      "Reusable routing policies that map product intent to provider controls without exposing prompts or API keys.",
    "docs.presetManagement": "Preset management",
    "docs.presetManagementBody":
      "Management keys can create reusable presets from OpenRouter-compatible chat, Messages, or Responses request bodies. The gateway stores reusable system/instruction text and safe request settings, not user messages or one-off inputs. Presets use active, disabled, and archived lifecycle states, keep append-only versions for rollback, and write dashboard-visible audit events for management-key and session changes.",
    "docs.routerMetadata": "Router metadata",
    "docs.routerMetadataBody":
      "Opt into experimental metadata to explain selected providers, fallback attempts, endpoint telemetry, and the safe routing_policy snapshot used for the request.",
    "docs.zdr": "Zero data retention",
    "docs.zdrBody":
      "Use provider metadata and request-level routing policy to restrict private traffic to endpoints that advertise zero-data-retention support. This is an endpoint filter and routing contract; enterprise retention windows and export/delete controls are tracked separately.",
    "docs.serviceTiers": "Service tiers",
    "docs.serviceTiersBody":
      "OpenRouter/OpenAI-compatible service_tier values are accepted as request schema and preserved as routing intent. They are useful for policy, analytics, and future provider selection, but they do not promise an upstream dedicated SLA unless the selected provider explicitly supports one.",
    "docs.loggingBroadcast": "Logging and broadcast",
    "docs.loggingBroadcastBody":
      "Metadata-only webhook delivery is available as a best-effort, fail-open path. Workspace observability settings enforce the I/O logging toggle, deterministic sampling, and API-key scope for globally enabled content retention. Managed key responses expose the Gateway io_logging_id extension used by the official integer scope field. Successful non-streaming Chat and Chat-backed Messages are covered today. Other destination adapters remain planned.",
    "docs.guardrails": "Guardrails",
    "docs.guardrailsBody":
      "Use the local guardrail APIs and Dashboard/Workspaces billing panels to inspect spend limits, key risk, workspace budget coverage, and support handoff evidence. These controls protect money and routing policy today; they do not claim a full external content moderation firewall.",
    "docs.routingSimulation": "Routing simulation",
    "docs.routingSimulationBody":
      "Use the session-protected Dashboard simulation endpoint before production traffic to preview the same safe routing_policy, strategy, summary, and candidate route shape returned by experimental metadata.",
    "docs.appAttribution": "App Attribution",
    "docs.appAttributionBody":
      "Send gateway attribution headers so Activity, exports, and public app rankings can group traffic by client application. Register owned apps in `/dashboard#apps`, explicitly opt into public discovery, then verify ownership with DNS TXT or a well-known token file.",
    "docs.appAttributionRegister": "Register app",
    "docs.appAttributionApps": "Open Apps",
    "docs.appAttributionDataset": "Export app rankings",
    "datasets.eyebrow": "Public datasets",
    "datasets.title": "Daily ecosystem datasets.",
    "datasets.subtitle":
      "Export OpenRouter-style daily model and app ranking aggregates for dashboards, research, and ecosystem monitoring.",
    "datasets.authTitle": "Bearer key required",
    "datasets.authBody":
      "Datasets use the same API keys as the gateway so quota and audit boundaries stay consistent.",
    "datasets.windowTitle": "UTC date windows",
    "datasets.windowBody":
      "`start_date` and `end_date` use YYYY-MM-DD, default to the latest completed UTC day window, and may span at most 30 days. Add `format=csv` or `format=jsonl` for file-friendly exports, and `limit` to cap rows per day.",
    "datasets.quotaTitle": "Dataset quotas",
    "datasets.quotaBody":
      "Exports are limited to 30 requests/minute per key and 500 requests/day per account.",
    "datasets.rankingsTitle": "Model rankings daily",
    "datasets.rankingsBody":
      "Daily model token totals with a stable v1 response shape, string counters for large aggregates, and an always-present `other` remainder row.",
    "datasets.providersTitle": "Providers daily",
    "datasets.providersBody":
      "Daily provider request, error, token, and latency aggregates for market-share and health dashboards.",
    "datasets.appRankingsTitle": "App rankings",
    "datasets.appRankingsBody":
      "Filterable public app rankings with token-weighted top model and provider attribution for marketplace analysis.",
    "datasets.appsTitle": "Apps daily",
    "datasets.appsBody":
      "Daily public app and agent request totals, preserving the public Apps directory privacy boundary.",
    "datasets.formats": "Dataset export formats",
    "datasets.headersTitle": "Quota headers",
    "datasets.errorsTitle": "Error responses",
    "datasets.errorsBody":
      "Invalid dataset inputs use the OpenAI-compatible error envelope so export forms and automation can highlight the exact parameter that failed validation.",
    "docs.fallbackRouting": "Fallback Routing",
    "docs.providerSelection": "Provider selection",
    "docs.providerSelectionBody":
      '`require_parameters` makes routing strict for request parameters such as JSON mode and tool calls. `data_collection: "deny"` and `zdr: true` require a zero-data-retention provider.',
    "docs.providerKeys": "v0.6 provider keys",
    "docs.builderModel":
      "Primary model or alias such as `auto` or `openai/latest`.",
    "docs.builderModels":
      "Ordered multi-model fallback list; model is tried first, then models[] before provider fallback is surfaced.",
    "docs.builderProviderOrder":
      "Preferred provider order for the selected model route.",
    "docs.builderProviderFilters": "Provider allowlist and denylist controls.",
    "docs.builderProviderSort":
      "Sort eligible providers by price, latency, or throughput.",
    "docs.builderMaxPrice":
      "Reject routes above input or output price ceilings.",
    "docs.builderRequireParameters":
      "Require providers to support requested tools, JSON mode, or stream behavior.",
    "docs.builderDataPolicy":
      "Data retention and training-policy controls for privacy-sensitive requests.",
    "docs.builderProviderHealth":
      "Operational routing hints for minimum throughput and maximum latency.",
    "docs.builderDistillableText":
      "Restrict routing to providers marked as compatible with distillable text workflows.",
    "docs.builderReferer":
      "Client app URL used for attribution and public app pages.",
    "docs.builderTitle":
      "Human-readable client app name used in activity and rankings.",
    "apiReference.eyebrow": "API Reference",
    "apiReference.title": "OpenAI-compatible API surface.",
    "apiReference.subtitle":
      "Reference for authentication, model discovery, chat completions, response headers, and gateway errors.",
    "apiReference.auth": "Authentication",
    "apiReference.authBody":
      "Pass a WheelRouter API key in the standard bearer token header.",
    "apiReference.baseUrl": "Base URL",
    "apiReference.baseUrlBody":
      "Use `/v1` as the SDK base URL for OpenAI-compatible clients.",
    "apiReference.integrationLabel": "API integration path",
    "apiReference.integrationModels": "Confirm model ids",
    "apiReference.integrationModelsBody":
      "Use the model catalog before hard-coding ids, aliases, pricing, or context windows.",
    "apiReference.integrationPlayground": "Replay the request",
    "apiReference.integrationPlaygroundBody":
      "Move endpoint parameters into Playground and copy a safe curl, Python, or JavaScript request.",
    "apiReference.integrationSdk": "Pick SDK helpers",
    "apiReference.integrationSdkBody":
      "Use SDK snippets for OpenAI, Vercel AI SDK, streaming, routing, and attribution headers.",
    "apiReference.integrationStatus": "Wire health checks",
    "apiReference.integrationStatusBody":
      "Connect public status JSON, RSS, and incident APIs before production launch.",
    "apiReference.productionChecklistEyebrow": "Production readiness",
    "apiReference.productionChecklistTitle":
      "Verify the API contract before launch.",
    "apiReference.productionChecklistBody":
      "Use these checks when moving from a local proof to production traffic so model selection, request shape, status monitoring, and generated clients stay aligned.",
    "apiReference.productionChecklistModels": "Lock supported models",
    "apiReference.productionChecklistModelsBody":
      "Confirm model ids, aliases, supported parameters, pricing, context windows, and provider availability before shipping defaults.",
    "apiReference.productionChecklistPlayground": "Replay production traffic",
    "apiReference.productionChecklistPlaygroundBody":
      "Run the exact request shape in Playground first, including routing policy, attribution headers, streaming, tools, and fallback behavior.",
    "apiReference.productionChecklistStatus": "Subscribe monitors",
    "apiReference.productionChecklistStatusBody":
      "Connect `/api/status`, RSS, and incident endpoints to your monitors so provider outages are visible before customers report them.",
    "apiReference.productionChecklistContract": "Generate against OpenAPI",
    "apiReference.productionChecklistContractBody":
      "Use the machine-readable contract for SDK generation, contract tests, and CI drift checks instead of hand-copying endpoint shapes.",
    "apiReference.openapi": "OpenAPI contract",
    "apiReference.openapiBody":
      "Machine-readable JSON/YAML contracts for SDK generation and integration checks. Agent-readable `/llms.txt` and `/llms-full.txt` indexes are also available.",
    "apiReference.request": "Request",
    "apiReference.response": "Response",
    "apiReference.headers": "Response headers",
    "apiReference.errors": "Error codes",
    "apiReference.errorType": "Error type",
    "apiReference.errorTypesBody":
      "Every error response follows the OpenAI-compatible `{ error: { message, type, param, code } }` envelope. `type` is stable for client control flow; `code` gives the gateway-specific reason.",
    "apiReference.errorType.api_error": "Gateway or upstream provider failure.",
    "apiReference.errorType.authentication_error":
      "Missing, invalid, disabled, or expired credentials.",
    "apiReference.errorType.billing_error":
      "Credits, wallet, or payment-state issue.",
    "apiReference.errorType.invalid_request_error":
      "Malformed request body, unsupported parameter, or invalid route input.",
    "apiReference.errorType.permission_error":
      "Authenticated caller lacks permission for the requested resource or action.",
    "apiReference.errorType.rate_limit_error":
      "Rate, quota, or budget limit exceeded.",
    "apiReference.endpointMap": "Endpoint map",
    "apiReference.endpointMapBody":
      "Public compatibility endpoints stay under `/v1`; account and app management stay under `/api`.",
    "apiReference.groupCompat": "OpenAI-compatible API",
    "apiReference.groupCompatBody":
      "Drop-in endpoints for SDK clients, model discovery, routing, credits, and usage metering.",
    "apiReference.groupManagement": "Key management API",
    "apiReference.groupManagementBody":
      "Server-side endpoints for provisioning child keys, reading limits, and exporting audit history.",
    "apiReference.groupPresets": "Preset management API",
    "apiReference.groupPresetsBody":
      "Management-key endpoints that turn OpenRouter chat, messages, or responses request bodies into reusable presets without storing one-off prompt content. Created presets have append-only versions, active/disabled/archived lifecycle states, and dashboard audit events.",
    "apiReference.presetLifecycle": "Preset lifecycle",
    "apiReference.presetLifecycleBody":
      "Preset creation appends immutable versions. Dashboard controls can enable, disable, archive, or roll back the designated version, and each change is recorded in the preset audit trail.",
    "apiReference.endpointPresetControlPlane":
      "Gateway extension for management keys to list presets or fetch preset audit events for automation and back-office tools.",
    "apiReference.endpointPresetControlPlaneDetail":
      "Gateway extension for management keys or Dashboard sessions to fetch one preset with versions, reusable config, and recent audit events.",
    "apiReference.endpointPresetControlPlanePathUpdate":
      "Resource-style preset mutation endpoint for updating one preset by id. Set exactly one of status or designatedVersionId; missing resources return preset_not_found, and missing rollback versions return preset_version_not_found.",
    "apiReference.endpointPresetControlPlaneUpdate":
      "Gateway extension for management keys or Dashboard sessions to update preset lifecycle state or roll back the designated version. Set exactly one of status or designatedVersionId after id.",
    "apiReference.endpointPresetControlPlanePathArchive":
      "Resource-style archive endpoint for retiring one preset by id while preserving versions and audit history. Unlike bulk archive, a missing resource returns preset_not_found.",
    "apiReference.endpointPresetControlPlaneArchive":
      "Management-key or Dashboard session archive endpoint for bulk retiring presets while preserving versions and audit history. The response includes archived_ids and not_found_ids so batch automation can reconcile partial matches.",
    "apiReference.groupApps": "App attribution API",
    "apiReference.groupAppsBody":
      "Same-origin session endpoints for registering private-by-default apps, explicitly opting into public discovery, and verifying ownership.",
    "apiReference.groupOperations": "Operations API",
    "apiReference.groupOperationsBody":
      "Management-key endpoints for status incident lifecycle, separate from the OpenAI-compatible runtime surface.",
    "apiReference.groupDatasets": "Public datasets",
    "apiReference.groupDatasetsBody":
      "Authenticated OpenRouter-style daily datasets for model rankings and public app discovery. Dataset exports support json/csv/jsonl, windows up to 30 days, optional per-day `limit`, and are limited to 30 requests/minute per key and 500 requests/day per account.",
    "apiReference.chatParameters": "Chat completion parameters",
    "apiReference.chatParametersBody":
      "The high-signal compatibility matrix for request fields developers expect from OpenRouter-style gateways.",
    "apiReference.routingPresets": "Routing presets",
    "apiReference.routingPresetsBody":
      "Shared preset definitions used by Docs, Examples, and Playground so routing policy stays consistent.",
    "apiReference.routingSimulation": "Routing simulation",
    "apiReference.routingSimulationBody":
      "Session-protected debug endpoint for explaining provider selection before a request is sent to an upstream model.",
    "apiReference.routingSimulationAuth":
      "Authenticated with the Better Auth browser session cookie, not an API key, so it belongs to Dashboard and internal tooling.",
    "apiReference.routingSimulationResponse":
      "The response mirrors the safe route-explainability fields from experimental openrouter_metadata.",
    "apiReference.preset": "Preset",
    "apiReference.policy": "Policy",
    "apiReference.field": "Field",
    "apiReference.parameter": "Parameter",
    "apiReference.support": "Support",
    "apiReference.description": "Description",
    "apiReference.paramModel":
      "Primary model id or alias, including `auto` and provider-specific latest aliases.",
    "apiReference.paramModels":
      "Ordered model fallback chain. If model is supplied, it is tried before models[].",
    "apiReference.paramMessages": "OpenAI-compatible chat messages array.",
    "apiReference.paramStream":
      "Streaming response flag. The gateway keeps the OpenAI SDK request shape.",
    "apiReference.paramTools":
      "Tool calling contract is tracked for compatibility tests before production enablement.",
    "apiReference.paramGenerationControls":
      "Certified generation controls are advertised per model and enforced by require_parameters.",
    "apiReference.paramAdvancedControls":
      "Advanced OpenAI-compatible controls are exposed only on models that are certified to pass them through.",
    "apiReference.paramResponseFormat":
      "Structured output contract is planned with provider certification coverage.",
    "apiReference.paramProviderLists":
      "Provider allowlist, denylist, and preferred order controls. Slugs and common display names such as OpenAI, Google, Groq, and Together AI are normalized.",
    "apiReference.paramProviderSort":
      "Sort eligible providers by price, latency, or throughput policy.",
    "apiReference.paramProviderMaxPrice":
      "Reject routes above request-level input or output price ceilings.",
    "apiReference.paramProviderPrivacy":
      "Data collection and zero-data-retention routing policy controls.",
    "apiReference.paramUser":
      "End-user attribution is planned for abuse controls and tenant analytics.",
    "apiReference.sdkExamples": "SDK examples",
    "apiReference.sdkExamplesBody":
      "OpenAI SDK users should only need to change the base URL, API key, and optional attribution headers.",
    "apiReference.sdkOpenAi": "JavaScript OpenAI SDK",
    "apiReference.sdkCurl": "curl",
    "apiReference.usageDetails": "Usage and cache detail fields",
    "apiReference.usageDetailsBody":
      "Successful responses include conservative cache and reasoning placeholders today, and can preserve provider-supplied cache values as certified routes start reporting them.",
    "apiReference.usageCachedTokens":
      "Prompt tokens read from a provider-side cache when the upstream reports a hit.",
    "apiReference.usageCacheWriteTokens":
      "Prompt tokens written into a provider-side cache for later reuse.",
    "apiReference.usageCacheDiscount":
      "Estimated cache discount in micro-USD when a certified provider reports cache savings.",
    "apiReference.usageReasoningTokens":
      "Completion tokens spent on reasoning when a provider exposes reasoning accounting.",
    "apiReference.endpointKey":
      "Inspect the current key, wallet balance, rate limits, budget, and usage summary.",
    "apiReference.endpointKeysCreate":
      "Provision a managed child key with OpenRouter-style label, hash, usage, limit, and expires_at fields plus a one-time plaintext key.",
    "apiReference.endpointKeysList":
      "List managed API keys with lifecycle filters and limit/offset pagination for operations and support tooling.",
    "apiReference.endpointKeysGet":
      "Read one managed API key by internal id or OpenRouter-style key hash without exposing plaintext secret material.",
    "apiReference.endpointKeysUpdate":
      "Partially update one managed API key by id. OpenRouter-style name, limit, limit_reset, expires_at, and include_byok_in_limit fields are accepted.",
    "apiReference.endpointKeysDelete":
      "Revoke one managed API key by id and write an audit event.",
    "apiReference.endpointAuthKeyCode":
      "Create a short-lived authorization code that a connected app can exchange for a constrained API key.",
    "apiReference.endpointAuthKeyExchange":
      "Exchange a one-time authorization code for a plaintext API key response.",
    "apiReference.endpointKeyAudit":
      "Read paginated key-management audit events for enterprise and reseller workflows. Supports action, target_api_key_id, limit, and offset filters.",
    "apiReference.endpointActivity":
      "Summarize recent API-key activity by endpoint, requests, errors, tokens, cost, and latency.",
    "apiReference.endpointCacheAnalytics":
      "Inspect response-cache hits, hit rate, cached tokens, active entries, and estimated savings for the current bearer key.",
    "apiReference.endpointGeneration":
      "Fetch metadata for one completed generation by id, including cost, tokens, provider, latency, and status.",
    "apiReference.endpointRoutingFilterReasons":
      "List stable provider-routing filter reason codes, labels, and operator actions used by simulations, runtime metadata, Support, and SDK troubleshooting.",
    "apiReference.endpointRoutingSimulation":
      "Preview provider selection with the same safe routing_policy, strategy, summary, selected route, candidate route shape, pricing/signals snapshot, and copyable support_diagnostic used by Dashboard debugging.",
    "apiReference.endpointCredits":
      "Read account-level lifetime credits, lifetime usage, current wallet balance, low-balance guardrails, and auto top-up preferences for billing integrations.",
    "apiReference.endpointBillingAlerts":
      "List session or management-key pollable billing alerts with severity, action text, destination links, resolve_href remediation targets, and per-key budget/rate-limit risks for support queues, admin consoles, and future notification jobs.",
    "apiReference.endpointBillingExport":
      "Export the wallet ledger from a Dashboard session or management key as CSV or machine-readable JSON with type/date filters plus Stripe invoice, payment intent, and receipt references.",
    "apiReference.endpointBillingGuardrails":
      "Inspect session or management-key account spend guardrails, wallet runway, active key budget exposure, per-key rate/budget risk, unlimited keys, key_support_queues, and support-facing billing findings.",
    "apiReference.endpointBillingInvestigation":
      "Get a session or management-key support snapshot that bundles wallet state, usage, key risk, filtered billing alerts, recent ledger rows, recent receipts, active receipt queue context, paid usage support queues with action_href resolve links, and follow-up links for account investigation.",
    "apiReference.endpointBillingLedger":
      "List paginated wallet ledger entries with type and date-window filters plus Stripe invoice, payment intent, receipt references, and resolve_href remediation targets for support, admin, and billing operations. Supports Dashboard sessions and management API keys.",
    "apiReference.endpointBillingReceipts":
      "List session or management-key customer-facing billing receipts and invoice references derived from wallet ledger rows and Stripe payment metadata, with date-window, exact Stripe reference, receipt support queue filters, and resolve_href remediation targets for reconciliation.",
    "apiReference.endpointBillingSettings":
      "Read or update low-balance and auto top-up wallet controls from Dashboard sessions or management keys.",
    "apiReference.endpointStatusJson":
      "Public machine-readable status summary with system status, provider health rows, and recent incidents for monitors and external dashboards.",
    "apiReference.endpointStatusRss":
      "Public RSS status feed for incident subscriptions, status monitors, and external dashboards that prefer XML.",
    "apiReference.endpointStatusIncidentsList":
      "List provider incidents with provider, severity, active/resolved status, limit, and offset filters. The default limit is 50, the maximum limit is 100, and responses include total plus has_more for admin pagination.",
    "apiReference.endpointStatusIncidentsCreate":
      "Create a provider incident shown on the public Status page. Provider must be gateway or a configured provider id.",
    "apiReference.endpointStatusIncidentsGet":
      "Read one provider incident by id, including its derived active or resolved status.",
    "apiReference.endpointStatusIncidentsUpdate":
      "Partially update an incident while preserving timeline validation across stored and incoming started/resolved timestamps.",
    "apiReference.endpointStatusIncidentsResolve":
      "Resolve an active incident with the current server time and return the derived resolved status.",
    "apiReference.endpointStatusIncidentsDelete":
      "Delete an operator-created incident when it should no longer appear in public status history.",
    "apiReference.endpointRankingsDaily":
      "Export daily model ranking totals for analytics and ecosystem dashboards.",
    "apiReference.endpointProvidersDaily":
      "Export daily provider request, 5xx error, token, and latency totals for market-share and health dashboards. Providers and Status use the latest completed UTC day plus 20% 5xx / 15s latency thresholds.",
    "apiReference.endpointAppsDaily":
      "Export daily public app and agent request totals without exposing private app registrations.",
    "apiReference.endpointAppsCreate":
      "Register a private app for attribution and traffic grouping. Public discovery requires an explicit visibility opt-in and verified ownership.",
    "apiReference.endpointAppsVerify":
      "Verify app ownership after adding the generated token to the app domain.",
    "apiReference.endpointModels":
      "Publicly list OpenAI-compatible model ids, aliases, architecture, pricing, owners, and context windows with q/search, provider, modality, category, and supported-parameter filters. Bearer keys narrow child-key catalogs.",
    "apiReference.endpointModelCount":
      "Publicly count models with optional search, provider, input/output modality, category, and supported-parameter filtering. Bearer keys narrow child-key catalogs.",
    "apiReference.endpointProviders":
      "Publicly list provider slugs, policy links, data-use flags, regions, model counts, and capability hints for OpenRouter-style provider discovery.",
    "apiReference.endpointModelEndpoints":
      "Publicly read provider endpoint details for a model, including derived routing summary, pricing, latency windows, supported parameters, fallback order, data policy, BYOK, shared credits, and ZDR compatibility.",
    "apiReference.endpointZdrEndpoints":
      "Preview which provider endpoints remain available under a Zero Data Retention policy before enabling stricter enterprise traffic controls.",
    "apiReference.endpointChat":
      "Create an OpenAI-compatible chat completion with routing, fallback, privacy, and attribution controls.",
    "apiReference.endpointCompletions":
      "Create a legacy OpenAI-compatible text completion by adapting prompt input onto the shared chat routing and billing pipeline, with optional text_completion SSE streaming.",
    "examples.eyebrow": "Examples",
    "examples.title": "Drop-in OpenAI-compatible examples.",
    "examples.subtitle":
      "Use the same OpenAI SDK shape, swap the base URL, and route traffic through the gateway.",
    "examples.python": "Python",
    "examples.javascript": "JavaScript",
    "examples.curl": "curl",
    "examples.models": "List models",
    "examples.streaming": "Streaming",
    "examples.anthropic": "Anthropic through OpenAI-compatible API",
    "examples.groupSdk": "SDK drop-in",
    "examples.groupSdkBody":
      "Keep OpenAI SDK semantics and replace only the base URL, key, and optional headers.",
    "examples.groupRouting": "Routing controls",
    "examples.groupRoutingBody":
      "Use model aliases, provider order, fallback chains, max price, and privacy controls.",
    "examples.groupAttribution": "App attribution",
    "examples.groupAttributionBody":
      "Send `HTTP-Referer` and `X-OpenRouter-Title` so usage can power app pages and rankings.",
    "examples.recipeLabel": "Cookbook recipes",
    "examples.recipeEyebrow": "Cookbook",
    "examples.recipeTitle": "Start from the job, then copy the request.",
    "examples.recipeBody":
      "Pick a recipe when you know the integration goal but do not yet know which snippet, route, or Playground state to open.",
    "examples.recipeSdk": "Migrate an OpenAI SDK app",
    "examples.recipeSdkBody":
      "Use the drop-in SDK examples first, then add attribution headers and gateway base URL environment variables.",
    "examples.recipeSdkAction": "Show SDK examples",
    "examples.recipeRouting": "Add cost and privacy routing",
    "examples.recipeRoutingBody":
      "Start from fallback, max-price, and privacy examples when the app needs predictable cost or stricter data handling.",
    "examples.recipeRoutingAction": "Show routing examples",
    "examples.recipeLive": "Try the recipe live",
    "examples.recipeLiveBody":
      "Open Playground with an automatic model and cost-aware fallback settings before copying code into production.",
    "examples.recipeLiveAction": "Open Playground",
    "examples.pythonBody":
      "Python OpenAI SDK request using the gateway base URL.",
    "examples.javascriptBody":
      "JavaScript OpenAI SDK request with attribution headers.",
    "examples.curlBody": "Raw HTTP request for debugging API keys and headers.",
    "examples.modelsBody":
      "Discover model ids, aliases, pricing, capabilities, and context windows.",
    "examples.streamingBody":
      "Stream tokens from providers that pass streaming certification.",
    "examples.anthropicBody":
      "Call Anthropic models through the OpenAI-compatible interface.",
    "examples.gemini": "Gemini through the gateway",
    "examples.geminiBody":
      "Route Google Gemini traffic without changing the SDK shape.",
    "examples.fallback": "Cost-aware fallback",
    "examples.fallbackBody":
      "Prefer cheaper providers first while keeping a fallback chain.",
    "examples.privacy": "Privacy-aware routing",
    "examples.privacyBody":
      "Request provider policies that reject data collection and require compatible parameters.",
    "examples.maxPrice": "Max price guardrail",
    "examples.maxPriceBody":
      "Reject routes above request-level price ceilings before traffic is sent upstream.",
    "examples.preset": "Create a reusable preset",
    "examples.presetBody":
      "Turn a compatible Responses request into a named preset while keeping one-off user input out of stored configuration.",
    "examples.tryInPlayground": "Try in Playground",
    "examples.endpointJson": "Endpoint JSON",
    "examples.filterSummary": "Showing {visible} of {total} examples.",
    "examples.clearFilters": "Clear filters",
    "examples.productionChecklist": "Production checklist",
    "examples.productionChecklistBody":
      "The minimum steps before shipping a real app on top of the gateway.",
    "examples.checkKey": "Server-side API key storage",
    "examples.checkAttribution": "Attribution headers",
    "examples.checkCredits": "Credits and budget limits",
    "examples.checkFallback": "Fallback routing policy",
    "examples.checkUsage": "Usage export and status monitoring",
    "providers.eyebrow": "Provider catalog",
    "providers.title": "Route by provider capabilities.",
    "providers.subtitle":
      "Compare provider coverage, health, pricing range, regions, and routing policy readiness.",
    "providers.provider": "Provider",
    "providers.models": "Models",
    "providers.inputFrom": "Input from",
    "providers.outputTo": "Output up to",
    "providers.contextMax": "Max context",
    "providers.viewModels": "View models",
    "providers.viewProvider": "View provider",
    "providers.endpointPreflight": "Endpoint preflight",
    "providers.search": "Search",
    "providers.searchPlaceholder": "Search provider, region, policy...",
    "providers.searchExamples": "Example provider searches",
    "providers.filters": "Provider filters",
    "providers.filterSummary": "Showing {visible} of {total} providers.",
    "providers.clearFilters": "Clear filters",
    "providers.noActiveFilters": "No active filters",
    "providers.capability": "Capability",
    "providers.capability.all": "All providers",
    "providers.capability.byok": "BYOK",
    "providers.capability.streaming": "Streaming",
    "providers.capability.structured": "Structured outputs",
    "providers.capability.zdr": "Zero data retention",
    "providers.capability.noTraining": "No-training policy",
    "providers.summaryProviders": "Providers",
    "providers.summaryProvidersBody":
      "Configured provider registry entries available to the gateway.",
    "providers.summaryByok": "BYOK ready",
    "providers.summaryByokBody":
      "Providers that can accept user-owned upstream credentials.",
    "providers.summaryStreaming": "Streaming ready",
    "providers.summaryHealthy": "Healthy now",
    "providers.summaryHealthyBody":
      "Providers below the 20% 5xx error and 15s latency public thresholds.",
    "providers.summaryRequests": "Completed-day requests",
    "providers.summaryRequestsBody":
      "Observed gateway traffic across provider routes for the latest completed UTC day.",
    "providers.summaryTokens": "Daily tokens",
    "providers.summaryTokensBody":
      "Total tokens are counted from the same completed UTC-day provider window.",
    "providers.summaryAvgLatency": "Avg latency",
    "providers.summaryAvgLatencyBody":
      "Weighted by latest completed UTC-day provider traffic.",
    "providers.sortTokens": "Daily tokens",
    "providers.sortModels": "Most models",
    "providers.sortInput": "Lowest input price",
    "providers.sortContext": "Largest context",
    "providers.sortTraffic": "Most traffic",
    "providers.sortLatency": "Lowest latency",
    "providers.completedDayTokens": "Completed-day tokens",
    "providers.completedDayRequests": "Completed-day requests",
    "providers.trafficShare": "Visible traffic share",
    "providers.tokenShare": "Visible token share",
    "providers.requestShare": "Visible request share",
    "providers.noTrainingPolicy": "No-training policy configurable",
    "providers.trainingUnknown": "Standard provider policy",
    "providers.empty": "No providers match the current filters.",
    "providers.emptyEyebrow": "No provider match",
    "providers.emptyTitle": "Broaden the provider filters.",
    "providers.emptyBody":
      "No providers match the current filters. Clear filters or compare models to find a supported route.",
    "providers.emptyWithQuery":
      'No providers match "{query}". Try a provider name, model family, or capability instead.',
    "providers.streaming": "Streaming supported",
    "providers.noStreaming": "Streaming planned",
    "providers.byok": "BYOK supported",
    "providers.byokSoon": "BYOK planned",
    "providers.sharedCredits": "Shared credits",
    "providers.sharedCreditsPlanned": "Shared credits planned",
    "providers.structured": "Structured outputs",
    "providers.structuredPlanned": "Structured outputs planned",
    "providers.tools": "Tools supported",
    "providers.noTools": "Tools planned",
    "providers.zdr": "ZDR available",
    "providers.zdrPlanned": "ZDR planned",
    "providers.policy.standard": "Standard data policy",
    "providers.policy.configurable": "Configurable policy",
    "providers.policy.zero-data-retention": "Zero data retention",
    "pricing.eyebrow": "Pricing",
    "pricing.title": "Simple credits for every model call.",
    "pricing.subtitle":
      "Start with credits, call any supported model, and track every debit in the dashboard.",
    "pricing.finalCtaTitle": "Ready to get started?",
    "pricing.finalCtaBody":
      "Create an account, add credits, and make your first request in minutes.",
    "pricing.billingMode": "Billing mode",
    "pricing.payAsYouGo": "Pay as you go",
    "pricing.payAsYouGoBody":
      "No subscription is required for the MVP. Credits are debited after successful gateway calls.",
    "pricing.inputFrom": "Input from",
    "pricing.inputBody":
      "Per-million token model rates are listed before routing traffic.",
    "pricing.outputUpTo": "Output up to",
    "pricing.outputBody":
      "Higher output rates belong to premium reasoning models.",
    "pricing.byokPolicy": "BYOK policy",
    "pricing.byokPolicyTitle":
      "Bring your own key without losing cost visibility.",
    "pricing.byokPolicyBody":
      "BYOK traffic is billed by the upstream provider account you connect. The gateway keeps routing, usage, and policy controls visible in one place.",
    "pricing.byokFreeRequests": "Free BYOK requests",
    "pricing.byokFreeRequestsBody":
      "Monthly BYOK requests included before platform fees apply.",
    "pricing.byokPlatformFee": "Platform fee",
    "pricing.byokPlatformFeeBody":
      "Applied only after the free monthly BYOK request allowance is exhausted.",
    "pricing.byokProviderBilling": "Provider billing",
    "pricing.byokPassThrough": "Pass-through",
    "pricing.byokProviderBillingBody":
      "Provider API spend remains on your own provider account.",
    "pricing.credits": "Credits",
    "pricing.creditPacks": "Top up fixed credit packs",
    "pricing.creditPacksBody":
      "Stripe checkout creates wallet credits after webhook confirmation.",
    "pricing.topUpInDashboard": "Top up in dashboard",
    "pricing.usage": "Usage",
    "pricing.modelRates": "Current model rates",
    "pricing.modelRatesBody":
      "Rates are stored in the gateway catalog and used for credit debit estimates.",
    "pricing.emptyEyebrow": "No model pricing",
    "pricing.emptyTitle": "Model rates will appear after catalog sync.",
    "pricing.emptyBody":
      "The pricing page is live, but no model rates are available yet. Check the model catalog or deployment docs while providers are configured.",
    "pricing.endpointJson": "Endpoint JSON",
    "pricing.free": "Free",
    "pricing.payg": "Pay as you go",
    "pricing.enterprise": "Enterprise",
    "pricing.paygPrice": "Credits",
    "pricing.enterprisePrice": "Custom",
    "pricing.planFreeEyebrow": "Start",
    "pricing.planFreeBody":
      "Explore models, docs, and the playground before production traffic.",
    "pricing.planFreeFeature1": "Public model catalog",
    "pricing.planFreeFeature2": "Playground and examples",
    "pricing.planFreeFeature3": "Create gateway keys",
    "pricing.planFreeCta": "Create account",
    "pricing.planPaygEyebrow": "Build",
    "pricing.planPaygBody":
      "Top up credits and route real traffic through shared or BYOK providers.",
    "pricing.planPaygFeature1": "Credit wallet and receipts",
    "pricing.planPaygFeature2": "Provider routing controls",
    "pricing.planPaygFeature3": "Usage, budgets, and exports",
    "pricing.planPaygCta": "Top up credits",
    "pricing.planEnterpriseEyebrow": "Scale",
    "pricing.planEnterpriseBody":
      "Prepare for workspaces, policy enforcement, SSO, and custom provider operations.",
    "pricing.planEnterpriseFeature1": "Workspace controls planned",
    "pricing.planEnterpriseFeature2": "Data-policy routing roadmap",
    "pricing.planEnterpriseFeature3": "Operational support package",
    "pricing.planEnterpriseCta": "Read docs",
    "pricing.matrixEyebrow": "Feature matrix",
    "pricing.matrixTitle": "Choose the operating mode.",
    "pricing.feature": "Feature",
    "pricing.matrixApiCalls": "Gateway API calls",
    "pricing.matrixByok": "Bring your own keys",
    "pricing.matrixRouting": "Routing controls",
    "pricing.matrixSupport": "Support",
    "pricing.matrixLimited": "Local/test",
    "pricing.matrixUsageBased": "Usage based",
    "pricing.matrixCustom": "Custom limits",
    "pricing.matrixNo": "No",
    "pricing.matrixIncluded": "Included",
    "pricing.matrixBasic": "Basic",
    "pricing.matrixAdvanced": "Advanced policy",
    "pricing.matrixCommunity": "Community",
    "pricing.matrixStandard": "Standard",
    "pricing.matrixManaged": "Managed",
    "pricing.faqEyebrow": "FAQ",
    "pricing.faqTitle": "Billing questions.",
    "pricing.faqBillingQ": "Is this subscription billing?",
    "pricing.faqBillingA":
      "The MVP uses prepaid credits. Successful model calls debit the wallet according to the selected model price.",
    "pricing.faqCreditsQ": "When do credits appear?",
    "pricing.faqCreditsA":
      "Credits are recorded after Stripe Checkout completes and the webhook is verified.",
    "pricing.faqProviderQ": "Can I use my own provider key?",
    "pricing.faqProviderA":
      "BYOK vault support is started for supported providers, and routing policy decides when BYOK or shared credits are used.",
    "dashboard.title": "Dashboard",
    "dashboard.overview": "Overview",
    "dashboard.providers": "Providers",
    "dashboard.apiKeys": "API Keys",
    "dashboard.guardrails": "Guardrails",
    "dashboard.routing": "Routing",
    "dashboard.plugins": "Plugins",
    "dashboard.observability": "Observability",
    "dashboard.classifiers": "Classifiers",
    "dashboard.settings": "Settings",
    "dashboard.profile": "Profile",
    "dashboard.activity": "Activity",
    "dashboard.logs": "Logs",
    "dashboard.mgmtKeys": "Management Keys",
    "dashboard.privacy": "Privacy",
    "dashboard.preferences": "Preferences",
    "auth.consentTitle": "Authorize application",
    "auth.consentDescription": "An application wants to create an API key on your WheelRouter account.",
    "auth.consentApp": "Application",
    "auth.consentScope": "If you approve, the app receives a scoped API key it can use to make requests billed to your account.",
    "auth.consentApprove": "Approve",
    "auth.consentApproving": "Approving…",
    "auth.consentDeny": "Deny",
    "auth.consentInvalid": "Invalid authorization request: the callback URL is missing or malformed.",
    "auth.consentError": "Could not complete authorization. Please try again.",
    "dashboard.members": "Members",
    "dashboard.members.subtitle": "People with access to your workspace.",
    "dashboard.members.colName": "Name",
    "dashboard.members.colEmail": "Email",
    "dashboard.members.colRole": "Role",
    "dashboard.members.roleOwner": "Owner",
    "dashboard.members.roleAdmin": "Admin",
    "dashboard.members.roleMember": "Member",
    "dashboard.members.remove": "Remove",
    "dashboard.members.removing": "Removing…",
    "dashboard.members.removeConfirm": "Remove this member from the workspace?",
    "dashboard.members.removeError": "Could not remove member. Please try again.",
    "dashboard.members.roleUpdateError": "Could not update member role. Please try again.",
    "dashboard.members.empty": "No members yet.",
    "dashboard.members.inviteSoon": "Inviting teammates by email is coming soon.",
    "dashboard.members.invite": "Invite",
    "dashboard.members.inviting": "Inviting…",
    "dashboard.members.invitePlaceholder": "teammate@example.com",
    "dashboard.members.inviteInvalid": "Enter a valid email address.",
    "dashboard.members.inviteError": "Could not send the invite. Please try again.",
    "dashboard.members.inviteSent": "Invite sent. Existing users are added immediately.",
    "dashboard.members.inviteNote": "If the email belongs to an existing account they're added now; otherwise the invite is pending until they sign in.",
    "dashboard.members.pendingTitle": "Pending invites",
    "dashboard.members.pendingRevoke": "Revoke",
    "dashboard.members.pendingRevoking": "Revoking…",
    "dashboard.members.pendingRevokeError": "Could not revoke the invite. Please try again.",
    "dashboard.presets": "Presets",
    "dashboard.byok": "BYOK",
    "dashboard.noData": "No data yet",
    "dashboard.workspaces": "Workspaces",
    "dashboard.workspacesHomeSubtitle":
      "Manage workspaces, keys, credits, and first-request paths from one place.",
    "dashboard.workspacesFirstSuccessEyebrow": "First successful request",
    "dashboard.workspacesFirstSuccessTitle":
      "Pick the next step for this workspace",
    "dashboard.workspacesFirstSuccessBody":
      "Create a key, confirm credits, inspect available models, then verify the route in Chat or Playground.",
    "dashboard.workspacesFirstSuccessChecklistLabel": "First success checklist",
    "dashboard.workspacesFirstSuccessSignedIn": "Signed in",
    "dashboard.workspacesFirstSuccessSignedInBody":
      "You are already in Dashboard, the canonical signed-in home.",
    "dashboard.workspacesFirstSuccessWorkspace": "Workspace ready",
    "dashboard.workspacesFirstSuccessWorkspaceBody":
      "Keep team keys, usage, privacy, preferences, and settings together.",
    "dashboard.workspacesFirstSuccessApiKey": "API key",
    "dashboard.workspacesFirstSuccessApiKeyBody":
      "Create or pick an sk-agw key before the first request.",
    "dashboard.workspacesFirstSuccessBilling": "Billing credits",
    "dashboard.workspacesFirstSuccessBillingBody":
      "Confirm balance, auto top-up, and budget coverage.",
    "dashboard.workspacesFirstSuccessModels": "Models",
    "dashboard.workspacesFirstSuccessModelsBody":
      "Choose a real catalog model and provider route.",
    "dashboard.workspacesFirstSuccessVerify": "Chat or Playground",
    "dashboard.workspacesFirstSuccessVerifyBody":
      "Send the first request, then check activity and credit evidence.",
    "dashboard.workspacesFirstSuccessStatusReady": "Ready",
    "dashboard.workspacesFirstSuccessStatusNext": "Next",
    "dashboard.workspacesFirstSuccessStatusPending": "Pending",
    "dashboard.workspacesFirstSuccessEvidenceEyebrow": "Evidence",
    "dashboard.workspacesFirstSuccessEvidenceTitle":
      "First request evidence is available",
    "dashboard.workspacesFirstSuccessEvidenceCandidateTitle":
      "Client handoff is awaiting server verification",
    "dashboard.workspacesFirstSuccessEvidenceSource": "Source",
    "dashboard.workspacesFirstSuccessEvidenceServerUsage": "Server usage",
    "dashboard.workspacesFirstSuccessEvidenceModel": "Model",
    "dashboard.workspacesFirstSuccessEvidenceId": "Evidence ID",
    "dashboard.workspacesFirstSuccessEvidenceUsage": "Usage activity",
    "dashboard.workspacesFirstSuccessEvidenceBilling": "Billing ledger",
    "dashboard.workspacesFirstSuccessEvidenceApiKeys": "API keys",
    "dashboard.firstSuccessEvidenceFocusEyebrow": "First request evidence",
    "dashboard.firstSuccessEvidenceFocusUsage":
      "Showing the activity panel for this evidence id.",
    "dashboard.firstSuccessEvidenceFocusBilling":
      "Review billing and credit ledger context for this evidence id.",
    "dashboard.firstSuccessEvidenceFocusApiKeys":
      "Review API key status and scope for this evidence id.",
    "dashboard.firstRequestReceiptCopy": "Copy receipt",
    "dashboard.firstRequestReceiptCopied": "First request receipt copied.",
    "dashboard.firstRequestReceiptCopyFailed":
      "Could not copy first request receipt.",
    "dashboard.firstRequestReceiptSource": "Source",
    "dashboard.firstSuccessEvidenceApiKeyName": "API key",
    "dashboard.firstSuccessEvidenceApiKeyId": "Key ID",
    "dashboard.firstSuccessEvidenceApiKeyWorkspace": "Workspace",
    "dashboard.firstSuccessEvidenceApiKeyUnknown": "Unknown key",
    "dashboard.firstSuccessEvidenceApiKeyWorkspacePersonal":
      "Personal workspace",
    "dashboard.firstSuccessEvidenceUsageMatched":
      "Matched a recent activity row in the current Dashboard window.",
    "dashboard.firstSuccessEvidenceUsageMetadataRecovery":
      "No current-window activity row is visible; use generation metadata for the exact evidence record.",
    "dashboard.firstSuccessEvidenceUsageMetadata": "Open generation metadata",
    "dashboard.firstSuccessEvidenceUsageMetadataModel": "Model",
    "dashboard.firstSuccessEvidenceUsageMetadataCost": "Cost",
    "dashboard.firstSuccessEvidenceUsageMetadataTokens": "Tokens",
    "dashboard.firstSuccessEvidenceUsageMetadataStatus": "Status",
    "dashboard.firstSuccessEvidenceUsageMissing":
      "No matching recent activity row is visible in the current Dashboard window.",
    "dashboard.firstSuccessEvidenceBillingMatched":
      "Matched a recent credit ledger row.",
    "dashboard.firstSuccessEvidenceBillingExact":
      "Matched the credit ledger row by generation reference.",
    "dashboard.firstSuccessEvidenceBillingRemoteExact":
      "Matched an exact ledger row through the ledger API; it may be outside the visible Dashboard page.",
    "dashboard.firstSuccessEvidenceBillingExactLedger":
      "Open exact ledger query",
    "dashboard.firstSuccessEvidenceBillingInferred":
      "Matched a likely ledger row by usage cost and timestamp.",
    "dashboard.firstSuccessEvidenceBillingMissing":
      "No matching ledger row is visible in the current Dashboard window.",
    "dashboard.backToAccount": "Back to Account",
    "dashboard.createWorkspace": "Create Workspace",
    "section.noApiKeysYet": "No API keys yet",
    "section.noApiKeysDesc":
      "Create your first API key to start using this workspace.",
    "section.createApiKey": "Create API Key",
    "section.featureApiKeysDesc":
      "Create and manage API keys in this workspace.",
    "section.featureGuardrailsDesc":
      "Set budgets, model/provider restrictions, privacy, and content policies.",
    "section.featureByokDesc": "Use your own provider API keys on OpenRouter.",
    "section.featureRoutingDesc":
      "Set routing policies for models and providers.",
    "section.featurePresetsDesc":
      "Save shortcuts for system prompts and request parameters.",
    "section.featurePluginsDesc":
      "Configure plugin behavior for this workspace.",
    "section.featureObsDesc":
      "Connect monitoring tools like Langfuse or Datadog to track usage.",
    "section.featureSettingsDesc": "Edit the workspace name and description.",
    "plugin.webSearch": "Web Search",
    "plugin.webSearchDesc":
      "Augment LLM responses with real-time web search results",
    "plugin.pdfInputs": "PDF Inputs",
    "plugin.pdfInputsDesc": "Parse and extract content from uploaded PDF files",
    "plugin.responseHealing": "Response Healing",
    "plugin.responseHealingDesc":
      "Automatically fix malformed JSON responses from LLMs",
    "plugin.paretoRouter": "Pareto Router",
    "plugin.paretoRouterDesc":
      "Set default coding quality tier for the Pareto code router",
    "plugin.configure": "Configure",
    "plugin.contractStatusTitle": "Request-level plugin contract",
    "plugin.contractStatusBody":
      "Plugins are configured on API requests today. Workspace-level default persistence and packaged third-party connector distribution remain planned.",
    "plugin.docsLink": "Plugin docs",
    "plugin.apiReferenceLink": "API reference",
    "section.newGuardrail": "+ New Guardrail",
    "section.guardrailsDesc":
      "Set spending limits, data privacy rules, and model/provider restrictions for API keys in this workspace.",
    "section.guardrailsTableName": "Name",
    "section.guardrailsTableStatus": "Status",
    "section.guardrailsTablePolicies": "Policies",
    "section.guardrailsTableMembers": "Members",
    "section.guardrailsTableApiKeys": "API Keys",
    "section.guardrailsDefault": "Default",
    "section.guardrailsDefaultDesc":
      "Default policy automatically applied to all keys in this workspace.",
    "section.guardrailsActive": "Active",
    "section.guardrailsNoPolicies": "No policies",
    "section.byokDesc": "Use your own provider API keys on this gateway.",
    "section.byokProviders": "Providers",
    "section.byokWebSearch": "Web Search",
    "section.byokSearchPlaceholder": "Search providers...",
    "section.byokAvailable": "Available",
    "section.byokNotConfigured": "Not configured",
    "section.byokShowMore": "Show more",
    "section.byokPriorityTitle": "Key Priority and Fallback",
    "section.byokPriorityDesc1":
      "The gateway always prioritizes using your provider keys when available.",
    "section.byokPriorityDesc2":
      "By default, if your key encounters a rate limit or failure, the gateway will fall back to using shared endpoints.",
    "section.routingAutoRouter": "Auto Router",
    "section.routingAutoRouterDesc":
      "Configure which models the Auto Router can route to.",
    "section.routingAllowedModels": "Allowed Models",
    "section.routingAllowedModelsHint":
      "Model patterns to filter which models the auto-router can route between. Supports wildcards. Leave empty to use all supported models.",
    "section.routingCostQuality": "Cost / Quality Tradeoff",
    "section.routingQuality": "Quality",
    "section.routingCost": "Cost",
    "section.routingCostQualityHint":
      "0 = pure quality (best model regardless of cost), 10 = cheapest model wins.",
    "section.routingPreventOverrides": "Prevent overrides",
    "section.routingDefaultSort": "Default Provider Sort",
    "section.routingDefaultSortDesc":
      "Choose how providers should be sorted for your requests.",
    "section.routingDefaultSortBalanced": "Default (balanced)",
    "section.routingDefaultSortPrice": "Price (lowest first)",
    "section.routingDefaultSortThroughput": "Throughput (highest first)",
    "section.routingDefaultSortLatency": "Latency (lowest first)",
    "section.routingDefaultModel": "Default Model",
    "section.routingDefaultModelDesc":
      "Set the default model for apps and fallback routing.",
    "section.routingNoDefault": "No default",
    "section.presetsDesc":
      "Presets are shortcuts for your system prompts, model and provider configurations, and request parameters.",
    "section.newPreset": "+ New Preset",
    "section.presetsEmpty": "No presets yet",
    "section.presetsEmptyDesc":
      "Create a preset to save your model + parameter configuration.",
    "section.pluginsTitle": "Default Plugin Settings",
    "section.pluginsDesc":
      "Configure default plugin behavior for your API requests.",
    "section.obsLogging": "Input & Output Logging",
    "section.obsLoggingDesc":
      "Show prompts and completions in your logs for debugging, evaluating responses, and optimizing prompts.",
    "section.obsBroadcast": "Broadcast",
    "section.obsBroadcastDesc":
      "Automatically send traces from your requests to external observability platforms without additional instrumentation.",
    "section.obsAvailable": "Available",
    "section.obsAddDest": "Add Destination +",
    "section.classifiersDesc":
      "Content classifiers for prompt and response filtering.",
    "section.newClassifier": "+ New Classifier",
    "section.classifiersEmpty": "No classifiers yet",
    "section.classifiersEmptyDesc":
      "Create a classifier to filter prompts and responses.",
    "section.settingsGeneral": "General",
    "section.settingsCreated": "Created",
    "section.settingsId": "ID",
    "section.settingsName": "Name",
    "section.settingsDiscount": "Enable 1% discount on all LLMs",
    "section.settingsDiscountHint":
      "This setting is disabled because data discount logging is not allowed at the account level. Enable it in Privacy settings first.",
    "section.settingsVideoGen": "Video Generation",
    "section.settingsWebhookUrl": "Default Webhook URL",
    "section.settingsWebhookUrlDesc":
      "Receives video generation delivery events for this workspace.",
    "section.settingsWebhookSecret": "Webhook Signing Secret",
    "section.settingsWebhookSecretDesc":
      "Used to verify webhook payload signatures.",
    "section.settingsWebhookSecretNone": "No signing secret configured.",
    "section.save": "Save",
    "section.settingsSaved": "Saved",
    "dashboard.budgetTitle": "Monthly budget",
    "dashboard.budgetDescription": "Cap total monthly spend across all API keys in this workspace.",
    "dashboard.budgetCurrent": "Current budget",
    "dashboard.budgetNone": "No budget",
    "dashboard.budgetPlaceholder": "e.g. 50.00",
    "dashboard.budgetSave": "Save budget",
    "dashboard.budgetClear": "Clear",
    "dashboard.budgetSaved": "Budget saved",
    "dashboard.budgetInvalid": "Enter a valid non-negative amount.",
    "section.profileUsageSummary": "Usage summary",
    "section.profileActivity": "Activity",
    "section.profileLongestStreak": "Longest streak",
    "section.profileAvgDay": "Avg / day",
    "section.profileAvgWeek": "Avg / week",
    "section.profileTotal": "Total",
    "section.profileHeatmapEmpty":
      "Activity heatmap will appear once you start using the API.",
    "section.profileApiKeys": "API Keys",
    "section.profileActiveKeys": "Active keys",
    "section.profileDisabledKeys": "Disabled / expired",
    "section.mgmtKeysDesc":
      "Control your management API keys for administrative actions.",
    "section.newKey": "+ New Key",
    "section.mgmtKeysEmpty": "No management keys yet",
    "section.mgmtKeysEmptyDesc":
      "Create a management API key to perform administrative actions and manage inference API keys programmatically.",
    "section.mgmtKeysHint": "Hint",
    "section.mgmtKeysNeverExpires": "Never",
    "section.privacyDesc":
      "Restrictions to apply globally across the account. You can further restrict API keys with guardrails inside a workspace.",
    "section.privacyDataPolicies": "Data Policies",
    "section.privacyDataPoliciesDesc":
      "Set data privacy and usage restrictions.",
    "section.privacyZDR": "Zero Data Retention",
    "section.privacyZDRDesc":
      "Only route to provider endpoints that don't store your data. Reject requests that would require data retention.",
    "section.privacyNonFrontier": "Non-frontier",
    "section.privacyNonFrontierDesc":
      "All non-frontier model requests will require ZDR endpoints.",
    "section.privacyAnthropic": "Anthropic",
    "section.privacyAnthropicDesc":
      "First-party Anthropic endpoints will be disabled. Bedrock and Vertex will still be enabled.",
    "section.privacyOpenAI": "OpenAI",
    "section.privacyOpenAIDesc":
      "First-party OpenAI endpoints will be disabled. Azure will still be enabled.",
    "section.privacyGoogle": "Google",
    "section.privacyGoogleDesc":
      "AI Studio endpoints will be disabled. Vertex will still be enabled.",
    "section.privacyPaidTrain": "Paid endpoints that may train on request data",
    "section.privacyPaidTrainDesc":
      "Some providers may anonymously use your data for training purposes.",
    "section.privacyFreeTrain": "Free endpoints that may train on request data",
    "section.privacyFreeTrainDesc":
      "Providers serving free models often retain and/or train on prompts and completions.",
    "section.privacyFreePublish": "Free endpoints that may publish prompts",
    "section.privacyFreePublishDesc":
      "Some free model providers may publish prompts and completions to public datasets.",
    "section.privacyDiscount": "Allow 1% data discount in workspaces",
    "section.privacyDiscountDesc":
      "Allow workspaces to consent to using your inputs/outputs to improve the product.",
    "section.privacyProviders": "Providers",
    "section.privacyProvidersDesc":
      "Control which providers are used for routing. Leave empty to allow all.",
    "section.privacyAllowedProviders": "Allowed Providers",
    "section.privacyAllowedProvidersDesc":
      "Exclusively enable these providers for your requests.",
    "section.privacyIgnoredProviders": "Ignored Providers",
    "section.privacyIgnoredProvidersDesc":
      "Exclude these providers from serving any requests.",
    "section.privacyAdd": "+ Add",
    "section.allowlistTitle": "Prompt Injection Allowlist",
    "section.allowlistDesc":
      "Phrases that should never trigger the prompt injection guardrail.",
    "section.allowlistHint":
      "Add phrases your users legitimately send that should not trigger content guardrails. Matching is case-insensitive and exact.",
    "section.allowlistPlaceholder": "Add a phrase…",
    "section.allowlistAdd": "Add pattern",
    "section.eligibilityTitle": "Eligibility Preview",
    "section.eligibilityDesc":
      "Providers and models available based on your account settings.",
    "section.eligibilityAvailable": "available",
    "section.eligibilityUnavailable": "unavailable",
    "section.prefUser": "User",
    "section.prefUserDesc":
      "Manage your profile name and view your account email.",
    "section.prefManage": "Manage",
    "sub2apiLink.setting": "Gateway core account",
    "sub2apiLink.settingDesc":
      "Connect this profile to the billing and routing account managed by sub2api.",
    "sub2apiLink.manage": "Connect",
    "sub2apiLink.title": "Connect gateway core account",
    "sub2apiLink.description":
      "Sign in to the sub2api account with the same email. Your password and core tokens are never stored in browser JavaScript.",
    "sub2apiLink.password": "sub2api password",
    "sub2apiLink.twoFactor": "Two-factor code",
    "sub2apiLink.loginAndLink": "Sign in and connect",
    "sub2apiLink.verifyAndLink": "Verify and connect",
    "sub2apiLink.connecting": "Connecting…",
    "sub2apiLink.linked":
      "This profile is connected to the gateway core account.",
    "sub2apiLink.done": "Done",
    "sub2apiLink.statusError":
      "Could not read the core account connection status.",
    "sub2apiLink.connectError": "Could not connect the core account.",
    "sub2apiSummary.title": "sub2api live balance (migration preview)",
    "sub2apiSummary.loading": "Loading the linked core account…",
    "sub2apiSummary.concurrency": "Concurrency",
    "sub2apiSummary.active": "Active",
    "sub2apiSummary.disabled": "Disabled",
    "sub2apiSummary.notLinked":
      "Connect a core account in Preferences to compare balances.",
    "sub2apiSummary.reconnect":
      "The account is linked. Reconnect it in Preferences to refresh live data.",
    "sub2apiSummary.error": "Could not load the core account summary.",
    "sub2apiSummary.routing": "Connected Chat",
    "sub2apiSummary.routingDisabled":
      "Disabled until native routing acceptance passes",
    "sub2apiSummary.routingAccountDisabled":
      "Blocked because the core account is disabled",
    "sub2apiSummary.routingNoProviderGroups":
      "Blocked because no provider group is available",
    "sub2apiSummary.routingUnavailable": "Readiness could not be verified",
    "sub2apiSummary.routingReadyForTest": "Ready for a controlled routing test",
    "sub2apiSummary.providers": "Available provider groups",
    "sub2apiSummary.supplierVerificationRequired":
      "Supplier accounts and funding still require verification in the native admin.",
    "section.prefAccountType": "Account Type",
    "section.prefAccountTypeVal": "Self Serve",
    "section.prefDateFormat": "Date Format",
    "section.prefDateFormatDesc":
      "How dates appear in logs and activity tables.",
    "section.prefDateDefault": "Default",
    "section.prefDateISO": "ISO 8601",
    "section.prefDateUS": "US (MM/DD/YYYY)",
    "section.prefAnalytics": "Enable analytics cookies",
    "section.prefAnalyticsDesc":
      "Allow analytics cookies to help improve the user experience and site performance.",
    "section.prefNotifications": "Notifications",
    "section.prefLowBalance": "Low Balance Alerts",
    "section.prefLowBalanceDesc": "Emails sent to",
    "section.prefChatNotif": "Chat Completion Notifications",
    "section.prefChatNotifDesc":
      "Browser notifications when chat responses complete (only when tab is not focused)",
    "dashboard.keysSearchLabel": "Search API keys by name",
    "dashboard.keysSearchPlaceholder": "Search by name or paste a key...",
    "dashboard.keysSearchEmpty": "No API keys match this search.",
    "dashboard.keysColumnKey": "Key",
    "dashboard.keysColumnScope": "Scope",
    "dashboard.keysColumnExpires": "Expires",
    "dashboard.keysColumnLastUsed": "Last Used",
    "dashboard.keysColumnUsage": "Key usage",
    "dashboard.keysColumnLimit": "Key limit",
    "dashboard.keysColumnActions": "Actions",
    "dashboard.keysManage": "Manage",
    "dashboard.keysNameLabel": "Name",
    "dashboard.keysCreditLimitLabel": "Credit limit",
    "dashboard.keysCreditLimitPlaceholder": "Leave blank for unlimited",
    "dashboard.keysOptional": "optional",
    "dashboard.keysResetLimitLabel": "Reset limit",
    "dashboard.keysResetLimitEveryLabel": "Reset limit every…",
    "dashboard.keysNotApplicable": "Not applicable",
    "dashboard.keysUsageTitle": "Usage",
    "dashboard.keysUsageTotal": "Total",
    "dashboard.keysMetadataTitle": "Metadata",
    "dashboard.keysCreatedLabel": "Created",
    "dashboard.keysSpendTitle": "Spend",
    "dashboard.keysNeverUsed": "Never",
    "dashboard.keysNeverExpires": "Never expires",
    "dashboard.keysExpirationLabel": "Expiration",
    "dashboard.keysNoExpiration": "No expiration",
    "dashboard.keysExpiration1Hour": "1 hour",
    "dashboard.keysExpiration1Day": "1 day",
    "dashboard.keysExpiration7Days": "7 days",
    "dashboard.keysExpiration30Days": "30 days",
    "dashboard.keysExpiration90Days": "90 days",
    "dashboard.keysExpiration180Days": "180 days",
    "dashboard.keysExpiration1Year": "1 year",
    "dashboard.keysUnlimited": "Unlimited",
    "dashboard.keysLifecycleFilter": "Key status",
    "dashboard.keysLifecycleAll": "All keys",
    "dashboard.keysLifecycleActive": "Active",
    "dashboard.keysLifecycleDisabled": "Disabled",
    "dashboard.keysLifecycleExpired": "Expired",
    "dashboard.keysLifecycleEmpty": "No API keys match this lifecycle filter.",
    "dashboard.keysEnableTitle": "Enable key",
    "dashboard.keysEnableDescription":
      "Allow this key to authenticate again, subject to its expiration and access controls.",
    "dashboard.keysEnableAction": "Enable",
    "dashboard.keysDisableTitle": "Disable key",
    "dashboard.keysDisableDescription":
      "Reject new requests from this key until you enable it again.",
    "dashboard.keysDisableAction": "Disable",
    "dashboard.keysExpiredTitle": "Expired key",
    "dashboard.keysExpiredDescription":
      "This key can no longer authenticate and cannot be re-enabled. Create a replacement, then revoke this key when the replacement is working.",
    "dashboard.keysExpiredCreateAction": "Create replacement",
    "dashboard.keysRevokeTitle": "Revoke key",
    "dashboard.keysRevokeDescription":
      "Permanently prevent this secret from authenticating. Usage and audit history are retained.",
    "dashboard.keysRevokeAction": "Revoke",
    "dashboard.keysRevokeConfirm":
      "Revoke this API key permanently? This cannot be undone, and the secret cannot be recovered. Usage and audit history will be retained.",
    "dashboard.keyScopeUpdateReceiptEyebrow": "Key controls saved",
    "dashboard.keyScopeUpdateReceiptTitle": "Model access updated",
    "dashboard.keyScopeUpdateReceiptBody":
      "Run the suggested chat request before sending production traffic through this key.",
    "dashboard.keyScopeUpdateReceiptKey": "Key",
    "dashboard.keyScopeUpdateReceiptMode": "Mode",
    "dashboard.keyScopeUpdateReceiptScoped": "Scoped to selected models",
    "dashboard.keyScopeUpdateReceiptAllModels": "All models allowed",
    "dashboard.keyScopeUpdateReceiptModels": "Allowed models",
    "dashboard.keyScopeUpdateReceiptAllModelsAllowed":
      "Blank allowlist means every available model can be called.",
    "dashboard.keyScopeUpdateReceiptTestModel": "Next test model",
    "dashboard.keyScopeUpdateReceiptOpenPlayground": "Open Playground",
    "dashboard.keyScopeUpdateReceiptCreateScopedKey": "Create scoped key",
    "dashboard.keyScopeRepairEyebrow": "Playground recovery",
    "dashboard.keyScopeRepairTitle": "Add the failed model to a key scope",
    "dashboard.keyScopeRepairPrefilled":
      "The model from Playground has been added to the highlighted key allowlist. Save controls to apply it.",
    "dashboard.keyScopeRepairAlreadyAllowed":
      "The highlighted key already allows this model. Save controls if you changed anything else.",
    "dashboard.keyScopeRepairSaved":
      "The key scope was saved. Return to Playground and retry the same model.",
    "dashboard.keyScopeRepairNoKey":
      "No active API key is available to repair. Create a scoped key for this model instead.",
    "dashboard.keyScopeRepairModel": "Model",
    "dashboard.keyScopeRepairTarget": "Target key",
    "dashboard.keyScopeRepairNoTarget": "No active key",
    "dashboard.keyScopeRepairNext": "Next step",
    "dashboard.keyScopeRepairSaveNext": "Save controls, then retry Playground",
    "dashboard.keyScopeRepairRetryNext": "Return to Playground and retry",
    "dashboard.keyScopeRepairCreateNext": "Create a new scoped key",
    "dashboard.keyScopeRepairCreateKey": "Create scoped key",
    "dashboard.keyScopeRepairRetryPlayground": "Retry in Playground",
    "dashboard.apiKeyLimitReadiness": "API key limit readiness",
    "dashboard.apiKeyLimitReadinessNeedsReview": "Review needed",
    "dashboard.apiKeyLimitReadinessClear": "Limits ready",
    "dashboard.apiKeyLimitActive": "Active",
    "dashboard.apiKeyLimitBudgeted": "Budgeted",
    "dashboard.apiKeyLimitRateLimited": "Rate limited",
    "dashboard.apiKeyLimitUnlimited": "Unlimited",
    "dashboard.apiKeyLimitExhausted": "Exhausted",
    "dashboard.apiKeyLimitSupportBrief": "Open support brief",
    "dashboard.apiKeyLimitReviewSubmit": "Submit review",
    "dashboard.apiKeyLimitReviewSubmitting": "Submitting...",
    "dashboard.apiKeyLimitReviewSubmitted":
      "Limit readiness review recorded in support action log.",
    "dashboard.apiKeyLimitReviewFailed":
      "Could not record limit readiness review.",
    "dashboard.apiKeyProductionReadinessGate": "Production readiness gate",
    "dashboard.apiKeyAutomationExecutionPolicyTitle":
      "Production automation execution policy",
    "dashboard.apiKeyAutomationExecutionPolicyBlocked":
      "Automated production key creation, provider probes, and evidence writes are blocked.",
    "dashboard.apiKeyAutomationExecutionPolicyAuthorizationRequired":
      "Explicit human authorization for the specific environment and operation is required before automation can proceed.",
    "dashboard.apiKeyAutomationExecutionPolicyRestrictedActions":
      "Restricted automated actions",
    "dashboard.apiKeyProductionReadinessReady": "Ready for key creation",
    "dashboard.apiKeyProductionReadinessReviewRequired":
      "Support review required",
    "dashboard.apiKeyProductionReadinessCreateAllowed": "Create allowed",
    "dashboard.apiKeyProductionReadinessModelsProbe": "Models probe",
    "dashboard.apiKeyProductionReadinessCloseout": "Closeout",
    "dashboard.apiKeyProductionReadinessEvidence": "Evidence",
    "dashboard.apiKeyProductionReadinessProbeEvidence": "Probe evidence",
    "dashboard.apiKeyProductionReadinessFirstChatEvidence":
      "First chat evidence",
    "dashboard.apiKeyProductionReadinessFirstChatUsagePresent":
      "Usage evidence present",
    "dashboard.apiKeyProductionReadinessFirstChatUsageMissing":
      "Usage evidence missing",
    "dashboard.apiKeyProductionReadinessFirstChatDebitEvidence":
      "First chat debit evidence",
    "dashboard.apiKeyProductionReadinessFirstChatDebitReady":
      "Debit evidence ready",
    "dashboard.apiKeyProductionReadinessFirstChatDebitMissing":
      "Debit evidence missing",
    "dashboard.apiKeyProductionReadinessFirstChatCost": "Cost",
    "dashboard.apiKeyProductionReadinessFirstChatBalance": "Balance",
    "dashboard.apiKeyProductionReadinessFirstChatUsageCostPresent":
      "Usage cost captured",
    "dashboard.apiKeyProductionReadinessFirstChatUsageCostMissing":
      "Usage cost missing",
    "dashboard.apiKeyProductionReadinessFirstChatBalancePresent":
      "Credit balance captured",
    "dashboard.apiKeyProductionReadinessFirstChatBalanceMissing":
      "Credit balance missing",
    "dashboard.apiKeyProductionReadinessFirstChatGenerationLink":
      "Open generation",
    "dashboard.apiKeyProductionReadinessFirstChatCreditsLink": "Open credits",
    "dashboard.apiKeyProductionReadinessFirstChatLedgerLink":
      "Open debit ledger",
    "dashboard.apiKeyProductionReadinessModelsProbePacket":
      "Models probe packet",
    "dashboard.apiKeyProductionReadinessProbePacketTest": "Test request",
    "dashboard.apiKeyProductionReadinessProbePacketSupport": "Support request",
    "dashboard.apiKeyProductionReadinessNoBlockers": "No launch blockers",
    "dashboard.apiKeyProductionReadinessPreflight": "Production preflight",
    "dashboard.apiKeyProductionReadinessPreflightBlocked": "Blocked",
    "dashboard.apiKeyProductionReadinessPreflightPassed": "Passed",
    "dashboard.apiKeyProductionReadinessPreflightPending": "Pending",
    "dashboard.apiKeyProductionReadinessSubmitEvidence":
      "Submit probe evidence",
    "dashboard.apiKeyProductionReadinessSubmitEvidenceSubmitting":
      "Submitting evidence...",
    "dashboard.apiKeyProductionReadinessSubmitEvidenceRequiresProbe":
      "Run a successful /v1/models probe before submitting production evidence.",
    "dashboard.apiKeyProductionReadinessYes": "Yes",
    "dashboard.apiKeyProductionReadinessNo": "No",
    "dashboard.keySupportQueues": "Key support queues",
    "dashboard.keySupportQueuesBody":
      "Budget and rate-limit findings from billing guardrails are surfaced here so support can resolve risk without leaving the key controls.",
    "dashboard.keySupportQueuesSummary":
      "OpenRouter-style spend controls need queueable key-level risks, exports, and support reports.",
    "dashboard.keySupportQueueOpenFindings": "open findings",
    "dashboard.keySupportQueueClear": "No open key risk",
    "dashboard.keySupportQueueBudget": "Budget exhausted",
    "dashboard.keySupportQueueBudgetBody":
      "Keys that reached their monthly spend cap and should be raised, reset, or disabled.",
    "dashboard.keySupportQueueMissingBudget": "Missing budget",
    "dashboard.keySupportQueueMissingBudgetBody":
      "Active keys without a monthly cap. Add a budget before production traffic grows.",
    "dashboard.keySupportQueueRate": "Rate limit exhausted",
    "dashboard.keySupportQueueRateBody":
      "Keys that currently have no remaining requests in the minute window.",
    "dashboard.keyRiskStatus": "Billing risk",
    "dashboard.keyRiskUsed": "used",
    "dashboard.keyRiskRemaining": "remaining",
    "dashboard.keyRiskUnlimitedBudget": "unlimited budget",
    "dashboard.keyRiskClear": "Within guardrails",
    "dashboard.keyRiskBudgetExhausted": "Budget exhausted",
    "dashboard.keyRiskRateLimitExhausted": "Rate limit exhausted",
    "dashboard.keyRiskMissingBudget": "Missing monthly budget",
    "dashboard.keyRiskDisabled": "Disabled key",
    "dashboard.keyRiskExpired": "Expired key",
    "dashboard.openGuardrails": "Open guardrails",
    "dashboard.reviewBudgetQueue": "Review budget queue",
    "dashboard.reviewLimitQueue": "Review limit queue",
    "dashboard.resolve": "Resolve",
    "dashboard.queue": "Queue",
    "dashboard.downloadCsv": "Download CSV",
    "dashboard.supportReport": "Support report",
    "dashboard.keyWorkspace": "Workspace",
    "dashboard.saveWorkspaceBudget": "Save workspace budget",
    "dashboard.unlimitedWorkspaceBudget": "Unlimited",
    "dashboard.unassignedWorkspace": "Unassigned",
    "dashboard.workspaceBudgetBody":
      "Workspace budgets feed billing guardrails across all keys assigned to this workspace.",
    "dashboard.workspaceMonthlyBudget": "Workspace monthly budget",
    "dashboard.usage": "Usage",
    "dashboard.credits": "Credits",
    "dashboard.billingCredits": "Billing credits",
    "dashboard.billingCreditsSubtitle":
      "Track wallet balance, top-ups, auto top-up, and debit history for first requests.",
    "dashboard.billingCreditsAccount": "Personal account",
    "dashboard.billingCreditsBuy": "Buy billing credits",
    "dashboard.billingCreditsAdd": "Add billing credits",
    "dashboard.billingCreditsUseCrypto": "Use crypto",
    "dashboard.billingCreditsViewUsage": "View usage",
    "dashboard.billingCreditsRedeemPromo": "Redeem promo code",
    "dashboard.billingCreditsAutoTopUp": "Auto top-up",
    "dashboard.billingCreditsAutoTopUpEnable": "Enable auto top-up",
    "dashboard.billingCreditsAutoTopUpAmount": "Top-up amount (USD)",
    "dashboard.billingCreditsSaving": "Saving...",
    "dashboard.billingCreditsSave": "Save",
    "dashboard.billingCreditsAutoTopUpHint":
      "To auto-charge a payment method when your balance runs low, also add a card that supports offline charging.",
    "dashboard.billingCreditsRecentTransactions": "Recent transactions",
    "dashboard.billingCreditsEnterprisePrompt":
      "Need enterprise billing options?",
    "dashboard.billingCreditsContactSales": "Contact sales",
    "dashboard.billingCreditsNoTransactions": "No results",
    "dashboard.billingCreditsPaymentMethodTitle": "Add a payment method",
    "dashboard.billingCreditsPaymentCard": "Card",
    "dashboard.billingCreditsCardNumber": "Card number",
    "dashboard.billingCreditsExpiry": "Expiry",
    "dashboard.billingCreditsCountry": "Country",
    "dashboard.billingCreditsStripeSetupTitle": "Stripe-hosted payment setup",
    "dashboard.billingCreditsStripeSetupBody":
      "Card details are collected by Stripe Checkout. WheelRouter never renders or stores raw card numbers in Dashboard.",
    "dashboard.billingCreditsSavePayment": "Save payment method",
    "dashboard.billingCreditsInvoiceHint":
      "After Stripe confirms the setup, return here to enable auto top-up and review receipts.",
    "dashboard.billing": "Billing",
    "dashboard.billingOpsNav": "Billing Ops",
    "dashboard.billingOpsEyebrow": "Support visibility",
    "dashboard.billingOpsTitle": "Billing operations for this account",
    "dashboard.billingOpsBody":
      "Open the authenticated billing surfaces support and finance need for account investigation, budget risk review, and reconciliation.",
    "dashboard.billingOpsSnapshot": "Snapshot summary",
    "dashboard.billingOpsSnapshotRefreshed": "Billing snapshot refreshed",
    "dashboard.billingOpsWallet": "Current wallet balance",
    "dashboard.billingOpsEscalation": "Support priority",
    "dashboard.billingOpsWarnings": "Warning alerts",
    "dashboard.billingOpsWarningsBody":
      "Pollable billing risks in the investigation feed.",
    "dashboard.billingOpsFollowUpWarningsBody":
      "Support follow-up alerts out of all warning alerts in this snapshot.",
    "dashboard.billingOpsGuardrailBlocks": "Guardrail blocks",
    "dashboard.billingOpsGuardrailBlocksBody":
      "Budget, quota, rate-limit, and credit blocks recorded in Activity during the last 30 days.",
    "dashboard.billingOpsBlockedKeys": "Top blocked keys",
    "dashboard.billingOpsBlockedWorkspaces": "Top blocked workspaces",
    "dashboard.billingOpsNoBlocks": "No guardrail blocks in this window.",
    "dashboard.billingOpsRecentGuardrailBlocks":
      "Recent runtime guardrail blocks",
    "dashboard.billingOpsRecentGuardrailBlocksBody":
      "Latest rejected generations with model, provider, key, status, and evidence links.",
    "dashboard.billingOpsNoRecentBlocks":
      "No runtime guardrail rejection samples in this window.",
    "dashboard.billingOpsRecentGuardrailModel": "Model",
    "dashboard.billingOpsRecentGuardrailProvider": "Provider",
    "dashboard.billingOpsRecentGuardrailStatus": "Status",
    "dashboard.billingOpsGuardrailGeneration": "Generation",
    "dashboard.billingOpsRuntimeGuardrailCopy": "Copy ticket handoff",
    "dashboard.billingOpsRuntimeGuardrailCopied":
      "Runtime guardrail ticket handoff copied.",
    "dashboard.billingOpsKeyRisk": "Unlimited keys",
    "dashboard.billingOpsKeyRiskBody":
      "Active unlimited keys out of total keys.",
    "dashboard.billingOpsBudgetBlockedKeys": "Budget blocked keys",
    "dashboard.billingOpsBudgetBlockedKeysBody":
      "Keys currently stopped because their monthly budget is exhausted.",
    "dashboard.billingOpsBudgetBlockedKeysListBody":
      "Open the affected key row to raise the budget, rotate traffic, or disable the key intentionally.",
    "dashboard.billingOpsNoBudgetBlockedKeys":
      "No active key is currently blocked by its budget.",
    "dashboard.billingOpsEvidence": "Ledger / receipts",
    "dashboard.billingOpsEvidenceBody":
      "Recent accounting evidence included in the snapshot.",
    "dashboard.billingOpsReceiptEvidence": "Receipt evidence",
    "dashboard.billingOpsReceiptEvidenceBody":
      "Receipts needing support review out of recent receipt evidence.",
    "dashboard.billingOpsReceiptQueues": "Receipt queues",
    "dashboard.billingOpsReceiptQueuesBody":
      "Jump into filtered receipt evidence queues by status or support action.",
    "dashboard.billingOpsReceiptQueueCopy": "Copy receipt queue summary",
    "dashboard.billingOpsReceiptQueueCopied": "Receipt queue summary copied.",
    "dashboard.billingOpsReceiptQueueCsv": "CSV",
    "dashboard.billingOpsReceiptQueueJson": "JSON",
    "dashboard.billingOpsReceiptQueueReport": "Report",
    "dashboard.billingOpsAutoTopUpPaymentBody":
      "Saved payment method state used by off-session recovery.",
    "dashboard.billingOpsReportTitle": "Copy support report",
    "dashboard.billingOpsReportBody":
      "Generate a compact handoff from the current billing snapshot so support can paste wallet, usage, key-risk, alert, ledger, receipt, and follow-up context into a ticket.",
    "dashboard.billingOpsReportCopy": "Copy support report",
    "dashboard.billingOpsReportCopied": "Support report copied.",
    "dashboard.billingOpsReportCopyFailed": "Copy failed.",
    "dashboard.billingOpsKeyRemediationTitle": "Key remediation dry-run",
    "dashboard.billingOpsKeyRemediationBody":
      "Review the operator package, evidence links, and proposed budget or rate-limit patches before applying them to risky keys.",
    "dashboard.billingOpsKeyRemediationEndpoint": "Endpoint",
    "dashboard.billingOpsKeyRemediationPreview": "Run dry-run preview",
    "dashboard.billingOpsKeyRemediationPreviewLoading": "Previewing...",
    "dashboard.billingOpsKeyRemediationPreviewReady": "Dry-run preview loaded.",
    "dashboard.billingOpsKeyRemediationCopy": "Copy remediation dry-run",
    "dashboard.billingOpsKeyRemediationCopied": "Remediation dry-run copied.",
    "dashboard.billingOpsKeyRemediationCopyApply":
      "Copy reviewed apply command",
    "dashboard.billingOpsKeyRemediationApplyCopied":
      "Reviewed apply command copied.",
    "dashboard.billingOpsKeyRemediationApprovalMissing":
      "Add an approval reviewer and approval note before copying the apply command.",
    "dashboard.billingOpsKeyRemediationApplyNote":
      "The copied apply command includes dry_run=false and operator_approval, so it can pass the server-side approval gate after review.",
    "dashboard.billingOpsKeyRemediationApprovalHint":
      "Reviewer, approved_at, approval_note, and approved_patch_ids are required for any real apply.",
    "dashboard.billingOpsKeyRemediationReviewHint":
      "Preview results link back to Review key controls for each matching key.",
    "dashboard.billingOpsKeyRemediationApprovalTitle":
      "Operator approval package",
    "dashboard.billingOpsKeyRemediationApprovalBody":
      "Fill these fields after reviewing the dry-run results. The copied apply command includes the approval object and every reviewed patch id.",
    "dashboard.billingOpsKeyRemediationApprovalPatchIds": "Approved patch IDs",
    "dashboard.billingOpsKeyRemediationApprovalStatus": "Approval status",
    "dashboard.billingOpsKeyRemediationApprovalReady": "Ready to copy",
    "dashboard.billingOpsKeyRemediationApprovalIncomplete":
      "Reviewer and note required",
    "dashboard.billingOpsKeyRemediationApprovalReviewer": "Reviewer",
    "dashboard.billingOpsKeyRemediationApprovalReviewerPlaceholder":
      "support-operator@example.com",
    "dashboard.billingOpsKeyRemediationApprovalApprovedAt": "Approved at",
    "dashboard.billingOpsKeyRemediationApprovalNote": "Approval note",
    "dashboard.billingOpsKeyRemediationApprovalNotePlaceholder":
      "Why this budget or rate-limit patch is safe to apply.",
    "dashboard.billingOpsKeyRemediationRequested": "Requested",
    "dashboard.billingOpsKeyRemediationSkipped": "Skipped",
    "dashboard.billingOpsKeyRemediationDryRun": "Dry-run",
    "dashboard.billingOpsKeyRemediationBudget": "Budget",
    "dashboard.billingOpsKeyRemediationRpm": "RPM",
    "dashboard.billingOpsKeyRemediationNoPatch": "No patch available",
    "dashboard.billingOpsKeyRemediationReviewKey": "Review key controls",
    "dashboard.billingOpsKeyRemediationActivity": "Activity evidence",
    "dashboard.billingOpsKeyRemediationAudit": "Audit evidence",
    "dashboard.billingOpsKeyRemediationAuditEvidence": "Apply audit evidence",
    "dashboard.billingOpsKeyRemediationGuardrails": "Guardrails queue",
    "dashboard.billingOpsKeyRemediationActivityQueue": "Activity queue",
    "dashboard.billingOpsKeyRemediationSupportReport": "Support report",
    "dashboard.billingOpsKeyRemediationPlan": "Plan JSON",
    "dashboard.billingOpsKeyRemediationNextInput": "Automation next input",
    "dashboard.billingOpsKeyRemediationNextInputPanel": "Automation next input",
    "dashboard.billingOpsKeyRemediationNextInputPanelBody":
      "Machine-consumable heartbeat package that should drive the next commercial remediation slice, not just a checklist.",
    "dashboard.billingOpsKeyRemediationWorkMode": "Work mode",
    "dashboard.billingOpsKeyRemediationMinimumItems": "Minimum items",
    "dashboard.billingOpsKeyRemediationPriority": "Priority",
    "dashboard.billingOpsKeyRemediationNextEntrypoint": "Next entrypoint",
    "dashboard.billingOpsKeyRemediationCopyNextInput": "Copy next input JSON",
    "dashboard.billingOpsKeyRemediationNextInputCopied":
      "Automation next input copied.",
    "dashboard.billingOpsKeyRemediationAuditHistoryTitle":
      "Recent apply evidence",
    "dashboard.billingOpsKeyRemediationAuditHistoryBody":
      "Load the latest key-remediation apply audit events before the next automation window chooses another patch slice.",
    "dashboard.billingOpsKeyRemediationAuditHistoryLoad": "Load apply evidence",
    "dashboard.billingOpsKeyRemediationAuditHistoryLoading": "Loading...",
    "dashboard.billingOpsKeyRemediationAuditHistoryApi": "Audit API",
    "dashboard.billingOpsKeyRemediationAuditHistoryCopyNextInput":
      "Copy audit next input",
    "dashboard.billingOpsKeyRemediationAuditEvidenceLoaded":
      "Apply audit evidence loaded.",
    "dashboard.billingOpsKeyRemediationAuditNextInputCopied":
      "Audit next input copied.",
    "dashboard.billingOpsKeyRemediationAuditReturned": "Returned",
    "dashboard.billingOpsKeyRemediationAuditTotal": "Total apply events",
    "dashboard.billingOpsKeyRemediationReceiptApproved": "Approved receipts",
    "dashboard.billingOpsKeyRemediationReceiptMissing":
      "Missing approval receipts",
    "dashboard.billingOpsKeyRemediationReceiptPatchIds": "Approved patch ids",
    "dashboard.billingOpsKeyRemediationReceiptAppliedControls":
      "Applied controls",
    "dashboard.billingOpsKeyRemediationAuditHistoryEmpty":
      "No apply events yet",
    "dashboard.billingOpsKeyRemediationAuditHistoryEmptyBody":
      "Run a reviewed apply after dry-run approval, then reload this panel for evidence.",
    "dashboard.billingOpsKeyAutomationManifest": "Automation manifest",
    "dashboard.billingOpsKeyAutomationRunbook": "Automation runbook",
    "dashboard.billingOpsKeyTicketDraft": "Ticket draft",
    "dashboard.billingOpsKeyAutomationHandoffCopy":
      "Copy key automation handoff",
    "dashboard.billingOpsKeyAutomationHandoffCopied":
      "Key automation handoff copied.",
    "dashboard.billingOpsKeyRemediationPrefill": "Prefill controls",
    "dashboard.billingOpsKeyRemediationPrefilled":
      "Patch values filled locally. Review the key row and click Save controls to apply.",
    "dashboard.billingOpsKeyRemediationPrefillAll": "Prefill all patches",
    "dashboard.billingOpsKeyRemediationPrefilledAll":
      "All available dry-run patch values filled locally. Review each highlighted key row and click Save controls to apply.",
    "dashboard.billingOpsKeyRemediationPendingTitle":
      "Pending remediation patch",
    "dashboard.billingOpsKeyRemediationPendingBody":
      "Dry-run values are filled in this row but are not saved yet.",
    "dashboard.billingOpsFollowUpReasons": "Follow-up reasons",
    "dashboard.billingOpsFollowUpReasonsBody":
      "Support follow-up alerts grouped by reason code, with direct filtered queue links.",
    "dashboard.billingOpsNoFollowUpReasons":
      "No support follow-up reason codes in this snapshot.",
    "dashboard.billingOpsSupportActions": "Support actions",
    "dashboard.billingOpsSupportActionsBody":
      "Support follow-up alerts grouped by machine-readable action for triage queues.",
    "dashboard.billingOpsNoSupportActions":
      "No support follow-up actions in this snapshot.",
    "dashboard.billingOpsPaidUsageQueues": "Paid usage queues",
    "dashboard.billingOpsPaidUsageQueuesBody":
      "Persistent support entry points for the three paid-usage blockers that can prevent credit purchases or off-session recovery.",
    "dashboard.billingOpsPaidUsageActiveQueue": "Active paid usage queue",
    "dashboard.billingOpsPaidUsageActiveQueueBody":
      "This snapshot is filtered to one paid usage blocker; use these links to continue the same queue context.",
    "dashboard.billingOpsPaidUsageAllQueues": "All paid usage queues",
    "dashboard.billingOpsPaidUsageAllQueuesBody":
      "No paid usage action filter is selected; this context aggregates all paid usage support queues.",
    "dashboard.billingOpsPaidUsageQueueAction": "Action",
    "dashboard.billingOpsPaidUsageQueueCount": "Open alerts",
    "dashboard.billingOpsPaidUsageQueueReason": "Reason",
    "dashboard.billingOpsPaidUsageConfigureStripe": "Stripe checkout setup",
    "dashboard.billingOpsPaidUsageConfigureStripeBody":
      "Use when this environment cannot start paid credit purchases because Stripe Checkout is not configured.",
    "dashboard.billingOpsPaidUsageCustomer": "Stripe customer creation",
    "dashboard.billingOpsPaidUsageCustomerBody":
      "Use when this account still needs a Stripe customer record created through checkout or top-up.",
    "dashboard.billingOpsPaidUsagePaymentMethod": "Payment method setup",
    "dashboard.billingOpsPaidUsagePaymentMethodBody":
      "Use when this account cannot rely on paid usage recovery because no saved Stripe payment method exists.",
    "dashboard.billingSupportAction.configure_auto_top_up":
      "Configure auto top-up",
    "dashboard.billingSupportAction.configure_stripe": "Review Stripe setup",
    "dashboard.billingSupportAction.monitor_balance": "Review wallet balance",
    "dashboard.billingSupportAction.retry_auto_top_up": "Retry auto top-up",
    "dashboard.billingSupportAction.review_billing_guardrails":
      "Review spend guardrails",
    "dashboard.billingSupportAction.review_budget": "Review budgets",
    "dashboard.billingSupportAction.review_guardrail_activity":
      "Review guardrail activity",
    "dashboard.billingSupportAction.review_limit": "Review limits",
    "dashboard.billingSupportAction.review_payment_failure":
      "Review payment method",
    "dashboard.billingSupportAction.review_paid_usage_support_queues":
      "Review paid usage queues",
    "dashboard.billingSupportAction.review_recent_top_up":
      "Review recent top-up",
    "dashboard.billingSupportAction.setup_payment_method":
      "Set up payment method",
    "dashboard.billingSupportAction.top_up_credits": "Top up credits",
    "dashboard.billingOpsNextActions": "Next actions",
    "dashboard.billingOpsNextActionsBody":
      "Prioritized support actions derived from the current billing alert snapshot.",
    "dashboard.billingOpsAlertQueue": "Action queue",
    "dashboard.billingOpsAlertQueueBody":
      "The latest warning alerts from the investigation feed, with direct links to the affected control surface.",
    "dashboard.billingOpsAlertQueueCount": "Follow-up / warnings",
    "dashboard.billingOpsAlertQueuePageInfo": "Queue page",
    "dashboard.billingOpsAlertQueueCopy": "Copy queue summary",
    "dashboard.billingOpsAlertQueueCopied": "Queue summary copied.",
    "dashboard.billingOpsAlertQueueCsv": "Download CSV",
    "dashboard.billingOpsAlertQueuePrevious": "Previous page",
    "dashboard.billingOpsAlertQueueNext": "Next page",
    "dashboard.billingOpsNoAlerts":
      "No warning alerts in this investigation snapshot.",
    "dashboard.billingOpsAlertAction": "Action",
    "dashboard.billingOpsAlertOpen": "Open",
    "dashboard.billingOpsAlertApi": "API",
    "dashboard.billingOpsAlertActivity": "Activity",
    "dashboard.billingOpsConsole": "Billing console",
    "dashboard.billingOpsConsoleBody":
      "Inspect wallet balance, top-up controls, receipts, guardrails, attribution, and export filters.",
    "dashboard.billingOpsConsoleLabel": "Console",
    "dashboard.billingOpsInvestigation": "Investigation API",
    "dashboard.billingOpsInvestigationBody":
      "Open one account snapshot with wallet state, warning alerts, key risk, recent ledger rows, and receipts.",
    "dashboard.billingOpsInvestigationLabel": "Snapshot",
    "dashboard.billingOpsFollowUp": "Follow-up queue",
    "dashboard.billingOpsFollowUpBody":
      "Open the billing investigation snapshot filtered to accounts that need support follow-up.",
    "dashboard.billingOpsFollowUpLabel": "Queue",
    "dashboard.billingOpsInvestigationReport": "Investigation report",
    "dashboard.billingOpsInvestigationReportBody":
      "Download a ticket-ready Markdown report for the current billing follow-up queue.",
    "dashboard.billingOpsInvestigationReportLabel": "Markdown",
    "dashboard.billingOpsLedger": "Ledger API",
    "dashboard.billingOpsLedgerBody":
      "List wallet-impacting ledger events with pagination, type filters, date windows, and Stripe references.",
    "dashboard.billingOpsLedgerLabel": "Ledger",
    "dashboard.billingOpsLedgerCsv": "Ledger CSV",
    "dashboard.billingOpsLedgerCsvBody":
      "Download wallet-impacting ledger events as a spreadsheet-ready CSV attachment.",
    "dashboard.billingOpsLedgerCsvLabel": "CSV",
    "dashboard.billingOpsLedgerReport": "Ledger report",
    "dashboard.billingOpsLedgerReportBody":
      "Open a Markdown handoff for ledger, receipt, and support-action reconciliation.",
    "dashboard.billingOpsLedgerReportLabel": "Markdown",
    "dashboard.billingOpsReceipts": "Receipts API",
    "dashboard.billingOpsReceiptsBody":
      "Review customer-facing receipts and invoice references derived from wallet ledger entries.",
    "dashboard.billingOpsReceiptsLabel": "Receipts",
    "dashboard.billingOpsReceiptsCsv": "Receipts CSV",
    "dashboard.billingOpsReceiptsCsvBody":
      "Download receipt and invoice history as a spreadsheet-ready CSV attachment.",
    "dashboard.billingOpsReceiptsCsvLabel": "CSV",
    "dashboard.billingOpsReceiptsReport": "Receipts report",
    "dashboard.billingOpsReceiptsReportBody":
      "Open a Markdown handoff focused on receipt evidence and reconciliation actions.",
    "dashboard.billingOpsReceiptsReportLabel": "Markdown",
    "dashboard.billingOpsGuardrails": "Guardrails API",
    "dashboard.billingOpsGuardrailsBody":
      "Check low balance, auto top-up, wallet runway, API key budgets, and per-key quota risk.",
    "dashboard.billingOpsGuardrailsLabel": "Risk",
    "dashboard.billingOpsAlerts": "Alerts API",
    "dashboard.billingOpsAlertsBody":
      "Fetch pollable warning and info alerts for support queues and future notification workers.",
    "dashboard.billingOpsAlertsLabel": "Alerts",
    "dashboard.billingOpsAlertsCsv": "Alerts CSV",
    "dashboard.billingOpsAlertsCsvBody":
      "Download the current warning follow-up alert queue as a spreadsheet-ready CSV attachment.",
    "dashboard.billingOpsAlertsCsvLabel": "CSV",
    "dashboard.billingOpsAlertsReport": "Alerts report",
    "dashboard.billingOpsAlertsReportBody":
      "Open a Markdown handoff for warning follow-up alerts with support action filters preserved.",
    "dashboard.billingOpsAlertsReportLabel": "Markdown",
    "dashboard.billingOpsExport": "Billing export",
    "dashboard.billingOpsExportBody":
      "Download a JSON billing export scoped by ledger type and period for finance reconciliation.",
    "dashboard.billingOpsExportLabel": "Export",
    "dashboard.billingOpsExportCsv": "Billing CSV export",
    "dashboard.billingOpsExportCsvBody":
      "Download the full wallet ledger as a spreadsheet-ready CSV for finance reconciliation.",
    "dashboard.billingOpsExportCsvLabel": "CSV",
    "dashboard.billingCheckoutRecoveryBody":
      "If checkout cannot start, use the status, receipt, and ledger links here to debug the billing setup without leaving Dashboard.",
    "dashboard.topModels": "Top Models",
    "dashboard.presetsTitle": "Reusable request presets",
    "dashboard.presetsBody":
      "Review presets created through the OpenRouter-compatible management API. Presets store safe reusable settings and system instructions, not one-off user messages.",
    "dashboard.presetsEmpty":
      "No presets yet. Create one with a management API key from Docs or Examples.",
    "dashboard.presetConfigFields": "Config fields",
    "dashboard.presetNoConfigFields": "No reusable config fields stored",
    "dashboard.presetStatusFilter": "Status",
    "dashboard.presetStatusAll": "All",
    "dashboard.presetStatusActive": "Active",
    "dashboard.presetStatusDisabled": "Disabled",
    "dashboard.presetStatusArchived": "Archived",
    "dashboard.presetSearch": "Search",
    "dashboard.presetSearchPlaceholder": "Name or slug",
    "dashboard.presetSaveButton": "Save Preset",
    "dashboard.presetSlugRequired": "Enter a name or slug for this preset.",
    "dashboard.presetCreateFailed": "Could not create preset. Please try again.",
    "dashboard.saving": "Saving…",
    "dashboard.cancel": "Cancel",
    "dashboard.selectPreset": "Select preset",
    "dashboard.selectVisiblePresets": "Select visible",
    "dashboard.clearPresetSelection": "Clear selection",
    "dashboard.archiveSelectedPresets": "Archive selected",
    "dashboard.presetVersionHistory": "Version history",
    "dashboard.presetCurrentVersion": "current",
    "dashboard.presetDetails": "Details",
    "dashboard.presetDetailBody":
      "Inspect the stored reusable configuration and immutable version history for this preset.",
    "dashboard.presetMakeCurrent": "Make current",
    "dashboard.presetNoSystemPrompt": "No reusable system prompt stored.",
    "dashboard.presetSystemPrompt": "Reusable system prompt",
    "dashboard.presetVersionsTitle": "Stored versions",
    "dashboard.presetVersionsBody":
      "Versions are append-only snapshots created from compatible preset management requests.",
    "dashboard.presetAuditTitle": "Audit trail",
    "dashboard.presetAuditBody":
      "Recent lifecycle events for this preset, including API-key-created versions and dashboard changes.",
    "dashboard.presetAuditPaged":
      "Audit events are loaded in pages so long-running presets stay fast to review.",
    "dashboard.presetAuditActionFilter": "Action",
    "dashboard.presetAuditEmpty": "No audit events recorded yet.",
    "dashboard.loadMoreAuditEvents": "Load more audit events",
    "dashboard.archivePreset": "Archive",
    "dashboard.disablePreset": "Disable",
    "dashboard.enablePreset": "Enable",
    "dashboard.updated": "Updated",
    "dashboard.loading": "Loading",
    "dashboard.search": "Search",
    "dashboard.nextPage": "Next",
    "dashboard.previousPage": "Previous",
    "dashboard.signedInAs": "Signed in as",
    "dashboard.gatewayCatalog": "Gateway catalog",
    "dashboard.modelDiscoveryBody":
      "Search OpenRouter-style model metadata, compare price and context, then hand the selected model to Playground or a new API key.",
    "dashboard.modelDiscoverySearch": "Search models",
    "dashboard.modelDiscoverySearchPlaceholder":
      "Search model, provider, parameter...",
    "dashboard.modelDiscoveryProvider": "Provider",
    "dashboard.modelDiscoveryAllProviders": "All providers",
    "dashboard.modelDiscoveryCapability": "Capability",
    "dashboard.modelDiscoveryAllCapabilities": "All capabilities",
    "dashboard.modelDiscoveryMaxOutputPrice": "Max output price",
    "dashboard.modelDiscoveryMaxOutputPricePlaceholder": "Max output $/M",
    "dashboard.modelDiscoveryMinContext": "Minimum context",
    "dashboard.modelDiscoveryMinContextPlaceholder": "Min context tokens",
    "dashboard.modelDiscoveryMatches": "Matches",
    "dashboard.modelDiscoveryProviders": "Providers",
    "dashboard.modelDiscoveryCheapestOutput": "Cheapest output",
    "dashboard.modelDiscoveryLargestContext": "Largest context",
    "dashboard.modelDiscoveryNoMatches": "No matching models",
    "dashboard.modelDiscoverySelected": "Selected model",
    "dashboard.modelDiscoveryInput": "input",
    "dashboard.modelDiscoveryOutput": "output",
    "dashboard.modelDiscoveryContext": "context",
    "dashboard.modelDiscoveryFallback": "fallback",
    "dashboard.modelDiscoveryOpenPlayground": "Open Playground",
    "dashboard.modelDiscoveryDetails": "Model details",
    "dashboard.modelDiscoveryUseForKey": "Use for new key",
    "dashboard.modelDiscoverySelect": "Select",
    "dashboard.modelDiscoveryNoExtraParameters": "no extra parameters",
    "dashboard.multiModelQuickstartEyebrow": "First model choices",
    "dashboard.multiModelQuickstartTitle": "Try a model with a scoped key",
    "dashboard.multiModelQuickstartBody":
      "Pick a model, create a key limited to that model, then open Playground and run the prepared request.",
    "dashboard.multiModelQuickstartCreateKey": "Create scoped key",
    "dashboard.multiModelQuickstartOpenPlayground": "Open Playground",
    "dashboard.multiModelQuickstartCopyRequest": "Copy request body",
    "dashboard.multiModelQuickstartCopied": "Request body copied for",
    "dashboard.multiModelQuickstartCopyFailed": "Could not copy request body.",
    "dashboard.multiModelQuickstartScopedKeyNotice":
      "Scoped key flow selected for",
    "dashboard.scopeRepairRetryVerificationEyebrow": "Scope repair retry",
    "dashboard.scopeRepairRetryVerificationTitle":
      "Verify the repaired key works in Playground",
    "dashboard.scopeRepairRetryVerificationBody":
      "After a model_not_allowed recovery, return to Playground, run the same model again, then copy the first-success support handoff with scope repair source evidence.",
    "dashboard.scopeRepairRetryVerificationHref": "Return href",
    "dashboard.scopeRepairRetryVerificationCopy": "Copy object",
    "dashboard.scopeRepairRetryVerificationSelectors": "Required selectors",
    "dashboard.scopeRepairRetryVerificationFields": "Required evidence fields",
    "dashboard.secondModelSuccessVerificationEyebrow": "Second model contract",
    "dashboard.secondModelSuccessVerificationTitle":
      "Verify multi-model success",
    "dashboard.secondModelSuccessVerificationBody":
      "After the next-model scoped key opens Playground, the success handoff must mark source.second_model_handoff and return exact Activity/Billing evidence links.",
    "dashboard.secondModelSuccessVerificationHref": "Playground handoff",
    "dashboard.secondModelSuccessVerificationCopy": "Copy object",
    "dashboard.secondModelSuccessVerificationDashboardSelectors":
      "Required Dashboard selectors",
    "dashboard.secondModelSuccessVerificationPlaygroundSelectors":
      "Required Playground selectors",
    "dashboard.secondModelSuccessVerificationFields":
      "Required evidence fields",
    "dashboard.playgroundFirstSuccessEyebrow": "Latest Playground success",
    "dashboard.playgroundFirstSuccessTitle": "Your model request is working",
    "dashboard.playgroundFirstSuccessBody":
      "This local browser record is written after Playground returns a successful /v1/chat/completions response. It never stores the API key or raw prompt.",
    "dashboard.chatFirstSuccessEyebrow": "Latest Chat success",
    "dashboard.chatFirstSuccessTitle": "Chat is using your gateway key",
    "dashboard.chatFirstSuccessBody":
      "This browser record is written after Chat returns a successful /v1/chat/completions response with a WheelRouter platform key. It keeps the key and prompt out of the evidence packet.",
    "dashboard.chatFirstSuccessModel": "Model",
    "dashboard.chatFirstSuccessResponse": "Response",
    "dashboard.chatFirstSuccessUsage": "Usage",
    "dashboard.chatFirstSuccessUsagePresent": "Usage included",
    "dashboard.chatFirstSuccessUsagePending": "Usage pending",
    "dashboard.chatFirstSuccessSavedAt": "Saved",
    "dashboard.chatFirstSuccessOpenPlayground": "Open Playground",
    "dashboard.chatFirstSuccessOpenChat": "Open Chat",
    "dashboard.chatFirstSuccessCopyEvidence": "Copy Chat evidence",
    "dashboard.chatFirstSuccessEvidenceCopied":
      "Chat first-success evidence copied",
    "dashboard.chatFirstSuccessEvidenceCopyFailed":
      "Could not copy Chat evidence",
    "dashboard.chatFirstSuccessCopyMissing":
      "No Chat first-success evidence is available yet",
    "dashboard.playgroundFirstSuccessModel": "Model",
    "dashboard.playgroundFirstSuccessGeneration": "Generation",
    "dashboard.playgroundFirstSuccessProvider": "Provider",
    "dashboard.playgroundFirstSuccessSource": "Source",
    "dashboard.playgroundFirstSuccessFirstRun": "First run",
    "dashboard.playgroundFirstSuccessSecondModel": "Second model smoke",
    "dashboard.playgroundFirstSuccessScopeRepair": "Scope repair retry",
    "dashboard.playgroundFirstSuccessCost": "Estimated cost",
    "dashboard.playgroundFirstSuccessSavedAt": "Saved",
    "dashboard.playgroundFirstSuccessOpenActivity": "Open activity",
    "dashboard.playgroundFirstSuccessOpenCredits": "Open credits",
    "dashboard.playgroundFirstSuccessOpenKeys": "Open keys",
    "dashboard.playgroundFirstSuccessVerificationEyebrow":
      "Post-success checks",
    "dashboard.playgroundFirstSuccessUsageVerified": "Usage activity found",
    "dashboard.playgroundFirstSuccessUsagePending":
      "Waiting for usage activity",
    "dashboard.playgroundFirstSuccessUsageVerifiedBody":
      "Dashboard matched this Playground generation to a server usage event, so the first call can be audited after the browser success.",
    "dashboard.playgroundFirstSuccessUsagePendingBody":
      "Run the request again or refresh after the local server writes usage activity. The support links stay ready for review.",
    "dashboard.playgroundFirstSuccessUsageStatus": "Usage",
    "dashboard.playgroundFirstSuccessLedgerStatus": "Credits",
    "dashboard.playgroundFirstSuccessNextStep": "Next step",
    "dashboard.playgroundFirstSuccessUsageNeedsRefresh":
      "No matching usage row yet",
    "dashboard.playgroundFirstSuccessLedgerReview": "Review wallet ledger",
    "dashboard.playgroundFirstSuccessNextStepExplore": "Try another model",
    "dashboard.playgroundFirstSuccessNextStepRun": "Run from Playground",
    "dashboard.playgroundFirstSuccessNextActionsEyebrow": "Keep going",
    "dashboard.playgroundFirstSuccessNextActionsTitle":
      "Use the gateway beyond the first call",
    "dashboard.playgroundFirstSuccessNextActionsBody":
      "Copy the generation id for support, keep testing the same model, or try the next recommended model with a scoped key.",
    "dashboard.playgroundFirstSuccessNextActionsSingleModelBody":
      "Copy the generation id for support, keep testing the same model, or adjust the API key before the next run.",
    "dashboard.playgroundFirstSuccessCopyGeneration": "Copy generation",
    "dashboard.playgroundFirstSuccessCopyGenerationMissing":
      "No generation id is available yet.",
    "dashboard.playgroundFirstSuccessGenerationCopied": "Copied generation",
    "dashboard.playgroundFirstSuccessGenerationCopyFailed":
      "Could not copy generation id.",
    "dashboard.playgroundFirstSuccessContinuePlayground":
      "Continue in Playground",
    "dashboard.playgroundFirstSuccessTryNextModel": "Try next model",
    "dashboard.playgroundFirstSuccessCreateNextScopedKey": "Create scoped key",
    "dashboard.playgroundFirstSuccessCopyNextPreflight": "Copy next-model plan",
    "dashboard.playgroundFirstSuccessNextPreflightCopied":
      "Copied next-model preflight.",
    "dashboard.playgroundFirstSuccessNextPreflightCopyFailed":
      "Could not copy next-model preflight.",
    "dashboard.playgroundFirstSuccessNextReadinessModel": "Next model",
    "dashboard.playgroundFirstSuccessNextReadinessCost": "Estimated run",
    "dashboard.playgroundFirstSuccessNextReadinessKey": "Key scope",
    "dashboard.playgroundFirstSuccessNextReadinessUnknown": "Recommended model",
    "dashboard.playgroundFirstSuccessNextReadinessCostUnknown":
      "Price not available",
    "dashboard.playgroundFirstSuccessNextReadinessWalletCovers":
      "wallet covers this smoke",
    "dashboard.playgroundFirstSuccessNextReadinessWalletLow":
      "add credits before retrying",
    "dashboard.playgroundFirstSuccessNextReadinessKeyAllowed":
      "Allowed by active key",
    "dashboard.playgroundFirstSuccessNextReadinessCreateScoped":
      "Create a scoped key before trying this model",
    "dashboard.playgroundFirstSuccessNextReadinessNoActiveKey":
      "Create an API key before trying this model",
    "dashboard.playgroundFirstSuccessNextReadinessSingleModel":
      "Continue with the current model or adjust key scope",
    "dashboard.multiModelReadinessEyebrow": "Multi-model readiness",
    "dashboard.multiModelReadinessNoModelTitle": "No model verified yet",
    "dashboard.multiModelReadinessNoModelBody":
      "Create a key and run the first Playground request before comparing models.",
    "dashboard.multiModelReadinessSinglePendingTitle":
      "First model is waiting on usage evidence",
    "dashboard.multiModelReadinessSinglePendingBody":
      "The browser success exists, but Dashboard has not matched server usage for the generation yet.",
    "dashboard.multiModelReadinessSingleBillingPendingTitle":
      "First model usage is found; billing evidence is pending",
    "dashboard.multiModelReadinessSingleBillingPendingBody":
      "Usage activity is available. Review the Credits ledger before treating the first model as fully billable evidence.",
    "dashboard.multiModelReadinessSingleVerifiedTitle":
      "One model is fully verified",
    "dashboard.multiModelReadinessSingleVerifiedBody":
      "The first model has browser success, usage activity, and wallet ledger evidence. Try the next scoped model when ready.",
    "dashboard.multiModelReadinessSecondPendingTitle":
      "Second model ran in the browser; usage is pending",
    "dashboard.multiModelReadinessSecondPendingBody":
      "The second-model handoff succeeded locally. Refresh after the server writes matching usage activity.",
    "dashboard.multiModelReadinessSecondBillingPendingTitle":
      "Two models have usage; billing evidence is pending",
    "dashboard.multiModelReadinessSecondBillingPendingBody":
      "The second model has matching usage activity. Review the Credits ledger before marking the multi-model loop complete.",
    "dashboard.multiModelReadinessMultiVerifiedTitle":
      "Two models are verified",
    "dashboard.multiModelReadinessMultiVerifiedBody":
      "The gateway has proven multi-model usage with browser success, usage activity, and wallet evidence.",
    "dashboard.multiModelReadinessVerifiedModels": "Verified models",
    "dashboard.multiModelReadinessModelTarget": "model target",
    "dashboard.multiModelReadinessLatestSource": "Latest source",
    "dashboard.multiModelReadinessEvidence": "Evidence",
    "dashboard.multiModelReadinessUsageAndLedger": "Usage + ledger",
    "dashboard.multiModelReadinessUsageOnly": "Usage found, ledger pending",
    "dashboard.multiModelReadinessUsagePending": "Usage pending",
    "dashboard.multiModelReadinessCopySupportHandoff": "Copy support handoff",
    "dashboard.multiModelReadinessSupportHandoffCopied":
      "Multi-model readiness support handoff copied.",
    "dashboard.multiModelReadinessSupportHandoffCopyFailed":
      "Could not copy the multi-model readiness support handoff.",
    "dashboard.playgroundSecondModelSuccessEyebrow": "Second model verified",
    "dashboard.playgroundSecondModelSuccessTitle":
      "This key has run more than one model",
    "dashboard.playgroundSecondModelSuccessBody":
      "The latest Playground success came from the second-model handoff. Use the activity and credits links to confirm the request and wallet evidence.",
    "dashboard.playgroundSecondModelSuccessModel": "Second model",
    "dashboard.playgroundSecondModelSuccessEvidence": "Evidence",
    "dashboard.playgroundSecondModelSuccessUsageMatched":
      "Usage activity matched",
    "dashboard.playgroundSecondModelSuccessUsagePending":
      "Waiting for matching usage activity",
    "dashboard.providerHealth": "24 hour health",
    "dashboard.providerRuntimeSettingsBody":
      "When Chat reports a provider runtime error, use this section to verify the server-side provider env, model-list preflight, BYOK vault state, and retry path without exposing raw secrets.",
    "dashboard.providerRuntimeProviders": "Providers",
    "dashboard.providerRuntimeProvidersBody":
      "Model providers in the gateway catalog",
    "dashboard.providerRuntimeTraffic": "Recent traffic",
    "dashboard.providerRuntimeTrafficBody":
      "Providers with account traffic in the last 24 hours",
    "dashboard.providerRuntimeByok": "BYOK keys",
    "dashboard.providerRuntimeByokBody":
      "Active saved provider credentials in the vault",
    "dashboard.providerRuntimeBlocked": "Needs review",
    "dashboard.providerRuntimeBlockedBody":
      "Providers with degraded or slow 24h health",
    "dashboard.providerChannelOperatorEyebrow": "Channel operations",
    "dashboard.providerChannelOperatorTitle": "Provider channel controller",
    "dashboard.providerChannelOperatorBody":
      "Review channel health, routing priority, weight, and availability without exposing provider credentials.",
    "dashboard.providerChannelOperatorAccessNote":
      "Access requires an active management key for this account. Keys are never entered or displayed here.",
    "dashboard.providerChannelLoading": "Loading provider channels…",
    "dashboard.providerChannelLoadFailed": "Could not load provider channels.",
    "dashboard.providerChannelRetry": "Retry",
    "dashboard.providerChannelUpdateFailed": "Could not update the provider channel.",
    "dashboard.providerChannelUpdateSucceeded": "Provider channel updated.",
    "dashboard.providerChannelActions": "Actions",
    "dashboard.providerChannelChannel": "Channel",
    "dashboard.providerChannelCredentialConfigured": "Configured",
    "dashboard.providerChannelCredentialMissing": "Missing",
    "dashboard.providerChannelCredentials": "Credential",
    "dashboard.providerChannelDataPolicy": "Data policy",
    "dashboard.providerChannelDisable": "Disable",
    "dashboard.providerChannelDisabled": "Disabled",
    "dashboard.providerChannelDegraded": "Degraded",
    "dashboard.providerChannelEmpty": "No provider channels are configured.",
    "dashboard.providerChannelEnable": "Enable",
    "dashboard.providerChannelEnabled": "Enabled",
    "dashboard.providerChannelFailures": "failures",
    "dashboard.providerChannelFeatures": "Features",
    "dashboard.providerChannelHealth": "Health",
    "dashboard.providerChannelPriority": "Priority",
    "dashboard.providerChannelRecoveryDue": "Recovery due",
    "dashboard.providerChannelRecoveryNotRequired": "Recovery not required",
    "dashboard.providerChannelRecoveryScheduled": "Recovery scheduled for",
    "dashboard.providerChannelSaveRouting": "Save routing",
    "dashboard.providerChannelStreaming": "Streaming",
    "dashboard.providerChannelStructuredOutputs": "Structured outputs",
    "dashboard.providerChannelTableLabel": "Provider channel operations",
    "dashboard.providerChannelTools": "Tools",
    "dashboard.providerChannelWeight": "Weight",
    "dashboard.providerRuntimeChecklistEyebrow": "Chat repair target",
    "dashboard.providerRuntimeChecklistTitle":
      "Provider runtime setup checklist",
    "dashboard.providerRuntimeChecklistBody":
      "Chat uses WheelRouter platform keys in the browser and server-side provider credentials at runtime. Raw OpenAI or provider tokens belong in provider runtime configuration, not in the Chat key field.",
    "dashboard.providerRuntimeChecklistEnv": "Set provider env",
    "dashboard.providerRuntimeChecklistEnvBody":
      "Configure the listed *_API_KEY and optional *_BASE_URL variables in the server environment or deployment settings.",
    "dashboard.providerRuntimeChecklistPreflight": "Run model-list preflight",
    "dashboard.providerRuntimeChecklistPreflightBody":
      "Open the preflight link for the selected provider and model to verify credentials, base URL, latency, HTTP status, and blocker code.",
    "dashboard.providerRuntimeChecklistRetry": "Retry Chat",
    "dashboard.providerRuntimeChecklistRetryBody":
      "After the provider runtime is ready, return to Chat and retry the same first request with the WheelRouter sk-agw platform key.",
    "dashboard.providerRuntimeModels": "models",
    "dashboard.providerRuntimeRequests": "requests",
    "dashboard.providerRuntimeErrors": "errors",
    "dashboard.providerRuntimeKeyEnv": "Key env",
    "dashboard.providerRuntimeBaseUrl": "Base URL",
    "dashboard.providerRuntimeByokVault": "BYOK vault",
    "dashboard.providerRuntimeSampleModel": "Preflight model",
    "dashboard.providerRuntimeOpenPreflight": "Open preflight",
    "dashboard.providerRuntimeOpenPlayground": "Open Playground",
    "dashboard.topModels30d": "Top models, 30 days",
    "dashboard.recentRequests": "Recent requests",
    "dashboard.exportCsv": "Export CSV",
    "dashboard.createKey": "Create key",
    "dashboard.createKeyCreating": "Creating...",
    "dashboard.apiKeyGetStartedBody":
      "Create a platform key here. It is shown once as an sk-agw secret, then you paste or hand it to Chat and Playground.",
    "dashboard.apiKeyGetStartedAction": "Get an API key",
    "dashboard.apiKeyGetStartedNotice":
      "This is the API key form. Create the key here, copy the one-time sk-agw secret, then use it in Chat or Playground.",
    "dashboard.apiKeyGetStartedStep1": "1. Create a platform key",
    "dashboard.apiKeyGetStartedStep1Body":
      "Give it a name. Leave allowed models blank for all models, or choose one model for a safer first test.",
    "dashboard.apiKeyGetStartedStep2": "2. Copy the one-time secret",
    "dashboard.apiKeyGetStartedStep2Body":
      "After creation, copy the displayed sk-agw key immediately. It is not an OpenAI key and will not be shown again.",
    "dashboard.apiKeyGetStartedStep3": "3. Use it in Chat or Playground",
    "dashboard.apiKeyGetStartedStep3Body":
      "Click the Playground handoff or paste the key into /chat. The gateway then calls the configured upstream provider for you.",
    "dashboard.apiKeyAcquisitionEyebrow": "API key guide",
    "dashboard.apiKeyAcquisitionTitle": "Where do I get my API key?",
    "dashboard.apiKeyAcquisitionBody":
      "Create a WheelRouter platform key on this page. Use the sk-agw secret shown after creation; raw OpenAI provider tokens do not authenticate to this gateway.",
    "dashboard.apiKeyAcquisitionStatus": "Status",
    "dashboard.apiKeyAcquisitionStatusReady": "Platform key exists",
    "dashboard.apiKeyAcquisitionStatusMissing": "No platform key yet",
    "dashboard.apiKeyAcquisitionActiveKeys": "Active keys",
    "dashboard.apiKeyAcquisitionNextStep": "Next step",
    "dashboard.apiKeyAcquisitionStepCreate": "Create platform key",
    "dashboard.apiKeyAcquisitionStepCopy": "Copy one-time sk-agw secret",
    "dashboard.apiKeyAcquisitionStepChat": "Open Chat with gateway key",
    "dashboard.apiKeyAcquisitionStepCreateBody":
      "Click the primary button to jump to the real create form and create a platform key.",
    "dashboard.apiKeyAcquisitionStepCopyBody":
      "Copy the secret from the success panel immediately. It is displayed only once.",
    "dashboard.apiKeyAcquisitionStepChatBody":
      "Use the handoff button to open Chat with the platform key in this browser.",
    "dashboard.apiKeyAcquisitionPrimaryCreate": "Create my API key",
    "dashboard.apiKeyAcquisitionPrimaryChat": "Open Chat",
    "dashboard.createKeySuccessNextTitle": "Your key is ready",
    "dashboard.createKeySuccessNextBody":
      "Copy this one-time sk-agw secret now, or send it directly to Chat or Playground in this browser.",
    "dashboard.createKeyCopySecret": "Copy one-time key",
    "dashboard.createKeyCopySecretCopied": "One-time key copied.",
    "dashboard.createKeyCopySecretFailed": "Could not copy the key.",
    "dashboard.createKeyOpenChatWithKey": "Open Chat with this key",
    "dashboard.createKeyOpenPlaygroundWithKey": "Open Playground with this key",
    "dashboard.createKeyChatHandoffEyebrow": "Chat handoff",
    "dashboard.createKeyChatHandoffTitle": "Ready to test in Chat",
    "dashboard.createKeyChatHandoffBody":
      "Chat uses your signed-in server session. The one-time API key is not handed to Chat or stored by Chat in the browser.",
    "dashboard.createKeyChatHandoffKey": "Platform key",
    "dashboard.createKeyChatHandoffModel": "First model",
    "dashboard.createKeyChatHandoffEndpoint": "Endpoint",
    "dashboard.createKeyChatHandoffSecurity": "Security",
    "dashboard.createKeyChatHandoffSecurityBody":
      "Chat authenticates server-side. Keep the newly created API key for external API clients or Playground.",
    "dashboard.createKeyChatHandoffPrimary": "Open Chat and send first test",
    "dashboard.createKeyChatHandoffPrompt":
      "Say hi in one short sentence and confirm this WheelRouter key can call the selected model.",
    "dashboard.createKeyFormTitle": "Create an API key",
    "dashboard.createKeyFormBody":
      "Review the defaults, optionally restrict models or spend, then create the key and run the first smoke request.",
    "dashboard.createKeyConfirmationEyebrow": "Key scope preview",
    "dashboard.createKeyConfirmationAllModels": "All models allowed",
    "dashboard.createKeyConfirmationMultipleModels": "Multiple models selected",
    "dashboard.createKeyConfirmationAllowedModels": "Allowed models",
    "dashboard.createKeyConfirmationBlankAllowed": "Blank means all models",
    "dashboard.createKeyConfirmationProvider": "Provider",
    "dashboard.createKeyConfirmationProviderVaries": "varies",
    "dashboard.createKeyConfirmationNextStep": "Next step",
    "dashboard.createKeyConfirmationNextStepBody":
      "Create the key, then use the one-time secret in Playground.",
    "dashboard.createKeyConfirmationScopedBody":
      "This key will only run the selected model, which is safer for a first test.",
    "dashboard.createKeyConfirmationAllModelsBody":
      "This key can run every available model. For first tests, choosing one recommended model is safer.",
    "dashboard.createKeyPreflightEyebrow": "Before creating",
    "dashboard.createKeyPreflightTitle": "Ready checks",
    "dashboard.createKeyPreflightName": "Name",
    "dashboard.createKeyPreflightNameMissing": "Add a recognizable key name",
    "dashboard.createKeyPreflightScope": "Model scope",
    "dashboard.createKeyPreflightScopeAllModels": "All models allowed",
    "dashboard.createKeyPreflightLimits": "Limits",
    "dashboard.createKeyPreflightLimitsDefault":
      "Default limits apply unless you add RPM or budget controls",
    "dashboard.createKeyPreflightExpiration": "Expiration",
    "dashboard.createKeyPreflightExpirationDefault": "No automatic expiration",
    "dashboard.createKeyPreflightWorkspace": "Workspace",
    "dashboard.createKeyPreflightWorkspaceDefault": "No workspace selected",
    "dashboard.createKeyTargetNotice":
      "API key creation is ready. Review the defaults, then press Create key.",
    "dashboard.createKeyRecommendedModelNotice":
      "Recommended model selected for the new API key:",
    "dashboard.createKeyNextModelNotice":
      "Preparing a scoped key for the next model:",
    "dashboard.createKeyNextModelContextEyebrow": "Next model key context",
    "dashboard.createKeyNextModelContextCost": "Estimated smoke cost",
    "dashboard.createKeyNextModelContextWallet": "Wallet",
    "dashboard.createKeyNextModelContextNext": "After creation",
    "dashboard.createKeyNextModelContextNextBody":
      "Use the one-time secret in Playground and run the same next model.",
    "dashboard.createKeyFailed": "Could not create the API key.",
    "dashboard.createKeyFailedWorkspace":
      "Could not create the API key. Check the selected workspace and try again.",
    "dashboard.createKeyRetry": "Could not create the API key. Try again.",
    "dashboard.createKeyUnexpectedResponse":
      "Could not create the API key. The server returned an unexpected response.",
    "dashboard.createKeyFailureDiagnosticBody":
      "Support diagnostic is ready with endpoint, workspace, requested controls, and retry context.",
    "dashboard.createKeyFailureDiagnosticCopy": "Copy failure report",
    "dashboard.createKeyFailureDiagnosticCopied": "Failure report copied.",
    "dashboard.createKeyFailureDiagnosticCopyFailed": "Copy failed.",
    "dashboard.createKeyFailureRetry": "Retry create key",
    "dashboard.createKeyFailureCheckReadiness": "Check readiness",
    "dashboard.createKeyFailureOpenSupport": "Open support queue",
    "dashboard.createKeyFailureSupportSubmit": "Submit to support",
    "dashboard.createKeyFailureSupportSubmitting": "Submitting...",
    "dashboard.createKeyFailureSupportSubmitted": "Support report submitted.",
    "dashboard.createKeyFailureSupportFailed":
      "Could not submit the support report.",
    "dashboard.createKeyReceiptTitle": "Key is ready to test",
    "dashboard.createKeyReceiptBody":
      "Use the one-time secret now to verify auth before leaving this page.",
    "dashboard.createKeyScopeReceiptEyebrow": "Created key scope",
    "dashboard.createKeyScopeReceiptScoped": "Scoped to selected models",
    "dashboard.createKeyScopeReceiptAllModels": "All models are allowed",
    "dashboard.createKeyScopeReceiptMode": "Mode",
    "dashboard.createKeyScopeReceiptScopedMode": "Model allowlist",
    "dashboard.createKeyScopeReceiptAllModelsMode": "No model allowlist",
    "dashboard.createKeyScopeReceiptModels": "Allowed models",
    "dashboard.createKeyScopeReceiptBlank": "Blank means all models",
    "dashboard.createKeyScopeReceiptNext": "If the first test fails",
    "dashboard.createKeyScopeReceiptScopedRecovery":
      "Check that the Playground or SDK request uses one of the allowed model ids shown here.",
    "dashboard.createKeyScopeReceiptAllModelsRecovery":
      "For safer production use, edit the key to a recommended model allowlist after the first test.",
    "dashboard.createKeyNextModelReceiptEyebrow": "Next model scoped key ready",
    "dashboard.createKeyNextModelReceiptKey": "Created key",
    "dashboard.createKeyNextModelReceiptStatus": "Preflight",
    "dashboard.createKeyNextModelReceiptReady": "Ready to test in Playground",
    "dashboard.createKeyNextModelReceiptNeedsCredits":
      "Add credits before running the smoke",
    "dashboard.createKeyNextModelReceiptNext": "Next action",
    "dashboard.createKeyNextModelReceiptUseKeyInPlayground":
      "Use this key in Playground",
    "dashboard.createKeyNextModelReceiptOpenPlayground":
      "Open next model in Playground",
    "dashboard.createKeyReceiptChecklistEyebrow": "Post-create path",
    "dashboard.createKeyReceiptChecklistTitle": "Do these before leaving",
    "dashboard.createKeyReceiptChecklistNow": "Now",
    "dashboard.createKeyReceiptChecklistNext": "Next",
    "dashboard.createKeyReceiptChecklistThen": "Then",
    "dashboard.createKeyReceiptChecklistCopySecret": "Copy the secret",
    "dashboard.createKeyReceiptChecklistCopySecretBody":
      "This is the only time the plaintext key is shown.",
    "dashboard.createKeyReceiptChecklistTestModels": "Test model access",
    "dashboard.createKeyReceiptChecklistTestModelsBody":
      "Run /v1/models to confirm the key authenticates.",
    "dashboard.createKeyReceiptChecklistRunFirstChat": "Run first chat",
    "dashboard.createKeyReceiptChecklistRunFirstChatBody":
      "Use the prepared request to verify a real model response.",
    "dashboard.createKeyReceiptChecklistOpenPlayground": "Open Playground",
    "dashboard.createKeyReceiptChecklistOpenPlaygroundBody":
      "Store the key in this browser only and run the guided test.",
    "dashboard.createKeyReceiptChecklistVerifyUsage": "Verify usage",
    "dashboard.createKeyReceiptChecklistVerifyUsageBody":
      "Check activity and credits evidence after the first success.",
    "dashboard.createKeyReceiptBaseUrl": "SDK base URL",
    "dashboard.createKeyReceiptModelsEndpoint": "Models probe",
    "dashboard.createKeyReceiptChatEndpoint": "Chat endpoint",
    "dashboard.createKeyReceiptSmokePlan": "Authenticated smoke",
    "dashboard.createKeyReceiptFirstChatTitle": "First chat request",
    "dashboard.createKeyReceiptFirstChatBody":
      "Use this request after the models probe to verify a real model response and usage event.",
    "dashboard.createKeyReceiptFirstChatModel": "Model",
    "dashboard.createKeyReceiptFirstChatExpected": "Expected response",
    "dashboard.createKeyReceiptFirstChatPlayground":
      "Open this model in Playground",
    "dashboard.createKeyReceiptFirstChatUseKeyInPlayground":
      "Use this key in Playground",
    "dashboard.createKeyReceiptFirstChatTest": "Test first chat",
    "dashboard.createKeyReceiptFirstChatTesting": "Testing first chat...",
    "dashboard.createKeyReceiptFirstChatPassed": "First chat passed",
    "dashboard.createKeyReceiptFirstChatFailed": "First chat failed",
    "dashboard.createKeyReceiptFirstChatGeneration": "Generation",
    "dashboard.createKeyReceiptFirstChatCost": "Cost",
    "dashboard.createKeyReceiptFirstChatBalance": "Balance after debit",
    "dashboard.createKeyReceiptFirstChatUsageLink": "Open usage",
    "dashboard.createKeyReceiptFirstChatCreditsLink": "Open credits",
    "dashboard.createKeyReceiptFirstChatLedgerLink": "Open debit ledger",
    "dashboard.createKeyReceiptOpenPlayground": "Open Playground",
    "dashboard.createKeyReceiptTestModels": "Test /v1/models",
    "dashboard.createKeyReceiptTestingModels": "Testing /v1/models...",
    "dashboard.createKeyReceiptProbePassed": "Models probe passed",
    "dashboard.createKeyReceiptProbeFailed": "Models probe failed",
    "dashboard.createKeyReceiptProbeCopy": "Copy probe report",
    "dashboard.createKeyReceiptProbeCopied": "Probe report copied.",
    "dashboard.createKeyReceiptProbeCopyFailed": "Copy failed.",
    "dashboard.createKeyReceiptProbeSupportSubmit": "Submit probe to support",
    "dashboard.createKeyReceiptProbeSupportSubmitting": "Submitting...",
    "dashboard.createKeyReceiptProbeSupportSubmitted":
      "Probe report submitted.",
    "dashboard.createKeyReceiptProbeSupportFailed":
      "Could not submit the probe report.",
    "dashboard.createKeyReceiptSmokeSupportSubmit":
      "Submit full smoke to support",
    "dashboard.createKeyReceiptSmokeSupportSubmitting": "Submitting smoke...",
    "dashboard.createKeyReceiptSmokeSupportSubmitted":
      "Authenticated smoke submitted.",
    "dashboard.createKeyReceiptSmokeSupportFailed":
      "Could not submit authenticated smoke.",
    "dashboard.createKeyNameLabel": "API key name",
    "dashboard.createKeyAllowedModelsLabel": "New API key allowed models",
    "dashboard.createKeyAllowedModelsPlaceholder":
      "Allowed models at creation, blank allows all",
    "dashboard.createKeyRpmLabel": "New API key requests per minute",
    "dashboard.createKeyRpmPlaceholder": "Requests/minute, blank uses default",
    "dashboard.createKeyTpmLabel": "New API key tokens per minute",
    "dashboard.createKeyTpmPlaceholder": "Tokens/minute, blank uses default",
    "dashboard.createKeyMonthlyBudgetLabel": "New API key monthly budget",
    "dashboard.createKeyMonthlyBudgetPlaceholder":
      "Monthly budget USD, blank unlimited",
    "dashboard.createKeyBudgetResetLabel": "New API key budget reset interval",
    "dashboard.createKeyDailyReset": "Daily reset",
    "dashboard.createKeyWeeklyReset": "Weekly reset",
    "dashboard.createKeyMonthlyReset": "Monthly reset",
    "dashboard.createKeyExpirationLabel": "New API key expiration",
    "dashboard.createKeyExpirationPlaceholder": "Optional expiration",
    "dashboard.createKeyCanManageKeys": "Can manage keys through API",
    "dashboard.createKeyProvisioning": "Provisioning key (can create & manage other keys)",
    "dashboard.keyProvisioningBadge": "Provisioning",
    "dashboard.createKeyIncludeByokUsage":
      "Count future BYOK usage toward limits",
    "dashboard.createKeyOneTimeSecret":
      "Copy this key now. It will not be shown again.",
    "dashboard.createKeyTestInPlayground": "Test this key in Playground",
    "billing.topUp": "Credit top-up",
    "billing.addCredits": "Add credits",
    "billing.preset5": "$5 credits",
    "billing.preset10": "$10 credits",
    "billing.preset25": "$25 credits",
    "billing.topUpTitle": "Add credits with Stripe Checkout",
    "billing.topUpReadyBody":
      "Choose a preset pack. Credits are added after Stripe confirms payment through the webhook.",
    "billing.topUpNotConfiguredBody":
      "Stripe is not configured in this environment, so checkout buttons are disabled.",
    "billing.creditPack": "Credit pack",
    "billing.creditPackBody":
      "Preset packs use the server-side whitelist shared by pricing, checkout, and receipts.",
    "billing.checkoutApi": "Checkout API",
    "billing.checkoutFailed": "Could not start Stripe Checkout.",
    "billing.checkoutRecoveryBody":
      "If checkout fails or Stripe is not configured, use these API links to inspect billing status, receipt history, and ledger evidence.",
    "billing.checkoutRecoveryLinks": "Checkout recovery links",
    "billing.checkoutStarting": "Starting Stripe Checkout...",
    "billing.checkoutSuccess": "Checkout completed",
    "billing.checkoutSuccessBody":
      "Stripe redirected back to Billing. Credits appear after the webhook confirms payment.",
    "billing.checkoutCancelled": "Checkout cancelled",
    "billing.checkoutCancelledBody":
      "No credits were added. Choose a pack again when you are ready.",
    "billing.statusApi": "Billing status API",
    "billing.history": "Billing History",
    "billing.title": "Track credits, top-ups, and debits.",
    "billing.subtitle":
      "This first receipt view is powered by the wallet ledger. Stripe invoice history can be attached later.",
    "billing.accountNavigation": "Account",
    "billing.totalAvailable": "Total available",
    "billing.paygBalance": "Pay-as-you-go balance",
    "billing.recentTransactions": "Recent Transactions",
    "billing.advancedTools": "Developer and operations",
    "billing.advancedToolsBody":
      "Exports, APIs, spend guardrails, receipts, and reconciliation tools.",
    "billing.balance": "Balance",
    "billing.amount": "Amount",
    "billing.type": "Type",
    "billing.description": "Description",
    "billing.date": "Date",
    "billing.empty": "No billing history yet.",
    "billing.exportCsv": "Export Billing CSV",
    "billing.exportJson": "Export Billing JSON",
    "billing.lowBalance": "Low credit balance",
    "billing.lowBalanceBody":
      "Your wallet is at or below its configured alert threshold. Add credits before running production traffic.",
    "billing.spendInsights": "Spend insights",
    "billing.spend30d": "30 day spend",
    "billing.requests30d": "requests in 30 days",
    "billing.dailyBurn": "Avg daily burn",
    "billing.averageFromUsage": "Estimated from the last 30 days.",
    "billing.runway": "Estimated runway",
    "billing.noRunway": "No spend yet",
    "billing.days": "days",
    "billing.runwayBody": "Based on current balance and recent spend.",
    "billing.suggestedTopUp": "Suggested top-up",
    "billing.suggestedTopUpBody":
      "Keeps roughly 30 days of recent spend covered.",
    "billing.covered": "Covered",
    "billing.budgetControls": "Budget controls",
    "billing.budgetControlsBody":
      "Set the warning threshold now. Auto top-up is saved here and will be activated after off-session Stripe payments are enabled.",
    "billing.thresholdShortfall": "Threshold shortfall",
    "billing.autoTopUpReadiness": "Auto top-up readiness",
    "billing.autoTopUpRecovery": "Auto top-up recovery",
    "billing.autoTopUpStripeMissing": "Stripe setup required",
    "billing.autoTopUpStripeMissingBody":
      "Checkout is not configured, so saved auto top-up controls cannot charge automatically yet.",
    "billing.autoTopUpDisabled": "Auto top-up controls disabled",
    "billing.autoTopUpDisabledBody":
      "Enable auto top-up and save a top-up amount before relying on low-balance recovery.",
    "billing.autoTopUpAmountMissing": "Auto top-up amount missing",
    "billing.autoTopUpAmountMissingBody":
      "Choose a positive top-up amount and save controls before automatic recovery can run.",
    "billing.autoTopUpPaymentMethodMissing": "Payment method required",
    "billing.autoTopUpPaymentMethodMissingBody":
      "Save a Stripe payment method before auto top-up can charge off-session.",
    "billing.autoTopUpReady": "Auto top-up controls saved",
    "billing.autoTopUpReadyBody":
      "The wallet has an enabled top-up amount and is ready for the off-session Stripe charge milestone.",
    "billing.paidUsageReadiness": "Paid usage readiness",
    "billing.statusReadiness.checkout_not_configured":
      "Stripe checkout missing",
    "billing.statusReadiness.checkout_not_configured.body":
      "Credit purchases cannot start until the Stripe secret is configured for this environment.",
    "billing.statusReadiness.customer_not_configured":
      "Customer record missing",
    "billing.statusReadiness.customer_not_configured.body":
      "Start a credit purchase so Stripe can create the customer record and attach future payment evidence.",
    "billing.statusReadiness.payment_method_missing": "Payment method missing",
    "billing.statusReadiness.payment_method_missing.body":
      "Set up a payment method before relying on off-session recovery or customer billing follow-up.",
    "billing.statusReadiness.ready_for_paid_usage": "Ready for paid usage",
    "billing.statusReadiness.ready_for_paid_usage.body":
      "Checkout, customer identity, and payment method state are present for this account.",
    "billing.statusReadinessBlockers": "Blockers",
    "billing.statusReadinessBlocker.payment_method_missing": "Payment method",
    "billing.statusReadinessBlocker.stripe_checkout_missing": "Stripe checkout",
    "billing.statusReadinessBlocker.stripe_customer_missing": "Stripe customer",
    "billing.configureAutoTopUp": "Configure auto top-up",
    "billing.paymentMethodSetup": "Set up payment method",
    "billing.paymentMethodSetupStarting": "Starting payment method setup...",
    "billing.paymentMethodSetupFailed": "Could not start payment method setup.",
    "billing.paymentMethodSetupSuccess": "Payment method setup completed",
    "billing.paymentMethodSetupSuccessBody":
      "Stripe redirected back to Billing. Future auto top-up runs can use the saved payment method once off-session charging is enabled.",
    "billing.paymentMethodSetupCancelled": "Payment method setup cancelled",
    "billing.paymentMethodSetupCancelledBody":
      "No payment method was saved. Start setup again before relying on auto top-up recovery.",
    "billing.paymentMethodSetupApi": "Payment method setup API",
    "billing.configured": "Configured",
    "billing.notConfigured": "Not configured",
    "billing.autoTopUpOpsStatus": "Auto top-up status",
    "billing.autoTopUpOpsBlocker": "Blocker",
    "billing.autoTopUpOpsLastRun": "Last auto top-up",
    "billing.autoTopUpOpsLastAttempt": "Last attempt",
    "billing.autoTopUpOpsStripeStatus": "Stripe status",
    "billing.autoTopUpOpsErrorCode": "Error code",
    "billing.autoTopUpOpsPaymentMethod": "Payment method",
    "billing.autoTopUpOpsSupportAction": "Support action",
    "billing.autoTopUpSettingsAttempt": "Latest settings attempt",
    "billing.autoTopUpRequiresSupportFollowUp": "Needs support follow-up",
    "billing.autoTopUpOpsAttemptApi": "Attempt auto top-up API",
    "billing.autoTopUpRetry": "Retry auto top-up",
    "billing.autoTopUpRetrying": "Attempting auto top-up...",
    "billing.autoTopUpRetrySucceeded": "Auto top-up succeeded",
    "billing.autoTopUpRetrySkipped": "Auto top-up skipped",
    "billing.autoTopUpRetryFailed": "Could not attempt auto top-up.",
    "billing.paymentPendingCredit":
      "Payment received. Credit delivery is pending; do not pay again.",
    "billing.snapshotRefreshed": "Billing snapshot refreshed",
    "billing.autoTopUpNever": "Never",
    "billing.autoTopUpStatus.blocked": "Blocked",
    "billing.autoTopUpStatus.not_needed": "Not needed",
    "billing.autoTopUpStatus.ready_to_attempt": "Ready to attempt",
    "billing.autoTopUpStatus.recent_success": "Recent success",
    "billing.autoTopUpBlocker.none": "None",
    "billing.autoTopUpBlocker.account_debt":
      "Unresolved refund or dispute balance",
    "billing.autoTopUpBlocker.already_topped_up_recently": "Recently topped up",
    "billing.autoTopUpBlocker.auto_top_up_disabled": "Auto top-up disabled",
    "billing.autoTopUpBlocker.balance_above_threshold":
      "Balance above threshold",
    "billing.autoTopUpBlocker.missing_payment_method": "Missing payment method",
    "billing.autoTopUpBlocker.payment_failed": "Payment failed",
    "billing.autoTopUpBlocker.stripe_not_configured": "Stripe not configured",
    "billing.autoTopUpBlocker.wallet_missing": "Wallet missing",
    "billing.autoTopUpSupportAction.configure_auto_top_up":
      "Configure auto top-up controls",
    "billing.autoTopUpSupportAction.configure_stripe": "Review Stripe setup",
    "billing.autoTopUpSupportAction.monitor_balance": "Monitor wallet balance",
    "billing.autoTopUpSupportAction.retry_auto_top_up": "Retry auto top-up",
    "billing.autoTopUpSupportAction.review_payment_failure":
      "Review payment method",
    "billing.autoTopUpSupportAction.review_recent_top_up":
      "Review recent top-up",
    "billing.autoTopUpSupportAction.setup_payment_method":
      "Set up payment method",
    "billing.budgetStatusLow": "Balance needs attention",
    "billing.budgetStatusHealthy": "Balance is healthy",
    "billing.lowBalanceThreshold": "Low-balance threshold, USD",
    "billing.autoTopUpAmount": "Auto top-up amount, USD",
    "billing.lowBalanceThresholdInvalid":
      "Enter a threshold from $0 to $10,000.",
    "billing.autoTopUpAmountInvalid":
      "Enter an auto top-up amount from $1 to $1,000.",
    "billing.walletControlsInvalid":
      "Review the highlighted billing controls before saving.",
    "billing.autoTopUpEnabled": "Enable auto top-up",
    "billing.saveControls": "Save controls",
    "billing.saving": "Saving...",
    "billing.saved": "Saved.",
    "billing.saveFailed": "Could not save billing controls.",
    "billing.receiptCenter": "Receipt center",
    "billing.receiptTitle": "Wallet receipts and ledger",
    "billing.receiptBody":
      "Ledger receipts are available now. Stripe invoice links can attach to top-up entries later.",
    "billing.totalCredits": "Total credits",
    "billing.totalDebits": "Total debits",
    "billing.ledgerEntries": "Ledger entries",
    "billing.filteredReceipts": "Filtered receipts",
    "billing.filteredCredits": "Filtered credits",
    "billing.filteredDebits": "Filtered debits",
    "billing.stripeReceiptLinks": "Stripe receipt links",
    "billing.stripeInvoiceRefs": "Stripe invoice refs",
    "billing.stripePaymentIntentRefs": "Stripe payment intent refs",
    "billing.pendingReceiptLinks": "Pending receipt links",
    "billing.pendingReceiptLinksBody":
      "Some Stripe-referenced ledger rows are still waiting for receipt URLs from webhook reconciliation.",
    "billing.receiptLinksReadyBody":
      "Receipt links are attached for every Stripe-referenced ledger row currently visible.",
    "billing.receiptSummaryFailed":
      "Receipt API summary could not be loaded; showing the local ledger estimate.",
    "billing.receiptSummarySynced":
      "Receipt evidence is synced from the receipts API for this export window.",
    "billing.receiptQueues": "Receipt queues",
    "billing.receiptQueuesBody":
      "Open filtered receipt queues for reconciliation, ledger review, and linked Stripe receipt checks.",
    "billing.openReceiptDetail": "Open receipt detail",
    "billing.receiptEvidenceStatus": "Receipt evidence",
    "billing.receiptEvidenceStatus.ledger_only": "Ledger-only receipt",
    "billing.receiptEvidenceStatus.linked": "Stripe receipt linked",
    "billing.receiptEvidenceStatus.non_receipt_ledger":
      "Non-receipt ledger row",
    "billing.receiptEvidenceStatus.pending_stripe_receipt":
      "Stripe receipt pending",
    "billing.receiptSupportAction.reconcile_stripe_receipt":
      "Reconcile Stripe receipt",
    "billing.receiptSupportAction.review_ledger_receipt":
      "Review ledger receipt",
    "billing.receiptSupportAction.view_stripe_receipt": "View Stripe receipt",
    "billing.receiptSupportReport": "Support report",
    "billing.receiptQueueCsv": "CSV",
    "billing.receiptQueueJson": "JSON",
    "billing.receiptQueueReport": "Report",
    "billing.filterType": "Filter type",
    "billing.startDate": "Start date",
    "billing.endDate": "End date",
    "billing.exportWindow": "Export window",
    "billing.receiptsApi": "Receipts API",
    "billing.settingsApi": "Billing settings API",
    "billing.generationFocus": "Generation debit focus",
    "billing.generationFocusFound":
      "This wallet ledger entry is linked to the selected generation.",
    "billing.generationFocusPending":
      "No wallet debit is linked to this generation yet. Refresh after the model request is recorded.",
    "billing.openActivityEvidence": "Open activity evidence",
    "billing.copyGeneration": "Copy generation",
    "billing.generationCopied": "Generation copied.",
    "billing.generationCopyFailed": "Could not copy generation.",
    "billing.openGeneration": "Open generation",
    "billing.generationId": "Generation",
    "billing.allTypes": "All types",
    "billing.typeGrant": "Grant",
    "billing.typeTopup": "Top-up",
    "billing.typeDebit": "Debit",
    "billing.typeRefund": "Refund",
    "billing.typeDispute": "Dispute",
    "billing.typeAdjustment": "Adjustment",
    "billing.typeReservation": "Credit reservation",
    "billing.typeReservation_release": "Reservation release",
    "billing.receiptId": "Receipt ID",
    "billing.viewReceipt": "View Stripe receipt",
    "billing.matchReceipt": "Match receipt record",
    "billing.matchInvoice": "Match invoice",
    "billing.matchPayment": "Match payment",
    "billing.receiptPending": "Stripe receipt pending",
    "billing.ledgerOnlyReceipt": "Wallet ledger receipt",
    "billing.invoiceId": "Invoice",
    "billing.paymentIntentId": "Payment",
    "billing.opsChecklist": "Billing operations",
    "billing.opsTitle": "Production payment readiness",
    "billing.opsBody":
      "OpenRouter-style billing needs wallet credits, webhook evidence, receipts, auto top-up controls, and refund/dispute accounting before public launch.",
    "billing.opsReady": "Ready",
    "billing.opsPending": "Pending",
    "billing.ops.wallet": "Credit wallet",
    "billing.ops.wallet.body":
      "Every user has a wallet balance used by gateway debits.",
    "billing.ops.topup": "Stripe top-up",
    "billing.ops.topup.body":
      "At least one confirmed top-up should appear before production traffic.",
    "billing.ops.webhook": "Webhook references",
    "billing.ops.webhook.body":
      "Ledger rows should keep Stripe checkout, payment, or invoice identifiers.",
    "billing.ops.receipts": "Receipt links",
    "billing.ops.receipts.body":
      "Stripe receipt URLs should attach to successful customer payments.",
    "billing.ops.autoTopUp": "Auto top-up",
    "billing.ops.autoTopUp.body":
      "Saved controls are present now; off-session charging depends on Stripe setup.",
    "billing.ops.lowBalance": "Low-balance guard",
    "billing.ops.lowBalance.body":
      "The account should stay above its warning threshold for production traffic.",
    "billing.ops.refunds": "Refund and dispute ledger",
    "billing.ops.refunds.body":
      "Refunds and disputes are tracked as ledger types when Stripe sends them.",
    "billing.guardrails": "Spend guardrails",
    "billing.guardrailsTitle": "Key budgets and wallet coverage",
    "billing.guardrailsBody":
      "Public gateway users need OpenRouter-style self-serve spend controls before they route real production traffic.",
    "billing.guardedKeys": "Guarded keys",
    "billing.unlimitedKeys": "Unlimited keys",
    "billing.disabledKeys": "Disabled keys",
    "billing.totalKeyBudget": "Total key budget",
    "billing.noBudget": "No budget",
    "billing.noKeyGuardrails":
      "No API keys yet. Create a key from Dashboard to configure budget guardrails.",
    "billing.noWorkspaceGuardrails":
      "No workspace usage has been recorded in this billing window.",
    "billing.keys": "keys",
    "billing.workspaceMissingBudget": "Missing workspace budget",
    "billing.workspaceBudgetExhausted": "Workspace budget exhausted",
    "billing.workspaceBudgetRemaining": "Remaining",
    "billing.unlimitedMonthlyBudget": "Unlimited monthly budget",
    "billing.keyDisabled": "Disabled",
    "billing.keyGuarded": "Guarded",
    "billing.walletCovers": "wallet covers",
    "billing.keyUnlimited": "Unlimited",
    "billing.watchActivity": "watch activity",
    "billing.noSpendYet": "no spend yet",
    "billing.attribution": "Cost attribution",
    "billing.attributionTitle": "Where credits are spent",
    "billing.attributionBody":
      "Split recent model-call cost by model and provider so billing, routing, and procurement decisions use the same usage facts.",
    "billing.byModel": "By model",
    "billing.byProvider": "By provider",
    "billing.byWorkspace": "By workspace",
    "billing.noAttribution":
      "No usage cost has been recorded in the current 30 day window.",
    "billing.requests": "requests",
    "billing.tokens": "tokens",
    "billing.unassignedWorkspace": "unassigned",
    "billing.timeline": "Billing timeline",
    "billing.timelineTitle": "Recent ledger events",
    "billing.timelineBody":
      "Audit wallet-impacting events in the same place as Stripe references, receipts, refunds, disputes, and usage debits.",
    "billing.checkoutSessionId": "Checkout",
    "billing.externalId": "External",
    "billing.internalLedgerEvent": "Internal ledger event",
    "activity.eyebrow": "Activity",
    "activity.title": "Inspect recent gateway requests.",
    "activity.subtitle":
      "Filter recent usage by model, provider, status, and API key name.",
    "activity.search": "Search",
    "activity.status": "Status",
    "activity.allStatuses": "All statuses",
    "activity.allWorkspaces": "All workspaces",
    "activity.success": "Success",
    "activity.error": "Error",
    "activity.guardrail": "Guardrail blocks",
    "activity.errorReason": "Reason",
    "activity.empty": "No requests match the current filters.",
    "activity.open": "Open Activity",
    "activity.generationFocus": "Generation focus",
    "activity.generationFocusFound": "This exact generation is shown below.",
    "activity.generationFocusPending":
      "No matching request is loaded yet. Keep the generation id in search or refresh after usage is written.",
    "activity.openGeneration": "Open generation",
    "activity.copyGeneration": "Copy generation",
    "activity.generationCopied": "Generation copied.",
    "activity.generationCopyFailed": "Could not copy generation.",
    "activity.generationDetail": "Generation detail",
    "activity.generationDetailLoading": "Loading persisted generation facts...",
    "activity.generationDetailNotFound":
      "This generation was not found for your account.",
    "activity.routeAttempts": "Provider attempts",
    "activity.latencyUnavailable": "No latency sample",
    "activity.routeAttemptsEmpty":
      "No provider attempts were recorded for this generation.",
    "activity.routeAttemptByok": "BYOK",
    "activity.routeAttemptErrorType": "Error type",
    "activity.routeAttemptLatency": "Attempt latency",
    "activity.routeAttemptProviderAttempts": "Provider request attempts",
    "activity.routeAttemptProviderCode": "Provider code",
    "activity.routeAttemptRetryAfter": "Retry after",
    "activity.routeAttemptServiceTier": "Service tier",
    "activity.routeAttemptUpstreamId": "Upstream request ID",
    "activity.rawMetadata": "View raw metadata",
    "activity.feedbackTitle": "Report generation feedback",
    "activity.feedbackCount": "Recorded feedback",
    "activity.feedbackCategory": "Category",
    "activity.feedbackComment": "Comment (optional)",
    "activity.feedbackSubmit": "Submit feedback",
    "activity.feedbackSubmitting": "Submitting feedback...",
    "activity.feedbackSubmitted": "Feedback recorded.",
    "activity.feedbackFailed": "Feedback could not be recorded.",
    "activity.feedbackLookup": "Feedback by generation ID",
    "activity.feedbackLookupPlaceholder": "Paste a generation ID",
    "activity.feedbackLookupSubmit": "Open feedback",
    "activity.openBillingEvidence": "Open billing evidence",
    "activity.retryInPlayground": "Open model in Playground",
    "activity.loadMore": "Load more",
    "activity.showing": "Showing",
    "activity.from": "From",
    "activity.to": "To",
    "activity.app": "App",
    "activity.workspace": "Workspace",
    "activity.cacheEyebrow": "Cache observability",
    "activity.cacheTitle": "Response cache fields are ready for reporting.",
    "activity.cacheBody":
      "Generation metadata, usage storage, and Activity now use the same OpenRouter-style cache fields so cached tokens and savings can be audited from real request data.",
    "activity.cacheCachedTokens": "Cached tokens",
    "activity.cacheWriteTokens": "Cache write tokens",
    "activity.cacheSavings": "Savings",
    "activity.cacheHits": "Cache hits",
    "activity.cacheActiveEntries": "Active entries",
    "activity.cacheContractReady": "Contract ready",
    "activity.cacheRuntimePending": "Runtime pending",
    "activity.analyticsEyebrow": "Analytics",
    "activity.analyticsTitle": "Usage analytics",
    "activity.analyticsSubtitle":
      "Requests, tokens, cost, and latency over time, plus breakdowns by model, provider, and API key.",
    "activity.period24h": "24h",
    "activity.period7d": "7d",
    "activity.period30d": "30d",
    "activity.periodLabel": "Period",
    "activity.metricRequests": "Requests",
    "activity.metricTokens": "Tokens",
    "activity.rollupMetric": "Top metric",
    "activity.metricCost": "Cost",
    "activity.costUnknown": "Unknown",
    "activity.knownCostSubtotal":
      "{cost} known subtotal; {count} requests have unknown cost",
    "activity.knownCostCharts":
      "Cost charts show known amounts only. Unknown request costs are excluded.",
    "activity.metricLatency": "Avg latency",
    "activity.metricCacheHitRate": "Cache hit rate",
    "wsUsage.noSpend": "No spend this week",
    "wsUsage.noRequests": "No requests this week",
    "wsUsage.noTokens": "No tokens this week",
    "activity.chartRequestsTitle": "Requests over time",
    "activity.chartTokensTitle": "Tokens over time",
    "activity.chartCostTitle": "Cost over time",
    "activity.chartLatencyTitle": "Latency over time",
    "activity.chartUsageTypeTitle": "Usage type",
    "activity.chartTokenBreakdownTitle": "Token breakdown",
    "activity.chartCachingTitle": "Prompt token caching",
    "activity.seriesSpend": "Gateway spend",
    "activity.seriesByok": "BYOK",
    "activity.seriesPrompt": "Prompt",
    "activity.seriesCompletion": "Completion",
    "activity.seriesCached": "Cached",
    "activity.seriesUncached": "Uncached",
    "activity.breakdownByModel": "By model",
    "activity.breakdownByProvider": "By provider",
    "activity.breakdownByKey": "By API key",
    "activity.breakdownByApp": "By app",
    "activity.colModel": "Model",
    "activity.colProvider": "Provider",
    "activity.colKey": "API key",
    "activity.colApp": "App",
    "activity.colRequests": "Requests",
    "activity.colTokens": "Tokens",
    "activity.colCost": "Cost",
    "activity.colLatency": "Avg latency",
    "activity.analyticsLoading": "Loading analytics…",
    "activity.analyticsError": "Could not load analytics.",
    "activity.analyticsEmpty": "No usage in this period yet.",
    "activity.breakdownEmpty": "No data.",
    "activity.unknownKey": "Unknown key",
    "activity.totalLabel": "Total",
    "activity.recentRequestsTitle": "Recent requests",
    "apps.eyebrow": "Apps",
    "apps.title": "Register client apps.",
    "apps.subtitle":
      "Map gateway attribution headers to owned apps for activity logs and optional public discovery.",
    "apps.register": "Register App",
    "apps.name": "App name",
    "apps.url": "App URL",
    "apps.titleHeader": "Header title",
    "apps.description": "Description",
    "apps.descriptionPlaceholder": "What does this app do?",
    "apps.categories": "Categories",
    "apps.publicProfile": "Show this app in public rankings and profile pages",
    "apps.publicProfileHint":
      "Public discovery requires this opt-in and verified ownership. New apps are private by default.",
    "apps.loading": "Loading apps...",
    "apps.save": "Save app",
    "apps.createFailed": "Unable to save app.",
    "apps.empty": "No apps registered yet.",
    "apps.emptySubtitle":
      "Register an app and send attribution headers with gateway requests.",
    "apps.headerUrl": "URL header",
    "apps.headerTitle": "Title header",
    "apps.visibility": "Visibility",
    "apps.public": "Public",
    "apps.private": "Private",
    "apps.verify": "Verify token",
    "apps.dnsRecord": "DNS TXT name",
    "apps.delete": "Delete",
    "apps.verifyNow": "Verify now",
    "apps.verifyFailed": "Unable to verify app ownership.",
    "apps.signInTitle": "Sign in to register apps.",
    "apps.signInSubtitle":
      "Public app rankings are visible to everyone. Registration requires an account so attribution can be owned.",
    "apps.rankingsTitle": "Popular apps using the gateway.",
    "apps.mostPopular": "Most Popular",
    "apps.mostPopularTitle": "Largest public apps and agents.",
    "apps.trending": "Trending",
    "apps.trendingTitle": "Fastest growing apps this week.",
    "apps.trendDelta": "Growth",
    "apps.growth": "Growth %",
    "apps.growthNew": "New",
    "apps.last7d": "Last 7d",
    "apps.previous7d": "Previous 7d",
    "apps.category": "Category",
    "apps.categoryFilter": "Category",
    "apps.allCategories": "All categories",
    "apps.filters": "App filters",
    "apps.filterSummary": "Showing {visible} of {total} ranked apps.",
    "apps.clearFilters": "Clear filters",
    "apps.noActiveFilters": "No active filters",
    "apps.topCategory": "Top",
    "apps.globalRanking": "Global Ranking",
    "apps.search": "Search",
    "apps.searchPlaceholder": "Search apps, agents, domains...",
    "apps.searchExamples": "Example app searches",
    "apps.noRankingsEyebrow": "No app ranking data",
    "apps.noRankings": "No app traffic yet.",
    "apps.noRankingsSubtitle":
      "Send requests with attribution headers to populate this public ranking, or clear filters to return to the global app directory.",
    "apps.notFoundEyebrow": "App not found",
    "apps.notFoundTitle": "This app is not registered.",
    "apps.detailFallback":
      "Registered app using WheelRouter attribution headers.",
    "apps.stats30d": "30-day stats",
    "apps.attribution": "Attribution headers",
    "apps.attributionDocs": "Attribution docs",
    "apps.datasetLink": "Apps dataset",
    "apps.topModels": "Top models",
    "apps.noModelTraffic": "No model traffic for this app yet.",
    "apps.endpointJson": "Endpoint JSON",
    "apps.rankingContext": "Ranking context",
    "apps.rank": "Rank",
    "apps.unranked": "Unranked",
    "apps.current7dRequests": "Current 7d requests",
    "apps.previous7dRequests": "Previous 7d requests",
    "apps.weeklyGrowth": "Weekly growth",
    "apps.tokenShare": "Token share",
    "apps.topDimensionsByTokens": "Top model / provider by tokens:",
    "apps.tryTopModel": "Try top model",
    "apps.openRanking": "Open app ranking",
    "status.eyebrow": "Provider status",
    "status.title": "Gateway provider availability.",
    "status.subtitle":
      "A lightweight public status view based on the latest completed UTC day of gateway traffic.",
    "status.machineReadable": "Machine-readable status feeds",
    "status.machineReadableBody":
      "JSON and RSS responses are marked no-store and advertise alternate formats through standard Link headers.",
    "status.jsonFeed": "Status JSON",
    "status.rssFeed": "Status RSS",
    "status.providersJson": "Providers JSON",
    "status.incidentsApi": "Incidents API",
    "status.monitoringLabel": "Status monitoring setup",
    "status.monitoringEyebrow": "Monitoring",
    "status.monitoringTitle": "Wire status into your uptime checks.",
    "status.monitoringBody":
      "Use these endpoints for external monitors, customer-facing dashboards, and provider outage alerting before sending production traffic.",
    "status.monitoringJson": "System health",
    "status.monitoringJsonBody":
      "Poll the public JSON summary for overall status, provider rows, cache headers, and freshness.",
    "status.monitoringRss": "Incident subscription",
    "status.monitoringRssBody":
      "Subscribe human-readable incident updates in tools that prefer RSS or XML status feeds.",
    "status.monitoringIncidents": "Incident operations",
    "status.monitoringIncidentsBody":
      "Use the incident API for admin workflows, provider-specific filters, and external operations dashboards.",
    "status.provider": "Provider",
    "status.healthy": "Healthy",
    "status.slow": "Slow",
    "status.degraded": "Degraded",
    "status.ready": "Ready",
    "status.noTraffic": "No traffic yet",
    "status.system": "System status",
    "status.system.healthy": "All systems operational",
    "status.system.healthy.body":
      "Gateway traffic is routing normally across healthy providers.",
    "status.system.slow": "Elevated latency",
    "status.system.slow.body":
      "One or more providers are at or above the public 15s latency threshold.",
    "status.system.degraded": "Partial outage",
    "status.system.degraded.body":
      "One or more providers are at or above the public 20% 5xx error threshold.",
    "status.system.ready": "Ready for traffic",
    "status.system.ready.body":
      "Providers are configured. Live health will update after traffic arrives.",
    "status.providersTracked": "Providers tracked",
    "status.providersTrackedBody":
      "Configured providers from the gateway registry.",
    "status.requestsBody":
      "Public gateway traffic observed for the latest completed UTC day.",
    "status.latencyBody": "Traffic-weighted average provider latency.",
    "status.errorRateBody": "5xx upstream error rate across provider traffic.",
    "status.incidents": "Incidents",
    "status.incidentsTitle": "Recent provider events.",
    "status.incident.degradedBody":
      "reached the public 20% 5xx error threshold during the latest completed UTC day.",
    "status.incident.slowBody":
      "reached the public 15s latency threshold during the latest completed UTC day.",
    "status.incident.noneTitle": "No active incidents",
    "status.incident.noneBody":
      "No degraded providers detected during the latest completed UTC day of gateway traffic.",
    "status.incident.started": "Started",
    "status.incident.active": "Active",
    "status.incident.resolved": "Resolved",
    "status.emptyEyebrow": "No provider telemetry",
    "status.emptyTitle": "Provider status will appear after traffic.",
    "status.emptyBody":
      "No provider health rows are available yet. Browse provider metadata or export datasets while traffic warms up.",
    "status.region": "Region",
    "status.features": "Features",
    "status.uptime": "Uptime (30m)",
    "status.uptimeUnknown": "—",
    "status.unknown": "Unknown",
    "status.sharedCreditsOnly": "Shared credits",
    // --- ONBOARDING WIZARD (sub-project A, step components) — en ---
    // Shell chrome (rendered by @Frontend-Shell's WizardShell)
    "onboarding.shell.ariaLabel": "Account setup",
    "onboarding.shell.eyebrow": "Get started",
    "onboarding.shell.stepperLabel": "Onboarding progress",
    "onboarding.shell.stepLabel": "Step {current} of {total}",
    "onboarding.shell.stepLoading": "Loading this step...",
    "onboarding.shell.working": "Working...",
    "onboarding.common.continue": "Continue",
    "onboarding.common.back": "Back",
    "onboarding.common.skip": "I'll do this later",
    "onboarding.common.copy": "Copy",
    "onboarding.common.copied": "Copied",
    "onboarding.common.loading": "Loading...",
    "onboarding.common.stepOf": "Step",
    // Step 1 — Welcome & account type
    "onboarding.step1.headline": "Welcome — the unified API for every AI model",
    "onboarding.step1.subhead":
      "One OpenAI-compatible gateway for model discovery, smart routing, and pay-as-you-go credits.",
    "onboarding.step1.cardUnifiedTitle": "Unified access",
    "onboarding.step1.cardUnifiedBody":
      "Call hundreds of models through a single OpenAI-compatible endpoint.",
    "onboarding.step1.cardRoutingTitle": "Smart routing",
    "onboarding.step1.cardRoutingBody":
      "Automatic provider routing with fallbacks keeps requests flowing.",
    "onboarding.step1.cardPayTitle": "Pay as you go",
    "onboarding.step1.cardPayBody":
      "Prepaid credits with transparent per-request pricing — no subscriptions.",
    "onboarding.step1.usagePrompt": "How will you be using this gateway?",
    "onboarding.step1.individual": "Individual",
    "onboarding.step1.individualHint": "Personal projects and research",
    "onboarding.step1.organization": "Organization",
    "onboarding.step1.organizationHint": "Building for a team or company",
    "onboarding.step1.selectToContinue": "Select an option to continue",
    // Step 2 — Workspace ready & API key reveal
    "onboarding.step2.headline": "Your workspace and API key are ready",
    "onboarding.step2.workspaceLabel": "Workspace",
    "onboarding.step2.keyLabel": "API key",
    "onboarding.step2.revealCta": "Reveal key",
    "onboarding.step2.revealing": "Revealing...",
    "onboarding.step2.copyKey": "Copy key",
    "onboarding.step2.warnOnce":
      "This is the only time we'll show your full key. Copy it now and store it somewhere safe — you won't be able to see it again.",
    "onboarding.step2.alreadyShown":
      "Your full key was shown when it was created. If you've lost it, create a new key from the dashboard.",
    "onboarding.step2.sampleHeadline": "Make your first request",
    "onboarding.step2.tabTypescript": "TypeScript",
    "onboarding.step2.tabRest": "REST (curl)",
    "onboarding.step2.keyPlaceholderNote":
      "Replace the placeholder with the key you just copied.",
    // Step 3 — Payment method
    "onboarding.step3.headline": "Add a payment method",
    "onboarding.step3.subhead":
      "Optional. Add a card now to top up credits later without interruption, or skip and do it from billing settings.",
    "onboarding.step3.fullName": "Full name",
    "onboarding.step3.country": "Country",
    "onboarding.step3.countryPlaceholder": "Select a country",
    "onboarding.step3.postalCode": "Postal code",
    "onboarding.step3.save": "Save payment method",
    "onboarding.step3.redirecting": "Redirecting to secure checkout...",
    "onboarding.step3.stripeNote":
      "Card details are entered on Stripe's secure page — they never touch our servers.",
    "onboarding.step3.cancelledNote":
      "No payment method was added. You can add one now or skip for later.",
    // Step 4 — Discovery survey
    "onboarding.step4.headline": "Where did you first hear about us?",
    "onboarding.step4.subhead":
      "One quick question — it helps us a lot. This is optional.",
    "onboarding.step4.optTwitter": "X / Twitter",
    "onboarding.step4.optLinkedin": "LinkedIn",
    "onboarding.step4.optYoutube": "YouTube",
    "onboarding.step4.optNewsletter": "Newsletter",
    "onboarding.step4.optConference": "Conference",
    "onboarding.step4.optFriend": "Friend or colleague",
    "onboarding.step4.optGoogle": "Google",
    "onboarding.step4.optAi": "ChatGPT / Perplexity / Claude",
    "onboarding.step4.optOther": "Other",
    // Step 5 — Completion
    "onboarding.step5.headline": "You're all set!",
    "onboarding.step5.subhead":
      "Everything is ready. Here's a quick recap of what we set up.",
    "onboarding.step5.summaryWorkspace": "Workspace",
    "onboarding.step5.summaryKey": "API key",
    "onboarding.step5.summaryCredits": "Starting credits",
    "onboarding.step5.sdkHeadline": "Drop this into your code to get started",
    "onboarding.step5.goToDashboard": "Go to Dashboard",
    "onboarding.step5.goToWorkspaces": "Go to Workspaces",
    "onboarding.step5.readDocs": "Read the Docs",
    "onboarding.step5.openPlayground": "Try it in the Playground",
    // --- WORKBENCH (sub-project C, shell + switcher + sections) — en ---
    "workspaces.shell.eyebrow": "Workspaces",
    "workspaces.shell.sectionNavLabel": "Workspace sections",
    "workspaces.shell.sectionLoading": "Loading this section…",
    "workspaces.switcher.label": "Workspace",
    "workspaces.switcher.untitled": "Untitled workspace",
    "workspaces.section.activity": "Activity",
    "workspaces.section.budget": "Budget",
    "workspaces.section.members": "Members",
    "workspaces.section.keys": "API keys",
    "workspaces.section.connect": "Connect",
    "workspaces.index.resolving": "Opening your workspaces…",
    "workspaces.index.resolveError":
      "We couldn't open your workspaces. Please refresh and try again.",
    "workspaces.common.loading": "Loading…",
    "workspaces.common.copy": "Copy",
    "workspaces.common.copied": "Copied",
    "workspaces.common.cancel": "Cancel",
    "workspaces.usage.title": "Usage",
    "workspaces.usage.subtitle": "Credit balance and spend for this workspace.",
    "workspaces.usage.balanceLabel": "Credit balance",
    "workspaces.usage.spendLabel": "Spent",
    "workspaces.usage.spendPeriod": "this month",
    "workspaces.usage.remainingLabel": "Remaining",
    "workspaces.usage.remainingSub": "of monthly budget",
    "workspaces.usage.periodLabel": "Period",
    "workspaces.usage.dimensionLabel": "Break down by",
    "workspaces.usage.colSpend": "Spend",
    "workspaces.usage.colRequests": "Requests",
    "workspaces.usage.breakdownEmpty": "No activity in this period.",
    "workspaces.usage.emptyTitle": "No usage yet",
    "workspaces.usage.emptyBody": "Make your first request to see spend here.",
    "workspaces.usage.emptyChatCta": "Open chat",
    "workspaces.usage.emptyConnectCta": "Connect a client",
    "workspaces.usage.topUpAction": "Add credits",
    "workspaces.usage.period.24h": "24h",
    "workspaces.usage.period.7d": "7d",
    "workspaces.usage.period.30d": "30d",
    "workspaces.usage.dimension.model": "Model",
    "workspaces.usage.dimension.provider": "Provider",
    "workspaces.usage.dimension.key": "Key",
    "workspaces.budget.title": "Monthly budget",
    "workspaces.budget.subtitle":
      "Cap this workspace's monthly spend. Requests pause once the cap is reached.",
    "workspaces.budget.currentLabel": "Current budget",
    "workspaces.budget.setLabel": "Monthly budget (USD)",
    "workspaces.budget.saveAction": "Save budget",
    "workspaces.budget.clearAction": "Remove budget",
    "workspaces.budget.unlimited": "Unlimited",
    "workspaces.budget.intervalMonthly": "per month",
    "workspaces.budget.spentLabel": "Spent this month",
    "workspaces.budget.ofCap": "of {cap}",
    "workspaces.budget.reachedNote":
      "Budget reached — new requests in this workspace are paused until next month.",
    "workspaces.budget.errEmpty":
      "Enter a budget amount, or remove the budget.",
    "workspaces.budget.errInvalid": "Enter a valid dollar amount.",
    "workspaces.budget.errMax": "That budget is too large.",
    "workspaces.members.title": "Members",
    "workspaces.members.subtitle": "People with access to this workspace.",
    "workspaces.members.addLabel": "Invite member by email",
    "workspaces.members.addPlaceholder": "Member email",
    "workspaces.members.addAction": "Add member",
    "workspaces.members.addHint":
      "Send an expiring invitation that the teammate accepts with the exact invited email.",
    "workspaces.members.emptyTitle": "No additional members",
    "workspaces.members.emptyBody": "You're the only member of this workspace.",
    "workspaces.members.externalTag": "External",
    "workspaces.members.ownerTag": "Owner",
    "workspaces.members.roleAdmin": "Admin",
    "workspaces.members.roleMember": "Member",
    "workspaces.members.roleViewer": "Viewer (read-only)",
    "workspaces.members.rolesHint":
      "Viewer and Member are read-only. Admin can manage workspace settings and members.",
    "workbench.eyebrow": "My gateway",
    "workbench.title": "Build, test, and understand your AI usage.",
    "workbench.body":
      "Your personal starting point for models, conversations, usage, credits, and developer setup.",
    "workbench.startChat": "Start chatting",
    "workbench.browseModels": "Browse models",
    "workbench.balance.eyebrow": "Available balance",
    "workbench.balance.healthy": "Balance healthy",
    "workbench.balance.low": "Low balance",
    "workbench.balance.threshold": "Alert threshold",
    "workbench.balance.autoTopUp": "Auto Top-Up",
    "workbench.balance.autoTopUpAmount": "Top-up amount",
    "workbench.balance.autoTopUpOff": "Off",
    "workbench.balance.autoTopUpReady": "Ready",
    "workbench.balance.autoTopUpNeedsAttention": "Needs attention",
    "workbench.balance.healthyBody":
      "Your balance is above the alert threshold. Review billing controls whenever your usage changes.",
    "workbench.balance.lowBody":
      "Add credits before sending more production traffic.",
    "workbench.balance.recoveryBody":
      "Auto Top-Up needs attention before it can protect your balance.",
    "workbench.balance.addCredits": "Add credits",
    "workbench.balance.manage": "Manage billing",
    "workbench.chat.title": "Chat",
    "workbench.chat.body": "Compare callable models in one conversation.",
    "workbench.models.title": "Models",
    "workbench.models.body": "Find models by capability, provider, and price.",
    "workbench.activity.title": "Activity",
    "workbench.activity.body":
      "Review your requests, tokens, cost, and latency.",
    "workbench.credits.title": "Credits",
    "workbench.credits.body":
      "Check your balance, receipts, and top-up settings.",
    "workbench.developer.title": "Developer setup",
    "workbench.developer.body":
      "Use the OpenAI-compatible API and integration guides.",
    "workbench.account.title": "Account",
    "workbench.account.body":
      "This is your consumer home. Account settings will move here as dedicated, user-safe panels are completed.",
    "workbench.account.action": "Read setup docs",
    "workspaces.members.removeAction": "Remove",
    "workspaces.keys.title": "API keys",
    "workspaces.keys.subtitle":
      "Keys are account-wide; the badge shows the workspace each key is assigned to.",
    "workspaces.keys.emptyTitle": "No API keys yet",
    "workspaces.keys.emptyBody": "Create a key to start making requests.",
    "workspaces.keys.createAction": "Create key",
    "workspaces.keys.createConfirm": "Create a new API key?",
    "workspaces.keys.nameLabel": "Key name",
    "workspaces.keys.namePlaceholder": "e.g. Production",
    "workspaces.keys.unnamed": "Untitled key",
    "workspaces.keys.statusActive": "Active",
    "workspaces.keys.statusDisabled": "Disabled",
    "workspaces.keys.disableAction": "Disable",
    "workspaces.keys.enableAction": "Enable",
    "workspaces.keys.revokeAction": "Revoke",
    "workspaces.keys.revokeConfirmQ":
      "Revoke this key? Applications using it will stop working.",
    "workspaces.keys.revokeConfirmYes": "Revoke key",
    "workspaces.keys.capLabel": "Monthly cap",
    "workspaces.keys.capNone": "No cap",
    "workspaces.keys.capPlaceholder": "e.g. 50.00",
    "workspaces.keys.editCapAction": "Edit cap",
    "workspaces.keys.wsThis": "This workspace",
    "workspaces.keys.wsUnassigned": "Unassigned",
    "workspaces.keys.revealWarn":
      "Copy this key now — you won't be able to see it again.",
    "workspaces.keys.revealDismiss": "Done",
    "workspaces.connect.title": "Connect",
    "workspaces.connect.subtitle":
      "Point any OpenAI-compatible client at the gateway.",
    "workspaces.connect.baseUrlLabel": "Base URL",
    "workspaces.connect.keyLabel": "API key",
    "workspaces.connect.keyHint": "Use a key from the API keys tab.",
    "workspaces.connect.fieldBaseUrl": "Base URL",
    "workspaces.connect.fieldApiKey": "API key",
    "workspaces.connect.snippetsLabel": "Code samples",
    "workspaces.connect.tabPython": "Python",
    "workspaces.connect.tabTypescript": "TypeScript",
    "workspaces.connect.tabCurl": "curl",
    "workspaces.connect.toolsTitle": "Works with your existing tools",
    "workspaces.connect.toolsBody":
      "Any OpenAI SDK, LangChain, or HTTP client works — just change the base URL and key.",
  },
  "zh-CN": {
    "activityHome.workspaceLabel": "工作空间",
    "activityHome.subtitle": "查看你在 WheelRouter 上的模型用量",
    "activityHome.range.24h": "过去 24 小时",
    "activityHome.range.7d": "过去 7 天",
    "activityHome.range.30d": "过去 1 个月",
    "activityHome.timezone": "显示时区",
    "activityHome.filters": "筛选活动",
    "activityHome.allProviders": "全部服务商",
    "activityHome.status": "状态",
    "activityHome.allStatuses": "全部状态",
    "activityHome.clearFilters": "清除筛选",
    "activityHome.guardrails": "防护规则",
    "activityHome.connectTitle": "将请求发送到 Langfuse、Datadog 或 LangSmith",
    "activityHome.connectBody": "在工作空间设置中，将请求追踪转发到你的可观测性工具。",
    "activityHome.connectAction": "连接工具",
    "activityHome.dismiss": "关闭提示",
    "activityHome.totalSpend": "总花费",
    "activityHome.blendedCost": "综合费用 / 百万 Token",
    "activityHome.topKeys": "用量最多的 API 密钥",
    "activityHome.topApps": "用量最多的应用",
    "activityHome.usageByModel": "按模型查看用量",
    "activityHome.emptyWindow": "该时间范围内暂无数据",
    "activityHome.noComparison": "— 暂无上期对比数据",
    "activityHome.guardrailTitle": "设置防护规则",
    "activityHome.guardrailBody": "通过内容过滤、支出限额和使用策略保护 API 使用。已记录的规则执行活动会显示在这里。",
    "activityHome.configure": "配置",
    "activityHome.enforcement": "按模型查看防护规则活动",
    "activityHome.rangeLabel": "显示时间范围（统计桶仍按 UTC 划分）",
    ...chatModelPickerMessages["zh-CN"],
    "chatReference.flagship": "旗舰模型",
    "chatReference.roleplay": "角色扮演模型",
    "chatReference.coding": "编程模型",
    "chatReference.recent": "最近使用",
    "chatReference.reasoning": "推理模型",
    "chatReference.switchWorkspace": "切换工作区",
    "chatReference.defaultWorkspace": "默认工作区",
    "chatReference.workspaceError": "无法加载工作区",
    "chatReference.viewMode": "显示方式",
    "chatReference.list": "列表",
    "chatReference.columns": "并排",
    "chatReference.settings": "聊天设置",
    "chatReference.ask": "随便问点什么…",
    "chatReference.send": "发送消息",
    "chatReference.stop": "停止回复",
    "chatReference.disclaimer":
      "回复由 AI 生成，可能不准确。请在使用前核实内容。",
    "chatCredits.title": "余额不足",
    "chatCredits.body": "请充值以继续使用付费模型。",
    "chatCredits.buy": "购买额度",
    "chatCredits.or": "或",
    "chatCredits.free": "继续使用免费模型",
    "chatCredits.close": "关闭",
    "chatCredits.noFreeModels":
      "当前工作区没有可用的免费模型。请接入提供免费模型的服务商，或购买额度。",
    "chatReference.deleteConfirm": "删除选中的聊天？此操作无法撤销。",
    "chatReference.deleteSelected": "删除选中",
    "chatReference.prompt.carWash.title": "洗车测试",
    "chatReference.prompt.carWash.subtitle": "走过去还是开车？",
    "chatReference.prompt.carWash.text":
      "洗车店离我 50 米，我要去洗车，应该走过去还是开车过去？",
    "chatReference.prompt.decimal.title": "小数比较",
    "chatReference.prompt.decimal.subtitle": "哪个数字更大？",
    "chatReference.prompt.decimal.text": "9.9 和 9.11 哪个更大？请解释原因。",
    "chatReference.prompt.strawberry.title": "草莓测试",
    "chatReference.prompt.strawberry.subtitle": "单词里有几个 r？",
    "chatReference.prompt.strawberry.text":
      "strawberry 这个单词中有几个字母 r？",
    "chatReference.prompt.poem.title": "诗歌谜语",
    "chatReference.prompt.poem.subtitle": "写一首十二行诗…",
    "chatReference.prompt.poem.text":
      "写一首十二行诗描述一个常见物品，不要说出物品名称，让我猜。",
    "chatReference.prompt.anagram.title": "单词谜题",
    "chatReference.prompt.anagram.subtitle": "重新排列字母…",
    "chatReference.prompt.anagram.text":
      "重新排列 LISTEN 的字母组成另一个英语单词，并解释意思。",
    "workspaceUi.webhookOnly":
      "已支持 Webhook、OpenTelemetry Collector、Datadog、Grafana Cloud、New Relic 和 PostHog Cloud 运行时投递；这不代表已通过生产环境验证。",
    "workspaceUi.addWebhook": "添加 Webhook",
    "workspaceUi.addOtlp": "添加 OpenTelemetry Collector",
    "workspaceUi.otlpEndpoint": "OTLP/HTTP 日志端点",
    "workspaceUi.otlpEndpointHint": "请使用端口为 443、以 /v1/logs 结尾的公开 HTTPS 端点。",
    "workspaceUi.otlpAuthorization": "Authorization（可选）",
    "workspaceUi.otlpAuthorizationHint": "请输入完整的 Authorization 值；保存后不会再次显示。",
    "workspaceUi.addGrafana": "添加 Grafana Cloud",
    "workspaceUi.grafanaEndpoint": "Grafana Cloud OTLP 日志端点",
    "workspaceUi.grafanaEndpointHint":
      "请使用 Grafana Cloud 的 https://otlp-gateway-prod-<region>.grafana.net/otlp/v1/logs 端点。",
    "workspaceUi.grafanaAuthorization": "Authorization",
    "workspaceUi.grafanaAuthorizationHint":
      "请输入完整的 Basic Authorization 值；保存后不会再次显示。",
    "workspaceUi.addPostHog": "添加 PostHog Cloud",
    "workspaceUi.postHogEndpoint": "PostHog Cloud 批量端点",
    "workspaceUi.postHogEndpointHint":
      "请仅使用 https://us.i.posthog.com/batch/ 或 https://eu.i.posthog.com/batch/。",
    "workspaceUi.postHogProjectKey": "PostHog 项目密钥",
    "workspaceUi.postHogProjectKeyHint":
      "请输入仅供写入的 phc_ 项目密钥；每次保存尝试后都会清除，且不会再次显示。",
    "workspaceUi.addNewRelic": "添加 New Relic",
    "workspaceUi.newRelicEndpoint": "New Relic HTTP Logs 端点",
    "workspaceUi.newRelicEndpointHint":
      "请仅使用 https://log-api.newrelic.com/log/v1 或 https://log-api.eu.newrelic.com/log/v1。",
    "workspaceUi.newRelicApiKey": "New Relic API 密钥",
    "workspaceUi.newRelicApiKeyHint":
      "此 API 密钥仅供写入，保存后不会再次显示。",
    "workspaceUi.webhookSigningSecret": "签名密钥（可选）",
    "workspaceUi.webhookSigningSecretHint":
      "请输入 32–512 个字符；保存后不会再次显示此密钥。",
    "workspaceUi.webhookPrivacy": "仅发送请求元数据，不发送提示词和响应内容。",
    "workspaceUi.destinationsLoadError": "无法加载目标列表，请刷新重试。",
    "workspaceUi.deliveryPending": "尚未尝试投递",
    "workspaceUi.deliveryHealthy": "最近一次投递成功",
    "workspaceUi.deliveryFailed": "最近一次投递失败",
    "workspaceUi.deliveryAt": "最近尝试",
    "workspaceUi.deliveryError.timeout": "投递超时",
    "workspaceUi.deliveryError.rejected": "目标拒绝了事件",
    "workspaceUi.deliveryError.network": "网络不可用",
    "workspaceUi.deliveryError.unknown": "未知投递错误",
    "workspaceUi.recentDeliveries": "最近投递",
    "workspaceUi.deliveryHistoryLoading": "正在加载最近投递…",
    "workspaceUi.refreshDestinations": "刷新目标列表",
    "workspaceUi.retryDestinations": "重新加载目标列表",
    "workspaceUi.destinationsLoading": "正在加载目标列表…",
    "workspaceUi.destinationsEmpty": "尚未配置投递目标。",
    "workspaceUi.refreshDeliveryHistory": "刷新投递记录",
    "workspaceUi.refreshDestinationChanges": "刷新变更记录",
    "workspaceUi.retryHistory": "重新加载记录",
    "workspaceUi.deliveryHistoryEmpty": "暂无投递记录。",
    "workspaceUi.deliveryHistoryError": "无法加载最近投递，请稍后重试。",
    "workspaceUi.deliveryHistoryMoreError": "无法加载更多投递记录，请重试。",
    "workspaceUi.deliveryHistoryDelivered": "已投递",
    "workspaceUi.deliveryHistoryFailed": "失败",
    "workspaceUi.deliveryAttempts": "尝试次数",
    "workspaceUi.deliveryTimeUnknown": "时间未知",
    "workspaceUi.enableDestination": "启用",
    "workspaceUi.disableDestination": "停用",
    "workspaceUi.deleteDestination": "删除",
    "workspaceUi.deleteDestinationConfirmLabel": "删除目标确认",
    "workspaceUi.deleteDestinationConfirm": "确定删除此目标吗？此操作无法撤销。",
    "workspaceUi.confirmDeleteDestination": "确认删除",
    "workspaceUi.destinationActionError": "无法更新此目标，请稍后重试。",
    "workspaceUi.destinationChanges": "目标变更记录",
    "workspaceUi.destinationChangesLoading": "正在加载目标变更记录…",
    "workspaceUi.destinationChangesEmpty": "暂无目标变更记录。",
    "workspaceUi.destinationChangesError": "无法加载目标变更记录，请稍后重试。",
    "workspaceUi.destinationChangesMoreError": "无法加载更多目标变更记录，请重试。",
    "workspaceUi.destinationChangesActionFilter": "操作",
    "workspaceUi.destinationChangesDestinationFilter": "目标",
    "workspaceUi.destinationChangesAllActions": "全部操作",
    "workspaceUi.destinationChangesAllDestinations": "全部目标",
    "workspaceUi.loadMore": "加载更多",
    "workspaceUi.destinationChangesActor": "操作者 ID",
    "workspaceUi.destinationChangesActorUnknown": "未知",
    "workspaceUi.destinationChangesDestination": "目标 ID",
    "workspaceUi.destinationChange.created": "已创建",
    "workspaceUi.destinationChange.enabled": "已启用",
    "workspaceUi.destinationChange.disabled": "已停用",
    "workspaceUi.destinationChange.deleted": "已删除",
    "workspaceUi.destinationChange.unknown": "其他变更",
    "workspaceUi.logsLoadError": "无法加载日志，请重试。",
    "workspaceUi.usageLoadError": "无法加载工作区用量，请重试。",

    "workspaceUi.select": "选择",
    "workspaceUi.selectAll": "选择全部密钥",
    "workspaceUi.selected": "已选择",
    "workspaceUi.clearSelection": "取消选择",
    "workspaceUi.total": "总计",
    "workspaceUi.interval.daily": "每日",
    "workspaceUi.interval.weekly": "每周",
    "workspaceUi.interval.monthly": "每月",
    "workspaceUi.interval.lifetime": "累计",
    "workspaceUi.period": "周期",
    "workspaceUi.amount": "金额（美元）",
    "workspaceUi.saveError": "保存失败，请重试。",
    "workspaceUi.budgetsData": "预算与数据",
    "workspaceUi.budgetsDesc": "管理支出限制和数据共享。",
    "workspaceUi.budget": "工作空间预算",
    "workspaceUi.budgetDesc": "设置每日、每周、每月或累计支出上限。",
    "workspaceUi.noBudget": "未设置支出上限。",
    "workspaceUi.addBudget": "添加预算",
    "workspaceUi.edit": "编辑",
    "workspaceUi.remove": "移除",
    "workspaceUi.cancel": "取消",
    "workspaceUi.settingsDesc": "管理工作空间信息、支出控制和集成。",
    "workspaceUi.videoUnavailable": "本网关暂未接入视频投递 Webhook。",
    "workspaceUi.manageMembers": "管理成员",
    "workspaceUi.providers": "服务商",
    "workspaceUi.byokDesc": "在 WheelRouter 中使用你自己的服务商 API 密钥。",
    "workspaceUi.searchProviders": "搜索服务商…",
    "workspaceUi.availableProviders": "可用服务商",
    "workspaceUi.configured": "已配置",
    "workspaceUi.notConfigured": "未配置",
    "workspaceUi.providerKeys": "服务商密钥",
    "workspaceUi.costTier": "费用等级",
    "workspaceUi.lowDefault": "低（默认）",
    "workspaceUi.autoRouterUnavailable":
      "尚未启用自动选模型，可在下方配置默认服务商排序和默认模型。",
    "workspaceUi.searchName": "按名称搜索…",
    "workspaceUi.guardrailCreateHint":
      "创建防护策略后，可在列表中配置规则并分配 API 密钥。",
    "workspaceUi.guardrailAllowedModels": "仅允许模型（逗号分隔）",
    "workspaceUi.guardrailBlockedModels": "禁止模型（逗号分隔）",
    "workspaceUi.guardrailAllowedProviders": "仅允许供应商（逗号分隔）",
    "workspaceUi.guardrailBlockedProviders": "禁止供应商（逗号分隔）",
    "workspaceUi.guardrailBlankAll": "留空 = 允许全部",
    "workspaceUi.guardrailBlankNone": "留空 = 不禁止",
    "workspaceUi.guardrailManageAssignments": "管理",
    "workspaceUi.guardrailNoneAssigned": "未分配",
    "workspaceUi.guardrailMembersUnit": "位成员",
    "workspaceUi.guardrailKeysUnit": "个密钥",
    "workspaceUi.guardrailInvalidLimit": "请输入有效的非负月度花费上限。",
    "workspaceUi.guardrailSaveFailed": "无法保存此访问规则。",
    "workspaceUi.guardrailAssignmentFailed": "无法更新此分配。",

    "workspaceUi.keysDesc": "创建和管理 API 密钥。",
    "workspaceUi.refresh": "刷新文件",
    "workspaceUi.upload": "上传",
    "workspaceUi.close": "关闭",
    "workspaceUi.uploadFile": "上传文件",
    "workspaceUi.filesApi": "文件 API",
    "workspaceUi.filesDesc":
      "上传文件、在沙箱容器中引用文件，并获取 Shell 和 Bash 工具生成的文件。",
    "workspaceUi.filesUnavailableTitle": "尚未接入工作空间文件存储",
    "workspaceUi.filesUnavailable":
      "工作空间文件存储尚未配置，接入存储后可上传和浏览文件。",
    "workspaceUi.toolsUnavailable":
      "可用工具可在此启用；尚未接入并通过验证的执行服务会保持禁用并显示阻塞原因。",
    "workspaceUi.serverTools": "服务器工具",
    "workspaceUi.classifiersDesc":
      "为每次生成添加结构化元数据，用于 AI 用量报告。在活动页面查看聚合图表，每个工作空间最多创建 10 个分类器。",
    "workspaceUi.noClassifiers": "尚未配置分类器",
    "workspaceUi.createClassifier": "创建分类器",
    "workspaceUi.classifiersUnavailable":
      "分类服务尚未接入，启用自动生成标记服务后才能使用分类器。",
    "workspaceUi.destinationUnavailable": "尚未接入目标数据投递服务。",
    "workspaceUi.overviewDesc":
      "管理此工作空间的 API 密钥、路由规则、防护策略和配置。",
    "workspaceUi.toolGroup.web": "网页访问",
    "workspaceUi.toolGroup.multi": "多模型",
    "workspaceUi.toolGroup.code": "代码执行",
    "workspaceUi.toolGroup.editing": "文件与编辑",
    "workspaceUi.toolGroup.utilities": "实用工具",

    "common.openNavigation": "打开导航",
    "common.closeNavigation": "关闭导航",
    "workspaceUi.navigation": "工作空间导航",
    "workspaceUi.defaultWorkspace": "默认工作空间",
    "workspaceUi.files": "文件",
    "workspaceUi.tools": "工具",
    "workspaceUi.toolsDesc": "配置工作空间的服务器工具和插件。",
    "workspaceUi.weekUsage": "本周用量",
    "workspaceUi.viewActivity": "查看活动",
    "workspaceUi.noGuardrails": "无防护策略",

    "creditsFlow.card": "银行卡",
    "creditsFlow.crypto": "加密货币",
    "creditsFlow.methods": "付款方式",
    "creditsFlow.moreMethods": "其他付款方式",
    "creditsFlow.notAvailable": "暂不可用",
    "creditsFlow.cashAppUnavailable":
      "当前支付接入暂不支持 Cash App Pay，需要符合条件的美国 Stripe 商户账户。请选择银行卡或 Google Pay 继续。",
    "creditsFlow.googlePayHint":
      "前往 Stripe 安全收银台，在浏览器和钱包符合条件时使用 Google Pay。打开收银台不会扣款。",
    "creditsFlow.cryptoOneTime":
      "加密货币仅用于一次性购买，不能保存为自动充值方式。请选择金额，检查可用性并继续。",
    "creditsFlow.cryptoContinue": "使用加密货币继续",
    "creditsFlow.buy": "购买额度",
    "creditsFlow.add": "添加额度",
    "creditsFlow.auto": "自动充值",
    "creditsFlow.amount": "金额（美元）",
    "creditsFlow.total": "应付总额",
    "creditsFlow.purchase": "购买",
    "creditsFlow.addMethod": "添加支付方式",
    "creditsFlow.changeMethod": "更换支付方式",
    "creditsFlow.oneTime": "使用一次性支付方式",
    "creditsFlow.autoHint": "启用自动充值需要支持自动扣款的支付方式。",
    "creditsFlow.threshold": "余额低于以下金额时（美元）",
    "creditsFlow.usage": "查看用量",
    "creditsFlow.redeem": "兑换优惠码",
    "creditsFlow.amountRange": "请输入 5 至 10,000 美元的整数金额。",
    "creditsFlow.continue": "继续",
    "creditsFlow.loading": "加载中…",
    "creditsFlow.saveMethod": "保存付款方式",
    "creditsFlow.testMode": "测试模式 — 不会实际扣款",
    "creditsFlow.confirmFailed": "无法确认付款信息，请重试。",
    "creditsFlow.secureWalletHint":
      "Google Pay 需要 HTTPS。请前往 Stripe 安全收银台，使用当前设备支持的钱包。",
    "creditsFlow.secureCheckout": "打开安全收银台",
    "creditsFlow.retry": "重试",
    "creditsFlow.payment_not_configured":
      "本站尚未配置支付服务。完成支付配置后，才能添加付款方式或购买额度。",
    "creditsFlow.payment_unavailable":
      "暂时无法加载支付表单，请重试或选择其他支付方式。",
    "creditsFlow.crypto_not_available":
      "本站暂不支持加密货币支付。请关闭此窗口并关闭“使用加密货币”，改用银行卡支付。",
    "creditsFlow.processing":
      "支付信息已提交。请刷新查看确认后的支付方式或额度余额。",
    "creditsFlow.paymentStatusChecking":
      "已收到付款，正在检查当前余额和付款状态…",
    "creditsFlow.paymentStatusFailed":
      "暂时无法刷新付款状态。请勿重复付款；请重新检查现有付款状态。",
    "creditsFlow.paymentStatusReady": "付款状态和余额已是最新。",
    "creditsFlow.checkPaymentStatus": "重新检查付款状态",
    "dashboard.onboardingRefreshPending": "正在刷新设置指南…",
    "dashboard.onboardingRefreshFailed":
      "设置指南刷新失败，但 API 密钥已成功创建。",
    "dashboard.onboardingRefreshRetry": "重试",
    "dashboard.onboardingRefreshReady": "设置指南已是最新状态。",
    "creditsFlow.cryptoPending":
      "加密货币支付可能需要几分钟确认，确认到账后才会增加额度。",
    "billing.purchasesDisabledTitle": "内测赠送额度",
    "billing.purchasesDisabledBody": "充值、绑卡和自动充值暂未开放。请使用赠送额度，额度不足时联系支持。",
    "creditsFlow.saved": "已保存",
    "creditsFlow.saveFailed": "保存失败，请检查金额后重试。",
    "creditsFlow.refresh": "刷新余额和交易",
    "creditsFlow.available": "可用总额",
    "creditsFlow.balanceHint": "账户当前可用的按量计费额度。",
    "creditsFlow.payg": "按量计费余额",
    "creditsFlow.history": "交易历史",
    "creditsFlow.back": "返回余额",
    "creditsFlow.export": "导出 CSV",
    "creditsFlow.date": "日期",
    "creditsFlow.type": "类型",
    "creditsFlow.description": "说明",
    "creditsFlow.transactions": "笔交易",
    "creditsFlow.previous": "上一页",
    "creditsFlow.next": "下一页",
    "creditsFlow.historyError": "无法加载交易记录，请刷新后重试。",
    "creditsFlow.startBuilding": "开始使用 AI GATEWAY",
    "creditsFlow.redeemTitle": "兑换你的 WheelRouter 额度",
    "creditsFlow.redeemBody": "使用优惠码为你的账户添加额度。",
    "creditsFlow.promoCode": "优惠码",
    "creditsFlow.recipient": "额度将添加至",
    "creditsFlow.redeemButton": "兑换优惠码",
    "creditsFlow.invalidPromo": "此优惠码无效、已过期或不适用于当前账户。",
    "creditsFlow.usedPromo": "此优惠码已被兑换。",
    "creditsFlow.redeemed": "已为账户添加 {amount} 额度。",
    "creditsFlow.type.all": "全部",
    "creditsFlow.type.topup": "充值",
    "creditsFlow.type.debit": "用量扣费",
    "creditsFlow.type.grant": "赠送",
    "creditsFlow.type.adjustment": "调整",
    "creditsFlow.type.refund": "退款",
    "creditsFlow.type.dispute": "争议",
    "accountParity.overview": "概览",
    "accountParity.trends": "趋势",
    "accountParity.explore": "探索",
    "accountParity.unavailable": "此服务暂未配置该功能",
    "accountParity.notificationsSubtitle": "选择需要接收通知的事件。",
    "accountParity.budgetSpend": "预算与支出",
    "accountParity.chat": "聊天",
    "profileSummary.last30": "最近 30 天",
    "requestLog.tokens": "Token 数",
    "requestLog.cost": "费用",
    "requestLog.generations": "生成记录",
    "requestLog.sessions": "会话",
    "requestLog.date": "日期",
    "requestLog.model": "模型",
    "requestLog.provider": "最终服务商",
    "requestLog.generation": "生成 ID",
    "requestLog.status": "状态",
    "requestLog.key": "密钥",
    "requestLog.latency": "延迟",
    "requestLog.session": "会话",
    "requestLog.requests": "请求数",
    "requestLog.empty": "暂无记录",
    "requestLog.pageSessions": "当前页筛选后的请求日志所包含的会话。",
    "requestLog.active": "正常",
    "requestLog.disabled": "已禁用",
    "requestLog.expired": "已过期",

    "profileSummary.saveError": "暂时无法保存个人资料，请重试。",
    "profileSummary.email": "邮箱地址",
    "profileSummary.save": "保存",
    "profileSummary.close": "关闭",
    "profileSummary.period": "日期范围",
    "profileSummary.tokens": "令牌数",
    "profileSummary.spend": "支出",
    "profileSummary.requests": "请求数",
    "profileSummary.fullActivity": "查看完整用量",
    "profileSummary.topModels": "热门模型",
    "profileSummary.daily": "按日统计",
    "profileSummary.empty": "此时间段内没有用量",
    "profileSummary.loading": "正在加载用量…",
    "profileSummary.error": "无法加载用量，请重试。",

    "accountMenu.personal": "个人",
    "accountMenu.theme": "外观",
    "accountMenu.light": "浅色",
    "accountMenu.dark": "深色",
    "accountMenu.system": "跟随系统",
    "workspaceList.name": "名称",
    "workspaceList.description": "描述",
    "workspaceList.budget": "预算",
    "workspaceList.keys": "密钥",
    "workspaceList.actions": "操作",
    "workspaceList.noDescription": "暂无描述",
    "workspaceList.noLimit": "无限制",
    "workspaceList.daily": "/ 天",
    "workspaceList.weekly": "/ 周",
    "workspaceList.monthly": "/ 月",
    "workspaceList.lifetime": "总额度",
    "workspaceList.open": "打开工作区",
    "workspaceList.empty": "还没有工作区，创建一个即可开始。",
    "workspaceList.subtitle": "管理你的工作区及其配置。",
    "workspaceList.new": "新建工作区",

    "common.dashboard": "工作空间",
    "common.home": "首页",
    "common.workspaces": "工作空间",
    "common.operatorConsole": "运营控制台",
    "common.myWorkspaces": "工作空间",
    "common.docs": "文档",
    "common.examples": "示例",
    "common.chat": "Chat",
    "common.compare": "对比",
    "common.data": "数据",
    "common.datasets": "数据集",
    "common.downloadCsv": "CSV",
    "common.downloadJson": "JSON",
    "common.downloadJsonl": "JSONL",
    "common.enterprise": "企业版",
    "common.fusion": "Fusion",
    "common.benchmarks": "基准评测",
    "common.labs": "Labs",
    "common.models": "模型",
    "common.providers": "服务商",
    "common.previous": "上一页",
    "common.next": "下一页",
    "common.retry": "重试",
    "apps.pageStatus": "第 {page} / {total} 页",
    "providerDetail.notFoundEyebrow": "服务商",
    "providerDetail.notFoundTitle": "未找到该服务商",
    "providerDetail.models": "模型数",
    "providerDetail.dataPolicy": "数据策略",
    "providerDetail.dataPolicy.standard": "标准",
    "providerDetail.dataPolicy.configurable": "可配置",
    "providerDetail.dataPolicy.zero-data-retention": "零数据保留",
    "providerDetail.regions": "区域",
    "providerDetail.capabilities": "能力",
    "providerDetail.feature.streaming": "流式",
    "providerDetail.feature.tools": "工具调用",
    "providerDetail.feature.structuredOutputs": "结构化输出",
    "providerDetail.feature.byok": "BYOK",
    "providerDetail.feature.zeroDataRetention": "零数据保留",
    "providerDetail.feature.implicitCaching": "提示词缓存",
    "providerDetail.modelsTitle": "该服务商的模型",
    "providerDetail.noModels": "该服务商暂无模型。",
    "providerDetail.endpoints": "端点",
    "providerDetail.bestLatency": "最佳延迟",
    "providerDetail.availableEndpoints": "已配置路由",
    "providerDetail.availableEndpointsBody":
      "按端点状态统计已启用路由；真实观测遥测单独展示。",
    "providerDetail.observedAvailable": "已观测可用",
    "providerDetail.observedUnavailable": "已观测不可用",
    "providerDetail.sampleInsufficient": "遥测样本不足",
    "providerDetail.lowestInput": "最低输入价",
    "providerDetail.lowestInputBody":
      "该服务商本地模型端点中的最低 prompt token 价格。",
    "providerDetail.lowestOutput": "最低输出价",
    "providerDetail.lowestOutputBody":
      "该服务商本地模型端点中的最低 completion token 价格。",
    "providerDetail.routingPolicies": "共享/BYOK/ZDR",
    "providerDetail.routingPoliciesBody":
      "统计共享额度、BYOK 和零数据保留端点覆盖情况。",
    "providerDetail.endpointMatrix": "端点矩阵",
    "providerDetail.providersApi": "服务商 API",
    "providerDetail.noEndpoints": "该服务商暂无端点行。",
    "common.pricing": "价格",
    "common.playground": "调试台",
    "common.rankings": "排行榜",
    "common.roadmap": "路线图",
    "common.sdk": "SDK",
    "common.stateOfAi": "AI 状态",
    "common.status": "状态",
    "common.support": "支持",
    "common.signIn": "登录",
    "common.signOut": "退出登录",
    "common.signUp": "注册",
    "legal.documents": "条款与政策",
    "legal.updated": "更新日期：",
    "legal.contents": "本页目录",
    "legal.providerPolicies": "服务商政策目录",
    "legal.provider": "服务商",
    "legal.readTerms": "查看条款",
    "legal.readPrivacy": "查看隐私政策",
    "legal.checkProvider": "向服务商核实",
    "legal.questions": "联系支持",
    "legal.supportBody": "账号、计费或隐私问题，请访问",
    "authEntry.signUp": "注册",
    "authEntry.signIn": "登录",
    "authEntry.close": "关闭弹窗",
    "authEntry.social": "登录方式",
    "authEntry.with": "使用以下方式登录：",
    "authEntry.unavailable": "暂不可用",
    "authEntry.or": "或",
    "authEntry.firstName": "名字",
    "authEntry.lastName": "姓氏",
    "authEntry.optional": "选填",
    "authEntry.email": "邮箱地址",
    "authEntry.emailPlaceholder": "请输入邮箱地址",
    "authEntry.password": "密码",
    "authEntry.passwordPlaceholder": "创建密码",
    "authEntry.signInPasswordPlaceholder": "请输入密码",
    "authEntry.showPassword": "显示密码",
    "authEntry.hidePassword": "隐藏密码",
    "authEntry.agree": "我同意",
    "authEntry.acceptTerms": "请阅读并同意条款后继续。",
    "authEntry.and": "以及",
    "authEntry.terms": "服务条款",
    "authEntry.privacy": "隐私政策",
    "authEntry.models": "模型条款",
    "authEntry.continue": "继续",
    "authEntry.pending": "请稍候…",
    "authEntry.haveAccount": "已有账号？",
    "authEntry.needAccount": "还没有账号？",
    "authEntry.forgot": "忘记密码？",
    "authEntry.error": "暂时无法继续，请重试。",
    "authEntry.invitationRequired":
      "此账号首次登录前需要邀请。请让工作区管理员邀请该邮箱，然后重试。",
    "authEntry.wallet.missing":
      "请使用已安装 MetaMask 的浏览器，或在 MetaMask 应用的浏览器中打开此页面。",
    "authEntry.wallet.rejected": "已取消钱包连接或签名，你可以重新尝试。",
    "authEntry.wallet.pending":
      "MetaMask 已有待处理的连接或签名请求。请打开扩展确认或取消，再点击这里的 MetaMask 重试。刷新网页不会取消钱包里的请求。",
    "authEntry.wallet.failed": "钱包登录失败，请重新连接 MetaMask 后重试。",
    "authEntry.verifyEmail": "请查看邮件并验证邮箱，然后登录。",
    "common.createAccount": "创建账号",
    "common.modelCatalog": "模型目录",
    "common.allModels": "全部模型",
    "common.announcements": "公告",
    "common.activity": "活动",
    "common.apps": "应用",
    "common.apiReference": "API 参考",
    "common.copy": "复制",
    "common.bearerKeyRequired": "需要 Bearer API Key",
    "home.eyebrow": "独立可控的 AI SaaS 基础设施",
    "home.title": "WheelRouter",
    "home.subtitle":
      "基于 TanStack Start、Better Auth、PostgreSQL，已经具备 API Key、Provider 路由、用量统计和计费基础。",
    "home.checking": "正在检查登录状态...",
    "home.searchModels": "搜索模型",
    "palette.title": "搜索",
    "common.search": "搜索",
    "palette.placeholder": "搜索模型和页面…",
    "palette.empty": "无结果",
    "palette.recoveryChat": "Chat 失败下一步修复",
    "palette.recoveryPlayground": "Playground 失败下一步修复",
    "palette.recoveryFusion": "Fusion 路由交接",
    "palette.recoveryDocs": "Docs 首次成功恢复",
    "home.heroTitle": "面向 AI 模型的统一接口",
    "home.heroSubtitle":
      "一个兼容 OpenAI 的 API，同时覆盖模型发现、服务商路由、Credits、用量分析和自带服务商密钥。",
    "home.stepCreateKey": "1. 创建密钥",
    "home.stepPlayground": "2. 试用 Playground",
    "home.stepCopyCode": "3. 复制 SDK 代码",
    "home.openDashboard": "打开控制台",
    "home.openWorkspaces": "打开工作空间",
    "home.getApiKey": "获取 API Key",
    "home.exploreModels": "探索模型",
    "home.statSdk": "兼容 SDK",
    "home.statProviders": "已接入服务商",
    "home.statModels": "公开目录模型",
    "home.statByok": "加密密钥库",
    "home.statBuild": "当前版本",
    "home.metricsLabel": "网关指标",
    "home.featuredAgentsEyebrow": "精选 Agents",
    "home.featuredAgentsTitle": "基于网关构建的应用。",
    "home.viewApps": "查看应用",
    "home.featureOneApi": "一个 API 调用任意模型",
    "home.featureOneApiBody":
      "通过统一的 OpenAI 兼容接口调用模型，产品内置模型目录、文档和示例。",
    "home.featureRouting": "服务商路由",
    "home.featureRoutingBody":
      "支持服务商顺序、白名单、价格上限、Fallback、别名和多模型重试链路。",
    "home.featureUsage": "用量和成本控制",
    "home.featureUsageBody":
      "在控制台追踪请求、Token、成本、延迟、Credits、密钥限制、审计事件和账单历史。",
    "home.featureByok": "BYOK 和数据策略",
    "home.featureByokBody":
      "现在可把服务商密钥存入加密密钥库，路由策略和企业控制能力已进入路线图。",
    "home.trustEyebrow": "可信入口",
    "home.trustTitle": "生产流量前先验证网关。",
    "home.trustStatus": "实时状态",
    "home.trustStatusBody": "查看服务商健康、事件历史、JSON 状态和 RSS 订阅。",
    "home.trustPricing": "透明价格",
    "home.trustPricingBody": "查看充值包、BYOK 策略和当前模型 token 价格。",
    "home.trustApi": "API 合约",
    "home.trustApiBody": "检查 OpenAI 兼容端点、示例、错误和 OpenAPI 文件。",
    "home.trustDatasets": "公开数据集",
    "home.trustDatasetsBody":
      "下载带引用响应头的模型、服务商和应用日维度数据。",
    "home.featuredModelsEyebrow": "精选模型",
    "home.featuredModelsTitle": "从可靠的默认模型开始。",
    "home.viewModels": "查看模型",
    "home.announcementsEyebrow": "最近更新",
    "home.announcementsTitle": "网关最新变化。",
    "home.agentCoding": "编程 Agent",
    "home.agentCodingTag": "编程",
    "home.agentResearch": "研究 Agent",
    "home.agentResearchTag": "研究",
    "home.agentSupport": "客服 Copilot",
    "home.agentSupportTag": "客服",
    "home.announcementPlaygroundTitle": "可分享的 Playground 试用链路",
    "home.announcementPlaygroundBody":
      "Chat、模型目录、Compare、Pricing 和模型详情页现在都能把选中模型带入 Playground，并支持安全分享链接。",
    "home.announcementAppsTitle": "公开应用目录和归因",
    "home.announcementAppsBody":
      "注册客户端应用、验证所有权，并发布公开应用排行页面。",
    "home.announcementRoutingTitle": "OpenRouter 风格路由策略",
    "home.announcementRoutingBody":
      "服务商顺序、白名单、Fallback、价格上限和数据策略过滤已进入网关链路。",
    "home.announcementBillingTitle": "Credits 钱包和收据",
    "home.announcementBillingBody":
      "Stripe 事件、Credit ledger、收据、低余额设置和账单导出已准备好接生产配置。",
    "home.footerBody":
      "一个可自托管的 AI 网关，覆盖模型发现、路由、Credits 和开发者友好的兼容接口。",
    "home.footerProduct": "产品",
    "home.footerDevelopers": "开发者",
    "home.footerCompany": "公司",
    "home.footerConnect": "连接",
    "announcements.eyebrow": "公告",
    "announcements.title": "跟踪网关的发布节奏。",
    "announcements.subtitle":
      "记录公开产品面、兼容性变化、路由策略、计费就绪度和开发者体验的版本更新。",
    "announcements.summaryLabel": "公告摘要",
    "announcements.summaryPosts": "已发布更新",
    "announcements.summaryLatest": "最新里程碑",
    "announcements.summaryStatus": "运营入口",
    "announcements.summaryStatusValue": "状态",
    "announcements.readMore": "查看功能面",
    "announcements.labelPlatform": "平台",
    "announcements.labelRouting": "路由",
    "announcements.labelBilling": "计费",
    "support.eyebrow": "支持",
    "support.routingEyebrow": "路由排障",
    "support.routingTitle": "服务商策略冲突",
    "support.routingBody":
      "结合 Dashboard 路由模拟和 openrouter_metadata.filtered_routes 使用这些原因码，解释服务商为何在回退前被跳过。若价格限制、能力策略或服务商可用性影响了路由，请复制 Dashboard 诊断信息。",
    "support.routingExample": "示例",
    "apiReference.routingReasons": "路由过滤原因",
    "apiReference.routingReasonCode": "原因码",
    "apiReference.routingReasonMeaning": "含义",
    "apiReference.routingReasonAction": "处理建议",
    "routing.filterReason.data_policy_mismatch.label":
      "数据策略要求更严格的服务商",
    "routing.filterReason.data_policy_mismatch.action":
      "改用支持零数据保留的路由；仅对非敏感流量放宽 data_collection/zdr。",
    "routing.filterReason.data_policy_mismatch.example":
      "provider.zdr=true 会排除未声明支持零数据保留的端点。",
    "routing.filterReason.distillable_text_required.label":
      "不支持可蒸馏文本策略",
    "routing.filterReason.distillable_text_required.action":
      "选择明确支持可蒸馏文本的服务商。",
    "routing.filterReason.distillable_text_required.example":
      "请求要求可蒸馏文本，但该端点未声明此能力。",
    "routing.filterReason.max_price_exceeded.label": "将超过价格上限",
    "routing.filterReason.max_price_exceeded.action":
      "提高 max_price，或在重试前选择更便宜的模型或服务商。",
    "routing.filterReason.max_price_exceeded.example":
      "provider.max_price.completion 低于端点的输出 Token 价格。",
    "routing.filterReason.model_parameter_unsupported.label": "不支持请求参数",
    "routing.filterReason.model_parameter_unsupported.action":
      "移除不支持的请求参数，或改用明确支持这些参数的模型。",
    "routing.filterReason.model_parameter_unsupported.example":
      "provider.require_parameters=true 会排除不支持某个请求参数的端点。",
    "routing.filterReason.prompt_cache_control_unsupported.label":
      "不支持提示词缓存控制",
    "routing.filterReason.prompt_cache_control_unsupported.action":
      "关闭 cache_control，或改用支持 Anthropic 缓存的路由。",
    "routing.filterReason.prompt_cache_control_unsupported.example":
      "请求包含 cache_control，但该端点没有经过认证的提示词缓存支持。",
    "routing.filterReason.provider_capability_missing.label":
      "缺少所需的服务商能力",
    "routing.filterReason.provider_capability_missing.action":
      "选择具备所需工具调用或 JSON 能力的服务商。",
    "routing.filterReason.provider_capability_missing.example":
      "请求包含工具调用或 JSON 输出，但该端点缺少对应能力。",
    "routing.filterReason.provider_ignored.label": "策略已忽略此服务商",
    "routing.filterReason.provider_ignored.action":
      "放宽 provider.ignore；若用户有意屏蔽此路由，则选择其他服务商。",
    "routing.filterReason.provider_ignored.example":
      "provider.ignore 包含了此服务商标识。",
    "routing.filterReason.provider_not_in_only.label": "服务商不在 only 列表中",
    "routing.filterReason.provider_not_in_only.action":
      "将服务商加入 only，或清除仅限指定服务商的约束。",
    "routing.filterReason.provider_not_in_only.example":
      "provider.only 指定了其他服务商，因此排除了此服务商。",
    "routing.filterReason.provider_not_in_order.label":
      "服务商不在 order 列表中",
    "routing.filterReason.provider_not_in_order.action":
      "将服务商加入 order，或移除自定义顺序约束。",
    "routing.filterReason.provider_not_in_order.example":
      "严格的 provider.order 会排除未列出的路由。",
    "routing.filterReason.provider_unavailable.label": "服务商当前不可用",
    "routing.filterReason.provider_unavailable.action":
      "先检查服务商状态页和近期健康信号，再升级至服务商支持。",
    "routing.filterReason.provider_unavailable.example":
      "端点已禁用，或当前未通过服务商健康检查。",
    "routing.filterReason.quantization_mismatch.label": "量化方式与策略不匹配",
    "routing.filterReason.quantization_mismatch.action":
      "放宽 quantizations，或选择量化方式匹配的模型。",
    "routing.filterReason.quantization_mismatch.example":
      "provider.quantizations 不包含该端点的量化方式。",
    "support.title": "您好，需要什么帮助？",
    "support.subtitle":
      "查阅文档、检查账号与计费详情、查看服务商状态，或准备企业级部署。",
    "support.resourcesLabel": "支持资源",
    "support.open": "打开",
    "support.api": "API 和 SDK 集成",
    "support.apiBody":
      "检查鉴权、OpenAI 兼容端点、请求参数、路由 Header 和可复制的 SDK 示例。",
    "support.apiLabel": "开发者",
    "support.billing": "Credits 和计费",
    "support.billingBody":
      "查看钱包余额、ledger 记录、充值状态、Stripe 引用、收据和低余额设置。",
    "support.billingLabel": "账号",
    "support.status": "服务商状态",
    "support.statusBody":
      "查看服务商健康、加权延迟、上游错误率、近期事件和功能可用性。",
    "support.statusLabel": "运营",
    "support.security": "安全和企业",
    "support.securityBody":
      "在更大规模上线前，查看身份、策略、隐私、审计、工作区和商业就绪度。",
    "support.securityLabel": "企业",
    "support.readinessEyebrow": "支持就绪度",
    "support.readinessTitle": "先让支持可观测，再接入工单队列。",
    "support.readinessBody":
      "商业化网关需要自助答案、账号证据、实时状态，后续再接带审计上下文的人工升级。",
    "support.ready": "已就绪",
    "support.partial": "部分就绪",
    "support.planned": "计划中",
    "support.readyDocs": "自助文档",
    "support.readyDocsBody":
      "文档、API 参考、示例、Playground 和模型页面已经覆盖第一条集成路径。",
    "support.readyStatus": "状态可见性",
    "support.readyStatusBody":
      "公开状态页提供服务商健康和事件上下文，未登录用户也能查看。",
    "support.readyBilling": "计费证据",
    "support.readyBillingBody":
      "计费页面已经展示 ledger、Stripe 引用、收据和导出，生产 Stripe 仍在最终配置阶段。",
    "support.readyHuman": "人工升级",
    "support.readyHumanBody":
      "专用支持邮箱、工单编号、SLA 计时和管理员支持控制台会在商业版本加入。",
    "support.billingOpsEyebrow": "计费运维",
    "support.billingOpsTitle": "账号计费排查入口",
    "support.billingOpsBody":
      "客服或财务复核时，可以用这些登录态接口查看 credits、发票、收据、预算风险和对账导出。",
    "support.billingOpsConsole": "计费控制台",
    "support.billingOpsConsoleBody":
      "查看钱包余额、充值控制、花费保护、成本归因、收据链接和带范围的导出 URL。",
    "support.billingOpsConsoleLabel": "控制台",
    "support.billingOpsInvestigation": "排查快照 API",
    "support.billingOpsInvestigationBody":
      "打开单个账号快照，包含钱包状态、warning 告警、Key 风险、最近流水和收据。",
    "support.billingOpsInvestigationLabel": "快照",
    "support.billingOpsTicketManifest": "工单清单",
    "support.billingOpsTicketManifestBody":
      "在一个已鉴权清单里列出所有 billing 支持工单草稿队列，并附带 ticket、CSV、报告和处理链接。",
    "support.billingOpsTicketManifestLabel": "工单",
    "support.billingOpsTicketManifestReport": "工单清单报告",
    "support.billingOpsTicketManifestReportBody":
      "下载 Markdown 交接报告，按队列汇总 billing 支持工单，并附带 ticket、CSV、报告和处理链接。",
    "support.billingOpsTicketManifestReportLabel": "Markdown",
    "support.billingOpsTicketManifestWarnings": "Warning 工单清单",
    "support.billingOpsTicketManifestWarningsBody":
      "只打开 warning 级别的 billing 支持队列，便于快速处理支付、收据、预算和 API Key 风险。",
    "support.billingOpsTicketManifestWarningsLabel": "Warnings",
    "support.billingOpsTicketManifestWarningsCsv": "Warning 工单 CSV",
    "support.billingOpsTicketManifestWarningsCsvBody":
      "将 warning 级别的 billing 支持队列导出为 CSV，便于表格分析、批量导入工单或交接给财务。",
    "support.billingOpsTicketManifestWarningsCsvLabel": "CSV",
    "support.billingOpsTicketManifestWarningsTicket": "Warning 工单草稿",
    "support.billingOpsTicketManifestWarningsTicketBody":
      "为筛选后的 warning 队列清单生成一个带 vendor media type 的 billing 支持总工单草稿。",
    "support.billingOpsTicketManifestWarningsTicketLabel": "工单",
    "support.billingOpsTicketManifestRunbook": "自动任务 Runbook",
    "support.billingOpsTicketManifestRunbookBody":
      "生成下一次 heartbeat 可直接消费的任务包，包含优先队列、验收标准、导出链接和聚焦验证命令。",
    "support.billingOpsTicketManifestRunbookLabel": "Runbook",
    "support.billingOpsTicketManifestNextInput": "Heartbeat 下一步输入",
    "support.billingOpsTicketManifestNextInputBody":
      "生成可被自动任务消费的输入包，强制下一次 15 分钟 heartbeat 完成 50+ 个有意义的产品或验证事项。",
    "support.billingOpsTicketManifestNextInputLabel": "下一步输入",
    "support.billingOpsTicketManifestNextInputMarkdown": "下一步输入 Markdown",
    "support.billingOpsTicketManifestNextInputMarkdownBody":
      "把 heartbeat 下一步输入下载成 Markdown 交接文档，包含 ready/blocked 工作项、入口和验证命令。",
    "support.billingOpsTicketManifestNextInputMarkdownLabel": "Markdown",
    "support.billingOpsTicketManifestNextInputCsv": "下一步输入 CSV",
    "support.billingOpsTicketManifestNextInputCsvBody":
      "把 heartbeat 下一步输入下载成 CSV 执行队列，便于运营、表格或后续自动任务直接消费。",
    "support.billingOpsTicketManifestNextInputCsvLabel": "CSV",
    "support.billingOpsTicketManifestRuntimeManifest": "运行时清单",
    "support.billingOpsTicketManifestRuntimeManifestBody":
      "把运行时阻塞、支持队列任务、入口链接和下一轮 heartbeat 输入合并成一个可被机器消费的自动任务包。",
    "support.billingOpsTicketManifestRuntimeManifestLabel": "运行时",
    "support.billingOpsTicketManifestRuntimeBlockers": "运行时阻塞",
    "support.billingOpsTicketManifestRuntimeBlockersBody":
      "打开当前运行时阻塞包，包含失败检查、处理动作、证据和验证命令。",
    "support.billingOpsTicketManifestRuntimeBlockersLabel": "阻塞 JSON",
    "support.billingOpsTicketManifestRuntimeBlockersMarkdown":
      "运行时阻塞 Markdown",
    "support.billingOpsTicketManifestRuntimeBlockersMarkdownBody":
      "下载 Markdown 版运行时阻塞包，供支持团队和下一轮 heartbeat 交接。",
    "support.billingOpsTicketManifestRuntimeBlockersMarkdownLabel":
      "阻塞 Markdown",
    "support.billingOpsTicketManifestRuntimeBlockersCsv": "运行时阻塞 CSV",
    "support.billingOpsTicketManifestRuntimeBlockersCsvBody":
      "以 CSV 导出运行时阻塞行，方便队列导入和环境跟进。",
    "support.billingOpsTicketManifestRuntimeBlockersCsvLabel": "阻塞 CSV",
    "support.billingOpsTicketManifestRuntimeRemediationPlan": "运行时修复计划",
    "support.billingOpsTicketManifestRuntimeRemediationPlanBody":
      "把运行时阻塞转成有优先级的修复计划，包含支持工单证据、预期信号和下一轮 heartbeat 输入。",
    "support.billingOpsTicketManifestRuntimeRemediationPlanLabel": "修复 JSON",
    "support.billingOpsTicketManifestRuntimeRemediationPlanMarkdown":
      "运行时修复 Markdown",
    "support.billingOpsTicketManifestRuntimeRemediationPlanMarkdownBody":
      "下载 Markdown 版修复计划，方便支持团队和环境负责人交接。",
    "support.billingOpsTicketManifestRuntimeRemediationPlanMarkdownLabel":
      "修复 Markdown",
    "support.billingOpsTicketManifestRuntimeRemediationPlanCsv":
      "运行时修复 CSV",
    "support.billingOpsTicketManifestRuntimeRemediationPlanCsvBody":
      "以 CSV 导出优先级修复项，供操作队列和后续跟进使用。",
    "support.billingOpsTicketManifestRuntimeRemediationPlanCsvLabel":
      "修复 CSV",
    "support.billingOpsTicketManifestRoutingDiagnostic": "路由诊断包",
    "support.billingOpsTicketManifestRoutingDiagnosticBody":
      "导出路由支持包，包含模拟请求模板、support_diagnostic 字段、50 项 ready 检查和下一轮 heartbeat 输入。",
    "support.billingOpsTicketManifestRoutingDiagnosticLabel": "诊断 JSON",
    "support.billingOpsTicketManifestRoutingDiagnosticMarkdown":
      "路由诊断 Markdown",
    "support.billingOpsTicketManifestRoutingDiagnosticMarkdownBody":
      "下载 Markdown 版路由诊断交接文档，包含请求模板、预期字段和工单证据。",
    "support.billingOpsTicketManifestRoutingDiagnosticMarkdownLabel":
      "诊断 Markdown",
    "support.billingOpsTicketManifestRoutingDiagnosticCsv": "路由诊断 CSV",
    "support.billingOpsTicketManifestRoutingDiagnosticCsvBody":
      "以 CSV 导出路由诊断检查项，供操作队列和支持工单跟进使用。",
    "support.billingOpsTicketManifestRoutingDiagnosticCsvLabel": "诊断 CSV",
    "support.billingOpsTicketManifestRoutingDiagnosticTicket": "路由诊断工单",
    "support.billingOpsTicketManifestRoutingDiagnosticTicketBody":
      "生成支持工单草稿，附带路由诊断包、请求模板、预期字段、检查项和下一轮 heartbeat 输入。",
    "support.billingOpsTicketManifestRoutingDiagnosticTicketLabel": "诊断工单",
    "support.billingOpsTicketManifestWorkOrder": "自动任务工单",
    "support.billingOpsTicketManifestWorkOrderBody":
      "生成排序后的 50+ 项执行计划，包含证据链接、预期输出、阻塞项和下一轮 heartbeat 输入。",
    "support.billingOpsTicketManifestWorkOrderLabel": "工单",
    "support.billingOpsTicketManifestWorkOrderMarkdown": "工单 Markdown",
    "support.billingOpsTicketManifestWorkOrderMarkdownBody":
      "把排序后的 50+ 项工单下载为可直接交给支持或财务运营的 Markdown 交接文档。",
    "support.billingOpsTicketManifestWorkOrderMarkdownLabel": "Markdown",
    "support.billingOpsTicketManifestWorkOrderCsv": "工单 CSV",
    "support.billingOpsTicketManifestWorkOrderCsvBody":
      "把排序后的 50+ 项工单下载为 CSV 检查清单，包含证据链接和下一轮 heartbeat 输入。",
    "support.billingOpsTicketManifestWorkOrderCsvLabel": "CSV",
    "support.billingOpsTicketManifestOperatorChecklist": "Ready 执行清单",
    "support.billingOpsTicketManifestOperatorChecklistBody":
      "打开按状态过滤的执行清单，把下次 15 分钟 heartbeat 的 ready、blocked 和 done 项分开消费。",
    "support.billingOpsTicketManifestOperatorChecklistLabel": "Ready",
    "support.billingOpsTicketManifestOperatorChecklistMarkdown":
      "Ready 清单 Markdown",
    "support.billingOpsTicketManifestOperatorChecklistMarkdownBody":
      "下载 ready 工作项 Markdown 交接文档，包含状态原因、owner 提示、证据链接和验证命令。",
    "support.billingOpsTicketManifestOperatorChecklistMarkdownLabel":
      "清单 Markdown",
    "support.billingOpsTicketManifestOperatorChecklistJsonl":
      "Ready 清单 JSONL",
    "support.billingOpsTicketManifestOperatorChecklistJsonlBody":
      "按每行一个 ready 工作项下载 JSONL，供队列摄取、自动重试和下次 heartbeat 交接使用。",
    "support.billingOpsTicketManifestOperatorChecklistJsonlLabel": "清单 JSONL",
    "support.billingOpsTicketManifestOperatorChecklistCsv": "Ready 清单 CSV",
    "support.billingOpsTicketManifestOperatorChecklistCsvBody":
      "下载 ready 工作项 CSV，包含 owner 提示、验证命令、证据链接和下次 heartbeat 输入。",
    "support.billingOpsTicketManifestOperatorChecklistCsvLabel": "清单 CSV",
    "support.billingOpsTicketManifestOperatorDispatch": "Operator 调度计划",
    "support.billingOpsTicketManifestOperatorDispatchBody":
      "把 ready 工作项按 lane 分组成可执行批次，包含 source rank、证据链接、下一步 API 和验证命令。",
    "support.billingOpsTicketManifestOperatorDispatchLabel": "调度",
    "support.billingOpsTicketManifestOperatorDispatchMarkdown": "调度 Markdown",
    "support.billingOpsTicketManifestOperatorDispatchMarkdownBody":
      "下载按 lane 分组的调度计划 Markdown，供客服、财务或自动任务执行者交接。",
    "support.billingOpsTicketManifestOperatorDispatchMarkdownLabel":
      "调度 Markdown",
    "support.billingOpsTicketManifestOperatorDispatchJsonl": "调度 JSONL",
    "support.billingOpsTicketManifestOperatorDispatchJsonlBody":
      "按每行一个 queued dispatch item 输出 JSONL，供自动队列摄取和重试 worker 使用。",
    "support.billingOpsTicketManifestOperatorDispatchJsonlLabel": "调度 JSONL",
    "support.billingOpsTicketManifestOperatorDispatchCsv": "调度 CSV",
    "support.billingOpsTicketManifestOperatorDispatchCsvBody":
      "导出 queued dispatch rows，包含 lane、source rank、证据、owner 和验证命令。",
    "support.billingOpsTicketManifestOperatorDispatchCsvLabel": "调度 CSV",
    "support.billingOpsTicketManifestOperatorDispatchReport": "调度报告",
    "support.billingOpsTicketManifestOperatorDispatchReportBody":
      "汇总 ready lane、验证命令、风险、入口和下次 heartbeat 输入，供下一轮 15 分钟 operator 直接消费。",
    "support.billingOpsTicketManifestOperatorDispatchReportLabel": "调度报告",
    "support.billingOpsTicketManifestOperatorDispatchReportMarkdown":
      "调度报告 Markdown",
    "support.billingOpsTicketManifestOperatorDispatchReportMarkdownBody":
      "下载 lane 报告 Markdown，包含风险、缓解措施和下一步要消费的 API。",
    "support.billingOpsTicketManifestOperatorDispatchReportMarkdownLabel":
      "报告 Markdown",
    "support.billingOpsTicketManifestOperatorDispatchReportCsv": "调度报告 CSV",
    "support.billingOpsTicketManifestOperatorDispatchReportCsvBody":
      "按执行 lane 导出 CSV，包含 owner 提示、source rank、证据链接和验证命令。",
    "support.billingOpsTicketManifestOperatorDispatchReportCsvLabel":
      "报告 CSV",
    "support.billingOpsTicketManifestOperatorBrief": "Operator 摘要",
    "support.billingOpsTicketManifestOperatorBriefBody":
      "打开紧凑版下次 heartbeat 摘要，包含首个 ready lane、dispatch id、支持链接、风险和验证命令。",
    "support.billingOpsTicketManifestOperatorBriefLabel": "摘要",
    "support.billingOpsTicketManifestOperatorBriefMarkdown":
      "Operator 摘要 Markdown",
    "support.billingOpsTicketManifestOperatorBriefMarkdownBody":
      "下载紧凑版 operator 摘要 Markdown，供下一轮 15 分钟 heartbeat 交接使用。",
    "support.billingOpsTicketManifestOperatorBriefMarkdownLabel":
      "摘要 Markdown",
    "support.billingOpsTicketManifestOperatorBriefCsv": "Operator 摘要 CSV",
    "support.billingOpsTicketManifestOperatorBriefCsvBody":
      "以紧凑 CSV 导出最高优先级执行 lane，包含 dispatch id、证据和验证命令。",
    "support.billingOpsTicketManifestOperatorBriefCsvLabel": "摘要 CSV",
    "support.billingOpsTicketManifestOperatorReadyPack": "Operator Ready Pack",
    "support.billingOpsTicketManifestOperatorReadyPackBody":
      "打开前 50 个 ready dispatch item，包含 lane 上下文、证据、验证命令、阻塞项和下一轮 heartbeat 输入。",
    "support.billingOpsTicketManifestOperatorReadyPackLabel": "Ready Pack",
    "support.billingOpsTicketManifestOperatorReadyPackMarkdown":
      "Operator Ready Pack Markdown",
    "support.billingOpsTicketManifestOperatorReadyPackMarkdownBody":
      "下载 ready pack Markdown，供下一轮 15 分钟 heartbeat 交接使用。",
    "support.billingOpsTicketManifestOperatorReadyPackMarkdownLabel":
      "Ready Pack Markdown",
    "support.billingOpsTicketManifestOperatorReadyPackCsv":
      "Operator Ready Pack CSV",
    "support.billingOpsTicketManifestOperatorReadyPackCsvBody":
      "以 CSV 导出 ready execution items，供支持或自动化队列消费。",
    "support.billingOpsTicketManifestOperatorReadyPackCsvLabel":
      "Ready Pack CSV",
    "support.billingOpsTicketManifestOperatorReadyPackReport":
      "Ready Pack 报告",
    "support.billingOpsTicketManifestOperatorReadyPackReportBody":
      "打开 ready-pack 验收报告，查看 lane 覆盖、验证覆盖、阻塞项和下一轮 heartbeat 交接输入。",
    "support.billingOpsTicketManifestOperatorReadyPackReportLabel":
      "Ready 报告",
    "support.billingOpsTicketManifestOperatorReadyPackReportMarkdown":
      "Ready Pack 报告 Markdown",
    "support.billingOpsTicketManifestOperatorReadyPackReportMarkdownBody":
      "下载 ready-pack 验收报告 Markdown，供下一轮 15 分钟 heartbeat 前交接使用。",
    "support.billingOpsTicketManifestOperatorReadyPackReportMarkdownLabel":
      "Ready 报告 Markdown",
    "support.billingOpsTicketManifestOperatorReadyPackReportCsv":
      "Ready Pack 报告 CSV",
    "support.billingOpsTicketManifestOperatorReadyPackReportCsvBody":
      "以 CSV 导出 lane 覆盖和验收检查，供自动化队列消费。",
    "support.billingOpsTicketManifestOperatorReadyPackReportCsvLabel":
      "Ready 报告 CSV",
    "support.billingOpsTicketManifestOperatorApplyRequestPack": "Apply 请求包",
    "support.billingOpsTicketManifestOperatorApplyRequestPackBody":
      "打开 API-key 关闭流程的 apply 与审计验证请求，包含关闭、重开、等待回执的支持动作决策。",
    "support.billingOpsTicketManifestOperatorApplyRequestPackLabel": "Apply 包",
    "support.billingOpsTicketManifestOperatorApplyRequestPackMarkdown":
      "Apply 请求包 Markdown",
    "support.billingOpsTicketManifestOperatorApplyRequestPackMarkdownBody":
      "下载 API-key 关闭动作 apply 请求包 Markdown，供运营交接使用。",
    "support.billingOpsTicketManifestOperatorApplyRequestPackMarkdownLabel":
      "Apply Markdown",
    "support.billingOpsTicketManifestOperatorApplyRequestPackCsv":
      "Apply 请求包 CSV",
    "support.billingOpsTicketManifestOperatorApplyRequestPackCsvBody":
      "以 CSV 导出每条 API-key 关闭动作的 apply 请求、审计验证请求、证据和下一步。",
    "support.billingOpsTicketManifestOperatorApplyRequestPackCsvLabel":
      "Apply CSV",
    "support.billingOpsTicketManifestOperatorApplyReceipt": "Apply 回执 API",
    "support.billingOpsTicketManifestOperatorApplyReceiptBody":
      "向这里 POST apply_operator_request 请求体，把结构化关闭、重开或等待回执持久化到支持动作日志。",
    "support.billingOpsTicketManifestOperatorApplyReceiptLabel": "POST 回执",
    "support.billingOpsTicketManifestSupportActionLog": "支持动作日志",
    "support.billingOpsTicketManifestSupportActionLogBody":
      "打开已持久化的 operator apply 回执，包含操作者、证据、审计验证和动作日志 ID，供支持关闭工单。",
    "support.billingOpsTicketManifestSupportActionLogLabel": "动作日志",
    "support.billingOpsTicketManifestSupportActionLogMarkdown":
      "支持动作日志 Markdown",
    "support.billingOpsTicketManifestSupportActionLogMarkdownBody":
      "下载已持久化支持动作的 Markdown 交接材料，供 operator 复核和工单关闭使用。",
    "support.billingOpsTicketManifestSupportActionLogMarkdownLabel":
      "日志 Markdown",
    "support.billingOpsTicketManifestSupportActionLogCsv": "支持动作日志 CSV",
    "support.billingOpsTicketManifestSupportActionLogCsvBody":
      "以 CSV 导出已持久化支持动作，供支持队列、审计复核和账务运营使用。",
    "support.billingOpsTicketManifestSupportActionLogCsvLabel": "日志 CSV",
    "support.billingOpsApiKeyCreateFailureLog": "API Key 创建失败入口",
    "support.billingOpsApiKeyCreateFailureLogBody":
      "只打开 Dashboard 提交的 API Key 创建失败回执，包含操作者、工作区、控制项和客服诊断证据。",
    "support.billingOpsApiKeyCreateFailureLogLabel": "Key 失败",
    "support.billingOpsApiKeyCreateFailureMarkdown": "API Key 失败 Markdown",
    "support.billingOpsApiKeyCreateFailureMarkdownBody":
      "将已记录的 API Key 创建失败诊断下载为支持交接，用于重试、鉴权和工作区排查。",
    "support.billingOpsApiKeyCreateFailureMarkdownLabel": "失败 Markdown",
    "support.billingOpsApiKeyCreateFailureCsv": "API Key 失败 CSV",
    "support.billingOpsApiKeyCreateFailureCsvBody":
      "将 API Key 创建失败回执导出为 CSV，用于支持队列和运营跟进。",
    "support.billingOpsApiKeyCreateFailureCsvLabel": "失败 CSV",
    "support.billingOpsApiKeyCreateFailureRetryable": "可重试 API Key 失败",
    "support.billingOpsApiKeyCreateFailureRetryableBody":
      "打开 retry guidance 允许用户或客服安全重试的创建 Key 失败回执。",
    "support.billingOpsApiKeyCreateFailureRetryableLabel": "可重试",
    "support.billingOpsApiKeyCreateFailureRefreshSession":
      "需刷新会话的 Key 失败",
    "support.billingOpsApiKeyCreateFailureRefreshSessionBody":
      "打开 guidance 要求用户刷新会话后再重试的创建 Key 失败回执。",
    "support.billingOpsApiKeyCreateFailureRefreshSessionLabel": "刷新会话",
    "support.billingOpsApiKeyRetryOutcomeReceipt": "API Key 重试结果回执",
    "support.billingOpsApiKeyRetryOutcomeReceiptBody":
      "记录按 guidance 重试后是否已创建 Key，或是否仍被阻塞，并返回支持工单关闭证据。",
    "support.billingOpsApiKeyRetryOutcomeReceiptLabel": "重试结果",
    "support.billingOpsApiKeyModelsProbeFailureLog": "API Key 模型探测失败",
    "support.billingOpsApiKeyModelsProbeFailureLogBody":
      "打开 Dashboard 提交的 /v1/models 探测回执，包含端点状态、模型数量、Key last4 和非敏感支持证据。",
    "support.billingOpsApiKeyModelsProbeFailureLogLabel": "模型探测",
    "support.billingOpsApiKeyModelsProbeFailureMarkdown":
      "模型探测失败 Markdown",
    "support.billingOpsApiKeyModelsProbeFailureMarkdownBody":
      "将已记录的 API Key /v1/models 探测失败下载为 Markdown 交接，用于目录、鉴权和网关就绪度排查。",
    "support.billingOpsApiKeyModelsProbeFailureMarkdownLabel": "探测 Markdown",
    "support.billingOpsApiKeyModelsProbeFailureCsv": "模型探测失败 CSV",
    "support.billingOpsApiKeyModelsProbeFailureCsvBody":
      "将 API Key /v1/models 探测回执导出为 CSV，用于支持队列和端点可用性跟进。",
    "support.billingOpsApiKeyModelsProbeFailureCsvLabel": "探测 CSV",
    "support.apiKeyRetryOutcomeTitle": "API Key 重试结果控制台",
    "support.apiKeyRetryOutcomeBody":
      "加载可重试的 API Key 创建失败记录，预填精确的源 action-log id，并记录按 guidance 重试后是否已创建 Key 或仍需支持跟进。",
    "support.apiKeyRetryOutcomeRowsTitle": "可重试失败回执",
    "support.apiKeyRetryOutcomeRowsLoad": "加载可重试失败",
    "support.apiKeyRetryOutcomeRowsLoading": "正在加载失败记录...",
    "support.apiKeyRetryOutcomeRowsSelect": "选择源动作日志行",
    "support.apiKeyRetryOutcomeMissingKey":
      "加载可重试 API Key 失败前需要填写管理 Key。",
    "support.apiKeyRetryOutcomeEmpty":
      "当前队列没有匹配的可重试 API Key 失败回执。",
    "support.apiKeyRetryOutcomePrefilledNote": "已根据源动作日志准备重试结果：",
    "support.apiKeyRetryOutcomeActionLogId": "源 action-log id",
    "support.apiKeyRetryOutcomeRetryAction": "重试动作",
    "support.apiKeyRetryOutcomeResult": "重试结果",
    "support.apiKeyRetryOutcomeNotePlaceholder":
      "描述客服或用户重试 API Key 创建后的结果。",
    "support.apiKeyRetryOutcomeExactSource": "精确源日志",
    "support.apiKeyRetryOutcomeRefreshSessionQueue": "刷新会话队列",
    "support.apiKeyRetryOutcomeSubmit": "记录重试结果",
    "support.apiKeyRetryOutcomeSubmitting": "正在记录结果...",
    "support.apiKeyRetryOutcomeInvalidResponse": "重试结果响应不是有效 JSON。",
    "support.apiKeyRetryOutcomeRecorded": "重试结果已记录",
    "support.apiKeyRetryOutcomeBlocked": "重试结果被阻塞",
    "support.apiKeyRetryOutcomeFailed": "重试结果失败",
    "support.apiKeyRetryOutcomeCloseAllowed": "允许关单",
    "support.apiKeyRetryOutcomeCloseoutAction": "重试关单动作",
    "support.apiKeyRetryOutcomeCloseoutSubmit": "应用重试关单",
    "support.apiKeyRetryOutcomeCloseoutSubmitting": "正在应用重试关单...",
    "support.apiKeyRetryOutcomeCloseoutRecorded": "重试关单回执已记录",
    "support.billingOpsTicketManifestSupportCloseoutLog": "关闭回执历史",
    "support.billingOpsTicketManifestSupportCloseoutLogBody":
      "查看已记录的支持关闭回执及其来源动作日志证据。",
    "support.billingOpsTicketManifestSupportCloseoutLogLabel": "关闭日志",
    "support.billingOpsTicketManifestSupportCloseoutLogMarkdown":
      "关闭回执 Markdown",
    "support.billingOpsTicketManifestSupportCloseoutLogMarkdownBody":
      "将已记录关闭回执下载为支持工单审计交接材料。",
    "support.billingOpsTicketManifestSupportCloseoutLogMarkdownLabel":
      "关闭 Markdown",
    "support.billingOpsTicketManifestSupportCloseoutLogCsv": "被阻止关闭 CSV",
    "support.billingOpsTicketManifestSupportCloseoutLogCsvBody":
      "导出被阻止的关闭回执及原因，便于运营补齐证据缺口。",
    "support.billingOpsTicketManifestSupportCloseoutLogCsvLabel": "阻止 CSV",
    "support.billingOpsTicketManifestSupportCloseoutLogReplayClose":
      "重放关单回执",
    "support.billingOpsTicketManifestSupportCloseoutLogReplayCloseBody":
      "将持久化重放交接回执过滤到可关单决策，便于支持负责人附加证据。",
    "support.billingOpsTicketManifestSupportCloseoutLogReplayCloseLabel":
      "重放关单",
    "support.billingOpsTicketManifestSupportCloseoutLogReplayHoldCsv":
      "重放保留工单 CSV",
    "support.billingOpsTicketManifestSupportCloseoutLogReplayHoldCsvBody":
      "导出重放交接中的保留工单回执，让未解决子证据继续留在支持队列中。",
    "support.billingOpsTicketManifestSupportCloseoutLogReplayHoldCsvLabel":
      "重放保留 CSV",
    "support.billingOpsTicketManifestSupportCloseoutAuditSummary":
      "关闭审计汇总",
    "support.billingOpsTicketManifestSupportCloseoutAuditSummaryBody":
      "按可关单、需重放、证据缺口和审计缺口汇总已记录与被阻止的关闭回执，供支持负责人审阅。",
    "support.billingOpsTicketManifestSupportCloseoutAuditSummaryLabel":
      "审计汇总",
    "support.billingOpsTicketManifestSupportCloseoutAuditSummaryMarkdown":
      "关闭审计 Markdown",
    "support.billingOpsTicketManifestSupportCloseoutAuditSummaryMarkdownBody":
      "下载支持负责人交接材料，包含可关单数量、重放队列、证据缺口和回执链接。",
    "support.billingOpsTicketManifestSupportCloseoutAuditSummaryMarkdownLabel":
      "审计 Markdown",
    "support.billingOpsTicketManifestSupportCloseoutAuditSummaryCsv":
      "关闭审计 CSV",
    "support.billingOpsTicketManifestSupportCloseoutAuditSummaryCsvBody":
      "导出负责人审阅行，包含状态计数、样例回执、动作日志和下一步。",
    "support.billingOpsTicketManifestSupportCloseoutAuditSummaryCsvLabel":
      "审计 CSV",
    "support.billingOpsTicketManifestSupportCloseoutBatchHistory":
      "批量关闭历史",
    "support.billingOpsTicketManifestSupportCloseoutBatchHistoryBody":
      "查看已持久化的批量关闭回执，包含子结果、所选行和工单证据链接。",
    "support.billingOpsTicketManifestSupportCloseoutBatchHistoryLabel":
      "批量历史",
    "support.billingOpsTicketManifestSupportCloseoutBatchHistoryMarkdown":
      "批量关闭 Markdown",
    "support.billingOpsTicketManifestSupportCloseoutBatchHistoryMarkdownBody":
      "下载批量级关闭证据，作为包含子回执链接的支持工单交接材料。",
    "support.billingOpsTicketManifestSupportCloseoutBatchHistoryMarkdownLabel":
      "批量 Markdown",
    "support.billingOpsTicketManifestSupportCloseoutBatchHistoryCsv":
      "批量关闭 CSV",
    "support.billingOpsTicketManifestSupportCloseoutBatchHistoryCsvBody":
      "导出批量级关闭行，包含已记录、已阻塞、已选择和证据计数，供支持审计使用。",
    "support.billingOpsTicketManifestSupportCloseoutBatchHistoryCsvLabel":
      "批量 CSV",
    "support.closeoutAuditBatchTitle": "关闭审计批处理面板",
    "support.closeoutAuditBatchBody":
      "筛选关闭审计回执、导出同一负责人汇总契约，并把可关单或被阻止回执路由到批量支持动作。",
    "support.closeoutAuditAppliedStatus": "回执状态",
    "support.closeoutAuditCloseoutStatus": "关闭状态",
    "support.closeoutAuditFilterAll": "全部",
    "support.closeoutAuditFilterRecorded": "已记录",
    "support.closeoutAuditFilterBlocked": "已阻止",
    "support.closeoutAuditFilterReady": "可关单",
    "support.closeoutAuditFilterEvidence": "缺少证据",
    "support.closeoutAuditFilterAudit": "缺少审计",
    "support.closeoutAuditFilterDryRun": "仅 dry-run",
    "support.closeoutAuditJson": "筛选 JSON",
    "support.closeoutAuditMarkdown": "筛选 Markdown",
    "support.closeoutAuditCsv": "筛选 CSV",
    "support.closeoutAuditFilteredQueue": "筛选后的审计队列",
    "support.closeoutAuditLeadDecision": "负责人决策",
    "support.closeoutAuditBatchAction": "批处理动作",
    "support.closeoutAuditBatchStatus": "关闭状态",
    "support.closeoutAuditBatchEvidence": "所需证据",
    "support.closeoutAuditBatchSummary": "审计汇总",
    "support.closeoutAuditBatchReconcile": "对账行",
    "support.closeoutAuditBatchCsv": "批量 CSV",
    "support.closeoutAuditSummaryLoad": "加载汇总",
    "support.closeoutAuditSummaryLoading": "正在加载汇总...",
    "support.closeoutAuditSummaryEmpty": "当前筛选没有匹配的审计汇总行。",
    "support.closeoutAuditSummaryTotalReceipts": "回执总数",
    "support.closeoutAuditSummaryCloseReady": "可关单",
    "support.closeoutAuditSummaryBlockedReplay": "重放阻塞",
    "support.closeoutAuditSummaryFinalGateReceipts": "最终门禁回执",
    "support.closeoutAuditSummaryFinalGateReady": "门禁可关单",
    "support.closeoutAuditSummaryFinalGateHold": "门禁保持开启",
    "support.closeoutAuditSummaryFinalGateCoverage": "门禁需覆盖率",
    "support.closeoutAuditSummaryFinalGateRepair": "门禁需修复",
    "support.closeoutAuditSummaryFinalGateEmpty": "门禁未执行",
    "support.closeoutAuditSummaryFinalGateBlocked": "门禁阻塞",
    "support.closeoutBatchSubmitTitle": "应用批量关闭",
    "support.closeoutBatchSubmitBody":
      "选择已审计的关闭行，用管理 key 提交批处理动作，并把返回回执复制到支持工单。",
    "support.closeoutBatchManagementKey": "管理 key",
    "support.closeoutBatchSelectedReceipts": "已选回执 ID",
    "support.closeoutBatchSelectedActions": "已选动作日志 ID",
    "support.closeoutBatchEvidenceHrefs": "证据链接",
    "support.closeoutBatchOperatorNote": "运营备注",
    "support.closeoutBatchOperatorNotePlaceholder":
      "说明本批工单关闭附加的批量证据。",
    "support.closeoutBatchSelectAll": "应用到当前筛选匹配的全部行",
    "support.closeoutBatchRequest": "批处理请求",
    "support.closeoutBatchSubmit": "应用批处理",
    "support.closeoutBatchSubmitting": "应用中...",
    "support.closeoutBatchInvalidResponse": "批量关闭接口返回了无效响应。",
    "support.closeoutBatchRecorded": "批量回执已记录",
    "support.closeoutBatchBlocked": "批量关闭被阻塞",
    "support.closeoutBatchFailed": "批量关闭失败",
    "support.closeoutBatchReceipt": "批量回执",
    "support.closeoutBatchLeadDecision": "负责人决策",
    "support.closeoutBatchRequested": "请求数",
    "support.closeoutBatchRecordedCount": "已记录",
    "support.closeoutBatchBlockedCount": "已阻塞",
    "support.closeoutBatchSkippedCount": "已跳过",
    "support.closeoutBatchChildReceipts": "子回执",
    "support.closeoutBatchSkippedRows": "跳过行",
    "support.closeoutBatchHandoff": "支持工单交接",
    "support.closeoutBatchHistoryTitle": "批量历史控制台",
    "support.closeoutBatchHistoryBody":
      "加载已持久化的批量关闭历史，检查子回执结果，复制工单证据，并识别需要重放的阻塞行。",
    "support.closeoutBatchHistoryLoad": "加载历史",
    "support.closeoutBatchHistoryLoading": "加载中...",
    "support.closeoutBatchHistoryMissingKey": "加载批量历史前请输入管理 key。",
    "support.closeoutBatchHistoryEmpty": "当前筛选没有匹配的批量关闭历史。",
    "support.closeoutBatchHistoryEmptyTitle": "尚未加载批量行",
    "support.closeoutBatchHistoryEmptyBody":
      "使用筛选条件和管理 key 加载已持久化的批量关闭回执，或导出同一队列的 JSON、Markdown、CSV。",
    "support.closeoutBatchHistoryTotalBatches": "批次数",
    "support.closeoutBatchHistoryChildReceipts": "子回执",
    "support.closeoutBatchHistoryBlocked": "阻塞子项",
    "support.closeoutBatchHistoryCloseAllowed": "可关单",
    "support.closeoutBatchHistoryChildStatuses": "子状态",
    "support.closeoutBatchHistoryEvidence": "可复制工单证据",
    "support.closeoutBatchHistoryChildReceipt": "子回执",
    "support.closeoutBatchHistoryReplayAuditFilter": "重放审计",
    "support.closeoutBatchHistoryReplayAuditAll": "全部重放状态",
    "support.closeoutBatchHistoryReplayAuditRecorded": "重放已记录",
    "support.closeoutBatchHistoryReplayAuditUnresolved": "阻塞未解决",
    "support.closeoutBatchHistoryReplayAuditMixed": "混合重放",
    "support.closeoutBatchHistoryReplayAuditNone": "无需重放",
    "support.closeoutBatchHistoryReplayAuditStatus": "重放审计",
    "support.closeoutBatchHistoryReplayRecorded": "重放已记录",
    "support.closeoutBatchHistoryReplayBlocked": "重放阻塞",
    "support.closeoutBatchHistoryUnresolvedBlocked": "未解决阻塞",
    "support.closeoutBatchHistoryReplay": "重放阻塞行",
    "support.closeoutBatchHistoryReplaying": "正在重放...",
    "support.closeoutBatchHistoryReplayMissingActionLog":
      "该批次行没有可重放的 action log id。",
    "support.closeoutBatchHistoryReplayResult": "重放回执交接",
    "support.closeoutBatchHistoryReplayStatus": "重放状态",
    "support.closeoutBatchHistoryRefresh": "刷新批次",
    "support.closeoutBatchHistoryNoStep": "关闭支持工单前请附加子回执证据。",
    "support.closeoutBatchHistoryReplayHandoff": "关闭或保留重放交接",
    "support.closeoutBatchHistoryReplayHandoffSubmit": "应用重放交接",
    "support.closeoutBatchHistoryReplayHandoffSubmitting": "正在应用交接...",
    "support.closeoutBatchHistoryReplayHandoffResult": "持久化重放交接回执",
    "support.closeoutLogReplayTitle": "重放关闭日志筛选",
    "support.closeoutLogReplayBody":
      "按关单或保留工单决策加载持久化重放交接关闭日志，并将同一证据导出为 JSON、Markdown 或 CSV 供支持工单关闭使用。",
    "support.closeoutLogReplayDecision": "重放决策",
    "support.closeoutLogReplayAll": "全部重放决策",
    "support.closeoutLogReplayCloseTicket": "关闭工单",
    "support.closeoutLogReplayHoldTicket": "保留工单",
    "support.closeoutLogReplayFinalTicketState": "最终工单状态",
    "support.closeoutLogReplayAllStates": "全部最终状态",
    "support.closeoutLogReplayClosed": "已关闭",
    "support.closeoutLogReplayHeldOpen": "保持打开",
    "support.closeoutLogReplayBlockedState": "已阻塞",
    "support.closeoutLogFinalAuditGateStatus": "最终审计门禁",
    "support.closeoutLogFinalAuditGateReceipt": "最终审计门禁回执",
    "support.closeoutLogFinalAuditGateReady": "可关闭",
    "support.closeoutLogFinalAuditGateHold": "保持打开",
    "support.closeoutLogFinalAuditGateCoverage": "需要覆盖证据",
    "support.closeoutLogFinalAuditGateRepair": "需要修复",
    "support.closeoutLogFinalAuditGateEmpty": "无门禁证据",
    "support.closeoutLogReplaySourceEntries": "源日志",
    "support.finalHandoffReceipt": "最终回执",
    "support.closeoutLogReplayLoad": "加载重放回执",
    "support.closeoutLogReplayLoading": "正在加载重放回执...",
    "support.closeoutLogReplayMissingKey": "加载重放关闭回执前请输入管理 key。",
    "support.closeoutLogReplayEmpty": "当前筛选没有匹配的重放交接关闭回执。",
    "support.closeoutLogReplayEmptyTitle": "尚未加载重放回执",
    "support.closeoutLogReplayEmptyBody":
      "使用决策筛选隔离关单或保留工单回执，或直接导出同一队列。",
    "support.closeoutLogReplayEvidence": "重放决策证据",
    "support.closeoutLogReplayEntries": "重放回执",
    "support.closeoutLogReplayReceipt": "回执",
    "support.externalTicketActionPacket": "外部工单动作",
    "support.externalTicketAllowed": "外部动作已允许",
    "support.externalTicketBulkHandoff": "外部工单批量交接",
    "support.externalTicketReadyForClose": "外部可关闭",
    "support.externalTicketEvidenceCount": "外部证据链接",
    "support.externalTicketNoteTemplate": "外部工单备注",
    "support.externalTicketState": "外部工单状态",
    "support.ticketReplayReceiptTitle": "支持工单重放回执证据",
    "support.ticketReplayReceiptBody":
      "加载支持工单草稿里的回执证据包，对比关单与保留工单的重放证据，并复制给运营队列的精确交接文本。",
    "support.ticketReplayReceiptLoad": "加载工单证据",
    "support.ticketReplayReceiptLoading": "正在加载工单证据...",
    "support.ticketReplayReceiptMissingKey":
      "加载支持工单重放证据前请输入管理 key。",
    "support.ticketReplayReceiptEmpty": "支持工单草稿没有包含重放回执证据。",
    "support.ticketReplayReceiptEmptyTitle": "尚未加载工单证据",
    "support.ticketReplayReceiptEmptyBody":
      "使用管理 key 加载工单草稿，或直接导出 JSON、Markdown、CSV 证据。",
    "support.ticketReplayReceiptEvidence": "工单证据",
    "support.ticketReplayReceiptCloseCount": "关单回执",
    "support.ticketReplayReceiptHoldCount": "保留回执",
    "support.ticketReplayReceiptSourceBatches": "来源批次",
    "support.ticketReplayReceiptChildReceipts": "子回执",
    "support.ticketReplayReceiptRecommendedAction": "建议动作",
    "support.ticketReplayReceiptNextStep": "下一步运营动作",
    "support.ticketReplayActionTitle": "最终关单/保留动作包",
    "support.ticketReplayActionBody":
      "加载服务端准备的动作包，把重放回执证据转换成可复制的关单或保留工单请求体。",
    "support.ticketReplayActionLoad": "加载动作包",
    "support.ticketReplayActionLoading": "正在加载动作包...",
    "support.ticketReplayActionMissingKey": "加载重放动作包前请输入管理 key。",
    "support.ticketReplayActionEmpty": "当前支持工单没有可用的重放回执动作项。",
    "support.ticketReplayActionEmptyTitle": "尚未加载动作包",
    "support.ticketReplayActionEmptyBody":
      "先加载工单证据后再加载动作包，或直接导出同一组关单/保留动作。",
    "support.ticketReplayActionTotal": "动作",
    "support.ticketReplayActionReady": "可执行",
    "support.ticketReplayActionClose": "关单动作",
    "support.ticketReplayActionHold": "保留动作",
    "support.ticketReplayActionReceipts": "回执",
    "support.ticketReplayActionPersisted": "已记录动作",
    "support.ticketReplayActionBlocked": "受阻动作",
    "support.ticketReplayActionDurableEntries": "持久化条目",
    "support.ticketReplayActionLatestReceipt": "最新回执",
    "support.ticketReplayActionBlockers": "阻塞原因",
    "support.ticketReplayActionSubmit": "提交回执动作",
    "support.ticketReplayActionSubmitting": "正在提交...",
    "support.ticketReplayActionRecorded": "已记录",
    "support.ticketReplayActionRefresh": "刷新状态",
    "support.ticketReplayActionResult": "回执动作结果",
    "support.ticketReplayActionSubmitMissingRequest":
      "提交此回执动作前，请先加载有效的重放动作包。",
    "support.ticketFinalHandoffJson": "最终交接 JSON",
    "support.ticketFinalHandoffMarkdown": "最终交接 Markdown",
    "support.ticketFinalHandoffCsv": "最终交接 CSV",
    "support.ticketFinalTimelineJson": "最终时间线 JSON",
    "support.ticketFinalTimelineMarkdown": "最终时间线 Markdown",
    "support.ticketFinalTimelineCsv": "最终时间线 CSV",
    "support.ticketFinalTimelineClosed": "已关闭时间线",
    "support.ticketFinalTimelineHeldOpen": "保留打开时间线",
    "support.ticketFinalTimelineBlocked": "受阻时间线",
    "support.ticketFinalTimelineCloseDecision": "关单决策时间线",
    "support.ticketFinalTimelineHoldDecision": "保留决策时间线",
    "support.ticketFinalTimelineInlineTitle": "最终时间线下钻",
    "support.ticketFinalTimelineInlineBody":
      "在关单、保留或修复支持工单前，直接在页面内加载过滤后的最终工单时间线。",
    "support.ticketFinalTimelineReceiptDrilldowns": "按回执下钻",
    "support.ticketFinalTimelineReceiptDrilldown": "加载回执",
    "support.ticketFinalTimelineReceiptEvents": "个事件",
    "support.ticketFinalTimelineReceiptMarkdown": "Markdown",
    "support.ticketFinalTimelineReceiptCsv": "CSV",
    "support.ticketFinalTimelineReceiptAttachmentPack": "附件包",
    "support.ticketFinalTimelineReceiptAttachmentMarkdown": "附件 Markdown",
    "support.ticketFinalTimelineReceiptAttachmentCsv": "附件 CSV",
    "support.ticketFinalTimelineReceiptAttachmentCoverageRequest":
      "覆盖验证请求",
    "support.ticketFinalTimelineCoverageRecord": "记录覆盖验证",
    "support.ticketFinalTimelineCoverageRecording": "正在记录...",
    "support.ticketFinalTimelineCoverageResult": "覆盖验证回执",
    "support.ticketFinalTimelineCoverageDurableEntries": "持久记录",
    "support.ticketFinalTimelineCoverageMissing": "缺失附件",
    "support.ticketFinalTimelineCoverageMissingRequest":
      "先加载最终时间线附件覆盖验证请求，再记录覆盖验证。",
    "support.ticketFinalAuditTitle": "最终审计包",
    "support.ticketFinalAuditBody":
      "加载按回执聚合的最终审计证据，查看覆盖验证状态和运营决策，并从同一证据包关闭、保留或修复支持工单。",
    "support.ticketFinalAuditLoad": "加载最终审计",
    "support.ticketFinalAuditLoading": "正在加载最终审计...",
    "support.ticketFinalAuditEmpty": "当前支持工单队列没有匹配的最终审计回执。",
    "support.ticketFinalAuditEmptyTitle": "尚未加载最终审计",
    "support.ticketFinalAuditEmptyBody":
      "在最终交接和附件覆盖验证回执记录后加载最终审计包。",
    "support.ticketFinalAuditJson": "最终审计 JSON",
    "support.ticketFinalAuditMarkdown": "最终审计 Markdown",
    "support.ticketFinalAuditCsv": "最终审计 CSV",
    "support.ticketFinalAuditReceipts": "审计回执",
    "support.ticketFinalAuditCloseReady": "可关闭",
    "support.ticketFinalAuditHeldOpen": "保持打开",
    "support.ticketFinalAuditVerifiedCoverage": "已验证覆盖",
    "support.ticketFinalAuditMissingCoverage": "缺失覆盖",
    "support.ticketFinalAuditGateStatus": "关单门禁",
    "support.ticketFinalAuditGateCloseAllowed": "允许关闭",
    "support.ticketFinalAuditGateRecommendedState": "建议状态",
    "support.ticketFinalAuditGateFailures": "门禁阻塞项",
    "support.ticketFinalAuditGateApply": "应用关单门禁",
    "support.ticketFinalAuditGateApplying": "正在应用关单门禁...",
    "support.ticketFinalAuditGateDurableEntries": "持久记录数",
    "support.ticketFinalAuditGateVerification": "关单验证",
    "support.ticketFinalAuditGateReceiptId": "门禁回执",
    "support.ticketFinalAuditGateNextStep": "下一步",
    "support.ticketFinalAuditGateRequiredEvidence": "必需证据",
    "support.ticketFinalAuditGateEvidence": "证据",
    "support.ticketFinalAuditGateMissingRequest":
      "缺少最终审计门禁应用请求。请重新加载最终审计包。",
    "support.ticketFinalAuditReceipt": "最终回执",
    "support.ticketFinalAuditDecision": "决策",
    "support.ticketFinalAuditState": "工单状态",
    "support.ticketFinalAuditCloseoutReady": "关单就绪",
    "support.ticketFinalAuditTimelineEvents": "时间线事件",
    "support.ticketFinalAuditFinalApplyEvents": "最终应用事件",
    "support.ticketFinalAuditReplayEvents": "重放事件",
    "support.ticketFinalAuditTimeline": "时间线",
    "support.ticketFinalAuditAttachmentPack": "附件包",
    "support.ticketFinalAuditCoverageReceipt": "覆盖验证回执",
    "support.ticketCoverageReceiptFilterTitle": "附件覆盖验证回执",
    "support.ticketCoverageReceiptFilterBody":
      "筛选已记录或已阻塞的最终时间线附件覆盖验证回执，并把 JSON、Markdown 或 CSV 证据附到支持工单。",
    "support.ticketCoverageReceiptFilterAction": "动作类型",
    "support.ticketCoverageReceiptFilterStatus": "应用状态",
    "support.ticketCoverageReceiptFilterEvidence": "证据字段",
    "support.ticketCoverageReceiptFilterJson": "覆盖 JSON",
    "support.ticketCoverageReceiptFilterMarkdown": "覆盖 Markdown",
    "support.ticketCoverageReceiptFilterCsv": "覆盖 CSV",
    "support.ticketCoverageReceiptFilterRecorded": "已记录覆盖",
    "support.ticketCoverageReceiptFilterRecordedBody":
      "关闭最终支持工单前，附上已验证的覆盖回执。",
    "support.ticketCoverageReceiptFilterRecordedLabel": "已记录",
    "support.ticketCoverageReceiptFilterBlocked": "受阻覆盖",
    "support.ticketCoverageReceiptFilterBlockedBody":
      "检查缺失附件链接，补齐证据后重新记录覆盖验证。",
    "support.ticketCoverageReceiptFilterBlockedLabel": "受阻",
    "support.ticketCoverageReceiptFilterAll": "全部覆盖回执",
    "support.ticketCoverageReceiptFilterAllBody":
      "导出完整覆盖验证回执链路，用于审计和支持交接复核。",
    "support.ticketCoverageReceiptFilterAllLabel": "全部回执",
    "support.ticketCoverageRepairTitle": "受阻覆盖修复",
    "support.ticketCoverageRepairBody":
      "加载受阻的附件覆盖验证回执，检查服务端生成的修复请求，并在不手写 JSON 的情况下记录已验证覆盖。",
    "support.ticketCoverageRepairLoad": "加载修复请求",
    "support.ticketCoverageRepairLoading": "正在加载修复请求...",
    "support.ticketCoverageRepairJson": "修复 JSON",
    "support.ticketCoverageRepairMarkdown": "修复 Markdown",
    "support.ticketCoverageRepairCsv": "修复 CSV",
    "support.ticketCoverageRepairMissing": "缺失附件",
    "support.ticketCoverageRepairRequired": "必需附件",
    "support.ticketCoverageRepairVerified": "已验证附件",
    "support.ticketCoverageRepairSubmit": "提交修复",
    "support.ticketCoverageRepairSubmitting": "正在提交修复...",
    "support.ticketCoverageRepairResult": "修复回执",
    "support.ticketCoverageRepairEmptyTitle": "尚未加载修复请求",
    "support.ticketCoverageRepairEmptyBody":
      "输入管理密钥并加载受阻覆盖回执，以生成修复请求。",
    "support.ticketCoverageRepairMissingRequest":
      "这个受阻回执尚未暴露修复请求。",
    "support.ticketFinalTimelineLoading": "正在加载时间线...",
    "support.ticketFinalTimelineEmpty": "此过滤条件没有匹配的最终时间线事件。",
    "support.ticketFinalTimelineEmptyTitle": "时间线尚未加载",
    "support.ticketFinalTimelineEmptyBody":
      "输入管理密钥后选择一个最终时间线视图。",
    "support.ticketFinalTimelineLoadedView": "已加载视图",
    "support.ticketFinalTimelineTotalEvents": "事件总数",
    "support.ticketFinalTimelineCloseEvents": "关单事件",
    "support.ticketFinalTimelineHoldEvents": "保留事件",
    "support.ticketFinalTimelineBlockedEvents": "受阻事件",
    "support.ticketFinalTimelineDecision": "决策",
    "support.ticketFinalTimelineAppliedStatus": "应用状态",
    "support.ticketFinalTimelineReceipt": "最终回执",
    "support.ticketFinalTimelineCreatedAt": "创建时间",
    "support.ticketFinalTimelineReceiptHref": "回执链接",
    "support.ticketFinalTimelineNoNote": "没有记录运营备注。",
    "support.closeoutAuditBatchReady": "可关单批次",
    "support.closeoutAuditBatchReadyBody":
      "打开已记录的 ready_to_close 回执，把回执链接附到支持队列，并在负责人复核后批量关闭工单。",
    "support.closeoutAuditBatchReadyLabel": "关单批次",
    "support.closeoutAuditBatchBlocked": "阻塞重放分配",
    "support.closeoutAuditBatchBlockedBody":
      "打开因缺证据被阻止的回执，分配重放负责人，并在补证后复用每行 execution_control.request_body。",
    "support.closeoutAuditBatchBlockedLabel": "重放批次",
    "support.closeoutAuditBatchAudit": "审计验证批次",
    "support.closeoutAuditBatchAuditBody":
      "打开仍需审计验证的已记录回执，先附加验证证据，再进入关闭流程。",
    "support.closeoutAuditBatchAuditLabel": "审计批次",
    "support.billingOpsTicketManifestSupportCloseoutReconciliation": "关闭对账",
    "support.billingOpsTicketManifestSupportCloseoutReconciliationBody":
      "把已记录和被阻止的关闭回执对账成可关单或需重放的执行控件。",
    "support.billingOpsTicketManifestSupportCloseoutReconciliationLabel":
      "对账",
    "support.billingOpsTicketManifestSupportCloseoutReconciliationMarkdown":
      "关闭对账 Markdown",
    "support.billingOpsTicketManifestSupportCloseoutReconciliationMarkdownBody":
      "下载可关单和阻塞重放决策，作为支持工单交接材料。",
    "support.billingOpsTicketManifestSupportCloseoutReconciliationMarkdownLabel":
      "对账 Markdown",
    "support.billingOpsTicketManifestSupportCloseoutReconciliationCsv":
      "关闭对账 CSV",
    "support.billingOpsTicketManifestSupportCloseoutReconciliationCsvBody":
      "导出支持队列对账用的关闭执行控件。",
    "support.billingOpsTicketManifestSupportCloseoutReconciliationCsvLabel":
      "对账 CSV",
    "support.actionLogCloseoutTitle": "动作日志关闭看板",
    "support.actionLogCloseoutBody":
      "用已持久化的 apply 回执判断 API-key 风险工单是否可以关闭、是否缺证据，或是否还停留在 dry-run。",
    "support.actionLogCloseoutStatus": "关闭状态",
    "support.actionLogCloseoutAction": "运营动作",
    "support.actionLogCloseoutPayload": "动作载荷",
    "support.actionLogCloseoutJson": "日志 JSON",
    "support.actionLogCloseoutMarkdown": "日志 Markdown",
    "support.actionLogCloseoutCsv": "日志 CSV",
    "support.actionLogCloseoutReady": "可关闭",
    "support.actionLogCloseoutReadyBody":
      "已记录的非 dry-run 回执如果包含所需证据和审计验证，就可以作为支持工单关闭证据。",
    "support.actionLogCloseoutReadyLabel": "可关闭",
    "support.actionLogCloseoutEvidence": "缺少证据",
    "support.actionLogCloseoutEvidenceBody":
      "已记录但缺少必需证据的回执，需要先补齐证明材料再关闭队列。",
    "support.actionLogCloseoutEvidenceLabel": "证据",
    "support.actionLogCloseoutDryRun": "Dry-run 回执",
    "support.actionLogCloseoutDryRunBody":
      "Dry-run 回执只能证明运营意图，关闭工单前仍需执行已批准的非 dry-run apply。",
    "support.actionLogCloseoutDryRunLabel": "Dry-run",
    "support.apiKeyLimitReadinessDispatchTitle": "API Key 额度就绪调度",
    "support.apiKeyLimitReadinessDispatchBody":
      "加载已记录的 API Key 额度就绪复核，拆分可关闭行和需修复行，并把调度回执持久化到 support_action_log。",
    "support.apiKeyLimitReadinessDispatchApplyStatus": "来源 apply 状态",
    "support.apiKeyLimitReadinessDispatchDryRun": "以 dry-run 记录本次调度",
    "support.apiKeyLimitReadinessDispatchRowsTitle": "额度就绪复核包",
    "support.apiKeyLimitReadinessDispatchLoad": "加载额度就绪复核",
    "support.apiKeyLimitReadinessDispatchLoading": "正在加载额度就绪复核...",
    "support.apiKeyLimitReadinessDispatchRowsEmpty":
      "当前筛选没有匹配的额度就绪复核回执。",
    "support.apiKeyLimitReadinessDispatchSelected": "已选择的 action-log ids",
    "support.apiKeyLimitReadinessDispatchPrefilledNote":
      "已准备 API Key 额度就绪调度：",
    "support.apiKeyLimitReadinessDispatchNotePlaceholder":
      "说明就绪证据、运营选择和修复审批上下文。",
    "support.apiKeyLimitReadinessDispatchJson": "复核 JSON",
    "support.apiKeyLimitReadinessDispatchMarkdown": "复核 Markdown",
    "support.apiKeyLimitReadinessDispatchCsv": "复核 CSV",
    "support.apiKeyLimitReadinessDispatchLog": "调度日志",
    "support.apiKeyLimitReadinessDispatchPreview": "修复预览",
    "support.apiKeyLimitReadinessDispatchAudit": "修复审计",
    "support.apiKeyLimitReadinessDispatchTotal": "总回执",
    "support.apiKeyLimitReadinessDispatchClear": "可关闭行",
    "support.apiKeyLimitReadinessDispatchReview": "需复核行",
    "support.apiKeyLimitReadinessDispatchRemediation": "需修复行",
    "support.apiKeyLimitReadinessDispatchCloseoutRequest": "可关闭行关闭请求",
    "support.apiKeyLimitReadinessDispatchRemediationDryRun":
      "修复 dry-run 请求",
    "support.apiKeyLimitReadinessDispatchRemediationApply":
      "修复 reviewed apply 请求",
    "support.apiKeyLimitReadinessDispatchSubmit": "提交调度",
    "support.apiKeyLimitReadinessDispatchSubmitting": "正在提交调度...",
    "support.apiKeyLimitReadinessDispatchResult": "调度回执",
    "support.apiKeyLimitReadinessDispatchPersisted": "已持久化动作日志",
    "support.apiKeyLimitReadinessDispatchCloseoutHref": "关闭链接",
    "support.apiKeyLimitReadinessDispatchGateCloseNow": "现在可关单",
    "support.apiKeyLimitReadinessDispatchGateApproval": "需要审批",
    "support.apiKeyLimitReadinessDispatchGateAudit": "需要审计",
    "support.apiKeyLimitReadinessDispatchGateBlockedUntil": "阻塞直到",
    "support.closeoutReconciliationTitle": "关闭对账看板",
    "support.closeoutReconciliationBody":
      "对比持久化关闭回执，将可关单工单和阻塞重放分开，并复制下一步认证执行控件。",
    "support.closeoutReconciliationStatus": "对账状态",
    "support.closeoutReconciliationDecision": "运营决策",
    "support.closeoutReconciliationControl": "执行控件",
    "support.closeoutReconciliationJson": "对账 JSON",
    "support.closeoutReconciliationMarkdown": "对账 Markdown",
    "support.closeoutReconciliationCsv": "对账 CSV",
    "support.closeoutReconciliationBlocked": "阻塞重放",
    "support.closeoutReconciliationBlockedBody":
      "被阻止的回执会暴露重放控件，运营可修复原因后 POST 更正后的关闭动作。",
    "support.closeoutReconciliationBlockedLabel": "重放",
    "support.closeoutReconciliationReady": "可关单回执",
    "support.closeoutReconciliationReadyBody":
      "已记录的关单回执可作为最终支持工单关闭证据附加。",
    "support.closeoutReconciliationReadyLabel": "可关单",
    "support.closeoutReconciliationAll": "全部控件",
    "support.closeoutReconciliationAllBody":
      "导出每个关闭回执决策，用于队列对账、审计和下一轮 heartbeat 计划。",
    "support.closeoutReconciliationAllLabel": "全部",
    "support.closeoutExecutionTitle": "认证关闭执行控件",
    "support.closeoutExecutionBody":
      "用这个运营面板判断 API Key 风险回执是附加后关单、补证据重放，还是导出给审计和下一轮 heartbeat。",
    "support.closeoutExecutionDecision": "决策",
    "support.closeoutExecutionAllowed": "允许 POST",
    "support.closeoutExecutionPayload": "载荷",
    "support.closeoutExecutionEvidence": "证据",
    "support.closeoutExecutionRefresh": "刷新对账",
    "support.closeoutExecutionReceipt": "关闭回执",
    "support.closeoutExecutionActionLog": "动作日志",
    "support.closeoutExecutionMarkdown": "Markdown 导出",
    "support.closeoutExecutionReady": "附加并关单",
    "support.closeoutExecutionReadyBody":
      "可关单回执不再重放；将 closeout receipt href 附加到支持工单后关闭队列。",
    "support.closeoutExecutionReadyLabel": "可关单",
    "support.closeoutExecutionBlocked": "补证据重放",
    "support.closeoutExecutionBlockedBody":
      "阻塞的对账行保留 POST 载荷，运营补齐缺失证据后可重放关闭动作。",
    "support.closeoutExecutionBlockedLabel": "重放",
    "support.closeoutExecutionAll": "导出控件集",
    "support.closeoutExecutionAllBody":
      "交接、审计复核或下一轮 heartbeat 消费队列前，导出全部执行控件状态。",
    "support.closeoutExecutionAllLabel": "导出",
    "support.operatorExecutionReceiptEvidenceTitle": "执行回执证据看板",
    "support.operatorExecutionReceiptEvidenceBody":
      "复核运营回执证据时，同时保留原始可执行 API、完成 override 证明，以及当前队列实际采用的 effective evidence。",
    "support.operatorExecutionReceiptEvidenceField": "回执字段",
    "support.operatorExecutionReceiptEvidenceUse": "运营用途",
    "support.operatorExecutionReceiptEvidenceAcceptance": "验收条件",
    "support.operatorExecutionReceiptEvidenceJson": "回执 JSON",
    "support.operatorExecutionReceiptEvidenceMarkdown": "回执 Markdown",
    "support.operatorExecutionReceiptEvidenceCsv": "回执 CSV",
    "support.operatorExecutionReceiptEvidenceSource": "原始执行 API",
    "support.operatorExecutionReceiptEvidenceSourceBody":
      "当运营需要重新打开 ready pack 分配的原始 API 或导出时，使用 source evidence。",
    "support.operatorExecutionReceiptEvidenceSourceLabel": "Source",
    "support.operatorExecutionReceiptEvidenceSourceUse":
      "打开可执行的支持 API、Markdown 导出或 CSV 导出。",
    "support.operatorExecutionReceiptEvidenceOverride": "Override 证明",
    "support.operatorExecutionReceiptEvidenceOverrideBody":
      "当运营需要查看已完成、阻塞或失败证明时，使用 override evidence。",
    "support.operatorExecutionReceiptEvidenceOverrideLabel": "Override",
    "support.operatorExecutionReceiptEvidenceOverrideUse":
      "关闭或重开队列时，附加 status override 报告或 blocker artifact。",
    "support.operatorExecutionReceiptEvidenceEffective": "实际采用证据",
    "support.operatorExecutionReceiptEvidenceEffectiveBody":
      "effective evidence 代表当前队列状态采用的证据；有 override 时指向 override，否则回退到 source。",
    "support.operatorExecutionReceiptEvidenceEffectiveLabel": "Effective",
    "support.operatorExecutionReceiptEvidenceEffectiveUse":
      "检查自动化会用哪条证据完成回执过滤、归档和 next-input 生成。",
    "support.operatorExecutionReceiptRowsTitle": "实时回执行证据",
    "support.operatorExecutionReceiptRowsBody":
      "按状态加载 execution receipt 行，选择一个已打包工作项，并复制 source、override、effective 三段证据交接文本。",
    "support.operatorExecutionReceiptRowsStatus": "回执状态",
    "support.operatorExecutionReceiptRowsLoaded": "回执行",
    "support.operatorExecutionReceiptRowsLoad": "加载回执行",
    "support.operatorExecutionReceiptRowsLoading": "正在加载行...",
    "support.operatorExecutionReceiptRowsSelect": "选择回执行",
    "support.operatorExecutionReceiptRowsEmpty":
      "当前状态筛选没有匹配的 execution receipt 行。",
    "support.operatorExecutionReceiptRowsSelected": "已选证据",
    "support.operatorExecutionReceiptRowsAction": "运营动作",
    "support.operatorExecutionReceiptRowsSourceEvidence": "Source 证据",
    "support.operatorExecutionReceiptRowsOverrideEvidence": "Override 证据",
    "support.operatorExecutionReceiptRowsEffectiveEvidence": "Effective 证据",
    "support.operatorExecutionReceiptRowsNoSelection":
      "先加载回执行并选择一项。",
    "support.operatorExecutionReceiptRowsCopy": "可复制证据交接",
    "support.operatorExecutionStatusOverrideDraftTitle": "状态 Override 草稿",
    "support.operatorExecutionStatusOverrideDraftBody":
      "把已选回执行转换为可复制的 status override 更新命令，供下一轮运营 heartbeat 直接执行。",
    "support.operatorExecutionStatusOverrideDraftStatus": "Override 状态",
    "support.operatorExecutionStatusOverrideDraftEvidence": "Override 证据",
    "support.operatorExecutionStatusOverrideDraftNote": "完成备注",
    "support.operatorExecutionStatusOverrideDraftCommand": "更新命令",
    "support.operatorExecutionStatusOverrideDraftArtifact": "Artifact 行预览",
    "support.closeoutPostTitle": "受控关闭 POST",
    "support.closeoutPostBody":
      "用管理 key 提交认证关闭动作，并在关闭支持队列前刷新对账证据。",
    "support.closeoutPostAction": "关闭动作",
    "support.closeoutPostManagementKey": "管理 key",
    "support.closeoutPostRowsTitle": "实时对账行",
    "support.closeoutPostRowsLoad": "加载行",
    "support.closeoutPostRowsLoading": "加载中...",
    "support.closeoutPostRowsSelect": "选择对账行",
    "support.closeoutPostRowsMissingKey": "加载对账行前请输入管理 key。",
    "support.closeoutPostRowsEmpty": "当前没有可预填的关闭对账行。",
    "support.closeoutPostPrefilledNote": "已从关闭对账行预填：",
    "support.closeoutPostActionLogId": "动作日志 ID",
    "support.closeoutPostEvidenceHrefs": "证据链接",
    "support.closeoutPostOperatorNote": "运营备注",
    "support.closeoutPostOperatorNotePlaceholder":
      "说明本次关闭附加的回执证据。",
    "support.closeoutPostRequest": "请求",
    "support.closeoutPostSourceQueue": "来源队列",
    "support.closeoutPostSubmit": "提交关闭",
    "support.closeoutPostSubmitting": "提交中...",
    "support.closeoutPostInvalidResponse": "关闭接口返回了无效响应。",
    "support.closeoutPostRecorded": "关闭回执已记录",
    "support.closeoutPostBlocked": "关闭被阻塞",
    "support.closeoutPostFailed": "关闭失败",
    "support.closeoutPostReceipt": "回执",
    "support.closeoutPostAppliedStatus": "应用状态",
    "support.closeoutPostReconciliationStatus": "对账状态",
    "support.closeoutPostCloseAllowed": "允许关单",
    "support.closeoutPostHandoff": "关单交接",
    "support.apiKeyModelsProbeCloseoutTitle": "API Key 模型探测关闭",
    "support.apiKeyModelsProbeCloseoutBody":
      "加载 Dashboard 提交的 /v1/models 探测回执，附加端点证据，并直接提交受控关闭动作，无需复制 JSON。",
    "support.apiKeyModelsProbeCloseoutRowsTitle": "模型探测回执",
    "support.apiKeyModelsProbeCloseoutRowsLoad": "加载探测",
    "support.apiKeyModelsProbeCloseoutRowsLoading": "正在加载探测...",
    "support.apiKeyModelsProbeCloseoutRowsSelect": "选择探测回执",
    "support.apiKeyModelsProbeCloseoutRowsEmpty":
      "当前没有可关闭的 API Key 模型探测失败回执。",
    "support.apiKeyModelsProbeCloseoutPrefilledNote":
      "已从模型探测动作日志预填：",
    "support.apiKeyModelsProbeCloseoutNotePlaceholder":
      "说明 /v1/models 端点证据，或记录探测工单保持打开的原因。",
    "support.apiKeyModelsProbeCloseoutAuditQueue": "待补审计证据",
    "support.apiKeyModelsProbeCloseoutReadyQueue": "可关闭",
    "support.apiKeyModelsProbeCloseoutSubmit": "提交探测关闭",
    "support.apiKeyAuthenticatedSmokeCloseoutTitle": "API Key 登录态冒烟关闭",
    "support.apiKeyAuthenticatedSmokeCloseoutBody":
      "加载 Dashboard 创建 key 的完整冒烟回执，核验 /api/keys、/v1/models 和脱敏证据，然后提交受控关闭动作。",
    "support.apiKeyAuthenticatedSmokeCloseoutRowsTitle": "登录态冒烟回执",
    "support.apiKeyAuthenticatedSmokeCloseoutRowsLoad": "加载冒烟回执",
    "support.apiKeyAuthenticatedSmokeCloseoutRowsLoading":
      "正在加载冒烟回执...",
    "support.apiKeyAuthenticatedSmokeCloseoutRowsSelect": "选择冒烟回执",
    "support.apiKeyAuthenticatedSmokeCloseoutRowsEmpty":
      "当前没有可关闭的 API Key 登录态冒烟回执。",
    "support.apiKeyAuthenticatedSmokeCloseoutPrefilledNote":
      "已从登录态冒烟动作日志预填：",
    "support.apiKeyAuthenticatedSmokeCloseoutNotePlaceholder":
      "说明 /api/keys、/v1/models 和 support-action-log 证据，或记录此冒烟保持打开的原因。",
    "support.apiKeyAuthenticatedSmokeCloseoutAuditQueue": "待补审计证据",
    "support.apiKeyAuthenticatedSmokeCloseoutEvidenceQueue": "待补端点证据",
    "support.apiKeyAuthenticatedSmokeCloseoutReadyQueue": "可关闭",
    "support.apiKeyAuthenticatedSmokeCloseoutRedactedQueue": "已脱敏密钥",
    "support.apiKeyAuthenticatedSmokeCloseoutCleanQueue": "无密钥回执",
    "support.apiKeyAuthenticatedSmokeCloseoutLaunchReadyQueue": "可上线证据",
    "support.apiKeyAuthenticatedSmokeCloseoutLaunchBlockedQueue":
      "上线阻塞证据",
    "support.apiKeyAuthenticatedSmokeCloseoutSubmit": "提交冒烟关闭",
    "support.apiKeyAuthenticatedSmokeRedactionReviewTitle": "脱敏审核批量关闭",
    "support.apiKeyAuthenticatedSmokeRedactionReviewBody":
      "加载已脱敏的登录态冒烟审核包，检查可关闭行，然后提交其中生成的批量关闭请求。",
    "support.apiKeyAuthenticatedSmokeRedactionReviewLoad": "加载脱敏审核",
    "support.apiKeyAuthenticatedSmokeRedactionReviewLoading":
      "正在加载脱敏审核...",
    "support.apiKeyAuthenticatedSmokeRedactionReviewJson": "审核 JSON",
    "support.apiKeyAuthenticatedSmokeRedactionReviewMarkdown": "审核 Markdown",
    "support.apiKeyAuthenticatedSmokeRedactionReviewCsv": "审核 CSV",
    "support.apiKeyAuthenticatedSmokeRedactionReviewLaunchReadyQueue":
      "审核可上线",
    "support.apiKeyAuthenticatedSmokeRedactionReviewLaunchBlockedQueue":
      "审核上线阻塞",
    "support.apiKeyAuthenticatedSmokeRedactionReviewBatchJson": "批量 JSON",
    "support.apiKeyAuthenticatedSmokeRedactionReviewBatchMarkdown":
      "批量 Markdown",
    "support.apiKeyAuthenticatedSmokeRedactionReviewBatchCsv": "批量 CSV",
    "support.apiKeyAuthenticatedSmokeProductionLaunchReviewJson":
      "上线审核 JSON",
    "support.apiKeyAuthenticatedSmokeProductionLaunchReviewMarkdown":
      "上线审核 Markdown",
    "support.apiKeyAuthenticatedSmokeProductionLaunchReviewCsv": "上线审核 CSV",
    "support.apiKeyAuthenticatedSmokeProductionLaunchReviewTitle":
      "生产上线审核",
    "support.apiKeyAuthenticatedSmokeProductionLaunchReviewBody":
      "加载登录态冒烟上线证据，将可附加行与阻塞行分开，并在生产上线前复制 operator 交接。",
    "support.apiKeyAuthenticatedSmokeProductionLaunchReviewLoad":
      "加载上线审核",
    "support.apiKeyAuthenticatedSmokeProductionLaunchReviewLoading":
      "正在加载上线审核...",
    "support.apiKeyAuthenticatedSmokeProductionLaunchReviewTotal": "回执总数",
    "support.apiKeyAuthenticatedSmokeProductionLaunchReviewReady": "可上线",
    "support.apiKeyAuthenticatedSmokeProductionLaunchReviewBlocked": "上线阻塞",
    "support.apiKeyAuthenticatedSmokeProductionLaunchReviewAttachable":
      "可附加证据",
    "support.apiKeyAuthenticatedSmokeProductionLaunchReviewRedactedBlockers":
      "脱敏阻塞",
    "support.apiKeyAuthenticatedSmokeProductionLaunchReviewReadyQueue":
      "可用证据队列",
    "support.apiKeyAuthenticatedSmokeProductionLaunchReviewBlockedQueue":
      "阻塞证据队列",
    "support.apiKeyAuthenticatedSmokeProductionLaunchReviewRedactionReview":
      "打开脱敏审核",
    "support.apiKeyAuthenticatedSmokeProductionLaunchReviewActionLog":
      "动作日志",
    "support.apiKeyAuthenticatedSmokeProductionLaunchReviewDecision": "决策",
    "support.apiKeyAuthenticatedSmokeProductionLaunchReviewStatus": "上线状态",
    "support.apiKeyAuthenticatedSmokeProductionLaunchReviewBlockers": "阻塞项",
    "support.apiKeyAuthenticatedSmokeProductionLaunchReviewCloseout":
      "关闭动作",
    "support.apiKeyAuthenticatedSmokeProductionLaunchReviewSubmit":
      "附加上线证据",
    "support.apiKeyAuthenticatedSmokeProductionLaunchReviewSubmitting":
      "正在附加...",
    "support.apiKeyAuthenticatedSmokeProductionLaunchReviewReceipt": "关闭回执",
    "support.apiKeyAuthenticatedSmokeProductionLaunchReviewReceiptLink":
      "打开回执证据",
    "support.apiKeyAuthenticatedSmokeProductionLaunchReviewReconciliationLoad":
      "刷新核对结果",
    "support.apiKeyAuthenticatedSmokeProductionLaunchReviewReconciliationLoading":
      "正在刷新核对结果...",
    "support.apiKeyAuthenticatedSmokeProductionLaunchReviewReconciliationStatus":
      "核对状态",
    "support.apiKeyAuthenticatedSmokeProductionLaunchReviewReconciliationDecision":
      "关闭决策",
    "support.apiKeyAuthenticatedSmokeProductionLaunchReviewReconciliationEmpty":
      "这条上线证据暂时没有核对行。",
    "support.apiKeyAuthenticatedSmokeProductionLaunchReviewNoFollowup":
      "当前没有上线审核后续动作。",
    "support.apiKeyAuthenticatedSmokeRedactionReviewTotal": "回执总数",
    "support.apiKeyAuthenticatedSmokeRedactionReviewRedacted": "已脱敏回执",
    "support.apiKeyAuthenticatedSmokeRedactionReviewCloseReady": "可关闭回执",
    "support.apiKeyAuthenticatedSmokeRedactionReviewLaunchReady":
      "可作为上线证据",
    "support.apiKeyAuthenticatedSmokeRedactionReviewLaunchBlocked":
      "上线证据阻塞",
    "support.apiKeyAuthenticatedSmokeRedactionReviewSelected": "批量选择数",
    "support.apiKeyAuthenticatedSmokeRedactionReviewCloseoutLog": "关闭日志",
    "support.apiKeyAuthenticatedSmokeRedactionReviewReconciliation": "关闭对账",
    "support.apiKeyAuthenticatedSmokeRedactionReviewNoBatch":
      "当前没有可批量关闭的已脱敏回执。",
    "support.apiKeyAuthenticatedSmokeRedactionReviewPostBatchExpectation":
      "批量提交后的预期对账",
    "support.apiKeyAuthenticatedSmokeRedactionReviewPostBatchVerify":
      "打开预期对账",
    "support.apiKeyAuthenticatedSmokeRedactionReviewSubmit": "提交脱敏批量关闭",
    "support.apiKeyAuthenticatedSmokeRedactionReviewBatch": "批量回执",
    "support.apiKeyAuthenticatedSmokeRedactionReviewRecorded": "已记录",
    "support.apiKeyAuthenticatedSmokeRedactionReviewBlocked": "已阻塞",
    "support.apiKeyAuthenticatedSmokeRedactionReviewReconciliationLoad":
      "刷新批量对账",
    "support.apiKeyAuthenticatedSmokeRedactionReviewReconciliationLoading":
      "正在加载批量对账...",
    "support.apiKeyAuthenticatedSmokeRedactionReviewReconciliationTotal":
      "对账行数",
    "support.apiKeyAuthenticatedSmokeRedactionReviewReconciliationCloseReady":
      "可关闭",
    "support.apiKeyAuthenticatedSmokeRedactionReviewReconciliationBlockedReplay":
      "需重放",
    "support.apiKeyAuthenticatedSmokeRedactionReviewReconciliationEvidenceGaps":
      "证据缺口",
    "support.apiKeyAuthenticatedSmokeRedactionReviewReconciliationAuditGaps":
      "审计缺口",
    "support.apiKeyAuthenticatedSmokeRedactionReviewReconciliationEmpty":
      "当前没有匹配此脱敏批次的对账行。",
    "support.apiKeyAuthenticatedSmokeRedactionReviewPostBatchHandoff":
      "批量提交后对账交接",
    "support.apiKeyAuthenticatedSmokeRedactionReviewPostBatchVerificationGate":
      "验收门禁",
    "support.apiKeyAuthenticatedSmokeRedactionReviewPostBatchClientGate":
      "客户端验收",
    "support.apiKeyAuthenticatedSmokeRedactionReviewPostBatchClientGatePassed":
      "可关闭行数符合预期且无阻塞",
    "support.apiKeyAuthenticatedSmokeRedactionReviewPostBatchClientGateFailed":
      "数量不匹配或阻塞项需要重放",
    "support.apiKeyAuthenticatedSmokeRedactionReviewPostBatchClientGatePending":
      "加载对账行后验收",
    "support.billingOpsTicketManifestOperatorExecutionReceipt": "执行回执",
    "support.billingOpsTicketManifestOperatorExecutionReceiptBody":
      "打开 20 项 pending 执行回执，包含证据链接、验证命令和 completion note 字段，供下一轮 heartbeat 更新状态。",
    "support.billingOpsTicketManifestOperatorExecutionReceiptLabel":
      "回执 JSON",
    "support.billingOpsTicketManifestOperatorExecutionReceiptMarkdown":
      "执行回执 Markdown",
    "support.billingOpsTicketManifestOperatorExecutionReceiptMarkdownBody":
      "下载执行回执 Markdown，供 operator 签核和下一轮 heartbeat 状态交接使用。",
    "support.billingOpsTicketManifestOperatorExecutionReceiptMarkdownLabel":
      "回执 Markdown",
    "support.billingOpsTicketManifestOperatorExecutionReceiptCsv":
      "执行回执 CSV",
    "support.billingOpsTicketManifestOperatorExecutionReceiptCsvBody":
      "以 CSV 导出 pending 回执行，包含证据和验证命令。",
    "support.billingOpsTicketManifestOperatorExecutionReceiptCsvLabel":
      "回执 CSV",
    "support.billingOpsTicketManifestOperatorExecutionStatusOverrides":
      "状态覆盖",
    "support.billingOpsTicketManifestOperatorExecutionStatusOverridesBody":
      "打开可机器更新的状态覆盖清单，用证据把回执行标记为 completed、blocked 或 failed。",
    "support.billingOpsTicketManifestOperatorExecutionStatusOverridesLabel":
      "覆盖 JSON",
    "support.billingOpsTicketManifestOperatorExecutionStatusOverridesMarkdown":
      "状态覆盖 Markdown",
    "support.billingOpsTicketManifestOperatorExecutionStatusOverridesMarkdownBody":
      "下载带 update command 的状态覆盖交接，供下一轮 heartbeat operator 消费。",
    "support.billingOpsTicketManifestOperatorExecutionStatusOverridesMarkdownLabel":
      "覆盖 Markdown",
    "support.billingOpsTicketManifestOperatorExecutionStatusOverridesCsv":
      "状态覆盖 CSV",
    "support.billingOpsTicketManifestOperatorExecutionStatusOverridesCsvBody":
      "以 CSV 导出状态覆盖行，方便队列导入和支持签核。",
    "support.billingOpsTicketManifestOperatorExecutionStatusOverridesCsvLabel":
      "覆盖 CSV",
    "support.billingOpsTicketManifestOperatorExecutionStatusOverridesReport":
      "状态覆盖报告",
    "support.billingOpsTicketManifestOperatorExecutionStatusOverridesReportBody":
      "刷新执行回执前，校验覆盖数量、update command 覆盖率和状态覆盖。",
    "support.billingOpsTicketManifestOperatorExecutionStatusOverridesReportLabel":
      "覆盖报告",
    "support.billingOpsTicketManifestOperatorExecutionStatusOverridesReportMarkdown":
      "状态覆盖报告 Markdown",
    "support.billingOpsTicketManifestOperatorExecutionStatusOverridesReportMarkdownBody":
      "下载 Markdown 版覆盖验收报告，作为自动任务交接证据。",
    "support.billingOpsTicketManifestOperatorExecutionStatusOverridesReportMarkdownLabel":
      "覆盖报告 Markdown",
    "support.billingOpsTicketManifestOperatorExecutionStatusOverridesReportCsv":
      "状态覆盖报告 CSV",
    "support.billingOpsTicketManifestOperatorExecutionStatusOverridesReportCsvBody":
      "以 CSV 导出覆盖验收检查和状态覆盖率。",
    "support.billingOpsTicketManifestOperatorExecutionStatusOverridesReportCsvLabel":
      "覆盖报告 CSV",
    "support.billingOpsTicketManifestOperatorExecutionStatusOverridesBrief":
      "状态覆盖摘要",
    "support.billingOpsTicketManifestOperatorExecutionStatusOverridesBriefBody":
      "打开把覆盖报告状态转换为下一步动作、支持工单证据和 heartbeat 输入的 operator 交接。",
    "support.billingOpsTicketManifestOperatorExecutionStatusOverridesBriefLabel":
      "覆盖摘要",
    "support.billingOpsTicketManifestOperatorExecutionStatusOverridesBriefMarkdown":
      "状态覆盖摘要 Markdown",
    "support.billingOpsTicketManifestOperatorExecutionStatusOverridesBriefMarkdownBody":
      "下载 Markdown 版摘要，供支持和 operator 签核交接。",
    "support.billingOpsTicketManifestOperatorExecutionStatusOverridesBriefMarkdownLabel":
      "摘要 Markdown",
    "support.billingOpsTicketManifestOperatorExecutionStatusOverridesBriefCsv":
      "状态覆盖摘要 CSV",
    "support.billingOpsTicketManifestOperatorExecutionStatusOverridesBriefCsvBody":
      "以 CSV 导出摘要动作，方便队列导入。",
    "support.billingOpsTicketManifestOperatorExecutionStatusOverridesBriefCsvLabel":
      "摘要 CSV",
    "support.billingOpsTicketManifestReceiptReport": "收据工单报告",
    "support.billingOpsTicketManifestReceiptReportBody":
      "下载仅包含收据队列的 Markdown 交接报告，用于发票证据、ledger-only 收据和 Stripe 对账。",
    "support.billingOpsTicketManifestReceiptReportLabel": "收据",
    "support.billingOpsFollowUp": "跟进队列",
    "support.billingOpsFollowUpBody":
      "打开按客服跟进条件筛选后的计费排查快照。",
    "support.billingOpsFollowUpLabel": "队列",
    "support.billingOpsInvestigationReport": "排查报告",
    "support.billingOpsInvestigationReportBody":
      "下载适合粘贴到工单的 Markdown 报告，包含钱包、用量、Key 风险、告警、流水、收据和跟进链接。",
    "support.billingOpsInvestigationReportLabel": "Markdown",
    "support.billingOpsLedger": "Ledger API",
    "support.billingOpsLedgerBody":
      "按类型、分页和账期窗口读取不可变的钱包影响事件，并包含 Stripe 引用。",
    "support.billingOpsLedgerLabel": "流水",
    "support.billingOpsLedgerCsv": "Ledger CSV",
    "support.billingOpsLedgerCsvBody":
      "下载适合表格处理的钱包流水 CSV，并包含收据证据与支持链接。",
    "support.billingOpsLedgerCsvLabel": "CSV",
    "support.billingOpsLedgerReport": "Ledger 报告",
    "support.billingOpsLedgerReportBody":
      "打开适合流水复核的 Markdown 交接报告，并保留收据证据和支持链接。",
    "support.billingOpsLedgerReportLabel": "Markdown",
    "support.billingOpsReceipts": "收据 API",
    "support.billingOpsReceiptsBody":
      "按账期窗口和 Stripe 引用筛选面向客户的收据与 invoice 记录。",
    "support.billingOpsReceiptsLabel": "收据",
    "support.billingOpsReceiptsCsv": "收据 CSV",
    "support.billingOpsReceiptsCsvBody":
      "把客户收据和 invoice 历史下载成适合表格处理的 CSV 附件。",
    "support.billingOpsReceiptsCsvLabel": "CSV",
    "support.billingOpsReceiptsReport": "收据报告",
    "support.billingOpsReceiptsReportBody":
      "打开包含完整收据证据队列的 Markdown 交接报告，并保留 JSON 与 CSV 链接。",
    "support.billingOpsReceiptsReportLabel": "Markdown",
    "support.billingOpsReceiptReconciliation": "收据对账队列",
    "support.billingOpsReceiptReconciliationBody":
      "打开已有 Stripe invoice 或 payment intent 引用、但仍缺收据链接的流水。",
    "support.billingOpsReceiptReconciliationLabel": "对账",
    "support.billingOpsReceiptLedgerReview": "Ledger 收据复核",
    "support.billingOpsReceiptLedgerReviewBody":
      "打开仅有正向 ledger 记录的收据行，便于支持判断是否需要 Stripe 证据。",
    "support.billingOpsReceiptLedgerReviewLabel": "复核",
    "support.billingOpsReceiptLinked": "已链接收据检查",
    "support.billingOpsReceiptLinkedBody":
      "打开已关联 Stripe 收据的记录，用于检查客户可见证据。",
    "support.billingOpsReceiptLinkedLabel": "已链接",
    "support.billingOpsReceiptAll": "全部收据支持队列",
    "support.billingOpsReceiptAllLabel": "全部队列",
    "support.receiptQueueManifestTitle": "收据支持队列清单",
    "support.receiptQueueManifestBody":
      "每个队列都对应收据 API 的 `support_queue` 对象，让客服、财务和工具使用同一组动作名。",
    "support.receiptQueueAction": "动作",
    "support.receiptQueueEvidence": "证据",
    "support.receiptQueueJson": "JSON",
    "support.receiptQueueCsv": "CSV",
    "support.receiptQueueTicket": "工单草稿",
    "support.receiptQueueReport": "报告",
    "support.receiptQueueReconcileBody":
      "当已有 Stripe 引用但收据 URL 仍待对账时使用。",
    "support.receiptQueueLedgerBody":
      "当仅有钱包入账记录、需要客服判断是否可分享给客户时使用。",
    "support.receiptQueueLinkedBody":
      "当客服需要核验面向客户的 Stripe 收据证据时使用。",
    "support.receiptQueueAllBody":
      "当客服需要先查看完整收据证据队列、再选择对账路径时使用。",
    "support.paidUsageQueueManifestTitle": "付费使用支持队列",
    "support.paidUsageQueueManifestBody":
      "每个队列都把 paid usage readiness 阻塞映射到 alerts API 的 support_action 筛选，让客服区分环境配置、Stripe customer 创建和支付方式跟进。",
    "support.paidUsageActiveQueue": "当前付费使用队列",
    "support.paidUsageAllQueues": "全部付费使用队列",
    "support.paidUsageAllQueuesBody":
      "当客服需要先查看完整 paid usage 跟进队列、再选择环境、customer 或支付方式路径时从这里进入。",
    "support.paidUsageQueueAction": "动作",
    "support.paidUsageQueueReason": "原因",
    "support.paidUsageQueueJson": "JSON",
    "support.paidUsageQueueCsv": "CSV",
    "support.paidUsageQueueReport": "报告",
    "support.paidUsageQueueConfigureStripe": "Stripe checkout 配置",
    "support.paidUsageQueueConfigureStripeBody":
      "当环境缺少 Stripe Checkout 配置、导致付费充值不可用时使用。",
    "support.paidUsageQueueConfigureStripeLabel": "环境",
    "support.paidUsageQueueCustomer": "Stripe customer 创建",
    "support.paidUsageQueueCustomerBody":
      "当账号需要先通过 checkout/充值路径创建 Stripe customer 后才能进入付费使用时使用。",
    "support.paidUsageQueueCustomerLabel": "Customer",
    "support.paidUsageQueuePaymentMethod": "支付方式设置",
    "support.paidUsageQueuePaymentMethodBody":
      "当账号没有保存的 Stripe 支付方式、导致付费使用或离线恢复受阻时使用。",
    "support.paidUsageQueuePaymentMethodLabel": "支付",
    "support.keyQueueManifestTitle": "API Key 风险队列",
    "support.keyQueueManifestBody":
      "Key 级预算和配额风险与 Dashboard guardrails 保持一致，客服可把工单直接路由到对应预算或限流处理流程。",
    "support.keyQueueDashboard": "Dashboard",
    "support.keyQueueRemediationDryRun": "修复 dry-run",
    "support.keyQueueRemediationPlan": "计划 JSON",
    "support.keyQueueRemediationNextInput": "下一步输入",
    "support.keyQueueOperatorApproval": "运营审批",
    "support.keyQueueOperatorApprovalBody":
      "真实应用必须带 reviewer、approved_at、approval_note 和 approved_patch_ids。",
    "support.keyQueueApprovalReceipt": "审批回执",
    "support.keyQueueApprovalReceiptBody":
      "应用后重新加载审计证据，并把 approval_receipt 附到客服工单。",
    "support.keyQueueReceiptClosure": "回执关闭门槛",
    "support.keyQueueReceiptClosureBody":
      "只有 receipt_summary 证明每个已批准 patch 都有 approval_receipt 后才关闭；缺少任一回执就重开队列。",
    "support.keyQueueClosureAction": "关闭动作",
    "support.keyQueueClosureActionBody":
      "根据 remediation_closure_action.action、operator_apply_request、close_allowed 和 missing_approval_receipts 决定等待、关闭或重开。",
    "support.keyQueueTicket": "工单草稿",
    "support.keyQueueRecentEvents": "最近事件",
    "support.keyQueueRecentEventsBody":
      "这些机器可读证据链接会同步进 support-ticket recent_events，供下一轮 heartbeat 直接消费。",
    "support.keyQueueRecentEventApplyAudit": "应用审计证据",
    "support.keyQueueRecentEventDryRun": "修复 dry-run 计划",
    "support.keyQueueRecentEventManifest": "下一步输入清单",
    "support.keyQueueRecentEventManifestMarkdown": "下一步输入 Markdown",
    "support.keyQueueRecentEventManifestCsv": "下一步输入 CSV",
    "support.keyQueueRecentEventRunbook": "自动任务 Runbook",
    "support.keyQueueRecentEventRuntimeManifest": "运行时清单",
    "support.keyQueueRecentEventWorkOrder": "执行工单",
    "support.keyQueueRecentEventOperatorDispatch": "Operator 调度",
    "support.keyQueueRecentEventOperatorDispatchJsonl": "调度 JSONL",
    "support.keyQueueRecentEventOperatorDispatchReport": "调度报告",
    "support.keyQueueRecentEventOperatorBrief": "Operator 摘要",
    "support.keyQueueRecentEventOperatorReadyPack": "Operator Ready Pack",
    "support.keyQueueRecentEventOperatorReadyPackReport":
      "Operator Ready Pack 报告",
    "support.keyQueueRecentEventOperatorApplyRequestPack":
      "Operator Apply 请求包",
    "support.keyQueueRecentEventOperatorApplyReceipt":
      "Operator Apply 回执 API",
    "support.keyQueueRecentEventSupportActionLog": "持久化支持动作日志",
    "support.keyQueueRecentEventTicket": "工单草稿",
    "support.keyQueueBudget": "预算耗尽 Key",
    "support.keyQueueBudgetBody":
      "这些 Key 已完全用完月预算。需要判断是提高上限、重置预算窗口，还是停用 Key。",
    "support.keyQueueBudgetLabel": "预算",
    "support.keyQueueRate": "限流耗尽 Key",
    "support.keyQueueRateBody":
      "这些 Key 在当前分钟窗口没有剩余请求额度。提高 RPM 前应先检查配额压力。",
    "support.keyQueueRateLabel": "配额",
    "support.keyQueueMissingBudget": "未限额活跃 Key",
    "support.keyQueueMissingBudgetBody":
      "活跃 Key 没有月预算上限；生产用量扩大前应先加上花费控制。",
    "support.keyQueueMissingBudgetLabel": "护栏",
    "support.runtimeGuardrailEvidenceTitle": "运行时护栏证据队列",
    "support.runtimeGuardrailEvidenceBody":
      "当 generation 因请求期策略被拦截时使用这些队列。它们会保留告警 code、客服动作、Activity 筛选和 Markdown 交接链接，便于工单留证。",
    "support.runtimeGuardrailCode": "Code",
    "support.runtimeGuardrailAction": "动作",
    "support.runtimeGuardrailJsonQueue": "JSON",
    "support.runtimeGuardrailCsvQueue": "CSV",
    "support.runtimeGuardrailTicketDraft": "工单草稿",
    "support.runtimeGuardrailActivityQueue": "Activity",
    "support.runtimeGuardrailMarkdownReport": "报告",
    "support.runtimeGuardrailZdr": "ZDR 策略拦截",
    "support.runtimeGuardrailZdrBody":
      "当请求要求零数据保留路由、但策略筛选后没有可用服务商时使用。",
    "support.runtimeGuardrailZdrLabel": "ZDR",
    "support.runtimeGuardrailLimit": "请求限制拦截",
    "support.runtimeGuardrailLimitBody":
      "当请求级最高价格、token 或吞吐约束导致网关无法选择服务商时使用。",
    "support.runtimeGuardrailLimitLabel": "限制",
    "support.runtimeGuardrailProvider": "服务商策略拦截",
    "support.runtimeGuardrailProviderBody":
      "当 allow/deny 服务商策略在 fallback 继续前拦截 generation 时使用。",
    "support.runtimeGuardrailProviderLabel": "服务商",
    "support.billingOpsGuardrails": "Guardrails API",
    "support.billingOpsGuardrailsBody":
      "查看低余额、自动充值、钱包可用天数、Key 预算和单 Key 限额风险。",
    "support.billingOpsGuardrailsLabel": "风险",
    "support.billingOpsAlerts": "Alerts API",
    "support.billingOpsAlertsBody":
      "读取可轮询的 warning/info 告警、客服跟进总数和原因 code 汇总，用于客服队列和后续通知任务。",
    "support.billingOpsAlertsLabel": "告警",
    "support.billingOpsAlertsCsv": "告警 CSV",
    "support.billingOpsAlertsCsvBody":
      "把当前 warning 跟进告警队列下载成适合表格处理的 CSV 附件。",
    "support.billingOpsAlertsCsvLabel": "CSV",
    "support.billingOpsAlertsReport": "告警报告",
    "support.billingOpsAlertsReportBody":
      "打开当前 warning 跟进告警队列的 Markdown 交接报告，并保留支持动作。",
    "support.billingOpsAlertsReportLabel": "Markdown",
    "support.billingOpsAlertReasons": "跟进原因",
    "support.billingOpsAlertReasonsBody":
      "打开全 severity 的客服跟进队列，让客服先按告警 code 聚合，再深入某个原因。",
    "support.billingOpsAlertReasonsLabel": "原因",
    "support.billingOpsActivity": "规则拦截活动",
    "support.billingOpsActivityBody":
      "打开已过滤的 Activity 账本，查看预算、余额、配额和限速拦截，并带上 Key 与 Workspace 上下文。",
    "support.billingOpsActivityLabel": "拦截",
    "support.billingOpsExport": "计费导出",
    "support.billingOpsExportBody":
      "按类型和账期下载 CSV 或 JSON ledger 导出，用于财务对账。",
    "support.billingOpsExportLabel": "导出",
    "support.billingOpsExportCsv": "计费 CSV 导出",
    "support.billingOpsExportCsvBody":
      "把完整钱包 ledger 下载成适合表格处理的 CSV，用于财务对账。",
    "support.billingOpsExportCsvLabel": "CSV",
    "data.eyebrow": "WheelRouter 数据",
    "data.title": "WheelRouter 数据",
    "data.subtitle":
      "清晰的路由控制让团队放心使用 AI 模型，同时让数据选择始终可见。",
    "data.principleTitle": "我们如何看待数据",
    "data.principleBody":
      "我们不出售提示词数据。路由元数据只用于传递请求、统计用量、保护服务和提升可靠性。",
    "data.principleCommitment":
      "我们是 API 网关，而不是数据经纪商；保护客户数据是产品的核心责任。",
    "data.policiesTitle": "数据控制",
    "data.policiesSubtitle":
      "了解当前已提供的能力，以及商业化路线图中仍待完成的部分。",
    "data.exploreProviders": "查看服务商",
    "data.resourcesLabel": "数据资源",
    "data.stageLive": "已上线",
    "data.stageStarted": "已开始",
    "data.stagePartial": "部分就绪",
    "data.stagePlanned": "计划中",
    "data.byok": "自带服务商密钥",
    "data.byokBody":
      "加密服务商凭据能力已开始，用户可以把流量路由到自己的账号，而不是只使用共享网关额度。",
    "data.zdr": "零数据保留路由",
    "data.zdrBody":
      '请求可以表达 `zdr: true` 和 `data_collection: "deny"`，让路由器筛选兼容的服务商。',
    "data.policyRouting": "策略感知路由",
    "data.routingBodyCard":
      "服务商顺序、允许/拒绝列表、Fallback、最高价格、数据收集和量化过滤已进入路由路径。",
    "data.logging": "输入/输出日志控制",
    "data.loggingBody":
      "账号级保留窗口、Prompt 日志开关和脱敏钩子会在公开生产前补齐。",
    "data.audit": "审计证据",
    "data.auditBody":
      "用量事件、Key 审计、计费 ledger、请求追踪 Header 和状态信号构成第一版运营记录。",
    "data.enterprise": "企业数据控制",
    "data.enterpriseBody":
      "工作区策略、区域路由、导出/删除流程、SSO/SAML 和合规材料仍在企业路线图中。",
    "data.routingEyebrow": "请求契约",
    "data.routingTitle": "数据策略随请求一起传递。",
    "data.routingBody":
      "网关保持 OpenAI 兼容请求形态，同时接受 OpenRouter 风格的 provider 策略控制。",
    "data.readyProvider": "服务商元数据",
    "data.readyProviderBody":
      "模型目录和服务商页面展示 BYOK、ZDR、禁止训练、共享额度、能力和区域信号。",
    "data.readyRequest": "请求策略",
    "data.readyRequestBody":
      "路由解析已支持数据收集、ZDR、服务商列表、Fallback、最高价格和兼容性过滤。",
    "data.readyAccount": "账号控制",
    "data.readyAccountBody":
      "BYOK 密钥库、API Key 限制、用量导出和计费 ledger 已具备；保留控制仍在计划中。",
    "data.readyEnterprise": "企业控制",
    "data.readyEnterpriseBody":
      "工作区强制策略、托管策略、区域保证、法律条款和安全审查证据是未来商业化门槛。",
    "stateAi.eyebrow": "AI 状态",
    "stateAi.title": "这个网关的透明状态快照。",
    "stateAi.subtitle":
      "OpenRouter 会发布更大的生态报告。这里诚实追踪本地 WheelRouter：目录规模、服务商覆盖、排行信号、策略成熟度和开发者入口。",
    "stateAi.models": "目录模型",
    "stateAi.modelsBody": "模型数量直接来自当前仓库发布的 gateway catalog。",
    "stateAi.providers": "服务商",
    "stateAi.providersBody":
      "只有本地存在路由和元数据 profile 的服务商才会计数。",
    "stateAi.freeModels": "免费模型",
    "stateAi.freeModelsBody": "免费表示目录里的输入和输出 token 价格都为 0。",
    "stateAi.imageInput": "图片输入模型",
    "stateAi.imageInputBody":
      "多模态覆盖从模型声明的 input capabilities 计算。",
    "stateAi.signalRankings": "需求信号",
    "stateAi.signalRankingsBody":
      "Rankings 汇总 {providers} 个服务商下的 {models} 个目录模型，并提供日维度数据集入口方便继续分析。",
    "stateAi.signalProviders": "服务商覆盖",
    "stateAi.signalProvidersBody":
      "{streaming} 个服务商声明支持流式输出，{byok} 个服务商在本地元数据中支持 BYOK 风格路由。",
    "stateAi.signalData": "策略状态",
    "stateAi.signalDataBody":
      "数据策略和状态页展示 BYOK、零数据保留意图、服务商元数据、事件和公开 OpenAPI 发现入口。",
    "stateAi.signalDocs": "开发者就绪度",
    "stateAi.signalDocsBody":
      "{tools} 个模型声明支持工具调用参数。目录里最大的上下文窗口是 {context} tokens。",
    "stateAi.stageLive": "已上线",
    "stateAi.stagePartial": "部分就绪",
    "stateAi.sourcesEyebrow": "可追溯来源",
    "stateAi.sourcesTitle": "每个数字都能回到产品入口。",
    "stateAi.sourcesBody":
      "可通过模型目录、服务商目录、排行、数据集和状态 feed 验证快照，再做路由或产品判断。",
    "stateAi.openRankings": "打开排行",
    "stateAi.openModels": "打开模型",
    "stateAi.openProviders": "打开服务商",
    "stateAi.openData": "打开数据策略",
    "stateAi.openStatus": "打开状态",
    "sdk.eyebrow": "SDK",
    "sdk.title": "先用熟悉的 SDK，专用包随后跟上。",
    "sdk.subtitle":
      "WheelRouter 当前兼容 OpenAI SDK。专用 TypeScript、Python、Vercel AI SDK 和 CLI 应该从稳定 API 契约生成。",
    "sdk.stageLive": "已上线",
    "sdk.stagePlanned": "计划中",
    "sdk.openai": "OpenAI SDK 直接替换",
    "sdk.openaiBody":
      "使用官方 OpenAI SDK，替换为网关 API Key 和 `/v1` base URL，即可调用模型与 chat completions。",
    "sdk.typescript": "WheelRouter TypeScript SDK",
    "sdk.typescriptBody":
      "等 OpenAPI 覆盖模型、聊天、密钥、计费、用量和应用归因后，再生成类型安全 SDK。",
    "sdk.vercel": "Vercel AI SDK Provider",
    "sdk.vercelBody":
      "流式输出、工具调用、结构化输出和 provider options 通过认证测试后，再发布 provider 包。",
    "sdk.python": "WheelRouter Python SDK",
    "sdk.pythonBody":
      "Python helper 应基于同一份 OpenAPI 契约，同时保持 OpenAI 兼容示例作为第一等入口。",
    "sdk.cli": "Gateway CLI",
    "sdk.cliBody":
      "CLI 计划用于 smoke 测试、密钥管理、用量导出和生产就绪检查。",
    "sdk.dropInEyebrow": "替换路径",
    "sdk.dropInTitle": "先改 base URL。",
    "sdk.dropInBody":
      "最低风险的集成方式，是保留 OpenAI SDK 调用形态，只替换 API Key 和 base URL。",
    "sdk.agentEyebrow": "Agent 运行时",
    "sdk.agentTitle": "把 SDK 用作 Agent 传输层。",
    "sdk.agentBody":
      '独立 Agent SDK 包仍在计划中，但今天已经可以基于 OpenAI 兼容 SDK 运行 agent 循环：发送 tools，应用中执行 tool calls，追加 role:"tool" 结果，并让网关保留路由、计费和 trace 证据。',
    "sdk.agentDocsAction": "阅读 Agent 文档",
    "sdk.agentToolLoop": "工具循环",
    "sdk.agentToolLoopBody":
      '在 chat completions 使用 tools[] 与 tool_choice，再用按 tool_call_id 关联的 role:"tool" 消息继续对话。',
    "sdk.agentRouting": "运行控制",
    "sdk.agentRoutingBody":
      "每次 agent 运行都可应用最新模型别名、provider 过滤、max_price、BYOK 凭据和数据策略。",
    "sdk.agentBoundary": "包边界",
    "sdk.agentBoundaryBody":
      "网关负责兼容传输、路由、计费、活动日志和结构化输出检查；你的应用负责记忆、工具、重试和用户体验。",
    "sdk.setupLabel": "SDK 设置片段",
    "sdk.setupInstallEyebrow": "安装",
    "sdk.setupHeadersEyebrow": "Header",
    "sdk.installJavaScript": "JavaScript 包",
    "sdk.installJavaScriptBody":
      "当前先使用官方 OpenAI 包。等公开合约稳定后，再生成网关自己的 TypeScript 包。",
    "sdk.installPython": "Python 包和环境变量",
    "sdk.installPythonBody":
      "Python 客户端保持同样的 OpenAI SDK 调用形态，只替换网关 Key 和 `/v1` base URL。",
    "sdk.headers": "归因 Header",
    "sdk.headersBody":
      "发送应用归因 Header，后续应用排行、活动日志和支持排查才能正确聚合流量。",
    "sdk.integrationLabel": "SDK 接入路径",
    "sdk.integrationModels": "选择模型",
    "sdk.integrationModelsBody":
      "复制 SDK 片段前，先确认模型 ID、别名、上下文窗口和价格。",
    "sdk.integrationPlayground": "验证真实行为",
    "sdk.integrationPlaygroundBody":
      "上线代码前，先用 Playground 测试路由控制和流式输出。",
    "sdk.integrationExamples": "复制生产模式",
    "sdk.integrationExamplesBody":
      "参考示例接入归因 Header、fallback 路由、隐私控制和最高价格保护。",
    "sdk.integrationApi": "检查合约",
    "sdk.integrationApiBody":
      "生成类型客户端或集成测试时，以 API Reference 和 OpenAPI 文件为准。",
    "labs.eyebrow": "Labs",
    "labs.experimentsIntro":
      "探索实验性功能和工具。这些功能仍在开发中，可能随时更改或移除。",
    "labs.experiments": "实验项目",
    "labs.modelFusion": "模型融合",
    "labs.modelFusionDescription":
      "并排运行多个模型，分析各自的优势，并融合出最佳答案。",
    "labs.costSimulator": "成本模拟器",
    "labs.costSimulatorDescription":
      "使用实际定价，查看近期在一个模型上的生成任务换用另一个模型会花费多少。",
    "labs.spawnDescription":
      "只需一条命令，即可在云服务商上部署 AI 编程代理。无需 Terraform，无需 YAML——只需选择代理和云平台。",
    "labs.costSimulatorDestination": "成本模拟器",
    "labs.spawnDestination": "Spawn — 智能体和云环境配置",
    "labs.title": "把实验性网关能力打磨成正式产品。",
    "labs.subtitle":
      "Labs 跟踪高价值的 OpenRouter 风格能力，从设计、Alpha、Beta 一直到生产可用。",
    "labs.start": "打开控制台",
    "labs.readRoadmap": "查看路线图",
    "labs.tryPlayground": "试用 Playground",
    "labs.stageAlpha": "Alpha",
    "labs.stageBeta": "Beta",
    "labs.stageDesign": "设计",
    "labs.stageLive": "已上线",
    "labs.routing": "路由实验室",
    "labs.routingBody":
      "服务商顺序、Fallback 链、价格上限、隐私过滤，以及后续按延迟感知的路由策略，会先在这里验证再进入默认链路。",
    "labs.billing": "计费实验室",
    "labs.billingBody":
      "Credits、Stripe 事件、收据、发票、低余额控制和 ledger 对账，会围绕真实支付工作流逐步加固。",
    "labs.compatibility": "兼容性实验室",
    "labs.compatibilityBody":
      "OpenAI 兼容的请求/响应格式、流式输出、结构化输出和工具调用，会在这里通过认证测试后再开放。",
    "labs.localization": "本地化实验室",
    "labs.localizationBody":
      "浏览器语言识别、显式 locale 链接、中英文文案和未来区域化内容规则，会作为正式产品面来验证。",
    "labs.observability": "可观测性实验室",
    "labs.observabilityBody":
      "服务商健康、延迟窗口、状态页、请求追踪和公开可靠性摘要，会在这里准备进入生产运营。",
    "labs.timelineTitle": "转正路径",
    "labs.timelineBody":
      "每个 Lab 都先定义产品假设，再补 smoke 检查、数据契约、计费和策略审核，最后进入生产文档。",
    "labs.timelineDesign": "设计",
    "labs.timelineDesignBody": "定义用户价值、API 契约、数据模型和运营风险。",
    "labs.timelineAlpha": "Alpha",
    "labs.timelineAlphaBody":
      "在明确控制项后发布，并配好日志、测试和回滚路径。",
    "labs.timelineBeta": "Beta",
    "labs.timelineBetaBody": "行为足够稳定后，开放到公开页面给早期用户试用。",
    "labs.timelineStable": "Stable",
    "labs.timelineStableBody": "补齐文档、定价、监控和支持流程，成为商业功能。",
    "fusion.eyebrow": "Fusion 路由",
    "fusion.title": "为每次请求组合最佳模型路径。",
    "fusion.subtitle":
      "Fusion 是网关里的策略层，把模型目录、路由策略、成本控制、服务商健康和隐私偏好组合成一条兼容 OpenAI 的请求路径。",
    "fusion.tryPlayground": "在 Playground 试用",
    "fusion.compareModels": "比较模型",
    "fusion.stepCatalogTitle": "从模型意图开始",
    "fusion.stepCatalogBody":
      "先使用别名、模型元数据、价格、上下文窗口和服务商能力画像，再决定路由。",
    "fusion.stepPolicyTitle": "应用请求策略",
    "fusion.stepPolicyBody":
      "遵守服务商顺序、允许/忽略列表、Fallback、最高价格、ZDR 和数据收集偏好。",
    "fusion.stepRouteTitle": "通过适配器路由",
    "fusion.stepRouteBody":
      "通过适配器契约标准化服务商请求，同时保持 OpenAI 兼容的响应和错误格式。",
    "fusion.stepMeasureTitle": "记录每次决策",
    "fusion.stepMeasureBody":
      "记录延迟、Token、成本、上游错误、应用归因和 Credit ledger 影响，便于后续分析。",
    "fusion.stepPrivacyTitle": "让策略可见",
    "fusion.stepPrivacyBody":
      "在模型目录、状态页和请求级控制里展示隐私与数据保留约束。",
    "fusion.policyEyebrow": "策略引擎",
    "fusion.policyTitle": "路由必须明确、可解释、可测试。",
    "fusion.policyBody":
      "OpenRouter 风格路由不只是 fallback，而是开发者、计费、隐私策略、服务商健康和模型能力检查之间的稳定契约。",
    "fusion.availableToday": "当前可用",
    "fusion.todayOrder": "服务商顺序、允许列表、忽略列表和 Fallback 控制。",
    "fusion.todayFallbacks": "模型别名和多模型 Fallback 路由。",
    "fusion.todayMaxPrice": "Prompt 与 Completion 最高价格保护。",
    "fusion.todayPrivacy": "数据收集、ZDR、量化和参数兼容过滤。",
    "fusion.next": "路线图下一步",
    "fusion.nextCache": "Prompt 和响应缓存，以及节省金额可视化。",
    "fusion.nextTransforms": "消息转换和结构化输出认证。",
    "fusion.nextEvals": "基于评测的自动服务商选择。",
    "fusion.nextRegional": "区域和企业策略路由。",
    "fusion.requestEyebrow": "请求形态",
    "fusion.requestTitle": "一个 policy 对象随 API 请求流转。",
    "fusion.requestBody":
      "应用保持 OpenAI 兼容请求，同时增加网关可识别的可选路由控制。",
    "enterprise.eyebrow": "企业级 AI 网关",
    "enterprise.title": "用团队控制和策略治理模型访问。",
    "enterprise.subtitle":
      "商用 AI 网关不只需要 API 兼容，还需要身份、工作区、策略路由、审计轨迹、计费证据和全球语言支持。",
    "enterprise.start": "开始私有 Alpha",
    "enterprise.stagePartial": "部分完成",
    "enterprise.stagePlanned": "计划中",
    "enterprise.stageStarted": "已开始",
    "enterprise.identity": "身份和登录",
    "enterprise.identityBody":
      "邮箱密码已可用；配置凭据后 Google OAuth 可用，微信、Slack、账号绑定和后续 SSO/SAML 仍在企业路线图中。",
    "enterprise.workspace": "工作区和团队",
    "enterprise.workspaceBody":
      "团队成员、角色、共享账单、工作区 API Key 和管理员策略控制已规划。",
    "enterprise.policy": "托管路由策略",
    "enterprise.policyBody":
      "服务商顺序、Fallback、最高价格、ZDR、数据收集、量化和参数兼容过滤已进入网关路径。",
    "enterprise.audit": "审计和可观测性",
    "enterprise.auditBody":
      "用量事件、Key 审计、服务商健康、计费流水和 smoke 检查构成第一版运营记录。",
    "enterprise.privacy": "隐私控制",
    "enterprise.privacyBody":
      "数据策略元数据、BYOK、ZDR 路由和不训练标签已开始；保留周期、导出/删除控制是下一步。",
    "enterprise.global": "全球化就绪",
    "enterprise.globalBody":
      "浏览器语言检测和中英文 UI 已上线；本地化文档、邮件、税务和区域路由仍在计划中。",
    "enterprise.readinessEyebrow": "商用就绪度",
    "enterprise.readinessTitle": "大客户真正依赖前必须满足的条件。",
    "enterprise.readinessBody":
      "产品应该诚实展示就绪度，而不是隐藏路线图缺口。这样工程、支持和销售预期才能一致。",
    "enterprise.ready": "就绪",
    "enterprise.partial": "部分",
    "enterprise.planned": "计划中",
    "enterprise.readyApi": "OpenAI 兼容 API",
    "enterprise.readyApiBody":
      "模型、聊天补全、路由 headers、API Key、用量统计和 smoke 检查已可支撑私有 Alpha 流量。",
    "enterprise.readyBilling": "计费证据",
    "enterprise.readyBillingBody":
      "Credits、ledger、Stripe webhook 引用、收据、导出和充值控制已存在，仍需生产 Stripe 配置。",
    "enterprise.readyIdentity": "企业身份",
    "enterprise.readyIdentityBody":
      "Better Auth 已安装，邮箱密码可用；设置 GOOGLE_CLIENT_ID、GOOGLE_CLIENT_SECRET 和 VITE_AUTH_SOCIAL_PROVIDERS=google 后可使用 Google OAuth。",
    "enterprise.readyCompliance": "合规包",
    "enterprise.readyComplianceBody":
      "保留、删除/导出、管理员审计复核、事件预案、DPA/安全文档和区域路由会在后续版本实现。",
    "chat.eyebrow": "Chat",
    "chat.title": "通过一个网关 Chat 入口试用模型。",
    "chat.subtitle":
      "公开 Chat 入口用于探索支持的模型，再进入开发者 Playground 和 OpenAI 兼容 API。",
    "chat.openPlayground": "打开 Playground",
    "chat.user": "用户",
    "chat.samplePrompt": "短代码任务应该用哪个模型？",
    "chat.sampleAnswer":
      "先从快速默认模型开始，再根据价格、上下文、延迟和隐私策略比较，最后路由生产流量。",
    "chat.modelPicker": "模型选择",
    "chat.modelPickerTitle": "从网关默认模型开始。",
    "chat.endpointJson": "端点 JSON",
    "chat.featureModels": "模型发现",
    "chat.featureModelsBody":
      "发送流量前先查看价格、上下文窗口、能力、服务商就绪度、别名和相关模型。",
    "chat.featureRouting": "感知路由的 Chat",
    "chat.featureRoutingBody":
      "Playground 暴露服务商排序、最高价格、Fallback、归因和流式控制，用于真实测试。",
    "chat.featureCredits": "Credits 和用量",
    "chat.featureCreditsBody":
      "每个生产调用都可以追踪到用量事件、成本归因、Credit ledger 和账单导出。",
    "chat.featureCode": "代码交接",
    "chat.featureCodeBody":
      "Chat 跑通后，可以复制 curl、Python 或 JavaScript 示例，使用同一个 `/v1/chat/completions` 路径。",
    "chat.featureAttribution": "应用归因",
    "chat.featureAttributionBody":
      "使用 HTTP-Referer 和 X-OpenRouter-Title headers，让应用、排行榜和用量报告解释流量来源。",
    "chat.newChat": "新建聊天",
    "chat.searchRooms": "搜索会话...",
    "chat.rooms": "个会话",
    "chat.select": "选择",
    "chat.noMatchingRooms": "没有匹配的会话",
    "chat.newRoomTitle": "新聊天",
    "chat.roomSyncSaving": "正在保存会话...",
    "chat.roomSyncSaved": "已保存到账号",
    "chat.roomSyncLoaded": "已载入账号会话",
    "chat.roomSyncLocalOnly": "仅保存在本机",
    "chat.roomSyncSessionOnly": "仅本次会话",
    "chat.roomSyncFailed": "会话同步不可用",
    "chat.roomCreated": "会话已创建",
    "chat.roomRename": "重命名会话",
    "chat.roomRenameInput": "会话标题",
    "chat.roomRenameSave": "保存会话标题",
    "chat.roomRenameCancel": "取消重命名",
    "chat.roomRenameEmpty": "会话标题不能为空",
    "chat.roomRenamed": "会话已重命名",
    "chat.roomDelete": "删除会话",
    "chat.roomDeleting": "正在删除会话...",
    "chat.roomDeleted": "会话已删除",
    "chat.roomDeletedLocalOnly": "已从本机移除；账号同步可用后会继续同步",
    "chat.addModel": "添加模型",
    "chat.modelPickerChooserTitle": "选择网关模型",
    "chat.modelPickerSelectedCount": "已选择 {selected}/{max} 个模型",
    "chat.modelPickerOpenCatalog": "打开模型目录",
    "chat.modelPickerSearch": "搜索网关模型",
    "chat.modelPickerSearchPlaceholder": "搜索模型、服务商、能力、参数...",
    "chat.modelPickerContext": "上下文",
    "chat.modelPickerPrice": "价格",
    "chat.modelPickerSelected": "已选择",
    "chat.modelPickerUse": "使用模型",
    "chat.modelPickerNoResults":
      "没有匹配的模型。可以试试服务商、价格、coding、vision 或 stream。",
    "chat.modelPickerModelsCount": "个模型",
    "chat.modelPickerBrowseAll": "浏览全部模型",
    "chat.autoRouterDesc": "自动为每次请求选择最合适的模型",
    "chat.modelPickerInputPrice": "输入价格",
    "chat.modelPickerOutputPrice": "输出价格",
    "chat.toggleSidebar": "切换侧栏",
    "chat.savedKeyReady": "已载入 Playground 保存的 Key",
    "chat.launchEyebrow": "首次请求",
    "chat.launchTitle": "开始一次真实网关 Chat",
    "chat.launchBody":
      "选择模型组，创建或粘贴 WheelRouter 平台 Key，然后通过 /v1/chat/completions 发送第一条问题。",
    "chat.launchAddModel": "添加模型",
    "chat.launchOpenModels": "浏览模型",
    "chat.launchCreateKey": "创建平台 Key",
    "chat.launchCurrentModel": "当前模型",
    "chat.firstRequestStepModel": "选择模型",
    "chat.firstRequestStepKey": "网关 Key",
    "chat.firstRequestStepProvider": "服务商运行时",
    "chat.firstRequestStepPrompt": "发送问题",
    "chat.sessionRoom": "会话",
    "chat.sessionFirstRequest": "首次请求",
    "chat.sessionReadyChecks": "已就绪",
    "chat.composerEndpoint": "/v1/chat/completions",
    "chat.composerKeyReady": "登录会话",
    "chat.composerKeyMissing": "需要登录",
    "chat.composerSendHint": "Command Enter 发送",
    "chat.platformKeyRule":
      "Chat 使用你的服务端登录会话；API Key 仅用于外部客户端和 Playground。",
    "chat.platformKeyRuleReady":
      "浏览器只发送会话 Cookie，内部推理凭据始终保留在服务端。",
    "chat.keyGuideEyebrow": "会话",
    "chat.keyGuideMissingTitle": "登录后使用 Chat",
    "chat.keyGuideMissingBody":
      "Chat 使用账号会话。只有从代码或 Playground 调用网关时才需要创建 API Key。",
    "chat.keyGuideReadyTitle": "会话已就绪",
    "chat.keyGuideReadyBody":
      "选择模型并发送消息，服务端将完成鉴权并记录用量。",
    "chat.keyGuideCreateKey": "打开控制台",
    "chat.dashboardHandoffStatus": "已载入控制台创建的 Key，可做首次 Chat 测试",
    "chat.dashboardHandoffRoomTitle": "控制台 Key 测试",
    "chat.dashboardHandoffEyebrow": "控制台交接",
    "chat.dashboardHandoffTitle": "运行第一次 Chat 请求",
    "chat.dashboardHandoffBody":
      "Chat 将使用你的登录会话并选择 {model}。可以填入或直接发送测试问题，验证完整网关链路。",
    "chat.dashboardHandoffKey": "Key",
    "chat.dashboardHandoffKeyBrowser": "仅保留在服务端",
    "chat.dashboardHandoffEndpoint": "端点",
    "chat.dashboardHandoffKeyType": "Key 类型",
    "chat.dashboardHandoffPlatformKey": "服务端会话凭据",
    "chat.dashboardHandoffUsePrompt": "填入测试问题",
    "chat.dashboardHandoffSend": "发送首次测试",
    "chat.dashboardHandoffDismiss": "关闭提示",
    "chat.dashboardHandoffPromptReady": "首次测试问题已填入。",
    "chat.dashboardHandoffCleared": "控制台交接提示已关闭。",
    "chat.emptyPrompt": "先输入一条消息。",
    "chat.missingKeyStatus": "需要 API Key",
    "chat.missingKeyMessage":
      "请先添加 WheelRouter API Key。你可以在控制台创建，也可以把创建 Key 后的一次性密钥粘贴到这里。",
    "chat.sending": "发送中...",
    "chat.assistantThinking": "正在运行所选模型...",
    "chat.assistantStreaming": "正在生成回复...",
    "chat.sent": "模型回复已返回",
    "chat.requestFailed": "请求失败",
    "chat.failureRecoveryTitle": "恢复检查",
    "chat.failureTitle.api_key_invalid": "请使用 WheelRouter 平台 Key",
    "chat.failureTitle.model_scope": "这个 Key 不能使用当前模型",
    "chat.failureTitle.provider_not_configured": "服务商运行时未配置",
    "chat.failureTitle.rate_limited": "这个 Key 被限流了",
    "chat.failureTitle.upstream_unreachable":
      "平台 Key 已通过，但上游服务商不可达",
    "chat.failureTitle.unknown": "这次请求需要复核",
    "chat.failureBody.api_key_invalid":
      "Chat 只接受 WheelRouter 创建的平台 Key，不是直接粘贴上游服务商 Key。请创建或粘贴 sk-agw Key 后重试。",
    "chat.failureBody.model_scope":
      "当前模型不在这个 Key 允许的模型范围内。请调整 Key 范围，或切换到允许的模型。",
    "chat.failureBody.provider_not_configured":
      "网关服务端缺少该模型所需的服务商凭据或 base URL 配置。",
    "chat.failureBody.rate_limited":
      "这个 Key 的 RPM 或预算保护拦截了请求。请检查 Key 限额后再重试。",
    "chat.failureBody.upstream_unreachable":
      "鉴权和模型选择已经到达网关，但请求上游服务商超时或失败。请检查本机网络、代理、OPENAI_BASE_URL 或服务商状态。",
    "chat.failureBody.unknown":
      "复制恢复包并在 Playground 重试，方便支持人员对比请求、模型、Key 范围和网关响应。",
    "chat.failurePrimaryAction.api_key_invalid": "创建或粘贴平台 Key",
    "chat.failurePrimaryAction.model_scope": "修复这个 Key 的模型范围",
    "chat.failurePrimaryAction.provider_not_configured":
      "请运营配置服务商运行时",
    "chat.failurePrimaryAction.rate_limited": "检查限额或稍后重试",
    "chat.failurePrimaryAction.upstream_unreachable": "刷新服务商状态后重试",
    "chat.failurePrimaryAction.unknown": "复制恢复包交给支持",
    "chat.failureNextFixLabel": "下一步修复",
    "chat.failureNextFix.api_key_invalid":
      "创建或粘贴 WheelRouter 平台 Key，然后重试同一条消息。",
    "chat.failureNextFix.model_scope":
      "修复这个 Key 的模型范围，或切换到允许的 catalog 模型。",
    "chat.failureNextFix.provider_not_configured":
      "打开服务商运行时设置，补齐缺失凭据或 base URL。",
    "chat.failureNextFix.rate_limited":
      "回放请求前，先检查 RPM、预算和 Key 限额。",
    "chat.failureNextFix.upstream_unreachable":
      "刷新服务商预检，待上游路由恢复健康后再重试。",
    "chat.failureNextFix.unknown":
      "复制恢复包，并在 Playground 回放请求以隔离问题。",
    "chat.providerFailureNextFix.payment_required":
      "补充 Billing credits 或提高 Key 的 credits 限额后再重试。",
    "chat.providerFailureNextFix.provider_quota":
      "修复 BYOK 服务商额度，或改用其他健康路由后再重试。",
    "chat.providerFailureNextFix.rate_limit":
      "等待 {retry_after} 秒后，重试同一个请求。",
    "chat.failureStatus": "HTTP",
    "chat.failureNetwork": "网络",
    "chat.streamEvidenceLocal":
      "流式详情保留在此设备上，选择“复制恢复包”时会一并复制。",
    "chat.streamGeneration": "生成记录",
    "chat.streamReceivedBytes": "已接收字节数",
    "chat.streamDataEvents": "数据事件数",
    "chat.streamParsedJson": "已解析 JSON 帧数",
    "chat.streamDoneReceived": "已收到 DONE",
    "chat.streamContentType": "内容类型",
    "chat.streamContentEncoding": "内容编码响应头",
    "chat.streamTransportError": "流读取错误",
    "chat.streamNoReadError": "未观察到",
    "chat.streamNotReported": "未提供",
    "chat.failureCode": "错误码",
    "chat.failureProviderKind": "服务商错误类型",
    "chat.failureProviderRequestId": "服务商请求 ID",
    "chat.failureRetryAfter": "重试等待（秒）",
    "chat.failureRetryable": "是否可重试",
    "chat.failureMessage": "错误信息",
    "chat.failureModel": "模型",
    "chat.failureProvider": "服务商",
    "chat.failureSupport": "支持回执",
    "chat.failureSupportPending": "待生成",
    "chat.failureEndpoint": "端点",
    "chat.providerRuntimeRepairEyebrow": "服务商运行时",
    "chat.providerRuntimeRepairTitle": "运行时修复路径",
    "chat.providerRuntimeRepairProvider": "服务商",
    "chat.providerRuntimeRepairStatus": "状态",
    "chat.providerRuntimeRepairBlocker": "阻塞原因",
    "chat.providerRuntimeRepairConfigured": "是否已配置",
    "chat.providerRuntimeRepairUnknownValue": "未知",
    "chat.providerRuntimeRepairUnknown":
      "服务商预检还没有返回运行时细节。请先刷新服务商状态再重试。",
    "chat.providerRuntimeRepairConfigure": "打开服务商运行时设置",
    "chat.providerRuntimeRepairLimits": "检查 Key 限额",
    "chat.providerRuntimeRepairRefresh": "刷新服务商预检",
    "chat.providerRuntimeRepairYes": "是",
    "chat.providerRuntimeRepairNo": "否",
    "chat.copyFailureRecovery": "复制恢复包",
    "chat.failureRecoveryCopied": "Chat 失败恢复包已复制",
    "chat.failureAction.createKey": "创建平台 Key",
    "chat.failureAction.openPlayground": "打开 Playground",
    "chat.failureAction.repairScope": "修复 Key 范围",
    "chat.failureAction.reviewModel": "查看模型",
    "chat.failureAction.openApiReference": "API 文档",
    "chat.failureAction.openStatus": "服务状态",
    "chat.failureAction.reviewLimits": "检查 Key 限额",
    "chat.failureAction.openBilling": "账单",
    "chat.failureAction.openByok": "BYOK",
    "chat.failureAction.openSupport": "支持",
    "chat.failureAction.refreshProvider": "刷新服务商",
    "chat.failureAction.retryFirstRequest": "重试首次请求",
    "chat.billingRecoveryTitle": "Credits 与请求恢复",
    "chat.billingRecoveryBody":
      "首个请求失败时按这个清单排查：先解决余额和预算，再换模型。",
    "chat.billingRecoveryReady": "正常",
    "chat.billingRecoveryReview": "检查",
    "chat.billingRecoveryNeedsAction": "需处理",
    "chat.billingRecoveryUnknown": "未知",
    "chat.billingRecoveryCreditsTitle": "Credits 余额",
    "chat.billingRecoveryCreditsReady":
      "余额 {balance} 可以覆盖当前估算 {cost}。服务商检查通过后可重试。",
    "chat.billingRecoveryCreditsNeedsAction":
      "余额 {balance} 可能无法覆盖当前估算 {cost}。请先充值再重试。",
    "chat.billingRecoveryAutoTopUpTitle": "自动充值",
    "chat.billingRecoveryAutoTopUpBody":
      "如果余额经常低于阈值，打开自动充值运维面板，确认付款方式和充值金额。",
    "chat.billingRecoveryBudgetTitle": "预算与限额",
    "chat.billingRecoveryBudgetReady":
      "没有检测到限额类失败；如果重试仍失败，再把这里作为次级检查。",
    "chat.billingRecoveryBudgetNeedsAction":
      "这次响应像是 quota、预算或限流阻塞。请检查工作区和 Key 限额。",
    "chat.billingRecoveryByokTitle": "BYOK 服务商额度",
    "chat.billingRecoveryByokReady":
      "没有检测到服务商额度阻塞；共享 credits 失败时可把 BYOK 作为回退路由。",
    "chat.billingRecoveryByokNeedsAction":
      "服务商返回了 quota 类阻塞。重试前请检查 BYOK 凭据或上游服务商额度。",
    "chat.billingRecoveryModelTitle": "模型路由",
    "chat.billingRecoveryModelReady":
      "这次失败不像模型范围问题。除非重试证据变化，否则可保留当前模型。",
    "chat.billingRecoveryModelNeedsAction":
      "当前 Key 可能不能访问所选模型。请换成本地 catalog 中存在的模型后重试。",
    "chat.billingRecoveryUsageTitle": "用量证据",
    "chat.billingRecoveryUsageReady": "服务商执行成功时，用量是次级核对项。",
    "chat.billingRecoveryUsageNeedsAction":
      "打开 Usage，对比这次失败尝试和最近一次成功 generation 证据。",
    "chat.consumerFailureTitle.api_key_invalid": "服务商密钥无效",
    "chat.consumerFailureTitle.provider_not_configured": "该模型尚未接通",
    "chat.consumerFailureTitle.upstream_unreachable": "无法连接到 AI 服务商",
    "chat.consumerFailureTitle.rate_limited": "请求过于频繁",
    "chat.consumerFailureTitle.model_scope": "该模型不可用",
    "chat.consumerFailureTitle.unknown": "出现了一些问题",
    "chat.consumerFailureBody.api_key_invalid":
      "AI 模型无法连接，因为服务商密钥无效或已过期。请在设置中修复密钥后重试。",
    "chat.consumerFailureBody.provider_not_configured":
      "网关尚未配置该模型的服务商。请更换模型，或联系管理员完成接入。",
    "chat.consumerFailureBody.upstream_unreachable":
      "连接 AI 服务商时出现网络问题，这通常是暂时性的，请稍候后重试。",
    "chat.consumerFailureBody.rate_limited":
      "已达到请求速率限制，请稍候后重试。",
    "chat.consumerFailureBody.model_scope":
      "您的密钥无法访问此模型，或该模型暂时不可用。请尝试其他模型或更新密钥。",
    "chat.consumerFailureBody.unknown":
      "请求未能完成，请重试。如果问题持续出现，请联系支持团队。",
    "chat.consumerFailureAction.fixKey": "修复服务商 Key",
    "chat.consumerFailureAction.retry": "重试",
    "chat.consumerFailureAction.addCredits": "充值",
    "chat.consumerFailureAction.changeModel": "更换模型",
    "chat.consumerFailureAction.contactSupport": "联系支持",
    "chat.consumerFailureDetails": "详情",
    "chat.copy": "复制",
    "chat.copied": "已复制",
    "chat.copyCode": "复制代码",
    "chat.copyConversation": "复制对话",
    "chat.conversationCopied": "对话已复制",
    "chat.copyMessage": "复制消息",
    "chat.jumpToEnd": "跳到末尾",
    "chat.jumpToStart": "跳到顶部",
    "chat.editMessage": "编辑消息",
    "chat.deleteMessage": "删除消息",
    "chat.messageMore": "更多选项",
    "chat.messageMetadata": "元数据",
    "chat.reportFeedback": "反馈问题",
    "chat.messageCancel": "取消",
    "chat.messageSave": "保存",
    "chat.messageClose": "关闭",
    "chat.messageCopyFailed": "复制失败，请选中文字手动复制。",
    "chat.messageDeleteConfirm": "从对话中删除这条消息？此操作无法撤销。",
    "chat.messageModel": "模型",
    "chat.messageCreated": "创建时间",
    "chat.messageTokens": "Token 数量",
    "chat.messageUnavailable": "暂无数据",
    "chat.messageViewUsage": "查看用量和费用",
    "chat.regenerate": "重新生成",
    "chat.editSave": "保存并重发",
    "chat.editCancel": "取消",
    "chat.branchFromHere": "从这里分支",
    "chat.branchSuffix": "(分支)",
    "chat.roomBranched": "已分支到新聊天",
    "chat.retryFirstRequest": "重试",
    "chat.retryingFirstRequest": "正在重试首次请求...",
    "chat.retryNoPrompt": "找不到可重试的上一条用户消息。",
    "chat.requestCancelling": "正在停止请求...",
    "chat.requestCancelled": "请求已停止",
    "chat.requestLifecycleTitle": "请求进度",
    "chat.requestLifecycleStatus.running": "运行中",
    "chat.requestLifecycleStatus.completed": "已完成",
    "chat.requestLifecycleStatus.blocked": "已阻塞",
    "chat.requestLifecycleStatus.cancelled": "已停止",
    "chat.requestLifecyclePhase": "阶段",
    "chat.requestLifecyclePhase.preparing": "准备请求",
    "chat.requestLifecyclePhase.calling_gateway": "调用网关",
    "chat.requestLifecyclePhase.waiting_provider": "等待服务商",
    "chat.requestLifecyclePhase.streaming": "正在生成回复",
    "chat.requestLifecyclePhase.finalizing": "整理回复",
    "chat.requestLifecyclePhase.completed": "已完成",
    "chat.requestLifecyclePhase.blocked": "已阻塞",
    "chat.requestLifecyclePhase.cancelled": "用户已停止",
    "chat.requestLifecycleElapsed": "耗时",
    "chat.requestLifecycleModel": "模型",
    "chat.requestLifecycleEndpoint": "端点",
    "chat.requestStop": "停止",
    "chat.providerPreflightTitle": "服务商运行时",
    "chat.providerPreflightFixture": "测试上游 · 模拟回复",
    "chat.providerPreflightFixtureBody":
      "当前实例连接的是受控测试上游，回复是固定测试数据，不是所选模型生成的。请使用配置了真实上游的实例。",
    "chat.providerPreflightModelNotListed": "所选模型不在上游列表",
    "chat.providerPreflightModelNotListedBody":
      "当前上游账户的模型列表没有此模型；请先选择已列出的模型或确认模型权限。",
    "chat.providerPreflightChecking": "正在检查服务商...",
    "chat.providerPreflightCheckingBody":
      "Chat 正在检查所选服务商是否能回答真实模型请求。",
    "chat.providerPreflightReady": "可发送真实请求",
    "chat.providerPreflightReadyBody":
      "服务商模型列表已响应；若返回精确模型 ID，所选模型也在列表中。这还不是一次真实聊天成功的证明。",
    "chat.providerPreflightNotConfigured": "服务商未配置",
    "chat.providerPreflightNotConfiguredBody":
      "当前模型需要服务端服务商 Key 或 base URL，配置完成后才能回答。",
    "chat.providerPreflightAuthFailed": "服务商 Key 被拒绝",
    "chat.providerPreflightAuthFailedBody":
      "服务端已有服务商 Key，但上游服务商拒绝了它。请检查服务端环境变量。",
    "chat.providerPreflightRateLimited": "服务商限流中",
    "chat.providerPreflightRateLimitedBody":
      "上游服务商可达，但当前凭据正在被限流。",
    "chat.providerPreflightUnreachable": "服务商不可达",
    "chat.providerPreflightUnreachableBody":
      "平台 API Key 流程可以工作，但当前机器暂时无法连到上游服务商。",
    "chat.providerPreflightUnhealthy": "服务商状态异常",
    "chat.providerPreflightUnhealthyBody":
      "上游服务商在预检时返回了异常 HTTP 状态。",
    "chat.providerPreflightRetry": "重新检查",
    "chat.providerPreflightFailed": "服务商预检失败",
    "chat.providerPreflightOpenStatus": "打开状态页",
    "chat.emptyResponse": "模型返回了空回复。",
    "chat.you": "你",
    "chat.apiKey": "API Key",
    "chat.apiKeyPlaceholder": "粘贴 API Key，或使用 Playground 保存的 Key",
    "chat.messagePlaceholder": "输入你的问题...",
    "chat.composerPlaceholder": "开始新消息...",
    "chat.createArtifact": "创建 Artifact...",
    "chat.params": "参数与工具",
    "chat.roomSettings": "房间设置",
    "chat.roomSettingsParameters": "推理参数",
    "chat.displayPreferences": "显示偏好",
    "chat.displayPreferencesDescription": "调整此设备上的会话密度和阅读宽度。",
    "chat.displayDensity": "会话密度",
    "chat.displayDensityComfortable": "舒适",
    "chat.displayDensityCompact": "紧凑",
    "chat.displayLineWidth": "阅读宽度",
    "chat.displayLineWidthStandard": "标准",
    "chat.displayLineWidthWide": "宽屏",
    "chat.displayPreferencesClose": "关闭",
    "chat.sessionZdrTitle": "零数据保留",
    "chat.sessionZdrDescription":
      "本次会话的新请求仅使用支持 ZDR 的线路，并禁止服务商收集数据。",
    "chat.sessionZdrEnabled": "已要求",
    "chat.sessionZdrDisabled": "标准路由",
    "chat.sessionHistoryTitle": "保存聊天记录",
    "chat.sessionHistoryDescription":
      "将房间变更保存到此浏览器；登录后也同步到账号。",
    "chat.sessionHistoryEnabled": "已保存",
    "chat.sessionHistoryDisabled": "仅本次会话",
    "chat.sessionHistoryExistingUnchanged":
      "关闭后不会删除已有历史，也不会改变服务商保留、用量、账务或审计记录。",
    "chat.sessionHistoryDelete": "删除已保存历史",
    "chat.sessionHistoryConfirmDelete":
      "删除当前账号或工作区中全部已保存的聊天房间？聊天内容将被移除，但不会影响用量、账务、审计记录或服务商副本。",
    "chat.sessionHistoryDeleteConfirm": "删除历史",
    "chat.savedHistoryDeleted": "已删除保存的聊天历史",
    "chat.savedHistoryDeleteFailed": "无法删除保存的聊天历史",
    "chat.sessionHistoryExport": "导出账号聊天历史",
    "chat.sessionHistoryExportSignInRequired": "登录后可导出账号聊天历史。",
    "chat.sessionHistoryExporting": "正在导出账号聊天历史…",
    "chat.sessionHistoryExported": "账号聊天历史已导出",
    "chat.sessionHistoryExportFailed": "无法导出账号聊天历史",
    "chat.roomSettingsDuplicate": "复制房间",
    "chat.roomSettingsExport": "导出会话",
    "chat.roomSettingsGetMarkdown": "下载 Markdown",
    "chat.roomSettingsImport": "导入会话",
    "chat.roomSettingsClearModels": "清空模型",
    "chat.roomSettingsClearChat": "清空聊天",
    "chat.roomSettingsConfirmClearModels": "移除当前房间选择的全部模型？",
    "chat.roomSettingsConfirmClearChat":
      "删除当前房间的全部消息？此操作无法撤销。",
    "chat.roomSettingsCancel": "取消",
    "chat.roomSettingsConfirm": "确认",
    "chat.roomDuplicated": "已复制房间",
    "chat.roomModelsCleared": "已清空模型",
    "chat.roomMessagesCleared": "已清空聊天记录",
    "chat.roomExported": "会话已导出。",
    "chat.roomMarkdownExported": "Markdown 已下载。",
    "chat.roomExportSensitiveNotice": "文件包含会话内容，分享前请检查。",
    "chat.roomImportReview": "检查导入内容",
    "chat.roomImportMessages": "条消息",
    "chat.roomImportModels": "个模型",
    "chat.roomImportSyncNotice":
      "导入会在当前工作区创建新会话，并在登录状态下同步至账号。",
    "chat.roomImportConfirm": "导入会话",
    "chat.roomImported": "会话已导入",
    "chat.roomImportReadFailed": "无法读取此文件。",
    "chat.roomImportError.invalid_json": "文件不是有效的 JSON。",
    "chat.roomImportError.invalid_size": "导入文件不能超过 1 MB。",
    "chat.roomImportError.invalid_object": "这不是 WheelRouter 会话导出文件。",
    "chat.roomImportError.unsupported_version": "不支持此会话导出版本。",
    "chat.roomImportError.invalid_exported_at": "导出时间无效。",
    "chat.roomImportError.invalid_title": "会话标题无效。",
    "chat.roomImportError.invalid_models": "导出的模型选择无效。",
    "chat.roomImportError.invalid_messages": "导出的消息无效。",
    "chat.advancedParamsTitle": "推理参数",
    "chat.advancedParamsReset": "重置",
    "chat.advancedParamsTemperature": "Temperature",
    "chat.advancedParamsTopP": "Top P",
    "chat.advancedParamsMaxTokens": "最大 token 数",
    "chat.advancedParamsFrequencyPenalty": "频率惩罚",
    "chat.advancedParamsPresencePenalty": "存在惩罚",
    "chat.advancedParamsSeed": "随机种子",
    "chat.advancedParamsSeedPlaceholder": "可选",
    "chat.advancedParamsStop": "停止序列",
    "chat.advancedParamsStopPlaceholder": "用逗号或换行分隔",
    "chat.systemPromptTitle": "系统提示词",
    "chat.systemPromptPlaceholder": "例如：你是一位简洁的资深工程师，优先用代码回答。",
    "chat.systemPromptHint": "本会话每次请求都会作为 system 消息发送。",
    "chat.attach": "添加附件",
    "chat.addContent": "添加内容",
    "chat.attachFiles": "添加文件",
    "chat.attachments": "附件",
    "chat.attachmentReady": "已就绪",
    "chat.attachmentReading": "正在处理附件…",
    "chat.removeAttachment": "移除附件",
    "chat.attachmentLimits": "可选择任意本地文件",
    "chat.attachment_count_exceeded": "最多可以添加 4 个附件。",
    "chat.attachment_file_too_large": "每个附件不能超过 5 MB。",
    "chat.attachment_total_too_large": "所有附件合计不能超过 10 MB。",
    "chat.attachment_type_unsupported":
      "请选择受支持的图片、PDF、文本或代码文件。",
    "chat.attachment_read_failed": "无法读取附件，请重新添加。",
    "chat.attachment_model_unsupported": "所选模型不支持这种附件类型。",
    "chat.generateImage": "生成图片",
    "chat.createArtifactMenu": "创建 Artifact",
    "chat.featureUnavailable": "Chat 暂未开放",
    "chat.serverTools": "服务端工具",
    "chat.memory": "聊天记忆",
    "chat.memoryToggle": "使用会话历史",
    "chat.memoryMessages": "每次携带的历史消息数",
    "chat.memorySummary": "每次请求会携带当前房间最近 {count} 条消息。",
    "chat.memoryDisabled": "仅发送当前消息。",
    "chat.workspaceFiles": "添加已上传的工作区文件",
    "chat.configure": "配置",
    "chat.enableTool": "启用",
    "chat.openTool": "打开",
    "chat.toolWebSearch": "网页搜索",
    "chat.toolWebSearchBody": "搜索网页中的最新信息",
    "chat.toolWebFetch": "网页抓取",
    "chat.toolWebFetchBody": "获取 URL 中的内容",
    "chat.toolImageGeneration": "图片生成",
    "chat.toolImageGenerationBody": "根据文本生成图片",
    "chat.toolDatetime": "日期时间",
    "chat.toolDatetimeBody": "获取当前日期和时间信息",
    "chat.toolFusion": "Fusion",
    "chat.toolFusionBody": "打开多模型共识工作区",
    "chat.toolAdvisor": "顾问",
    "chat.toolAdvisorBody": "向更强模型寻求建议",
    "chat.toolSubagent": "子智能体",
    "chat.toolSubagentBody": "将任务委派给更小、更快的模型",
    "chat.toolShell": "Shell",
    "chat.toolShellBody": "在隔离沙箱中运行命令",
    "chat.reasoningTools": "已选模型和工具",
    "chat.voice": "语音输入",
    "chat.flagshipModels": "旗舰模型",
    "chat.flagshipSubtitle": "最佳综合质量与指令遵从能力。",
    "chat.roleplayModels": "角色扮演模型",
    "chat.roleplaySubtitle": "强大的人设一致性与叙事连贯性。",
    "chat.codingModels": "代码模型",
    "chat.codingSubtitle": "针对代码生成与审查优化。",
    "chat.reasoningModels": "推理模型",
    "chat.reasoningSubtitle": "逐步逻辑推演、数学与深度分析。",
    "chat.fastModels": "快速模型",
    "chat.fastSubtitle": "适合低延迟、快速回复。",
    "chat.categoryFlagship": "旗舰",
    "chat.categoryRoleplay": "角色扮演",
    "chat.categoryCoding": "代码",
    "chat.categoryReasoning": "推理",
    "chat.promptCompareTitle": "比较模型",
    "chat.promptCompareSubtitle": "为你的任务选最合适的模型",
    "chat.promptCompareText": "短代码任务应该用哪个模型？请说明原因。",
    "chat.promptCodingTitle": "修复代码",
    "chat.promptCodingSubtitle": "审查并改进一个函数",
    "chat.promptCodingText": "帮我审查这个函数，并给出更安全的实现。",
    "chat.promptReasoningTitle": "推理测试",
    "chat.promptReasoningSubtitle": "逐步比较小数大小",
    "chat.promptReasoningText": "逐步解释 9.9 和 9.11 哪个更大。",
    "chat.promptCreativeTitle": "创意文案",
    "chat.promptCreativeSubtitle": "写一段简短的产品介绍",
    "chat.promptCreativeText": "为 WheelRouter 写一段简洁的产品发布文案。",
    "chat.suggestionCarWash": "洗车测试",
    "chat.suggestionCarWashPrompt": "应该走路还是开车？",
    "chat.suggestionDecimal": "9.9 vs 9.11",
    "chat.suggestionDecimalPrompt": "哪个数字更大？",
    "chat.suggestionStrawberry": "草莓测试",
    "chat.suggestionStrawberryPrompt": "strawberry 里有几个 r？",
    "chat.suggestionPoem": "诗歌谜题",
    "chat.suggestionPoemPrompt": "写一首 12 行短诗",
    "chat.suggestionCompare": "比较模型",
    "chat.suggestionComparePrompt": "短代码任务应该用哪个模型？请说明原因。",
    "chat.suggestionCoding": "修复代码",
    "chat.suggestionCodingPrompt": "帮我审查这个函数，并给出更安全的实现。",
    "chat.suggestionReasoning": "推理测试",
    "chat.suggestionReasoningPrompt": "逐步解释 9.9 和 9.11 哪个更大。",
    "chat.suggestionCreative": "创意文案",
    "chat.suggestionCreativePrompt":
      "为 WheelRouter 写一段简洁的产品发布文案。",
    "chat.firstSuccessEvidence": "首次成功证据",
    "chat.firstSuccessPending": "首次模型成功回复后显示",
    "chat.copyEvidence": "复制证据",
    "chat.firstSuccessCopied": "Chat 首次成功证据已复制",
    "chat.openActivity": "用量",
    "chat.openBilling": "账单",
    "chat.openApiKeys": "API Keys",
    "chat.usageLedgerEyebrow": "用量记账",
    "chat.usageLedgerTitle": "本次回复已可进入账单核对",
    "chat.usageLedgerCopy": "复制记账结果",
    "chat.usageLedgerCopied": "Chat 用量记账结果已复制",
    "chat.usageLedgerGeneration": "生成记录",
    "chat.usageLedgerUsage": "用量",
    "chat.usageLedgerBillingStatus": "账单状态",
    "chat.usageLedgerSupportReceipt": "支持回执",
    "chat.usageLedgerLinked": "已关联到用量账本",
    "chat.usageLedgerPending": "等待服务商返回用量",
    "chat.usageLedgerSupportPending": "保存成功或失败证据后显示",
    "chat.usageLedgerOpenActivity": "查看用量",
    "chat.usageLedgerOpenBilling": "查看账单",
    "chat.usageLedgerOpenReceipt": "查看回执",
    "chat.usageLedgerOpenSupportExport": "支持导出",
    "chat.usageLedgerTotalTokens": "{total} tokens",
    "chat.usageLedgerPromptCompletionTokens":
      "输入 {prompt} / 输出 {completion}",
    "chat.usageLedgerUsagePending": "服务商未返回用量",
    "chat.firstResponseProofTitle": "首次回复证明",
    "chat.firstResponseProofSuccess": "首次模型回复已跑通",
    "chat.firstResponseProofBlocked": "首次模型回复被阻塞",
    "chat.firstResponseProofPending": "发送一条消息后验证链路",
    "chat.firstResponseCopyProof": "复制证明",
    "chat.firstResponseStatus": "状态",
    "chat.firstResponseModel": "模型",
    "chat.firstResponseProviderStatus": "服务商运行时",
    "chat.firstResponseProviderBlocker": "阻塞原因",
    "chat.firstResponseNoBlocker": "无",
    "chat.firstResponseReceipt": "支持回执",
    "chat.firstResponseNextStep": "下一步",
    "chat.firstResponseNextUse":
      "可继续在 Chat、Playground 或 API 使用这个 Key",
    "chat.firstResponseNextSend": "粘贴 WheelRouter 平台 Key 并发送问题",
    "chat.supportEvidenceTitle": "支持证据",
    "chat.supportEvidenceSaving": "正在保存支持证据...",
    "chat.supportEvidenceSaved": "支持证据已保存",
    "chat.supportEvidenceFailed": "支持证据保存失败",
    "chat.supportEvidenceOpenReceipt": "回执",
    "chat.supportEvidenceOpenExport": "支持导出",
    "chat.balanceLabel": "余额：{balance}",
    "chat.costLabel": "预估平台费用：{cost}",
    "chat.insufficientBalance": "余额不足 —",
    "chat.rechargeLink": "充值",
    "models.eyebrow": "模型目录",
    "models.title": "在路由请求前比较模型。",
    "models.subtitle":
      "公开展示网关支持的模型、价格、上下文窗口和 fallback 策略。",
    "models.referenceCatalog": "OpenRouter 参考目录",
    "models.referenceEyebrow": "发现参考",
    "models.referenceTitle": "浏览当前 OpenRouter 模型目录。",
    "models.referenceSubtitle":
      "这里只展示发现元数据；除非明确标记为“本站可用”，否则不能通过本站网关路由。",
    "models.referenceSource": "OpenRouter 数据源",
    "models.referenceSyncedAt": "快照同步于 {date}",
    "models.referenceDiscoveryOnly": "仅供发现",
    "models.referenceNotRoutable": "本站不可路由",
    "models.referenceAvailableHere": "本站可用",
    "models.referenceShowing": "显示 {visible} / {total} 个参考模型",
    "models.referenceSearchPlaceholder": "搜索参考模型...",
    "models.referenceAllOutputs": "全部输出",
    "models.referenceContext": "上下文",
    "models.referenceInputPrice": "输入 / 百万",
    "models.referenceOutputPrice": "输出 / 百万",
    "models.referenceOfficialDetails": "官方详情",
    "models.referenceApi": "发现 API",
    "models.referenceBack": "可路由目录",
    "authEmail.expired": "邮件链接已过期，请在登录或找回密码页面申请新链接。",
    "authEmail.restartLogin":
      "这次登录请求已失效，或是在另一个浏览器中打开的。请在当前浏览器点击下方登录按钮，重新开始。",
    "authEmail.oauthDenied": "已取消登录授权，可以点击下方登录按钮重新尝试。",
    "authEmail.oauthFailed": "暂时无法完成登录，请点击下方登录按钮重新尝试。",
    "authEmail.invalid": "邮件链接无效或已使用，请申请新链接。",
    "authEmail.verified": "邮箱验证已完成，请登录后继续。",
    "modelSelection.loading": "正在加载当前账户的模型…",
    "modelSelection.signed_out":
      "可以先预览和选择模型；登录后即可发送消息并加载当前账户可用模型。",
    "modelSelection.error": "暂时无法确认模型权限，请刷新重试。",
    "modelSelection.empty": "当前账户没有可调用的文本模型。",
    "modelSelection.eligible":
      "当前账户可调用；此目录不代表已通过真实请求验证。",
    "modelSelection.unavailable": "当前不可调用，请选择可用模型或更新权限",
    "modelSelection.refresh": "刷新模型权限",
    "models.catalogView": "模型目录视图",
    "models.filters": "模型筛选",
    "models.catalogViewAll": "OpenRouter 公开目录",
    "models.catalogViewCallable": "本项目可调用（{count}）",
    "models.catalogUnifiedBody":
      "共 {total} 个去重模型：其中 {available} 个在当前网关目录中符合调用条件，其余仅为公开发现元数据。符合条件不代表已经通过真实请求验证。",
    "models.catalogEvidenceScope":
      "数量口径：公开快照与当前网关 eligible 目录的精确 ID 并集",
    "models.catalogEvidenceObserved": "公开目录观测时间：{time}",
    "models.catalogEvidenceEligible": "符合调用条件",
    "models.catalogEvidenceDiscovered": "仅供发现",
    "models.catalogEvidenceLiveUnknown": "真实调用验证未知",
    "models.catalogEligibilityLoading": "正在检查 Workspace 模型调用资格...",
    "models.catalogEligibilityUnavailable":
      "Workspace 调用资格未知。请登录或重试可调用目录；公开目录条目仍仅供发现。",
    "models.catalogLoading": "正在加载统一模型目录...",
    "models.catalogLoadFailed": "发现目录加载失败。",
    "models.catalogAvailabilityAll": "全部可用状态",
    "models.catalogAvailabilityAvailable": "当前可用",
    "models.catalogAvailabilityDiscovery": "仅供发现",
    "models.availability": "可用状态",
    "models.directoryDiscover": "发现模型",
    "models.directorySearch": "搜索模型…",
    "models.directoryVariants": "模型版本",
    "models.directoryPinned": "已收藏",
    "models.directoryList": "列表",
    "models.directoryTable": "表格",
    "models.directoryInputs": "输入类型",
    "models.directoryContext": "上下文长度",
    "models.directoryPrompt": "输入价格",
    "models.directoryOutput": "输出价格",
    "models.directoryDiscounted": "折扣模型",
    "models.directorySeries": "系列",
    "models.directoryCategories": "类别",
    "models.directoryDistillable": "可蒸馏",
    "models.directoryZdr": "零数据保留",
    "models.directoryRegion": "区域内路由",
    "models.directoryAge": "模型发布时间",
    "models.directoryDays": "最近 {days} 天",
    "models.directoryReset": "重置筛选",
    "models.directoryUnpublished": "当前目录尚未提供此筛选所需的服务商元数据。",
    "models.directoryEmpty": "没有符合筛选条件的模型。",
    "models.directoryCopy": "复制 {model} ID",
    "models.directoryCopied": "已复制",
    "models.directoryCopySuccess": "已复制 {model} ID",
    "models.directoryCopyFailed":
      "无法复制 {model} ID，请从模型详情中手动复制。",
    "models.directoryPin": "收藏 {model}",
    "models.directoryAvailability": "模型可用状态",
    "models.variant.all": "全部版本",
    "models.variant.standard": "标准版",
    "models.variant.free": "免费版",
    "models.variant.extended": "扩展版",
    "models.variant.thinking": "思考版",
    "models.variant.batch": "批量版",
    "models.catalogAuthor": "模型作者",
    "models.catalogAuthorAll": "全部作者",
    "models.catalogSortNewest": "最新发布",
    "models.catalogSortPrice": "输入价格：从低到高",
    "models.catalogSortContext": "上下文：从高到低",
    "models.search": "搜索",
    "models.searchPlaceholder": "搜索模型、服务商、模型家族...",
    "models.searchExamples": "模型搜索示例",
    "models.provider": "服务商",
    "models.allProviders": "全部服务商",
    "models.sort": "排序",
    "models.capability": "能力",
    "models.outputModality": "输出模态",
    "models.inputModality": "输入模态",
    "models.modalityAll": "全部",
    "models.modality.text": "文本",
    "models.modality.image": "图像",
    "models.modality.file": "文件",
    "models.modality.embeddings": "向量",
    "models.modality.audio": "音频",
    "models.modality.rerank": "重排序",
    "models.modality.speech": "语音",
    "models.modality.transcription": "语音转写",
    "models.modality.video": "视频",
    "models.byAuthor": "作者 {author}",
    "models.categories": "分类",
    "models.category.reasoning": "推理",
    "models.category.coding": "代码",
    "models.category.multimodal": "多模态",
    "models.category.fast": "快速",
    "models.category.text": "文本",
    "models.supportedParams": "支持的参数",
    "models.param.tools": "工具调用",
    "models.param.structured_outputs": "结构化输出",
    "models.param.response_format": "响应格式",
    "models.param.reasoning": "推理",
    "models.capability.all": "全部能力",
    "models.capability.vision": "图像输入",
    "models.capability.streaming": "流式输出",
    "models.capability.structured": "结构化输出",
    "models.capability.byok": "BYOK",
    "models.capability.zdr": "零数据保留",
    "models.summaryModels": "模型",
    "models.summaryProviders": "服务商",
    "models.summaryLowestInput": "最低输入价",
    "models.summaryLargestContext": "最大上下文",
    "models.filterSummary": "显示 {visible} / {total} 个模型。",
    "models.activeFilters": "当前筛选",
    "models.activeSearch": "搜索：{value}",
    "models.activeProvider": "服务商：{value}",
    "models.activeCapability": "能力：{value}",
    "models.activeSort": "排序：{value}",
    "models.activeMaxInput": "输入 <= ${value}/M",
    "models.activeMaxOutput": "输出 <= ${value}/M",
    "models.activeMinContext": "上下文 >= {value}",
    "models.removeFilter": "移除 {filter}",
    "models.comparisonEyebrow": "快速对比",
    "models.comparisonTitle": "模型对比表",
    "models.comparisonBody":
      "先扫一遍价格、上下文、能力和服务商健康状态，再打开模型详情。",
    "models.compareSelectionSummary": "已选择 {selected}/{max} 个模型",
    "models.compareSelected": "对比已选",
    "models.tableSelect": "选择",
    "models.tableModel": "模型",
    "models.tableStatus": "状态",
    "models.tableAction": "操作",
    "models.quickFilters": "快速筛选",
    "models.quickBudget": "低成本",
    "models.quickLongContext": "长上下文",
    "models.quickVision": "视觉",
    "models.clearFilters": "清空筛选",
    "models.noActiveFilters": "暂无筛选",
    "models.providerLatency": "延迟",
    "models.providerErrors": "错误",
    "models.primaryRoute": "主路由",
    "models.fallbackRoute": "Fallback",
    "models.lowestInput": "输入价格最低",
    "models.lowestOutput": "输出价格最低",
    "models.largestContext": "上下文最大",
    "models.lowestLatency": "延迟最低",
    "models.lowestErrors": "错误率最低",
    "models.maxInputPrice": "最高输入价 $/M",
    "models.maxOutputPrice": "最高输出价 $/M",
    "models.minContext": "最低上下文",
    "models.input": "输入",
    "models.output": "输出",
    "models.context": "上下文",
    "models.contextNotPublished": "上下文未发布",
    "models.modalities": "模态",
    "models.viewDetails": "查看详情",
    "models.endpointJson": "端点 JSON",
    "models.empty": "没有匹配当前筛选条件的模型。",
    "models.emptyEyebrow": "没有精确匹配",
    "models.emptyTitle": "试试更宽泛的模型搜索。",
    "models.emptyBody":
      "没有模型匹配当前筛选条件。可以清空筛选，或浏览服务商寻找可用路由。",
    "models.emptyWithQuery":
      "没有模型匹配“{query}”。可以尝试服务商名称、模型家族或能力关键词。",
    "modelDetail.notFoundEyebrow": "模型未找到",
    "modelDetail.notFoundTitle": "该模型不在当前网关目录中。",
    "modelDetail.backToModels": "返回模型目录",
    "modelDetail.subtitle":
      "{modelId} 会通过 {provider} 适配器路由到 {upstreamModel}。",
    "modelDetail.useInDashboard": "在控制台使用",
    "modelDetail.allModels": "全部模型",
    "modelDetail.inputPriceBody": "网关路由前的每百万输入 token 价格。",
    "modelDetail.outputPriceBody": "网关路由前的每百万输出 token 价格。",
    "modelDetail.contextBody": "当前模型目录中的最大上下文窗口。",
    "modelDetail.providerPolicy": "数据策略",
    "modelDetail.providerPolicyBody": "服务商级别的数据保留和隐私策略分类。",
    "modelDetail.pricing": "价格",
    "modelDetail.capabilities": "能力",
    "modelDetail.contextWindow": "上下文窗口",
    "modelDetail.quantization": "量化",
    "modelDetail.supportedParameters": "支持的参数",
    "modelDetail.supportedParametersBody":
      "该模型在聊天与补全请求中可接受的采样与功能参数。",
    "modelDetail.supportedParametersEmpty": "该模型未声明支持的参数。",
    "modelDetail.supportedParametersCount": "{count} 个参数",
    "modelDetail.routing": "路由",
    "modelDetail.endpoints": "端点",
    "modelDetail.availableEndpoints": "已配置路由",
    "modelDetail.lowestInput": "最低输入价",
    "modelDetail.lowestOutput": "最低输出价",
    "modelDetail.bestLatency": "最佳延迟",
    "modelDetail.provider": "服务商",
    "modelDetail.route": "路由",
    "modelDetail.price": "价格",
    "modelDetail.latency": "延迟",
    "modelDetail.privacy": "隐私",
    "modelDetail.billing": "计费",
    "modelDetail.api": "API",
    "modelDetail.endpointJson": "端点 JSON",
    "modelDetail.preflightShortcuts": "API 预检",
    "modelDetail.preflightAvailable": "仅可用端点",
    "modelDetail.preflightSharedCredits": "共享额度",
    "modelDetail.preflightZdr": "零数据保留",
    "modelDetail.preflightDataPolicy": "可配置策略",
    "modelDetail.primaryUpstream": "主上游模型",
    "modelDetail.fallback": "Fallback",
    "modelDetail.noneConfigured": "未配置",
    "modelDetail.aliases": "别名",
    "modelDetail.providerReadiness": "服务商就绪度",
    "modelDetail.requestShape": "请求形态",
    "modelDetail.modelId": "模型 id",
    "modelDetail.attribution": "归因",
    "modelDetail.credits": "余额",
    "modelDetail.creditsBody": "成功调用会在记录用量后从钱包扣费。",
    "modelDetail.compatibleCall": "OpenAI 兼容调用",
    "modelDetail.sdkTitle": "在你的应用中使用该模型。",
    "modelDetail.sdkCurl": "curl",
    "modelDetail.sdkPython": "Python",
    "modelDetail.sdkJavaScript": "JavaScript",
    "modelDetail.relatedModels": "相关模型",
    "modelDetail.ready": "已就绪",
    "modelDetail.planned": "规划中",
    "modelDetail.configuredSampleInsufficient": "已配置 · 遥测样本不足",
    "modelDetail.unavailable": "不可用",
    "modelDetail.inputShort": "输入",
    "modelDetail.outputShort": "输出",
    "modelDetail.contextShort": "上下文",
    "modelDetail.uptimeShort": "可用率",
    "modelDetail.globalRegion": "全球",
    "modelDetail.byokReady": "BYOK",
    "modelDetail.sharedCredentials": "共享凭证",
    "modelDetail.sharedCredits": "共享额度",
    "modelDetail.directBilling": "直接计费",
    "modelDetail.zdrReady": "零数据保留",
    "modelDetail.standardRetention": "标准保留",
    "modelDetail.tryProvider": "试用该服务商",
    "modelDetail.featureStreaming": "流式输出",
    "modelDetail.featureStreamingReady": "该服务商支持流式路由。",
    "modelDetail.featureStreamingPlanned": "该服务商尚未启用流式认证。",
    "modelDetail.featureVision": "图像输入",
    "modelDetail.featureVisionReady": "该模型可通过兼容适配器接收图像输入。",
    "modelDetail.featureVisionPlanned": "当前目录中该模型仅支持文本。",
    "modelDetail.featureStructured": "结构化输出",
    "modelDetail.featureStructuredReady": "服务商资料已支持结构化输出路由。",
    "modelDetail.featureStructuredPlanned": "结构化输出兼容性测试仍在规划中。",
    "modelDetail.featureByok": "BYOK",
    "modelDetail.featureByokReady": "该服务商可启用自带密钥路由。",
    "modelDetail.featureByokPlanned": "该服务商当前通过共享网关凭证运行。",
    "playground.eyebrow": "Chat 调试台",
    "playground.title": "写代码前先测试网关。",
    "playground.subtitle":
      "粘贴 WheelRouter API Key，选择模型，然后直接通过 `/v1` 发起一次真实的 OpenAI 兼容请求。",
    "playground.apiKey": "API Key",
    "playground.keyLoadedFromDashboard":
      "已从控制台带入一次性 Key。它只保存在当前浏览器里，可直接运行第一条请求。",
    "playground.clearSavedKey": "清除已保存 Key",
    "playground.savedKeyCleared": "已清除 Playground 保存的 Key。",
    "playground.activityRecoveryEyebrow": "Activity 恢复",
    "playground.activityRecoveryTitle": "继续使用已记录的模型",
    "playground.activityRecoveryBody":
      "模型和 generation ID 来自当前账号的服务端 Activity 明细。为保护隐私，原 prompt 和 API Key 不会写入 URL；运行前请填写新的 prompt。",
    "playground.activityRecoveryGeneration": "来源 generation",
    "playground.activityRecoveryModel": "已记录模型",
    "playground.activityRecoveryBack": "返回 generation 明细",
    "playground.dashboardFirstRunEyebrow": "控制台交接",
    "playground.dashboardFirstRunTitle": "使用此 Key 运行第一条请求",
    "playground.dashboardFirstRunBody":
      "控制台创建的 Key 已带入。现在可以发送同一条 OpenAI 兼容对话请求，或复制请求体作为客服验收证据。",
    "playground.dashboardFirstRunModel": "模型",
    "playground.dashboardFirstRunEndpoint": "接口",
    "playground.dashboardFirstRunRun": "运行第一条请求",
    "playground.dashboardFirstRunCopyRequest": "复制请求体",
    "playground.dashboardSecondModelEyebrow": "第二模型交接",
    "playground.dashboardSecondModelTitle": "用这个 Key 运行下一个模型",
    "playground.dashboardSecondModelBody":
      "控制台已为该推荐模型创建 scoped key。现在可以运行准备好的请求，或复制它作为上线验收证据。",
    "playground.dashboardSecondModelModel": "下一个模型",
    "playground.dashboardSecondModelEndpoint": "接口",
    "playground.dashboardSecondModelRun": "运行下一个模型",
    "playground.dashboardSecondModelCopyRequest": "复制下一模型请求体",
    "playground.scopeRepairReturnEyebrow": "Key 范围已修复",
    "playground.scopeRepairReturnTitle": "重试当前模型",
    "playground.scopeRepairReturnBody":
      "控制台已经保存 Key 范围更新。再次运行同一条对话请求，确认此 Key 可以使用该模型。",
    "playground.scopeRepairReturnModel": "模型",
    "playground.scopeRepairReturnEndpoint": "接口",
    "playground.scopeRepairReturnRun": "重试模型请求",
    "playground.scopeRepairReturnCopyRequest": "复制重试请求体",
    "playground.fusionRecoveryEyebrow": "Fusion 恢复",
    "playground.fusionRecoveryTitle": "隔离这条失败的 Fusion 路由",
    "playground.fusionRecoveryBody":
      "Fusion 已把失败模型和 Provider 带到 Playground。先运行单模型请求，确认这条路由脱离多模型 fan-out 后是否能恢复。",
    "playground.fusionRecoveryModel": "Fusion 模型",
    "playground.fusionRecoveryProvider": "Provider",
    "playground.fusionRecoveryRun": "运行隔离请求",
    "playground.fusionRecoveryCopyDebug": "复制调试报告",
    "playground.model": "模型",
    "playground.maxTokens": "最大 tokens",
    "playground.reset": "重置对话",
    "playground.resetSettings": "重置参数",
    "playground.streaming": "流式输出",
    "playground.temperature": "温度",
    "playground.emptyTitle": "可以开始测试模型",
    "playground.emptyBody":
      "先在控制台创建 Key，粘贴到这里，就能不离开浏览器完成第一条请求。",
    "playground.promptPlaceholder": "输入一个简短问题...",
    "playground.copyCurl": "复制 curl",
    "playground.copyPython": "复制 Python",
    "playground.copyJavaScript": "复制 JS",
    "playground.copyFetch": "复制 fetch",
    "playground.copyShareLink": "复制分享链接",
    "playground.copyJson": "复制 JSON",
    "playground.copyProviderJson": "复制 provider JSON",
    "playground.copyHeaders": "复制请求头",
    "playground.copyEnv": "复制 .env",
    "playground.copySdkConfig": "复制 SDK 配置",
    "playground.copyUsage": "复制用量",
    "playground.copyDebugReport": "复制调试报告",
    "playground.copyFirstSuccessEvidence": "复制首跑证据",
    "playground.copyFirstSuccessSupportHandoff": "复制支持交接包",
    "playground.copied": "已复制。",
    "playground.copyFailed": "复制失败。",
    "playground.run": "运行",
    "playground.running": "运行中...",
    "playground.stop": "停止",
    "playground.stopped": "已停止。",
    "playground.completed": "已完成。",
    "playground.usage": "用量",
    "playground.promptTokens": "输入",
    "playground.completionTokens": "输出",
    "playground.totalTokens": "总计",
    "playground.estimatedRunCost": "预估成本",
    "playground.firstSuccessEvidenceEyebrow": "首跑证据",
    "playground.firstSuccessEvidenceTitle": "这次模型请求可追踪",
    "playground.firstSuccessEvidenceBody":
      "可用这份脱敏回执证明第一条 Playground 请求已到达网关、选中服务商，并产生用量证据。",
    "playground.firstSuccessGeneration": "生成记录",
    "playground.firstSuccessProvider": "服务商",
    "playground.firstSuccessRoute": "路由",
    "playground.firstSuccessCost": "预估成本",
    "playground.firstSuccessSource": "来源",
    "playground.firstSuccessSourceFirstRun": "首次运行",
    "playground.firstSuccessSourceScopeRepair": "Key 范围修复后重试",
    "playground.firstSuccessSupportEyebrow": "支持交接",
    "playground.firstSuccessSupportTitle": "可进入用量和账单复核",
    "playground.firstSuccessSupportBody":
      "复制一份已脱敏的运营包，包含请求体、路由回执和 Dashboard receipt 入口，可交给客服或放入上线检查清单。",
    "playground.firstSuccessSupportActivity": "打开用量活动",
    "playground.firstSuccessSupportCredits": "打开 credits 流水",
    "playground.firstSuccessSupportKeys": "打开 API Keys",
    "playground.failureRecoveryEyebrow": "请求恢复",
    "playground.failureRecoveryTitle": "修复这次 Playground 请求",
    "playground.failureRecoveryBody":
      "网关返回了错误。改请求体之前，先检查 credits、自动充值、预算限额和模型路由。",
    "playground.failureRecoveryCode": "错误码",
    "playground.failureRecoveryProviderRequestId": "服务商请求 ID",
    "playground.failureRecoveryGenerationId": "生成记录 ID",
    "playground.failureRecoveryRouteAttempts": "路由尝试次数",
    "playground.failureRecoveryUsageEvidence": "查看用量证据",
    "playground.failureRecoveryRetryAfter": "重试等待（秒）",
    "playground.failureRecoveryRetryable": "是否可重试",
    "playground.failureNextFixLabel": "下一步修复",
    "playground.failureNextFix.auth":
      "先创建或轮换 Dashboard API Key，再回放这次请求。",
    "playground.failureNextFix.credits":
      "先补充 Billing credits 或启用自动充值，再重试。",
    "playground.failureNextFix.quota":
      "改提示词前，先检查 Workspace 预算和 Key 限额。",
    "playground.failureNextFix.model_scope":
      "选择允许的 catalog 模型，或修复此 Key 的模型范围。",
    "playground.failureNextFix.unknown":
      "先保持请求体不变，查看 support message 再排查。",
    "playground.providerFailureNextFix.payment_required":
      "补充 Billing credits 或提高 Key 的 credits 限额后再重试。",
    "playground.providerFailureNextFix.provider_quota":
      "修复 BYOK 服务商额度，或改用其他健康路由后再重试。",
    "playground.providerFailureNextFix.rate_limit":
      "等待 {retry_after} 秒后，保持请求不变并重试。",
    "playground.billingRecoveryTitle": "Credits 与账单检查",
    "playground.billingRecoveryBody":
      "这些入口与 Chat、Workspaces 使用同一套首调恢复路径。",
    "playground.billingRecoveryReady": "正常",
    "playground.billingRecoveryReview": "检查",
    "playground.billingRecoveryNeedsAction": "需处理",
    "playground.billingRecoveryUnknown": "未知",
    "playground.billingRecoveryCreditsTitle": "Credits 余额",
    "playground.billingRecoveryCreditsReady":
      "余额 {balance} 不是这次预估 {cost} 请求检测到的阻塞点。",
    "playground.billingRecoveryCreditsNeedsAction":
      "余额 {balance} 可能无法覆盖这次预估 {cost} 请求。请先充值再重试。",
    "playground.billingRecoveryAutoTopUpTitle": "自动充值",
    "playground.billingRecoveryAutoTopUpBody":
      "如果请求被低余额阻塞，打开自动充值运维面板，确认付款方式、阈值和金额。",
    "playground.billingRecoveryBudgetTitle": "预算与限额",
    "playground.billingRecoveryBudgetReady":
      "没有检测到限额类失败，但仍可把工作区和 Key 限额放在检查清单里。",
    "playground.billingRecoveryBudgetNeedsAction":
      "这次像是 quota、预算或限流阻塞。请检查工作区和 Key 限额。",
    "playground.billingRecoveryByokTitle": "BYOK 服务商额度",
    "playground.billingRecoveryByokReady":
      "没有检测到服务商额度阻塞；BYOK 可作为服务商账号回退路由。",
    "playground.billingRecoveryByokNeedsAction":
      "服务商返回了 quota 类阻塞。重试前请检查 BYOK 凭据或上游服务商额度。",
    "playground.billingRecoveryModelTitle": "模型路由",
    "playground.billingRecoveryModelReady":
      "这次错误不像模型范围问题。除非重试证据变化，否则可保留当前模型。",
    "playground.billingRecoveryModelNeedsAction":
      "这个 Key 可能不能调用当前模型。请选择 catalog 模型或修复 Key 范围。",
    "playground.billingRecoveryUsageTitle": "用量证据",
    "playground.billingRecoveryUsageReady":
      "服务商执行成功时，用量是次级核对项。",
    "playground.billingRecoveryUsageNeedsAction":
      "打开 Usage，对比这次失败尝试和最近一次成功 generation 证据。",
    "playground.modelScopeFailureEyebrow": "Key 范围恢复",
    "playground.modelScopeFailureTitle": "此 Key 不能运行当前选择的模型",
    "playground.modelScopeFailureBody":
      "请求已经到达网关，但这个 API Key 似乎只允许另一组模型。请选择此 Key 允许的模型，或回到控制台修改 Key 的模型范围。",
    "playground.modelScopeFailureModel": "请求模型",
    "playground.modelScopeFailureStatus": "HTTP 状态",
    "playground.modelScopeFailureEndpoint": "接口",
    "playground.modelScopeFailureActionSelect":
      "选择创建 Key 回执里显示的同一个模型。",
    "playground.modelScopeFailureActionEdit":
      "打开 API Keys，把当前模型加入此 Key 的允许列表。",
    "playground.modelScopeFailureActionCreate":
      "如果想干净地完成首次测试，可以为当前模型新建一个 scoped key。",
    "playground.modelScopeFailureOpenKeys": "打开 API Keys",
    "playground.modelScopeFailureRepairKey": "把模型加入 Key",
    "playground.modelScopeFailureCreateKey": "创建 scoped key",
    "playground.modelScopeFailureCopy": "复制恢复包",
    "playground.waitingForStream": "等待流式 token...",
    "playground.keyRequired": "请先粘贴 WheelRouter API Key。",
    "playground.promptRequired": "请先输入 Prompt。",
    "playground.requestFailed": "网关请求失败。",
    "playground.emptyResponse": "服务商返回了空响应。",
    "playground.requestSummary": "请求摘要",
    "playground.requestPreview": "请求预览",
    "playground.headersPreview": "请求头",
    "playground.bodyPreview": "请求体",
    "playground.baseUrl": "Base URL",
    "playground.chatEndpoint": "Chat endpoint",
    "playground.copyBaseUrl": "复制 Base URL",
    "playground.copyChatEndpoint": "复制 Chat endpoint",
    "playground.copyModelId": "复制模型 ID",
    "playground.estimatedMaxCost": "预估最高成本",
    "playground.providerSort": "服务商排序",
    "playground.providerOnly": "指定服务商",
    "playground.providerAny": "任意服务商",
    "playground.routingPreset": "路由预设",
    "playground.routingPresetCustom": "自定义路由",
    "playground.fallbacks": "允许 fallback",
    "playground.fallbacksOn": "已启用",
    "playground.fallbacksOff": "已关闭",
    "playground.dataPolicy": "数据策略",
    "playground.dataAllow": "允许服务商数据策略",
    "playground.dataDeny": "禁止服务商数据收集",
    "playground.zdr": "要求 ZDR",
    "playground.zdrOn": "必须满足",
    "playground.zdrOff": "不强制",
    "playground.sortPrice": "价格最低",
    "playground.sortLatency": "延迟最低",
    "playground.sortThroughput": "吞吐最高",
    "playground.maxInputPrice": "最高输入价 $/M",
    "playground.maxOutputPrice": "最高输出价 $/M",
    "playground.appUrl": "HTTP-Referer",
    "playground.appTitle": "X-OpenRouter-Title",
    "routingPreset.balanced": "均衡",
    "routingPreset.balancedBody":
      "使用 fallback 和价格优先路由，作为安全默认路径。",
    "routingPreset.cheapest": "成本最低",
    "routingPreset.cheapestBody": "优先低成本服务商，并限制起步 token 价格。",
    "routingPreset.fastest": "速度最快",
    "routingPreset.fastestBody": "优先最低延迟服务商，同时保留 fallback。",
    "routingPreset.privacy": "隐私优先",
    "routingPreset.privacyBody": "关闭 fallback，并要求拒绝数据收集和 ZDR。",
    "compare.eyebrow": "模型对比",
    "compare.title": "上线前先选对模型。",
    "compare.subtitle":
      "并排比较网关模型的价格、上下文、服务商、fallback 和兼容能力。",
    "compare.selectModels": "选择模型",
    "compare.selectHint": "最多选择四个模型进行并排对比。",
    "compare.pickerResultCount": "显示 {visible} / {total} 个模型",
    "compare.selectionSummary": "正在对比 {selected} / {max} 个模型。",
    "compare.resetSelection": "重置选择",
    "compare.defaultSelection": "默认对比组合",
    "compare.provider": "服务商",
    "compare.inputPrice": "输入价格",
    "compare.outputPrice": "输出价格",
    "compare.context": "上下文",
    "compare.modalities": "模态",
    "compare.streaming": "流式输出",
    "compare.structured": "结构化输出",
    "compare.byok": "BYOK",
    "compare.dataPolicy": "数据策略",
    "compare.fallback": "Fallback",
    "compare.upstream": "上游模型",
    "compare.details": "模型详情",
    "compare.endpointJson": "端点 JSON",
    "compare.yes": "支持",
    "compare.no": "无",
    "compare.planned": "计划中",
    "compare.selected": "已选择",
    "compare.selectedBody": "先聚焦少量模型，再比较生产取舍。",
    "compare.cheapestInput": "最低输入价",
    "compare.largestContext": "最大上下文",
    "compare.bestFallback": "最佳 Fallback",
    "compare.bestFallbackBody": "已选模型中配置 fallback 路由最多的模型。",
    "compare.fastestProvider": "最快服务商",
    "compare.latency": "延迟",
    "compare.errorRate": "错误率",
    "compare.tagVision": "图像",
    "compare.tagStreaming": "流式",
    "compare.tagStructured": "结构化",
    "compare.tagByok": "BYOK",
    "compare.tagZdr": "ZDR",
    "rankings.eyebrow": "模型排行榜",
    "rankings.title": "查看真实流量正在使用哪些模型。",
    "rankings.subtitle":
      "基于网关近 30 天匿名聚合用量，不暴露用户、API Key 或 Prompt 数据。",
    "rankings.emptyEyebrow": "暂无排行数据",
    "rankings.emptyTitle": "暂无公开用量",
    "rankings.emptyBody":
      "成功调用网关后，排行榜会自动产生数据。可以清空筛选，或在 Playground 试用模型生成流量。",
    "rankings.requests": "请求数",
    "rankings.tokens": "Token 数",
    "rankings.cost": "成本",
    "rankings.errorRate": "错误率",
    "rankings.avgLatency": "平均延迟",
    "rankings.lastUsed": "最近使用",
    "rankings.facet": "榜单",
    "rankings.facet.top": "热门模型",
    "rankings.facet.market": "市场份额",
    "rankings.facet.tools": "工具调用",
    "rankings.facet.images": "图像",
    "rankings.facet.audio": "音频输入",
    "rankings.facet.imageOutput": "图像生成",
    "rankings.imageOutputEyebrow": "图像生成",
    "rankings.imageOutputComingSoon": "图像生成模型即将上线",
    "rankings.imageOutputComingSoonBody":
      "目前还没有模型在能力清单中标注图像生成——加入图像生成模型后此榜单将自动填充。",
    "rankings.marketShare": "市场份额",
    "rankings.filterProvider": "服务商",
    "rankings.allProviders": "全部服务商",
    "rankings.sortRequests": "请求数最多",
    "rankings.sortTokens": "Token 最多",
    "rankings.sortCost": "成本最高",
    "rankings.sortLatency": "延迟最低",
    "rankings.sortErrors": "错误率最低",
    "rankings.filterSummary": "显示 {visible} / {total} 个排行模型。",
    "rankings.clearFilters": "清空筛选",
    "rankings.endpointJson": "端点 JSON",
    "rankings.summaryWindow": "统计窗口",
    "rankings.summaryWindowValue": "30 天",
    "rankings.summaryWindowBody":
      "排行榜来自最近完成 UTC 日期窗口内成功通过网关的真实流量。",
    "rankings.summaryModels": "上榜模型",
    "rankings.summaryModelsBody": "拥有公开用量的模型和服务商组合。",
    "rankings.summaryRequests": "请求数",
    "rankings.summaryRequestsBody": "当前公开排行榜数据集覆盖的总请求数。",
    "rankings.summaryLeader": "领先服务商",
    "rankings.summaryLeaderBody": "当前窗口内请求份额最高的服务商。",
    "rankings.methodology": "统计口径",
    "rankings.methodologyTitle": "排行榜来自网关用量。",
    "rankings.topModelsTitle": "热门模型",
    "rankings.leaderboardTitle": "LLM 排行榜",
    "rankings.leaderboardBody": "网关上最热门的模型,按用量排序。",
    "rankings.by": "by",
    "rankings.showMore": "显示更多",
    "rankings.showLess": "收起",
    "rankings.byCategory": "分类热门",
    "rankings.marketShareTitle": "服务商市场份额",
    "rankings.usageOverTime": "用量趋势",
    "rankings.scale": "刻度",
    "rankings.scaleLinear": "线性",
    "rankings.scaleLog": "对数",
    "rankings.range": "时间范围",
    "rankings.range.today": "今日",
    "rankings.range.week": "本周",
    "rankings.range.month": "本月",
    "rankings.range.year": "本年",
    "rankings.methodologyBody":
      "本页使用 WheelRouter 最近完成 UTC 日期窗口内的聚合用量事件，和公开数据集口径一致，不展示当天未完成的半日流量或第三方流量宣称。市场份额按服务商请求占比计算；图像榜筛选支持图像输入的模型；工具和音频榜会在网关单独记录这些模态后开放真实数据。",
    "docs.eyebrow": "开发者文档",
    "docs.title": "OpenAI 兼容网关快速开始",
    "docs.subtitle":
      "在控制台创建 API Key，把 SDK 的 base URL 指向本地网关，即可通过 `/v1` 调用支持的模型。",
    "docs.python": "Python SDK",
    "docs.javascript": "JavaScript SDK",
    "docs.streaming": "流式输出",
    "docs.chat": "Chat Completions",
    "docs.headers": "响应头",
    "docs.errors": "错误码",
    "docs.publicDatasets": "公开数据集",
    "docs.publicDatasetsBody":
      "导出 OpenRouter 风格的模型、服务商和公开应用数据集。日维度导出支持最多 30 天 UTC 窗口；`/datasets/app-rankings` 是可筛选排行 endpoint，包含按 token 贡献计算的 `top_model`/`top_provider` 归因和 token 证据。数据集调用需要 Bearer key，支持 json/csv/jsonl；无效的 `format`、`limit`、`start_date` 或 `end_date` 会返回 OpenAI 兼容参数错误，触发每个 key 每分钟 30 次或每个账号每天 500 次额度时返回 `dataset_rate_limit_exceeded` 或 `dataset_daily_quota_exceeded`。",
    "docs.incidentOps": "事件运维",
    "docs.incidentOpsBody":
      "Management key 可以创建、更新、删除、恢复、筛选和分页查询展示在公开状态页上的服务商事件。provider 必须是 `gateway` 或已配置服务商 id，恢复时间不能早于开始时间。这是网关自己的运维 API，和 OpenRouter 兼容的模型/runtime API 分开。",
    "docs.statusJson": "状态 JSON",
    "docs.statusJsonBody":
      "公开机器可读状态摘要，可用于监控、外部仪表盘和 uptime 组件。",
    "docs.usageExport": "用量导出",
    "docs.stripeWebhook": "Stripe Webhook 测试",
    "docs.stepKey": "创建网关密钥",
    "docs.stepKeyBody":
      "在控制台创建 `sk-agw_...` 密钥，并配置模型和花费限制。",
    "docs.stepBaseUrl": "把 SDK 指向 `/v1`",
    "docs.stepBaseUrlBody":
      "把 OpenAI SDK 的 base URL 改成本网关，保持 Chat Completions 请求结构不变。",
    "docs.stepHeaders": "发送应用归因",
    "docs.stepHeadersBody":
      "添加 `HTTP-Referer` 和 `X-OpenRouter-Title`，让应用排行和导出能正确聚合流量。",
    "docs.firstSuccessSignup": "注册或登录",
    "docs.firstSuccessSignupBody":
      "使用 email/password 登录后，进入作为登录首页的 Dashboard/Workspaces。",
    "docs.firstSuccessSignupAction": "打开登录",
    "docs.firstSuccessWorkspace": "选择工作空间",
    "docs.firstSuccessWorkspaceBody":
      "在 Dashboard/Workspaces 统一管理 Key、Billing credits、隐私、偏好和设置。",
    "docs.firstSuccessWorkspaceAction": "打开 Workspaces",
    "docs.firstSuccessApiKey": "创建 API Key",
    "docs.firstSuccessApiKeyBody":
      "在 Dashboard API Keys 创建 `sk-agw_...` 平台 Key，再把一次性密钥用于 Chat、Playground 或 API。",
    "docs.firstSuccessApiKeyAction": "打开 API Keys",
    "docs.firstSuccessCredits": "确认 Billing credits",
    "docs.firstSuccessCreditsBody":
      "发送第一条付费请求前，检查钱包余额、花费限制和工作空间预算覆盖。",
    "docs.firstSuccessCreditsAction": "打开 Billing credits",
    "docs.firstSuccessModels": "选择模型",
    "docs.firstSuccessModelsBody":
      "先比较模型目录、服务商健康度、上下文和价格，再锁定首个请求路由。",
    "docs.firstSuccessModelsAction": "浏览 Models",
    "docs.firstSuccessVerify": "发送首次请求",
    "docs.firstSuccessVerifyBody":
      "在 Chat 或 Playground 使用这个 Key，然后从 Dashboard 检查 activity、credits 和 generation 证据。",
    "docs.firstSuccessVerifyAction": "打开 Playground",
    "docs.firstSuccessRecovery": "准备恢复交接",
    "docs.firstSuccessRecoveryBody":
      "如果设置卡住，使用 Chat、Playground 或 Fusion 的失败恢复入口复制聚焦且不含密钥的支持包。",
    "docs.firstSuccessRecoveryAction": "打开恢复来源",
    "docs.firstSuccessRecoveryChat": "Chat 下一步修复",
    "docs.firstSuccessRecoveryChatBody":
      "Chat 失败会复制带 `next_fix` 支持指令的 `chat_failure_recovery`。",
    "docs.firstSuccessRecoveryPlayground": "Playground 下一步修复",
    "docs.firstSuccessRecoveryPlaygroundBody":
      "Playground 失败会复制带鉴权、余额、限额和模型范围修复建议的 `playground_failure_recovery`。",
    "docs.firstSuccessRecoveryFusion": "Fusion 下一步修复",
    "docs.firstSuccessRecoveryFusionBody":
      "Fusion 失败会为失败候选路由复制 route-level 交接包。",
    "docs.keyLimitRecovery": "API Key 限额与恢复",
    "docs.keyLimitRecoveryBody":
      "按 OpenRouter 风格调试限额，但不虚构 provider 容量：检查当前认证 key，保留单 key 用量字段，并把用户带回 Dashboard billing 或 API key 控制面。",
    "docs.journeyLabel": "开发者接入路径",
    "docs.journeyModels": "选择模型",
    "docs.journeyModelsBody":
      "先比较价格、上下文窗口、模态和服务商健康度，再选择路由。",
    "docs.journeyPlayground": "测试请求",
    "docs.journeyPlaygroundBody":
      "在 Playground 使用安全可分享的设置试跑，然后复制 curl、Python 或 JavaScript。",
    "docs.journeyApi": "接入 API",
    "docs.journeyApiBody":
      "在 API 参考中查看 OpenAI 兼容路径、响应头、错误码和路由控制。",
    "docs.journeyOps": "监控生产",
    "docs.journeyOpsBody": "正式流量前检查状态、事件、数据集和额度响应头。",
    "docs.dashboardHandoffMapEyebrow": "控制台交接",
    "docs.dashboardHandoffMapTitle": "从每篇指南打开真实控制面。",
    "docs.dashboardHandoffMapBody":
      "OpenRouter 风格文档不能只停在说明文字。这里把每个已支持或计划中的指南，指向当前真实存在的 Dashboard、Chat、Playground 或模型目录入口。",
    "docs.dashboardHandoffChatBody":
      "Dashboard API Key 创建后，用 Chat 做首次对话冒烟测试，再回到 Dashboard 查看用量和账单证据。",
    "docs.productionChecklist": "生产接入清单",
    "docs.productionChecklistTitle": "发送真实流量前。",
    "docs.productionChecklistBody":
      "在应用依赖网关前，确认模型 ID、路由行为、健康订阅和计费控制。",
    "docs.productionModel": "锁定模型 ID",
    "docs.productionModelBody":
      "写死模型 ID 前，确认价格、上下文窗口、模态、服务商覆盖和端点 JSON。",
    "docs.productionPlayground": "复现请求",
    "docs.productionPlaygroundBody":
      "在 Playground 跑同一模型和路由策略，再复制已验证的 SDK 示例。",
    "docs.productionStatus": "接入健康检查",
    "docs.productionStatusBody":
      "正式路由客户流量前，订阅状态 JSON/RSS 和事件 API。",
    "docs.productionBilling": "设置花费控制",
    "docs.productionBillingBody":
      "生产调用前充值 Credits、检查 BYOK 策略，并配置每个 Key 的预算。",
    "docs.requestBuilder": "请求构建器",
    "docs.requestBuilderBody": "当前网关已支持的 OpenRouter 兼容请求控制项。",
    "docs.messageTransforms": "消息转换",
    "docs.messageTransformsBody":
      "Messages、Responses 和 OpenAI 兼容 chat 请求会归一化到共享 chat runtime，让 auth、BYOK、provider routing、billing、usage evidence 和 support diagnostics 保持一致。",
    "docs.workspaces": "工作空间",
    "docs.workspacesBody":
      "Dashboard/Workspaces 是登录后的首页，承载团队、按工作区划分的 API key、Billing credits、预算、隐私、偏好和设置。本指南把用户带到真实面板，不把 legacy /workbench redirect 当成规范入口。",
    "docs.mcp": "MCP",
    "docs.mcpBody":
      "当前使用 Workspaces 作为 MCP 交接点：创建 scoped API key，在本地工具中配置 OpenAI 兼容的 /v1 base URL，并通过模型发现读取可用网关模型。打包的 MCP connector/server 分发仍单独计划。",
    "docs.byok": "自带服务商密钥",
    "docs.byokBody":
      "BYOK 让工作区通过加密保存的服务商凭据路由，同时把 provider filter、用量拆分、共享额度 fallback、Key 限制和平台费政策放在同一个控制面里。",
    "docs.plugins": "插件",
    "docs.pluginsBody":
      "在请求中使用 OpenRouter 兼容插件 schema，覆盖 web search、web fetch、file parsing、response healing、context compression、routing 和 Fusion。这里记录当前已有的请求/控制面契约；第三方连接器打包分发仍是后续事项。",
    "docs.routingPresets": "路由预设",
    "docs.routingPresetsBody":
      "将产品意图映射为 provider 控制项的可复用策略，不暴露 Prompt 或 API Key。",
    "docs.presetManagement": "预设管理",
    "docs.presetManagementBody":
      "管理权限 Key 可以从 OpenRouter 兼容的 chat、Messages 或 Responses 请求体创建可复用预设。网关只保存可复用 system/instruction 文本和安全请求设置，不保存用户消息或一次性输入。预设支持 active、disabled、archived 生命周期状态，使用追加式版本方便回滚，并为管理 Key 和控制台变更写入可见审计记录。",
    "docs.routerMetadata": "路由元数据",
    "docs.routerMetadataBody":
      "开启实验元数据后，可以解释服务商选择、fallback 尝试、端点遥测，以及本次请求使用的安全 routing_policy 快照。",
    "docs.zdr": "零数据保留",
    "docs.zdrBody":
      "使用服务商元数据和请求级路由策略，把私密流量限制到声明支持零数据保留的端点。这是端点过滤和路由契约；企业保留周期、导出/删除控制仍单独跟踪。",
    "docs.serviceTiers": "服务层级",
    "docs.serviceTiersBody":
      "OpenRouter/OpenAI 兼容的 service_tier 值会作为请求 schema 被接受，并保留为路由意图。它适合策略、分析和未来服务商选择；除非选中的服务商明确支持，否则不承诺上游专用 SLA。",
    "docs.loggingBroadcast": "日志与广播",
    "docs.loggingBroadcastBody":
      "工作区观测设置会在全局内容留存开启后执行 I/O logging 开关、确定性 sampling 和 API Key 范围；管理 Key 响应会返回 Gateway 扩展 io_logging_id，供官方整数 scope 字段使用。当前覆盖成功的非流式 Chat 及复用 Chat 的 Messages；其他 destination adapter 仍在规划中。",
    "docs.guardrails": "访问规则",
    "docs.guardrailsBody":
      "使用本地 guardrail API 和 Dashboard/Workspaces 计费面板查看花费限制、Key 风险、工作区预算覆盖率和 support handoff evidence。这些控制当前保护资金与路由策略；不宣称已经提供完整的外部内容审核防火墙。",
    "docs.routingSimulation": "路由模拟",
    "docs.routingSimulationBody":
      "正式发送生产流量前，可使用登录态保护的控制台模拟接口，预览与实验元数据一致的安全 routing_policy、strategy、summary 和候选路由结构。",
    "docs.appAttribution": "应用归因",
    "docs.appAttributionBody":
      "发送网关归因 Header 后，Activity、导出和公开应用排行可以按客户端应用聚合流量。在 `/dashboard#apps` 注册应用、主动选择公开发现，然后通过 DNS TXT 或 well-known token 文件验证所有权。",
    "docs.appAttributionRegister": "注册应用",
    "docs.appAttributionApps": "打开应用目录",
    "docs.appAttributionDataset": "导出应用排行",
    "datasets.eyebrow": "公开数据集",
    "datasets.title": "日维度生态数据集。",
    "datasets.subtitle":
      "导出 OpenRouter 风格的日维度模型和应用排行聚合，用于仪表盘、研究和生态监控。",
    "datasets.authTitle": "需要 Bearer key",
    "datasets.authBody": "数据集复用网关 API Key，让额度和审计边界保持一致。",
    "datasets.windowTitle": "UTC 日期窗口",
    "datasets.windowBody":
      "`start_date` 和 `end_date` 使用 YYYY-MM-DD，默认指向最近完成的 UTC 日期窗口，单次最多跨度 30 天。需要文件导出时可加 `format=csv` 或 `format=jsonl`，也可用 `limit` 限制每天行数。",
    "datasets.quotaTitle": "数据集额度",
    "datasets.quotaBody":
      "导出限制为每个 key 每分钟 30 次、每个账号每天 500 次。",
    "datasets.rankingsTitle": "模型日排行",
    "datasets.rankingsBody":
      "日维度模型 token 汇总，提供稳定的 v1 响应结构、字符串大计数，并始终包含 `other` 剩余聚合行。",
    "datasets.providersTitle": "服务商日排行",
    "datasets.providersBody":
      "日维度服务商请求、错误、token 和延迟汇总，用于市场份额和健康度仪表盘。",
    "datasets.appRankingsTitle": "应用排行",
    "datasets.appRankingsBody":
      "可筛选的公开应用排行，包含按 token 贡献计算的 Top 模型和服务商归因，便于 marketplace 分析。",
    "datasets.appsTitle": "应用日排行",
    "datasets.appsBody":
      "日维度公开应用和 Agent 请求汇总，同时保留公开应用目录的隐私边界。",
    "datasets.formats": "数据集导出格式",
    "datasets.headersTitle": "额度响应头",
    "datasets.errorsTitle": "错误响应",
    "datasets.errorsBody":
      "无效的数据集参数会使用 OpenAI 兼容错误结构，方便导出表单和自动化脚本准确标记校验失败的参数。",
    "docs.fallbackRouting": "Fallback 路由",
    "docs.providerSelection": "服务商选择",
    "docs.providerSelectionBody":
      '`require_parameters` 会让 JSON mode、tool calls 等请求参数进入严格路由。`data_collection: "deny"` 和 `zdr: true` 会要求服务商满足零数据保留策略。',
    "docs.providerKeys": "v0.6 服务商密钥",
    "docs.builderModel": "主模型或别名，例如 `auto` 或 `openai/latest`。",
    "docs.builderModels":
      "多模型 fallback 顺序；先尝试 model，再按 models[] 顺序回退，最后才暴露服务商 fallback 结果。",
    "docs.builderProviderOrder": "指定当前模型路由优先使用的服务商顺序。",
    "docs.builderProviderFilters": "服务商白名单和黑名单控制。",
    "docs.builderProviderSort": "按价格、延迟或吞吐量排序可用服务商。",
    "docs.builderMaxPrice": "拒绝超过输入或输出价格上限的路由。",
    "docs.builderRequireParameters":
      "要求服务商支持当前请求的 tools、JSON mode 或 stream 能力。",
    "docs.builderDataPolicy": "面向隐私敏感请求的数据保留和训练策略控制。",
    "docs.builderProviderHealth":
      "按最低吞吐和最高延迟进行服务商运行质量路由。",
    "docs.builderDistillableText":
      "仅路由到标记为支持可蒸馏文本工作流的服务商。",
    "docs.builderReferer": "用于归因和公开应用页的客户端应用 URL。",
    "docs.builderTitle": "在活动记录和排行榜中显示的客户端应用名称。",
    "apiReference.eyebrow": "API 参考",
    "apiReference.title": "OpenAI 兼容 API 能力。",
    "apiReference.subtitle":
      "整理鉴权、模型发现、Chat Completions、响应头和网关错误码。",
    "apiReference.auth": "鉴权",
    "apiReference.authBody":
      "在标准 Bearer Token 请求头中传入 WheelRouter API Key。",
    "apiReference.baseUrl": "Base URL",
    "apiReference.baseUrlBody": "OpenAI 兼容 SDK 的 base URL 使用 `/v1`。",
    "apiReference.integrationLabel": "API 接入路径",
    "apiReference.integrationModels": "确认模型 ID",
    "apiReference.integrationModelsBody":
      "在写死模型 ID、别名、价格或上下文窗口之前，先查看模型目录。",
    "apiReference.integrationPlayground": "复现请求",
    "apiReference.integrationPlaygroundBody":
      "把 endpoint 参数带到 Playground 试跑，再复制安全的 curl、Python 或 JavaScript 请求。",
    "apiReference.integrationSdk": "选择 SDK 示例",
    "apiReference.integrationSdkBody":
      "使用 SDK 示例接入 OpenAI、Vercel AI SDK、流式输出、路由和归因 Header。",
    "apiReference.integrationStatus": "接入健康检查",
    "apiReference.integrationStatusBody":
      "生产上线前接入公开状态 JSON、RSS 和事件 API。",
    "apiReference.productionChecklistEyebrow": "生产就绪",
    "apiReference.productionChecklistTitle": "上线前校验 API 合约。",
    "apiReference.productionChecklistBody":
      "从本地验证进入生产流量前，用这些检查保证模型选择、请求结构、状态监控和生成客户端保持一致。",
    "apiReference.productionChecklistModels": "锁定支持模型",
    "apiReference.productionChecklistModelsBody":
      "上线默认配置前，确认模型 ID、别名、支持参数、价格、上下文窗口和服务商可用性。",
    "apiReference.productionChecklistPlayground": "复现生产请求",
    "apiReference.productionChecklistPlaygroundBody":
      "先在 Playground 跑通完整请求结构，包括路由策略、归因 Header、流式输出、工具调用和 fallback 行为。",
    "apiReference.productionChecklistStatus": "接入监控订阅",
    "apiReference.productionChecklistStatusBody":
      "把 `/api/status`、RSS 和事件端点接入监控，让服务商故障在客户反馈前可见。",
    "apiReference.productionChecklistContract": "基于 OpenAPI 生成",
    "apiReference.productionChecklistContractBody":
      "用机器可读合约生成 SDK、做契约测试和 CI 漂移检查，不要手工复制端点结构。",
    "apiReference.openapi": "OpenAPI 合约",
    "apiReference.openapiBody":
      "面向 SDK 生成和集成校验的 JSON/YAML 机器可读合约。同时提供给 AI agent 使用的 `/llms.txt` 和 `/llms-full.txt` 索引。",
    "apiReference.request": "请求",
    "apiReference.response": "响应",
    "apiReference.headers": "响应头",
    "apiReference.errors": "错误码",
    "apiReference.errorType": "错误类型",
    "apiReference.errorTypesBody":
      "所有错误响应都保持 OpenAI 兼容的 `{ error: { message, type, param, code } }` 结构。`type` 适合客户端分支处理，`code` 表示网关侧的具体原因。",
    "apiReference.errorType.api_error": "网关或上游服务商失败。",
    "apiReference.errorType.authentication_error":
      "凭证缺失、无效、禁用或过期。",
    "apiReference.errorType.billing_error": "额度、钱包或支付状态问题。",
    "apiReference.errorType.invalid_request_error":
      "请求体格式错误、不支持的参数或无效路由输入。",
    "apiReference.errorType.permission_error":
      "已认证调用方没有目标资源或操作权限。",
    "apiReference.errorType.rate_limit_error": "触发限流、配额或预算限制。",
    "apiReference.endpointMap": "端点地图",
    "apiReference.endpointMapBody":
      "公开兼容端点保持在 `/v1` 下；账号、密钥和应用管理端点保持在 `/api` 下。",
    "apiReference.groupCompat": "OpenAI 兼容 API",
    "apiReference.groupCompatBody":
      "面向 SDK 客户端、模型发现、路由、余额和用量计量的可替换端点。",
    "apiReference.groupManagement": "密钥管理 API",
    "apiReference.groupManagementBody":
      "用于服务端创建子密钥、读取限制和导出审计历史的端点。",
    "apiReference.groupPresets": "预设管理 API",
    "apiReference.groupPresetsBody":
      "使用管理密钥把 OpenRouter chat、messages 或 responses 请求体转换为可复用预设，但不会保存一次性 prompt 内容。创建后的预设具备追加式版本、active/disabled/archived 生命周期状态和控制台审计记录。",
    "apiReference.presetLifecycle": "预设生命周期",
    "apiReference.presetLifecycleBody":
      "预设创建会追加不可变版本。控制台可以启用、禁用、归档或回滚当前指定版本，并把每次变更写入预设审计记录。",
    "apiReference.endpointPresetControlPlane":
      "面向管理密钥的网关扩展，用于给自动化和后台工具拉取预设列表或预设审计事件。",
    "apiReference.endpointPresetControlPlaneDetail":
      "面向管理密钥或控制台登录态的网关扩展，用于拉取单个预设、版本、可复用配置和最近审计事件。",
    "apiReference.endpointPresetControlPlanePathUpdate":
      "按资源路径更新单个预设的端点。请求体只能二选一传入 status 或 designatedVersionId；资源不存在返回 preset_not_found，回滚版本不存在返回 preset_version_not_found。",
    "apiReference.endpointPresetControlPlaneUpdate":
      "面向管理密钥或控制台登录态的网关扩展，用于更新预设生命周期状态或回滚当前指定版本。除 id 外，只能二选一传入 status 或 designatedVersionId。",
    "apiReference.endpointPresetControlPlanePathArchive":
      "按资源路径归档单个预设的端点，会保留版本和审计历史。与批量归档不同，单资源不存在会返回 preset_not_found。",
    "apiReference.endpointPresetControlPlaneArchive":
      "面向管理密钥或控制台登录态的批量归档端点，用于停用预设，同时保留版本和审计历史。响应包含 archived_ids 和 not_found_ids，便于批量自动化对账。",
    "apiReference.groupApps": "应用归因 API",
    "apiReference.groupAppsBody":
      "用于注册默认私有应用、主动选择公开发现和验证所有权的同源登录态端点。",
    "apiReference.groupOperations": "运营 API",
    "apiReference.groupOperationsBody":
      "使用管理密钥维护状态事件生命周期，和 OpenAI 兼容运行时接口保持隔离。",
    "apiReference.groupDatasets": "公开数据集",
    "apiReference.groupDatasetsBody":
      "需要认证的 OpenRouter 风格日维度数据集，用于模型排行和公开应用发现。数据集导出支持 json/csv/jsonl，单次窗口最多 30 天，可选每天 `limit`，并限制为每个 key 每分钟 30 次、每个账号每天 500 次。",
    "apiReference.chatParameters": "Chat Completions 参数",
    "apiReference.chatParametersBody":
      "开发者在 OpenRouter 风格网关中最常用的请求字段兼容矩阵。",
    "apiReference.routingPresets": "路由预设",
    "apiReference.routingPresetsBody":
      "Docs、Examples 和 Playground 共用的预设定义，保证路由策略保持一致。",
    "apiReference.routingSimulation": "路由模拟",
    "apiReference.routingSimulationBody":
      "用于解释服务商选择的登录态调试接口，可在请求真正发往上游模型前预览路由结果。",
    "apiReference.routingSimulationAuth":
      "使用 Better Auth 浏览器会话 Cookie 认证，不使用 API Key，因此属于控制台和内部工具接口。",
    "apiReference.routingSimulationResponse":
      "响应结构与实验 openrouter_metadata 中安全的路由解释字段保持一致。",
    "apiReference.preset": "预设",
    "apiReference.policy": "策略",
    "apiReference.field": "字段",
    "apiReference.parameter": "参数",
    "apiReference.support": "支持状态",
    "apiReference.description": "说明",
    "apiReference.paramModel":
      "主模型 id 或别名，包括 `auto` 和各服务商 latest 别名。",
    "apiReference.paramModels":
      "多模型 fallback 顺序；如果提供 model，会先于 models[] 被尝试。",
    "apiReference.paramMessages": "OpenAI 兼容的 chat messages 数组。",
    "apiReference.paramStream":
      "流式响应开关，网关保持 OpenAI SDK 的请求形态。",
    "apiReference.paramTools":
      "Tool calling 契约会先进入兼容性测试，再开放生产能力。",
    "apiReference.paramGenerationControls":
      "已认证的生成控制参数会按模型声明，并由 require_parameters 强制校验。",
    "apiReference.paramAdvancedControls":
      "高级 OpenAI 兼容参数只会在通过透传认证的模型上声明。",
    "apiReference.paramResponseFormat":
      "结构化输出契约计划配套服务商认证测试后启用。",
    "apiReference.paramProviderLists":
      "服务商白名单、黑名单和优先顺序控制。支持规范化 OpenAI、Google、Groq、Together AI 等 slug 和常见展示名称。",
    "apiReference.paramProviderSort": "按价格、延迟或吞吐策略排序可用服务商。",
    "apiReference.paramProviderMaxPrice":
      "拒绝超过请求级输入或输出价格上限的路由。",
    "apiReference.paramProviderPrivacy": "数据收集和零数据保留路由策略控制。",
    "apiReference.paramUser": "终端用户归因计划用于风控和租户分析。",
    "apiReference.sdkExamples": "SDK 示例",
    "apiReference.sdkExamplesBody":
      "OpenAI SDK 用户通常只需要替换 base URL、API Key 和可选归因请求头。",
    "apiReference.sdkOpenAi": "JavaScript OpenAI SDK",
    "apiReference.sdkCurl": "curl",
    "apiReference.usageDetails": "用量和缓存明细字段",
    "apiReference.usageDetailsBody":
      "成功响应当前会包含保守的缓存和 reasoning 占位字段；当认证服务商开始回传缓存数据时，网关会保留这些值。",
    "apiReference.usageCachedTokens":
      "当上游报告命中时，从服务商侧缓存读取的 prompt token 数。",
    "apiReference.usageCacheWriteTokens":
      "写入服务商侧缓存、供后续复用的 prompt token 数。",
    "apiReference.usageCacheDiscount":
      "认证服务商报告缓存节省时，按 micro-USD 记录的预估缓存折扣。",
    "apiReference.usageReasoningTokens":
      "服务商暴露 reasoning 计量时，completion 中用于 reasoning 的 token 数。",
    "apiReference.endpointKey":
      "查看当前密钥、钱包余额、限流、预算和用量摘要。",
    "apiReference.endpointKeysCreate":
      "创建托管子密钥，返回兼容 OpenRouter 的 label、hash、usage、limit 和 expires_at 字段以及一次性明文 key。",
    "apiReference.endpointKeysList":
      "列出托管 API Key，并支持生命周期筛选和 limit/offset 分页，方便运营和客服工具使用。",
    "apiReference.endpointKeysGet":
      "按内部 id 或 OpenRouter 风格 key hash 读取单个托管 API Key，不暴露明文密钥。",
    "apiReference.endpointKeysUpdate":
      "按 id 局部更新托管 API Key。兼容 OpenRouter 风格的 name、limit、limit_reset、expires_at 和 include_byok_in_limit 字段。",
    "apiReference.endpointKeysDelete":
      "按 id 撤销单个托管 API Key，并写入审计事件。",
    "apiReference.endpointAuthKeyCode":
      "创建短期授权码，让已连接应用可以换取受限 API Key。",
    "apiReference.endpointAuthKeyExchange":
      "使用一次性授权码换取明文 API Key 响应。",
    "apiReference.endpointKeyAudit":
      "分页读取密钥管理审计事件，服务企业和分销场景。支持 action、target_api_key_id、limit 和 offset 过滤。",
    "apiReference.endpointActivity":
      "按端点汇总最近 API Key 活动，包括请求、错误、tokens、成本和延迟。",
    "apiReference.endpointCacheAnalytics":
      "查看当前 Bearer Key 的响应缓存命中、命中率、缓存 tokens、活跃条目和预估节省。",
    "apiReference.endpointGeneration":
      "通过 id 查询单次生成的元数据，包括成本、tokens、服务商、延迟和状态。",
    "apiReference.endpointRoutingFilterReasons":
      "列出服务商路由过滤的稳定原因码、说明和运维动作，供模拟接口、运行时元数据、Support 和 SDK 排障共用。",
    "apiReference.endpointRoutingSimulation":
      "使用与控制台调试一致的安全 routing_policy、strategy、summary、选中路由、候选路由、价格/信号快照和可复制 support_diagnostic，预览服务商选择结果。",
    "apiReference.endpointCredits":
      "读取账号级累计充值、累计使用、当前钱包余额、低余额护栏和自动充值偏好，服务账务集成。",
    "apiReference.endpointBillingAlerts":
      "通过网页会话或管理 Key 列出可轮询的计费告警，包含严重级别、处理动作、目标链接、resolve_href 修复入口和单 Key 预算/限速风险，服务客服队列、后台控制台和后续通知任务。",
    "apiReference.endpointBillingExport":
      "通过控制台 Session 或管理 Key 将钱包账本导出为 CSV 或机器可读 JSON，支持类型/账期筛选，并包含 Stripe invoice、payment intent 和 receipt 引用。",
    "apiReference.endpointBillingGuardrails":
      "通过网页会话或管理 Key 查看账号花费护栏、钱包可用天数、活跃 Key 预算暴露、单 Key 限速/预算风险、未限额 Key、key_support_queues 和客服可用的计费风险结论。",
    "apiReference.endpointBillingInvestigation":
      "通过网页会话或管理 Key 获取客服排查快照，聚合钱包状态、用量、Key 风险、筛选后的计费告警、最近流水、最近收据、当前收据队列上下文、带 action_href 修复入口的付费使用支持队列和后续排查链接。",
    "apiReference.endpointBillingLedger":
      "分页读取钱包账本条目，支持类型与账期时间窗口筛选，并包含 Stripe invoice、payment intent、receipt 引用和 resolve_href 修复入口，服务客服、后台和计费运营。支持控制台 Session 和管理 API Key。",
    "apiReference.endpointBillingReceipts":
      "通过网页会话或管理 Key 列出面向客户的计费收据和 invoice 引用，数据来自钱包流水和 Stripe 支付元数据，并支持账期时间窗口、精确 Stripe 引用、收据支持队列筛选和 resolve_href 修复入口用于对账。",
    "apiReference.endpointBillingSettings":
      "通过控制台 Session 或管理 Key 读取或更新低余额与自动充值钱包控制项。",
    "apiReference.endpointStatusJson":
      "公开机器可读状态摘要，包含系统状态、服务商健康行和最近事件，可用于监控和外部仪表盘。",
    "apiReference.endpointStatusRss":
      "公开 RSS 状态订阅源，服务事件订阅、状态监控以及偏好 XML 的外部仪表盘。",
    "apiReference.endpointStatusIncidentsList":
      "按服务商、严重级别、active/resolved 状态、limit 和 offset 筛选服务商事件。默认 limit 为 50，上限为 100，响应包含 total 和 has_more，便于后台分页。",
    "apiReference.endpointStatusIncidentsCreate":
      "创建会显示在公开 Status 页的服务商事件。Provider 必须是 gateway 或已配置的服务商 id。",
    "apiReference.endpointStatusIncidentsGet":
      "按 id 读取单个服务商事件，并返回派生后的 active 或 resolved 状态。",
    "apiReference.endpointStatusIncidentsUpdate":
      "局部更新事件，并基于已存储和本次传入的开始/恢复时间共同校验时间线。",
    "apiReference.endpointStatusIncidentsResolve":
      "用当前服务端时间恢复一个活跃事件，并返回派生后的 resolved 状态。",
    "apiReference.endpointStatusIncidentsDelete":
      "删除不应继续展示在公开状态历史里的人工运维事件。",
    "apiReference.endpointRankingsDaily":
      "导出日维度模型排行汇总，用于分析和生态仪表盘。",
    "apiReference.endpointProvidersDaily":
      "导出日维度服务商请求、5xx 错误、token 和延迟汇总，用于市场份额和健康度仪表盘。Providers 和 Status 使用最近完成 UTC 日以及 20% 5xx / 15 秒延迟阈值。",
    "apiReference.endpointAppsDaily":
      "导出日维度公开应用和 Agent 请求汇总，不暴露私有应用注册信息。",
    "apiReference.endpointAppsCreate":
      "注册默认私有的应用，用于归因和流量聚合；只有显式选择公开并完成所有权验证后，才有资格进入公开发现。",
    "apiReference.endpointAppsVerify":
      "在应用域名添加生成的 token 后验证所有权。",
    "apiReference.endpointModels":
      "公开列出 OpenAI 兼容模型 id、别名、架构、价格、所有者和上下文窗口，并支持 q/search、provider、模态、分类和支持参数过滤。Bearer key 会收窄子密钥可见目录。",
    "apiReference.endpointModelCount":
      "公开统计模型数量，支持搜索、服务商、输入/输出模态、分类和支持参数过滤。Bearer key 会收窄子密钥可见目录。",
    "apiReference.endpointProviders":
      "公开列出服务商 slug、政策链接、数据使用标记、区域、模型数量和能力提示，用于 OpenRouter 风格服务商发现。",
    "apiReference.endpointModelEndpoints":
      "公开读取某个模型的服务商端点详情，包括派生路由摘要、价格、延迟窗口、支持参数、fallback 顺序、数据策略、BYOK、共享额度和 ZDR 兼容性。",
    "apiReference.endpointZdrEndpoints":
      "预览 Zero Data Retention 策略下仍可用的服务商端点，方便企业在启用更严格流量控制前评估影响。",
    "apiReference.endpointChat":
      "创建 OpenAI 兼容 Chat Completion，并支持路由、fallback、隐私和归因控制。",
    "apiReference.endpointCompletions":
      "创建旧版 OpenAI 兼容文本补全，把 prompt 输入适配到共享的 chat 路由和计费链路，并可选用 text_completion SSE 流式响应。",
    "examples.eyebrow": "接入示例",
    "examples.title": "可直接替换的 OpenAI 兼容示例。",
    "examples.subtitle":
      "保持 OpenAI SDK 的调用方式不变，只替换 base URL，就能通过网关路由请求。",
    "examples.python": "Python",
    "examples.javascript": "JavaScript",
    "examples.curl": "curl",
    "examples.models": "列出模型",
    "examples.streaming": "流式输出",
    "examples.anthropic": "通过 OpenAI 兼容 API 调用 Anthropic",
    "examples.groupSdk": "SDK 直接替换",
    "examples.groupSdkBody":
      "保持 OpenAI SDK 语义不变，只替换 base URL、Key 和可选 Header。",
    "examples.groupRouting": "路由控制",
    "examples.groupRoutingBody":
      "使用模型别名、服务商顺序、fallback 链、价格上限和隐私控制。",
    "examples.groupAttribution": "应用归因",
    "examples.groupAttributionBody":
      "发送 `HTTP-Referer` 和 `X-OpenRouter-Title`，让用量进入应用页和排行榜。",
    "examples.recipeLabel": "Cookbook 场景",
    "examples.recipeEyebrow": "Cookbook",
    "examples.recipeTitle": "先选任务，再复制请求。",
    "examples.recipeBody":
      "当你知道接入目标、但还不确定该打开哪个代码片段、路由或 Playground 状态时，先从这些场景开始。",
    "examples.recipeSdk": "迁移 OpenAI SDK 应用",
    "examples.recipeSdkBody":
      "先使用 SDK 直接替换示例，再补归因 Header 和网关 base URL 环境变量。",
    "examples.recipeSdkAction": "查看 SDK 示例",
    "examples.recipeRouting": "加入成本和隐私路由",
    "examples.recipeRoutingBody":
      "当应用需要可控成本或更严格数据处理时，从 fallback、价格上限和隐私示例开始。",
    "examples.recipeRoutingAction": "查看路由示例",
    "examples.recipeLive": "在线试跑场景",
    "examples.recipeLiveBody":
      "复制代码到生产前，先用自动模型和成本优先 fallback 设置打开 Playground 试跑。",
    "examples.recipeLiveAction": "打开 Playground",
    "examples.pythonBody": "使用网关 base URL 的 Python OpenAI SDK 请求。",
    "examples.javascriptBody": "带归因 Header 的 JavaScript OpenAI SDK 请求。",
    "examples.curlBody": "用于调试 API Key 和 Header 的原始 HTTP 请求。",
    "examples.modelsBody": "发现模型 id、别名、价格、能力和上下文窗口。",
    "examples.streamingBody": "从通过流式认证的服务商流式返回 token。",
    "examples.anthropicBody": "通过 OpenAI 兼容接口调用 Anthropic 模型。",
    "examples.gemini": "通过网关调用 Gemini",
    "examples.geminiBody": "不改变 SDK 形态，直接路由 Google Gemini 流量。",
    "examples.fallback": "成本优先 fallback",
    "examples.fallbackBody": "优先选择更便宜的服务商，同时保留 fallback 链。",
    "examples.privacy": "隐私优先路由",
    "examples.privacyBody": "请求拒绝数据收集并要求参数兼容的服务商策略。",
    "examples.maxPrice": "价格上限保护",
    "examples.maxPriceBody": "在请求发往上游前拒绝超过价格上限的路由。",
    "examples.preset": "创建可复用预设",
    "examples.presetBody":
      "把兼容的 Responses 请求转换成命名预设，同时避免把一次性用户输入写入存储配置。",
    "examples.tryInPlayground": "在 Playground 试用",
    "examples.endpointJson": "端点 JSON",
    "examples.filterSummary": "显示 {visible} / {total} 个示例。",
    "examples.clearFilters": "清空筛选",
    "examples.productionChecklist": "生产发布检查清单",
    "examples.productionChecklistBody": "真实应用接入网关前的最低准备步骤。",
    "examples.checkKey": "服务端保存 API Key",
    "examples.checkAttribution": "归因 Header",
    "examples.checkCredits": "余额和预算限制",
    "examples.checkFallback": "Fallback 路由策略",
    "examples.checkUsage": "用量导出和状态监控",
    "providers.eyebrow": "服务商目录",
    "providers.title": "按服务商能力规划路由。",
    "providers.subtitle":
      "比较服务商覆盖范围、健康状态、价格区间、区域和路由策略准备度。",
    "providers.provider": "服务商",
    "providers.models": "模型数",
    "providers.inputFrom": "输入起价",
    "providers.outputTo": "输出最高",
    "providers.contextMax": "最大上下文",
    "providers.viewModels": "查看模型",
    "providers.viewProvider": "查看服务商",
    "providers.endpointPreflight": "端点预检",
    "providers.search": "搜索",
    "providers.searchPlaceholder": "搜索服务商、区域、策略...",
    "providers.searchExamples": "服务商搜索示例",
    "providers.filters": "服务商筛选",
    "providers.filterSummary": "显示 {visible} / {total} 个服务商。",
    "providers.clearFilters": "清空筛选",
    "providers.noActiveFilters": "暂无筛选",
    "providers.capability": "能力",
    "providers.capability.all": "全部服务商",
    "providers.capability.byok": "BYOK",
    "providers.capability.streaming": "流式输出",
    "providers.capability.structured": "结构化输出",
    "providers.capability.zdr": "零数据保留",
    "providers.capability.noTraining": "不训练策略",
    "providers.summaryProviders": "服务商",
    "providers.summaryProvidersBody": "当前网关已配置的服务商注册表条目。",
    "providers.summaryByok": "BYOK 就绪",
    "providers.summaryByokBody": "可接入用户自有上游密钥的服务商。",
    "providers.summaryStreaming": "流式就绪",
    "providers.summaryHealthy": "当前健康",
    "providers.summaryHealthyBody":
      "低于公开 20% 5xx 错误率和 15 秒延迟阈值的服务商。",
    "providers.summaryRequests": "完整日请求",
    "providers.summaryRequestsBody":
      "最近完成 UTC 日期内观测到的服务商路由网关流量。",
    "providers.summaryTokens": "日 Token",
    "providers.summaryTokensBody":
      "Token 总量和服务商流量使用同一个最近完成 UTC 日窗口。",
    "providers.summaryAvgLatency": "平均延迟",
    "providers.summaryAvgLatencyBody":
      "按最近完成 UTC 日期内的服务商实际流量加权计算。",
    "providers.sortTokens": "日 Token",
    "providers.sortModels": "模型最多",
    "providers.sortInput": "输入价最低",
    "providers.sortContext": "上下文最大",
    "providers.sortTraffic": "流量最多",
    "providers.sortLatency": "延迟最低",
    "providers.completedDayTokens": "完整日 Token",
    "providers.completedDayRequests": "完整日请求",
    "providers.trafficShare": "可见流量占比",
    "providers.tokenShare": "可见 Token 占比",
    "providers.requestShare": "可见请求占比",
    "providers.noTrainingPolicy": "可配置不训练策略",
    "providers.trainingUnknown": "标准服务商策略",
    "providers.empty": "没有匹配当前筛选条件的服务商。",
    "providers.emptyEyebrow": "没有匹配服务商",
    "providers.emptyTitle": "放宽服务商筛选条件。",
    "providers.emptyBody":
      "没有服务商匹配当前筛选条件。可以清空筛选，或比较模型寻找可用路由。",
    "providers.emptyWithQuery":
      "没有服务商匹配“{query}”。可以尝试服务商名称、模型家族或能力关键词。",
    "providers.streaming": "支持流式输出",
    "providers.noStreaming": "流式输出待接入",
    "providers.byok": "支持 BYOK",
    "providers.byokSoon": "BYOK 待接入",
    "providers.sharedCredits": "共享余额",
    "providers.sharedCreditsPlanned": "共享余额待接入",
    "providers.structured": "支持结构化输出",
    "providers.structuredPlanned": "结构化输出待接入",
    "providers.tools": "支持工具调用",
    "providers.noTools": "工具调用待接入",
    "providers.zdr": "支持零数据保留",
    "providers.zdrPlanned": "零数据保留待接入",
    "providers.policy.standard": "标准数据策略",
    "providers.policy.configurable": "可配置数据策略",
    "providers.policy.zero-data-retention": "零数据保留",
    "pricing.eyebrow": "价格",
    "pricing.title": "用统一余额调用所有模型。",
    "pricing.subtitle":
      "先充值余额，再调用支持的模型，并在控制台追踪每一笔扣费。",
    "pricing.finalCtaTitle": "准备好开始了吗？",
    "pricing.finalCtaBody": "创建账户、充值余额，几分钟内即可发出第一个请求。",
    "pricing.billingMode": "计费方式",
    "pricing.payAsYouGo": "按量付费",
    "pricing.payAsYouGoBody":
      "MVP 阶段不需要订阅。网关调用成功后，按模型用量扣除余额。",
    "pricing.inputFrom": "输入起价",
    "pricing.inputBody": "每百万 token 的模型价格会在路由前公开展示。",
    "pricing.outputUpTo": "输出最高",
    "pricing.outputBody": "高输出价格通常对应更强的推理模型。",
    "pricing.byokPolicy": "BYOK 策略",
    "pricing.byokPolicyTitle": "自带服务商密钥，同时保留成本可见性。",
    "pricing.byokPolicyBody":
      "BYOK 流量由你连接的上游服务商账号计费。网关继续统一展示路由、用量和策略控制。",
    "pricing.byokFreeRequests": "免费 BYOK 请求",
    "pricing.byokFreeRequestsBody":
      "每月包含的 BYOK 请求额度，用完后才收平台费。",
    "pricing.byokPlatformFee": "平台费",
    "pricing.byokPlatformFeeBody": "仅在每月免费 BYOK 请求额度用完后收取。",
    "pricing.byokProviderBilling": "服务商计费",
    "pricing.byokPassThrough": "透传",
    "pricing.byokProviderBillingBody":
      "服务商 API 成本仍由你自己的服务商账号承担。",
    "pricing.credits": "余额",
    "pricing.creditPacks": "固定额度充值包",
    "pricing.creditPacksBody":
      "Stripe Checkout 完成并通过 webhook 确认后写入钱包余额。",
    "pricing.topUpInDashboard": "去控制台充值",
    "pricing.usage": "用量",
    "pricing.modelRates": "当前模型价格",
    "pricing.modelRatesBody": "价格存储在网关模型目录中，并用于余额扣费估算。",
    "pricing.emptyEyebrow": "暂无模型价格",
    "pricing.emptyTitle": "模型目录同步后会显示价格。",
    "pricing.emptyBody":
      "价格页已经可用，但当前没有模型价格。可以先查看模型目录或部署文档，等待服务商配置完成。",
    "pricing.endpointJson": "端点 JSON",
    "pricing.free": "免费",
    "pricing.payg": "按量付费",
    "pricing.enterprise": "企业版",
    "pricing.paygPrice": "Credits",
    "pricing.enterprisePrice": "定制",
    "pricing.planFreeEyebrow": "开始",
    "pricing.planFreeBody": "在生产流量前探索模型、文档和 Playground。",
    "pricing.planFreeFeature1": "公开模型目录",
    "pricing.planFreeFeature2": "Playground 和示例",
    "pricing.planFreeFeature3": "创建网关密钥",
    "pricing.planFreeCta": "创建账号",
    "pricing.planPaygEyebrow": "构建",
    "pricing.planPaygBody":
      "充值 Credits，并通过共享服务商或 BYOK 路由真实流量。",
    "pricing.planPaygFeature1": "Credits 钱包和收据",
    "pricing.planPaygFeature2": "服务商路由控制",
    "pricing.planPaygFeature3": "用量、预算和导出",
    "pricing.planPaygCta": "充值 Credits",
    "pricing.planEnterpriseEyebrow": "规模化",
    "pricing.planEnterpriseBody":
      "为工作区、策略强制、SSO 和定制服务商运维做准备。",
    "pricing.planEnterpriseFeature1": "工作区控制规划中",
    "pricing.planEnterpriseFeature2": "数据策略路由路线图",
    "pricing.planEnterpriseFeature3": "运营支持包",
    "pricing.planEnterpriseCta": "阅读文档",
    "pricing.matrixEyebrow": "功能矩阵",
    "pricing.matrixTitle": "选择运行模式。",
    "pricing.feature": "功能",
    "pricing.matrixApiCalls": "网关 API 调用",
    "pricing.matrixByok": "自带服务商密钥",
    "pricing.matrixRouting": "路由控制",
    "pricing.matrixSupport": "支持",
    "pricing.matrixLimited": "本地/测试",
    "pricing.matrixUsageBased": "按量",
    "pricing.matrixCustom": "定制额度",
    "pricing.matrixNo": "否",
    "pricing.matrixIncluded": "包含",
    "pricing.matrixBasic": "基础",
    "pricing.matrixAdvanced": "高级策略",
    "pricing.matrixCommunity": "社区",
    "pricing.matrixStandard": "标准",
    "pricing.matrixManaged": "托管",
    "pricing.faqEyebrow": "FAQ",
    "pricing.faqTitle": "计费常见问题。",
    "pricing.faqBillingQ": "这是订阅制吗？",
    "pricing.faqBillingA":
      "MVP 使用预付 Credits。模型调用成功后，会按所选模型价格从钱包扣费。",
    "pricing.faqCreditsQ": "Credits 什么时候到账？",
    "pricing.faqCreditsA":
      "Stripe Checkout 完成并通过 webhook 验证后，会写入 Credits 余额。",
    "pricing.faqProviderQ": "可以使用自己的服务商密钥吗？",
    "pricing.faqProviderA":
      "支持服务商的 BYOK 密钥库已经开始接入，路由策略会决定使用 BYOK 还是共享余额。",
    "dashboard.title": "控制台",
    "dashboard.overview": "概览",
    "dashboard.providers": "服务商",
    "dashboard.apiKeys": "API Keys",
    "dashboard.guardrails": "访问规则",
    "dashboard.routing": "路由",
    "dashboard.plugins": "插件",
    "dashboard.observability": "可观测性",
    "dashboard.classifiers": "分类器",
    "dashboard.settings": "设置",
    "dashboard.profile": "个人资料",
    "dashboard.activity": "活动",
    "dashboard.logs": "日志",
    "dashboard.mgmtKeys": "管理密钥",
    "dashboard.privacy": "隐私",
    "dashboard.preferences": "偏好设置",
    "auth.consentTitle": "授权应用",
    "auth.consentDescription": "一个应用想在你的 WheelRouter 账户上创建 API 密钥。",
    "auth.consentApp": "应用",
    "auth.consentScope": "批准后,该应用将获得一个受限 API 密钥,用它发起的请求会计入你的账户。",
    "auth.consentApprove": "批准",
    "auth.consentApproving": "授权中…",
    "auth.consentDeny": "拒绝",
    "auth.consentInvalid": "无效的授权请求:回调地址缺失或格式错误。",
    "auth.consentError": "授权失败,请重试。",
    "dashboard.members": "成员",
    "dashboard.members.subtitle": "有权访问你的工作空间的成员。",
    "dashboard.members.colName": "名称",
    "dashboard.members.colEmail": "邮箱",
    "dashboard.members.colRole": "角色",
    "dashboard.members.roleOwner": "所有者",
    "dashboard.members.roleAdmin": "管理员",
    "dashboard.members.roleMember": "成员",
    "dashboard.members.remove": "移除",
    "dashboard.members.removing": "移除中…",
    "dashboard.members.removeConfirm": "将该成员移出工作空间?",
    "dashboard.members.removeError": "移除成员失败,请重试。",
    "dashboard.members.roleUpdateError": "更新成员角色失败,请重试。",
    "dashboard.members.empty": "还没有其他成员。",
    "dashboard.members.inviteSoon": "通过邮箱邀请队友即将上线。",
    "dashboard.members.invite": "邀请",
    "dashboard.members.inviting": "邀请中…",
    "dashboard.members.invitePlaceholder": "teammate@example.com",
    "dashboard.members.inviteInvalid": "请输入有效的邮箱地址。",
    "dashboard.members.inviteError": "邀请发送失败,请重试。",
    "dashboard.members.inviteSent": "邀请已发送。已有账户的用户会立即加入。",
    "dashboard.members.inviteNote": "若邮箱对应已有账户则立即加入;否则邀请将在对方登录后生效。",
    "dashboard.members.pendingTitle": "待处理邀请",
    "dashboard.members.pendingRevoke": "撤销",
    "dashboard.members.pendingRevoking": "撤销中…",
    "dashboard.members.pendingRevokeError": "撤销邀请失败,请重试。",
    "dashboard.presets": "预设",
    "dashboard.byok": "自带密钥",
    "dashboard.noData": "暂无数据",
    "dashboard.workspaces": "工作空间",
    "dashboard.workspacesHomeSubtitle":
      "在一个地方管理工作空间、API Key、余额和首次请求路径。",
    "dashboard.workspacesFirstSuccessEyebrow": "首次成功请求",
    "dashboard.workspacesFirstSuccessTitle": "选择这个工作空间的下一步",
    "dashboard.workspacesFirstSuccessBody":
      "创建 Key、确认余额、查看可用模型，然后在 Chat 或 Playground 里验证路由。",
    "dashboard.workspacesFirstSuccessChecklistLabel": "首次成功检查清单",
    "dashboard.workspacesFirstSuccessSignedIn": "已登录",
    "dashboard.workspacesFirstSuccessSignedInBody":
      "你已经在 Dashboard，这里是登录后的标准首页。",
    "dashboard.workspacesFirstSuccessWorkspace": "工作空间就绪",
    "dashboard.workspacesFirstSuccessWorkspaceBody":
      "把团队 Key、用量、隐私、偏好和设置集中管理。",
    "dashboard.workspacesFirstSuccessApiKey": "API Key",
    "dashboard.workspacesFirstSuccessApiKeyBody":
      "首次请求前创建或选择一个 sk-agw 平台 Key。",
    "dashboard.workspacesFirstSuccessBilling": "Billing credits",
    "dashboard.workspacesFirstSuccessBillingBody":
      "确认余额、自动充值和预算覆盖情况。",
    "dashboard.workspacesFirstSuccessModels": "Models",
    "dashboard.workspacesFirstSuccessModelsBody":
      "选择真实目录中的模型和服务商路由。",
    "dashboard.workspacesFirstSuccessVerify": "Chat 或 Playground",
    "dashboard.workspacesFirstSuccessVerifyBody":
      "发送首次请求，然后检查活动记录和余额证据。",
    "dashboard.workspacesFirstSuccessStatusReady": "已就绪",
    "dashboard.workspacesFirstSuccessStatusNext": "下一步",
    "dashboard.workspacesFirstSuccessStatusPending": "待处理",
    "dashboard.workspacesFirstSuccessEvidenceEyebrow": "证据",
    "dashboard.workspacesFirstSuccessEvidenceTitle": "首次请求证据已可查看",
    "dashboard.workspacesFirstSuccessEvidenceCandidateTitle":
      "客户端交接记录等待服务端验证",
    "dashboard.workspacesFirstSuccessEvidenceSource": "来源",
    "dashboard.workspacesFirstSuccessEvidenceServerUsage": "服务端用量记录",
    "dashboard.workspacesFirstSuccessEvidenceModel": "模型",
    "dashboard.workspacesFirstSuccessEvidenceId": "证据 ID",
    "dashboard.workspacesFirstSuccessEvidenceUsage": "用量活动",
    "dashboard.workspacesFirstSuccessEvidenceBilling": "账单流水",
    "dashboard.workspacesFirstSuccessEvidenceApiKeys": "API Keys",
    "dashboard.firstSuccessEvidenceFocusEyebrow": "首次请求证据",
    "dashboard.firstSuccessEvidenceFocusUsage":
      "正在为这个证据 ID 查看用量面板。",
    "dashboard.firstSuccessEvidenceFocusBilling":
      "查看这个证据 ID 对应的账单与余额流水上下文。",
    "dashboard.firstSuccessEvidenceFocusApiKeys":
      "查看这个证据 ID 相关的 API Key 状态与权限范围。",
    "dashboard.firstRequestReceiptCopy": "复制 receipt",
    "dashboard.firstRequestReceiptCopied": "首次请求 receipt 已复制。",
    "dashboard.firstRequestReceiptCopyFailed": "无法复制首次请求 receipt。",
    "dashboard.firstRequestReceiptSource": "来源",
    "dashboard.firstSuccessEvidenceApiKeyName": "API Key",
    "dashboard.firstSuccessEvidenceApiKeyId": "Key ID",
    "dashboard.firstSuccessEvidenceApiKeyWorkspace": "工作空间",
    "dashboard.firstSuccessEvidenceApiKeyUnknown": "未知 Key",
    "dashboard.firstSuccessEvidenceApiKeyWorkspacePersonal": "个人工作空间",
    "dashboard.firstSuccessEvidenceUsageMatched":
      "已在当前 Dashboard 窗口中匹配到最近用量行。",
    "dashboard.firstSuccessEvidenceUsageMetadataRecovery":
      "当前窗口未显示匹配的用量行；可用 generation metadata 查看精确证据记录。",
    "dashboard.firstSuccessEvidenceUsageMetadata": "打开 generation metadata",
    "dashboard.firstSuccessEvidenceUsageMetadataModel": "模型",
    "dashboard.firstSuccessEvidenceUsageMetadataCost": "成本",
    "dashboard.firstSuccessEvidenceUsageMetadataTokens": "Tokens",
    "dashboard.firstSuccessEvidenceUsageMetadataStatus": "状态",
    "dashboard.firstSuccessEvidenceUsageMissing":
      "当前 Dashboard 窗口中未显示匹配的最近用量行。",
    "dashboard.firstSuccessEvidenceBillingMatched": "已匹配到最近余额流水行。",
    "dashboard.firstSuccessEvidenceBillingExact":
      "已按 generation 引用精确匹配到余额流水行。",
    "dashboard.firstSuccessEvidenceBillingRemoteExact":
      "已通过账单流水 API 精确匹配到流水行；它可能不在当前 Dashboard 表格页内。",
    "dashboard.firstSuccessEvidenceBillingExactLedger": "打开精确流水查询",
    "dashboard.firstSuccessEvidenceBillingInferred":
      "已按用量成本和时间推断匹配到余额流水行。",
    "dashboard.firstSuccessEvidenceBillingMissing":
      "当前 Dashboard 窗口中未显示匹配的余额流水行。",
    "dashboard.backToAccount": "返回账号",
    "dashboard.createWorkspace": "创建工作空间",
    "section.noApiKeysYet": "暂无 API 密钥",
    "section.noApiKeysDesc": "创建第一个 API 密钥以开始使用此工作空间。",
    "section.createApiKey": "创建 API 密钥",
    "section.featureApiKeysDesc": "在此工作空间中创建和管理 API 密钥。",
    "section.featureGuardrailsDesc":
      "设置预算、模型/服务商限制、隐私和内容策略。",
    "section.featureByokDesc": "在平台上使用您自己的服务商 API 密钥。",
    "section.featureRoutingDesc": "设置模型和服务商的路由策略。",
    "section.featurePresetsDesc": "保存系统提示词和请求参数的快捷方式。",
    "section.featurePluginsDesc": "为此工作空间配置插件行为。",
    "section.featureObsDesc": "接入 Langfuse 或 Datadog 等监控工具追踪用量。",
    "section.featureSettingsDesc": "编辑工作空间名称和描述。",
    "plugin.webSearch": "网络搜索",
    "plugin.webSearchDesc": "用实时网络搜索结果增强 LLM 响应",
    "plugin.pdfInputs": "PDF 输入",
    "plugin.pdfInputsDesc": "解析和提取上传 PDF 文件的内容",
    "plugin.responseHealing": "响应修复",
    "plugin.responseHealingDesc": "自动修复 LLM 返回的格式错误 JSON",
    "plugin.paretoRouter": "Pareto 路由",
    "plugin.paretoRouterDesc": "为 Pareto 代码路由设置默认代码质量层级",
    "plugin.configure": "配置",
    "plugin.contractStatusTitle": "请求级插件契约",
    "plugin.contractStatusBody":
      "当前插件通过 API 请求配置。工作区默认插件持久化和第三方连接器打包分发仍是计划中能力。",
    "plugin.docsLink": "插件文档",
    "plugin.apiReferenceLink": "API 参考",
    "section.newGuardrail": "+ 新建规则",
    "section.guardrailsDesc":
      "为工作区内的 API 密钥设置消费限额、数据隐私规则及模型/供应商限制。",
    "section.guardrailsTableName": "名称",
    "section.guardrailsTableStatus": "状态",
    "section.guardrailsTablePolicies": "策略",
    "section.guardrailsTableMembers": "成员",
    "section.guardrailsTableApiKeys": "API 密钥",
    "section.guardrailsDefault": "默认",
    "section.guardrailsDefaultDesc": "自动应用于工作区内所有密钥的默认策略。",
    "section.guardrailsActive": "活跃",
    "section.guardrailsNoPolicies": "暂无策略",
    "section.byokDesc": "在此网关上使用您自己的供应商 API 密钥。",
    "section.byokProviders": "供应商",
    "section.byokWebSearch": "网络搜索",
    "section.byokSearchPlaceholder": "搜索供应商…",
    "section.byokAvailable": "可用",
    "section.byokNotConfigured": "未配置",
    "section.byokShowMore": "显示更多",
    "section.byokPriorityTitle": "密钥优先级与回退",
    "section.byokPriorityDesc1": "网关始终优先使用您的供应商密钥。",
    "section.byokPriorityDesc2":
      "默认情况下，若密钥遇到限速或故障，将回退到共享端点。",
    "section.routingAutoRouter": "自动路由",
    "section.routingAutoRouterDesc": "配置自动路由器可路由的模型范围。",
    "section.routingAllowedModels": "允许的模型",
    "section.routingAllowedModelsHint":
      "用于过滤自动路由器可路由模型的匹配规则，支持通配符。留空则允许所有支持的模型。",
    "section.routingCostQuality": "成本 / 质量权衡",
    "section.routingQuality": "质量",
    "section.routingCost": "成本",
    "section.routingCostQualityHint":
      "0 = 纯质量优先（不惜成本用最佳模型），10 = 最低成本优先。",
    "section.routingPreventOverrides": "禁止覆盖",
    "section.routingDefaultSort": "默认供应商排序",
    "section.routingDefaultSortDesc": "选择请求的供应商排序方式。",
    "section.routingDefaultSortBalanced": "默认（均衡）",
    "section.routingDefaultSortPrice": "价格（从低到高）",
    "section.routingDefaultSortThroughput": "吞吐量（从高到低）",
    "section.routingDefaultSortLatency": "延迟（从低到高）",
    "section.routingDefaultModel": "默认模型",
    "section.routingDefaultModelDesc": "为应用程序及回退路由设置默认模型。",
    "section.routingNoDefault": "无默认",
    "section.presetsDesc":
      "预设是您的系统提示、模型与供应商配置及请求参数的快捷方式。",
    "section.newPreset": "+ 新建预设",
    "section.presetsEmpty": "暂无预设",
    "section.presetsEmptyDesc": "创建预设以保存您的模型和参数配置。",
    "section.pluginsTitle": "默认插件设置",
    "section.pluginsDesc": "为您的 API 请求配置默认插件行为。",
    "section.obsLogging": "输入 & 输出日志",
    "section.obsLoggingDesc":
      "在日志中显示提示词和补全内容，用于调试、评估响应及优化提示词。",
    "section.obsBroadcast": "广播",
    "section.obsBroadcastDesc":
      "自动将请求链路发送到外部可观测性平台，无需额外埋点。",
    "section.obsAvailable": "可用",
    "section.obsAddDest": "添加目标 +",
    "section.classifiersDesc": "用于提示词和响应过滤的内容分类器。",
    "section.newClassifier": "+ 新建分类器",
    "section.classifiersEmpty": "暂无分类器",
    "section.classifiersEmptyDesc": "创建分类器以过滤提示词和响应。",
    "section.settingsGeneral": "基本信息",
    "section.settingsCreated": "创建时间",
    "section.settingsId": "ID",
    "section.settingsName": "名称",
    "section.settingsDiscount": "对所有 LLM 启用 1% 折扣",
    "section.settingsDiscountHint":
      "此设置已禁用，因为账户级别不允许数据折扣日志。请先在隐私设置中启用。",
    "section.settingsVideoGen": "视频生成",
    "section.settingsWebhookUrl": "默认 Webhook URL",
    "section.settingsWebhookUrlDesc": "接收此工作区的视频生成投递事件。",
    "section.settingsWebhookSecret": "Webhook 签名密钥",
    "section.settingsWebhookSecretDesc": "用于验证 Webhook 载荷签名。",
    "section.settingsWebhookSecretNone": "尚未配置签名密钥。",
    "section.save": "保存",
    "section.settingsSaved": "已保存",
    "dashboard.budgetTitle": "每月预算",
    "dashboard.budgetDescription": "限制此工作区所有 API 密钥的每月总花费。",
    "dashboard.budgetCurrent": "当前预算",
    "dashboard.budgetNone": "无预算",
    "dashboard.budgetPlaceholder": "例如 50.00",
    "dashboard.budgetSave": "保存预算",
    "dashboard.budgetClear": "清除",
    "dashboard.budgetSaved": "预算已保存",
    "dashboard.budgetInvalid": "请输入有效的非负金额。",
    "section.profileUsageSummary": "用量概览",
    "section.profileActivity": "活动",
    "section.profileLongestStreak": "最长连续",
    "section.profileAvgDay": "日均",
    "section.profileAvgWeek": "周均",
    "section.profileTotal": "累计",
    "section.profileHeatmapEmpty": "开始使用 API 后将显示活动热力图。",
    "section.profileApiKeys": "API 密钥",
    "section.profileActiveKeys": "活跃密钥",
    "section.profileDisabledKeys": "已禁用 / 已过期",
    "section.mgmtKeysDesc": "管理用于管理操作的 API 密钥。",
    "section.newKey": "+ 新建密钥",
    "section.mgmtKeysEmpty": "暂无管理密钥",
    "section.mgmtKeysEmptyDesc":
      "创建管理 API 密钥以执行管理操作并通过程序管理推理 API 密钥。",
    "section.mgmtKeysHint": "提示",
    "section.mgmtKeysNeverExpires": "永不",
    "section.privacyDesc":
      "对账户全局生效的限制。您可以在工作区内通过访问规则进一步限制 API 密钥。",
    "section.privacyDataPolicies": "数据策略",
    "section.privacyDataPoliciesDesc": "设置数据隐私和使用限制。",
    "section.privacyZDR": "零数据保留",
    "section.privacyZDRDesc":
      "仅路由到不存储您数据的供应商端点，拒绝需要数据保留的请求。",
    "section.privacyNonFrontier": "非前沿模型",
    "section.privacyNonFrontierDesc": "所有非前沿模型请求将要求使用 ZDR 端点。",
    "section.privacyAnthropic": "Anthropic",
    "section.privacyAnthropicDesc":
      "将禁用 Anthropic 原生端点，Bedrock 和 Vertex 仍可使用。",
    "section.privacyOpenAI": "OpenAI",
    "section.privacyOpenAIDesc": "将禁用 OpenAI 原生端点，Azure 仍可使用。",
    "section.privacyGoogle": "Google",
    "section.privacyGoogleDesc": "将禁用 AI Studio 端点，Vertex 仍可使用。",
    "section.privacyPaidTrain": "可能用请求数据训练的付费端点",
    "section.privacyPaidTrainDesc": "部分供应商可能匿名使用您的数据进行训练。",
    "section.privacyFreeTrain": "可能用请求数据训练的免费端点",
    "section.privacyFreeTrainDesc":
      "提供免费模型的供应商通常会保留并/或训练提示词和补全内容。",
    "section.privacyFreePublish": "可能发布提示词的免费端点",
    "section.privacyFreePublishDesc":
      "部分免费模型供应商可能将提示词和补全发布到公开数据集。",
    "section.privacyDiscount": "允许工作区使用 1% 数据折扣",
    "section.privacyDiscountDesc":
      "允许工作区同意使用您的输入/输出来改进产品。",
    "section.privacyProviders": "供应商",
    "section.privacyProvidersDesc": "控制用于路由的供应商，留空则允许全部。",
    "section.privacyAllowedProviders": "允许的供应商",
    "section.privacyAllowedProvidersDesc": "仅启用这些供应商处理您的请求。",
    "section.privacyIgnoredProviders": "屏蔽的供应商",
    "section.privacyIgnoredProvidersDesc":
      "排除这些供应商，不用其处理任何请求。",
    "section.privacyAdd": "+ 添加",
    "section.allowlistTitle": "提示词注入白名单",
    "section.allowlistDesc": "这些短语永远不会触发提示词注入护栏。",
    "section.allowlistHint":
      "添加用户会正常发送、不应触发内容护栏的短语。匹配不区分大小写且需完全一致。",
    "section.allowlistPlaceholder": "添加一个短语…",
    "section.allowlistAdd": "添加",
    "section.eligibilityTitle": "可用性预览",
    "section.eligibilityDesc": "根据您的账户设置当前可用的供应商和模型。",
    "section.eligibilityAvailable": "可用",
    "section.eligibilityUnavailable": "不可用",
    "section.prefUser": "用户",
    "section.prefUserDesc": "管理您的个人资料名称并查看账户邮箱。",
    "section.prefManage": "管理",
    "sub2apiLink.setting": "网关核心账户",
    "sub2apiLink.settingDesc":
      "将当前资料与 sub2api 管理的计费和路由账户连接。",
    "sub2apiLink.manage": "连接",
    "sub2apiLink.title": "连接网关核心账户",
    "sub2apiLink.description":
      "请登录邮箱相同的 sub2api 账户。密码和核心令牌不会保存在浏览器 JavaScript 中。",
    "sub2apiLink.password": "sub2api 密码",
    "sub2apiLink.twoFactor": "双重验证码",
    "sub2apiLink.loginAndLink": "登录并连接",
    "sub2apiLink.verifyAndLink": "验证并连接",
    "sub2apiLink.connecting": "连接中…",
    "sub2apiLink.linked": "当前资料已连接到网关核心账户。",
    "sub2apiLink.done": "完成",
    "sub2apiLink.statusError": "无法读取核心账户连接状态。",
    "sub2apiLink.connectError": "无法连接核心账户。",
    "sub2apiSummary.title": "sub2api 实时余额（迁移预览）",
    "sub2apiSummary.loading": "正在读取已连接的核心账户…",
    "sub2apiSummary.concurrency": "并发额度",
    "sub2apiSummary.active": "正常",
    "sub2apiSummary.disabled": "已停用",
    "sub2apiSummary.notLinked": "请先在偏好设置中连接核心账户，再对照余额。",
    "sub2apiSummary.reconnect":
      "账户已绑定，请在偏好设置中重新连接以刷新实时数据。",
    "sub2apiSummary.error": "无法读取核心账户概览。",
    "sub2apiSummary.routing": "已连接聊天路由",
    "sub2apiSummary.routingDisabled": "原生路由验收通过前保持关闭",
    "sub2apiSummary.routingAccountDisabled": "核心账户已停用，当前无法调用",
    "sub2apiSummary.routingNoProviderGroups":
      "没有可用供应商分组，当前无法调用",
    "sub2apiSummary.routingUnavailable": "暂时无法核实路由准备状态",
    "sub2apiSummary.routingReadyForTest": "可以进行受控路由测试",
    "sub2apiSummary.providers": "可用供应商分组",
    "sub2apiSummary.supplierVerificationRequired":
      "仍需在原生管理后台核实供应账号和资金条件。",
    "section.prefAccountType": "账户类型",
    "section.prefAccountTypeVal": "自助服务",
    "section.prefDateFormat": "日期格式",
    "section.prefDateFormatDesc": "日志和活动表格中日期的显示方式。",
    "section.prefDateDefault": "默认",
    "section.prefDateISO": "ISO 8601",
    "section.prefDateUS": "美国格式 (MM/DD/YYYY)",
    "section.prefAnalytics": "启用分析 Cookie",
    "section.prefAnalyticsDesc":
      "允许使用分析 Cookie 以改进用户体验和网站性能。",
    "section.prefNotifications": "通知",
    "section.prefLowBalance": "余额不足提醒",
    "section.prefLowBalanceDesc": "发送邮件到",
    "section.prefChatNotif": "聊天补全通知",
    "section.prefChatNotifDesc":
      "聊天响应完成时发送浏览器通知（仅在标签页未聚焦时）",
    "dashboard.keysSearchLabel": "按名称搜索 API 密钥",
    "dashboard.keysSearchPlaceholder": "按名称搜索…",
    "dashboard.keysSearchEmpty": "没有匹配此搜索的 API 密钥。",
    "dashboard.keysColumnKey": "密钥",
    "dashboard.keysColumnScope": "范围",
    "dashboard.keysColumnExpires": "过期时间",
    "dashboard.keysColumnLastUsed": "最近使用",
    "dashboard.keysColumnUsage": "用量",
    "dashboard.keysColumnLimit": "额度",
    "dashboard.keysColumnActions": "操作",
    "dashboard.keysManage": "管理",
    "dashboard.keysNameLabel": "名称",
    "dashboard.keysCreditLimitLabel": "信用额度",
    "dashboard.keysCreditLimitPlaceholder": "留空表示无限制",
    "dashboard.keysOptional": "可选",
    "dashboard.keysResetLimitLabel": "额度重置周期",
    "dashboard.keysResetLimitEveryLabel": "额度重置周期",
    "dashboard.keysNotApplicable": "不适用",
    "dashboard.keysUsageTitle": "用量",
    "dashboard.keysUsageTotal": "总计",
    "dashboard.keysMetadataTitle": "元数据",
    "dashboard.keysCreatedLabel": "创建时间",
    "dashboard.keysSpendTitle": "花费",
    "dashboard.keysNeverUsed": "从未使用",
    "dashboard.keysNeverExpires": "永不过期",
    "dashboard.keysExpirationLabel": "过期时间",
    "dashboard.keysNoExpiration": "永不过期",
    "dashboard.keysExpiration1Hour": "1 小时",
    "dashboard.keysExpiration1Day": "1 天",
    "dashboard.keysExpiration7Days": "7 天",
    "dashboard.keysExpiration30Days": "30 天",
    "dashboard.keysExpiration90Days": "90 天",
    "dashboard.keysExpiration180Days": "180 天",
    "dashboard.keysExpiration1Year": "1 年",
    "dashboard.keysUnlimited": "无限制",
    "dashboard.keysLifecycleFilter": "密钥状态",
    "dashboard.keysLifecycleAll": "全部密钥",
    "dashboard.keysLifecycleActive": "有效",
    "dashboard.keysLifecycleDisabled": "已停用",
    "dashboard.keysLifecycleExpired": "已过期",
    "dashboard.keysLifecycleEmpty": "没有符合此生命周期筛选条件的 API 密钥。",
    "dashboard.keysEnableTitle": "启用密钥",
    "dashboard.keysEnableDescription":
      "允许此密钥再次认证，但仍受过期时间和访问控制限制。",
    "dashboard.keysEnableAction": "启用",
    "dashboard.keysDisableTitle": "停用密钥",
    "dashboard.keysDisableDescription":
      "拒绝此密钥的新请求，之后仍可重新启用。",
    "dashboard.keysDisableAction": "停用",
    "dashboard.keysExpiredTitle": "密钥已过期",
    "dashboard.keysExpiredDescription":
      "此密钥已无法认证且不能重新启用。请先创建替代密钥，确认可用后再吊销此密钥。",
    "dashboard.keysExpiredCreateAction": "创建替代密钥",
    "dashboard.keysRevokeTitle": "吊销密钥",
    "dashboard.keysRevokeDescription":
      "永久阻止此密钥再次认证；用量和审计历史会继续保留。",
    "dashboard.keysRevokeAction": "吊销",
    "dashboard.keysRevokeConfirm":
      "确定永久吊销此 API 密钥吗？此操作不可撤销，密钥也无法恢复；用量和审计历史会继续保留。",
    "dashboard.keyScopeUpdateReceiptEyebrow": "Key 控制项已保存",
    "dashboard.keyScopeUpdateReceiptTitle": "模型访问范围已更新",
    "dashboard.keyScopeUpdateReceiptBody":
      "在把生产流量切到这个 Key 前，先运行建议的聊天请求确认范围生效。",
    "dashboard.keyScopeUpdateReceiptKey": "Key",
    "dashboard.keyScopeUpdateReceiptMode": "模式",
    "dashboard.keyScopeUpdateReceiptScoped": "仅允许所选模型",
    "dashboard.keyScopeUpdateReceiptAllModels": "允许全部模型",
    "dashboard.keyScopeUpdateReceiptModels": "允许模型",
    "dashboard.keyScopeUpdateReceiptAllModelsAllowed":
      "留空 allowlist 表示可调用所有可用模型。",
    "dashboard.keyScopeUpdateReceiptTestModel": "下一步测试模型",
    "dashboard.keyScopeUpdateReceiptOpenPlayground": "打开调试台",
    "dashboard.keyScopeUpdateReceiptCreateScopedKey": "创建限定模型 Key",
    "dashboard.keyScopeRepairEyebrow": "调试台恢复",
    "dashboard.keyScopeRepairTitle": "把失败模型加入 Key 范围",
    "dashboard.keyScopeRepairPrefilled":
      "已把调试台中的失败模型填入高亮 Key 的 allowlist。点击 Save controls 后生效。",
    "dashboard.keyScopeRepairAlreadyAllowed":
      "高亮 Key 已允许此模型；如还改了其他控制项，请点击 Save controls。",
    "dashboard.keyScopeRepairSaved":
      "Key 范围已保存。回到调试台重试同一个模型。",
    "dashboard.keyScopeRepairNoKey":
      "当前没有可修复的活跃 API Key。请为这个模型创建新的 scoped key。",
    "dashboard.keyScopeRepairModel": "模型",
    "dashboard.keyScopeRepairTarget": "目标 Key",
    "dashboard.keyScopeRepairNoTarget": "没有活跃 Key",
    "dashboard.keyScopeRepairNext": "下一步",
    "dashboard.keyScopeRepairSaveNext": "保存 controls，然后重试调试台",
    "dashboard.keyScopeRepairRetryNext": "回到调试台并重试",
    "dashboard.keyScopeRepairCreateNext": "创建新的 scoped key",
    "dashboard.keyScopeRepairCreateKey": "创建 scoped key",
    "dashboard.keyScopeRepairRetryPlayground": "在调试台重试",
    "dashboard.apiKeyLimitReadiness": "API Key 额度就绪",
    "dashboard.apiKeyLimitReadinessNeedsReview": "需要复核",
    "dashboard.apiKeyLimitReadinessClear": "额度已就绪",
    "dashboard.apiKeyLimitActive": "活跃",
    "dashboard.apiKeyLimitBudgeted": "有预算",
    "dashboard.apiKeyLimitRateLimited": "有限流",
    "dashboard.apiKeyLimitUnlimited": "未限额",
    "dashboard.apiKeyLimitExhausted": "已耗尽",
    "dashboard.apiKeyLimitSupportBrief": "打开支持简报",
    "dashboard.apiKeyLimitReviewSubmit": "提交复核",
    "dashboard.apiKeyLimitReviewSubmitting": "提交中...",
    "dashboard.apiKeyLimitReviewSubmitted": "额度就绪复核已写入支持操作日志。",
    "dashboard.apiKeyLimitReviewFailed": "无法记录额度就绪复核。",
    "dashboard.apiKeyProductionReadinessGate": "生产就绪闸口",
    "dashboard.apiKeyAutomationExecutionPolicyTitle": "生产自动化执行策略",
    "dashboard.apiKeyAutomationExecutionPolicyBlocked":
      "自动创建生产 Key、调用 Provider 探测以及写入验收证据均已阻止。",
    "dashboard.apiKeyAutomationExecutionPolicyAuthorizationRequired":
      "自动化继续执行前，必须由人工针对具体环境和操作明确授权。",
    "dashboard.apiKeyAutomationExecutionPolicyRestrictedActions":
      "受限的自动化操作",
    "dashboard.apiKeyProductionReadinessReady": "可创建 Key",
    "dashboard.apiKeyProductionReadinessReviewRequired": "需要支持复核",
    "dashboard.apiKeyProductionReadinessCreateAllowed": "允许创建",
    "dashboard.apiKeyProductionReadinessModelsProbe": "模型探测",
    "dashboard.apiKeyProductionReadinessCloseout": "收尾状态",
    "dashboard.apiKeyProductionReadinessEvidence": "证据",
    "dashboard.apiKeyProductionReadinessProbeEvidence": "探测证据",
    "dashboard.apiKeyProductionReadinessFirstChatEvidence": "首次聊天证据",
    "dashboard.apiKeyProductionReadinessFirstChatUsagePresent":
      "已包含用量证据",
    "dashboard.apiKeyProductionReadinessFirstChatUsageMissing": "缺少用量证据",
    "dashboard.apiKeyProductionReadinessFirstChatDebitEvidence":
      "首次聊天扣费证据",
    "dashboard.apiKeyProductionReadinessFirstChatDebitReady": "扣费证据已就绪",
    "dashboard.apiKeyProductionReadinessFirstChatDebitMissing": "缺少扣费证据",
    "dashboard.apiKeyProductionReadinessFirstChatCost": "费用",
    "dashboard.apiKeyProductionReadinessFirstChatBalance": "余额",
    "dashboard.apiKeyProductionReadinessFirstChatUsageCostPresent":
      "已记录用量费用",
    "dashboard.apiKeyProductionReadinessFirstChatUsageCostMissing":
      "缺少用量费用",
    "dashboard.apiKeyProductionReadinessFirstChatBalancePresent":
      "已记录扣费后余额",
    "dashboard.apiKeyProductionReadinessFirstChatBalanceMissing":
      "缺少扣费后余额",
    "dashboard.apiKeyProductionReadinessFirstChatGenerationLink":
      "打开生成记录",
    "dashboard.apiKeyProductionReadinessFirstChatCreditsLink": "打开余额",
    "dashboard.apiKeyProductionReadinessFirstChatLedgerLink": "打开扣费流水",
    "dashboard.apiKeyProductionReadinessModelsProbePacket": "模型探测执行包",
    "dashboard.apiKeyProductionReadinessProbePacketTest": "测试请求",
    "dashboard.apiKeyProductionReadinessProbePacketSupport": "支持请求",
    "dashboard.apiKeyProductionReadinessNoBlockers": "无上线阻塞",
    "dashboard.apiKeyProductionReadinessPreflight": "生产预检",
    "dashboard.apiKeyProductionReadinessPreflightBlocked": "阻塞",
    "dashboard.apiKeyProductionReadinessPreflightPassed": "已通过",
    "dashboard.apiKeyProductionReadinessPreflightPending": "待执行",
    "dashboard.apiKeyProductionReadinessSubmitEvidence": "提交探测证据",
    "dashboard.apiKeyProductionReadinessSubmitEvidenceSubmitting":
      "正在提交证据...",
    "dashboard.apiKeyProductionReadinessSubmitEvidenceRequiresProbe":
      "请先成功运行 /v1/models 探测，再提交生产证据。",
    "dashboard.apiKeyProductionReadinessYes": "是",
    "dashboard.apiKeyProductionReadinessNo": "否",
    "dashboard.keySupportQueues": "Key 支持队列",
    "dashboard.keySupportQueuesBody":
      "来自计费 guardrails 的预算和限流风险会显示在这里，客服可直接进入 Key 控制项处理。",
    "dashboard.keySupportQueuesSummary":
      "OpenRouter 风格花费控制需要可排队的 Key 级风险、导出和支持报告。",
    "dashboard.keySupportQueueOpenFindings": "个待处理风险",
    "dashboard.keySupportQueueClear": "暂无 Key 风险",
    "dashboard.keySupportQueueBudget": "预算已耗尽",
    "dashboard.keySupportQueueBudgetBody":
      "这些 Key 已达到月花费上限，需要提高预算、重置或停用。",
    "dashboard.keySupportQueueMissingBudget": "缺少预算",
    "dashboard.keySupportQueueMissingBudgetBody":
      "活跃 Key 没有月预算；生产流量增长前应先设置预算。",
    "dashboard.keySupportQueueRate": "限流已耗尽",
    "dashboard.keySupportQueueRateBody":
      "这些 Key 在当前分钟窗口已没有剩余请求额度。",
    "dashboard.keyRiskStatus": "计费风险",
    "dashboard.keyRiskUsed": "已用",
    "dashboard.keyRiskRemaining": "剩余",
    "dashboard.keyRiskUnlimitedBudget": "预算不限额",
    "dashboard.keyRiskClear": "在保护范围内",
    "dashboard.keyRiskBudgetExhausted": "预算已耗尽",
    "dashboard.keyRiskRateLimitExhausted": "限流已耗尽",
    "dashboard.keyRiskMissingBudget": "缺少月预算",
    "dashboard.keyRiskDisabled": "Key 已禁用",
    "dashboard.keyRiskExpired": "Key 已过期",
    "dashboard.openGuardrails": "打开 guardrails",
    "dashboard.reviewBudgetQueue": "查看预算队列",
    "dashboard.reviewLimitQueue": "查看限流队列",
    "dashboard.resolve": "处理",
    "dashboard.queue": "队列",
    "dashboard.downloadCsv": "下载 CSV",
    "dashboard.supportReport": "支持报告",
    "dashboard.keyWorkspace": "Workspace",
    "dashboard.saveWorkspaceBudget": "保存 Workspace 预算",
    "dashboard.unlimitedWorkspaceBudget": "不限额",
    "dashboard.unassignedWorkspace": "未分配",
    "dashboard.workspaceBudgetBody":
      "Workspace 预算会进入计费 guardrails，覆盖该 Workspace 下所有 API Key。",
    "dashboard.workspaceMonthlyBudget": "Workspace 月预算",
    "dashboard.usage": "用量",
    "dashboard.credits": "余额",
    "dashboard.billingCredits": "账单余额",
    "dashboard.billingCreditsSubtitle":
      "查看钱包余额、充值、自动充值和首次请求扣费记录。",
    "dashboard.billingCreditsAccount": "个人账号",
    "dashboard.billingCreditsBuy": "购买账单余额",
    "dashboard.billingCreditsAdd": "充值账单余额",
    "dashboard.billingCreditsUseCrypto": "使用加密货币",
    "dashboard.billingCreditsViewUsage": "查看用量",
    "dashboard.billingCreditsRedeemPromo": "兑换优惠码",
    "dashboard.billingCreditsAutoTopUp": "自动充值",
    "dashboard.billingCreditsAutoTopUpEnable": "启用自动充值",
    "dashboard.billingCreditsAutoTopUpAmount": "每次充值 (USD)",
    "dashboard.billingCreditsSaving": "保存中...",
    "dashboard.billingCreditsSave": "保存",
    "dashboard.billingCreditsAutoTopUpHint":
      "如需余额不足时自动扣款，请同时添加支持离线扣款的银行卡。",
    "dashboard.billingCreditsRecentTransactions": "近期交易",
    "dashboard.billingCreditsEnterprisePrompt": "需要企业计费选项？",
    "dashboard.billingCreditsContactSales": "联系销售",
    "dashboard.billingCreditsNoTransactions": "暂无结果",
    "dashboard.billingCreditsPaymentMethodTitle": "添加付款方式",
    "dashboard.billingCreditsPaymentCard": "银行卡",
    "dashboard.billingCreditsCardNumber": "卡号",
    "dashboard.billingCreditsExpiry": "有效期",
    "dashboard.billingCreditsCountry": "国家或地区",
    "dashboard.billingCreditsStripeSetupTitle": "Stripe 托管支付方式设置",
    "dashboard.billingCreditsStripeSetupBody":
      "银行卡信息由 Stripe Checkout 收集。WheelRouter Dashboard 不渲染也不保存原始卡号。",
    "dashboard.billingCreditsSavePayment": "保存付款方式",
    "dashboard.billingCreditsInvoiceHint":
      "Stripe 确认设置后，回到这里启用自动充值并查看收据。",
    "dashboard.billing": "计费",
    "dashboard.billingOpsNav": "计费运维",
    "dashboard.billingOpsEyebrow": "支持可见性",
    "dashboard.billingOpsTitle": "当前账号的计费运维入口",
    "dashboard.billingOpsBody":
      "打开客服和财务排查当前账号所需的登录态计费入口，用于预算风险检查和对账。",
    "dashboard.billingOpsSnapshot": "快照摘要",
    "dashboard.billingOpsSnapshotRefreshed": "计费快照已刷新",
    "dashboard.billingOpsWallet": "当前钱包余额",
    "dashboard.billingOpsEscalation": "客服优先级",
    "dashboard.billingOpsWarnings": "Warning 告警",
    "dashboard.billingOpsWarningsBody": "排查快照里可轮询的计费风险。",
    "dashboard.billingOpsFollowUpWarningsBody":
      "需要客服跟进的告警 / 当前快照全部 warning 告警。",
    "dashboard.billingOpsGuardrailBlocks": "规则拦截",
    "dashboard.billingOpsGuardrailBlocksBody":
      "最近 30 天记录到 Activity 的预算、配额、限速和余额拦截。",
    "dashboard.billingOpsBlockedKeys": "拦截最多的 Key",
    "dashboard.billingOpsBlockedWorkspaces": "拦截最多的 Workspace",
    "dashboard.billingOpsNoBlocks": "当前窗口没有规则拦截。",
    "dashboard.billingOpsRecentGuardrailBlocks": "最近运行时规则拦截",
    "dashboard.billingOpsRecentGuardrailBlocksBody":
      "最近被拒绝的 generation，包含模型、供应商、Key、状态和证据链接。",
    "dashboard.billingOpsNoRecentBlocks": "当前窗口没有运行时规则拦截样本。",
    "dashboard.billingOpsRecentGuardrailModel": "模型",
    "dashboard.billingOpsRecentGuardrailProvider": "供应商",
    "dashboard.billingOpsRecentGuardrailStatus": "状态",
    "dashboard.billingOpsGuardrailGeneration": "Generation",
    "dashboard.billingOpsRuntimeGuardrailCopy": "复制工单交接",
    "dashboard.billingOpsRuntimeGuardrailCopied":
      "运行时规则拦截工单交接已复制。",
    "dashboard.billingOpsKeyRisk": "无限额 Key",
    "dashboard.billingOpsKeyRiskBody": "活跃无限额 Key / 全部 Key。",
    "dashboard.billingOpsBudgetBlockedKeys": "预算拦截 Key",
    "dashboard.billingOpsBudgetBlockedKeysBody":
      "当前因月度预算耗尽而停止流量的 Key。",
    "dashboard.billingOpsBudgetBlockedKeysListBody":
      "打开对应 Key 行，提高预算、迁移流量，或确认停用。",
    "dashboard.billingOpsNoBudgetBlockedKeys": "当前没有活跃 Key 被预算拦截。",
    "dashboard.billingOpsEvidence": "流水 / 收据",
    "dashboard.billingOpsEvidenceBody": "快照中包含的最近财务证据。",
    "dashboard.billingOpsReceiptEvidence": "收据证据",
    "dashboard.billingOpsReceiptEvidenceBody":
      "最近收据证据中需要客服复核的数量。",
    "dashboard.billingOpsReceiptQueues": "收据队列",
    "dashboard.billingOpsReceiptQueuesBody":
      "按证据状态或支持动作进入已过滤的收据处理队列。",
    "dashboard.billingOpsReceiptQueueCopy": "复制收据队列摘要",
    "dashboard.billingOpsReceiptQueueCopied": "收据队列摘要已复制。",
    "dashboard.billingOpsReceiptQueueCsv": "CSV",
    "dashboard.billingOpsReceiptQueueJson": "JSON",
    "dashboard.billingOpsReceiptQueueReport": "报告",
    "dashboard.billingOpsAutoTopUpPaymentBody":
      "离线恢复扣款使用的已保存支付方式状态。",
    "dashboard.billingOpsReportTitle": "复制客服报告",
    "dashboard.billingOpsReportBody":
      "基于当前计费快照生成紧凑交接信息，客服可以把钱包、用量、Key 风险、告警、流水、收据和后续链接直接贴进工单。",
    "dashboard.billingOpsReportCopy": "复制客服报告",
    "dashboard.billingOpsReportCopied": "客服报告已复制。",
    "dashboard.billingOpsReportCopyFailed": "复制失败。",
    "dashboard.billingOpsKeyRemediationTitle": "Key 修复 dry-run",
    "dashboard.billingOpsKeyRemediationBody":
      "执行前先复核运营审核包、证据链接，以及建议的预算或限流补丁，确认后再应用到高风险 Key。",
    "dashboard.billingOpsKeyRemediationEndpoint": "接口",
    "dashboard.billingOpsKeyRemediationPreview": "运行 dry-run 预览",
    "dashboard.billingOpsKeyRemediationPreviewLoading": "正在预览...",
    "dashboard.billingOpsKeyRemediationPreviewReady": "dry-run 预览已加载。",
    "dashboard.billingOpsKeyRemediationCopy": "复制修复 dry-run",
    "dashboard.billingOpsKeyRemediationCopied": "修复 dry-run 已复制。",
    "dashboard.billingOpsKeyRemediationCopyApply": "复制复核后应用命令",
    "dashboard.billingOpsKeyRemediationApplyCopied": "复核后应用命令已复制。",
    "dashboard.billingOpsKeyRemediationApprovalMissing":
      "复制应用命令前，请填写审批人和审批说明。",
    "dashboard.billingOpsKeyRemediationApplyNote":
      "复制的应用命令会包含 dry_run=false 和 operator_approval，复核后可通过服务端审批闸门。",
    "dashboard.billingOpsKeyRemediationApprovalHint":
      "任何真实应用都必须包含 reviewer、approved_at、approval_note 和 approved_patch_ids。",
    "dashboard.billingOpsKeyRemediationReviewHint":
      "预览结果会链接回每个匹配 Key 的复核 Key 控制项。",
    "dashboard.billingOpsKeyRemediationApprovalTitle": "运营审批包",
    "dashboard.billingOpsKeyRemediationApprovalBody":
      "复核 dry-run 结果后填写这些字段。复制出的应用命令会带上审批对象和所有已复核补丁 ID。",
    "dashboard.billingOpsKeyRemediationApprovalPatchIds": "已审批补丁 ID",
    "dashboard.billingOpsKeyRemediationApprovalStatus": "审批状态",
    "dashboard.billingOpsKeyRemediationApprovalReady": "可复制",
    "dashboard.billingOpsKeyRemediationApprovalIncomplete": "需要审批人和说明",
    "dashboard.billingOpsKeyRemediationApprovalReviewer": "审批人",
    "dashboard.billingOpsKeyRemediationApprovalReviewerPlaceholder":
      "support-operator@example.com",
    "dashboard.billingOpsKeyRemediationApprovalApprovedAt": "审批时间",
    "dashboard.billingOpsKeyRemediationApprovalNote": "审批说明",
    "dashboard.billingOpsKeyRemediationApprovalNotePlaceholder":
      "说明为什么这个预算或限流补丁可以安全应用。",
    "dashboard.billingOpsKeyRemediationRequested": "请求数",
    "dashboard.billingOpsKeyRemediationSkipped": "跳过数",
    "dashboard.billingOpsKeyRemediationDryRun": "Dry-run",
    "dashboard.billingOpsKeyRemediationBudget": "预算",
    "dashboard.billingOpsKeyRemediationRpm": "RPM",
    "dashboard.billingOpsKeyRemediationNoPatch": "没有可用补丁",
    "dashboard.billingOpsKeyRemediationReviewKey": "复核 Key 控制项",
    "dashboard.billingOpsKeyRemediationActivity": "Activity 证据",
    "dashboard.billingOpsKeyRemediationAudit": "审计证据",
    "dashboard.billingOpsKeyRemediationAuditEvidence": "应用审计证据",
    "dashboard.billingOpsKeyRemediationGuardrails": "Guardrails 队列",
    "dashboard.billingOpsKeyRemediationActivityQueue": "Activity 队列",
    "dashboard.billingOpsKeyRemediationSupportReport": "客服报告",
    "dashboard.billingOpsKeyRemediationPlan": "计划 JSON",
    "dashboard.billingOpsKeyRemediationNextInput": "自动任务下一步输入",
    "dashboard.billingOpsKeyRemediationNextInputPanel": "自动任务下一步输入",
    "dashboard.billingOpsKeyRemediationNextInputPanelBody":
      "给下一次 15 分钟任务窗口直接消费的机器可读任务包，重点是推进商业化修复闭环，而不是只列清单。",
    "dashboard.billingOpsKeyRemediationWorkMode": "工作模式",
    "dashboard.billingOpsKeyRemediationMinimumItems": "最低事项数",
    "dashboard.billingOpsKeyRemediationPriority": "优先级",
    "dashboard.billingOpsKeyRemediationNextEntrypoint": "下一步入口",
    "dashboard.billingOpsKeyRemediationCopyNextInput": "复制下一步输入 JSON",
    "dashboard.billingOpsKeyRemediationNextInputCopied":
      "自动任务下一步输入已复制。",
    "dashboard.billingOpsKeyRemediationAuditHistoryTitle": "最近应用证据",
    "dashboard.billingOpsKeyRemediationAuditHistoryBody":
      "下一轮自动任务选择新补丁前，先加载最新 Key 修复应用审计事件。",
    "dashboard.billingOpsKeyRemediationAuditHistoryLoad": "加载应用证据",
    "dashboard.billingOpsKeyRemediationAuditHistoryLoading": "正在加载...",
    "dashboard.billingOpsKeyRemediationAuditHistoryApi": "审计 API",
    "dashboard.billingOpsKeyRemediationAuditHistoryCopyNextInput":
      "复制审计下一步输入",
    "dashboard.billingOpsKeyRemediationAuditEvidenceLoaded":
      "应用审计证据已加载。",
    "dashboard.billingOpsKeyRemediationAuditNextInputCopied":
      "审计下一步输入已复制。",
    "dashboard.billingOpsKeyRemediationAuditReturned": "返回数",
    "dashboard.billingOpsKeyRemediationAuditTotal": "应用事件总数",
    "dashboard.billingOpsKeyRemediationReceiptApproved": "已审批回执",
    "dashboard.billingOpsKeyRemediationReceiptMissing": "缺失审批回执",
    "dashboard.billingOpsKeyRemediationReceiptPatchIds": "已审批补丁 ID",
    "dashboard.billingOpsKeyRemediationReceiptAppliedControls": "已应用控制项",
    "dashboard.billingOpsKeyRemediationAuditHistoryEmpty": "暂无应用事件",
    "dashboard.billingOpsKeyRemediationAuditHistoryEmptyBody":
      "dry-run 复核通过后执行应用，再重新加载这里查看证据。",
    "dashboard.billingOpsKeyAutomationManifest": "自动任务清单",
    "dashboard.billingOpsKeyAutomationRunbook": "自动任务 Runbook",
    "dashboard.billingOpsKeyTicketDraft": "工单草稿",
    "dashboard.billingOpsKeyAutomationHandoffCopy": "复制 Key 自动任务交接",
    "dashboard.billingOpsKeyAutomationHandoffCopied":
      "Key 自动任务交接已复制。",
    "dashboard.billingOpsKeyRemediationPrefill": "填入控制项",
    "dashboard.billingOpsKeyRemediationPrefilled":
      "补丁值已填入本地表单。复核对应 Key 行后，点击 Save controls 才会应用。",
    "dashboard.billingOpsKeyRemediationPrefillAll": "批量填入补丁",
    "dashboard.billingOpsKeyRemediationPrefilledAll":
      "所有可用 dry-run 补丁值已填入本地表单。复核每个高亮 Key 行后，点击 Save controls 才会应用。",
    "dashboard.billingOpsKeyRemediationPendingTitle": "待保存修复补丁",
    "dashboard.billingOpsKeyRemediationPendingBody":
      "dry-run 值已填入这一行，但还没有保存。",
    "dashboard.billingOpsFollowUpReasons": "跟进原因",
    "dashboard.billingOpsFollowUpReasonsBody":
      "按原因 code 汇总需要客服跟进的告警，并提供已过滤的队列链接。",
    "dashboard.billingOpsNoFollowUpReasons":
      "当前快照没有需要客服跟进的原因 code。",
    "dashboard.billingOpsSupportActions": "支持动作",
    "dashboard.billingOpsSupportActionsBody":
      "按机器可读动作汇总需要客服跟进的告警，方便直接进入处理队列。",
    "dashboard.billingOpsNoSupportActions":
      "当前快照没有需要客服跟进的支持动作。",
    "dashboard.billingOpsPaidUsageQueues": "付费使用队列",
    "dashboard.billingOpsPaidUsageQueuesBody":
      "固定展示三类会阻止付费充值或离线恢复的 paid usage 阻塞，便于用户和客服进入同一组处理入口。",
    "dashboard.billingOpsPaidUsageActiveQueue": "当前付费使用队列",
    "dashboard.billingOpsPaidUsageActiveQueueBody":
      "当前快照已按一个 paid usage 阻塞过滤，可沿用这些链接继续处理同一队列。",
    "dashboard.billingOpsPaidUsageAllQueues": "全部付费使用队列",
    "dashboard.billingOpsPaidUsageAllQueuesBody":
      "当前未选择 paid usage 动作过滤；这里汇总全部付费使用支持队列。",
    "dashboard.billingOpsPaidUsageQueueAction": "动作",
    "dashboard.billingOpsPaidUsageQueueCount": "未处理告警",
    "dashboard.billingOpsPaidUsageQueueReason": "原因",
    "dashboard.billingOpsPaidUsageConfigureStripe": "Stripe checkout 配置",
    "dashboard.billingOpsPaidUsageConfigureStripeBody":
      "当当前环境未配置 Stripe Checkout、无法启动付费充值时使用。",
    "dashboard.billingOpsPaidUsageCustomer": "Stripe customer 创建",
    "dashboard.billingOpsPaidUsageCustomerBody":
      "当当前账号仍需要通过 checkout 或充值创建 Stripe customer 记录时使用。",
    "dashboard.billingOpsPaidUsagePaymentMethod": "支付方式设置",
    "dashboard.billingOpsPaidUsagePaymentMethodBody":
      "当当前账号没有保存的 Stripe 支付方式、无法依赖付费使用恢复时使用。",
    "dashboard.billingSupportAction.configure_auto_top_up": "配置自动充值",
    "dashboard.billingSupportAction.configure_stripe": "检查 Stripe 配置",
    "dashboard.billingSupportAction.monitor_balance": "查看钱包余额",
    "dashboard.billingSupportAction.retry_auto_top_up": "重试自动充值",
    "dashboard.billingSupportAction.review_billing_guardrails": "查看花费保护",
    "dashboard.billingSupportAction.review_budget": "检查预算",
    "dashboard.billingSupportAction.review_guardrail_activity":
      "查看规则拦截活动",
    "dashboard.billingSupportAction.review_limit": "检查限额",
    "dashboard.billingSupportAction.review_payment_failure": "检查支付方式",
    "dashboard.billingSupportAction.review_paid_usage_support_queues":
      "查看付费使用队列",
    "dashboard.billingSupportAction.review_recent_top_up": "查看最近充值",
    "dashboard.billingSupportAction.setup_payment_method": "设置支付方式",
    "dashboard.billingSupportAction.top_up_credits": "充值余额",
    "dashboard.billingOpsNextActions": "下一步动作",
    "dashboard.billingOpsNextActionsBody":
      "基于当前计费告警快照生成的优先客服处理动作。",
    "dashboard.billingOpsAlertQueue": "处理队列",
    "dashboard.billingOpsAlertQueueBody":
      "排查快照里的最新 warning 告警，并直接链接到受影响的控制入口。",
    "dashboard.billingOpsAlertQueueCount": "需跟进 / warning",
    "dashboard.billingOpsAlertQueuePageInfo": "队列页",
    "dashboard.billingOpsAlertQueueCopy": "复制队列摘要",
    "dashboard.billingOpsAlertQueueCopied": "队列摘要已复制。",
    "dashboard.billingOpsAlertQueueCsv": "下载 CSV",
    "dashboard.billingOpsAlertQueuePrevious": "上一页",
    "dashboard.billingOpsAlertQueueNext": "下一页",
    "dashboard.billingOpsNoAlerts": "当前排查快照没有 warning 告警。",
    "dashboard.billingOpsAlertAction": "处理动作",
    "dashboard.billingOpsAlertOpen": "打开",
    "dashboard.billingOpsAlertApi": "API",
    "dashboard.billingOpsAlertActivity": "活动",
    "dashboard.billingOpsConsole": "计费控制台",
    "dashboard.billingOpsConsoleBody":
      "查看钱包余额、充值控制、收据、花费保护、成本归因和导出筛选。",
    "dashboard.billingOpsConsoleLabel": "控制台",
    "dashboard.billingOpsInvestigation": "排查快照 API",
    "dashboard.billingOpsInvestigationBody":
      "打开单个账号快照，包含钱包状态、warning 告警、Key 风险、最近流水和收据。",
    "dashboard.billingOpsInvestigationLabel": "快照",
    "dashboard.billingOpsFollowUp": "跟进队列",
    "dashboard.billingOpsFollowUpBody":
      "打开只包含需要客服跟进账号的计费排查快照。",
    "dashboard.billingOpsFollowUpLabel": "队列",
    "dashboard.billingOpsInvestigationReport": "排查报告",
    "dashboard.billingOpsInvestigationReportBody":
      "下载当前计费跟进队列的 Markdown 工单报告。",
    "dashboard.billingOpsInvestigationReportLabel": "Markdown",
    "dashboard.billingOpsLedger": "Ledger API",
    "dashboard.billingOpsLedgerBody":
      "按分页、类型、账期窗口和 Stripe 引用查看影响钱包余额的流水事件。",
    "dashboard.billingOpsLedgerLabel": "流水",
    "dashboard.billingOpsLedgerCsv": "Ledger CSV",
    "dashboard.billingOpsLedgerCsvBody":
      "把影响钱包余额的流水事件下载成适合表格处理的 CSV 附件。",
    "dashboard.billingOpsLedgerCsvLabel": "CSV",
    "dashboard.billingOpsLedgerReport": "Ledger 报告",
    "dashboard.billingOpsLedgerReportBody":
      "打开覆盖流水、收据和支持动作对账的 Markdown 交接报告。",
    "dashboard.billingOpsLedgerReportLabel": "Markdown",
    "dashboard.billingOpsReceipts": "收据 API",
    "dashboard.billingOpsReceiptsBody":
      "查看由钱包流水生成的客户收据和 invoice 引用。",
    "dashboard.billingOpsReceiptsLabel": "收据",
    "dashboard.billingOpsReceiptsCsv": "收据 CSV",
    "dashboard.billingOpsReceiptsCsvBody":
      "把收据和 invoice 历史下载成适合表格处理的 CSV 附件。",
    "dashboard.billingOpsReceiptsCsvLabel": "CSV",
    "dashboard.billingOpsReceiptsReport": "收据报告",
    "dashboard.billingOpsReceiptsReportBody":
      "打开聚焦收据证据和对账动作的 Markdown 交接报告。",
    "dashboard.billingOpsReceiptsReportLabel": "Markdown",
    "dashboard.billingOpsGuardrails": "Guardrails API",
    "dashboard.billingOpsGuardrailsBody":
      "检查低余额、自动充值、钱包可用天数、API Key 预算和单 Key 限额风险。",
    "dashboard.billingOpsGuardrailsLabel": "风险",
    "dashboard.billingOpsAlerts": "Alerts API",
    "dashboard.billingOpsAlertsBody":
      "读取可轮询的 warning/info 告警，供客服队列和后续通知任务使用。",
    "dashboard.billingOpsAlertsLabel": "告警",
    "dashboard.billingOpsAlertsCsv": "告警 CSV",
    "dashboard.billingOpsAlertsCsvBody":
      "把当前 warning 跟进告警队列下载成适合表格处理的 CSV 附件。",
    "dashboard.billingOpsAlertsCsvLabel": "CSV",
    "dashboard.billingOpsAlertsReport": "告警报告",
    "dashboard.billingOpsAlertsReportBody":
      "打开 warning 跟进告警的 Markdown 交接报告，并保留支持动作筛选。",
    "dashboard.billingOpsAlertsReportLabel": "Markdown",
    "dashboard.billingOpsExport": "计费导出",
    "dashboard.billingOpsExportBody":
      "按流水类型和账期下载 JSON 计费导出，用于财务对账。",
    "dashboard.billingOpsExportLabel": "导出",
    "dashboard.billingOpsExportCsv": "计费 CSV 导出",
    "dashboard.billingOpsExportCsvBody":
      "把完整钱包 ledger 下载成适合表格处理的 CSV，用于财务对账。",
    "dashboard.billingOpsExportCsvLabel": "CSV",
    "dashboard.billingCheckoutRecoveryBody":
      "如果 Checkout 无法启动，可以直接用这里的状态、收据和 ledger 链接排查计费配置。",
    "dashboard.topModels": "热门模型",
    "dashboard.presetsTitle": "可复用请求预设",
    "dashboard.presetsBody":
      "查看通过 OpenRouter 兼容管理 API 创建的预设。预设只保存安全的可复用设置和系统指令，不保存一次性用户消息。",
    "dashboard.presetsEmpty":
      "还没有预设。可以在 Docs 或 Examples 中用管理权限 API Key 创建。",
    "dashboard.presetConfigFields": "配置字段",
    "dashboard.presetNoConfigFields": "没有保存可复用配置字段",
    "dashboard.presetStatusFilter": "状态",
    "dashboard.presetStatusAll": "全部",
    "dashboard.presetStatusActive": "启用",
    "dashboard.presetStatusDisabled": "禁用",
    "dashboard.presetStatusArchived": "归档",
    "dashboard.presetSearch": "搜索",
    "dashboard.presetSearchPlaceholder": "名称或 slug",
    "dashboard.presetSaveButton": "保存预设",
    "dashboard.presetSlugRequired": "请为该预设填写名称或 slug。",
    "dashboard.presetCreateFailed": "无法创建预设，请重试。",
    "dashboard.saving": "保存中…",
    "dashboard.cancel": "取消",
    "dashboard.selectPreset": "选择预设",
    "dashboard.selectVisiblePresets": "选择本页",
    "dashboard.clearPresetSelection": "清空选择",
    "dashboard.archiveSelectedPresets": "归档选中",
    "dashboard.presetVersionHistory": "版本历史",
    "dashboard.presetCurrentVersion": "当前",
    "dashboard.presetDetails": "详情",
    "dashboard.presetDetailBody":
      "检查这个预设保存的可复用配置和不可变版本历史。",
    "dashboard.presetMakeCurrent": "设为当前",
    "dashboard.presetNoSystemPrompt": "没有保存可复用系统提示词。",
    "dashboard.presetSystemPrompt": "可复用系统提示词",
    "dashboard.presetVersionsTitle": "已保存版本",
    "dashboard.presetVersionsBody":
      "版本是通过兼容的预设管理请求创建的追加式快照。",
    "dashboard.presetAuditTitle": "审计记录",
    "dashboard.presetAuditBody":
      "这个预设最近的生命周期事件，包括 API Key 创建的版本和控制台变更。",
    "dashboard.presetAuditPaged":
      "审计记录按页加载，长期运行的预设也能快速查看。",
    "dashboard.presetAuditActionFilter": "事件",
    "dashboard.presetAuditEmpty": "还没有审计记录。",
    "dashboard.loadMoreAuditEvents": "加载更多审计记录",
    "dashboard.archivePreset": "归档",
    "dashboard.disablePreset": "禁用",
    "dashboard.enablePreset": "启用",
    "dashboard.updated": "更新于",
    "dashboard.loading": "加载中",
    "dashboard.search": "搜索",
    "dashboard.nextPage": "下一页",
    "dashboard.previousPage": "上一页",
    "dashboard.signedInAs": "当前登录",
    "dashboard.gatewayCatalog": "网关模型目录",
    "dashboard.modelDiscoveryBody":
      "搜索 OpenRouter 风格模型元数据，比较价格和上下文，并把选中的模型带入 Playground 或新的 API Key。",
    "dashboard.modelDiscoverySearch": "搜索模型",
    "dashboard.modelDiscoverySearchPlaceholder": "搜索模型、服务商、参数...",
    "dashboard.modelDiscoveryProvider": "服务商",
    "dashboard.modelDiscoveryAllProviders": "全部服务商",
    "dashboard.modelDiscoveryCapability": "能力",
    "dashboard.modelDiscoveryAllCapabilities": "全部能力",
    "dashboard.modelDiscoveryMaxOutputPrice": "最高输出价格",
    "dashboard.modelDiscoveryMaxOutputPricePlaceholder": "最高输出 $/M",
    "dashboard.modelDiscoveryMinContext": "最小上下文",
    "dashboard.modelDiscoveryMinContextPlaceholder": "最小上下文 token",
    "dashboard.modelDiscoveryMatches": "匹配",
    "dashboard.modelDiscoveryProviders": "服务商",
    "dashboard.modelDiscoveryCheapestOutput": "最低输出价",
    "dashboard.modelDiscoveryLargestContext": "最大上下文",
    "dashboard.modelDiscoveryNoMatches": "没有匹配模型",
    "dashboard.modelDiscoverySelected": "已选模型",
    "dashboard.modelDiscoveryInput": "输入",
    "dashboard.modelDiscoveryOutput": "输出",
    "dashboard.modelDiscoveryContext": "上下文",
    "dashboard.modelDiscoveryFallback": "回退",
    "dashboard.modelDiscoveryOpenPlayground": "打开 Playground",
    "dashboard.modelDiscoveryDetails": "模型详情",
    "dashboard.modelDiscoveryUseForKey": "用于新 Key",
    "dashboard.modelDiscoverySelect": "选择",
    "dashboard.modelDiscoveryNoExtraParameters": "无额外参数",
    "dashboard.multiModelQuickstartEyebrow": "首批模型选择",
    "dashboard.multiModelQuickstartTitle": "用限定模型的 Key 试跑",
    "dashboard.multiModelQuickstartBody":
      "选择一个模型，创建只允许该模型的 Key，然后打开 Playground 运行准备好的请求。",
    "dashboard.multiModelQuickstartCreateKey": "创建限定模型 Key",
    "dashboard.multiModelQuickstartOpenPlayground": "打开 Playground",
    "dashboard.multiModelQuickstartCopyRequest": "复制请求体",
    "dashboard.multiModelQuickstartCopied": "已复制请求体：",
    "dashboard.multiModelQuickstartCopyFailed": "无法复制请求体。",
    "dashboard.multiModelQuickstartScopedKeyNotice":
      "已选择限定模型 Key 流程：",
    "dashboard.scopeRepairRetryVerificationEyebrow": "Key 范围修复重试",
    "dashboard.scopeRepairRetryVerificationTitle":
      "验证修复后的 Key 可在 Playground 使用",
    "dashboard.scopeRepairRetryVerificationBody":
      "当 model_not_allowed 恢复完成后，回到 Playground 运行同一个模型，并复制带有 scope repair 来源证据的首跑支持交接包。",
    "dashboard.scopeRepairRetryVerificationHref": "返回链接",
    "dashboard.scopeRepairRetryVerificationCopy": "复制对象",
    "dashboard.scopeRepairRetryVerificationSelectors": "必需选择器",
    "dashboard.scopeRepairRetryVerificationFields": "必需证据字段",
    "dashboard.secondModelSuccessVerificationEyebrow": "第二模型契约",
    "dashboard.secondModelSuccessVerificationTitle": "验证多模型成功",
    "dashboard.secondModelSuccessVerificationBody":
      "下一模型 scoped key 打开 Playground 后，成功 handoff 必须标记 source.second_model_handoff，并返回精确的用量与 Billing 证据链接。",
    "dashboard.secondModelSuccessVerificationHref": "Playground 交接链接",
    "dashboard.secondModelSuccessVerificationCopy": "复制对象",
    "dashboard.secondModelSuccessVerificationDashboardSelectors":
      "必需 Dashboard 选择器",
    "dashboard.secondModelSuccessVerificationPlaygroundSelectors":
      "必需 Playground 选择器",
    "dashboard.secondModelSuccessVerificationFields": "必需证据字段",
    "dashboard.playgroundFirstSuccessEyebrow": "最近一次 Playground 成功",
    "dashboard.playgroundFirstSuccessTitle": "模型请求已经跑通",
    "dashboard.playgroundFirstSuccessBody":
      "这条本地浏览器记录会在 Playground 成功返回 /v1/chat/completions 后写入，不保存 API key 或原始 prompt。",
    "dashboard.chatFirstSuccessEyebrow": "最近一次 Chat 成功",
    "dashboard.chatFirstSuccessTitle": "Chat 已经在使用你的网关 Key",
    "dashboard.chatFirstSuccessBody":
      "这条浏览器记录会在 Chat 使用 WheelRouter 平台 Key 成功返回 /v1/chat/completions 后写入。证据包不会保存 Key 或原始 prompt。",
    "dashboard.chatFirstSuccessModel": "模型",
    "dashboard.chatFirstSuccessResponse": "响应记录",
    "dashboard.chatFirstSuccessUsage": "用量",
    "dashboard.chatFirstSuccessUsagePresent": "已包含用量",
    "dashboard.chatFirstSuccessUsagePending": "等待用量",
    "dashboard.chatFirstSuccessSavedAt": "保存时间",
    "dashboard.chatFirstSuccessOpenPlayground": "打开 Playground",
    "dashboard.chatFirstSuccessOpenChat": "打开 Chat",
    "dashboard.chatFirstSuccessCopyEvidence": "复制 Chat 证据",
    "dashboard.chatFirstSuccessEvidenceCopied": "Chat 首次成功证据已复制",
    "dashboard.chatFirstSuccessEvidenceCopyFailed": "无法复制 Chat 证据",
    "dashboard.chatFirstSuccessCopyMissing": "还没有 Chat 首次成功证据",
    "dashboard.playgroundFirstSuccessModel": "模型",
    "dashboard.playgroundFirstSuccessGeneration": "生成记录",
    "dashboard.playgroundFirstSuccessProvider": "服务商",
    "dashboard.playgroundFirstSuccessSource": "来源",
    "dashboard.playgroundFirstSuccessFirstRun": "首次运行",
    "dashboard.playgroundFirstSuccessSecondModel": "第二模型冒烟",
    "dashboard.playgroundFirstSuccessScopeRepair": "Key 范围修复后重试",
    "dashboard.playgroundFirstSuccessCost": "预估成本",
    "dashboard.playgroundFirstSuccessSavedAt": "保存时间",
    "dashboard.playgroundFirstSuccessOpenActivity": "打开用量",
    "dashboard.playgroundFirstSuccessOpenCredits": "打开 Credits",
    "dashboard.playgroundFirstSuccessOpenKeys": "打开 API Keys",
    "dashboard.playgroundFirstSuccessVerificationEyebrow": "成功后检查",
    "dashboard.playgroundFirstSuccessUsageVerified": "已找到用量记录",
    "dashboard.playgroundFirstSuccessUsagePending": "等待用量记录",
    "dashboard.playgroundFirstSuccessUsageVerifiedBody":
      "Dashboard 已把这次 Playground 生成记录匹配到服务端用量事件，浏览器成功后也可以继续审计。",
    "dashboard.playgroundFirstSuccessUsagePendingBody":
      "请重新运行一次请求，或在本地服务写入用量后刷新。支持链接会继续保留，便于复核。",
    "dashboard.playgroundFirstSuccessUsageStatus": "用量",
    "dashboard.playgroundFirstSuccessLedgerStatus": "Credits",
    "dashboard.playgroundFirstSuccessNextStep": "下一步",
    "dashboard.playgroundFirstSuccessUsageNeedsRefresh": "尚无匹配用量行",
    "dashboard.playgroundFirstSuccessLedgerReview": "复核钱包流水",
    "dashboard.playgroundFirstSuccessNextStepExplore": "尝试其他模型",
    "dashboard.playgroundFirstSuccessNextStepRun": "从 Playground 运行",
    "dashboard.playgroundFirstSuccessNextActionsEyebrow": "继续使用",
    "dashboard.playgroundFirstSuccessNextActionsTitle":
      "首次成功后继续使用网关",
    "dashboard.playgroundFirstSuccessNextActionsBody":
      "复制生成记录用于支持排查，继续测试同一个模型，或切到下一个推荐模型并创建 scoped key。",
    "dashboard.playgroundFirstSuccessNextActionsSingleModelBody":
      "复制生成记录用于支持排查，继续测试同一个模型，或先调整 API key 再运行下一次请求。",
    "dashboard.playgroundFirstSuccessCopyGeneration": "复制生成记录",
    "dashboard.playgroundFirstSuccessCopyGenerationMissing":
      "暂时没有可复制的生成记录。",
    "dashboard.playgroundFirstSuccessGenerationCopied": "已复制生成记录",
    "dashboard.playgroundFirstSuccessGenerationCopyFailed":
      "无法复制生成记录。",
    "dashboard.playgroundFirstSuccessContinuePlayground": "继续打开 Playground",
    "dashboard.playgroundFirstSuccessTryNextModel": "尝试下一个模型",
    "dashboard.playgroundFirstSuccessCreateNextScopedKey": "创建 scoped key",
    "dashboard.playgroundFirstSuccessCopyNextPreflight": "复制下一模型计划",
    "dashboard.playgroundFirstSuccessNextPreflightCopied":
      "已复制下一模型预检。",
    "dashboard.playgroundFirstSuccessNextPreflightCopyFailed":
      "无法复制下一模型预检。",
    "dashboard.playgroundFirstSuccessNextReadinessModel": "下一个模型",
    "dashboard.playgroundFirstSuccessNextReadinessCost": "预估运行成本",
    "dashboard.playgroundFirstSuccessNextReadinessKey": "Key 范围",
    "dashboard.playgroundFirstSuccessNextReadinessUnknown": "推荐模型",
    "dashboard.playgroundFirstSuccessNextReadinessCostUnknown": "暂无价格信息",
    "dashboard.playgroundFirstSuccessNextReadinessWalletCovers":
      "钱包可覆盖这次冒烟",
    "dashboard.playgroundFirstSuccessNextReadinessWalletLow": "重试前请先充值",
    "dashboard.playgroundFirstSuccessNextReadinessKeyAllowed":
      "已有 active key 允许",
    "dashboard.playgroundFirstSuccessNextReadinessCreateScoped":
      "尝试此模型前先创建 scoped key",
    "dashboard.playgroundFirstSuccessNextReadinessNoActiveKey":
      "尝试此模型前先创建 API key",
    "dashboard.playgroundFirstSuccessNextReadinessSingleModel":
      "继续当前模型，或调整 key 范围",
    "dashboard.multiModelReadinessEyebrow": "多模型就绪度",
    "dashboard.multiModelReadinessNoModelTitle": "尚未验证模型",
    "dashboard.multiModelReadinessNoModelBody":
      "先创建 Key 并运行第一次 Playground 请求，再开始比较模型。",
    "dashboard.multiModelReadinessSinglePendingTitle":
      "首个模型正在等待用量证据",
    "dashboard.multiModelReadinessSinglePendingBody":
      "浏览器成功记录已经存在，但 Dashboard 还没有匹配到这次生成的服务端用量。",
    "dashboard.multiModelReadinessSingleBillingPendingTitle":
      "首个模型已找到用量，Billing 证据待核对",
    "dashboard.multiModelReadinessSingleBillingPendingBody":
      "用量记录已可见。请先复核 Credits 流水，再把首个模型视为完整计费证据。",
    "dashboard.multiModelReadinessSingleVerifiedTitle": "一个模型已完整验证",
    "dashboard.multiModelReadinessSingleVerifiedBody":
      "首个模型已有浏览器成功、用量记录和钱包流水证据。准备好后可以尝试下一个 scoped 模型。",
    "dashboard.multiModelReadinessSecondPendingTitle":
      "第二模型已在浏览器跑通，用量待匹配",
    "dashboard.multiModelReadinessSecondPendingBody":
      "第二模型交接已本地成功。服务端写入匹配用量后刷新即可确认。",
    "dashboard.multiModelReadinessSecondBillingPendingTitle":
      "两个模型都有用量，Billing 证据待核对",
    "dashboard.multiModelReadinessSecondBillingPendingBody":
      "第二模型已有匹配用量。请复核 Credits 流水，再标记多模型闭环完成。",
    "dashboard.multiModelReadinessMultiVerifiedTitle": "两个模型已验证",
    "dashboard.multiModelReadinessMultiVerifiedBody":
      "网关已经证明多模型使用闭环：浏览器成功、用量记录和钱包证据都已就绪。",
    "dashboard.multiModelReadinessVerifiedModels": "已验证模型",
    "dashboard.multiModelReadinessModelTarget": "个模型目标",
    "dashboard.multiModelReadinessLatestSource": "最近来源",
    "dashboard.multiModelReadinessEvidence": "证据",
    "dashboard.multiModelReadinessUsageAndLedger": "用量 + 流水",
    "dashboard.multiModelReadinessUsageOnly": "已有用量，流水待确认",
    "dashboard.multiModelReadinessUsagePending": "等待用量",
    "dashboard.multiModelReadinessCopySupportHandoff": "复制支持交接包",
    "dashboard.multiModelReadinessSupportHandoffCopied":
      "已复制多模型就绪度支持交接包。",
    "dashboard.multiModelReadinessSupportHandoffCopyFailed":
      "无法复制多模型就绪度支持交接包。",
    "dashboard.playgroundSecondModelSuccessEyebrow": "第二模型已验证",
    "dashboard.playgroundSecondModelSuccessTitle": "这个 Key 已跑通多个模型",
    "dashboard.playgroundSecondModelSuccessBody":
      "最近一次 Playground 成功来自第二模型交接。可通过用量和 Credits 链接确认请求记录与钱包证据。",
    "dashboard.playgroundSecondModelSuccessModel": "第二模型",
    "dashboard.playgroundSecondModelSuccessEvidence": "证据",
    "dashboard.playgroundSecondModelSuccessUsageMatched": "已匹配用量记录",
    "dashboard.playgroundSecondModelSuccessUsagePending": "等待匹配用量记录",
    "dashboard.providerHealth": "24 小时健康状态",
    "dashboard.providerRuntimeSettingsBody":
      "当 Chat 报服务商运行时错误时，在这里核对服务端 provider env、模型列表预检、BYOK 凭据库状态和重试路径，全程不暴露原始密钥。",
    "dashboard.providerRuntimeProviders": "服务商",
    "dashboard.providerRuntimeProvidersBody": "网关模型目录里的服务商数量",
    "dashboard.providerRuntimeTraffic": "近期流量",
    "dashboard.providerRuntimeTrafficBody": "近 24 小时有账号流量的服务商",
    "dashboard.providerRuntimeByok": "BYOK Key",
    "dashboard.providerRuntimeByokBody": "凭据库里 active 的服务商凭据",
    "dashboard.providerRuntimeBlocked": "需检查",
    "dashboard.providerRuntimeBlockedBody":
      "24 小时健康状态为 degraded 或 slow 的服务商",
    "dashboard.providerChannelOperatorEyebrow": "通道运维",
    "dashboard.providerChannelOperatorTitle": "服务商通道控制器",
    "dashboard.providerChannelOperatorBody":
      "查看通道健康状态、路由优先级、权重和可用性，且不会暴露服务商凭据。",
    "dashboard.providerChannelOperatorAccessNote":
      "访问需要此账号拥有有效的管理密钥；此处不会要求输入或显示密钥。",
    "dashboard.providerChannelLoading": "正在加载服务商通道…",
    "dashboard.providerChannelLoadFailed": "无法加载服务商通道。",
    "dashboard.providerChannelRetry": "重试",
    "dashboard.providerChannelUpdateFailed": "无法更新服务商通道。",
    "dashboard.providerChannelUpdateSucceeded": "服务商通道已更新。",
    "dashboard.providerChannelActions": "操作",
    "dashboard.providerChannelChannel": "通道",
    "dashboard.providerChannelCredentialConfigured": "已配置",
    "dashboard.providerChannelCredentialMissing": "缺失",
    "dashboard.providerChannelCredentials": "凭据",
    "dashboard.providerChannelDataPolicy": "数据策略",
    "dashboard.providerChannelDisable": "停用",
    "dashboard.providerChannelDisabled": "已停用",
    "dashboard.providerChannelDegraded": "性能下降",
    "dashboard.providerChannelEmpty": "尚未配置服务商通道。",
    "dashboard.providerChannelEnable": "启用",
    "dashboard.providerChannelEnabled": "已启用",
    "dashboard.providerChannelFailures": "次失败",
    "dashboard.providerChannelFeatures": "能力",
    "dashboard.providerChannelHealth": "健康状态",
    "dashboard.providerChannelPriority": "优先级",
    "dashboard.providerChannelRecoveryDue": "恢复探测已到期",
    "dashboard.providerChannelRecoveryNotRequired": "无需恢复探测",
    "dashboard.providerChannelRecoveryScheduled": "恢复探测计划时间",
    "dashboard.providerChannelSaveRouting": "保存路由",
    "dashboard.providerChannelStreaming": "流式输出",
    "dashboard.providerChannelStructuredOutputs": "结构化输出",
    "dashboard.providerChannelTableLabel": "服务商通道运维",
    "dashboard.providerChannelTools": "工具调用",
    "dashboard.providerChannelWeight": "权重",
    "dashboard.providerRuntimeChecklistEyebrow": "Chat 修复目标",
    "dashboard.providerRuntimeChecklistTitle": "服务商运行时设置清单",
    "dashboard.providerRuntimeChecklistBody":
      "Chat 浏览器里使用 WheelRouter 平台 Key；实际调用模型时使用服务端服务商凭据。真实 OpenAI 或服务商 token 应配置在运行时环境里，不要粘到 Chat 的 Key 输入框。",
    "dashboard.providerRuntimeChecklistEnv": "配置 provider env",
    "dashboard.providerRuntimeChecklistEnvBody":
      "在服务端环境或部署设置里配置下方列出的 *_API_KEY，以及可选的 *_BASE_URL。",
    "dashboard.providerRuntimeChecklistPreflight": "运行模型列表预检",
    "dashboard.providerRuntimeChecklistPreflightBody":
      "打开对应服务商和模型的预检链接，核对凭据、base URL、延迟、HTTP 状态和 blocker code。",
    "dashboard.providerRuntimeChecklistRetry": "回到 Chat 重试",
    "dashboard.providerRuntimeChecklistRetryBody":
      "服务商运行时 ready 后，回到 Chat，用 WheelRouter 的 sk-agw 平台 Key 重试同一个首次请求。",
    "dashboard.providerRuntimeModels": "个模型",
    "dashboard.providerRuntimeRequests": "次请求",
    "dashboard.providerRuntimeErrors": "个错误",
    "dashboard.providerRuntimeKeyEnv": "Key 环境变量",
    "dashboard.providerRuntimeBaseUrl": "Base URL",
    "dashboard.providerRuntimeByokVault": "BYOK 凭据库",
    "dashboard.providerRuntimeSampleModel": "预检模型",
    "dashboard.providerRuntimeOpenPreflight": "打开预检",
    "dashboard.providerRuntimeOpenPlayground": "打开 Playground",
    "dashboard.topModels30d": "近 30 天热门模型",
    "dashboard.recentRequests": "最近请求",
    "dashboard.exportCsv": "导出 CSV",
    "dashboard.createKey": "创建 Key",
    "dashboard.createKeyCreating": "正在创建...",
    "dashboard.apiKeyGetStartedBody":
      "在这里创建平台 Key。创建成功后会一次性显示 sk-agw 密钥，然后把它粘到 Chat 或 Playground 使用。",
    "dashboard.apiKeyGetStartedAction": "获取 API Key",
    "dashboard.apiKeyGetStartedNotice":
      "这里就是 API Key 创建表单。先创建 Key，复制一次性 sk-agw 密钥，再去 Chat 或 Playground 使用。",
    "dashboard.apiKeyGetStartedStep1": "1. 创建平台 Key",
    "dashboard.apiKeyGetStartedStep1Body":
      "填写名称。模型范围留空表示允许全部模型，也可以先选择一个模型做更安全的首次测试。",
    "dashboard.apiKeyGetStartedStep2": "2. 复制一次性密钥",
    "dashboard.apiKeyGetStartedStep2Body":
      "创建成功后立刻复制显示的 sk-agw Key。它不是 OpenAI Key，并且不会再次明文显示。",
    "dashboard.apiKeyGetStartedStep3": "3. 在 Chat 或 Playground 使用",
    "dashboard.apiKeyGetStartedStep3Body":
      "点击 Playground 交接，或把 Key 粘到 /chat。网关会用服务端配置的上游服务商凭据替你调用模型。",
    "dashboard.apiKeyAcquisitionEyebrow": "API Key 向导",
    "dashboard.apiKeyAcquisitionTitle": "注册后从哪里拿 API Key？",
    "dashboard.apiKeyAcquisitionBody":
      "在本页创建 WheelRouter 平台 Key。创建后使用一次性显示的 sk-agw 密钥；真实 OpenAI 服务商 token 不能直接当作本平台 Key 登录网关。",
    "dashboard.apiKeyAcquisitionStatus": "状态",
    "dashboard.apiKeyAcquisitionStatusReady": "已有平台 Key",
    "dashboard.apiKeyAcquisitionStatusMissing": "还没有平台 Key",
    "dashboard.apiKeyAcquisitionActiveKeys": "活跃 Key",
    "dashboard.apiKeyAcquisitionNextStep": "下一步",
    "dashboard.apiKeyAcquisitionStepCreate": "创建平台 Key",
    "dashboard.apiKeyAcquisitionStepCopy": "复制一次性 sk-agw 密钥",
    "dashboard.apiKeyAcquisitionStepChat": "带网关 Key 打开 Chat",
    "dashboard.apiKeyAcquisitionStepCreateBody":
      "点击主按钮会跳到真实创建表单，在那里创建平台 Key。",
    "dashboard.apiKeyAcquisitionStepCopyBody":
      "创建成功后立刻复制成功面板里的密钥。这个明文只显示一次。",
    "dashboard.apiKeyAcquisitionStepChatBody":
      "使用交接按钮在当前浏览器带着平台 Key 打开 Chat。",
    "dashboard.apiKeyAcquisitionPrimaryCreate": "创建我的 API Key",
    "dashboard.apiKeyAcquisitionPrimaryChat": "打开 Chat",
    "dashboard.createKeySuccessNextTitle": "Key 已创建成功",
    "dashboard.createKeySuccessNextBody":
      "现在复制这个一次性 sk-agw 密钥，或直接在当前浏览器带着它打开 Chat / Playground。",
    "dashboard.createKeyCopySecret": "复制一次性 Key",
    "dashboard.createKeyCopySecretCopied": "一次性 Key 已复制。",
    "dashboard.createKeyCopySecretFailed": "无法复制 Key。",
    "dashboard.createKeyOpenChatWithKey": "带这个 Key 打开 Chat",
    "dashboard.createKeyOpenPlaygroundWithKey": "带这个 Key 打开 Playground",
    "dashboard.createKeyChatHandoffEyebrow": "Chat 交接",
    "dashboard.createKeyChatHandoffTitle": "可以去 Chat 测试了",
    "dashboard.createKeyChatHandoffBody":
      "Chat 使用你的登录会话；一次性 API Key 不会交给 Chat，也不会由 Chat 写入浏览器存储。",
    "dashboard.createKeyChatHandoffKey": "平台 Key",
    "dashboard.createKeyChatHandoffModel": "首测模型",
    "dashboard.createKeyChatHandoffEndpoint": "端点",
    "dashboard.createKeyChatHandoffSecurity": "安全说明",
    "dashboard.createKeyChatHandoffSecurityBody":
      "Chat 在服务端完成鉴权。新建 API Key 仅供外部 API 客户端或 Playground 使用。",
    "dashboard.createKeyChatHandoffPrimary": "打开 Chat 并发送首测",
    "dashboard.createKeyChatHandoffPrompt":
      "用一句简短的话打个招呼，并确认这个 WheelRouter Key 可以调用所选模型。",
    "dashboard.createKeyFormTitle": "创建 API Key",
    "dashboard.createKeyFormBody":
      "确认默认值，可选限制模型或预算，然后创建 Key 并运行第一条冒烟请求。",
    "dashboard.createKeyConfirmationEyebrow": "Key 范围预览",
    "dashboard.createKeyConfirmationAllModels": "允许全部模型",
    "dashboard.createKeyConfirmationMultipleModels": "已选择多个模型",
    "dashboard.createKeyConfirmationAllowedModels": "允许的模型",
    "dashboard.createKeyConfirmationBlankAllowed": "留空表示允许全部模型",
    "dashboard.createKeyConfirmationProvider": "服务商",
    "dashboard.createKeyConfirmationProviderVaries": "多个/不限",
    "dashboard.createKeyConfirmationNextStep": "下一步",
    "dashboard.createKeyConfirmationNextStepBody":
      "创建 Key 后，用一次性密钥进入 Playground 试跑。",
    "dashboard.createKeyConfirmationScopedBody":
      "这个 Key 只会运行选中的模型，更适合第一次测试。",
    "dashboard.createKeyConfirmationAllModelsBody":
      "这个 Key 可以运行所有可用模型。首次测试建议先选一个推荐模型。",
    "dashboard.createKeyPreflightEyebrow": "创建前",
    "dashboard.createKeyPreflightTitle": "就绪检查",
    "dashboard.createKeyPreflightName": "名称",
    "dashboard.createKeyPreflightNameMissing": "填写一个容易识别的 Key 名称",
    "dashboard.createKeyPreflightScope": "模型范围",
    "dashboard.createKeyPreflightScopeAllModels": "允许全部模型",
    "dashboard.createKeyPreflightLimits": "限额",
    "dashboard.createKeyPreflightLimitsDefault":
      "未填写 RPM 或预算时，使用默认/工作区限制",
    "dashboard.createKeyPreflightExpiration": "有效期",
    "dashboard.createKeyPreflightExpirationDefault": "不会自动过期",
    "dashboard.createKeyPreflightWorkspace": "工作区",
    "dashboard.createKeyPreflightWorkspaceDefault": "未选择工作区",
    "dashboard.createKeyTargetNotice":
      "API Key 创建表单已准备好。确认默认值后点击创建 Key。",
    "dashboard.createKeyRecommendedModelNotice":
      "已为新 API Key 选择推荐模型：",
    "dashboard.createKeyNextModelNotice": "正在为下一个模型准备 scoped key：",
    "dashboard.createKeyNextModelContextEyebrow": "下一模型 Key 上下文",
    "dashboard.createKeyNextModelContextCost": "预估冒烟成本",
    "dashboard.createKeyNextModelContextWallet": "钱包",
    "dashboard.createKeyNextModelContextNext": "创建后",
    "dashboard.createKeyNextModelContextNextBody":
      "把一次性密钥带到 Playground，并运行同一个下一模型。",
    "dashboard.createKeyFailed": "无法创建 API Key。",
    "dashboard.createKeyFailedWorkspace":
      "无法创建 API Key。请检查所选工作区后重试。",
    "dashboard.createKeyRetry": "无法创建 API Key。请重试。",
    "dashboard.createKeyUnexpectedResponse":
      "无法创建 API Key。服务端返回了非预期响应。",
    "dashboard.createKeyFailureDiagnosticBody":
      "客服诊断包已准备好，包含接口、工作区、请求控制项和重试上下文。",
    "dashboard.createKeyFailureDiagnosticCopy": "复制失败报告",
    "dashboard.createKeyFailureDiagnosticCopied": "失败报告已复制。",
    "dashboard.createKeyFailureDiagnosticCopyFailed": "复制失败。",
    "dashboard.createKeyFailureRetry": "重试创建 Key",
    "dashboard.createKeyFailureCheckReadiness": "检查就绪状态",
    "dashboard.createKeyFailureOpenSupport": "打开客服队列",
    "dashboard.createKeyFailureSupportSubmit": "提交给客服",
    "dashboard.createKeyFailureSupportSubmitting": "正在提交...",
    "dashboard.createKeyFailureSupportSubmitted": "客服报告已提交。",
    "dashboard.createKeyFailureSupportFailed": "无法提交客服报告。",
    "dashboard.createKeyReceiptTitle": "Key 已可测试",
    "dashboard.createKeyReceiptBody":
      "离开本页前，请立刻使用一次性密钥验证认证是否可用。",
    "dashboard.createKeyScopeReceiptEyebrow": "已创建 Key 的模型范围",
    "dashboard.createKeyScopeReceiptScoped": "仅限选中的模型",
    "dashboard.createKeyScopeReceiptAllModels": "允许全部模型",
    "dashboard.createKeyScopeReceiptMode": "模式",
    "dashboard.createKeyScopeReceiptScopedMode": "模型白名单",
    "dashboard.createKeyScopeReceiptAllModelsMode": "未设置模型白名单",
    "dashboard.createKeyScopeReceiptModels": "允许的模型",
    "dashboard.createKeyScopeReceiptBlank": "留空表示允许全部模型",
    "dashboard.createKeyScopeReceiptNext": "首次测试失败时",
    "dashboard.createKeyScopeReceiptScopedRecovery":
      "检查 Playground 或 SDK 请求使用的 model 是否在这里列出的允许模型内。",
    "dashboard.createKeyScopeReceiptAllModelsRecovery":
      "首次测试通过后，建议把 Key 改成推荐模型白名单再用于生产。",
    "dashboard.createKeyNextModelReceiptEyebrow": "下一模型 scoped key 已就绪",
    "dashboard.createKeyNextModelReceiptKey": "已创建 Key",
    "dashboard.createKeyNextModelReceiptStatus": "预检",
    "dashboard.createKeyNextModelReceiptReady": "可在 Playground 测试",
    "dashboard.createKeyNextModelReceiptNeedsCredits": "冒烟运行前请先充值",
    "dashboard.createKeyNextModelReceiptNext": "下一步",
    "dashboard.createKeyNextModelReceiptUseKeyInPlayground":
      "用这个 Key 打开 Playground",
    "dashboard.createKeyNextModelReceiptOpenPlayground":
      "在 Playground 打开下一模型",
    "dashboard.createKeyReceiptChecklistEyebrow": "创建后路径",
    "dashboard.createKeyReceiptChecklistTitle": "离开前完成这些步骤",
    "dashboard.createKeyReceiptChecklistNow": "现在",
    "dashboard.createKeyReceiptChecklistNext": "下一步",
    "dashboard.createKeyReceiptChecklistThen": "然后",
    "dashboard.createKeyReceiptChecklistCopySecret": "复制密钥",
    "dashboard.createKeyReceiptChecklistCopySecretBody":
      "明文 Key 只会在这里显示一次。",
    "dashboard.createKeyReceiptChecklistTestModels": "测试模型访问",
    "dashboard.createKeyReceiptChecklistTestModelsBody":
      "运行 /v1/models，确认这个 Key 能完成认证。",
    "dashboard.createKeyReceiptChecklistRunFirstChat": "运行第一条对话",
    "dashboard.createKeyReceiptChecklistRunFirstChatBody":
      "使用准备好的请求，验证真实模型响应。",
    "dashboard.createKeyReceiptChecklistOpenPlayground": "打开 Playground",
    "dashboard.createKeyReceiptChecklistOpenPlaygroundBody":
      "只把 Key 存在当前浏览器，然后运行引导测试。",
    "dashboard.createKeyReceiptChecklistVerifyUsage": "验证用量",
    "dashboard.createKeyReceiptChecklistVerifyUsageBody":
      "首次成功后检查活动记录和余额证据。",
    "dashboard.createKeyReceiptBaseUrl": "SDK Base URL",
    "dashboard.createKeyReceiptModelsEndpoint": "模型探测接口",
    "dashboard.createKeyReceiptChatEndpoint": "对话接口",
    "dashboard.createKeyReceiptSmokePlan": "登录态冒烟",
    "dashboard.createKeyReceiptFirstChatTitle": "第一条对话请求",
    "dashboard.createKeyReceiptFirstChatBody":
      "模型探测通过后，使用这段请求验证真实模型响应和用量记录。",
    "dashboard.createKeyReceiptFirstChatModel": "模型",
    "dashboard.createKeyReceiptFirstChatExpected": "预期响应",
    "dashboard.createKeyReceiptFirstChatPlayground": "在 Playground 打开该模型",
    "dashboard.createKeyReceiptFirstChatUseKeyInPlayground":
      "在 Playground 使用此 Key",
    "dashboard.createKeyReceiptFirstChatTest": "测试第一条对话",
    "dashboard.createKeyReceiptFirstChatTesting": "正在测试第一条对话...",
    "dashboard.createKeyReceiptFirstChatPassed": "第一条对话通过",
    "dashboard.createKeyReceiptFirstChatFailed": "第一条对话失败",
    "dashboard.createKeyReceiptFirstChatGeneration": "生成记录",
    "dashboard.createKeyReceiptFirstChatCost": "成本",
    "dashboard.createKeyReceiptFirstChatBalance": "扣费后余额",
    "dashboard.createKeyReceiptFirstChatUsageLink": "打开用量",
    "dashboard.createKeyReceiptFirstChatCreditsLink": "打开余额",
    "dashboard.createKeyReceiptFirstChatLedgerLink": "打开扣费流水",
    "dashboard.createKeyReceiptOpenPlayground": "打开 Playground",
    "dashboard.createKeyReceiptTestModels": "测试 /v1/models",
    "dashboard.createKeyReceiptTestingModels": "正在测试 /v1/models...",
    "dashboard.createKeyReceiptProbePassed": "模型探测通过",
    "dashboard.createKeyReceiptProbeFailed": "模型探测失败",
    "dashboard.createKeyReceiptProbeCopy": "复制探测报告",
    "dashboard.createKeyReceiptProbeCopied": "探测报告已复制。",
    "dashboard.createKeyReceiptProbeCopyFailed": "复制失败。",
    "dashboard.createKeyReceiptProbeSupportSubmit": "提交探测给客服",
    "dashboard.createKeyReceiptProbeSupportSubmitting": "正在提交...",
    "dashboard.createKeyReceiptProbeSupportSubmitted": "探测报告已提交。",
    "dashboard.createKeyReceiptProbeSupportFailed": "无法提交探测报告。",
    "dashboard.createKeyReceiptSmokeSupportSubmit": "提交完整冒烟给客服",
    "dashboard.createKeyReceiptSmokeSupportSubmitting": "正在提交冒烟...",
    "dashboard.createKeyReceiptSmokeSupportSubmitted": "登录态冒烟已提交。",
    "dashboard.createKeyReceiptSmokeSupportFailed": "无法提交登录态冒烟。",
    "dashboard.createKeyNameLabel": "API Key 名称",
    "dashboard.createKeyAllowedModelsLabel": "新 API Key 允许的模型",
    "dashboard.createKeyAllowedModelsPlaceholder":
      "创建时允许的模型，留空表示全部允许",
    "dashboard.createKeyRpmLabel": "新 API Key 每分钟请求数",
    "dashboard.createKeyRpmPlaceholder": "每分钟请求数，留空使用默认值",
    "dashboard.createKeyTpmLabel": "新 API Key 每分钟 Token 数",
    "dashboard.createKeyTpmPlaceholder": "每分钟 Token 数，留空使用默认值",
    "dashboard.createKeyMonthlyBudgetLabel": "新 API Key 月预算",
    "dashboard.createKeyMonthlyBudgetPlaceholder": "月预算 USD，留空表示不限额",
    "dashboard.createKeyBudgetResetLabel": "新 API Key 预算重置周期",
    "dashboard.createKeyDailyReset": "每日重置",
    "dashboard.createKeyWeeklyReset": "每周重置",
    "dashboard.createKeyMonthlyReset": "每月重置",
    "dashboard.createKeyExpirationLabel": "新 API Key 过期时间",
    "dashboard.createKeyExpirationPlaceholder": "可选过期时间",
    "dashboard.createKeyCanManageKeys": "允许通过 API 管理 Key",
    "dashboard.createKeyProvisioning": "配置密钥(可创建和管理其它 Key)",
    "dashboard.keyProvisioningBadge": "配置密钥",
    "dashboard.createKeyIncludeByokUsage": "未来 BYOK 用量计入限制",
    "dashboard.createKeyOneTimeSecret": "立即复制此 Key。它不会再次显示。",
    "dashboard.createKeyTestInPlayground": "在 Playground 测试此 Key",
    "billing.topUp": "余额充值",
    "billing.addCredits": "充值",
    "billing.preset5": "$5 余额",
    "billing.preset10": "$10 余额",
    "billing.preset25": "$25 余额",
    "billing.topUpTitle": "通过 Stripe Checkout 充值",
    "billing.topUpReadyBody":
      "选择固定充值包。Stripe webhook 确认付款后会写入 Credits 余额。",
    "billing.topUpNotConfiguredBody":
      "当前环境还没有配置 Stripe，因此 checkout 按钮已禁用。",
    "billing.creditPack": "充值包",
    "billing.creditPackBody":
      "固定充值包使用服务端白名单，和价格页、checkout、收据保持一致。",
    "billing.checkoutApi": "Checkout API",
    "billing.checkoutFailed": "无法启动 Stripe Checkout。",
    "billing.checkoutRecoveryBody":
      "如果 Checkout 失败或 Stripe 尚未配置，可以用这些 API 链接查看计费状态、收据历史和 ledger 证据。",
    "billing.checkoutRecoveryLinks": "Checkout 恢复链接",
    "billing.checkoutStarting": "正在启动 Stripe Checkout...",
    "billing.checkoutSuccess": "Checkout 已完成",
    "billing.checkoutSuccessBody":
      "Stripe 已回到计费页。Credits 会在 webhook 确认付款后到账。",
    "billing.checkoutCancelled": "Checkout 已取消",
    "billing.checkoutCancelledBody":
      "本次没有增加 Credits。准备好后可以重新选择充值包。",
    "billing.statusApi": "计费状态 API",
    "billing.history": "计费历史",
    "billing.title": "查看余额、充值和扣费。",
    "billing.subtitle":
      "第一版收据视图基于钱包流水，后续可以接入 Stripe invoice 历史。",
    "billing.accountNavigation": "账户",
    "billing.totalAvailable": "可用余额",
    "billing.paygBalance": "按量付费余额",
    "billing.recentTransactions": "近期交易",
    "billing.advancedTools": "开发者与运营工具",
    "billing.advancedToolsBody": "导出、API、消费保护、收据与对账工具。",
    "billing.balance": "余额",
    "billing.amount": "金额",
    "billing.type": "类型",
    "billing.description": "说明",
    "billing.date": "日期",
    "billing.empty": "暂无计费历史。",
    "billing.exportCsv": "导出计费 CSV",
    "billing.exportJson": "导出计费 JSON",
    "billing.lowBalance": "余额偏低",
    "billing.lowBalanceBody":
      "钱包余额已达到或低于已配置的提醒阈值。运行正式流量前请先充值。",
    "billing.spendInsights": "花费洞察",
    "billing.spend30d": "近 30 天花费",
    "billing.requests30d": "次请求 / 30 天",
    "billing.dailyBurn": "日均消耗",
    "billing.averageFromUsage": "基于最近 30 天用量估算。",
    "billing.runway": "预计可用天数",
    "billing.noRunway": "暂无消耗",
    "billing.days": "天",
    "billing.runwayBody": "按当前余额和最近花费估算。",
    "billing.suggestedTopUp": "建议充值",
    "billing.suggestedTopUpBody": "尽量覆盖最近约 30 天的消耗。",
    "billing.covered": "已覆盖",
    "billing.budgetControls": "预算控制",
    "billing.budgetControlsBody":
      "现在先保存提醒阈值。自动充值设置会先记录下来，等 Stripe 离线支付接好后启用。",
    "billing.thresholdShortfall": "距离阈值差额",
    "billing.autoTopUpReadiness": "自动充值状态",
    "billing.autoTopUpRecovery": "自动充值恢复",
    "billing.autoTopUpStripeMissing": "需要配置 Stripe",
    "billing.autoTopUpStripeMissingBody":
      "当前环境尚未配置 Checkout，因此已保存的自动充值控制项还不能自动扣款。",
    "billing.autoTopUpDisabled": "自动充值控制项未启用",
    "billing.autoTopUpDisabledBody":
      "启用自动充值并保存充值金额后，低余额恢复流程才能依赖它。",
    "billing.autoTopUpAmountMissing": "缺少自动充值金额",
    "billing.autoTopUpAmountMissingBody":
      "选择一个大于 0 的充值金额并保存控制项后，自动恢复流程才能运行。",
    "billing.autoTopUpPaymentMethodMissing": "需要绑定支付方式",
    "billing.autoTopUpPaymentMethodMissingBody":
      "自动充值离线扣款前，需要先保存 Stripe 支付方式。",
    "billing.autoTopUpReady": "自动充值控制项已保存",
    "billing.autoTopUpReadyBody":
      "钱包已有启用的充值金额，可进入 Stripe 离线扣款里程碑。",
    "billing.paidUsageReadiness": "付费使用就绪度",
    "billing.statusReadiness.checkout_not_configured":
      "缺少 Stripe Checkout 配置",
    "billing.statusReadiness.checkout_not_configured.body":
      "当前环境配置 Stripe secret 之前，用户还不能发起 Credits 购买。",
    "billing.statusReadiness.customer_not_configured": "缺少客户记录",
    "billing.statusReadiness.customer_not_configured.body":
      "先发起一次 Credits 购买，让 Stripe 创建客户记录并挂接后续付款证据。",
    "billing.statusReadiness.payment_method_missing": "缺少支付方式",
    "billing.statusReadiness.payment_method_missing.body":
      "依赖离线恢复或客户计费跟进前，需要先设置支付方式。",
    "billing.statusReadiness.ready_for_paid_usage": "可用于付费流量",
    "billing.statusReadiness.ready_for_paid_usage.body":
      "当前账户已有 Checkout、客户身份和支付方式状态，可继续付费使用。",
    "billing.statusReadinessBlockers": "阻断项",
    "billing.statusReadinessBlocker.payment_method_missing": "支付方式",
    "billing.statusReadinessBlocker.stripe_checkout_missing": "Stripe Checkout",
    "billing.statusReadinessBlocker.stripe_customer_missing": "Stripe 客户",
    "billing.configureAutoTopUp": "配置自动充值",
    "billing.paymentMethodSetup": "设置支付方式",
    "billing.paymentMethodSetupStarting": "正在启动支付方式设置...",
    "billing.paymentMethodSetupFailed": "无法启动支付方式设置。",
    "billing.paymentMethodSetupSuccess": "支付方式设置已完成",
    "billing.paymentMethodSetupSuccessBody":
      "Stripe 已回到计费页。离线扣款启用后，未来自动充值可使用已保存的支付方式。",
    "billing.paymentMethodSetupCancelled": "支付方式设置已取消",
    "billing.paymentMethodSetupCancelledBody":
      "本次没有保存支付方式。依赖自动充值恢复前，请重新启动设置。",
    "billing.paymentMethodSetupApi": "支付方式设置 API",
    "billing.configured": "已配置",
    "billing.notConfigured": "未配置",
    "billing.autoTopUpOpsStatus": "自动充值状态",
    "billing.autoTopUpOpsBlocker": "阻断原因",
    "billing.autoTopUpOpsLastRun": "最近自动充值",
    "billing.autoTopUpOpsLastAttempt": "最近尝试",
    "billing.autoTopUpOpsStripeStatus": "Stripe 状态",
    "billing.autoTopUpOpsErrorCode": "错误码",
    "billing.autoTopUpOpsPaymentMethod": "支付方式",
    "billing.autoTopUpOpsSupportAction": "支持动作",
    "billing.autoTopUpSettingsAttempt": "最近设置尝试",
    "billing.autoTopUpRequiresSupportFollowUp": "需要支持跟进",
    "billing.autoTopUpOpsAttemptApi": "尝试自动充值 API",
    "billing.autoTopUpRetry": "重试自动充值",
    "billing.autoTopUpRetrying": "正在尝试自动充值...",
    "billing.autoTopUpRetrySucceeded": "自动充值已成功",
    "billing.autoTopUpRetrySkipped": "自动充值已跳过",
    "billing.autoTopUpRetryFailed": "无法尝试自动充值。",
    "billing.paymentPendingCredit": "付款已收到，额度正在入账；请勿重复付款。",
    "billing.snapshotRefreshed": "计费快照已刷新",
    "billing.autoTopUpNever": "从未",
    "billing.autoTopUpStatus.blocked": "已阻断",
    "billing.autoTopUpStatus.not_needed": "暂不需要",
    "billing.autoTopUpStatus.ready_to_attempt": "可尝试",
    "billing.autoTopUpStatus.recent_success": "最近成功",
    "billing.autoTopUpBlocker.none": "无",
    "billing.autoTopUpBlocker.account_debt": "存在未结清的退款或争议欠款",
    "billing.autoTopUpBlocker.already_topped_up_recently": "最近已充值",
    "billing.autoTopUpBlocker.auto_top_up_disabled": "自动充值未启用",
    "billing.autoTopUpBlocker.balance_above_threshold": "余额高于阈值",
    "billing.autoTopUpBlocker.missing_payment_method": "缺少支付方式",
    "billing.autoTopUpBlocker.payment_failed": "支付失败",
    "billing.autoTopUpBlocker.stripe_not_configured": "Stripe 未配置",
    "billing.autoTopUpBlocker.wallet_missing": "钱包缺失",
    "billing.autoTopUpSupportAction.configure_auto_top_up":
      "配置自动充值控制项",
    "billing.autoTopUpSupportAction.configure_stripe": "检查 Stripe 配置",
    "billing.autoTopUpSupportAction.monitor_balance": "观察钱包余额",
    "billing.autoTopUpSupportAction.retry_auto_top_up": "重试自动充值",
    "billing.autoTopUpSupportAction.review_payment_failure": "检查支付方式",
    "billing.autoTopUpSupportAction.review_recent_top_up": "查看最近充值",
    "billing.autoTopUpSupportAction.setup_payment_method": "设置支付方式",
    "billing.budgetStatusLow": "余额需要关注",
    "billing.budgetStatusHealthy": "余额状态健康",
    "billing.lowBalanceThreshold": "低余额提醒阈值，USD",
    "billing.autoTopUpAmount": "自动充值金额，USD",
    "billing.lowBalanceThresholdInvalid": "请输入 $0 到 $10,000 的提醒阈值。",
    "billing.autoTopUpAmountInvalid": "请输入 $1 到 $1,000 的自动充值金额。",
    "billing.walletControlsInvalid": "保存前请检查标出的计费控制项。",
    "billing.autoTopUpEnabled": "启用自动充值",
    "billing.saveControls": "保存控制项",
    "billing.saving": "保存中...",
    "billing.saved": "已保存。",
    "billing.saveFailed": "计费控制项保存失败。",
    "billing.receiptCenter": "收据中心",
    "billing.receiptTitle": "钱包收据和流水",
    "billing.receiptBody":
      "当前先使用钱包流水生成收据，后续 Stripe invoice 链接会挂到充值记录上。",
    "billing.totalCredits": "累计入账",
    "billing.totalDebits": "累计扣费",
    "billing.ledgerEntries": "流水条数",
    "billing.filteredReceipts": "筛选后收据",
    "billing.filteredCredits": "筛选后入账",
    "billing.filteredDebits": "筛选后扣费",
    "billing.stripeReceiptLinks": "Stripe 收据链接",
    "billing.stripeInvoiceRefs": "Stripe invoice 引用",
    "billing.stripePaymentIntentRefs": "Stripe payment intent 引用",
    "billing.pendingReceiptLinks": "待补收据链接",
    "billing.pendingReceiptLinksBody":
      "部分带 Stripe 引用的流水仍在等待 webhook 对账补齐收据 URL。",
    "billing.receiptLinksReadyBody":
      "当前所有带 Stripe 引用的流水都已挂载收据链接。",
    "billing.receiptSummaryFailed":
      "无法加载收据 API 汇总，当前显示本地流水估算。",
    "billing.receiptSummarySynced":
      "当前导出窗口的凭证证据已与收据 API 汇总同步。",
    "billing.receiptQueues": "收据队列",
    "billing.receiptQueuesBody":
      "打开已过滤的收据队列，用于对账、流水复核和 Stripe 收据检查。",
    "billing.openReceiptDetail": "打开收据详情",
    "billing.receiptEvidenceStatus": "收据证据",
    "billing.receiptEvidenceStatus.ledger_only": "仅钱包流水收据",
    "billing.receiptEvidenceStatus.linked": "已关联 Stripe 收据",
    "billing.receiptEvidenceStatus.non_receipt_ledger": "非收据流水",
    "billing.receiptEvidenceStatus.pending_stripe_receipt": "等待 Stripe 收据",
    "billing.receiptSupportAction.reconcile_stripe_receipt": "对账 Stripe 收据",
    "billing.receiptSupportAction.review_ledger_receipt": "复核流水收据",
    "billing.receiptSupportAction.view_stripe_receipt": "查看 Stripe 收据",
    "billing.receiptSupportReport": "支持报告",
    "billing.receiptQueueCsv": "CSV",
    "billing.receiptQueueJson": "JSON",
    "billing.receiptQueueReport": "报告",
    "billing.filterType": "筛选类型",
    "billing.startDate": "开始日期",
    "billing.endDate": "结束日期",
    "billing.exportWindow": "导出账期",
    "billing.receiptsApi": "收据 API",
    "billing.settingsApi": "计费设置 API",
    "billing.generationFocus": "Generation 扣费定位",
    "billing.generationFocusFound": "下方钱包流水已关联到当前 generation。",
    "billing.generationFocusPending":
      "还没有找到关联到该 generation 的钱包扣费。模型请求落库后刷新此页。",
    "billing.openActivityEvidence": "打开活动证据",
    "billing.copyGeneration": "复制 generation",
    "billing.generationCopied": "Generation 已复制。",
    "billing.generationCopyFailed": "无法复制 generation。",
    "billing.openGeneration": "打开 generation",
    "billing.generationId": "Generation",
    "billing.allTypes": "全部类型",
    "billing.typeGrant": "赠送",
    "billing.typeTopup": "充值",
    "billing.typeDebit": "扣费",
    "billing.typeRefund": "退款",
    "billing.typeDispute": "争议扣款",
    "billing.typeAdjustment": "调整",
    "billing.typeReservation": "额度预留",
    "billing.typeReservation_release": "预留释放",
    "billing.receiptId": "收据 ID",
    "billing.viewReceipt": "查看 Stripe 收据",
    "billing.matchReceipt": "匹配收据记录",
    "billing.matchInvoice": "匹配 invoice",
    "billing.matchPayment": "匹配付款",
    "billing.receiptPending": "等待 Stripe 收据",
    "billing.ledgerOnlyReceipt": "钱包流水收据",
    "billing.invoiceId": "发票",
    "billing.paymentIntentId": "付款",
    "billing.opsChecklist": "计费运维",
    "billing.opsTitle": "生产付款就绪度",
    "billing.opsBody":
      "OpenRouter 风格计费在公开发布前，需要钱包余额、webhook 证据、收据、自动充值控制以及退款/争议流水。",
    "billing.opsReady": "就绪",
    "billing.opsPending": "待完成",
    "billing.ops.wallet": "Credits 钱包",
    "billing.ops.wallet.body": "每个用户都有用于网关扣费的钱包余额。",
    "billing.ops.topup": "Stripe 充值",
    "billing.ops.topup.body": "生产流量前至少应该有一笔确认过的充值记录。",
    "billing.ops.webhook": "Webhook 引用",
    "billing.ops.webhook.body":
      "流水需要保留 Stripe checkout、payment 或 invoice 标识。",
    "billing.ops.receipts": "收据链接",
    "billing.ops.receipts.body":
      "成功付款后应把 Stripe receipt URL 挂到充值流水上。",
    "billing.ops.autoTopUp": "自动充值",
    "billing.ops.autoTopUp.body":
      "当前已保存控制项；离线扣款依赖后续 Stripe 生产配置。",
    "billing.ops.lowBalance": "低余额保护",
    "billing.ops.lowBalance.body": "生产流量账户应保持在提醒阈值以上。",
    "billing.ops.refunds": "退款和争议流水",
    "billing.ops.refunds.body":
      "Stripe 发送退款或争议事件后，会作为流水类型追踪。",
    "billing.guardrails": "花费保护",
    "billing.guardrailsTitle": "Key 预算和钱包覆盖率",
    "billing.guardrailsBody":
      "公开网关用户在路由真实生产流量前，需要 OpenRouter 风格的自助花费控制。",
    "billing.guardedKeys": "受保护 Key",
    "billing.unlimitedKeys": "无限额 Key",
    "billing.disabledKeys": "已禁用 Key",
    "billing.totalKeyBudget": "Key 总预算",
    "billing.noBudget": "未设置预算",
    "billing.noKeyGuardrails":
      "还没有 API Key。请先在控制台创建 Key，再配置预算保护。",
    "billing.noWorkspaceGuardrails": "当前计费窗口还没有 Workspace 用量。",
    "billing.keys": "个 Key",
    "billing.workspaceMissingBudget": "缺少 Workspace 预算",
    "billing.workspaceBudgetExhausted": "Workspace 预算已耗尽",
    "billing.workspaceBudgetRemaining": "剩余额度",
    "billing.unlimitedMonthlyBudget": "月预算无限额",
    "billing.keyDisabled": "已禁用",
    "billing.keyGuarded": "已保护",
    "billing.walletCovers": "钱包覆盖",
    "billing.keyUnlimited": "无限额",
    "billing.watchActivity": "关注活动",
    "billing.noSpendYet": "暂无消耗",
    "billing.attribution": "成本归因",
    "billing.attributionTitle": "Credits 花在哪里",
    "billing.attributionBody":
      "按模型和服务商拆分最近模型调用成本，让计费、路由和采购决策使用同一份用量事实。",
    "billing.byModel": "按模型",
    "billing.byProvider": "按服务商",
    "billing.byWorkspace": "按 Workspace",
    "billing.noAttribution": "当前 30 天窗口内还没有记录用量成本。",
    "billing.requests": "次请求",
    "billing.tokens": "tokens",
    "billing.unassignedWorkspace": "未分配",
    "billing.timeline": "计费时间线",
    "billing.timelineTitle": "最近流水事件",
    "billing.timelineBody":
      "在同一处审计影响钱包的事件，包括 Stripe 引用、收据、退款、争议和用量扣费。",
    "billing.checkoutSessionId": "Checkout",
    "billing.externalId": "外部引用",
    "billing.internalLedgerEvent": "内部流水事件",
    "activity.eyebrow": "活动",
    "activity.title": "查看最近的网关请求。",
    "activity.subtitle": "按模型、服务商、状态和 API Key 名称筛选最近用量。",
    "activity.search": "搜索",
    "activity.status": "状态",
    "activity.allStatuses": "全部状态",
    "activity.allWorkspaces": "全部工作区",
    "activity.success": "成功",
    "activity.error": "错误",
    "activity.guardrail": "规则拦截",
    "activity.errorReason": "原因",
    "activity.empty": "没有匹配当前筛选条件的请求。",
    "activity.open": "打开活动页",
    "activity.generationFocus": "Generation 定位",
    "activity.generationFocusFound": "下方已显示这次 generation 对应的请求。",
    "activity.generationFocusPending":
      "还没有加载到匹配请求。请保留搜索里的 generation id，等用量写入后刷新。",
    "activity.openGeneration": "打开 generation",
    "activity.copyGeneration": "复制 generation",
    "activity.generationCopied": "Generation 已复制。",
    "activity.generationCopyFailed": "无法复制 generation。",
    "activity.generationDetail": "Generation 明细",
    "activity.generationDetailLoading": "正在加载已持久化的 generation 事实…",
    "activity.generationDetailNotFound": "当前账户中未找到这次 generation。",
    "activity.routeAttempts": "Provider 尝试",
    "activity.latencyUnavailable": "暂无延迟样本",
    "activity.routeAttemptsEmpty": "这次 generation 没有记录 provider 尝试。",
    "activity.routeAttemptByok": "BYOK",
    "activity.routeAttemptErrorType": "错误类型",
    "activity.routeAttemptLatency": "尝试耗时",
    "activity.routeAttemptProviderAttempts": "Provider 请求次数",
    "activity.routeAttemptProviderCode": "Provider 错误码",
    "activity.routeAttemptRetryAfter": "建议重试等待",
    "activity.routeAttemptServiceTier": "服务层级",
    "activity.routeAttemptUpstreamId": "上游请求 ID",
    "activity.rawMetadata": "查看原始元数据",
    "activity.feedbackTitle": "提交 generation 反馈",
    "activity.feedbackCount": "已记录反馈",
    "activity.feedbackCategory": "分类",
    "activity.feedbackComment": "备注（可选）",
    "activity.feedbackSubmit": "提交反馈",
    "activity.feedbackSubmitting": "正在提交反馈…",
    "activity.feedbackSubmitted": "反馈已记录。",
    "activity.feedbackFailed": "无法记录反馈。",
    "activity.feedbackLookup": "按 generation ID 提交反馈",
    "activity.feedbackLookupPlaceholder": "粘贴 generation ID",
    "activity.feedbackLookupSubmit": "打开反馈",
    "activity.openBillingEvidence": "打开计费证据",
    "activity.retryInPlayground": "在 Playground 打开模型",
    "activity.loadMore": "加载更多",
    "activity.showing": "当前显示",
    "activity.from": "开始日期",
    "activity.to": "结束日期",
    "activity.app": "应用",
    "activity.workspace": "工作区",
    "activity.cacheEyebrow": "缓存可观测性",
    "activity.cacheTitle": "响应缓存字段已准备好进入报表。",
    "activity.cacheBody":
      "Generation metadata、用量落库和 Activity 已统一使用 OpenRouter 风格缓存字段，可以从真实请求数据审计缓存 tokens 和节省金额。",
    "activity.cacheCachedTokens": "缓存命中 tokens",
    "activity.cacheWriteTokens": "缓存写入 tokens",
    "activity.cacheSavings": "节省金额",
    "activity.cacheHits": "缓存命中次数",
    "activity.cacheActiveEntries": "活跃缓存条目",
    "activity.cacheContractReady": "合约已就绪",
    "activity.cacheRuntimePending": "运行时待接入",
    "activity.analyticsEyebrow": "分析",
    "activity.analyticsTitle": "用量分析",
    "activity.analyticsSubtitle":
      "随时间变化的请求数、tokens、花费和延迟，以及按模型、服务商和 API Key 的明细。",
    "activity.period24h": "24 小时",
    "activity.period7d": "7 天",
    "activity.period30d": "30 天",
    "activity.periodLabel": "时间范围",
    "activity.metricRequests": "请求数",
    "activity.metricTokens": "Tokens",
    "activity.rollupMetric": "排名指标",
    "activity.metricCost": "花费",
    "activity.costUnknown": "未知",
    "activity.knownCostSubtotal": "已知费用小计 {cost}；{count} 次请求费用未知",
    "activity.knownCostCharts":
      "费用图表仅展示已知金额，不包含费用未知的请求。",
    "activity.metricLatency": "平均延迟",
    "activity.metricCacheHitRate": "缓存命中率",
    "wsUsage.noSpend": "本周无花费",
    "wsUsage.noRequests": "本周无请求",
    "wsUsage.noTokens": "本周无 tokens",
    "activity.chartRequestsTitle": "请求数趋势",
    "activity.chartTokensTitle": "Tokens 趋势",
    "activity.chartCostTitle": "花费趋势",
    "activity.chartLatencyTitle": "延迟趋势",
    "activity.chartUsageTypeTitle": "用量类型",
    "activity.chartTokenBreakdownTitle": "Token 分解",
    "activity.chartCachingTitle": "提示词缓存",
    "activity.seriesSpend": "中转站花费",
    "activity.seriesByok": "BYOK",
    "activity.seriesPrompt": "提示词",
    "activity.seriesCompletion": "补全",
    "activity.seriesCached": "已缓存",
    "activity.seriesUncached": "未缓存",
    "activity.breakdownByModel": "按模型",
    "activity.breakdownByProvider": "按服务商",
    "activity.breakdownByKey": "按 API Key",
    "activity.breakdownByApp": "按应用",
    "activity.colModel": "模型",
    "activity.colProvider": "服务商",
    "activity.colKey": "API Key",
    "activity.colApp": "应用",
    "activity.colRequests": "请求数",
    "activity.colTokens": "Tokens",
    "activity.colCost": "花费",
    "activity.colLatency": "平均延迟",
    "activity.analyticsLoading": "正在加载分析…",
    "activity.analyticsError": "无法加载分析数据。",
    "activity.analyticsEmpty": "该时间范围内暂无用量。",
    "activity.breakdownEmpty": "暂无数据。",
    "activity.unknownKey": "未知 Key",
    "activity.totalLabel": "合计",
    "activity.recentRequestsTitle": "最近的请求",
    "apps.eyebrow": "应用",
    "apps.title": "注册客户端应用。",
    "apps.subtitle":
      "把网关归因 Header 映射到自己的应用，用于活动日志和可选的公开发现。",
    "apps.register": "注册应用",
    "apps.name": "应用名称",
    "apps.url": "应用 URL",
    "apps.titleHeader": "Header 标题",
    "apps.description": "描述",
    "apps.descriptionPlaceholder": "这个应用主要做什么？",
    "apps.categories": "分类",
    "apps.publicProfile": "在公开排行榜和资料页展示这个应用",
    "apps.publicProfileHint":
      "公开发现需要主动选择公开并完成所有权验证；新应用默认私有。",
    "apps.loading": "正在加载应用...",
    "apps.save": "保存应用",
    "apps.createFailed": "保存应用失败。",
    "apps.empty": "还没有注册应用。",
    "apps.emptySubtitle": "注册应用后，在网关请求里发送归因 Header。",
    "apps.headerUrl": "URL Header",
    "apps.headerTitle": "标题 Header",
    "apps.visibility": "可见性",
    "apps.public": "公开",
    "apps.private": "私有",
    "apps.verify": "验证 Token",
    "apps.dnsRecord": "DNS TXT 名称",
    "apps.delete": "删除",
    "apps.verifyNow": "立即验证",
    "apps.verifyFailed": "无法验证应用所有权。",
    "apps.signInTitle": "登录后注册应用。",
    "apps.signInSubtitle":
      "公开应用排行榜所有人可见；注册应用需要账号，以便归因可以绑定所有者。",
    "apps.rankingsTitle": "正在使用网关的热门应用。",
    "apps.mostPopular": "最受欢迎",
    "apps.mostPopularTitle": "公开应用和 Agent 排行。",
    "apps.trending": "趋势",
    "apps.trendingTitle": "本周增长最快的应用。",
    "apps.trendDelta": "增长",
    "apps.growth": "增长率",
    "apps.growthNew": "新增",
    "apps.last7d": "最近 7 天",
    "apps.previous7d": "前 7 天",
    "apps.category": "分类",
    "apps.categoryFilter": "分类",
    "apps.allCategories": "全部分类",
    "apps.filters": "应用筛选",
    "apps.filterSummary": "显示 {visible} / {total} 个排行应用。",
    "apps.clearFilters": "清空筛选",
    "apps.noActiveFilters": "暂无筛选",
    "apps.topCategory": "热门",
    "apps.globalRanking": "全球排行",
    "apps.search": "搜索",
    "apps.searchPlaceholder": "搜索应用、Agent、域名...",
    "apps.searchExamples": "应用搜索示例",
    "apps.noRankingsEyebrow": "暂无应用排行数据",
    "apps.noRankings": "还没有应用流量。",
    "apps.noRankingsSubtitle":
      "发送带归因 Header 的请求后，这里会生成公开排行；也可以清空筛选回到全局应用目录。",
    "apps.notFoundEyebrow": "应用不存在",
    "apps.notFoundTitle": "这个应用尚未注册。",
    "apps.detailFallback": "使用 WheelRouter 归因 Header 的已注册应用。",
    "apps.stats30d": "30 天统计",
    "apps.attribution": "归因 Header",
    "apps.attributionDocs": "归因文档",
    "apps.datasetLink": "应用数据集",
    "apps.topModels": "热门模型",
    "apps.noModelTraffic": "这个应用还没有模型流量。",
    "apps.endpointJson": "端点 JSON",
    "apps.rankingContext": "排行上下文",
    "apps.rank": "排名",
    "apps.unranked": "未上榜",
    "apps.current7dRequests": "当前 7 天请求",
    "apps.previous7dRequests": "上个 7 天请求",
    "apps.weeklyGrowth": "周增长",
    "apps.tokenShare": "Token 占比",
    "apps.topDimensionsByTokens": "按 Token 汇总的 Top 模型 / Provider：",
    "apps.tryTopModel": "试跑 Top 模型",
    "apps.openRanking": "打开应用排行",
    "status.eyebrow": "服务商状态",
    "status.title": "网关服务商可用性。",
    "status.subtitle": "基于最近完成 UTC 日期网关流量生成的轻量公开状态页。",
    "status.machineReadable": "机器可读状态订阅",
    "status.machineReadableBody":
      "JSON 和 RSS 响应均标记为 no-store，并通过标准 Link Header 暴露可替代格式。",
    "status.jsonFeed": "状态 JSON",
    "status.rssFeed": "状态 RSS",
    "status.providersJson": "服务商 JSON",
    "status.incidentsApi": "事件 API",
    "status.monitoringLabel": "状态监控接入",
    "status.monitoringEyebrow": "监控",
    "status.monitoringTitle": "把状态接入你的可用性检查。",
    "status.monitoringBody":
      "正式承载生产流量前，用这些端点接入外部监控、客户可见仪表盘和服务商故障告警。",
    "status.monitoringJson": "系统健康",
    "status.monitoringJsonBody":
      "轮询公开 JSON 摘要，获取整体状态、服务商行、缓存 Header 和新鲜度。",
    "status.monitoringRss": "事件订阅",
    "status.monitoringRssBody":
      "在偏好 RSS 或 XML 状态订阅的工具中接收可读事件更新。",
    "status.monitoringIncidents": "事件运营",
    "status.monitoringIncidentsBody":
      "使用事件 API 支持后台工作流、服务商筛选和外部运营仪表盘。",
    "status.provider": "服务商",
    "status.healthy": "健康",
    "status.slow": "较慢",
    "status.degraded": "降级",
    "status.ready": "已配置",
    "status.noTraffic": "暂无流量",
    "status.system": "系统状态",
    "status.system.healthy": "全部系统正常",
    "status.system.healthy.body": "网关流量正在通过健康服务商正常路由。",
    "status.system.slow": "延迟升高",
    "status.system.slow.body": "一个或多个服务商达到或超过公开 15 秒延迟阈值。",
    "status.system.degraded": "部分降级",
    "status.system.degraded.body":
      "一个或多个服务商达到或超过公开 20% 5xx 错误率阈值。",
    "status.system.ready": "已准备接收流量",
    "status.system.ready.body":
      "服务商已经配置；真实健康状态会在产生流量后更新。",
    "status.providersTracked": "追踪服务商",
    "status.providersTrackedBody": "来自网关模型注册表的已配置服务商。",
    "status.requestsBody": "最近完成 UTC 日期内观测到的公开网关流量。",
    "status.latencyBody": "按流量加权的服务商平均延迟。",
    "status.errorRateBody": "服务商流量中的 5xx 上游错误率。",
    "status.incidents": "事件",
    "status.incidentsTitle": "最近服务商事件。",
    "status.incident.degradedBody":
      "在最近完成 UTC 日期内达到公开 20% 5xx 错误率阈值。",
    "status.incident.slowBody": "在最近完成 UTC 日期内达到公开 15 秒延迟阈值。",
    "status.incident.noneTitle": "暂无活跃事件",
    "status.incident.noneBody": "最近完成 UTC 日期内没有检测到降级服务商。",
    "status.incident.started": "开始",
    "status.incident.active": "进行中",
    "status.incident.resolved": "已恢复",
    "status.emptyEyebrow": "暂无服务商遥测",
    "status.emptyTitle": "产生流量后会显示服务商状态。",
    "status.emptyBody":
      "当前还没有服务商健康状态行。可以先查看服务商元数据，或导出数据集等待流量产生。",
    "status.region": "区域",
    "status.features": "能力",
    "status.uptime": "可用率（30 分钟）",
    "status.uptimeUnknown": "—",
    "status.unknown": "未知",
    "status.sharedCreditsOnly": "共享余额",
    // --- ONBOARDING WIZARD (sub-project A, step components) — zh-CN ---
    // 向导外壳（由 @Frontend-Shell 的 WizardShell 渲染）
    "onboarding.shell.ariaLabel": "账户设置",
    "onboarding.shell.eyebrow": "开始使用",
    "onboarding.shell.stepperLabel": "引导进度",
    "onboarding.shell.stepLabel": "第 {current} / {total} 步",
    "onboarding.shell.stepLoading": "正在加载此步骤...",
    "onboarding.shell.working": "处理中...",
    "onboarding.common.continue": "继续",
    "onboarding.common.back": "返回",
    "onboarding.common.skip": "稍后再说",
    "onboarding.common.copy": "复制",
    "onboarding.common.copied": "已复制",
    "onboarding.common.loading": "加载中...",
    "onboarding.common.stepOf": "步骤",
    // 步骤 1 — 欢迎与账户类型
    "onboarding.step1.headline": "欢迎 — 面向所有 AI 模型的统一 API",
    "onboarding.step1.subhead":
      "一个兼容 OpenAI 的网关，提供模型发现、智能路由和按量计费的额度。",
    "onboarding.step1.cardUnifiedTitle": "统一接入",
    "onboarding.step1.cardUnifiedBody":
      "通过一个兼容 OpenAI 的端点调用数百个模型。",
    "onboarding.step1.cardRoutingTitle": "智能路由",
    "onboarding.step1.cardRoutingBody":
      "自动的服务商路由与故障回退，保障请求持续可用。",
    "onboarding.step1.cardPayTitle": "按量付费",
    "onboarding.step1.cardPayBody": "预付额度，按请求透明计价，无需订阅。",
    "onboarding.step1.usagePrompt": "你将如何使用这个网关？",
    "onboarding.step1.individual": "个人",
    "onboarding.step1.individualHint": "个人项目与研究",
    "onboarding.step1.organization": "组织",
    "onboarding.step1.organizationHint": "为团队或公司构建",
    "onboarding.step1.selectToContinue": "请选择一项以继续",
    // 步骤 2 — 工作区就绪与 API key 展示
    "onboarding.step2.headline": "你的工作区和 API key 已就绪",
    "onboarding.step2.workspaceLabel": "工作区",
    "onboarding.step2.keyLabel": "API key",
    "onboarding.step2.revealCta": "显示 key",
    "onboarding.step2.revealing": "正在显示...",
    "onboarding.step2.copyKey": "复制 key",
    "onboarding.step2.warnOnce":
      "这是我们唯一一次完整展示你的 key。请立即复制并妥善保存——之后将无法再次查看。",
    "onboarding.step2.alreadyShown":
      "你的完整 key 已在创建时展示过。如果丢失，请在控制台创建新的 key。",
    "onboarding.step2.sampleHeadline": "发起你的第一个请求",
    "onboarding.step2.tabTypescript": "TypeScript",
    "onboarding.step2.tabRest": "REST (curl)",
    "onboarding.step2.keyPlaceholderNote": "请把占位符替换成你刚复制的 key。",
    // 步骤 3 — 支付方式
    "onboarding.step3.headline": "添加支付方式",
    "onboarding.step3.subhead":
      "可选。现在添加银行卡可在日后无缝充值额度，也可以跳过，稍后在账单设置中添加。",
    "onboarding.step3.fullName": "姓名",
    "onboarding.step3.country": "国家/地区",
    "onboarding.step3.countryPlaceholder": "选择国家/地区",
    "onboarding.step3.postalCode": "邮政编码",
    "onboarding.step3.save": "保存支付方式",
    "onboarding.step3.redirecting": "正在跳转到安全结账页...",
    "onboarding.step3.stripeNote":
      "银行卡信息在 Stripe 的安全页面填写，绝不会经过我们的服务器。",
    "onboarding.step3.cancelledNote":
      "未添加支付方式。你可以现在添加，或稍后再说。",
    // 步骤 4 — 来源调研
    "onboarding.step4.headline": "你是从哪里第一次了解到我们的？",
    "onboarding.step4.subhead": "一个快速的问题——对我们帮助很大。此项可选。",
    "onboarding.step4.optTwitter": "X / Twitter",
    "onboarding.step4.optLinkedin": "领英 LinkedIn",
    "onboarding.step4.optYoutube": "YouTube",
    "onboarding.step4.optNewsletter": "电子邮件订阅",
    "onboarding.step4.optConference": "会议/大会",
    "onboarding.step4.optFriend": "朋友或同事",
    "onboarding.step4.optGoogle": "Google 搜索",
    "onboarding.step4.optAi": "ChatGPT / Perplexity / Claude",
    "onboarding.step4.optOther": "其他",
    // 步骤 5 — 完成
    "onboarding.step5.headline": "全部就绪！",
    "onboarding.step5.subhead":
      "一切准备就绪。这是我们为你设置内容的简要回顾。",
    "onboarding.step5.summaryWorkspace": "工作区",
    "onboarding.step5.summaryKey": "API key",
    "onboarding.step5.summaryCredits": "起始额度",
    "onboarding.step5.sdkHeadline": "把下面的代码粘贴到你的项目中即可开始",
    "onboarding.step5.goToDashboard": "前往控制台",
    "onboarding.step5.goToWorkspaces": "前往工作空间",
    "onboarding.step5.readDocs": "查看文档",
    "onboarding.step5.openPlayground": "在 Playground 中试用",
    // --- WORKBENCH (sub-project C, shell + switcher + sections) — zh-CN ---
    "workspaces.shell.eyebrow": "工作空间",
    "workspaces.shell.sectionNavLabel": "工作空间分区",
    "workspaces.shell.sectionLoading": "正在加载该分区…",
    "workspaces.switcher.label": "工作区",
    "workspaces.switcher.untitled": "未命名工作区",
    "workspaces.section.activity": "活动",
    "workspaces.section.budget": "预算",
    "workspaces.section.members": "成员",
    "workspaces.section.keys": "API 密钥",
    "workspaces.section.connect": "接入",
    "workspaces.index.resolving": "正在打开你的工作空间…",
    "workspaces.index.resolveError": "无法打开你的工作空间，请刷新后重试。",
    "workspaces.common.loading": "加载中…",
    "workspaces.common.copy": "复制",
    "workspaces.common.copied": "已复制",
    "workspaces.common.cancel": "取消",
    "workspaces.usage.title": "用量",
    "workspaces.usage.subtitle": "该工作区的积分余额与花费。",
    "workspaces.usage.balanceLabel": "积分余额",
    "workspaces.usage.spendLabel": "已花费",
    "workspaces.usage.spendPeriod": "本月",
    "workspaces.usage.remainingLabel": "剩余",
    "workspaces.usage.remainingSub": "本月预算",
    "workspaces.usage.periodLabel": "时间范围",
    "workspaces.usage.dimensionLabel": "细分维度",
    "workspaces.usage.colSpend": "花费",
    "workspaces.usage.colRequests": "请求数",
    "workspaces.usage.breakdownEmpty": "此时间段暂无活动。",
    "workspaces.usage.emptyTitle": "暂无用量",
    "workspaces.usage.emptyBody": "发起第一个请求后即可在此查看花费。",
    "workspaces.usage.emptyChatCta": "打开聊天",
    "workspaces.usage.emptyConnectCta": "接入客户端",
    "workspaces.usage.topUpAction": "充值",
    "workspaces.usage.period.24h": "24小时",
    "workspaces.usage.period.7d": "7天",
    "workspaces.usage.period.30d": "30天",
    "workspaces.usage.dimension.model": "模型",
    "workspaces.usage.dimension.provider": "提供方",
    "workspaces.usage.dimension.key": "密钥",
    "workspaces.budget.title": "月度预算",
    "workspaces.budget.subtitle":
      "限制该工作区的月度花费，达到上限后请求将暂停。",
    "workspaces.budget.currentLabel": "当前预算",
    "workspaces.budget.setLabel": "月度预算（美元）",
    "workspaces.budget.saveAction": "保存预算",
    "workspaces.budget.clearAction": "移除预算",
    "workspaces.budget.unlimited": "无限制",
    "workspaces.budget.intervalMonthly": "每月",
    "workspaces.budget.spentLabel": "本月已花费",
    "workspaces.budget.ofCap": "/ {cap}",
    "workspaces.budget.reachedNote":
      "已达预算上限——该工作区的新请求将暂停至下月。",
    "workspaces.budget.errEmpty": "请输入预算金额，或移除预算。",
    "workspaces.budget.errInvalid": "请输入有效的金额。",
    "workspaces.budget.errMax": "预算金额过大。",
    "workspaces.members.title": "成员",
    "workspaces.members.subtitle": "可访问该工作区的人员。",
    "workspaces.members.addLabel": "通过邮箱邀请成员",
    "workspaces.members.addPlaceholder": "成员邮箱",
    "workspaces.members.addAction": "添加成员",
    "workspaces.members.addHint":
      "发送限时邀请；成员需使用被邀请的准确邮箱登录并接受。",
    "workspaces.members.emptyTitle": "暂无其他成员",
    "workspaces.members.emptyBody": "你是该工作区的唯一成员。",
    "workspaces.members.externalTag": "外部",
    "workspaces.members.ownerTag": "所有者",
    "workspaces.members.roleAdmin": "管理员",
    "workspaces.members.roleMember": "成员",
    "workspaces.members.roleViewer": "查看者（只读）",
    "workspaces.members.rolesHint":
      "查看者和成员均为只读角色；管理员可管理工作区设置和成员。",
    "workbench.eyebrow": "我的网关",
    "workbench.title": "构建、测试并了解你的 AI 使用情况。",
    "workbench.body":
      "这里是你的个人入口，集中管理模型、对话、用量、余额和开发者接入。",
    "workbench.startChat": "开始聊天",
    "workbench.browseModels": "浏览模型",
    "workbench.balance.eyebrow": "可用余额",
    "workbench.balance.healthy": "余额健康",
    "workbench.balance.low": "余额偏低",
    "workbench.balance.threshold": "提醒阈值",
    "workbench.balance.autoTopUp": "自动充值",
    "workbench.balance.autoTopUpAmount": "充值金额",
    "workbench.balance.autoTopUpOff": "已关闭",
    "workbench.balance.autoTopUpReady": "已就绪",
    "workbench.balance.autoTopUpNeedsAttention": "需要处理",
    "workbench.balance.healthyBody":
      "当前余额高于提醒阈值；用量变化后可随时检查计费控制项。",
    "workbench.balance.lowBody": "继续运行正式流量前请先充值。",
    "workbench.balance.recoveryBody":
      "自动充值需要处理，完成设置后才能持续保护余额。",
    "workbench.balance.addCredits": "充值",
    "workbench.balance.manage": "管理计费",
    "workbench.chat.title": "Chat",
    "workbench.chat.body": "在一次对话中比较可调用模型。",
    "workbench.models.title": "模型",
    "workbench.models.body": "按能力、供应商和价格查找模型。",
    "workbench.activity.title": "用量",
    "workbench.activity.body": "查看请求、Token、费用和延迟。",
    "workbench.credits.title": "余额",
    "workbench.credits.body": "查看余额、收据和充值设置。",
    "workbench.developer.title": "开发者接入",
    "workbench.developer.body": "使用 OpenAI 兼容 API 和集成指南。",
    "workbench.account.title": "账户",
    "workbench.account.body":
      "这是你的普通用户主页。后续会把适合用户自助管理的账户设置逐步迁移到这里。",
    "workbench.account.action": "查看接入文档",
    "workspaces.members.removeAction": "移除",
    "workspaces.keys.title": "API 密钥",
    "workspaces.keys.subtitle":
      "密钥为账户级；徽章显示每个密钥所分配的工作区。",
    "workspaces.keys.emptyTitle": "暂无 API 密钥",
    "workspaces.keys.emptyBody": "创建一个密钥即可开始发起请求。",
    "workspaces.keys.createAction": "创建密钥",
    "workspaces.keys.createConfirm": "创建新的 API 密钥？",
    "workspaces.keys.nameLabel": "密钥名称",
    "workspaces.keys.namePlaceholder": "例如：生产环境",
    "workspaces.keys.unnamed": "未命名密钥",
    "workspaces.keys.statusActive": "启用",
    "workspaces.keys.statusDisabled": "已禁用",
    "workspaces.keys.disableAction": "禁用",
    "workspaces.keys.enableAction": "启用",
    "workspaces.keys.revokeAction": "吊销",
    "workspaces.keys.revokeConfirmQ":
      "吊销该密钥？正在使用它的应用将停止工作。",
    "workspaces.keys.revokeConfirmYes": "吊销密钥",
    "workspaces.keys.capLabel": "月度上限",
    "workspaces.keys.capNone": "无上限",
    "workspaces.keys.capPlaceholder": "例如：50.00",
    "workspaces.keys.editCapAction": "编辑上限",
    "workspaces.keys.wsThis": "当前工作区",
    "workspaces.keys.wsUnassigned": "未分配",
    "workspaces.keys.revealWarn": "请立即复制该密钥——你将无法再次查看。",
    "workspaces.keys.revealDismiss": "完成",
    "workspaces.connect.title": "接入",
    "workspaces.connect.subtitle": "将任意 OpenAI 兼容客户端指向本网关。",
    "workspaces.connect.baseUrlLabel": "Base URL",
    "workspaces.connect.keyLabel": "API 密钥",
    "workspaces.connect.keyHint": "使用「API 密钥」标签页中的密钥。",
    "workspaces.connect.fieldBaseUrl": "Base URL",
    "workspaces.connect.fieldApiKey": "API 密钥",
    "workspaces.connect.snippetsLabel": "代码示例",
    "workspaces.connect.tabPython": "Python",
    "workspaces.connect.tabTypescript": "TypeScript",
    "workspaces.connect.tabCurl": "curl",
    "workspaces.connect.toolsTitle": "兼容你现有的工具",
    "workspaces.connect.toolsBody":
      "任意 OpenAI SDK、LangChain 或 HTTP 客户端均可使用——只需更换 base URL 和密钥。",
  },
} satisfies Record<Locale, Messages>;

const localeLabels = {
  en: "English",
  "zh-CN": "中文 (简体)",
} satisfies Record<Locale, string>;

const languageOptions = [
  { label: "English", locale: "en" },
  { label: "中文 (简体)", locale: "zh-CN" },
] satisfies Array<{ label: string; locale: Locale }>;

const I18nContext = createContext<{
  locale: Locale;
  setLocale: (locale: Locale) => void;
  t: (key: string) => string;
}>({
  locale: "en",
  setLocale: () => {},
  t: (key) => key,
});

export function I18nProvider({ children }: { children: ReactNode }) {
  // Initialize to "en" — the exact value SSR renders (window is undefined on the
  // server). Reading localStorage/navigator here would make the first client
  // render disagree with the server HTML and trip a hydration mismatch that
  // forces React to throw away and regenerate the whole tree. The useEffect
  // below promotes the stored/browser/URL locale immediately after hydration,
  // so a zh-CN user still lands on Chinese — via a clean post-hydration update
  // instead of a mismatch. URL `?locale=` is handled by `requestedLocale`
  // during render (consistent across SSR and client), not by this initial state.
  const [locale, setLocaleState] = useState<Locale>("en");
  const locationSearch = useRouterState({
    select: (state) => state.location.searchStr,
  });
  const requestedLocale =
    readValidLocale(readRequestedLocale(locationSearch)) ??
    readValidLocale(readWindowRequestedLocale());
  const activeLocale = requestedLocale ?? locale;

  useEffect(() => {
    const requested =
      readValidLocale(readRequestedLocale(locationSearch)) ??
      readValidLocale(readWindowRequestedLocale());
    if (requested) {
      setLocaleState(requested);
      writeStoredLocale(requested);
      document.documentElement.lang = requested;
      return;
    }

    const stored = readStoredLocale();
    if (stored === "en" || stored === "zh-CN") {
      setLocaleState(stored);
      document.documentElement.lang = stored;
      return;
    }

    const browserLocale = detectBrowserLocale();
    setLocaleState(browserLocale);
    document.documentElement.lang = browserLocale;
  }, [locationSearch]);

  useClientLayoutEffect(() => {
    document.documentElement.lang = activeLocale;
  }, [activeLocale]);

  const value = useMemo(
    () => ({
      locale: activeLocale,
      setLocale: (nextLocale: Locale) => {
        setLocaleState(nextLocale);
        writeStoredLocale(nextLocale);
        document.documentElement.lang = nextLocale;
      },
      t: (key: string) =>
        messages[activeLocale][key] ?? messages.en[key] ?? key,
    }),
    [activeLocale],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

const useClientLayoutEffect =
  typeof window === "undefined" ? useEffect : useLayoutEffect;

function readRequestedLocale(search: unknown) {
  // TanStack exposes search as an object after validation while the browser URL
  // exposes it as a string. Supporting both keeps locale overrides stable across
  // SSR, client navigation, direct loads, and manual URL edits.
  if (typeof search === "string") {
    return new URLSearchParams(search).get("locale");
  }

  if (search && typeof search === "object" && "locale" in search) {
    const locale = (search as { locale?: unknown }).locale;
    return typeof locale === "string" ? locale : null;
  }

  return null;
}

function readValidLocale(locale: unknown): Locale | null {
  return locale === "en" || locale === "zh-CN" ? locale : null;
}

function readWindowRequestedLocale() {
  // URL locale is the strongest signal for shared links and browser-language
  // redirects. Reading it during render keeps pages stable even when TanStack's
  // search state is not hydrated yet.
  if (typeof window === "undefined") {
    return null;
  }

  return readRequestedLocale(window.location.search);
}

function readStoredLocale() {
  // Browser storage is best-effort: private windows, embedded browsers, or
  // strict enterprise policies can throw here. URL locale and navigator locale
  // should still keep the app usable when persistence is unavailable.
  try {
    return window.localStorage?.getItem("ai-gateway-locale") ?? null;
  } catch {
    return null;
  }
}

function writeStoredLocale(locale: Locale) {
  try {
    window.localStorage?.setItem("ai-gateway-locale", locale);
  } catch {
    // Persistence is optional; the in-memory locale and URL remain authoritative.
  }
}

function detectBrowserLocale(): Locale {
  if (typeof navigator === "undefined") {
    return "en";
  }

  const browserLanguages = [
    ...(navigator.languages ?? []),
    navigator.language,
  ].filter(Boolean);

  return browserLanguages.some((language) =>
    language.toLowerCase().startsWith("zh"),
  )
    ? "zh-CN"
    : "en";
}

export function useI18n() {
  return useContext(I18nContext);
}

export function LanguageSwitcher() {
  const router = useRouter();
  const { locale, setLocale } = useI18n();
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const location = useRouterState({
    select: (state) => state.location,
  });
  const locationSearch = location.searchStr;
  const requestedLocale =
    readValidLocale(readRequestedLocale(locationSearch)) ??
    readValidLocale(readWindowRequestedLocale());
  const activeLocale = requestedLocale ?? locale;
  const localeHref = (nextLocale: Locale) => {
    // Build links from router state so server-rendered markup matches hydration.
    return buildLocaleHref(location, nextLocale);
  };
  const selectLocale = (nextLocale: Locale) => {
    setLocale(nextLocale);
    void router.navigate({
      href: localeHref(nextLocale),
      replace: true,
      resetScroll: false,
      hashScrollIntoView: false,
    });
    setIsOpen(false);
  };

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    const closeOnOutsideInput = (event: MouseEvent | FocusEvent) => {
      const target = event.target;

      if (target instanceof Node && !containerRef.current?.contains(target)) {
        setIsOpen(false);
      }
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setIsOpen(false);
      }
    };

    document.addEventListener("mousedown", closeOnOutsideInput);
    document.addEventListener("focusin", closeOnOutsideInput);
    document.addEventListener("keydown", closeOnEscape);

    return () => {
      document.removeEventListener("mousedown", closeOnOutsideInput);
      document.removeEventListener("focusin", closeOnOutsideInput);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [isOpen]);

  return (
    <div
      className="language-switcher"
      aria-label="Language selector"
      ref={containerRef}
    >
      <button
        aria-expanded={isOpen}
        aria-haspopup="menu"
        className="language-switcher__trigger"
        aria-label={localeLabels[activeLocale]}
        onClick={() => setIsOpen((open) => !open)}
        type="button"
      >
        <Globe2 aria-hidden="true" size={20} strokeWidth={2.4} />
        <span>{localeLabels[activeLocale]}</span>
        <ChevronDown
          aria-hidden="true"
          className="language-switcher__chevron"
          size={18}
        />
      </button>

      {isOpen ? (
        <div className="language-switcher__panel open" role="menu">
          {languageOptions.map((option) => {
            const isActive = option.locale === activeLocale;

            return (
              <a
                aria-current={isActive ? "true" : undefined}
                className={`language-switcher__option${
                  isActive ? " active" : ""
                }`}
                href={localeHref(option.locale)}
                key={option.locale}
                onClick={(event) => {
                  event.preventDefault();
                  selectLocale(option.locale);
                }}
                role="menuitem"
              >
                <span>{option.label}</span>
                {isActive ? (
                  <Check aria-hidden="true" size={16} strokeWidth={2.5} />
                ) : null}
              </a>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
