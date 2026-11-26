#!/usr/bin/env python3
"""Build the three self-hosted Hero display fonts from verified, pinned TTFs.

Requires fonttools and brotli. Raw TTFs stay in the cache, outside public.
Use --offline to require an already populated cache without network access.
"""

from __future__ import annotations

import argparse
import hashlib
import io
import os
from pathlib import Path
import sys
from urllib.error import URLError
from urllib.parse import quote
from urllib.request import Request, urlopen

import brotli
import fontTools
from fontTools.ttLib import TTFont


ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "public" / "assets" / "fonts"
COMMIT = "8b0a1d0f5983c89bc2b93f1b5fb55f9e252744b5"
SOURCE_ROOT = f"https://raw.githubusercontent.com/google/fonts/{COMMIT}/ofl"
DEFAULT_CACHE = Path(
    os.environ.get(
        "KNJ_DISPLAY_FONT_CACHE",
        "/workspace/scratch/b4efc3fe65d7/font-sources",
    )
)
REQUIRED_TEXT = "Kenji."

# SHA-256 pins were calculated after acquiring the originals from the official
# google/fonts repository at COMMIT and validating their Git blob SHA-1 values.
SPECS = (
    {
        "name": "Instrument Serif",
        "folder": "instrumentserif",
        "source_filename": "InstrumentSerif-Regular.ttf",
        "cache_filename": "instrument-serif-regular.ttf",
        "output_filename": "instrument-serif-regular.woff2",
        "source_bytes": 70012,
        "source_sha256": "498efd461f6ddfcb7a111bf9a565709d2085d48201d501ead960d93e84ffbb88",
        "license_filename": "OFL-Instrument-Serif.txt",
        "license_bytes": 4405,
        "license_sha256": "129ed7618959716959f2941fdd5b49e0ad6e6c1d78726761786a00253d865521",
        "expected_axes": (),
        "recommended_weight": 400,
    },
    {
        "name": "Syne",
        "folder": "syne",
        "source_filename": "Syne[wght].ttf",
        "cache_filename": "syne-variable.ttf",
        "output_filename": "syne-variable.woff2",
        "source_bytes": 146980,
        "source_sha256": "ce5ac77142a65cab2248a1a2ebb740b1d4d9c20b52488877d3ff664d1356104a",
        "license_filename": "OFL-Syne.txt",
        "license_bytes": 4402,
        "license_sha256": "cc43cdce6f91c57989af8459341c276655e34224e954fa69c2ad700831a742d8",
        "expected_axes": (("wght", 400.0, 400.0, 800.0),),
        "recommended_weight": 600,
    },
    {
        "name": "Space Grotesk",
        "folder": "spacegrotesk",
        "source_filename": "SpaceGrotesk[wght].ttf",
        "cache_filename": "space-grotesk-variable.ttf",
        "output_filename": "space-grotesk-variable.woff2",
        "source_bytes": 136676,
        "source_sha256": "acad6de1fc93436f5c0f1f4137751ef04f1aea3063e7036535970ffcfbd79f72",
        "license_filename": "OFL-Space-Grotesk.txt",
        "license_bytes": 4495,
        "license_sha256": "564ce565c371c5e5bbf286006565a7c9aa55a9f56e7ca58d56e05d649dd61a72",
        "expected_axes": (("wght", 300.0, 300.0, 700.0),),
        "recommended_weight": 500,
    },
)


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def acquire(
    path: Path, url: str, expected_bytes: int, expected_sha256: str, offline: bool
) -> bytes:
    """Use a verified cache or the exact source URL; no alternate mirrors."""
    if path.exists():
        data = path.read_bytes()
    else:
        if offline:
            raise RuntimeError(f"Required source is missing from the offline cache: {path}")
        request = Request(url, headers={"User-Agent": "Kenji-Display-Font-Builder/1.0"})
        try:
            with urlopen(request, timeout=30) as response:
                data = response.read()
        except (OSError, URLError) as error:
            raise RuntimeError(
                f"Could not retrieve the pinned source {url}. "
                f"No alternate source was attempted. Original error: {error}"
            ) from error
    if len(data) != expected_bytes or sha256(data) != expected_sha256:
        raise RuntimeError(f"Source integrity check failed for {path.name}; cache unchanged.")
    if not path.exists():
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)
    return data


def axes(font: TTFont) -> tuple:
    if "fvar" not in font:
        return ()
    return tuple(
        (axis.axisTag, axis.minValue, axis.defaultValue, axis.maxValue)
        for axis in font["fvar"].axes
    )


def font_name(font: TTFont, name_id: int) -> str:
    return font["name"].getDebugName(name_id) or ""


