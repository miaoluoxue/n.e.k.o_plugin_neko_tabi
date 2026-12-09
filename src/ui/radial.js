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
const ROOT_ICON = 28;
const REVEAL_DELAY = 22;
const REVEAL_DURATION = 360;
const TAU = Math.PI * 2;
const FONT = 'system-ui, -apple-system, "Segoe UI", "Microsoft YaHei", "PingFang SC", "Noto Sans CJK SC", sans-serif';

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

function childAngle(active, i, n, kids) {
  return rootAngle(active, n) + (i - (kids - 1) / 2) * stepFor(kids);
}

function polar(r, a) {
  return [r * Math.cos(a), r * Math.sin(a)];
}

function reveal(now, started, i) {
  const elapsed = now - started - i * REVEAL_DELAY;
  const t = clamp(elapsed / REVEAL_DURATION, 0, 1);
  return 1 - Math.pow(1 - t, 3);
}

function tintColors(tint) {
  if (tint === 1) return [0x6ec2ff, 0x54aeff, 0x1e82f0];
  if (tint === 2) return [0xff97be, 0xf77daa, 0xe34882];
  if (tint === 3) return [0xff6960, 0xff453a, 0xd10014];
  return [0xffffff, 0xf6f9ff, 0xeef3fc];
}

function pathNew() {
  return { pts: [], rimStart: 0, minX: 0, minY: 0, maxX: 0, maxY: 0 };
}

function pathPoint(p, x, y) {
  const n = p.pts.length;
  if (n && Math.hypot(x - p.pts[n - 1][0], y - p.pts[n - 1][1]) < 0.001) return;
  if (n < 160) p.pts.push([x, y]);
}

function pathQuad(p, p0, p1, p2) {
  for (let i = 1; i <= 7; i++) {
    const t = i / 7;
    const u = 1 - t;
    pathPoint(
      p,
      u * u * p0[0] + 2 * u * t * p1[0] + t * t * p2[0],
      u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1],
    );
  }
}

function pathArc(p, r, a0, a1) {
  const steps = Math.max(1, Math.ceil((Math.abs(a1 - a0) * r) / 3));
  for (let i = 1; i <= steps; i++) {
    const a = a0 + ((a1 - a0) * i) / steps;
    pathPoint(p, Math.cos(a) * r, Math.sin(a) * r);
  }
}

