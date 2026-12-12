// Keeps the portable yard level in terrain rendering, ground queries and shadow depth.
import * as THREE from 'three';

export function leveledGround(x, z, raw, patch) {
  if (!patch.active || raw >= patch.level) return raw;
  const r = Math.hypot((x - patch.x) / patch.rx, (z - patch.z) / patch.rz);
  const t = Math.max(0, Math.min(1, (r - patch.inner) / (patch.outer - patch.inner)));
  return raw + (patch.level - raw) * (1 - t * t * (3 - 2 * t));
}

const GLSL = `
uniform vec4 homeYardSite;
uniform vec4 homeYardShape;
float homeYardWeight(vec2 p) {
  float r = length((p - homeYardSite.xy) / homeYardSite.zw);
  return (1.0 - smoothstep(homeYardShape.y, homeYardShape.z, r)) * homeYardShape.w;
}
`;
const POSITION = `
transformed.y += max(0.0, homeYardShape.x - transformed.y) * homeYardWeight(transformed.xz);
`;

export function createHomeTerrain(G, layout) {
  if (!layout?.ground || !layout.fence) return null;
  const config = layout.ground, fence = layout.fence;
  const patch = { active: false, x: 0, z: 0, rx: fence.rx, rz: fence.rz, inner: config.inner, outer: config.outer, level: 0 };
  const uniforms = {
    homeYardSite: { value: new THREE.Vector4(0, 0, fence.rx, fence.rz) },
    homeYardShape: { value: new THREE.Vector4(0, config.inner, config.outer, 0) },
  };
  const hooked = new Set();
  let lastX = NaN, lastZ = NaN, lastEnabled = null;
  const rawHeight = G.world.rawHeightAt ? (x, z) => G.world.rawHeightAt(x, z) : G.world.heightAt.bind(G.world);

  function hook(material, terrain = false) {
    if (!material || hooked.has(material)) return;
    hooked.add(material);
    const before = material.onBeforeCompile;
    const key = material.customProgramCacheKey.bind(material);
    const compile = function (shader, renderer) {
      before.call(this, shader, renderer);
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\n' + GLSL);
      const marker = terrain ? 'vTrW = transformed;' : '#include <begin_vertex>';
      shader.vertexShader = shader.vertexShader.replace(marker, terrain ? POSITION + marker : marker + POSITION);
      shader.vertexShader = shader.vertexShader.replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
        objectNormal = normalize(mix(objectNormal, vec3(0.0, 1.0, 0.0), homeYardWeight(position.xz)));
      `);
    };
    Object.defineProperty(material, 'onBeforeCompile', { configurable: true, enumerable: true, writable: true, value: compile });
    Object.defineProperty(material, 'customProgramCacheKey', { configurable: true, enumerable: true, writable: true, value: () => key() + ':home-yard-level-v1' });
    material.needsUpdate = true;
  }

  const api = {
    get active() { return patch.active; },
    get level() { return patch.level; },
    sample(x, z, raw) { return leveledGround(x, z, raw, patch); },
    sync(site, enabled) {
      if (!site || (site.x === lastX && site.z === lastZ && enabled === lastEnabled)) return;
      lastX = site.x; lastZ = site.z; lastEnabled = enabled;
      patch.active = false;
      patch.x = site.x;
      patch.z = site.z + fence.cz;
      if (enabled) {
        let lo = Infinity, hi = -Infinity;
        const rx = fence.rx * config.inner, rz = fence.rz * config.inner;
        for (let z = -rz; z <= rz; z += 0.7) {
          for (let x = -rx; x <= rx; x += 0.7) {
            if (Math.hypot(x / rx, z / rz) > 1) continue;
            const y = rawHeight(patch.x + x, patch.z + z);
            lo = Math.min(lo, y); hi = Math.max(hi, y);
          }
        }
        if (lo > 0.6 && hi - lo <= config.maxRelief) {
          patch.active = true;
          patch.level = hi + config.lift;
        }
      }
      uniforms.homeYardSite.value.set(patch.x, patch.z, patch.rx, patch.rz);
      uniforms.homeYardShape.value.set(patch.level, patch.inner, patch.outer, patch.active ? 1 : 0);
    },
    attachMesh(mesh, terrain = false) {
      if (!mesh) return;
      hook(mesh.material, terrain);
      mesh.customDepthMaterial ||= new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
      hook(mesh.customDepthMaterial);
    },
    connectReference(world, mesh) {
      if (!world) return;
      const heightAt = world.heightAt.bind(world);
      const groundAt = world.groundAt.bind(world);
      world.heightAt = (x, z) => api.sample(x, z, heightAt(x, z));
      world.groundAt = (x, z, y, step) => Math.max(groundAt(x, z, y, step), api.sample(x, z, heightAt(x, z)));
      api.attachMesh(mesh, true);
    },
  };
  G.world.groundPatch = api;
  return api;
}
