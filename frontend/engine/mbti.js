/* MBTI 二十语境叶 · 固定五档圆点测试引擎（60 / 100 / 150 / 200 题，纯本地计算） */
(() => {
  'use strict';

  const TIERS = [
    { count: 60,  folios: 6,  name: '速测', time: '6 叶 · 约 3–4 分钟',   tag: '推荐先试',  desc: '直觉快选，迅速看清大方向' },
    { count: 100, folios: 10, name: '标准', time: '10 叶 · 约 5–7 分钟',  tag: '均衡',      desc: '题量适中，兼顾轻快与区分度' },
    { count: 150, folios: 15, name: '细测', time: '15 叶 · 约 7–10 分钟', tag: '更稳',      desc: '覆盖面更广，减少中线摇摆' },
    { count: 200, folios: 20, name: '全库', time: '20 叶 · 约 10–14 分钟', tag: '完整 20 维', desc: '二十语境全量覆盖，15 分钟内完成' },
  ];

  const DEFAULT_SCALE = [
    { v: 2,  key: '1', label: '很像',   short: '很像我', tone: 'pos' },
    { v: 1,  key: '2', label: '较像',   short: '较像',   tone: 'pos' },
    { v: 0,  key: '3', label: '看情况', short: '看情况', tone: 'mid' },
    { v: -1, key: '4', label: '不太像', short: '不太像', tone: 'neg' },
    { v: -2, key: '5', label: '很不像', short: '不像我', tone: 'neg' },
  ];
  const SPOKEN_SCALE = [
    { v: 2,  key: '1', label: '很像我', short: '很像我', tone: 'pos' },
    { v: 1,  key: '2', label: '有点像', short: '有点像', tone: 'pos' },
    { v: 0,  key: '3', label: '说不好', short: '说不好', tone: 'mid' },
    { v: -1, key: '4', label: '不太像', short: '不太像', tone: 'neg' },
    { v: -2, key: '5', label: '不像我', short: '不像我', tone: 'neg' },
  ];
  const VALID_VALS = new Set([2, 1, 0, -1, -2]);
  const SEC_PER_Q = 3.8; // 200 题 × 3.8s ≈ 12.7 分钟（稳控 ≤ 15 分钟）
  const PAGE_SIZE = 10;  // 每叶固定 10 题

  const SAVE_PREFIX = 'xinjing:mbti:folio2:draft:';
  const HISTORY_KEY = 'xinjing:mbti:sjt:history'; // 沿用同一历史 key，保留旧情景版记录
  const PREF_KEY = 'xinjing:mbti:folio:pref';

  const CN_NUM = [
    '', '壹', '贰', '叁', '肆', '伍', '陆', '柒', '捌', '玖', '拾',
    '拾壹', '拾贰', '拾叁', '拾肆', '拾伍', '拾陆', '拾柒', '拾捌', '拾玖', '贰拾',
  ];
  const cnOf = (n) => CN_NUM[n] || String(n);

  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };

  function readLS(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch { return fallback; }
  }
  function writeLS(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch { /* ignore */ }
  }
  function delLS(key) {
    try { localStorage.removeItem(key); } catch { /* ignore */ }
  }

  function strengthOf(pct) {
    const p = Math.max(pct, 100 - pct);
    if (p <= 55) return '两种倾向都有';
    if (p <= 65) return '轻度倾向';
    if (p <= 78) return '明显倾向';
    return '显著倾向';
  }

  function detectStraightLine(questions, answers) {
    const total = questions.length;
    if (total < 12) return null;
    const counts = new Map();
    let maxC = 0;
    questions.forEach((q) => {
      const v = answers[q.id];
      if (v === undefined) return;
      const c = (counts.get(v) || 0) + 1;
      counts.set(v, c);
      if (c > maxC) maxC = c;
    });
    const ratio = maxC / total;
    return ratio >= 0.9 ? { ratio: Math.round(ratio * 100), total } : null;
  }

  function isNarrow() {
    return typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(max-width: 760px)').matches;
  }

  function prefersReducedMotion() {
    return typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  function etaText(remaining) {
    if (remaining <= 0) return '已答完';
    const mins = Math.max(1, Math.ceil((remaining * SEC_PER_Q) / 60));
    return `约剩 ${mins} 分钟`;
  }

  /**
   * 计分规则：
   * - answers[qid] 存用户原始选择 raw ∈ {2, 1, 0, -1, -2}（2=很像我，0=看情况，-2=很不像）
   * - 单题有效分 s = q.k * raw（正值偏向 E/S/T/J，负值偏向 I/N/F/P）
   * - 子维度取题均值；主轴取 5 个子维度均值的算术平均（确保 150 题档 7/8 题子维度等权）
   * - 记录每轴中立率 neutralPct（选「看情况」占比），超过 30% 时结果页诚实标注
   */
  function computeResult(count, questions, answers, data) {
    const axisKeys = ['EI', 'SN', 'TF', 'JP'];
    const axes = {};
    let code = '';
    let strongCount = 0;
    let totalNeutral = 0;

    for (const ak of axisKeys) {
      const meta = data.AXES[ak];
      const qs = questions.filter((q) => q.axis === ak);
      const facetSums = [0, 0, 0, 0, 0];
      const facetCounts = [0, 0, 0, 0, 0];
      let axisNeutral = 0;

      qs.forEach((q) => {
        const raw = Number(answers[q.id] ?? 0);
        if (Math.abs(raw) === 2) strongCount += 1;
        if (raw === 0) {
          axisNeutral += 1;
          totalNeutral += 1;
        }
        const s = (q.k === -1 ? -1 : 1) * raw;
        facetSums[q.facet] += s;
        facetCounts[q.facet] += 1;
      });

      const activeMeans = [];
      const facets = meta.facets.map(([lName, rName], fi) => {
        const cnt = facetCounts[fi];
        const mean = cnt > 0 ? facetSums[fi] / cnt : 0;
        if (cnt > 0) activeMeans.push(mean);
        const lp = Math.round(((mean + 2) / 4) * 100);
        return {
          leftName: lName,
          rightName: rName,
          leftPct: lp,
          rightPct: 100 - lp,
          count: cnt,
          winner: mean >= 0 ? lName : rName,
        };
      });

      const axisMean = activeMeans.length
        ? activeMeans.reduce((a, b) => a + b, 0) / activeMeans.length
        : 0;
      const leftPct = Math.round(((axisMean + 2) / 4) * 100);
      const rightPct = 100 - leftPct;
      const winner = axisMean >= 0 ? meta.left : meta.right;
      const neutralPct = Math.round((axisNeutral / Math.max(1, qs.length)) * 100);
      const boundary = Math.abs(leftPct - 50) <= 5;
      code += winner;

      axes[ak] = {
        key: ak,
        title: meta.title,
        left: meta.left,
        right: meta.right,
        leftName: meta.leftName,
        rightName: meta.rightName,
        leftPct,
        rightPct,
        winner,
        winnerPct: winner === meta.left ? leftPct : rightPct,
        boundary,
        neutralPct,
        strength: strengthOf(leftPct),
        count: qs.length,
        facets,
      };
    }

    const total = Math.max(1, questions.length);
    const savedAnswers = {};
    questions.forEach((q) => {
      if (answers[q.id] !== undefined) savedAnswers[q.id] = Number(answers[q.id]);
    });
    return {
      id: Date.now(),
      at: new Date().toISOString(),
      mode: 'folio5',
      count,
      code,
      decisivePct: Math.round((strongCount / total) * 100),
      neutralPct: Math.round((totalNeutral / total) * 100),
      straightLine: detectStraightLine(questions, answers),
      answers: savedAnswers,
      axes,
    };
  }

  function formatTime(iso) {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    const p = (x) => String(x).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
  }

  function neighborCodes(result) {
    const order = ['EI', 'SN', 'TF', 'JP'];
    const near = [];
    order.forEach((ak, i) => {
      const a = result.axes[ak];
      if (!a) return;
      const isClose = a.boundary || Math.abs(a.leftPct - 50) <= 5;
      if (isClose) {
        const flip = a.winner === a.left ? a.right : a.left;
        const alt = result.code.slice(0, i) + flip + result.code.slice(i + 1);
        near.push({ ak, a, alt });
      }
    });
    return near;
  }

  function highNeutralAxes(result) {
    return ['EI', 'SN', 'TF', 'JP']
      .map((ak) => result.axes[ak])
      .filter((a) => a && typeof a.neutralPct === 'number' && a.neutralPct > 30);
  }

  function modeLabelOf(res) {
    return res && res.mode === 'folio5' ? '语境量表版' : '情景四选一版';
  }

  function exportResultPng(result, profile, brand = {}) {
    const cfg = typeof brand === 'string'
      ? { siteName: brand, siteTag: '', siteUrl: '' }
      : (brand || {});
    const brandName = cfg.siteName || '心镜';
    const brandHead = cfg.siteTag ? `${brandName} ◆ ${cfg.siteTag}` : brandName;
    const footerUrl = cfg.siteUrl || (typeof location !== 'undefined' && location.host ? location.host : '');
    const W = 760;
    const H = 980;
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const ctx = c.getContext('2d');

    ctx.fillStyle = '#f4f5f0';
    ctx.fillRect(0, 0, W, H);

    ctx.fillStyle = '#fcfcf9';
    ctx.fillRect(40, 40, W - 80, H - 80);
    ctx.strokeStyle = 'rgba(30,42,36,0.16)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(40, 40, W - 80, H - 80);

    ctx.fillStyle = '#66726a';
    ctx.font = '14px -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText(`${brandHead} · MBTI ${modeLabelOf(result)}（${result.count} 题）`, 76, 94);
    ctx.textAlign = 'right';
    ctx.fillText(formatTime(result.at).slice(0, 10), W - 76, 94);
    ctx.textAlign = 'left';

    ctx.strokeStyle = 'rgba(47,59,51,0.14)';
    ctx.beginPath(); ctx.moveTo(76, 114); ctx.lineTo(W - 76, 114); ctx.stroke();

    // 唯一朱砂印章
    ctx.fillStyle = '#a8493b';
    ctx.fillRect(W - 144, 144, 68, 68);
    ctx.strokeStyle = 'rgba(242,246,236,0.72)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(W - 138, 150, 56, 56);
    ctx.fillStyle = '#f2f6ec';
    ctx.font = '20px "KaiTi", "STKaiti", serif';
    ctx.textAlign = 'center';
    ctx.fillText(profile.group.slice(0, 2), W - 110, 175);
    ctx.fillText(profile.group.slice(2) || '型', W - 110, 200);
    ctx.textAlign = 'left';

    ctx.fillStyle = '#2f3b33';
    ctx.font = 'bold 76px Consolas, "JetBrains Mono", monospace';
    ctx.fillText(result.code, 76, 206);

    ctx.fillStyle = '#4b665f';
    ctx.font = '28px "LXGW WenKai Screen", "KaiTi", "STKaiti", serif';
    ctx.fillText(profile.name, 76, 250);

    ctx.fillStyle = '#e6eedf';
    ctx.fillRect(76, 276, W - 152, 48);
    ctx.fillStyle = '#4b665f';
    ctx.fillRect(76, 276, 4, 48);
    ctx.fillStyle = '#2f3b33';
    ctx.font = '19px "LXGW WenKai Screen", "KaiTi", "STKaiti", serif';
    ctx.fillText(`「${profile.motto}」`, 96, 307);

    ctx.fillStyle = '#2f3b33';
    ctx.font = '16px "LXGW WenKai Screen", "Microsoft YaHei", sans-serif';
    ctx.fillText('四维度倾向', 76, 368);

    ['EI', 'SN', 'TF', 'JP'].forEach((ak, idx) => {
      const a = result.axes[ak];
      const y = 408 + idx * 72;
      ctx.fillStyle = a.winner === a.left ? '#2f3b33' : '#5f6d65';
      ctx.font = a.winner === a.left ? 'bold 15px sans-serif' : '14px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(`${a.leftName} ${a.leftPct}%`, 76, y);

      ctx.fillStyle = '#5f6d65';
      ctx.font = '13px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`${a.title} · ${a.strength}`, W / 2, y);

      ctx.fillStyle = a.winner === a.right ? '#2f3b33' : '#5f6d65';
      ctx.font = a.winner === a.right ? 'bold 15px sans-serif' : '14px sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(`${a.rightPct}% ${a.rightName}`, W - 76, y);
      ctx.textAlign = 'left';

      const bx = 76;
      const bw = W - 152;
      const by = y + 13;
      const bh = 14;
      ctx.fillStyle = '#d5e2cc';
      ctx.fillRect(bx, by, bw, bh);

      const leftW = Math.round((bw * a.leftPct) / 100);
      if (a.winner === a.left) {
        ctx.fillStyle = '#4b665f';
        ctx.fillRect(bx, by, leftW, bh);
      } else {
        ctx.fillStyle = '#527b80';
        ctx.fillRect(bx + leftW, by, bw - leftW, bh);
      }
      ctx.fillStyle = '#f2f6ec';
      ctx.fillRect(bx + bw / 2 - 1, by - 2, 2, bh + 4);
    });

    const drawWrap = (text, x, y, maxW, lineH, maxY = H - 118) => {
      let line = '';
      let cy = y;
      for (const ch of text) {
        const test = line + ch;
        if (ctx.measureText(test).width > maxW && line) {
          if (cy + lineH > maxY) {
            ctx.fillText(line.slice(0, -1) + '…', x, cy);
            return cy + lineH;
          }
          ctx.fillText(line, x, cy);
          line = ch;
          cy += lineH;
        } else line = test;
      }
      if (line && cy <= maxY) ctx.fillText(line, x, cy);
      return cy + lineH;
    };

    ctx.strokeStyle = 'rgba(47,59,51,0.14)';
    ctx.beginPath(); ctx.moveTo(76, 690); ctx.lineTo(W - 76, 690); ctx.stroke();

    ctx.fillStyle = '#2f3b33';
    ctx.font = '15px sans-serif';
    ctx.fillText(`功能栈：${profile.stack.join('  →  ')}`, 76, 724);

    ctx.fillStyle = '#4b584f';
    ctx.font = '16px "LXGW WenKai Screen", "KaiTi", "PingFang SC", sans-serif';
    const ny = drawWrap(profile.summary, 76, 760, W - 152, 28);

    ctx.fillStyle = '#4b665f';
    ctx.font = '14.5px "LXGW WenKai Screen", "PingFang SC", sans-serif';
    drawWrap(profile.strengths.map((s) => `· ${s}`).join('   '), 76, ny + 18, W - 152, 26);

    ctx.strokeStyle = 'rgba(47,59,51,0.12)';
    ctx.beginPath(); ctx.moveTo(76, H - 102); ctx.lineTo(W - 76, H - 102); ctx.stroke();
    ctx.fillStyle = '#5f6d65';
    ctx.font = '12.5px sans-serif';
    ctx.fillText(`趣味自测，答案仅存本地，非临床心理诊断${footerUrl ? ` · ${footerUrl}` : ''}`, 76, H - 72);

    const a = document.createElement('a');
    a.download = `MBTI-${result.code}-${result.count}q.png`;
    a.href = c.toDataURL('image/png');
    a.click();
  }

  function mount(container, {
    toast,
    copyText,
    siteName = '心镜',
    siteTag = '',
    siteUrl = '',
    storagePrefix = '',
    ephemeral = false,
    onResult = null,
    onDraftChange = null,
    initialResult = null,
    initialTier = null,
    resumeTier = false,
    renderAfterResult = null,
    showSpecCard = false,
    showTrademarkNote = false,
    segmentedScale = false,
    onClearLocal = null,
    resultLead = null, // 仅 segmentedScale 容器模式生效：结果页顶部点亮盖印
    cardHref = '',     // 仅 segmentedScale 容器模式生效：结果页「生成名片」入口
  } = {}) {
    const data = window.MBTI_BANK_DATA;
    if (!container || !data) return null;
    const SCALE = segmentedScale
      ? SPOKEN_SCALE
      : (Array.isArray(data.SCALE) && data.SCALE.length === 5 ? data.SCALE : DEFAULT_SCALE);
    const savePrefix = storagePrefix ? `${storagePrefix}draft:` : SAVE_PREFIX;
    const historyKey = storagePrefix ? `${storagePrefix}history` : HISTORY_KEY;
    const prefKey = storagePrefix ? `${storagePrefix}pref` : PREF_KEY;
    const resolvedUrl = siteUrl || (typeof location !== 'undefined' && location.host ? `${location.host}/#/games/mbti` : '');
    const brand = { siteName, siteTag, siteUrl: resolvedUrl };
    const brandLabel = siteTag ? `${siteName} · ${siteTag}` : siteName;
    const brandHead = siteTag ? `${siteName} ◆ ${siteTag}` : siteName;

    const notify = (msg) => { if (typeof toast === 'function') toast(msg); };
    const copy = (txt) => {
      if (typeof copyText === 'function') return copyText(txt);
      navigator.clipboard?.writeText(txt).then(() => notify('已复制')).catch(() => {});
    };

    const rawPref = readLS(prefKey, null);
    const pref = {
      mode: rawPref && rawPref.mode === 'single' ? 'single' : 'page', // 默认分页快刷（10 题/叶）
      autoNext: rawPref && typeof rawPref.autoNext === 'boolean' ? rawPref.autoNext : true,
    };

    const readHistory = () => {
      if (ephemeral) return [];
      const h = readLS(historyKey, []);
      return Array.isArray(h) ? h.filter((x) => x && typeof x === 'object' && typeof x.code === 'string' && x.axes) : [];
    };

    const st = {
      screen: 'landing', // 'landing' | 'quiz' | 'result'
      count: 60,
      questions: [],
      folios: [],
      answers: {},       // { [qid]: 2 | 1 | 0 | -1 | -2 }
      flagged: new Set(),// 1-based 难答题号
      prevResult: null,  // 补测升级前的较短档摘要
      index: 0,          // 当前激活题下标（分页与单题共用）
      page: 0,           // 当前叶下标（0-based）
      sheetOpen: false,
      result: null,
      facetsOpen: false,
      autoTimer: 0,
    };

    let afterDestroy = null;

    // 原地更新引用缓存（分页模式下点选零重建、零闪烁）
    let ui = null;

    const totalPagesOf = () => Math.max(1, Math.ceil(st.questions.length / PAGE_SIZE));
    const answeredCount = () => st.questions.reduce((acc, q) => acc + (st.answers[q.id] !== undefined ? 1 : 0), 0);
    const leafDoneCount = (pageIdx) => {
      const start = pageIdx * PAGE_SIZE;
      let c = 0;
      for (let i = start; i < Math.min(start + PAGE_SIZE, st.questions.length); i++) {
        if (st.answers[st.questions[i].id] !== undefined) c += 1;
      }
      return c;
    };
    const milestoneOf = (pageIdx, totalPages) => {
      if (pageIdx <= 0 || pageIdx % 5 !== 0 || pageIdx >= totalPages) return '';
      // 仅当前面所有叶都已答完时轻落一方小印
      for (let p = 0; p < pageIdx; p++) {
        if (leafDoneCount(p) < PAGE_SIZE) return '';
      }
      if (pageIdx * 2 === totalPages) return `过半 · 已过${cnOf(pageIdx)}叶`;
      return `已过${cnOf(pageIdx)}叶`;
    };

    function saveDraft() {
      if (ephemeral || st.screen !== 'quiz') return;
      const payload = {
        count: st.count,
        answers: st.answers,
        flagged: [...st.flagged].sort((a, b) => a - b),
        prevResult: st.prevResult || null,
        index: st.index,
        page: st.page,
        savedAt: new Date().toISOString(),
      };
      writeLS(savePrefix + st.count, payload);
      if (typeof onDraftChange === 'function') onDraftChange(payload);
    }

    function scrollQuizTop() {
      const rect = container.getBoundingClientRect();
      const menubarH = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--menubar-h')) || 56;
      const top = window.scrollY + rect.top - menubarH - 8;
      window.scrollTo({ top: Math.max(0, top), behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
    }

    function startTier(count, resume = false) {
      clearTimeout(st.autoTimer);
      st.count = count;
      st.questions = data.selectQuestions(count);
      st.folios = typeof data.selectFolios === 'function' ? data.selectFolios(count) : [];
      const draft = resume && !ephemeral ? readLS(savePrefix + count, null) : null;
      if (draft && draft.answers && typeof draft.answers === 'object') {
        const validIds = new Set(st.questions.map((q) => String(q.id)));
        const cleaned = {};
        Object.entries(draft.answers).forEach(([k, v]) => {
          if (validIds.has(k) && typeof v === 'number' && VALID_VALS.has(v)) cleaned[k] = v;
        });
        st.answers = cleaned;
        st.flagged = new Set(Array.isArray(draft.flagged) ? draft.flagged.filter((n) => Number.isInteger(n) && n >= 1 && n <= count) : []);
        st.prevResult = draft.prevResult || null;
        const firstMiss = st.questions.findIndex((q) => cleaned[q.id] === undefined);
        const rawIdx = Math.floor(Number(draft.index));
        const fallbackIdx = firstMiss !== -1 ? firstMiss : Math.max(0, st.questions.length - 1);
        st.index = Number.isFinite(rawIdx) ? Math.min(Math.max(0, rawIdx), st.questions.length - 1) : fallbackIdx;
        const rawPage = Math.floor(Number(draft.page));
        st.page = Number.isFinite(rawPage)
          ? Math.min(Math.max(0, rawPage), totalPagesOf() - 1)
          : Math.floor(st.index / PAGE_SIZE);
      } else {
        st.answers = {};
        st.flagged = new Set();
        st.prevResult = null;
        st.index = 0;
        st.page = 0;
        if (!ephemeral) {
          delLS(savePrefix + count);
          if (typeof onDraftChange === 'function') onDraftChange(null);
        }
      }
      st.sheetOpen = false;
      st.screen = 'quiz';
      render();
      scrollQuizTop();
    }

    function upgradeFromResult(targetCount, baseRes) {
      if (!baseRes || !baseRes.answers || targetCount <= baseRes.count) {
        startTier(targetCount, false);
        return;
      }
      clearTimeout(st.autoTimer);
      st.count = targetCount;
      st.questions = data.selectQuestions(targetCount);
      st.folios = typeof data.selectFolios === 'function' ? data.selectFolios(targetCount) : [];
      const validIds = new Set(st.questions.map((q) => String(q.id)));
      const cleaned = {};
      Object.entries(baseRes.answers).forEach(([k, v]) => {
        if (validIds.has(k) && typeof v === 'number' && VALID_VALS.has(v)) cleaned[k] = v;
      });
      st.answers = cleaned;
      st.flagged = new Set(Array.isArray(baseRes.flaggedQs) ? baseRes.flaggedQs.filter((n) => Number.isInteger(n) && n >= 1 && n <= targetCount) : []);
      st.prevResult = {
        count: baseRes.count,
        code: baseRes.code,
        axes: Object.fromEntries(['EI', 'SN', 'TF', 'JP'].map((ak) => [ak, {
          title: baseRes.axes[ak]?.title || ak,
          left: baseRes.axes[ak]?.left || '',
          right: baseRes.axes[ak]?.right || '',
          leftName: baseRes.axes[ak]?.leftName || '',
          rightName: baseRes.axes[ak]?.rightName || '',
          leftPct: baseRes.axes[ak]?.leftPct ?? 50,
          winner: baseRes.axes[ak]?.winner || '',
        }])),
      };
      const firstMiss = st.questions.findIndex((q) => cleaned[q.id] === undefined);
      st.index = firstMiss !== -1 ? firstMiss : Math.max(0, st.questions.length - 1);
      st.page = Math.floor(st.index / PAGE_SIZE);
      st.sheetOpen = false;
      st.screen = 'quiz';
      saveDraft();
      render();
      scrollQuizTop();
      const kept = Object.keys(cleaned).length;
      notify(`已保留前 ${kept} 题答案，接着补答剩余 ${Math.max(0, targetCount - kept)} 题`);
    }

    function toggleFlag(qNo, btnEl) {
      if (st.flagged.has(qNo)) st.flagged.delete(qNo);
      else if (st.flagged.size >= 10) { notify('单次最多标记 10 道难答题'); return; }
      else st.flagged.add(qNo);
      const on = st.flagged.has(qNo);
      if (btnEl) {
        btnEl.classList.toggle('is-flagged', on);
        btnEl.setAttribute('aria-pressed', String(on));
        btnEl.textContent = on ? '已标难答' : '难答';
      }
      saveDraft();
    }

    function firstUnansweredIdx(from = 0) {
      for (let i = from; i < st.questions.length; i++) {
        if (st.answers[st.questions[i].id] === undefined) return i;
      }
      for (let i = 0; i < from; i++) {
        if (st.answers[st.questions[i].id] === undefined) return i;
      }
      return -1;
    }

    function firstUnansweredInPage(pageIdx, afterIdx = -1) {
      const start = pageIdx * PAGE_SIZE;
      const end = Math.min(start + PAGE_SIZE, st.questions.length);
      for (let i = Math.max(start, afterIdx + 1); i < end; i++) {
        if (st.answers[st.questions[i].id] === undefined) return i;
      }
      for (let i = start; i <= Math.min(afterIdx, end - 1); i++) {
        if (st.answers[st.questions[i].id] === undefined) return i;
      }
      return -1;
    }

    function submitQuiz() {
      clearTimeout(st.autoTimer);
      const miss = firstUnansweredIdx(0);
      if (miss !== -1) {
        const left = st.questions.length - answeredCount();
        notify(`还有 ${left} 题没选，已跳到第 ${miss + 1} 题`);
        st.index = miss;
        st.page = Math.floor(miss / PAGE_SIZE);
        st.sheetOpen = false;
        render();
        requestAnimationFrame(() => scrollRowIntoView(miss, true));
        return;
      }
      const res = computeResult(st.count, st.questions, st.answers, data);
      res.flaggedQs = [...st.flagged].sort((a, b) => a - b);
      if (st.prevResult && st.prevResult.count < st.count) {
        res.prevResult = st.prevResult;
      }
      st.prevResult = null;
      if (!ephemeral) {
        delLS(savePrefix + st.count);
        if (typeof onDraftChange === 'function') onDraftChange(null);
        const hist = readHistory();
        hist.unshift(res);
        writeLS(historyKey, hist.slice(0, 15));
      }
      notify('');
      if (typeof onResult === 'function') onResult(res, data.PROFILES[res.code] || null, { persist: !ephemeral });
      st.result = res;
      st.facetsOpen = false;
      st.screen = 'result';
      render();
      window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
    }

    function goToPage(nextPage, focusIdx = null, doScroll = true) {
      clearTimeout(st.autoTimer);
      const tp = totalPagesOf();
      st.page = Math.min(Math.max(0, nextPage), tp - 1);
      const start = st.page * PAGE_SIZE;
      const end = Math.min(start + PAGE_SIZE, st.questions.length) - 1;
      if (focusIdx != null) {
        st.index = Math.min(Math.max(start, focusIdx), end);
      } else {
        const miss = firstUnansweredInPage(st.page, -1);
        st.index = miss !== -1 ? miss : start;
      }
      saveDraft();
      render();
      if (doScroll) scrollQuizTop();
    }

    function goToSingle(nextIdx) {
      clearTimeout(st.autoTimer);
      st.index = Math.min(Math.max(0, nextIdx), st.questions.length - 1);
      st.page = Math.floor(st.index / PAGE_SIZE);
      saveDraft();
      render();
    }

    function scrollRowIntoView(qIdx, force = false) {
      if (!ui || !ui.rows) return;
      const row = ui.rows.get(qIdx);
      if (!row || !row.isConnected) return;
      const r = row.getBoundingClientRect();
      const vh = window.innerHeight || 800;
      if (force || isNarrow() || r.top < 140 || r.bottom > vh - 72) {
        row.scrollIntoView({
          behavior: prefersReducedMotion() ? 'auto' : 'smooth',
          block: 'center',
        });
      }
    }

    function setActiveRow(nextIdx, autoScroll = false) {
      st.index = Math.min(Math.max(0, nextIdx), st.questions.length - 1);
      if (!ui || !ui.rows) return;
      ui.rows.forEach((node, idx) => {
        node.classList.toggle('is-active', idx === st.index);
      });
      if (ui.sheetCells) {
        ui.sheetCells.forEach((node, idx) => {
          node.classList.toggle('is-cur', idx === st.index);
        });
      }
      if (autoScroll) scrollRowIntoView(st.index, false);
    }

    function syncProgressBar() {
      if (!ui) return;
      const total = st.questions.length;
      const done = answeredCount();
      const pct = Math.round((done / Math.max(1, total)) * 100);
      const tp = totalPagesOf();
      const curPage = pref.mode === 'page' ? st.page : Math.floor(st.index / PAGE_SIZE);
      if (ui.chapter) {
        ui.chapter.textContent = segmentedScale
          ? `${done} / ${total}`
          : `第 ${cnOf(curPage + 1)} / ${cnOf(tp)} 叶 · 已选 ${done} / ${total}`;
      }
      if (ui.eta) ui.eta.textContent = etaText(total - done);
      if (ui.pct) ui.pct.textContent = `${pct}%`;
      if (ui.fill) ui.fill.style.width = `${pct}%`;
      if (ui.leafBadge) {
        const ld = leafDoneCount(st.page);
        ui.leafBadge.textContent = `${ld} / ${Math.min(PAGE_SIZE, total - st.page * PAGE_SIZE)}`;
        ui.leafBadge.classList.toggle('is-full', ld >= Math.min(PAGE_SIZE, total - st.page * PAGE_SIZE));
      }
      if (ui.submitBtn) {
        ui.submitBtn.textContent = segmentedScale
          ? (done === total ? '查看结果' : `还剩 ${total - done} 题`)
          : (done === total ? '看测试结果 →' : `检查未选题（余 ${total - done}）`);
      }
      if (ui.quickSubmit) {
        ui.quickSubmit.hidden = done < total;
      }
    }

    /** 分页快刷：原地更新当前行（0ms 阻塞、不闪屏） */
    function chooseInPage(q, qIdx, rawVal, viaKeyboard = false) {
      clearTimeout(st.autoTimer);
      const wasAnswered = st.answers[q.id] !== undefined;
      st.answers[q.id] = rawVal;
      saveDraft();

      if (ui && ui.rows) {
        const row = ui.rows.get(qIdx);
        if (row) {
          row.classList.add('is-answered');
          row.querySelectorAll('.xj-seg-opt, .mbti-dot-btn').forEach((btn) => {
            const on = Number(btn.dataset.val) === rawVal;
            btn.classList.toggle('is-picked', on);
            btn.setAttribute('aria-checked', String(on));
          });
        }
        if (ui.sheetCells) {
          const cell = ui.sheetCells.get(qIdx);
          if (cell) cell.classList.add('is-done');
        }
      }

      const start = st.page * PAGE_SIZE;
      const end = Math.min(start + PAGE_SIZE, st.questions.length);
      const pageFull = leafDoneCount(st.page) >= (end - start);
      const allDone = answeredCount() === st.questions.length;
      const tp = totalPagesOf();

      syncProgressBar();

      // 若刚补完最后一道漏题，停在当前叶并提示交卷，不再往后翻叶
      if (!wasAnswered && allDone) {
        setActiveRow(qIdx, false);
        notify(segmentedScale ? '全部答完，点「查看结果」即可' : '全部答完啦，点「看测试结果」即可查看');
        const targetBtn = ui && (ui.submitBtn || ui.quickSubmit);
        if (targetBtn && !targetBtn.hidden) {
          targetBtn.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'nearest' });
        }
        return;
      }

      // 键盘：0ms 立即推进到下一行；若本叶已满且非末叶且开启自动翻页，轻停 120ms 翻到下一叶
      if (viaKeyboard) {
        if (qIdx + 1 < end) {
          setActiveRow(qIdx + 1, true);
          saveDraft();
          return;
        }
        if (pageFull && pref.autoNext && st.page < tp - 1) {
          const originPage = st.page;
          st.autoTimer = setTimeout(() => {
            if (st.screen === 'quiz' && pref.mode === 'page' && st.page === originPage) {
              goToPage(originPage + 1);
            }
          }, 120);
          return;
        }
        const missInLeaf = firstUnansweredInPage(st.page, qIdx);
        if (missInLeaf !== -1) {
          setActiveRow(missInLeaf, true);
          saveDraft();
        } else {
          setActiveRow(qIdx, false);
        }
        return;
      }

      // 鼠标 / 触屏：如果是首次答完本叶最后一题，开启自动翻页时翻到下一叶
      const nextMiss = firstUnansweredInPage(st.page, qIdx);
      if (nextMiss !== -1) {
        if (segmentedScale) {
          setActiveRow(nextMiss, false);
          if (!wasAnswered) {
            const originPage = st.page;
            st.autoTimer = setTimeout(() => {
              if (st.screen === 'quiz' && pref.mode === 'page' && st.page === originPage) {
                scrollRowIntoView(nextMiss, false);
              }
            }, 220);
          }
        } else {
          setActiveRow(nextMiss, isNarrow());
        }
        saveDraft();
      } else {
        setActiveRow(qIdx, false);
        if (!wasAnswered && pageFull && pref.autoNext && st.page < tp - 1) {
          const originPage = st.page;
          st.autoTimer = setTimeout(() => {
            if (st.screen === 'quiz' && pref.mode === 'page' && st.page === originPage) {
              goToPage(originPage + 1);
            }
          }, segmentedScale ? 240 : 180);
        }
      }
    }

    /** 单题专注：键盘 0ms 秒切，触屏/鼠标无长延迟 */
    function chooseInSingle(q, rawVal, viaKeyboard = false) {
      clearTimeout(st.autoTimer);
      st.answers[q.id] = rawVal;
      const canAdvance = pref.autoNext && st.index < st.questions.length - 1;
      if (canAdvance && viaKeyboard) {
        st.index += 1;
        st.page = Math.floor(st.index / PAGE_SIZE);
        saveDraft();
        render();
        return;
      }
      saveDraft();
      render();
      if (canAdvance) {
        const originIdx = st.index;
        st.autoTimer = setTimeout(() => {
          if (st.screen === 'quiz' && pref.mode === 'single' && st.index === originIdx && st.index < st.questions.length - 1) {
            st.index += 1;
            st.page = Math.floor(st.index / PAGE_SIZE);
            saveDraft();
            render();
          }
        }, 70);
      }
    }

    function onKeyDown(e) {
      if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
      if (st.screen !== 'quiz' || !document.body.contains(container)) return;
      if (document.body.dataset.view && document.body.dataset.view !== 'game') return;
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;

      const key = e.key;
      const numIdx = { '1': 0, '2': 1, '3': 2, '4': 3, '5': 4 }[key];
      if (numIdx !== undefined) {
        const q = st.questions[st.index];
        const opt = SCALE[numIdx];
        if (!q || !opt) return;
        e.preventDefault();
        if (pref.mode === 'page') {
          if (Math.floor(st.index / PAGE_SIZE) !== st.page) {
            st.index = st.page * PAGE_SIZE;
          }
          chooseInPage(st.questions[st.index], st.index, opt.v, true);
        } else {
          chooseInSingle(q, opt.v, true);
        }
        return;
      }

      if (pref.mode === 'page') {
        if (key === 'ArrowUp' || key === 'k' || key === 'K') {
          if (st.index > 0) {
            e.preventDefault();
            const next = st.index - 1;
            const np = Math.floor(next / PAGE_SIZE);
            if (np !== st.page) goToPage(np, next, false);
            else { setActiveRow(next, true); saveDraft(); }
          }
        } else if (key === 'ArrowDown' || key === 'j' || key === 'J') {
          if (st.index < st.questions.length - 1) {
            e.preventDefault();
            const next = st.index + 1;
            const np = Math.floor(next / PAGE_SIZE);
            if (np !== st.page) goToPage(np, next, false);
            else { setActiveRow(next, true); saveDraft(); }
          }
        } else if (key === 'ArrowLeft' && st.page > 0) {
          e.preventDefault();
          goToPage(st.page - 1);
        } else if (key === 'ArrowRight' && st.page < totalPagesOf() - 1) {
          e.preventDefault();
          goToPage(st.page + 1);
        } else if (key === 'Enter' && answeredCount() === st.questions.length && document.activeElement?.tagName !== 'BUTTON') {
          e.preventDefault();
          submitQuiz();
        }
      } else {
        if (key === 'ArrowLeft' && st.index > 0) {
          e.preventDefault();
          goToSingle(st.index - 1);
        } else if (key === 'ArrowRight' && st.index < st.questions.length - 1) {
          e.preventDefault();
          goToSingle(st.index + 1);
        } else if (key === 'Enter' && answeredCount() === st.questions.length && document.activeElement?.tagName !== 'BUTTON') {
          e.preventDefault();
          submitQuiz();
        }
      }
    }

    if (window.__xinjingMbtiKey) document.removeEventListener('keydown', window.__xinjingMbtiKey);
    window.__xinjingMbtiKey = onKeyDown;
    document.addEventListener('keydown', onKeyDown);

    // 切离游戏页时取消自动翻页计时器
    if (window.__xinjingMbtiRoute) window.removeEventListener('pf:route', window.__xinjingMbtiRoute);
    window.__xinjingMbtiRoute = () => {
      if (document.body.dataset.view !== 'game') clearTimeout(st.autoTimer);
    };
    window.addEventListener('pf:route', window.__xinjingMbtiRoute);

    // ---------------- 视图 1：选档入口 ----------------
    function renderLanding() {
      ui = null;
      const wrap = el('div', 'mbti-landing');

      const intro = el('header', 'mbti-intro');
      const top = el('div', 'mbti-intro-top');
      const titleBox = el('div');
      titleBox.append(
        el('p', 'mbti-en', `${brandHead} · 语境量表测试`),
        el('h2', null, 'MBTI 十六型人格测试')
      );
      const stamp = el('span', 'mbti-stamp');
      stamp.setAttribute('aria-hidden', 'true');
      stamp.append(el('span', null, '心'), el('span', null, '镜'));
      top.append(titleBox, stamp);

      const lead = el(
        'p',
        'mbti-lead',
        segmentedScale
          ? '全是生活里常见的小事，按第一感觉直接选像不像自己就行。选短版很快测完，想测更准也能随时接着补题。'
          : '二十个常见生活场景分叶，每题一句大白话短陈述配固定五档圆点；人人都好代入，200 题 15 分钟内即可答完。'
      );
      intro.append(top, lead);
      wrap.append(intro);

      const hist = readHistory();
      const latestUpgradeBase = hist.find((h) => h && h.mode === 'folio5' && h.answers && Object.keys(h.answers).length >= h.count && h.count < 200) || null;

      const grid = el('div', 'mbti-tiers is-tier4');
      TIERS.forEach((t) => {
        const draft = ephemeral ? null : readLS(savePrefix + t.count, null);
        const answered = draft && draft.answers
          ? Object.values(draft.answers).filter((v) => typeof v === 'number' && VALID_VALS.has(v)).length
          : 0;
        const card = el('section', 'mbti-tier');
        const head = el('div', 'mbti-tier-head');
        head.append(
          el('span', 'mbti-tier-num', String(t.count)),
          el('span', 'mbti-tier-unit', '题'),
          el('span', 'mbti-tier-tag', t.tag)
        );
        card.append(
          head,
          el('h3', 'mbti-tier-name', t.name),
          el('p', 'mbti-tier-time', t.time),
          el('p', 'mbti-tier-desc', t.desc)
        );
        const acts = el('div', 'mbti-tier-acts');
        if (answered > 0 && answered <= t.count) {
          const contLabel = answered === t.count ? `继续并交卷 (${t.count}/${t.count}) →` : `继续 (${answered}/${t.count}) →`;
          const cont = el('button', 'btn btn-primary', contLabel);
          cont.type = 'button';
          cont.addEventListener('click', () => startTier(t.count, true));
          const restart = el('button', 'btn btn-ghost', '重来');
          restart.type = 'button';
          restart.addEventListener('click', () => {
            if (confirm(`清空 ${t.count} 题版已选的 ${answered} 题并重新开始？`)) startTier(t.count, false);
          });
          acts.append(cont, restart);
        } else if (latestUpgradeBase && t.count > latestUpgradeBase.count) {
          const delta = t.count - latestUpgradeBase.count;
          const up = el('button', 'btn btn-primary', `保留已答补测 (+${delta} 题) →`);
          up.type = 'button';
          up.addEventListener('click', () => upgradeFromResult(t.count, latestUpgradeBase));
          const fresh = el('button', 'btn btn-ghost', '重头测');
          fresh.type = 'button';
          fresh.addEventListener('click', () => startTier(t.count, false));
          acts.append(up, fresh);
        } else {
          const go = el('button', 'btn btn-primary', `开始 ${t.count} 题 →`);
          go.type = 'button';
          go.addEventListener('click', () => startTier(t.count, false));
          acts.append(go);
        }
        card.append(acts);
        grid.append(card);
      });

      if (segmentedScale) {
        const tierNote = el('p', 'xj-tier-note');
        tierNote.append(el('b', null, '支持补测：'), `先做 ${TIERS[0].count} 题速测约 3–4 分钟，喜欢再接着补答，已答题目自动保留，不用重做。`);
        wrap.append(el('p', 'xj-cover-meta', ephemeral ? '4 个题量可选 · 阅后即焚，本卷不保存进度与结果' : '4 个题量可选 · 做完短版可接着补题，不用重做 · 不用登录 · 答案只存本机'), tierNote, grid);
      } else if (showSpecCard) {
        const cover = el('div', 'xj-cover-grid');
        const mainCol = el('div', 'xj-cover-main');
        mainCol.append(grid);
        const side = el('aside', 'xj-spec-card');
        side.append(el('span', 'xj-spec-grade is-s', 'S 级四档 · 支持保留已答补测'));
        const dl = el('dl', 'xj-spec-list');
        const addSpec = (k, v) => {
          const d = el('div');
          d.append(el('dt', null, k), el('dd', null, v));
          dl.append(d);
        };
        addSpec('覆盖维度', '4 大主轴 · 20 项子维度');
        addSpec('结果画像', '16 型完整档案 + Grant 功能栈');
        addSpec('分档嵌套', '60 ⊂ 100 ⊂ 150 ⊂ 200 题');
        addSpec('作答方式', segmentedScale ? '五档直选 · 分页 / 单题' : '五档圆点 · 分叶快刷 / 单题');
        addSpec('隐私承诺', '纯本机计算 · 不上传选项');
        side.append(dl);
        side.append(el('p', 'xj-spec-tip', '先做 60 题速测即可随时保留答案升级到更深档位，无需重复作答。'));
        cover.append(mainCol, side);
        wrap.append(cover);
      } else {
        wrap.append(grid);
      }

      if (hist.length) {
        const hSec = el('section', 'mbti-history');
        const hHead = el('div', 'mbti-hist-head');
        hHead.append(el('h3', 'card-title', '上次测过的记录'));
        const clr = el('button', 'mbti-link-btn', '清空');
        clr.type = 'button';
        clr.addEventListener('click', () => {
          if (confirm('清空本机保存的 MBTI 测试记录？')) {
            delLS(historyKey);
            if (typeof onClearLocal === 'function') onClearLocal('mbti');
            render();
          }
        });
        hHead.append(clr);
        hSec.append(hHead);

        const ul = el('ul', 'mbti-hist-list');
        hist.forEach((item) => {
          const prof = data.PROFILES[item.code] || { name: '' };
          const li = el('li', 'mbti-hist-item');
          const btn = el('button', 'mbti-hist-open');
          btn.type = 'button';
          const tagSuffix = item.mode === 'folio5' ? '' : ' · 旧情景版';
          btn.append(
            el('strong', 'mbti-hist-code', item.code),
            el('span', 'mbti-hist-name', prof.name),
            el('span', 'mbti-hist-meta', `${item.count} 题${tagSuffix} · ${formatTime(item.at)}`),
            el('span', 'mbti-hist-go', '重看 →')
          );
          btn.addEventListener('click', () => {
            st.result = item;
            st.facetsOpen = false;
            st.screen = 'result';
            render();
            window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
          });
          li.append(btn);
          ul.append(li);
        });
        hSec.append(ul);
        wrap.append(hSec);
      }

      wrap.append(el(
        'p',
        'mbti-disclaimer',
        showTrademarkNote
          ? '趣味自测，进度与结果仅存本机，不上传任何数据。注：MBTI® 为 The Myers-Briggs Company 注册商标，本站为基于公开十六型概念框架的原创非官方自测。'
          : '趣味自测，进度与结果仅存本机，不上传任何数据。'
      ));
      container.append(wrap);
    }

    // ---------------- 视图 2：答题界面 ----------------
    function renderDotScale(q, qIdx, isSingle) {
      const picked = st.answers[q.id];
      if (segmentedScale) {
        const box = el('div', `xj-segbar${isSingle ? ' is-single' : ''}`);
        box.setAttribute('role', 'radiogroup');
        box.setAttribute('aria-label', `第 ${qIdx + 1} 题：${q.text}`);
        SCALE.forEach((opt) => {
          const active = picked === opt.v;
          const btn = el('button', `xj-seg-opt${active ? ' is-picked' : ''}`);
          btn.type = 'button';
          btn.dataset.val = String(opt.v);
          btn.dataset.tone = opt.tone;
          btn.dataset.mag = String(Math.abs(opt.v));
          btn.setAttribute('role', 'radio');
          btn.setAttribute('aria-checked', String(active));
          btn.setAttribute('aria-label', `${opt.label}（快捷键 ${opt.key}）`);
          btn.title = `${opt.label} (${opt.key})`;
          btn.append(el('span', 'xj-opt-lbl', opt.label), el('span', 'xj-opt-key', opt.key));
          btn.addEventListener('click', (e) => {
            e.stopPropagation();
            if (isSingle) chooseInSingle(q, opt.v, false);
            else chooseInPage(q, qIdx, opt.v, false);
          });
          box.append(btn);
        });
        return box;
      }
      const box = el('div', isSingle ? 'mbti-dots is-single' : 'mbti-dots');
      box.setAttribute('role', 'radiogroup');
      box.setAttribute('aria-label', `第 ${qIdx + 1} 题：${q.text}`);

      SCALE.forEach((opt) => {
        const active = picked === opt.v;
        const btn = el('button', `mbti-dot-btn${active ? ' is-picked' : ''}`);
        btn.type = 'button';
        btn.dataset.val = String(opt.v);
        btn.dataset.tone = opt.tone;
        btn.dataset.mag = String(Math.abs(opt.v));
        btn.setAttribute('role', 'radio');
        btn.setAttribute('aria-checked', String(active));
        btn.setAttribute('aria-label', `${opt.label}（快捷键 ${opt.key}）`);
        btn.title = `${opt.label} (${opt.key})`;
        const ring = el('span', 'mbti-dot');
        ring.setAttribute('aria-hidden', 'true');
        btn.append(ring);
        if (isSingle) {
          btn.append(
            el('span', 'mbti-dot-lbl', opt.label),
            el('span', 'mbti-dot-key', opt.key)
          );
        }
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          if (isSingle) chooseInSingle(q, opt.v, false);
          else chooseInPage(q, qIdx, opt.v, false);
        });
        box.append(btn);
      });
      return box;
    }

    function renderQuiz() {
      const total = st.questions.length;
      const done = answeredCount();
      const pct = Math.round((done / Math.max(1, total)) * 100);
      const tp = totalPagesOf();
      const curPage = pref.mode === 'page' ? st.page : Math.floor(st.index / PAGE_SIZE);

      ui = {
        chapter: null,
        eta: null,
        pct: null,
        fill: null,
        leafBadge: null,
        submitBtn: null,
        quickSubmit: null,
        rows: new Map(),
        sheetCells: new Map(),
      };

      const wrap = el('div', 'mbti-quiz');

      // 吸顶极简进度栏
      const bar = el('div', segmentedScale ? 'mbti-bar is-compact' : 'mbti-bar');
      if (segmentedScale) {
        const line = el('div', 'mbti-bar-line');
        const backBtn = el('button', 'mbti-link-btn', '← 返回');
        backBtn.type = 'button';
        backBtn.title = ephemeral ? '返回选档（本卷不保存进度）' : '返回选档（进度已自动保存在本机）';
        backBtn.addEventListener('click', () => {
          clearTimeout(st.autoTimer);
          saveDraft();
          st.screen = 'landing';
          render();
        });
        const statMid = el('div', 'mbti-bar-stat');
        ui.chapter = el('strong', 'mbti-chapter', `${done} / ${total}`);
        ui.eta = el('span', 'mbti-eta', etaText(total - done));
        statMid.append(ui.chapter, el('span', 'mbti-bar-sep', '·'), ui.eta);
        const modeBtns = el('div', 'mbti-mode-tools');
        const mBtn = el('button', 'mbti-text-btn', pref.mode === 'page' ? '单题' : '分页');
        mBtn.type = 'button';
        mBtn.addEventListener('click', () => {
          clearTimeout(st.autoTimer);
          pref.mode = pref.mode === 'page' ? 'single' : 'page';
          st.page = Math.floor(st.index / PAGE_SIZE);
          writeLS(prefKey, pref);
          render();
        });
        const sheetBtn = el('button', 'mbti-text-btn', st.sheetOpen ? '收起' : '题卡');
        sheetBtn.type = 'button';
        sheetBtn.setAttribute('aria-expanded', String(st.sheetOpen));
        sheetBtn.addEventListener('click', () => { st.sheetOpen = !st.sheetOpen; render(); });
        modeBtns.append(mBtn, sheetBtn);
        line.append(backBtn, statMid, modeBtns);
        const progTrack = el('div', 'mbti-prog-track');
        ui.fill = el('i');
        ui.fill.style.width = `${pct}%`;
        progTrack.append(ui.fill);
        bar.append(line, progTrack);
      } else {
        const topRow = el('div', 'mbti-bar-top');
        const backBtn = el('button', 'mbti-link-btn', '← 换题量');
        backBtn.type = 'button';
        backBtn.title = ephemeral ? '本卷不保存进度' : '进度已自动保存在本机';
        backBtn.addEventListener('click', () => {
          clearTimeout(st.autoTimer);
          saveDraft();
          st.screen = 'landing';
          render();
        });

        const modeBtns = el('div', 'mbti-mode-tools');
        const mBtn = el('button', 'mbti-chip-btn', pref.mode === 'page' ? '单题专注' : '分页快刷');
        mBtn.type = 'button';
        mBtn.addEventListener('click', () => {
          clearTimeout(st.autoTimer);
          pref.mode = pref.mode === 'page' ? 'single' : 'page';
          st.page = Math.floor(st.index / PAGE_SIZE);
          writeLS(prefKey, pref);
          render();
        });
        const sheetBtn = el('button', 'mbti-chip-btn', st.sheetOpen ? '收起题卡' : '题卡');
        sheetBtn.type = 'button';
        sheetBtn.setAttribute('aria-expanded', String(st.sheetOpen));
        sheetBtn.addEventListener('click', () => { st.sheetOpen = !st.sheetOpen; render(); });
        modeBtns.append(mBtn, sheetBtn);
        topRow.append(backBtn, modeBtns);

        const progMeta = el('div', 'mbti-prog-meta');
        ui.chapter = el('span', 'mbti-chapter', `第 ${cnOf(curPage + 1)} / ${cnOf(tp)} 叶 · 已选 ${done} / ${total}`);
        const rightMeta = el('span', 'mbti-prog-right');
        ui.eta = el('span', 'mbti-eta', etaText(total - done));
        ui.pct = el('b', null, `${pct}%`);
        rightMeta.append(ui.eta, document.createTextNode(' · '), ui.pct);
        progMeta.append(ui.chapter, rightMeta);

        const progTrack = el('div', 'mbti-prog-track');
        ui.fill = el('i');
        ui.fill.style.width = `${pct}%`;
        progTrack.append(ui.fill);

        bar.append(topRow, progMeta, progTrack);

        // 移动端分页吸顶微型五档图例，滚动时始终对齐下方五列圆点
        if (pref.mode === 'page') {
          const mobLegend = el('div', 'mbti-mob-legend');
          mobLegend.setAttribute('aria-hidden', 'true');
          SCALE.forEach((opt) => mobLegend.append(el('span', null, opt.label)));
          bar.append(mobLegend);
        }
      }

      wrap.append(bar);

      // 题卡（按语境叶分组，方便快速跳叶或补漏）
      if (st.sheetOpen) {
        const sheet = el('div', 'mbti-sheet');
        const shHead = el('div', 'mbti-sheet-head');
        shHead.append(el('span', null, '按叶跳转（黛青为已选）'));
        const miss = firstUnansweredIdx(0);
        if (miss !== -1) {
          const jump = el('button', 'mbti-link-btn', `跳到下一未选 (#${miss + 1})`);
          jump.type = 'button';
          jump.addEventListener('click', () => {
            st.index = miss;
            st.page = Math.floor(miss / PAGE_SIZE);
            st.sheetOpen = false;
            render();
            requestAnimationFrame(() => scrollRowIntoView(miss, true));
          });
          shHead.append(jump);
        }
        const groups = el('div', 'mbti-sheet-folios');
        for (let p = 0; p < tp; p++) {
          const fMeta = st.folios[p] || { cn: cnOf(p + 1), title: `第${cnOf(p + 1)}叶` };
          const gRow = el('div', `mbti-sheet-row${p === curPage ? ' is-cur-leaf' : ''}`);
          const fBtn = el('button', 'mbti-sheet-ftitle', `${fMeta.cn} · ${fMeta.title}`);
          fBtn.type = 'button';
          fBtn.addEventListener('click', () => {
            st.sheetOpen = false;
            if (pref.mode === 'page') goToPage(p);
            else goToSingle(p * PAGE_SIZE);
          });
          const cells = el('div', 'mbti-sheet-cells');
          const s0 = p * PAGE_SIZE;
          const s1 = Math.min(s0 + PAGE_SIZE, total);
          for (let idx = s0; idx < s1; idx++) {
            const q = st.questions[idx];
            const isDone = st.answers[q.id] !== undefined;
            const isCur = idx === st.index;
            const b = el('button', `mbti-cell${isDone ? ' is-done' : ''}${isCur ? ' is-cur' : ''}`, String(idx + 1));
            b.type = 'button';
            b.addEventListener('click', () => {
              st.sheetOpen = false;
              if (pref.mode === 'page') {
                goToPage(p, idx, false);
                requestAnimationFrame(() => scrollRowIntoView(idx, true));
              } else {
                goToSingle(idx);
              }
            });
            ui.sheetCells.set(idx, b);
            cells.append(b);
          }
          gRow.append(fBtn, cells);
          groups.append(gRow);
        }
        sheet.append(shHead, groups);
        wrap.append(sheet);
      }

      if (pref.mode === 'page') {
        const start = st.page * PAGE_SIZE;
        const slice = st.questions.slice(start, start + PAGE_SIZE);
        const fMeta = st.folios[st.page] || slice[0]?.folio || { cn: cnOf(st.page + 1), title: '日常语境', cue: '' };
        if (st.index < start || st.index >= start + slice.length) {
          const miss = firstUnansweredInPage(st.page, -1);
          st.index = miss !== -1 ? miss : start;
        }

        const leaf = el('section', 'mbti-leaf');

        // 语境叶页眉：把场景提到页眉，10 题共享同一代入感
        const fHead = el('header', 'mbti-folio-head');
        const fLeft = el('div', 'mbti-folio-id');
        const noBox = el('span', 'mbti-folio-no', fMeta.cn);
        noBox.setAttribute('aria-hidden', 'true');
        const fText = el('div', 'mbti-folio-copy');
        fText.append(
          el('h3', 'mbti-folio-title', `第${fMeta.cn}叶 · ${fMeta.title}`),
          el('p', 'mbti-folio-cue', fMeta.cue || '')
        );
        fLeft.append(noBox, fText);

        const fRight = el('div', 'mbti-folio-right');
        const ms = milestoneOf(st.page, tp);
        if (ms) fRight.append(el('span', 'mbti-milestone', ms));
        const ld = leafDoneCount(st.page);
        ui.leafBadge = el('span', `mbti-leaf-stat${ld >= slice.length ? ' is-full' : ''}`, `${ld} / ${slice.length}`);
        fRight.append(ui.leafBadge);
        fHead.append(fLeft, fRight);
        leaf.append(fHead);

        // 桌面端五档列头（传统圆点模式使用；分段直选模式自带文字无需列头）
        if (!segmentedScale) {
          const cols = el('div', 'mbti-scale-cols');
          cols.setAttribute('aria-hidden', 'true');
          cols.append(el('span', 'mbti-scale-hint', '按第一直觉点选，不必细抠'));
          const colNames = el('div', 'mbti-scale-labels');
          SCALE.forEach((opt) => {
            const s = el('span', `is-${opt.tone}`);
            s.append(document.createTextNode(opt.label), el('small', null, opt.key));
            colNames.append(s);
          });
          cols.append(colNames);
          leaf.append(cols);
        }

        // 10 行紧凑陈述句 + 选项
        const list = el('div', segmentedScale ? 'mbti-llist is-seg' : 'mbti-llist');
        slice.forEach((q, offset) => {
          const qIdx = start + offset;
          const isAns = st.answers[q.id] !== undefined;
          const isAct = qIdx === st.index;
          const row = el('article', `mbti-lrow${segmentedScale ? ' is-seg' : ''}${isAns ? ' is-answered' : ''}${isAct ? ' is-active' : ''}`);
          const stmt = el('div', 'mbti-lrow-stmt');
          const qNo = qIdx + 1;
          stmt.append(
            el('span', 'mbti-lrow-no', String(qNo).padStart(2, '0')),
            el('p', 'mbti-lrow-text', q.text)
          );
          if (showSpecCard) {
            const flg = st.flagged.has(qNo);
            const fBtn = el('button', `mbti-flag-btn${flg ? ' is-flagged' : ''}`, flg ? '已标难答' : '难答');
            fBtn.type = 'button';
            fBtn.title = '觉得这题含糊难答？点此轻标，交卷后可在反馈中附带给作者润色';
            fBtn.setAttribute('aria-pressed', String(flg));
            fBtn.addEventListener('click', (ev) => { ev.stopPropagation(); toggleFlag(qNo, fBtn); });
            stmt.append(fBtn);
          }
          row.append(stmt, renderDotScale(q, qIdx, false));
          row.addEventListener('click', () => { setActiveRow(qIdx, false); saveDraft(); });
          ui.rows.set(qIdx, row);
          list.append(row);
        });
        leaf.append(list);

        // 底部翻叶栏 + 自动翻叶开关
        const pnav = el('div', 'mbti-pnav');
        const prev = el('button', 'btn btn-ghost', segmentedScale ? '← 上一页' : '← 上一叶');
        prev.type = 'button';
        prev.disabled = st.page === 0;
        prev.addEventListener('click', () => goToPage(st.page - 1));

        const mid = el('div', 'mbti-pnav-mid');
        const autoLbl = el('label', 'mbti-auto-lbl');
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.checked = !!pref.autoNext;
        cb.addEventListener('change', () => { pref.autoNext = cb.checked; writeLS(prefKey, pref); });
        autoLbl.append(cb, segmentedScale ? ' 答满自动翻页' : ' 叶满自动翻');
        mid.append(el('span', 'mbti-pinfo', segmentedScale ? `第 ${st.page + 1} / ${tp} 页` : `${st.page + 1} / ${tp} 叶`), autoLbl);

        const rightBox = el('div', 'mbti-pnav-right');
        if (st.page < tp - 1) {
          ui.quickSubmit = el('button', 'btn btn-primary', segmentedScale ? '查看结果' : '看测试结果 →');
          ui.quickSubmit.type = 'button';
          ui.quickSubmit.hidden = done < total;
          ui.quickSubmit.addEventListener('click', submitQuiz);

          const nxt = el('button', 'btn btn-primary', segmentedScale ? '下一页 →' : '下一叶 →');
          nxt.type = 'button';
          nxt.addEventListener('click', () => goToPage(st.page + 1));
          rightBox.append(ui.quickSubmit, nxt);
        } else {
          ui.submitBtn = el('button', 'btn btn-primary', segmentedScale ? (done === total ? '查看结果' : `还剩 ${total - done} 题`) : (done === total ? '看测试结果 →' : `检查未选题（余 ${total - done}）`));
          ui.submitBtn.type = 'button';
          ui.submitBtn.addEventListener('click', submitQuiz);
          rightBox.append(ui.submitBtn);
        }
        pnav.append(prev, mid, rightBox);
        leaf.append(pnav);
        leaf.append(el('p', 'mbti-kbd-hint', segmentedScale ? '键盘 1–5 直选，↑ / ↓ 换题，← / → 翻页' : '键盘 1–5 零延迟快选（1 很像 · 3 看情况 · 5 很不像），↑ / ↓ 换行，← / → 翻叶'));

        wrap.append(leaf);
      } else {
        // 单题专注模式（可选）
        const q = st.questions[st.index];
        const fMeta = q.folio || st.folios[Math.floor(st.index / PAGE_SIZE)] || { cn: cnOf(curPage + 1), title: '日常语境', cue: '' };
        const card = el('article', 'mbti-qcard mbti-qcard-likert');

        const meta = el('div', 'mbti-qmeta');
        const left = el('div', 'mbti-qmeta-left');
        left.append(
          el('span', 'mbti-qnum', `${st.index + 1} / ${total}`),
          el('span', 'mbti-scene', `第${fMeta.cn}叶 · ${fMeta.title}`)
        );
        meta.append(left);

        const autoLbl = el('label', 'mbti-auto-lbl');
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.checked = !!pref.autoNext;
        cb.addEventListener('change', () => { pref.autoNext = cb.checked; writeLS(prefKey, pref); });
        autoLbl.append(cb, ' 选后自动下一题');
        const rightMeta = el('div', 'mbti-qmeta-right');
        if (showSpecCard) {
          const qNo = st.index + 1;
          const flg = st.flagged.has(qNo);
          const fBtn = el('button', `mbti-flag-btn${flg ? ' is-flagged' : ''}`, flg ? '已标难答' : '难答');
          fBtn.type = 'button';
          fBtn.setAttribute('aria-pressed', String(flg));
          fBtn.addEventListener('click', () => toggleFlag(qNo, fBtn));
          rightMeta.append(fBtn);
        }
        rightMeta.append(autoLbl);
        meta.append(rightMeta);

        const cue = fMeta.cue ? el('p', 'mbti-single-cue', fMeta.cue) : null;
        const qtext = el('p', 'mbti-qtext mbti-qtext-center', q.text);

        card.append(meta);
        if (cue) card.append(cue);
        card.append(qtext, renderDotScale(q, st.index, true));

        const nav = el('div', 'mbti-qnav');
        const prev = el('button', 'mbti-link-btn', '← 上一题');
        prev.type = 'button';
        prev.disabled = st.index === 0;
        prev.addEventListener('click', () => goToSingle(st.index - 1));
        nav.append(prev);

        const rightActs = el('div', 'mbti-qnav-right');
        if (st.index < total - 1) {
          const nxt = el('button', 'mbti-link-btn', '跳过 / 下一题 →');
          nxt.type = 'button';
          nxt.addEventListener('click', () => goToSingle(st.index + 1));
          rightActs.append(nxt);
        }
        if (st.index === total - 1 || done === total) {
          const sub = el('button', 'btn btn-primary', done === total ? '看测试结果 →' : `交卷（余 ${total - done} 题）`);
          sub.type = 'button';
          sub.addEventListener('click', submitQuiz);
          rightActs.append(sub);
        }
        nav.append(rightActs);
        card.append(nav);
        card.append(el('p', 'mbti-kbd-hint', '键盘 1–5 零延迟秒切（1 很像 · 3 看情况 · 5 很不像），← / → 切题'));
        wrap.append(card);
      }

      container.append(wrap);
    }

    // ---------------- 视图 3：结果报告 ----------------
    function renderResult() {
      ui = null;
      const r = st.result;
      const prof = data.PROFILES[r.code] || data.PROFILES.INTJ;
      const wrap = el('div', 'mbti-result');

      if (!ephemeral && segmentedScale && typeof resultLead === 'function') {
        const leadSlot = el('div', 'xj-lit-slot');
        resultLead(leadSlot, r);
        if (leadSlot.childNodes.length) wrap.append(leadSlot);
      }

      const hero = el('section', 'mbti-res-hero');
      const top = el('div', 'mbti-res-top');
      const left = el('div', 'mbti-res-id');
      left.append(
        el('span', 'mbti-res-meta', `${r.count} 题${modeLabelOf(r)} · ${formatTime(r.at)}`),
        el('div', 'mbti-res-code', r.code),
        el('h2', 'mbti-res-name', prof.name)
      );
      const seal = el('div', 'mbti-res-seal');
      seal.append(el('span', null, prof.group));
      top.append(left, seal);

      const motto = el('blockquote', 'mbti-res-motto', `「${prof.motto}」`);
      const sum = el('p', 'mbti-res-summary', prof.summary);
      hero.append(top, motto, sum);

      // 诚实边界、中立率与作答风格提示
      const near = neighborCodes(r);
      const midAxes = highNeutralAxes(r);
      const notes = [];
      if (near.length) {
        const desc = near.map(({ a, alt }) => `${a.left}/${a.right}（邻近 ${alt}）`).join('、');
        notes.push(`${desc} 接近中线，两种做法都比较顺手。`);
      }
      if (midAxes.length) {
        const desc = midAxes.map((a) => `${a.left}/${a.right}（${a.neutralPct}%）`).join('、');
        notes.push(`${desc} 超过三成选了「看情况」，该维倾向不明显。`);
      }
      if (typeof r.decisivePct === 'number') {
        if (r.mode === 'folio5') {
          const nPct = typeof r.neutralPct === 'number' ? r.neutralPct : 0;
          const mildPct = Math.max(0, 100 - r.decisivePct - nPct);
          notes.push(`作答分布：鲜明 ${r.decisivePct}% · 温和 ${mildPct}% · 看情况 ${nPct}%。`);
        } else {
          const styleText = r.decisivePct >= 62
            ? `${r.decisivePct}% 选了干脆偏向，风格鲜明。`
            : r.decisivePct <= 35
              ? `${100 - r.decisivePct}% 选了温和偏向，处事灵活。`
              : `干脆与温和选项各占 ${r.decisivePct}% / ${100 - r.decisivePct}%，节奏均衡。`;
          notes.push(styleText);
        }
      }
      if (notes.length) {
        hero.append(el('p', 'mbti-res-note', notes.join(' ')));
      }
      if (r.straightLine) {
        const sl = el('aside', 'xj-straight-note');
        sl.setAttribute('role', 'note');
        sl.textContent = `轻提示：本次有 ${r.straightLine.ratio}% 的题目选择了同一档选项（未改动你的得分）。若刚才只是随手快点，改天按第一直觉重测可能会更贴近真实的你。`;
        wrap.append(sl);
      }

      if (r.prevResult && r.prevResult.count < r.count) {
        const diffCard = el('section', 'xj-diff-card');
        diffCard.append(el('h3', 'card-title', `本次与较短档的差异（${r.prevResult.count} 题 → ${r.count} 题）`));
        const sameCode = r.prevResult.code === r.code;
        diffCard.append(el(
          'p',
          'xj-diff-lead',
          sameCode
            ? `补测后总型号保持为 ${r.code}，说明核心倾向比较稳定。`
            : `由上次的 ${r.prevResult.code} 变为 ${r.code}——题量增加后，原本靠近中线的维度往往会呈现更细微的平衡。`
        ));
        const dList = el('div', 'xj-diff-chips');
        ['EI', 'SN', 'TF', 'JP'].forEach((ak) => {
          const pa = r.prevResult.axes && r.prevResult.axes[ak];
          const ca = r.axes && r.axes[ak];
          if (!pa || !ca) return;
          const d = ca.leftPct - pa.leftPct;
          const flip = pa.winner && pa.winner !== ca.winner;
          const txt = `${ca.left}/${ca.right}：${pa.leftPct}% → ${ca.leftPct}%（${d === 0 ? '持平' : (d > 0 ? `+${d}%` : `${d}%`)}${flip ? ` · ${pa.winner}→${ca.winner}` : ''}）`;
          dList.append(el('span', `xj-diff-chip${flip ? ' is-flip' : ''}`, txt));
        });
        diffCard.append(dList);
        wrap.append(diffCard);
      }

      wrap.append(hero);

      const AXIS_PROSE = {
        EI: {
          L: {
            hi: '和人聊天、一起热闹会明显给你充电，你习惯边说边理清思路，气氛冷场时常会顺手接话暖场。',
            md: '你偏外向一点，和投缘的人待一起很开心，但热闹久了也同样需要留一点安静独处来回血。',
          },
          R: {
            hi: '安静独处才是你的充电站，你喜欢先在心里想透再开口，更偏爱三两个深交好友而不是大型应酬。',
            md: '你偏内向一点，平时更享受自己的节奏，不过在熟悉或感兴趣的话题里，也能聊得很放得开。',
          },
          bal: '你在外向和内向之间非常均衡：该热闹时接得住场子，一个人的时候也能自得其乐。',
        },
        SN: {
          L: {
            hi: '你脚踏实地、看重看得见摸得着的细节和真实经验，做事讲究一步步落地，不喜欢空泛画大饼。',
            md: '你做事更看重实际和具体细节，同时在需要变通时也能接纳新鲜点子，兼顾务实与灵活。',
          },
          R: {
            hi: '你习惯先看大方向和背后的联系，脑子里经常冒出新点子和可能性，聊抽象概念或未来设想会很有精神。',
            md: '你偏向直觉和灵感，喜欢往深一层想，不过落到具体事务上也能稳住基本盘。',
          },
          bal: '你在务实细节和宏观联想之间拿捏得很稳，既看得见眼前的路，也想得清远处的方向。',
        },
        TF: {
          L: {
            hi: '做决定时你会先摆事实、讲逻辑、看哪种方案更公平有效，不易被一时情绪牵着走，擅长冷静拆解问题。',
            md: '你偏向用道理和效率判断事情，但在面对在意的人时，也会悄悄把对方的感受算进去。',
          },
          R: {
            hi: '你很敏锐，能第一时间察觉别人的情绪和难处，做选择时会认真顾及关系温度与自己心里认不认同。',
            md: '你更看重人情和真诚的感受，同时在原则问题上也有自己的清晰判断，并非一味迁就。',
          },
          bal: '你兼顾理智与温度：该讲道理时不含糊，该体谅人时也足够柔和。',
        },
        JP: {
          L: {
            hi: '你喜欢心里有数、把安排提前定好，事情按计划推进会让你很踏实，临时大改计划容易让你觉得消耗。',
            md: '你更习惯有个大框架和截止点，细节上也愿意留点余地，既靠谱又不会绷得太紧。',
          },
          R: {
            hi: '你喜欢保留弹性和新鲜感，临场应变能力很强，往往在放松自由、不被死规矩框住的状态下发挥最好。',
            md: '你偏爱随性一点的节奏，不太喜欢把日程塞太满，但遇到重要节点也能稳稳收尾。',
          },
          bal: '你在条理规划和随性应变之间切换自如，既能定计划，也能从容接住突发变化。',
        },
      };

      const FN_PLAIN = {
        Ni: ['内倾直觉 · 深层洞察', '习惯把零散线索在脑中收拢成一条主线，常有「一眼看透趋势」的预感。'],
        Ne: ['外倾直觉 · 灵感发散', '看到一件事就能联想到十种新可能，点子源源不断，最怕一成不变。'],
        Si: ['内倾感觉 · 经验沉淀', '记得住真实体验和可靠细节，擅长把好方法沉淀成踏实稳妥的习惯。'],
        Se: ['外倾感觉 · 当下敏锐', '对眼前的画面、氛围、美食和机会反应极快，行动力强，活在真实的此刻。'],
        Ti: ['内倾思考 · 逻辑自洽', '喜欢把事情拆开琢磨到底层原理，不盲从权威，凡事要自己想通才算数。'],
        Te: ['外倾思考 · 高效落地', '擅长定目标、排顺序、调动资源把事情干成，结果导向且条理清楚。'],
        Fi: ['内倾情感 · 内心准则', '心里有一把清晰的价值标尺，极度看重真诚、共情与忠于自我。'],
        Fe: ['外倾情感 · 气氛共鸣', '一眼就能读懂场子里的情绪温度，擅长照顾大家感受、把关系理顺。'],
      };

      // 四维度墨线倾向 + 按强弱定制白话详析
      const axCard = el('section', 'mbti-section');
      axCard.append(el('h3', 'card-title', '四维度倾向与白话详析'));
      const axList = el('div', 'mbti-axes');
      ['EI', 'SN', 'TF', 'JP'].forEach((ak) => {
        const a = r.axes[ak];
        const row = el('div', 'mbti-axis');
        const head = el('div', 'mbti-axis-head');
        const midNote = typeof a.neutralPct === 'number' && a.neutralPct > 30
          ? `${a.title} · 倾向不明显`
          : `${a.title} · ${a.strength}`;
        head.append(
          el('span', a.winner === a.left ? 'is-win' : '', `${a.leftName} ${a.leftPct}%`),
          el('span', 'mbti-axis-mid', midNote),
          el('span', a.winner === a.right ? 'is-win' : '', `${a.rightPct}% ${a.rightName}`)
        );
        const track = el('div', 'mbti-axis-track');
        const fill = el('i', a.winner === a.left ? 'is-left' : 'is-right');
        if (a.winner === a.left) {
          fill.style.left = '0';
          fill.style.width = `${a.leftPct}%`;
        } else {
          fill.style.right = '0';
          fill.style.width = `${a.rightPct}%`;
        }
        track.append(fill, el('b', 'mbti-axis-zero'));
        row.append(head, track);
        const axSpec = AXIS_PROSE[ak];
        if (axSpec) {
          const winPct = Math.max(a.leftPct, a.rightPct);
          const side = a.winner === a.left ? axSpec.L : axSpec.R;
          const proseTxt = winPct <= 56 ? axSpec.bal : (winPct >= 68 ? side.hi : side.md);
          row.append(el('p', 'xj-axis-prose', proseTxt));
        }
        axList.append(row);
      });
      axCard.append(axList);
      wrap.append(axCard);

      // 优势与盲区
      const cols = el('div', 'mbti-detail-grid');
      const c1 = el('section', 'mbti-section');
      c1.append(el('h3', 'card-title', '顺手的地方'));
      const ul1 = el('ul', 'mbti-bullets');
      prof.strengths.forEach((s) => ul1.append(el('li', null, s)));
      c1.append(ul1);

      const c2 = el('section', 'mbti-section');
      c2.append(el('h3', 'card-title', '容易忽略的地方'));
      const ul2 = el('ul', 'mbti-bullets is-warn');
      prof.blindspots.forEach((s) => ul2.append(el('li', null, s)));
      c2.append(ul2);
      cols.append(c1, c2);
      wrap.append(cols);

      // 功能栈白话译解与生活场景建议
      const c3 = el('section', 'mbti-section');
      c3.append(el('h3', 'card-title', '思维习惯拆解（功能栈白话版）与日常参考'));
      const stackRow = el('div', 'mbti-stack');
      const roles = ['主导', '辅助', '第三', '劣势'];
      const roleNotes = ['默认本能', '常用搭档', '轻松调剂', '累了易卡壳'];
      prof.stack.forEach((fn, i) => {
        const pill = el('div', 'mbti-fn');
        pill.append(el('small', null, roles[i]), el('strong', null, fn));
        stackRow.append(pill);
      });
      const fnList = el('div', 'xj-fn-list');
      prof.stack.forEach((fn, i) => {
        const code = String(fn || '').slice(0, 2);
        const info = FN_PLAIN[code];
        if (!info) return;
        const item = el('div', 'xj-fn-item');
        const hd = el('div', 'xj-fn-head');
        hd.append(el('strong', null, `${roles[i]} · ${info[0]}`), el('small', null, `${code} · ${roleNotes[i]}`));
        item.append(hd, el('p', null, info[1]));
        fnList.append(item);
      });
      const tips = el('dl', 'mbti-tips');
      const addTip = (k, v) => {
        const d = el('div');
        d.append(el('dt', null, k), el('dd', null, v));
        tips.append(d);
      };
      addTip('做事与学习', prof.work);
      addTip('与人相处', prof.social);
      const lowCode = String(prof.stack[3] || '').slice(0, 2);
      const lowFn = FN_PLAIN[lowCode];
      if (lowFn) {
        addTip('累了或有压力时', `最容易在「${lowFn[0].split(' · ')[1]}（${lowCode}）」这一块感到消耗，先给自己留半小时安静缓冲、别硬逼着马上做大决定。`);
      }
      addTip('常有默契的类型', prof.matches.map((m) => `${m}（${data.PROFILES[m]?.name || ''}）`).join(' · '));
      c3.append(stackRow, fnList, tips);
      wrap.append(c3);

      // 20 项子维度（先亮出最鲜明的 Top 3 特征，一键展开全部 20 项）
      const fCard = el('section', 'mbti-section');
      const fHead = el('div', 'mbti-hist-head');
      fHead.append(el('h3', 'card-title', '20 项子维度细看'));
      const fTog = el('button', 'mbti-link-btn', st.facetsOpen ? '收起' : '展开全部 20 项 ▾');
      fTog.type = 'button';
      fTog.setAttribute('aria-expanded', String(st.facetsOpen));
      fTog.addEventListener('click', () => { st.facetsOpen = !st.facetsOpen; render(); });
      fHead.append(fTog);
      fCard.append(fHead);
      const allFacets = [];
      ['EI', 'SN', 'TF', 'JP'].forEach((ak) => {
        ((r.axes[ak] && r.axes[ak].facets) || []).forEach((fc) => {
          const winLeft = fc.leftPct >= 50;
          allFacets.push({
            label: winLeft ? fc.leftName : fc.rightName,
            pct: winLeft ? fc.leftPct : fc.rightPct,
          });
        });
      });
      const standout = allFacets.sort((a, b) => b.pct - a.pct).slice(0, 3);
      if (standout.length) {
        const stStrip = el('div', 'xj-standout-strip');
        stStrip.append(el('span', 'muted small', '本次最突出的 3 项细分特质：'));
        standout.forEach((s) => {
          const ch = el('span', 'xj-standout-chip');
          ch.append(s.label, ' ', el('b', null, `${s.pct}%`));
          stStrip.append(ch);
        });
        fCard.append(stStrip);
      }
      if (st.facetsOpen) {
        const fGrid = el('div', 'mbti-facets-grid');
        ['EI', 'SN', 'TF', 'JP'].forEach((ak) => {
          const a = r.axes[ak];
          const grp = el('div', 'mbti-fgroup');
          grp.append(el('h4', null, `${a.left}/${a.right} · ${a.title}`));
          (a.facets || []).forEach((fc) => {
            const frow = el('div', 'mbti-frow');
            const labels = el('div', 'mbti-flabels');
            labels.append(
              el('span', fc.leftPct >= 50 ? 'is-win' : '', `${fc.leftName} ${fc.leftPct}%`),
              el('span', fc.rightPct > 50 ? 'is-win' : '', `${fc.rightPct}% ${fc.rightName}`)
            );
            const bar = el('div', 'mbti-fbar');
            const dot = el('i');
            dot.style.left = `${fc.rightPct}%`;
            bar.append(dot);
            frow.append(labels, bar);
            grp.append(frow);
          });
          fGrid.append(grp);
        });
        fCard.append(fGrid);
      }
      wrap.append(fCard);

      // 保留已答题目，继续补测升级
      const higherTiers = (r.mode === 'folio5' && r.answers)
        ? TIERS.filter((t) => t.count > r.count)
        : [];
      if (higherTiers.length) {
        const upBox = el('section', 'xj-upgrade-card');
        upBox.append(el('h3', 'card-title', '保留已答题目，继续补测升级'));
        const nearTxt = near.length
          ? `你当前在 ${near.map(({ a }) => `${a.left}/${a.right}`).join('、')} 上「两种倾向都有」，补答更多场景题能让中线判断更稳。`
          : `可沿用你刚答完的 ${r.count} 题答案，升级到更深档位只需补答新增题目，无需从头再来。`;
        upBox.append(el('p', 'xj-upgrade-desc', nearTxt));
        const upActs = el('div', 'xj-upgrade-acts');
        higherTiers.forEach((t, idx) => {
          const delta = t.count - r.count;
          const b = el('button', idx === 0 ? 'btn btn-primary btn-sm' : 'btn btn-ghost btn-sm', `升级 ${t.name} ${t.count} 题（+${delta} 题）→`);
          b.type = 'button';
          b.addEventListener('click', () => upgradeFromResult(t.count, r));
          upActs.append(b);
        });
        upBox.append(upActs);
        wrap.append(upBox);
      }

      // 底部操作
      const acts = el('div', 'mbti-res-acts');
      const showCard = Boolean(!ephemeral && segmentedScale && cardHref);
      if (showCard) {
        const cardBtn = el('a', 'btn btn-primary xj-namecard-go', '生成心镜名片 →');
        cardBtn.href = cardHref;
        acts.append(cardBtn);
      }
      const dlBtn = el('button', showCard ? 'btn btn-ghost' : 'btn btn-primary', showCard ? '保存本页长图' : '保存结果长图 (PNG)');
      dlBtn.type = 'button';
      dlBtn.addEventListener('click', () => {
        exportResultPng(r, prof, brand);
        notify('长图已开始下载');
      });
      const cpBtn = el('button', 'btn btn-ghost', '复制文字结果');
      cpBtn.type = 'button';
      cpBtn.addEventListener('click', () => {
        const lines = [
          `我的 MBTI 测试结果：${r.code}（${prof.name} · ${prof.group}）`,
          `「${prof.motto}」`,
          ...['EI', 'SN', 'TF', 'JP'].map((ak) => {
            const a = r.axes[ak];
            return `- ${a.title}：${a.leftName} ${a.leftPct}% / ${a.rightPct}% ${a.rightName}（${a.strength}）`;
          }),
          `版本：${r.count} 题${modeLabelOf(r)} · 来自 ${brandLabel}`,
        ];
        copy(lines.join('\n'));
      });
      const againBtn = el('button', 'mbti-link-btn', '换个题量再测');
      againBtn.type = 'button';
      againBtn.addEventListener('click', () => {
        st.screen = 'landing';
        render();
        window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
      });
      acts.append(dlBtn, cpBtn, againBtn);
      wrap.append(acts);

      const discText = showTrademarkNote
        ? '趣味自测，仅作自我观察参考，非临床心理诊断。MBTI® 为 The Myers-Briggs Company 注册商标，本站为非官方原创自测。'
        : '趣味自测，仅作自我观察参考，非临床心理诊断。';
      wrap.append(el('p', 'mbti-disclaimer', discText));

      if (ephemeral) {
        wrap.append(el('p', 'xj-privacy-line', '阅后即焚：作答与结果只在当前页面保留。'));
      } else if (showSpecCard) {
        const pLine = el('div', 'xj-privacy-line');
        pLine.append(el('span', null, '隐私说明：本次答案与结果仅保存在你的浏览器本机存储中，不会自动上传。'));
        const clrBtn = el('button', 'mbti-link-btn', '一键清除本题本机记录');
        clrBtn.type = 'button';
        clrBtn.addEventListener('click', () => {
          if (!confirm('清除本机保存的 MBTI 全部草稿与历史记录？')) return;
          TIERS.forEach((t) => delLS(savePrefix + t.count));
          delLS(historyKey);
          if (typeof onClearLocal === 'function') onClearLocal('mbti');
          notify('已清除 MBTI 本机记录');
          st.result = null;
          st.screen = 'landing';
          render();
        });
        pLine.append(clrBtn);
        wrap.append(pLine);
      }

      if (typeof renderAfterResult === 'function') {
        const slot = el('div', 'xj-after-slot');
        if (segmentedScale) {
          const fbJump = el('button', 'xj-fb-jump', '哪里不准？告诉我们 ↓');
          fbJump.type = 'button';
          fbJump.addEventListener('click', () => {
            const target = slot.querySelector('.xj-fb') || slot;
            target.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' });
          });
          wrap.append(fbJump);
        }
        wrap.append(slot);
        const h = renderAfterResult(slot, r, prof);
        if (h && typeof h.destroy === 'function') afterDestroy = h.destroy;
      }
      container.append(wrap);
    }

    function render() {
      if (typeof afterDestroy === 'function') {
        try { afterDestroy(); } catch { /* ignore */ }
        afterDestroy = null;
      }
      container.innerHTML = '';
      if (segmentedScale) document.body.classList.toggle('is-answering', st.screen === 'quiz');
      if (st.screen === 'landing') renderLanding();
      else if (st.screen === 'quiz') renderQuiz();
      else renderResult();
    }

    if (!ephemeral && initialResult && typeof initialResult === 'object' && initialResult.code && initialResult.axes) {
      st.result = initialResult;
      st.screen = 'result';
      render();
    } else if (initialTier && TIERS.some((t) => t.count === initialTier)) {
      startTier(initialTier, !!resumeTier);
    } else {
      render();
    }

    return {
      destroy() {
        clearTimeout(st.autoTimer);
        if (typeof afterDestroy === 'function') {
          try { afterDestroy(); } catch { /* ignore */ }
          afterDestroy = null;
        }
        if (window.__xinjingMbtiKey === onKeyDown) {
          document.removeEventListener('keydown', onKeyDown);
          window.__xinjingMbtiKey = null;
        }
        if (window.__xinjingMbtiRoute) {
          window.removeEventListener('pf:route', window.__xinjingMbtiRoute);
          window.__xinjingMbtiRoute = null;
        }
        if (segmentedScale) document.body.classList.remove('is-answering');
      },
    };
  }

  const api = { mount, computeResult, exportResultPng };
  window.MBTIEngine = api;
})();
