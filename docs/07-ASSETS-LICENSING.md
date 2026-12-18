# 07 · 素材、代码与授权

## 1. 原则

1. **代码和素材分开看。** 代码开源不等于素材开源；每份素材按自己的许可使用。
2. **只用能追溯来源的素材。** 每个文件在 `assets/manifest.json` 登记 id、路径、作者、许可、来源。
3. **角色与 IP 分离。** 不使用《魔女之旅》的角色形象、角色名、地名、剧情、标题或官方图。
4. **可替换优先。** 没有明确许可的素材不进入发布包；先用自有/CC0 占位。
5. **保留所有声明。** MIT/Apache/OFL/CC-BY 的版权与许可文本随仓库保留。

## 2. 代码许可

| 来源 | 许可 | 使用方式 |
|---|---|---|
| `majo-no-tabitabi` 2.1.0 | MIT | 移植/重写世界、飞行、魔法、尾迹、工具；保留 MIT 声明 |
| Three.js | MIT | 依赖/打包保留 LICENSE |
| Rapier | Apache-2.0 | 依赖/打包保留 LICENSE |
| Nekotabi 新代码 | Apache-2.0 | 以仓库 `LICENSE` 为准 |

- 新项目使用 **Apache-2.0**，与仓库现有 `LICENSE` 一致。
- 不把 majo 的 `LICENSE` 当成新项目的全部许可；新项目自己的 `LICENSE` 必须单独写。

## 3. 作者授权记录

2026-12-04，majo 作者在沟通中回复「没问题的」「加油」，并在被询问「使用您现有地图来扩展玩法您介意吗」后回复「没事的」「请便」。据此：

- **现有地图、地形与城镇布景**：允许用于 Nekotabi 的大世界扩展。
- **项目内素材**：按 `assets/manifest.json` 逐项保留作者、许可、来源；CC0/CC-BY 照常署名。
- **18 段 Original project audio**：作者已确认可授权使用；仍保留原曲目名与作者署名，不拆成独立素材包分发。首批已使用 7 首：`bgm_title`、`bgm_home`、`bgm_sun`、`bgm_dusk`、`bgm_night`、`bgm_town`、`bgm_flight`。
- **9 张生成贴图**：授权范围内使用；但涉及角色衣装、原作字标或《魔女之旅》角色形象的条目继续排除，避免 IP 混用。
- **角色模型、8 张角色立绘**：继续不使用。作者授权地图/素材不等于原作角色 IP 授权。
- **《魔女之旅》角色名、地名、剧情、标题、官方图**：继续排除；Nekotabi 的命名、文本与 UI 全部原创。
- **猫娘 2D 十六帧精灵图**：项目所有者自制（`cat-sixteen-frame-sprite.png`），切成 `assets/models/characters/catgirl-sprite.png` 作为游戏内角色表现；原 3D `catgirl.glb` 保留为备用素材，默认不再加载。
- **两层猫娘小屋**：项目所有者在自己项目的建模中制作，`cabin_shell.glb` 复制到 `assets/models/structures/` 作为可携带小屋外观。
- **猫耳少年、猫娘神像、猫爪拱门（2026-12-10）**：项目所有者用 Tripo AI（VAST）生成后提供的三个 GLB。按 §9 登记为 AI 生成素材：工具 Tripo AI、日期 2026-12-10、提示词未记录、人工修改见 manifest 的 `generator.edits`（减面、合并贴图、换朝向、加骨骼）。分别用作主人化身、灯镇广场神像和传送法阵拱门。
- **光泽猫爪图标**：项目所有者提供的 `Glossy Pink Cat Paw Icon.png`，裁成透明 512 PNG `assets/ui/paw-center.png`，用作圆盘中心图标。

授权记录不替代素材清单；每个进入仓库的文件仍必须在 `assets/manifest.json` 有 `id/path/author/license/source`。

参考世界渲染层已打包为 `vendor/majo-world/core.js`，该目录内保留 majo 原项目的 MIT 许可文本 `vendor/majo-world/LICENSE`（Copyright (c) 2026 shoal-rat and contributors）。上面的授权来自对话中的明确同意；正式书面确认仍在补充中，公开发布前应再次确认，并在本文与 `CREDITS.md` 同步更新状态。`assets/_terrain_cache/neko.gz` 是 majo 原参考 terrain DataTexture；当前四境主地图 `data/world/realms.i16` 是在授权地图范围内生成的扩展高程缓存，沿用 MIT 来源记录。主清单的 `world_terrain` 登记 `data/world/realms.i16`。历史文件 `data/world/terrain.bin` 保留原参考地图的 MIT 来源记录，仅在源码仓库保留，不进入发布包。

