import { getEntry } from 'astro:content';
import { journalVisual, pointFieldVisual, type HomeItem, type HomeVisual } from '../data/home';
import { categoryLabel, entryPath } from './content';

export interface HomeCard {
  id: string;
  title: string;
  subtitle?: string;
  href: string;
  source: string;
  description?: string;
  date?: string;
  visual: HomeVisual;
  external: boolean;
}

export async function resolveHomeItems(items: readonly HomeItem[]): Promise<HomeCard[]> {
  return Promise.all(items.map(async item => {
    if (item.kind === 'external') {
      return { ...item, visual: item.visual ?? pointFieldVisual, external: true };
    }
    const entry = await getEntry('journal', item.id);
    if (!entry) throw new Error(`Homepage references a missing journal entry: ${item.id}`);
    return {
      id: `journal-${entry.id}`,
      title: item.title ?? entry.data.title,
      subtitle: entry.data.subtitle,
      href: entryPath(entry),
      source: item.kind === 'journal' ? 'Journal' : categoryLabel(entry.data.category),
      description: item.description ?? entry.data.description,
      date: entry.data.date,
      visual: item.visual ?? journalVisual(entry.id),
      external: false,
    };
  }));
}
