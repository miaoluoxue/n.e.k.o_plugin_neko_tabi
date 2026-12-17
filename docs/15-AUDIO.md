# 15 · 音频系统

音频是第一个独立的小系统切片：先把“有声音、能调音量、随场景变化”跑通，再补更多曲目和家具/室内音效。

## 1. 目标与边界

- 首次用户手势后解锁 WebAudio，不自动播放。
- 四条总线：总音量、音乐、音效、环境声；设置写入 `state.settings` 并随存档保存。
- 一次性音效走事件表；环境声按地点、时段、天气与飞行状态交叉淡入；音乐按标题/家/白天/黄昏/夜晚/城镇/飞行切换。
- 不把音频文件当代码依赖；所有音频都在 `assets/manifest.json` 登记，未登记不得播放。
- 首版不做 HRTF、3D 卷积、动态混响和语音。

## 2. 代码结构

| 文件 | 职责 |
|---|---|
| `src/audio/sounds.js` | 声音名、随机变体、音乐情绪、环境声权重、脚步选择 |
| `src/audio/audio.js` | WebAudio 图、解码缓存、一次性音效、循环、音乐 deck、导演与事件绑定 |
| `src/ui/settings.js` | 音频设置区 |
| `src/core/settings.js` | 音量与静音默认值 |

系统在 `systems.manifest.json` 中位于 `ui` 之后、`world3d` 之前，更新时能读到本帧玩家位置。

## 3. WebAudio 图

```text
master → compressor → destination
  ├ music bus
  ├ sfx bus
  ├ ui bus
  └ ambience bus
```

- 每个总线是一个 `GainNode`；设置变化时用 `setTargetAtTime` 平滑过渡。
- 一次性音效为 24 个声部上限；超过时停止最早的声音。
- 解码缓存上限 64 个条目；正在播放或等待的声音不回收。
- 环境声与音乐按 `loop=true` 播放；音乐读取 manifest 的 `loopStart`，从副歌/循环点开始。
- 位置音效按相机距离衰减并做简单立体声左右定位；没有相机时按全音量播放。

## 4. 解锁与首帧

- `pointerdown`、`keydown`、`touchstart` 任一发生才创建 `AudioContext`。
- 标题页第一次点击时先尝试播放 `bgm_title`，标题关闭后 2.5 秒交叉淡入到当前场景音乐。
- 静音时不启动新的音乐与环境声，但保留已经建立的节点；取消静音后由导演重新选择。
- 设置面板打开后仍可试听音量变化。

## 5. 音效映射

| 事件 | 声音 |
|---|---|
| 按钮/选项/关闭 | `ui_select` / `ui_move` / `ui_close` |
| 购买 | `buy` + `coin` |
| 抚摸/喂食/送礼 | `chime` + `cloth` / `pickup` / `pickup_gem` |
| 关系阶段 | `levelup` |
| 发现地点 | `bell` + `coin` |
| 传送 | `teleport` |
| 法阵解锁 | `lock_open` + `chime` |
| 小屋打包/展开 | `cloth` / `door_open` + `step_wood` |
| 商店/手记/行囊 | `book_open` / `book_close` / `ui_open` / `ui_close` |
| 模式切换 | `ui_toggle` |
| 上下扫帚、闪避、挥击 | `broom_boost` / `broom_turn` |
| 灵诀起手 | `charge`，蓄满再响一次 `bell` |
| 八系施法 | `cast_fire` / `cast_water` / `cast_ice` / `cast_wind` / `cast_thunder` / `cast_earth` / `cast_sun` / `cast_moon` |
| 灵诀命中 | `hit_fire` / `hit_water` / `hit_ice` / `hit_thunder` / `hit_sun` / `hit_wood`；大范围爆炸用 `explosion_small/large` |
| 元素反应 | 蒸雾 `steam`、冻结/碎裂 `ice_shatter`、导电 `zap` |
| 砍树 | `hit_wood` / `wood_break` |
| 脚步 | 草地/石板/木地板/水面四类，按 `world.surfaceAt` 选 |
| 扫帚飞行 | 循环 whoosh，速度低于 2.5 m/s 时不响 |

