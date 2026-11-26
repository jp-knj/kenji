import { getEntry } from 'astro:content';
import { pointFieldVisual, type HomeItem, type HomeVisual } from '../data/home';
import { entryPath } from './content';

export interface HomeCard {
  id: string;
  title: string;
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
    const collection = item.kind === 'journal' ? 'journal' : 'works';
    const entry = await getEntry(collection, item.id);
    if (!entry) throw new Error(`Homepage references a missing ${collection} entry: ${item.id}`);
    return {
      id: `${collection}-${entry.id}`,
      title: entry.data.title,
      href: entryPath(entry),
      source: item.kind === 'journal' ? 'Journal' : entry.data.category,
      description: entry.data.description,
      date: entry.data.date,
      visual: item.visual ?? pointFieldVisual,
      external: false,
    };
  }));
}
