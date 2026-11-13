# 工作树（worktree）会话迁移排查报告

- 排查时间：2026-10-20 15:29–15:40（北京时间）
- 排查对象：此前迁移到 D 盘的两个 worktree 会话
- 排查方式：全程只读（数据库查询 + 目录列举 + 文件比对），未修改、未删除任何数据

---

## 结论先行

1. **两个会话都找到了，一条历史都没丢。** 会话记录、历史文件、代码树三者都在，且已互相对齐。
2. **"消失"的原因不是数据丢失，而是 UI 没有入口。** 这两个 worktree 工作空间从未在应用级登记表（`workspaces` 表 / `app/sessions.json` / 显示名文件）里登记过，侧栏因此没有指向它们的入口。
3. **迁移本身是完整成功的。** 代码树在 D 盘、git 已登记到主仓库、历史文件在 D 盘新目录、数据库 cwd 已指向 D 盘，旧 C 盘物理路径已清空。
4. **不存在同名冲突。** 磁盘上 c- / d- 两套目录是同一会话的"迁移前 / 迁移后"两份历史，应用按数据库 cwd 推导，只会读 d- 版，不会混淆。

---

## 一、搜索结果：两条会话的完整路径

### 会话 1：新建 worktree 部署 Web 试玩版

| 项目 | 路径 / 值 |
|---|---|
| 会话 ID | `85ea236f-77be-40cf-ac02-f41a514d5179` |
| 数据库中 cwd | `D:/Users/00012646/WorkBuddy/星界幸存者-worktrees/master-c2066b3b` |
| 代码树（实体目录） | `D:\Users\00012646\WorkBuddy\星界幸存者-worktrees\master-c2066b3b` |
| 历史文件（当前生效） | `C:\Users\00012646\.workbuddy\projects\d-Users-00012646-WorkBuddy-星界幸存者-worktrees-master-c2066b3b\85ea236f-77be-40cf-ac02-f41a514d5179.jsonl` |
| 历史文件（迁移前遗留） | `C:\Users\00012646\.workbuddy\projects\c-Users-00012646-WorkBuddy-Worktrees-星界幸存者-master-c2066b3b\85ea236f-77be-40cf-ac02-f41a514d5179.jsonl` |
| 原仓库 | `D:\Users\00012646\WorkBuddy\星界幸存者`（git 主仓库，master 分支） |
| worktree 分支 | `workbuddy/master-c2066b3b`，HEAD `fa4999e` |
| 时间线 | 会话创建 2026-10-19 09:03；D 盘历史生成于 2026-10-20 15:21（即迁移完成时刻，本次对话前约 8 分钟） |
| 历史规模 | 739 行 / 3.88 MB |

### 会话 2：切换到 web 开发分支

| 项目 | 路径 / 值 |
|---|---|
| 会话 ID | `e2376b24-a2d5-4bee-9082-d743e4af6b6a` |
| 数据库中 cwd | `D:/Users/00012646/WorkBuddy/星界幸存者-worktrees/master-dbe94601` |
| 代码树（实体目录） | `D:\Users\00012646\WorkBuddy\星界幸存者-worktrees\master-dbe94601` |
| 历史文件（当前生效） | `C:\Users\00012646\.workbuddy\projects\d-Users-00012646-WorkBuddy-星界幸存者-worktrees-master-dbe94601\e2376b24-a2d5-4bee-9082-d743e4af6b6a.jsonl` |
| 历史文件（迁移前遗留） | `C:\Users\00012646\.workbuddy\projects\c-Users-00012646-WorkBuddy-Worktrees-星界幸存者-master-dbe94601\e2376b24-a2d5-4bee-9082-d743e4af6b6a.jsonl` |
| 原仓库 | `D:\Users\00012646\WorkBuddy\星界幸存者`（同一主仓库） |
| worktree 分支 | `workbuddy/master-dbe94601`，HEAD `b7ff6a4`（与主仓库 master 同提交） |
| 时间线 | 会话创建 2026-10-19 17:38；最后一条消息 2026-10-20 13:44；D 盘历史生成于 2026-10-20 15:21 |
| 历史规模 | 2079 行 / 4.97 MB |

---

## 二、迁移状态核验（9 项全部通过）

| # | 核验项 | 会话 1 | 会话 2 |
|---|---|---|---|
| 1 | 数据库会话记录存在、未删除（deleted_at 为空） | 通过 | 通过 |
| 2 | 数据库 cwd 指向 D 盘新路径 | 通过 | 通过 |
| 3 | projects 历史目录名与 cwd 推导结果一致 | 通过 | 通过 |
| 4 | jsonl 行数与迁移前一致 | 739 = 739 | 2079 = 2079 |
| 5 | jsonl 首行字节级一致 | 通过 | 通过 |
| 6 | jsonl 内部 cwd 全部为新 D 盘路径（无 C 盘残留） | 通过 | 通过 |
| 7 | 代码树实体目录在 D 盘存在 | 通过 | 通过 |
| 8 | git worktree 已登记在主仓库（`git worktree list` 可见） | 通过 | 通过 |
| 9 | 旧 C 盘物理路径已不存在（迁移干净） | 通过 | 通过 |

