// Player travel guards and destination-map DOM regressions.
import test from 'node:test';
import assert from 'node:assert/strict';
import { teleportSystem } from '../src/teleport/teleport.js';
import { createWorldMap } from '../src/ui/worldmap.js';
import { createCommands } from '../src/core/commands.js';
import { createGamepad } from '../src/core/gamepad.js';

function game() {
  const teleport = Object.assign({}, teleportSystem, { nodes: [
    { id: 'from', name: 'Source', x: 0, z: 0, unlocked: true },
    { id: 'to', name: 'Destination', x: 80, z: 80, unlocked: true },
    { id: 'other', name: 'Other', x: 20, z: 80, unlocked: true },
    { id: 'dark', name: 'Dark', x: -80, z: -80, unlocked: false },
  ] });
  const G = { mode: 'avatar', player: { pos: { x: 0, y: 0, z: 0 } }, teleport,
    world: { heightAt: () => 4, data: { bounds: { x0: -100, z0: -100, x1: 100, z1: 100 }, regions: [{ id: 'all', x: 0, z: 0, r: 150, kind: 'grass', name: 'All' }] }, discovered: new Set(['all']) },
    t: (key) => key, log() {}, events: { emit() {} }, ui: { openTeleportMap: () => true } };
  G.commands = createCommands(G);
  G.commands.register('teleport.travel', ({ from, to }) => ({ ok: teleport.travel(G, from, to) }));
  return G;
}

test('player travel rejects invalid contexts at open and execution without restricting host use', () => {
  const mutations = [
    (G) => { G.mode = 'observation'; },
    (G) => { G.player.pos.x = 6.001; },
    (G) => { G.player.pos = null; },
    (G) => { G.player.pos.x = NaN; },
    (G) => { G.player.flying = true; },
    (G) => { G.player.using = 'chair'; },
    (G) => { G.interior = { locate: () => ({ space: 'home', floor: '1F' }) }; },
    ...['photoOpen', 'buildOpen', 'titleOpen', 'shopOpen', 'bagOpen', 'journalOpen', 'radialOpen', 'settingsOpen'].map((flag) => (G) => { G[flag] = true; }),
    (G) => { G.photo = { drives: () => true }; },
  ];
  for (const mutate of mutations) {
    const G = game();
    assert.equal(G.teleport.openPicker(G, 'from'), true);
    mutate(G);
    assert.equal(G.teleport.openPicker(G, 'from'), false);
    assert.equal(G.teleport.travel(G, 'from', 'to'), false);
  }
  const G = game();
  G.player.pos.x = 6;
  assert.equal(G.teleport.openPicker(G, 'from'), true, '6m boundary is inclusive');
  G.mapOpen = true;
  assert.equal(G.teleport.travel(G, 'from', 'to'), true, 'the picker itself does not block execution');
  G.mode = 'observation'; G.player.using = 'chair'; G.photoOpen = true;
  assert.equal(G.teleport.use(G, 'from'), true, 'legacy host use retains direct teleport semantics');
  assert.deepEqual(G.player.pos, { x: 0, y: 4, z: 0 });
});

function browserDouble() {
  const original = { document: globalThis.document, window: globalThis.window, requestAnimationFrame: globalThis.requestAnimationFrame };
  const doc = { activeElement: null };
  class Element {
    constructor(tag) { this.tagName = tag.toUpperCase(); this.children = []; this.parentElement = null; this.listeners = {}; this.dataset = {}; this.attributes = {}; this.hidden = false; this.disabled = false; this.tabIndex = 0; this.textContent = ''; }
    append(...nodes) { for (const node of nodes) { node.parentElement = this; this.children.push(node); } }
    replaceChildren(...nodes) { for (const child of this.children) child.parentElement = null; this.children = []; this.append(...nodes); }
    addEventListener(type, cb) { (this.listeners[type] ||= []).push(cb); }
    async click() { if (!this.disabled) for (const cb of this.listeners.click || []) await cb({}); }
    setAttribute(key, value) { this.attributes[key] = String(value); }
    getAttribute(key) { return this.attributes[key]; }
    getBoundingClientRect() { return { width: 400, height: 400, left: 0, top: 0 }; }
    getClientRects() { return [1]; }
    focus() { doc.activeElement = this; }
    scrollIntoView() {}
    closest() { let node = this; while (node) { if (node.hidden) return node; node = node.parentElement; } return null; }
    querySelectorAll(selector) { const found = []; const walk = (node) => { for (const child of node.children) { if (child.tagName === 'BUTTON' || (selector === 'h2' && child.tagName === 'H2')) found.push(child); walk(child); } }; walk(this); return found; }
    getContext() { return new Proxy({}, { get: (_, key) => key === 'measureText' ? () => ({ width: 20 }) : () => {}, set: () => true }); }
  }
  const ids = Object.fromEntries(['worldmap', 'wm-canvas', 'wm-info', 'wm-close', 'wm-title'].map((id) => [id, new Element(id === 'wm-canvas' ? 'canvas' : id === 'wm-close' ? 'button' : 'div')]));
  ids.worldmap.append(ids['wm-close'], ids['wm-canvas'], ids['wm-info']);
  doc.getElementById = (id) => ids[id]; doc.createElement = (tag) => new Element(tag);
  globalThis.document = doc; globalThis.window = { devicePixelRatio: 1, addEventListener() {} };
  globalThis.requestAnimationFrame = (cb) => cb();
  return { doc, ids, restore() { Object.assign(globalThis, original); } };
}

