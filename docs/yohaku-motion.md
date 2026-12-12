# Yohaku: typography and motion

## Implementation

- The first Home visit opens with a full-screen blue field and only the same six-glyph Yohaku SVG as the live Hero. Its assembly takes 1,020 ms, followed by a 480 ms scan-line reveal of the header and page. It never waits on a download, traps focus, or locks scrolling: scroll, touch, pointer, keyboard and focus dismiss it immediately. Deep links, restored history, reduced motion and hidden tabs bypass it. It is hidden without JavaScript and has a CSS timeout as a second exit.
- The entrance is remembered in localStorage (`yohaku-loading-seen-v1`) as soon as it is shown, including when interrupted. Reloads and later visits on the same origin skip the loading screen. If storage is unavailable, content is shown immediately. Merely opening a deep link does not mark the entrance as seen.
- Every page's footer offers “ローディングをもう一度見る”. Manual playback runs in place, keeps the current focus and scroll position, and neither changes the remembered first visit nor restarts Hero. Click, Enter and Space can replay it after each completion; repeated presses do not queue additional playback. Escape, scrolling, navigation, hidden tabs and reduced motion dismiss it. The button is hidden without JavaScript or when reduced motion is enabled. Reading pages never start the loader automatically.
- The SVG favicon uses the Y paths from the existing wordmark on a cream tile. It keeps the blue, navy and vermilion pieces readable at small sizes; the icon URL has a new version to refresh cached browser icons.
- Completing that wipe starts the Hero's logo and Japanese copy entrance. The two lines fade in with a 10 px rise over 1,600 ms, spaced 180 ms apart; the description follows at 360 ms. Returning visits also play this calm arrival without repeating the loading screen. Each line keeps its real HTML and interactive fluid surface. The Hero renderer waits without an animation loop while the loading screen is present. User input immediately reveals the complete logo and text.
- Keep the left-to-right reveal and its 480 ms timing: this direction and pace were explicitly preferred during review.
- The small “Wu Kenji / Portfolio / Journal” edition line has been removed from the Hero. The wordmark, Japanese copy and section link remain.
- The existing six-glyph SVG remains the Hero source. Its glyphs assemble with 120 ms offsets and settle in 2,400 ms, with the colored pieces following their cream bodies by 110 ms. The gentle rise, turn and scale stay close to the finished logo. WebGL and the native SVG share the same timing constants and start clock, including delayed rasterization. CSS supplies the entrance without WebGL. Internal navigation waits for the native page transition; deep links, restored history, hidden pages and reduced motion show completed content. Navigation and scrolling are never locked.
- Works keeps the original staggered card composition, large titles and image proportions. Each card has its own artwork and original link at every width. The shared print shader adds fine pigment and local pointer/touch displacement directly to each artwork, then stops drawing when the response settles. Tab and Enter use native links; narrow layouts stack the same cards in document order.
- Journal's previous and next image textures blend through an irregular ink edge over 900 ms. In the showcase list, selecting a lower row reveals the image from top to bottom; selecting a higher row reveals it from bottom to top. The card also settles 14 px in that direction over 680 ms, using individual `translate` so pointer tilt, the sticky stage and caption remain independent. Direction is calculated from the last committed row and retained with each uploaded texture, so delayed images cannot reverse an active transition. The displayed title, preview caption and destination follow the committed image. Reduced motion switches images directly.
- Works and About use `data-ink-roll="none"`: they stay fully visible with no automatic directional entry or replay controls. Hero and Works respond directly to hovering with their existing local water field. Journal retains its one-time 620 ms image-entry ink pass. Existing renderers, textures and clocks are reused; reduced motion and unavailable WebGL retain complete native content.
- Home's “In the making” section opts into `data-journal-tilt`. The preview retains its original size and sticky position; only the photograph turns toward the pointer inside that section, bounded to 5° pitch and 7° yaw with an 800 ms CSS transition. Its caption stays stationary and the preview remains a native link. Pointer samples coalesce into one RAF, with no idle loop, duplicate image or additional GPU context. Leaving the section, scrolling it away, keyboard focus, resize, hidden/history states or reduced motion clears the tilt. Touch and the Journal archive keep their prior layouts.
- Captions, link hit areas, monochrome windows and dividing rules stay fixed; the portrait keeps its grayscale filter. Pointer/focus responses and Journal selection keep their existing controllers. Leaving the viewport or suspending a started pass settles it, so it cannot resume halfway on return.
- About shows seven distinct photographs. A large, clear portrait anchors the introduction; the duplicated mural detail is replaced by the existing local FOSDEM photograph. The Shanghai location link now belongs to the portrait. The conference and station form a second pair; three landscape photographs share a common row and crop ratio. Thin rules divide the conference image, while FOSDEM and the station combine printed and monochrome areas using one aligned source image each. Every caption stays directly below its photograph. Mobile layouts stack in reading order. The colored prints retain the same damped field as Hero; the portrait retains its grayscale fluid surface. The biography and the retained photographs’ captions stay unchanged.
- `HeadingSurface.astro` gives Hero copy, Works, About, Journal, Contact, work titles, Journal rows and article titles the same hover response at strength 0.65. Multiline headings use the same gain as single-line headings. Scrolling does not deform these headings or trigger a directional reveal. Native text, selection, links and heading semantics remain intact.
- Water and fluid-text clocks run at 0.65 speed, giving the ripple and recovery about 1.5 times as long without delaying input. Shared hover transitions use 360 ms; following transitions use 800 ms. `src/data/motion.js` owns the water, Hero and image timings, and BaseLayout owns the CSS timing variables. Native page transitions take 900 ms; the first loading screen retains its preferred 480 ms reveal.
- Section padding, heading separation, photo rows and Journal entries have more vertical space on desktop and mobile. About's biography uses 18–22 px text with a 2.0 line height and a maximum line length of 32 em; its name is 28–36 px. Text, photograph captions and link destinations remain unchanged.
- Home's “In the making” and the Journal archive show source labels and dates without generated article numbers.
- Cream sheets in Works, About, Journal and articles use an uneven dot lattice in place of the fullscreen fractal-noise overlay and About's separate scatter. Rows and columns stay aligned while periodic spacing, patch density and ink weight vary. `scripts/generate-paper-dots.mjs` generates the original 480 px SVG tile (20.7 KB, 5.4 KB with gzip). `PaperGrain.astro` puts it behind content, so blue/color fields and photographs keep their own surfaces. No extra WebGL context or continuous background clock is used.
- Each sheet's heading triggers one gentle 760 ms ink-registration pulse: opacity briefly varies and the lattice shifts at most 1 px horizontally before returning to rest. Native page snapshots finish before the incoming live paper pulses. Scrolling back does not replay it. Offscreen sheets, hidden documents, pagehide and live reduced-motion changes cancel the pulse; the static pattern also works without JavaScript or animation APIs.

