# Yohaku: typography and motion

## First-visit print readiness

The automatic Home opening now waits for native image decoding, fonts, and the
first completed point-print frames. During that opening, the shared renderer
prepares photo surfaces below the viewport as well as visible photographs.
Images hidden by the responsive layout stay lazy and do not block readiness.
About photographs use build-time AVIF variants with WebP fallbacks. Journal list
thumbnails also select a generated 320, 640 or 960 px variant, while larger
preview and article artwork keep their own sources. Native canvas captures wait
for the selected image to decode, then clone into an inert template document and
pin `currentSrc` before dropping responsive sources. This prevents downloads of
the fallback when an image is copied out of a picture before it finishes loading.
Readiness is reported after copying a successful WebGL frame to each persistent
canvas, so scrolling to an About photograph can reuse its completed print.
Responsive variants without drawable dimensions are skipped. Subsequent visits
retain lazy loading and rendering on demand.

The opening keeps its 1,920 ms minimum before the 680 ms reveal. The progress
rail follows asset and print completion. A 10-second deadline allows entry if a
resource or module stalls; the independent CSS failsafe is 12 seconds. Input,
hidden tabs, navigation and reduced motion still dismiss or bypass the opening.
Cancellation stops offscreen preparation, releases temporary capture DOM, and
prevents late resource completion from reopening the loader. Unavailable WebGL
or failed images use the existing native fallback instead of blocking entry.

Water simulations are allocated only when a water interaction needs one. Photo
bands and other resting prints share an eight-byte, 1×1 zero texture. Active
fields upload only after their data changes, and the shader skips water sampling
when no wave is active. The point-print canvases and horizontal gestures keep the
same pixel sizes and timing.

## Cleanup — 2026-12-15

The unused page-liquid, fluid-surface and Works water controllers and their
dedicated tests have been removed. Current logo/image hover and shared-print
renderers still use HTML-in-Canvas with the existing rasterization fallbacks.
`PrintSurface.astro` supplies the photo wrapper for Journal previews and article
covers, without the old hidden fluid canvas or heading wrapper. The sections
below include notes from earlier visual iterations.

## Implementation

