#!/usr/bin/env python3
"""Build the self-hosted fonts after changing text in src/, content/, or public/*.js.

Install build dependencies with: python -m pip install fonttools brotli
Run from any directory with: python scripts/subset-fonts.py
The downloaded original font files stay in a temporary cache, outside public/.
"""
from __future__ import annotations

import argparse
import hashlib
from pathlib import Path
import tempfile
from urllib.request import urlopen

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / "public" / "assets" / "fonts"
NAME_CODEPOINTS = {ord(character) for character in "吴健治"}
SOURCES = {
    "syne": {
        "url": "https://raw.githubusercontent.com/google/fonts/8b0a1d0f5983c89bc2b93f1b5fb55f9e252744b5/ofl/syne/Syne%5Bwght%5D.ttf",
        "sha256": "ce5ac77142a65cab2248a1a2ebb740b1d4d9c20b52488877d3ff664d1356104a",
        "cache": "syne-variable.ttf",
        "output": "syne-variable.woff2",
    },
    "zen-kaku-400": {
        "url": "https://kinari.yohaku.dev/_astro/fonts/73d0adfaad0773f8.woff2",
        "sha256": "808ac401470e9d1a6a4282f0a600b9dfbb1e99ad5b211d02bea879dc97caf8f5",
        "cache": "zen-kaku-gothic-new-400.woff2",
        "output": "zen-kaku-gothic-new-400-subset.woff2",
    },
    "zen-kaku-500": {
        "url": "https://kinari.yohaku.dev/_astro/fonts/a43c510199c9c490.woff2",
        "sha256": "325556beb0e6d5a150d04b08829407825ab8063e1a0e391f9742a1238858f894",
        "cache": "zen-kaku-gothic-new-500.woff2",
        "output": "zen-kaku-gothic-new-500-subset.woff2",
    },
    "zen-kaku-700": {
        "url": "https://kinari.yohaku.dev/_astro/fonts/7f9f96089c4fafa6.woff2",
        "sha256": "8dbd5dedc331066bab7c65b1e94d2b34ac32c507eb52345df46f6c4df2a13533",
        "cache": "zen-kaku-gothic-new-700.woff2",
        "output": "zen-kaku-gothic-new-700-subset.woff2",
    },
    "chinese-name": {
        "url": "https://raw.githubusercontent.com/google/fonts/295d98a7a0c17c68f1341eaeea354e7960ea70d3/ofl/notosansjp/NotoSansJP%5Bwght%5D.ttf",
        "sha256": "c2f3b4d463500a2ddcd3849cded1fceeb9fd6d1c32e6cbecd568453ba50fc68f",
        "cache": "noto-sans-jp-variable.ttf",
        "output": "chinese-name-400-subset.woff2",
    },
}


def original_font(spec: dict[str, str], cache: Path) -> Path:
    path = cache / spec["cache"]
    if path.exists() and hashlib.sha256(path.read_bytes()).hexdigest() == spec["sha256"]:
        return path
    with urlopen(spec["url"], timeout=60) as response:
        data = response.read()
    if hashlib.sha256(data).hexdigest() != spec["sha256"]:
        raise RuntimeError(f"Source font changed: {spec['url']}. Review the font before updating its checksum.")
    path.write_bytes(data)
    return path


def is_japanese(codepoint: int) -> bool:
    return (0x3000 <= codepoint <= 0x30FF or 0x3400 <= codepoint <= 0x9FFF
            or 0xFF01 <= codepoint <= 0xFFEF)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", type=Path,
                        default=Path(tempfile.gettempdir()) / "knj-font-sources")
    args = parser.parse_args()
    args.cache.mkdir(parents=True, exist_ok=True)
    ASSETS.mkdir(parents=True, exist_ok=True)
    inputs = sorted(path for folder in ("src", "content", "public")
                    for path in (ROOT / folder).rglob("*")
                    if path.suffix in {".astro", ".md", ".html", ".js", ".ts"})
    characters = set("".join(path.read_text(encoding="utf-8") for path in inputs))
    # Keep ordinary punctuation and kana useful for short edits between builds.
    codepoints = {ord(character) for character in characters}
    codepoints.update(range(0x20, 0x7F))
    codepoints.update(range(0x3000, 0x3100))

    for family, spec in SOURCES.items():
        font = TTFont(original_font(spec, args.cache), recalcTimestamp=False)
        if family == "chinese-name":
            instantiateVariableFont(font, {"wght": 400}, inplace=True)
        if family.startswith("zen-kaku-") or family == "chinese-name":
            options = subset.Options()
            options.layout_features = ["*"]
            options.name_IDs = ["*"]
            options.name_languages = ["*"]
            options.name_legacy = True
            options.notdef_glyph = True
            options.notdef_outline = True
            subsetter = subset.Subsetter(options=options)
            subsetter.populate(unicodes=NAME_CODEPOINTS if family == "chinese-name" else codepoints)
            subsetter.subset(font)
            cmap = font.getBestCmap()
            # The explicitly marked Chinese name uses its own three-glyph face.
            required = NAME_CODEPOINTS if family == "chinese-name" else {
                ord(character) for character in characters
                if is_japanese(ord(character)) and ord(character) not in NAME_CODEPOINTS
            }
            missing = sorted(chr(codepoint) for codepoint in required if codepoint not in cmap)
            if missing:
                raise RuntimeError(f"Missing characters in {family} subset: {''.join(missing)}")
        font.flavor = "woff2"
        output = ASSETS / spec["output"]
        font.save(output)
        font.close()
        print(f"{output.relative_to(ROOT)}: {output.stat().st_size:,} bytes")
    print(f"Japanese subsets and the Chinese name face cover CJK text from {len(inputs)} source files.")


if __name__ == "__main__":
    main()
