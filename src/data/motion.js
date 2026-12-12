/** Shared pace for water, text and image interactions. Times are milliseconds. */
export const WATER_TIME_SCALE = .65;
export const IMAGE_TRANSITION_MS = 900;
export const PREVIEW_MOVE_MS = 680;
export const LOADING_ENTRANCE = Object.freeze({ reveal: 2800, wipe: 480, failsafe: 4200 });
/** The motion preview's layered print, stretched to a calmer 1.76-second arrival. */
export const LOGO_OPENING = Object.freeze({
  duration: 1760, fieldDelay: 224, fieldDuration: 850,
  plateDelay: 27, plateStagger: 98, plateDuration: 824,
  letterDelay: 295, letterStagger: 85, letterDuration: 600,
  noteDelay: 878, noteDuration: 837, notePlateDelay: 648, notePlateStagger: 115, notePlateDuration: 952,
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
