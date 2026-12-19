# 06 · 技术架构

## 1. 底座决定

- 新项目 **Nekotabi** 是独立的 N.E.K.O 插件仓库。
- 世界、地形、天空、水面、植被、飞行、魔法、尾迹粒子、存档与验收工具，以 `majo-no-tabitabi` 2.1.0（MIT）为参考；代码按本项目结构重写或移植，保留 MIT 声明。
- `neko_cabinworld` 是项目所有者自有的旧插件，只作为插件写法参考（`plugin.toml`、`/runs`、Python 状态机、每用户存档、面板权限），不作为底座。
- 旧 `neko_world` 不再使用代码结构，只保留房屋交互/家具合并/接触阴影和飞行手感的设计参考。

参考项目（仓库外，只读；本地路径由环境决定，不写进代码或文档）：

- `majo-no-tabitabi-main`（`majo-no-tabitabi` 2.1.0）
- `neko_cabinworld`

### 1.1 参考世界渲染层

大世界整层接入参考项目的天空、地形、水面、植被与程序化城镇，不再自己重绘大地图。参考模块由 esbuild 打成浏览器包 `vendor/majo-world/core.js`（`skySystem`、`terrainSystem`、`floraSystem`、`structuresSystem`、`world` 与参考项目自带的 `G`），Three.js 与 addons 由页面 import map 解析，许可证仍为 MIT。

参考 bundle 的 `assets/_terrain_cache/neko.gz` 是未注入 Nekotabi 地形场时的 majo 参考高度缓存（2560 × 2560 RGBA half-float，高度/道路/河流通道）。游戏启动时读取 `data/world/realms.i16` 并注入 `R.realmField`，renderer 用这个共享场烘焙自身地形纹理，不以 `neko.gz` 覆盖默认四境主地图。后处理所需 Three.js addons 一并放进 `vendor/three/addons/`。

`ref-world.html` + `src/ref-world/main.js` 是独立验证页：只初始化参考世界层，提供环绕相机、加载状态与区域/日照信息，用来先确认地形、天空、水面、植被与建筑都能正常渲染。游戏自身的猫娘、UI、商店、小屋和插件后端仍由 `src/` 与 `backend/` 负责；两套 `G` 通过适配层对接，不把宿主逻辑写进参考包。

14.7 km × 14.7 km 的 `data/world/realms.i16` 是默认主地图地形，替换旧 4.9 km 默认场而不替换参考 renderer。`world-slice.json`、`teleports.json` 与 `discoveries.json` 各维护 39 个有效区域/节点/记录；河网和高湖水位由 `src/world/realms.js` 提供。四境 biomes 同时驱动地形着色、草花和采集；区域地标与坐标确定性的装饰按镜头更新。主地图沿用原存档 key、家园与原 POI/`structuresSystem` 建筑、碰撞和交互；不提供独立试玩存档。`tools/bake-realms.py` 是地形重烘焙入口；`ref-world.html` 仍作为 renderer 验证页。

### 1.2 建筑分块与近景建模优化

参考 `majo-no-tabitabi` 客户端的建筑分块、精确顶点复用和近景陈设方法，适配现有 Three.js 渲染层。参考项目保持只读，不引入其角色、剧情、客户端运行时或未授权素材。

