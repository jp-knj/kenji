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
  subtitle: z.string().min(1).optional(),
  date,
  category: z.string().min(1),
  description: z.string().min(1),
  intro: z.array(z.string().min(1)).min(1).optional(),
  listed: z.boolean().default(true),
  order: z.number().default(100),
  visual: z.enum(['none', 'layers', 'orbit']).default('none'),
  related: z.string().regex(/^(?:https?:\/\/[^\s<>"']+|\/(?!\/)[^\s<>"']*|#[A-Za-z0-9_-]+)$/).optional(),
  relatedTitle: z.string().optional(),
  relatedLabel: z.string().optional(),
});

export const collections = {
  journal: defineCollection({
    loader: glob({
      base: './content/journal',
      pattern: '*.md',
      generateId: ({ entry }) => {
        const slug = entry.replace(/\.md$/, '');
        if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
          throw new Error(`Invalid journal slug: ${entry}`);
        }
        return slug;
      },
    }),
    schema,
  }),
};
