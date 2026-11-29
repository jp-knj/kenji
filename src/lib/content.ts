import { getCollection, type CollectionEntry } from 'astro:content';

export type JournalEntry = CollectionEntry<'journal'>;
export const entryPath = (entry: JournalEntry) => `/journal/${entry.id}/`;
export const dateLabel = (date: string) => date.replaceAll('-', '.');
export const readMinutes = (entry: JournalEntry) =>
  Math.max(1, Math.ceil((entry.body ?? '').replace(/\s/g, '').length / 500));

export async function getJournal() {
  const entries = await getCollection('journal');
  return entries.sort((a, b) => b.data.date.localeCompare(a.data.date) || b.id.localeCompare(a.id));
}
