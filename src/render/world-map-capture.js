// mapCapture methods for the shared world renderer.
import { realmMap } from './realms.js';
import * as THREE from 'three';

export const mapCapture = {
  // Slope shading from the live height field, drawn under the map so peaks gain relief.
  mapRelief(b) {
    const heightAt = this.refMode
      ? this.ref?.G?.world?.heightAt
      : this.G?.world?.heightAt?.bind(this.G.world);
    if (typeof heightAt !== 'function') return null;
    const res = this.refMode ? 256 : 384;
    const canvas = document.createElement('canvas');
    canvas.width = res;
    canvas.height = res;
    const ctx = canvas.getContext('2d');
    const img = ctx.createImageData(res, res);
    const px = img.data;
    const dx = (b.x1 - b.x0) / res;
    const dz = (b.z1 - b.z0) / res;
    // Sun high in the north-west, matching the baked terrain light.
    const lx = -0.55, ly = 0.66, lz = -0.51;
    for (let j = 0; j < res; j++) {
      const z = b.z0 + (j + 0.5) * dz;
      for (let i = 0; i < res; i++) {
        const x = b.x0 + (i + 0.5) * dx;
        const gx = (heightAt(x + dx, z) - heightAt(x - dx, z)) / (2 * dx);
        const gz = (heightAt(x, z + dz) - heightAt(x, z - dz)) / (2 * dz);
        const shade = (-gx * lx + ly - gz * lz) / Math.hypot(gx, 1, gz);
        const v = Math.max(24, Math.min(232, Math.round(128 + (shade - 0.66) * 150)));
        const k = (j * res + i) * 4;
        px[k] = px[k + 1] = px[k + 2] = v;
        px[k + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    return canvas;
  },

  captureWorldMap(size = 1536) {
    if (this.mapBase) return this.mapBase;
    if (this.G?.world?.expanded) return this.mapBase = realmMap(this.G.world);
    if (!this.renderer || !this.scene) return null;
    const b = this.G?.world?.data?.bounds || { x0: -2450, z0: -2450, x1: 2450, z1: 2450 };
    const cx = (b.x0 + b.x1) / 2;
    const cz = (b.z0 + b.z1) / 2;
    const half = Math.max(b.x1 - b.x0, b.z1 - b.z0) * 0.5;
    const cam = new THREE.OrthographicCamera(-half, half, half, -half, 1, 8000);
    cam.position.set(cx, 3600, cz);
    cam.up.set(0, 0, -1);
    cam.lookAt(cx, 0, cz);
    cam.updateMatrixWorld();
    const rt = new THREE.WebGLRenderTarget(size, size, { depthBuffer: true, stencilBuffer: false });
    const renderer = this.renderer;
    const prevTarget = renderer.getRenderTarget();
    const prevShadow = renderer.shadowMap.enabled;
    const prevFog = this.scene.fog;
    const prevBackground = this.scene.background;
    const hidden = [];
    const hide = (obj) => { if (obj?.visible) { obj.visible = false; hidden.push(obj); } };
    hide(this.skyDome);
    hide(this.stars);
    hide(this.rain);
    hide(this.snow);
    hide(this.motes);
    hide(this.fireflies);
    hide(this.qpet);
    hide(this.owner);
    hide(this.catgirl);
    hide(this.catgirlSprite?.mesh);
    hide(this.magic?.group);
    hide(this.ref?.G?.sky?.mesh);
    this.scene.fog = null;
    this.scene.background = new THREE.Color(0x9fc3cf);
    renderer.shadowMap.enabled = false;
    let canvas = null;
    try {
      renderer.setRenderTarget(rt);
      renderer.clear();
      renderer.render(this.scene, cam);
      const buf = new Uint8Array(size * size * 4);
      renderer.readRenderTargetPixels(rt, 0, 0, size, size, buf);
      canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      const img = ctx.createImageData(size, size);
      const row = size * 4;
      for (let y = 0; y < size; y++) {
        img.data.set(buf.subarray((size - 1 - y) * row, (size - y) * row), y * row);
      }
      let sum = 0;
      let samples = 0;
      for (let i = 0; i < img.data.length; i += 64) {
        sum += img.data[i] * 0.2126 + img.data[i + 1] * 0.7152 + img.data[i + 2] * 0.0722;
        samples++;
      }
      const mean = sum / Math.max(1, samples);
      const boost = Math.min(3.2, Math.max(1, 118 / Math.max(8, mean)));
      ctx.putImageData(img, 0, 0);
      const lit = document.createElement('canvas');
      lit.width = size;
      lit.height = size;
      const lctx = lit.getContext('2d');
      lctx.filter = `brightness(${boost.toFixed(2)}) saturate(1.12)`;
      lctx.drawImage(canvas, 0, 0);
      // A top-down render flattens tall ground; relief shading makes peaks read as mountains.
      try {
        const relief = this.mapRelief(b);
        if (relief) {
          lctx.save();
          lctx.globalCompositeOperation = 'soft-light';
          lctx.globalAlpha = 0.8;
          lctx.imageSmoothingEnabled = true;
          lctx.drawImage(relief, 0, 0, size, size);
          lctx.restore();
        }
      } catch (err) {
        this.G?.reportError?.('world3d:mapRelief', err);
      }
      // Snow caps bake in as pure white at this altitude; pull them toward stone so they read as high ground.
      const graded = lctx.getImageData(0, 0, size, size);
      const px = graded.data;
      for (let i = 0; i < px.length; i += 4) {
        const luma = px[i] * 0.2126 + px[i + 1] * 0.7152 + px[i + 2] * 0.0722;
        if (luma > 168) {
          const t = Math.min(1, (luma - 168) / 50) * 0.95;
          px[i] = Math.round(px[i] + (156 - px[i]) * t);
          px[i + 1] = Math.round(px[i + 1] + (158 - px[i + 1]) * t);
          px[i + 2] = Math.round(px[i + 2] + (154 - px[i + 2]) * t);
        }
      }
      lctx.putImageData(graded, 0, 0);
      canvas = lit;
    } catch (err) {
      this.G?.reportError?.('world3d:map', err);
      canvas = null;
    } finally {
      renderer.setRenderTarget(prevTarget);
      renderer.shadowMap.enabled = prevShadow;
      this.scene.fog = prevFog;
      this.scene.background = prevBackground;
      for (const obj of hidden) obj.visible = true;
      rt.dispose();
    }
    if (!canvas) return null;
    this.mapBase = { canvas, bounds: b, size };
    return this.mapBase;
  },
};
