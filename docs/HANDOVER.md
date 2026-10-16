# 星界幸存者 · 交接文档 HANDOVER

> 日期：2026-10-16 19:45 ｜ 基线：`4e2a748` P0 + `885a42f` 双端改造 + `44b7045` 小程序三崩溃修复
> 交接对象：枫岚 ｜ 下次接手：任何成员/会话，先读本文第 2 节「待拍板」再动手

---

## 0. 30 秒速读

| 项 | 状态 |
|---|---|
| 网页端 | ✅ 能跑，构建通过（35 modules，46.76KB） |
| 小程序端 | ✅ **本地预验 12/12 全过**（静态扫描 + node:vm 无头冒烟）；⏳ 真机未测（需微信开发者工具，本机未装） |
| P0 四项修复 | ✅ 已提交 `4e2a748` |
| 双端改造 | ✅ 已提交 `885a42f`（20 文件 +730/-89） |
| 小程序三崩溃修复 | ✅ 已提交 `44b7045`（8 文件 +248/-41）：game.js TS 语法/window 引用/modulepreload polyfill |
| 待枫岚拍板 | 1 件：装微信开发者工具做真机验证（E1），还是直接进 P1 |

---

## 1. 已交付资产清单

### 1.1 已入库（git）

`4e2a748 feat(P0): 统一事件总线/结算锁+赏金/怪弹池化+二关接线+小程序平台壳`（12 文件 +251 行）

| 修复 | 文件 | 效果 |
|---|---|---|
| P0-1 统一总线 | `utils/EventEmitter.ts` 删全局单例 | 进出战斗订阅不再翻倍 |
| P0-2 结算锁+赏金 | `scenes/PlayScene.ts` `claimed` 锁 + `+50` 对账 | 连点只发一次金币；胜利文案与代码一致 |
| P0-3 怪弹池化 | `systems/Spawner.ts` `MAX_ALIVE=120` + `enemyPool`/`bulletPool` | 手机后期不再 GC 卡死 |
| P0-4 二关接线 | `config/stages.ts` `bossId/spawnAfter` + `enemies.ts` `BOSSES` 查表 + 二号 Boss | 第 2 关刷炽炎领主（120s/420血），不再骗按钮 |
| P0-5 平台壳 | `src/platform/Platform.ts` 新建 | 双端抽象起点 |

### 1.2 已入库（双端兼容 + 小程序修复，2026-10-16 晚）

**`885a42f feat(双端)`**（20 文件 +730/-89）＋ **`44b7045 fix(小程序)`**（8 文件 +248/-41）

| 文件 | 改动 |
|---|---|
| `src/platform/Platform.ts` | 接口扩 5 方法：`screenWidth/Height` `onScreenResize` `pixelRatio` `mountCanvas` `requestFrame`（L1 修复后原 `add/removeGlobalListener` 死代码已删） |
| `src/core/Game.ts` | 小程序优先取 `GameGlobal.canvas`；帧循环/resize/点击派发/视口全走 platform；点击监听挂 canvas（L1 修复） |
| `src/input/InputManager.ts` | 小程序关闭键盘鼠标注册（无物理键）；半屏判定走 `platform.screenWidth()` |
| `src/entities/Enemy.ts` `OrbitalWeapon.ts` | `performance.now()` → `platform.now()` |
| `src/scenes/{Menu,Play,Boot}Scene.ts` | `window.innerWidth/Height` → `platform.screenWidth/Height()`（全部 UI 坐标） |
| `src/config/GameConfig.ts` | resize 监听走 `platform.onScreenResize` |
| `src/main.ts` | `(window as any).game` → `globalThis`（小程序无 window，44b7045） |
| `vite.config.ts`（新建） | `build.modulePreload=false` 禁 polyfill（其 `document.createElement` 在小程序必崩，44b7045） |
| `miniprogram/` | `game.js`（触摸桥接+启动，**纯 JS 重写版**）`game.json` `project.config.json` `assets/` 产物 |
| `tools/sync-miniprogram.mjs` | `node tools/sync-miniprogram.mjs` 把 dist 产物同步进 miniprogram/ |
| `tools/smoke-miniprogram.mjs`（新建） | `node tools/smoke-miniprogram.mjs` node:vm 无头冒烟（模拟小游戏环境，12 项断言） |
| `docs/miniprogram-verify.md` | 小程序导入验证指南（16 项真机清单 + 本地预验记录 + 5 条已知限制） |

### 1.3 文档

- `docs/review-2026-10-15.md` / `.html` —— 五维完备性审查报告
- `docs/miniprogram-verify.md` —— 小程序验证指南（**枫岚下一步按它验即可**）

---

## 2. 待枫岚拍板（1 件，含推荐）

### 决策 1：真机验证 vs 直接进 P1？

> D1（双端改造提交）已于 2026-10-16 完成（`885a42f`），本节只剩方向决策。

