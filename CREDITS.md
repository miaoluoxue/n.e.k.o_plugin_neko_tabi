# Credits

Nekotabi uses code, terrain layout and selected assets from the following projects. Each asset keeps its own licence.

## Code and world base

- **majo-no-tabitabi** 2.1.0 — MIT, Copyright (c) 2026 shoal-rat and contributors. Terrain shape, world layout and reference implementation for flight, wakes and open-world rendering. The bundled world layer in `vendor/majo-world/` keeps its own copy of the MIT notice (`vendor/majo-world/LICENSE`). The author agreed in conversation to reuse the existing map and assets for Nekotabi; a formal written confirmation is still being collected before public release.
- **majo-no-tabitabi world sculpts** — the original sculpted rocks, stone lanterns, Great Lanterns, landmark pieces, lake mill, boat and shrine surface textures used by the reference world layer. Copied into `assets/majo/` with the per-file author, licence and source kept in `assets/majo/manifest.json`. Character models, portraits, outfit cards and audio are not copied.
- **majo-no-tabitabi world nature models** — 87 tree, bush, flower and rock models from the reference project's `assets/models/nature/`, copied into `assets/majo/models/nature/` (~2.6 MB) so the reference flora measures and uses the same assets. Most are CC0 (KayKit, Quaternius, Kenney and others); four are Poly by Google CC-BY 3.0: `plant_flower_1` (Daisy), `plant_sunflower_1` (Sunflower), `tree_cherry_1` (Cherry tree) and `tree_maple_1` (Maple tree), sources at Poly Pizza. Per-file author, licence and source remain in `assets/majo/manifest.json`.
- **Three.js** r187 — MIT. See `vendor/three/LICENSE`.
- **Rapier** — Apache-2.0 (when physics is enabled).

## Assets

The complete asset list with paths, authors, licences and sources is `assets/manifest.json`.

- **Nekotabi project owner** — original project assets: title keyart, loading and transition art, wordmark, the glossy cat-paw icon used in the radial menu, the 4×4 16-frame catgirl sprite (`catgirl_sprite`) used as the fallback billboard, the owner-provided Tripo AI Yui model (`catgirl.glb`), the two-storey catgirl cabin shell (`cabin_shell.glb`), and three AI-generated models made with Tripo AI on 2026-12-10: the cat-eared boy owner (`owner_catboy.glb`), the cat goddess statue (`cat_goddess_statue.glb`) and the paw arch gate (`paw_arch_gate.glb`), all simplified and re-exported for Nekotabi. The owner also supplied the Tripo AI Yui pet form (`yui_pet.glb`), simplified and rigged with 13 clips. Both playable character assets include the V5 rig, mouth targets and 49 clips.
- **Audio — ambience and sound effects** — 10 ambience beds and 77 sound effects. Most are CC0; eight spell/hit effects are CC BY 4.0 by leohpaz ([8 magic attacks](https://opengameart.org/content/8-magic-attacks)) and the rest are CC0. Authors include baryy, nmscher, Nox_Sound, Vrymaa + PagDev + VKProduktion, laughatlantic, Ylmir, Android Lime, Kenney, rubberduck, PWL, SketchMan3, Ogrebane, JaggedStone, leohpaz and Augmentality. Each file keeps its own author, licence and source in `assets/manifest.json`.
- **Audio — music** — 7 tracks from the majo-no-tabitabi original score, used with the author's permission for Nekotabi: `bgm_title`, `bgm_home`, `bgm_sun`, `bgm_dusk`, `bgm_night`, `bgm_town` and `bgm_flight`. Titles and author credit are kept; tracks are not redistributed as a separate music pack.
- **Nekotabi contributors** — the 16 cabin furniture models in `assets/models/furniture/` (bed, nightstand, wardrobe, desk, chair, dining table, sofa, coffee table, TV stand, bookshelf, stove, bathtub, floor lamp, rug, plant, cat bed), built from bevelled boxes in the cabin_shell palette. CC0.
- KayKit packs by Kay Lousberg — CC0. Trees, bushes, grass, broom and barrels.
- Quaternius packs — CC0. Willow, flowers, fantasy house, fence, bench, crate and cat.
- Garden flower clusters and fern foliage reuse the existing Quaternius CC0 assets registered as `plant_flower_4` and `plant_fern_1`; their sources and embedded leaf texture are retained in the asset manifests.
- Quaternius structure packs — CC0. Market stand/stalls, dock, boat, windmill, gazebo, bell tower, well, guard tower. Sources listed in `assets/manifest.json`.
- Kenney Survival Kit — CC0. Signpost model. Source listed in `assets/manifest.json`.
- Poly by Google — CC BY 3.0. Maple tree (`tree_maple_1`).
- Flopsi — CC BY 3.0. Japanese stone lamp (`bld_stone_lantern_white`).

- 室内水槽台、冰箱、洗手台、坐便器和淋浴围合：Nekotabi contributors，Apache-2.0，项目原生三维构件，登记于主素材清单。

- **Tabler Icons** — MIT, Tabler contributors. Vendored outline UI icons in `assets/ui/icons/tabler/`; original licence retained in that directory. Source: https://github.com/tabler/tabler-icons .
- **Nekotabi contributors** — original cream and pink cat-ear UI accent, Apache-2.0, registered in the asset manifest.

## Excluded

Character models, character portraits, character outfit cards, original title lettering and any Wandering Witch IP are not part of this project. See `docs/07-ASSETS-LICENSING.md`.
