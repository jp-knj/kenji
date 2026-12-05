import { readFileSync } from 'node:fs';
import { SourceTextModule, SyntheticModule } from 'node:vm';

/** Load real local dependencies in the fixture's realm; mock only renderers. */
export async function loadModule(url, context, mocks = {}) {
  const modules = new Map();
  function source(url) {
    if (!modules.has(url.href)) modules.set(url.href, new SourceTextModule(readFileSync(url, 'utf8'), { context, identifier: url.href }));
    return modules.get(url.href);
  }
  const module = source(url);
  await module.link((specifier, parent) => {
    if (!(specifier in mocks)) return source(new URL(specifier, parent.identifier));
    if (!modules.has(specifier)) modules.set(specifier, new SyntheticModule(Object.keys(mocks[specifier]), function () {
      for (const [name, value] of Object.entries(mocks[specifier])) this.setExport(name, value);
    }, { context }));
    return modules.get(specifier);
  });
  await module.evaluate();
  return module;
}
