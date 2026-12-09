// Gamepad regression tests with isolated browser, controller and combat doubles.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createInput } from '../src/core/input.js';
import { deadzone } from '../src/core/gamepad.js';
import { combatSystem } from '../src/combat/combat.js';
import { startLoop } from '../src/core/loop.js';

function setup() {
  const win = new EventTarget();
  const doc = new EventTarget();
  doc.visibilityState = 'visible';
  doc.hasFocus = () => true;
  doc.defaultView = { Event };
  const roots = {};
  doc.getElementById = (id) => roots[id];
  const pad = { index: 0, connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
  let pads = [pad];
  const input = createInput({ window: win, document: doc, navigator: { getGamepads: () => pads } });
  const G = { input, mode: 'avatar', player: {}, world3d: { ready: true }, ui: {}, combat: { cancelCharge() {} } };
  const poll = (dt = 1 / 60) => input.poll(G, dt);
  const button = (i, on = true, value = on ? 1 : 0) => { pad.buttons[i] = { pressed: on, value }; };
  const event = (type, props = {}) => { const e = new Event(type); Object.assign(e, props); win.dispatchEvent(e); };
  const key = (code, on = true) => event(on ? 'keydown' : 'keyup', { code });
  poll();
  return { input, G, pad, win, doc, roots, poll, button, event, key, pads: (next) => { pads = next; } };
}

function control(doc, props = {}) {
  const node = { tabIndex: 0, tagName: 'BUTTON', type: 'button', clicks: 0, disabled: false,
    closest: () => null, getClientRects: () => [1], focus() { doc.activeElement = this; }, scrollIntoView() {}, click() { this.clicks++; }, ...props };
  return node;
}

test('radial deadzone rejects drift, rescales and clamps diagonal axes', () => {
  const out = {};
  assert.deepEqual(deadzone(0.1, -0.1, out), { x: 0, y: -0 });
  assert.equal(deadzone(0.6, 0, out).x, 0.49999999999999994);
  deadzone(1, 1, out);
  assert.ok(Math.abs(Math.hypot(out.x, out.y) - 1) < 1e-12);
  assert.equal(deadzone(NaN, Infinity, out).x, 0);
});

test('standard face buttons map once to jump dodge interact broom', () => {
  for (const [i, action] of ['jump', 'dodge', 'interact', 'broom'].entries()) {
    const s = setup();
    s.button(i); s.poll();
    assert.equal(s.input.held(action), true);
    assert.equal(s.input.pressed(action), true);
    s.poll(); assert.equal(s.input.pressed(action), false);
    s.button(i, false); s.poll();
    assert.equal(s.input.released(action), true);
    assert.equal(s.input.released(action), false);
  }
});

test('LT descends and RT has held press release plus legacy combat query', () => {
  const s = setup();
  s.button(6); s.button(7); s.poll();
  assert.equal(s.input.held('descend'), true);
  assert.equal(s.input.held('attack'), true);
  assert.equal(s.input.pressed('attack'), true);
  assert.equal(s.input.isDown('Mouse0'), true);
  assert.equal(s.input.take('Mouse0'), false);
  s.poll(); assert.equal(s.input.pressed('attack'), false);
  s.button(7, false); s.poll();
  assert.equal(s.input.released('attack'), true);
  assert.equal(s.input.isDown('Mouse0'), false);
});

test('trigger hysteresis prevents noisy press and release edges', () => {
  const s = setup();
  s.button(7, false, 0.54); s.poll(); assert.equal(s.input.held('attack'), false);
  s.button(7, false, 0.56); s.poll(); assert.equal(s.input.pressed('attack'), true);
  s.button(7, false, 0.45); s.poll(); assert.equal(s.input.held('attack'), true);
  s.button(7, false, 0.39); s.poll(); assert.equal(s.input.released('attack'), true);
});

test('keyboard and gamepad movement are independent and bounded', () => {
  const s = setup();
  s.pad.axes = [1, -1, 1, -1]; s.poll();
  assert.ok(s.input.axis().x > 0.7);
  assert.ok(s.input.lookX > 0.7);
  s.key('KeyW'); s.pad.axes[0] = s.pad.axes[1] = 0; s.poll();
  assert.deepEqual(s.input.axis(), { x: 0, y: -1 });
  s.key('KeyW', false); assert.equal(s.input.axis().y, 0);
});

test('one input source releasing does not release the other source', () => {
  const s = setup();
  s.key('Space'); assert.equal(s.input.pressed('jump'), true);
  s.button(0); s.poll(); assert.equal(s.input.pressed('jump'), false);
  s.key('Space', false); assert.equal(s.input.held('jump'), true);
  assert.equal(s.input.released('jump'), false);
  s.button(0, false); s.poll(); assert.equal(s.input.released('jump'), true);
});

test('clear latches held buttons and keys until physical release', () => {
  const s = setup();
  s.button(3); s.key('Space'); s.poll(); s.input.clear();
  for (let i = 0; i < 4; i++) { s.poll(); assert.equal(s.input.pressed('broom'), false); assert.equal(s.input.held('jump'), false); }
  s.button(3, false); s.key('Space', false); s.poll();
  s.button(3); s.key('Space'); s.poll();
  assert.equal(s.input.pressed('broom'), true);
  assert.equal(s.input.pressed('jump'), true);
});

test('blur cancels charge immediately and focus requires button and stick neutral', () => {
  const s = setup(); let cancelled = 0;
  s.G.combat.cancelCharge = () => cancelled++;
  s.button(7); s.pad.axes[0] = 1; s.poll();
  s.event('blur');
  assert.equal(s.input.held('attack'), false);
  assert.equal(s.input.released('attack'), true);
  assert.ok(cancelled > 0);
  s.poll(); s.event('focus'); s.poll();
  assert.equal(s.input.isDown('Mouse0'), false);
  assert.equal(s.input.axis().x, 0);
  s.button(7, false); s.pad.axes[0] = 0; s.poll();
  s.button(7); s.pad.axes[0] = 1; s.poll();
  assert.equal(s.input.pressed('attack'), true);
  assert.equal(s.input.axis().x, 1);
});

test('hidden document releases all actions', () => {
  const s = setup(); s.button(0); s.poll();
  s.doc.visibilityState = 'hidden'; s.doc.dispatchEvent(new Event('visibilitychange'));
  assert.equal(s.input.held('jump'), false);
  assert.equal(s.input.released('jump'), true);
});

test('disconnect releases pad but preserves a keyboard action and cancels charge', () => {
  const s = setup(); let cancelled = 0; s.G.combat.cancelCharge = () => cancelled++;
  s.key('Space'); s.button(7); s.poll(); s.pads([]); s.poll();
  assert.equal(s.input.held('jump'), true);
  assert.equal(s.input.held('attack'), false);
  assert.equal(s.input.released('attack'), true);
  assert.ok(cancelled > 0);
  assert.equal(s.input.gamepadIndex, null);
});

test('reconnection held button and nonstandard pads do not trigger actions', () => {
  const s = setup(); s.pads([]); s.poll(); s.button(0); s.pads([s.pad]); s.poll();
  assert.equal(s.input.pressed('jump'), false);
  s.button(0, false); s.poll(); s.button(0); s.poll(); assert.equal(s.input.pressed('jump'), true);
  s.pad.mapping = ''; s.poll(); assert.equal(s.input.held('jump'), false);
});

test('unavailable or permission-denied Gamepad API is harmless', () => {
  const input = createInput({ navigator: { getGamepads() { throw new Error('denied'); } }, window: new EventTarget(), document: new EventTarget() });
  assert.doesNotThrow(() => input.poll({ input }, 0.016));
});

test('shoulders wrap selection through original combat API', () => {
  const s = setup(); const combat = { order: ['fire', 'water', 'ice'], selected: 'fire', select(G, id) { this.selected = id; } }; s.G.combat = combat;
  s.button(4); s.poll(); assert.equal(combat.selected, 'ice');
  s.poll(); assert.equal(combat.selected, 'ice');
  s.button(4, false); s.poll(); s.button(5); s.poll(); assert.equal(combat.selected, 'fire');
});

test('Start toggles settings and Select toggles map without keyboard events', () => {
  const s = setup(); let keyEvents = 0; s.win.addEventListener('keydown', () => keyEvents++);
  s.G.ui.openSettings = () => { s.G.settingsOpen = true; s.input.clear(); };
  s.G.ui.closeSettings = () => { s.G.settingsOpen = false; s.input.clear(); };
  s.G.ui.toggleMap = () => { s.G.mapOpen = !s.G.mapOpen; s.input.clear(); };
  s.button(9); s.poll(); assert.equal(s.G.settingsOpen, true);
  s.poll(); assert.equal(s.G.settingsOpen, true);
  s.button(9, false); s.poll(); s.button(9); s.poll(); assert.equal(s.G.settingsOpen, false);
  s.button(9, false); s.poll(); s.button(8); s.poll(); assert.equal(s.G.mapOpen, true);
  s.button(8, false); s.poll(); s.button(8); s.poll(); assert.equal(s.G.mapOpen, false);
  assert.equal(keyEvents, 0);
});

test('all panel flags dynamically shield keyboard, gamepad and legacy attack', () => {
  for (const panel of ['title', 'shop', 'bag', 'journal', 'settings', 'map', 'radial', 'build']) {
    const s = setup(); s.button(7); s.key('Space'); s.pad.axes[2] = 1; s.poll();
    s.G[`${panel}Open`] = true;
    assert.equal(s.input.held('jump'), false, panel);
    assert.equal(s.input.isDown('Mouse0'), false, panel);
    s.poll(); assert.equal(s.input.lookX, 0, panel);
    assert.equal(s.input.pressed('attack'), false, panel);
    s.G[`${panel}Open`] = false; s.poll(); assert.equal(s.input.held('attack'), false, panel);
  }
});

test('DOM menu focus skips disabled controls, repeats directions and confirms without attack', () => {
  const s = setup(); const controls = [control(s.doc), control(s.doc, { disabled: true }), control(s.doc), control(s.doc)];
  s.roots.bag = { querySelectorAll: () => controls };
  s.G.bagOpen = true; s.poll();
  s.button(13); s.poll(); assert.equal(s.doc.activeElement, controls[2]);
  s.poll(0.1); assert.equal(s.doc.activeElement, controls[2]);
  for (let i = 0; i < 4; i++) s.poll(0.1);
  assert.equal(s.doc.activeElement, controls[3]);
  s.button(13, false); s.button(0); s.poll(); assert.equal(controls[3].clicks, 1);
  s.poll(); assert.equal(controls[3].clicks, 1);
  assert.equal(s.input.pressed('jump'), false);
  assert.equal(s.input.isDown('Mouse0'), false);
});

test('left stick navigates menus and B closes via UI API', () => {
  const s = setup(); const controls = [control(s.doc), control(s.doc)];
  s.roots.journal = { querySelectorAll: () => controls };
  s.G.ui.closeJournal = () => { s.G.journalOpen = false; s.input.clear(); };
  s.G.journalOpen = true; s.poll(); s.pad.axes[1] = 1; s.poll();
  assert.equal(s.doc.activeElement, controls[1]);
  s.button(1); s.poll(); assert.equal(s.G.journalOpen, false);
  assert.equal(s.input.pressed('dodge'), false);
});

test('range and select adjustments emit only DOM input/change events', () => {
  const s = setup(); const events = [];
  const range = control(s.doc, { tagName: 'INPUT', type: 'range', value: '0.5', min: '0', max: '1', step: '0.1', dispatchEvent(e) { events.push(e.type); } });
  s.roots.settings = { querySelectorAll: () => [range] };
  s.G.settingsOpen = true; s.poll(); s.doc.activeElement = range;
  s.button(15); s.poll(); assert.equal(range.value, '0.6'); assert.deepEqual(events, ['input']);
  const select = control(s.doc, { tagName: 'SELECT', selectedIndex: 0, options: [1, 2], dispatchEvent(e) { events.push(e.type); } });
  s.roots.settings.querySelectorAll = () => [select]; s.doc.activeElement = select;
  s.button(15, false); s.poll(); s.button(15); s.poll(); assert.equal(select.selectedIndex, 1); assert.equal(events.at(-1), 'change');
});

test('radial navigation uses its public key API and R3 opens it', () => {
  const s = setup(); const calls = [];
  s.G.ui.radial = { open() { s.G.radialOpen = true; s.input.clear(); }, key(e) { calls.push(e.code); }, close() { s.G.radialOpen = false; } };
  s.button(11); s.poll(); assert.equal(s.G.radialOpen, true);
  s.button(14); s.poll(); s.button(0); s.poll();
  assert.deepEqual(calls, ['ArrowLeft', 'Enter']);
  s.button(1); s.poll(); assert.equal(s.G.radialOpen, false);
});

test('RT drives real small/big spell lifecycle, while blur cancels without casting', () => {
  for (const [duration, form] of [[0.1, 'small'], [1, 'big']]) {
    const s = setup(); const cast = [];
    const combat = Object.assign({}, combatSystem, { holding: false, charge: 0, beam: null, selected: 'fire', cooldowns: {}, cast(G, id, kind) { cast.push(kind); } });
    s.G.combat = combat;
    s.button(7); s.poll(); combat.handleInput(s.G, duration); combat.handleInput(s.G, 0);
    s.button(7, false); s.poll(); combat.handleInput(s.G, 0.01);
    assert.deepEqual(cast, [form]);
    s.button(7); s.poll(); combat.handleInput(s.G, 1);
    s.event('blur'); combat.handleInput(s.G, 0.01);
    assert.deepEqual(cast, [form]); assert.equal(combat.holding, false);
  }
});

test('sun beam stops on RT release and disconnect never releases a charged spell', () => {
  const s = setup(); let casts = 0; let stopped = 0;
  const combat = Object.assign({}, combatSystem, { holding: false, charge: 0, beam: null, selected: 'sun', cooldowns: {}, cast() { casts++; this.beam = { stop() { stopped++; } }; } });
  s.G.combat = combat;
  s.button(7); s.poll(); combat.handleInput(s.G, 1); combat.handleInput(s.G, 0);
  assert.equal(casts, 1);
  s.button(7, false); s.poll(); combat.handleInput(s.G, 0); assert.equal(stopped, 1);
  combat.selected = 'fire'; s.button(7); s.poll(); combat.handleInput(s.G, 1);
  s.pads([]); s.poll(); combat.handleInput(s.G, 0); assert.equal(casts, 1);
});

test('placement keeps original keyboard commands but blocks gamepad', () => {
  const s = setup();
  s.G.buildOpen = true; s.poll();
  s.key('Tab'); assert.equal(s.input.pressed('switchMode'), true);
  s.key('KeyR'); assert.equal(s.input.pressed('pet'), true);
  s.button(7); s.poll(); assert.equal(s.input.pressed('attack'), false);
  assert.equal(s.input.isDown('Mouse0'), false);
});

test('unconsumed pad presses expire at frame end and do not repeat while held', () => {
  const s = setup();
  s.button(0); s.poll(); s.input.endFrame(); s.poll();
  assert.equal(s.input.pressed('jump'), false);
  assert.equal(s.input.held('jump'), true);
  s.button(0, false); s.poll(); s.input.endFrame();
  assert.equal(s.input.released('jump'), false);
});

test('frame polls before fixed updates and clears unconsumed edges after rendering', () => {
  const saved = globalThis.requestAnimationFrame; let frame; const order = [];
  globalThis.requestAnimationFrame = (cb) => { frame = cb; };
  try {
    const G = { time: {}, input: { poll() { order.push('poll'); }, endFrame() { order.push('end'); } }, systems: [{ fixedUpdate() { order.push('fixed'); }, update() { order.push('update'); } }] };
    startLoop(G, () => order.push('render')); frame(performance.now() + 30);
    assert.equal(order[0], 'poll'); assert.ok(order.indexOf('fixed') > 0);
    assert.deepEqual(order.slice(-3), ['update', 'render', 'end']);
  } finally { globalThis.requestAnimationFrame = saved; }
});
