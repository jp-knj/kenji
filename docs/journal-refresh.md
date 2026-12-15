# Journal refresh assets

The four supplied covers come from Yohaku-journal-kit.zip (2026-12-13). The fifth, next-chapter.svg, extends the same five-color geometric system. SVGs in src/assets/journal are the editable sources; their *-print.webp siblings are exported resting frames from the existing print renderer. All covers are 5:4.

Home places Why Yohaku? and the Pujiang article in Things made. The
astro-diagnostics project takes the former Pujiang slot in In the making;
Journal and RSS keep their article lineup. `astro-diagnostics.svg` preserves
the former inline Works illustration and its centered 5:4 crop, with the
existing self-hosted Syne font embedded so its labels render in image previews.

## Pujiang article — 2026-12-15

The user's supplied manuscript is published at `/journal/pujiang-life/`, replacing
the former future-plans article in Home, Journal and RSS. `/journal/next-chapter/`
redirects to the new article. The existing `next-chapter` geometric cover is reused.

Five user-supplied JPGs from Downloads were selected for the article. The user
confirmed IMG_3618 was taken in the new family home and that all five photographs
were taken in Pujiang:

| Source | Scene |
| --- | --- |
| IMG_3618.JPG | People around the table in the new home |
| IMG_3569.JPG | Tree-lined street |
| IMG_3585.JPG | Dried-food shop |
| IMG_3598.JPG | Tea and cake (removed from the article at the user's request) |
| IMG_3586.JPG | Street at night |

WebP assets live in `public/assets/journal/pujiang-life/`. All six article
photos fill 100% of the text column, with a 5:2 display ratio and a maximum
height of 320px. `object-fit:cover` uses an individual `--photo-position`
on each figure to keep its subject in view. The original aspect ratio stays
in the image's width and height attributes; cropping is presentation-only.

The three unchanged photographs (IMG_3569, IMG_3585 and IMG_3586)
retain their existing sRGB WebP derivatives, encoded at quality 82, effort 6,
with smart subsampling and no metadata. The landscape files are 1600 × 1200
and 800 × 600; the night photograph is 1200 × 1600 and 600 × 800.
The `-800` suffix denotes the smaller derivative. Their source JPGs in Downloads
were inaccessible during the latest quality update, so these assets were not
recompressed or artificially enlarged.

The current assets for the three user attachments are listed below. WebP
encoding uses sRGB, effort 6 and no metadata. IMG_3618 and waterside are encoded
directly from their sources without enlargement, with smart subsampling.
The cafe photograph uses the restoration described below.

| Asset | Source | Main image | Smaller image | WebP quality |
| --- | --- | --- | --- | --- |
| IMG_3618 | codex-clipboard-0xIV85.png | 1447 × 1087 | 800 × 601 | 94 |
| cafe-table-restored | Built-in imagegen restoration of codex-clipboard-13rdci.jpg | 1448 × 1086 | none | lossless |
| waterside | codex-clipboard-HXOL4R.JPG | 2048 × 1536 | 800 × 600 | 90 |

IMG_3618 uses the user's latest replacement at its full native resolution:
the heads and faces are stippled, while the room, clothing and table remain
photographic. Both responsive sources use this replacement.

The cafe image is placed at the opening of 「少しずつ覚えていく街」.
The 1206 × 928 source was cropped with
`extract({left:0,top:4,width:1206,height:904})` to remove the black borders.
That cropped original is preserved at `src/assets/journal/cafe-table-original.webp`.
The site uses a built-in imagegen restoration, encoded as lossless WebP without
further resizing. This is an AI-enhanced derivative, not pixel-identical to the
original photograph. The original caption and crop position are retained.

The tea-and-cake figure, its Liusen Dessert caption and address link were removed
at the user's request. Its two former public assets are retained under
`src/assets/journal/archive/` and are no longer included in the published site.

The waterside source is 5712 × 4284. It is placed between the paragraph
beginning 「窓の外には住宅が並び」 and the paragraph beginning
「将来、家族が増えたら」, with the caption 「水辺の風景。」.
The original uploads are not modified or included in the build.

### Cafe restoration prompt

Mode: built-in `image_gen` edit. Input: the borderless original, now preserved
at `src/assets/journal/cafe-table-original.webp`. Selected output:
`public/assets/journal/pujiang-life/cafe-table-restored.webp`.

```text
Use case: precise-object-edit. Asset type: restoration of the exact supplied personal photograph for a website. Input image 1 is the edit target, NOT inspiration for a new photograph. Primary request: improve this low-resolution image's visibly blocky, jagged and smeared JPEG detail so it looks clean and natural at web article size. Apply restrained photo restoration: reduce block artifacts, smooth jagged edges, gently recover edge clarity and upscale to about 2400 x 1800. Preserve the original photographic softness where detail is uncertain. Lock the entire composition to the reference: keep the identical framing, camera perspective, exact positions and scale of the two seated people, table, chairs, window, wall lamp, trees, sign and foreground pillar. The bottom edge MUST stay at the exact same point through the subjects and chair legs as the original. Do not zoom out, extend the frame, reveal more of the chairs, or move or straighten objects. Keep each person's exact pose, bowed head, hair silhouette, visible face shapes, clothes, hands and utensils unchanged. Their eyes are hidden by their downward gaze and hair: keep them hidden, never reconstruct a face or invent facial features. Preserve all original colors, warm interior light, cool blue exterior, text on the shirt and sign, and the green bag and pink strap. Do not beautify skin, add hairs or texture, change expressions, sharpen with halos, stylize or apply dot patterns. Do not add black borders. Return a single carefully restored version of THIS photograph only, at its original approximately 4:3 aspect ratio and exact field of view.
```

Regenerate the five printed covers against the development server:

```sh
node scripts/export-journal-posters.mjs --journal-kit --playwright-module /path/to/playwright
```

The current files at src/assets/profile/kenji-cat-mural.webp and src/assets/profile/kenji-station.webp use the user's replacement images supplied on 2026-12-14. Both native images and hover renderers use those files. The prompts below document earlier generated versions, which have been superseded.

## Shanghai photo prompt

Use case: precise-object-edit. Image 1 is the original photo to edit. Image 2 is a reference for a photographic ink print: preserve photographic light and shadow with stippled ink, not a decorative polka-dot pattern. Output ONLY a revised version of Image 1 in its exact original 4:3 framing. Convert all of its background to ordinary grayscale photography, retaining the original cat mural, books, wall and pipe. Apply a navy-blue (#091d70 and #2f57d8) monochrome stippled/halftone photographic print ONLY to the ENTIRE seated man in foreground: hair, face, glasses, neck, coat, shirt, hands, trousers and bag, from the top of his hair to the bottom edge. His whole silhouette should be made of fine, dense, varied-size ink dots with cream paper gaps, preserving the photo's tonal shading, clothing folds and overall form. The face uses the same continuous photographic stippling as the hair and clothes, somewhat coarser so fine facial detail is indistinct. It must NOT become a blank white oval, mask, solid fill or evenly spaced decorative blue circles. No part of his clothing or hair should remain untreated grayscale. Keep every object, pose, proportions and background placement unchanged. No dots on the background. No cutout outline, no glow, no new text, no invented features. The desired look is the site's other photographs rendered as two-tone ink stipple, restricted to the entire person.

## Antwerp photo prompt

Use case: precise-object-edit. Image 1 is the Antwerp station photo to edit. Image 2 is the EXACT treatment reference: its entire seated person is rendered as navy ink photographic stippling while its background is grayscale. Apply that same treatment to the ENTIRE foreground man in Image 1, including hair, face, glasses, neck, jacket, hands, trousers and his backpack. Use deep navy #091d70 with tiny paper-colored gaps and varied dot density to reproduce the original photographic shadows and folds. The whole person should be a stippled two-tone photographic print, matching Image 2. Use somewhat coarser facial stippling to soften fine facial details; preserve overall photographic tonal form, never a blank oval, mask, decorative polka dots, flat silhouette or face-only patch. Convert the rest of Image 1 to ordinary grayscale photography. Background people and all architecture remain grayscale; no stippling outside the foreground man and his backpack. Keep original 4:3 framing, camera perspective, original pose, body proportions, clothes, all station details and object locations unchanged. Output only the edited Image 1, no montage, no captions, no outline or glow.

## Article sources

- https://github.com/withastro/roadmap/discussions/1195
- https://github.com/withastro/astro/pull/14181
- https://github.com/wooorm/markdown-rs/discussions/186
- https://speakerdeck.com/knj/astro-to-rust-de-kangaeru-no-ima
- https://vuefes.jp/2026/speaker/jp-knj
- https://zenn.dev/ignorant_kenji/articles/6f501784ee2812

The three older local articles remain accessible at their existing URLs with listed: false. Journal follows editorial order; RSS includes listed local posts in date order. The existing Zenn article remains an explicitly external link.

## Coarser-dot revision

The approved whole-person photographs were edited with the built-in image_gen tool to increase the dot diameter and spacing. The same workspace paths above are the final assets.

### Shanghai revision prompt

Use case: precise-object-edit. Edit this already-approved photograph with ONE small adjustment: make the navy stippling on the entire seated person moderately coarser, about 1.6 times the current dot diameter and spacing. Use fewer, larger, distinct ink dots and paper gaps while retaining the same overall ink coverage and the original light/shadow values. The coarser dot texture should be visible at website-gallery size, without becoming oversized decorative polka dots. Apply uniformly across the person's hair, face, glasses, neck, coat, shirt, hands, trousers and bag. Retain the current photographic form and shading; the face uses the SAME dot treatment as the rest of the person, not an oval patch or mask. Preserve exactly the current pose, face shape, silhouette, clothing folds, navy/cream colors, camera framing and 4:3 image dimensions. The entire grayscale background, cat mural, books, pipe and all other objects must stay unchanged. Change ONLY the scale of the person's ink stippling. No new elements, no background stippling, no outlines or glow.

### Antwerp revision prompt

Use case: precise-object-edit. Image 1 is the approved Antwerp station photograph to edit. Image 2 is the updated Shanghai photograph and is the exact reference for COARSER INK GRAIN. Make ONE small change to Image 1: increase the diameter and spacing of the navy stipple dots over the entire foreground person, including hair, face, glasses, neck, jacket, hands, trousers and backpack, to about 1.6 times Image 1's current grain size. Match Image 2's larger, distinct dots and paper gaps. Preserve the same overall navy/cream coverage, photographic light/shadow values, folds and recognizable overall form. This is a moderately coarser photographic halftone, not a decorative polka-dot pattern or blank facial mask. Keep the existing person's pose, head shape, silhouette, proportions, clothes and backpack precisely as in Image 1. Preserve the entire grayscale station background and all background people unchanged, with no stippling outside the foreground person. Keep the exact existing 4:3 framing, camera perspective and dimensions. No other changes, new objects, text, outlines, glow or collage. Output only the edited Image 1.


## Portrait source update — 2026-12-14

The two current portrait assets use the user's new PNG attachments, converted to
lossless WebP with identical decoded pixels. They replace the generated portrait
revisions documented above. See `src/assets/profile/SOURCES.md` for provenance.
