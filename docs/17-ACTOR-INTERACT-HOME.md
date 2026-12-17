# 17 · Actor / Interact / Home 契约

本文落实 `14-SYSTEM-MAP.md` 第 5 节的三个结构性卡点和第 6 节的阶段 1。三份契约定好之后，室内（H2）、家具（H3–H5）、交互收口才在同一套结构上开发。实现与本文冲突时，先改本文。

每份契约按 `14-SYSTEM-MAP.md` 第 7 节的切片模板写。

**当前状态（2026-12-18）**：Actor 的单一位置权威、`getActor` 读取、空间/楼层推算、`interact` 注册与目标查询、`homestead` 持有唯一 `Property` 均已落地；室内房间、家具摆放/使用及碰撞按本契约工作。该文件其余章节保留接口设计、历史迁移背景和验收要求；当前存档 schema 是 v4，主 localStorage key 仍为 `nekotabi.save.v3`。

---

## A. Actor 契约：角色位置只有一份

**Slice ID**：C-ACTOR

**玩家能看到的结果**：没有新玩法。猫娘不再出现“观察时在 A、跟随时在 B”的跳变；进屋、出门、跨楼层后，主人和猫娘的位置都能正确保存和恢复。

**权威状态归谁**：

| 角色 | 位置权威 | 只读使用者 |
|---|---|---|
| 主人 `owner` | `player` | `world3d`、`interact`、`companion`、`ui/minimap` |
| 猫娘 `catgirl` | `companion` | `world3d`、`interact`、`catgirl`、`ui` |

- `catgirl` **不再持有位置**，只持有意图（想去哪、想用什么）。现有 `catgirl.position()` 改为 `catgirl.intent()`，由 `companion` 把意图解析成目标点并移动。
- `interior` 只提供“这个位置在不在屋里、在几楼、哪个房间”的判断（`locate`），不保存任何角色位置。碰撞和地面高度统一用 `collision`（见 `16-COLLISION.md`）。

**数据结构**：

```text
Actor {
  id: 'owner' | 'catgirl',
  space: 'world' | 'home',          // 所在空间
  floor: null | '1F' | '2F',        // 仅 space='home'
  room: null | string,              // 仅 space='home'，由位置推算，只读
  x, y, z, yaw,                     // 当前空间内的坐标
  pose: 'stand' | 'walk' | 'sit' | 'lie' | 'curl' | 'fly',
  using: null | { uid, slot },      // 正在用的家具
  form?: 'normal' | 'qpet',         // 仅猫娘
}

CatgirlIntent {
  kind: 'location' | 'use' | 'follow' | 'trip',
  location?: string,                // 'meadow' / 'lake' / 'shop' / 'yard' …
  use?: string,                     // 'sleep' / 'eat' / 'sit' …（家具使用类型）
  prefer?: string,                  // 优先家具 id
  trip?: { x, z, phase },           // 带路
}
```

**空间与楼层由位置推算**（小屋在大世界里原地可进入，见 C 部分）：

- `player.pos` / `companion.pos` **永远是世界坐标**，在屋里也一样；不另存室内坐标。
- `space`、`floor`、`room` 不存档、不手动设置，由 `getActor()` 调用 `G.interior.locate(x, y, z)` 推算：落在小屋占地内且小屋已展开时为 `'home'`，楼层按高度判断，房间按小屋局部坐标查表。没有 `interior` 或小屋打包时一律为 `'world'`。
- 需要小屋局部坐标的地方（家具摆放、房间判断）用 `interior.toLocal(x, z)` / `toWorld(lx, lz)` 换算，基准是 `homestead.property.site`。
- 新代码一律通过 `getActor(G, id)` 读取。

**对外 API**（新增 `src/core/actors.js`，纯函数）：

```text
getActor(G, id) -> Actor            // 当前快照
sameSpace(a, b) -> bool             // space 与 floor 都相同
distance(a, b) -> number            // 不同空间或楼层返回 Infinity
```

**事件**：

```text
actor:moved     { id, space, floor }   // 推算出的空间或楼层变化时发，不每帧发
home:entered    { id }                 // 某角色进入小屋（space 由 world 变 home）
home:exited     { id }
```

**存档字段**（v3，见 C 部分迁移）：

```text
owner:     { x, y, z, yaw, flying }        // 不变；space/floor 读档后由位置推算
companion: { form, command, x, y, z }      // 新增：保存猫娘实际位置，读档不跳
catgirl:   不再保存位置；location 保留，作为意图的来源
```

**验收步骤**：

