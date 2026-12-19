# 13 · 插件记忆、情感与宿主接入

本文记录 Nekotabi 的插件侧陪伴状态，以及它和 N.E.K.O 宿主的边界。原则是：**记忆和情感归插件自己，宿主只提供人设、消息通道和权限审计。**

## 1. 为什么不用宿主记忆

宿主记忆、对话数据库和角色记忆卡属于高风险能力：

- `plugin_sdk.main_agent.memory:read` / `conversations:read` 会扩大插件对用户隐私的可见范围；
- 当前宿主的权限系统以声明、披露和审计为主，拒绝不一定在运行时强制阻断；
- 插件写入宿主记忆会污染角色人格，也很难回滚。

因此 Nekotabi：

- **不声明、不调用** `plugin_sdk.main_agent.memory:read`；
- **不声明、不调用** `plugin_sdk.main_agent.conversations:read`；
- **不写**宿主记忆库、对话数据库、角色记忆卡；
- 只把插件自己的事实、需求、情绪和关系写进 `data_path("memory")`。
- 前端只读的静态配置按领域放在仓库 `data/<领域>/`（如 `data/world/`、`data/economy/`），与 `data_path("memory")` 的每用户存档分开；两者都不碰宿主数据。

## 2. 插件自己的数据

```text
<plugin data>/memory/<session>.json
```

- 每个会话（频道 + 用户）一个文件；拿不到用户 ID 时使用 `default` 单人槽。
- 原子写入，失败只记日志，不阻断游戏。
- 同时只保留有限事件（最近 40 条）和事实（最多 80 条）。
- 存档字段：`needs`、`relationship`、`emotions`、`facts`、`recent`、`counters`、`last_seen_at`、`last_announce_at`。
- 离线最多推进 7 天；超出后按 7 天计算，避免长期不登录导致数值异常。
- 这些文件删除后即可清空插件记忆，不影响宿主。

代码：

| 模块 | 职责 |
|---|---|
| `backend/memory.py` | 事实、需求、关系、事件与离线衰减 |
| `backend/emotion.py` | excitement / curiosity / proud / upset / sleepy 五条情绪弧 |
| `backend/state_store.py` | 插件数据目录下的原子 JSON 存储 |
| `backend/session.py` | 从 `_ctx` 解析每用户存储 id |
| `backend/companion.py` | 把事实组合成给宿主的上下文 |
| `backend/persona.py` | 只读宿主人设 |
| `backend/host_messages.py` | 官方 `push_message` 适配 |
| `backend/plugin.py` | `@neko_plugin` 入口、UI context、entry 与 message |

## 3. 宿主能力使用矩阵

| 能力 | 用途 | 约束 |
|---|---|---|
| `push_message` | 在重要事件后注入插件事实，让当前猫娘人设自然回应 | 只走官方通道；默认 `ai_behavior="read"`；120 秒冷却；不写聊天数据库 |
| 宿主角色配置只读 | 读当前猫娘名字、称呼、特质、一句话台词、行为特点 | 只读 `config/characters*.json`；缓存 5 秒；找不到就用默认人设 |
| `data_path()` | 插件自己的每用户 JSON 存档 | 只写插件数据目录 |
| `self.store` | 未使用；避免把长期记忆混进宿主键值状态 | — |
| 宿主记忆 / 对话 | **不使用** | 不声明 `memory:read` / `conversations:read` |
| 网络 / 环境变量 / 进程 / 截图 / 键鼠 | **不使用** | 不需要这些权限 |

### 3.1 人设获取

`backend/persona.py` 按以下顺序找宿主配置：

1. 插件配置里的 `host_root`（显式指定，便于开发和打包版）；
2. 插件目录本身和向上若干级父目录（宿主安装路径通常是 `<host>/plugin/plugins/neko_tabi`）；
3. `sys.modules` 中 `main_server` / `main_logic` / `launcher` / `config` 的位置；
4. 当前工作目录；
5. 每个根下的 `config/characters/zh-CN.json`、`zh_CN.json`、`en.json`、`config/characters.json`。

