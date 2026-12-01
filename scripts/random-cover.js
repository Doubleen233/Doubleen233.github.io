'use strict';

/**
 * 构建期封面兜底
 *
 * 现在文章封面统一写在 front-matter 的 photos 字段里（本地图，见
 * themes/Sakura/source/images/cover/）。这里只处理「忘了写封面」或
 * 「仍然写着已知失效外链」的文章，避免首页出现空白或全站同图。
 *
 * - 取图按 post.path 哈希 → 同一篇文章每次构建都拿到同一张
 * - 早期同一个随机图接口（api.mtyqx.cn）导致所有卡片共用一张图，已废弃
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PLACEHOLDER_PATTERNS = [
  /api\.mtyqx\.cn/i,
  /static\.2heng\.xin/i,
  /picsum\.photos/i,
  /source\.unsplash\.com/i,
  /lorempixel\.com/i,
];

let poolCache = null;

function getPool(hexo) {
  if (poolCache) return poolCache;

  const dir = path.join(hexo.theme_dir, 'source', 'images', 'cover');
  let files = [];
  try {
    files = fs.readdirSync(dir).filter((f) => /\.(webp|jpe?g|png)$/i.test(f)).sort();
  } catch (err) {
    files = [];
  }

  const seen = new Set();
  const pool = [];

  files.forEach((file) => {
    let digest;
    try {
      digest = crypto.createHash('md5').update(fs.readFileSync(path.join(dir, file))).digest('hex');
    } catch (err) {
      return;
    }
    if (seen.has(digest)) return;
    seen.add(digest);
    pool.push('/images/cover/' + encodeURIComponent(file));
  });

  poolCache = pool;
  return pool;
}

function firstPhoto(photos) {
  if (Array.isArray(photos)) return photos.length ? photos[0] : '';
  return photos || '';
}

function needsCover(photos) {
  const first = String(firstPhoto(photos) || '').trim();
  if (!first) return true;
  return PLACEHOLDER_PATTERNS.some((re) => re.test(first));
}

hexo.extend.filter.register('before_post_render', function (data) {
  if (!/^_posts\//.test(data.source || '')) return data;

  const pool = getPool(hexo);
  if (!pool.length) return data;
  if (!needsCover(data.photos)) return data;

  const key = data.path || data.source || data.title || '';
  const digest = crypto.createHash('md5').update(String(key)).digest();
  const cover = pool[digest.readUInt32BE(0) % pool.length];

  data.photos = [cover];
  hexo.log.info('[random-cover] %s 未配置可用封面，自动使用 %s', data.title || data.source, cover);
  return data;
});