- 建筑：只处理完成着色的静态不透明建筑几何。按水平方向的空间跨度拆分密集批次，成对保留三角形；所有顶点属性逐位一致时才复用顶点，保留硬边、颜色、法线和 UV 接缝。小批次不拆分，动态雕刻范围、动画、透明材质和共享资源不受影响。 大型城镇按静态网格复用已有加载时间片，避免整座城市连续占用主线程。
- 街区：沿用现有建筑远近景切换、阴影代理和碰撞体系。分块使用独立包围体，让渲染器按视锥裁剪；禁止在每帧重建或遍历整场景。
- 商铺：保留现有摊位模型、营业时间与交易位置，按实际模型尺寸贴合陈设和柜台；近景补充符合商店品类的商品、支架和装饰，远景隐藏细节并使用距离回差。店员的独立动作与营业状态保持不变。
- 区域建筑：清单的 `scale` 将原始模型转换到米制，区域摆放倍率再调节建筑大小。清单的 `size` 已经是米制，碰撞只乘区域倍率。坡地按旋转后的建筑占地采样，最高点承托建筑，低侧以石基补齐；建筑位置优先选择同一区域内的平缓地面。
- 轻量地形：按 128 × 128 个网格单元划分绘制范围，边缘保留不足一块的单元。各块共用整张地形的位置、颜色、法线、索引和材质，按各自的包围体做视锥裁剪。包围体计入庭院最大抬升量；仅在整块都超过当前天气的雾远面时跳过绘制，距离沿相机前向计算，避免误裁画面两侧。庭院整平、道路着色与季节色调覆盖所有地块，不改变碰撞采样或地形精度。
- 岸线：潮汐内湾和珊瑚浅滩的码头按四境高度场选择连接干地和水面的朝向；五条小船按模型倍率缩放吃水深度，船底低于当地逻辑水位，舱底同时高于逻辑水位和轻量模式的实际水面。轻量模式的海面仍用单个网格绘制，单元边长不超过 256 米，避免横跨整张地图的三角形产生深度误差，让水色盖住舱底。
- 地标：浮岛岩体收在平台下方，可降落范围以内接圆匹配台面；湿地栈桥的立柱、连续扶手和碰撞共用端点。风车远近景保持相同叶轮直径及转轴。区域建筑按整体包围体与镜头距离切换可见性，保留四境地形、交通路径和交互。
- 验收：对比相同输入的顶点数、索引与属性缓冲占用、三角形完整性、近远景切换和实际可见批次。记录固定视角的渲染统计，区分自动化验证与目标硬件实测；不以降低全局画质作为性能优化手段。

### 1.3 区域聚落、自然奇观与旅行路径

注入四境高度场后，植被、农田和地形遮罩只查询四境河网；独立参考页未注入时仍使用原河网。沿村道布置的地标和植被避让区共用村道起点。测试对照传送表验证起点，避免维护第二份区域和法阵坐标。

四境采用有目的地的旅行路径组织新增景物。延续现有 39 个区域、家园、传送和发现坐标，在原有地标之间补充当地生活痕迹、自然景观和小型聚落。各地保留开阔视野，不把所有区域铺成同一种村庄。

- 雪峰与冰斗湖：山口驿站、避风石墙、积雪松林、冰晶岩柱和融雪水道。高处保留雪脊轮廓，山路沿缓坡转折。
- 峡谷与高地：分层砂岩柱、天然石门、瞭望台、山腰歇脚处和碎石小径。悬崖处保留通行缺口。
- 林海与丘陵：林间小屋、伐木场、倒木、林下蘑菇、苔石和山涧，使用曲折林道连接林场与观景处。
- 草原与农乡：风车农庄、牧场围栏、田埂、草垛、井台、路边树和成片野花，主路连接村庄，支路通向农舍。
- 湿地与河谷：水边民居、木桥、浅滩、芦苇、卵石和溪流。水边道路沿岸布置，跨水处用具有可站立面的桥梁连接。
- 海岸与岛屿：渔村、船屋、沿岸小路、礁石群、海蚀拱门与潮间带。码头保持真实岸线和吃水位置。
- 原有城镇与家园周边：优先补齐村口、路标、石灯、休息点、庭院和城外道路，保留已有建筑、商铺、室内入口及小屋搬迁空间。

道路使用与地形一致的坐标和采样高度，避免穿过建筑、深水或陡壁；路径两侧逐渐过渡到草地、积雪或沙地。新增小溪遵循实际地形落差，从高处向低处流动，使用连续水面、浅色水纹、碎石河岸和岸边植被区分溪床与普通道路。沿用现有主河道与高湖水位，不把装饰水面直接当成可游泳的深水。

区域建筑复用同一模型的静态几何。对于仅基础色不同、其余着色属性一致的不透明模型部件，将线性基础色写入顶点颜色后合批。保留源模型、法线、三角面和场景变换；带贴图、动画、蒙皮、变形或其他特殊材质的部件不参与转换。建筑碰撞仍按原模型清单及摆放倍率注册。同一聚落内重复的同类地基使用实例绘制，每块地基保留独立的坡面高度、朝向、支撑面和碰撞盒。

