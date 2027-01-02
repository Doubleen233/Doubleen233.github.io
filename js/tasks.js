/* 昇腾任务广场聚合页 /tasks/ */
(function () {
  'use strict';

  var CATEGORY_FALLBACK = {
    all: '全部分类'
  };

  var state = {
    category: 'all',
    apply: 'all',
    deadline: 'all',
    sort: 'deadline',
    keyword: ''
  };

  var root = null;
  var els = {};
  var baseData = { updatedAt: '', degraded: false, degradedSources: [], sources: [], categories: [], items: [] };
  var allItems = [];
  var allCategories = [];
  var globalBound = false;

  function esc(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function safeUrl(value) {
    var url = String(value || '').trim();
    if (/^https?:\/\//i.test(url)) return url;
    if (url.charAt(0) === '/') return url;
    return '#';
  }

  function normalizeItem(raw) {
    var publish = Date.parse(raw && raw.publishTime);
    var deadline = Date.parse(raw && raw.deadlineTime);
    if (Number.isNaN(deadline)) return null;
    var category = String((raw && raw.category) || 'other');
    return {
      id: String((raw && raw.id) || (raw && raw.name) || Math.random().toString(36).slice(2)),
      name: String((raw && raw.name) || '未命名任务'),
      url: String((raw && raw.url) || ''),
      category: category,
      categoryName: String((raw && raw.categoryName) || category),
      introduction: String((raw && raw.introduction) || ''),
      publish: Number.isNaN(publish) ? 0 : publish,
      deadline: deadline,
      publishTime: String((raw && raw.publishTime) || ''),
      deadlineTime: String((raw && raw.deadlineTime) || ''),
      applyOpen: raw && raw.applyOpen === true,
      applyNum: Number((raw && raw.applyNum) || 0),
      prizeAmount: Number((raw && raw.prizeAmount) || 0)
    };
  }

  function fmtDate(value) {
    var date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    return new Intl.DateTimeFormat('zh-CN', {
      timeZone: 'Asia/Shanghai',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).format(date).replace(/\//g, '-');
  }

  function fmtShortDate(value) {
    var date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    return new Intl.DateTimeFormat('zh-CN', {
      timeZone: 'Asia/Shanghai',
      month: '2-digit',
      day: '2-digit'
    }).format(date).replace(/\//g, '/');
  }

  function fmtClock(value) {
    var date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    return new Intl.DateTimeFormat('zh-CN', {
      timeZone: 'Asia/Shanghai',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    }).format(date).replace(/\//g, '-');
  }

  function fmtStamp(value) {
    var clock = fmtClock(value);
    return clock ? clock + '（北京时间）' : '';
  }

  function updatedLabel(value) {
    var date = new Date(value);
    if (Number.isNaN(date.getTime())) return '--';
    return new Intl.DateTimeFormat('zh-CN', {
      timeZone: 'Asia/Shanghai',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    }).format(date);
  }

  function fmtMoney(value) {
    var amount = Number(value) || 0;
    var fixed = Math.abs(amount - Math.round(amount)) < 0.005 ? String(Math.round(amount)) : amount.toFixed(2);
    return '¥' + fixed.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  function daysLeft(item) {
    return Math.ceil((item.deadline - Date.now()) / 86400000);
  }

  function leftHTML(item) {
    var days = daysLeft(item);
    if (days < 0) return '<strong>已截止</strong>';
    if (days === 0) return '<strong>今天</strong> 截止';
    if (days === 1) return '<strong>明天</strong> 截止';
    return '<strong>' + days + '</strong> 天后截止';
  }

  function matchesDeadline(item, deadline) {
    if (deadline === 'all') return true;
    var days = Number(deadline) || 0;
    var left = daysLeft(item);
    return left >= 0 && left <= days;
  }

  function matchesKeyword(item, keyword) {
    if (!keyword) return true;
    var haystack = (item.name + ' ' + item.introduction + ' ' + item.categoryName).toLowerCase();
    return haystack.indexOf(keyword.toLowerCase()) >= 0;
  }

  function compareItems(a, b) {
    if (state.sort === 'publish') return b.publish - a.publish || a.deadline - b.deadline;
    if (state.sort === 'prize') return b.prizeAmount - a.prizeAmount || a.deadline - b.deadline;
    // 默认按截止时间排序，但报名中的任务整体排在报名已结束之前。
    if (a.applyOpen !== b.applyOpen) return a.applyOpen ? -1 : 1;
    return a.deadline - b.deadline || b.publish - a.publish;
  }

  function getFilteredItems() {
    return allItems
      .filter(function (item) {
        if (state.category !== 'all' && item.category !== state.category) return false;
        if (state.apply === 'open' && !item.applyOpen) return false;
        if (state.apply === 'closed' && item.applyOpen) return false;
        if (!matchesDeadline(item, state.deadline)) return false;
        if (!matchesKeyword(item, state.keyword)) return false;
        return true;
      })
      .sort(compareItems);
  }

  function setData(data) {
    baseData = data || { updatedAt: '', sources: [], categories: [], items: [] };
    allItems = (baseData.items || []).map(normalizeItem).filter(Boolean);
    allCategories = Array.isArray(baseData.categories) && baseData.categories.length
      ? baseData.categories
      : buildCategories(allItems);
    renderAll();
  }

  function buildCategories(items) {
    var map = {};
    items.forEach(function (item) {
      if (!map[item.category]) map[item.category] = { key: item.category, name: item.categoryName, count: 0 };
      map[item.category].count += 1;
    });
    return Object.keys(map)
      .map(function (key) { return map[key]; })
      .sort(function (a, b) { return b.count - a.count; });
  }

  function renderStats() {
    var open = 0;
    var soon = 0;
    allItems.forEach(function (item) {
      if (item.applyOpen) open += 1;
      var left = daysLeft(item);
      if (left >= 0 && left <= 7) soon += 1;
    });

    if (els.statOpen) els.statOpen.textContent = String(open);
    if (els.statSoon) els.statSoon.textContent = String(soon);
    if (els.statCategories) els.statCategories.textContent = String(allCategories.length);
    if (els.statUpdated) {
      els.statUpdated.textContent = updatedLabel(baseData.updatedAt);
      els.statUpdated.title = baseData.updatedAt || '暂无更新时间';
    }
  }

  function renderCategories() {
    if (!els.categories) return;
    var counts = {};
    allItems.forEach(function (item) {
      counts[item.category] = (counts[item.category] || 0) + 1;
    });

    var html = '<button type="button" class="tk-category-btn' + (state.category === 'all' ? ' is-active' : '') +
      '" data-category="all">全部分类 <span class="tk-count">' + allItems.length + '</span></button>';

    html += allCategories.map(function (category) {
      var key = String(category.key || '');
      var active = state.category === key ? ' is-active' : '';
      var count = counts[key] || category.count || 0;
      return '<button type="button" class="tk-category-btn' + active + '" data-category="' + esc(key) + '">' +
        esc(category.name || CATEGORY_FALLBACK[key] || key) +
        ' <span class="tk-count">' + count + '</span></button>';
    }).join('');

    els.categories.innerHTML = html;
  }

  function itemHTML(item) {
    var open = item.applyOpen;
    var days = daysLeft(item);
    var urgent = open && days >= 0 && days <= 3;
    var range = (item.publish ? '发布 ' + fmtShortDate(item.publish) + ' · ' : '') + '截止 ' + fmtShortDate(item.deadline);

    return '<article class="tk-item ' + (open ? 'is-open' : 'is-closed') + '" data-category="' + esc(item.category) + '">' +
      '<div class="tk-item-left">' +
        '<span class="tk-category-name">' + esc(item.categoryName) + '</span>' +
        (item.prizeAmount > 0
          ? '<div class="tk-prize">' + esc(fmtMoney(item.prizeAmount)) + '<small>奖金</small></div>'
          : '<div class="tk-prize tk-prize-none">奖金面议</div>') +
      '</div>' +
      '<div class="tk-item-main">' +
        '<a class="tk-item-title" href="' + esc(safeUrl(item.url)) + '" target="_blank" rel="noopener noreferrer">' + esc(item.name) + '</a>' +
        (item.introduction ? '<p class="tk-item-intro">' + esc(item.introduction) + '</p>' : '') +
        '<div class="tk-item-meta">' +
          '<span title="发布时间 ' + esc(fmtDate(item.publish || item.deadline)) + '，截止时间 ' + esc(fmtDate(item.deadline)) + '">' +
            '<i class="fa fa-calendar" aria-hidden="true"></i>' + esc(range) + '</span>' +
          '<span><i class="fa fa-users" aria-hidden="true"></i>已报名 ' + item.applyNum + ' 人</span>' +
        '</div>' +
      '</div>' +
      '<div class="tk-item-side">' +
        '<span class="tk-status ' + (open ? 'tk-status-open' : 'tk-status-closed') + '">' + (open ? '报名中' : '报名已结束') + '</span>' +
        '<div class="tk-left' + (urgent ? ' is-urgent' : '') + '">' + leftHTML(item) + '</div>' +
        '<a class="tk-go" href="' + esc(safeUrl(item.url)) + '" target="_blank" rel="noopener noreferrer">查看任务 <i class="fa fa-angle-right" aria-hidden="true"></i></a>' +
      '</div>' +
    '</article>';
  }

  function renderList() {
    if (!els.list) return;
    var items = getFilteredItems();
    var open = items.filter(function (item) { return item.applyOpen; }).length;

    if (els.result) {
      els.result.innerHTML = '共 <strong>' + items.length + '</strong> 个任务' +
        (open ? ' · 报名中 <strong>' + open + '</strong> 个' : '');
    }

    if (!items.length) {
      els.list.innerHTML = '';
      if (els.empty) els.empty.hidden = false;
      return;
    }

    if (els.empty) els.empty.hidden = true;
    els.list.innerHTML = items.map(itemHTML).join('');
  }

  function renderSources() {
    if (!els.sources) return;
    var sources = baseData.sources || [];
    if (!sources.length) {
      els.sources.innerHTML = '';
      return;
    }
    els.sources.innerHTML = sources.map(function (source) {
      var cls = 'tk-source';
      if (source.status === 'failed') cls += ' is-failed';
      if (source.status === 'cached') cls += ' is-cached';
      var title = (source.message || '') + (source.cachedAt ? ' · 缓存于 ' + fmtStamp(source.cachedAt) : '');
      return '<span class="' + cls + '" title="' + esc(title) + '">' +
        '<span class="tk-source-dot"></span>' + esc(source.name || source.id) +
        (source.count != null ? ' · ' + source.count + ' 条' : '') + '</span>';
    }).join('');
  }

  /* 降级发布提示：官方接口没取到实时数据时，明确标注数据时间。 */
  function renderNotice() {
    if (!els.notice) return;

    var bad = baseData.degradedSources;
    if (!Array.isArray(bad) || !bad.length) {
      bad = (baseData.sources || []).filter(function (source) {
        return source.status === 'failed' || source.status === 'cached';
      });
    }
    var stamp = fmtStamp(baseData.updatedAt);

    if (!bad.length) {
      els.notice.hidden = true;
      els.notice.innerHTML = '';
      return;
    }

    var parts = bad.map(function (source) {
      var label = esc(source.name || source.id);
      if (source.status === 'cached' && source.cachedAt) {
        return label + '（缓存于 ' + esc(fmtClock(source.cachedAt)) + '）';
      }
      return label + '（本次抓取失败）';
    });

    els.notice.hidden = false;
    els.notice.innerHTML =
      '<i class="fa fa-exclamation-triangle" aria-hidden="true"></i>' +
      '<span>本次未取到官方实时数据：' + parts.join('、') +
      '。页面展示最近一次可用结果，报名前请核对官网。' +
      (stamp ? '数据时间：' + esc(stamp) : '') + '</span>';
  }

  function renderDataStamp() {
    if (!els.dataStamp) return;
    var stamp = fmtStamp(baseData.updatedAt);
    els.dataStamp.innerHTML = stamp
      ? '<i class="fa fa-clock-o" aria-hidden="true"></i> 数据更新于 ' + esc(stamp) + '，由 GitHub Actions 定时抓取并构建。'
      : '<i class="fa fa-clock-o" aria-hidden="true"></i> 暂无数据更新时间。';
  }

  function renderAll() {
    renderStats();
    renderCategories();
    renderList();
    renderSources();
    renderNotice();
    renderDataStamp();
  }

  function cacheElements() {
    els = {
      categories: root.querySelector('#tk-categories'),
      statOpen: root.querySelector('#tk-stat-open'),
      statSoon: root.querySelector('#tk-stat-soon'),
      statCategories: root.querySelector('#tk-stat-categories'),
      statUpdated: root.querySelector('#tk-stat-updated'),
      search: root.querySelector('#tk-search'),
      apply: root.querySelector('#tk-apply'),
      deadline: root.querySelector('#tk-deadline'),
      sort: root.querySelector('#tk-sort'),
      result: root.querySelector('#tk-result'),
      list: root.querySelector('#tk-list'),
      empty: root.querySelector('#tk-empty'),
      sources: root.querySelector('#tk-sources'),
      notice: root.querySelector('#tk-notice'),
      dataStamp: root.querySelector('#tk-data-stamp')
    };
  }

  function bindEvents() {
    if (els.categories) {
      els.categories.addEventListener('click', function (event) {
        var button = event.target.closest('[data-category]');
        if (!button) return;
        state.category = button.getAttribute('data-category') || 'all';
        renderAll();
      });
    }

    if (els.search) {
      var timer = null;
      els.search.addEventListener('input', function () {
        if (timer) clearTimeout(timer);
        timer = setTimeout(function () {
          state.keyword = els.search.value.trim();
          renderList();
        }, 200);
      });
    }

    if (els.apply) {
      els.apply.addEventListener('change', function () {
        state.apply = els.apply.value || 'all';
        renderList();
      });
    }

    if (els.deadline) {
      els.deadline.addEventListener('change', function () {
        state.deadline = els.deadline.value || 'all';
        renderList();
      });
    }

    if (els.sort) {
      els.sort.addEventListener('change', function () {
        state.sort = els.sort.value || 'deadline';
        renderList();
      });
    }
  }

  function readInlineData() {
    var node = document.getElementById('tasks-data');
    if (!node) return null;
    try {
      return JSON.parse(node.textContent || node.innerHTML || '{}');
    } catch (error) {
      return null;
    }
  }

  function finishWithError(message) {
    if (els.result) els.result.textContent = message;
    if (els.empty) els.empty.hidden = false;
    if (els.list) els.list.innerHTML = '';
  }

  function fetchFallbackData() {
    var url = (root && root.getAttribute('data-data-url')) || '/tasks/data.json';
    if (els.result) els.result.textContent = '正在加载任务…';
    if (typeof window.fetch !== 'function') {
      finishWithError('当前浏览器不支持 fetch，无法加载任务数据。');
      return;
    }
    window.fetch(url, { cache: 'no-cache' })
      .then(function (response) {
        if (!response.ok) throw new Error('HTTP ' + response.status);
        return response.json();
      })
      .then(function (data) {
        if (!data || !Array.isArray(data.items)) throw new Error('数据格式异常');
        setData(data);
      })
      .catch(function () {
        finishWithError('任务数据加载失败，请稍后刷新。');
      });
  }

  function init() {
    var app = document.getElementById('tasks-app');
    if (!app) return;
    if (app.getAttribute('data-tk-ready') === '1') return;

    app.setAttribute('data-tk-ready', '1');
    root = app;
    cacheElements();
    if (!els.list || !els.categories) return;

    bindEvents();

    var inline = readInlineData();
    if (inline && Array.isArray(inline.items) && inline.items.length) {
      setData(inline);
    } else {
      fetchFallbackData();
    }
  }

  function bindGlobalOnce() {
    if (globalBound) return;
    globalBound = true;

    if (window.jQuery) {
      window.jQuery(document)
        .on('pjax:complete', init)
        .on('pjax:success', init)
        .on('pjax:end', init);
    }
  }

  // 即使当前不是任务页，也要先绑定 PJAX；否则从首页第一次进入时不会初始化。
  bindGlobalOnce();

  if (document.getElementById('tasks-app')) {
    init();
  } else if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  window.initTasks = init;
})();
