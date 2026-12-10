# Nekotabi 文档索引

本目录是项目的唯一设计来源。实现与文档冲突时，先改文档，再改代码。

| 文档 | 作用 |
|---|---|
| [00-VISION.md](00-VISION.md) | 愿景、产品形态、目标与非目标 |
| [01-GAME-DESIGN.md](01-GAME-DESIGN.md) | 核心循环、双模式、猫娘生活、世界与家 |
| [02-CAT-GIRL-AI.md](02-CAT-GIRL-AI.md) | 猫娘的需求、情感、生活、想法、天气、关系与行为决策 |
| [03-WORLD-TRAVEL.md](03-WORLD-TRAVEL.md) | 大地图、传送法阵、两层模拟、家与院子 |
| [04-HOME-BUILD.md](04-HOME-BUILD.md) | 可携带小屋、模块化建造、室内自由摆放 |
| [05-CITY-ECONOMY.md](05-CITY-ECONOMY.md) | 商店、交易、买房与城市交互 |
| [06-TECH-ARCHITECTURE.md](06-TECH-ARCHITECTURE.md) | 底座、插件边界、模块、数据与存档 |
| [07-ASSETS-LICENSING.md](07-ASSETS-LICENSING.md) | 许可、IP 隔离、素材导入与署名 |
| [08-ROADMAP.md](08-ROADMAP.md) | 阶段、里程碑、交付物 |
| [09-QA-RISKS.md](09-QA-RISKS.md) | 验收、性能预算、风险 |
| [10-GAMEPLAY-EXPANSION.md](10-GAMEPLAY-EXPANSION.md) | 大世界切片、猫娘生活、家园、城镇与旅行玩法的扩展大纲 |
| [11-DATA-LAYOUT.md](11-DATA-LAYOUT.md) | 数据目录、文件职责与命名约定 |
| [12-PITFALLS.md](12-PITFALLS.md) | 重复出现的技术坑与处理方式 |
| [13-MEMORY-AND-HOST.md](13-MEMORY-AND-HOST.md) | 插件记忆、人设、情绪与宿主事件 |
| [14-SYSTEM-MAP.md](14-SYSTEM-MAP.md) | 大功能系统地图、家园子分项、切片顺序与接口约定 |
| [15-AUDIO.md](15-AUDIO.md) | 音频总线、音效映射、音乐与环境声导演、音量设置与素材授权 |
| [16-COLLISION.md](16-COLLISION.md) | 模型碰撞规格、参考世界代理、小屋自动碰撞、玩家与平台接入 |
| [17-ACTOR-INTERACT-HOME.md](17-ACTOR-INTERACT-HOME.md) | 角色位置、交互、家产状态三份契约 |
| [18-YARD-FARM.md](18-YARD-FARM.md) | 院子耕地：花箱地块、作物成长、猫娘浇水 |
| [19-WILD-GATHER.md](19-WILD-GATHER.md) | 野外采集：大世界采集点、种子和材料掉落、长回 |
| [GIT-WORKFLOW.md](GIT-WORKFLOW.md) | 作者署名、分支、提交、推送与令牌安全 |
| [DEVELOPMENT-REQUIREMENTS.md](DEVELOPMENT-REQUIREMENTS.md) | 开发要求、仓库纪律、测试与提交规则 |

## 阅读顺序

1. 新加入的人或 AI：先读 `00-VISION.md` 和 `01-GAME-DESIGN.md`，再看 `14-SYSTEM-MAP.md` 的「1.1 当前最大缺口」。
2. 写代码前：读 `06-TECH-ARCHITECTURE.md` 和 `DEVELOPMENT-REQUIREMENTS.md`。
3. 做玩法：读对应系统文档（`02`–`05`）。
4. 提交前：读 `09-QA-RISKS.md` 的验收清单。

## 文档维护规则

- 任何玩法、系统、数据字段的变化，先更新对应文档，再动代码。
- 新增系统必须同时更新 `06-TECH-ARCHITECTURE.md` 的模块表和 `08-ROADMAP.md` 的阶段。
- 新增素材必须按 `07-ASSETS-LICENSING.md` 登记，未登记不得进入仓库。
- 文档中的数值是初始设计值，调参可以改代码，但结构性变化必须回写文档。
