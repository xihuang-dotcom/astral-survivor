# 星界幸存者 · 小程序导入验证指南

> 日期：2026-10-16 19:40 ｜ 基线：`4e2a748` P0 + `885a42f` 双端改造 + `44b7045` 三崩溃修复
> 构建：vite build 35 modules EXIT 0 ｜ **本地预验已全过**（静态扫描 + node:vm 无头冒烟 12/12，见第 0 节）
> 目标：用微信开发者工具导入 `miniprogram/` 目录，真机/模拟器跑 1 局，完成剩余视觉与手感验证

---

## 0. 结论先行

**网页端行为零变化**（所有改动都走 Platform 抽象层，WebPlatform 是原逻辑的等价搬运）。

**本地预验（2026-10-16，不开开发者工具）已全部通过**：

| 预验手段 | 结果 |
|---|---|
| 静态扫描（grep bundle） | 产物无 `import`/`export`/`import.meta`；`window`/`document`/`localStorage` 引用全在 WebPlatform 闭包或 `isMini` 守卫内；modulepreload polyfill 已禁 |
| 无头冒烟（`node tools/smoke-miniprogram.mjs`，node:vm 模拟小游戏全局环境：有 wx、**故意不提供 window/document**） | **12/12 通过**：壳执行/主画布注册/boot→menu/触摸桥接全链/**canvas 点击→踏入秘境→进 play（L1 核心路径）**/play 持续跑 46 帧无异常 |

**预验中抓到并已修复三个「启动即崩」问题**（`44b7045`）：
1. `miniprogram/game.js` 曾含 TypeScript 类型注解——小游戏运行时直接执行该文件，类型注解即 SyntaxError 黑屏 → 已重写为纯 JS，`await import()` 改 `require()`；
2. `src/main.ts` 的 `(window as any).game`——小程序无 window，启动即 ReferenceError → 改 `globalThis`；
3. Vite 的 modulepreload polyfill 在产物 IIFE 顶层执行 `document.createElement`——小程序无 document → 新建 `vite.config.ts` 禁用它（bundle 47.43KB → 46.76KB）。

**剩余风险只剩真机视觉/手感/帧率**（L4）：模拟环境证明「代码跑得通」，但画面比例、触摸手感、掉帧情况只有真机眼睛能确认。导入后按第 3 节清单逐项验。

---

## 1. 本次改了什么（双端兼容层）

| 文件 | 改动 | 网页影响 |
|---|---|---|
| `src/platform/Platform.ts` | 接口扩 7 个方法（视口/挂载/全局事件/帧循环/DPR），两端各自实现 | 无（WebPlatform 等价原逻辑） |
| `src/core/Game.ts` | canvas 获取改「小程序优先 GameGlobal.canvas」；resize/帧循环/点击派发全走 platform | 无 |
| `src/input/InputManager.ts` | 键盘/鼠标注册加 `!platform.isMini` 守卫；半屏判定走 platform.screenWidth | 无 |
| `src/entities/Enemy.ts` `OrbitalWeapon.ts` | `performance.now()` → `platform.now()`（小程序无 performance） | 无 |
| `src/scenes/{Menu,Play,Boot}Scene.ts` | `window.innerWidth/Height` → `platform.screenWidth/Height()` | 无 |
| `src/config/GameConfig.ts` | resize 监听走 `platform.onScreenResize` | 无 |
| `miniprogram/`（新增） | game.js / game.json / project.config.json 小游戏壳 | 新增目录，不影响网页构建 |
| `tools/sync-miniprogram.mjs`（新增） | 构建产物同步进 miniprogram/ | 新增脚本 |

---

## 2. 导入步骤

### 2.1 准备

```bash
# 1. 构建网页产物（会同时更新 dist/）
npm run build

# 2. 同步进小程序目录
node tools/sync-miniprogram.mjs
```

预期输出：`[sync] 入口 index-xxx.js → game-main.js` + `[sync] 完成`。

### 2.2 导入微信开发者工具

1. 打开**微信开发者工具**（稳定版即可，基础库选 **3.8.x** 以上）
2. **导入项目** → 目录选 `D:/Users/00012646/WorkBuddy/星界幸存者/miniprogram`
   - **项目类型必须选「小游戏」**（不是小程序！game.json 无 pages 字段，选错会报错）
