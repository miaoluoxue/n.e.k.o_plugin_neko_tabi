// Radial action menu: right click or T, modelled on the reference dial.
const DESIGN = 608;
const ROOT_IN = 82;
const ROOT_OUT = 184;
const CHILD_IN = 198;
const CHILD_OUT = 262;
const ROOT_R = 132;
const CHILD_R = 230;
const HIT_CENTER = 73;
const HIT_ROOT_OUT = 198;
const HIT_CHILD_IN = 190;
const HIT_CHILD_OUT = 277;
const HIT_MAX = 280;
const TAU = Math.PI * 2;
const FONT = 'system-ui, -apple-system, "Segoe UI", "Microsoft YaHei", "PingFang SC", sans-serif';

const rgba = (hex, a = 1) => `rgba(${(hex >> 16) & 255},${(hex >> 8) & 255},${hex & 255},${a})`;
const cssHex = (hex) => `#${hex.toString(16).padStart(6, '0')}`;

function clamp(v, a, b) {
  return Math.max(a, Math.min(b, v));
}

function angleDist(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= TAU;
  while (d < -Math.PI) d += TAU;
  return d;
}

function stepFor(n) {
  return n > 11 ? 0.32 : 0.5;
}

function rootAngle(i, n) {
  return -Math.PI / 2 + (i * TAU) / n;
}