补充核验：

- `git worktree list` 共 4 个登记：主仓库、web-playtest、上述两个 worktree，全部指向 D 盘。
- `automations` 表和 `workspace_trust_decisions` 表中**无** worktree 路径引用——没有定时任务指着旧路径，不会跑空。
- sessions 表 `project_id` / `group_id` 全库为空，两条 worktree 会话与其他会话一致，**排除分组错位**的可能。

---

## 三、侧栏看不到的原因（数据都在，缺的是入口）

应用找会话靠三层，前两层都正常，第三层（UI 入口）缺失：

| 层 | 状态 |
|---|---|
| ① 数据库 `sessions` 表 | 两条会话都在，cwd 正确 |
| ② 磁盘 `projects\` 历史目录 | 两个 d- 目录都在，与 cwd 推导匹配 |
| ③ UI 入口（`workspaces` 表 / `app/sessions.json` / `workspace-display-names.json`） | **三条路都没有这两个 worktree 空间的条目** |

具体证据：

1. `workspaces` 表当前只有 1 行（`星界幸存者`）。查 2026-09-28 的迁移前数据库备份：当时有 8 行，也**从未包含** worktree 空间——这两个空间从诞生起就没登记过。
2. `app/sessions.json` 停留在 2026-08-28，只有 10 条记录，不含这两个会话。
3. `workspace-display-names.json` 只有 6 个显示名，不含 worktree。
4. 这两个 worktree 是 `星界幸存者-worktrees\` 下的**二级子目录**，不在侧栏工作区列表的常规扫描层。

结论：会话和历史完好地躺在磁盘上，但 UI 没有任何按钮/条目能导航到它们——表现就是"在这个工作区里消失不见了"。

---

## 四、下一步建议（按风险从低到高，请拍板）

### 方案 1：直接在 UI 里打开这两个目录当工作区（零改动，推荐先试）

- **做法**：侧栏的工作区切换 / 打开文件夹入口，依次选择
  `D:\Users\00012646\WorkBuddy\星界幸存者-worktrees\master-c2066b3b`
  和
  `D:\Users\00012646\WorkBuddy\星界幸存者-worktrees\master-dbe94601`
- **原理**：数据库 cwd、projects 目录名、实体目录三边已经对齐，打开后该工作区的会话列表应直接显示对应会话，历史完整可读。
- **风险**：无。不改任何文件，失败了也不会更坏。
- **注意**：如果侧栏切换器只列出 `D:\Users\00012646\WorkBuddy\` 顶层目录，`星界幸存者-worktrees` 会出现但它的两个子目录不会——需要用"打开任意文件夹"类的入口直接选到 master-xxx 这一层。

### 方案 2：把两个 worktree 空间登记进 `workspaces` 表（低风险，需完全退出应用）

- **做法**：完全退出 WorkBuddy（含托盘）→ 备份 `workbuddy.db` → 向 `workspaces` 表 INSERT 两行 path → 重启 → 侧栏应出现两个工作区入口。可选叠加：在 `workspace-display-names.json` 给它们加显示名（如"Web 试玩版"、"Web 开发分支"）。
- **风险**：低。纯新增记录，可回滚（删掉两行即恢复现状）。
- **不确定性**：当前 `workspaces` 表只有 1 行，而你日常能切换很多工作区，说明侧栏还依赖目录扫描——所以该表不一定是侧栏的唯一数据源，方案 2 可能不生效。因此优先级低于方案 1。

### 方案 3（明确不推荐）：把两个会话的 cwd 改回主工作区

cwd 一变，projects 目录名的推导结果就变，历史目录会对不上——结果就是"会话能打开但历史空白"。要连历史目录一起搬，等于把两个工作区并进主工作区，混乱且不可逆细节多。**排除。**

### 顺手清理项（可选，需单独确认，现在不动）

| 对象 | 说明 |
|---|---|
| `C:\Users\00012646\WorkBuddy\Worktrees\星界幸存者` | 已读过的空壳目录，迁移遗留 |
| `projects\c-Users-00012646-WorkBuddy-Worktrees-星界幸存者-master-*`（2 个） | 迁移前最后时刻的历史备份。D 版已 9 项核验通过，但建议先保留 1–2 周再删 |

---

## 五、一句话总结

两个 worktree 会话（`85ea236f` Web 试玩版 / `e2376b24` web 开发分支）连同全部历史都完好迁移到了 D 盘，数据库、磁盘、git 三边对齐；侧栏看不到只是因为这两个工作空间从来没在应用里登记过。**建议先试方案 1（UI 直接打开这两个目录），零风险；不生效再考虑方案 2。**
