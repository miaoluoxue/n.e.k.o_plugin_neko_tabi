// Short lived cross sections of the air displaced by the broom.
const LIFE = 2.5;

function smooth(a, b, x) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

export function wakeDrive(speed) {
  return 0.38 * smooth(2, 15, speed) + 0.62 * smooth(15, 26, speed);
}

function wakeTurn(broom) {
  const arc = broom.yawRate / 1.05;
  const load = Number.isFinite(broom.bank) ? -Math.sin(broom.bank) / 0.72 : arc;
  return Math.max(-1, Math.min(1, 0.45 * arc + 0.55 * load));
}

export class BroomAirTrail {
  constructor() {
    this.sections = Array.from({ length: 48 }, () => ({}));
    this.clear();
  }

  clear() {
    this.next = 0;
    this.count = 0;
    this.lastX = NaN;
    this.lastZ = NaN;
    this.hit = -1;
  }

  record(pos, velocity, broom, surface, wet, time, world) {
    const last = this.sections[(this.next + this.sections.length - 1) % this.sections.length];
    const speed = Math.hypot(velocity.x, velocity.z);
    if (this.count && (time < last.time || Math.hypot(pos.x - this.lastX, pos.z - this.lastZ) > 14)) this.clear();
    this.lastX = pos.x;
    this.lastZ = pos.z;
    const drive = wakeDrive(speed);
    const clearance = pos.y - surface;
    if (drive < 0.025 || clearance > 5 || speed < 0.1) return;
    const dx = velocity.x / speed;
    const dz = velocity.z / speed;
    const x = pos.x - 0.8 * dx;
    const z = pos.z - 0.8 * dz;
    const spacing = 1.2 + 1.1 * drive;
    if (this.count && time - last.time < 0.16 && Math.hypot(x - last.x, z - last.z) < spacing) return;
    const bare = wet || surface - (world.heightAt?.(x, z) ?? 0) > 1.8 || !!world.isReserved?.(x, z, 0);
    const s = this.sections[this.next];
    s.x = x; s.z = z; s.dx = dx; s.dz = dz; s.time = time;
    s.bare = bare; s.wet = !!wet; s.drive = drive; s.speed = speed;
    s.gust = 1 + 0.09 * Math.sin(time * 7.3 + 1.7 * Math.sin(time * 2.9)) + 0.05 * Math.sin(time * 17.1);
    s.surface = surface;
    s.clearance = clearance;
    s.y = pos.y + 0.48;
    s.turn = wakeTurn(broom);
    s.half = spacing * 0.65;
    this.next = (this.next + 1) % this.sections.length;
    this.count = Math.min(this.count + 1, this.sections.length);
  }

  sample(pos, time, out, hint = -1) {
    out.set(0, 0, 0);
    const ring = this.sections.length;
    let nearest = null;
    let best = 36;
    let lateral = 0;
    this.hit = -1;
    const near = hint >= 0 && this.count > 14;
    const span = near ? 15 : this.count;
    for (let n = 0; n < span; n++) {
      const slot = near
        ? (n < 4 ? (this.next - 1 - n + ring) % ring : (hint - 5 + (n - 4) + ring) % ring)
        : (this.next - 1 - n + ring) % ring;
      if (!near && n >= this.count) break;
      const back = (this.next - 1 - slot + ring) % ring;
      if (back >= this.count) continue;
      const s = this.sections[slot];
      const age = time - s.time;
      if (age >= LIFE) { if (!near) break; continue; }
      if (age < 0 || Math.abs(pos.y - s.y) > 5) continue;
      const x = pos.x - s.x;
      const z = pos.z - s.z;
      const side = z * s.dx - x * s.dz;
      const end = Math.max(0, Math.abs(x * s.dx + z * s.dz) - s.half);
      const dist = side * side + end * end;
      if (dist < best) { best = dist; nearest = s; lateral = side; this.hit = slot; }
    }
    if (!nearest) return out;
    const s = nearest;
    const age = time - s.time;
    const open = 1 - Math.exp(-3.2 * age);
    const deck = 1 - smooth(0.7, 4, s.clearance);
    const width = 0.48 + open * (0.6 + 1.15 * s.drive) + deck * age * 0.5;
    const axisY = Math.max(s.surface + 0.58, s.y - 0.63 * open);
    const dy = pos.y - axisY;
    const imageY = pos.y + axisY - 2 * s.surface;
    const core = 0.3 + 0.3 * open + 0.14 * age;
    const fade = (1 - smooth(0.6, LIFE, age)) * (1 - smooth(8, 36, best));
    const circulation = (0.85 + 5.8 * s.drive) * fade * (s.gust ?? 1);
    let across = 0;
    let up = 0;
    for (let side = -1; side <= 1; side += 2) {
      const gain = 1 + 0.36 * s.turn * side;
      const offset = lateral - side * width * gain;
      const spin = side * gain * circulation / (offset * offset + dy * dy + core * core);
      const imageSpin = side * gain * circulation / (offset * offset + imageY * imageY + core * core);
      across += imageSpin * imageY - spin * dy;
      up += (spin - imageSpin) * offset;
    }
    const coreDistance = Math.abs(lateral) - width;
    const carry = s.speed * (0.3 + 0.66 * s.drive) * fade *
      Math.exp(-2.4 * age * age - 0.35 * (coreDistance * coreDistance + dy * dy));
    out.set(s.dx * carry - s.dz * across, up, s.dz * carry + s.dx * across);
    return out;
  }
}
