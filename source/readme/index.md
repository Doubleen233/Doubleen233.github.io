---
title: Readme
date: 2026-12-01 18:00:00
layout: page
comments: false
keywords: 本站说明
description: 这个站点是什么、有哪些栏目、怎么在本地跑起来、数据怎么维护
photos: /images/cover/cover-05.webp
---

这里记录本站的定位、栏目结构、本地开发方式和数据维护方式。内容随仓库一起演进。

## 这是什么

一个用 **Hexo 3.9 + Sakura 主题**搭建的个人博客。源码在 `source` 分支，构建产物由 GitHub Actions 推送到 `master` 分支，通过 GitHub Pages 发布。

除了常规的文章，站点上还有几块「自动聚合」页面：每天凌晨抓取外部数据、生成静态 JSON，随站点一起发布。

## 主要栏目

| 路径 | 内容 | 数据来源 |
| --- | --- | --- |
| `/` | 首页 | 最新 5 篇文章 |
| `/archives/` | 归档 | 按时间排列 |
| `/competition/` | 赛事聚合 | 每天自动抓取 |
| `/contests/` | 编程比赛 | 每天自动抓取 |
| `/tasks/` | 昇腾任务广场 | 每天自动抓取 |
| `/bangumi/` | 番组计划 | 手写 YAML |
| `/music/` | 歌单 | 手写 YAML |
| `/links/` | 友人帐 | 手写 YAML |
| `/about/` | 关于 | 手写 |
| `/atom.xml` | RSS 订阅 | 自动生成 |

## 自动聚合模块

三个页面共用一套思路：抓取 → 归一化 → 去重 → 写入 `source/_data/*.json` → 构建时内嵌进页面，前端纯静态渲染，不依赖运行时接口。

### 赛事 `/competition/`

来源包含第三方赛事聚合、华为云开发者大赛、华为开发者联盟 HarmonyOS、GitCode、竞赛通知网。合并后按名称做三级去重（完整名称 / 别名映射 / 核心词），保留报名时间、赛程、奖金等信息。

### 编程比赛 `/contests/`

来源为 Codeforces、AtCoder、LeetCode、牛客，抓取近期赛程与已结束比赛。

### 昇腾任务 `/tasks/`

来源为昇腾社区任务中心（HiAscend），只收录进行中且未过截止时间的任务，带分类、奖金、报名人数等字段。

### 更新与降级

- 每天北京时间 **02:00 / 02:45 / 03:30** 三次错峰执行，多留两个槽位防止 GitHub 定时器丢任务
- 任一来源失败时：先用 `.cache` 缓存，再用上次构建的 JSON 快照兜底，页面顶部显示黄色提示条与「数据截至」时间
- 只有所有来源都拿不到数据时才会中断构建，避免一次网络抖动就挡住整站发布

## 本地开发

```bash
npm install
npm run server        # http://localhost:4000
```

Node 22 及以上版本运行 Hexo 3.9 会因为 `util.isDate` 被移除而报错，项目里的脚本已经用 `-r ./tools/compat-util-isdate.cjs` 打了补丁，直接执行 `npm run` 即可。

```bash
npm run generate        # 常规构建
npm run build:static    # 兜底构建（Node 23+ 下 hexo generate 会写出空文件时使用）
npm run clean           # 清理 public/
```

### 数据脚本

| 命令 | 说明 |
| --- | --- |
| `npm run competition:fetch` | 抓取赛事数据 |
| `npm run contests:fetch` | 抓取编程比赛 |
| `npm run tasks:fetch` | 抓取昇腾任务 |
| `:offline` 后缀 | 不联网，只读 `.cache` |
| `--dry-run` | 只打印结果，不写文件 |
| `--only=来源` | 只抓指定来源（赛事、比赛支持） |

## 配置项

站点配置在 `_config.yml`：`title`、`author`、`url`、`permalink`（`:year/:month/:day/:title/`），以及 `deploy`（git 推送到 `master`）。

主题配置在 `themes/Sakura/_config.yml`：

| 键 | 作用 |
| --- | --- |
| `siteName` / `avatar` | 站名与头像 |
| `menus` | 顶部菜单（首页、清单、友人帐、赛事、比赛、任务、关于、RSS） |
| `startdash` | 首页 START:DASH 卡片，本页就是其中一张 |
| `notice` | 首页公告条 |
| `pjax` / `mathjax` | 无刷新跳转 / 数学公式渲染 |
| `homeArticleShown` | 首页展示的文章数量 |
| `lazyloadImg` | 图片懒加载占位图 |

## 内容维护

**写文章**：在 `source/_posts/` 新建 Markdown，front-matter 至少要有 `title`、`date`、`categories`、`tags`、`photos`。

`photos` 决定封面。封面统一放在 `themes/Sakura/source/images/cover/`（`cover-01.webp` 到 `cover-12.webp`，1280px 宽的二次元壁纸），写站内路径即可：

```yaml
photos: /images/cover/cover-03.webp
```

漏写 `photos` 时，构建脚本会按文章路径哈希自动分配一张，保证同一屏不撞图。**不要再用随机图接口**：多篇文章指向同一个 URL 时，浏览器会按地址缓存成同一张，整站封面就全一样了。

**改番组 / 歌单 / 友人帐**：直接改 `source/bangumi/index.md`、`source/music/index.md`、`source/links/index.md` 的 front-matter。

**图片尽量本地化**：外部站点常有防盗链（B 站 CDN 就会拒绝本站 Referer），需要长期展示的图片放进 `source/images/` 最稳。

## 部署

推送到 `source` 分支即触发 `.github/workflows/deploy.yml`：

1. 安装依赖 → 抓三份数据 → 构建 → 部署到 `master`
2. 部署前校验数据文件，降级时写 Step Summary 但不阻断发布
3. 定时任务与手动触发走同一条流水线

## 说明

- 数据来自第三方站点，字段口径以对方为准；时间、奖金等信息可能变动，报名前请以官网为准
- 抓取做了限速与缓存，但仍可能因对方改版失效，失效时页面会显示降级提示
- 主题基于 [hexo-theme-sakura](https://github.com/honjun/hexo-theme-sakura)（作者 hojun），再改自 WordPress 主题 [Sakura](https://github.com/mashirozx/Sakura)（作者 Mashiro）
