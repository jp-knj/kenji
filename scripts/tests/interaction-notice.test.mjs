import test from 'node:test';
import assert from 'node:assert/strict';
import { readInteractionChoice } from '../../src/scripts/interaction-notice.js';

test('persisted choices reject invalid values and tolerate blocked storage', t => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage');
  t.after(() => previous ? Object.defineProperty(globalThis, 'sessionStorage', previous) : delete globalThis.sessionStorage);
  for (const choice of ['on', 'off', null, 'invalid']) {
    Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: { getItem: () => choice } });
    assert.equal(readInteractionChoice(), choice === 'on' || choice === 'off' ? choice : null);
  }
  Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: { getItem() { throw new Error('Storage blocked'); } } });
  assert.equal(readInteractionChoice(), null);
});
