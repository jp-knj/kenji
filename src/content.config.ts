import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

const date = z.union([z.string(), z.date()])
  .transform(value => value instanceof Date ? value.toISOString().slice(0, 10) : value)
  .refine(value => /^\d{4}-\d{2}-\d{2}$/.test(value)
    && !Number.isNaN(Date.parse(value))
    && new Date(value).toISOString().slice(0, 10) === value, 'Use a valid YYYY-MM-DD date.');

const schema = z.object({
  title: z.string().min(1),
  date,
  category: z.string().min(1),
  description: z.string().min(1),
  visual: z.enum(['none', 'layers', 'orbit']).default('none'),
  related: z.string().regex(/^(?:https?:\/\/[^\s<>"']+|\/(?!\/)[^\s<>"']*|#[A-Za-z0-9_-]+)$/).optional(),
  relatedTitle: z.string().optional(),
  relatedLabel: z.string().optional(),
});

function collection(name: 'journal' | 'works') {
  return defineCollection({
    loader: glob({
      base: `./content/${name}`,
      pattern: '*.md',
      generateId: ({ entry }) => {
        const slug = entry.replace(/\.md$/, '');
        if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
          throw new Error(`Invalid ${name} slug: ${entry}`);
        }
        return slug;
      },
    }),
    schema,
  });
}

export const collections = {
  journal: collection('journal'),
  works: collection('works'),
};
