import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/models/reference")({
  beforeLoad: () => {
    throw redirect({ href: "/models", replace: true });
  },
  head: () => ({
    links: [{ href: "/models", rel: "canonical" }],
    meta: [
      { title: "WheelRouter Models" },
      {
        name: "description",
        content:
          "The OpenRouter discovery catalog and WheelRouter callable inventory are unified at /models.",
      },
    ],
  }),
});
