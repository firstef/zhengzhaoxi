/* 只争朝夕 · 单页应用
 * 数据：data/quotes.js + data/quotes-extra.js → window.QUOTES；纪念日 → window.ANNIVERSARIES
 * 存储：localStorage（收藏 / 历史 / 设置），关掉重开不丢
 * 搜索：固定使用大模型，无本地匹配兜底。应用运行在正式域名（线上页 / APK 联网加载线上页）；
 *       大模型同时返回 3 条语录与一段结合提问的 50 字总结（显示在三句之后）；
 *       调用失败时显示错误码与重试按钮。
 */
(function () {
  'use strict';

  /* 正文硬约束：不超过 50 字。数据已逐条控制，此处兜底 */
  function clamp(s) {
    s = String(s == null ? '' : s);
    if (s.length <= 50) return s;
    return s.slice(0, 48).replace(/[，、；：,;:—-]$/, '') + '……';
  }

  /* 合并两批语录并去重（按正文） */
  var Q = [];
  (function () {
    var raw = window.QUOTES || [];
    var seen = Object.create(null);
    for (var i = 0; i < raw.length; i++) {
      var q = raw[i];
      var key = String(q.t);
      if (seen[key]) continue;
      seen[key] = 1;
      Q.push({ id: 'q' + (Q.length + 1), t: clamp(q.t), s: q.s, y: q.y, k: q.k || [] });
    }
  })();
  var ANN = window.ANNIVERSARIES || [];

  var CLOUD = {
    endpoint: 'https://zhengzhaoxi.app.workbuddy.host',
    publishableKey: 'wbpk_1oDnzrdZ9PihhSmHuxpSFe_uMFTqHDSt3miU9FjC6wG80JVUPHi70YI'
  };

  /* ---------- 存储 ---------- */
  var K = { fav: 'mq.fav', hist: 'mq.hist', cfg: 'mq.cfg' };
  function read(key, dft) {
    try { var v = localStorage.getItem(key); return v ? JSON.parse(v) : dft; }
    catch (e) { return dft; }
  }
  function write(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) {}
  }
  var state = {
    fav: read(K.fav, []),
    hist: read(K.hist, []),
    cfg: Object.assign({ size: 'm', lunar: true }, read(K.cfg, {})),
    view: 'home',
    query: '',
    result: null,
    loading: false,
    err: ''
  };
  function saveFav() { write(K.fav, state.fav); }
  function saveHist() { write(K.hist, state.hist); }
  function saveCfg() { write(K.cfg, state.cfg); }

  /* ---------- 日期 ---------- */
  var WEEK = ['日', '一', '二', '三', '四', '五', '六'];
  function ymd(d) {
    return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
  }
  var LM = ['正', '二', '三', '四', '五', '六', '七', '八', '九', '十', '冬', '腊'];
  var LD1 = ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十'];
  function lunarMonth(m) { return (LM[m - 1] || m) + '月'; }
  function lunarDay(d) {
    if (d <= 10) return '初' + LD1[d - 1];
    if (d < 20) return '十' + LD1[d - 11];
    if (d === 20) return '二十';
    if (d < 30) return '廿' + LD1[d - 21];
    return '三十';
  }
  function lunarText(d) {
    try {
      var parts = new Intl.DateTimeFormat('zh-CN-u-ca-chinese', {
        month: 'numeric', day: 'numeric'
      }).formatToParts(d);
      var mo = 0, da = 0, leap = false;
      for (var i = 0; i < parts.length; i++) {
        if (parts[i].type === 'month') {
          leap = /闰/.test(parts[i].value);
          mo = parseInt(parts[i].value.replace(/\D/g, ''), 10);
        }
        if (parts[i].type === 'day') da = parseInt(parts[i].value.replace(/\D/g, ''), 10);
      }
      if (!mo || !da) return '';
      return (leap ? '闰' : '') + lunarMonth(mo) + lunarDay(da);
    } catch (e) { return ''; }
  }
  function dateline() {
    var d = new Date();
    var parts = ['<span class="d1">' + d.getFullYear() + '年' + (d.getMonth() + 1) + '月' + d.getDate() + '日</span>',
      '<span class="dot">·</span><span>星期' + WEEK[d.getDay()] + '</span>'];
    if (state.cfg.lunar) {
      var l = lunarText(d);
      if (l) parts.push('<span class="dot">·</span><span>农历' + l + '</span>');
    }
    return parts.join('');
  }
  function hash(str) {
    var h = 2166136261;
    for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = (h * 16777619) >>> 0; }
    return h >>> 0;
  }
  function dailyQuote() {
    if (!Q.length) return null;
    return Q[hash(ymd(new Date())) % Q.length];
  }
  function pad2(n) { return ('0' + n).slice(-2); }
  function todayMd() {
    var d = new Date();
    return pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }
  function annivOf() {
    var md = todayMd();
    for (var i = 0; i < ANN.length; i++) if (ANN[i].md === md) return ANN[i];
    return null;
  }
  function byText(t) {
    for (var i = 0; i < Q.length; i++) if (Q[i].t === t) return Q[i];
    return null;
  }

  /* ---------- 工具 ---------- */
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function $(sel) { return document.querySelector(sel); }
  function toast(msg) {
    var t = $('#toast');
    t.textContent = msg; t.classList.add('show');
    clearTimeout(t._tm); t._tm = setTimeout(function () { t.classList.remove('show'); }, 1900);
  }
  function isFav(id) { return state.fav.indexOf(id) > -1; }
  function toggleFav(id) {
    var i = state.fav.indexOf(id);
    if (i > -1) { state.fav.splice(i, 1); toast('已取消收藏'); }
    else { state.fav.push(id); toast('已收藏'); }
    saveFav(); render();
  }
  function byId(id) { for (var i = 0; i < Q.length; i++) if (Q[i].id === id) return Q[i]; return null; }

  /* ---------- 搜索：大模型 ---------- */
  var cloudClient = null, modelId = null;
  function loadSdk() {
    return new Promise(function (res, rej) {
      if (window.WorkBuddyCloud) return res();
      var s = document.createElement('script');
      s.src = 'https://cdn.jsdelivr.net/npm/@tencent-ai/workbuddy-cloud-sdk@dev/lib/index.global.js';
      s.onload = function () { res(); };
      s.onerror = function () { rej(new Error('sdk_load_failed')); };
      document.head.appendChild(s);
    });
  }
  function getClient() {
    if (cloudClient) return Promise.resolve(cloudClient);
    return loadSdk().then(function () {
      if (!window.WorkBuddyCloud) throw new Error('sdk_missing');
      cloudClient = window.WorkBuddyCloud.createWorkBuddyCloud({
        endpoint: CLOUD.endpoint,
        publishableKey: CLOUD.publishableKey
      });
      return cloudClient;
    });
  }
  function pickModel(c) {
    if (modelId) return Promise.resolve(modelId);
    return c.llm.models.list().then(function (list) {
      if (!list || !list.length) throw new Error('no_model');
      for (var i = 0; i < list.length; i++) {
        if (list[i].disabled !== true) { modelId = list[i].id; return modelId; }
      }
      throw new Error('no_model');
    });
  }
  function libText() {
    return Q.map(function (q) { return q.id + '|' + q.t + '|' + q.s + '|' + q.k.join('/'); }).join('\n');
  }
  function parseAI(text) {
    var hit = text.match(/"ids"\s*:\s*\[([^\]]*)\]/);
    if (!hit) throw new Error('bad_reply');
    var ids = hit[1].split(',').map(function (s) { return s.replace(/[^q0-9]/g, ''); }).filter(Boolean);

    /* 解读：模型可能输出转义字符，用 JSON.parse 还原；缺字段时容错，不让整次搜索失败 */
    var analysis = '';
    var m = text.match(/"analysis"\s*:\s*"((?:\\.|[^"\\])*)"/);
    if (m) {
      try { analysis = JSON.parse('"' + m[1] + '"'); }
      catch (e) { analysis = m[1].replace(/\\n/g, '\n').replace(/\\"/g, '"'); }
    }
    analysis = String(analysis || '').replace(/\s+/g, ' ').trim();
    /* 超长时在 50 字内找最后一个句读收尾，不留下半截“……” */
    if (analysis.length > 50) {
      var cut = analysis.slice(0, 50);
      var end = Math.max(cut.lastIndexOf('。'), cut.lastIndexOf('！'),
        cut.lastIndexOf('？'), cut.lastIndexOf('；'));
      analysis = end >= 16
        ? cut.slice(0, end + 1)
        : cut.slice(0, 48).replace(/[，、；：,;:—-]$/, '') + '。';
    }
    return { ids: ids.slice(0, 3), analysis: analysis };
  }

  /* 已在正式域名下：直接调用 */
  async function askDirect(query, lib) {
    var sys = '你是毛泽东语录检索助手。先从语录库挑出与用户困惑最贴切的 3 条，'
      + '再用一段话对这三句作总结：紧扣用户所问，点出三句话合起来回应了什么、给他什么启示。'
      + '总结要求：指向明确、平和有力；不复述语录原文、不喊口号、不列序号、不用引号或换行；'
      + '不要出现「这三句」「提醒你」「告诉你」这类指代和说教口吻，直接把话说透；'
      + '不超过 50 个字，必须写成完整的一句话并以句号结尾。'
      + '严格只输出 JSON，形如 {"ids":["q12","q34","q56"],"analysis":"……"}。'
      + 'id 必须来自库中，不得编造语录；ids 与 analysis 都要有。';
    var usr = '语录库（id|正文|出处|主题）：\n' + lib + '\n\n用户的困惑：' + query + '\n\n只输出 JSON。';
    var c = await getClient();
    var m = await pickModel(c);
    var text = '';
    var stream = c.llm.chat.completions.create({
      model: m,
      messages: [{ role: 'system', content: sys }, { role: 'user', content: usr }],
      stream: true,
      temperature: 0.4
    });
    for await (var chunk of stream) {
      var d = chunk && chunk.choices && chunk.choices[0] && chunk.choices[0].delta;
      if (d && d.content) text += d.content;
    }
    return parseAI(text);
  }

  /* 只走直连。大模型通道只认 Origin，所以应用本身必须运行在正式域名下：
     浏览器打开线上页；APK 联网时由 WebView 加载线上页。 */
  function askAI(query) {
    var lib = libText();
    return askDirect(query, lib).then(function (r) {
      var items = (r.ids || []).map(byId).filter(Boolean).slice(0, 3);
      if (items.length < 3) throw new Error('short_reply');
      return { items: items, analysis: r.analysis || '' };
    });
  }

  /* 搜索固定走大模型，不提供本地匹配兜底 */

  /* ---------- 搜索入口 ---------- */
  function doSearch(query) {
    query = (query || '').trim();
    if (!query) { toast('先说说你在想什么'); return; }
    state.query = query;
    state.view = 'result';
    state.loading = true;
    state.result = null;
    state.err = '';
    state.hist = [query].concat(state.hist.filter(function (h) { return h !== query; })).slice(0, 12);
    saveHist();
    render();

    var timeout = new Promise(function (_, rej) {
      setTimeout(function () { rej(new Error('timeout')); }, 24000);
    });

    Promise.race([askAI(query), timeout]).then(function (r) {
      state.result = { items: r.items, analysis: r.analysis, mode: 'ai' };
    }).catch(function (e) {
      state.err = (e && e.message) || 'ai_failed';
      state.result = null;
    }).then(function () {
      state.loading = false;
      render();
    });
  }

  /* ---------- 视图 ---------- */
  function quoteCard(q, i, opts) {
    opts = opts || {};
    var star = '<button class="star ' + (isFav(q.id) ? 'on' : '') + '" data-fav="' + q.id + '" title="收藏">'
      + (isFav(q.id) ? '★' : '☆') + '</button>';
    return '<article class="card">'
      + (opts.idx ? '<span class="idx">其' + ['一', '二', '三'][i] + '</span>' : '')
      + '<p class="t">' + esc(q.t) + '</p>'
      + '<div class="s">' + esc(q.s) + (q.y ? '　' + q.y : '') + '</div>'
      + '<div class="acts">' + star + '</div>'
      + '</article>';
  }

  function viewHome() {
    var ann = annivOf();
    var q = ann ? (byText(ann.t) || dailyQuote()) : dailyQuote();
    var hist = state.hist.slice(0, 5);
    var hints = ['最近很焦虑', '想放弃的时候', '做事总拖延', '被人误解了', '不知道学什么', '遇到很大困难'];
    return ''
      + '<section class="today">'
      + '<div class="dateline">' + dateline() + '</div>'
      + (ann
        ? '<div class="anniv">' + esc(ann.name) + '　' + ann.year + '</div>'
        : '<div class="mark" style="margin-top:34px">今 日 一 句</div>')
      + (q ? '<p class="quote-text">' + esc(q.t) + '</p>'
        + '<div class="quote-src">—— ' + esc(q.s) + (q.y ? '　' + q.y : '') + '</div>'
        : '<p class="quote-text">语录库为空</p>')
      + '</section>'
      + '<section class="search-wrap">'
      + '<form class="search-row" id="searchForm">'
      + '<input id="q" type="text" placeholder="说说你正遇到的困惑……" autocomplete="off" />'
      + '<button type="submit">寻 句</button>'
      + '</form>'
      + '<div class="hints">' + hints.map(function (h) {
        return '<button data-hint="' + esc(h) + '">' + esc(h) + '</button>';
      }).join('') + '</div>'
      + (hist.length ? '<div class="history"><b>近日所问</b>' + hist.map(function (h) {
        return '<button data-hint="' + esc(h) + '">' + esc(h) + '</button>';
      }).join('') + '</div>' : '')
      + '</section>';
  }

  function viewResult() {
    if (state.loading) {
      return '<div class="loading">正在翻检语录<span class="dots"></span></div>'
        + '<div class="status">' + esc(state.query) + '</div>';
    }
    var r = state.result;
    if (!r) {
      return '<button class="back" data-go="home">← 返回首页</button>'
        + '<p class="ask">所问：<b>' + esc(state.query) + '</b></p>'
        + '<div class="empty">大模型暂时不可用（' + esc(state.err || 'ai_failed') + '）<br>请检查网络后重试。</div>'
        + '<div class="retry"><button data-retry="1">重新检索</button></div>';
    }
    var badge = '<span class="badge">大模型检索</span>';
    var note = '依据你的困惑，从 ' + Q.length + ' 条语录中挑出三句，末尾附一段总结。';
    var reading = r.analysis
      ? '<section class="reading"><div class="reading-mark">解 读</div><p>' + esc(r.analysis) + '</p></section>'
      : '';
    return ''
      + '<button class="back" data-go="home">← 返回首页</button>'
      + '<p class="ask">所问：<b>' + esc(state.query) + '</b></p>'
      + '<div class="answer-note">' + note + '</div>'
      + r.items.map(function (q, i) { return quoteCard(q, i, { idx: true }); }).join('')
      + reading
      + '<div class="status">' + badge + (state.err ? '　匹配方式：' + esc(state.err) : '') + '</div>'
      + '<div class="retry"><button data-retry="1">换一批 / 重试</button></div>';
  }

  function viewFav() {
    var items = state.fav.map(byId).filter(Boolean);
    return '<button class="back" data-go="home">← 返回首页</button>'
      + '<h2 class="title">收 藏</h2>'
      + (items.length ? items.map(function (q) { return quoteCard(q, 0, {}); }).join('')
        : '<div class="empty">还没有收藏。看到合意的句子，点右上角 ☆</div>');
  }

  function viewSettings() {
    var sizes = [['s', '小'], ['m', '中'], ['l', '大']];
    return '<button class="back" data-go="home">← 返回首页</button>'
      + '<h2 class="title">设 置</h2>'
      + '<div class="row"><div class="label">正文字号<small>当日语录与卡片正文</small></div>'
      + '<div class="seg">' + sizes.map(function (s) {
        return '<button data-size="' + s[0] + '" class="' + (state.cfg.size === s[0] ? 'on' : '') + '">' + s[1] + '</button>';
      }).join('') + '</div></div>'
      + '<div class="row"><div class="label">显示农历<small>首页日期条</small></div>'
      + '<div class="seg"><button data-lunar="1" class="' + (state.cfg.lunar ? 'on' : '') + '">显示</button>'
      + '<button data-lunar="0" class="' + (!state.cfg.lunar ? 'on' : '') + '">隐藏</button></div></div>'
      + '<div class="row"><div class="label">搜索历史<small>共 ' + state.hist.length + ' 条</small></div>'
      + '<button class="danger" data-clear="hist">清空</button></div>'
      + '<div class="row"><div class="label">收藏<small>共 ' + state.fav.length + ' 条</small></div>'
      + '<button class="danger" data-clear="fav">清空</button></div>'
      + '<div class="note">语录库共 ' + Q.length + ' 条：诗词、文章讲话，以及《毛泽东选集》一至五卷选句。'
      + '每条正文不超过 50 字，均标注出处与年份。<br>'
      + '革命战争与重要纪念日当天（九一八、七七、日本投降、建军节、长征会师等），首页自动改为该日相关的语录。<br>'
      + '搜索固定使用大模型检索，返回三句语录并附一段 50 字以内的总结；需要联网，网络不可用时提示重试，不再使用本地匹配。<br>'
      + '收藏、历史、设置保存在本机，关闭重开不会丢失。</div>';
  }

  function render() {
    document.documentElement.style.setProperty('--fs',
      state.cfg.size === 's' ? '17px' : state.cfg.size === 'l' ? '22px' : '19px');
    var body = state.view === 'result' ? viewResult()
      : state.view === 'fav' ? viewFav()
        : state.view === 'settings' ? viewSettings()
          : viewHome();
    $('#view').innerHTML = body;
    var nav = document.querySelectorAll('.topbar nav .ghost');
    for (var i = 0; i < nav.length; i++) {
      nav[i].classList.toggle('on', nav[i].getAttribute('data-go') === state.view);
    }
    if (state.view === 'home') {
      var inp = $('#q');
      if (inp) {
        inp.focus({ preventScroll: true });
        inp.addEventListener('keydown', function (e) {
          if (e.key === 'Enter') { e.preventDefault(); doSearch(inp.value); }
        });
      }
      var form = $('#searchForm');
      if (form) form.addEventListener('submit', function (e) { e.preventDefault(); doSearch($('#q').value); });
    }
  }

  /* ---------- 事件 ---------- */
  document.addEventListener('click', function (e) {
    var t = e.target;
    if (!t || !t.closest) return;
    var go = t.closest('[data-go]');
    if (go) { state.view = go.getAttribute('data-go'); state.result = state.result; render(); return; }

    var hint = t.closest('[data-hint]');
    if (hint) { doSearch(hint.getAttribute('data-hint')); return; }

    var fav = t.closest('[data-fav]');
    if (fav) { toggleFav(fav.getAttribute('data-fav')); return; }

    var retry = t.closest('[data-retry]');
    if (retry) { doSearch(state.query); return; }

    var size = t.closest('[data-size]');
    if (size) { state.cfg.size = size.getAttribute('data-size'); saveCfg(); render(); return; }

    var lun = t.closest('[data-lunar]');
    if (lun) { state.cfg.lunar = lun.getAttribute('data-lunar') === '1'; saveCfg(); render(); return; }

    var clr = t.closest('[data-clear]');
    if (clr) {
      var kind = clr.getAttribute('data-clear');
      if (kind === 'hist') { state.hist = []; saveHist(); toast('历史已清空'); }
      else { state.fav = []; saveFav(); toast('收藏已清空'); }
      render();
    }
  });

  render();
})();
