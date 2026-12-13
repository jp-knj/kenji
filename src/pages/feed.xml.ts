import type { APIRoute } from 'astro';
import { getJournal, entryPath } from '../lib/content';
import { siteIdentity } from '../data/site';

const escape = (value: string) => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');

export const GET: APIRoute = async ({ site }) => {
  const journal = (await getJournal()).sort((a, b) => b.data.date.localeCompare(a.data.date) || b.id.localeCompare(a.id));
  const origin = site!.origin;
  const items = journal.map(entry => {
    const { title, description, category, date } = entry.data;
    const url = `${origin}${entryPath(entry)}`;
    return `<item><title>${escape(title)}</title><link>${escape(url)}</link><guid isPermaLink="true">${escape(url)}</guid><description>${escape(description)}</description><category>${escape(category)}</category><pubDate>${new Date(`${date}T09:00:00+09:00`).toUTCString()}</pubDate></item>`;
  }).join('\n');
  return new Response(`<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel><title>${escape(siteIdentity.name)} — Journal</title><link>${origin}/journal/</link><description>つくる途中で、考えたこと。Kenjiの制作ノート。</description><language>ja</language><atom:link href="${origin}/feed.xml" rel="self" type="application/rss+xml"/>${items}</channel></rss>\n`, {
    headers: { 'Content-Type': 'application/rss+xml; charset=utf-8' },
  });
};