脚步按移动距离触发，走路约每 1.8 m、跑步约每 2.3 m；暂停面板、标题页、观察模式和飞行时停止。

## 6. 音乐导演

| 情绪 | 条件 | 曲目 |
|---|---|---|
| `title` | 标题页 | `bgm_title` |
| `flight` | 飞行速度 > 7 m/s 持续 2 秒 | `bgm_flight` |
| `town` | 距离商店 < 68 m | `bgm_town` |
| `home` | 距离已展开小屋 < 48 m 且不是夜晚 | `bgm_home` |
| `night` | 夜晚 | `bgm_night` |
| `dusk` | 黄昏 | `bgm_dusk` |
| `sun` | 其他白天时段 | `bgm_sun` |

- 情绪切换需要持续 2.5 秒（飞行 1.5 秒，标题立即），避免边界来回切歌。
- 交叉淡入默认 3 秒；标题离开 2.5 秒。
- 音乐 deck 按 id 复用；同一曲目不会重复从头开始。

## 7. 环境声导演

| 声音 | 条件 |
|---|---|
| `amb_meadow` | 白天、远离城镇与水面的陆地 |
| `amb_forest_dusk` | 黄昏陆地 |
| `amb_night` | 夜晚陆地 |
| `amb_town` | 靠近商店 |
| `amb_lake` | 周围水面采样 |
| `amb_mountain` | 岩石区域或海拔升高 |
| `amb_rain` | 下雨 |
| `amb_wind_high` | 大风、雪天或飞行中 |

- 水面比例用玩家周围 8 个方向、14 m 与 32 m 两圈采样。
- 环境声床在权重为 0 后淡出 3 秒，10 秒后释放。
- 同一时间通常只有 1–3 条床在响。

## 8. 设置与存档

`SETTINGS_DEFAULTS` 新增：

```js
master: 0.8,
music: 0.55,
sfx: 0.85,
ambience: 0.7,
mute: false,
```

设置面板“音频”区提供总音量、音乐、音效、环境声与静音。修改立即生效，`saveSettings` 写回存档。

## 9. 素材与授权

本切片共 94 个音频文件，全部在 `assets/manifest.json` 登记：

- 10 段环境声：CC0，作者与来源逐条保留（freesound / OpenGameArt）。
- 7 首配乐：majo-no-tabitabi 原创配乐，作者已授权 Nekotabi 使用；保留曲名与作者署名，不作为独立素材包再分发。
- 77 个音效：多数 CC0（Kenney、rubberduck、PWL 等）；八系施法与受击中的 8 个音效为 leohpaz 的 CC BY 4.0，砍树用的 `hit_wood`、`wood_break` 与灵诀命中的 `hit_sun` 来自 majo 素材表登记的 CC0 源。
- `sfx_broom_tailwind` 为参考项目原创音频，按作者授权使用。

新增音频必须先登记 `type: "audio"`、`file`、`author`、`license`、`source`，再写 `CREDITS.md`。

## 10. 验收

1. 首次打开标题页前没有 `AudioContext`。
2. 点击开始/继续后 `AudioContext.state === 'running'`，标题音乐或场景音乐开始播放。
3. 设置面板出现五个音频项；拖动总音量、静音后总线增益立即变化。
4. 进入游戏后至少有一条环境声床；靠近湖面出现 `amb_lake`，下雨出现 `amb_rain`。
5. 购买、抚摸、传送、发现地点都有对应音效。
6. 飞行时有 whoosh 循环，悬停时停止。
7. 控制台无 404、无解码错误。

无头验证可用 `?world=flat` 降低渲染负担；SwiftShader 下解码与淡入会明显变慢，以 10–15 秒后的状态为准。

## 11. 未做与后续

- 更完整的室内环境声与按房间/门状态变化的声学滤波仍待扩展；当前已接入基础室内混音与门内外音量过渡。
- 家具交互音效（床、灶台、浴缸、电视）随 H5 家具交互接入。
- 节日/战斗/结局曲目暂不进入首版导演；文件已在参考素材中，但未复制。
- 音量按总线线性映射，后续可改为等响度曲线。
- Safari 对 OGG/Vorbis 的支持不一致；如果目标包含 Safari，需要补 AAC/MP3 版本或转码流程。
