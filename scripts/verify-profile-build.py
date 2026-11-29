#!/usr/bin/env python3
"""Check production routes, profile content, anchors and reachable public assets."""
from pathlib import Path
from html.parser import HTMLParser
from urllib.parse import urlsplit, unquote
from email.utils import parsedate_to_datetime
from xml.etree import ElementTree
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
        self.class_scopes = {}
        self.stack = []
        self.frames = []
        self.landmarks = []
        self.dialog_frames = []
        self.in_heading = False
        self.feed(path.read_text())

    def handle_starttag(self, tag, pairs):
        attrs = dict(pairs)
        ancestors = [parent for _, parent in self.stack if 'data-page-frame' in parent]
        if 'data-page-frame' in attrs:
            self.frames.append(attrs)
        classes = attrs.get('class', '').split()
        if ('data-site-header' in attrs or (tag == 'main' and attrs.get('id') == 'main')
                or (tag == 'footer' and any(name in classes for name in ('site-footer', 'reading-footer')))):
            self.landmarks.append((tag, ancestors))
        if tag == 'dialog':
            self.dialog_frames.append(ancestors)
        if tag not in {'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr'}:
            self.stack.append((tag, attrs))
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
        for name in ('src', 'href'):
            if name in attrs and attrs[name]:
                self.refs.append(attrs[name])
        if attrs.get('srcset'):
            self.refs.extend(candidate.strip().split()[0] for candidate in attrs['srcset'].split(','))

    def handle_data(self, value):
        if self.in_heading:
            self.heading += value

    def handle_endtag(self, tag):
        for index in range(len(self.stack) - 1, -1, -1):
            if self.stack[index][0] == tag:
                del self.stack[index:]
                break
        if tag in ('h2', 'h3') and self.in_heading:
            self.headings.append(self.heading_label or self.heading.strip())
            self.in_heading = False

pages = {path: Page(path) for path in DIST.rglob('*.html')}
home = pages[DIST / 'index.html']
article_routes = {f'journal/{path.stem}/index.html' for path in (ROOT / 'content/journal').glob('*.md')}
redirects = {
    'works/water-field/index.html': '/journal/water-field/',
    'works/astro-rust/index.html': '/journal/astro-rust/',
}
expected_routes = {'index.html', 'journal/index.html'} | article_routes | redirects.keys()
assert {str(path.relative_to(DIST)) for path in pages} == expected_routes
content_pages = {path: page for path, page in pages.items() if str(path.relative_to(DIST)) not in redirects}
for page in content_pages.values():
    assert len(page.frames) == 1, f'{page.path}: expected one shared page frame'
    assert 'site-frame' in page.frames[0].get('class', '').split()
    assert [tag for tag, _ in page.landmarks] == ['header', 'main', 'footer']
    assert all(len(ancestors) == 1 and ancestors[0] is page.frames[0]
               for _, ancestors in page.landmarks), f'{page.path}: header, main and footer must share their frame'
    assert all(not ancestors for ancestors in page.dialog_frames), 'Dialogs must stay outside the page frame'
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
page = home
assert len(page.panels) == 3
assert len(page.buttons) == 3
assert all('hidden' not in attrs for attrs in page.panels), 'No-JS panels must all be readable'
assert {'about', 'study', 'profile-letters', 'profile-city', 'profile-language'} <= page.ids
assert [p['data-profile-panel'] for p in page.panels] == ['letters', 'city', 'language']
assert {'Learning by making', 'Life in Hangzhou & Tokyo', 'Across borders'} <= set(page.headings)
for button in page.buttons:
    assert button['aria-controls'] in page.ids
    assert button['aria-pressed'] in ('true', 'false')
html = page.path.read_text()
for text in ('Kenjiです。', '山口県出身。', '見た目で伝えること。', 'Astro Japan', 'Talks', '新しいタブで開く'):
    assert text in html, text
assert html.count('data-profile-gallery') == 1
assert html.count('data-gallery-canvas') == 1
gallery_images = [image for image in page.images if 'data-gallery-photo' in image]
assert len(gallery_images) == html.count('data-gallery-image ')
assert gallery_images
assert all(image['loading'] == 'lazy' and image['alt'] for image in gallery_images)
assert all(0 < int(image[axis]) <= 2048 for image in gallery_images for axis in ('width', 'height'))
assert all(0 <= float(image[axis]) <= 1 for image in gallery_images for axis in ('data-object-x', 'data-object-y'))
for image in gallery_images:
    position = re.fullmatch(r'object-position:([\d.e+-]+)% ([\d.e+-]+)%', image['style'])
    assert position, 'Every photo must declare its shared HTML/GPU crop position'
    assert all(abs(float(position[i + 1]) - float(image[f'data-object-{axis}']) * 100) < 1e-8
               for i, axis in enumerate(('x', 'y')))