def build_font(spec: dict, cache: Path, offline: bool) -> tuple[list, dict]:
    source_url = (
        f"{SOURCE_ROOT}/{spec['folder']}/"
        f"{quote(spec['source_filename'], safe='')}"
    )
    license_url = f"{SOURCE_ROOT}/{spec['folder']}/OFL.txt"
    source = acquire(
        cache / spec["cache_filename"],
        source_url,
        spec["source_bytes"],
        spec["source_sha256"],
        offline,
    )
    license_data = acquire(
        cache / spec["license_filename"],
        license_url,
        spec["license_bytes"],
        spec["license_sha256"],
        offline,
    )
    if b"SIL OPEN FONT LICENSE Version 1.1" not in license_data:
        raise RuntimeError(f"Expected OFL 1.1 notice missing for {spec['name']}")

    with TTFont(io.BytesIO(source), recalcTimestamp=False) as font:
        source_cmap = font.getBestCmap()
        source_glyphs = font.getGlyphOrder()
        source_axes = axes(font)
        source_version = font_name(font, 5)
        source_copyright = font_name(font, 0)
        family = font_name(font, 16) or font_name(font, 1)
        weight = font["OS/2"].usWeightClass
        if source_axes != spec["expected_axes"]:
            raise RuntimeError(f"Unexpected variation axes for {spec['name']}")
        missing = [character for character in REQUIRED_TEXT if ord(character) not in source_cmap]
        if missing:
            raise RuntimeError(f"{spec['name']} is missing required glyphs: {missing}")

        # Full-font container conversion: no subsetting or variation instancing.
        font.flavor = "woff2"
        buffer = io.BytesIO()
        font.save(buffer)
        output = buffer.getvalue()

    with TTFont(io.BytesIO(output), recalcTimestamp=False) as converted:
        if (
            converted.flavor != "woff2"
            or converted.getBestCmap() != source_cmap
            or converted.getGlyphOrder() != source_glyphs
            or axes(converted) != source_axes
            or font_name(converted, 5) != source_version
            or font_name(converted, 0) != source_copyright
        ):
            raise RuntimeError(f"Font data changed unexpectedly during conversion: {spec['name']}")

    artifacts = [
        (OUTPUT / spec["output_filename"], output),
        (OUTPUT / spec["license_filename"], license_data),
    ]
    metadata = {
        **spec,
        "source_url": source_url,
        "license_url": license_url,
        "version": source_version,
        "family": family,
        "copyright": source_copyright,
        "weight": weight,
        "axes": source_axes,
        "glyph_count": len(source_glyphs),
        "output_bytes": len(output),
        "output_sha256": sha256(output),
    }
    return artifacts, metadata


def provenance(records: list[dict]) -> str:
    lines = [
        "Hero display fonts",
        "==================",
        "",
        "Generated by scripts/build-display-fonts.py.",
        "Official source repository: https://github.com/google/fonts",
        f"Pinned source commit: {COMMIT}",
        "License for all three families: SIL Open Font License 1.1.",
        "The full original license for each family is distributed beside its WOFF2.",
        "",
        "All fonts are upright/normal. Instrument Serif is a static regular face;",
        "Syne and Space Grotesk retain their full weight variation axes.",
        "Every source glyph and Unicode cmap entry is retained. No subsetting.",
        "All three converted fonts contain every character in: Kenji.",
        "Only local WOFF2 files are needed at runtime.",
        "",
        "Rebuild from the source cache in this workspace:",
        "PYTHONPATH=/workspace/scratch/b4efc3fe65d7/font-runtime python scripts/build-display-fonts.py --offline --cache /workspace/scratch/b4efc3fe65d7/font-sources",
        "",
        "Portable rebuild: install fonttools and brotli, then run",
        "python scripts/build-display-fonts.py --cache /path/to/font-sources",
        "The cache holds the raw TTFs and original OFL files outside public.",
        "When a cache item is missing, the script uses only the pinned source URL.",
        "An unavailable source or a mismatched hash stops the build.",
        "Source TTF and license SHA-256 pins are embedded in the script.",
        "",
        f"Build tool versions: Python {sys.version.split()[0]}; "
        f"fonttools {fontTools.__version__}; brotli {brotli.__version__}.",
        "TTFont recalcTimestamp=False preserves source timestamps for repeatable output.",
        "Use the same build tool versions to reproduce the WOFF2 hashes below.",
        "",
    ]
    for record in records:
        axis_description = (
            "; ".join(
                f"{tag}: min {minimum:g}, default {default:g}, max {maximum:g}"
                for tag, minimum, default, maximum in record["axes"]
            )
            or f"none (static weight {record['weight']})"
        )
        lines.extend([
            record["name"],
            "-" * len(record["name"]),
            f"Internal family: {record['family']}",
            f"Version: {record['version']}",
            "Style: normal / upright",
            f"Variation axes: {axis_description}",
            f"Suggested Hero weight: {record['recommended_weight']}",
            f"Glyph count: {record['glyph_count']}",
            "Required text coverage: Kenji. — passed in source and output",
            f"Copyright: {record['copyright']}",
            "",
            f"Source: {record['source_url']}",
            f"Source cache filename: {record['cache_filename']}",
            f"Source TTF bytes: {record['source_bytes']}",
            f"Source TTF SHA-256: {record['source_sha256']}",
            "",
            f"Output: public/assets/fonts/{record['output_filename']}",
            f"Output WOFF2 bytes: {record['output_bytes']}",
            f"Output WOFF2 SHA-256: {record['output_sha256']}",
            "",
            f"License source: {record['license_url']}",
            f"License file: public/assets/fonts/{record['license_filename']}",
            f"License bytes: {record['license_bytes']}",
            f"License SHA-256: {record['license_sha256']}",
            "",
        ])
    return "\n".join(lines)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", type=Path, default=DEFAULT_CACHE)
    parser.add_argument("--offline", action="store_true")
    args = parser.parse_args()
    artifacts = []
    records = []
    try:
        for spec in SPECS:
            font_artifacts, metadata = build_font(spec, args.cache.resolve(), args.offline)
            artifacts.extend(font_artifacts)
            records.append(metadata)
    except (OSError, RuntimeError) as error:
        parser.exit(1, f"Display font build failed: {error}\n")

    artifacts.append((OUTPUT / "DISPLAY-SOURCES.txt", provenance(records).encode("utf-8")))
    OUTPUT.mkdir(parents=True, exist_ok=True)
    for path, data in artifacts:
        path.write_bytes(data)
    for record in records:
        print(
            f"{record['output_filename']}: {record['output_bytes']} bytes; "
            f"SHA-256 {record['output_sha256']}; Kenji. coverage passed"
        )


if __name__ == "__main__":
    main()