1. 全仓搜索：除 `companion` 外，没有代码写猫娘位置；`catgirl.position()` 已删除或只剩转调 `intent()` 的兼容壳并标注弃用。
2. 观察模式与化身模式来回切换 10 次，猫娘位置连续、不跳。
3. 存档 → 刷新 → 读档后，主人和猫娘的坐标与存档前一致，推算出的 `space`、`floor` 也一致（加 `frontend.test.mjs` 往返测试）。
4. 现有 33+ 条前端测试全部通过，其中“猫娘与世界共用地点锚点”“带路回家”两条必须保持。

**明确不做**：寻路（室外仍按现有插值；猫娘在屋内的移动与跨楼层由 T04 处理）；多猫娘；NPC 位置。

---

## B. Interact 契约：交互只有一套

**Slice ID**：C-INTERACT

**玩家能看到的结果**：传送法阵、商店的提示和按 E 的行为与现在完全一致（零回归）；之后加门、家具、灯时提示样式统一，不会两个提示打架。

**权威状态归谁**：`interact` 系统持有可交互物注册表、当前目标和提示文案。`world3d` 只把 `G.interact.prompt` 画出来（实际由 `ui.js` 显示），**不再判断传送、商店、门、家具**。

**数据结构**：

```text
Interactable {
  id: string,                        // 全局唯一，如 'teleport:home_gate'、'shop:lantern_grocer'、'home:door'
  kind: 'teleport' | 'shop' | 'door' | 'furniture' | 'light' | string,
  where(G) -> { space, floor, x, z },  // 每次查询时取，支持会移动的东西（如随小屋走的 home_gate）
  radius: number,                     // 触发半径（m）
  priority: number,                   // 同时命中时大者优先，再比距离
  modes?: ['avatar'],                 // 默认只在化身模式生效
  label(G, actor) -> { key, params }, // locale key，不写死文案
  canUse(G, actor) -> { ok, reasonKey?, params? },
  use(G, actor) -> any,
}
```

**对外 API**：

```text
interact.register(item) -> unregister()
interact.query(G, actor) -> Interactable | null   // 同空间同楼层、半径内、priority 最高、再最近
interact.update(G)                                 // 每帧：算当前目标、写 prompt、处理按 E
interact.prompt  -> string | null                  // 已经过 G.t() 的最终文案
interact.target  -> Interactable | null
```

- 按 E 时：`canUse` 通过则 `use`；不通过则写一条 `reasonKey` 日志（1 秒内不重复）。
- 没有目标时按 E：保留现有“在家附近按 E 显示到家了”的行为，作为 `interact` 的空目标兜底。
- 门控与现在一致：非化身模式、标题页、商店、行囊、设置、手记、圆盘打开时，不出提示、不响应。

**提供方注册（各自的系统负责注册，`interact` 不认识业务）**：

| 提供方 | 注册内容 | radius | priority | 现有行为对照 |
|---|---|---|---|---|
| `teleport` | 每个法阵节点；未解锁时 label 为“点亮”，已解锁为“传送” | 6 | 10 | `three-world.updateInteraction` 的传送分支 |
| `city` | 每个商店；营业时 use 开店，打烊时 canUse 返回 `log.shopClosed` | 5 | 10 | 商店分支 |
| `interior`（T04） | 楼梯口，`use` 切到另一层（上楼 / 下楼）；前门可直接走进，不需要交互 | 1.2 | 30 | 新增 |
| `furniture`（H5） | 每个家具使用点、灯开关 | 1.0 | 20 | 新增 |

同一位置附近传送优先于商店的现状要保持：两者 priority 相同，按距离比；如果测试发现回归，把 teleport 调到 11。

**事件**：

```text
interact:used { id, kind }      // 提供方原有事件（teleport:use、shop:opened…）照发，音频不用改
```

**UI / 3D 表现**：`ui.js` 改读 `G.interact?.prompt`；`world3d.prompt` 删除或保留一版作为指向 `G.interact.prompt` 的只读别名。

**存档字段**：无。

**验收步骤**：

1. `three-world.js` 里不再出现 `teleport`、`shops`、`isOpen` 的交互判断（`updateInteraction` 删除或只剩空壳）。
2. 传送：未解锁时提示“按 E 点亮法阵：X”，按 E 点亮；已解锁时提示“按 E 传送到 X”，按 E 传送。
3. 商店：营业时提示“按 E 逛 X”并打开商店；打烊时提示“X 收摊了”，按 E 写打烊日志。
4. 打开任意面板或切到观察模式时，提示消失、E 无反应。
5. 新增 `frontend.test.mjs` 用例：query 的空间/楼层过滤、priority、距离、门控、canUse 失败分支。
6. 音频相关测试与听感不变（`teleport:use`、`shop:opened` 照发）。

