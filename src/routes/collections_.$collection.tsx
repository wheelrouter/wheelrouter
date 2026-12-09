import { createFileRoute, notFound } from "@tanstack/react-router";
import { CollectionDetailPage } from "#/components/discovery/ModelDiscoveryPages";
import { modelCollections } from "#/lib/model-discovery-views";
import styles from "../components/discovery/discovery.css?url";
import { createLocaleAlternateLinks } from "#/lib/locale-discovery";

export const Route = createFileRoute("/collections_/$collection")({
  beforeLoad: ({ params }) => {
    if (
      !modelCollections.some(
        (collection) => collection.slug === params.collection,
      )
    )
      throw notFound();
  },
  head: ({ params }) => ({
    meta: [
      {
        title: `${modelCollections.find((collection) => collection.slug === params.collection)?.title.en ?? "Model Collection"} | WheelRouter`,
      },
    ],
    links: [
      { rel: "stylesheet", href: styles },
      { rel: "canonical", href: `/collections/${params.collection}` },
      ...createLocaleAlternateLinks(`/collections/${params.collection}`),
    ],
  }),
  component: () => <CollectionDetailPage slug={Route.useParams().collection} />,
});
