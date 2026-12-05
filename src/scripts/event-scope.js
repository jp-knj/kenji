/** Own listeners and observer cleanup without sharing component state. */
export function createEventScope() {
  const cleanups = [];
  let disposed = false;
  function add(cleanup) {
    if (disposed) cleanup();
    else cleanups.push(cleanup);
  }
  return {
    add,
    on(target, name, handler, options) {
      if (disposed) return;
      target.addEventListener(name, handler, options);
      add(() => target.removeEventListener(name, handler, options));
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const cleanup of cleanups.splice(0)) cleanup();
    },
  };
}