只读取以下字段，不写回：`昵称/name`、`核心特质/traits`、`一句话台词/description`、`行为特点/habits`、`厌恶/dislikes`、`自称`、`主人.昵称`。找不到时使用 `Persona(name="喵喵", user_call="主人")`。

### 3.2 对话注入

`push_message` 只发送**事实上下文**，不发送固定猫娘台词：

```text
[Nekotabi] 当前角色是{name}，称呼主人为{user_call}。
插件记录：...；刚刚发生：...；关系阶段：...；当前情绪：...。
请用当前角色口吻自然提及这些插件事实；不要编造未列出的细节，
也不要声称写入了宿主记忆、读取了宿主对话或修改了宿主代码。
```

- 默认 `visibility=[]`、`ai_behavior="read"`：不直接占聊天框，下一次用户开口时由宿主模型自然带入。
- 只有 `relationship_stage`、`first_home`、`promise_kept`、`achievement`、`offline_return` 等事件默认注入；普通抚摸、购买只记本地。
- 冷却时间在 `plugin.toml` 的 `announce_cooldown_s`，默认 120 秒。
- 不把消息正文写进日志；只记录 `submitted` / `reason`。

## 4. 权限声明

`plugin.toml` 只声明实际使用的高风险能力：

```toml
[permissions.require."plugin_sdk.main_agent.messages:push"]
reason = "重要事件时通过宿主官方 push_message 注入插件事实。"

[permissions.require."system.fs:read"]
reason = "只读宿主 config/characters*.json 中的当前猫娘人设，用于称呼与口吻。"

[permissions.require."system.fs:write"]
reason = "只写插件自己的 data_path(\"memory\") 每用户 JSON 存档。"
```

- 不声明 `plugin_sdk.main_agent.memory:read`。
- 不声明 `plugin_sdk.main_agent.conversations:read`。
- 不声明 `system.network:*`、`system.process:spawn`、`system.env:read`。
- `system.fs:read` 的说明只写人设配置，不扩大到记忆库、对话库或整机文件。
- `system.fs:write` 只用于插件数据目录；静态扫描会看到文件写入 API，所以明确声明，运行时仍受“插件私有目录豁免”约束。
- `hosts` 字段没有使用；它不是白名单，不能当作安全边界。

宿主权限当前更接近“声明 + 披露 + 审计”，`REFUSES_CALLS` 仍可能只记录 `would_deny`。因此插件自己也要做约束：

- 只读固定路径的人设文件；
- 只写 `data_path("memory")`；
- 不读取无关环境变量；
- 不把原始对话写入日志或存档；
- 对 `push_message` 的失败做降级，不阻塞游戏。

## 5. 事件与状态

前端或宿主适配层通过 `neko_tabi_event` 写入事件：

```json
{ "kind": "pet", "text": "在湖边摸了摸猫娘", "tags": ["pet", "lake"] }
```

常见事件：

| kind | 效果 |
|---|---|
| `pet` | 心情、社交、亲密、信任上升 |
| `shared_meal` | 饱腹、社交、心情、亲密上升 |
| `eat` / `sleep` / `bath` | 对应需求恢复 |
| `play` / `walk_together` | 心情上升，精力小幅下降 |
| `promise_kept` / `promise_broken` | 信任、羁绊变化 |
| `relationship_stage` | 关系阶段事件，可注入 |
| `first_home` | 第一次安家，可注入 |
| `offline_return` | 离线归来，可注入 |

`neko_tabi_state` / UI `dashboard` 返回公开快照：需求、关系、阶段名、情绪、最近事件、事实摘要和计数。`neko_tabi_recall` 返回插件自己的事实摘要，供聊天里的猫娘回忆；它**不是**宿主记忆查询。

### 5.1 S3 · 插件私有生活手记

`src/plugin/life-diary.js` 的 `reportLifeDiary(row)` 只选取 `{day,kind,id,price,key?}`，通过现有 `reportHostEvent('life_diary', JSON.stringify(row))` 发送。外层仍是 `neko_tabi_event`；`text` 是结构化载荷，不是叙述。沿用宿主路径检查、CSRF、有限队列与重试，本地模式不发送。HTTP 受理不代表已落盘。

