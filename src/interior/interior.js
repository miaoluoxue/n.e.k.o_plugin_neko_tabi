// Interior runtime skeleton; reads the home Property from G.homestead and never stores furniture itself.
export const interiorSystem = {
  name: 'interior',

  init(G) { G.interior = this; },
};
