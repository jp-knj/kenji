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
        self.image_link = None
        self.links = []
        self.anchors = []
        self.modules = []
        self.metas = []
        self.class_scopes = {}
        self.in_heading = False
        self.feed(path.read_text())

    def handle_starttag(self, tag, pairs):
        attrs = dict(pairs)
        if tag == 'meta':
            self.metas.append(attrs)
            if attrs.get('property', attrs.get('name')) in ('og:image', 'twitter:image'):
                image_url = urlsplit(attrs.get('content', ''))
                if image_url.netloc == 'yohaku.fyi':
                    self.refs.append(image_url.path)
        if tag == 'img':
            self.images.append({**attrs, '_link': self.image_link})
        if tag == 'link':
            self.links.append(attrs)
        if tag == 'a':
            self.anchors.append(attrs)
            self.image_link = attrs.get('href')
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
        if tag == 'button':
            self.buttons.append(attrs)
        if tag in ('h2', 'h3'):
            self.in_heading = True
            self.heading = ''
            self.heading_label = attrs.get('aria-label')
        for name in ('src', 'href', 'data-ink-image', 'data-print-original', 'data-ink-original'):
            if name in attrs and attrs[name]:
                self.refs.append(attrs[name])
        if attrs.get('srcset'):
            self.refs.extend(candidate.strip().split()[0] for candidate in attrs['srcset'].split(','))

    def handle_data(self, value):
        if self.in_heading:
            self.heading += value

    def handle_endtag(self, tag):
        if tag == 'a':
            self.image_link = None
        if tag in ('h2', 'h3') and self.in_heading:
            self.headings.append(self.heading_label or self.heading.strip())
            self.in_heading = False

pages = {path: Page(path) for path in DIST.rglob('*.html')}
home = pages[DIST / 'index.html']
article_routes = {f'journal/{path.stem}/index.html' for path in (ROOT / 'content/journal').glob('*.md')}
redirects = {
    'works/water-field/index.html': '/journal/water-field/',
    'works/astro-rust/index.html': '/journal/astro-rust/',
    'journal/next-chapter/index.html': '/journal/pujiang-life/',
}
expected_routes = {'index.html', 'journal/index.html'} | article_routes | redirects.keys()
assert {str(path.relative_to(DIST)) for path in pages} == expected_routes
content_pages = {path: page for path, page in pages.items() if str(path.relative_to(DIST)) not in redirects}
for route, destination in redirects.items():
    redirect = pages[DIST / route]
    assert any(meta.get('http-equiv') == 'refresh' and meta.get('content') == f'0;url={destination}'
               for meta in redirect.metas), f'{route} must immediately redirect to {destination}'
    assert any(meta.get('name') == 'robots' and meta.get('content') == 'noindex' for meta in redirect.metas)
    assert any(link.get('rel') == 'canonical' and urlsplit(link['href']).path == destination
               for link in redirect.links)
    assert any(anchor.get('href') == destination for anchor in redirect.anchors), 'Redirects need a native fallback link'
    assert (DIST / destination.lstrip('/') / 'index.html') in content_pages

# Editorial order includes the external Zenn article. The RSS feed contains
# listed local articles only, newest first. Archived URLs remain accessible.
article_urls = {'/' + route.removesuffix('index.html') for route in article_routes}
archive = pages[DIST / 'journal/index.html']
archive_urls = [anchor['href'] for anchor in archive.anchors if 'data-journal-entry' in anchor]
listed_urls = ['/journal/why-yohaku/', '/journal/astro-rust/', '/journal/logo-motion/', '/journal/pujiang-life/']
zenn_url = 'https://zenn.dev/ignorant_kenji/articles/6f501784ee2812'
assert archive_urls == listed_urls[:3] + [zenn_url] + listed_urls[3:]
assert '/journal/next-chapter/' not in home.refs + archive.refs
pujiang = pages[DIST / 'journal/pujiang-life/index.html']
article_photos = [image for image in pujiang.images if image['src'].startswith('/assets/journal/pujiang-life/')]
assert len(article_photos) == 6
assert all(image.get('alt') and image.get('srcset') and image.get('sizes') for image in article_photos)
assert all(image.get('loading') == 'lazy' and image.get('decoding') == 'async' for image in article_photos)
assert all(int(image['width']) > 0 and int(image['height']) > 0 for image in article_photos)
assert len(pujiang.headings) == 4
items = ElementTree.parse(DIST / 'feed.xml').findall('./channel/item')
assert len(items) == len(listed_urls)
assert {urlsplit(item.findtext('link')).path for item in items} == set(listed_urls)
assert all(item.findtext('guid') == item.findtext('link') for item in items)
assert all(urlsplit(item.findtext('link')).netloc == 'yohaku.fyi' for item in items)
feed_dates = [parsedate_to_datetime(item.findtext('pubDate')) for item in items]
assert feed_dates == sorted(feed_dates, reverse=True)
for route in article_routes:
    article = pages[DIST / route]
    assert 'article-topline' not in article.path.read_text(), 'Articles start with the opening directly beneath the shared header'
    assert any(anchor.get('href') == '/journal/' and anchor.get('aria-current') == 'page'
               for anchor in article.anchors)
