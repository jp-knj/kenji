import { getCollection, type CollectionEntry } from 'astro:content';

export type PortfolioEntry = CollectionEntry<'journal'> | CollectionEntry<'works'>;
export const entryPath = (entry: PortfolioEntry) => `/${entry.collection}/${entry.id}/`;
export const dateLabel = (date: string) => date.replaceAll('-', '.');
export const readMinutes = (entry: PortfolioEntry) =>
  Math.max(1, Math.ceil((entry.body ?? '').replace(/\s/g, '').length / 500));

export async function getJournal() {
  const entries = await getCollection('journal');
  return entries.sort((a, b) => b.data.date.localeCompare(a.data.date) || b.id.localeCompare(a.id));
}
