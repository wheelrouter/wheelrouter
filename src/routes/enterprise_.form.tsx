import { createFileRoute } from "@tanstack/react-router";
import { EnterpriseContactPage } from "#/components/enterprise/EnterpriseContactPage";
import enterpriseStyles from "../components/enterprise/enterprise-reference.css?url";
import contactStyles from "../components/enterprise/enterprise-contact.css?url";
import { createLocaleAlternateLinks } from "#/lib/locale-discovery";

export const Route = createFileRoute("/enterprise_/form")({
  head: () => ({
    links: [
      { href: enterpriseStyles, rel: "stylesheet" },
      { href: contactStyles, rel: "stylesheet" },
      { href: "/enterprise/form", rel: "canonical" },
      ...createLocaleAlternateLinks("/enterprise/form"),
    ],
    meta: [
      { title: "Contact Sales | WheelRouter" },
      {
        name: "description",
        content: "Tell us about your team and your AI infrastructure needs.",
      },
    ],
  }),
  component: EnterpriseContactPage,
});
