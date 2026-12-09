import { createElement } from 'react';
import { createFileRoute } from '@tanstack/react-router';
import { BenchmarksDirectory } from '#/components/benchmarks/BenchmarksDirectory';
import benchmarksStyles from '#/components/benchmarks/benchmarks-reference.css?url';
import {
  parseBenchmarkCategory,
  wantsBenchmarkPage,
  type BenchmarkCategory,
} from '#/components/benchmarks/benchmarks-data';
import { handleBenchmarksListRequest } from '#/lib/benchmarks-api.server';
import { createLocaleAlternateLinks } from '#/lib/locale-discovery';

type BenchmarksSearch = { view?: BenchmarkCategory };

export const Route = createFileRoute('/benchmarks')({
  validateSearch: (search: Record<string, unknown>): BenchmarksSearch => ({
    view:
      search.view === undefined
        ? undefined
        : parseBenchmarkCategory(search.view),
  }),
  head: () => ({
    meta: [
      { title: 'AI Model Benchmarks | WheelRouter' },
      {
        name: 'description',
        content:
          'Browse published OpenRouter benchmark measurements for agents, media, reasoning, and search, with source configurations and results.',
      },
    ],
    links: [
      { rel: 'stylesheet', href: benchmarksStyles },
      { rel: 'canonical', href: '/benchmarks' },
      ...createLocaleAlternateLinks('/benchmarks'),
    ],
  }),
  server: {
    handlers: {
      GET: ({ request, next }) =>
        wantsBenchmarkPage(request)
          ? next()
          : handleBenchmarksListRequest(request),
    },
  },
  component: BenchmarksPage,
});

function BenchmarksPage() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  return createElement(BenchmarksDirectory, {
    category: search.view,
    onCategoryChange: (category) => {
      void navigate({
        search: (previous) => ({ ...previous, view: category }),
        resetScroll: false,
      });
    },
  });
}
