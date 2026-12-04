#!/usr/bin/env python3
"""Check production routes, profile content, anchors and reachable public assets."""
from pathlib import Path
from html.parser import HTMLParser
from urllib.parse import urlsplit, unquote
from email.utils import parsedate_to_datetime
from xml.etree import ElementTree
from collections import Counter
import re

ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / 'dist'

class Page(HTMLParser):
    def __init__(self, path):
        super().__init__()
        self.path = path
        self.ids = set()
        self.refs = []
        self.sections = []
        self.panels = []
        self.buttons = []
        self.headings = []
        self.images = []
        self.links = []
        self.anchors = []
        self.modules = []
        self.metas = []
        self.liquid_regions = []
        self.ink_depth_regions = []
        self.work_items = []
        self.work_visuals = []
        self.class_scopes = {}
        self.in_heading = False
        self.feed(path.read_text())

    def handle_starttag(self, tag, pairs):
        attrs = dict(pairs)
        if 'data-work-item' in attrs:
            self.work_items.append(attrs)
        if 'data-work-visual' in attrs:
            self.work_visuals.append(attrs)
        if 'data-liquid-theme' in attrs:
            self.liquid_regions.append(attrs)
        if 'data-ink-depth' in attrs:
            self.ink_depth_regions.append(attrs)
        if tag == 'meta':
            self.metas.append(attrs)
        if tag == 'img':
            self.images.append(attrs)
        if tag == 'link':
            self.links.append(attrs)
        if tag == 'a':
            self.anchors.append(attrs)
        if tag == 'script' and attrs.get('type') == 'module':
            self.modules.append(attrs.get('src'))
        scopes = {name for name in attrs if name.startswith('data-astro-cid-')}
        for name in attrs.get('class', '').split():
            self.class_scopes.setdefault(name, set()).update(scopes)
        if tag == 'br' and self.in_heading:
            self.heading += ' '
        if 'id' in attrs:
            self.ids.add(attrs['id'])
        if tag == 'section' and 'id' in attrs:
            self.sections.append(attrs['id'])
        if 'data-profile-panel' in attrs:
            self.panels.append(attrs)
        if tag == 'button' and 'data-profile-scene' in attrs:
            self.buttons.append(attrs)
        if tag in ('h2', 'h3'):
            self.in_heading = True
            self.heading = ''
            self.heading_label = attrs.get('aria-label')
        for name in ('src', 'href', 'data-ink-image'):
            if name in attrs and attrs[name]:
                self.refs.append(attrs[name])
        if attrs.get('srcset'):
            self.refs.extend(candidate.strip().split()[0] for candidate in attrs['srcset'].split(','))

    def handle_data(self, value):
        if self.in_heading:
            self.heading += value

    def handle_endtag(self, tag):
        if tag in ('h2', 'h3') and self.in_heading:
            self.headings.append(self.heading_label or self.heading.strip())
            self.in_heading = False


