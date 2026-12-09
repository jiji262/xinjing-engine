/* 心镜 · XinJing Engine —— 温润宣纸纹理、克制册页首页（今日一测 / 心镜图谱 / 招牌横栏 / 分卷书目）、五格底栏、路由与档案。
 * 目录驱动：卷数、套数、招牌测试、搜索示例词与空态推荐全部从 catalog.js 动态生成，适配 4 套示例或自建 20 / 100 套题库。 */
(() => {
  'use strict';

  const Cat = window.XinjingCatalog;
  const History = window.XinjingHistory;
  const Feedback = window.XinjingFeedback;
  const BRAND = { siteName: Cat.SITE.name, siteHost: Cat.SITE.host, totalTests: Cat.TESTS.length };

  const GLOBAL_HIST_KEY = History.globalKey;
  const JUST_LIT_KEY = 'xinjing:justLit';
  const FREE_NOTICE_KEY = 'xinjing:free_notice_ack:v1';
  const FREE_NOTICE_CFG_WAIT_MS = 800;
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const mainEl = document.getElementById('main');
  const menubarEl = document.getElementById('menubar');
  const toastEl = document.getElementById('toast');
  const histBadgeEl = document.getElementById('hist-badge');
  const dockBadgeEl = document.getElementById('dock-hist-badge');
  const narrowMQ = window.matchMedia ? window.matchMedia('(max-width: 760px)') : null;

  const loadedScripts = new Map();
  let activeDestroy = null;
  let toastTimer = 0;
  let searchQuery = '';
  let onlyMode = 'all'; // 'all' | 'hot' | 'quick' | 'tiered' | 'todo' | 'done'
  let showAllHome = false;
  let dailyOffset = 0;
  let freshLit = null; // 刚交卷的一次结果：{ testId, recId, n, isNew }

  // 宋韵低饱和矿物色（明度统一，只用于卷号徽记与图谱扇区）：内置语义色优先，自定义分卷按索引回退
  const VOL_COLORS = {
    personality: '#9c5d45', // 赭
    dimension: '#466a78',   // 石青
    love: '#466a78',        // 石青
    career: '#9a7a36',      // 藤黄
    nature: '#597352',      // 松花
    aesthetic: '#7c5b4b',   // 檀
    history: '#3f5f57',     // 黛
    style: '#8c4a54',       // 绛
    fiction: '#8c4a54',     // 绛
    fun: '#5d6975',         // 苍
    wellbeing: '#5c6d82',   // 竹月
  };
  const VOL_PALETTE = ['#9c5d45', '#466a78', '#9a7a36', '#597352', '#7c5b4b', '#3f5f57', '#8c4a54', '#5d6975', '#5c6d82', '#6b7f5e', '#8a6a4f', '#56707a'];
  const VOLS = Cat.CATEGORIES.filter((c) => c.id !== 'all');
  const volColor = (id) => VOL_COLORS[id] || VOL_PALETTE[Math.max(0, VOLS.findIndex((v) => v.id === id)) % VOL_PALETTE.length];
  const ATLAS_NAME = VOLS.length === 9 ? '心镜九卷图谱' : '心镜图谱';
  // 小目录（≤ 12 套）首页直接展示全部，不再折叠为「每卷精选 + 展开全部」
  const SMALL_CATALOG = Cat.TESTS.length <= 12;
  const PREVIEW_PER_VOL = 3;

  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = String(text);
    return n;
  };
  const svgEl = (tag, attrs = {}) => {
    const n = document.createElementNS(SVG_NS, tag);
    Object.entries(attrs).forEach(([k, v]) => { if (v != null) n.setAttribute(k, String(v)); });
    return n;
  };
  const r2 = (v) => Math.round(v * 100) / 100;

  function hash(n) {
    const s = Math.sin(n) * 43758.5453123;
    return s - Math.floor(s);
  }

  function prefersReducedMotion() {
    return Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  function readLS(key, fb) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fb;
    } catch { return fb; }
  }
  function writeLS(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch { /* ignore */ }
  }

  function toast(msg) {
    if (!toastEl) return;
    clearTimeout(toastTimer);
    if (!msg) {
      toastEl.classList.remove('is-on');
      return;
    }
    toastEl.textContent = String(msg);
    toastEl.classList.add('is-on');
    toastTimer = setTimeout(() => toastEl.classList.remove('is-on'), 2400);
  }

  function copyText(txt, msg = '已复制') {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(txt).then(() => toast(msg)).catch(() => fallbackCopy(txt, msg));
    } else {
      fallbackCopy(txt, msg);
    }
  }
  function fallbackCopy(txt, msg) {
    try {
      const ta = document.createElement('textarea');
      ta.value = txt;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.append(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
      toast(msg);
    } catch {
      toast('复制失败，请手动复制');
    }
  }

  function loadAsset(name) {
    return loadScriptOnce(`/${name}?v=${Cat.SITE.version}`);
  }

  function loadScriptOnce(src) {
    if (loadedScripts.has(src)) return loadedScripts.get(src);
    const p = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src;
      s.async = true;
      s.onload = () => resolve();
      s.onerror = () => {
        loadedScripts.delete(src);
        reject(new Error(`加载失败：${src}`));
      };
      document.head.append(s);
    });
    loadedScripts.set(src, p);
    return p;
  }

  /**
   * 细润宣纸纹理（128×128 周期格点值噪声：大纸浆云絮 + 细腻纸齿 + 极短微亮丝 + 微尘点，
   * 四边首尾相接无缝平铺，无长条划痕感；全天候保持暖象牙本色 #f3efe4）。
   */
  function initPaperGrain() {
    try {
      const N = 128;
      const c = document.createElement('canvas');
      c.width = N;
      c.height = N;
      const ctx = c.getContext('2d');
      if (!ctx) return;
      const img = ctx.createImageData(N, N);
      const d = img.data;
      const wrap = (i, p) => ((i % p) + p) % p;
      const lattice = (period, seed) => {
        const step = N / period;
        const at = (i, j) => hash(wrap(i, period) * 57.31 + wrap(j, period) * 311.7 + seed);
        return (x, y) => {
          const gx = x / step;
          const gy = y / step;
          const i = Math.floor(gx);
          const j = Math.floor(gy);
          const fx = gx - i;
          const fy = gy - j;
          const sx = fx * fx * (3 - 2 * fx);
          const sy = fy * fy * (3 - 2 * fy);
          const a = at(i, j);
          const b = at(i + 1, j);
          const e = at(i, j + 1);
          const f = at(i + 1, j + 1);
          return a + (b - a) * sx + (e - a) * sy + (a - b - e + f) * sx * sy;
        };
      };
      const pulp = lattice(4, 1.7);
      const tooth = lattice(32, 9.1);
      for (let y = 0; y < N; y++) {
        for (let x = 0; x < N; x++) {
          const o = (y * N + x) * 4;
          const v = 0.22 * pulp(x, y) + 0.33 * tooth(x, y) + 0.45 * hash(x * 12.9898 + y * 78.233 + 0.5);
          if (v < 0.5) {
            d[o] = 112; d[o + 1] = 92; d[o + 2] = 62;
            d[o + 3] = Math.round((0.5 - v) * 30) * 2;
          } else {
            d[o] = 255; d[o + 1] = 252; d[o + 2] = 241;
            d[o + 3] = Math.round((v - 0.5) * 40) * 2;
          }
        }
      }
      ctx.putImageData(img, 0, 0);
      const tiled = (draw) => {
        for (let ox = -N; ox <= N; ox += N) {
          for (let oy = -N; oy <= N; oy += N) draw(ox, oy);
        }
      };
      ctx.lineCap = 'round';
      for (let k = 0; k < 26; k++) {
        const x = hash(k * 3.17 + 0.3) * N;
        const y = hash(k * 7.41 + 0.9) * N;
        const ang = hash(k * 1.93 + 4.2) * Math.PI;
        const len = 5 + hash(k * 5.11 + 2.6) * 15;
        const bend = (hash(k * 8.7 + 1.1) - 0.5) * 6;
        const dx = Math.cos(ang) * len;
        const dy = Math.sin(ang) * len;
        const light = k % 3 !== 0;
        ctx.strokeStyle = light ? 'rgba(255, 251, 238, .55)' : 'rgba(128, 102, 66, .13)';
        ctx.lineWidth = light ? 0.9 : 0.6;
        tiled((ox, oy) => {
          ctx.beginPath();
          ctx.moveTo(x + ox, y + oy);
          ctx.quadraticCurveTo(x + ox + dx / 2 - (dy / len) * bend, y + oy + dy / 2 + (dx / len) * bend, x + ox + dx, y + oy + dy);
          ctx.stroke();
        });
      }
      for (let k = 0; k < 7; k++) {
        const x = hash(k * 9.37 + 3.3) * N;
        const y = hash(k * 4.13 + 7.7) * N;
        const r = 0.45 + hash(k * 2.71 + 5.5) * 0.5;
        ctx.fillStyle = k % 2 ? 'rgba(122, 92, 54, .20)' : 'rgba(96, 104, 84, .14)';
        tiled((ox, oy) => {
          ctx.beginPath();
          ctx.arc(x + ox, y + oy, r, 0, Math.PI * 2);
          ctx.fill();
        });
      }
      document.documentElement.style.setProperty('--paper-grain', `url("${c.toDataURL('image/png')}")`);
    } catch { /* fallback to CSS SVG noise */ }
  }

  function loadReadingFonts() {
    if (document.querySelector('link[href*="/fonts.css"]')) return;
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = `/fonts.css?v=${Cat.SITE.version}`;
    document.head.append(link);
  }

  // ==================== 统一历史记录（最多保留 300 条） ====================
  function readGlobalHist() {
    const list = readLS(GLOBAL_HIST_KEY, []);
    return Array.isArray(list) ? list.filter((x) => x && typeof x === 'object' && x.testId && x.at) : [];
  }
  function saveGlobalEntry(entry) {
    const list = readGlobalHist().filter((x) => !(x.testId === entry.testId && x.recId === entry.recId));
    list.unshift(entry);
    writeLS(GLOBAL_HIST_KEY, list.slice(0, 300));
    syncHistBadge();
  }
  function historyHref(entry) {
    const base = `#/test/${entry.testId}`;
    const id = History.entryId(entry);
    return id == null ? base : `${base}?rec=${encodeURIComponent(id)}`;
  }
  function clearHistory(testId) {
    History.clear(testId);
    syncHistBadge();
  }
  function latestByTest() {
    const map = {};
    readGlobalHist().forEach((item) => {
      if (!map[item.testId] && Cat.byId[item.testId]) map[item.testId] = item;
    });
    return map;
  }
  function syncHistBadge() {
    const cnt = Object.keys(latestByTest()).length;
    if (histBadgeEl) {
      histBadgeEl.hidden = false;
      histBadgeEl.textContent = `${cnt}/${Cat.TESTS.length}`;
    }
    if (dockBadgeEl) {
      dockBadgeEl.hidden = cnt === 0;
      dockBadgeEl.textContent = cnt > 0 ? String(cnt) : '';
    }
  }
  /** 奉茶入口与「说明」兜底格互斥显隐：底栏始终匀称 5 格 */
  function syncDonateNav() {
    const apply = (on) => {
      document.querySelectorAll('[data-donate-link]').forEach((n) => { n.hidden = !on; });
      document.querySelectorAll('[data-donate-fallback]').forEach((n) => { n.hidden = on; });
    };
    apply(false);
    if (!Feedback || typeof Feedback.getConfig !== 'function') return;
    Feedback.getConfig().then((cfg) => {
      apply(Boolean(cfg && cfg.donate && cfg.donate.enabled));
    }).catch(() => {});
  }

  // ==================== 首页一次性「免费声明 · 防骗提醒」（本机确认后不再打扰） ====================
  let freeNotice = null; // 打开中的弹窗：{ close(ack) }
  let freeNoticePending = false;
  let freeNoticeAckedMem = false; // localStorage 不可用（隐私模式）时，至少本次会话不再重复弹

  function freeNoticeAcked() {
    if (freeNoticeAckedMem) return true;
    const v = readLS(FREE_NOTICE_KEY, null);
    return Boolean(v && v.v === 1);
  }
  function ackFreeNotice() {
    freeNoticeAckedMem = true;
    writeLS(FREE_NOTICE_KEY, { v: 1, at: Date.now() });
  }

  /** 等赞赏配置（最多 FREE_NOTICE_CFG_WAIT_MS 毫秒兜底），确保「奉茶」文案与按钮显隐准确；超时先弹，配置晚到再补显 */
  function maybeShowFreeNotice() {
    if (freeNotice || freeNoticePending || freeNoticeAcked()) return;
    freeNoticePending = true;
    const pCfg = (Feedback && typeof Feedback.getConfig === 'function')
      ? Feedback.getConfig().catch(() => null)
      : Promise.resolve(null);
    const donateOn = (cfg) => Boolean(cfg && cfg.donate && cfg.donate.enabled);
    let timer = 0;
    const timeout = new Promise((resolve) => { timer = setTimeout(() => resolve(undefined), FREE_NOTICE_CFG_WAIT_MS); });
    Promise.race([pCfg, timeout]).then((cfg) => {
      clearTimeout(timer);
      freeNoticePending = false;
      // 等配置期间访客可能已点进单题、名片或奉茶页：只在仍停留首页时弹出
      if (document.body.dataset.view !== 'home' || freeNotice || freeNoticeAcked()) return;
      const api = openFreeNotice(donateOn(cfg));
      if (cfg === undefined) pCfg.then((late) => { if (freeNotice === api) api.setDonate(donateOn(late)); });
    });
  }

  function openFreeNotice(withDonate) {
    const prevFocus = document.activeElement;
    const inertTargets = [mainEl, menubarEl, document.querySelector('.site-foot'), document.getElementById('mobile-dock')].filter(Boolean);
    const docEl = document.documentElement;
    const sbw = Math.max(0, window.innerWidth - docEl.clientWidth);

    const mask = el('div', 'xj-notice-mask');
    const box = el('section', 'xj-notice');
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-modal', 'true');
    box.setAttribute('aria-labelledby', 'xj-notice-title');
    box.setAttribute('aria-describedby', 'xj-notice-body');
    box.tabIndex = -1;

    const head = el('header', 'xj-notice-head');
    const seal = el('span', 'xj-notice-seal', '免');
    seal.setAttribute('aria-hidden', 'true');
    const title = el('h2', 'xj-notice-title', '免费声明 · 防骗提醒');
    title.id = 'xj-notice-title';
    head.append(seal, title);

    const body = el('div', 'xj-notice-body');
    body.id = 'xj-notice-body';
    const p1 = el('p');
    p1.append(
      '本站全部测试与结果长图',
      el('b', null, '完全免费、免登录'),
      '。如果你是通过付费渠道、买链接或代测等方式知道本站的，请立刻',
      el('b', null, '联系商家申请退款'),
      '，切勿花冤枉钱。'
    );
    const p2 = el('p', 'xj-notice-donate', '如果你觉得本站对你有帮助，欢迎到「奉茶」页面随喜打赏作者，感谢你的支持～');
    body.append(p1, p2);

    const acts = el('div', 'xj-notice-acts');
    const goBtn = el('button', 'btn btn-ghost xj-notice-go', '去奉茶页面 →');
    goBtn.type = 'button';
    const okBtn = el('button', 'btn btn-primary xj-notice-ok', '我知道了');
    okBtn.type = 'button';
    acts.append(goBtn, okBtn);

    const foot = el('p', 'xj-notice-foot', '确认后本机不再提示，可随时在「说明」页查看。');
    box.append(head, body, acts, foot);
    mask.append(box);

    const setDonate = (on) => {
      p2.hidden = !on;
      goBtn.hidden = !on;
      acts.classList.toggle('is-single', !on);
    };
    setDonate(withDonate);

    const focusables = () => [goBtn, okBtn].filter((b) => !b.hidden);
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        close(true);
        return;
      }
      if (e.key !== 'Tab') return;
      const list = focusables();
      if (!list.length) return;
      const first = list[0];
      const last = list[list.length - 1];
      const cur = document.activeElement;
      if (e.shiftKey && (cur === first || !box.contains(cur))) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (cur === last || !box.contains(cur))) {
        e.preventDefault();
        first.focus();
      }
    };

    let closed = false;
    function close(ack) {
      if (closed) return;
      closed = true;
      if (ack) ackFreeNotice();
      document.removeEventListener('keydown', onKey, true);
      inertTargets.forEach((n) => { n.inert = false; n.removeAttribute('aria-hidden'); });
      docEl.classList.remove('has-notice');
      docEl.style.removeProperty('--notice-sbw');
      mask.remove();
      if (freeNotice === api) freeNotice = null;
      if (prevFocus && typeof prevFocus.focus === 'function' && prevFocus.isConnected) {
        try { prevFocus.focus({ preventScroll: true }); } catch { /* ignore */ }
      }
    }

    okBtn.addEventListener('click', () => close(true));
    goBtn.addEventListener('click', () => {
      close(true);
      location.hash = '#/support';
    });
    // 只有点在遮罩空白处才关闭；在卡片内拖选文字后松手不误关
    let downOnMask = false;
    mask.addEventListener('pointerdown', (e) => { downOnMask = e.target === mask; });
    mask.addEventListener('click', (e) => {
      if (e.target === mask && downOnMask) close(true);
      downOnMask = false;
    });
    document.addEventListener('keydown', onKey, true);

    const api = { close, setDonate };
    freeNotice = api;
    if (sbw) docEl.style.setProperty('--notice-sbw', `${sbw}px`);
    docEl.classList.add('has-notice');
    inertTargets.forEach((n) => { n.inert = true; n.setAttribute('aria-hidden', 'true'); });
    document.body.append(mask);
    requestAnimationFrame(() => {
      mask.classList.add('is-on');
      try { okBtn.focus({ preventScroll: true }); } catch { okBtn.focus(); }
    });
    return api;
  }

  // ==================== 刚测完：点亮标记（情绪自评卷与不落盘量表一律不标记、不庆祝） ====================
  function takeJustLit() {
    try {
      const id = sessionStorage.getItem(JUST_LIT_KEY);
      if (id) sessionStorage.removeItem(JUST_LIT_KEY);
      const t = id ? Cat.byId[id] : null;
      return t && !t.wellbeing && !t.ephemeralDefault ? id : null;
    } catch { return null; }
  }
  function noteResult(tMeta, res, wasNew) {
    const n = Object.keys(latestByTest()).length;
    freshLit = { testId: tMeta.id, recId: String(res && res.id), n, isNew: Boolean(wasNew) };
    if (wasNew && !tMeta.wellbeing && tMeta.cat !== 'wellbeing' && !tMeta.ephemeralDefault) {
      try { sessionStorage.setItem(JUST_LIT_KEY, tMeta.id); } catch { /* ignore */ }
    }
  }
  /** 结果页顶部朱砂盖印「已点亮第 n 枚」（由两个引擎在结果页顶部调用） */
  function makeResultLead(tMeta) {
    return (slot, res) => {
      if (!slot || !res || tMeta.wellbeing || tMeta.cat === 'wellbeing' || tMeta.ephemeralDefault) return;
      const fresh = (freshLit && freshLit.testId === tMeta.id && freshLit.recId === String(res.id)) ? freshLit : null;
      if (fresh) freshLit = null;
      const latest = latestByTest();
      if (!latest[tMeta.id]) return;
      const total = Cat.TESTS.length;
      const n = Object.keys(latest).length;
      const vol = Cat.catById[tMeta.cat];
      const isNewLit = Boolean(fresh && fresh.isNew);
      const box = el('div', `xj-lit${isNewLit ? ' is-fresh' : ''}`);
      const seal = el('span', 'xj-lit-seal', '已');
      seal.setAttribute('aria-hidden', 'true');
      const copy = el('div', 'xj-lit-copy');
      copy.append(
        el('strong', 'xj-lit-title', isNewLit ? `已点亮第 ${fresh.n} 枚` : `已点亮 · ${n} / ${total}`),
        el('span', 'xj-lit-sub', isNewLit
          ? `${vol ? `${vol.no}卷「${vol.name}」` : '这一卷'}又亮了一格 · ${ATLAS_NAME} ${fresh.n} / ${total}`
          : `这一套已收进你的心镜名片 · ${ATLAS_NAME} ${n} / ${total}`)
      );
      const go = el('a', 'xj-lit-go', '看我的名片 →');
      go.href = '#/history';
      box.append(seal, copy, go);
      slot.append(box);
    };
  }

  // ==================== 随手一测（随机池排除隐私 / 情绪自查卷） ====================
  function pickRandomTest() {
    const doneMap = latestByTest();
    const todo = Cat.TESTS.filter((t) => !doneMap[t.id] && !t.wellbeing);
    const pool = todo.length ? todo : Cat.TESTS.filter((t) => !t.wellbeing);
    const chosen = pool[Math.floor(Math.random() * pool.length)];
    location.hash = `#/test/${chosen.id}`;
    toast(`挑了一套：${chosen.name}`);
  }
  document.getElementById('rand-btn')?.addEventListener('click', pickRandomTest);
  document.getElementById('dock-rand')?.addEventListener('click', pickRandomTest);

  function scrollToCatalog() {
    const anchor = document.getElementById('catalog-anchor');
    if (anchor) anchor.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' });
  }

  // 已在当前页时再次点「首页 / 全部」：不重渲染，只回到对应位置
  document.addEventListener('click', (e) => {
    const a = e.target && e.target.closest ? e.target.closest('a[href="#/"], a[href="#/all"]') : null;
    if (!a || e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.button > 0) return;
    const want = a.getAttribute('href');
    const cur = location.hash || '#/';
    if (want !== (cur === '#' ? '#/' : cur)) return;
    e.preventDefault();
    if (want === '#/all') scrollToCatalog();
    else window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
  });

  // 顶栏滚动加深细线
  const onScrollChrome = () => {
    if (menubarEl) menubarEl.classList.toggle('is-solid', window.scrollY > 8);
  };
  window.addEventListener('scroll', onScrollChrome, { passive: true });

  // 手机端输入框聚焦（软键盘弹出）时收起底栏，免得被键盘顶起来
  const TYPEABLE = 'input:not([type="checkbox"]):not([type="radio"]):not([type="button"]):not([type="submit"]):not([type="reset"]):not([type="range"]):not([type="hidden"]), textarea, select';
  let kbTimer = 0;
  function syncKeyboardState() {
    clearTimeout(kbTimer);
    kbTimer = setTimeout(() => {
      const a = document.activeElement;
      const on = Boolean(narrowMQ && narrowMQ.matches && a && a.matches && a.matches(TYPEABLE));
      document.body.classList.toggle('kb-open', on);
    }, 120);
  }
  document.addEventListener('focusin', syncKeyboardState);
  document.addEventListener('focusout', syncKeyboardState);
  if (narrowMQ && narrowMQ.addEventListener) narrowMQ.addEventListener('change', syncKeyboardState);

  // 首页快捷按 / 或 Cmd/Ctrl+K 聚焦搜索框
  window.addEventListener('keydown', (e) => {
    if (document.body.dataset.view !== 'home' || freeNotice) return;
    const tag = document.activeElement?.tagName;
    const isInput = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
    if ((e.key === '/' && !isInput && !e.ctrlKey && !e.metaKey) || ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k')) {
      const inp = document.getElementById('xj-home-search');
      if (inp) {
        e.preventDefault();
        inp.focus();
      }
    }
  });

  // ==================== 路由解析 ====================
  function parseRoute() {
    const raw = (location.hash || '#/').replace(/^#/, '');
    const [pathPart, queryPart] = raw.split('?');
    const path = pathPart.startsWith('/') ? pathPart : `/${pathPart}`;
    const params = new URLSearchParams(queryPart || '');
    if (path === '/' || path === '') return { name: 'home', cat: 'all', jump: false, params };
    if (path === '/all' || path === '/all/') return { name: 'home', cat: 'all', jump: true, params };
    const catM = path.match(/^\/cat\/([a-z]+)\/?$/);
    if (catM && Cat.catById[catM[1]]) return { name: 'home', cat: catM[1], jump: true, params };
    const testM = path.match(/^\/test\/([a-z0-9_-]+)\/?$/);
    if (testM && Cat.byId[testM[1]]) return { name: 'test', id: testM[1], params };
    if (path === '/history' || path === '/profile') return { name: 'history', params };
    if (path === '/about') return { name: 'about', params };
    if (path === '/support' || path === '/donate') return { name: 'support', params };
    return { name: 'home', cat: 'all', jump: false, params };
  }

  function navKeyOf(route) {
    if (route.name === 'home') return route.jump ? 'all' : 'home';
    if (route.name === 'history' || route.name === 'about' || route.name === 'support') return route.name;
    return '';
  }

  function updateNavActive(route) {
    const key = navKeyOf(route);
    document.querySelectorAll('[data-nav]').forEach((a) => {
      const active = Boolean(key) && a.dataset.nav === key;
      a.classList.toggle('is-active', active);
      if (active) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });
  }

  function setPageMeta(title, desc) {
    document.title = title ? `${title} · ${Cat.SITE.name}` : `${Cat.SITE.name} · ${Cat.SITE.subtitle}`;
    const metaDesc = document.querySelector('meta[name="description"]');
    if (metaDesc && desc) metaDesc.setAttribute('content', desc);
  }

  function buildRelatedStrip(currentId) {
    const cur = Cat.byId[currentId];
    if (!cur || !Array.isArray(cur.related) || !cur.related.length) return null;
    const doneMap = latestByTest();
    const sec = el('section', 'xj-related');
    sec.append(el('h3', 'card-title', '测完这个，还可以试试'));
    const grid = el('div', 'xj-rel-grid');
    cur.related.map((id) => Cat.byId[id]).filter(Boolean).forEach((t) => {
      const a = el('a', 'xj-rel-card');
      a.href = `#/test/${t.id}`;
      const head = el('div', 'xj-rel-top');
      head.append(el('span', 'xj-rel-badge', `${t.badge} · ${t.time}`));
      if (doneMap[t.id]) head.append(el('span', 'xj-rel-done', `已测 · ${doneMap[t.id].code}`));
      a.append(
        head,
        el('strong', 'xj-rel-name', t.name),
        el('span', 'xj-rel-sub', t.desc)
      );
      grid.append(a);
    });
    sec.append(grid);
    return sec;
  }

  // ==================== 心镜图谱（SVG：每套一枚径向刻度，按卷分段；≤ 24 套时改为分段弧环） ====================
  function buildAtlasSvg(doneMap, justId, onHover, onLeave) {
    const W = 220;
    const C = W / 2;
    const R1 = 63;
    const R2 = 81;
    const RD = 87.5;
    const RL = 100.5;
    const total = Cat.TESTS.length;
    const sparse = total <= 24;
    const GAP = sparse ? Math.max(0.25, Math.min(2, total / Math.max(1, VOLS.length) / 4)) : 2;
    const RM = (R1 + R2) / 2;
    const n = Object.keys(doneMap).length;
    const svg = svgEl('svg', { class: `xj-atlas-svg${sparse ? ' is-sparse' : ''}`, viewBox: `0 0 ${W} ${W}`, role: 'group', 'aria-label': `${ATLAS_NAME}：已点亮 ${n} / ${total}` });
    const arcPath = (a0, a1) => {
      const large = a1 - a0 > Math.PI ? 1 : 0;
      return `M ${r2(C + RM * Math.cos(a0))} ${r2(C + RM * Math.sin(a0))} A ${RM} ${RM} 0 ${large} 1 ${r2(C + RM * Math.cos(a1))} ${r2(C + RM * Math.sin(a1))}`;
    };
    svg.append(svgEl('circle', { class: 'xj-atlas-ring', cx: C, cy: C, r: R1 - 7 }));
    svg.append(svgEl('circle', { class: 'xj-atlas-ring is-outer', cx: C, cy: C, r: RD + 4.5 }));

    const ticks = svgEl('g', { class: 'xj-atlas-ticks' });
    const labels = svgEl('g', { class: 'xj-atlas-vols', 'aria-hidden': 'true' });
    const slots = total + VOLS.length * GAP;
    const step = (Math.PI * 2) / slots;
    let k = GAP / 2;
    VOLS.forEach((v) => {
      const color = volColor(v.id);
      const list = Cat.TESTS.filter((t) => t.cat === v.id);
      const startK = k;
      list.forEach((t) => {
        const ang = -Math.PI / 2 + (k + 0.5) * step;
        const cs = Math.cos(ang);
        const sn = Math.sin(ang);
        const lit = Boolean(doneMap[t.id]);
        const g = svgEl('g', { class: `xj-tick${lit ? ' is-lit' : ''}${t.id === justId ? ' is-just' : ''}`, 'data-id': t.id });
        g.style.setProperty('--vol', color);
        if (sparse) {
          const a0 = -Math.PI / 2 + (k + 0.04) * step;
          const a1 = -Math.PI / 2 + (k + 0.96) * step;
          const d = arcPath(a0, a1);
          g.append(svgEl('path', { class: 'xj-tick-hit is-arc', d }));
          g.append(svgEl('path', { class: 'xj-tick-line is-arc', d }));
        } else {
          const seg = { x1: r2(C + R1 * cs), y1: r2(C + R1 * sn), x2: r2(C + R2 * cs), y2: r2(C + R2 * sn) };
          g.append(svgEl('line', { class: 'xj-tick-hit', ...seg }));
          g.append(svgEl('line', { class: 'xj-tick-line', ...seg }));
        }
        if (lit) g.append(svgEl('circle', { class: 'xj-tick-dot', cx: r2(C + RD * cs), cy: r2(C + RD * sn), r: 1.9 }));
        const tt = svgEl('title');
        tt.textContent = `${v.no} · ${t.name} · ${lit ? '已点亮' : '未测，点一下开测'}`;
        g.append(tt);
        g.addEventListener('click', () => { location.hash = `#/test/${t.id}`; });
        g.addEventListener('pointerenter', () => onHover(t, v, lit));
        ticks.append(g);
        k += 1;
      });
      const mid = -Math.PI / 2 + ((startK + k) / 2) * step;
      const lb = svgEl('text', { class: 'xj-atlas-vol', x: r2(C + RL * Math.cos(mid)), y: r2(C + RL * Math.sin(mid)), 'text-anchor': 'middle', 'dominant-baseline': 'central' });
      lb.style.fill = color;
      lb.textContent = v.no;
      labels.append(lb);
      k += GAP;
    });
    ticks.addEventListener('pointerleave', onLeave);
    svg.append(ticks, labels);

    const core = svgEl('a', { class: 'xj-atlas-core', href: '#/history', 'aria-label': `已点亮 ${n} / ${total}，看我的名片` });
    core.append(svgEl('circle', { class: 'xj-atlas-core-bg', cx: C, cy: C, r: R1 - 11 }));
    const num = svgEl('text', { class: 'xj-atlas-n', x: C, y: C - 3, 'text-anchor': 'middle' });
    const nSpan = svgEl('tspan', { class: 'xj-atlas-n-big' });
    nSpan.textContent = String(n);
    const tSpan = svgEl('tspan', { class: 'xj-atlas-n-tot', dx: 2 });
    tSpan.textContent = `/ ${total}`;
    num.append(nSpan, tSpan);
    const lbl = svgEl('text', { class: 'xj-atlas-lbl', x: C, y: C + 17, 'text-anchor': 'middle' });
    lbl.textContent = '已点亮';
    core.append(num, lbl);
    svg.append(core);
    return svg;
  }

  function buildAtlasCard(doneMap, justId) {
    const total = Cat.TESTS.length;
    const n = Object.keys(doneMap).length;
    const volsLit = VOLS.filter((v) => Cat.TESTS.some((t) => t.cat === v.id && doneMap[t.id])).length;
    const card = el('section', 'xj-atlas-card');
    card.setAttribute('aria-label', ATLAS_NAME);

    const head = el('header', 'xj-atlas-head');
    head.append(el('h2', 'xj-atlas-k', ATLAS_NAME), el('span', 'xj-atlas-en', 'XINJING · ATLAS'));

    const hint = el('p', 'xj-atlas-hint');
    hint.setAttribute('aria-live', 'polite');
    const idleHint = () => {
      hint.classList.toggle('is-idle-tip', n > 0);
      hint.textContent = n === 0 ? '做完第一套，这里会亮起第一枚' : '悬停刻度看套名，点一下直接开测';
    };
    idleHint();

    const fig = el('figure', 'xj-atlas-figure');
    fig.append(buildAtlasSvg(
      doneMap,
      justId,
      (t, v, lit) => {
        hint.classList.remove('is-idle-tip');
        hint.textContent = `${v.no}卷 · ${t.name} · ${lit ? `已点亮（${doneMap[t.id].code || '已测'}）` : '未测，点一下开测'}`;
      },
      idleHint
    ));

    const side = el('div', 'xj-atlas-side');
    const stat = el('p', 'xj-atlas-stat');
    stat.append(el('b', null, String(volsLit)), ` / ${VOLS.length} 卷已点亮 · 共 ${n} / ${total} 套`);
    const cta = el('a', 'xj-atlas-cta');
    cta.href = '#/history';
    cta.append(el('span', 'is-wide', '生成我的名片 →'), el('span', 'is-narrow', '看我的名片 →'));
    side.append(head, stat, hint, cta);
    card.append(fig, side);
    return card;
  }

  // ==================== 今日一测横卷（随机池同样排除情绪自评卷） ====================
  function buildDailyCard(doneMap) {
    const card = el('section', 'xj-daily-card');
    card.setAttribute('aria-label', '今日一测');
    const head = el('div', 'xj-daily-head');
    const now = new Date();
    head.append(el('h2', 'xj-daily-k', '今日一测'), el('span', 'xj-daily-date', `${now.getMonth() + 1} 月 ${now.getDate()} 日`));

    const body = el('div', 'xj-daily-body');
    const acts = el('div', 'xj-daily-acts');
    const go = el('a', 'btn btn-primary xj-daily-go', '开始');
    const swap = el('button', 'btn btn-ghost xj-daily-swap', '换一套 ↻');
    swap.type = 'button';
    acts.append(go, swap);

    // 招牌横栏已单独展示的测试，今日一测尽量避开（池子只剩它时除外）
    const bannerId = (pickFeatured() || {}).id || '';
    const fill = () => {
      let t = Cat.getDailyTest(dailyOffset);
      if (t && t.id === bannerId && Cat.TESTS.filter((x) => !x.wellbeing).length > 1) {
        dailyOffset += 1;
        t = Cat.getDailyTest(dailyOffset);
      }
      if (!t || t.wellbeing) t = Cat.TESTS.find((x) => !x.wellbeing && x.id !== bannerId) || Cat.TESTS.find((x) => !x.wellbeing) || Cat.TESTS[0];
      if (!t) return;
      const vol = Cat.catById[t.cat];
      body.textContent = '';
      const mark = el('span', 'xj-daily-mark', vol ? vol.no : '');
      mark.style.setProperty('--vol', volColor(t.cat));
      mark.setAttribute('aria-hidden', 'true');
      const copy = el('div', 'xj-daily-copy');
      copy.append(
        el('h3', 'xj-daily-title', t.name),
        el('p', 'xj-daily-desc', t.desc),
        el('p', 'xj-daily-meta', `${t.badge} · 约 ${t.time}${vol ? ` · ${vol.no}卷 ${vol.name}` : ''}${doneMap[t.id] ? ' · 已测' : ''}`)
      );
      body.append(mark, copy);
      go.href = `#/test/${t.id}`;
      go.setAttribute('aria-label', `开始：${t.name}`);
    };
    fill();

    let swapping = false;
    swap.addEventListener('click', () => {
      if (swapping) return;
      dailyOffset += 1;
      if (prefersReducedMotion()) { fill(); return; }
      swapping = true;
      body.classList.add('is-fading');
      setTimeout(() => {
        swapping = false;
        if (!body.isConnected) return;
        fill();
        body.classList.remove('is-fading');
      }, 200);
    });

    card.append(head, body, acts);
    return card;
  }

  // ==================== 招牌通栏（通用）：目录有 MBTI 引擎测试时沿用 MBTI 样式，否则取首个 featured / 多档测试 ====================
  function pickFeatured() {
    const pool = Cat.TESTS.filter((t) => !t.wellbeing);
    const mbti = Cat.byId.mbti;
    if (mbti && mbti.mode === 'mbti') return mbti;
    return pool.find((t) => t.featured)
      || pool.find((t) => Array.isArray(t.tiers) && t.tiers.length > 1)
      || pool[0]
      || null;
  }

  function buildFeaturedBanner(doneMap) {
    const t = pickFeatured();
    if (!t) return null;
    if (t.mode === 'mbti') return buildMbtiBanner(doneMap, t);
    const tiers = (Array.isArray(t.tiers) && t.tiers.length ? t.tiers : [t.qMax]).map(Number).filter((x) => x > 0);
    const first = tiers[0] || t.qMax;
    const vol = Cat.catById[t.cat];
    const sec = el('section', 'xj-mbti-banner xj-feat-banner');
    sec.setAttribute('aria-label', `招牌测试：${t.name}`);
    const mark = el('span', 'xj-mbti-mark xj-feat-mark', String(t.shortName || t.name).slice(0, 4));
    mark.setAttribute('aria-hidden', 'true');
    mark.style.setProperty('--vol', volColor(t.cat));
    const copy = el('div', 'xj-mbti-copy');
    const more = tiers.slice(1);
    copy.append(
      el('p', 'xj-mbti-k', `招牌示例 · ${vol ? `${vol.no}卷 ${vol.name}` : '精选'}`),
      el('h2', 'xj-mbti-title', t.name),
      el('p', 'xj-mbti-desc', more.length
        ? `${first} 题速测约 ${Math.max(1, Math.round((first * 3.6) / 60))} 分钟，想更准随时补到 ${more.join(' / ')} 题，已答的不用重做。`
        : `共 ${first} 题，约 ${t.time}。${t.desc}`)
    );
    const done = doneMap[t.id];
    if (done) {
      const p = el('p', 'xj-mbti-done');
      const a = el('a', null, `上次结果 ${done.code || done.headline || '已测'} · 重看 →`);
      a.href = historyHref(done);
      p.append(a);
      copy.append(p);
    }
    const acts = el('div', 'xj-mbti-acts');
    const go = el('a', 'btn btn-primary', more.length ? `${first} 题速测 →` : '开始测试 →');
    go.href = more.length ? `#/test/${t.id}?tier=${first}` : `#/test/${t.id}`;
    acts.append(go);
    if (more.length) {
      const tierWord = tiers.length === 2 ? '双' : (['', '一', '二', '三', '四', '五', '六'][tiers.length] || String(tiers.length));
      const moreBtn = el('a', 'btn btn-ghost', `看${tierWord}档题量`);
      moreBtn.href = `#/test/${t.id}`;
      acts.append(moreBtn);
    }
    sec.append(mark, copy, acts);
    return sec;
  }

  // MBTI 独立引擎（frontend/engine/mbti.js + 自备题库 /engine/mbti-data.js）专用招牌样式
  function buildMbtiBanner(doneMap, t) {
    const sec = el('section', 'xj-mbti-banner');
    sec.setAttribute('aria-label', 'MBTI 招牌测试');
    const mark = el('span', 'xj-mbti-mark', 'MBTI');
    mark.setAttribute('aria-hidden', 'true');
    const copy = el('div', 'xj-mbti-copy');
    copy.append(
      el('p', 'xj-mbti-k', '招牌 · 壹卷 经典人格'),
      el('h2', 'xj-mbti-title', t.name),
      el('p', 'xj-mbti-desc', '60 题速测约 3–4 分钟，想更准随时补到 100 / 150 / 200 题，已答的不用重做。')
    );
    const done = doneMap.mbti;
    if (done) {
      const p = el('p', 'xj-mbti-done');
      const a = el('a', null, `上次结果 ${done.code} · 重看 →`);
      a.href = historyHref(done);
      p.append(a);
      copy.append(p);
    }
    const acts = el('div', 'xj-mbti-acts');
    const go = el('a', 'btn btn-primary', '60 题速测 →');
    go.href = '#/test/mbti?tier=60';
    const more = el('a', 'btn btn-ghost', '看四档题量');
    more.href = '#/test/mbti';
    acts.append(go, more);
    sec.append(mark, copy, acts);
    return sec;
  }

  function searchIcon() {
    const s = svgEl('svg', { class: 'xj-search-ico', viewBox: '0 0 16 16', width: 15, height: 15, 'aria-hidden': 'true' });
    s.append(
      svgEl('circle', { cx: 7, cy: 7, r: 4.8, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.4 }),
      svgEl('path', { d: 'M10.8 10.8 14 14', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.4, 'stroke-linecap': 'round' })
    );
    return s;
  }

  // ==================== 视图：首页（首屏 7:5 · 图谱 · 招牌 · 分卷宫格 · 工具条 · 分卷书目） ====================
  function renderHome(initialCat, jump) {
    document.body.dataset.view = 'home';
    let activeCat = Cat.catById[initialCat] ? initialCat : 'all';

    const syncMeta = () => {
      const cm = Cat.catById[activeCat] || Cat.catById.all;
      setPageMeta(
        activeCat === 'all' ? '' : `${cm.name}小测`,
        activeCat === 'all'
          ? `${Cat.SITE.name}收录 ${Cat.TESTS.length} 套免费自测，题目简单好懂，不用登录，答案只存本机。`
          : `${cm.name}：${cm.desc}`
      );
    };
    syncMeta();

    const doneMap = latestByTest();
    const draft = History.latestDraft(Cat.byId);
    const justId = takeJustLit();
    const volStat = (id) => {
      const list = Cat.TESTS.filter((t) => t.cat === id);
      return { lit: list.filter((t) => doneMap[t.id]).length, total: list.length };
    };
    const rankOf = (t) => (t.featured ? 0 : (t.hot ? 100 : 200));
    const byRank = (a, b) => (rankOf(a) - rankOf(b)) || (Cat.TESTS.indexOf(a) - Cat.TESTS.indexOf(b));

    const page = el('div', 'xj-home');

    // -------- ① 首屏：左栏标语 + 卖点 + 草稿 + 今日一测；右栏心镜图谱 --------
    const hero = el('section', 'xj-home-hero');
    const copy = el('div', 'xj-home-copy');
    copy.append(
      el('p', 'xj-eyebrow', `XINJING · ${VOLS.length} 卷 ${Cat.TESTS.length} 测`),
      el('h1', 'xj-home-title', `${Cat.SITE.name} · ${Cat.SITE.subtitle}`)
    );
    const points = el('ul', 'xj-points');
    [
      '短版约 2 分钟，喜欢再接着补答，已答的不用重做',
      '不用登录，答案只存在你自己的手机或电脑里',
      `${Cat.TESTS.length} 套、${Cat.totalQuestions.toLocaleString()} 道题，做完马上看结果、存长图`,
    ].forEach((txt) => points.append(el('li', null, txt)));
    copy.append(points);

    if (draft) {
      const dm = Cat.byId[draft.testId];
      const dBar = el('a', 'xj-draft-strip');
      dBar.href = `#/test/${dm.id}?resume=${draft.count}`;
      dBar.append(
        el('span', 'xj-draft-dot'),
        el('span', 'xj-draft-txt', `上次还没答完：${dm.name}（已答 ${draft.done} / ${draft.count} 题）`),
        el('span', 'xj-draft-go', '接着答 →')
      );
      copy.append(dBar);
    }
    copy.append(buildDailyCard(doneMap));
    hero.append(copy, buildAtlasCard(doneMap, justId));
    page.append(hero);

    // -------- ② 招牌横栏 --------
    const banner = buildFeaturedBanner(doneMap);
    if (banner) page.append(banner);

    // -------- ③ 分卷宫格（手机端：9 卷 3×3，4 卷 2×2） --------
    const volGrid = el('nav', 'xj-vol-grid');
    volGrid.dataset.cols = String(VOLS.length === 4 || VOLS.length === 2 ? 2 : 3);
    volGrid.setAttribute('aria-label', `${VOLS.length} 卷分类`);
    VOLS.forEach((v) => {
      const st = volStat(v.id);
      const b = el('button', 'xj-vol-cell');
      b.type = 'button';
      b.dataset.cat = v.id;
      b.style.setProperty('--vol', volColor(v.id));
      b.setAttribute('aria-label', `${v.no}卷 ${v.name}，已亮 ${st.lit} / ${st.total}`);
      b.append(
        el('span', 'xj-vol-cell-no', v.no),
        el('span', 'xj-vol-cell-name', v.name),
        el('span', 'xj-vol-cell-lit', `已亮 ${st.lit}/${st.total}`)
      );
      b.addEventListener('click', () => selectCat(v.id, true));
      volGrid.append(b);
    });
    page.append(volGrid);

    // -------- ④ 工具条：卷签 + 快捷筛选 + 搜索 --------
    const toolbar = el('div', 'xj-toolbar');
    toolbar.id = 'catalog-anchor';
    const volTabs = el('div', 'xj-vol-tabs');
    volTabs.setAttribute('role', 'group');
    volTabs.setAttribute('aria-label', '按卷浏览');
    const allTab = el('button', 'xj-vtab', '全部');
    allTab.type = 'button';
    allTab.dataset.cat = 'all';
    allTab.addEventListener('click', () => selectCat('all', false));
    volTabs.append(allTab);
    VOLS.forEach((v) => {
      const b = el('button', 'xj-vtab');
      b.type = 'button';
      b.dataset.cat = v.id;
      b.style.setProperty('--vol', volColor(v.id));
      b.title = `${v.no}卷 · ${v.name}`;
      b.append(el('span', 'xj-vtab-no', v.no), el('span', 'xj-vtab-name', v.name));
      b.addEventListener('click', () => selectCat(activeCat === v.id ? 'all' : v.id, false));
      volTabs.append(b);
    });

    const filterRow = el('div', 'xj-filterbar');
    const chips = el('div', 'xj-chips');
    chips.setAttribute('role', 'group');
    chips.setAttribute('aria-label', '快捷筛选');
    const MODES = [['all', '全部'], ['hot', '热门'], ['quick', '快测'], ['tiered', '可补测'], ['todo', '未测'], ['done', '已测']];
    MODES.forEach(([k, label]) => {
      const b = el('button', 'xj-chip', label);
      b.type = 'button';
      b.dataset.mode = k;
      b.addEventListener('click', () => {
        if (k === 'all') {
          onlyMode = 'all';
          syncChips();
          if (activeCat !== 'all') selectCat('all', false);
          else renderList();
          return;
        }
        onlyMode = onlyMode === k ? 'all' : k;
        syncChips();
        renderList();
      });
      chips.append(b);
    });

    const searchWrap = el('label', 'xj-searchbar');
    const sInput = el('input', 'xj-searchbar-input');
    sInput.id = 'xj-home-search';
    sInput.type = 'search';
    const sampleWords = Cat.TESTS.filter((t) => !t.wellbeing).slice(0, 3).map((t) => t.shortName || t.name);
    sInput.placeholder = sampleWords.length ? `搜测试：${sampleWords.join('、')}…` : '搜测试…';
    sInput.setAttribute('aria-label', '搜索测试');
    sInput.setAttribute('enterkeyhint', 'search');
    sInput.value = searchQuery;
    const kbd = el('kbd', 'xj-search-kbd', '/');
    kbd.hidden = !!searchQuery;
    sInput.addEventListener('input', () => {
      searchQuery = sInput.value.trim();
      kbd.hidden = !!searchQuery;
      renderList();
    });
    sInput.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && searchQuery) {
        searchQuery = '';
        sInput.value = '';
        kbd.hidden = false;
        renderList();
      } else if (e.key === 'Enter') {
        sInput.blur();
      }
    });
    searchWrap.append(searchIcon(), sInput, kbd);
    filterRow.append(chips, searchWrap);

    const statusRow = el('div', 'xj-grid-status');
    statusRow.setAttribute('aria-live', 'polite');
    toolbar.append(volTabs, filterRow, statusRow);
    page.append(toolbar);

    // -------- ⑤ 分卷书目 --------
    const listHost = el('div', 'xj-vol-list');
    page.append(listHost);

    function syncChips() {
      chips.querySelectorAll('.xj-chip').forEach((n) => {
        const on = n.dataset.mode === 'all' ? (onlyMode === 'all' && activeCat === 'all') : n.dataset.mode === onlyMode;
        n.classList.toggle('is-on', on);
        n.setAttribute('aria-pressed', String(on));
      });
    }
    function syncCatUi() {
      volTabs.querySelectorAll('.xj-vtab').forEach((n) => {
        const on = n.dataset.cat === activeCat;
        n.classList.toggle('is-active', on);
        n.setAttribute('aria-pressed', String(on));
      });
      volGrid.querySelectorAll('.xj-vol-cell').forEach((n) => {
        const on = n.dataset.cat === activeCat;
        n.classList.toggle('is-active', on);
        n.setAttribute('aria-pressed', String(on));
      });
      syncChips();
    }
    function selectCat(id, doScroll) {
      const next = Cat.catById[id] ? id : 'all';
      if (next !== activeCat) {
        activeCat = next;
        const want = activeCat === 'all' ? '#/all' : `#/cat/${activeCat}`;
        if (location.hash !== want) {
          try { history.replaceState(null, '', want); } catch { /* ignore */ }
        }
        updateNavActive(parseRoute());
        syncMeta();
      }
      syncCatUi();
      renderList();
      if (doScroll) scrollToCatalog();
    }
    function resetAll() {
      searchQuery = '';
      sInput.value = '';
      kbd.hidden = false;
      onlyMode = 'all';
      if (activeCat !== 'all') selectCat('all', false);
      else { syncCatUi(); renderList(); }
    }

    function makeCard(t) {
      const done = doneMap[t.id];
      const vol = Cat.catById[t.cat];
      const card = el('a', `xj-tile${done ? ' is-done' : ''}`);
      card.href = `#/test/${t.id}`;
      card.style.setProperty('--vol', volColor(t.cat));
      if (done) card.title = `上次结果：${done.code || done.headline || '已测'}`;
      const head = el('div', 'xj-tile-head');
      const mark = el('span', `xj-tile-mark${done ? ' is-done' : ''}`, done ? '已' : (vol ? vol.no : ''));
      mark.setAttribute('aria-hidden', 'true');
      head.append(mark, el('h3', 'xj-tile-title', t.name));
      const foot = el('div', 'xj-tile-foot');
      foot.append(el('span', 'xj-tile-meta', `${t.badge} · 约 ${t.time}`));
      if (done) foot.append(el('span', 'xj-tile-pill is-done', '已测'));
      else if (t.tierGrade === 'S' || t.tierGrade === 'A') foot.append(el('span', 'xj-tile-pill', '可补测'));
      card.append(head, el('p', 'xj-tile-desc', t.desc), foot);
      return card;
    }

    function buildVolHead(v, showAllBtn) {
      const st = volStat(v.id);
      const head = el('header', 'xj-vol-head');
      const no = el('span', 'xj-vol-no', v.no);
      no.setAttribute('aria-hidden', 'true');
      const titles = el('div', 'xj-vol-titles');
      titles.append(el('h2', 'xj-vol-name', v.name), el('p', 'xj-vol-quote', v.desc));
      const side = el('div', 'xj-vol-side');
      side.append(el('span', 'xj-vol-lit', `${st.lit}/${st.total} 已亮`));
      if (showAllBtn) {
        const b = el('button', 'xj-vol-all', '本卷全部 →');
        b.type = 'button';
        b.addEventListener('click', () => selectCat(v.id, true));
        side.append(b);
      }
      head.append(no, titles, side);
      return head;
    }

    function renderList() {
      listHost.textContent = '';
      statusRow.textContent = '';
      const q = searchQuery.toLowerCase();
      const match = (t) => {
        if (onlyMode === 'hot' && !t.hot) return false;
        if (onlyMode === 'quick' && t.qMax > 18) return false;
        if (onlyMode === 'tiered' && t.tierGrade !== 'S' && t.tierGrade !== 'A') return false;
        if (onlyMode === 'todo' && doneMap[t.id]) return false;
        if (onlyMode === 'done' && !doneMap[t.id]) return false;
        if (q) {
          const hay = `${t.name} ${t.shortName} ${t.en} ${t.desc} ${t.tags.join(' ')} ${Cat.catById[t.cat]?.name || ''}`.toLowerCase();
          return hay.includes(q);
        }
        return true;
      };
      const isDefault = activeCat === 'all' && onlyMode === 'all' && !q;
      const preview = isDefault && !showAllHome && !SMALL_CATALOG;
      let total = 0;

      VOLS.filter((v) => activeCat === 'all' || v.id === activeCat).forEach((v) => {
        let list = Cat.TESTS.filter((t) => t.cat === v.id && match(t));
        if (!list.length) return;
        total += list.length;
        if (isDefault) list = [...list].sort(byRank);
        const sec = el('section', `xj-vol${preview ? ' is-preview' : ''}`);
        sec.dataset.cat = v.id;
        sec.style.setProperty('--vol', volColor(v.id));
        sec.append(buildVolHead(v, activeCat !== v.id));
        const grid = el('div', 'xj-cards');
        (preview ? list.slice(0, PREVIEW_PER_VOL) : list).forEach((t) => grid.append(makeCard(t)));
        sec.append(grid);
        listHost.append(sec);
      });

      if (!total) {
        const empty = el('div', 'xj-empty');
        empty.append(el('p', null, onlyMode === 'done' ? '你还没有测过这一类，挑一套开始吧。' : '没找到相关的测试，换个词试试。'));
        const reset = el('button', 'btn btn-ghost btn-sm', '看全部测试');
        reset.type = 'button';
        reset.addEventListener('click', resetAll);
        empty.append(reset);
        listHost.append(empty);
        return;
      }

      if (isDefault && SMALL_CATALOG) {
        statusRow.append(el('span', 'xj-status-txt', `${VOLS.length} 卷全部 · 共 ${total} 套`));
      } else if (isDefault) {
        statusRow.append(el('span', 'xj-status-txt', showAllHome ? `${VOLS.length} 卷全部 ${total} 套` : `每卷精选 · 共 ${total} 套`));
        const moreWrap = el('div', 'xj-more-wrap');
        const moreBtn = el('button', showAllHome ? 'btn btn-ghost' : 'btn btn-primary xj-more-btn', showAllHome ? '收起，只看每卷精选' : `展开全部 ${Cat.TESTS.length} 套`);
        moreBtn.type = 'button';
        moreBtn.addEventListener('click', () => {
          showAllHome = !showAllHome;
          renderList();
          if (!showAllHome) scrollToCatalog();
        });
        moreWrap.append(moreBtn);
        listHost.append(moreWrap);
      } else {
        const cm = Cat.catById[activeCat];
        const modeName = { hot: '热门', quick: '快测', tiered: '可补测', todo: '未测', done: '已测' }[onlyMode] || '';
        const lbl = [activeCat !== 'all' && cm ? `${cm.no}卷 · ${cm.name}` : '', modeName, q ? `「${searchQuery}」` : ''].filter(Boolean).join(' · ');
        statusRow.append(el('span', 'xj-status-txt', `${lbl}（共 ${total} 套）`));
        const clr = el('button', 'xj-status-clr', '清除筛选');
        clr.type = 'button';
        clr.addEventListener('click', resetAll);
        statusRow.append(clr);
      }
    }

    syncCatUi();
    renderList();
    mainEl.innerHTML = '';
    mainEl.append(page);
    if (jump) requestAnimationFrame(() => scrollToCatalog());
    maybeShowFreeNotice();
  }

  // ==================== 视图：单项测试页 ====================
  async function renderTest(testId, params) {
    const tMeta = Cat.byId[testId];
    if (!tMeta) { location.hash = '#/'; return; }
    document.body.dataset.view = 'game';
    const cMeta = Cat.catById[tMeta.cat];
    setPageMeta(tMeta.name, `${tMeta.name}（${tMeta.badge}，${tMeta.time}）：${tMeta.desc}`);

    const wrap = el('div', 'xj-wrap xj-narrow');

    const crumb = el('nav', 'xj-crumb');
    crumb.setAttribute('aria-label', '页面路径');
    const cLeft = el('div', 'xj-crumb-left');
    const back = el('a', 'xj-crumb-link', '← 全部测验');
    back.href = '#/all';
    cLeft.append(back);
    if (cMeta) {
      cLeft.append(el('span', 'xj-crumb-sep', '/'));
      const catA = el('a', 'xj-crumb-link', cMeta.name);
      catA.href = `#/cat/${cMeta.id}`;
      cLeft.append(catA);
    }
    const shareBtn = el('button', 'xj-crumb-share', '复制链接');
    shareBtn.type = 'button';
    shareBtn.addEventListener('click', () => copyText(`https://${Cat.SITE.host}/#/test/${tMeta.id}`, '链接已复制，发给朋友一起测'));
    crumb.append(cLeft, shareBtn);
    wrap.append(crumb);

    const stage = el('div', 'xj-stage');
    stage.innerHTML = '<div class="stage-boot" role="status">打开中<span class="blink">…</span></div>';
    wrap.append(stage);

    mainEl.innerHTML = '';
    mainEl.append(wrap);

    const recId = params.get('rec');
    let initialResult = null;
    if (recId) {
      const hit = readGlobalHist().find((x) => x.testId === testId && String(History.entryId(x)) === String(recId));
      if (hit && hit.snapshot) initialResult = hit.snapshot;
    }
    const resumeCount = Number(params.get('resume') || 0) || null;
    const tierCount = Number(params.get('tier') || 0) || null;
    const startCount = resumeCount || tierCount;
    const resultLead = makeResultLead(tMeta);

    try {
      if (tMeta.mode === 'mbti') {
        await loadScriptOnce(`/engine/mbti-data.js?v=${Cat.SITE.version}`);
        await loadScriptOnce(`/engine/mbti.js?v=${Cat.SITE.version}`);
        if (!stage.isConnected) return;
        const api = window.MBTIEngine;
        if (!api || typeof api.mount !== 'function') throw new Error('MBTI 引擎未就绪');
        stage.innerHTML = '';
        const handle = api.mount(stage, {
          toast,
          copyText: (txt) => copyText(txt, '结果已复制'),
          siteName: Cat.SITE.name,
          siteTag: '',
          siteUrl: `${Cat.SITE.host}/#/test/mbti`,
          storagePrefix: 'xinjing:mbti:',
          ephemeral: tMeta.ephemeralDefault,
          initialResult,
          initialTier: startCount,
          resumeTier: !!startCount,
          showSpecCard: true,
          showTrademarkNote: true,
          segmentedScale: true,
          resultLead,
          cardHref: '#/history',
          onClearLocal: clearHistory,
          renderAfterResult: (slot, res) => (Feedback ? Feedback.mount(slot, { testMeta: tMeta, result: res, flaggedQs: res.flaggedQs || [], toast }) : null),
          onResult: (res, prof, { persist }) => {
            if (!persist) return;
            const wasNew = !latestByTest().mbti;
            saveGlobalEntry({
              recId: res.id,
              testId: 'mbti',
              testName: tMeta.name,
              testShort: tMeta.shortName,
              cat: tMeta.cat,
              code: res.code,
              headline: res.code,
              subtitle: prof ? `${prof.name} · ${prof.group}` : '',
              count: res.count,
              at: res.at,
              accent: tMeta.accent,
              snapshot: res,
            });
            noteResult(tMeta, res, wasNew);
          },
        });
        activeDestroy = handle && handle.destroy ? handle.destroy : null;
        const rel = buildRelatedStrip('mbti');
        if (rel) wrap.append(rel);
      } else {
        await Promise.all(['engine.js', 'charts.js', `data/${tMeta.id}.js`].map(loadAsset));
        if (!stage.isConnected) return;
        const bank = window.XinjingBanks && window.XinjingBanks[tMeta.id];
        if (!bank) throw new Error('题库加载失败');
        stage.innerHTML = '';
        const handle = window.XinjingEngine.mount(stage, bank, {
          toast,
          copyText,
          brand: BRAND,
          meta: tMeta,
          initialResult,
          initialTier: startCount,
          resumeTier: !!startCount,
          resultLead,
          cardHref: '#/history',
          onClearLocal: clearHistory,
          renderAfterResult: (slot, res) => (Feedback ? Feedback.mount(slot, { testMeta: tMeta, result: res, flaggedQs: res.flaggedQs || [], toast }) : null),
          renderRelated: buildRelatedStrip,
          onResult: (res, _bank, { persist }) => {
            if (!persist) return;
            const wasNew = !latestByTest()[tMeta.id];
            saveGlobalEntry({
              recId: res.id,
              testId: tMeta.id,
              testName: tMeta.name,
              testShort: tMeta.shortName,
              cat: tMeta.cat,
              code: res.code || res.headline,
              headline: res.headline,
              subtitle: res.subtitle || '',
              count: res.count,
              at: res.at,
              accent: res.accent || tMeta.accent,
              snapshot: res,
            });
            noteResult(tMeta, res, wasNew);
          },
        });
        activeDestroy = handle && handle.destroy ? handle.destroy : null;
      }
    } catch (err) {
      if (!stage.isConnected) return;
      stage.innerHTML = '';
      const box = el('div', 'xj-empty');
      box.append(
        el('p', null, `打开「${tMeta.name}」时出了点小问题，请再试一次。`),
        el('p', 'muted small', String((err && err.message) || ''))
      );
      const retry = el('button', 'btn btn-primary btn-sm', '重新打开');
      retry.type = 'button';
      retry.addEventListener('click', () => renderRoute());
      box.append(retry);
      stage.append(box);
    }
  }

  // ==================== 视图：我的名片 & 测过的记录 ====================
  function clearHistoryButton() {
    const clrBtn = el('button', 'mbti-link-btn', '全部清空');
    clrBtn.type = 'button';
    clrBtn.addEventListener('click', () => {
      if (confirm('确定清空这台设备上保存的所有测试记录吗？')) {
        clearHistory();
        renderHistory();
        toast('已清空');
      }
    });
    return clrBtn;
  }

  function renderHistory() {
    document.body.dataset.view = 'history';
    setPageMeta('我的名片', '查看保存在这台设备上的全部测试记录，一键保存「心镜名片」长图。');

    const hist = readGlobalHist();
    const latestMap = latestByTest();
    const orderedLatest = Cat.TESTS.map((t) => latestMap[t.id]).filter(Boolean);
    const pct = Math.round((orderedLatest.length / Cat.TESTS.length) * 100);

    const wrap = el('div', 'xj-wrap xj-narrow');
    const hd = el('header', 'xj-page-head');
    hd.append(
      el('h1', null, '我的名片'),
      el('p', null, `所有结果只保存在当前浏览器里。${ATLAS_NAME}已点亮 ${orderedLatest.length} / ${Cat.TESTS.length} 套（${pct}%），共 ${hist.length} 条记录。`)
    );
    const pTrack = el('div', 'xj-collect-track');
    const pFill = el('i');
    pFill.style.width = `${pct}%`;
    pTrack.append(pFill);
    hd.append(pTrack);

    const cStrip = el('div', 'xj-cat-chips');
    VOLS.forEach((c) => {
      const tot = Cat.TESTS.filter((t) => t.cat === c.id).length;
      const got = Cat.TESTS.filter((t) => t.cat === c.id && latestMap[t.id]).length;
      const a = el('a', `xj-cchip${got === tot ? ' is-full' : (got > 0 ? ' is-some' : '')}`);
      a.href = `#/cat/${c.id}`;
      a.append(el('span', null, `${c.no} · ${c.name}`), el('small', null, `${got}/${tot}`));
      cStrip.append(a);
    });
    hd.append(cStrip);
    wrap.append(hd);

    if (!hist.length) {
      const empty = el('div', 'xj-empty');
      empty.append(el('p', null, '这里还是空的。挑一套喜欢的测完，结果会自动记在这里，图谱也会亮起第一枚。'));
      const row = el('div', 'xj-empty-acts');
      Cat.TESTS.filter((t) => !t.wellbeing).slice(0, 3).forEach((t, i) => {
        const a = el('a', i === 0 ? 'btn btn-primary' : 'btn btn-ghost', `测${t.shortName || t.name}`);
        a.href = `#/test/${t.id}`;
        row.append(a);
      });
      if (History.hasTestHistory()) {
        empty.append(el('p', null, '部分测验还留有单卷记录，可在这里一并清空。'));
        row.append(clearHistoryButton());
      }
      empty.append(row);
      wrap.append(empty);
      mainEl.innerHTML = '';
      mainEl.append(wrap);
      return;
    }

    const cardSec = el('section', 'xj-card-wall');
    const cwHead = el('div', 'xj-cw-head');
    const cwTitle = el('div');
    cwTitle.append(
      el('h2', null, '我的心镜名片'),
      el('p', null, '每套取最新一次结果，可以一键保存成图片发给朋友。')
    );
    cwHead.append(cwTitle, el('span', 'mbti-stamp', '名片'));
    cardSec.append(cwHead);

    const grid = el('div', 'xj-pcard-grid');
    orderedLatest.forEach((item) => {
      const a = el('a', 'xj-pcard');
      a.href = historyHref(item);
      a.style.setProperty('--card-accent', item.accent || '#3f5f57');
      const top = el('div', 'xj-pcard-top');
      top.append(el('span', null, item.testShort || item.testName), el('small', null, String(item.at).slice(5, 10)));
      a.append(
        top,
        el('strong', 'xj-pcard-code', item.code || item.headline),
        el('span', 'xj-pcard-sub', item.subtitle || '')
      );
      grid.append(a);
    });
    cardSec.append(grid);

    const cwActs = el('div', 'mbti-res-acts xj-cw-acts');
    const dlBtn = el('button', 'btn btn-primary', '保存名片图片');
    dlBtn.type = 'button';
    dlBtn.addEventListener('click', async () => {
      dlBtn.disabled = true;
      try {
        await loadAsset('charts.js');
        window.XinjingCharts.exportCardPosterPng(orderedLatest, BRAND);
        toast('名片图片已开始下载');
      } catch {
        toast('名片生成失败，请重试');
      } finally {
        dlBtn.disabled = false;
      }
    });
    const cpBtn = el('button', 'btn btn-ghost', '复制文字');
    cpBtn.type = 'button';
    cpBtn.addEventListener('click', () => {
      const lines = [
        `【我的心镜名片】（已测 ${orderedLatest.length}/${Cat.TESTS.length}）`,
        ...orderedLatest.map((it) => `- ${it.testShort || it.testName}：${it.code}${it.subtitle && it.subtitle !== it.code ? `（${it.subtitle}）` : ''}`),
        `来测测你的：https://${Cat.SITE.host}/`,
      ];
      copyText(lines.join('\n'), '文字已复制');
    });
    cwActs.append(dlBtn, cpBtn);
    cardSec.append(cwActs);
    wrap.append(cardSec);

    const hSec = el('section', 'mbti-section xj-all-hist');
    const hHead = el('div', 'mbti-hist-head');
    hHead.append(el('h3', 'card-title', `全部记录（${hist.length}）`));
    hHead.append(clearHistoryButton());
    hSec.append(hHead);

    const ul = el('ul', 'mbti-hist-list');
    hist.forEach((item) => {
      const li = el('li', 'mbti-hist-item xj-hist-row');
      const openA = el('a', 'mbti-hist-open');
      openA.href = historyHref(item);
      openA.append(
        el('span', 'xj-hist-tag', item.testShort || item.testName),
        el('strong', 'mbti-hist-code', item.code || item.headline),
        el('span', 'mbti-hist-name', item.subtitle || ''),
        el('span', 'mbti-hist-meta', `${item.count} 题 · ${History.formatTime(item.at)}`),
        el('span', 'mbti-hist-go', '重看 →')
      );
      const delBtn = el('button', 'xj-hist-del', '×');
      delBtn.type = 'button';
      delBtn.title = '删除这条记录';
      delBtn.setAttribute('aria-label', `删除 ${item.testName} 记录`);
      delBtn.addEventListener('click', () => {
        History.removeEntry(item);
        syncHistBadge();
        renderHistory();
      });
      li.append(openA, delBtn);
      ul.append(li);
    });
    hSec.append(ul);
    wrap.append(hSec);

    mainEl.innerHTML = '';
    mainEl.append(wrap);
  }

  // ==================== 视图：关于与隐私说明（全部数字按目录动态生成） ====================
  function renderAbout() {
    document.body.dataset.view = 'about';
    setPageMeta('关于与隐私说明', `了解${Cat.SITE.name}的本地运算、补测方式、反馈隐私、开源协议与求助热线。`);

    const total = Cat.TESTS.length;
    const tiered = Cat.TESTS.filter((t) => Array.isArray(t.tiers) && t.tiers.length > 1);
    const ephemeral = Cat.TESTS.filter((t) => t.ephemeralDefault);
    const privateOnly = Cat.TESTS.filter((t) => t.wellbeing);
    const nameList = (list) => list.map((t) => `「${t.shortName || t.name}」`).join('、');

    const wrap = el('div', 'xj-wrap xj-narrow');
    const hd = el('header', 'xj-page-head');
    hd.append(
      el('h1', null, '关于与隐私说明'),
      el('p', null, `${VOLS.length} 卷 ${total} 套自测，不用登录，不收钱，也不偷看你的答案。`)
    );
    wrap.append(hd);

    const blocks = [
      {
        title: '一、你的答案放在哪里？',
        items: [
          `全部 ${total} 套测试都在你的手机或电脑浏览器里算分，选项和结果不会发给服务器。`,
          ephemeral.length
            ? `${nameList(ephemeral)}默认「阅后即焚」：作答只存在当前页面内存，不写入本机存储，关掉或刷新网页就自动清空。`
            : '标记为「阅后即焚」的测试只在当前页面内存里作答，不写入本机存储，关掉网页就清空。',
          '其他测试的草稿和结果存在你自己的浏览器里（最多 300 条），结果页和「我的名片」都能一键清空。',
        ],
      },
      {
        title: '二、短版做完怎么接着补测？',
        items: [
          tiered.length
            ? `${nameList(tiered)}提供多个题量档位（${tiered.map((t) => t.tiers.join(' / ')).join('；')} 题）。`
            : '题库可以按需配置多个题量档位，例如 8 / 16 题或 25 / 50 / 75 / 100 题。',
          '短档的题目就在长档的最前面。先做短版出结果后，想测更准可以直接「接着补答」，之前答过的题全部保留，不用重做。',
          '补测完成后，结果页会温和地展示「本次与较短档的差异」，帮你看清哪些维度更稳定。',
        ],
      },
      {
        title: '三、留言反馈与防刷',
        items: [
          '结果页底部可以自愿告诉我们「准不准」「哪道题难懂」，公开留言经审核后才会显示，公开均分满 30 条评分才展示。',
          privateOnly.length
            ? `${nameList(privateOnly)}属于隐私类测试：留言只有作者能看到，不打星、不记录结果、不出现赞赏引导，也绝不公开。`
            : '隐私类测试的留言只有作者能看到，不打星、不记录结果、绝不公开。',
          '留言接口有人机验证、限流与敏感词过滤保护；评论表不存你的 IP 或 IP 哈希。',
        ],
      },
      {
        title: '四、开源协议与字体',
        items: [
          '心镜引擎（XinJing Engine）完整开源：前端引擎、图表、反馈后端、部署配置与示例题库统一采用 MIT 协议。',
          '站内示例题库均为原创日常小题，仅供体验引擎功能与自我观察，你可以替换成自己的题库。',
          '正文字体为霞鹜文楷屏幕阅读版（LXGW WenKai Screen），遵循 SIL Open Font License 1.1。',
        ],
      },
      {
        title: '五、温馨提醒与求助热线',
        items: [
          '测试结果仅供参考和了解自己，不是固定标签，也不能代替医生或专业心理咨询师的判断。',
          '全国统一心理援助热线：12356（公益热线）。',
          '希望 24 热线：400-161-9995（24 小时免费）。',
          '如遇到紧急身体或安全情况，请直接拨打 120 或 110，并联系身边信赖的家人朋友。',
        ],
      },
      {
        title: '六、免费声明与防骗提醒',
        items: [
          '本站全部测试与结果长图完全免费、免登录，不卖会员、不收测试费，也没有授权任何人代测或卖链接。',
          '如果你是通过付费渠道、买链接或代测等方式知道本站的，请立刻联系商家申请退款，切勿花冤枉钱。',
        ],
      },
    ];

    const body = el('div', 'xj-prose');
    blocks.forEach((b) => {
      const sec = el('section', 'mbti-section');
      sec.append(el('h2', 'xj-prose-h', b.title));
      const ul = el('ul', 'mbti-bullets');
      b.items.forEach((t) => ul.append(el('li', null, t)));
      sec.append(ul);
      body.append(sec);
    });
    const back = el('div', 'xj-prose-foot');
    const a = el('a', 'btn btn-primary', '← 回到首页');
    a.href = '#/';
    back.append(a);
    body.append(back);
    wrap.append(body);

    mainEl.innerHTML = '';
    mainEl.append(wrap);
  }

  // ==================== 视图：请喝杯茶（赞赏支持） ====================
  function renderSupport() {
    document.body.dataset.view = 'support';
    setPageMeta('随喜奉茶', `心镜全部 ${Cat.TESTS.length} 套测试永久免费。如果觉得好用，随喜请喝杯茶即可。`);

    const wrap = el('div', 'xj-wrap xj-narrow');
    const hd = el('header', 'xj-page-head');
    hd.append(
      el('h1', null, '随喜奉茶'),
      el('p', null, '全部测试与结果长图永久免费、不用登录。你的认真作答和反馈就是最好的鼓励。')
    );
    wrap.append(hd);

    const box = el('section', 'xj-support-box');
    box.append(el('p', 'muted small', '加载中…'));
    wrap.append(box);
    mainEl.innerHTML = '';
    mainEl.append(wrap);

    const pCfg = Feedback ? Feedback.getConfig() : Promise.resolve({ donate: { enabled: false } });
    pCfg.then((cfg) => {
      if (!box.isConnected) return;
      box.textContent = '';
      const d = (cfg && cfg.donate) || {};
      const channels = [];
      const inWeChat = /MicroMessenger/i.test(navigator.userAgent || '');
      if (d.wechatUrl) channels.push({ key: 'wechat', label: '微信赞赏码', url: d.wechatUrl, tip: inWeChat ? '微信里可直接长按识别' : '打开微信扫一扫，或保存图片识别' });
      if (d.alipayUrl) channels.push({ key: 'alipay', label: '支付宝收款码', url: d.alipayUrl, tip: '打开支付宝扫一扫，或保存图片识别' });

      if (!d.enabled || !channels.length) {
        const empty = el('div', 'xj-empty');
        empty.append(el('p', null, '暂未放置赞赏码。本站全部测试永久免费，不用打赏。'));
        const back = el('a', 'btn btn-primary btn-sm', '← 回到首页');
        back.href = '#/';
        const acts = el('div', 'xj-empty-acts');
        acts.append(back);
        empty.append(acts);
        box.append(empty);
        return;
      }

      if (d.note) box.append(el('p', 'xj-support-note', d.note));

      let activeKey = channels[0].key;
      const tabRow = el('div', 'xj-support-tabs');
      const qrStage = el('div', 'xj-support-stage');

      function showChannel(key) {
        activeKey = key;
        const ch = channels.find((c) => c.key === key) || channels[0];
        tabRow.querySelectorAll('button').forEach((b) => {
          const on = b.dataset.ch === ch.key;
          b.classList.toggle('is-on', on);
          b.setAttribute('aria-pressed', String(on));
        });
        qrStage.textContent = '';
        const fig = el('figure', 'xj-qr-frame');
        const img = document.createElement('img');
        img.src = ch.url;
        img.alt = ch.label;
        img.loading = 'eager';
        img.decoding = 'async';
        img.className = 'xj-qr-img';
        img.addEventListener('error', () => {
          fig.textContent = '';
          fig.append(el('p', 'muted small', '图片暂时加载失败，谢谢你的心意。'));
        });
        fig.append(img, el('figcaption', 'xj-qr-cap', ch.tip));
        qrStage.append(fig);
      }

      if (channels.length > 1) {
        tabRow.setAttribute('role', 'group');
        tabRow.setAttribute('aria-label', '选择赞赏方式');
        channels.forEach((ch) => {
          const b = el('button', 'xj-seg-btn', ch.label);
          b.type = 'button';
          b.dataset.ch = ch.key;
          b.addEventListener('click', () => showChannel(ch.key));
          tabRow.append(b);
        });
        box.append(tabRow);
      } else {
        box.append(el('p', 'xj-support-single', channels[0].label));
      }
      box.append(qrStage);
      showChannel(activeKey);

      box.append(el('p', 'xj-support-foot', '完全自愿、没有金额要求、也没有额外特权，仅用于域名与服务器维护。'));
      const backWrap = el('div', 'xj-prose-foot');
      const backA = el('a', 'btn btn-ghost btn-sm', '← 回到首页');
      backA.href = '#/';
      backWrap.append(backA);
      box.append(backWrap);
    });
  }

  function renderRoute() {
    if (typeof activeDestroy === 'function') {
      try { activeDestroy(); } catch { /* ignore */ }
      activeDestroy = null;
    }
    document.body.classList.remove('is-answering', 'kb-open');
    const route = parseRoute();
    // 免费声明只属于首页：浏览器后退等跳到别的页面时收起（不记已读，下次回首页再提示）
    if (route.name !== 'home' && freeNotice) freeNotice.close(false);
    updateNavActive(route);
    window.scrollTo({ top: 0, behavior: 'auto' });

    if (route.name === 'home') renderHome(route.cat, route.jump);
    else if (route.name === 'test') renderTest(route.id, route.params);
    else if (route.name === 'history') renderHistory();
    else if (route.name === 'support') renderSupport();
    else renderAbout();
  }

  initPaperGrain();
  syncHistBadge();
  syncDonateNav();
  onScrollChrome();
  window.addEventListener('hashchange', renderRoute);
  renderRoute();
  requestAnimationFrame(loadReadingFonts);
})();
