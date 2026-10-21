# 星界幸存者 · 微信小游戏端架构设计

> 日期：2026-10-17 ｜ 基线：git `2b787ec` ｜ 版本：0.1.0
> 依据：`docs/launch-plan.md`（决策 A：WorkBuddy 发布链先试；决策 B：B-1 纯单机首发，不接云服务）
> 撰写：微信小程序开发工程师（Expert 会话），全部内容对照实际代码核实，非概念稿

---

## 0. 结论先行（30 秒版）

1. **形态定性**：本项目是微信「**小游戏**」（`game.json` 结构，`compileType: "game"`），不是普通「小程序」（`app.json` + pages）。这是微信对游戏类目的专用形态——**无 WXML/WXSS 页面栈，无 app 生命周期**，整个游戏跑在一张全屏 Canvas 上。
2. **架构一句话**：一套 TypeScript 游戏代码（34 模块）→ Vite 构建为 IIFE 单包（49.28KB）→ 平台抽象层（Platform）屏蔽端差异 → 极薄小游戏壳（`miniprogram/game.js`，88 行纯 JS）负责画布注册 + 触摸桥接 + 加载产物。
3. **发布形态**（对应方案决策 B-1）：纯单机、**零网络请求、零后端、零用户数据收集**，存档走 `wx.setStorageSync` 本地保存——隐私接口声明为空即可过审。
4. **二期预留**：云存档/排行榜（方案 B-2）的唯一接入点是 `Platform.storage`，届时新增一个 `CloudStorage` 实现替换即可，游戏逻辑零改动。
5. **当前验证状态**：本地验证链全绿（构建/无头冒烟 12 项/存档清洗 12 项）；**真机 16 项清单未验**——发布试用版后扫码即是真机验证。

---

## 1. 架构总览（分层图）

```
┌───────────────────────────────────────────────────────┐
│  微信小游戏运行时（wx.* 全局 / GameGlobal / 无 window、document）│
├───────────────────────────────────────────────────────┤
│  壳层  miniprogram/game.js（88 行纯 JS，无编译环节）         │
│    ① wx.createCanvas() 注册主画布 → GameGlobal.canvas    │
│    ② wx.onTouch* → 手搓 DOM 事件 → canvas.dispatchEvent  │
│    ③ require('./game-main.js') 加载构建产物               │
├───────────────────────────────────────────────────────┤
│  产物层  game-main.js（Vite IIFE 单包，无 import/export）    │
│          + assets/index-*.js|.css（由 sync 脚本同步）      │
├───────────────────────────────────────────────────────┤
│  平台抽象层  src/platform/Platform.ts                     │
│    detect()：有 globalThis.wx → MiniPlatform，否则 Web   │
├───────────────────────────────────────────────────────┤
│  引擎层  src/core/   Game 主循环 · SceneManager ·         │
│          SaveManager(存档清洗) · Camera · 事件总线        │
│  场景层  src/scenes/ Boot(加载) → Menu(出击/天赋/衣橱)      │
│          → Play(战斗) 三场景状态机                        │
│  实体层  src/entities/ Player · Enemy · 三武器 · 子弹     │
│  系统层  src/systems/  Spawner 刷怪(对象池,同屏≤120)        │
│  输入层  src/input/   InputManager 双摇杆(左移/右瞄)        │
│  数据层  src/config/  武器/敌人/关卡/皮肤 全部数据表驱动      │
└───────────────────────────────────────────────────────┘
```

设计原则：**游戏逻辑一行代码不感知「自己在哪个端」**。所有端差异（存储、时间、屏幕、帧调度、可见性、震动）收敛到 Platform 一个文件；网页与小游戏共享其余全部代码。

---

## 2. 壳层设计（miniprogram/，4 文件）

| 文件 | 职责 | 关键约束 |
|---|---|---|
| `game.js` | 小游戏入口：注册画布 / 触摸桥接 / 加载产物 | **必须纯 JS**——小游戏运行时直接执行，任何 TS 注解即 SyntaxError 黑屏（`44b7045` 教训） |
| `game.json` | 运行配置：`deviceOrientation: portrait` 竖屏、`showStatusBar: false` | 小游戏形态特有，无 pages 字段 |
| `project.config.json` | 工程配置：`compileType: "game"`、基础库 3.8.12、appid（当前 `touristappid` 占位） | C1：发布前替换为真实 AppID（试用版不需要） |
| `assets/` | Vite 构建产物（IIFE bundle + 入口副本 `game-main.js`） | 由 `tools/sync-miniprogram.mjs` 从 dist/ 同步，**不手改** |

### 2.1 三大职责详解

**① 画布注册**：小游戏首次调用 `wx.createCanvas()` 返回上屏主画布，壳把它挂到 `GameGlobal.canvas`；`Game` 构造时小程序分支优先读取它（`src/core/Game.ts` L36-38），网页分支才走 DOM 查询。