南海珊瑚洲沿用传送点统一的天然地面整平规则，取消旧预览额外施加的 49 米固定高度。法阵的平面坐标不变，村道从天然台地向聚落缓降。局部重烘焙以修改前后生成结果的差分确定影响范围，保留其他区域已发布的地形。岸边聚落和远置码头分别留出净空，避免两个建筑之间大片岸线失去植被和卵石。

主游戏使用 `src/world/realms.js` 的 `expanded` 配置统一决定地形、渲染边界、细节层级和区域材质。普通首页不需要附加查询参数即可加载完整四境。独立的 `ref-world.html` 保持原始参考场景范围，显式 `world=realms` 参数仍可启用四境渲染。

`realm-routes.js` 保存实测路径折线。主地形原有采样间距为 6 米，无法连续表现窄路。`route-atlas.js` 仅为经过路线的 64 米地块生成每像素 0.5 米的地表纹理，使用一圈相邻采样消除拼缝。道路、溪床和沿程水纹共享纹理；地形材质按世界坐标读取，植被按相同位置避让。路线着色不改动地形高度、主河网、游泳判定或存档。溪岸用非等距的卵石和草簇衔接水面与地表。岸边锚点按 64 米格预分组，复用镜头周围的实例池，不为每块石头增加独立绘制调用。水面在沿程流动的基础上叠加局部扰动，岸线随地表渐变。

中高画质在镜头周围更新 5×5 个景物块，每块最多 1,280 个实例。低画质和移动档只更新 3×3 个块，候选点数和单块上限减半；湿地按条带生成芦苇丛。切换档位时即使镜头不动也要重算当前块。低档提前切换地标远景并缩短建筑显示距离，不改变平台、碰撞或传送点。

建筑和景物的位置必须可复现。固定建筑复用已登记模型、地基与碰撞规则，重复景物按区域合批或实例化；远景保留标志性轮廓，近景增加细节。避免每帧扫描全地图或随镜头移动重新生成整片场景。验证道路连贯性、溪流落差、区域差异、通行面、家园及传送落点安全、可见范围和几何预算。

## 2. 工程基础接口

`render/cabin-porch.js` 只在小屋加载副本中处理柱础、平台裙墙、侧墙压顶和四级踏步，复用原材质；由 `cabin-repairs.js` 在记录原包围盒之后调用，规范坐标不漂移。新实体按门廊层合并，碰撞由 `cabin-shell.js` 从修整几何提取，稳定帧不新增工作。

小屋表面由 `render/cabin-materials.js` 在载入时统一处理：共享细木纹、局部米制 UV、材质配色与矩形饰件小圆角。`render/cabin-repairs.js` 先记录原始包围盒，在加载副本中修正后窗轴向、背墙洞口和共面部件；原始模型文件不改动。`cabin-shell.js` 从修正后的结构提取碰撞，保持原规范原点，再分别合并外观与室内剖切，二者复用材质；不增加运行时系统、依赖或存档字段。

`render/cabin-lighting.js` 统一管理门廊固定灯池与小屋材质发光，读取同一份摄影/真实时间表现数据。窗户入住条件通过 `getActor` 查询；家具系统保留其室内灯池，小屋窗面交由新控制器处理。参考世界初始化后一次性把非透明小屋材质接入其既有光照 hook，不修改参考包或全局曝光。

庭院表现布局由 `data/home/garden.json` 配置，`render/cabin-garden.js` 生成共享材质的实例化围栏、贴地石径与成组花坛。围栏碰撞加入现有 `home:props` 组，四向留口；菜地数据与存档不变。控制器仅在家园坐标或基高变化时重新贴地，稳定帧只比较缓存数值；画质控制花朵实例数量与细小装饰投影。

`render/home-terrain.js` 维护非持久的家园平整参数。`world.rawHeightAt()` 保留原始地形采样，`heightAt()` 叠加可选庭院平整；参考世界通过适配器保留平台查询并使用同一抬平高度。地形材质和阴影深度以共享 uniform 应用同一平滑变换，不修改原地形缓存或参考包。打包关闭变换，搬家才重新采样局部地形。

