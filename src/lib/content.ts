import { getCollection, type CollectionEntry } from 'astro:content';

export type JournalEntry = CollectionEntry<'journal'>;
export const entryPath = (entry: JournalEntry) => `/journal/${entry.id}/`;
export const dateLabel = (date: string) => date.replaceAll('-', '.');
export const categoryLabel = (category: string) => ['制作記録', '暮らし'].includes(category) ? '' : category;

export async function getJournal() {
  const entries = await getCollection('journal');
  return entries.filter(entry => entry.data.listed)
    .sort((a, b) => a.data.order - b.data.order || b.data.date.localeCompare(a.data.date) || b.id.localeCompare(a.id));
}
