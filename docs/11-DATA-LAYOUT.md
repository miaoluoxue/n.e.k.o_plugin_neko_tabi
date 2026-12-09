# 11 · 数据目录与文案轮换

## 1. 原则

- `data/` 只放运行时数据，不放代码、截图、临时文件。
- 数据按领域放进子目录，避免根目录继续膨胀。
- 所有路径用相对路径，不写开发机绝对路径。
- JSON 必须是合法 UTF-8；新增字段要给默认值，不能假设旧档存在。
- 玩家可见的界面短句放 `locales/`；可轮换的内容文案放 `data/text/`。

## 2. 当前目录

```text
data/
  core/
    events.json
  world/
    world-slice.json
    terrain.bin
    teleports.json
    discoveries.json
    landmarks.json
    seasons.json
  catgirl/
    activities.json
  economy/
    items.json
    shops.json
  combat/
    spells.json
  home/
    furniture.json
    parts.json
    wallpapers.json
  physics/
    model-colliders.json
  text/
    title-lines.zh-CN.json
```

- `world/`：地形、切片元数据、传送节点、地点发现、建筑地标、季节天气与野外采集规则；`terrain.bin` 由 `tools/bake-terrain.mjs` 生成，不手改。
- `core/`：跨系统契约数据；`events.json` 登记所有前端事件名，新增事件必须同步登记，测试会检查。
- `assets/majo/`：从参考项目裁出的原版世界素材（雕塑岩石、灯笼、地标件、风车、小船、神社贴图）与精简 `manifest.json`，只给 `src/render/reference-assets.js` 读取；角色模型、角色贴图与音频不在此目录。
- `catgirl/`：猫娘活动目录与后续行为数据。
- `economy/`：商品、商店与价格数据；`items.json` 是食物/礼物/材料统一目录，字段为 `id/name/kind/price/sell/desc`，食物与礼物另有 `needs/relationship`。
- `combat/`：灵诀定义；`spells.json` 的 `elements` 固定八系顺序，`spells.<id>` 含 `element/color/glyph` 与 `small/big` 两套 `cost/cooldown/power/damage/radius`，蓄力时间与魔力上限也在同一文件；`src/combat/combat.js` 读取数值，`src/render/magic-fx.js` 负责表现。
- `home/`：房屋模块（`parts.json` 4 条）与家具目录（`furniture.json` 16 条）。目前只有目录，没有家具实例、房间分区或摆放校验；H2–H6 落地后要补 `rooms` / `furniture instances` / `footprint` 字段。
  - `furniture.json`：家具目录。`id`、`name`、`model`（`assets/manifest.json` 的 key）、`category`、`size` [宽, 高, 深]（m）、`place`（`floor` 或 `rug`，地毯可垫在家具下）、`wall`（靠墙摆放的家具）、`use`（`type` + `slots[]`：`at` [x, y, z]、`yaw`、`pose`、`approach` [x, z]，均为家具本地坐标、正面 `+Z`；`catgirlOnly` 只给猫娘）、`light`（`at`、`color`、`intensity`、`range`）。
  - `wallpapers.json`：壁纸目录。`id`（同 `items.json` 里 `kind: "wallpaper"` 的条目）、`pattern`（`plain / stripe / dot / check / diamond / wainscot`）、`base` / `ink`（底色、花色，`#rrggbb`）、`scale`（图案一次重复的长度，m）、`cozy`（贴一间加的温馨度）。
- `physics/`：每个模型的碰撞形状、尺寸与可站立面；新增模型必须同时登记 `model-colliders.json`。
- `text/`：可轮换的内容文案；后续可以加 `loading-lines.*.json`、`catgirl-lines.*.json`。

当前数据成熟度：

