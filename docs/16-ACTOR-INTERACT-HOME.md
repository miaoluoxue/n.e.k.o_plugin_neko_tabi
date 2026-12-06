# 16 · Actor / Interact / Home 契约

本文落实 `14-SYSTEM-MAP.md` 第 5 节的三个结构性卡点和第 6 节的阶段 1。三份契约定好之后，室内（H2）、家具（H3–H5）、交互收口才在同一套结构上开发。实现与本文冲突时，先改本文。

每份契约按 `14-SYSTEM-MAP.md` 第 7 节的切片模板写。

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
- `interior` 只提供室内空间的几何查询（碰撞、地面高度、楼层），不保存任何角色位置。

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

**兼容约定**（降低改动面）：

- `player.pos` / `companion.pos` **继续表示世界坐标**，现有渲染、小地图、尾迹、跟随代码不用改。
- 角色在室内时：`pos` 停在门口锚点（小屋 `site` + `doorTrigger`），室内坐标放在 `actor.local = { floor, x, y, z }`；`actor.space` 决定哪一份是活的。
- 新代码一律通过 `getActor(G, id)` 读取，不直接拼 `pos` 和 `local`。

**对外 API**（新增 `src/core/actors.js`，纯函数）：

```text
getActor(G, id) -> Actor            // 当前快照
sameSpace(a, b) -> bool             // space 与 floor 都相同
distance(a, b) -> number            // 不同空间或楼层返回 Infinity
```

**事件**：

```text
actor:moved     { id, space, floor }   // 仅空间或楼层变化时发，不每帧发
home:entered    { id }                 // 某角色进入小屋室内
home:exited     { id }
```

**存档字段**（v3，见 C 部分迁移）：

```text
owner:     { x, y, z, yaw, flying, space, local: null | { floor, x, y, z } }
companion: { form, command, space, local: null | { floor, x, y, z } }
catgirl:   不再保存位置；location 保留，作为意图的来源
```

**验收步骤**：

1. 全仓搜索：除 `companion` 外，没有代码写猫娘位置；`catgirl.position()` 已删除或只剩转调 `intent()` 的兼容壳并标注弃用。
2. 观察模式与化身模式来回切换 10 次，猫娘位置连续、不跳。
3. 存档 → 刷新 → 读档后，主人和猫娘的 `space`、`floor`、坐标与存档前一致（加 `frontend.test.mjs` 往返测试）。
4. 现有 33+ 条前端测试全部通过，其中“猫娘与世界共用地点锚点”“带路回家”两条必须保持。

**明确不做**：寻路（室外仍按现有插值，室内跨楼层先直接落位）；多猫娘；NPC 位置。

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
| `homestead`（下一片） | 小屋门，`use` 进屋 | 2.6 | 30 | 新增 |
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
| 室内空间运行时（几何、碰撞、地面高度、楼层判断、进出门切场景） | `interior` | 只读 `Property`，不存档 |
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
  floors: [{ id: '1F', y: 0 }, { id: '2F', y: 2.7 }],     // 来自 data/home/interior.json
  furniture: [FurnitureInstance],
  stock: { [furnitureId]: count },
  functional: [],                                          // H7 预留
  updatedAt: number,
}

FurnitureInstance {
  uid: string,            // 'f12'
  id: string,             // 目录 id，引用 data/home/furniture.json
  floorId: '1F' | '2F',
  roomId: string | null,  // 摆放时按位置推算并写入
  x, z, yaw,              // 室内坐标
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
furniture.catalog / furniture.entry(id)
furniture.canPlace(item) -> { ok, reason, other? }
furniture.place(id, at) / furniture.move(uid, at) / furniture.pickup(uid)
furniture.use(uid, slot, actorId) / furniture.release(actorId)
furniture.findUse(type, actorId, near, prefer?) -> { uid, slot } | null
interior.enter(actorId) / interior.exit(actorId)
```

**事件**（`14-SYSTEM-MAP.md` 第 3 节命名）：

```text
home:packed / home:unpacked / home:moved
home:entered / home:exited
furniture:placed / furniture:removed / furniture:moved
furniture:used / furniture:released
```

> 迁移注意：`src/audio/audio.js` 目前监听 `homestead:packed` / `homestead:unpacked`。改名的那个 PR 必须同时更新音频映射，或者在一个版本内同时发新旧两个名字，不能让音效静默失效。

**命令**（宿主桥 / UI）：`homestead.pack`、`homestead.unpack`、`home.enter`、`home.exit`、`furniture.place`、`furniture.pickup`、`furniture.move`。

**存档字段**（save v3）：

```text
version: 3
homestead: Property          // 替换现在的 { packed, site, shellId }
owner / companion: 见 A 部分
```

`migrate()` 从 v2 升 v3：

1. `homestead.{packed, site, shellId}` 原样搬进 `Property`。
2. `furniture` 为空时写入**初始家具**（生活必需品，见下方“已确认”第 3 条），`stock` 写入开发期库存。
3. `owner.space = 'world'`、`local = null`；`companion` 同理。
4. v2 存档读入后立刻能玩，旧字段不丢；补“v2 → v3 → 存档 → 读档”往返测试。

**验收步骤**：

1. 全仓只有 `homestead` 写 `Property`；`interior.js` 里不再有 `furniture` 数组。
2. 打包 → 搬到别处展开后，家具、库存原样还在（H0 验收）。
3. v2 存档迁移测试、v3 往返测试通过。
4. 改名事件后，打包/展开音效照常。

**明确不做**：多处房产、城市房产购买（阶段 7）；模块化外观（H7）。

---

## 已确认（2026-12-06）

1. **进门方式**：进门切到独立的室内场景。切换时用现有过场图 `assets/ui/transition-enter.png` / `transition-exit.png` 遮住加载，不额外做载入页。
2. **楼层**：两层（F1 / F2），布局以 `cabin_shell.glb`（沫儿的小屋）为准；室内尺寸、楼梯、阳台都按该模型实测。代码里的楼层 id 用 `1F` / `2F`。
3. **初始家具**：开局给齐正常生活需要的家具，摆在默认位置，主人可以随意移动或收起；其余家具进库存（之后从商店来），放不放、放哪由主人决定。
   - 开局摆好（生活必需）：床、衣柜、灶台、餐桌、椅子 ×2、浴缸、落地灯。
   - 进库存由主人决定：沙发、茶几、电视柜、书架、书桌、床头柜、地毯、盆栽、猫窝。
4. **房间划分**：要。按上文 `hall / kitchen / lounge / bedroom / balcony`。
5. **剧情钩子**：放到后期。现在只保证 `home:*` / `furniture:*` 事件照规范发出，剧情以后再接。
6. **事件改名**（作者未特别要求，按默认）：一次性把 `homestead:*` 改成 `home:*`，在同一个 PR 里同步更新 `src/audio/audio.js` 的监听，不做双发。