`render/cabin-accents.js` 构造小屋外观陈设与共享路灯原型：固定陈设按楼层与外墙合并，跟随剖切隐藏；实体边界并入 `home:props`，不混入玩家家具 Property。暖木路灯使用顶点颜色合并的实体和独立灯室材质，复用既有局部光源。`cabin-garden.js` 继续负责贴地花草、围栏连接柱及其搬家更新。

- UI 保留 `uiSystem` 公共 API，初始化与事件绑定、交易、HUD、面板、附近地图分文件实现；采集获得浮条独立在 `ui/pickup-toast.js`，复用 `gather:picked`，通过 UI 更新步进计时并支持释放订阅。
- `core/i18n.js` 支持 `zh-CN` / `en`；设置 `language` 随存档迁移并在系统初始化前载入。运行时刷新静态 UI、设置、行囊、商店、法术栏、地图与数据展示字段；稳定 ID、活动 location 和存档键不翻译，已产生的手记不追溯翻译。
- 英文资源与中文键一一对应；数据名称/描述按稳定 ID 覆盖。缺失键回退中文，再回退键本身；标题轮换数据缺失回退中文。宿主事件叙述和参考世界内部文本暂不承诺英文。
- `core/auto-quality.js` 独立控制器只持有会话有效档位；`autoQuality` 默认关闭，手动 `quality` 是上限，`pixelRatio` 偏好不改写。真实帧间隔以毫秒采样，不使用游戏钳制 dt。
- 自动画质启动/恢复暖机 5 秒，按 3 秒窗口统计；均值超过 26ms 连续两个窗口降一档，低于 18ms 连续六个窗口升一档，调整后冷却 20 秒。隐藏、失焦、标题、加载、菜单和建造时暂停并清空窗口，恢复首帧不采样。
- 手柄仅支持浏览器 standard mapping：双摇杆、常用行动、法术切换及基础焦点导航；地图精确标点/拖拽缩放、家具鼠标落点、文字输入与键位重映射仍需键鼠，不宣称全流程纯手柄。

## 3. 技术栈

| 层 | 选型 |
|---|---|
| 渲染 | Three.js 0.187 |
| 物理 | `@dimforge/rapier3d-compat` 0.21 |
| 构建 | esbuild（`build.mjs`），输出静态 `dist/` |
| 前端 | 原生 HTML/CSS/JS，无框架 |
| 后端（后续） | Python 3.10+，N.E.K.O 插件 SDK |
| 存档 | 版本化 JSON；前端本地 + 后端每用户目录 |
| 时间 | 1:1 真实时间，前端时钟；后端接入后由后端校准 |

- 运行时插件不依赖 Node；Node 只用于开发构建。
- 构建产物是静态文件，符合插件市场“不接收二进制”的约束。
- 不新增运行时依赖，除非在 `DEVELOPMENT-REQUIREMENTS.md` 评审通过。

## 3. 插件边界

### 现在（开发阶段）

- 纯前端游戏 + 本地 mock 后端。
- 本地调试页可由静态服务器或 Python dev server 提供。
- 存档写本地（IndexedDB/localStorage 或本地 JSON），接口与未来后端一致。

### 以后（宿主接入）

```text
plugin.toml
  plugin.id = "neko_tabi"
  entry = "<python module>:NekoTabiPlugin"
  ui.panel → static/index.html
  permissions: state:read, action:call, @llm_tool
```

- 前端只同源请求宿主 `/runs`（或插件自己的 API）。
- Python 负责：时间推进、权威状态、每用户存档、经济结算、离线摘要、工具回执。
- 不写宿主记忆库、对话数据库、角色记忆卡；猫娘台词由宿主当前人设生成，插件只返回事实和 `summary`。
- 不截屏、不注入键鼠、不启动外部进程、不使用 DLL。
- 存档只写插件 `data_path("saves")`。

### HostBridge 接口

前端与后端之间只通过这组接口通信：

```text
HostBridge {
  init(): Promise<Snapshot>
  getSnapshot(): Snapshot
  dispatch(action: Action): Promise<ActionResult>
  subscribe(cb): unsubscribe
  save(): Promise<void>
  getHostProfile(): HostProfile | null
}
```

