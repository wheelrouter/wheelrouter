import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/settings/keys")({
  beforeLoad: () => {
    throw redirect({ hash: "api-keys", to: "/dashboard" });
  },
});
