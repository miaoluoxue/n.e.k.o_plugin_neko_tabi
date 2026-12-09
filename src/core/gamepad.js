// Standard gamepad polling, neutral rearming and direct UI navigation.
export const GAMEPAD_DEADZONE = 0.2;
const ACTIONS = ['jump', 'dodge', 'interact', 'broom', null, null, 'descend', 'attack', null, null, 'sprint'];
const PANELS = ['title', 'photo', 'settings', 'shop', 'bag', 'journal', 'radial', 'map', 'build'];
const ROOTS = { title: 'title', settings: 'settings', shop: 'shop', bag: 'bag', journal: 'journal', map: 'worldmap', build: 'build' };
const CONTROLS = 'button, a[href], input, select, textarea, [tabindex]';

export function inputPanel(G) {
  for (const name of PANELS) if (G?.[`${name}Open`]) return name;
  return null;
}

export function deadzone(x, y, out, zone = GAMEPAD_DEADZONE) {
  x = Number.isFinite(x) ? Math.max(-1, Math.min(1, x)) : 0;
  y = Number.isFinite(y) ? Math.max(-1, Math.min(1, y)) : 0;
  const length = Math.hypot(x, y);
  const scale = length > zone ? (Math.min(1, length) - zone) / ((1 - zone) * length) : 0;
  out.x = x * scale;
  out.y = y * scale;
  return out;
}

function closePanel(G, panel) {
  if (panel === 'photo') G.photo?.close?.(G);
  else if (panel === 'radial') G.ui?.radial?.close?.();
  else if (panel === 'build') G.furniture?.closeBuild?.(G);
  else if (panel === 'map') G.ui?.closeWorldMap?.();
  else if (panel !== 'title') G.ui?.[`close${panel[0].toUpperCase()}${panel.slice(1)}`]?.();
}

function visible(el) {
  if (el.disabled || el.tabIndex < 0 || el.closest?.('[hidden], [inert], [aria-hidden="true"]')) return false;
  const style = globalThis.getComputedStyle?.(el);
  return style?.display !== 'none' && style?.visibility !== 'hidden' && !!el.getClientRects?.().length;
}

