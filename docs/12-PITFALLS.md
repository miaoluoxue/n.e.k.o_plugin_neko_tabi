# 12 · 踩坑记录

只记录会重复踩的技术坑。UI 视觉、字号、对齐这类问题不写进本文件，改由设计文档和提交说明记录。

## 1. 直接双击 `index.html`

- 现象：页面停在加载页，只剩字标和进度条，所有 `data-i18n` 文案为空。
- 原因：浏览器用 `file://` 打开时限制 ES module、`fetch` 和 import map。
- 处理：用 `npm run dev`，打开 `http://127.0.0.1:5190/`。`index.html` 里保留了中文默认文案，并在 `file://` 下提示改用本地服务器。

## 2. 鼠标施法与拖拽视角

- 现象：拖动鼠标环视时也会放出灵诀。
- 原因：左键同时承担“施法”和“拖动镜头”，只看 `isDown` 无法区分原地蓄力和拖拽。
- 处理：`src/core/input.js` 暴露 `dragDistance()`；`combat.handleInput` 在位移 < 4 px 时开始蓄力，超过 8 px 立即取消这次施法。这样拖拽只转镜头，原地按住蓄力，松开才施放；`pressed('attack')` 仍只在无拖拽点击时产生。

## 3. Canvas 与 WebGL 抢上下文

- 现象：WebGL 初始化失败，或 2D 占位画布覆盖 3D。
- 原因：同一张 `#view` canvas 先取了 `2d` 上下文，之后不能再取 WebGL。
- 处理：`src/render/placeholder.js` 惰性获取 2D 上下文；Three.js 初始化时由 WebGL 独占 canvas。

## 4. `data-i18n` 会清空子节点

- 现象：标题副文案里的强调 span、换行或图标在初始化后消失。
- 原因：i18n 用 `textContent` 写入整个元素。
- 处理：把需要保留结构的文案拆成多个 key，或在 i18n 之后再渲染结构化内容。标题轮换文案就是由 `title.js` 在 i18n 之后按片段渲染。

## 5. 离线时间跳跃

- 现象：回到游戏时日志刷屏，或时间推进过多导致需求归零。
- 原因：逐秒模拟 7 天，并且每次都写日志。
- 处理：`lastSeen` 缺失时跳过；最长 7 天；按 5 分钟步长推进；活动 `finish/choose` 用 silent 模式，最后只写 3–4 条摘要。
- 注意：新增存档字段必须有默认值，旧档不能崩。

## 6. 存档字段与迁移

- 现象：旧档读入后新功能报错或数值为 `undefined`。
- 原因：直接读 `G.state.xxx.yyy`，没有合并默认值。
- 处理：在 `src/core/save.js` 的 `defaultSave()` / `migrate()` 里补默认值；运行时仍然用可选链和兜底值。

## 7. 构建与依赖

- 现象：没有 `node_modules` 时游戏跑不起来，或 `dist/` 被提交。
- 原因：把运行时依赖和开发依赖混在一起。
- 处理：Three.js 走 `vendor/three`，运行时不需要 Node；`node_modules`、`dist/` 不提交。`build.mjs` 只负责复制可运行文件。

## 8. 素材清单

- 现象：新增素材 404，或发布审计找不到许可。
- 原因：文件放进了 `assets/`，但没有登记 `assets/manifest.json`。
- 处理：每个素材补 `file/type/author/license/source`；二进制地形与 UI 图同样登记。授权文本按 `docs/07-ASSETS-LICENSING.md`。

## 9. Git 推送与令牌

- 现象：`git push` 403，或令牌出现在仓库里。
- 原因：使用了旧令牌，或把令牌写进 remote / 文件。
- 处理：令牌仅由 Git Credential Manager、GitHub CLI 或临时 `GIT_ASKPASS` 安全提供；不要写进 remote URL、命令行参数、`.git/config`、脚本、日志或仓库。推送前核验目标仓库/分支和 ancestry，禁止以 force push 处理分叉；提交作者固定为项目所有者，不加 AI 署名。

## 10. 沙箱验收的边界

- 现象：本地检查全过，但真实画面仍有问题。
- 原因：沙箱没有真实浏览器和 WebGL。
- 处理：提交前至少跑 `node --check`、JSON/import-map 校验、`node build.mjs`、启动脚本和 Node harness；静态 UI 用 `ui-preview.html` 截图检查。不要声称做过真实 3D 视觉验收。

