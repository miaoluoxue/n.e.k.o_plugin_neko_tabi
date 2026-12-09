// Title screen: keyart parallax, petals, rotating lines and start controls.
import { hasSave } from '../core/save.js';

function renderTitleLine(el, item) {
  el.textContent = '';
  item.rows.forEach((row, rowIndex) => {
    if (rowIndex) el.append(document.createElement('br'));
    for (const seg of row) {
      if (!seg || typeof seg.text !== 'string') continue;
      const span = document.createElement('span');
      span.textContent = seg.text;
      if (seg.accent) span.className = 'meow';
      el.append(span);
    }
  });
}

async function startTitleLines(G, root) {
  const el = root.querySelector('.title-sub');
  if (!el) return () => {};
  const locale = G.locale || 'zh-CN';
  let data = null;
  for (const url of [`data/text/title-lines.${locale}.json`, 'data/text/title-lines.zh-CN.json']) {
    try {
      const res = await fetch(url);
      if (!res.ok) continue;
      data = await res.json();
      break;
    } catch { /* try the fallback file */ }
  }
  const items = Array.isArray(data?.lines)
    ? data.lines.filter((it) => Array.isArray(it?.rows) && it.rows.length > 0)
    : [];
  if (!items.length) return () => {};

  const rotateMs = Math.max(5000, Number(data.rotateMs) || 7000);
  let index = -1;
  let swapTimer = 0;
  const show = () => {
    let next = Math.floor(Math.random() * items.length);
    if (items.length > 1 && next === index) next = (next + 1) % items.length;
    index = next;
    el.classList.add('swap');
    swapTimer = setTimeout(() => {
      renderTitleLine(el, items[index]);
      el.classList.remove('swap');
    }, 220);
  };
  show();
  const timer = setInterval(show, rotateMs);
  return () => {
    clearInterval(timer);
    clearTimeout(swapTimer);
    el.classList.remove('swap');
  };
}

export function initTitle(G) {
  const root = document.getElementById('title');
  if (!root) return () => {};
  const art = root.querySelector('.title-art');
  const menu = root.querySelector('.title-menu');
  const glow = root.querySelector('.title-glow');
  const canvas = root.querySelector('#title-petals');
  const ctx = canvas?.getContext('2d');
  const start = document.getElementById('title-start');
  const cont = document.getElementById('title-continue');
  const saved = hasSave();
  if (cont) {
    cont.hidden = !saved;
    if (saved) cont.classList.add('primary');
  }
  if (start) start.hidden = saved;
  G.titleOpen = true;

  let running = true;
  let stopLines = () => {};
  let raf = 0;
  let width = 0;
  let height = 0;
  let dpr = 1;
  let last = performance.now();
  let lastInput = performance.now();
  let mx = 0;
  let my = 0;
  let tx = 0;
  let ty = 0;
  const petals = Array.from({ length: 30 }, (_, i) => ({
    x: Math.random(), y: Math.random(),
    size: 2 + Math.random() * 5,
    speed: 0.015 + Math.random() * 0.035,
    sway: 0.4 + Math.random() * 1.2,
    phase: Math.random() * Math.PI * 2,
    color: i % 5 === 0 ? 'rgba(245,163,199,.65)' : 'rgba(255,253,247,.75)',
  }));

  function resize() {
    if (!canvas) return;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = root.clientWidth;
    height = root.clientHeight;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function onMove(e) {
    const r = root.getBoundingClientRect();
    tx = ((e.clientX - r.left) / r.width - 0.5) * 2;
    ty = ((e.clientY - r.top) / r.height - 0.5) * 2;
    lastInput = performance.now();
    if (glow) {
      glow.style.setProperty('--mx', `${e.clientX - r.left}px`);
      glow.style.setProperty('--my', `${e.clientY - r.top}px`);
    }
  }

  function onLeave() {
    tx = 0;
    ty = 0;
    lastInput = performance.now();
  }

  function frame(now) {
    if (!running) return;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (now - lastInput > 2600) {
      tx = Math.sin(now * 0.00019) * 0.55;
      ty = Math.cos(now * 0.00014) * 0.34;
    }
    mx += (tx - mx) * Math.min(1, dt * 5);
    my += (ty - my) * Math.min(1, dt * 5);
    if (art) art.style.transform = `translate3d(${-mx * 16}px, ${-my * 11}px, 0) scale(1.07)`;
    if (menu) menu.style.transform = `translate3d(${mx * 10}px, ${my * 6}px, 0) translateY(-50%) rotateY(${mx * 2.4}deg) rotateX(${-my * 2}deg)`;
    if (ctx) {
      ctx.clearRect(0, 0, width, height);
      for (const p of petals) {
        p.y += p.speed * dt;
        p.phase += dt * p.sway;
        if (p.y > 1.06) { p.y = -0.06; p.x = Math.random(); }
        const x = p.x * width + Math.sin(p.phase) * 18;
        const y = p.y * height;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(p.phase * 0.6);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.ellipse(0, 0, p.size, p.size * 0.55, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
    raf = requestAnimationFrame(frame);
  }

  function hide() {
    if (!running) return;
    running = false;
    stopLines();
    offLocale?.();
    stopLines = () => {};
    G.titleOpen = false;
    cancelAnimationFrame(raf);
    root.classList.add('gone');
    window.removeEventListener('pointermove', onMove);
    root.removeEventListener('pointerleave', onLeave);
    window.removeEventListener('resize', resize);
    G.events.emit('title:start');
    setTimeout(() => { root.hidden = true; }, 700);
  }

  function startNew() {
    hide();
  }

  start?.addEventListener('click', startNew);
  cont?.addEventListener('click', hide);
  window.addEventListener('pointermove', onMove);
  root.addEventListener('pointerleave', onLeave);
  window.addEventListener('resize', resize);
  let lineRequest = 0;
  function reloadLines() {
    const request = ++lineRequest;
    stopLines();
    startTitleLines(G, root).then((stop) => {
      if (!running || request !== lineRequest) { stop(); return; }
      stopLines = stop;
    });
  }
  const offLocale = G.events?.on?.('locale:changed', reloadLines);
  reloadLines();
  resize();
  raf = requestAnimationFrame(frame);
  return hide;
}