| 目录 | 现状 | 缺口 |
|---|---|---|
| `world/` | 17 区域、17 传送、22 地标、10 天气、四季权重 | 区域内容仍偏背景 |
| `catgirl/` | 13 个活动 | 无家具/房间/对话数据 |
| `economy/` | 11 件商品、2 家商店、每日库存 | 无家具商品、无房产、无摊位经营 |
| `combat/` | 8 系灵诀，small/big 数值、蓄力与魔力 | 无敌人/掉落表；`damage` 暂无生物消费 |
| `home/` | 5 家具、4 部件 | `rooms`、家具实例、footprint、交互锚点都缺 |
| `physics/` | 47 个模型碰撞规格（含 16 件家具） | 家具摆放后接动态碰撞 |

`data/world/discoveries.json` 每项字段：

- `id`：必须对应 `world-slice.json` 里的区域 id。
- `name`：手记与提示里显示的地点名。
- `reward`：首次进入时发放的星屑数量。

`data/world/world-slice.json` 的区域与传送节点：

- `regions[]`：`id`、显示名、圆心 `x/z`、半径 `r` 与地表类型 `kind`；`ref` 记录它对应的参考项目 `POI` 或 `custom`（Nekotabi 自建锚点）。
- `teleports[]` 与 `teleports.json` 必须同名同位；每个节点都要落在自己的 `region` 圆内，`ref` 记录对应的参考 `ANCHORS` id。
- `data/economy/shops.json` 的 `region` / `x` / `z` 同样要落在区域圆内，测试会检查三份数据是否一致。

`data/world/seasons.json`：

- `seasonDays`：每个季节的天数；当前为 7，四季一轮 28 天。
- `weather`：每种天气的 `minHours` / `maxHours`，决定停留时长。
- `seasons[]`：季节 `id` 与天气权重；权重为 0 的天气不会在该季节出现。

`data/world/gather.json`：野外采集点的生成规则（网格 `cell`、保留比例 `keep`、按区域 `kind` 的种类权重 `regions`）和采集种类 `kinds`（形状、颜色、`respawnHours`、`drops`、`seeds`）。字段说明见 `19-WILD-GATHER.md`。

`data/world/landmarks.json` 每项字段：

- `model`：渲染器里注册的建筑模型键，如 `bellTower`、`windmill`、`dock`。
- `x` / `z`：世界坐标；`y` 可选，默认按地形高度落地。
- `scale` / `rot`：相对模型原始比例的倍率与朝向。
- `ref`：对应参考项目 `LANDMARKS` 的 id；参考世界层已经建好这些地标，`placeLandmarks` 在参考模式下会跳过带 `ref` 的项，只在轻量地图里补建，避免重影。

## 3. 标题轮换文案

`data/text/title-lines.zh-CN.json`：

```json
{
  "rotateMs": 7000,
  "lines": [
    {
      "rows": [
        [{ "text": "和猫娘一起，住进湖边的小屋" }, { "text": "喵～", "accent": true }],
        [{ "text": "飞过草甸，回到有灯光的家。" }]
      ]
    }
  ]
}
```

字段：

- `rotateMs`：轮换间隔，最低按 5000 ms 处理；默认 7000 ms。
- `rows`：一到两行；每行是若干文本片段。
- `text`：片段文字，按纯文本渲染，不解析 HTML。
- `accent`：为 `true` 时加 `.meow` 样式，用来做「喵～」的蓝色强调。

加载逻辑在 `src/ui/title.js`：

- 先请求 `data/text/title-lines.<locale>.json`，失败再回退 `zh-CN`。
- 随机抽取，避免连续重复同一句。
- 切换时先淡出 220 ms，再写入新内容。
- 标题页关闭时清理计时器；加载失败时保留 HTML 里的默认文案。

## 4. 新增数据

1. 在 `data/<领域>/` 新建 JSON，文件名用小写 kebab-case，必要时加语言后缀。
2. 先写默认值，再写内容；不要在代码里散落同一份文案。
3. 用 `python3 -m json.tool` 或等价方式校验。
4. `node build.mjs` 会递归复制整个 `data/`，不需要改构建脚本。
5. 如果新增的是二进制素材，仍然要登记 `assets/manifest.json`；纯文本数据不需要素材清单。
6. 格式发生变化时，同步更新本文件和相关设计文档。