- **E1 先做真机验证（推荐）**：本机未装微信开发者工具，需先装稳定版（约 5 分钟），然后按 `docs/miniprogram-verify.md` 第 2 节导入 `miniprogram/`，跑第 3 节 16 项清单（约 10 分钟）。理由：本地预验已证明**代码链路通**（冒烟 12/12），但真机是唯一能确认画面比例/触摸手感/帧率的环境；且三个崩溃修复全是「本地预验」抓到的，说明这个项目在小程序端的坑还没踩完。风险：低（只读验证不改码）。
- **E2 直接进 P1**：真暂停/输入清理（含 `InputManager.destroy` 小程序分支）/存档校验（M4 可改 localStorage 刷钱）/法球节拍统一（M7）/README。理由：不依赖工具安装；代价：若真机验证命中新问题（如画面比例、桥接事件细节），P1 做完还要回头，上下文来回切。风险：中。

---

## 3. 环境与命令（复现用）

```bash
cd D:/Users/00012646/WorkBuddy/星界幸存者
npm run build                 # tsc + vite build，EXIT 0
node tools/sync-miniprogram.mjs   # 同步 dist → miniprogram/
node tools/smoke-miniprogram.mjs  # 无头冒烟（node:vm 模拟小游戏环境，12 断言）
# 微信开发者工具 → 导入 miniprogram/ → 项目类型选「小游戏」→ AppID 选测试号
```

- Node v22.22.2 / npm 10.9.7；TypeScript ~6.0.2；Vite 8.3.4
- 存档 key：`glm_game_save_v1`（未迁移，老档不丢）
- 本机 Bash 工具缺陷：每条命令需前置 `export PATH="/c/Users/00012646/.workbuddy/binaries/PortableGit/versions/1.2.0/usr/bin:$PATH"`

---

## 4. 已知风险与限制（如实披露）

| # | 限制 | 影响 | 状态 |
|---|---|---|---|
| L1 | ~~菜单点击走 `window click`~~ 已修：`bindClicks` 挂 canvas（click+touchend 双通道） | 原判高 | ✅ 代码层已修 + **无头冒烟全链路验证通过**（canvas click→进 play）；真机手感待确认 |
| L2 | ~~Vite 产物 ESM 兼容性~~ 已基本排除：产物确认 IIFE 无 import/export，modulepreload polyfill 已禁，`require` 全版本可用 | 原判中 | ✅ 静态扫描确认；真机编译扫一眼 Console 即可 |
| L3 | 真机未测（画面比例/手感/帧率） | — | ⏳ 待枫岚装开发者工具跑 16 项清单 |
| L4 | `miniprogram/game.js` 触摸桥接派发手搓 DOM 事件对象，与真实 TouchEvent 有细微差异（如 `target` 缺失） | 低：InputManager 只用 identifier/clientX/clientY | 代码层已核对 + 冒烟桥接链通过 |
| L5 | 震动 `platform.vibrateShort()` 已实现无调用点 | 低 | P2 |
| L6 | `InputManager.destroy()` 在 `isMini` 下直接 return，touch 监听永不清理 | 中（隐患）：当前全仓仅 Game 构造一处 `new InputManager`，场景进出不重建故不炸；若未来场景级重建输入即泄漏 | P1 输入清理项 |
| L7 | 网页触摸端一次触摸会派发两次 scene click（touchend + 浏览器合成 click） | 低：PlayScene 结算有 `claimed` 锁；MenuScene 按钮均幂等；小程序只走桥接 touchend 不双触发 | 真机验证时顺带观察菜单 |

---

## 5. 交接检查点（四字段）

- **已完成（带证据）**：
  - P0 四项修复 + 提交 `4e2a748`（`git log` 可证）
  - 双端改造 9 文件 + 提交 `885a42f`（20 文件 +730/-89，`npm run build` EXIT 0）
  - 小程序三崩溃修复 + 提交 `44b7045`（game.js TS 语法 / main.ts window / modulepreload polyfill，bundle 47.43→46.76KB）
  - 本地预验全过：静态扫描（bundle 无 import/export/import.meta、window/document/localStorage 引用全有守卫）+ **无头冒烟 12/12**（`node tools/smoke-miniprogram.mjs`，含 canvas 点击→踏入秘境→进 play 全链路）
- **相关文件**：`src/platform/Platform.ts`、`src/core/Game.ts`、`src/main.ts`、`vite.config.ts`、`src/input/InputManager.ts`、`miniprogram/`、`tools/sync-miniprogram.mjs`、`tools/smoke-miniprogram.mjs`
- **未完成**：小程序真机未验（本机未装微信开发者工具）；P1 五项未动（真暂停/输入清理含 L6/存档校验/法球节拍/README）
- **阻塞**：无硬阻塞。L6/L7 为已记录隐患，不影响当前真机验证

---

## 6. 给枫岚的一句话原理

Platform 层就是**电源转换头**：游戏逻辑是 220V 机器，网页是国标插座、小程序是欧标插座。以前机器焊死在国标上，现在加个转换头——机器一行没改，换头插欧标。这就是双端兼容的全部秘密。
