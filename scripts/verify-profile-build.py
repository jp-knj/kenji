#!/usr/bin/env python3
"""Check production routes, profile content, anchors and reachable public assets."""
from pathlib import Path
from html.parser import HTMLParser
from urllib.parse import urlsplit, unquote
import json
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
        self.class_scopes = {}
        self.in_heading = False
        self.feed(path.read_text())

    def handle_starttag(self, tag, pairs):
        attrs = dict(pairs)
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
        if tag == 'h2':
            self.in_heading = True
            self.heading = ''
            self.heading_label = attrs.get('aria-label')
        for name in ('src', 'href'):
            if name in attrs and attrs[name]:
                self.refs.append(attrs[name])

    def handle_data(self, value):
        if self.in_heading:
            self.heading += value

    def handle_endtag(self, tag):
        if tag == 'h2' and self.in_heading:
            self.headings.append(self.heading_label or self.heading.strip())
            self.in_heading = False

pages = {path: Page(path) for path in DIST.rglob('*.html')}
home = pages[DIST / 'index.html']
expected_routes = {'index.html', 'journal/index.html', 'journal/clouds-and-dots/index.html',
                   'journal/beyond-a-title/index.html', 'works/water-field/index.html',
                   'works/astro-rust/index.html'}
assert {str(path.relative_to(DIST)) for path in pages} == expected_routes
assert home.sections == ['top', 'works', 'about', 'journal'], home.sections
page = home
assert len(page.panels) == 3
assert len(page.buttons) == 3
assert all('hidden' not in attrs for attrs in page.panels), 'No-JS panels must all be readable'
assert {'about', 'study', 'profile-letters', 'profile-city', 'profile-language'} <= page.ids
assert [p['data-profile-panel'] for p in page.panels] == ['letters', 'city', 'language']
assert {'Looking closer', 'Live in Hangzhou', 'Communicate with them'} <= set(page.headings)
for button in page.buttons:
    assert button['aria-controls'] in page.ids
    assert button['aria-pressed'] in ('true', 'false')
html = page.path.read_text()
for text in ('Kenjiです。', '山口県出身。', '見た目で伝えること。', '見え方をつくる', '仕組みをつくる', '人と伝え合う', 'Astro Japan', 'Talks', '新しいタブで開く'):
    assert text in html, text
assert html.count('data-profile-landscape') == 1
assert html.count('data-profile-model') == 1
assert 'data-reflection-study' not in html
assert 'data-reflection-motion' not in html
assert 'data-profile-model' in html
assert re.search(r'<canvas[^>]+aria-hidden="true"', html)
assert 'data-initial-scene="letters"' in home.path.read_text()
html = home.path.read_text()
assert html.count('/assets/water-clouds-hero.png') == 2, 'Hero image and preload only'
assert 'Playground' not in html and 'Always curious.' not in html
assert html.index('id="journal"') < html.index('id="closing-heading"')
assert 'ソースと反映ガイドをダウンロード' not in html
assert (ROOT / 'README.md').read_text().strip() == '# Kenji'

# Check the generated selectors, including elements created by JavaScript:
# their ancestor carries the component scope while the new canvas/letter does not.
page = home
css = '\n'.join((DIST / ref.lstrip('/')).read_text() for ref in page.refs if ref.endswith('.css'))
css += '\n' + '\n'.join(re.findall(r'<style[^>]*>(.*?)</style>', page.path.read_text(), re.S))
classes = ['profile-section', 'profile-landscape', 'kp-stage', 'kp-tabs', 'kp-copy']
classes += ['site-header', 'cloth-hero', 'selected-works', 'journal-section', 'floating-collection', 'closing', 'site-footer', 'social-links', 'interaction-notice']
for name in classes:
    scopes = page.class_scopes.get(name, set())
    assert scopes, f'{name} must retain its Astro component scope'
    assert any(f'.{name}[{scope}]' in css for scope in scopes), f'Missing scoped CSS for {name}'
dynamic = [('kp-stage', 'kp-html-canvas')]
dynamic += [('floating-collection', 'fc-html-canvas'), ('#hero-heading', 'hero-letter')]
for ancestor, child in dynamic:
    selector = re.escape(ancestor if ancestor.startswith('#') else '.' + ancestor)
    assert re.search(selector + r'\[data-astro-cid-[^\]]+\]\s+\.' + child + r'(?=[\s,{:])', css), f'Missing bounded dynamic style: {child}'
assert not any(ref in page.refs for ref in ('/hero.css', '/portfolio.css', '/profile-landscape.css', '/floating-collection.css', '/water-list.css', '/social-links.css', '/interaction-notice.css'))

model = json.loads((ROOT / 'src/data/hangzhou-point-cloud.json').read_text())
assert len(model['points']) == 7850
visible = [p for p in model['points'] if p[4] not in (2, 3) and not (p[4] == 4 and p[1] < .13)]
assert len(visible) == 5840
assert (ROOT / 'public/assets/profile/hangzhou-static.svg').read_text().count('<circle ') == 6128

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
quoted_asset = re.compile(r'''["']([^"'\s]+\.(?:m?js|css|png|svg|woff2|zip)(?:\?[^"'\s]*)?)["']''')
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
          if path.is_file() and path.suffix in ('.js', '.mjs', '.css', '.png', '.svg', '.woff2', '.zip')]
unused = [str(path.relative_to(ROOT)) for path in assets
          if (DIST / path.relative_to(public)).resolve() not in reachable]
assert not unused, f'Public assets unreachable from production pages: {unused}'
print(f'{len(pages)} pages; {checked} local references; {len(assets)} reachable public assets; scoped CSS, profile copy, controls, anchors and model passed')
