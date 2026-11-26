#!/usr/bin/env python3
"""Verify static profile content, section order and local links after pnpm build."""
from pathlib import Path
from html.parser import HTMLParser
from urllib.parse import urlsplit, unquote
import re

ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / 'dist'
class Page(HTMLParser):
    def __init__(self, path):
        super().__init__(); self.path=path; self.ids=set(); self.refs=[]; self.sections=[]
        self.panels=[]; self.headings=[]; self.in_heading=False; self.heading=''
        self.feed(path.read_text())
    def handle_starttag(self, tag, pairs):
        attrs=dict(pairs)
        if tag=='br' and self.in_heading: self.heading+=' '
        if 'id' in attrs: self.ids.add(attrs['id'])
        if tag=='section' and 'id' in attrs: self.sections.append(attrs['id'])
        if 'data-profile-panel' in attrs: self.panels.append(attrs)
        if tag=='h2': self.in_heading=True; self.heading=''
        for name in ('src','href'):
            if name in attrs and attrs[name]: self.refs.append(attrs[name])
    def handle_data(self, value):
        if self.in_heading: self.heading+=value
    def handle_endtag(self, tag):
        if tag=='h2' and self.in_heading: self.headings.append(self.heading.strip()); self.in_heading=False

pages={path:Page(path) for path in DIST.rglob('*.html')}
home=pages[DIST/'index.html']
assert home.sections==['top','about','works','journal'], home.sections
assert {'Lookingcloser.', 'A city,reflected.', 'In otherwords.'} <= set(home.headings)
assert len(home.panels)==3
assert all('hidden' not in attrs for attrs in home.panels), 'No-JS states must all be readable'
assert {'about','study','works','journal','top'} <= home.ids
html=(DIST/'index.html').read_text()
for text in ('Kenjiです。','山口県出身。','見た目で伝えること。','見え方をつくる','仕組みをつくる','人と伝え合う','Astro Japan','Talks'):
    assert text in html, text
assert html.count('/assets/water-clouds-hero.png')==2, 'Hero image and preload only'
assert 'Playground' not in html
assert html.index('id="journal"') < html.index('id="closing-heading"')
buttons=re.findall(r'<button[^>]+data-profile-scene[^>]*>',html)
assert len(buttons)==3 and all('aria-pressed' in attrs for attrs in buttons)
assert all(href in html for href in ('href="#works"', 'href="/journal/"', 'href="#about"'))
assert 'data-wave-manual' in html
assert 'reflection-study.js' not in html
checked=0
for page in pages.values():
    for ref in page.refs:
        url=urlsplit(ref)
        if url.scheme or url.netloc: continue
        path=(DIST/unquote(url.path).lstrip('/')) if url.path.startswith('/') else page.path.parent/unquote(url.path)
        if path.is_dir(): path/= 'index.html'
        assert path.is_file(), f'{page.path.relative_to(DIST)} → {ref}'
        if url.fragment and path.suffix=='.html':
            assert unquote(url.fragment) in pages[path].ids, f'Missing anchor: {ref}'
        checked+=1
print(f'{len(pages)} pages; {checked} local references; profile HTML and anchors passed')