庭院南瓜复用 `assets/majo/models/sculpt/pumpkin_a.glb`。主清单与参考清单均以 `sculpt_pumpkin_a` 登记，保留原 CC0 许可和来源，不复制模型。

参考世界用到的原版雕塑素材（岩石、石灯笼、大灯笼、地标件、湖上风车、小船）与神社表面贴图已裁剪到 `assets/majo/`，共约 30 MB；参考项目 `assets/models/nature/` 下 87 个树木、灌木、花草、岩石模型也复制到 `assets/majo/models/nature/`（约 2.6 MB），用于参考植被的包围盒与近距离模型。每条的 `license` / `author` / `source` 原样保留在 `assets/majo/manifest.json`；其中 `plant_flower_1`、`plant_sunflower_1`、`tree_cherry_1`、`tree_maple_1` 为 Poly by Google 的 CC-BY 3.0，已在 `CREDITS.md` 逐项署名。角色模型、立绘、衣装卡、音频与字体不进入 `assets/majo/`；本批音频单独放到 `assets/audio/` 并逐条登记。

## 4. majo 素材分类

以下按 `majo/assets/manifest.json` 的 677 条统计：

| 类别 | 数量 | 处理 |
|---|---:|---|
| CC0（含项目自制后 CC0） | 约 588 | 可直接使用 |
| CC-BY 3.0 / 4.0 | 约 37 | 逐项署名 |
| OFL-1.1 字体 | 4 | 按 OFL，保留许可 |
| 项目自制/同人衍生但未写标准许可 | 约 48 | 不使用或替换 |

### 会用

- 布景、房屋、植被、岩石、道具、怪物、扫帚模型：绝大多数 CC0。
- 35 张 CC0 特效/表面贴图。
- 94 段音频：78 段 CC0、8 段 CC BY 4.0（施法/受击音效，作者 leohpaz 等）、8 首作者授权的项目原声。灵诀新增的 19 个施法/受击音效中，8 个为 leohpaz 的 CC BY 4.0，其余为 CC0；逐条登记在 `assets/manifest.json`。
- 通用 NPC / 基础身体 / 动作：**本项目不使用角色模型**；动作如能重定向到自有骨架，仅作参考。
- 12 项 CC-BY 3.0：鸟居、石灯笼、塔、红灯笼、樱花/枫树/向日葵/花、女巫帽；逐项署名。
- 25 段 CC-BY 4.0 音频（PeriTune、leohpaz）；逐项署名。
- 4 款 OFL 字体。

### 不使用

- **所有角色模型**：包括 13 个无开放许可角色（`char_elaina` 系列、`char_fran`、`char_saya`、`char_elaina_mother/father`、`char_innkeeper`、`char_exam_witch`、`char_akari`、`char_akari_swim_a/b`），以及通用 NPC/基础身体。
- **8 张角色立绘**：`ui_portrait_*`。
- **9 张生成贴图中的角色衣装卡与字标**：涉及原作角色形象/标题，继续排除；天空绘景只有在确认不含原作角色与标识时才能使用。
- 任何《魔女之旅》官方图、截图、角色设计、地名、剧情文本。

### 作者授权后可用

- 现有地图/地形/城镇布景与项目自制素材，按 manifest 署名。
- 18 段 `Original project audio`，保留曲名/作者/来源，不单独再分发。
- 9 张生成贴图中的非角色、非字标部分。

### 待确认

- 如果某些地形/城镇数据或贴图来自第三方，以 `majo/assets/manifest.json` 的 `license` / `source` 为准；找不到来源就不进入发布包。
- 4 张衣装卡也是伊蕾娜的服装立绘，继续排除。

## 5. 素材清单格式

小屋美化新增 `cabin_wood_grain` 自有细木纹表面贴图，按项目 Apache-2.0 许可随源码分发，登记于 `assets/manifest.json`。贴图不含第三方角色、作品标识或烘焙光照；原始素材和验收截图保留在仓库外。

`assets/manifest.json`：

```json
{
  "tree_maple_1": {
    "file": "models/nature/tree_maple_1.glb",
    "type": "model",
    "author": "Poly by Google",
    "license": "CC-BY-3.0",
    "source": "https://poly.pizza/m/...",
    "notes": "scale adjusted"
  }
}
```

字段：

