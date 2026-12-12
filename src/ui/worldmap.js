// Full-screen world map: cached top-down base, markers, fog and pan/zoom.
import { panelBlocked } from './panels.js';
import { getActor } from '../core/actors.js';
const DEFAULT_BOUNDS = { x0: -2450, z0: -2450, x1: 2450, z1: 2450 };

const REGION_TINT = {
  water: 'rgba(112, 164, 190, .55)',
  forest: 'rgba(112, 158, 112, .5)',
  meadow: 'rgba(204, 188, 126, .5)',
  town: 'rgba(196, 164, 132, .55)',
  home: 'rgba(226, 196, 158, .55)',
  rock: 'rgba(158, 158, 164, .5)',
  grass: 'rgba(140, 184, 128, .45)',
};

const TYPE_KEY = {
  home: 'map.type.home', gate: 'map.type.gate', shop: 'map.type.shop',
  region: 'map.type.region', landmark: 'map.type.landmark',
};

export function boundsOf(G) {
  const b = G?.world?.data?.bounds;
  if (b && Number.isFinite(b.x0) && Number.isFinite(b.x1)) return b;
  return DEFAULT_BOUNDS;
}

export function worldToMap(x, z, bounds, size) {
  return {
    x: ((x - bounds.x0) / (bounds.x1 - bounds.x0)) * size,
    y: ((z - bounds.z0) / (bounds.z1 - bounds.z0)) * size,
  };
}

export function mapToWorld(px, py, bounds, size) {
  return {
    x: bounds.x0 + (px / size) * (bounds.x1 - bounds.x0),
    z: bounds.z0 + (py / size) * (bounds.z1 - bounds.z0),
  };
}

export function fitScale(width, height, baseSize, zoom) {
  return (Math.min(width, height) / baseSize) * zoom;
}

export function viewOffset(width, height, baseSize, scale, view) {
  return {
    x: width / 2 - (baseSize * scale) / 2 + view.x,
    y: height / 2 - (baseSize * scale) / 2 + view.y,
  };
}

export function clampView(view, width, height, baseSize, zoom) {
  const scale = fitScale(width, height, baseSize, zoom);
  const maxX = Math.max(0, (baseSize * scale - width) / 2);
  const maxY = Math.max(0, (baseSize * scale - height) / 2);
  view.x = Math.min(maxX, Math.max(-maxX, view.x));
  view.y = Math.min(maxY, Math.max(-maxY, view.y));
  return view;
}

export function markersOf(G) {
  const marks = [];
  const discovered = G?.world?.discovered || new Set();
  for (const region of G?.world?.data?.regions || []) {
    if (region.kind === 'home') continue;
    marks.push({
      id: `region:${region.id}`, type: 'region', name: region.name,
      x: region.x, z: region.z, r: region.r || 40, kind: region.kind,
      on: discovered.has?.(region.id) ?? true,
    });
  }
  for (const node of G?.teleport?.nodes || []) {
    marks.push({ id: `gate:${node.id}`, type: 'gate', name: node.name, x: node.x, z: node.z, on: !!node.unlocked });
  }
  for (const shop of G?.city?.shops || []) {
    if (!Number.isFinite(shop.x) || !Number.isFinite(shop.z)) continue;
    marks.push({ id: `shop:${shop.id}`, type: 'shop', name: shop.name, x: shop.x, z: shop.z, on: G.city?.isOpen?.(shop, G) ?? true });
  }
  const cafe = G?.city?.cafe;
  if (cafe) marks.push({ id: 'cafe:visit', type: 'shop', name: G.t('location.cafe'), x: cafe.table.x, z: cafe.table.z, on: G.city.cafeOpen(G) });
  const home = G?.homestead?.site || G?.world?.homeSite || G?.world?.data?.home;
  if (home && Number.isFinite(home.x)) marks.push({ id: 'home', type: 'home', name: G.t('map.homeName'), x: home.x, z: home.z, on: true });
  for (const item of G?.world?.landmarks || []) {
    if (!Number.isFinite(item.x)) continue;
    marks.push({ id: `landmark:${item.id}`, type: 'landmark', name: item.name || item.id, x: item.x, z: item.z, on: true });
  }
  return marks;
}

