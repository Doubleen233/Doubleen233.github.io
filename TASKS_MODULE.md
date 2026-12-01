# 昇腾任务广场子页（`/tasks/`）

在现有 Sakura 博客中新增一个独立的任务聚合页，数据来自华为昇腾社区官方「任务广场」：

```text
https://www.hiascend.com/activities/task-center
```

页面地址：

```text
https://doubleen233.github.io/tasks/
```

收录口径：**进行中且截止时间未过**的任务（`status = 2` 且 `deadlineTime >= 构建时间`）。已结束任务和历史过期任务不入库，避免页面被上千条死数据淹没。

所有时间统一按**北京时间（Asia/Shanghai）**显示。

---

## 1. 功能

- 按分类筛选：全部 / 业界开源社区 / Mind系列 / AI框架 / CANN / 开源模型 / 综合（分类来自官方字典，按条数降序）
- 按报名状态筛选：全部 / 报名中 / 报名已结束
- 按截止时间筛选：全部 / 7 天内 / 30 天内 / 90 天内
- 关键词搜索（任务名称、简介、分类）
- 排序：临近截止（默认，报名中优先）/ 最新发布 / 奖金最高
- 卡片展示：分类、奖金金额、任务名称、简介摘要、发布与截止日期、已报名人数、报名状态、剩余天数
- 首屏统计：报名中数量、7 天内截止数量、分类数量、数据更新时间
- 降级提示条 + 数据时间戳（官方接口异常时仍展示上次可用数据）
- 响应式布局，适配手机；支持 PJAX，从首页第一次进入也能直接显示

---

## 2. 数据来源

| 接口 | 用途 |
| --- | --- |
| `GET /ascendgateway/ascendservice/developerReward/task/getTaskRewardSelectVO` | 分类（`dimension`）、任务状态（`status`）、报名状态（`applyFlag`）字典 |
| `GET /ascendgateway/ascendservice/developerReward/task/getTaskMotivations` | 任务列表，分页参数 `pageNo` / `pageSize`（实测支持 200/页），可按 `dimension` / `status` / `applyFlag` / `publishTimeStart` / `publishTimeEnd` 过滤 |

两个接口均为公开接口，无需登录；请求需带 `Referer: https://www.hiascend.com/activities/task-center`。

任务详情链接规则：

```text
https://www.hiascend.com/activities/task-center/details/<taskId>
```

---

## 3. 文件结构

```text
source/
├─ tasks/
│  ├─ index.md                 # 页面 front matter（layout: tasks）
│  └─ data.json                # 运行时兜底数据
└─ _data/
   └─ tasks.json               # 构建期数据，EJS 读取并内联

themes/Sakura/
├─ layout/tasks.ejs            # 页面结构、筛选器、内联 JSON
├─ layout/_partial/head.ejs    # 引入 tasks.css
├─ layout/_partial/footer.ejs  # 引入 tasks.js
├─ _config.yml                 # 顶部菜单「任务」
└─ source/
   ├─ css/tasks.css
   └─ js/tasks.js

tools/tasks/
└─ fetch-tasks.mjs             # 抓取 / 归一化 / 过滤 / 输出 JSON

.cache/tasks/hiascend.json     # 上次抓取缓存，失败时兜底
```

---

## 4. 数据结构

