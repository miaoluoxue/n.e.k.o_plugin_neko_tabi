# 14 · 系统地图与大分项

本文件是后续切片开发的索引：先把项目切成稳定的“大分项”，再在每个分项下写自己的状态、接口和验收。实现与本文冲突时，先改本文，再改代码。

状态标记：

- **成熟**：核心链路完整，主要工作是内容与调优。
- **可用**：能跑通主要玩法，仍有明显缺口。
- **基础**：有状态和最小实现，离完整玩法还差一层。
- **骨架**：只有接口/数组/日志，没有真实玩法。
- **缺失**：尚未实现。

## 1. 大分项总表

| 分项 | 目标职责 | 权威状态 / 入口 | 现有代码与数据 | 状态 | 当前缺口 |
|---|---|---|---|---|---|
| 基础运行层 | 生命周期、事件、命令、输入、循环、语言、设置、宿主桥 | `src/core/`、`src/app/`、`systems.manifest.json` | `game.js`、`systems.js`、`commands.js`、`loop.js`、`input.js`、`i18n.js`、`settings.js`、`save.js`、`plugin/` | 可用 | 无系统依赖图；命令契约仍靠代码约定 |
| 世界与环境 | 地形、水面、天空、昼夜、天气、季节、植被、地标、区域、发现 | `src/world/world.js`、`src/world/daylight.js`、`data/world/` | 17 区域、17 传送点、22 地标、参考世界完整地形与植被、天气感知的黎明黄昏 | 成熟 | 区域内容偏背景；缺通用地面/障碍/楼层查询 |
| 模型碰撞与实体化 | 模型碰撞规格、静态碰撞体、平台、分组、参考世界代理 | `src/physics/collision.js`、`data/physics/model-colliders.json` | 盒/圆柱/平台/立柱、8 m 网格、小屋 110+ 局部碰撞、参考世界 69k 碰撞代理 | 可用 | 家具动态碰撞待接；斜坡屋顶用 AABB；后门暂不可通行 |
| 主人移动与相机 | 步行、跑步、跳跃、缓降、闪避、扫帚、飞行、攻击、相机 | `src/player/player.js` | 移动/飞行/相机/扫帚姿态/灵诀蓄力/水面最低高度 | 可用 | 无建筑与家具碰撞；无室内模式、楼梯、相机防穿墙 |
| 猫娘 AI | 需求、情绪、活动、决策、关系、想法、带路、离线补算 | `src/catgirl/catgirl.js`、`data/catgirl/activities.json` | 13 个活动、评分决策、关系阶段、主动邀请、带路、离线摘要 | 可用 | 活动不依赖家具/房间；无真实寻路、门、楼梯（位置已统一由 companion 持有） |
| 陪伴与 Q 版 | 家园边界、差事、跟随与停留 | `src/companion/companion.js`、`src/render/character-animation.js`、`src/render/character-eyes.js` | 室内路径与跨层、局部绕障、宠物悬浮及飞行、摸头与进食动画、眨眼与视线 | 已接入 | 局部绕障不等于全地图寻路；协助攻击仍为预留接口 |
| 家园 | 地产、选址、外部、内部、家具、家具交互、建造、功能件 | `src/homestead/`、`src/interior/`、`src/build/`、`data/home/` | 打包/展开、外壳、地基、篱笆、院子道具、草地清理、16 件家具目录与模型、原地娃娃屋室内（H2.1）、家具摆放模式（H4 v1）、家具使用（H5 v1）、室内灯光与环境声（H6 v1） | 基础 | 外观建造仍缺 |
| 城市 | 商店、摊位、NPC、房产、营业时间 | `src/city/city.js`、`data/economy/shops.json` | 2 个商店、每日库存、营业时间、购买/出售页签 | 基础 | 无 NPC、无房产、无摊位经营、无猫娘自主购物；商铺只是交互点 |
| 经济与物品 | 货币、背包、买卖、物品目录 | `src/economy/economy.js`、`data/economy/items.json` | 星屑、食物/礼物/材料/家具统一目录、购买/出售、喂食/送礼、木料掉落；家具买来进小屋库存，背包里单列“家具”；野外采集掉草纤维、碎石、木料、莓果、小花和种子 | 可用 v1 | 无格子容量、无排序/筛选 |
| 灵诀与环境受击 | 八系灵诀、魔力/蓄力/冷却、元素状态、弹道与区域、树木受击/倒伏 | `src/combat/combat.js`、`src/render/magic-fx.js`、`src/render/three-world.js`、`src/render/reference-world.js` | 八系小/大法术、法阵/光束/雨云/龙卷/陨石、燃烧冻结潮湿导电、木料与 wreck 存档 | 可用 | 无敌人与伤害数字；法术对生物的数值尚未接入 |
| 交互 | 交互注册、提示、动词、可达性 | `src/interact/interact.js` | 注册表、`interactables(G)` 收集、同空间优先级/距离查询、传送/商店/楼梯口换层收口 | 可用 | 家具交互待后续切片注册；角色坐标已统一读 `getActor` |
| UI | HUD、圆盘、手记、行囊、商店、设置、地图、标题、法术栏 | `src/ui/` | HUD、10 项圆盘、手记、分类行囊、商店买卖页签、设置、附近小地图、全屏大地图（缓存正交底图/标点/迷雾/缩放拖动）、标题页、八格法术栏 | 可用 | 无建造/家具/室内 UI；`ui.js` 单体化；法术栏与移动端底部面板会挤在一起 |
| 音频 | 总线、音量、音效、环境声、音乐导演 | `src/audio/`、`src/audio/sounds.js` | WebAudio 图、24 声部、解码缓存、10 环境声床、7 首配乐、77 个音效、事件映射、设置面板 | 可用 | 无室内/家具音效；无战斗/结局曲目；OGG 在 Safari 兼容性待补 |
| 关系与叙事 | 请求/邀请、共同活动、关系阶段、手记、对话 | `src/catgirl/catgirl.js`、`src/ui/ui.js` | 关系值/阶段、抚摸/喂食/送礼、主动邀请、日志 | 可用 | 无对话 UI、无结构化手记、共同活动未绑定到达与家具 |
| 宿主与后端记忆 | 人设读取、记忆、情绪弧、事件推送、离线摘要 | `backend/`、`src/plugin/` | 记忆、五条情绪弧、人设、`push_message` 适配、事件队列 | 可用 | 前端事件粒度偏粗；家园/家具事件未接入 |
| 存档与迁移 | schema、迁移、损坏备份、各系统快照 | `src/core/save.js` | v4（家 = Property）、v3/v2 迁移、损坏备份、系统注册快照 provider、wreck 记录 | 稳定 | 家具摆放事务随 H3 切片补测试 |
| 内容与数据 | 活动、商品、家具、部件、地标、区域数据 | `data/`、`assets/manifest.json` | 13 活动、11 商品、16 家具、4 部件、22 地标、8 灵诀 | 基础 | 内容量小；无家具摆放/房间校验器；无任务/节日/收集目录 |
| 性能与资源 | 画质档位、动态分辨率、启动与加载、资源回收 | `src/render/`、`src/core/loop.js` | 参考世界渲染、尾迹、植被、画质设置 | 可用 | 无自动画质、动态分辨率、30fps 调度；启动偏慢 |