- Headings stay readable from their first paint. Automatic section entrances animate native headings and heading-containing cards by 8 px without opacity or clipping masks; the strip assembly is reserved for explicit Works selection. Content already in the viewport when the module mounts skips entrance animation on direct visits as well as navigation.
- Visible article titles and covers share snapshots between lists and articles. Each complete title uses one name, including multi-line titles and cards with different display titles; its old and new representations crossfade immediately over 240 ms while their bounds move over 780 ms. Article copy appears immediately without the general 320 ms page-fade delay. Home-to-Journal heading transitions keep their two word groups.
- The first direct Home visit opens with navy and cream underprints spreading from a thin horizontal band into the blue field. The six solid Yohaku letters unfold from narrow strips with alternating horizontal offsets. The whole opening settles within 1,760 ms, then holds until 2,800 ms. The existing 480 ms left-to-right loading wipe completes at 3,280 ms. Input dismisses the overlay immediately; a 4,200 ms CSS timeout remains a second exit.
- The entrance is remembered in localStorage (`yohaku-loading-seen-v1`) as soon as it is shown, including when interrupted. Reloads and later visits on the same origin show the completed Hero and skip the loading screen. Internal navigation skips the opening even on the first Home visit from Journal, using the navigation activation or same-origin referrer. If storage is unavailable, content is shown immediately. Merely opening a deep link or an internal destination does not mark the entrance as seen.
- Every page's footer offers “ローディングをもう一度見る”. Manual playback runs in place, keeps the current focus and scroll position, and neither changes the remembered first visit nor restarts Hero. Click, Enter and Space can replay it after each completion; repeated presses do not queue additional playback. Escape, scrolling, navigation, hidden tabs and reduced motion dismiss it. The button is hidden without JavaScript or when reduced motion is enabled. Reading pages never start the loader automatically.
- Focus, scrolling, hidden tabs, history restoration and live reduced motion settle the entrance. An offscreen note settles independently without ending the visible logo and never replays on return. Pointer capture keeps the down-arrow link targeted while settling moves its box; native click, keyboard and scrolling behavior remain available. JavaScript-disabled and reduced-motion content starts complete, and the finite sheet animations add no animation-frame loop.
- The SVG favicon uses the Y paths from the existing wordmark on a cream tile. It keeps the blue, navy and vermilion pieces readable at small sizes; the icon URL has a new version to refresh cached browser icons.
- Opening the first-visit loading wipe starts the Hero clock at 2,800 ms; finishing it does not restart Hero. The inline loader still owns that first-only handoff. Hero follows the motion-preview reference at a calmer pace: navy/cream layers lead the blue field, the six letters unfold in order, then cream/ochre layers lead the vermilion note. The note background, copy and down arrow share the same reveal and translation, preserving their arrangement. Returning visits show the completed logo and sheet immediately.
- The blue material spreads from 224–1,074 ms; letters begin at 295 ms with 85 ms offsets and 600 ms durations. The note underprints begin at 648 and 763 ms; its material and all copy arrive together from 878–1,715 ms. Smaller underprint offsets are used on phones. A fine horizontal scan crosses once. CSS clip-path, translate and transform handle the finite entrance; decorative spans are aria-hidden and ignore pointer input. LOGO_OPENING in src/data/motion.js supplies the shared timings.
- The small “Wu Kenji / Portfolio / Journal” edition line has been removed from the Hero. The wordmark, Japanese copy and section link remain.
- Hero displays the original filled SVG at rest. Inside the logo rectangle, hover or tap creates a localized horizontal-band displacement using both pointer coordinates, adapted from the motion preview's WebGL renderer. The 12–52 bands overlap up to four pulses sampled 85 ms apart; each decays over 900 ms. Leaving stops new input while existing pulses finish. Only successful active frames replace the SVG with an aria-hidden, pointer-transparent canvas; settling restores the original SVG exactly. Colors and the one-row/two-row glyph layout come from the native SVG, without extra grain or color treatment. One dedicated WebGL2 context is bounded to DPR 1.75 and 1600 × 950 pixels; it is explicitly released on resize, viewport exit and teardown. Scrolling, focus, hidden state, pagehide and reduced motion settle the response. Touch movement stays native scrolling. GPU failure retains the SVG. No idle animation-frame loop remains. `LOGO_HOVER` owns these settings independently of `LOGO_OPENING`.
- Page transitions use native navigation without a wipe. Hero is complete by default; only the first loading handoff enables its entrance. The head controller skips transitions requested by older cached documents. Footer replay uses the same layered blue field and strip-unfolding logo, without restarting Hero or changing reading position.
- Hero follows the supplied opening video's composition: the blue logo field sits above a vermilion copy band that overlaps its lower edge and starts at the left frame. Desktop keeps the 13% paper margin, 82% copy-band width, one-row logo, and three columns for the heading, description and down-arrow link. At intermediate widths the description moves below the heading and arrow; mobile uses the two-row logo, a narrower paper margin and a 32 px overlap. The arrow has no visible “Works” label and retains its native destination and accessible name. Body copy remains 18–20 px, with normal wrapping and space for the full paragraph.
- Works keeps the original staggered card composition, large titles and image proportions. Each card has its own artwork and original link at every width. The shared print shader adds fine pigment and local pointer/touch displacement directly to each artwork, then stops drawing when the response settles. Tab and Enter use native links; narrow layouts stack the same cards in document order.
- Journal's previous and next image textures blend through an irregular ink edge over 900 ms. In the showcase list, selecting a lower row reveals the image from top to bottom; selecting a higher row reveals it from bottom to top. The card also settles 14 px in that direction over 680 ms, using individual `translate` so pointer tilt, the sticky stage and caption remain independent. Direction is calculated from the last committed row and retained with each uploaded texture, so delayed images cannot reverse an active transition. The displayed title, preview caption and destination follow the committed image. Reduced motion switches images directly.
- Works and About use `data-ink-roll="none"`: they stay fully visible with no automatic directional entry or replay controls. Works retains its local water field; Hero uses the local horizontal-band response described above. Journal retains its one-time 620 ms image-entry ink pass. Existing image renderers and heading-water controllers remain unchanged; reduced motion and unavailable WebGL retain complete native content.
- Home's “In the making” section opts into `data-journal-tilt`. The preview retains its original size and sticky position; only the photograph turns toward the pointer inside that section, bounded to 5° pitch and 7° yaw with an 800 ms CSS transition. Its caption stays stationary and the preview remains a native link. Pointer samples coalesce into one RAF, with no idle loop, duplicate image or additional GPU context. Leaving the section, scrolling it away, keyboard focus, resize, hidden/history states or reduced motion clears the tilt. Touch and the Journal archive keep their prior layouts.
- Captions, link hit areas, monochrome windows and dividing rules stay fixed; the portrait keeps its grayscale filter. Pointer/focus responses and Journal selection keep their existing controllers. Leaving the viewport or suspending a started pass settles it, so it cannot resume halfway on return.
- Above 1,000 px, About’s blue heading and biography stick together while the photographs scroll. The group rests below the fixed header when it fits; on shorter screens it scrolls far enough to leave its bottom 24 px above the viewport edge, keeping the last lines readable. A ResizeObserver updates the offset when the content or header changes size, with resize/history handling and teardown through the existing event scope. No scroll handler or animation loop is added. At 1,000 px and below, display:contents on the copy wrappers retains the heading-only sticky layout while the biography scrolls normally. Both sticky ranges end with About, before Journal, preserving native headings, biography links and hover surfaces.
- About shows seven distinct photographs. A large, clear portrait anchors the introduction; the duplicated mural detail is replaced by the existing local FOSDEM photograph. The Shanghai location link now belongs to the portrait. The conference and station form a second pair; three landscape photographs share a common row and crop ratio. Thin rules divide the conference image, while FOSDEM and the station combine printed and monochrome areas using one aligned source image each. Every caption stays directly below its photograph. Mobile layouts stack in reading order. The colored prints retain their damped water field; the portrait retains its grayscale fluid surface. The biography and the retained photographs’ captions stay unchanged.
- `HeadingSurface.astro` gives Hero copy, Works, About, Journal, Contact, work titles, Journal rows and article titles the same hover response at strength 0.65. Multiline headings use the same gain as single-line headings. Scrolling does not deform these headings or trigger a directional reveal. Native text, selection, links and heading semantics remain intact.
- Water and fluid-text clocks run at 0.65 speed, giving the ripple and recovery about 1.5 times as long without delaying input. Shared hover transitions use 360 ms; following transitions use 800 ms. `src/data/motion.js` owns the water, Hero and image timings, and BaseLayout owns the CSS timing variables. Page navigation has no decorative delay; the first loading screen retains its preferred 480 ms reveal.
- Section padding, heading separation, photo rows and Journal entries have more vertical space on desktop and mobile. About's biography uses 18–22 px text with a 2.0 line height and a maximum line length of 32 em; its name is 28–36 px. Text, photograph captions and link destinations remain unchanged.
- Shared typography variables set body copy to 18–20 px with a 1.95 line height and supporting text to 16 px. Hero descriptions, Works captions, Journal summaries and entries, article prose, photograph captions, navigation and the footer use this scale. Article subheadings and Journal titles are enlarged to maintain their hierarchy. Hero copy stacks at intermediate widths, profile links stack on small phones, and the sticky Journal preview reserves room for its larger caption on short screens. The existing copy and large section headings remain unchanged.
- Home's “In the making” and the Journal archive show source labels and dates without generated article numbers.
- Cream sheets in Works, About, Journal and articles use an uneven dot lattice in place of the fullscreen fractal-noise overlay and About's separate scatter. Rows and columns stay aligned while periodic spacing, patch density and ink weight vary. `scripts/generate-paper-dots.mjs` generates the original 480 px SVG tile (20.7 KB, 5.4 KB with gzip). `PaperGrain.astro` puts it behind content, so blue/color fields and photographs keep their own surfaces. No extra WebGL context or continuous background clock is used.
- Each sheet's heading triggers one gentle 760 ms ink-registration pulse: opacity briefly varies and the lattice shifts at most 1 px horizontally before returning to rest. Scrolling back does not replay it. Offscreen sheets, hidden documents, pagehide and live reduced-motion changes cancel the pulse; the static pattern also works without JavaScript or animation APIs.

