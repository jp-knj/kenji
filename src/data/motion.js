/** Shared pace for water, text and image interactions. Times are milliseconds. */
export const WATER_TIME_SCALE = .65;
export const IMAGE_TRANSITION_MS = 900;
export const PREVIEW_MOVE_MS = 680;
export const LOADING_ENTRANCE = Object.freeze({ reveal: 1920, wipe: 680, maxWait: 10000, failsafe: 12000 });
/** The field and mark share the loader clock. The note follows the move into the Hero. */
export const LOGO_OPENING = Object.freeze({
  duration: 1760, fieldDelay: 174,
  plateDelay: 0, plateStagger: 85,
  notePlateDelay: LOADING_ENTRANCE.wipe, notePlateStagger: 65,
  headlineDelay: LOADING_ENTRANCE.wipe + 330,
  supportDelay: LOADING_ENTRANCE.wipe + 650,
  arrowDelay: LOADING_ENTRANCE.wipe + 860,
});
/** All strips align 100ms before the uncut mark moves into its final position. */
export const WORD_ASSEMBLY = Object.freeze({
  count: 18, start: 660, stagger: 16, durationStep: 12, settle: LOADING_ENTRANCE.reveal - 100,
});
/** Local horizontal-band response, independent of the opening clock. */
export const LOGO_HOVER = Object.freeze({
  duration: 900, sampleInterval: 85, history: 4,
  bandHeight: 3.2, minBands: 12, maxBands: 52,
  hoverStrength: .53, tapStrength: 1,
});
export const HERO_ENTRANCE = Object.freeze({
  duration: 2400,
  body: 1600,
  pigment: 1450,
  delay: 160,
  stagger: 120,
  accentDelay: 110,
});
