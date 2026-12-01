#!/usr/bin/env node
/**
 * 昇腾任务广场（hiascend.com/activities/task-center）任务聚合
 * ---------------------------------------------------------------
 * 构建期运行，只请求官方网站公开接口，无需登录：
 *   GET /ascendgateway/ascendservice/developerReward/task/getTaskRewardSelectVO
 *        分类（dimension）/ 状态（status）/ 报名状态（applyFlag）字典
 *   GET /ascendgateway/ascendservice/developerReward/task/getTaskMotivations
 *        任务列表，分页参数 pageNo / pageSize（实测支持 200/页），可按
 *        dimension / status / applyFlag / publishTimeStart / publishTimeEnd 过滤
 *
 * 收录口径：status = 2（进行中）且 deadlineTime >= 当前时间（还能投入的任务）。
 * 已结束、以及截止时间已过的历史任务不入库，避免页面被上千条死数据淹没。
 *
 * 输出：
 *   source/_data/tasks.json
 *   source/tasks/data.json
 *
 * 用法：
 *   node tools/tasks/fetch-tasks.mjs
 *   node tools/tasks/fetch-tasks.mjs --offline
 *   node tools/tasks/fetch-tasks.mjs --dry-run
 *   node tools/tasks/fetch-tasks.mjs --all        # 不按截止时间过滤，仅调试用
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../..');
const CACHE_DIR = path.join(ROOT, '.cache', 'tasks');
const DATA_DIR = path.join(ROOT, 'source', '_data');
const PAGE_DATA_DIR = path.join(ROOT, 'source', 'tasks');

const ORIGIN = 'https://www.hiascend.com';
const API_BASE = `${ORIGIN}/ascendgateway/ascendservice/developerReward/task`;
const TASK_CENTER_URL = `${ORIGIN}/activities/task-center`;
const SOURCE_ID = 'hiascend';

const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
const ACCEPT = 'application/json, text/plain, */*';

const PAGE_SIZE = 200;
const MAX_PAGES = 20;
const PAGE_DELAY = 250;
// 官方字典取不到时的兜底（与页面下拉框一致）。
const FALLBACK_DIMENSIONS = {
  Cann: 'CANN',
  AiFramework: 'AI框架',
  MindSeries: 'Mind系列',
  OpenSourceCommunity: '业界开源社区',
  Model: '开源模型',
  Comprehensive: '综合'
};

const args = new Set(process.argv.slice(2));
const OFFLINE = args.has('--offline');
const DRY_RUN = args.has('--dry-run');
const INCLUDE_ALL = args.has('--all');

const NOW = Date.now();

async function ensureDir(dir) {
  await fs.mkdir(dir, { recursive: true });
}

async function readText(file) {
  try {
    return await fs.readFile(file, 'utf8');
  } catch {
    return null;
  }
}