```json
{
  "updatedAt": "2026-12-01T08:03:12.206Z",
  "generatedBy": "tools/tasks/fetch-tasks.mjs",
  "timezone": "Asia/Shanghai",
  "siteUrl": "https://www.hiascend.com/activities/task-center",
  "degraded": false,
  "degradedSources": [],
  "totalCount": 1910,
  "categories": [
    { "key": "OpenSourceCommunity", "name": "业界开源社区", "count": 89 }
  ],
  "sources": [
    {
      "id": "hiascend",
      "name": "昇腾任务广场",
      "url": "https://www.hiascend.com/activities/task-center",
      "status": "ok",
      "count": 215,
      "message": "抓取成功（全站 1910 条，收录有效期内的 215 条）"
    }
  ],
  "items": [
    {
      "id": "hiascend-75411a4e3aa14889896ad268877d6810",
      "source": "hiascend",
      "sourceName": "昇腾任务广场",
      "name": "[AscendNPU IR] customOp功能泛化-cube运算",
      "url": "https://www.hiascend.com/activities/task-center/details/75411a4e3aa14889896ad268877d6810",
      "category": "OpenSourceCommunity",
      "categoryName": "业界开源社区",
      "introduction": "AscendNPU IR Split Mix Kernel Pass with CustomOp Support",
      "publishTime": "2026-06-02T16:00:00.000Z",
      "deadlineTime": "2026-12-02T16:00:00.000Z",
      "applyOpen": true,
      "applyNum": 1,
      "prizeAmount": 25015.5,
      "prizeCurrency": "CNY（￥）",
      "rewardType": 1
    }
  ]
}
```

- `publishTime` / `deadlineTime` 为 UTC ISO 字符串，前端统一格式化为北京时间。
- `applyOpen` 对应官方 `applyFlag`：`true` = 报名中，`false` = 报名已结束。
- `prizeAmount` 已转成数字，前端按 `¥` 千分位格式化。

---

## 5. 命令

```bash
# 抓取任务广场
npm run tasks:fetch

# 只使用本地缓存，不发起网络请求
npm run tasks:fetch:offline

# 只检查结果，不写文件
node tools/tasks/fetch-tasks.mjs --dry-run

# 调试：不按截止时间过滤，收录官方全量任务
node tools/tasks/fetch-tasks.mjs --all
```

每次运行会写入：

- `source/_data/tasks.json`
- `source/tasks/data.json`

---

## 6. 自动更新

复用 `.github/workflows/deploy.yml`，在「Fetch programming contests」之后追加：

```text
→ npm run tasks:fetch
→ 检查任务数据（允许降级）
→ npm run build:static
→ 部署到 master
```

接口抓取失败时按顺序兜底：

1. `.cache/tasks/hiascend.json`（本地缓存，`status = cached`）
2. `source/_data/tasks.json`（上次构建提交的数据，`status = cached`）
3. 都没有则 `status = failed`，写入 `degraded: true` 与 `degradedSources`，页面显示黄色提示条

只有一条数据都拿不到时 workflow 才失败（`No task items at all`）。

---

## 7. 过滤与展示规则

- 收录：`status === 2`（进行中）且 `deadlineTime >= 构建时间`
- 排序（默认「临近截止」）：报名中优先 → 截止时间升序 → 发布时间降序
- 剩余天数：`ceil((deadline - now) / 1 天)`，≤ 3 天标红
- 简介：接口返回的大量空白换行会压缩成单段，超过 220 字截断
- 首页统计「报名中」按 `applyOpen === true` 计数

---

## 8. 已知限制

- 官方接口无文档，存在随时变更的可能；脚本已做缓存与快照兜底。
- `deadlineTime` 是官方卡片上展示的截止日期，官方页面把它和「报名状态」分开表达，因此会出现「报名已结束 + 仍显示 N 天后截止」的组合，属于源数据本身的口径。
- 官方任务量大（约 1900 条），页面只收录 200 余条在期任务；历史任务不展示。
- 页面是构建期静态数据，访客打开页面不会实时抓取；更新由 GitHub Actions 每日构建完成。

---

## 9. 验收清单

- [x] `/tasks/` 可访问，首屏统计有数据
- [x] 菜单「任务」可进入
- [x] 分类、报名状态、截止时间筛选正常
- [x] 关键词搜索与三种排序正常
- [x] 任务链接跳转官方详情页
- [x] 手机宽度下布局不溢出
- [x] `npm run tasks:fetch` 与 `npm run build:static` 可重复执行
- [x] GitHub Actions 部署成功