## 11. 数据路径

- 现象：在开发机正常，换机器后 404。
- 原因：代码里写了绝对路径或依赖当前工作目录。
- 处理：运行时一律用相对 URL（如 `data/text/title-lines.zh-CN.json`）；开发工具路径通过参数传入，不写进游戏代码。

## 12. 不要把宿主记忆当成插件记忆

- 现象：插件为了“记住猫娘”，顺手读写了宿主记忆/对话库。
- 原因：把 `plugin_sdk.main_agent.memory:read` / `conversations:read` 当作普通存档 API。
- 处理：插件自己的事实、需求、情绪、关系只写 `data_path("memory")`；不声明、不调用宿主记忆与对话 API。宿主记忆属于用户隐私，授权成本高且难以回滚。

## 13. `push_message` 不是聊天数据库

- 现象：插件把每句话都 push 给宿主，聊天被刷屏，或把消息正文写进日志。
- 原因：把 `push_message` 当成“写聊天记录”的接口。
- 处理：只走官方 `push_message`；默认 `visibility=[]`、`ai_behavior="read"`，只在重要事件后注入事实；设置冷却；不记录消息正文，只记录 `submitted` / `reason`。猫娘台词由宿主当前人设生成，不写死。

## 14. 宿主人设文件位置不固定

- 现象：开发环境能读到人设，打包版读不到。
- 原因：宿主配置可能在 `config/characters.json`、`config/characters/zh-CN.json`，也可能在 exe 或 `resources/bin` 旁边。
- 处理：按 `host_root`、插件父目录、`sys.modules`、工作目录依次探测；只读固定字段；找不到就回退默认人设。不要写回宿主配置。

## 15. 权限声明必须等于实际

- 现象：权限页显示“未使用”或扫描结果与声明不一致，发布检查失败。
- 原因：代码用了 `open()` 读宿主配置，却没有声明 `system.fs:read`；或反过来声明了不需要的 `memory:read`。
- 处理：只声明实际用到的高风险能力；`hosts` 只用于说明，不是域名白名单；不要依赖权限面板的“拒绝”作为唯一安全措施，插件内部仍要做路径、冷却和降级。

## 16. 静态面板写请求与 CSRF

- 现象：面板里的 `POST /runs` 在部分部署被 403。
- 原因：部署方启用了 `NEKO_PLUGIN_PAGE_MUTATION_REQUIRE_TOKEN=1`。
- 处理：写请求携带 `/security/csrf-token` 返回的 `X-CSRF-Token`；取不到 token 时按宿主默认行为继续，收到 `csrf_failure="token"` 后清缓存重试一次。

## 17. 区域发现不能只信 regionAt

- 现象：在野外飞行也会解锁最近的地点，探索记录虚高。
- 原因：`regionAt()` 在不在任何区域内时会回退到“最近区域”，这个结果适合显示地名，不适合判定“进入”。
- 处理：发现判定再检查一次 `Math.hypot(x - region.x, z - region.z) <= region.r`；已发现列表写进存档，避免重复发奖励。

## 18. 天气不能写成固定链

- 现象：晴 → 多云 → 雨 → 多云，晴天、风、雾、雪再也不出现。
- 原因：把天气写成单向 map，`cloudy` 只能回 `rain`，`rain` 又只能回 `cloudy`。
- 处理：按季节维护带权重的天气池，切换时排除当前天气；冬季才允许雪，夏季不出现雪。

## 19. 游戏时间不要只靠 rAF 的 dt

- 现象：帧率低或标签页被隐藏时，游戏时间变慢甚至停住，回来却按真实时间结算需求。
- 原因：`requestAnimationFrame` 在后台暂停，`dt` 又被截到 0.05，累计时间对不上真实时间。
- 处理：时间系统用 `Date.now()` 计算真实间隔；暂停超过一段时间时发出补算事件，让猫娘按真实秒数衰减并结束过期活动。

## 20. 新增地标要同步植被避让

- 现象：新放的钟楼、风车或栈桥被随机树丛穿模。
- 原因：随机植被只避让家、镇中心和传送点，不知道 `landmarks.json` 里的新建筑。
- 处理：`placeVegetation` 的 `isFree` 同时读取地标坐标，按建筑占地留出安全半径。

## 21. 大地图植被批处理与扩图契约