3. AppID 选**测试号**或你自己的小游戏 AppID（guide 里已填 `touristappid` 占位）
4. 打开**详情 → 本地设置**，勾选：
   - ✅ 不校验合法域名（本地跑不需要网络请求，但勾上更稳）
   - ✅ ES6 转 ES5（必须，Vite 产物含箭头函数/const）
   - ✅ 使用 npm 模块（**不要勾**，本项目无 npm 依赖需要编译）

### 2.3 预期看到的画面

启动后：**黑底紫字「游戏加载中...」约 0.1 秒** → 跳转到**主菜单**（标题「🌌 星界幸存者」+ 三个 Tab：出击/天赋/衣橱）。

---

## 3. 验证清单（跑 1 局，逐项打勾）

### P0 · 启动与菜单（1 分钟）

| # | 操作 | 预期 | 失败信号 |
|---|---|---|---|
| V1 | 导入后编译 | 无报错，控制台干净 | `game.js is not defined` / `wx is not defined` → 基础库太低，升到 3.8+ |
| V2 | 等待 0.1s | 从加载页跳主菜单 | 卡在加载页 → 看 Console 有无红字，多半是 ESM 没转译 |
| V3 | 点「天赋」Tab | 切到三行天赋卡，右下角有 💰 价格钮 | 点击无响应 → 触摸桥接失效，查 game.js 的 bridgeTouch |
| V4 | 点「衣橱」Tab | 显示皮肤列表，默认粉袍「已佩戴」 | 同上 |

### P1 · 战斗核心（3 分钟）

| # | 操作 | 预期 | 失败信号 |
|---|---|---|---|
| V5 | 回「出击」Tab 点「踏入秘境」 | 进战斗：深色网格地面 + 中央粉袍魔法少女 + 顶部计时 00:00 | 黑屏无 UI → Game 构造炸了，看 Console |
| V6 | **左半屏按住拖动** | 角色跟随手指移动，屏幕出现绿色摇杆圈 | 角色不动 → 移动摇杆桥接问题 |
| V7 | **右半屏按住拖动** | 角色朝该方向发射粉色魔法弹，屏幕出现粉色摇杆圈 | 不开火 → 瞄准通道问题（重点验这项！） |
| V8 | 松开右半屏 | **立即停火** | 松手还打 → aimStick 没正确复位 |
| V9 | 点右下角「翻滚」按钮 | 角色半透明残影突进，按钮出现冷却黑扇形 | 无反应 → 按钮热区判定问题 |
| V10 | 站着不动挨打 | 血条下降，掉血红字 | 不掉血 → 碰撞/受伤链路问题 |

### P2 · 系统闭环（2 分钟）

| # | 操作 | 预期 | 失败信号 |
|---|---|---|---|
| V11 | 打死几只史莱姆 | 掉绿色经验球，靠近自动吸附，经验条增长 | 无掉落 → 击杀回收链路 |
| V12 | 经验条满 | 弹「✨ 领悟星辰！」三选一卡片，游戏暂停 | 不弹 → 升级触发 |
| V13 | 点一张卡片 | 卡片消失，游戏恢复，飘字提示获得 | 点了没反应 → 卡片热区 |
| V14 | 打死 90 秒 Boss | 弹「🎉 秘境胜利」，显示金币含 +50 赏金 | 无胜利 → Boss 生成 |
| V15 | 胜利页点「凯旋归来」 | 回主菜单，金币数增加，第 2 关卡片解锁 | 金币没涨 → 结算锁/存储链路 |
| V16 | **杀掉微信重开** | 金币、解锁进度还在（存档走 wx.setStorageSync） | 进度丢失 → MiniPlatform.storage 失效 |

### P3 · 性能观察（贯穿全程）

| # | 观察点 | 合格线 |
|---|---|---|
| V17 | 同屏 30+ 怪时帧率 | 模拟器不掉到 20fps 以下；真机 30fps 以上 |
| V18 | 打 3 分钟后内存 | 无持续上涨（对象池生效） |

---

## 4. 出问题怎么办

