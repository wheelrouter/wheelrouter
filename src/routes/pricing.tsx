import { createFileRoute } from "@tanstack/react-router";
import { gatewayModels } from "#/lib/ai/models";
import { CREDIT_TOPUP_PRESETS_USD } from "#/lib/billing-config";
import { createLocaleAlternateLinks } from "#/lib/locale-discovery";
import { PricingPage } from "#/components/pricing/PricingPage";
import pricingStyles from "#/components/pricing/pricing-reference.css?url";

export const Route = createFileRoute("/pricing")({
  head: () => ({
    links: [
      { rel: "stylesheet", href: pricingStyles },
      { rel: "canonical", href: "/pricing" },
      ...createLocaleAlternateLinks("/pricing"),
      {
        rel: "alternate",
        type: "application/json",
        href: "/api/v1/models",
        title: "Live model pricing catalog",
      },
      {
        rel: "alternate",
        type: "application/json",
        href: "/openapi.json",
        title: "WheelRouter OpenAPI JSON",
      },
      {
        rel: "alternate",
        type: "application/yaml",
        href: "/openapi.yaml",
        title: "WheelRouter OpenAPI YAML",
      },
    ],
    meta: [
      { title: "WheelRouter Pricing" },
      {
        name: "description",
        content:
          "Pay-as-you-go AI gateway credits, BYOK platform policy, top-up packs, and live OpenAI-compatible model pricing.",
      },
      { property: "og:title", content: "WheelRouter Pricing" },
      {
        property: "og:description",
        content:
          "Compare credit packs, BYOK platform fees, and per-model token rates before sending traffic through the gateway.",
      },
      { property: "og:type", content: "website" },
      { property: "og:url", content: "/pricing" },
      { name: "twitter:card", content: "summary" },
      { name: "twitter:title", content: "WheelRouter Pricing" },
      {
        name: "twitter:description",
        content:
          "Transparent credits, BYOK policy, and model token rates for OpenAI-compatible routing.",
      },
    ],
    scripts: [
      {
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@type": "WebPage",
          name: "WheelRouter Pricing",
          url: "/pricing",
          description:
            "Pay-as-you-go AI gateway credits, BYOK platform policy, top-up packs, and live model token rates.",
          mainEntity: {
            "@type": "OfferCatalog",
            name: "WheelRouter credit and model pricing",
            numberOfItems:
              CREDIT_TOPUP_PRESETS_USD.length + gatewayModels.length,
            itemListElement: [
              ...CREDIT_TOPUP_PRESETS_USD.map((amount) => ({
                "@type": "Offer",
                name: `$${amount} credit pack`,
                price: amount,
                priceCurrency: "USD",
              })),
              ...gatewayModels.map((model) => ({
                "@type": "Offer",
                name: `${model.name} token pricing`,
                priceCurrency: "USD",
                description: `$${model.pricing.inputPerMillionUsd}/M input tokens and $${model.pricing.outputPerMillionUsd}/M output tokens.`,
                itemOffered: {
                  "@type": "Service",
                  name: model.name,
                  serviceType: "AI model routing",
                  provider: model.provider,
                },
              })),
            ],
          },
        }),
      },
    ],
  }),
  component: PricingPage,
});
