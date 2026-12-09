import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/settings/privacy")({
  beforeLoad: () => {
    throw redirect({ hash: "privacy", to: "/dashboard" });
  },
});
