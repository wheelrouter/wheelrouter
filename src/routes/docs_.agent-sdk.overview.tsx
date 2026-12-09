import { createFileRoute } from "@tanstack/react-router";
import { AgentDocument } from "#/components/docs/AgentDocument";
export const Route = createFileRoute("/docs_/agent-sdk/overview")({
  component: AgentDocument,
  head: () => ({ meta: [{ title: "Agent SDK | WheelRouter" }] }),
});