## HTML-in-Canvas and fallback

The active logo/image hover, Works switch, shared photo prints, About text halo,
Journal previews and article covers now prefer native
HTML-in-Canvas snapshots. The optional 2D Journal transition uses the same source
capture for both images. CSS/WAAPI typography and loading animations stay native;
the older fluid-heading controller is not enabled by this change.

`html-canvas-texture.js` checks `content`, `requestPaint` and `drawElementImage`.
It creates an inert, aria-hidden drawable copy, freezes computed styles, remaps
internal SVG IDs, resolves responsive image sources and waits for fonts/images.
The `paint` event draws the bounded 2D snapshot; that bitmap feeds the existing
WebGL shaders. The capture DOM, listeners and timer are released after the single
capture. The original DOM continues to own links, selection and semantics.

`createHTMLCanvasTexture(source, bounds, scale, onReady, options)` returns
`ready: Promise<boolean>`, `image` and `destroy()`, or null when unsupported.
Options preserve source cropping, raw `data-print-original` artwork and the
existing division between input pixels and output CSS filters. It never captures
its own output canvases. Unsupported APIs, failures and a one-second capture
deadline use the previous rasterizer. Cancellation resolves pending readiness;
version checks reject stale results after resize, image changes or teardown.
No new WebGL context or idle animation loop is introduced.

