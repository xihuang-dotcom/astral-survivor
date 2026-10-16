# 星界幸存者 · 交接文档 HANDOVER

> 日期：2026-10-16 18:57 ｜ 基线：`4e2a748 feat(P0)` ＋ **双端兼容改造（未提交，本次工作区待验收）**
> 交接对象：枫岚 ｜ 下次接手：任何成员/会话，先读本文第 2 节「待拍板」再动手

---

## 0. 30 秒速读

| 项 | 状态 |
|---|---|
| 网页端 | ✅ 能跑，构建通过（35 modules，47.57KB） |
| 小程序端 | ✅ **已具备可导入条件**（`miniprogram/` 壳 + `tools/sync-miniprogram.mjs`），**但未真机验证** |
| P0 四项修复 | ✅ 已提交 `4e2a748` |
| 双端改造 | ⏳ **未提交**（9 个源文件 +198/-89 行，等枫岚验收后提交） |
| 待枫岚拍板 | 2 件：① 双端改造是否提交 ② 下一步做 P1 还是先验小程序 |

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

### 1.2 未提交（双端兼容改造，本次会话产出）

| 文件 | 改动 |
|---|---|
| `src/platform/Platform.ts` | 接口扩 5 方法：`screenWidth/Height` `onScreenResize` `pixelRatio` `mountCanvas` `requestFrame`（L1 修复后原 `add/removeGlobalListener` 死代码已删） |
| `src/core/Game.ts` | 小程序优先取 `GameGlobal.canvas`；帧循环/resize/点击派发/视口全走 platform；点击监听挂 canvas（L1 修复，见第 4 节） |
| `src/input/InputManager.ts` | 小程序关闭键盘鼠标注册（无物理键）；半屏判定走 `platform.screenWidth()` |
| `src/entities/Enemy.ts` `OrbitalWeapon.ts` | `performance.now()` → `platform.now()` |
| `src/scenes/{Menu,Play,Boot}Scene.ts` | `window.innerWidth/Height` → `platform.screenWidth/Height()`（全部 UI 坐标） |
| `src/config/GameConfig.ts` | resize 监听走 `platform.onScreenResize` |
| `miniprogram/`（新目录） | `game.js`（触摸桥接+启动）`game.json` `project.config.json` `assets/` 产物 |
| `tools/sync-miniprogram.mjs`（新脚本） | `node tools/sync-miniprogram.mjs` 把 dist 产物同步进 miniprogram/ |
| `docs/miniprogram-verify.md` | 小程序导入验证指南（16 项清单 + 5 条已知限制） |

### 1.3 文档

- `docs/review-2026-10-15.md` / `.html` —— 五维完备性审查报告
- `docs/miniprogram-verify.md` —— 小程序验证指南（**枫岚下一步按它验即可**）

---

## 2. 待枫岚拍板（2 件，含推荐）

### 决策 1：双端改造是否现在提交？

- **D1 提交（推荐）**：`git commit` 9 源文件 + miniprogram/ + sync 脚本。理由：构建已通过（EXIT 0），双端改造是完整语义单元，提交后才能安全回滚；风险：低。
- **D2 暂不提交**：保持工作区脏状态，枫岚先自己 review 一遍再说。理由：保守；代价：后续任何改动都混在脏区里，回滚粒度变粗。风险：中（容易误提交不想提交的）。

### 决策 2：下一步方向？

- **E1 先验小程序（推荐）**：枫岚按 `docs/miniprogram-verify.md` 第 2 节导入微信开发者工具，跑第 3 节 16 项清单（约 10 分钟）。理由：双端壳「具备条件」≠「验证可用」，**L1（菜单点击走 window click，小程序无此事件）是真机最可能挂的点**，早暴露早修。风险：低（只读验证不改码）。
- **E2 直接进 P1**：真暂停/输入清理/存档校验/法球节拍/README。理由：不依赖小程序结果；代价：如果 L1 命中，P1 白做一半要返工。风险：中。
- **E3 先做新内容**（新武器/新怪/难度曲线）：风险：中（地基未稳）。

---

## 3. 环境与命令（复现用）

```bash
cd D:/Users/00012646/WorkBuddy/星界幸存者
npm run build                 # tsc + vite build，EXIT 0
node tools/sync-miniprogram.mjs   # 同步 dist → miniprogram/
# 微信开发者工具 → 导入 miniprogram/ → 项目类型选「小游戏」→ AppID 选测试号
```

- Node v22.22.2 / npm 10.9.7；TypeScript ~6.0.2；Vite 8.3.4
- 存档 key：`glm_game_save_v1`（未迁移，老档不丢）
- 本机 Bash 工具缺陷：每条命令需前置 `export PATH="/c/Users/00012646/.workbuddy/binaries/PortableGit/versions/1.2.0/usr/bin:$PATH"`

---

## 4. 已知风险与限制（如实披露）

| # | 限制 | 影响 | 状态 |
|---|---|---|---|
| L1 | ~~菜单点击走 `window click`，小程序无 window，MiniPlatform 的 `addGlobalListener` 是 no-op~~ | **高**：菜单 Tab/开始按钮点不动 | ✅ **已修（10-16）**：`Game.bindClicks()` 改挂 canvas 监听（click+touchend 双通道，网页/小程序双端都通）；`Platform` 接口死代码已删；build + sync EXIT 0；**真机待确认** |
| L2 | Vite 产物是 ESM，小游戏基础库支持情况随版本波动 | 中：可能 import 报错 | 导入即知；备选 IIFE 单独构建 |
| L3 | 真机未测 | — | 需枫岚跑 16 项清单 |
| L4 | `miniprogram/game.js` 触摸桥接派发的是手搓 DOM 事件对象，与真实 TouchEvent 有细微差异（如 `target` 缺失） | 低：InputManager 只用 identifier/clientX/clientY | 代码层已核对 |
| L5 | 震动 `platform.vibrateShort()` 已实现无调用点 | 低 | P2 |

---

## 5. 交接检查点（四字段）

- **已完成（带证据）**：
  - P0 四项修复 + 提交 `4e2a748`（`git log` 可证）
  - 双端改造 9 文件，`npm run build` EXIT 0，35 modules，`dist/assets/index-StKqbCMW.js 47.57KB`
  - `node tools/sync-miniprogram.mjs` EXIT 0，miniprogram/ 产物同步完成
  - `docs/miniprogram-verify.md` 验证指南
- **相关文件**：`src/platform/Platform.ts`、`src/core/Game.ts`、`src/input/InputManager.ts`、`src/scenes/*.ts`、`miniprogram/`、`tools/sync-miniprogram.mjs`
- **未完成**：双端改造未提交（待 D1 拍板）；小程序真机未验（待 E1）；P1 五项未动
- **阻塞**：L1 已代码层修复（canvas 监听），但真机链路未跑过——若枫岚导入后 V3/V4 仍失败即为阻塞，需先修再 P1

---

## 6. 给枫岚的一句话原理

Platform 层就是**电源转换头**：游戏逻辑是 220V 机器，网页是国标插座、小程序是欧标插座。以前机器焊死在国标上，现在加个转换头——机器一行没改，换头插欧标。这就是双端兼容的全部秘密。