export function createRadialMenu(G) {
  const canvas = document.getElementById('radial');
  if (!canvas) return null;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const state = {
    open: false,
    active: -1,
    child: -1,
    childFocus: false,
    pressed: -1,
    roots: [],
    lift: [],
    spin: 0,
    cx: 0,
    cy: 0,
    scale: 1,
    dpr: 1,
    opening: 0.85,
    openedAt: 0,
    last: 0,
    raf: 0,
  };
  const paw = new Image();
  paw.src = 'assets/ui/paw-center.png';

  function buildRoots() {
    const packed = G.homestead?.packed !== false;
    return [
      {
        id: 'companion', label: G.t('radial.companion'), icon: 'paw', color: 0x54aeff,
        children: [
          { id: 'eat', label: G.t('button.eat'), icon: 'bowl' },
          { id: 'walk', label: G.t('button.walk'), icon: 'foot' },
          { id: 'pet', label: G.t('button.pet'), icon: 'heart' },
          { id: 'guide', label: G.t('button.guide'), icon: 'compass' },
        ],
      },
      { id: 'journal', label: G.t('radial.journal'), icon: 'scroll', color: 0xe0a72e },
      { id: 'bag', label: G.t('radial.bag'), icon: 'bag', color: 0x34d399 },
      {
        id: 'home', label: G.t('radial.home'), icon: 'house', color: 0xc98a5a,
        children: [packed
          ? { id: 'unpack', label: G.t('button.unpack'), icon: 'house' }
          : { id: 'pack', label: G.t('button.pack'), icon: 'house' }],
      },
      { id: 'map', label: G.t('radial.map'), icon: 'map', color: 0x8b7cf0 },
      { id: 'settings', label: G.t('radial.settings'), icon: 'gear', color: 0x4f9fe8 },
      { id: 'save', label: G.t('radial.save'), icon: 'save', color: 0xff97be },
    ];
  }

  function resize() {
    state.dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(window.innerWidth * state.dpr);
    canvas.height = Math.round(window.innerHeight * state.dpr);
    canvas.style.width = `${window.innerWidth}px`;
    canvas.style.height = `${window.innerHeight}px`;
  }

  function place(px, py) {
    const side = Math.min((DESIGN * 740) / 560, 0.96 * Math.min(window.innerWidth, window.innerHeight));
    state.scale = side / DESIGN;
    const half = side / 2 + 10;
    state.cx = window.innerWidth < side + 20 ? window.innerWidth / 2 : clamp(px, half, window.innerWidth - half);
    state.cy = window.innerHeight < side + 20 ? window.innerHeight / 2 : clamp(py, half, window.innerHeight - half);
  }

  function open(px, py) {
    if (state.open) return;
    if (G.titleOpen || G.shopOpen || G.bagOpen || G.settingsOpen || G.journalOpen) return;
    state.roots = buildRoots();
    state.lift = state.roots.map(() => 0);
    state.active = -1;
    state.child = -1;
    state.childFocus = false;
    state.pressed = -1;
    state.spin = 0;
    state.opening = 0.85;
    state.openedAt = performance.now();
    state.last = state.openedAt;
    resize();
    place(px, py);
    state.open = true;
    G.radialOpen = true;
    G.input?.clear?.();
    document.getElementById('hud')?.classList.add('radial-dim');
    canvas.classList.add('on');
    if (state.raf) cancelAnimationFrame(state.raf);
    state.raf = requestAnimationFrame(frame);
  }

  function close() {
    if (!state.open) return;
    state.open = false;
    G.radialOpen = false;
    document.getElementById('hud')?.classList.remove('radial-dim');
    canvas.classList.remove('on');
    if (state.raf) cancelAnimationFrame(state.raf);
    state.raf = 0;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  }

  function rootHasChildren(root) {
    return !!root?.children?.length;
  }

  function pick(mx, my) {
    const scale = state.scale * state.opening;
    const x = (mx - state.cx) / scale;
    const y = (my - state.cy) / scale;
    const r = Math.hypot(x, y);
    const a = Math.atan2(y, x);
    const n = state.roots.length;
    if (state.active >= 0 && rootHasChildren(state.roots[state.active])) {
      const kids = state.roots[state.active].children;
      const step = stepFor(kids.length);
      if (r >= HIT_CHILD_IN && r <= HIT_CHILD_OUT) {
        for (let i = 0; i < kids.length; i++) {
          const ca = rootAngle(state.active, n) + (i - (kids.length - 1) / 2) * step;
          if (Math.abs(angleDist(a, ca)) <= step / 2) return { root: state.active, child: i, r };
        }
        return { root: state.active, child: -1, r, keep: true };
      }
    }
    if (r >= HIT_CENTER && r <= HIT_ROOT_OUT) {
      for (let i = 0; i < n; i++) {
        if (state.childFocus && i !== state.active) continue;
        if (Math.abs(angleDist(a, rootAngle(i, n))) <= Math.PI / n) return { root: i, child: -1, r };
      }
    }
    if (r <= HIT_MAX) return { root: state.active, child: -1, r, keep: true };
    return { root: -1, child: -1, r };
  }

  function hover(mx, my) {
    if (!state.open) return;
    const hit = pick(mx, my);
    if (hit.keep) return;
    if (hit.root !== state.active) {
      state.active = hit.root;
      state.child = -1;
      state.childFocus = hit.root >= 0 && rootHasChildren(state.roots[hit.root]);
    } else if (hit.child >= 0) {
      state.child = hit.child;
      state.childFocus = true;
    } else {
      state.child = -1;
      state.childFocus = state.active >= 0 && rootHasChildren(state.roots[state.active]) && hit.r >= HIT_CHILD_IN;
    }
  }

  function run(id) {
    switch (id) {
      case 'eat': document.getElementById('request-eat')?.click(); break;
      case 'walk': document.getElementById('request-walk')?.click(); break;
      case 'pet': document.getElementById('pet')?.click(); break;
      case 'guide': document.getElementById('guide')?.click(); break;
      case 'journal': G.ui?.openJournal?.(); break;
      case 'bag': G.ui?.openBag?.(); break;
      case 'pack': document.getElementById('pack')?.click(); break;
      case 'unpack': document.getElementById('unpack')?.click(); break;
      case 'map': G.ui?.toggleMap?.(); break;
      case 'settings': G.ui?.openSettings?.(); break;
      case 'save': document.getElementById('save')?.click(); break;
      default: break;
    }
  }

  function cycle(dir) {
    if (!state.open) return;
    const n = state.roots.length;
    if (!n) return;
    if (state.active < 0) {
      state.active = 0;
      state.child = -1;
      state.childFocus = rootHasChildren(state.roots[0]);
      return;
    }
    const root = state.roots[state.active];
    if (state.childFocus && rootHasChildren(root)) {
      const kids = root.children.length;
      state.child = (state.child + dir + kids) % kids;
      return;
    }
    state.active = (state.active + dir + n) % n;
    state.child = -1;
    state.childFocus = rootHasChildren(state.roots[state.active]);
  }

  function activate() {
    if (state.active < 0) return;
    const root = state.roots[state.active];
    if (!root) return;
    if (state.child >= 0 && root.children?.[state.child]) {
      const id = root.children[state.child].id;
      close();
      run(id);
      return;
    }
    if (rootHasChildren(root)) {
      state.childFocus = true;
      state.child = 0;
      return;
    }
    close();
    run(root.id);
  }

  function click(mx, my) {
    if (!state.open) return;
    const scale = state.scale * state.opening;
    const r = Math.hypot((mx - state.cx) / scale, (my - state.cy) / scale);
    if (r < HIT_CENTER || r > HIT_MAX) { close(); return; }
    const hit = pick(mx, my);
    if (hit.root < 0 || hit.keep) { close(); return; }
    state.active = hit.root;
    state.child = hit.child;
    if (hit.child >= 0) { activate(); return; }
    if (rootHasChildren(state.roots[hit.root])) {
      state.childFocus = true;
      state.child = 0;
      return;
    }
    if (r > HIT_ROOT_OUT) { close(); return; }
    activate();
  }

  function drawSector(inner, outer, a0, a1, colors, alpha, lit) {
    const g = 0.024;
    const start = a0 + g;
    const end = a1 - g;
    if (end <= start) return;
    const corner = Math.min(11, (outer - inner) * 0.42, (end - start) * inner * 0.3);
    const ci = corner / inner;
    const co = corner / outer;
    const px = (r, a) => Math.cos(a) * r;
    const py = (r, a) => Math.sin(a) * r;
    ctx.beginPath();
    ctx.arc(0, 0, outer, start + co, end - co);
    ctx.quadraticCurveTo(px(outer, end), py(outer, end), px(inner, end - ci), py(inner, end - ci));
    ctx.arc(0, 0, inner, end - ci, start + ci, true);
    ctx.quadraticCurveTo(px(inner, start), py(inner, start), px(outer, start + co), py(outer, start + co));
    ctx.closePath();
    if (lit) {
      for (let i = 6; i > 0; i--) {
        ctx.lineWidth = i * 5;
        ctx.strokeStyle = rgba(colors[1], 0.026);
        ctx.stroke();
      }
    }
    const grad = ctx.createLinearGradient(-outer, -outer, outer, outer);
    grad.addColorStop(0, rgba(colors[0], alpha));
    grad.addColorStop(0.5, rgba(colors[1], alpha));
    grad.addColorStop(1, rgba(colors[2], alpha));
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.lineWidth = 1.1;
    ctx.strokeStyle = rgba(0xffffff, 0.85 * alpha);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, outer - 0.6, start + co, end - co);
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = rgba(0xffffff, 0.75 * alpha);
    ctx.stroke();
  }

  function icon(kind, x, y, size, color) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(size / 24, size / 24);
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = 1.8;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    switch (kind) {
      case 'paw':
        ctx.beginPath();
        ctx.ellipse(12, 15.5, 5.2, 4.2, 0, 0, TAU);
        ctx.fill();
        for (const [cx, cy, rr] of [[5.4, 9.6, 2.5], [10.4, 6.4, 2.5], [15.6, 6.6, 2.5], [20, 10.6, 2.4]]) {
          ctx.beginPath();
          ctx.arc(cx, cy, rr, 0, TAU);
          ctx.fill();
        }
        break;
      case 'scroll':
        ctx.beginPath();
        ctx.roundRect(5, 4, 14, 16, 2);
        ctx.stroke();
        for (const yy of [8, 12, 16]) {
          ctx.beginPath();
          ctx.moveTo(8, yy);
          ctx.lineTo(16, yy);
          ctx.stroke();
        }
        break;
      case 'bag':
        ctx.beginPath();
        ctx.arc(12, 9, 3.4, Math.PI, 0);
        ctx.stroke();
        ctx.beginPath();
        ctx.roundRect(5, 9, 14, 11, 2.2);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(5, 13);
        ctx.lineTo(19, 13);
        ctx.stroke();
        ctx.beginPath();
        ctx.roundRect(10.6, 12, 2.8, 3, 0.7);
        ctx.stroke();
        break;
      case 'house':
        ctx.beginPath();
        ctx.moveTo(3, 11);
        ctx.lineTo(12, 3.5);
        ctx.lineTo(21, 11);
        ctx.stroke();
        ctx.beginPath();
        ctx.roundRect(6, 11, 12, 9, 1.5);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(11, 20);
        ctx.lineTo(11, 15);
        ctx.lineTo(14, 15);
        ctx.lineTo(14, 20);
        ctx.stroke();
        break;
      case 'map':
        ctx.beginPath();
        ctx.moveTo(3, 5);
        ctx.lineTo(9, 3);
        ctx.lineTo(15, 5);
        ctx.lineTo(21, 3);
        ctx.lineTo(21, 19);
        ctx.lineTo(15, 21);
        ctx.lineTo(9, 19);
        ctx.lineTo(3, 21);
        ctx.closePath();
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(9, 3);
        ctx.lineTo(9, 19);
        ctx.moveTo(15, 5);
        ctx.lineTo(15, 21);
        ctx.stroke();
        break;
      case 'gear':
        ctx.lineWidth = 2.6;
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * TAU;
          ctx.beginPath();
          ctx.moveTo(12 + Math.cos(a) * 6.2, 12 + Math.sin(a) * 6.2);
          ctx.lineTo(12 + Math.cos(a) * 9.2, 12 + Math.sin(a) * 9.2);
          ctx.stroke();
        }
        ctx.lineWidth = 1.9;
        ctx.beginPath();
        ctx.arc(12, 12, 6.2, 0, TAU);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(12, 12, 3.2, 0, TAU);
        ctx.stroke();
        break;
      case 'save':
        ctx.beginPath();
        ctx.roundRect(4, 4, 16, 16, 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.rect(8, 4, 8, 5);
        ctx.stroke();
        ctx.beginPath();
        ctx.roundRect(7, 13, 10, 7, 1);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(9, 16);
        ctx.lineTo(15, 16);
        ctx.stroke();
        break;
      case 'bowl':
        ctx.beginPath();
        ctx.moveTo(4, 12);
        ctx.quadraticCurveTo(12, 21, 20, 12);
        ctx.closePath();
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(8, 5);
        ctx.quadraticCurveTo(6, 8, 8, 10);
        ctx.moveTo(12, 4);
        ctx.quadraticCurveTo(10, 7, 12, 10);
        ctx.moveTo(16, 5);
        ctx.quadraticCurveTo(14, 8, 16, 10);
        ctx.stroke();
        break;
      case 'foot':
        ctx.beginPath();
        ctx.ellipse(8, 14, 3, 4.5, -0.25, 0, TAU);
        ctx.fill();
        ctx.beginPath();
        ctx.ellipse(16, 9, 3, 4.5, 0.25, 0, TAU);
        ctx.fill();
        break;
      case 'heart':
        ctx.beginPath();
        ctx.moveTo(12, 20);
        ctx.bezierCurveTo(4, 14, 4, 8, 8, 6);
        ctx.bezierCurveTo(10.5, 5, 12, 7, 12, 8);
        ctx.bezierCurveTo(12, 7, 13.5, 5, 16, 6);
        ctx.bezierCurveTo(20, 8, 20, 14, 12, 20);
        ctx.fill();
        break;
      case 'compass':
        ctx.beginPath();
        ctx.arc(12, 12, 8, 0, TAU);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(15.5, 8.5);
        ctx.lineTo(13, 13);
        ctx.lineTo(8.5, 15.5);
        ctx.lineTo(11, 11);
        ctx.closePath();
        ctx.fill();
        break;
      default:
        ctx.beginPath();
        ctx.arc(12, 12, 5, 0, TAU);
        ctx.stroke();
    }
    ctx.restore();
  }

  function text(str, x, y, size, color, weight = '600', max = 0) {
    let px = size;
    ctx.font = `${weight} ${px}px ${FONT}`;
    if (max) {
      const w = ctx.measureText(str).width;
      if (w > max) {
        px *= max / w;
        ctx.font = `${weight} ${px}px ${FONT}`;
      }
    }
    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(str, x, y);
  }

  function draw(now) {
    const W = canvas.width;
    const H = canvas.height;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const openU = Math.min(1, (now - state.openedAt) / 700);
    state.opening = 0.85 + 0.15 * (1 - Math.pow(1 - openU, 4));
    const s = state.scale * state.opening * state.dpr;
    ctx.setTransform(s, 0, 0, s, state.cx * state.dpr, state.cy * state.dpr);
    const n = state.roots.length;
    if (!n) return;
    const half = Math.PI / n;

    for (let i = 0; i < n; i++) {
      const root = state.roots[i];
      const ease = clamp((now - state.openedAt - i * 22) / 360, 0, 1);
      const shown = 1 - Math.pow(1 - ease, 3);
      if (shown <= 0) continue;
      const active = state.active === i;
      if (state.childFocus && !active) continue;
      const a = rootAngle(i, n);
      const lift = state.lift[i] || 0;
      const radius = ROOT_R + 7.5 * lift;
      const ix = Math.cos(a) * radius;
      const iy = Math.sin(a) * radius;
      const colors = active ? [0x6ec2ff, 0x54aeff, 0x1e82f0] : [0xffffff, 0xf8fbff, 0xf1f6ff];
      drawSector(ROOT_IN, ROOT_OUT, a - half, a + half, colors, 0.97 * shown, active);
      ctx.globalAlpha = shown;
      const color = active ? '#ffffff' : cssHex(root.color);
      icon(root.icon, ix, iy, 38, color);
      ctx.globalAlpha = 1;
    }

    if (state.active >= 0) {
      const a = state.spin;
      ctx.beginPath();
      ctx.arc(0, 0, ROOT_OUT + 12, a - half, a + half);
      ctx.lineWidth = 2.4;
      ctx.strokeStyle = 'rgba(84,174,255,.92)';
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, ROOT_OUT + 12, a, a + 0.001);
      ctx.strokeStyle = 'rgba(255,255,255,.95)';
      ctx.lineWidth = 5;
      ctx.stroke();
    }

    const activeRoot = state.active >= 0 ? state.roots[state.active] : null;
    if (activeRoot && rootHasChildren(activeRoot)) {
      const kids = activeRoot.children;
      const step = stepFor(kids.length);
      const base = rootAngle(state.active, n);
      const halfChild = step / 2;
      for (let i = 0; i < kids.length; i++) {
        const ca = base + (i - (kids.length - 1) / 2) * step;
        const hot = state.child === i;
        const radius = CHILD_R + (hot ? 6 : 0);
        const ix = Math.cos(ca) * radius;
        const iy = Math.sin(ca) * radius;
        const colors = hot ? [0xff97be, 0xf77daa, 0xe34882] : [0xffffff, 0xf8fbff, 0xf1f6ff];
        drawSector(CHILD_IN, CHILD_OUT, ca - halfChild, ca + halfChild, colors, 0.97, hot);
        text(kids[i].label, ix, iy, 16, hot ? '#ffffff' : '#1d3a4d', '700', 96);
      }
    }

    const rg = ctx.createRadialGradient(0, 0, 8, 0, 0, 80);
    rg.addColorStop(0, 'rgba(255,253,247,.98)');
    rg.addColorStop(0.7, 'rgba(247,251,254,.92)');
    rg.addColorStop(1, 'rgba(247,251,254,0)');
    ctx.beginPath();
    ctx.arc(0, 0, 80, 0, TAU);
    ctx.fillStyle = rg;
    ctx.fill();
    const picked = state.child >= 0 && activeRoot?.children?.[state.child] ? activeRoot.children[state.child].label : '';
    const title = picked || (activeRoot ? activeRoot.label : G.t('action.trip'));
    let sub = '右键 / T 关闭';
    if (activeRoot) sub = rootHasChildren(activeRoot) ? '1 / 1' : '';
    if (paw.complete && paw.naturalWidth) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(0, 0, 35, 0, TAU);
      ctx.clip();
      ctx.drawImage(paw, -27, -44, 54, 54);
      ctx.restore();
    } else {
      icon('paw', 0, -18, 30, '#54aeff');
    }
    text(title, 0, 30, picked ? 22 : 20, picked ? '#f77daa' : '#25658d', '700', 148);
    if (sub) text(sub, 0, 57, 14, '#7d99ab', '500', 148);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }

  function frame(now) {
    if (!state.open) return;
    const dt = Math.min(0.05, Math.max(0.001, (now - state.last) / 1000));
    state.last = now;
    for (let i = 0; i < state.roots.length; i++) {
      const target = state.active === i ? 1 : 0;
      state.lift[i] += (target - state.lift[i]) * (1 - Math.exp(-17 * dt));
    }
    if (state.active >= 0) {
      const target = rootAngle(state.active, state.roots.length);
      state.spin += angleDist(target, state.spin) * (1 - Math.exp(-12 * dt));
    }
    draw(now);
    state.raf = requestAnimationFrame(frame);
  }

  function key(e) {
    if (!state.open) return false;
    const n = state.roots.length;
    if (e.code === 'Escape') {
      if (state.active >= 0) {
        state.active = -1;
        state.child = -1;
        state.childFocus = false;
      } else close();
      return true;
    }
    if (e.code === 'ArrowRight' || e.code === 'KeyD' || (e.code === 'Tab' && !e.shiftKey)) {
      if (state.childFocus && state.child >= 0 && state.roots[state.active]?.children?.length) {
        const kids = state.roots[state.active].children.length;
        state.child = (state.child - 1 + kids) % kids;
      } else {
        state.active = state.active < 0 ? 0 : (state.active - 1 + n) % n;
        state.child = -1;
        state.childFocus = !!state.roots[state.active]?.children?.length;
      }
      return true;
    }
    if (e.code === 'ArrowLeft' || e.code === 'KeyA' || (e.code === 'Tab' && e.shiftKey)) {
      if (state.childFocus && state.child >= 0 && state.roots[state.active]?.children?.length) {
        const kids = state.roots[state.active].children.length;
        state.child = (state.child + 1) % kids;
      } else {
        state.active = state.active < 0 ? 0 : (state.active + 1) % n;
        state.child = -1;
        state.childFocus = !!state.roots[state.active]?.children?.length;
      }
      return true;
    }
    if (e.code === 'ArrowDown' || e.code === 'KeyS') {
      if (rootHasChildren(state.roots[state.active])) {
        state.childFocus = true;
        state.child = 0;
      }
      return true;
    }
    if (e.code === 'ArrowUp' || e.code === 'KeyW' || e.code === 'Backspace') {
      state.child = -1;
      state.childFocus = false;
      return true;
    }
    if (e.code === 'Enter' || e.code === 'Space' || e.code === 'NumpadEnter') {
      activate();
      return true;
    }
    return false;
  }

  function onPointerMove(e) {
    if (!state.open) return;
    hover(e.clientX, e.clientY);
  }

  function onPointerDown(e) {
    if (!state.open) return;
    if (e.button === 2) { close(); return; }
    if (e.button !== 0) return;
    click(e.clientX, e.clientY);
  }

  function onWheel(e) {
    if (!state.open) return;
    e.preventDefault();
    cycle(e.deltaY > 0 ? 1 : -1);
  }

  function onWindowDown(e) {
    if (state.open) return;
    if (e.button !== 2) return;
    if (e.target?.id !== 'view') return;
    if (G.titleOpen || G.shopOpen || G.bagOpen || G.settingsOpen || G.journalOpen) return;
    open(window.innerWidth / 2, window.innerHeight / 2);
    e.preventDefault();
  }

  function onKeyDown(e) {
    if (state.open) {
      if (key(e)) e.preventDefault();
      e.stopPropagation();
      return;
    }
    if (e.code === 'KeyT' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
      if (G.titleOpen || G.shopOpen || G.bagOpen || G.settingsOpen || G.journalOpen) return;
      open(window.innerWidth / 2, window.innerHeight / 2);
      e.preventDefault();
    }
  }

  function onContextMenu(e) {
    if (state.open || e.target?.id === 'view') e.preventDefault();
  }

  function onResize() {
    if (!state.open) return;
    resize();
    place(state.cx, state.cy);
  }

  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('wheel', onWheel, { passive: false });
  window.addEventListener('mousedown', onWindowDown, true);
  window.addEventListener('keydown', onKeyDown, true);
  window.addEventListener('contextmenu', onContextMenu, true);
  window.addEventListener('resize', onResize);

  return {
    open,
    close,
    get isOpen() { return state.open; },
    key,
    hover,
    pick,
    cycle,
    draw,
    state,
    destroy() {
      close();
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('wheel', onWheel);
      window.removeEventListener('mousedown', onWindowDown, true);
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('contextmenu', onContextMenu, true);
      window.removeEventListener('resize', onResize);
    },
  };
}