function mapGame() {
  const G = game();
  G.world3d = { captureWorldMap: (size) => ({ canvas: {}, bounds: G.world.data.bounds, size }) };
  return G;
}

test('destination DOM selection shares canvas state, retains focus and is absent on a normal map', async () => {
  const browser = browserDouble();
  try {
    const G = mapGame(); const map = createWorldMap(G);
    map.open({ travelFrom: 'from' });
    const list = browser.ids['wm-info'].children[1];
    const buttons = list.querySelectorAll('button');
    assert.deepEqual(buttons.map((button) => button.textContent), ['Destination', 'Other']);
    buttons[0].focus(); await buttons[0].click();
    assert.equal(buttons[0].getAttribute('aria-pressed'), 'true');
    assert.equal(browser.doc.activeElement, buttons[0], 'selecting must not destroy the focused list button');
    assert.equal(browser.ids['wm-info'].children[0].children[0].textContent, 'Destination');
    map.select('gate:other');
    assert.equal(buttons[0].getAttribute('aria-pressed'), 'false');
    assert.equal(buttons[1].getAttribute('aria-pressed'), 'true');
    const pad = { index: 0, connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
    const input = { focused: true, setGamepad() {}, gamepadAction() {}, clear() {} };
    const controller = createGamepad(input, { navigator: { getGamepads: () => [pad] }, document: browser.doc });
    controller.poll(G, 0.02);
    const pointer = { button: 0, pointerId: 1, clientX: 360, clientY: 360 };
    browser.ids['wm-canvas'].listeners.pointerdown[0](pointer);
    browser.ids['wm-canvas'].listeners.pointerup[0](pointer);
    assert.equal(buttons[0].getAttribute('aria-pressed'), 'true', 'canvas selection updates the DOM list');
    buttons[1].focus(); pad.buttons[0] = { pressed: true, value: 1 }; controller.poll(G, 0.02);
    assert.equal(buttons[0].getAttribute('aria-pressed'), 'false');
    assert.equal(buttons[1].getAttribute('aria-pressed'), 'true', 'standard confirm activates the destination button');
    assert.equal(browser.ids['wm-info'].children[0].children[0].textContent, 'Other');
    map.close(); map.open();
    assert.equal(list.hidden, true);
    assert.equal(list.querySelectorAll('button').length, 0);
    map.select('gate:to');
    assert.equal(browser.ids['wm-info'].querySelectorAll('button').length, 0, 'normal M map offers no travel action');
  } finally { browser.restore(); }
});

test('travel executes before closing and failure retains the picker for retry', async () => {
  const browser = browserDouble();
  try {
    const G = mapGame(); const map = createWorldMap(G);
    map.open({ travelFrom: 'from' }); map.select('gate:to');
    G.player.pos.x = 7;
    const go = browser.ids['wm-info'].querySelectorAll('button').find((button) => button.className === 'wm-go');
    await go.click();
    assert.equal(map.isOpen(), true);
    assert.equal(G.player.pos.x, 7);
    assert.equal(browser.ids['wm-info'].children[0].children.at(-1).textContent, 'map.travelFailed');
    G.player.pos.x = 0;
    let resolve;
    G.commands.run = () => new Promise((done) => { resolve = done; });
    const pending = go.click();
    assert.equal(map.isOpen(), true, 'do not close while command is pending');
    assert.equal(go.disabled, true);
    resolve({ ok: true }); await pending;
    assert.equal(map.isOpen(), false);
    assert.equal(go.disabled, false);
  } finally { browser.restore(); }
});
