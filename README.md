<p align="center">
  <a href="https://github.com/miaoluoxue/n.e.k.o_plugin_neko_tabi/issues">
    <img src="docs/screenshots/co-creation.jpg" alt="Nekotabi 共创邀请" width="100%">
  </a>
</p>

<h1 align="center">Nekotabi · 猫旅</h1>

<p align="center">
  <strong>和猫娘一起，住进湖边的小屋。</strong><br>
  飞过草甸，回到有灯光的家。
</p>

<p align="center">
  <a href="https://github.com/Project-N-E-K-O/N.E.K.O"><img src="https://img.shields.io/badge/HOST-N.E.K.O-4C9BD6?style=flat-square" alt="N.E.K.O Plugin"></a>
  <a href="https://threejs.org"><img src="https://img.shields.io/badge/Three.js-r187-1F2937?style=flat-square&logo=three.js&logoColor=white" alt="Three.js"></a>
  <a href="https://www.python.org"><img src="https://img.shields.io/badge/Python-3.10%2B-3776AB?style=flat-square&logo=python&logoColor=white" alt="Python"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/LICENSE-Apache--2.0-5B8FF9?style=flat-square" alt="License"></a>
</p>

<p align="center">
  一个生活在 <a href="https://github.com/Project-N-E-K-O/N.E.K.O">N.E.K.O</a> 里的大世界猫娘生活插件。<br>
  猫娘在湖边小屋与整张大地图之间自由生活，主人可以无形陪伴，也可以化身进入世界，和她一起旅行、居住、建造和逛街。
</p>

---

> 从源码运行：`npm install` 后执行 `npm run dev`；给宿主打包前先运行 `node build.mjs`，否则面板里的 `dist/` 仍是旧构建。

## 一起把 Nekotabi 做得更有趣

