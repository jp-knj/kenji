#!/usr/bin/env python3
"""Build the self-hosted fonts after changing text in src/, content/, or public/*.js.

Install build dependencies with: python -m pip install fonttools brotli
Run from any directory with: python scripts/subset-fonts.py
The downloaded original TTF files stay in a temporary cache, outside public/.
"""
from __future__ import annotations

import argparse
import hashlib
from pathlib import Path
import tempfile
from urllib.request import urlopen

from fontTools import subset
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / "public" / "assets" / "fonts"
SOURCES = {
    "syne": {
        "url": "https://raw.githubusercontent.com/google/fonts/8b0a1d0f5983c89bc2b93f1b5fb55f9e252744b5/ofl/syne/Syne%5Bwght%5D.ttf",
        "sha256": "ce5ac77142a65cab2248a1a2ebb740b1d4d9c20b52488877d3ff664d1356104a",
        "cache": "syne-variable.ttf",
        "output": "syne-variable.woff2",
    },
    "manrope": {
        "url": "https://raw.githubusercontent.com/google/fonts/b31870aff700ab7a1d74fa0c6887d95beb9e0037/ofl/manrope/Manrope%5Bwght%5D.ttf",
        "sha256": "3ae11c49db0455a3cc33e37d380f20fdb8c7f8b41dc07625c177e3d87a9d6ae6",
        "cache": "manrope-variable.ttf",
        "output": "manrope-variable.woff2",
    },
    "noto-sans-jp": {
        "url": "https://raw.githubusercontent.com/google/fonts/295d98a7a0c17c68f1341eaeea354e7960ea70d3/ofl/notosansjp/NotoSansJP%5Bwght%5D.ttf",
        "sha256": "c2f3b4d463500a2ddcd3849cded1fceeb9fd6d1c32e6cbecd568453ba50fc68f",
        "cache": "noto-sans-jp-variable.ttf",
        "output": "noto-sans-jp-subset.woff2",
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
        if family == "noto-sans-jp":
            options = subset.Options()
            options.layout_features = ["*"]
            options.name_IDs = ["*"]
            options.name_languages = ["*"]
            options.name_legacy = True
            options.notdef_glyph = True
            options.notdef_outline = True
            subsetter = subset.Subsetter(options=options)
            subsetter.populate(unicodes=codepoints)
            subsetter.subset(font)
            cmap = font.getBestCmap()
            missing = sorted(character for character in characters
                             if is_japanese(ord(character)) and ord(character) not in cmap)
            if missing:
                raise RuntimeError(f"Missing Japanese characters in subset: {''.join(missing)}")
        font.flavor = "woff2"
        output = ASSETS / spec["output"]
        font.save(output)
        font.close()
        print(f"{output.relative_to(ROOT)}: {output.stat().st_size:,} bytes")
    print(f"Japanese subset covers text from {len(inputs)} source files.")


if __name__ == "__main__":
    main()
