import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/settings/credits")({
  beforeLoad: () => {
    throw redirect({ hash: "billing", to: "/dashboard" });
  },
});
