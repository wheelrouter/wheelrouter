import { createFileRoute } from "@tanstack/react-router";
import { DiscoverPage } from "#/components/discovery/ModelDiscoveryPages";
import styles from "../components/discovery/discovery.css?url";
import { createLocaleAlternateLinks } from "#/lib/locale-discovery";

export const Route = createFileRoute("/discover")({
  head: () => ({
    meta: [{ title: "Discover models | WheelRouter" }],
    links: [
      { rel: "stylesheet", href: styles },
      { rel: "canonical", href: "/discover" },
      ...createLocaleAlternateLinks("/discover"),
    ],
  }),
  component: DiscoverPage,
});