**② 触摸桥接**：小游戏**没有 DOM touch 事件流**。壳把 `wx.onTouchStart/Move/End/Cancel` 翻译成 DOM 风格事件对象（identifier/clientX/clientY…），`canvas.dispatchEvent()` 派发——`InputManager` 监听的就是 canvas，**与网页路径同一套代码，零改动**。
> 已知限制 L4：手搓事件对象缺 `target` 等字段，与真实 TouchEvent 有细微差异。当前 InputManager 只用 identifier/clientX/clientY，冒烟已验桥接链；真机若异常优先查此处。

**③ 产物加载**：`require('./game-main.js')` 直接执行 IIFE 单包。产物**无 import/export/import.meta**（`vite.config.ts` 已禁 modulepreload polyfill——它会在产物顶层执行 `document.createElement`，小游戏无 document，启动即崩，同样 `44b7045` 修复）。

---

## 3. 平台抽象层（核心机制，src/platform/Platform.ts）

### 3.1 接口清单（12 项）

| 接口 | 网页实现 WebPlatform | 小游戏实现 MiniPlatform |
|---|---|---|
| `name` / `isMini` | `'web'` / false | `'miniprogram'` / true |
| `storage` | localStorage（try/catch 包裹） | `wx.get/setStorageSync`（缺 API 返 null） |
| `now()` | performance.now（缺则 Date.now） | Date.now |
| `vibrateShort()` | 空实现 | `wx.vibrateShort({type:'light'})`（已实现，暂无调用点，P2） |
| `screenWidth/Height()` | window.innerWidth/Height | `wx.getWindowInfo()`（失败兜底 375/667） |
| `onScreenResize(cb)` | window resize | `wx.onWindowResize`（旧库缺则静默降级） |
| `pixelRatio()` | devicePixelRatio | 固定 1（小游戏画布无需 DPR 缩放） |
| `mountCanvas()` | document.body.appendChild | no-op（画布由框架托管） |
| `requestFrame(cb)` | requestAnimationFrame | 优先全局 rAF，无则 setTimeout 16ms 兜底 |
| `onVisibilityChange(cb)` | document.visibilitychange | `wx.onAppHide/onAppShow` |

**运行时检测**（`detect()`）：`globalThis.wx` 存在且有 `getStorageSync`/`getSystemInfoSync` → MiniPlatform，否则 WebPlatform。游戏启动瞬间自动完成，无配置项。

### 3.2 一句话原理（给枫岚）

Platform 层是**电源转换头**：游戏逻辑是 220V 机器，网页是国标插座、小游戏是欧标插座。以前机器焊死在国标上；现在加个转换头，机器一行没改，换头插欧标——这就是双端兼容的全部秘密。以后加任何新全局 API，先问一句：**小程序端有没有它？** 没有就进 Platform 接口。

---

## 4. 数据流（五条链路）

### 4.1 启动链
```
微信打开小游戏 → game.js 执行 → 注册 GameGlobal.canvas → 接触摸桥接
  → require(game-main.js) → main.ts → new Game(config)
  → 优先取 GameGlobal.canvas → new SceneManager/InputManager/Camera
  → BootScene(0.1s 加载页) → MenuScene(星界主菜单)
```

### 4.2 帧循环
```
platform.requestFrame → loop(t, token)
  ├ dt 钳制 ≤0.1s（切后台回来不瞬移）
  ├ scene.update(dt)   ← 逻辑帧
  ├ ctx.setTransform(dpr) + clearRect + scene.render(ctx) ← 渲染帧
  ├ input.renderJoystick(ctx) ← 虚拟摇杆 UI
  └ platform.requestFrame(loop) ← 自续
```
**代际 token 防双循环**：`pause()` 使 `loopToken++` 作废在途回调链；`resume()` 幂等（`isRunning` 判重）——切后台再回来不会并发两条主循环（P1-1 真暂停）。

### 4.3 触摸链（双摇杆）
```
手指按压 → wx.onTouchStart → bridgeTouch → canvas.dispatchEvent('touchstart')
  → InputManager（监听在 canvas 上）
  ├ 左半屏触点 → moveStick 移动摇杆（角色跟随；左指永不登记攻击）
  ├ 右半屏触点 → aimStick 瞄准摇杆（按住拖动=瞄准连发，拖动实时改向；轻点=单发自动瞄准）
  └ 多指 identifier 区分，互不抢占
点击链（按钮/UI）：touchend → Game.emitSceneClick → 事件总线 `scene_<name>_click`
```
键盘/鼠标注册在 `!platform.isMini` 守卫内，小游戏端不注册（无物理键）。

