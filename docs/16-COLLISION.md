# 16 · 模型边界与实体化

本文件记录“模型看起来在哪、物理上挡在哪”的统一规则。目标不是给每个三角面做碰撞，而是让每个摆放出来的模型都有可解释、可调、可随搬迁更新的碰撞代理。

**当前状态（2026-12-09）**：玩家、参考世界静态物、小屋与院子道具已经接入；家具动态碰撞还没有对象可接，等 H4 家具实例落地后再调用 `collision.addModel()` / `group.setItems()`。

## 1. 参考项目的结论

参考项目不把 GLB 包围盒当碰撞体：

- 建筑 builder 直接返回 `walls / floors / pads` 三组局部坐标记录，`Site.building()` 换算成世界坐标后注册盒碰撞体和平台。
- 每栋房子物理上是一个实心盒；门是装饰，参考项目没有真正可进入的室内。
- 屋顶用若干阶梯平台近似，墙碰撞体标 `eave`，可爬但顶面不能站。
- 地基采样 9 个点取最高处，低处补石基座。
- 道具在目录里写 `shape`（box/cylinder/sphere/hull）和 `shrink`，默认碰撞体比视觉小 6%。
- 树干用圆柱，岩石用球/圆柱；建筑和树不做三角网格碰撞。
- 静态碰撞体是 append-only 数组，按网格分桶，新增逐帧镜像；不是每帧遍历全场景。

## 2. Nekotabi 的实现

新增 `src/physics/collision.js`，注册为 `collision` 系统，位于 `world` 之后、`player` 之前。

它提供：

```text
addCollider({ box, x, z, hw, hd, rot, y0, y1 })
addCollider({ x, z, r, y0, y1 })
addPlatform({ box, x, z, hw, hd, rot, top, thick })
resolve(pos, radius, height)
groundAt(x, z, y, step)
ceilingAt(x, z, y)
collidersNear(x, z, r, fn)
group(id) → setItems / setTransform / clear
addModel(modelId, x, y, z, scale, rot)
```

- 盒和圆柱碰撞体按 8 m 网格分桶；平台单独分桶。
- `resolve()` 先解参考世界碰撞，再解 Nekotabi 自己的模型；两套坐标一致。
- `groundAt()` 取参考世界地面/平台与 Nekotabi 平台的最高可站立面。
- 平台有 `thick`，下方可通过；`ceilingAt()` 给后续跳跃/飞行使用。
- 碰撞体可随时设 `.dead = true` 移除。

## 3. 模型碰撞规格

`data/physics/model-colliders.json` 为每个模型 id 写一条规则：

```json
{
  "tree_pine_1": { "shape": "cylinder", "radius": 0.42, "height": 7.2 },
  "bld_house_fantasy": { "shape": "box" },
  "bld_dock": { "shape": "platform", "top": 0.36, "thick": 0.3 },
  "bld_gazebo": { "shape": "posts", "radius": 0.22, "height": 3.5 },
  "plant_flower_2": { "shape": "none" }
}
```

- `box` 使用 `assets/manifest.json` 的 `size` 和摆放时的 `scale`。
- `cylinder` 用于树干、石灯、桶、井。
- `platform` 用于码头等可站立面。
- `posts` 用于凉亭，只挡四根柱，不封住中间。
- `none` 用于花、草、扫帚、猫与猫娘等不该挡路的模型。
- `compound` 保留给小屋这类需要按部件生成碰撞体的模型。

`addClone()` 在摆放模型时自动读取规格并注册；小屋、家具等会随家搬迁的模型通过 `collision.group()` 统一重建。

## 4. 小屋的自动碰撞

`prepareCabinShell()` 在合并网格前读取原始节点名，按类别生成局部碰撞体：

| 节点 | 碰撞 |
|---|---|
| `SM_Floor_1F` / `SM_Floor_2F` | 平台 |
| `SM_Balcony_Floor` / `SM_Balcony_TileFloor` | 平台 |
| `SM_Stair_00…11` | 12 级台阶平台 |
| `SM_EntryStep_*` | 门前台阶平台 |
| `SM_Wall_*` / `SM_Part_*` | 盒碰撞体 |
| `SM_Win_*_Glass` / `SM_BackWin*_Glass` | 窗面盒碰撞体 |
| `SM_GlassRail_*` | 阳台栏板盒碰撞体 |
| `SM_PorchColumn_*` | 圆柱 |
| `SM_Chimney` / `SM_RoofPanel_*` | 盒碰撞体 |
| `SM_Foundation` | 盒碰撞体 |
| `SM_Ground` | 跳过 |

前后门开口由原始墙段自然保留；前门中心可通行，墙段会挡住。小屋当前生成约 110 个局部碰撞体，其中约 21 个平台。`home:cabin` 和 `home:props` 两个分组跟随小屋的 `site` 与地基高度移动；打包时清空，展开时重建。

## 5. 参考世界

参考模式不再另造一套世界碰撞：

- `G.world3d.ref.G.world` 提供约 69,000 个静态碰撞体和 3,400 个平台。
- `collision.resolve()` 直接调用参考 `resolveCollisions()`，所以原版树木、岩石、城镇建筑都能挡住玩家。
- `groundAt()` 使用参考地形与平台，再叠加小屋自己的地板和楼梯。
- 轻量地图 `?world=flat` 下没有参考世界，使用 Nekotabi 自己注册的地面、树木、房屋和地标。

## 6. 玩家接入

`player.update()`：

- 移动后先 `collision.resolve(pos, 0.35, 1.6)`，再取地面。
- 走路时使用 `collision.groundAt(x, z, y + 0.75, 0.7)`，可以上台阶、进小屋、走上阳台。
- 从高台边缘走出时，落差超过 0.65 m 会进入下落，不再瞬移贴地。
- 飞行时使用 `collision.groundAt(x, z, y, 0.25)`，会停在屋顶、二楼地板和码头面上，不会穿下去。
- 参考世界与自家模型的碰撞都会参与，所以两套世界不会互相穿透。

## 7. 已知边界

- 斜坡屋顶用轴对齐盒近似，屋檐会有少量不可见体积。
- 后门在当前模型中由一整段实心墙覆盖，暂不可通行；前门可通行。
- 屋内隔墙按模型中的 `SM_Part_*` 生成，房间功能划分仍由室内系统决定。
- 家具动态摆放后的碰撞由家具系统调用 `collision.addModel()` 或 `group.setItems()`；当前只覆盖已摆放的小屋、院子道具、商店、城镇、地标和植被。
- 参考世界碰撞量很大，查询走参考项目的网格；不要把 69,000 条逐帧复制进 Nekotabi 自己的数组。

## 8. 验收

- 玩家不能穿过小屋外墙、树干、摊位、房屋和地标。
- 前门中心可进入，门口两侧墙面会挡住。
- 1F、2F、阳台和 12 级楼梯的 `groundAt` 高度正确。
- 打包小屋后 `home:cabin` / `home:props` 碰撞清空；新地点展开后重建。
- 参考模式 `refWorld()` 非空，并参与 `resolve/groundAt`。
- 轻量地图下植被、城镇、地标都有碰撞；花、草不挡路。
- 无头运行时无碰撞相关报错。
