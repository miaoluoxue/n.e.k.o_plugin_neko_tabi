// Keyboard and mouse actions, with named bindings close to the reference project.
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
const MOUSE_CODES = new Set(['Mouse0', 'Mouse1', 'Mouse2']);

export function createInput() {
  const keys = new Set();
  const pressedCodes = new Set();
  const heldActions = new Set();
  const pressedActions = new Set();
  const releasedActions = new Set();
  const codeToActions = new Map();

  for (const [action, codes] of Object.entries(BINDINGS)) {
    for (const code of codes) {
      if (!codeToActions.has(code)) codeToActions.set(code, []);
      codeToActions.get(code).push(action);
    }
  }

  function press(code, withPress = true) {
    keys.add(code);
    if (withPress) pressedCodes.add(code);
    for (const action of codeToActions.get(code) || []) {
      heldActions.add(action);
      if (withPress) pressedActions.add(action);
    }
  }

  function release(code) {
    keys.delete(code);
    for (const action of codeToActions.get(code) || []) {
      const stillHeld = (BINDINGS[action] || []).some((c) => keys.has(c));
      if (!stillHeld) {
        heldActions.delete(action);
        releasedActions.add(action);
      }
    }
  }

  const blocked = (e) => {
    const target = e.target;
    return !!(target && typeof target.closest === 'function' &&
      target.closest('button, a, input, textarea, select, #shop, #bag, #settings, #title, #boot'));
  };

  window.addEventListener('keydown', (e) => {
    if (e.repeat) return;
    if (PREVENT.has(e.code)) {
      if (!e.target?.closest?.('input, textarea, select')) e.preventDefault();
    }
    press(e.code);
  });
  window.addEventListener('keyup', (e) => release(e.code));
  window.addEventListener('blur', () => {
    keys.clear();
    heldActions.clear();
    down = null;
  });

  let down = null;
  window.addEventListener('mousedown', (e) => {
    // Only the 3D viewport starts camera drags and attacks; HUD/map clicks must not cast.
    if (e.target?.id !== 'view') return;
    if (blocked(e)) return;
    const code = `Mouse${e.button}`;
    press(code, false);
    down = { code, moved: 0 };
  });
  window.addEventListener('mousemove', (e) => {
    if (!down) return;
    down.moved += Math.abs(e.movementX || 0) + Math.abs(e.movementY || 0);
  });
  window.addEventListener('mouseup', (e) => {
    const code = `Mouse${e.button}`;
    const isClick = down && down.code === code && down.moved < 7;
    release(code);
    if (isClick) {
      pressedCodes.add(code);
      for (const action of codeToActions.get(code) || []) pressedActions.add(action);
    }
    down = null;
  });
  window.addEventListener('contextmenu', (e) => {
    if (e.target?.id === 'view') e.preventDefault();
  });

  return {
    bindings: BINDINGS,
    lookX: 0,
    lookY: 0,

    held: (action) => heldActions.has(action),
    pressed: (action) => {
      if (!pressedActions.has(action)) return false;
      pressedActions.delete(action);
      return true;
    },
    released: (action) => {
      if (!releasedActions.has(action)) return false;
      releasedActions.delete(action);
      return true;
    },

    isDown: (code) => keys.has(code),
    dragDistance: () => (down && down.code === 'Mouse0' ? down.moved : 0),
    take: (code) => {
      if (!pressedCodes.has(code)) return false;
      pressedCodes.delete(code);
      return true;
    },

    axis() {
      let x = 0;
      let y = 0;
      if (heldActions.has('left')) x -= 1;
      if (heldActions.has('right')) x += 1;
      if (heldActions.has('forward')) y -= 1;
      if (heldActions.has('back')) y += 1;
      return { x, y };
    },

    clear() {
      keys.clear();
      pressedCodes.clear();
      heldActions.clear();
      pressedActions.clear();
      releasedActions.clear();
    },
  };
}
