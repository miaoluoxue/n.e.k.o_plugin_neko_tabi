// Select the current map's terrain-only sampler without roofs or planter platforms.
export function farmTerrain(G) {
  const view = G?.world3d;
  if (view?.refMode) {
    if (!view.ready) return null;
    const terrain = view.ref?.G?.world;
    return typeof terrain?.heightAt === 'function' ? terrain : null;
  }
  return typeof G?.world?.heightAt === 'function' ? G.world : null;
}