async function writeJson(file, value) {
  await ensureDir(path.dirname(file));
  await fs.writeFile(file, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

async function readCache(file) {
  const text = await readText(file);
  if (!text) return null;
  try {
    const value = JSON.parse(text);
    return value && Array.isArray(value.items) ? value : null;
  } catch {
    return null;
  }
}

async function writeCache(file, value) {
  await ensureDir(CACHE_DIR);
  await fs.writeFile(file, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

async function cacheMtime(file) {
  try {
    const stat = await fs.stat(file);
    return stat.mtime.toISOString();
  } catch {
    return '';
  }
}

/** 上一次构建提交进仓库的数据，作为缓存缺失时的兜底。 */
async function loadSnapshot() {
  const text = await readText(path.join(DATA_DIR, 'tasks.json'));
  if (!text) return null;
  try {
    const data = JSON.parse(text);
    const items = data.items || [];
    if (!items.length) return null;
    return { items, cachedAt: data.updatedAt || '' };
  } catch {
    return null;
  }
}

async function request(url, options = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeout || 25000);
  try {
    const res = await fetch(url, {
      method: 'GET',
      signal: controller.signal,
      headers: {
        'user-agent': USER_AGENT,
        accept: ACCEPT,
        referer: TASK_CENTER_URL,
        'accept-language': 'zh-CN,zh;q=0.9',
        ...(options.headers || {})
      }
    });
    const text = await res.text();
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return text;
  } finally {
    clearTimeout(timer);
  }
}

async function getJson(url) {
  const text = await request(url);
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error('返回内容不是 JSON');
  }
  if (json && json.code !== 200) {
    throw new Error(`接口返回 code=${json?.code} msg=${json?.msg || ''}`);
  }
  return json;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function cleanText(value) {
  return String(value == null ? '' : value)
    .replace(/\r/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

/** 接口里的大量换行/空白会撑爆卡片，这里压成一段摘要。 */
function summarize(value, limit = 220) {
  const text = cleanText(value).replace(/\s*\n+\s*/g, ' ');
  if (text.length <= limit) return text;
  return `${text.slice(0, limit).trimEnd()}…`;
}

function toIso(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toISOString();
}

function parseAmount(value) {
  const number = Number(String(value == null ? '' : value).replace(/[^\d.]/g, ''));
  return Number.isFinite(number) ? number : 0;
}

function dimensionName(key, dict) {
  return dict[key] || FALLBACK_DIMENSIONS[key] || key || '未分类';
}

function makeItem(raw, dict) {
  const taskId = String(raw.taskId || '').trim();
  const name = cleanText(raw.name);
  if (!taskId || !name) return null;
  const deadline = toIso(raw.deadlineTime);
  const publish = toIso(raw.publishTime);
  return {
    id: `${SOURCE_ID}-${taskId}`,
    source: SOURCE_ID,
    sourceName: '昇腾任务广场',
    name,
    url: `${ORIGIN}/activities/task-center/details/${taskId}`,
    category: String(raw.dimension || ''),
    categoryName: dimensionName(String(raw.dimension || ''), dict),
    introduction: summarize(raw.introduction),
    publishTime: publish,
    deadlineTime: deadline,
    applyOpen: raw.applyFlag === true,
    applyNum: Number(raw.applyNum) || 0,
    prizeAmount: parseAmount(raw.prizeAmount),
    prizeCurrency: cleanText(raw.prizeCurrency) || 'CNY',
    rewardType: Number(raw.rewardType) || 0
  };
}

async function fetchDimensionDict() {
  try {
    const json = await getJson(`${API_BASE}/getTaskRewardSelectVO`);
    const dict = {};
    for (const entry of json?.data?.dimension || []) {
      if (entry && entry.id) dict[String(entry.id)] = cleanText(entry.name) || String(entry.id);
    }
    return dict;
  } catch (error) {
    console.warn(`[warn] 分类字典获取失败，使用内置映射：${error.message || error}`);
    return {};
  }
}

async function fetchTasks(dict) {
  const items = [];
  let totalCount = 0;
  let pages = 1;

  for (let pageNo = 1; pageNo <= MAX_PAGES; pageNo += 1) {
    const url = `${API_BASE}/getTaskMotivations?pageNo=${pageNo}&pageSize=${PAGE_SIZE}`;
    const json = await getJson(url);
    const data = json?.data || {};
    const list = Array.isArray(data.list) ? data.list : [];
    totalCount = Number(data.totalCount) || totalCount;
    pages = Number(data.pages) || pages;
    if (!list.length) break;
    for (const raw of list) {
      const item = makeItem(raw, dict);
      if (!item) continue;
      if (!INCLUDE_ALL) {
        if (Number(raw.status) !== 2) continue;
        if (!item.deadlineTime) continue;
        if (Date.parse(item.deadlineTime) < NOW) continue;
      }
      items.push(item);
    }
    if (pageNo >= pages) break;
    await sleep(PAGE_DELAY);
  }

  return { items, totalCount, pages };
}

function dedupe(items) {
  const map = new Map();
  for (const item of items) map.set(item.id, item);
  return [...map.values()];
}

function buildCategories(items) {
  const counts = new Map();
  for (const item of items) {
    const key = item.category || 'unknown';
    const current = counts.get(key) || { key, name: item.categoryName || key, count: 0 };
    current.count += 1;
    counts.set(key, current);
  }
  return [...counts.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'zh-CN'));
}

function sortItems(items) {
  // 报名中优先，其次按截止时间升序（先到期的先做），最后按发布时间。
  return items.sort((a, b) => {
    if (a.applyOpen !== b.applyOpen) return a.applyOpen ? -1 : 1;
    const da = Date.parse(a.deadlineTime) || Infinity;
    const db = Date.parse(b.deadlineTime) || Infinity;
    if (da !== db) return da - db;
    return (Date.parse(b.publishTime) || 0) - (Date.parse(a.publishTime) || 0);
  });
}

async function main() {
  const startedAt = new Date();
  const cacheFile = path.join(CACHE_DIR, `${SOURCE_ID}.json`);
  const sources = [];
  let items = [];
  let totalCount = 0;

  const sourceMeta = {
    id: SOURCE_ID,
    name: '昇腾任务广场',
    url: TASK_CENTER_URL
  };

  if (OFFLINE) {
    const cached = await readCache(cacheFile);
    if (!cached) throw new Error('离线模式下没有昇腾任务缓存');
    items = cached.items;
    totalCount = cached.totalCount || items.length;
    sources.push({
      ...sourceMeta,
      status: 'cached',
      count: items.length,
      message: '离线模式，使用本地缓存',
      cachedAt: await cacheMtime(cacheFile)
    });
  } else {
    try {
      const dict = await fetchDimensionDict();
      const result = await fetchTasks(dict);
      items = result.items;
      totalCount = result.totalCount;
      await writeCache(cacheFile, { updatedAt: startedAt.toISOString(), totalCount, items });
      sources.push({
        ...sourceMeta,
        status: 'ok',
        count: items.length,
        message: `抓取成功（全站 ${totalCount} 条，收录有效期内的 ${items.length} 条）`
      });
      console.log(`[ok] ${SOURCE_ID}: 全站 ${totalCount} 条，收录 ${items.length} 条`);
    } catch (error) {
      const cached = await readCache(cacheFile);
      if (cached) {
        items = cached.items;
        totalCount = cached.totalCount || items.length;
        sources.push({
          ...sourceMeta,
          status: 'cached',
          count: items.length,
          message: `抓取失败（${error.message || error}），使用本地缓存`,
          cachedAt: await cacheMtime(cacheFile)
        });
        console.warn(`[cache] ${SOURCE_ID}: 抓取失败，使用本地缓存 ${items.length} 条`);
      } else {
        const snapshot = await loadSnapshot();
        if (snapshot) {
          items = snapshot.items;
          totalCount = items.length;
          sources.push({
            ...sourceMeta,
            status: 'cached',
            count: items.length,
            message: `抓取失败（${error.message || error}），沿用上次构建数据`,
            cachedAt: snapshot.cachedAt
          });
          console.warn(`[cache] ${SOURCE_ID}: 抓取失败，沿用上次构建数据 ${items.length} 条`);
        } else {
          sources.push({
            ...sourceMeta,
            status: 'failed',
            count: 0,
            message: String(error.message || error)
          });
          console.warn(`[warn] ${SOURCE_ID}: ${error.message || error}`);
        }
      }
    }
  }

  const finalItems = sortItems(dedupe(items));
  const degradedSources = sources
    .filter((source) => source.status !== 'ok')
    .map((source) => ({
      id: source.id,
      name: source.name,
      status: source.status,
      message: source.message,
      cachedAt: source.cachedAt || ''
    }));

  const output = {
    updatedAt: startedAt.toISOString(),
    generatedBy: 'tools/tasks/fetch-tasks.mjs',
    timezone: 'Asia/Shanghai',
    siteUrl: TASK_CENTER_URL,
    degraded: degradedSources.length > 0,
    degradedSources,
    totalCount,
    categories: buildCategories(finalItems),
    sources,
    items: finalItems
  };

  if (degradedSources.length) {
    console.warn(
      `[degraded] 降级发布：${degradedSources
        .map((source) => `${source.id}(${source.status === 'cached' ? '缓存' : '失败'})`)
        .join('、')}`
    );
  }

  if (DRY_RUN) {
    console.log(`[dry-run] 共 ${finalItems.length} 条，未写入文件。`);
    return;
  }

  await writeJson(path.join(DATA_DIR, 'tasks.json'), output);
  await writeJson(path.join(PAGE_DATA_DIR, 'data.json'), output);
  console.log(`[done] 共 ${finalItems.length} 条 -> source/_data/tasks.json & source/tasks/data.json`);
}

main().catch((error) => {
  console.error('[fatal]', error);
  process.exitCode = 1;
});