export function createGamepad(input, { navigator: nav = globalThis.navigator, document: doc = globalThis.document } = {}) {
  const buttons = new Uint8Array(17);
  const previous = new Uint8Array(17);
  const inhibited = new Uint8Array(17);
  const edges = new Uint8Array(17);
  const move = { x: 0, y: 0 };
  const look = { x: 0, y: 0 };
  let active = null;
  let context;
  let direction = '';
  let repeatAt = 0;
  let clock = 0;
  let stickBlocked = false;
  let G;
  let focusRoot = null;
  let focusIndex = 0;

  function reset() {
    for (let i = 0; i < buttons.length; i++) if (buttons[i]) inhibited[i] = 1;
    move.x = move.y = look.x = look.y = 0;
    stickBlocked = true;
    input.setGamepad(null, move, look);
    G?.combat?.cancelCharge?.(G);
  }

  function navigate(panel, dir, confirm) {
    if (panel === 'radial') {
      const key = confirm ? 'Enter' : { left: 'ArrowLeft', right: 'ArrowRight', up: 'ArrowUp', down: 'ArrowDown' }[dir];
      if (key) G.ui?.radial?.key?.({ code: key });
      return;
    }
    const root = doc?.getElementById?.(ROOTS[panel]);
    if (!root) return;
    const controls = Array.from(root.querySelectorAll(CONTROLS)).filter(visible);
    if (!controls.length) return;
    let index = controls.indexOf(doc.activeElement);
    if (root !== focusRoot) { focusRoot = root; focusIndex = 0; }
    if (index < 0) index = Math.min(focusIndex, controls.length - 1);
    let el = controls[index];
    if (dir && (dir === 'left' || dir === 'right') && (el.type === 'range' || el.tagName === 'SELECT')) {
      const step = dir === 'right' ? 1 : -1;
      if (el.tagName === 'SELECT') el.selectedIndex = Math.max(0, Math.min(el.options.length - 1, el.selectedIndex + step));
      else el.value = String(Math.max(Number(el.min || 0), Math.min(Number(el.max || 100), Number(el.value) + step * (Number(el.step) || 1))));
      const EventClass = doc.defaultView?.Event || globalThis.Event;
      el.dispatchEvent(new EventClass(el.type === 'range' ? 'input' : 'change', { bubbles: true }));
    } else if (dir) {
      index = (index + (dir === 'up' || dir === 'left' ? -1 : 1) + controls.length) % controls.length;
      el = controls[index];
    }
    focusIndex = index;
    el.focus?.({ preventScroll: true });
    el.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    if (confirm && el.tagName !== 'SELECT' && el.type !== 'range') el.click?.();
  }

  function poll(game, dt = 0) {
    G = game;
    clock += Math.max(0, Math.min(0.1, Number(dt) || 0));
    let pads;
    try { pads = nav?.getGamepads?.(); } catch { pads = null; }
    let pad = null;
    if (pads) {
      for (let i = 0; i < pads.length; i++) {
        const candidate = pads[i];
        if (!candidate || candidate.connected === false || candidate.mapping !== 'standard') continue;
        if (!pad || candidate.index === active) pad = candidate;
        if (candidate.index === active) break;
      }
    }
    if (!pad) {
      if (active !== null) reset();
      active = null;
      previous.fill(0);
      buttons.fill(0);
      inhibited.fill(0);
      return;
    }
    const changed = active !== pad.index;
    if (changed && active !== null) reset();
    active = pad.index;
    for (let i = 0; i < buttons.length; i++) {
      const button = pad.buttons?.[i];
      const value = typeof button === 'number' ? button : Number(button?.value) || 0;
      const threshold = previous[i] ? 0.4 : 0.55;
      buttons[i] = button?.pressed || value >= threshold ? 1 : 0;
      if (changed && buttons[i]) inhibited[i] = 1;
      if (!buttons[i]) inhibited[i] = 0;
      edges[i] = buttons[i] && !previous[i] && !inhibited[i] ? 1 : 0;
      previous[i] = buttons[i];
    }
    const panel = inputPanel(G);
    if (context !== panel) {
      if (context !== undefined) reset();
      context = panel;
      direction = '';
      focusRoot = null;
      edges.fill(0);
    }
    if (!input.focused) { reset(); return; }
    deadzone(pad.axes?.[0], pad.axes?.[1], move);
    deadzone(pad.axes?.[2], pad.axes?.[3], look);
    if (stickBlocked) {
      if (!move.x && !move.y && !look.x && !look.y) stickBlocked = false;
      move.x = move.y = look.x = look.y = 0;
    }
    if (edges[9]) {
      if (panel && panel !== 'title') closePanel(G, panel);
      else if (!panel) G.ui?.openSettings?.();
    } else if (edges[8] && (!panel || panel === 'map')) G.ui?.toggleMap?.();
    else if (edges[11] && !panel) G.ui?.radial?.open?.(globalThis.innerWidth / 2, globalThis.innerHeight / 2);
    else if (panel) {
      if (edges[1]) closePanel(G, panel);
      else {
        const dir = buttons[12] && !inhibited[12] ? 'up' : buttons[13] && !inhibited[13] ? 'down' : buttons[14] && !inhibited[14] ? 'left' : buttons[15] && !inhibited[15] ? 'right'
          : Math.max(Math.abs(move.x), Math.abs(move.y)) < 0.5 ? ''
            : Math.abs(move.x) > Math.abs(move.y) ? (move.x < 0 ? 'left' : 'right') : (move.y < 0 ? 'up' : 'down');
        const step = dir && (direction !== dir || clock >= repeatAt);
        if (step) repeatAt = clock + (direction === dir ? 0.13 : 0.4);
        direction = dir;
        if (step || edges[0]) navigate(panel, step ? dir : '', !!edges[0]);
      }
    } else {
      direction = '';
      if (edges[4] || edges[5]) {
        const combat = G.combat;
        const order = combat?.order;
        if (order?.length) combat.select?.(G, order[(order.indexOf(combat.selected) + (edges[5] ? 1 : -1) + order.length) % order.length]);
      }
    }
    // UI callbacks may clear input or change panels during this poll.
    const nextPanel = inputPanel(G);
    if (nextPanel !== panel) { reset(); context = nextPanel; edges.fill(0); }
    const gameplay = !nextPanel || (nextPanel === 'photo' && !G.photo?.drives?.());
    for (let i = 0; i < ACTIONS.length; i++) {
      if (ACTIONS[i]) input.gamepadAction(ACTIONS[i], gameplay && !!buttons[i] && !inhibited[i]);
    }
    input.gamepadAction('switchMode', !nextPanel && !!buttons[12] && !inhibited[12]);
    input.setGamepad(active, gameplay ? move : null, gameplay || nextPanel === 'photo' ? look : null);
  }

  return { poll, reset, get index() { return active; } };
}