assert '/journal/why-yohaku/' in home.refs
assert not {'/journal/water-field/', '/journal/beyond-a-title/', '/journal/clouds-and-dots/'} & set(home.refs + archive.refs)
for page in content_pages.values():
    assert not any(urlsplit(ref).path.startswith('/works/') for ref in page.refs), 'Use Journal URLs directly'
assert home.sections == ['top', 'works-section', 'about', 'journal', 'contact'], home.sections
# The Ink homepage keeps real headings, links and photographs without JavaScript.
html = home.path.read_text()
assert {'Things made.', 'A little about me.', 'In the making.', 'Keep in touch.'} <= set(home.headings)
assert {'top', 'works', 'about', 'journal', 'contact'} <= home.ids
for text in ('Kenji Wu', '吴 健治', '株式会社プレイド', 'デザイン組織に所属するデザインエンジニア', 'GoやRustを使った開発', 'Astroチームと協力して', 'アントワープ中央駅', 'GitHub', '新しいタブで開く'):
    assert text in html, text
for omitted in ('PORTFOLIO &amp; JOURNAL', 'HANGZHOU', 'DESIGN ENGINEER',
                '01 — HELLO', 'A place for curiosity.', 'SELECTED WORKS',
                'NOTES &amp; TALKS', 'ELSEWHERE', 'A PERSONAL FIELD NOTE'):
    assert omitted not in html, omitted
# About keeps seven distinct photographs with their own captions and native
# images. All seven photographs have preprinted native pictures and separate
# originals for the shared point-print renderer.
about_html = html.split('id="about"', 1)[1].split('</section>', 1)[0]
assert about_html.count('<figure ') == 7
assert about_html.count('<img ') == 7
assert about_html.count('<figcaption') == 7
about_sources = re.findall(r'<img\b[^>]*src="([^"]+)"', about_html)
assert len(set(about_sources)) == 7, 'Each About image should show a different photograph'
assert about_html.count('data-shared-print="photo"') == 7
about_images = [image for image in home.images if image.get('src') in about_sources]
assert len(about_images) == 7
assert all('about-' in image['src'] and '-print' in image['src']
           and image.get('data-print-original') and image['src'] != image['data-print-original']
           for image in about_images), 'About must keep printed pictures when JavaScript or WebGL is unavailable'
assert 'about-station-person' not in about_html
for caption in ('上海 安福路', 'FOSDEM', 'ベルギー アントワープ中央駅', 'JSNation', '浙江省 杭州 平海路', '浙江省 杭州 西湖'):
    assert caption in about_html, caption
assert 'data-print-reset' not in html and 'data-about-pause' not in html
# Hero and Works use inline artwork; paper backgrounds need no photograph.
assert 'ink-water-source' not in html
assert 'data-ink-letter' not in html
hero_html = html.split('id="top"', 1)[1].split('</section>', 1)[0]
assert 'hero-image-reveal' not in home.ids
assert 'data-ink-image' not in hero_html
assert hero_html.count('<button') == 1 and 'data-print-replay' not in hero_html
assert 'data-hero-topics' in hero_html and hero_html.count('data-topic-word') == 4
assert all(word in hero_html for word in ('つくる', '歩く', '暮らす', '考える'))
assert '余白に、' in hero_html and '遊びごころを。' in hero_html
assert 'ソフトウェア開発で試したこと、旅や暮らしで気づいたことを、写真やコードとともに綴ります。' in hero_html
assert hero_html.count('class="hero-graphic"') == 1
assert all(f'class="hero-graphic-{letter}"' in hero_html for letter in 'yohaku')
assert hero_html.count('data-logo-field') == 1
for page in content_pages.values():
    assert 'data-fluid-heading' not in page.path.read_text(), 'Native headings remain readable during shared artwork transitions'

