// Separate keyboard/mouse and gamepad sources with consumable action edges.
import { createGamepad, inputPanel } from './gamepad.js';

export const BINDINGS = {
  forward: ['KeyW', 'ArrowUp'],
  back: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  jump: ['Space'],
  descend: ['KeyC', 'ControlLeft'],
  sprint: ['ShiftLeft', 'ShiftRight'],
  broom: ['KeyF'],
  interact: ['KeyE'],
  pet: ['KeyR'],
  build: ['KeyB'],
  undo: ['KeyZ'],
  reset: ['Backspace'],
  dodge: ['KeyQ'],
  attack: ['Mouse0'],
  heal: ['KeyX'],
  switchMode: ['Tab'],
  pause: ['Escape', 'KeyP'],
};

const PREVENT = new Set(['Tab', 'Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Slash', 'Quote', 'Backspace']);

export function createInput(options = {}) {
  const keys = new Set();
  const physical = new Set();
  const ignored = new Set();
  const pressedCodes = new Set();
  const heldActions = new Set();
  const padActions = new Set();
  const pressedActions = new Set();
  const releasedActions = new Set();
  const codeToActions = new Map();
  const move = { x: 0, y: 0 };
  let G;
  let focused = true;
  let down = null;
  let gamepad;
  const doc = options.document || globalThis.document;
  const window = options.window || globalThis.window;
  let panel;
  const blocked = () => !focused || (!!inputPanel(G) && inputPanel(G) !== 'photo');
  const keyboardBlocked = () => !focused || (!!inputPanel(G) && inputPanel(G) !== 'build' && inputPanel(G) !== 'photo');
  const active = (action) => heldActions.has(action) || padActions.has(action);

  for (const [action, codes] of Object.entries(BINDINGS)) {
    for (const code of codes) {
      if (!codeToActions.has(code)) codeToActions.set(code, []);
      codeToActions.get(code).push(action);
    }
  }

  function press(code, withPress = true) {
    physical.add(code);
    if (ignored.has(code) || keyboardBlocked()) { ignored.add(code); return; }
    keys.add(code);
    if (withPress) pressedCodes.add(code);
    for (const action of codeToActions.get(code) || []) {
      if (withPress && !active(action)) pressedActions.add(action);
      heldActions.add(action);
    }
  }

  function release(code) {
    physical.delete(code);
    ignored.delete(code);
    keys.delete(code);
    for (const action of codeToActions.get(code) || []) {
      const wasHeld = active(action);
      if (!(BINDINGS[action] || []).some((c) => keys.has(c))) heldActions.delete(action);
      if (wasHeld && !active(action)) releasedActions.add(action);
    }
  }

  window?.addEventListener('keydown', (e) => {
    if (e.repeat) return;
    if (PREVENT.has(e.code) && !e.target?.closest?.('input, textarea, select')) e.preventDefault();
    if (e.target?.closest?.('input, textarea, select, [contenteditable="true"]')) { physical.add(e.code); ignored.add(e.code); return; }
    press(e.code);
  });
  window?.addEventListener('keyup', (e) => release(e.code));
  window?.addEventListener('blur', () => { focused = false; input.clear(); });
  window?.addEventListener('focus', () => { focused = doc?.visibilityState !== 'hidden'; });
  doc?.addEventListener('visibilitychange', () => {
    focused = doc.visibilityState !== 'hidden' && (doc.hasFocus?.() ?? true);
    if (!focused) input.clear();
  });
  window?.addEventListener('gamepaddisconnected', (e) => {
    if (e.gamepad?.index === gamepad.index) gamepad.reset();
  });

  window.addEventListener('mousedown', (e) => {
    if (e.target?.id !== 'view') return;
    if (keyboardBlocked() || e.target?.closest?.('button, a, input, textarea, select')) return;
    const code = `Mouse${e.button}`;
    press(code, false);
    down = { code, moved: 0 };
  });
  window?.addEventListener('mousemove', (e) => {
    if (!down) return;
    down.moved += Math.abs(e.movementX || 0) + Math.abs(e.movementY || 0);
  });
  window?.addEventListener('mouseup', (e) => {
    const code = `Mouse${e.button}`;
    const isClick = down && down.code === code && down.moved < 7 && !keyboardBlocked();
    release(code);
    if (isClick) {
      pressedCodes.add(code);
      for (const action of codeToActions.get(code) || []) pressedActions.add(action);
    }
    down = null;
  });
  window?.addEventListener('contextmenu', (e) => {
    if (e.target?.id === 'view') e.preventDefault();
  });

  const input = {
    bindings: BINDINGS,
    lookX: 0,
    lookY: 0,
    gamepadIndex: null,
    get focused() { return focused; },
    get blocked() { return blocked(); },
    held: (action) => !blocked() && active(action),
    pressed(action) {
      const has = pressedActions.delete(action);
      return !keyboardBlocked() && has;
    },
    released: (action) => releasedActions.delete(action),
    // Combat's legacy query reads the merged attack action, never a synthetic mouse event.
    isDown: (code) => !blocked() && (keys.has(code) || (code === 'Mouse0' && padActions.has('attack'))),
    dragDistance: () => (down && down.code === 'Mouse0' ? down.moved : 0),
    take(code) {
      const has = pressedCodes.delete(code);
      return !keyboardBlocked() && has;
    },
    axis() {
      if (blocked()) return { x: 0, y: 0 };
      let x = move.x;
      let y = move.y;
      if (heldActions.has('left')) x -= 1;
      if (heldActions.has('right')) x += 1;
      if (heldActions.has('forward')) y -= 1;
      if (heldActions.has('back')) y += 1;
      const length = Math.max(1, Math.hypot(x, y));
      return { x: x / length, y: y / length };
    },
    gamepadAction(action, on) {
      const wasHeld = active(action);
      if (on) padActions.add(action);
      else padActions.delete(action);
      if (!wasHeld && active(action)) pressedActions.add(action);
      if (wasHeld && !active(action)) releasedActions.add(action);
    },
    setGamepad(index, movement, look) {
      input.gamepadIndex = index;
      move.x = movement?.x || 0;
      move.y = movement?.y || 0;
      input.lookX = look?.x || 0;
      input.lookY = look?.y || 0;
      if (index === null) for (const action of padActions) input.gamepadAction(action, false);
    },
    poll(game, dt) {
      G = game;
      const nextPanel = inputPanel(G);
      if (panel !== nextPanel && panel !== undefined) input.clear();
      panel = nextPanel;
      if (keyboardBlocked() && (heldActions.size || padActions.size)) input.clear();
      gamepad.poll(G, dt);
      if (blocked()) G?.combat?.cancelCharge?.(G);
    },
    endFrame() {
      pressedCodes.clear();
      pressedActions.clear();
      releasedActions.clear();
    },
    clear() {
      for (const code of physical) ignored.add(code);
      for (const action of heldActions) releasedActions.add(action);
      for (const action of padActions) releasedActions.add(action);
      keys.clear();
      heldActions.clear();
      padActions.clear();
      pressedCodes.clear();
      pressedActions.clear();
      down = null;
      gamepad?.reset();
      G?.combat?.cancelCharge?.(G);
    },
  };
  gamepad = createGamepad(input, options);
  return input;
}