function sectorPath(inner, outer, start, end) {
  const p = pathNew();
  const corner = 12;
  const a = start + 0.024;
  const b = end - 0.024;
  const ci = corner / inner;
  const co = corner / outer;
  let q = polar(outer - corner, b);
  pathPoint(p, q[0], q[1]);
  pathQuad(p, polar(inner + corner, b), polar(inner, b), polar(inner, b - ci));
  pathArc(p, inner, b - ci, a + ci);
  pathQuad(p, polar(inner, a + ci), polar(inner, a), polar(inner + corner, a));
  p.rimStart = p.pts.length;
  pathQuad(p, polar(outer - corner, a), polar(outer, a), polar(outer, a + co));
  pathArc(p, outer, a + co, b - co);
  pathQuad(p, polar(outer, b - co), polar(outer, b), polar(outer - corner, b));
  if (p.pts.length > 1) p.pts.pop();
  p.minX = p.minY = 1000;
  p.maxX = p.maxY = -1000;
  for (const v of p.pts) {
    if (v[0] < p.minX) p.minX = v[0];
    if (v[0] > p.maxX) p.maxX = v[0];
    if (v[1] < p.minY) p.minY = v[1];
    if (v[1] > p.maxY) p.maxY = v[1];
  }
  return p;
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
    roots: [],
    lift: [],
    cx: 0,
    cy: 0,
    scale: 1,
    dpr: 1,
    opening: 0.85,
    openedAt: 0,
    changedAt: 0,
    last: 0,
    raf: 0,
  };
  const paw = new Image();
  paw.src = 'assets/ui/paw-center.png';

  function buildRoots() {
    const packed = G.homestead?.packed !== false;
    return [
      { id: 'eat', label: G.t('button.eat'), icon: 'bowl', color: 0xfbbf24 },
      { id: 'walk', label: G.t('button.walk'), icon: 'walk', color: 0x34d399 },
      { id: 'guide', label: G.t('button.guide'), icon: 'compass', color: 0x54aeff },
      { id: 'pet', label: G.t('button.pet'), icon: 'heart', color: 0xf472b6 },
      // Ask her to do something at home; only offered while the cabin is standing.
      ...(packed ? [] : [{
        id: 'ask', label: G.t('radial.ask'), icon: 'house', color: 0xf59e8b,
        children: ['tv', 'cook', 'bath', 'read', 'nap', 'sleep', 'garden'].map((a) => ({ id: `ask:${a}`, label: G.t(`radial.ask.${a}`) })),
      }]),
      { id: 'journal', label: G.t('radial.journal'), icon: 'scroll', color: 0xe0a72e },
      { id: 'bag', label: G.t('radial.bag'), icon: 'bag', color: 0x4ade80 },
      { id: 'home', label: packed ? G.t('button.unpack') : G.t('button.pack'), icon: 'house', color: 0xc98a5a },
      { id: 'map', label: G.t('radial.map'), icon: 'map', color: 0xa78bfa },
      { id: 'settings', label: G.t('radial.settings'), icon: 'gear', color: 0x60a5fa },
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
    if (G.titleOpen || G.shopOpen || G.bagOpen || G.settingsOpen || G.journalOpen || G.mapOpen || G.buildOpen || G.photoOpen) return;
    state.roots = buildRoots();
    state.lift = state.roots.map(() => 0);
    state.active = -1;
    state.child = -1;
    state.childFocus = false;
    state.opening = 0.85;
    state.openedAt = performance.now();
    state.changedAt = state.openedAt;
    state.last = state.openedAt;
    resize();
    place(px, py);
    state.open = true;
    G.radialOpen = true;
    G.input?.clear?.();
    document.getElementById('hud')?.classList.add('radial-dim');
    canvas.classList.add('on');
    G.audio?.play?.('ui_open', { volume: 0.65 });
    if (state.raf) cancelAnimationFrame(state.raf);
    state.raf = requestAnimationFrame(frame);
  }

  function close() {
    if (!state.open) return;
    G.audio?.play?.('ui_close', { volume: 0.5 });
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

  function select(root, child) {
    const changed = state.active !== root;
    state.active = root;
    state.child = child;
    if (changed) state.childFocus = false;
    if (child >= 0) state.childFocus = true;
    if (changed) {
      state.changedAt = performance.now();
      G.audio?.play?.('ui_move', { volume: 0.55 });
    }
  }

  function pick(mx, my) {
    const s = state.scale * state.opening;
    const x = (mx - state.cx) / s;
    const y = (my - state.cy) / s;
    const r = Math.hypot(x, y);
    const a = Math.atan2(y, x);
    const n = state.roots.length;
    if (state.active >= 0 && rootHasChildren(state.roots[state.active])) {
      const kids = state.roots[state.active].children;
      if (r >= HIT_CHILD_IN && r <= HIT_CHILD_OUT) {
        for (let i = 0; i < kids.length; i++) {
          const ca = childAngle(state.active, i, n, kids.length);
          if (Math.abs(angleDist(a, ca)) <= stepFor(kids.length) / 2) {
            return { root: state.active, child: i, r };
          }
        }
        return { root: state.active, child: -1, r, gap: true };
      }
    }
    if (r >= HIT_CENTER && r <= HIT_ROOT_OUT) {
      for (let i = 0; i < n; i++) {
        if (state.childFocus && i !== state.active) continue;
        if (Math.abs(angleDist(a, rootAngle(i, n))) <= Math.PI / n) return { root: i, child: -1, r };
      }
    }
    if (r <= HIT_MAX) return { root: state.active, child: -1, r, gap: true };
    return { root: -1, child: -1, r };
  }

  function hover(mx, my) {
    if (!state.open) return;
    const hit = pick(mx, my);
    if (hit.root < 0) {
      if (state.active >= 0) select(-1, -1);
      return;
    }
    if (hit.child >= 0) {
      select(hit.root, hit.child);
      return;
    }
    if (hit.root !== state.active) {
      select(hit.root, -1);
      return;
    }
    if (state.child >= 0) select(state.active, -1);
    if (hit.r < HIT_CHILD_IN || !rootHasChildren(state.roots[state.active])) state.childFocus = false;
    else if (hit.gap) state.childFocus = true;
  }

  function run(id) {
    const command = (name, payload) => { G.commands?.run(name, payload); };
    switch (id) {
      case 'eat': document.getElementById('request-eat')?.click(); break;
      case 'walk': document.getElementById('request-walk')?.click(); break;
      case 'pet': command('catgirl.pet'); break;
      case 'guide': document.getElementById('guide')?.click(); break;
      case 'journal': command('ui.panel', { panel: 'journal', open: true }); break;
      case 'bag': command('ui.panel', { panel: 'bag', open: true }); break;
      case 'home':
        command(G.homestead?.packed !== false ? 'homestead.unpack' : 'homestead.pack');
        break;
      case 'pack': command('homestead.pack'); break;
      case 'unpack': command('homestead.unpack'); break;
      case 'map': command('ui.panel', { panel: 'map' }); break;
      case 'settings': command('ui.panel', { panel: 'settings', open: true }); break;
      case 'save': command('save'); break;
      default:
        if (id.startsWith('ask:')) G.host?.dispatch?.({ type: 'catgirl.request', activity: id.slice(4) });
        break;
    }
  }

  function cycle(dir) {
    if (!state.open) return;
    const n = state.roots.length;
    if (!n) return;
    const root = state.roots[state.active];
    if (state.child >= 0 && rootHasChildren(root)) {
      const kids = root.children.length;
      select(state.active, (state.child + dir + kids) % kids);
      return;
    }
    select(state.active < 0 ? (0 + dir + n) % n : (state.active + dir + n) % n, -1);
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
      select(state.active, 0);
      return;
    }
    close();
    run(root.id);
  }

  function click(mx, my) {
    if (!state.open) return;
    const s = state.scale * state.opening;
    const r = Math.hypot((mx - state.cx) / s, (my - state.cy) / s);
    if (r < HIT_CENTER || r > HIT_MAX) { close(); return; }
    const hit = pick(mx, my);
    if (hit.root < 0 || hit.gap) { close(); return; }
    if (hit.child >= 0) {
      select(hit.root, hit.child);
      activate();
      return;
    }
    if (rootHasChildren(state.roots[hit.root])) {
      select(hit.root, 0);
      return;
    }
    select(hit.root, -1);
    activate();
  }

  function trace(path) {
    ctx.beginPath();
    for (let i = 0; i < path.pts.length; i++) {
      if (i === 0) ctx.moveTo(path.pts[i][0], path.pts[i][1]);
      else ctx.lineTo(path.pts[i][0], path.pts[i][1]);
    }
    ctx.closePath();
  }

  function strokePts(pts, width, style, close) {
    if (pts.length < 2 || width <= 0) return;
    ctx.beginPath();
    for (let i = 0; i < pts.length; i++) {
      if (i === 0) ctx.moveTo(pts[i][0], pts[i][1]);
      else ctx.lineTo(pts[i][0], pts[i][1]);
    }
    if (close) ctx.closePath();
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = style;
    ctx.stroke();
  }

  function drawSector(inner, outer, a0, a1, colors, alpha, tint) {
    const path = sectorPath(inner, outer, a0, a1);
    if (!path.pts.length) return;
    const closed = path.pts.concat([path.pts[0]]);
    const glow = tint ? rgba(colors[1], alpha * 0.024) : rgba(colors[1], alpha * 0.012);
    for (let i = 6; i > 0; i--) strokePts(closed, i * 5, glow, true);
    const grad = ctx.createLinearGradient(path.minX, path.minY, path.maxX, path.maxY);
    grad.addColorStop(0, rgba(colors[0], alpha));
    grad.addColorStop(0.5, rgba(colors[1], alpha));
    grad.addColorStop(1, rgba(colors[2], alpha));
    trace(path);
    ctx.fillStyle = grad;
    ctx.fill();
    strokePts(closed, 1.1, rgba(0xfaffffff, alpha * 0.98), false);
    strokePts(path.pts.slice(path.rimStart), 1.4, rgba(0xebffffff, alpha * 0.92), false);
  }

  function icon(kind, x, y, size, color, alpha = 1) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(x, y);
    ctx.scale(size / 24, size / 24);
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = 1.95;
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
        ctx.moveTo(4, 11);
        ctx.lineTo(20, 11);
        ctx.lineTo(17, 20);
        ctx.lineTo(7, 20);
        ctx.closePath();
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(12, 11, 4.6, Math.PI, 0);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(13.4, 3.2);
        ctx.lineTo(17.2, 8.4);
        ctx.moveTo(15.8, 2.8);
        ctx.lineTo(19.6, 8);
        ctx.stroke();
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
      case 'gear': {
        const r0 = 7.1;
        const r1 = 9.6;
        const half = 0.17;
        const gap = 0.29;
        ctx.beginPath();
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * TAU - Math.PI / 2;
          const pts = [
            [r0, a - gap], [r1, a - half], [r1, a + half], [r0, a + gap],
          ];
          for (let j = 0; j < pts.length; j++) {
            const px = 12 + Math.cos(pts[j][1]) * pts[j][0];
            const py = 12 + Math.sin(pts[j][1]) * pts[j][0];
            if (i === 0 && j === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          const na = ((i + 1) / 8) * TAU - Math.PI / 2;
          for (const t of [0.33, 0.66]) {
            const aa = a + gap + (na - gap - (a + gap)) * t;
            ctx.lineTo(12 + Math.cos(aa) * r0, 12 + Math.sin(aa) * r0);
          }
        }
        ctx.closePath();
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(12, 12, 3.3, 0, TAU);
        ctx.stroke();
        break;
      }
      case 'walk':
        ctx.beginPath();
        ctx.arc(14, 4.7, 2.2, 0, TAU);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(13.3, 7.4);
        ctx.lineTo(10.7, 12.7);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(12.2, 9.4);
        ctx.lineTo(17.7, 11.2);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(12.5, 10.3);
        ctx.lineTo(6.8, 8.8);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(10.7, 12.7);
        ctx.lineTo(6.1, 19.6);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(10.7, 12.7);
        ctx.lineTo(15.4, 19.1);
        ctx.stroke();
        break;
      default:
        ctx.beginPath();
        ctx.arc(12, 12, 5, 0, TAU);
        ctx.stroke();
    }
    ctx.restore();
  }

  function textLine(str, x, y, width, size, color, weight = '500', zoom = 1, ox = 0, oy = 0) {
    if (!str) return;
    const s = state.scale * state.opening;
    const devX = (state.cx + (x * zoom + ox) * s) * state.dpr;
    const devY = (state.cy + (y * zoom + oy) * s) * state.dpr;
    const px = size * s * state.dpr;
    if (px <= 0.2) return;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.font = `${weight} ${px}px ${FONT}`;
    const measured = ctx.measureText(str).width;
    const limit = width * s * state.dpr;
    if (measured > limit && measured > 0) {
      ctx.font = `${weight} ${(px * limit) / measured}px ${FONT}`;
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = color;
    ctx.fillText(str, devX, devY);
    ctx.restore();
  }

  function drawCenterBackground(strength, radius) {
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, radius);
    for (let ring = 0; ring <= 16; ring++) {
      const t = ring / 16;
      const a = 0.9 * strength * (1 - t * t * (3 - 2 * t));
      g.addColorStop(t, `rgba(246,249,255,${a.toFixed(4)})`);
    }
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, TAU);
    ctx.fillStyle = g;
    ctx.fill();
  }

  function drawPaw(x, y, size, alpha = 1) {
    ctx.save();
    ctx.globalAlpha = alpha;
    if (paw.complete && paw.naturalWidth) {
      ctx.drawImage(paw, x - size / 2, y - size / 2, size, size);
    } else {
      icon('paw', x, y, size * 0.8, '#f5a3c7', 1);
    }
    ctx.restore();
  }

  function drawRoot(i, now) {
    const n = state.roots.length;
    const root = state.roots[i];
    let ease = reveal(now, state.openedAt, i);
    if (i === 0) ease = Math.max(0.15, ease);
    if (ease <= 0) return;
    const active = state.active === i;
    if (state.childFocus && !active) return;
    const a = rootAngle(i, n);
    const lift = state.lift[i] || 0;
    const zoom = 0.72 + 0.28 * ease + 0.055 * lift;
    const pull = -26 * (1 - ease) + 7.5 * lift;
    const cx = Math.cos(a) * ROOT_R;
    const cy = Math.sin(a) * ROOT_R;
    const ox = cx * (1 - zoom) + Math.cos(a) * pull;
    const oy = cy * (1 - zoom) + Math.sin(a) * pull;
    ctx.save();
    ctx.translate(ox, oy);
    ctx.scale(zoom, zoom);
    drawSector(ROOT_IN, ROOT_OUT, a - Math.PI / n, a + Math.PI / n, tintColors(active ? 1 : 0), ease, active ? 1 : 0);
    icon(root.icon, cx, cy, ROOT_ICON * (1 + 0.15 * lift), active ? '#ffffff' : cssHex(root.color), ease);
    ctx.restore();
  }

  function drawCenter() {
    ctx.setTransform(
      state.scale * state.opening * state.dpr, 0, 0, state.scale * state.opening * state.dpr,
      state.cx * state.dpr, state.cy * state.dpr,
    );
    if (state.active < 0) {
      drawCenterBackground(0.78, 68);
      drawPaw(0, 0, 44, 0.95);
      return;
    }
    const root = state.roots[state.active];
    if (!root) return;
    const hovered = state.child >= 0 ? root.children?.[state.child] : null;
    drawCenterBackground(1, 80);
    if (!hovered) drawPaw(0, -5, 38, 1);
    textLine(hovered ? hovered.label : root.label, 0, hovered ? 0 : 30, 140, 19, hovered ? '#f77daa' : '#52a9f8', '500');
    if ((root.children?.length || 0) > 16) {
      textLine(`${1} / ${Math.ceil(root.children.length / 16)}`, 0, 58, 80, 14, hovered ? '#f77daa' : '#52a9f8', '500');
    }
  }

  function drawChildren(now) {
    if (state.active < 0) return;
    const root = state.roots[state.active];
    if (!rootHasChildren(root)) return;
    const n = state.roots.length;
    const kids = root.children;
    const step = stepFor(kids.length);
    const started = state.changedAt || state.openedAt;
    for (let i = 0; i < kids.length; i++) {
      const ease = reveal(now, started, i);
      if (ease <= 0) continue;
      const a = childAngle(state.active, i, n, kids.length);
      const hover = state.child === i;
      const zoom = 0.72 + 0.28 * ease + (hover ? 0.06 : 0);
      const pull = -26 * (1 - ease) + (hover ? 6 : 0);
      const cx = Math.cos(a) * CHILD_R;
      const cy = Math.sin(a) * CHILD_R;
      const ox = cx * (1 - zoom) + Math.cos(a) * pull;
      const oy = cy * (1 - zoom) + Math.sin(a) * pull;
      ctx.save();
      ctx.translate(ox, oy);
      ctx.scale(zoom, zoom);
      drawSector(CHILD_IN, CHILD_OUT, a - step / 2, a + step / 2, tintColors(hover ? 1 : 0), ease, hover ? 1 : 0);
      textLine(kids[i].label, cx, cy, step > 0.4 ? 92 : 62, 14, hover ? '#ffffff' : '#181c28', '500', zoom, ox, oy);
      ctx.restore();
    }
  }

  function draw(now) {
    const W = canvas.width;
    const H = canvas.height;
    const openU = Math.min(1, (now - state.openedAt) / 700);
    state.opening = 0.85 + 0.15 * (1 - Math.pow(1 - openU, 4));
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const s = state.scale * state.opening * state.dpr;
    ctx.setTransform(s, 0, 0, s, state.cx * state.dpr, state.cy * state.dpr);
    const n = state.roots.length;
    if (!n) return;
    for (let i = 0; i < n; i++) drawRoot(i, now);
    drawCenter();
    drawChildren(now);
  }

  function frame(now) {
    if (!state.open) return;
    const dt = Math.min(0.05, Math.max(0.001, (now - state.last) / 1000));
    state.last = now;
    for (let i = 0; i < state.roots.length; i++) {
      const target = state.active === i ? 1 : 0;
      state.lift[i] += (target - state.lift[i]) * (1 - Math.exp(-17 * dt));
    }
    draw(now);
    state.raf = requestAnimationFrame(frame);
  }

  function key(e) {
    if (!state.open) return false;
    const n = state.roots.length;
    if (e.code === 'Escape') {
      if (state.active >= 0 && rootHasChildren(state.roots[state.active])) select(-1, -1);
      else close();
      return true;
    }
    if (e.code === 'ArrowRight' || e.code === 'KeyD' || (e.code === 'Tab' && !e.shiftKey)) {
      const kids = state.roots[state.active]?.children?.length || 0;
      if (state.child >= 0 && kids) select(state.active, (state.child - 1 + kids) % kids);
      else select(state.active < 0 ? (n - 1) % n : (state.active - 1 + n) % n, -1);
      return true;
    }
    if (e.code === 'ArrowLeft' || e.code === 'KeyA' || (e.code === 'Tab' && e.shiftKey)) {
      const kids = state.roots[state.active]?.children?.length || 0;
      if (state.child >= 0 && kids) select(state.active, (state.child + 1) % kids);
      else select(state.active < 0 ? 0 : (state.active + 1) % n, -1);
      return true;
    }
    if (e.code === 'ArrowDown' || e.code === 'KeyS') {
      if (state.child < 0 && rootHasChildren(state.roots[state.active])) select(state.active, 0);
      return true;
    }
    if (e.code === 'ArrowUp' || e.code === 'KeyW' || e.code === 'Backspace') {
      select(state.active, -1);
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
    if (G.titleOpen || G.shopOpen || G.bagOpen || G.settingsOpen || G.journalOpen || G.mapOpen || G.buildOpen || G.photoOpen) return;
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
      if (G.titleOpen || G.shopOpen || G.bagOpen || G.settingsOpen || G.journalOpen || G.mapOpen || G.buildOpen || G.photoOpen) return;
      open(window.innerWidth / 2, window.innerHeight / 2);
      e.preventDefault();
    }
  }

  function onContextMenu(e) {
    if (state.open || e.target?.id === 'view' || e.target?.id === 'wm-canvas') e.preventDefault();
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
    refreshLocale() { if (state.open) state.roots = buildRoots(); },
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
