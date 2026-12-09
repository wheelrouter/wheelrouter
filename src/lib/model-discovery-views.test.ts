import { describe, expect, it } from 'vitest';
import { gatewayModels } from './ai/models';
import { buildUnifiedModelCatalog } from './ai/unified-model-catalog';
import { openRouterDiscoverySnapshot as snapshot } from './openrouter-discovery-catalog.snapshot';
import { benchmarkScore, modelCollections, modelDetailsHref, rankDiscoveryModels } from './model-discovery-views';

const rows = buildUnifiedModelCatalog({ discoveryModels: snapshot.models, localModels: gatewayModels }).rows;
describe('model discovery collections', () => {
  it('has unique slugs and translated titles and descriptions', () => {
    expect(new Set(modelCollections.map(c => c.slug)).size).toBe(modelCollections.length);
    for (const collection of modelCollections) {
      expect(collection.title.en).toBeTruthy();
      expect(collection.title.zh).toBeTruthy();
      expect(collection.description.en).toBeTruthy();
      expect(collection.description.zh).toBeTruthy();
    }
  });
  it('only lists zero-priced models as free, not unknown prices', () => {
    const collection = modelCollections.find(c => c.slug === 'free-models')!;
    const free = rows.filter(collection.matches);
    expect(free.length).toBeGreaterThan(0);
    expect(free.every(m => m.inputPricePerMillionUsd === 0 && m.outputPricePerMillionUsd === 0)).toBe(true);
    expect(collection.matches({ ...rows[0], inputPricePerMillionUsd: null, outputPricePerMillionUsd: null })).toBe(false);
  });
  it('uses declared modalities and never invents promotion or training permission', () => {
    expect(rows.filter(modelCollections.find(c => c.slug === 'image-models')!.matches).every(m => m.outputModalities.includes('image'))).toBe(true);
    for (const slug of ['distillable-models', 'discounted-models']) {
      const collection = modelCollections.find(c => c.slug === slug)!;
      expect(rows.filter(collection.matches)).toEqual([]);
      expect(collection.unavailable?.en).toBeTruthy();
    }
  });
});

describe('benchmark discovery', () => {
  it('excludes missing scores and deduplicates batch variants', () => {
    const ranked = rankDiscoveryModels(snapshot.models, 'intelligence_index');
    expect(ranked.length).toBeGreaterThan(5);
    expect(new Set(ranked.map(r => r.model.id.split(':')[0])).size).toBe(ranked.length);
    expect(ranked.every((row, i) => Number.isFinite(row.score) && (i === 0 || row.score <= ranked[i - 1].score))).toBe(true);
    expect(benchmarkScore({ ...snapshot.models[0], benchmarks: { artificial_analysis: { intelligence_index: null } } }, 'intelligence_index')).toBeNull();
    expect(benchmarkScore({ ...snapshot.models[0], benchmarks: { artificial_analysis: { intelligence_index: '99' } } }, 'intelligence_index')).toBeNull();
  });
  it('encodes variant identifiers and preserves locale', () => {
    expect(modelDetailsHref('vendor/model:free', 'zh-CN')).toBe('/models/vendor/model%3Afree?locale=zh-CN');
    expect(modelDetailsHref('unknown', 'en')).toBe('/models?q=unknown&locale=en');
  });
});