assert 'data-reflection-study' not in html
assert 'data-reflection-motion' not in html
assert 'data-profile-model' not in html
assert re.search(r'<canvas[^>]+aria-hidden="true"', html)
html = home.path.read_text()
hero = next(image for image in home.images if image.get('id') == 'hero-background-image')
assert hero['src'].startswith('/_astro/') and hero['src'].endswith('.webp')
assert (hero['width'], hero['height'], hero['fetchpriority']) == ('1672', '941', 'high')
preloads = [link for link in home.links if link.get('as') == 'image']
assert len(preloads) == 1 and preloads[0]['href'] == hero['src'], 'Preload the exact Hero URL once'
assert preloads[0]['type'] == 'image/webp' and preloads[0]['fetchpriority'] == 'high'
assert not list(DIST.rglob('water-sky-dappled*.png')), 'The original PNG must not ship'
assert 'water-sky-dappled' in hero['src']
assert {'/assets/closing-stipple/desktop.svg', '/assets/closing-stipple/mobile.svg'} <= set(home.refs)
stipple = next(image for image in home.images if 'closing-stipple' in image.get('src', ''))
assert stipple['loading'] == 'lazy' and stipple['alt'] == ''
assert {'/assets/hero-stipple/desktop.svg', '/assets/hero-stipple/mobile.svg'} <= set(home.refs)
hero_stipple = next(image for image in home.images if '/hero-stipple/' in image.get('src', ''))
assert hero_stipple['alt'] == '' and hero_stipple['loading'] == 'lazy'
assert 'Playground' not in html and 'Always curious.' not in html
assert html.index('id="journal"') < html.index('id="closing-heading"')
assert 'ソースと反映ガイドをダウンロード' not in html
assert (ROOT / 'README.md').read_text().strip() == '# Kenji'

# Check the generated selectors, including elements created by JavaScript:
# their ancestor carries the component scope while the new canvas/letter does not.
page = home
css = '\n'.join((DIST / ref.lstrip('/')).read_text() for ref in page.refs if ref.endswith('.css'))
css += '\n' + '\n'.join(re.findall(r'<style[^>]*>(.*?)</style>', page.path.read_text(), re.S))
classes = ['profile-section', 'gallery-stage', 'gallery-images', 'gallery-topics', 'gallery-copy']
classes += ['site-header', 'cloth-hero', 'selected-works', 'journal-section', 'floating-collection', 'closing', 'site-footer', 'social-links', 'interaction-notice']
for name in classes:
    scopes = page.class_scopes.get(name, set())
    assert scopes, f'{name} must retain its Astro component scope'
    assert any(f'.{name}[{scope}]' in css for scope in scopes), f'Missing scoped CSS for {name}'
dynamic = [('floating-collection', 'fc-html-canvas'), ('#hero-heading', 'hero-letter')]
for ancestor, child in dynamic:
    selector = re.escape(ancestor if ancestor.startswith('#') else '.' + ancestor)
    assert re.search(selector + r'\[data-astro-cid-[^\]]+\]\s+\.' + child + r'(?=[\s,{:])', css), f'Missing bounded dynamic style: {child}'
assert not any(ref in page.refs for ref in ('/hero.css', '/portfolio.css', '/profile-landscape.css', '/floating-collection.css', '/water-list.css', '/social-links.css', '/interaction-notice.css'))

# Every page gets the same prefetch entry, and route entries are hashed by Astro.
# Reading pages must never import the homepage's canvas bundle.
common_modules = set.intersection(*(set(page.modules) for page in content_pages.values()))
assert len(common_modules) == 1, 'All routes must share the prefetch entry'
home_modules = set(home.modules) - common_modules
assert len(home_modules) == 1
for page in content_pages.values():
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
css_url = re.compile(r'''url\(\s*["']?([^"')\s]+)''')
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
        pending.extend((path, ref) for ref in quoted_asset.findall(text) + css_url.findall(text))

public = ROOT / 'public'
assets = [path for path in public.rglob('*')
          if path.is_file() and path.suffix in ('.js', '.mjs', '.css', '.png', '.webp', '.svg', '.woff2', '.zip')]
unused = [str(path.relative_to(ROOT)) for path in assets
          if (DIST / path.relative_to(public)).resolve() not in reachable]
assert not unused, f'Public assets unreachable from production pages: {unused}'
bundles = set(DIST.rglob('*.js'))
assert bundles <= reachable, f'Unreachable JavaScript bundles: {bundles - reachable}'
print(f'{len(content_pages)} pages; {len(redirects)} redirects; {len(items)} Journal/feed entries; {checked} local references; {len(assets)} reachable public assets; {len(bundles)} JS bundles; shared frames, scoped CSS, profile copy, controls, anchors and loading passed')