class AboutContent(HTMLParser):
    """Read the native About content independently of its visual arrangement."""
    void_tags = {'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input',
                 'link', 'meta', 'param', 'source', 'track', 'wbr'}
    text_boundaries = {'p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'figcaption', 'a', 'br'}

    def __init__(self, path):
        super().__init__()
        self.stack = []
        self.text = []
        self.text_buffer = ''
        self.anchors = []
        self.images = []
        self.sections = 0
        self.feed(path.read_text())
        self.flush_text()

    def flush_text(self):
        value = re.sub(r'\s+', ' ', self.text_buffer).strip()
        if value:
            self.text.append(value)
        self.text_buffer = ''

    def handle_starttag(self, tag, pairs):
        attrs = dict(pairs)
        if not self.stack:
            if tag != 'section' or attrs.get('id') != 'about':
                return
            self.sections += 1
        hidden = ((self.stack and self.stack[-1]) or tag in ('script', 'style', 'svg')
                  or attrs.get('aria-hidden') == 'true' or 'hidden' in attrs
                  or 'visually-hidden' in attrs.get('class', '').split())
        if not hidden:
            if tag in self.text_boundaries:
                self.flush_text()
            if tag == 'a':
                self.anchors.append(tuple(attrs.get(key) for key in
                                          ('href', 'target', 'rel', 'aria-label', 'data-astro-prefetch')))
            if tag == 'img':
                self.images.append(tuple(attrs.get(key) for key in
                                         ('src', 'alt', 'width', 'height', 'loading', 'decoding')))
        if tag not in self.void_tags:
            self.stack.append(bool(hidden))

    def handle_endtag(self, tag):
        if self.stack and tag not in self.void_tags:
            if not self.stack[-1] and tag in self.text_boundaries:
                self.flush_text()
            self.stack.pop()

    def handle_data(self, value):
        if self.stack and not self.stack[-1]:
            self.text_buffer += value

pages = {path: Page(path) for path in DIST.rglob('*.html')}
home = pages[DIST / 'index.html']
article_routes = {f'journal/{path.stem}/index.html' for path in (ROOT / 'content/journal').glob('*.md')}
redirects = {
    'works/water-field/index.html': '/journal/water-field/',
    'works/astro-rust/index.html': '/journal/astro-rust/',
}
direction_routes = {f'about-directions/{key}/index.html' for key in ('a', 'b', 'c')}
prototype_routes = {'about-directions/index.html'} | direction_routes
expected_routes = {'index.html', 'journal/index.html'} | article_routes | redirects.keys() | prototype_routes
assert {str(path.relative_to(DIST)) for path in pages} == expected_routes
content_pages = {path: page for path, page in pages.items() if str(path.relative_to(DIST)) not in redirects}
production_pages = {path: page for path, page in content_pages.items()
                    if str(path.relative_to(DIST)) not in prototype_routes}
for route, destination in redirects.items():
    redirect = pages[DIST / route]
    assert any(meta.get('http-equiv') == 'refresh' and meta.get('content') == f'0;url={destination}'
               for meta in redirect.metas), f'{route} must immediately redirect to {destination}'
    assert any(meta.get('name') == 'robots' and meta.get('content') == 'noindex' for meta in redirect.metas)
    assert any(link.get('rel') == 'canonical' and urlsplit(link['href']).path == destination
               for link in redirect.links)
    assert any(anchor.get('href') == destination for anchor in redirect.anchors), 'Redirects need a native fallback link'
    assert (DIST / destination.lstrip('/') / 'index.html') in content_pages

# The archive and feed must include every Journal file exactly once, with the
# same newest-first order. No content page may link through a retired route.
article_urls = {'/' + route.removesuffix('index.html') for route in article_routes}
archive = pages[DIST / 'journal/index.html']
archive_urls = [anchor['href'] for anchor in archive.anchors if 'journal-entry' in anchor.get('class', '').split()]
assert len(archive_urls) == len(article_urls) and set(archive_urls) == article_urls
items = ElementTree.parse(DIST / 'feed.xml').findall('./channel/item')
assert [urlsplit(item.findtext('link')).path for item in items] == archive_urls
assert all(item.findtext('guid') == item.findtext('link') for item in items)
feed_dates = [parsedate_to_datetime(item.findtext('pubDate')) for item in items]
assert feed_dates == sorted(feed_dates, reverse=True)
for route in article_routes:
    article = pages[DIST / route]
    assert any(anchor.get('href') == '/journal/' and 'back-link' in anchor.get('class', '').split()
               for anchor in article.anchors)
    assert any(anchor.get('href') == '/journal/' and anchor.get('aria-current') == 'page'
               for anchor in article.anchors)
assert '/journal/water-field/' in home.refs
for page in content_pages.values():
    assert not any(urlsplit(ref).path.startswith('/works/') for ref in page.refs), 'Use Journal URLs directly'
assert home.sections == ['top', 'works', 'about', 'journal', 'contact'], home.sections
# The Ink homepage keeps real headings, links and photographs without JavaScript.
html = home.path.read_text()
assert {'Things made.', 'A little about me.', 'In the making.', 'Keep in touch'} <= set(home.headings)
assert {'top', 'works', 'about', 'journal', 'contact'} <= home.ids
for text in ('Kenjiです。', '山口出身。', 'GitHub', '新しいタブで開く'):
    assert text in html, text
for omitted in ('PORTFOLIO &amp; JOURNAL', 'HANGZHOU', 'DESIGN ENGINEER',
                '01 — HELLO', 'A place for curiosity.', 'SELECTED WORKS',
                'NOTES &amp; TALKS', 'ELSEWHERE', 'A PERSONAL FIELD NOTE'):
    assert omitted not in html, omitted
assert html.count('data-about-material=') == 5
assert 'data-about-pause' not in html
assert html.count('data-ink-field') == 1
work_links = [anchor for anchor in home.anchors if 'data-work-link' in anchor]
assert [anchor['href'] for anchor in work_links] == ['/journal/water-field/', 'https://github.com/jp-knj/astro-diagnostics']
assert work_links[1].get('target') == '_blank' and work_links[1].get('rel') == 'noopener noreferrer'
assert len(home.work_items) == 2 and len(home.work_visuals) == 2
assert '/works-gallery.css' in home.refs
assert 'data-ink-letter' not in html
hero_html = html.split('id="top"', 1)[1].split('</section>', 1)[0]
assert 'hero-image-reveal' not in home.ids
assert 'data-ink-image' not in hero_html and '<button' not in hero_html
assert hero_html.count('class="hero-graphic"') == 1
assert all(f'class="hero-graphic-{letter}"' in hero_html for letter in 'yohaku')
journal_links = [anchor for anchor in home.anchors if 'data-journal-entry' in anchor]
assert [anchor['href'] for anchor in journal_links] == [
    'https://speakerdeck.com/knj/astro-to-rust-de-kangaeru-no-ima',
    'https://zenn.dev/ignorant_kenji/articles/6f501784ee2812',
    '/journal/clouds-and-dots/', '/journal/beyond-a-title/', '/journal/water-field/',
]
assert len({anchor['data-ink-image'] for anchor in journal_links}) == 5
assert all('aria-expanded' not in anchor for anchor in journal_links)
assert all(anchor.get('target') == '_blank' and anchor.get('rel') == 'noopener noreferrer' for anchor in journal_links[:2])
assert html.count('data-journal-preview-image') == 1
assert html.count('data-journal-ink-transition') == 1
assert 'data-journal-cursor' not in html
assert html.count('data-ink-preview-trigger') == 5, 'All five articles select the adjacent preview'
for page in production_pages.values():
    assert {'/view-transitions.css', '/view-transitions.js'} <= set(page.refs)
    assert 'interaction-notice' not in page.ids, 'Article navigation must not open an interaction dialog'
assert 'data-ink-motion' not in html
assert html.count('data-page-liquid') == 1
assert len(home.liquid_regions) == 1, 'Hero and About must not retain cloth/liquid regions'
assert home.liquid_regions[0]['id'] == 'contact'
assert home.liquid_regions[0]['data-liquid-end'] == '.site-footer'
assert Counter(region['data-ink-depth'] for region in home.ink_depth_regions) == Counter(['hero', 'masthead', 'orange', 'ochre'])
assert 'data-ink-depth="hero"' in hero_html
assert 'data-liquid-theme' not in hero_html
about_html = html.split('id="about"', 1)[1].split('</section>', 1)[0]
assert 'data-liquid-theme' not in about_html
assert 'data-about-cloth' not in html, 'About uses pigment depth without cloth deformation'
assert 'data-paper-cloth ' not in html
assert all(image.get('alt') is not None for image in home.images)
photos = [image for image in home.images if image.get('alt')]
assert len(photos) == 2
assert all(image.get('loading') == 'lazy' for image in photos)
assert all(int(image[axis]) > 0 for image in home.images for axis in ('width', 'height'))
hero = next(image for image in home.images if 'ink-water-source' in image.get('class', ''))
assert hero['src'].startswith('/_astro/') and hero['src'].endswith('.webp')
assert hero['fetchpriority'] == 'high'
preloads = [link for link in home.links if link.get('as') == 'image']
assert len(preloads) == 1 and preloads[0]['href'] == hero['src'], 'Preload the exact Hero URL once'
assert preloads[0]['type'] == 'image/webp' and preloads[0]['fetchpriority'] == 'high'
assert any(meta.get('name') == 'theme-color' and meta.get('content') == '#2f57d8' for meta in home.metas)
assert html.index('id="journal"') < html.index('id="closing-heading"')
assert '/ink.css' in home.refs
assert (DIST / 'third-party-licenses.txt').is_file()

# The standalone studies keep their original introduction and related links.
# All remaining text, link attributes, and photographs must match the homepage.
original_about = AboutContent(home.path)
assert original_about.sections == 1
study_intro = ('見た目を考え、', 'コードを書き、', '動かして確かめる。', 'GitHub', 'Astro Japan')
study_links = ('https://github.com/jp-knj', 'https://astrojp.connpass.com/')
assert not set(study_intro) & set(original_about.text), 'About introduction and related links were removed'
assert not any(anchor[0] in study_links for anchor in original_about.anchors)
study_text = Counter(original_about.text) + Counter(study_intro)
study_anchors = Counter(original_about.anchors) + Counter(
    (href, '_blank', 'noopener noreferrer', None, None) for href in study_links)
for route in direction_routes:
    page = pages[DIST / route]
    about = AboutContent(page.path)
    assert about.sections == 1 and page.sections == ['about'], route
    assert Counter(about.text) == study_text, f'{route}: About copy changed'
    assert Counter(about.anchors) == study_anchors, f'{route}: About links changed'
    assert Counter(about.images) == Counter(original_about.images), f'{route}: About photographs changed'
    assert 'A little about me.' in page.headings, route
    active = [anchor for anchor in page.anchors if anchor.get('aria-current') == 'page']
    assert len(active) == 1 and active[0].get('href') == '/' + route.removesuffix('index.html'), route
    assert {'/about-directions/a/', '/about-directions/b/', '/about-directions/c/'} <= set(page.refs), route
overview = pages[DIST / 'about-directions/index.html']
cards = [anchor['href'] for anchor in overview.anchors if 'direction-card' in anchor.get('class', '').split()]
assert cards == ['/about-directions/a/', '/about-directions/b/', '/about-directions/c/']
for route in prototype_routes:
    page = pages[DIST / route]
    assert any(meta.get('name') == 'robots' and 'noindex' in meta.get('content', '').split(',')
               for meta in page.metas), f'{route}: Design studies must remain noindex'
    assert '/about-directions.css' in page.refs, route

# Every page gets the same prefetch entry, and route entries are hashed by Astro.
# Reading pages must never import the homepage's canvas bundle. Standalone
# design studies use only Astro's shared prefetch entry, outside the production shell.
common_modules = set.intersection(*(set(page.modules) for page in production_pages.values()))
assert len(common_modules) == 1, 'All routes must share the prefetch entry'
for route in prototype_routes:
    page = pages[DIST / route]
    assert len(page.modules) == 1 and set(page.modules) == common_modules, \
        f'{route}: Static design studies must only load the shared prefetch entry'
home_modules = set(home.modules) - common_modules
assert len(home_modules) == 1
for page in production_pages.values():
    assert len(page.modules) == 2 and all(ref and ref.startswith('/_astro/') for ref in page.modules)
    assert all(anchor.get('data-astro-prefetch') == 'false' for anchor in page.anchors if anchor.get('href') == '/feed.xml')
    if page is not home:
        assert home_modules.isdisjoint(page.modules)

checked = 0
for page in pages.values():
    for ref in page.refs:
        url = urlsplit(ref)
        if url.scheme or url.netloc:
            continue
        path = DIST / unquote(url.path).lstrip('/') if url.path.startswith('/') else page.path.parent / unquote(url.path)
        if path.is_dir():
            path /= 'index.html'
        assert path.is_file(), f'{page.path.relative_to(DIST)} → {ref}'
        if url.fragment and path.suffix == '.html':
            assert unquote(url.fragment) in pages[path].ids, f'Missing anchor: {ref}'
        checked += 1
# Follow literal module/asset references from production HTML. Public files are
# copied verbatim by Astro, so unused modules and assets need their own check.
reachable = set()
pending = [(page.path, ref) for page in pages.values() for ref in page.refs]
quoted_asset = re.compile(r'''["'`]([^"'`\s]+\.(?:m?js|css|png|webp|svg|woff2|zip)(?:\?[^"'`\s]*)?)["'`]''')
css_url = re.compile(r'''url\(\s*(?:"([^"]*)"|'([^']*)'|([^\s)]+))\s*\)''')
while pending:
    source, ref = pending.pop()
    url = urlsplit(ref)
    if url.scheme or url.netloc or not url.path:
        continue
    path = (DIST / unquote(url.path).lstrip('/') if url.path.startswith('/') else source.parent / unquote(url.path)).resolve()
    if path.is_dir():
        path /= 'index.html'
    assert path.is_file(), f'{source.relative_to(DIST)} references missing asset: {ref}'
    if path in reachable:
        continue
    reachable.add(path)
    if path.suffix in ('.js', '.mjs', '.css'):
        text = path.read_text()
        css_refs = [next(value for value in match.groups() if value is not None)
                    for match in css_url.finditer(text)]
        pending.extend((path, ref) for ref in quoted_asset.findall(text) + css_refs)

public = ROOT / 'public'
assets = [path for path in public.rglob('*')
          if path.is_file() and path.suffix in ('.js', '.mjs', '.css', '.png', '.webp', '.svg', '.woff2', '.zip')]
unused = [str(path.relative_to(ROOT)) for path in assets
          if (DIST / path.relative_to(public)).resolve() not in reachable]
# Retained artwork can still be used by archived components; missing referenced assets fail above.
bundles = set(DIST.rglob('*.js'))
assert bundles <= reachable, f'Unreachable JavaScript bundles: {bundles - reachable}'
print(f'{len(content_pages)} pages; {len(redirects)} redirects; {len(items)} Journal/feed entries; {checked} local references; {len(assets) - len(unused)} reachable public assets; {len(bundles)} JS bundles; Ink content, controls, anchors and loading passed')