**明确不做**：门和家具的注册（属于后续切片）；手柄/触屏；交互动画。

---

## C. Home 契约：家的状态只有一处

**Slice ID**：C-HOME

**玩家能看到的结果**：本契约本身没有新玩法；它决定之后“进屋、摆家具、用家具、搬家后家具跟着走”存在哪、谁能改。

**权威状态归谁**：

| 状态 | 归谁 | 说明 |
|---|---|---|
| `Property`（打包、选址、外壳、楼层、房间、家具实例、家具库存、功能件） | `homestead` | 唯一持久化来源 |
| 室内运行时（`locate` 判断在屋里/楼层/房间、局部坐标换算、娃娃屋视角、当前显示楼层、楼梯口切层、进屋后的渲染范围） | `interior` | 只读 `Property`，不存档 |
| 小屋与家具的碰撞 | `collision`（`home:cabin`、`home:props`，家具新增 `home:furniture` 分组） | 由 `homestead` / `furniture` 在变化时重建 |
| 家具目录、摆放、收起、校验、使用与预约 | `furniture`（新增 `src/furniture/`） | 通过 `homestead` 的 API 改 `Property` |
| 外观与室内渲染 | `world3d`（含室内视图） | 只读 |

**数据结构**：

```text
Property {
  id: 'cabin',
  kind: 'cabin',
  packed: bool,
  site: { x, z, yaw },
  shellId: 'starter',
  floors: [{ id: '1F', y: 0.57 }, { id: '2F', y: 3.27 }], // 小屋局部高度（地板顶面），来自 data/home/interior.json（按 cabin_shell.glb 实测）
  furniture: [FurnitureInstance],
  stock: { [furnitureId | wallpaperId]: count },
  wallpaper: { [roomId]: wallpaperId },                    // 室内房间的壁纸，见 04-HOME-BUILD.md「壁纸」
  functional: [],                                          // H7 预留
  farm: [FarmPlot],                                        // 院子耕地，见 18-YARD-FARM.md；缺省 []
  updatedAt: number,
}

FurnitureInstance {
  uid: string,            // 'f12'
  id: string,             // 目录 id，引用 data/home/furniture.json
  floorId: '1F' | '2F',
  roomId: string | null,  // 摆放时按位置推算并写入
  x, z, yaw,              // 小屋局部坐标（原点为小屋中心，+Z 为正门方向）
  outdoor: bool,          // 摆在阳台为 true
}
```

**房间**（`data/home/interior.json` 的 `rooms`，按 `14-SYSTEM-MAP.md` 第 4 节组织）：

| roomId | 楼层 | 说明 |
|---|---|---|
| `hall` | 1F | 主厅（含客厅、餐区） |
| `kitchen` | 1F | 后侧厨房角 |
| `lounge` | 2F | 起居 |
| `bedroom` | 2F | 卧室 |
| `balcony` | 2F | 阳台，`outdoor: true` |

**对外 API**：

```text
homestead.property                     // 只读引用；外部不得直接改
homestead.mutate(fn, reason)           // 唯一写入口：fn 改草稿，成功后 updatedAt++、发事件、触发存档
furniture.catalog / furniture.entry(id)         // 摆放规格；名字价格从 city.item(id) 取（物品主目录只有一份）
furniture.canPlace(G, item) -> { ok, reason, other? }   // reason: outside / wall / stairs / door / overlap
furniture.place(G, id, at) / furniture.move(G, uid, at) / furniture.pickup(G, uid)   // T05 已实现
furniture.openBuild(G, id?) / furniture.closeBuild(G)   // 摆放模式；命令 furniture.build
homestead.stockCount(id) / addStock(G, id, n) / takeStock(G, id, n)   // 家具库存，经 mutate 写入
furniture.use(G, uid, slot, actorId, reason?) / furniture.release(G, actorId)   // T06 已实现，预约不存档
furniture.findUse(G, type, actorId, near, prefer?) -> { uid, slot } | null
furniture.claim(G, actorId, type, near?, prefer?, reason?) / furniture.slotPoint(G, uid, slot, out?)
interior.locate(x, y, z) -> { space, floor, room }
interior.toLocal(x, z, out?) / interior.toWorld(lx, lz, out?)
interior.showFloor(floorId)            // 娃娃屋当前显示楼层
interior.setBase(y)                    // 小屋地基世界高度
interior.stairPoint(floorId, out?)     // 该层楼梯口世界坐标 { x, y, z, yaw }
interior.cutaway                       // { active, floor } 只读
interior.interactables(G)
```