- 本地 mock 实现同一接口，方便前端开发。
- action 必须可序列化；前端不直接改权威状态。
- 后端接入时替换实现，不改游戏逻辑。

### 插件自有记忆与宿主边界

- 插件自己的事实、需求、情绪、关系写 `data_path("memory")`，按频道 + 用户分文件；不写宿主记忆库、对话库或角色记忆卡。
- 宿主人设只读 `config/characters*.json` 中的名字、称呼、特质与一句话台词；找不到就回退默认人设。
- 重要事件通过官方 `push_message`（默认 `visibility=[]`、`ai_behavior="read"`）注入事实上下文，猫娘台词由宿主当前人设生成。
- 详细权限与数据模型见 [13-MEMORY-AND-HOST.md](13-MEMORY-AND-HOST.md)。

## 4. 系统架构

沿用 majo 的 `G` 上下文 + `systems.manifest.json`：

- 清单顺序 = 初始化顺序 = 更新顺序。
- 每帧顺序：`fixedUpdate`（1/60 固定步）→ `update` → `lateUpdate` → `render`。
- 系统把公开 API 挂到 `G` 上（`G.catgirl`、`G.companion`、`G.time`、`G.teleport`…）。
- 跨系统访问使用可选链，系统缺席不崩。
- UI、圆盘和宿主桥通过 `G.commands.run()` 发命令，统一返回 `{ ok, reason?, data? }`。
- 事件名登记在 `data/core/events.json`，测试会扫描未登记的 `emit` / `on`。
- `update()` 不抛异常、不每帧分配、不遍历整场景。

### 新增系统

| 系统 | 职责 |
|---|---|
| `time` | 1:1 时钟、时段、日期、四季与天气调度 |
| `collision` | 模型碰撞规格、静态盒/圆柱、平台、分组变换、参考世界碰撞代理 |
| `catgirl` | 需求/情感/想法/活动/决策/存档 |
| `companion` | 跟随、Q 版形态、呼唤/留下、buff/协助接口 |
| `teleport` | 法阵节点、解锁、传送、汇合 |
| `homestead` | 小屋打包/选址/展开/收回、房产 |
| `build` | 模块化部件、放置、校验、撤销 |
| `interior` | 室内场景、房间、家具摆放 |
| `interact` | 可交互物注册与提供方收集、同空间优先级/距离查询、统一提示与 `canUse/use` |
| `city` | 商店/摊位/NPC/房产锚点 |
| `economy` | 货币、库存、买卖、特价 |
| `combat` | 八系灵诀、魔力/蓄力/冷却、元素状态与反应、树木受击与倒伏奖励 |
| `save` | v3 schema、v2 迁移、损坏备份、系统快照 provider |
| `ui` | HUD、圆盘、请求/邀请、建造、商店、手记、设置、法术栏 |
| `audio` | WebAudio 总线、一次性音效、环境声床、音乐交叉淡入与事件映射 |
| `world3d` | Three.js 地形/水面/天空/房屋/植被/角色占位、相机、扫帚飞行、尾迹、传送实景、灵诀特效、庭院与湖岸细节、夜间暖灯与萤火 |

### 保留的 majo 系统

`world`（地形/天空/水面/植被/地貌/建筑/道具/生活）、`player`（步行/扫帚/攀爬/游泳/气力）、`elements`/`spells`/`fx`（魔法与特效）、`craft`（可选）、`physics`、`render`、`core`。

### 删除/替换

- `story`/`questdefs`/`episodes`/对白：替换为 Nekotabi 自己的数据。
- 角色模型/立绘：不使用；换成自有角色。
- 魔女之旅地名/称号/UI 文案：全部改名重写。

## 5. 模式与控制器

```text
ModeController
  ├─ ObservationMode   自由镜头、请求、共同活动
  └─ AvatarMode        主人移动/飞行、猫娘跟随、Q 版
```

- 模式切换只改输入/镜头/形态/UI，不重建世界。
- 猫娘形态由 `CompanionSystem` 根据“化身模式 + 是否离开家”决定。
- 请求/邀请通过 `InteractionSystem` + `CatgirlAgent` 队列。