| 现象 | 最可能原因 | 处理 |
|---|---|---|
| 编译报 `game.js` 语法错 | game.js 已是纯 JS（`44b7045` 修复过 TS 注解问题），若还报就是开发者工具没开 ES6 转 ES5（bundle 含箭头函数/const） | 详情 → 本地设置 → 勾「ES6 转 ES5」 |
| 白屏 + Console 报 `Cannot use import statement` | 理论上已排除（产物 IIFE 无 import 语句，10-16 静态确认）；若出现说明 sync 的产物不是最新的 | 重跑 `npm run build && node tools/sync-miniprogram.mjs`，再 grep 一下 `grep -c "^import" miniprogram/game-main.js` 应为 0 |
| Console 报 `document is not defined` / `window is not defined` | 理论上已排除（modulepreload 已禁、main.ts 用 globalThis、window 引用全有守卫）；若出现说明产物是修复前同步的 | 同上，重构建+同步；可跑 `node tools/smoke-miniprogram.mjs` 复现定位 |
| 触摸完全无响应 | game.js 的 bridgeTouch 没派发成功 | Console 执行 `GameGlobal.canvas.dispatchEvent` 看是否存在 |
| 能进菜单但点不动 | L1 已于 10-16 修复并经无头冒烟验证；若真机仍出现，查 game.js 是否把 touchend 桥接派发到 GameGlobal.canvas | Console 执行 `GameGlobal.canvas.dispatchEvent({type:'touchend',changedTouches:[{clientX:187,clientY:592}]})` 手动触发一次「踏入秘境」 |
| 存档不保留 | storage 检测走 wx.getStorageSync 正常 | 确认没开「开发中不校验」导致写入被拦 |

> 排障利器：任何真机异常，先跑 `node tools/smoke-miniprogram.mjs`——它用 node:vm 在「无 window 无 document」环境复现启动全流程，本地能复现的问题不用开开发者工具。

---

## 5. 已知限制（如实披露，未验证 = 未解决）

| # | 限制 | 影响 | 状态 |
|---|---|---|---|
| L1 | ~~菜单点击走 window click 事件~~ **已修（10-16）**：`Game.bindClicks` 改监听 canvas（网页 click/touchend、小程序 game.js 桥接 touchend 均直达 canvas），`platform.addGlobalListener` 死代码已删 | 原判高（进不了战斗） | ✅ **代码层已修 + 无头冒烟全链路验证通过**（canvas click→菜单→进 play）；真机手感待确认 |
| L2 | ~~ES Module 依赖~~ **已基本排除（10-16）**：产物确认为 IIFE 单包（无 `import`/`export`/`import.meta`），modulepreload polyfill 已禁，`require('./game-main.js')` 在所有基础库版本可用 | 原判中 | 静态扫描已确认；真机编译时再扫一眼 Console 即可 |
| L3 | **PC 通道已主动关闭**（键盘/鼠标），小游戏只能用触摸 | 低：手机本来就靠触摸 | 设计如此，非缺陷 |
| L4 | **真机未测**：本地预验证明代码链路通，但画面比例/触摸手感/掉帧只有真机能确认 | — | 需要你在开发者工具里跑完第 3 节清单 |
| L5 | **震动未接线**：`platform.vibrateShort()` 已实现但无调用点 | 低：纯手感增益 | P2 再做 |

---

## 6. 验证完去哪

- **全过** → 回 P1 收尾（真暂停/输入清理/存档校验/法球节拍/README），我可以直接开工
- **V3/V4 挂了**（L1 真机命中）→ 本地冒烟是全绿的，问题大概率在桥接事件对象细节（如 `target` 缺失），我先补事件字段再复跑冒烟
- **V2 挂了** → 先跑 `node tools/smoke-miniprogram.mjs` 确认不是产物旧版；是产物问题就重构建同步，仍挂则配 IIFE 构建重出包
- **V17/V18 挂了**（帧率/内存）→ 对象池已在上轮 P0 落地，若还掉帧大概率是渲染批次问题，我上性能剖析

---

## 附：一句话原理（给枫岚）

Platform 层就像**游戏机的「电源转换头」**：游戏逻辑是一台 220V 的机器，网页是国标插座、小程序是欧标插座。以前机器直接焊死在国标上，现在中间加了个转换头——机器本身一行没改，换个头就能插欧标。这就是「双端兼容」的全部秘密。

而这次的三个崩溃修复，本质都是**「插座里的隐藏焊点」**：壳文件里混进了 TypeScript 注解（浏览器不编译它所以没暴露）、入口挂了 `window`（浏览器有所以没暴露）、构建工具偷偷注入了 `document` 检测（浏览器有所以没暴露）——到了小程序这个「欧标插座」，三根线全部落空。无头冒烟测试就是**提前把机器插到模拟欧标插座上通电**，不等真机。
