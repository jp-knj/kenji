/** Drift the existing image using the collection's clock, without another RAF. */
export function createJournalBackdrop(image) {
  if (!image) return null;
  const originalTransform = image.style.transform;
  let destroyed = false;
  const restore = () => {
    if (originalTransform) image.style.transform = originalTransform;
    else image.style.removeProperty('transform');
  };

  return {
    render({time, motion}, reducedMotion = false) {
      if (destroyed) return;
      if (reducedMotion) { restore(); return; }
      if (!motion) return;
      const x = Math.sin(time * Math.PI * 2 / 48) * 1.6;
      const y = Math.sin(time * Math.PI * 2 / 67) * 1.1;
      // At least 3% of overscan at every edge covers the maximum translation.
      const scale = 1.06 + (1 - Math.cos(time * Math.PI * 2 / 83)) * .008;
      image.style.transform = `translate3d(${x.toFixed(4)}%, ${y.toFixed(4)}%, 0) scale(${scale.toFixed(5)})`;
    },
    destroy() { destroyed = true; restore(); },
  };
}
