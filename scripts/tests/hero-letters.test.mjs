import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createContext, SourceTextModule} from 'node:vm';

async function fixture() {
  let sequence = 0;
  const interactions = [];
  class Element extends EventTarget {
    dataset = {}; style = {}; attributes = new Map(); childNodes = [];
    textContent = ''; offsetLeft = 0; offsetTop = 0; offsetWidth = 20; offsetHeight = 60;
    setAttribute(name, value) { this.attributes.set(name, value); }
    getAttribute(name) { return this.attributes.get(name) ?? null; }
    replaceChildren(...children) { this.childNodes = children; }
    closest(selector) { return selector === '.hero-letter' && this.className?.includes('hero-letter') ? this : null; }
  }
  const heading = new Element(), surface = new Element(), original = new Element();
  heading.textContent = 'Kenji.'; heading.childNodes = [original];
  heading.closest = selector => selector === '.hero' ? surface : null;
  const document = {hidden: false, createElement() {
    const letter = new Element(); letter.offsetLeft = sequence++ * 20; return letter;
  }};
  const context = createContext({document, AbortController, scrollX: 0, scrollY: 0,
    getComputedStyle: () => ({fontSize: '60px'}), performance: {now: () => 1000}});
  const module = new SourceTextModule(readFileSync(new URL('../../src/scripts/hero-letters.js', import.meta.url), 'utf8'), {context});
  await module.link(() => {}); await module.evaluate();
  const controller = module.namespace.mountHeroLetters(heading, {onInteract: (...args) => interactions.push(args)});
  controller.measure({bounds: {left: 400, top: 500, width: 120, height: 60}, area: {left: 12, right: 988, top: 12, bottom: 788}});
  controller.paint();
  const letters = [...heading.childNodes];
  function send(receiver, type, values = {}) {
    const event = new Event(type, {cancelable: true});
    for (const [key, value] of Object.entries(values)) Object.defineProperty(event, key, {value});
    receiver.dispatchEvent(event); return event;
  }
  return {controller, heading, surface, original, letters, interactions, send};
}

test('Hero leaves pointer dragging alone and scatters letters on click', async t => {
  const f = await fixture(); t.after(() => f.controller.destroy());
  const target = f.letters[0], before = target.style.transform;
  const down = f.send(f.heading, 'pointerdown', {target, button: 0, pointerType: 'touch'});
  const move = f.send(f.surface, 'pointermove', {target, buttons: 1, pointerType: 'touch', clientX: 800, clientY: 200});
  f.controller.step(.05); f.controller.paint();
  assert.equal(down.defaultPrevented, false); assert.equal(move.defaultPrevented, false);
  assert.equal(target.style.transform, before); assert.equal(f.heading.dataset.letterState, 'intact');
  f.send(f.heading, 'click', {target, button: 0, pointerType: 'touch'});
  f.controller.step(.05); f.controller.paint();
  assert.equal(f.heading.dataset.letterState, 'scattered');
  assert.equal(f.interactions.at(-1)[0], 'touch'); assert.notEqual(target.style.transform, before);
});

test('letters can travel across the Hero and stay inside its boundary', async t => {
  const f = await fixture(); t.after(() => f.controller.destroy());
  for (let i = 0; i < 400; i++) { f.controller.scatter(); f.controller.step(.05); }
  f.controller.paint();
  assert.ok(Number(f.letters[0].dataset.letterX) < -300);
  assert.ok(Number(f.letters.at(-1).dataset.letterX) > 300);
  assert.ok(Number(f.letters[0].dataset.letterY) < -400);
  for (const letter of f.letters) {
    const x = 400 + letter.offsetLeft + Number(letter.dataset.letterX), y = 500 + Number(letter.dataset.letterY);
    const angle = Number(letter.dataset.letterRotation) * Math.PI / 180;
    const halfWidth = (Math.abs(Math.cos(angle)) * 20 + Math.abs(Math.sin(angle)) * 60) / 2;
    const halfHeight = (Math.abs(Math.sin(angle)) * 20 + Math.abs(Math.cos(angle)) * 60) / 2;
    assert.ok(x + 10 - halfWidth >= 12 && x + 10 + halfWidth <= 988);
    assert.ok(y + 30 - halfHeight >= 12 && y + 30 + halfHeight <= 788);
  }
});

test('pause holds the letters; destroy restores the original HTML and removes input handlers', async () => {
  const f = await fixture(); f.controller.scatter(); f.controller.step(.05); f.controller.paint();
  f.controller.setMotion(false);
  const held = f.letters.map(letter => letter.style.transform), count = f.interactions.length;
  f.send(f.heading, 'click', {target: f.letters[0], button: 0});
  f.controller.step(.05); f.controller.paint();
  assert.deepEqual(f.letters.map(letter => letter.style.transform), held);
  assert.equal(f.interactions.length, count); assert.equal(f.heading.dataset.letterState, 'paused');
  f.controller.setMotion(true); f.controller.step(.05); f.controller.paint();
  assert.notDeepEqual(f.letters.map(letter => letter.style.transform), held);
  f.controller.destroy(); f.controller.destroy();
  f.send(f.heading, 'click', {target: f.letters[0], button: 0});
  assert.deepEqual(f.heading.childNodes, [f.original]); assert.equal(f.heading.dataset.letterState, undefined);
  assert.equal(f.interactions.length, count);
});