- 现象：地图扩到 14.7 km 后，树、花、草若逐个 `clone()`，draw call 和内存会失控；扩地后仍用旧边界/旧河道缓存也会产生高程、水体和区域不一致。
- 原因：每个克隆都是一次独立提交；参考世界植被按物种批量绘制，而扩图会改变缓存尺寸、坐标边界和区域分布假设。
- 处理：原生野外植被按模型/材质使用 `InstancedMesh`，区域静态装饰共享模型并使用 LOD；新增地图要同时核对 `realms.i16` 尺寸、`world-slice.json` bounds、河道/水位、建筑保留区、discovery、teleport 和采集密度。草花不投影，树保留投影。

## 22. 参考世界模块自带独立的 G

- 现象：把参考包的 `skySystem`、`terrainSystem` 初始化好，画面仍然停在黑屏或相机默认位置。
- 原因：参考模块 `import { G } from '../core/game.js'`，读写的是参考项目自己的 `G`，不是本项目的 `src/core/game.js`。
- 处理：参考包的 `G` 与游戏自己的 `G` 分开。渲染层只配置参考 `G` 的 `renderer/scene/camera/quality/env/time/player/world/state`，游戏状态继续用自己的 `G`，中间用适配层同步，不要互相覆盖。

## 23. 参考后处理需要 Three.js addons

- 现象：`core.js` 能加载，但第一次 render 报找不到 `EffectComposer`、`UnrealBloomPass`、`GTAOPass` 等模块。
- 原因：参考天空的后期管线依赖 `three/addons/postprocessing/*`，仓库原本只 vendored 了 `GLTFLoader`。
- 处理：把 `postprocessing`、`shaders`、`math/SimplexNoise.js`、`RoundedBoxGeometry` 与 `meshopt_simplifier` 一并放进 `vendor/three/addons/`，版本必须和 `vendor/three` 的 r187 对齐。

## 24. 参考地形缓存的路径是相对页面的

- 现象：地形一直用解析高度现场重算，启动很慢；或直接 404。
- 原因：参考 `createDataTextureAsync()` 请求 `assets/_terrain_cache/<field>.gz`，路径相对当前 HTML，不是相对 `vendor/majo-world/core.js`。
- 处理：缓存放在仓库根的 `assets/_terrain_cache/neko.gz`，页面在根目录打开；构建时把 `__JOURNEY_FIELD__` 定义为 `"neko"`。缓存大小必须是 `N*N*8` 字节（2560 × 2560 × RGBA half-float）。

## 25. 参考建筑允许缺素材

- 现象：初始化建筑系统时报 `G.assets.texture is not a function`，整批地标消失。
- 原因：少数程序化建筑会直接调用 `G.assets.texture(id)`；`G.assets` 为空时会抛错。
- 处理：验证页给参考 `G` 一个最小 `assets` 桩（`texture/model/raw` 都返回 `null`），让建筑退回程序化材质；不要提供 `fetchUrl`，否则地形缓存会走参考资源管线。

## 26. 参考植被会吃掉自己的小镇

- 现象：参考世界下小屋旁边干净，但灯镇杂货店、钟楼和传送阵被参考项目的大树、蕨类和蘑菇穿模。
- 原因：参考地图的城镇在 `(2220, 48)` 与 `(-2160, -520)`，Nekotabi 的灯镇在 `(205, -125)`；参考植被不知道这个后加的小镇。
- 处理：初始化 `floraSystem` 之前，在 `reference-world.js` 包一层 `refWorld.isReserved`，把家、灯镇半径、商店、传送节点和 `landmarks.json` 的地标都加进保留区；参考 scatter 会跳过这些圆。保留区只清树石，不删 GPU 草。

## 27. skySystem.update 必须传两个时间参数

- 现象：参考世界能初始化，场景里有地形、植被和建筑，但画面接近全黑，HUD 正常；`G.sky.info` 里的 `exposure` / `shaftK` 变成 `null`（NaN）。
- 原因：参考天空的签名是 `update(dt, rdt)`，`st.time`、`st.rain`、曝光和太阳光柱都用第二个参数 `rdt`。只传 `dt` 时 `rdt` 是 `undefined`，`st.time += undefined` 变成 NaN，后续 damp 一直保持 NaN，后期色调映射输出黑屏。
- 处理：无论验证页还是游戏适配层，都调用 `skySystem.update(dt, dt)`（游戏里两个时间相同）；暖机首帧也要传两个参数。参考主循环按 `pausable` 决定第一个参数，天空是 `pausable:false`，所以第一个也是 rdt。