- `file`：运行时相对路径。
- `type`：`model` / `texture` / `audio` / `font` / `data`。
- `author`、`license`、`source`：必填。
- `notes`：改动、缩放、命名来源等。
- 没有 `license` 的条目不允许合入。

## 6. 署名

`CREDITS.md` 至少包含：

- 项目名称、版本、代码许可。
- 每个 CC-BY 素材：名称、作者、来源链接、许可链接、是否修改。
- OFL 字体：字体名、作者、OFL 文本。
- MIT/Apache 代码：仅对实际复制的代码保留版权与许可文本。
- Three.js、Rapier 的声明。

示例：

```text
tree_maple_1 — Poly by Google — CC BY 3.0 — https://poly.pizza/m/...
Modified: scaled and re-exported for Nekotabi.
```

## 7. IP 隔离

- 世界名、城镇名、角色名、剧情、任务、对白、UI 文案全部原创。
- 不出现“魔女之旅”“伊蕾娜”“芙兰”“沙耶”“魔法使之国”“星痕湖”等原作专有名词。
- 不复制原作角色设计、服装、配色组合、标志性场景。
- 可以参考类型/方法论（开放世界、飞行、元素交互），不参考具体表达。
- 发布前做一次文本搜索：`魔女`、`伊蕾娜`、`芙兰`、`沙耶`、`majo`、`tabitabi` 等，确认只出现在许可/参考说明中。

## 8. 第三方与宿主资产

- 如果 Nekotabi 使用宿主提供的角色或资产，遵循宿主发布规则；不使用就不引入。
- 家具库、Three.js 等第三方组件保留各自 LICENSE。
- 不把第三方素材重新打包成独立素材包分发。

## 9. AI 生成素材

- 生成图/模型/音频在部分司法辖区版权状态不明确；不作为项目核心资产依赖。
- 如使用，登记生成工具、提示词、日期、人工修改；发布前评估。
- 不把生成素材伪装成手绘/原创摄影。

## 10. 导入流程

外观细化复用 `assets/majo/` 中已登记的 `plant_flower_4` 与 `plant_fern_1`（Quaternius，CC0），主清单登记其现有文件路径；不复制素材或移除原许可。门边盆栽、阳台茶桌椅复用现有家具模型。花箱、柱帽和暖木灯体由项目三维源代码生成，属于项目代码许可范围，不引入新的外部图片或模型文件。

1. 放到外层 `assets-src/`，不直接进仓库。
2. 检查尺寸/格式/三角形/贴图预算。
3. 在 `assets/manifest.json` 登记。
4. 写 `CREDITS.md`。
5. 放进 `assets/` 运行时目录。
6. 跑素材验收：无缺失、无 404、无未登记文件、无超预算。

## 11. 发布前审计

- `assets/manifest.json` 每条都有 license/source。
- `CREDITS.md` 与 manifest 一致。
- 仓库里没有角色模型、角色立绘、角色衣装卡、原作字标。
- 18 段原创配乐与非角色生成贴图如使用，已登记作者/来源并保留署名。
- 没有《魔女之旅》专有名词（除许可/参考说明）。
- MIT/Apache/OFL/CC-BY 文本齐全。
- 第三方依赖 LICENSE 齐全。
- 参考项目不在发布包内。

## 12. 授权询问

作者已在 2026-12-04 明确同意使用现有地图扩展玩法；如需新增素材或扩大使用范围，再按以下模板沟通：

- 只使用 CC0/CC-BY 素材与 MIT 代码，或作者明确授权的项目素材。
- 不使用角色模型、8 张立绘、角色衣装卡、原作字标与《魔女之旅》IP。
- 需要确认的部分单独列出；不要求作者为原作 IP 背书。

- 室内水槽台、冰箱、洗手台、坐便器与淋浴围合为 Nekotabi 项目原生三维构件，按 Apache-2.0 登记，正式模型位于 assets/models/furniture/interior；未下载新第三方模型或图片。

## 轻巧猫爪界面素材

ui/icons/tabler/ 的标准线图标来自 Tabler Icons 官方仓库，MIT，保留同目录 LICENSE；每项已登记主清单。ui/cozy/cat-ear.png 为项目原创透明装饰，Apache-2.0。家具预览由现有已登记模型运行时生成，无新增第三方家具图片或字体依赖。

- **外出宠物 Yui**：项目所有者提供的 Tripo AI 模型，生成日期和提示词未记录。调整爪子和腿部贴图、减面、合并材质，添加 12 根骨骼和 13 段动画。