### 4.4 存档链
```
游戏内写档 → SaveManager.save() → platform.storage.setItem
  → wx.setStorageSync('glm_game_save_v1', JSON)   ← 小游戏端
读档 → SaveManager.load() → sanitize() 清洗 → 运行时数据
```
**清洗规则**（P1-3，防 F12/改机工具刷钱）：每个字段类型+范围钳制（金币上下限、关卡∈{1,2}、皮肤/天赋白名单），非法值静默回退默认值，只丢坏字段不毁整档。`tools/test-save-sanitize.mjs` 12 项断言回归。

### 4.5 可见性链（切后台）
```
wx.onAppHide → platform.onVisibilityChange(true) → game.pause()（断帧循环，省电防漂移）
wx.onAppShow → platform.onVisibilityChange(false) → game.resume()（开新链）
```

---

## 5. 技术规范与红线（新增/修改代码必查表）

| # | 规范 | 违反后果 | 把关手段 |
|---|---|---|---|
| N1 | `miniprogram/game.js` 禁 TypeScript 语法 | 启动 SyntaxError 黑屏 | 冒烟测试第一关 |
| N2 | 产物必须 IIFE，禁 import/export/import.meta | `require` 加载报错 | `grep -c "^import" miniprogram/game-main.js` 应为 0 |
| N3 | 游戏代码禁裸用 window/document/localStorage/performance | 小游戏端 ReferenceError | 静态扫描（冒烟前置步骤）+ 新 API 先过 Platform |
| N4 | `vite.config.ts` 保持 `modulePreload: false`（注意大写 P） | polyfill 顶层 document.createElement 即崩 | 改构建配置必须重跑全链 |
| N5 | 同屏敌弹上限 120（对象池复用） | 真机后期 GC 卡死 | Spawner MAX_ALIVE 钳制 |
| N6 | 存档读写必经 SaveManager（自动 sanitize） | 改档刷钱 | test-save-sanitize 回归 |
| N7 | 改完代码四连跑：build → sync → smoke → save-sanitize，全 EXIT 0 | 产物与代码脱节 | README 验证链路表 |

---

## 6. 与交付方案的对应关系

| 方案约定 | 架构支撑 | 状态 |
|---|---|---|
| 决策 B-1：纯单机首发 | 零网络请求、零 SDK、无隐私面（C3/C4 天然合规） | ✅ 已实现 |
| 决策 A：WorkBuddy 发布链先试 | `miniprogram/` 带 `project.config.json`，发布工具自动识别小程序类项目 → 两步流（工具注册应用 → 你在面板点发布） | ⏳ 本文档同步执行注册 |
| 方案 B 回退：官方 DevTools 自传 | DevTools 导入 `miniprogram/`、替换 appid 即可，**无需任何代码改动** | ✅ 随时可切 |
| C5 版本号 0.1.0 对齐 | `package.json` 已改 0.1.0 | ✅ 本次完成 |
| 二期 B-2 云存档预留 | `Platform.storage` 是唯一存储出口；二期加 `CloudStorage` 实现，`detect()` 注入即可，游戏逻辑零改动 | 预留，不做 |

---

## 7. 验证状态（如实披露）

| 验证项 | 结果 | 时间 |
|---|---|---|
| `npm run build`（tsc + vite） | ✅ EXIT 0，34 modules，49.28KB | 2026-10-17 |
| `node tools/sync-miniprogram.mjs` | ✅ 产物同步完成 | 2026-10-17 |
| 无头冒烟（node:vm 模拟小游戏环境：有 wx、无 window/document） | ✅ 12/12：壳执行/画布注册/场景切换/触摸桥接/click→进 play 全链 | 2026-10-17 |
| 存档清洗回归 | ✅ 12/12：改档刷钱路径封死 | 2026-10-17 |
| 真机 16 项清单（`docs/miniprogram-verify.md` §3） | ⏳ **未验**——唯一验证死角 | 待发布试用版后扫码 |

---

## 8. 发布信息（供面板/审核填写）

- **名称**：星界幸存者（Star Realm Survivors）
- **版本**：0.1.0 ｜ **类目**：游戏 → 休闲游戏（以后台实际可选类目为准）
- **一句话简介**：二次元魔法少女「幸存者like」割草游戏——双摇杆操作，升级三选一，击败 Boss 通关解锁新关卡。
- **操作说明**：左半屏拖动=移动，右半屏按住拖动=瞄准连发，轻点=单发（自动瞄准最近敌人）；升级时三选一强化。
- **合规声明**：单机游戏，无网络请求、无用户信息收集、无内购无广告；存档仅存本机。

---

## 附：一句话原理

整套小游戏架构 = **「一台机器 + 一个转换头 + 一张薄垫片」**：机器是游戏本体（TypeScript，两端共用），转换头是 Platform 抽象层（换插座不换机器），薄垫片是 88 行壳（把微信的画布和触摸摆到机器脚下的正确位置）。上线后要验的只有一件事：垫片在真插座上垫得稳不稳——这就是 16 项真机清单的全部意义。
