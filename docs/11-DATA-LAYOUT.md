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
    realms.i16
    lakes.json                  # shared lake footprints and water levels
    terrain.bin                 # retained legacy terrain; not loaded by default
    teleports.json
    discoveries.json
    landmarks.json
    gather.json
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
    garden.json
  physics/
    model-colliders.json
  text/
    title-lines.zh-CN.json
```

- 发布包只携带主游戏高程 `realms.i16`，旧 `terrain.bin` 仅在源码仓库保留。区域和地图范围来自 `world-slice.json`，传送点只从 `teleports.json` 读取。修改传送坐标时须复核平台整平范围及已发布地形。用 `python -m pip install -r tools/requirements-terrain.txt` 安装离线烘焙依赖；CI 在临时目录试烘焙，独立核对发布包内正式地形的尺寸和内容，避免试烘焙覆盖已发布采样。
- `world/`：主地图高程 `realms.i16`（由 `tools/bake-realms.py` 生成，不手改）、切片元数据、39 个传送节点/发现记录、地标、四季天气和野外采集规则；`terrain.bin` 是旧轻量地形数据，不作为默认世界输入。
- `core/`：跨系统契约数据；`events.json` 登记所有前端事件名，新增事件必须同步登记，测试会检查。
- `assets/majo/`：从参考项目裁出的原版世界素材（雕塑岩石、灯笼、地标件、风车、小船、神社贴图）与精简 `manifest.json`，只给 `src/render/reference-assets.js` 读取；角色模型、角色贴图与音频不在此目录。
- `catgirl/`：猫娘活动目录与后续行为数据。
- `economy/`：商品、商店与价格数据；`items.json` 是食物/礼物/材料统一目录，字段为 `id/name/kind/price/sell/desc`，食物与礼物另有 `needs/relationship`。
- `combat/`：灵诀定义；`spells.json` 的 `elements` 固定八系顺序，`spells.<id>` 含 `element/color/glyph` 与 `small/big` 两套 `cost/cooldown/power/damage/radius`，蓄力时间与魔力上限也在同一文件；`src/combat/combat.js` 读取数值，`src/render/magic-fx.js` 负责表现。
- `home/`：21 件家具/室内构件目录（`furniture.json`）、4 条外观部件定义、房间/隔墙（`interior.json`）、花园布局、花箱和作物配置；玩家摆放、库存、壁纸与农田实例保存在 `Property`。模块化外观建造仍未实现。
  - `furniture.json`：`id/name/model/category/size/place/wall/use/light`；`use.slots` 使用家具局部坐标定义站位、朝向、姿势和接近点。
  - `wallpapers.json`：壁纸 id 对应 `items.json` 的 `kind: "wallpaper"`，记录 pattern、颜色、图案尺度和 cozy；玩家贴纸记录保存在 Property。
  - `garden.json`：小屋局部坐标中的院子平整、围栏、路径、花坛、灯、固定装饰与窗箱配置，不替代农作物/浇水存档。
  - `yard.json` / `crops.json`：花箱位置、starter 数、扩建材料、作物、季节与生长时间；运行实例保存在 `Property.farm` / `Property.planters`。
- `physics/`：每个模型的碰撞形状、尺寸与可站立面；新增模型必须同时登记 `model-colliders.json`。
- `text/`：可轮换的内容文案；后续可以加 `loading-lines.*.json`、`catgirl-lines.*.json`。

当前数据成熟度：

| 目录 | 现状 | 缺口 |
|---|---|---|
| `world/` | 39 区域、39 传送、39 发现、23 地标、10 种天气和 4 条四境河溪 | 仍需目标设备验收全图视觉与性能 |
| `catgirl/` | 18 个活动 | 室外全图寻路与更多活动内容仍缺 |
| `economy/` | 51 项物品、2 家商店、每日库存、购物与兼职 | 无房产、无摊位经营 |
| `combat/` | 8 系灵诀，small/big 数值、蓄力与魔力 | 无敌人/掉落表；`damage` 暂无生物消费 |
| `home/` | 21 件家具、4 部件、房间、花箱、作物；家具摆放/使用已接入 | 模块化外观建造与泳池仍缺 |
| `physics/` | 模型碰撞规格、平台、家园及区域建筑碰撞 | 继续验收极端地形与动态世界边界 |

`data/world/discoveries.json` 每项字段：

- `id`：必须对应 `world-slice.json` 里的区域 id。
- `name`：手记与提示里显示的地点名。
- `reward`：首次进入时发放的星屑数量。

`data/world/world-slice.json` 的区域与传送节点：

- `regions[]`：`id`、显示名、圆心 `x/z`、半径 `r` 与地表类型 `kind`；`ref` 记录它对应的参考项目 `POI` 或 `custom`（Nekotabi 自建锚点）。
- `teleports.json` 是传送节点的唯一名录，`world-slice.json` 不再保存副本。每个节点都要落在自己的 `region` 圆内，落点可与区域中心不同；`ref` 记录对应的参考 `ANCHORS` id。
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
- `ref`：保留参考 `LANDMARKS` 的来源标识；参考 renderer 自带建筑不由 `landmarks.json` 重复生成。四境区域补充建筑与地标使用 `src/render/realm-sites.js` 的定义，原 majo 建筑系统继续渲染。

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

## 室内布局版本 2

interior.json 的 version 与 Property.layoutVersion 标识默认房屋布置版本；partitions[] 每项包含 floor、rect、height，用家园局部米制坐标描述实心隔墙段，门洞由分段形成，walls、keepout 和 routeBlocks 使用相同边界。新旧家具升级依 starterLayout 执行：复用同类 uid 和 variant，优先库存，缺件补齐，多余回库存；layoutVersion 默认 0，完成后写 2，后续读取不再重排。旧默认浴缸移到二楼卫浴，保留洗澡互动。