Successful output surfaces record `data-raster-source="html-in-canvas"` or
`"legacy"`. Procedural paper/flow textures and copies of completed GPU frames
are not DOM captures and have no such marker. Source mutation, image load,
font completion and existing resize hooks invalidate affected snapshots.

Run `node scripts/verify-html-canvas.mjs --playwright-module /path/to/playwright/package`
against the development server (default `http://127.0.0.1:4321`). The browser
suite verifies actual native API calls and pixels, all active consumers, failure
and unsupported paths, SVG references, pending cancellation, timeouts, 2D
transitions, responsive layouts and idle rendering. Screenshots default to
`/private/tmp/yohaku-html-canvas-qa`. Chrome 159 is the validated native browser;
Safari/Firefox are represented by forced API fallback, not physical-browser tests.

Reference: [Chrome's HTML-in-Canvas overview](https://developer.chrome.com/docs/web-platform/html-in-canvas/)
and [2D rendering guide](https://developer.chrome.com/docs/web-platform/html-in-canvas/2d).

## Rendering budget

- Removed the continuous page-background and floating-work clocks from the homepage.
- Print effects share one WebGL2 context and retain complete element-local frames.
- Print output is capped at DPR 1.75 and 2.2 million pixels; each print has at most approximately 125,000 pigment samples. Fluid text/image meshes are capped at DPR 1.5 and 1.2 million pixels, at 30 fps.
- IntersectionObserver gates drawing. At rest, no animation frame remains scheduled. Hidden documents and pagehide stop clocks; persisted history restores the existing controllers.
- Each image transition releases its previous texture on completion. Text surfaces release their GPU contexts and native capture canvases offscreen.
- `prefers-reduced-motion` disables entrances, distortion and transitions, including when changed during a visit. Touch scroll handlers remain passive.

## Visual references

- [Yohaku motion preview](https://yohaku-shared-print-knj.fueledcove1.chatgpt.site/motion-preview/): horizontal-band logo assembly, staggered color planes and local horizontal strip displacement. Adapted to the existing layout with a 1.35× slower opening; preview-only controls were not added to the portfolio.
- [Layers Animation](https://github.com/codrops/LayersAnimation/) and [R—K ’26](https://tympanus.net/codrops/2026/04/07/r-k-26-the-thinking-and-code-behind-a-portfolio-led-by-presence/#preloader-to-set-the-stage): separate moving sheets and masks, with overlapping entrance timelines. The finite CSS keyframes are implemented locally without adding an animation library.

- [Stefan Vitasović](https://stefanvitasovic.dev/) and [the Codrops case study](https://tympanus.net/codrops/2025/03/05/case-study-stefan-vitasovic-portfolio-2025/): aligned type, large open areas, staggered construction, selection tied to media.
- [Arnaud Rocca](https://arnaudrocca.fr/): localized displacement following the pointer, tactile image response, continuity between image changes.

The layouts, artwork, colors and timings are implemented for Yohaku; no reference-site assets were copied.

## Verification

The restored shared article-title transition passes all 257 unit tests, Astro
checking, the production build and profile verification. Chrome checks at 390
and 1440 px cover Works and Journal links, different card/article wording,
multi-line headings, delayed fonts, snapshot cleanup and reduced motion.
Back navigation was checked with and without BFCache: cached visible titles
share the return snapshot; titles still offscreen before native scroll
restoration stay in the page snapshot. No browser errors were observed.

The HTML-in-Canvas migration passes all 257 unit tests, Astro checking of 109
files with no diagnostics, the production build and profile verification.
Chrome 159 passes native capture at 390, 740, 1024 and 1440 px, forced unsupported
and throwing-API fallback, actual pixels in selected and hidden Works artwork,
all seven About photographs, native SVG references, timeout/cancellation cleanup,
article covers and the comparison demo, the 2D transition, keyboard navigation
and history restoration, reduced motion, and WebGL/JavaScript-disabled content.
The browser suite confirms no capture DOM or GPU animation remains at rest.
The entries below describe earlier revisions.

Run `pnpm check`, `pnpm test`, `pnpm build`, and `pnpm profile:verify`.

The logo-hover revision adds 15 focused tests to the prior 183-test suite. Coverage includes distinct horizontal input positions, uninterrupted pulse histories, settling, touch scrolling, entrance/replay gating, responsive SVG capture, delayed uploads, GPU failure, context release and BFCache lifecycle. The owner reviewed and approved the local preview. Automated browser inspection of this revision is pending: the browser access host was unavailable during implementation. The visual checks below describe earlier revisions, not the new WebGL hover.

Automated validation passes: 198 tests, Astro checking of 93 files with no diagnostics, the production build, and profile verification.

Spacing and About typography were also checked at 320, 390, 740, 1,000, 1,320 and 1,440 px. The enlarged biography and name stay within their columns, all seven photographs and biography links remain present, and the heading hover and keyboard Journal selection still work. The archive and article layouts were checked at desktop and mobile widths.

The shared type scale was checked on Home at 320, 390, 740, 844, 900, 1,000, 1,320 and 1,440 px, and on the archive and all four articles at 320, 390, 740 and 1,440 px. Body and supporting font sizes, text bounds, Hero copy separation and horizontal overflow pass after initialization. The Journal caption fits its sticky preview at 1,440 × 700 px, and the existing Works heading hover still initializes. Desktop, intermediate and mobile screenshots were inspected; no browser errors were reported.

The layered opening was previously checked on the production preview at 320, 390, 740, 1,000, 1,320 and 1,440 px. Screenshots at 600, 1,050, 1,450 and 1,800 ms on desktop and mobile confirmed the blue field, letters and vermilion note arrived in order. That revision used the native SVG and the now-replaced thirteen-strip hover. Live reduced motion and focus settled the response; Enter on the down arrow still reached Works. Fresh visits and manual loading replay passed on desktop and mobile, while reloads and Journal-to-Home navigation remained immediate. Replay preserved URL and scroll position. JavaScript-disabled mobile content and its arrow remained usable. No browser errors were reported in that earlier check.

Returning through the Journal header logo still shows the complete Hero immediately, with no loading overlay or navigation wipe. The native SVG remains complete before the Home module loads; no GPU logo upload can leave only its first letters visible.

The video-matched Hero was checked at 320, 390, 740, 741, 844, 1,000, 1,001, 1,320 and 1,440 px. The copy band aligns with the frame and overlaps only the bottom of the blue field; the logo stays above it. Text, the down-arrow link and the full description fit without overlap or horizontal overflow. The arrow works with Enter. Native content without JavaScript or WebGL, reduced motion, the calm entrance, logo and heading hover, exact return to the resting image and idle rendering all pass. Desktop and mobile screenshots were compared with the supplied reference.

Footer replay was checked on Home, Journal and an article at 390 and 1,440 px: repeated click/Enter/Space activation, a fresh sheet animation on every replay, preserved URL/scroll/focus/storage, Escape and scrolling dismissal, live reduced motion, no automatic playback on return visits and no-JavaScript fallback. Home and archive metadata have no generated number prefixes.

Earlier Chrome checks at 390, 740, 1,320 and 1,440 px confirmed the surrounding layouts, seven About photographs and no horizontal overflow. The six Home headings and Journal/article headings retain their shared hover response. The current Hero uses the separate native SVG response above. Safari/Firefox and physical iOS/Android devices remain untested.

The grouped About introduction was checked at 1,001 × 800, 1,320 × 700, 1,320 × 1,000 and 1,440 × 1,100 px. Heading and biography retain their relative positions while sticky, the last biography lines remain visible on short screens, resizing updates the offset, and the group releases at the section end. The heading-only layout passes at 320, 390 and 1,000 px. All sizes retain seven photographs and three biography links without horizontal overflow or browser errors. The prior heading-only checks also covered 740 px, heading hover and JavaScript-disabled mobile scrolling. Astro check, all 179 tests, the production build and profile verification pass.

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
