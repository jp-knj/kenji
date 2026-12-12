/** Shared pace for water, text and image interactions. Times are milliseconds. */
export const WATER_TIME_SCALE = .65;
export const IMAGE_TRANSITION_MS = 900;
export const PREVIEW_MOVE_MS = 680;
export const SHEET_ENTRANCE = Object.freeze({
  delay: 550, opaque: 670, overshoot: 1020, end: 1300,
  edgeStart: 940, edgeFade: 1220,
});
export const LOADING_ENTRANCE = Object.freeze({ reveal: 2800, wipe: 480, failsafe: 4200 });
export const HERO_ENTRANCE = Object.freeze({
  duration: 2400,
  body: 1600,
  pigment: 1450,
  delay: 160,
  stagger: 120,
  accentDelay: 110,
});
