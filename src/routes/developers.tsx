import { createFileRoute } from "@tanstack/react-router";
import { DeveloperPlatformPage } from "#/components/developers/DeveloperPlatformPage";
import styles from "../components/developers/developer-platform.css?url";
import { createLocaleAlternateLinks } from "#/lib/locale-discovery";

export const Route = createFileRoute("/developers")({
  head: () => ({
    meta: [{ title: "Developer Platform | WheelRouter" }],
    links: [
      { rel: "stylesheet", href: styles },
      { rel: "canonical", href: "/developers" },
      ...createLocaleAlternateLinks("/developers"),
    ],
  }),
  component: DeveloperPlatformPage,
});
