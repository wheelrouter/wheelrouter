import { createFileRoute } from "@tanstack/react-router";
import { CostSimulator } from "#/components/cost-simulator/CostSimulator";
import costSimulatorCss from "#/components/cost-simulator/cost-simulator.css?url";
import pickerCss from "#/components/chat/model-picker.css?url";
export const Route = createFileRoute("/labs_/simulate-price")({
  head: () => ({
    links: [
      { rel: "canonical", href: "/labs/simulate-price" },
      { rel: "stylesheet", href: pickerCss },
      { rel: "stylesheet", href: costSimulatorCss },
    ],
    meta: [
      { title: "Cost Simulator | WheelRouter" },
      {
        name: "description",
        content: "Compare recent model usage with published model pricing.",
      },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: CostSimulator,
});