## 6. 模块划分

```text
src/
  app/          启动、主循环、模式切换
  core/         事件、命令、输入、存档、工具、i18n
  world/        地形、天空、昼夜色温、水面、植被、建筑、道具、天气
  render/       后期、画质、LOD、Three.js 世界、灵诀特效（magic-fx）
  player/       主人移动、飞行、相机、交互
  physics/      静态碰撞注册、模型碰撞代理、平台与地面查询
  catgirl/      需求、情感、想法、活动、决策、寻路
  companion/    跟随、Q 版、呼唤、buff 接口
  time/         时钟、时段、四季、天气调度
  teleport/     法阵、解锁、传送
  homestead/    小屋、房产、打包/展开
  build/        部件目录、放置、校验、撤销
  interior/     室内场景、房间、家具
  interact/     可交互物注册、查询、提示与 E 键分发
  city/         商店、NPC、房产锚点
  economy/      货币、库存、买卖
  combat/       灵诀数据、魔力/蓄力、元素反应、树木受击
  audio/        WebAudio 总线、音效、环境声、音乐导演
  save/         schema、迁移、摘要
  ui/           HUD、圆盘、面板、请求、建造、商店、手记、设置、法术栏（spellbar）、附近地图与全屏大地图（worldmap）
  plugin/       HostBridge、mock 后端、宿主适配
backend/
  plugin.py     宿主 SDK 入口、entry、UI context、message
  memory.py     插件自有事实/需求/关系/事件
  emotion.py    五条情绪弧
  persona.py    只读宿主人设
  companion.py  事实上下文组合
  host_messages.py 官方 push_message 适配
  state_store.py 插件数据目录 JSON 存储
  session.py    每用户存储 id
data/
  world/world-slice.json, world/realms.i16, world/teleports.json,
  world/discoveries.json, world/landmarks.json, world/seasons.json, world/gather.json
  catgirl/activities.json
  economy/items.json, economy/shops.json
  home/parts.json, home/furniture.json
  text/title-lines.zh-CN.json
assets/
  manifest.json, models/...
  majo/manifest.json, models/sculpt/..., textures/environment/...  ← 参考世界原版世界素材
vendor/
  three/three.module.js, three.core.js, addons/...
  majo-world/core.js, LICENSE
```

## 7. 数据与存档

```text
Save {
  version,
  lastSeen,
  time: { epoch, playTime, weatherSeed },
  mode,
  owner: { position, yaw, inventory? },
  catgirl: {
    location, mode, activityId, activityStartedAt, activityUntil,
    needs, emotion, ideas, relationship, recentEvents,
    unlockedTeleports, lastSummary, log
  },
  properties: [Property...],
  currentPropertyId,
  teleport: { unlocked: [nodeId...] },
  economy: { coins, inventory, shopStock, transactions[] },
  city: { sold, day },
  combat: { selected, mana },
  world3d: { wreck: [tree...] },
  world: { flags },
  settings
}
```

- 所有字段有默认值；旧档必须能读。
- 版本号 + 迁移函数；破坏性变更必须写迁移。
- 活动/想法/家具/部件用 id 引用数据表，不存函数或绝对路径。
- 离线摘要最多保留 3–5 条。
- 当前 v3 实际字段：`time / owner / catgirl / teleport / homestead / economy / city / combat / world3d / world / settings`；`properties / interior / furniture` 仍是规划字段，等 H2–H6 落地后再进迁移。
- `build`、`interior` 目前只有骨架；`interact` 已接管传送与商店提示，门和家具交互待后续切片；详见 `14-SYSTEM-MAP.md`。

## 8. 两层模拟

- `SimulationSystem` 维护活动区与远处状态。
- 活动区：真实实体、寻路、动画、交互。
- 远处：地点占用 + 活动 + 时间；按 5–15 分钟步长推进。
- 玩家进入远处区域：具体化；失败则回退到最近合法点。
- 离线：时间跳跃 + 摘要；上限 7 天。

## 9. 渲染与性能