### 1.1 当前最大缺口

按代码现状，优先级从高到低：

1. **家园下半段（H4–H6）**：`src/build/build.js` 23 行骨架，`homestead.js` 已持有 `Property`，H2.1 室内空间与楼梯换层、H3 家具目录与 16 件模型已完成；家具摆放、交互、室内环境还没有。
2. **家具交互**：`interact` 已收口传送、商店、楼梯换层和家具使用（`furniture` 是提供方）。
3. **猫娘空间化**：猫娘位置是抽象 location，companion 只做插值跟随；没有寻路、门、楼梯、家具互动点。
4. **城市与内容**：只有两家店和每日库存；没有 NPC、房产、摊位经营、猫娘自主购物，也没有任务/节日/收集。
5. **灵诀实战**：八系环境互动已完成，但没有敌人、HP、伤害数字、状态图标、锁定与弹反；`spells.json` 的 `damage` 尚未被生物消费。
6. **工程与体验债**：`ui.js` 单体化、无建造/家具面板、移动端法术栏拥挤、只有中文、无触屏/手柄、无自动画质与浏览器端到端测试。

## 2. 领域边界

每个分项只有一个权威状态，其他分项通过 API 或事件读写。

- **世界**：`world` 持有世界数据、区域、发现、地形高度；`world3d` 只负责渲染与视觉。
- **角色**：`player` 持有主人位置；`companion` 持有猫娘实际位置与形态；`catgirl` 持有需求、活动、关系。三者不能各自维护一份“猫娘在哪”。
- **家园**：`homestead` 持有 `Property`（packed/site/shellId/rooms/furniture/functional）；`interior` 只负责室内空间运行时；`furniture` 只负责目录、实例、摆放与交互；`three-world` 只把状态渲染出来。
- **城市与经济**：`city` 持有商店与库存；`economy` 持有货币与背包；物品主目录只有一份（`data/economy/items.json`），家具、食物、礼物都从这里取名字和价格。`kind: "furniture"` 的物品不进背包，数量记在 `homestead.property.stock`，由 `economy` 经 `homestead.addStock / takeStock` 改写。
- **交互**：`interact` 负责注册、最近目标、提示、`canUse/use`；渲染层不应再直接判断传送/商店/家具。
- **UI**：UI 只发命令和展示快照，不直接改业务状态。