Nekotabi 还在生长。地图、猫娘生活、家园建造、城镇经济和插件后端都在持续补齐，欢迎通过 [Issue](https://github.com/miaoluoxue/n.e.k.o_plugin_neko_tabi/issues) 或 Pull Request 一起参与。

你可以帮忙试玩和反馈，补充猫娘的生活细节，设计家具与建筑，完善商店与城镇，或者只是告诉我们：你希望她在这个世界里过怎样的日子。

## 当前完成度

**可运行的大世界。** 已经接好 Three.js 地形、水面、天空、房屋、树木花草、主人与猫娘角色、扫帚飞行、低空尾迹、传送法阵和可打包小屋。标题页与游戏内 HUD 采用蓝白奶油视觉；主人与猫娘使用项目所有者提供的 V5 骨骼模型，猫娘模型加载失败时回退到 2D 十六帧精灵图，UI 结构复用 `neko_world`。

大世界已接入 39 个区域的地点发现与传送法阵，覆盖原有生活区、城镇和 POI，以及四境总图的山脉、雪原、湖湾、草原、林海和海岸地貌；首次进入会记录发现并发放星屑。湖畔行商和灯镇杂货店可购买食物、礼物与家具，买到的物品能喂猫娘或送给她，并影响需求、心情和亲密。

主地图现采用 14.7 km × 14.7 km 四境总图04地形，海岸、山脉、冰斗湖、河流与支溪、瀑布和原有城镇坐标连续整合。参考项目的天空、地形、水面、植被、原野生灵和程序化建筑仍整层使用 `vendor/majo-world/`；灯镇、钟城、海风镇、麦香村等原有建筑和地标保留原生成系统及碰撞/交互，不再切换到独立试玩地图。沿主河和支溪采用同一地形采样与河道距离遮罩，采集、植被、涉水和降落规则使用同一河网。

地图标注保留四境总图04的冰斗湖、白脊山脉、星霜雪原、赤壁峡谷、云庭主岛、翠峰台地、潮汐内湾、雾杉大岭、长风丘陵、雾杉林海、绒花草原、珊瑚浅海、环礁潟湖、月牙长沙滩，以及原有钟城、灯镇、海风镇和小屋。原版 POI/房屋/城市结构继续工作；新特色建筑与四境地标按这些区域布局。

主参考世界使用原版的光影管线，新增范围仍遵循原有画质档和地标 LOD；原有建筑群组、阴影、碰撞和交互不被四境细节覆盖。`ref-world.html` 仍可单独检查参考 renderer，但游戏入口直接进入整合后的主地图，不再需要 `?world=realms`。

时间系统按真实时间推进，春、夏、秋、冬各 7 天；晴、多云、阴、毛毛雨、雨、雷雨、雾、风、雪、暴雪按季节权重切换。八系灵诀各有小法术与蓄力大法术：火球会点燃草木，水球会熄火并打湿目标，冰枪能冻结潮湿之物，雷击会沿水迹导电，土柱能击碎冰壳，日轮净化四周，月笼托起一片迟缓的领域。雨雪风有粒子，雾会压低能见度，昼夜光照与太阳轨迹连续变化，黎明与黄昏的暖光会和当前天气叠加：晴天最暖，阴雨风雪会压低暖色并加重灰雾，雷雨夜里星光也会收起。音频系统已经接入：界面与交互音效、草地/石板/木地板/水面脚步、白天/黄昏/夜晚/城镇/湖畔/雨/风环境声，以及标题、家、白天、黄昏、夜晚、城镇、飞行七种音乐。按 `Esc` 可以打开设置/暂停面板，调整 HUD 透明度、画质档位、阴影、光照风格、曝光、AO、体积光、渲染分辨率、视野、时间流速、帧率显示和总音量/音乐/音效/环境声，修改会立即生效并写回存档。

插件后端已经接入**插件自有记忆、情绪、需求与关系系统**、只读宿主人设和官方 `push_message` 事实注入。

**当前完成度**：默认主地图已整合四境总图04，覆盖 14.7 km × 14.7 km，原有地点、城镇建筑、房屋碰撞与交互、存档键和原版玩法均保留；39 个区域、传送门和发现记录、河流与支溪、特色地标及区域建筑已接入。双模式、天气昼夜、八系灵诀环境互动、可携带小屋、家具摆放与使用、庭院花箱、野外采集、商店经济和离线摘要均已可运行。主要缺口是模块化外观建造、更多 NPC 与房产/城市经营、猫娘全图寻路，以及敌人战斗和伤害状态界面；真实 WebGL 画面和硬件性能仍需实机验收。

## 界面一览

标题页、加载页与过场都使用项目自己的蓝白奶油视觉，不套用宿主默认面板。

![Nekotabi 标题页](docs/screenshots/title.jpg)

*标题页：左对齐字标、花瓣视差与伪 3D 菜单，背景为项目自己的 keyart。*

![Nekotabi 加载页](docs/screenshots/loading.jpg)

*加载页：居中字标与进度条；HTML 内保留中文默认文案，i18n 未就绪时也不会空白。*

开发验收界面与玩法大纲：打开 `http://127.0.0.1:5190/ui-preview.html`，不需要进入 3D 世界，也不需要 WebGL；标题页不再放这个入口。

只看参考世界渲染层：打开 `http://127.0.0.1:5190/ref-world.html`。这一页只加载天空、地形、水面、植被与建筑，用来单独验收地图效果。

## 一句话玩法

猫娘在整张大地图、家和小院里按自己的意愿生活；主人默认以观察模式陪着她，也可以切换到化身模式，以实体身份进入世界。猫娘出门时会变成 Q 版小宠物跟随。玩家可以和小屋、家具、商店、城镇互动，带着家旅行，慢慢把一处风景变成自己的住处。

## 核心决定

- **形态**：N.E.K.O 插件。前端是静态 HTML / JavaScript / Three.js，后端是 Python；后端负责插件自有记忆、情绪、关系、宿主人设只读与消息注入，前端继续可以独立调试。
- **双模式**：
  - 观察模式（默认）：主人是无形陪伴，看猫娘生活，可以请求、邀请、一起看电视、做饭或逛街，但不直接控制她。
  - 化身模式：主人是实体第二化身，自己走或骑扫帚；Yui 在家保持常规形态，外出跟随时变成 Q 版宠物。她会在身边悬浮，主人骑扫帚时她独立飞行。摸头、喂食都有对应动作。外出跟随时，主人在地面站定 15 秒，Yui 会变回常规形态在附近走走；空中悬停则保持宠物形态在身边飘动。重新移动即恢复赶路跟随；“留下”指令优先。
- **猫娘**：整张大地图、家与院子自由生活；1:1 真实时间；时段驱动光照、天气、店铺、需求和可用活动，但没有固定时间表。
- **行为系统**：生活、情感、需求、交互、想法、天气、关系等系统共同决定她做什么；主人的请求是邀请，她可以接受或拒绝。
- **双向陪伴**：她也会主动邀请主人、表达愿望。
- **传送法阵**：猫娘或主人任意一方首次探索或交互即解锁，双方可用、无消耗，用于长距离移动和汇合。
- **模拟分层**：活动区高精度；远处抽象推进。插件关闭或主人离线时，按时间跳跃生成摘要。
- **v1 不做敌人战斗**；主人可以施展火、水、冰、风、雷、土、日、月八系灵诀，点燃、冻结、导电、击碎花草树木，Q 版宠物的 buff 与协助攻击先预留接口。
- **家**：可携带小屋、选址展开、庭院花箱和室内家具摆放/使用已接入；模块化外观建造、泳池与更多城市经营内容放在后续阶段。

## 操作

| 操作 | 按键 |
|---|---|
| 观察视角 | 拖动鼠标环视 |
| 切换观察 / 化身 | <kbd>Tab</kbd> |
| 移动 / 跑步 | <kbd>WASD</kbd> / <kbd>Shift</kbd> |
| 跳跃 / 缓降 | <kbd>Space</kbd> |
| 闪避 | <kbd>Q</kbd> |
| 骑上 / 离开扫帚 | <kbd>F</kbd> |
| 飞行升降 | <kbd>Space</kbd> 上升，<kbd>C</kbd> 下降 |
| 飞行加速 / 悬停 | 按住 <kbd>Shift</kbd> 加速，松开悬停 |
| 交互 | <kbd>E</kbd> |
| 摸摸猫娘 | <kbd>R</kbd> |
| 打开圆盘 | 鼠标右键 / <kbd>T</kbd> |
| 圆盘循环切换 | <kbd>←</kbd> <kbd>→</kbd>（<kbd>A</kbd> <kbd>D</kbd>）、滚轮 |
| 行囊 | 圆盘「行囊」或 <kbd>I</kbd> |
| 大地图 / 附近地图 | <kbd>M</kbd> |
| 设置 / 暂停 | <kbd>Esc</kbd> |
| 切换灵诀 | <kbd>1</kbd>–<kbd>8</kbd> 或点击底部法术栏 |
| 施放灵诀 | 鼠标左键点按小法术；长按约 0.75 秒蓄力，松开施放大法术；拖拽超过 8 px 视为转镜头，不施法 |
| 拍摄模式（录 PV） | <kbd>F2</kbd> 开关；<kbd>V</kbd> 镜头（跟随 / 自由 / 环绕小屋 / 路线）、<kbd>B</kbd> 换路线、<kbd>K</kbd> 记机位、<kbd>X</kbd> 剖面、<kbd>N</kbd> 时间、<kbd>G</kbd> 天气、<kbd>[</kbd> <kbd>]</kbd> 速度、<kbd>J</kbd> 气泡、<kbd>H</kbd> 提示 |

## 本地运行

Windows 下直接双击 `start-game.bat`：它会启动本地服务器并打开游戏。

也可以手动运行：

```text
python tools/dev_server.py --port 5190
```

浏览器打开 `http://127.0.0.1:5190/`。

主地图默认使用四境总图04；`?world=flat`（或 `?world=light`）只切换到轻量 Nekotabi 渲染器，仍读取同一张 14.7 km 地图数据，适合调试和低负担验收。

不要直接双击 `index.html`：ES module 与 i18n 会受到 `file://` 限制，页面会停在加载页。请使用上面的本地服务器，或 `npm run dev`。

## 插件与宿主

- `plugin.toml` 声明 `neko_tabi` 插件；面板入口为 `dist/index.html`，发布前先运行 `node build.mjs`。
- 记忆、情绪、需求与关系只写插件自己的 `data_path("memory")`；不读宿主记忆或对话库。
- 宿主人设只读 `config/characters*.json`；重要事件通过官方 `push_message` 注入事实，猫娘台词仍由宿主人设生成。
- 前端在宿主面板内经 `/runs` 上报 pet、购买、传送、小屋、离线与关系阶段。
- 权限只声明 `messages:push`、`system.fs:read`（人设）与 `system.fs:write`（插件 memory）。

宿主相关入口：

- [N.E.K.O 宿主项目](https://github.com/Project-N-E-K-O/N.E.K.O)
- [N.E.K.O 插件文档](https://project-neko.online/plugins/)
- [插件开发指南](https://project-neko.online/plugins/quick-start)
- [本项目的宿主接入与权限说明](docs/13-MEMORY-AND-HOST.md)

后端测试：

```text
python -m unittest discover -s tests -p 'test_backend_memory.py' -v
```

前端纯逻辑测试：

```text
npm run test:frontend
```

参考世界资源测试（地形缓存尺寸、bundle 导出、后处理 addons）：

```text
npm run test:reference
```

## 目录

```text
Nekotabi/                  ← 当前 git 仓库；只放源码、文档、正式测试、运行时资产
  docs/                    ← 设计与开发文档
    screenshots/           ← README 与界面展示截图
  src/                     ← 游戏源码
  tests/                   ← 正式测试
  assets/                  ← 运行时资产与 manifest
  data/                    ← 按领域分目录的运行时数据
    world/                 ← 地形、地图、传送
    catgirl/               ← 猫娘活动
    economy/               ← 商品、商店与物品目录
    combat/                ← 灵诀、元素与蓄力数据
    home/                  ← 房屋模块与家具
    text/                  ← 轮换文案
  vendor/                  ← Three.js 与 GLTFLoader（保留 MIT）
```

素材源文件、一次性测试、截图与实验脚本放在外层工作区，不进入仓库，也不写进代码或文档。路径由本地环境决定。

## 文档索引

| 文档 | 内容 |
|---|---|
| [docs/00-VISION.md](docs/00-VISION.md) | 愿景、产品形态、边界 |
| [docs/01-GAME-DESIGN.md](docs/01-GAME-DESIGN.md) | 核心循环、双模式、猫娘生活、世界与家 |
| [docs/02-CAT-GIRL-AI.md](docs/02-CAT-GIRL-AI.md) | 需求、情感、生活、想法、天气、关系与行为决策 |
| [docs/03-WORLD-TRAVEL.md](docs/03-WORLD-TRAVEL.md) | 大地图、传送法阵、两层模拟、家与院子 |
| [docs/04-HOME-BUILD.md](docs/04-HOME-BUILD.md) | 可携带小屋、模块化建造、室内自由摆放 |
| [docs/05-CITY-ECONOMY.md](docs/05-CITY-ECONOMY.md) | 商店、交易、买房与城市交互 |
| [docs/06-TECH-ARCHITECTURE.md](docs/06-TECH-ARCHITECTURE.md) | majo 底座、插件边界、模块划分、存档 |
| [docs/07-ASSETS-LICENSING.md](docs/07-ASSETS-LICENSING.md) | 代码与素材许可、IP 隔离、导入与署名 |
| [docs/08-ROADMAP.md](docs/08-ROADMAP.md) | 阶段、里程碑、交付物 |
| [docs/09-QA-RISKS.md](docs/09-QA-RISKS.md) | 验收、性能预算、风险 |
| [docs/10-GAMEPLAY-EXPANSION.md](docs/10-GAMEPLAY-EXPANSION.md) | 大世界切片、猫娘生活、家园、城镇与旅行扩展 |
| [docs/11-DATA-LAYOUT.md](docs/11-DATA-LAYOUT.md) | data 目录结构、标题轮换文案格式 |
| [docs/12-PITFALLS.md](docs/12-PITFALLS.md) | 重复踩坑与规避方式 |
| [docs/13-MEMORY-AND-HOST.md](docs/13-MEMORY-AND-HOST.md) | 插件自有记忆与情感、宿主人设只读、push_message 与权限 |
| [docs/14-SYSTEM-MAP.md](docs/14-SYSTEM-MAP.md) | 系统状态、当前缺口、家园切片与开发顺序 |
| [docs/15-AUDIO.md](docs/15-AUDIO.md) | 音频总线、音乐、环境声、音效与授权 |
| [docs/16-COLLISION.md](docs/16-COLLISION.md) | 模型碰撞、参考世界代理、家园碰撞与验收 |
| [docs/17-ACTOR-INTERACT-HOME.md](docs/17-ACTOR-INTERACT-HOME.md) | 角色位置、交互与家园状态契约 |
| [docs/18-YARD-FARM.md](docs/18-YARD-FARM.md) | 院子花箱、作物成长与猫娘浇水 |
| [docs/19-WILD-GATHER.md](docs/19-WILD-GATHER.md) | 大世界采集点、材料与种子 |
| [docs/GIT-WORKFLOW.md](docs/GIT-WORKFLOW.md) | 作者署名、分支、提交、推送与令牌安全 |
| [docs/DEVELOPMENT-REQUIREMENTS.md](docs/DEVELOPMENT-REQUIREMENTS.md) | 开发要求、仓库纪律、测试与提交规则 |
| [AGENTS.md](AGENTS.md) | 给 AI 协作者的紧凑规则 |

## 参考项目

- `majo-no-tabitabi-main`（`majo-no-tabitabi` 2.1.0，MIT）：仓库外的只读参考。世界、地形、天空、水面、植被、飞行、魔法、尾迹粒子、存档与验收工具的设计参考；代码按本项目结构重写或移植，保留 MIT 声明。
- `neko_cabinworld`：项目所有者自有的旧插件，只参考 `plugin.toml`、`/runs`、Python 状态机与每用户存档的写法。
- `neko_world`：项目所有者自有的旧项目，复用标题页与游戏内 HUD 的蓝白奶油布局；猫娘改为所有者自有的 2D 十六帧精灵图。

## 许可与致谢

新项目代码采用 Apache-2.0。引用的第三方代码与素材按各自许可保留声明：

- majo 代码 MIT；作者已同意使用现有地图与项目素材扩展玩法；CC0 与 CC-BY 素材逐项署名。
- 角色模型、角色立绘、角色衣装卡、原作字标与《魔女之旅》IP 继续排除。
- 18 段原创配乐与非角色生成贴图在授权范围内使用，保留曲名、作者与来源。

完整规则见 [docs/07-ASSETS-LICENSING.md](docs/07-ASSETS-LICENSING.md)。

## 下一步

1. **家园建造**：补完模块化外观部件、泳池和可扩展院落内容；已完成的家具摆放、家具交互、花箱和采集继续保持回归覆盖。
2. **城市与日常**：扩展 NPC、房产、摊位经营及猫娘自主购物内容。
3. **全图生活**：补充猫娘室外路径规划、复杂地形导航与更多区域活动。
4. **灵诀实战化**：加入训练目标或敌人、生命值、状态显示与命中反馈。
5. **验收与优化**：在目标硬件上检查整合地图的真实 WebGL 画面、内存、帧率与区域边界；提交前按 [docs/GIT-WORKFLOW.md](docs/GIT-WORKFLOW.md) 验证。

在营业中的商店可给猫娘 10 星屑零花钱。观察模式下她会按需要选店，每天最多购买一次。她会优先为答应过的家具攒钱，家具进小屋库存，食物进行囊。打开手记里的「她的购物手记」查看储蓄进度和最近 12 条记录。详见 [城市与经济](docs/05-CITY-ECONOMY.md)。

### 莓铃咖啡厅兼职

答应猫窝心愿后，零花钱不够时让她在观察模式自主行动。晴好天气 09:00–18:00 可到灯镇杂货店旁的条纹棚工作。她做甜点时，切换化身到客桌按 E 探班。每班 14 星屑，探班另加 2 星屑，收入可在手记查看。
外出时在地面站定 15 秒，Yui 会变回常规形态。再等一会儿，她可能走近野花看看、来到你面前挥手，或在身旁坐下。继续赶路就会恢复宠物跟随；空中悬停不会变回人形。

<p align="center">
  <strong>Nekotabi · 猫旅</strong><br>
  为 <a href="https://github.com/Project-N-E-K-O/N.E.K.O">N.E.K.O</a> 制作的猫娘大世界生活插件<br>
  Apache-2.0 · made by <a href="https://github.com/miaoluoxue">miaoluoxue</a>
</p>