## 28. 启动耗时会被当成离线时间再算一次

- 现象：每次进入游戏，手记都会刷出「你离开了 N 秒」，时间往前跳，低配机器上尤其明显。
- 原因：`time.init` 把 `lastReal` 设成初始化的时刻；参考世界初始化可能要十几秒，`applyOffline` 又已经按 `lastSeen` 补算过这段时间。第一帧 `time.update` 再把初始化耗时算一遍。
- 处理：`applyOffline` 结束后调用 `time.rebased()`，把 `lastReal` 重置到当前；`time.update` 遇到 0 或 NaN 的 `lastReal` 只重设基准、不推进。不要在 `init` 里额外 `advance`。

## 29. 存档损坏不能静默覆盖

- 现象：JSON 解析失败时直接返回默认存档，下一次自动保存就把原档覆盖掉，玩家没有找回的机会。
- 原因：`loadSave` / `JsonStateStore.load` 只 catch 异常返回默认值，没有备份原文件。
- 处理：解析失败时把原始内容写到 `nekotabi.save.corrupt.<时间戳>`（localStorage），后端把文件改名为 `<name>.corrupt-<纳秒>.json`，再返回默认值；下一次保存写新文件，不碰备份。

## 30. `/runs` 是写请求，要看结果并重试

- 现象：宿主面板里事件偶尔丢失；开了 CSRF 校验的部署返回 403，前端却当成成功。
- 原因：`reportHostEvent` 只 `fetch` 后 `.catch(() => {})`，没有检查 `res.ok`，也没有重试。
- 处理：事件进小队列，串行发送，最多 3 次、按次数退避；403 时清空 `csrfPromise` 再取一次 token；队列上限 20，避免离线时堆积。失败也不阻塞游戏主循环。

## 31. 定时器要按累计秒数走，不能吃帧 dt

- 现象：猫娘主动邀请的 45 秒冷却，实际要等约 45 分钟才出现；模拟类计时都偏慢。
- 原因：计时函数放在 `update()` 的「每秒执行一次」块里，却接收了渲染帧的 `dt`（约 0.016），每真实秒只扣 0.016。
- 处理：`catgirl.tickIdea(G, step)` 使用 `_acc` 清空后的累计 `step`；移动类逻辑（带路）才用帧 `dt`。新增计时器时先确认它属于哪一类。

## 32. 每日库存、可移动的家都必须落档

- 现象：商店刷新一次就补满；小屋搬到花甸后，小地图和传送门还指向旧家。
- 原因：库存 `sold/day` 只存在内存；地图和传送门读的是静态 `world.data.home`，不是 `homestead.site`。
- 处理：`city.snapshot()` 写 `sold/day`，`migrate()` 补默认值；小地图标记和家门法阵都用 `G.homestead.site || G.world.homeSite`，并在 `teleport.init` 时按存档位置恢复。


## 33. 参考世界的地标不能再克隆一遍

- 现象：参考世界下古树、风车丘、农场、海岬灯塔附近出现两套重叠的模型，阴影和材质互相闪烁。
- 原因：`data/world/landmarks.json` 为了轻量地图把参考项目的 `LANDMARKS` 坐标也抄了一份，`placeLandmarks` 在参考模式下仍然全部克隆。
- 处理：给这些条目加 `ref`（对应参考 `LANDMARKS` id），参考模式整体跳过 `placeTown` / `placeLandmarks`，只保留小屋、两处商店小摊与传送阵；轻量地图 `?world=flat` 仍用完整列表补景。
- 同时把区域、传送、商店坐标改成参考 `POI` / `ANCHORS`，`tests/frontend.test.mjs` 会检查节点是否落在自己的区域圆内。

## 34. 参考世界的 `raw(id)` 是同步接口

- 现象：接上 `assets/majo` 后，岩石、石灯笼和地标仍然退回程序化方块，或者控制台报 `Cannot read properties of null (reading 'scene')`。
- 原因：参考建筑在 `init` 里同步调用 `G.assets.raw(id)` / `G.assets.texture(id)`，不会等待异步加载；如果素材还没进缓存，`sculptOn()` 会判为缺失。
- 处理：`src/render/reference-assets.js` 在 `skySystem.init` 之前把所有世界雕塑 GLB 和神社贴图预加载完，再交给 `G.assets`；同时设置 `G.sculpt`，让 `sculptOn(type)` 返回真。角色、音频和字体不加载，缺失时原版构建器会自动退回程序化版本。