**事件**（`14-SYSTEM-MAP.md` 第 3 节命名）：

```text
home:packed / home:unpacked / home:moved
home:entered / home:exited
furniture:placed / furniture:removed / furniture:moved
furniture:used / furniture:released
build:opened / build:closed
```

> 已完成（T03）：`homestead:*` 一次性改为 `home:*`，`src/audio/audio.js` 同步更新，测试检查音频不再监听旧名。`home:moved` 只在展开到新地点时发，先于 `home:unpacked`。

**命令**（宿主桥 / UI）：`homestead.pack`、`homestead.unpack`、`home.enter`、`home.exit`、`furniture.place`、`furniture.pickup`、`furniture.move`。

**存档字段**（`main` 上 `VERSION` 已是 3，本契约的变更做成 **v4**）：

```text
version: 4
homestead: Property          // 替换现在的 { packed, site, shellId }
owner / companion: 见 A 部分
```

`migrate()` 从 v3 升 v4：

1. `homestead.{packed, site, shellId}` 原样搬进 `Property`。
2. `furniture` 为空时写入**初始家具**（生活必需品，见下方“已确认”第 3 条），`stock` 写入开发期库存。
3. `owner`、`companion` 字段不变（空间由位置推算）。
4. v3 存档读入后立刻能玩，旧字段不丢；补“v3 → v4 → 存档 → 读档”往返测试。

**室内呈现：原地娃娃屋**（沫儿方案）

- 小屋留在大世界里，不切场景。窗外、阳台外看到的就是小屋所在位置的真实世界，雨、萤火、日落同步。
- 主人进入小屋（`space` 变为 `'home'`）后：
  - 拿掉屋顶和当前楼层以上的部分，镜头斜着俯视当前楼层；
  - 挡视线的前墙变透明或半透明；
  - 只显示当前楼层。当前楼层默认跟随角色高度；楼梯口注册一个 `interact` 项（“按 E 上楼 / 下楼”），按 E 直接切到另一层的楼梯口。
- 进屋后把可视范围收到小屋周围 15–20 m，边缘用雾柔化；出门恢复。具体参数以 S1 性能探针报告为准。
- 小屋模型目前在加载时按材质合并成 16 块。要单独隐藏屋顶和楼层，`prepareCabinShell()` 需要改为按“屋顶 / 2F / 1F / 四面外墙”分组合并。

**验收步骤**：

1. 全仓只有 `homestead` 写 `Property`；`interior.js` 里不再有 `furniture` 数组。
2. 打包 → 搬到别处展开后，家具、库存原样还在（H0 验收）。
3. v3 → v4 迁移测试、v4 往返测试通过。
4. 改名事件后，打包/展开音效照常。

**明确不做**：多处房产、城市房产购买（阶段 7）；模块化外观（H7）。

---

## 已确认（2026-12-06）

1. **进门方式**（2026-12-08 修订，按沫儿方案）：小屋**原地**可进入，不切场景；进屋后切成娃娃屋视角并收窄渲染范围（见 C 部分“室内呈现”）。进出门暂定用很短的淡入淡出；过场图 `transition-enter.png` / `transition-exit.png` 是否用在这里待定。
2. **楼层**：两层（F1 / F2），以 `cabin_shell.glb` 为准；楼梯口按 E 切层，只显示当前层。代码里的楼层 id 用 `1F` / `2F`。
3. **初始家具**：开局给齐正常生活需要的家具，摆在默认位置，主人可以随意移动或收起；其余家具进库存（之后从商店来），放不放、放哪由主人决定。
   - 开局摆好（生活必需）：床、衣柜、灶台、餐桌、椅子 ×2、浴缸、落地灯。
   - 进库存由主人决定：沙发、茶几、电视柜、书架、书桌、床头柜、地毯、盆栽、猫窝。
4. **房间划分**：要。按上文 `hall / kitchen / lounge / bedroom / balcony`。
5. **剧情钩子**：放到后期。现在只保证 `home:*` / `furniture:*` 事件照规范发出，剧情以后再接。
6. **事件改名**（作者未特别要求，按默认）：一次性把 `homestead:*` 改成 `home:*`，在同一个 PR 里同步更新 `src/audio/audio.js` 的监听，不做双发。