work_html = html.split('id="works-section"', 1)[1].split('</section>', 1)[0]
assert '<button' not in work_html and 'インクを通す' not in work_html
assert 'data-print-horizontal' not in work_html and 'work-tools' not in work_html
assert work_html.count('data-image-hover') == 2 and work_html.count('<svg') == 2
assert 'data-shared-print' not in work_html and 'data-fluid-surface' not in work_html
work_links = [anchor for anchor in home.anchors if 'work-link' in anchor.get('class', '').split()]
assert [anchor['href'] for anchor in work_links] == ['/journal/why-yohaku/', '/journal/pujiang-life/']
assert all(anchor.get('target') is None for anchor in work_links)
assert 'Life in China' in home.headings
assert '中国、浦江での暮らし' in work_html
assert '日本を拠点に、家族で購入した家がある中国、浦江を定期的に訪れています。' in work_html
assert 'datetime="2026-12-15"' in work_html
assert about_html.count('data-image-hover') == 0
assert about_html.count('photo-processed') == 2
assert 'data-ink-roll' not in work_html + about_html, 'Works and About have no automatic ink pass'
journal_html = html.split('id="journal"', 1)[1].split('</section>', 1)[0]
assert 'data-local-hover' in journal_html and 'data-journal-tilt' not in journal_html
assert journal_html.count('data-shared-print="photo"') == 1
assert journal_html.count('data-image-hover') == journal_html.count('data-journal-entry')
journal_links = [anchor for anchor in home.anchors if 'data-journal-entry' in anchor]
diagnostics_url = 'https://github.com/jp-knj/astro-diagnostics'
assert [anchor['href'] for anchor in journal_links] == [
    '/journal/astro-rust/', '/journal/logo-motion/', zenn_url, diagnostics_url,
]
diagnostics = journal_links[-1]
assert diagnostics['data-ink-title'] == 'astro-diagnostics'
assert diagnostics.get('target') == '_blank' and diagnostics.get('rel') == 'noopener noreferrer'
assert 'Astroのサイトを検査する開発ツール。' in journal_html
diagnostics_image = next(image for image in home.images if image['src'] == diagnostics['data-ink-image'])
assert int(diagnostics_image['width']) * 4 == int(diagnostics_image['height']) * 5
assert len({anchor['data-ink-image'] for anchor in journal_links}) == 4
preview_links = [anchor for anchor in home.anchors if 'data-journal-preview-link' in anchor]
assert len(preview_links) == 1, 'The Home preview image must be a native link'
preview_link = preview_links[0]
assert all(preview_link.get(name) == journal_links[0].get(name) for name in ('href', 'target', 'rel'))
assert preview_link['aria-label'] == journal_links[0]['data-ink-title']
preview_rail = re.search(r'<div\b[^>]*class="journal-preview-rail"[^>]*>', html).group()
assert 'aria-hidden' not in preview_rail, 'The preview link must be available to assistive technology'
archive_links = [anchor for anchor in archive.anchors if 'data-journal-entry' in anchor]
archive_previews = [anchor for anchor in archive.anchors if 'data-journal-preview-link' in anchor]
assert len(archive_previews) == 1, 'The archive shares the native showcase preview link'
assert archive_previews[0]['href'] == archive_links[0]['href']
assert archive_previews[0]['aria-label'] == archive_links[0]['data-ink-title']
assert archive_previews[0].get('target') is None
home_journal_images = {anchor['href']: anchor['data-ink-image'] for anchor in journal_links}
for anchor in archive_links:
    assert anchor.get('data-ink-image'), 'Every archived article needs a preview image'
    if anchor['href'] == zenn_url:
        assert anchor.get('target') == '_blank'
        continue
    assert anchor.get('target') is None, 'Local articles keep native same-tab navigation'
    if anchor['href'] in home_journal_images:
        assert anchor['data-ink-image'] == home_journal_images[anchor['href']]
    article_page = pages[DIST / anchor['href'].lstrip('/') / 'index.html']
    cover = [image for image in article_page.images if 'data-print-source' in image]
    assert len(cover) == 1
    assert cover[0].get('data-print-original', cover[0]['src']) == anchor.get('data-ink-original', anchor['data-ink-image']), 'Covers and thumbnails must share the original artwork'
    thumbnails = [image for image in archive.images if image.get('_link') == anchor['href']]
    assert thumbnails and all(int(image['width']) * 4 == int(image['height']) * 5 for image in thumbnails), 'List assets must be 5:4 before scripts load'
    assert cover[0]['src'] == anchor['data-ink-image'], 'One artwork is shared by list and article'
    assert int(cover[0]['width']) * 4 == int(cover[0]['height']) * 5