- 沿用 majo 的画质分级（low/med/high/mobile）与动态分辨率。
- 世界材质共用天空/雾/光照 uniform；新物体接入同一管线。
- 室内独立场景/光照；出门切回世界。
- 静态几何合并；重复物件实例化；远处 LOD/剔除。
- 建造 ghost 不写深度；家具合并只在静态/保存时做。
- 预算见 `09-QA-RISKS.md`。

## 10. 构建与发布

`npm run dev` 直接读取源码。`node build.mjs` 为宿主生成 `dist/`，发布时连同 `plugin.toml` 和 Python 后端一起打包，不手改构建产物。

- `index.html` 通过相对的 `<base>` 选择 `app-<指纹>/`。JS 模块、动态导入、样式、清单、语言包和数据共用一个目录指纹，按排序后的相对路径和文件内容计算，不依赖时间戳。独立预览页在这个目录内；开发服务器上的预览地址不变。
- GLB、PNG、WebP、OGG 和四境高度场单独按内容命名，放在 `media/` 下。两份清单和直接引用指向同一份文件。仅修改脚本不会让浏览器再下载未变的大资源。源码清单保留原路径和授权信息。
- 入口与缓存策略见 `13-MEMORY-AND-HOST.md`。更新时整体替换 `dist/` 并重启插件，避免混用两版文件。
- 不把参考项目、测试脚本、截图、源素材打进发布包。

## 11. 参考映射

| 需求 | 参考 |
|---|---|
| 地形/天空/水面/植被 | `majo/src/world/*`、`src/render/*` |
| 飞行/步行/攀爬/游泳 | `majo/src/player/*`、`src/actors/*`、`src/physics/*` |
| 魔法/元素/特效 | `majo/src/elements/*`、`src/spells/*`、`src/fx/*` |
| 低空尾迹粒子 | `majo/src/world/broom-wake.js`、`broom-air-trail.js`、`flora/wake-field.js`、`water/flight-wake.js` |
| 系统清单/构建 | `majo/systems.manifest.json`、`build.mjs` |
| 验收工具 | `majo/tools/acceptance/*`、`tools/play.mjs` |
| 插件写法 | `neko_cabinworld/plugin.toml`、`__init__.py`、`docs/HOST-INTEGRATION.md` |

## 12. 技术红线

- 不直接复制 majo 的 story/角色/地名/UI 文案。
- 不把 majo 的 13 个角色模型、8 张立绘、18 段原创配乐带进项目。
- 不在代码里写死玩家可见文本；进入 `locales/` 或数据表。
- 不每帧分配对象；不在 `update()` 抛异常。
- 不绕过存档 schema 直接改字段。
- 不把测试脚本/截图/临时文件提交进仓库。

## 室内改造的渲染与布局版本

render/interior-finish.js 管理共享室内材质、木板拼缝与两灯池柔光，外观和剖面分别选材；家具换色保留纹理与参考世界 hook。render/cabin-interior.js 根据 interior.json.partitions 重建加载副本内隔墙，碰撞与壁纸面从同一几何提取；布置约束使用同一配置。Property.layoutVersion 在 completeProperty() 中一次性升级，渲染不写存档。

室内家具在首次载入时按共享材质合并静态网格，保留原局部原点、UV、真实包围盒和颜色款式，避免完整布置后每块柜板各占一次绘制；透明淋浴玻璃不投实体阴影。合并只发生于模型加载，不在帧更新中执行。

render/cabin-openings.js 按实际玻璃洞口生成四向内框和窗洞收口，仅加入剖面合并组。剖面隔墙使用实际半高几何，外观和物理墙高保留。参考渲染器在剖面帧临时跳过不适配近距离薄构件的屏幕空间 AO，finally 恢复原通道值；室外、用户画质和存档设置不变。

## 轻巧 HUD 与行囊视图

ui/hud-theme.css 为现有界面的统一视觉层，HUD 状态只读取观察、步行和飞行状态。inventory-view.js 从真实库存生成筛选格与详情，沿用 furniture.build、economy.use；筛选和选中仅存于 UI 实例。item-thumbnail.js 串行载入现有 GLB，以共享离屏渲染器按模型缓存 PNG，完成后释放临时几何、材质与纹理，无逐帧生成。设置分类仅管理面板显示，不新增存档字段。

