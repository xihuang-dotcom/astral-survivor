# 星界幸存者 Star Realm Survivors

二次元魔法少女「幸存者 like」割草游戏。双摇杆操作（左移动 / 右瞄准开火），打怪升级三选一强化，击杀 Boss 通关解锁新关卡。

- **网页端**：Vite + TypeScript + Canvas 2D 手写引擎，无前端框架、无后端
- **小程序端**：微信小游戏（`miniprogram/` 壳 + 平台抽象层，共用同一套游戏代码）

## 快速开始（网页）

```bash
npm install
npm run dev        # 本地开发（--host，可手机同网段访问）
npm run build      # tsc 类型检查 + vite 构建 → dist/
npm run preview    # 预览构建产物
```

操作：移动端**左半屏拖动=移动，右半屏按住拖动=瞄准连发，轻点=单发**（自动瞄准最近敌人）；PC 用 **WASD** 移动、**鼠标**瞄准开火（单击=单发，按住=连发）。贴近敌方子弹"擦弹"充能（满能量触发星辰爆发），左上角 **⏸** 暂停。

## 小程序端

```bash
npm run build                 # 1. 构建
node tools/sync-miniprogram.mjs   # 2. 同步产物到 miniprogram/
node tools/smoke-miniprogram.mjs  # 3. 无头冒烟（node:vm 模拟小游戏环境，12 项断言）
# 4. 微信开发者工具 → 导入 miniprogram/ → 项目类型选「小游戏」→ AppID 测试号
```

真机验证清单与排障见 `docs/miniprogram-verify.md`。
小游戏运行时**没有 window/document**，一切端差异都经 `src/platform/Platform.ts` 屏蔽——
新增全局 API 调用前先问一句：小程序有没有它？

## 验证链路（改完代码跑一遍）

| 命令 | 验什么 |
|---|---|
| `npm run build` | 类型 + 构建（EXIT 0 才算过） |
| `node tools/sync-miniprogram.mjs` | 小程序产物同步 |
| `node tools/smoke-miniprogram.mjs` | 启动链路/场景切换/触摸桥接/L1 点击全链（无头，不需开发者工具） |
| `node tools/test-env-quirks.mjs` | 残缺环境三态（原生运行时/DevTools 残缺 document/Electron window≠globalThis）壳不崩、canvas 挂位正确 |
| `node tools/test-save-sanitize.mjs` | 存档清洗回归（改档刷钱路径封死，17 断言） |

## 目录结构

```
src/
  core/        Game 主循环 · SceneManager · 存档(SaveData) · 相机 · 事件总线
  scenes/      Boot(启动) → Menu(出击/天赋/衣橱) → Play(战斗)
  entities/    Player · Enemy · 三武器(飞弹/法球/神雷) · 子弹 · 掉落物
  systems/     Spawner 刷怪(对象池, 同屏上限 120) · 粒子
  input/       InputManager 双摇杆（网页兼键鼠）
  platform/    Platform 抽象层：WebPlatform / MiniPlatform 运行时自动选择
  config/      武器/敌人/关卡/皮肤 全部数据表（改平衡只动这里）
  utils/       对象池 · 事件总线 · 伤害飘字
miniprogram/   微信小游戏壳（game.js 触摸桥接 + 构建产物）
tools/         sync-miniprogram · smoke-miniprogram · test-save-sanitize
docs/          审查报告 · 交接文档 · 小程序验证指南
```

## 存档

- 网页：`localStorage`，key `glm_game_save_v1`；小程序：`wx.setStorageSync` 同 key
- 读档走 `SaveManager.sanitize()` 清洗：金币/关卡/皮肤/天赋全部类型+范围钳制，F12 改档刷钱无效

## 文档

| 文档 | 内容 |
|---|---|
| `docs/HANDOVER.md` | 交接文档：进度状态、待拍板决策、已知风险 L1-L7 |
| `docs/miniprogram-verify.md` | 小程序真机验证：导入步骤 + 16 项清单 + 排障 |
| `docs/review-2026-10-15.md` | 五维完备性审查报告（S/M/N 分级问题清单） |