## 35. 扫帚尾迹必须用 `wakeDrive` 归零，不能用 `clamp` 的底数

- 现象：骑上扫帚悬停不动，脚下仍不断冒花瓣、草叶和尘土；停下后粒子只增不减，像在原地扫地。
- 原因：`BroomFX.emit` 用 `clamp(speed / 24, 0.35, 2.2)` 算 `speedK`，零速时仍有 0.35 的底数；只要 `flying` 为真，`emit` 就会持续生成粒子。参考项目不是这样。
- 处理：参考 `broom-wake.js` 的 `wakeDrive(speed)` 在 0–2 m/s 为 0，2–15 m/s 渐入，15–26 m/s 到 1；`BroomAirTrail.record` 在 `drive < .025` 时直接返回。`BroomFX.emit` 现在也先算 `drive`，低于阈值直接 return，并让粒子数量乘 `drive`。实测悬停时 `flakes = 0`，14 m/s 飞行约 73，松开按键后不再新增。

## 36. 模型碰撞不能直接用 `Box3.setFromObject`

- 现象：小屋的包围盒是 40 × 36 m，因为 GLB 里带一块 `SM_Ground` 地面片；按整模型做碰撞会把整片草地变成实心，按网格三角面做又会把门洞、楼梯和阳台全部封死。
- 原因：视觉模型包含地面、裙边、门窗装饰和合并后的多个材质桶，模型包围盒不等于可站立/可阻挡区域；合并网格后也拿不到单个墙段。
- 处理：碰撞规格与视觉分离。普通模型在 `data/physics/model-colliders.json` 写盒/圆柱/平台/立柱；小屋在合并前按节点名读 `SM_Floor_*`、`SM_Stair_*`、`SM_Wall_*`、`SM_GlassRail_*` 等生成局部碰撞体。门洞由原始墙段之间的空隙保留，不额外从整面墙里挖。
- 旋转盒的 `rot` 必须和 `Object3D.rotation.y` 同向；参考项目用 `probeRotSense()` 运行时探测，我们的注册表直接按同一约定变换。

## 37. 事件名不能只写在文档里

- 现象：文档写 `home:packed`，代码发的是 `homestead:packed`；文档写 `shop:bought`，代码发的是 `economy:buy`。新监听器按文档写会永远收不到。
- 原因：事件名是字符串，既没有类型检查，也没有统一清单。
- 处理：`data/core/events.json` 成为唯一契约；`tests/frontend.test.mjs` 扫描 `src/` 里的 `.emit(...)` 和 `.on(...)`，未登记的名字直接失败。新增事件先改契约再写代码。

## 38. 存档 key 升级必须保留旧档回退

- 现象：把 `nekotabi.save.v2` 改成 `v3` 后，老玩家一进来就是新档，旧进度像丢了。
- 原因：`loadSave` 只读新 key，没有回退；`clearSave` / `hasSave` 也只认一个 key。
- 处理：先读 v3，没有就读 `nekotabi.save.v2`；v3 损坏时备份后还可以尝试 v2；`clearSave` 两个 key 都删。存档版本升到 3，系统通过 `registerSaveProvider` 自己提供快照，不再改 `captureState` 的字段表。

## 39. 标题页「开始旅行」不能在有存档时直接重载

- 现象：打开游戏先看到一次标题页，点「开始旅行」后页面刷新，又回到标题页；第一次没音乐，第二次有，看起来像载入了两回。
- 原因：`initTitle` 的 `startNew` 在 `hasSave()` 为真时调用 `onNewGame`，清档并 `location.reload()`，整页重新走 boot 和标题页。
- 处理：有存档时隐藏「开始旅行」，只显示主按钮「继续上次」，标题页不再触发刷新；无存档时只显示「开始旅行」。标题页的「UI / 玩法大纲」开发入口也已移除，静态页只保留 URL 直开。

## 40. 参考植被缺少模型时，花会按 6 m 兜底尺寸长成巨物

