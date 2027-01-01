import { catalogueById, jadeCakesMark, jadeCatalogue } from "./jade-catalogue";
import { collectionSets, reviewBundles } from "./jade-expansion";
import { cataloguePageSize } from "./catalogue-page";
export const fullIndex = {
  rewards: jadeCatalogue,
  bundles: reviewBundles,
  total: jadeCatalogue.length,
  bundleCount: reviewBundles.length,
  mark: jadeCakesMark,
  themes: collectionSets.map(({ id, name, members }) => ({
    id, name, art: catalogueById.get(members[0].id)!.art[0],
  })),
};

export type CatalogueIndex = typeof fullIndex;

// Keep the full artwork registry out of the initial client graph and Flight payload.
export function firstPage(): CatalogueIndex {
  return { ...fullIndex, rewards: jadeCatalogue.slice(0, cataloguePageSize), bundles: [] };
}