- `day` 是正安全整数，`price` 是非负安全整数。`id` 和可选 `key` 是稳定标识（字母、数字、点、冒号、下划线、短横线，分别最多 80、160 字符），不放昵称或正文。
- `kind` 只接受 `paid`、`soldOut`、`stock`、`bag`、`wage`、`tip`、`refund`、`weekly`、`sale`、`wish`、`shared`。
- `backend/life_diary.py` 按现有会话 ID 原子保存至 `data_path("memory")/life_diary/<session>.json`，格式 `{version:1, entries:[]}`。旧档无需修改，首次接收时创建。按接收顺序保留最近 40 条；窗口内优先按 `key` 去重，无键按四字段去重。重试复用原键，同日同价多笔需传不同的事件键。重复不刷新次序；淘汰后不保证去重。
- `backend/plugin.py` 在普通记忆逻辑前分流，返回 `recorded` 和 `count`；非法载荷或存储不可用返回错误，不退回普通事件。即使传入 `announce` 也不推送，不进事实、情绪、回忆、公开快照或聊天。无插件数据路径时禁用手记。

接线位置：在 `src/economy/economy.js` 导入 `import { reportLifeDiary } from '../plugin/life-diary.js';`，在 `remember()` 追加新记录后调用 `reportLifeDiary(this.history.at(-1));`。只在新增时发送，不在读档或每帧重放。适配器不会自动挂接现有玩法。

## 6. 与前端的关系

- 当前前端仍可用本地存档和 mock HostBridge 独立运行。
- 接入宿主后，前端把重要事件通过 `/runs` 调用 `neko_tabi_event`；面板状态通过 `state:read` / `context_dashboard` 读取。
- 事件桥在 `src/plugin/host-events.js`：只在路径包含 `/plugin/neko_tabi/ui` 时发送，开发服务器和 `file://` 自动跳过；写入请求按宿主文档携带 CSRF token。
- 当前上报：抚摸、喂食、送礼、地点发现、离线归来、购买、传送、小屋打包/展开、关系阶段变化。普通移动和每帧状态不上报，避免刷接口。
- 插件注册 `dist/`。宿主对 `/plugin/neko_tabi/ui/` 固定返回 `no-store`，其他文件统一使用插件给出的缓存策略。显式 `ui/index.html` 走普通文件路由，因此构建入口先将它和无尾斜杠的 `ui` 导向 `ui/`，保留查询参数和片段。确认入口地址后才挂载模板和加载模块，防止浏览器提前按错误目录请求文件。
- 带指纹的构建使用 `public, max-age=31536000, immutable`。更新时入口指向新目录，未变的大资源沿用原 URL。旧构建回退到 `no-cache`。宿主的 `FileResponse` 即使发出 `ETag` 也可能对条件请求返回完整的 `200`，不能依赖 `304` 来节省传输。
- 前端“离线摘要”是本地体验层；后端 `last_seen_at` 的 7 天推进是插件持久层。两者最终由后端状态作为权威，再回流到前端。

## 7. 测试

```bash
python3 -m py_compile __init__.py backend/*.py tests/*.py
python3 -m unittest discover -s tests -p 'test_backend_memory.py' -v
python3 -m unittest discover -s tests -p 'test_life_diary.py' -v
node --test tests/life-diary.test.mjs
```

测试覆盖：记忆衰减与 7 天上限、关系阶段、人设只读解析与回退、事实上下文、每用户 JSON 隔离、`push_message` 形状与冷却。

宿主验收：重启插件，打开开发者工具的「网络」面板，取消勾选「停用缓存」。普通打开面板两次，确认第二次重新获取入口，未变的 GLB、纹理、音频和脚本从本地缓存读取。更新一个脚本并重新构建后，确认加载新模块，未改的模型 URL 不变。强制刷新会绕过缓存，不用它判断命中率。
