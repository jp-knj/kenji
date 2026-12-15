The `gallery-mist.webp` and `gallery-study.webp` images were provided by the user's reference Site:
https://kenji-water-grid.fueledcove1.chatgpt.site/

Retrieved from version 13 on 2026-11-29 for the requested About implementation.
The original image bytes are preserved for the archived articles. These are the
reference's illustrative landscape and workspace images, not documentary
photographs of the author. Unused gallery images and earlier print exports have
been removed; the two `*-thumbnail.webp` files remain the published 5:4 prints.

## Hangzhou photographs

Retrieved on 2026-12-05. These are documentary views of Hangzhou by the credited
photographers, not photographs taken by the site author. The local files are
resized WebP copies with metadata removed. `InkAbout.astro` displays these
photographs as semantic HTML images with CSS grayscale and the reference's
panel crops. The shared-print renderer adds colored pigment at runtime while
the original photograph files remain unchanged.

All three source files are published under CC0 1.0:
https://creativecommons.org/publicdomain/zero/1.0/

- `hangzhou-west-lake.webp` — West Lake and Leifeng Pagoda, photographed by
  Hermann Luyken on 2014-11-21. Local size: 1800 × 1200.
  https://commons.wikimedia.org/wiki/File:2014.11.21.113309_Leifeng_Pagoda_Three_Pools_Mirroring_the_Moon_Xihu_Hangzhou.jpg
- `hangzhou-pinghai-road.webp` — Pinghai Road, photographed by Hermann Luyken
  on 2014-11-21. Local size: 1400 × 933.
  https://commons.wikimedia.org/wiki/File:2014.11.21.082729_Pinghai_Road_Hangzhou.jpg
- `hangzhou-west-lake-koi.webp` — Koi at West Lake, photographed by Jeremy Cai;
  published on Unsplash in 2016 under its former CC0 license. Local size: 1000 × 667.
  https://commons.wikimedia.org/wiki/File:West_Lake,_Hangzhou,_China_(Unsplash).jpg


## Shared-print About reference

Retrieved on 2026-12-06 from version 33 of the user's reference Site:
https://yohaku-shared-print-knj.fueledcove1.chatgpt.site/

The three files below preserve the supplied WebP bytes. They are the images
selected by the user in the reference, not the earlier stock event photographs.

- `kenji-cat-mural.webp` — 1448 × 1086. Used twice for the joined wall/portrait
  composition. The wall uses ochre stippling; the portrait retains CSS grayscale.
- `kenji-station.webp` — 1448 × 1086. The station and bottom-right portrait
  retain the reference crop. The station uses blue stippling and the portrait
  retains CSS grayscale.
- `jsnation-audience.webp` — 2048 × 1152. Red stippling with three panels.

The original six image files were retrieved again from the reference Site and
verified byte-for-byte, including the updated wall/portrait photograph. The
wall/portrait composition matches the conference photograph's column width.
The station composition occupies 57% of its column, with the portrait and
surroundings resized together. Captions use the full column width. Both portrait
cutouts use grayscale and a 0.8px blur. The printed panels use the reference's
1.8px pigment spacing and blue, ochre, or red ink. Printed
panels share one damped water response with the Hero, Journal preview and Footer
texture. Pointer and touch gestures send waves through the points, which settle without a hold,
preserving the ink colors and panel crop. The portrait cutouts retain their
cloth response. Disabling motion keeps the static print; unavailable WebGL
restores the grayscale photograph.

The reference identifies the two portraits as Kenji and the event as JSNation.
No additional license is inferred for these reference-supplied photographs.

## About layout revision — 2026-12-11

The Shanghai image now appears once as the main portrait. The repeated mural
crop is replaced by the existing local `fosdem.webp` photograph (1600 × 1200).
Its bytes are unchanged; the event label follows the supplied filename. The
Shanghai location link is retained on the portrait caption.

The layout presents a large portrait, the FOSDEM detail, a conference/station
pair, and three equal landscape frames. Thin rules divide the conference image.
FOSDEM and the station combine colored pigment with aligned grayscale windows,
using one native image per photograph, without repeating any part of the scene.
The portrait's artificial blur is removed. Existing photograph files remain
unchanged; the original captions and destinations remain with their retained
photographs.

## User-supplied portrait replacements — 2026-12-14

The current portrait files supersede the earlier reference and generated versions:

- `kenji-cat-mural.webp` comes from the user's `codex-clipboard-UkzVgV.png` attachment.
- `kenji-station.webp` comes from the user's `codex-clipboard-epAAzF.png` attachment.

Both supplied images are 1448 × 1086 and already contain stippled people against
colored surroundings. They were converted to lossless WebP; the decoded pixels
were verified identical to the supplied PNGs. The source files retain their full
4:3 composition.
The Shanghai card occupies 70% of its gallery row and the station is the larger
image in the next pair. Both span the gallery width on phones.

The previously requested persistent softening is a browser effect. Its masks now
follow each person's silhouette instead of selecting blue pixels, so colored
background details are not treated as part of the person.

### Point print and closer framing

At the user's next request, both portraits use the gallery's blue point-print
renderer with 2.2px spacing. A 4:5 frame centers the Shanghai subject at 50% and
the station subject at 77% horizontally. The finished image and point canvas
are enlarged together by 1.2 around their lower center, making the person about
twice the previous full-frame size. The softening mask follows the same cover
crop and scales with the print. The supplied image files remain unmodified.

## Delivery variants — 2026-12-16

AboutPhoto generates AVIF delivery variants at quality 60 and WebP fallbacks at
quality 85, with widths of 480, 800, 1200 and up to 1600 pixels, never exceeding
the source width. Responsive
selection accounts for the gallery columns, cover crop and portrait zoom. Both
the native image and its point-print capture use the browser-selected variant.
These generated files do not replace the source assets or change their crops,
captions, attribution or softening masks.
