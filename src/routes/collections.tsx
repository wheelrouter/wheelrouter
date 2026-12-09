import { createFileRoute } from "@tanstack/react-router";
import { CollectionsPage } from "#/components/discovery/ModelDiscoveryPages";
import styles from "../components/discovery/discovery.css?url";
import { createLocaleAlternateLinks } from "#/lib/locale-discovery";

export const Route = createFileRoute("/collections")({
  head: () => ({
    meta: [{ title: "Model Collections | WheelRouter" }],
    links: [
      { rel: "stylesheet", href: styles },
      { rel: "canonical", href: "/collections" },
      ...createLocaleAlternateLinks("/collections"),
    ],
  }),
  component: CollectionsPage,
});