- 现象：参考世界的花丛比树还高，橙黄色雏菊一簇能到 6–7 m；近看灌木和蕨类也偏大。
- 原因：参考 `buildProcModel` 先用 `assetBox(G, sp.asset)` 量原模型，再按 `H`、`R` 生成程序化花草。我们的 `G.assets.model` 只预载了雕塑，植物 GLB 返回 null，`assetBox` 为 null，代码退回 `H = 6`、`R = 2.5`，所有花都按 6 m 高生成。
- 处理：把参考项目 `assets/models/nature/` 下 87 个树木、灌木、花草、岩石模型复制到 `assets/majo/models/nature/`，并把条目合并进 `assets/majo/manifest.json`；`reference-assets.js` 启动时预载，`assetBox` 就能量到真实尺寸（`plant_flower_1` 高 0.5 m，程序化花约 0.57 m）。`tests/reference-assets.test.mjs` 会检查这批模型、尺寸和 CC-BY 授权。

## 41. 湖岸传送点必须按新高程与水面复核

- 现象：地图扩大或重烘焙后，区域中心/旧传送坐标可能仍落在 region 圆内，却不在湖岸或可能处于陡坡。
- 原因：区域几何只负责命名与发现范围，不保证落点地形、水面高度和碰撞可达性；旧 4.9 km 锚点不能不经检查沿用。
- 处理：本轮按整合地形把湖岸法阵调整至 `(260,440)`、码头锚点相邻，并用当前高程检查安全范围。新增/搬动湖岸和河岸节点时，测试要同时验证区域引用、真实水边距离、地表高度、落地空间与船/栈桥关系。

## 42. 参考植被的 `wreck` API 要等第一次 update 才挂上

- 现象：把 `world3d.wreck` 存档读出来，在 `setupReferenceWorld` 里立刻调用 `refG.flora.wreck.apply(...)`，运行不报错，但树没有恢复、`records()` 仍是 0。
- 原因：`floraSystem.init` 只设置 `G.flora`，`flora.wreck` 是在 `floraSystem` 第一次 `update()` 里才挂到 `G.flora` 上的；初始化阶段 `flora.wreck` 是 `undefined`，可选链把恢复整个跳过了。
- 处理：先调用一次 `this.ref.update(0.016, ...)`，再执行 `refG.flora.wreck.apply(records, 4)`，最后 `render()`。保存时 `world3d.snapshot()` 返回 `wreck.records()`，`save.js` 已把 `world3d.wreck` 纳入默认值与迁移。

## 43. 保护区里的树砍不动是设计，不是攻击失效

- 现象：在家或城镇附近打树，有木屑但没有砍伐进度，连续几发都不倒，容易误判为攻击系统坏了。
- 原因：参考 `life.js` 的 `chop()` 会查 `world.carveGuard`；聚落/神社/任务点半径内 `guarded` 为真时直接跳过，只有重击 `fell()` 会绕过保护区。
- 处理：灵诀命中前先查 `carveGuard`，保护区里给一次「这片树木受结界保护」的手记提示；测试砍树要去远离家的林地（例如 `(620,620)` 一带）。

## 44. 蓄力要用 `isDown`，不能等 `pressed('attack')`

- 现象：按住左键蓄力没有反应，只有松开才触发一次攻击。
- 原因：`src/core/input.js` 在鼠标抬起且位移小于 7 px 时才把 `Mouse0` 记成 `pressed`，所以 `pressed('attack')` 是“点击完成”而不是“按下”。
- 处理：灵诀输入在 `combat.update` 里读 `input.isDown('Mouse0')` 判断按住，自己维护 `holding/charge`，松开时按蓄力值决定小法术或大法术；不要再在 `player.update` 里消费 `attack`。

## 45. 法术落点要用水面高度，不能只用 `heightAt`

- 现象：朝湖面放火球/陨石，爆炸看不见，只看到水花也没有。
- 原因：`world.heightAt` 返回的是河床地形高度，湖面网格在 y=0；弹道落到河床以下才判定命中，特效被水面挡住。
- 处理：落点用 `world3d.surfaceAt()` / `MagicFX.surfaceY()`：`isWater(x,z) ? 0 : heightAt(x,z)`；`aimInfo` 的射线检测也走同一函数。

## 46. 参考植被的燃烧状态要本地推进

- 现象：`element:applied` 发出了，树也注册成反应器，但只亮一下，不会持续燃烧、不会焦黑，也不会倒。
- 原因：参考 bundle 没有导出 `elementsSystem`，`reactor.burning` 不会自己递减，`burnTick/burnout` 也没人调用。
- 处理：`combat.updateStatuses` 维护 `active` 集合，逐帧递减 `burning/wet/frozen/shocked`，并按参考的生命周期调用 `on.burnTick(reactor, dt)`、`on.burnout(reactor)`、`on.thaw`；倒伏后由 `onFelled` 发木料。