## HTML-in-Canvas and fallback

`html-canvas-texture.js` checks `HTMLCanvasElement.prototype.content`, `requestPaint`, and `CanvasRenderingContext2D.prototype.drawElementImage`. Supported browsers capture a styled, inert copy of the actual text subtree inside `<canvas content="drawable">`, with `drawable` on the captured child. Drawing happens in the `paint` event. The resulting 2D canvas is a texture for the existing WebGL mesh.

The original HTML stays in place for reading, focus, text selection and navigation. No semantic content depends on the copied subtree. Without the native API, the measured Canvas 2D text raster supplies the texture. Without WebGL, the HTML/SVG/image remains visible. No polyfill or new runtime dependency is required.

Reference: [Chrome's HTML-in-Canvas overview](https://developer.chrome.com/docs/web-platform/html-in-canvas/) and [2D rendering guide](https://developer.chrome.com/docs/web-platform/html-in-canvas/2d).

## Rendering budget

- Removed the continuous page-background and floating-work clocks from the homepage.
- Print effects share one WebGL2 context and retain complete element-local frames.
- Print output is capped at DPR 1.75 and 2.2 million pixels; each print has at most approximately 125,000 pigment samples. Fluid text/image meshes are capped at DPR 1.5 and 1.2 million pixels, at 30 fps.
- IntersectionObserver gates drawing. At rest, no animation frame remains scheduled. Hidden documents and pagehide stop clocks; persisted history restores the existing controllers.
- Each image transition releases its previous texture on completion. Text surfaces release their GPU contexts and native capture canvases offscreen.
- `prefers-reduced-motion` disables entrances, distortion and transitions, including when changed during a visit. Touch scroll handlers remain passive.

## Visual references

- [Stefan Vitasović](https://stefanvitasovic.dev/) and [the Codrops case study](https://tympanus.net/codrops/2025/03/05/case-study-stefan-vitasovic-portfolio-2025/): aligned type, large open areas, staggered construction, selection tied to media.
- [Arnaud Rocca](https://arnaudrocca.fr/): localized displacement following the pointer, tactile image response, continuity between image changes.

The layouts, artwork, colors and timings are implemented for Yohaku; no reference-site assets were copied.

## Verification

Run `pnpm check`, `pnpm test`, `pnpm build`, and `pnpm profile:verify`.

The current revision passes all 176 unit tests, Astro checking (86 files, no diagnostics), the production build and profile verification. Unit coverage includes equal one-line/multiline heading gain, passive scroll behavior, slower settling, delayed rasterization, loader handoff, native navigation, interrupted Hero arrivals, repeatable manual loading and its lifecycle cleanup.

Spacing and About typography were also checked at 320, 390, 740, 1,000, 1,320 and 1,440 px. The enlarged biography and name stay within their columns, all seven photographs and biography links remain present, and the heading hover and keyboard Journal selection still work. The archive and article layouts were checked at desktop and mobile widths.

Footer replay was checked on Home, Journal and an article at 390 and 1,440 px: repeated click/Enter/Space activation, a fresh SVG animation on every replay, preserved URL/scroll/focus/storage, Escape and scrolling dismissal, live reduced motion, no automatic playback on return visits and no-JavaScript fallback. Home and archive metadata have no generated number prefixes.

Chrome checks at 390, 740, 1,320 and 1,440 px confirm the existing layouts, seven About photographs and no horizontal overflow. All six main Home headings respond to hover without changing layout and return to native text; Journal archive and article headings use the same response. The Hero paints its 2.4-second entrance, responds to hover, returns to exactly the same resting pixels and stops drawing. First visits, returning visits, direct Works links, scrolling during arrival, initial/live reduced motion, WebGL-disabled and JavaScript-disabled content were checked. Safari/Firefox and physical iOS/Android devices remain untested.

### Earlier verification

The notes below record earlier iterations. Their former timing values and image-entry behavior are superseded by the current implementation above.

Chrome 158 desktop and mobile emulation were used to inspect the Hero entrance, native HTML-in-Canvas capture, Works keyboard navigation, Journal destination synchronization, contact and article layouts. Browser checks cover 390 / 740 / 1,000 / 1,440 px widths, zero horizontal overflow, interaction settling with no further GPU draws, reduced motion, and JavaScript-disabled HTML.

The same browser suite also disables the native API and WebGL separately to verify their fallbacks, follows an article link with Enter without WebGL, and uses emulated touch gestures to verify native vertical scrolling. The Hero entrance is measured at 1,420 ms; internal navigation waits until the native transition completes, and the Hero scroll link remains usable during the entrance. All 161 unit tests, Astro checking and the production build pass.

The unit suite additionally covers hidden documents, offscreen surfaces, history restoration, failed resources, context loss, retained photo textures and their cleanup. Safari/Firefox and physical iOS/Android devices have not been exercised in this session.

The loading screen was also checked on the static preview at `http://127.0.0.1:4322/`: desktop and 390 px captures, full-screen logo-only composition, scan-line completion, immediate dismissal by scrolling or Tab, direct `#works` navigation, reduced motion, disabled JavaScript/WebGL, and native touch scrolling. Reloads, returning from Journal, a new tab and a restored storage context all skip the loading screen after its first appearance, including after interruption. No browser errors were observed.

The favicon SVG was rendered at 16, 32 and 128 px on light and dark backgrounds in Chrome. Its SVG response and updated icon links were verified on Home, Journal and an article.

The revised About was checked at 390, 740, 1,000 and 1,440 px: seven unique image sources and captions, five retained destinations, aligned monochrome windows, portrait cropping, pointer response, idle drawing, reduced motion and JavaScript-disabled HTML. `pnpm profile:verify` also passes its production route, content and asset checks.

Earlier layout verification on port 4321 also covered FOSDEM’s monochrome mask, seven unique About images, keyboard preview selection, native touch scrolling and JavaScript-disabled HTML. The horizontal water band from that version has since been removed.

The Home Journal tilt was checked in Chrome at 1,440 px: the preview stage and caption retain identical layout bounds while the image turns toward left/right and above/below pointer positions. Preview links remain clickable; selection/destination synchronization, section exit and scroll-away reset, keyboard focus and live reduced-motion changes pass. The 390 px layout and Journal archive retain their ordinary presentation. Unit tests also verify angular limits, coalesced input without an idle RAF, and history/visibility/resize cleanup. No browser errors were observed.

Image-entry unit coverage includes the visibility threshold, delayed images, one-time playback, threshold recrossing, offscreen/hidden suspension, reduced motion and failed renderers. Printed surfaces reuse their texture and paint a final ordinary frame; native photos return to their HTML image. Scrolling after completion does not request another image frame.

The one-time entry was verified on port 4321 in Chrome at 1,440 and 390 px. Both Works cards, About and Journal show the full image throughout the initial pass. Their print revision counters remain unchanged during subsequent scrolling and after leaving and returning. The portrait plays its entry and then stays native during later scrolling. Journal image selection and link synchronization, reduced motion, softer mobile presentation, zero horizontal overflow and the WebGL fallback pass. Safari/Firefox and physical phones remain untested.

Directional Journal selection was checked in Chrome: moving down/up the list sets matching GPU reveal directions and -14/+14 px card-entry offsets, returning to no translation after 420 ms. The sticky stage keeps identical bounds. Rapid reversals, Tab/Shift+Tab, synchronized destinations, settled drawing, live reduced motion, the 390 px touch layout and the no-WebGL fallback pass. Unit tests also cover late/failed requests and retaining the active texture’s direction until the next image is ready.

The paper lattice was checked on port 4321 in Chrome 158 at 1,440 px and in 390 px touch emulation. Each of the three Home sheets pulses once for 480 ms and retains no animation after settling or on re-entry. Offscreen cancellation, a simulated hidden-document event, initial/live reduced motion, native article navigation after the page reveal, keyboard Journal selection and its destination, JavaScript-disabled content and zero horizontal overflow pass. Screenshots of Hero, Works, About, Journal and an article were inspected. Hero's edition labels are absent while its wordmark and copy remain. Astro check (83 files), all 161 unit tests, build and production asset/content verification pass. Safari/Firefox and physical phones remain untested.