### PR29 布局与灯光整合

- `layoutVersion` 是已选布局契约而不是家具目录版本。首次存档可领当前 starter；已有空布局不能重新领。旧存档使用 interior 数据内 legacy 契约，`homestead.load(raw, data, { upgradeLayout: true, specOf })` 是渲染初始化前显式升级入口；已启动渲染时拒绝切换。已有物件按 id 匹配新模板但不返库，无法合法保留的自定义物件令升级原子失败。stock 仅在确有余量时消耗，不凭空创建。
- 新增局部光源不投影：复用既有两盏家具 PointLight 作为室内 bounce 池，门廊最多两盏 SpotLight；复用两盏庭院 PointLight，取消额外白天 fill。强度零仍有 shader 成本，预算按场景灯对象数而非点亮数量统计。
- HUD 开入口统一互斥建造/圆盘/摄影，保留卖价与键鼠/手柄焦点。缩略图失败可重试，成功缓存有界并在离屏渲染结束释放 GPU 资源。

## 渲染职责拆分

`render/realms.js` 的 `realmMap` 从四境高度场生成带坡面着色的地图底图，两种主游戏渲染模式共用缓存。`world-market.js` 负责摊位和店主展示；两者复用 world3dSystem 接口。店主只在营业时驻摊，不单独寻路。`furniture-batches.js` 负责静态家具合批，拿起时恢复相关批次的原始网格。

### S8 · 渲染热路径

- `world-weather.js` 管理天气粒子、天空调色和展示时间采样；同帧复用天气强度，参考世界只借用本帧参数。摄影预览不回写模拟时间。
- `broom-vortex.js` 管理尾涡环形缓冲和空间查询；`broom-fx.js` 按实例复用飞行输入、采样点和粒子参数，草簇锚点不与散点共用。
- `magic-aim.js` 负责瞄准采样。持续光束和蓄力复用临时向量；独立施法、延迟回调和命中事件仍保留各自的坐标快照。

## 自有角色 V5 运行时模型

`owner_catboy` 和 `catgirl` 使用项目所有者提供的猫耳少年及 Yui Q 版模型，沿用原资源 ID 和路径。两个角色各有 49 段动画、左右手挂点和三种口型。运行时版合并材质、减面并精简关键帧，每个角色只用一个图元。原始高精度模型和预览包留在仓库外。

角色以 +X 为局部正面，渲染层按身高和 +Z 朝向适配。主人跟随移动、家具、闪避、灵诀与扫帚状态切换片段。猫娘常规形态优先用 3D，加载失败回退精灵图。位移由玩法层控制。攀爬、游泳等片段保留供后续玩法使用。本次不增加存档字段或宿主接口。

### Yui 外出宠物形态

化身模式沿用 Companion 的家园边界和差事判定。外出自动显示 `yui_pet`，回家恢复常规形态。扫帚仅由主人骑乘。宠物在近地悬浮，根据自身水平速度切换待机、跟随和追赶。主人起飞时宠物自行升空，随主人悬停、前进、爬升、下降或加速。停留指令保持当前位置，恢复跟随后再同步飞行。摸头和喂食触发短动作，切换形态时清掉临时动作。宠物资源缺失时显示缩小的常规角色。外出跟随时，主人在地面站定 15 秒，Yui 会变回常规形态在附近走走；空中悬停则保持宠物形态在身边飘动。重新移动即恢复赶路跟随；“留下”指令优先。

### 眼部表情

主人、常规 Yui 和外出宠物均提供 `blinkLeft`、`blinkRight`、`lookLeft`、`lookRight`、`lookUp`、`lookDown` 六个独立形态键，左右以角色自身为准。渲染层在身体动画之后更新眼部权重，睡眠闭眼，清醒时按各自节奏眨眼并小幅转动视线。人形口型仍使用原有三个通道，旧资源缺少眼部通道时跳过。眼部状态不写入存档。

### 扫帚骑点

加载时在道具局部坐标系内计算纵向包围盒中点，将它与角色胯下的骑点对齐。刷尾朝后、手柄沿角色前向；仅对显示模型做偏移，不移动玩家、碰撞或飞行控制器。