## 3. 事件与命令约定

事件契约写在 `data/core/events.json`，`tests/frontend.test.mjs` 会扫描 `src/` 里的 `emit` / `on`，未登记的事件直接让测试失败。当前事件：

```text
log / error / resize
mode:changed / title:start / time:jump / season:changed / weather:changed
player:jump / player:dodge / player:broom
spell:select / spell:cast / spell:charged / spell:impact / element:reaction
catgirl:pet / catgirl:feed / catgirl:gift / catgirl:giftBack
catgirl:activity / catgirl:idea / catgirl:ideaAccepted / catgirl:ideaDeclined
catgirl:guide / catgirl:guideArrived / catgirl:homeMoved / catgirl:stage
home:packed / home:unpacked / home:moved / home:entered / home:exited
furniture:placed / furniture:moved / furniture:removed / build:opened / build:closed
furniture:used / furniture:released
teleport:unlock / teleport:use
actor:moved / interact:used / interact:refresh
shop:opened / shop:closed / economy:buy / economy:sell / economy:use / city:restock
flora:felled
bag:opened / bag:closed / journal:opened / journal:closed / settings:opened / settings:closed
world:discovered / world:discoveredAll
```

命令统一走 `G.commands.run(name, payload)`，返回 `{ ok, reason?, data? }`：系统在 `init` 里注册，UI、圆盘和宿主桥只发命令，不直接改业务状态。已注册：

```text
mode.set / save
catgirl.pet / catgirl.request / catgirl.guide
homestead.pack / homestead.unpack
teleport.unlock / teleport.use
economy.buy / economy.sell / economy.use
combat.cast / combat.select
ui.panel
```

宿主专属的 `push_message` 上报留在 `src/plugin/host-bridge.js`，命令处理器只负责游戏内结果。

## 3.1 循环阶段

`loop.js` 每帧顺序为 `fixedUpdate`（1/60 固定步，最多补 5 步）→ `update`（可变步）→ `lateUpdate`（可变步）→ `render`。物理、相机、跟随等需要稳定步长或后置修正的系统应挂到对应阶段。

## 4. 家园子分项

家园是当前最大的空洞，单独展开如下。

| 子项 | 负责什么 | 现有实现 | 状态 | 下一片 |
|---|---|---|---|---|
| H0 地产与搬迁 | `Property`、packed/site/shellId、搬迁事务、回滚 | `homestead.js` 持有 Property（site/floors/furniture/stock），`mutate()` 唯一写入口；`property.js` 规范化与房间查询；`data/home/interior.json` 楼层/房间/初始家具 | 可用 | 搬迁回滚（展开失败时恢复原址） |
| H1 小屋外部 | 外壳、地基、门、篱笆、院子道具、外观变体 | `cabin_shell.glb`、地基、篱笆、长椅、石灯、木桶、草地清理 | 基础可用 | 门交互 + 院子套件 |
| H2 室内空间 | 1F/2F、楼梯、阳台、室内外连接、室内光照/环境声 | `interior.js`（`locate`/`toLocal`/`toWorld`/`stairPoint`/楼梯口 E 换层）+ `cabin-shell.js` 按层合并 + `cutaway-view.js`（剖面隐藏、镜头限位、20 m 裁剪与 18 m 雾墙） | 可用 | H6 室内光照与环境声 |
| H3 家具目录 | id、模型、尺寸、footprint、变体、分类、价格 | `data/home/furniture.json` 16 条，16 个 GLB 与 manifest 登记，`test:furniture` 校验尺寸/三角面 | 已完成 | H4 摆放与家具库存 |
| H4 摆放与收起 | ghost、网格、旋转、贴墙、碰撞、收回库存、撤销 | `src/furniture/`：摆放模式、`layout.js` 校验与贴墙、`home:furniture` 碰撞、`furniture-view.js` 显示与预览、Z 撤销、整房复位 | 可用 v1 | 多选、拖拽连续摆放 |
| H5 家具交互 | anchor、提示、使用状态、预约、猫娘自主使用、共同活动 | `furniture/use.js`：使用位、运行时预约、主人 E 使用 / 起身、猫娘活动按 `use` 预约并走到使用位、主人躺床 / 坐沙发 / 吃饭 / 做饭时猫娘同用，共同时光加心情和亲密；一起做饭出 `duo_meal` | 可用 v1 | 泡澡对主人的效果 |
| H6 室内环境 | 室内灯、窗光、环境声、天气屏蔽、阳台室外感 | 落地灯 / 床头灯在黄昏和夜里点亮（固定 2 盏点光源池，只照当前显示楼层）；屋里户外环境声压低、雨声保留（阳台算户外）；天黑后有人在家时窗户透出暖光；夜里躺床 3 秒睡到 6:30；按房间贴壁纸（`furniture/wallpaper.js` + `render/wallpaper-view.js`，杂货店卖 6 款） | 可用 v2 | 窗光、室内专用环境声 |
| H7 建造与扩展 | 模块化墙/地板/屋顶/门窗/露台/围栏、耕地、泳池、储物 | `build.js` 骨架、`parts.json` 4 条；耕地 v1：`src/farm/`、`data/home/yard.json`、`data/home/crops.json`、`farm-view.js`（见 18 号）；野外采集 v1：`src/gather/`、`data/world/gather.json`、`gather-view.js`（见 19 号），给耕地供种子和材料 | 耕地、采集可用 v1，其余骨架 | 材料暂无耕地用途；其余 v0.2 再开 |