function fallbackBase(G, bounds, size) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  const sx = (bounds.x1 - bounds.x0) / size;
  const sz = (bounds.z1 - bounds.z0) / size;
  for (let py = 0; py < size; py++) {
    const z = bounds.z0 + py * sz;
    for (let px = 0; px < size; px++) {
      const x = bounds.x0 + px * sx;
      const water = G.world?.isWater?.(x, z);
      const h = G.world?.heightAt?.(x, z) || 0;
      let r = 128, g = 164, b = 116;
      if (water) {
        const t = Math.max(0, Math.min(1, -h / 18));
        r = 104 + t * 18; g = 152 + t * 22; b = 180 + t * 20;
      } else if (h < 1.6) {
        r = 196; g = 182; b = 138;
      } else if (h > 92) {
        const t = Math.min(1, (h - 92) / 120);
        r = 142 + t * 26; g = 140 + t * 24; b = 138 + t * 26;
      } else {
        const t = Math.min(1, h / 90);
        r = 122 + t * 24; g = 164 - t * 22; b = 112 + t * 10;
      }
      const i = (py * size + px) * 4;
      img.data[i] = r;
      img.data[i + 1] = g;
      img.data[i + 2] = b;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  for (const region of G.world?.data?.regions || []) {
    const at = worldToMap(region.x, region.z, bounds, size);
    ctx.beginPath();
    ctx.arc(at.x, at.y, ((region.r || 40) / (bounds.x1 - bounds.x0)) * size, 0, Math.PI * 2);
    ctx.fillStyle = REGION_TINT[region.kind] || REGION_TINT.grass;
    ctx.fill();
  }
  const rivers = G.world3d?.ref?.G?.world?.RIVERS || [];
  ctx.strokeStyle = 'rgba(92, 150, 182, .9)';
  ctx.lineWidth = Math.max(2, size * 0.004);
  ctx.lineCap = 'round';
  for (const river of rivers) {
    const pts = river.pts || [];
    if (pts.length < 2) continue;
    ctx.beginPath();
    for (let i = 0; i < pts.length; i++) {
      const at = worldToMap(pts[i][0], pts[i][1], bounds, size);
      if (i === 0) ctx.moveTo(at.x, at.y);
      else ctx.lineTo(at.x, at.y);
    }
    ctx.stroke();
  }
  return { canvas, bounds, size };
}

function buildFog(G, bounds, size) {
  const regions = G.world?.data?.regions || [];
  const discovered = G.world?.discovered || new Set();
  if (regions.length && regions.every((r) => discovered.has?.(r.id))) return null;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = 'rgba(247, 240, 226, .86)';
  ctx.fillRect(0, 0, size, size);
  ctx.globalCompositeOperation = 'destination-out';
  const k = size / (bounds.x1 - bounds.x0);
  const hole = (x, z, r) => {
    const at = worldToMap(x, z, bounds, size);
    const radius = Math.max(18, r * k);
    const grd = ctx.createRadialGradient(at.x, at.y, radius * 0.55, at.x, at.y, radius);
    grd.addColorStop(0, 'rgba(0,0,0,1)');
    grd.addColorStop(0.82, 'rgba(0,0,0,.9)');
    grd.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grd;
    ctx.beginPath();
    ctx.arc(at.x, at.y, radius, 0, Math.PI * 2);
    ctx.fill();
  };
  for (const region of G.world?.data?.regions || []) {
    if (discovered.has?.(region.id)) hole(region.x, region.z, (region.r || 40) * 1.25);
  }
  const home = G.homestead?.site || G.world?.homeSite || G.world?.data?.home;
  if (home) hole(home.x, home.z, 190);
  for (const node of G.teleport?.nodes || []) if (node.unlocked) hole(node.x, node.z, 70);
  ctx.globalCompositeOperation = 'source-over';
  return canvas;
}

function isExplored(G, x, z) {
  const discovered = G.world?.discovered || new Set();
  const home = G.homestead?.site || G.world?.homeSite || G.world?.data?.home;
  if (home && Math.hypot(x - home.x, z - home.z) < 190) return true;
  for (const region of G.world?.data?.regions || []) {
    if (!discovered.has?.(region.id)) continue;
    if (Math.hypot(x - region.x, z - region.z) < (region.r || 40) * 1.25) return true;
  }
  return false;
}

export function createWorldMap(G, { onClose } = {}) {
  const root = document.getElementById('worldmap');
  const canvas = document.getElementById('wm-canvas');
  const info = document.getElementById('wm-info');
  const closeBtn = document.getElementById('wm-close');
  const title = document.getElementById('wm-title');
  if (!root || !canvas || !info) return null;
  const ctx = canvas.getContext('2d');
  const details = document.createElement('div');
  const destinations = document.createElement('div');
  destinations.className = 'wm-destinations';
  destinations.hidden = true;
  info.replaceChildren(details, destinations);
  let travelPending = false;
  let session = 0;
  let base = null;
  let fog = null;
  let markers = [];
  let selected = null;
  let open = false;
  // Gate id the owner opened the map from; set only while picking a teleport destination.
  let travelFrom = null;
  const titleKey = () => (travelFrom ? 'map.travelTitle' : 'map.title');
  // Lit gates stay visible at every zoom while picking a destination.
  const travelGate = (m) => !!travelFrom && m.type === 'gate' && m.on;
  let view = { zoom: 1, x: 0, y: 0 };
  let drag = null;
  let width = 0;
  let height = 0;
  let dpr = 1;
  let acc = 0;
  let checkAcc = 0;
  let lastKey = '';

  const bounds = () => base?.bounds || boundsOf(G);
  const baseSize = () => base?.size || 1536;
  const scale = () => fitScale(width, height, baseSize(), view.zoom);
  const offset = () => viewOffset(width, height, baseSize(), scale(), view);

  function resize() {
    const rect = canvas.getBoundingClientRect();
    width = Math.max(1, rect.width);
    height = Math.max(1, rect.height);
    dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function ensureBase() {
    if (base) return;
    if (title) title.textContent = G.t('map.drawing');
    const captured = G.world3d?.captureWorldMap?.(1536);
    base = captured || fallbackBase(G, boundsOf(G), 768);
    refreshMarkers(true);
    if (title) title.textContent = G.t(titleKey());
  }

  function screenOf(x, z) {
    const at = worldToMap(x, z, bounds(), baseSize());
    const s = scale();
    const o = offset();
    return { x: o.x + at.x * s, y: o.y + at.y * s };
  }

  function drawMarker(m, selectedNow, boxes) {
    const at = screenOf(m.x, m.z);
    if (at.x < -20 || at.y < -20 || at.x > width + 20 || at.y > height + 20) return;
    const on = m.on !== false;
    ctx.save();
    if (selectedNow) {
      ctx.beginPath();
      ctx.arc(at.x, at.y, 11, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,255,255,.75)';
      ctx.fill();
    }
    if (m.type === 'home') {
      ctx.beginPath();
      ctx.moveTo(at.x, at.y - 7);
      ctx.lineTo(at.x + 7, at.y + 5);
      ctx.lineTo(at.x - 7, at.y + 5);
      ctx.closePath();
      ctx.fillStyle = '#2f7d4f';
      ctx.fill();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    } else if (m.type === 'gate') {
      ctx.beginPath();
      ctx.arc(at.x, at.y, 5, 0, Math.PI * 2);
      ctx.strokeStyle = on ? '#1f8f7a' : 'rgba(96,106,114,.6)';
      ctx.lineWidth = 2.4;
      ctx.stroke();
      if (on) { ctx.fillStyle = 'rgba(76,197,172,.45)'; ctx.fill(); }
    } else if (m.type === 'shop') {
      ctx.fillStyle = on ? '#b4693f' : 'rgba(140,120,102,.5)';
      ctx.fillRect(at.x - 4, at.y - 4, 8, 8);
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 1;
      ctx.strokeRect(at.x - 4, at.y - 4, 8, 8);
    } else if (m.type === 'landmark') {
      ctx.beginPath();
      ctx.moveTo(at.x, at.y - 6);
      ctx.lineTo(at.x + 6, at.y);
      ctx.lineTo(at.x, at.y + 6);
      ctx.lineTo(at.x - 6, at.y);
      ctx.closePath();
      ctx.fillStyle = on ? '#7b6a9a' : 'rgba(120,114,128,.45)';
      ctx.fill();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    if (view.zoom >= 1.35 && m.type !== 'region' && m.type !== 'landmark') {
      ctx.font = '11px system-ui, sans-serif';
      ctx.textAlign = 'center';
      const text = m.name;
      const w = ctx.measureText(text).width;
      const box = { x: at.x - w / 2 - 3, y: at.y + 5, w: w + 6, h: 16 };
      const clash = boxes?.some((b) => box.x < b.x + b.w && box.x + box.w > b.x && box.y < b.y + b.h && box.y + box.h > b.y);
      if (!clash) {
        boxes?.push(box);
        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgba(255,252,246,.9)';
        ctx.strokeText(text, at.x, at.y + 17);
        ctx.fillStyle = 'rgba(40,70,90,.88)';
        ctx.fillText(text, at.x, at.y + 17);
      }
    }
    ctx.restore();
  }

  function drawDynamic() {
    const cat = G.companion ? getActor(G, 'catgirl') : null;
    const catAt = cat && Number.isFinite(cat.x) ? screenOf(cat.x, cat.z) : null;
    if (catAt) {
      ctx.beginPath();
      ctx.arc(catAt.x, catAt.y, 4, 0, Math.PI * 2);
      ctx.fillStyle = '#d76a9a';
      ctx.fill();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    const trip = G.catgirl?.trip;
    if (catAt && trip && G.catgirl?.tripPhase !== 'back' && Number.isFinite(trip.x)) {
      const to = screenOf(trip.x, trip.z);
      ctx.save();
      ctx.setLineDash([5, 5]);
      ctx.strokeStyle = 'rgba(214, 160, 58, .85)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(catAt.x, catAt.y);
      ctx.lineTo(to.x, to.y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.moveTo(to.x, to.y - 7);
      ctx.lineTo(to.x + 6, to.y);
      ctx.lineTo(to.x, to.y + 7);
      ctx.lineTo(to.x - 6, to.y);
      ctx.closePath();
      ctx.fillStyle = '#d69a2f';
      ctx.fill();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      if (view.zoom >= 1.35) {
        ctx.font = '11px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgba(255,252,246,.9)';
        ctx.strokeText(G.t('map.quest'), to.x, to.y + 18);
        ctx.fillStyle = 'rgba(120, 84, 20, .9)';
        ctx.fillText(G.t('map.quest'), to.x, to.y + 18);
      }
      ctx.restore();
    }
    if (G.mode === 'avatar' && G.player?.pos) {
      const p = G.player.pos;
      const at = screenOf(p.x, p.z);
      const yaw = G.player.yaw || 0;
      const f = { x: Math.sin(yaw), y: Math.cos(yaw) };
      const side = { x: -f.y, y: f.x };
      ctx.beginPath();
      ctx.moveTo(at.x + f.x * 9, at.y + f.y * 9);
      ctx.lineTo(at.x - f.x * 5 + side.x * 5, at.y - f.y * 5 + side.y * 5);
      ctx.lineTo(at.x - f.x * 5 - side.x * 5, at.y - f.y * 5 - side.y * 5);
      ctx.closePath();
      ctx.fillStyle = '#2472b8';
      ctx.fill();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }

  function draw() {
    if (!open || !base || !width) return;
    clampView(view, width, height, baseSize(), view.zoom);
    const s = scale();
    const o = offset();
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = '#e9dfcc';
    ctx.fillRect(0, 0, width, height);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(base.canvas, 0, 0, base.size, base.size, o.x, o.y, base.size * s, base.size * s);
    if (fog) ctx.drawImage(fog, 0, 0, base.size, base.size, o.x, o.y, base.size * s, base.size * s);
    ctx.font = '13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    const labels = [];
    const overlaps = (a) => labels.some((b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y);
    const regions = markers.filter((m) => m.type === 'region' && m.on).sort((a, b) => (b.r || 40) - (a.r || 40));
    for (const m of regions) {
      const at = screenOf(m.x, m.z);
      if (at.x < 0 || at.y < 0 || at.x > width || at.y > height) continue;
      const y = at.y + (m.r || 40) * s * 0.2;
      const w = ctx.measureText(m.name).width;
      const box = { x: at.x - w / 2 - 3, y: y - 12, w: w + 6, h: 17 };
      if (overlaps(box)) continue;
      labels.push(box);
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = 'rgba(255,252,246,.9)';
      ctx.strokeText(m.name, at.x, y);
      ctx.fillStyle = 'rgba(42,72,92,.82)';
      ctx.fillText(m.name, at.x, y);
    }
    for (const m of markers) {
      if (m.type === 'region') continue;
      if (!markerVisible(m)) continue;
      if (view.zoom < 1.2 && (m.type === 'gate' || m.type === 'shop') && selected?.id !== m.id && !travelGate(m)) continue;
      drawMarker(m, selected?.id === m.id, labels);
    }
    drawDynamic();
    ctx.strokeStyle = 'rgba(70, 92, 106, .35)';
    ctx.lineWidth = 1;
    ctx.strokeRect(0.5, 0.5, width - 1, height - 1);
  }

  function refreshMarkers(force = false) {
    markers = markersOf(G);
    if (selected) selected = markers.find((m) => m.id === selected.id) || selected;
    const home = G.homestead?.site || G.world?.homeSite || G.world?.data?.home;
    const gates = (G.teleport?.nodes || []).filter((n) => n.unlocked).length;
    const key = `${G.world?.discovered?.size ?? 0}:${home?.x ?? 0}:${home?.z ?? 0}:${gates}`;
    if (!force && key === lastKey) return;
    lastKey = key;
    fog = buildFog(G, base.bounds, base.size);
    renderDestinations();
    renderInfo();
  }

  function markerVisible(m) {
    if (m.type === 'region') return !!m.on;
    if (m.type === 'home') return true;
    if (m.type === 'gate' && m.on) return true;
    return isExplored(G, m.x, m.z);
  }

  function addLine(parent, label, value) {
    const row = document.createElement('div');
    row.className = 'wm-row';
    const key = document.createElement('span');
    key.textContent = label;
    const val = document.createElement('b');
    val.textContent = value;
    row.append(key, val);
    parent.append(row);
  }

  function selectMarker(marker) {
    selected = marker;
    renderInfo();
    draw();
  }

  function renderDestinations() {
    destinations.replaceChildren();
    destinations.hidden = !travelFrom;
    if (!travelFrom) return;
    const head = document.createElement('h3');
    head.textContent = G.t('map.travelList');
    destinations.append(head);
    for (const m of markers) {
      if (m.type !== 'gate' || !m.on || m.id === `gate:${travelFrom}`) continue;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'wm-destination';
      button.dataset.gate = m.id;
      button.textContent = m.name;
      button.addEventListener('click', () => selectMarker(markers.find((entry) => entry.id === m.id) || null));
      destinations.append(button);
    }
    syncDestinations();
  }

  function syncDestinations() {
    for (const button of destinations.querySelectorAll('button')) button.setAttribute('aria-pressed', String(button.dataset.gate === selected?.id));
  }

  function renderInfo() {
    details.replaceChildren();
    syncDestinations();
    const head = document.createElement('h2');
    head.textContent = selected ? selected.name : G.t('map.info');
    details.append(head);
    if (!selected) {
      const p = document.createElement('p');
      p.textContent = G.t(travelFrom ? 'map.travelHint' : 'map.infoHint');
      details.append(p);
      const explored = G.world?.discovered?.size ?? 0;
      const total = G.world?.data?.regions?.length ?? 0;
      addLine(details, G.t('map.explored'), `${explored} / ${total}`);
      return;
    }
    const type = document.createElement('p');
    type.className = 'wm-type';
    type.textContent = G.t(TYPE_KEY[selected.type] || 'map.type.region');
    details.append(type);
    addLine(details, G.t('map.coords'), `${Math.round(selected.x)}, ${Math.round(selected.z)}`);
    if (selected.type === 'gate') addLine(details, G.t('map.status'), selected.on ? G.t('map.gateOpen') : G.t('map.gateLocked'));
    if (selected.type === 'shop') addLine(details, G.t('map.status'), selected.on ? G.t('map.shopOpen') : G.t('map.shopClosed'));
    if (selected.type === 'region') addLine(details, G.t('map.regionKind'), G.t(`region.kind.${selected.kind}`));
    const note = document.createElement('p');
    note.textContent = G.t(selected.id === 'cafe:visit' ? 'cafe.visit' : `map.note.${selected.type}`);
    details.append(note);
    if (travelFrom && selected.type === 'gate' && selected.on) renderTravel();
  }

  function renderTravel() {
    const to = selected.id.slice('gate:'.length);
    if (to === travelFrom) {
      const here = document.createElement('p');
      here.className = 'wm-here';
      here.textContent = G.t('map.travelHere');
      details.append(here);
      return;
    }
    const from = travelFrom;
    const go = document.createElement('button');
    go.type = 'button';
    go.className = 'wm-go';
    go.textContent = G.t('map.travelGo');
    const status = document.createElement('p');
    status.setAttribute('role', 'status');
    go.addEventListener('click', async () => {
      if (travelPending) return;
      travelPending = true;
      go.disabled = true;
      const started = session;
      let result = false;
      try {
        result = G.commands?.run
          ? await G.commands.run('teleport.travel', { from, to })
          : G.teleport?.travel?.(G, from, to);
      } catch (err) {
        G.reportError?.('teleport:travel', err);
      } finally {
        travelPending = false;
        go.disabled = false;
      }
      if (!open || session !== started) return;
      if (result === true || result?.ok) closeMap();
      else status.textContent = G.t('map.travelFailed');
    });
    details.append(go, status);
  }

  function pick(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const px = clientX - rect.left;
    const py = clientY - rect.top;
    let best = null;
    let bestD = 14;
    for (const m of markers) {
      if (m.type === 'region' || !markerVisible(m)) continue;
      if (view.zoom < 1.2 && (m.type === 'gate' || m.type === 'shop') && !travelGate(m)) continue;
      const at = screenOf(m.x, m.z);
      const d = Math.hypot(at.x - px, at.y - py);
      if (d < bestD) { bestD = d; best = m; }
    }
    if (!best) {
      for (const m of markers) {
        if (m.type !== 'region' || !m.on) continue;
        const at = screenOf(m.x, m.z);
        const d = Math.hypot(at.x - px, at.y - py);
        if (d < Math.max(18, (m.r || 40) * scale() * 0.3) && d < bestD + 10) { best = m; bestD = d; }
      }
    }
    return best;
  }

  function onPointerDown(e) {
    if (e.button !== 0) return;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: 0 };
    canvas.setPointerCapture?.(e.pointerId);
  }

  function onPointerMove(e) {
    if (!drag || drag.id !== e.pointerId) return;
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    drag.x = e.clientX;
    drag.y = e.clientY;
    drag.moved += Math.abs(dx) + Math.abs(dy);
    view.x += dx;
    view.y += dy;
    draw();
  }

  function onPointerUp(e) {
    if (!drag || drag.id !== e.pointerId) return;
    const moved = drag.moved;
    drag = null;
    if (moved < 5) {
      selectMarker(pick(e.clientX, e.clientY));
    }
  }

  function onWheel(e) {
    e.preventDefault();
    if (!base) return;
    const rect = canvas.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    const s0 = scale();
    const o0 = offset();
    const mx = (px - o0.x) / s0;
    const my = (py - o0.y) / s0;
    view.zoom = Math.min(4, Math.max(1, view.zoom * Math.exp(-e.deltaY * 0.0016)));
    const s1 = scale();
    const half = baseSize() / 2;
    view.x = px - width / 2 - (mx - half) * s1;
    view.y = py - height / 2 - (my - half) * s1;
    draw();
  }

  function openMap(opts = {}) {
    if (panelBlocked(G) || G.settingsOpen || G.shopOpen || G.bagOpen || G.journalOpen) return false;
    if (open) return true;
    travelFrom = opts.travelFrom || null;
    session++;
    if (title) title.textContent = G.t(titleKey());
    open = true;
    G.mapOpen = true;
    G.input?.clear?.();
    root.hidden = false;
    closeBtn?.focus?.();
    selected = null;
    view = { zoom: 1, x: 0, y: 0 };
    resize();
    markers = markersOf(G);
    renderDestinations();
    renderInfo();
    if (!base) {
      if (title) title.textContent = G.t('map.drawing');
      draw();
      requestAnimationFrame(() => {
        ensureBase();
        markers = markersOf(G);
        renderInfo();
        draw();
      });
    } else {
      draw();
    }
    return true;
  }

  function closeMap() {
    if (!open) return;
    open = false;
    G.mapOpen = false;
    G.input?.clear?.();
    root.hidden = true;
    drag = null;
    selected = null;
    travelFrom = null;
    renderDestinations();
    if (title) title.textContent = G.t('map.title');
    onClose?.();
  }

  function update(dt) {
    if (!open) return;
    if (!base) return;
    acc += dt;
    checkAcc += dt;
    if (checkAcc >= 0.5) { checkAcc = 0; refreshMarkers(); }
    if (acc < 0.08) return;
    acc = 0;
    draw();
  }

  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerUp);
  canvas.addEventListener('wheel', onWheel, { passive: false });
  closeBtn?.addEventListener('click', closeMap);
  window.addEventListener('resize', () => { if (open) { resize(); draw(); } });

  return {
    open: openMap,
    close: closeMap,
    toggle: () => (open ? closeMap() : openMap()),
    update,
    isOpen: () => open,
    travelFrom: () => travelFrom,
    refreshLocale: () => {
      if (!open) return;
      const id = selected?.id;
      markers = markersOf(G);
      selected = markers.find((m) => m.id === id) || null;
      renderDestinations();
      renderInfo();
      draw();
    },
    select: (id) => selectMarker(markers.find((m) => m.id === id) || null),
  };
}