archive_html = archive.path.read_text()
assert archive_html.count('data-journal-preview-image') == 1
assert archive_html.count('data-journal-ink-transition') == 1
assert 'data-journal-variant="showcase"' in archive_html
assert 'data-local-hover' in archive_html and 'data-journal-tilt' not in archive_html
assert archive_html.count('data-image-hover') == len(archive_links)
assert 'data-article-progress' not in archive_html
assert re.search(r'<h1\b[^>]*id="journal-heading"', archive_html)
assert archive_html.count('data-shared-print="photo"') == 1
assert archive_html.count('data-shared-print="paper"') == 1
assert archive.class_scopes['journal-title'] == home.class_scopes['journal-title']
assert archive.class_scopes['journal-heading'] == home.class_scopes['journal-heading']
assert all(image.get('alt') is not None and image.get('width') and image.get('height')
           for image in archive.images)
assert all('aria-expanded' not in anchor for anchor in journal_links)
assert all(anchor.get('target') == '_blank' and anchor.get('rel') == 'noopener noreferrer' for anchor in journal_links if anchor['href'] == zenn_url)
assert html.count('data-journal-preview-image') == 1
assert html.count('data-journal-ink-transition') == 1
assert 'data-journal-cursor' not in html
assert sum('data-ink-preview-trigger' in anchor for anchor in home.anchors) == 4, 'All Home articles select the adjacent preview'
for page in content_pages.values():
    assert {'/view-transitions.css', '/view-transitions.js'} <= set(page.refs)
    assert 'interaction-notice' not in page.ids, 'Article navigation must not open an interaction dialog'
    page_html = page.path.read_text()
    headers = re.findall(r'<header\b[^>]*\bdata-site-header\b[^>]*>.*?</header>', page_html, re.S)
    assert len(headers) == 1, 'Each document has one fixed header snapshot'
    header = headers[0]
    assert re.findall(r'href="([^"]+)"', header) == ['#top' if page is home else '/', '/journal/'], 'The shared header contains the brand and Journal link'
    assert page.class_scopes['site-header'] == home.class_scopes['site-header']
    assert page.class_scopes['site-footer'] == home.class_scopes['site-footer']
    footer = re.search(r'<footer\b[^>]*>.*?</footer>', page_html, re.S).group()
    assert '© 2026 Kenji Wu' in footer
    assert not any('data-loading-replay' in button for button in page.buttons), 'The loading replay control is retired'
    loading = re.findall(r'<div\b[^>]*data-loading-screen\b[^>]*>', page_html)
    assert len(loading) == 1 and f'data-loading-auto="{str(page is home).lower()}"' in loading[0]
    if page is not home:
        assert 'closing-heading' not in page.ids
        assert ('compact' in page.class_scopes) == (page is not archive)
        assert '/subpages.css' not in page.refs, 'Reading styles are scoped to Astro components'
assert 'data-ink-motion' not in html
assert 'data-page-liquid' not in html
assert 'data-liquid-theme' not in html
assert 'data-fluid-surface' not in html
assert 'data-fluid-canvas' not in html
assert 'data-about-stipple' not in html and 'about-stipple-canvas' not in html
assert 'data-paper-cloth ' not in html
assert all(image.get('alt') is not None for image in home.images)
photos = [image for image in home.images if image.get('alt')]
assert len(photos) == 7
assert all(any(place in image['alt'] for image in photos) for place in ('杭州', '壁画', 'Kenji', '駅', 'JSNation'))
assert all(place in html for place in ('杭州', '上海', 'ベルギー'))
assert 'data-lake-motion' not in html
assert 'motion-panel' not in home.ids
assert 'data-motion-settings' not in html and '動きの設定' not in html
assert all(image.get('loading') == 'lazy' for image in photos)
assert all(int(image[axis]) > 0 for image in home.images for axis in ('width', 'height'))
preloads = [link for link in home.links if link.get('as') == 'image']
assert not preloads, 'The inline Hero must not preload a hidden photograph'
journal_cta = [anchor for anchor in home.anchors if anchor.get('href') == '#journal']
assert len(journal_cta) == 1
cta_html = re.search(r'<a\b[^>]*href="#journal"[^>]*>(.*?)</a>', hero_html, re.S).group(1)
assert re.sub(r'<[^>]+>', '', cta_html).strip() == '↓'
assert journal_cta[0].get('aria-label') == '記事を読む'
assert re.search(r'<span\b[^>]*aria-hidden="true"[^>]*>↓</span>', cta_html)
for page in content_pages.values():
    assert any(meta.get('name') == 'theme-color' and meta.get('content') == '#f6f3ea' for meta in page.metas)