室内按现有小屋模型组织：1F 主厅、2F 起居/卧室、楼梯、2F 滑门与阳台。家具按 `floorId + roomId` 记录，阳台家具标记为 `outdoor`。

## 5. 四个结构性卡点

1. ~~**角色位置不统一**~~（已解决，见 17 号 C-ACTOR）：`catgirl` 只产生意图 `intent()`，`companion` 是猫娘位置的唯一写入者，所有读取走 `src/core/actors.js` 的 `getActor()`；空间、楼层、房间由位置推算（`interior.locate`），不另存。
2. ~~**交互散在渲染层**~~（已解决，见 17 号 C-INTERACT）：传送、商店与楼梯口均通过 `interactables(G)` 注册进 `interact`，渲染层不再判断交互。
3. ~~**家的状态没有单一权威**~~（已解决，见 17 号 C-HOME）：`homestead` 持有并持久化唯一 `Property`，`interior` 只读 `Property` 并推算室内位置，不存档。
4. **UI 单体化**：`ui.js` 继续加建造/家具面板会失控，应拆成 HUD、圆盘、手记、行囊、商店、设置、建造、家具等 panel。

## 6. 建议顺序

| 阶段 | 先做什么 | 产出 | 依赖 |
|---|---|---|---|
| 1 | 定 Actor / Interact / Home 三份契约 | 位置、交互、家产状态统一（见 17） | 无 |
| 2 | 收口 Interact | 传送/商店/门/家具统一提示与 `canUse/use` | Actor |
| 3 | 做 H2.1 两层室内壳 | 能进 1F/2F/阳台 | Home 契约 |
| 4 | 做 H3/H4 家具目录与摆放 | 家具能摆、收、存 | 室内壳 |
| 5 | 做 H5.1 床 | 第一条家具交互闭环 | 家具 + 猫娘 |
| 6 | 扩 H5 餐桌/沙发/电视/灶台/浴缸 | 共同活动 | H5.1 |
| 7 | 城市/经济接家具购买与房产 | 家具来源、房产 | 家具目录 |
| 8 | 关系/手记结构化 + 内容扩充 | 长期游玩 | 以上 |

## 7. 切片文档模板

每个切片按同一格式写，避免边写边改：

```text
Slice ID：
玩家能看到的结果：
权威状态归谁：
对外 API / 事件：
UI / 3D 表现：
存档字段：
验收步骤：
明确不做：
```

## 8. 维护规则

- 新增大分项必须同时更新本文件与 `06-TECH-ARCHITECTURE.md`。
- 新增跨系统事件必须写进第 3 节。
- 家原子项的边界变化必须回写第 4 节。
- 每个切片完成时补“切片文档”，并在此登记状态。

### 生活事件与恢复边界

`economy.remember` 将付款、售罄、库存、入袋、工资、小费和退款写进存档最近 12 条；`src/plugin/life-diary.js` 通过现有事件队列送到 `backend/life_diary.py`，按会话去重保留 40 条。该路径不注入对话；独立网页不依赖宿主。手动导入、第二档和恢复入口在设置，由 `src/core/save-transfer.js` 校验。天气、瞄准与尾涡分别由 `world-weather.js`、`magic-aim.js`、`broom-vortex.js` 负责。
