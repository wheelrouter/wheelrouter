import { createFileRoute } from "@tanstack/react-router";
import { CookbookDocument } from "#/components/docs/CookbookDocument";
export const Route = createFileRoute("/docs_/cookbook/get-started/quickstart")({
  component: CookbookDocument,
  head: () => ({
    meta: [{ title: "Quickstart: Build a Chat App | WheelRouter" }],
  }),
});
