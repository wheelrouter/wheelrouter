import { createFileRoute } from "@tanstack/react-router";
import { EnterprisePage } from "#/components/enterprise/EnterprisePage";
import enterpriseStyles from "../components/enterprise/enterprise-reference.css?url";
import { createLocaleAlternateLinks } from "#/lib/locale-discovery";

export const Route = createFileRoute("/enterprise")({
  head: () => ({
    links: [
      { href: enterpriseStyles, rel: "stylesheet" },
      { href: "/enterprise", rel: "canonical" },
      ...createLocaleAlternateLinks("/enterprise"),
      { href: "/pricing", rel: "related" },
      { href: "/roadmap", rel: "related" },
      {
        href: "/openapi.json",
        rel: "alternate",
        title: "WheelRouter OpenAPI JSON",
        type: "application/json",
      },
      {
        href: "/openapi.yaml",
        rel: "alternate",
        title: "WheelRouter OpenAPI YAML",
        type: "application/yaml",
      },
    ],
    meta: [
      { title: "WheelRouter Enterprise" },
      {
        name: "description",
        content:
          "A unified AI gateway for model discovery, provider routing, workspace controls, usage, and billing.",
      },
      { property: "og:title", content: "WheelRouter Enterprise" },
      {
        property: "og:description",
        content:
          "Build with AI models through a unified gateway and manage access, usage, and routing in one place.",
      },
      { property: "og:type", content: "website" },
      { property: "og:url", content: "/enterprise" },
      { name: "twitter:card", content: "summary" },
    ],
    scripts: [
      {
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@type": "WebPage",
          name: "WheelRouter Enterprise",
          url: "/enterprise",
          description:
            "A unified AI gateway for model discovery, provider routing, workspace controls, usage, and billing.",
          mainEntity: {
            "@type": "Service",
            name: "WheelRouter Enterprise controls",
            serviceType: "AI gateway governance and routing infrastructure",
          },
        }),
      },
    ],
  }),
  component: EnterprisePage,
});