assert html.index('id="journal"') < html.index('id="closing-heading"')
assert '/ink.css' not in home.refs and '/display-fonts.css' not in home.refs
assert (DIST / 'third-party-licenses.txt').is_file()

# Social cards use the supplied artwork and production URLs. They are metadata,
# not eager page images; the asset still participates in reachability checks.
meta = {entry.get('property', entry.get('name')): entry.get('content') for entry in home.metas}
assert meta['og:url'] == 'https://yohaku.fyi/'
assert meta['og:type'] == 'website' and meta['og:site_name'] == 'Yohaku'
assert meta['og:title'] == meta['twitter:title'] == 'Yohaku'
assert meta['og:description'] == meta['twitter:description'] == meta['description']
assert meta['og:image'] == meta['twitter:image'] == 'https://yohaku.fyi/assets/yohaku-ogp.png'
assert meta['og:image:type'] == 'image/png'
assert (meta['og:image:width'], meta['og:image:height']) == ('1200', '630')
assert meta['og:image:alt'] == meta['twitter:image:alt'] and meta['og:image:alt']
assert meta['twitter:card'] == 'summary_large_image'
og_image = (DIST / 'assets/yohaku-ogp.png').read_bytes()
assert og_image[:8] == b'\x89PNG\r\n\x1a\n'
assert (int.from_bytes(og_image[16:20], 'big'), int.from_bytes(og_image[20:24], 'big')) == (1200, 630)
assert og_image == (ROOT / 'public/assets/yohaku-ogp.png').read_bytes()
assert all('yohaku-ogp.png' not in image['src'] for image in home.images)
for page in content_pages.values():
    canonical_links = [link['href'] for link in page.links if link.get('rel') == 'canonical']
    route = str(page.path.relative_to(DIST)).removesuffix('index.html')
    assert canonical_links == ['https://yohaku.fyi/' + route]

# Every page gets the same prefetch entry, and route entries are hashed by Astro.
# Reading pages must never import the homepage's canvas bundle.
common_modules = set.intersection(*(set(page.modules) for page in content_pages.values()))
assert len(common_modules) == 1, 'All routes must share the prefetch entry'
home_modules = set(home.modules) - common_modules
assert len(home_modules) == 1
for page in content_pages.values():
    assert len(page.modules) == 2
    assert all(ref and ref.startswith('/_astro/') for ref in page.modules)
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
        # Runtime CSS URLs (for example an embedded SVG font data URL) are not
        # literal files. Their static fetch sources are checked separately.
        css_refs = [ref for ref in css_refs if '${' not in ref]
        pending.extend((path, ref) for ref in quoted_asset.findall(text) + css_refs)

public = ROOT / 'public'
assets = [path for path in public.rglob('*')
          if path.is_file() and path.suffix in ('.js', '.mjs', '.css', '.png', '.webp', '.svg', '.woff2', '.zip')]
unused = [str(path.relative_to(ROOT)) for path in assets
          if (DIST / path.relative_to(public)).resolve() not in reachable]
# The default thumbnail in src/data/home.ts is used for entries without a visual.
# Current entries all supply one, so this deliberate fallback is not in the HTML.
fallback_assets = {'public/assets/water-field-points.svg'}
assert set(unused) <= fallback_assets, f'Unused public assets: {set(unused) - fallback_assets}'
bundles = set(DIST.rglob('*.js'))
assert bundles <= reachable, f'Unreachable JavaScript bundles: {bundles - reachable}'
print(f'{len(content_pages)} pages; {len(redirects)} redirects; {len(items)} Journal/feed entries; {checked} local references; {len(assets) - len(unused)} reachable public assets; {len(bundles)} JS bundles; Ink content, controls, anchors and loading passed')
