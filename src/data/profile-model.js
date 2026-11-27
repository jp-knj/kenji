import source from './hangzhou-point-cloud.json' with { type: 'json' };

// Build-time data only: don't ship the discarded reflections to the browser.
export const profileModel = {
  points: source.points.filter(p => p[4] !== 2 && p[4] !== 3 && !(p[4] === 4 && p[1] < .13)),
};