## 47. 无头验收里的法术计时会被低帧率拖慢

- 现象：截图里水/冰/土的大法术迟迟不出现，明明已经等了 1.5 秒。
- 原因：无头 SwiftShader 每帧数秒，`dt` 被钳到 0.05，`MagicFX` 的 `after(0.55, ...)` 需要真实十几秒才触发。
- 处理：验收脚本在施法后手动 `for (...) magic.update(0.05)` 推进，或冻结 `magic.update` 后截图；正常游戏 60 fps 不需要这样做。

## 48. 新 zone 必须把动画部件存进 zone 对象

- 现象：月之大招的结界一出现，其他法术、粒子和定时器全部停住 5 秒，控制台每帧报 `Cannot read properties of undefined`。
- 原因：`zoneBubble` 建了 `lattice` 网格并加进 group，却没写进返回的 zone；`updateZones` 统一走 `z.lattice.rotation`，抛错后 `MagicFX.update` 后面的步骤全被跳过。
- 处理：`zoneBubble` 的 zone 现在带 `lattice`；新增 `moon bubble zone keeps its lattice` 测试，用假 zone 跑 `updateZones`。新特效加入 zone 时，凡是 update 里要动的部件都必须一起存。

## 49. 参考世界的雾要改 `mvFogDensity`，只改 `scene.fog` 不够

- 现象：在默认参考世界切到雾天，数值上 `scene.fog.density` 已经变大，画面却几乎没变化。
- 原因：参考地形/植被/天空用自定义 shader，读的是 `G.sky.uniforms.mvFogDensity`；`scene.fog` 只影响 Three 内置材质。而且这些值在 render 阶段才写入，update 阶段改完会被覆盖。
- 处理：`reference-world.js` 给 `scene.fog.density` 和 `mvFogDensity.value` 都加乘数访问器，由天气的 `fog/snow` 驱动；雾色朝灰白偏移，曝光用 `G.sky.exposure` 压低，风写进 `journeyWeather.state.wind`。验收时看截图而不是只读数值。

## 50. 已点亮的法阵按 E 只会「传送到自己脚下」

- 现象：法阵点亮后提示「按 E 传送到 XX」，按下只有音效和一条日志，人不动；从家门口出发去不了任何已点亮的法阵。
- 原因：交互的 `use` 直接调用 `teleport.use(node.id)`，目标就是脚下这个节点；大地图也没有选目的地的入口，所以快速旅行实际上不存在。
- 处理：已点亮节点的 `use` 改为 `teleport.openPicker` → `G.ui.openTeleportMap(fromId)`，大地图进入选目的地模式（标题变化、低缩放也显示已点亮法阵、信息栏有「传送到这里」按钮），按钮走 `teleport.travel(from, to)`，出发点和目的地都必须已点亮且不相同。`teleport.use` 命令保留给宿主直接传送。`tests/frontend.test.mjs` 覆盖「按 E 不再原地传送」和 `travel` 的校验。

## 51. 小屋几何尺寸包含 GLB 节点缩放

- 现象：修正后窗轴向或改成玻璃面时，侧窗变成横条，墙洞偏离窗框。
- 原因：导出模型复用了单位盒几何，真实位置和尺寸在节点矩阵中；直接比较原始顶点包围盒得到的是单位盒。
- 处理：`cabin-repairs.js` 在修复玻璃前把节点矩阵烘焙进几何，并保留原始规范包围盒固定家园原点。测试检查后窗竖直、侧窗朝向和墙纸洞口与窗框一致。

## 52. 参考材质的编译回调是可配置访问器

- 现象：在已经接入参考光照的材质外再包一层回调，编译或程序缓存键发生递归，参考世界初始化失败。
- 原因：参考材质用 setter 更新内部用户回调；先保存 getter 返回的包装器再赋回新函数，会让保存的包装器重新调用新函数自身。
- 处理：`home-terrain.js` 保留原包装器闭包，通过可配置的数据属性安装外层回调和缓存键，避免触发原 setter。回归检查原编译逻辑只调用一次、缓存键可求值，并在真实参考世界验证着色器。
