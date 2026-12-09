/* 心镜 · 通用分叶自测引擎（支持 13 种计分模型、五档圆点 / 四档频次、分页快刷 & 单题专注、纯本地运行） */
(() => {
  'use strict';

  const LIKERT5 = [
    { v: 2,  key: '1', label: '很像我', short: '很像我', tone: 'pos', mag: 2 },
    { v: 1,  key: '2', label: '有点像', short: '有点像', tone: 'pos', mag: 1 },
    { v: 0,  key: '3', label: '说不好', short: '说不好', tone: 'mid', mag: 0 },
    { v: -1, key: '4', label: '不太像', short: '不太像', tone: 'neg', mag: 1 },
    { v: -2, key: '5', label: '不像我', short: '不像我', tone: 'neg', mag: 2 },
  ];

  const FREQ4 = [
    { v: 0, key: '1', label: '完全不会', short: '不会',   tone: 'pos', mag: 0 },
    { v: 1, key: '2', label: '好几天',   short: '好几天', tone: 'mid', mag: 1 },
    { v: 2, key: '3', label: '一半以上', short: '超一半', tone: 'neg', mag: 1 },
    { v: 3, key: '4', label: '几乎每天', short: '每天',   tone: 'neg', mag: 2 },
  ];

  const CN_NUM = [
    '', '壹', '贰', '叁', '肆', '伍', '陆', '柒', '捌', '玖', '拾',
    '拾壹', '拾贰', '拾叁', '拾肆', '拾伍', '拾陆', '拾柒', '拾捌', '拾玖', '贰拾',
  ];
  const cnOf = (n) => CN_NUM[n] || String(n);


  const DRAFT_PREFIX = 'xinjing:draft:';
  const TEST_HIST_PREFIX = 'xinjing:thist:';
  const PREF_KEY = 'xinjing:pref';

  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = String(text);
    return n;
  };

  function readLS(key, fb) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fb;
    } catch { return fb; }
  }
  function writeLS(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch { /* ignore */ }
  }
  function delLS(key) {
    try { localStorage.removeItem(key); } catch { /* ignore */ }
  }

  function isNarrow() {
    return typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(max-width: 760px)').matches;
  }
  function prefersReducedMotion() {
    return typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }
  function formatTime(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return String(iso).slice(0, 16);
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
  }
  function clamp(v, lo, hi) {
    return Math.min(hi, Math.max(lo, v));
  }
  function resolveScale(bank) {
    if (Array.isArray(bank.scale) && bank.scale.length) {
      return bank.scale.map((s, idx) => ({
        v: Number(s.v),
        key: s.key || String(idx + 1),
        label: s.label,
        short: s.short || s.label,
        tone: s.tone || (idx === 0 ? 'pos' : idx === bank.scale.length - 1 ? 'neg' : 'mid'),
        mag: s.mag != null ? s.mag : (bank.scaleType === 'freq4' ? (idx === 0 ? 0 : idx === 3 ? 2 : 1) : Math.abs(Number(s.v))),
      }));
    }
    return bank.scaleType === 'freq4' ? FREQ4 : LIKERT5;
  }

  function levelWord(pct) {
    if (pct >= 72) return '显著偏高';
    if (pct >= 58) return '偏高';
    if (pct >= 43) return '居中均衡';
    if (pct >= 29) return '偏低';
    return '显著偏低';
  }

  function midlineMargin(dimQCount) {
    const n = Math.max(1, Number(dimQCount || 4));
    return Math.min(16, Math.round(5 + 18 / Math.sqrt(n)));
  }

  function strengthWord(pct, dimQCount = 0) {
    const p = Math.max(pct, 100 - pct);
    const margin = dimQCount > 0 ? Math.min(12, Math.max(5, Math.round(4 + 12 / Math.sqrt(dimQCount)))) : 5;
    if (p <= 50 + margin) return '两种倾向都有';
    if (p <= 66) return '轻度倾向';
    if (p <= 78) return '明显倾向';
    return '显著倾向';
  }

  function detectStraightLine(questions, answers) {
    const total = questions.length;
    if (total < 12) return null;
    const freq = new Map();
    let maxC = 0;
    questions.forEach((q) => {
      const v = answers[q.id];
      if (v === undefined) return;
      const c = (freq.get(v) || 0) + 1;
      freq.set(v, c);
      if (c > maxC) maxC = c;
    });
    const ratio = maxC / total;
    return ratio >= 0.9 ? { ratio: Math.round(ratio * 100), total } : null;
  }

  const SCORING_LABEL = {
    dimensions_radar: '多维雷达图',
    archetype_match: '雷达 + 原型匹配',
    index_radar: '分段标尺 + 雷达',
    coord_map: '二维坐标星图',
    dual_compare: '双面对照图',
    level10: '十阶等级阶梯',
    quadrant2d: '四象限坐标',
    enneagram: '九型翼型 + 雷达',
    holland: 'RIASEC 职业码',
    jung8: '八维功能栈拟合',
    bipolar_16: '四轴双极倾向',
    mental_age: '五维心龄双极',
    clinical_sum: '标准分段标尺',
  };

  // 情绪 / 隐私类题库不再按 ID 硬编码：由目录元信息（wellbeing / cat === 'wellbeing'）或题库自身 wellbeing: true 驱动

  function findBand(bands, score) {
    if (!Array.isArray(bands) || !bands.length) return null;
    const hit = bands.find((b) => score >= b.min && score <= b.max);
    if (hit) return hit;
    return score < bands[0].min ? bands[0] : bands[bands.length - 1];
  }

  /** 核心计分器：将作答映射为统一的结果对象 */
  function computeResult(bank, questions, answers, extra = {}) {
    const scoring = bank.scoring || 'dimensions_radar';
    const isFreq4 = bank.scaleType === 'freq4';
    const at = new Date().toISOString();
    const id = Date.now();
    const count = questions.length;

    const base = {
      id,
      at,
      testId: bank.id,
      testTitle: bank.title,
      scoring,
      count,
      straightLine: detectStraightLine(questions, answers),
      extra: extra || {},
    };

    // 工具：按维度聚合
    const calcDims = () => (bank.dimensions || []).map((dm) => {
      const qs = questions.filter((q) => q.dim === dm.key);
      let sum = 0;
      const facetSums = {};
      const facetCnts = {};
      qs.forEach((q) => {
        const raw = Number(answers[q.id] ?? 0);
        const eff = isFreq4 ? raw : (q.k === -1 ? -1 : 1) * raw;
        sum += eff;
        if (typeof q.f === 'number') {
          facetSums[q.f] = (facetSums[q.f] || 0) + eff;
          facetCnts[q.f] = (facetCnts[q.f] || 0) + 1;
        }
      });
      const n = Math.max(1, qs.length);
      const mean = sum / n;
      let pct;
      if (isFreq4) {
        const rawPct = Math.round((sum / (n * 3)) * 100);
        pct = bank.higherIsBetter ? (100 - rawPct) : rawPct;
      } else {
        pct = Math.round(((mean + 2) / 4) * 100);
      }
      const facets = Array.isArray(dm.facets)
        ? dm.facets.map((fname, fi) => {
            const fc = facetCnts[fi] || 0;
            const fm = fc ? facetSums[fi] / fc : 0;
            const fp = isFreq4
              ? (bank.higherIsBetter ? 100 - Math.round((fm / 3) * 100) : Math.round((fm / 3) * 100))
              : Math.round(((fm + 2) / 4) * 100);
            return { name: fname, pct: clamp(fp, 0, 100), count: fc };
          })
        : [];
      return {
        key: dm.key,
        code: dm.code || dm.key,
        name: dm.name,
        short: dm.short || dm.name,
        color: dm.color || '#3f5f57',
        colorName: dm.colorName || '',
        triad: dm.triad || '',
        attitude: dm.attitude || '',
        kind: dm.kind || '',
        side: dm.side || '',
        desc: dm.desc || '',
        highDesc: dm.highDesc || '',
        lowDesc: dm.lowDesc || '',
        mean,
        rawSum: sum,
        count: qs.length,
        pct: clamp(pct, 0, 100),
        facets,
      };
    });

    if (scoring === 'dimensions_radar') {
      const dims = calcDims();
      const sorted = [...dims].sort((a, b) => b.pct - a.pct);
      const top = sorted[0];
      const second = sorted[1];
      let profKey = top.key;
      let code = top.code;
      let headline = '';
      let subtitle = '';
      let subMeta = '';
      let accent = top.color || '#3f5f57';
      let swatchHex = '';

      if (bank.resultMode === 'dark' && sorted.every((d) => d.pct <= 42) && bank.profiles.LOW) {
        profKey = 'LOW';
      }
      const prof = (bank.profiles && bank.profiles[profKey]) || {};

      if (bank.resultMode === 'blend2' && second && second.pct >= 62 && (top.pct - second.pct) <= 12) {
        code = `${top.code}${second.code}`;
        headline = code;
        subtitle = `${prof.name}（兼 ${second.name}）`;
        subMeta = `主型 ${top.code} ${top.pct}% · 辅型 ${second.code} ${second.pct}%`;
      } else if (bank.resultMode === 'swatch') {
        swatchHex = prof.colorHex || top.color || '#3f5f57';
        accent = swatchHex;
        code = prof.name || top.name;
        headline = code;
        subtitle = `${top.colorName || swatchHex}${second ? ` · 副色 ${second.name}` : ''}`;
        subMeta = prof.colorPoem || '';
      } else if (bank.resultMode === 'codes') {
        code = sorted.slice(0, 2).map((d) => `${d.code}${d.pct}`).join(' ');
        headline = prof.name || top.name;
        subtitle = `最突出维度：${top.name} ${top.pct}%`;
        subMeta = dims.map((d) => `${d.code}:${d.pct}%`).join(' · ');
      } else if (bank.resultMode === 'love_possess') {
        const pk = bank.possessKey || 'MANIA';
        const pDim = dims.find((d) => d.key === pk);
        code = prof.name || top.name;
        headline = code;
        subtitle = `${prof.group || '主恋爱风格'}${second ? ` · 次倾向 ${second.name}` : ''}`;
        subMeta = pDim ? `占有执着指数：${pDim.pct}%（${levelWord(pDim.pct)}）` : '';
      } else {
        code = prof.code || top.code;
        headline = prof.name || top.name;
        subtitle = prof.group || (second ? `次倾向：${second.name} ${second.pct}%` : `${top.name} ${top.pct}%`);
        if (bank.resultMode === 'dark') {
          const avg = Math.round(dims.reduce((a, d) => a + d.pct, 0) / dims.length);
          subMeta = `三角综合均值 ${avg}% · ${profKey === 'LOW' ? '整体温和低暗面' : `最显著：${top.short} ${top.pct}%`}`;
        }
      }

      return {
        ...base,
        code,
        headline,
        subtitle,
        subMeta,
        seal: prof.seal || bank.stamp,
        accent,
        swatchHex,
        motto: prof.motto || '',
        summary: prof.summary || '',
        strengths: prof.strengths || [],
        blindspots: prof.blindspots || [],
        tips: prof.tips || [],
        match: prof.match || '',
        colorPoem: prof.colorPoem || '',
        topKey: profKey,
        secondKey: second ? second.key : '',
        dims,
      };
    }

    if (scoring === 'enneagram') {
      const dims = calcDims();
      const sorted = [...dims].sort((a, b) => b.pct - a.pct);
      const top = sorted[0];
      const n = Number(top.key);
      const prevKey = String(n === 1 ? 9 : n - 1);
      const nextKey = String(n === 9 ? 1 : n + 1);
      const prevDim = dims.find((d) => d.key === prevKey);
      const nextDim = dims.find((d) => d.key === nextKey);
      const wingKey = (prevDim && nextDim && prevDim.pct > nextDim.pct) ? prevKey : nextKey;
      const wingCode = `${n}w${wingKey}`;
      const prof = bank.profiles[top.key] || {};
      const wingNote = (prof.wings && prof.wings[wingKey]) || '';

      // 腹(8,9,1) / 心(2,3,4) / 脑(5,6,7) 三元组
      const bestOf = (keys) => dims.filter((d) => keys.includes(d.key)).sort((a, b) => b.pct - a.pct)[0];
      const triGut = bestOf(['8', '9', '1']);
      const triHeart = bestOf(['2', '3', '4']);
      const triHead = bestOf(['5', '6', '7']);
      const tritype = [triGut, triHeart, triHead].filter(Boolean).sort((a, b) => b.pct - a.pct).map((d) => d.key).join('');

      return {
        ...base,
        code: wingCode,
        headline: wingCode,
        subtitle: `${prof.code || `${n}号`} · ${prof.name || top.name}`,
        subMeta: `${prof.triad || ''} · 三元组参考 ${tritype}`,
        seal: prof.seal || `${cnOf(n)}号`,
        accent: '#96633a',
        motto: prof.motto || '',
        summary: prof.summary || '',
        desire: prof.desire || '',
        fear: prof.fear || '',
        growth: prof.growth || '',
        stress: prof.stress || '',
        growthNote: prof.growthNote || '',
        stressNote: prof.stressNote || '',
        wingCode,
        wingNote,
        tritype,
        strengths: prof.strengths || [],
        blindspots: prof.blindspots || [],
        tips: prof.tips || [],
        dims,
      };
    }

    if (scoring === 'jung8') {
      const dims = calcDims();
      const scoreMap = Object.fromEntries(dims.map((d) => [d.key, d.pct]));
      const sorted = [...dims].sort((a, b) => b.pct - a.pct);
      const top = sorted[0];

      // 依据 Grant 功能栈加权拟合 16 型 MBTI（主导×4 + 辅助×3 + 第三×2 + 劣势×1 - 盲点×1）
      const oppAtt = (fn) => fn[0] + (fn[1] === 'i' ? 'e' : 'i');
      const rankedTypes = Object.entries(bank.types || {}).map(([tcode, tinfo]) => {
        const [d1, d2, d3, d4] = tinfo.stack;
        const trickster = oppAtt(d3);
        const weighted = (scoreMap[d1] || 0) * 0.36
          + (scoreMap[d2] || 0) * 0.28
          + (scoreMap[d3] || 0) * 0.16
          + (scoreMap[d4] || 0) * 0.08
          + (100 - (scoreMap[trickster] ?? 50)) * 0.12;
        return { code: tcode, fit: Math.round(weighted), ...tinfo };
      }).sort((a, b) => b.fit - a.fit);

      const best = rankedTypes[0] || { code: top.key, name: top.name, stack: [], motto: '', summary: '', tips: [] };
      const domProf = (bank.profiles && bank.profiles[top.key]) || {};

      return {
        ...base,
        code: `${top.key} → ${best.code}`,
        headline: best.code,
        subtitle: `最契合：${best.name}（最高功能 ${top.key} · ${top.pct}%）`,
        subMeta: `参考栈：${(best.stack || []).join(' → ')}`,
        seal: domProf.seal || top.key,
        accent: '#3f5f57',
        motto: best.motto || domProf.motto || '',
        summary: best.summary || domProf.summary || '',
        strengths: domProf.strengths || [],
        blindspots: domProf.blindspots || [],
        tips: best.tips || [],
        domKey: top.key,
        domProf,
        topTypes: rankedTypes.slice(0, 3),
        dims,
      };
    }

    if (scoring === 'quadrant2d') {
      const dims = calcDims();
      const xKey = bank.xKey || 'AV';
      const yKey = bank.yKey || 'AX';
      const th = bank.threshold ?? 50;
      const xDim = dims.find((d) => d.key === xKey) || { pct: 50 };
      const yDim = dims.find((d) => d.key === yKey) || { pct: 50 };
      const xPct = xDim.pct;
      const yPct = yDim.pct;

      let quadKey = 'secure';
      if (yPct >= th && xPct < th) quadKey = 'anxious';
      else if (yPct < th && xPct >= th) quadKey = 'dismissive';
      else if (yPct >= th && xPct >= th) quadKey = 'fearful';

      const prof = (bank.profiles && bank.profiles[quadKey]) || {};
      const accentMap = { secure: '#3f5f57', anxious: '#9a5a64', dismissive: '#4f7479', fearful: '#6d4c5d' };

      return {
        ...base,
        code: prof.name || quadKey,
        headline: prof.name || quadKey,
        subtitle: prof.en || prof.group || '',
        subMeta: `${xDim.name || '横轴'} ${xPct}% · ${yDim.name || '纵轴'} ${yPct}%`,
        seal: prof.seal || bank.stamp || '象限',
        accent: accentMap[quadKey] || '#3f5f57',
        quadKey,
        xPct,
        yPct,
        motto: prof.motto || '',
        summary: prof.summary || '',
        strengths: prof.strengths || [],
        blindspots: prof.blindspots || [],
        match: prof.match || '',
        tips: prof.tips || [],
        dims,
      };
    }

    if (scoring === 'holland') {
      const dims = calcDims();
      const sorted = [...dims].sort((a, b) => b.pct - a.pct);
      const top3 = sorted.slice(0, 3);
      const code = top3.map((d) => d.code).join('');
      const p1 = bank.profiles[top3[0].key] || {};
      const p2 = bank.profiles[top3[1].key] || {};
      const p3 = bank.profiles[top3[2].key] || {};
      const careers = [...new Set([...(p1.careers || []).slice(0, 5), ...(p2.careers || []).slice(0, 3), ...(p3.careers || []).slice(0, 2)])];

      return {
        ...base,
        code,
        headline: code,
        subtitle: `${top3.map((d) => d.short || d.name).join(' · ')}`,
        subMeta: `主兴趣：${p1.name || top3[0].name}（${top3[0].pct}%）`,
        seal: p1.seal || '职志',
        accent: '#4f7479',
        motto: p1.motto || '',
        summary: p1.summary || '',
        env: p1.env || '',
        careers,
        top3Keys: top3.map((d) => d.key),
        strengths: p1.strengths || [],
        blindspots: p1.blindspots || [],
        tips: p1.tips || [],
        dims,
      };
    }

    if (scoring === 'index_radar') {
      const dims = calcDims();
      const avgPct = Math.round(dims.reduce((a, d) => a + d.pct, 0) / Math.max(1, dims.length));
      const band = findBand(bank.bands, avgPct) || {};
      const sorted = [...dims].sort((a, b) => bank.higherIsBetter ? (a.pct - b.pct) : (b.pct - a.pct));
      const keyDim = sorted[0];
      const subProf = bank.profiles && keyDim ? bank.profiles[keyDim.key] : null;
      const toneAccent = bank.wellbeing
        ? { ok: '#4e7d5b', info: '#4f7479', warn: '#9a7432', alert: '#6f6278' }
        : { ok: '#4e7d5b', info: '#4f7479', warn: '#a57a2c', alert: '#a8493b' };

      return {
        ...base,
        code: `${avgPct} 分`,
        headline: `${avgPct} 分`,
        subtitle: subProf ? `${band.level} · 主诱因：${subProf.name}` : (band.level || ''),
        subMeta: bank.higherIsBetter
          ? `${bank.indexName || '综合得分'}（满分 100 · 最需关注：${keyDim.short} ${keyDim.pct}%）`
          : `${bank.indexName || '综合指数'}（0–100 · 最高维：${keyDim.short} ${keyDim.pct}%）`,
        seal: band.seal || bank.stamp,
        accent: toneAccent[band.tone] || '#3f5f57',
        tone: band.tone || 'info',
        indexPct: avgPct,
        motto: band.motto || '',
        summary: band.summary || '',
        subProf,
        keyDim,
        strengths: band.strengths || [],
        blindspots: band.blindspots || [],
        tips: band.tips || [],
        dims,
      };
    }

    if (scoring === 'mental_age') {
      let sum = 0;
      const bipolar = (bank.dimensions || []).map((dm) => {
        const qs = questions.filter((q) => q.dim === dm.key);
        let dSum = 0;
        qs.forEach((q) => {
          const raw = Number(answers[q.id] ?? 0);
          const eff = (q.k === -1 ? -1 : 1) * raw;
          dSum += eff;
          sum += eff;
        });
        const mean = dSum / Math.max(1, qs.length);
        const lp = clamp(Math.round(((mean + 2) / 4) * 100), 0, 100);
        return {
          key: dm.key,
          title: dm.name,
          leftName: dm.leftName || '沉稳',
          rightName: dm.rightName || '鲜活',
          leftPct: lp,
          rightPct: 100 - lp,
          count: qs.length,
          strength: strengthWord(lp, qs.length),
        };
      });

      const meanAll = sum / Math.max(1, questions.length);
      const baseAge = bank.baseAge ?? 28;
      const minAge = bank.minAge ?? 14;
      const maxAge = bank.maxAge ?? 56;
      const age = clamp(Math.round(baseAge + meanAll * 13), minAge, maxAge);
      const band = findBand(bank.bands, age) || {};
      const realAge = extra && Number(extra.realAge) >= 10 && Number(extra.realAge) <= 99 ? Math.round(Number(extra.realAge)) : null;
      let diffText = '';
      if (realAge != null) {
        const diff = age - realAge;
        if (diff === 0) diffText = `与实际年龄（${realAge} 岁）恰好同步`;
        else if (diff > 0) diffText = `比实际年龄（${realAge} 岁）成熟 ${diff} 岁`;
        else diffText = `比实际年龄（${realAge} 岁）年轻 ${Math.abs(diff)} 岁`;
      }

      return {
        ...base,
        code: `${age} 岁`,
        headline: `${age} 岁`,
        subtitle: band.name || '心龄画像',
        subMeta: diffText || `区间 ${band.min}–${band.max} 岁 · ${band.code || ''}`,
        seal: band.seal || '心龄',
        accent: '#6b8894',
        mentalAge: age,
        realAge,
        diffText,
        motto: band.motto || '',
        summary: band.summary || '',
        strengths: band.strengths || [],
        blindspots: band.blindspots || [],
        tips: band.tips || [],
        bipolar,
      };
    }

    if (scoring === 'bipolar_16') {
      let code = '';
      const bipolar = (bank.dimensions || []).map((dm) => {
        const qs = questions.filter((q) => q.dim === dm.key);
        let dSum = 0;
        qs.forEach((q) => {
          const raw = Number(answers[q.id] ?? 0);
          dSum += (q.k === -1 ? -1 : 1) * raw;
        });
        const mean = dSum / Math.max(1, qs.length);
        const lp = clamp(Math.round(((mean + 2) / 4) * 100), 0, 100);
        const winner = mean >= 0 ? dm.left : dm.right;
        code += winner;
        return {
          key: dm.key,
          title: dm.title || dm.name,
          left: dm.left,
          right: dm.right,
          leftName: dm.leftName,
          rightName: dm.rightName,
          leftPct: lp,
          rightPct: 100 - lp,
          winner,
          count: qs.length,
          strength: strengthWord(lp, qs.length),
        };
      });
      const prof = (bank.profiles && bank.profiles[code]) || {};
      return {
        ...base,
        code: prof.name || code,
        rawCode: code,
        headline: prof.name || code,
        subtitle: `${code}${prof.badge ? ` · ${prof.badge}` : ''}`,
        subMeta: prof.group || '',
        seal: prof.seal || bank.stamp || '十六型',
        accent: '#5d8a6a',
        motto: prof.motto || '',
        summary: prof.summary || '',
        strengths: prof.strengths || [],
        blindspots: prof.blindspots || [],
        partners: prof.partners || [],
        tips: prof.tips || [],
        bipolar,
      };
    }

    if (scoring === 'coord_map') {
      const dims = calcDims();
      const xKey = bank.xKey || (dims[0] && dims[0].key) || 'X';
      const yKey = bank.yKey || (dims[1] && dims[1].key) || 'Y';
      const xDim = dims.find((d) => d.key === xKey) || { pct: 50 };
      const yDim = dims.find((d) => d.key === yKey) || { pct: 50 };
      const xPct = xDim.pct;
      const yPct = yDim.pct;

      const rankedPts = (bank.points || []).map((pt) => {
        const dx = xPct - Number(pt.x);
        const dy = yPct - Number(pt.y);
        const dist = Math.hypot(dx, dy);
        const fit = clamp(Math.round(99 - dist * 0.68), 58, 99);
        return { ...pt, dist, fit };
      }).sort((a, b) => a.dist - b.dist);

      const best = rankedPts[0] || { id: 'default', name: bank.title, seal: bank.stamp, fit: 88 };
      return {
        ...base,
        code: best.short || best.name,
        headline: best.name,
        subtitle: `${best.group || best.en || best.badge || '最契合原型'} · 契合度 ${best.fit}%`,
        subMeta: `${(bank.xLabels && bank.xLabels.name) || '横轴'} ${xPct}% · ${(bank.yLabels && bank.yLabels.name) || '纵轴'} ${yPct}%`,
        seal: best.seal || bank.stamp,
        accent: best.color || '#3f5f57',
        bestId: best.id,
        fitPct: best.fit,
        xPct,
        yPct,
        attrs: best.meta || best.attrs || [],
        noteBar: best.noteBar || null,
        nearPoints: rankedPts.slice(0, 3),
        motto: best.motto || '',
        summary: best.summary || best.desc || '',
        strengths: best.strengths || best.traits || [],
        blindspots: best.blindspots || [],
        match: best.match || '',
        tips: best.tips || [],
        dims,
      };
    }

    if (scoring === 'dual_compare') {
      const dims = calcDims();
      const dimMap = Object.fromEntries(dims.map((d) => [d.key, d]));
      const leftDims = dims.filter((d) => d.side === 'left' || (bank.pairs || []).some((p) => p.leftKey === d.key));
      const rightDims = dims.filter((d) => d.side === 'right' || (bank.pairs || []).some((p) => p.rightKey === d.key));
      const topL = [...leftDims].sort((a, b) => b.pct - a.pct)[0] || dims[0];
      const topR = [...rightDims].sort((a, b) => b.pct - a.pct)[0] || dims[1] || dims[0];
      const avgL = Math.round(leftDims.reduce((a, d) => a + d.pct, 0) / Math.max(1, leftDims.length));
      const avgR = Math.round(rightDims.reduce((a, d) => a + d.pct, 0) / Math.max(1, rightDims.length));
      const pL = (bank.profiles && bank.profiles[topL.key]) || {};
      const pR = (bank.profiles && bank.profiles[topR.key]) || {};

      return {
        ...base,
        code: `${topL.short} × ${topR.short}`,
        headline: `${topL.short} × ${topR.short}`,
        subtitle: `显著${bank.leftShort || '暗影'}：${topL.name} ${topL.pct}% · 显著${bank.rightShort || '光面'}：${topR.name} ${topR.pct}%`,
        subMeta: `${bank.leftShort || '暗影'}均值 ${avgL}% · ${bank.rightShort || '光面'}均值 ${avgR}%`,
        seal: pR.seal || pL.seal || bank.stamp,
        accent: avgR >= avgL ? '#3f5f57' : '#8d5b68',
        topLeftKey: topL.key,
        topRightKey: topR.key,
        avgL,
        avgR,
        leftProfile: pL,
        rightProfile: pR,
        motto: pR.motto || pL.motto || '',
        summary: `在压力或疲惫时刻，你最容易浮现「${topL.name}」的警报（${topL.pct}%）：${pL.summary || ''} 而当你稳住心神，最常支撑你的内在资源是「${topR.name}」（${topR.pct}%）：${pR.summary || ''}`.trim(),
        strengths: pR.strengths || [],
        blindspots: pL.blindspots || [],
        tips: [...(pR.tips || []).slice(0, 2), ...(pL.tips || []).slice(0, 1)],
        dims,
        dimMap,
      };
    }

    if (scoring === 'level10') {
      const dims = calcDims();
      const indexPct = Math.round(dims.reduce((a, d) => a + d.pct, 0) / Math.max(1, dims.length));
      const level = indexPct <= 0 ? 1 : clamp(Math.ceil(indexPct / 10), 1, 10);
      const lvList = Array.isArray(bank.levels) ? bank.levels : [];
      const info = lvList.find((x) => Number(x.lv) === level) || lvList[Math.min(level - 1, Math.max(0, lvList.length - 1))] || {};
      const sorted = [...dims].sort((a, b) => b.pct - a.pct);
      const top = sorted[0];
      const accent = info.color || (level >= 8 ? '#a8493b' : (level >= 5 ? '#96633a' : '#3f5f57'));

      return {
        ...base,
        code: `Lv.${level}`,
        headline: `Lv.${level} · ${info.name || ''}`.trim(),
        subtitle: info.tag || `${bank.levelName || bank.title}：${indexPct} / 100`,
        subMeta: `综合指数 ${indexPct}%${top ? ` · 最突出维度：${top.name}（${top.pct}%）` : ''}`,
        seal: info.seal || `拾阶`,
        accent,
        level,
        indexPct,
        motto: info.motto || '',
        summary: info.summary || '',
        strengths: info.strengths || [],
        blindspots: info.blindspots || [],
        tips: info.tips || [],
        dims,
      };
    }

    if (scoring === 'archetype_match') {
      const dims = calcDims();
      const scoreMap = Object.fromEntries(dims.map((d) => [d.key, d.pct]));
      const keys = dims.map((d) => d.key);
      const list = Array.isArray(bank.archetypes) ? bank.archetypes : [];
      const ranked = list.map((ar) => {
        const vec = ar.vec || {};
        let sq = 0;
        keys.forEach((k) => {
          const diff = (scoreMap[k] ?? 50) - (Number(vec[k]) ?? 50);
          sq += diff * diff;
        });
        const rms = Math.sqrt(sq / Math.max(1, keys.length));
        const fit = clamp(Math.round(99 - rms * 0.72), 56, 99);
        return { ...ar, rms, fit };
      }).sort((a, b) => a.rms - b.rms);

      const best = ranked[0] || { id: 'default', name: bank.title, seal: bank.stamp, fit: 86 };
      return {
        ...base,
        code: best.short || best.name,
        headline: best.name,
        subtitle: `${best.badge || best.group || best.en || '本命原型'} · 契合度 ${best.fit}%`,
        subMeta: best.group && best.badge ? `${best.group}${best.en ? ` · ${best.en}` : ''}` : (best.en || ''),
        seal: best.seal || bank.stamp,
        accent: best.color || '#3f5f57',
        swatchHex: best.colorHex || '',
        colorPoem: best.poem || '',
        bestId: best.id,
        fitPct: best.fit,
        refVec: best.vec || null,
        attrs: best.attrs || [],
        topArchetypes: ranked.slice(0, 3).map((x) => ({
          id: x.id,
          name: x.name,
          badge: x.badge || x.group || '',
          fit: x.fit,
        })),
        motto: best.motto || '',
        summary: best.summary || best.desc || '',
        strengths: best.strengths || best.traits || [],
        blindspots: best.blindspots || [],
        match: best.match || '',
        tips: best.tips || [],
        dims,
      };
    }

    // clinical_sum（固定题量频次总分：公有领域量表或原创自查小题，周期文案可由 bank.periodNote 覆盖）
    let rawScore = 0;
    let crisisTriggered = false;
    questions.forEach((q) => {
      const v = clamp(Number(answers[q.id] ?? 0), 0, 3);
      rawScore += v;
      if (q.crisis && v > 0) crisisTriggered = true;
    });
    const maxScore = bank.maxScore || questions.length * 3;
    const band = findBand(bank.bands, rawScore) || {};
    const toneAccent = { ok: '#4e7d5b', info: '#4f7479', warn: '#9a7432', alert: '#6f6278' };

    return {
      ...base,
      code: `${rawScore} / ${maxScore}`,
      headline: `${rawScore} 分`,
      subtitle: band.level || '',
      subMeta: `满分 ${maxScore} 分 · ${bank.periodNote || '近两周状态初筛'}`,
      seal: band.seal || bank.stamp,
      accent: toneAccent[band.tone] || '#3f5f57',
      tone: band.tone || 'info',
      rawScore,
      maxScore,
      seekHelp: !!band.seekHelp,
      crisisTriggered,
      motto: band.motto || '',
      summary: band.summary || '',
      advice: band.advice || [],
      strengths: [],
      blindspots: [],
    };
  }

  /** 读取所有进行中的草稿（供首页「继续上次未完成」提示条使用） */
  function listAllDrafts() {
    const out = [];
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (!k) continue;
        if (k.startsWith(DRAFT_PREFIX)) {
          const rest = k.slice(DRAFT_PREFIX.length);
          const sep = rest.lastIndexOf(':');
          if (sep <= 0) continue;
          const testId = rest.slice(0, sep);
          const count = Number(rest.slice(sep + 1));
          const val = readLS(k, null);
          if (val && val.answers) {
            const done = Object.keys(val.answers).length;
            if (done > 0 && done <= count) {
              out.push({ testId, count, done, savedAt: val.savedAt || '' });
            }
          }
        } else if (k.startsWith('xinjing:mbti:draft:')) {
          const count = Number(k.slice('xinjing:mbti:draft:'.length));
          const val = readLS(k, null);
          if (val && val.answers) {
            const done = Object.keys(val.answers).length;
            if (done > 0 && done <= count) {
              out.push({ testId: 'mbti', count, done, savedAt: val.savedAt || '' });
            }
          }
        }
      }
    } catch { /* ignore */ }
    return out.sort((a, b) => String(b.savedAt).localeCompare(String(a.savedAt)));
  }

  /** 挂载测试视图到指定容器 */
  function mount(container, bank, {
    toast,
    copyText,
    brand = { siteName: '心镜', siteHost: (typeof location !== 'undefined' && location.host ? location.host : 'localhost') },
    meta = null,
    onResult = null,
    initialResult = null,
    initialTier = null,
    resumeTier = false,
    renderRelated = null,
    renderAfterResult = null,
    onClearLocal = null,
    resultLead = null,
    cardHref = '',
  } = {}) {
    if (!container || !bank) return null;

    const isWellbeing = Boolean((meta && meta.wellbeing) || (meta && meta.cat === 'wellbeing') || bank.wellbeing);
    const isEphemeral = Boolean((meta && meta.ephemeralDefault) || bank.ephemeral || bank.scoring === 'clinical_sum');
    // 显示层措辞覆盖（可选）：bank.labels = { stamp: '印章', tierTags: { 18: '标签' } }
    const labels = (bank.labels && typeof bank.labels === 'object') ? bank.labels : {};
    const stampText = labels.stamp || bank.stamp || '心镜';
    const tierTagOf = (t) => (labels.tierTags && labels.tierTags[t.count]) || t.tag || '标准';

    const SCALE = resolveScale(bank);
    const VALID_VALS = new Set(SCALE.map((s) => s.v));
    const PAGE_SIZE = bank.pageSize || 10;
    const SEC_PER_Q = bank.secPerQ || 3.8;
    const tiers = Array.isArray(bank.tiers) && bank.tiers.length
      ? bank.tiers
      : [{ count: bank.questions.length, name: '完整版', time: `约 ${Math.max(1, Math.ceil((bank.questions.length * SEC_PER_Q) / 60))} 分钟`, tag: '标准', desc: '' }];

    const notify = (msg) => { if (typeof toast === 'function') toast(msg); };
    const copy = (txt, msg = '已复制到剪贴板') => {
      if (typeof copyText === 'function') return copyText(txt, msg);
      navigator.clipboard?.writeText(txt).then(() => notify(msg)).catch(() => {});
    };

    const rawPref = readLS(PREF_KEY, null);
    const pref = {
      mode: rawPref && rawPref.mode === 'single' ? 'single' : 'page',
      autoNext: rawPref && typeof rawPref.autoNext === 'boolean' ? rawPref.autoNext : true,
    };

    const draftKey = (cnt) => `${DRAFT_PREFIX}${bank.id}:${cnt}`;
    const histKey = `${TEST_HIST_PREFIX}${bank.id}`;
    const readHist = () => {
      const h = readLS(histKey, []);
      return Array.isArray(h) ? h.filter((x) => x && typeof x === 'object' && x.at) : [];
    };

    const st = {
      screen: 'landing',
      count: tiers[tiers.length - 1].count,
      questions: [],
      answers: {},
      flagged: new Set(),
      prevResult: null,
      extra: {},
      index: 0,
      page: 0,
      sheetOpen: false,
      result: null,
      autoTimer: 0,
    };

    let afterDestroy = null;

    let ui = null;
    const totalPages = () => Math.max(1, Math.ceil(st.questions.length / PAGE_SIZE));
    const answeredCount = () => st.questions.reduce((acc, q) => acc + (st.answers[q.id] !== undefined ? 1 : 0), 0);
    const leafDoneCount = (pIdx) => {
      const s = pIdx * PAGE_SIZE;
      let c = 0;
      for (let i = s; i < Math.min(s + PAGE_SIZE, st.questions.length); i++) {
        if (st.answers[st.questions[i].id] !== undefined) c += 1;
      }
      return c;
    };
    const etaText = (rem) => {
      if (rem <= 0) return '已答完';
      const sec = Math.round(rem * SEC_PER_Q);
      if (sec < 55) return `约剩 ${Math.max(10, Math.ceil(sec / 10) * 10)} 秒`;
      return `约剩 ${Math.ceil(sec / 60)} 分钟`;
    };

    function saveDraft() {
      if (isEphemeral || st.screen !== 'quiz') return;
      writeLS(draftKey(st.count), {
        count: st.count,
        answers: st.answers,
        flagged: [...st.flagged].sort((a, b) => a - b),
        prevResult: st.prevResult || null,
        extra: st.extra,
        index: st.index,
        page: st.page,
        savedAt: new Date().toISOString(),
      });
    }

    function scrollQuizTop() {
      const rect = container.getBoundingClientRect();
      const mh = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--menubar-h')) || 58;
      window.scrollTo({ top: Math.max(0, window.scrollY + rect.top - mh - 10), behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
    }

    function firstUnansweredInPage(pIdx, afterIdx = -1) {
      const s = pIdx * PAGE_SIZE;
      const e = Math.min(s + PAGE_SIZE, st.questions.length);
      for (let i = Math.max(s, afterIdx + 1); i < e; i++) {
        if (st.answers[st.questions[i].id] === undefined) return i;
      }
      for (let i = s; i < Math.min(e, Math.max(s, afterIdx + 1)); i++) {
        if (st.answers[st.questions[i].id] === undefined) return i;
      }
      return -1;
    }

    function firstUnanswered(from = 0) {
      for (let i = from; i < st.questions.length; i++) {
        if (st.answers[st.questions[i].id] === undefined) return i;
      }
      for (let i = 0; i < from; i++) {
        if (st.answers[st.questions[i].id] === undefined) return i;
      }
      return -1;
    }

    function scrollRowIntoView(qIdx, emphasize = false) {
      if (!ui || !ui.rows) return;
      const row = ui.rows.get(qIdx);
      if (!row || !row.isConnected) return;
      const r = row.getBoundingClientRect();
      const vh = window.innerHeight || 800;
      if (emphasize || isNarrow() || r.top < 120 || r.bottom > vh - 96) {
        row.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'center' });
      }
      if (emphasize) {
        row.classList.add('is-pulse');
        setTimeout(() => row.classList.remove('is-pulse'), 650);
      }
    }

    function setActiveRow(nextIdx, autoScroll = false) {
      st.index = clamp(nextIdx, 0, Math.max(0, st.questions.length - 1));
      if (!ui || !ui.rows) return;
      ui.rows.forEach((node, idx) => node.classList.toggle('is-active', idx === st.index));
      if (ui.sheetCells) ui.sheetCells.forEach((node, idx) => node.classList.toggle('is-cur', idx === st.index));
      if (autoScroll) scrollRowIntoView(st.index, false);
    }

    function syncProgress() {
      if (!ui) return;
      const total = st.questions.length;
      const done = answeredCount();
      const pct = Math.round((done / Math.max(1, total)) * 100);
      if (ui.chapter) ui.chapter.textContent = `${done} / ${total}`;
      if (ui.eta) ui.eta.textContent = etaText(total - done);
      if (ui.pct) ui.pct.textContent = `${pct}%`;
      if (ui.fill) ui.fill.style.width = `${pct}%`;
      if (ui.leafBadge) {
        const cap = Math.min(PAGE_SIZE, total - st.page * PAGE_SIZE);
        const ld = leafDoneCount(st.page);
        ui.leafBadge.textContent = `${ld} / ${cap}`;
        ui.leafBadge.classList.toggle('is-full', ld >= cap);
      }
      if (ui.submitBtn) ui.submitBtn.textContent = done === total ? '查看结果' : `还剩 ${total - done} 题`;
      if (ui.quickSubmit) ui.quickSubmit.hidden = done < total;
    }

    function startTier(count, resume = false, extraOverride = null) {
      clearTimeout(st.autoTimer);
      st.count = count;
      st.questions = bank.questions.slice(0, count);
      const draft = (!isEphemeral && resume) ? readLS(draftKey(count), null) : null;
      if (draft && draft.answers && typeof draft.answers === 'object') {
        const validIds = new Set(st.questions.map((q) => String(q.id)));
        const cleaned = {};
        Object.entries(draft.answers).forEach(([k, v]) => {
          if (validIds.has(k) && typeof v === 'number' && VALID_VALS.has(v)) cleaned[k] = v;
        });
        st.answers = cleaned;
        st.flagged = new Set(Array.isArray(draft.flagged) ? draft.flagged.filter((n) => Number.isInteger(n) && n >= 1 && n <= count) : []);
        st.prevResult = draft.prevResult || null;
        st.extra = extraOverride || draft.extra || st.extra || {};
        const firstMiss = firstUnanswered(0);
        st.index = firstMiss !== -1 ? firstMiss : 0;
        st.page = Math.floor(st.index / PAGE_SIZE);
      } else {
        st.answers = {};
        st.flagged = new Set();
        st.prevResult = null;
        if (extraOverride) st.extra = extraOverride;
        st.index = 0;
        st.page = 0;
        if (!isEphemeral) delLS(draftKey(count));
      }
      st.sheetOpen = false;
      st.screen = 'quiz';
      render();
      scrollQuizTop();
    }

    function upgradeFromResult(targetCount, baseRes, extraOverride = null) {
      if (!baseRes || !baseRes.answers || targetCount <= baseRes.count) {
        startTier(targetCount, false, extraOverride);
        return;
      }
      clearTimeout(st.autoTimer);
      st.count = targetCount;
      st.questions = bank.questions.slice(0, targetCount);
      const validIds = new Set(st.questions.map((q) => String(q.id)));
      const cleaned = {};
      Object.entries(baseRes.answers).forEach(([k, v]) => {
        if (validIds.has(k) && typeof v === 'number' && VALID_VALS.has(v)) cleaned[k] = v;
      });
      st.answers = cleaned;
      st.flagged = new Set(Array.isArray(baseRes.flaggedQs) ? baseRes.flaggedQs.filter((n) => Number.isInteger(n) && n >= 1 && n <= targetCount) : []);
      st.extra = extraOverride || baseRes.extra || st.extra || {};
      st.prevResult = {
        count: baseRes.count,
        code: baseRes.code || baseRes.headline,
        headline: baseRes.headline || baseRes.code,
        dims: Array.isArray(baseRes.dims) ? baseRes.dims.map((d) => ({ key: d.key, name: d.short || d.name, pct: d.pct })) : [],
        bipolar: Array.isArray(baseRes.bipolar) ? baseRes.bipolar.map((b) => ({ key: b.key, title: b.title, leftPct: b.leftPct, leftName: b.leftName, rightName: b.rightName })) : [],
      };
      const firstMiss = firstUnanswered(0);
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

    function goToPage(nextPage, focusIdx = null, doScroll = true) {
      clearTimeout(st.autoTimer);
      const tp = totalPages();
      st.page = clamp(nextPage, 0, tp - 1);
      const s = st.page * PAGE_SIZE;
      const e = Math.min(s + PAGE_SIZE, st.questions.length) - 1;
      if (focusIdx != null) st.index = clamp(focusIdx, s, e);
      else {
        const m = firstUnansweredInPage(st.page, -1);
        st.index = m !== -1 ? m : s;
      }
      saveDraft();
      render();
      if (doScroll) scrollQuizTop();
    }

    function goToSingle(nextIdx) {
      clearTimeout(st.autoTimer);
      st.index = clamp(nextIdx, 0, st.questions.length - 1);
      st.page = Math.floor(st.index / PAGE_SIZE);
      saveDraft();
      render();
    }

    function submitQuiz() {
      clearTimeout(st.autoTimer);
      const miss = firstUnanswered(0);
      if (miss !== -1) {
        notify(`还有 ${st.questions.length - answeredCount()} 题未选，已定位到第 ${miss + 1} 题`);
        st.index = miss;
        st.page = Math.floor(miss / PAGE_SIZE);
        st.sheetOpen = false;
        render();
        requestAnimationFrame(() => scrollRowIntoView(miss, true));
        return;
      }
      const res = computeResult(bank, st.questions, st.answers, st.extra);
      res.flaggedQs = [...st.flagged].sort((a, b) => a - b);
      if (!isEphemeral && tiers.length > 1) {
        const snap = {};
        st.questions.forEach((q) => {
          if (st.answers[q.id] !== undefined) snap[q.id] = Number(st.answers[q.id]);
        });
        res.answers = snap;
      }
      if (st.prevResult && st.prevResult.count < st.count) {
        res.prevResult = st.prevResult;
      }
      st.prevResult = null;
      if (!isEphemeral) {
        delLS(draftKey(st.count));
        const hist = readHist();
        hist.unshift(res);
        writeLS(histKey, hist.slice(0, 12));
      }
      notify('');
      if (typeof onResult === 'function') onResult(res, bank, { persist: !isEphemeral });
      st.result = res;
      st.screen = 'result';
      render();
      window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
    }

    function chooseInPage(q, qIdx, rawVal, viaKeyboard = false) {
      clearTimeout(st.autoTimer);
      const wasAns = st.answers[q.id] !== undefined;
      st.answers[q.id] = rawVal;
      saveDraft();

      if (ui && ui.rows) {
        const row = ui.rows.get(qIdx);
        if (row) {
          row.classList.add('is-answered');
          row.querySelectorAll('.xj-seg-opt, .mbti-dot-btn').forEach((b) => {
            const on = Number(b.dataset.val) === rawVal;
            b.classList.toggle('is-picked', on);
            b.setAttribute('aria-checked', String(on));
          });
        }
        if (ui.sheetCells) {
          const cell = ui.sheetCells.get(qIdx);
          if (cell) cell.classList.add('is-done');
        }
      }

      const s = st.page * PAGE_SIZE;
      const e = Math.min(s + PAGE_SIZE, st.questions.length);
      const pageFull = leafDoneCount(st.page) >= (e - s);
      const allDone = answeredCount() === st.questions.length;
      const tp = totalPages();

      syncProgress();

      if (!wasAns && allDone) {
        setActiveRow(qIdx, false);
        notify('全部答完，点「查看结果」即可');
        const btn = ui && (ui.submitBtn || ui.quickSubmit);
        if (btn && !btn.hidden) btn.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'nearest' });
        return;
      }

      if (viaKeyboard) {
        if (qIdx + 1 < e) { setActiveRow(qIdx + 1, true); saveDraft(); return; }
        if (pageFull && pref.autoNext && st.page < tp - 1) {
          const curP = st.page;
          st.autoTimer = setTimeout(() => {
            if (st.screen === 'quiz' && pref.mode === 'page' && st.page === curP) goToPage(curP + 1);
          }, 140);
          return;
        }
        const m = firstUnansweredInPage(st.page, qIdx);
        setActiveRow(m !== -1 ? m : qIdx, m !== -1);
        saveDraft();
        return;
      }

      const m = firstUnansweredInPage(st.page, qIdx);
      if (m !== -1) {
        setActiveRow(m, false);
        if (!wasAns) {
          const curP = st.page;
          st.autoTimer = setTimeout(() => {
            if (st.screen === 'quiz' && pref.mode === 'page' && st.page === curP) {
              scrollRowIntoView(m, false);
            }
          }, 220);
        }
      } else if (!wasAns && pageFull && pref.autoNext && st.page < tp - 1) {
        const curP = st.page;
        st.autoTimer = setTimeout(() => {
          if (st.screen === 'quiz' && pref.mode === 'page' && st.page === curP) goToPage(curP + 1);
        }, 240);
      } else {
        setActiveRow(qIdx, false);
      }
    }

    function chooseInSingle(q, rawVal) {
      clearTimeout(st.autoTimer);
      st.answers[q.id] = rawVal;
      saveDraft();
      render();
      if (answeredCount() === st.questions.length) {
        notify('全部答完，点「查看结果」即可');
        return;
      }
      if (pref.autoNext && st.index < st.questions.length - 1) {
        const cur = st.index;
        st.autoTimer = setTimeout(() => {
          if (st.screen === 'quiz' && pref.mode === 'single' && st.index === cur) goToSingle(cur + 1);
        }, 120);
      }
    }

    function onKeyDown(e) {
      if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
      if (st.screen !== 'quiz' || !document.body.contains(container)) return;
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;

      const idx = SCALE.findIndex((s) => s.key === e.key);
      if (idx !== -1) {
        const q = st.questions[st.index];
        if (!q) return;
        e.preventDefault();
        if (pref.mode === 'page') {
          if (Math.floor(st.index / PAGE_SIZE) !== st.page) st.index = st.page * PAGE_SIZE;
          chooseInPage(st.questions[st.index], st.index, SCALE[idx].v, true);
        } else {
          chooseInSingle(q, SCALE[idx].v);
        }
        return;
      }

      if (pref.mode === 'page') {
        if ((e.key === 'ArrowUp' || e.key === 'k' || e.key === 'K') && st.index > 0) {
          e.preventDefault();
          const nxt = st.index - 1;
          const np = Math.floor(nxt / PAGE_SIZE);
          if (np !== st.page) goToPage(np, nxt, false); else { setActiveRow(nxt, true); saveDraft(); }
        } else if ((e.key === 'ArrowDown' || e.key === 'j' || e.key === 'J') && st.index < st.questions.length - 1) {
          e.preventDefault();
          const nxt = st.index + 1;
          const np = Math.floor(nxt / PAGE_SIZE);
          if (np !== st.page) goToPage(np, nxt, false); else { setActiveRow(nxt, true); saveDraft(); }
        } else if (e.key === 'ArrowLeft' && st.page > 0) {
          e.preventDefault(); goToPage(st.page - 1);
        } else if (e.key === 'ArrowRight' && st.page < totalPages() - 1) {
          e.preventDefault(); goToPage(st.page + 1);
        } else if (e.key === 'Enter' && answeredCount() === st.questions.length && document.activeElement?.tagName !== 'BUTTON') {
          e.preventDefault(); submitQuiz();
        }
      } else {
        if (e.key === 'ArrowLeft' && st.index > 0) { e.preventDefault(); goToSingle(st.index - 1); }
        else if (e.key === 'ArrowRight' && st.index < st.questions.length - 1) { e.preventDefault(); goToSingle(st.index + 1); }
        else if (e.key === 'Enter' && answeredCount() === st.questions.length && document.activeElement?.tagName !== 'BUTTON') { e.preventDefault(); submitQuiz(); }
      }
    }

    document.addEventListener('keydown', onKeyDown);

    function renderDotScale(q, qIdx, isSingle) {
      const box = el('div', `xj-segbar${isSingle ? ' is-single' : ''}${SCALE.length === 4 ? ' is-scale4' : ''}`);
      box.setAttribute('role', 'radiogroup');
      box.setAttribute('aria-label', `第 ${qIdx + 1} 题选项`);
      const picked = st.answers[q.id];
      SCALE.forEach((opt) => {
        const on = picked === opt.v;
        const btn = el('button', `xj-seg-opt${on ? ' is-picked' : ''}`);
        btn.type = 'button';
        btn.dataset.val = String(opt.v);
        btn.dataset.mag = String(opt.mag);
        btn.dataset.tone = opt.tone;
        btn.setAttribute('role', 'radio');
        btn.setAttribute('aria-checked', String(on));
        btn.setAttribute('aria-label', opt.label);
        btn.title = `${opt.label}（快捷键 ${opt.key}）`;
        btn.append(el('span', 'xj-opt-lbl', opt.label), el('span', 'xj-opt-key', opt.key));
        btn.addEventListener('click', (ev) => {
          ev.stopPropagation();
          if (isSingle) chooseInSingle(q, opt.v);
          else chooseInPage(q, qIdx, opt.v, false);
        });
        box.append(btn);
      });
      return box;
    }

    function buildCopyText(res) {
      const lines = [
        `【${bank.title}】我的结果：${res.headline}${res.subtitle && res.subtitle !== res.headline ? `（${res.subtitle}）` : ''}`,
      ];
      if (res.subMeta) lines.push(res.subMeta);
      if (res.motto) lines.push(`「${res.motto}」`);
      if (res.dims && res.dims.length && res.scoring !== 'clinical_sum') {
        const sorted = [...res.dims].sort((a, b) => b.pct - a.pct);
        lines.push(...sorted.slice(0, 6).map((d) => `- ${d.name}：${d.pct}%`));
      } else if (res.bipolar && res.bipolar.length) {
        lines.push(...res.bipolar.map((a) => `- ${a.title}：${a.leftName} ${a.leftPct}% / ${a.rightPct}% ${a.rightName}`));
      }
      if (res.careers && res.careers.length) {
        lines.push(`适合方向参考：${res.careers.slice(0, 6).join('、')}`);
      }
      lines.push(`来自 ${brand.siteName} · https://${brand.siteHost}/#/test/${bank.id}`);
      return lines.join('\n');
    }

    // ==================== 视图 1：入口页 ====================
    function renderLanding() {
      ui = null;
      const wrap = el('div', 'mbti-landing');

      const intro = el('header', 'mbti-intro');
      const top = el('div', 'mbti-intro-top');
      const titleBox = el('div');
      titleBox.append(el('h2', null, bank.title));
      const stamp = el('span', 'mbti-stamp');
      stamp.setAttribute('aria-hidden', 'true');
      for (const ch of String(stampText).slice(0, 2)) stamp.append(el('span', null, ch));
      top.append(titleBox, stamp);
      intro.append(top, el('p', 'mbti-lead', bank.lead || ''));
      if (isEphemeral) {
        const notice = el('p', 'xj-well-tip', bank.privacyNote || '提示：本自查仅供了解自己，不能代替医生诊断。为保护隐私，答案不会保存，关掉网页就会清空。');
        intro.append(notice);
      } else if (isWellbeing) {
        const notice = el('p', 'xj-well-tip', bank.privacyNote || '提示：仅供了解最近的状态，不能代替医生诊断。答案只存在你自己的浏览器里。');
        intro.append(notice);
      }
      wrap.append(intro);

      // 可选前置输入（如心理年龄实际年龄）
      let ageInput = null;
      if (bank.preInput) {
        const pBox = el('div', 'xj-preinput');
        const lbl = el('label', 'xj-preinput-lbl');
        lbl.append(el('span', null, bank.preInput.label));
        const row = el('div', 'xj-preinput-row');
        ageInput = el('input', 'xj-input');
        ageInput.type = 'number';
        ageInput.min = String(bank.preInput.min || 1);
        ageInput.max = String(bank.preInput.max || 120);
        ageInput.placeholder = bank.preInput.placeholder || '';
        if (st.extra && st.extra[bank.preInput.key] != null) ageInput.value = String(st.extra[bank.preInput.key]);
        ageInput.addEventListener('input', () => {
          const v = ageInput.value.trim();
          st.extra[bank.preInput.key] = v === '' ? null : Number(v);
        });
        row.append(ageInput);
        if (bank.preInput.unit) row.append(el('span', 'xj-preinput-unit', bank.preInput.unit));
        lbl.append(row);
        pBox.append(lbl);
        wrap.append(pBox);
      }

      const readExtra = () => {
        if (!bank.preInput || !ageInput) return { ...st.extra };
        const raw = ageInput.value.trim();
        if (!raw) return { [bank.preInput.key]: null };
        const num = Number(raw);
        if (Number.isFinite(num) && num >= bank.preInput.min && num <= bank.preInput.max) {
          return { [bank.preInput.key]: Math.round(num) };
        }
        return { [bank.preInput.key]: null };
      };

      const hist = isEphemeral ? [] : readHist();
      const maxTierCount = tiers[tiers.length - 1].count;
      const latestUpgradeBase = (!isEphemeral && tiers.length > 1)
        ? (hist.find((h) => h && h.answers && Object.keys(h.answers).length >= h.count && h.count < maxTierCount) || null)
        : null;

      const tierCls = tiers.length >= 4 ? ' is-tier4' : (tiers.length === 2 ? ' is-tier2' : (tiers.length === 1 ? ' is-single-tier' : ''));
      const grid = el('div', `mbti-tiers${tierCls}`);
      tiers.forEach((t) => {
        const draft = isEphemeral ? null : readLS(draftKey(t.count), null);
        const answered = draft && draft.answers
          ? Object.values(draft.answers).filter((v) => typeof v === 'number' && VALID_VALS.has(v)).length
          : 0;
        const card = el('section', 'mbti-tier');
        const head = el('div', 'mbti-tier-head');
        head.append(
          el('span', 'mbti-tier-num', String(t.count)),
          el('span', 'mbti-tier-unit', '题'),
          el('span', 'mbti-tier-tag', tierTagOf(t))
        );
        card.append(
          head,
          el('h3', 'mbti-tier-name', t.name),
          el('p', 'mbti-tier-time', t.time),
          el('p', 'mbti-tier-desc', t.desc || '')
        );
        const acts = el('div', 'mbti-tier-acts');
        if (answered > 0 && answered < t.count) {
          const rBtn = el('button', 'btn btn-primary', `接着答（${answered}/${t.count}）→`);
          rBtn.type = 'button';
          rBtn.addEventListener('click', () => startTier(t.count, true, readExtra()));
          const nBtn = el('button', 'btn btn-ghost', '重头开始');
          nBtn.type = 'button';
          nBtn.addEventListener('click', () => startTier(t.count, false, readExtra()));
          acts.append(rBtn, nBtn);
        } else if (latestUpgradeBase && t.count > latestUpgradeBase.count) {
          const delta = t.count - latestUpgradeBase.count;
          const uBtn = el('button', 'btn btn-primary', `接着补答 (+${delta} 题) →`);
          uBtn.type = 'button';
          uBtn.addEventListener('click', () => upgradeFromResult(t.count, latestUpgradeBase, readExtra()));
          const nBtn = el('button', 'btn btn-ghost', '重头测');
          nBtn.type = 'button';
          nBtn.addEventListener('click', () => startTier(t.count, false, readExtra()));
          acts.append(uBtn, nBtn);
        } else {
          const sBtn = el('button', 'btn btn-primary', tiers.length > 1 ? `开始测 ${t.count} 题 →` : '开始测试 →');
          sBtn.type = 'button';
          sBtn.addEventListener('click', () => startTier(t.count, false, readExtra()));
          acts.append(sBtn);
        }
        card.append(acts);
        grid.append(card);
      });

      // 极简一行通俗说明（去掉晦涩的 S/A 级、⊂ 符号与右侧参数表）
      const specNotes = [];
      if (tiers.length > 1) {
        specNotes.push(`${tiers.length} 个题量可选`);
        specNotes.push('做完短版可接着补题，不用重做');
      } else {
        specNotes.push(`共 ${bank.questions.length} 题`);
        if (bank.scoring === 'clinical_sum') specNotes.push(bank.fixedNote || '固定题量');
      }
      specNotes.push(isEphemeral ? '不保存记录，关闭即清空' : '不用登录 · 答案只存本机');
      wrap.append(el('p', 'xj-cover-meta', specNotes.join(' · ')));
      // 多档测试：档位卡上方一条温润横条，讲清「先短版、再补答、已答保留」
      if (!isEphemeral && tiers.length > 1) {
        const shortMin = Math.max(1, Math.round((tiers[0].count * SEC_PER_Q) / 60));
        const note = el('p', 'xj-tier-note');
        note.append(
          el('b', null, '支持补测：'),
          `先做短版约 ${shortMin} 分钟（${tiers[0].count} 题），喜欢再接着补答，已答题目自动保留，不用重做。`
        );
        wrap.append(note);
      }
      wrap.append(grid);

      // 本题历史记录（ephemeral 量表不写入不展示）
      if (hist.length) {
        const hSec = el('section', 'mbti-history');
        const hHead = el('div', 'mbti-hist-head');
        hHead.append(el('h3', 'card-title', '上次测过的记录'));
        const clr = el('button', 'mbti-link-btn', '清空');
        clr.type = 'button';
        clr.addEventListener('click', () => {
          if (confirm(`清空本机保存的「${bank.title}」记录？`)) {
            delLS(histKey);
            if (typeof onClearLocal === 'function') onClearLocal(bank.id);
            render();
          }
        });
        hHead.append(clr);
        hSec.append(hHead);
        const ul = el('ul', 'mbti-hist-list');
        hist.forEach((item) => {
          const li = el('li', 'mbti-hist-item');
          const btn = el('button', 'mbti-hist-open');
          btn.type = 'button';
          btn.append(
            el('strong', 'mbti-hist-code', item.code || item.headline),
            el('span', 'mbti-hist-name', item.subtitle || ''),
            el('span', 'mbti-hist-meta', `${item.count} 题 · ${formatTime(item.at)}`),
            el('span', 'mbti-hist-go', '重看 →')
          );
          btn.addEventListener('click', () => {
            st.result = item;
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

      wrap.append(el('p', 'mbti-disclaimer', bank.disclaimer || '趣味自测，进度与结果仅存本机，不上传任何数据。'));
      container.append(wrap);
    }

    // ==================== 视图 2：答题页 ====================
    function renderQuiz() {
      const wrap = el('div', 'mbti-quiz');
      const total = st.questions.length;
      const done = answeredCount();
      const pct = Math.round((done / Math.max(1, total)) * 100);
      const tp = totalPages();
      const curP = pref.mode === 'page' ? st.page : Math.floor(st.index / PAGE_SIZE);

      ui = { rows: new Map(), sheetCells: new Map() };

      const bar = el('div', 'mbti-bar is-compact');
      const topRow = el('div', 'mbti-bar-line');
      const backBtn = el('button', 'mbti-link-btn', '← 返回');
      backBtn.type = 'button';
      backBtn.title = isEphemeral ? '返回封面（本量表不保存草稿）' : '返回选档（进度已自动保存在本机）';
      backBtn.addEventListener('click', () => {
        clearTimeout(st.autoTimer);
        saveDraft();
        st.screen = 'landing';
        render();
      });

      const statusMid = el('div', 'mbti-bar-stat');
      ui.chapter = el('strong', 'mbti-chapter', `${done} / ${total}`);
      ui.eta = el('span', 'mbti-eta', etaText(total - done));
      statusMid.append(ui.chapter, el('span', 'mbti-bar-sep', '·'), ui.eta);

      const tools = el('div', 'mbti-mode-tools');
      const mBtn = el('button', 'mbti-text-btn', pref.mode === 'page' ? '单题' : '分页');
      mBtn.type = 'button';
      mBtn.title = pref.mode === 'page' ? '切换到单题专注模式' : '切换到分页快选模式';
      mBtn.addEventListener('click', () => {
        clearTimeout(st.autoTimer);
        pref.mode = pref.mode === 'page' ? 'single' : 'page';
        st.page = Math.floor(st.index / PAGE_SIZE);
        writeLS(PREF_KEY, pref);
        render();
      });
      const sBtn = el('button', 'mbti-text-btn', st.sheetOpen ? '收起' : '题卡');
      sBtn.type = 'button';
      sBtn.setAttribute('aria-expanded', String(st.sheetOpen));
      sBtn.addEventListener('click', () => { st.sheetOpen = !st.sheetOpen; render(); });
      tools.append(mBtn, sBtn);
      topRow.append(backBtn, statusMid, tools);

      const track = el('div', 'mbti-prog-track');
      ui.fill = el('i');
      ui.fill.style.width = `${pct}%`;
      track.append(ui.fill);

      bar.append(topRow, track);
      wrap.append(bar);

      // 题卡抽屉
      if (st.sheetOpen) {
        const sheet = el('section', 'mbti-sheet');
        const shHead = el('div', 'mbti-sheet-head');
        shHead.append(el('span', null, '点击题号可直达（青色为已答）'));
        const jumpBtn = el('button', 'mbti-link-btn', '跳到下一未选题');
        jumpBtn.type = 'button';
        jumpBtn.addEventListener('click', () => {
          const m = firstUnanswered(st.index + 1);
          if (m === -1) { notify('所有题目都已答完'); return; }
          st.sheetOpen = false;
          if (pref.mode === 'page') {
            goToPage(Math.floor(m / PAGE_SIZE), m, false);
            requestAnimationFrame(() => scrollRowIntoView(m, true));
          } else {
            goToSingle(m);
          }
        });
        shHead.append(jumpBtn);
        sheet.append(shHead);

        const grid = el('div', 'xj-sheet-grid');
        st.questions.forEach((q, idx) => {
          const isDone = st.answers[q.id] !== undefined;
          const isCur = idx === st.index;
          const cell = el('button', `mbti-cell${isDone ? ' is-done' : ''}${isCur ? ' is-cur' : ''}`, String(idx + 1));
          cell.type = 'button';
          cell.addEventListener('click', () => {
            st.sheetOpen = false;
            if (pref.mode === 'page') {
              goToPage(Math.floor(idx / PAGE_SIZE), idx, false);
              requestAnimationFrame(() => scrollRowIntoView(idx, true));
            } else {
              goToSingle(idx);
            }
          });
          ui.sheetCells.set(idx, cell);
          grid.append(cell);
        });
        sheet.append(grid);
        wrap.append(sheet);
      }

      if (bank.questionPrompt) {
        wrap.append(el('p', 'xj-qprompt', bank.questionPrompt));
      }

      const folioMeta = (bank.folios && bank.folios[curP]) || { title: `第${cnOf(curP + 1)}叶`, cue: '凭第一直觉作答即可' };

      if (pref.mode === 'page') {
        const start = st.page * PAGE_SIZE;
        const slice = st.questions.slice(start, start + PAGE_SIZE);
        const leaf = el('section', 'mbti-leaf');

        const fHead = el('div', 'mbti-folio-head');
        const fId = el('div', 'mbti-folio-id');
        fId.append(el('span', 'mbti-folio-no', cnOf(st.page + 1)));
        const fCopy = el('div', 'mbti-folio-copy');
        fCopy.append(el('h3', 'mbti-folio-title', folioMeta.title), el('p', 'mbti-folio-cue', folioMeta.cue || ''));
        fId.append(fCopy);
        const fRight = el('div', 'mbti-folio-right');
        const ld = leafDoneCount(st.page);
        ui.leafBadge = el('span', `mbti-leaf-stat${ld >= slice.length ? ' is-full' : ''}`, `${ld} / ${slice.length}`);
        fRight.append(ui.leafBadge);
        fHead.append(fId, fRight);
        leaf.append(fHead);

        const list = el('div', 'mbti-llist is-seg');
        slice.forEach((q, off) => {
          const qIdx = start + off;
          const isAns = st.answers[q.id] !== undefined;
          const isAct = qIdx === st.index;
          const row = el('article', `mbti-lrow is-seg${SCALE.length === 4 ? ' is-scale4' : ''}${isAns ? ' is-answered' : ''}${isAct ? ' is-active' : ''}`);
          const stmt = el('div', 'mbti-lrow-stmt');
          const qNo = qIdx + 1;
          const flg = st.flagged.has(qNo);
          const fBtn = el('button', `mbti-flag-btn${flg ? ' is-flagged' : ''}`, flg ? '已标难答' : '难答');
          fBtn.type = 'button';
          fBtn.title = '觉得这题含糊难答？点此轻标，交卷后可在反馈中附带给作者润色';
          fBtn.setAttribute('aria-pressed', String(flg));
          fBtn.addEventListener('click', (ev) => { ev.stopPropagation(); toggleFlag(qNo, fBtn); });
          stmt.append(el('span', 'mbti-lrow-no', String(qNo).padStart(2, '0')), el('p', 'mbti-lrow-text', q.text), fBtn);
          row.append(stmt, renderDotScale(q, qIdx, false));
          row.addEventListener('click', () => { setActiveRow(qIdx, false); saveDraft(); });
          ui.rows.set(qIdx, row);
          list.append(row);
        });
        leaf.append(list);

        const pnav = el('div', 'mbti-pnav');
        const prev = el('button', 'btn btn-ghost', '← 上一页');
        prev.type = 'button';
        prev.disabled = st.page === 0;
        prev.addEventListener('click', () => goToPage(st.page - 1));

        const mid = el('div', 'mbti-pnav-mid');
        const autoLbl = el('label', 'mbti-auto-lbl');
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.checked = !!pref.autoNext;
        cb.addEventListener('change', () => { pref.autoNext = cb.checked; writeLS(PREF_KEY, pref); });
        autoLbl.append(cb, ' 答满自动翻页');
        mid.append(el('span', 'mbti-pinfo', `第 ${st.page + 1} / ${tp} 页`), autoLbl);

        const rBox = el('div', 'mbti-pnav-right');
        if (st.page < tp - 1) {
          ui.quickSubmit = el('button', 'btn btn-primary', '查看结果');
          ui.quickSubmit.type = 'button';
          ui.quickSubmit.hidden = done < total;
          ui.quickSubmit.addEventListener('click', submitQuiz);
          const nxt = el('button', 'btn btn-primary', '下一页 →');
          nxt.type = 'button';
          nxt.addEventListener('click', () => goToPage(st.page + 1));
          rBox.append(ui.quickSubmit, nxt);
        } else {
          ui.submitBtn = el('button', 'btn btn-primary', done === total ? '查看结果' : `还剩 ${total - done} 题`);
          ui.submitBtn.type = 'button';
          ui.submitBtn.addEventListener('click', submitQuiz);
          rBox.append(ui.submitBtn);
        }
        pnav.append(prev, mid, rBox);
        leaf.append(pnav);
        leaf.append(el('p', 'mbti-kbd-hint', `键盘 1–${SCALE.length} 直选，↑ / ↓ 换题，← / → 翻页`));
        wrap.append(leaf);
      } else {
        const q = st.questions[st.index];
        const card = el('article', 'mbti-qcard mbti-qcard-likert');
        const qm = el('div', 'mbti-qmeta');
        const ql = el('div', 'mbti-qmeta-left');
        const fTitleClean = /^第.+[叶页]/.test(String(folioMeta.title || ''))
          ? folioMeta.title
          : `第 ${curP + 1} 页 · ${folioMeta.title}`;
        ql.append(el('span', 'mbti-qnum', `${st.index + 1} / ${total}`), el('span', 'mbti-scene', fTitleClean));
        const autoLbl = el('label', 'mbti-auto-lbl');
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.checked = !!pref.autoNext;
        cb.addEventListener('change', () => { pref.autoNext = cb.checked; writeLS(PREF_KEY, pref); });
        autoLbl.append(cb, ' 选后自动下一题');
        const qRight = el('div', 'mbti-qmeta-right');
        const qNo = st.index + 1;
        const flg = st.flagged.has(qNo);
        const fBtn = el('button', `mbti-flag-btn${flg ? ' is-flagged' : ''}`, flg ? '已标难答' : '难答');
        fBtn.type = 'button';
        fBtn.setAttribute('aria-pressed', String(flg));
        fBtn.addEventListener('click', () => toggleFlag(qNo, fBtn));
        qRight.append(fBtn, autoLbl);
        qm.append(ql, qRight);
        card.append(qm);
        if (folioMeta.cue) card.append(el('p', 'mbti-single-cue', folioMeta.cue));
        card.append(el('p', 'mbti-qtext mbti-qtext-center', q.text), renderDotScale(q, st.index, true));

        const qnav = el('div', 'mbti-qnav');
        const pBtn = el('button', 'btn btn-ghost', '← 上一题');
        pBtn.type = 'button';
        pBtn.disabled = st.index === 0;
        pBtn.addEventListener('click', () => goToSingle(st.index - 1));

        const rBox = el('div', 'mbti-qnav-right');
        if (done === total || st.index === total - 1) {
          ui.submitBtn = el('button', 'btn btn-primary', done === total ? '查看结果' : `还剩 ${total - done} 题`);
          ui.submitBtn.type = 'button';
          ui.submitBtn.addEventListener('click', submitQuiz);
          rBox.append(ui.submitBtn);
        } else {
          const nBtn = el('button', 'btn btn-primary', '下一题 →');
          nBtn.type = 'button';
          nBtn.addEventListener('click', () => goToSingle(st.index + 1));
          rBox.append(nBtn);
        }
        qnav.append(pBtn, rBox);
        card.append(qnav, el('p', 'mbti-kbd-hint', `键盘 1–${SCALE.length} 选答，← / → 切题`));
        wrap.append(card);
      }

      container.append(wrap);
    }

    // ==================== 视图 3：结果页 ====================
    function renderResult() {
      ui = null;
      const r = st.result;
      if (!r) { renderLanding(); return; }
      const Charts = window.XinjingCharts;
      const wrap = el('div', `mbti-result xj-result${isWellbeing ? ' is-wellbeing' : ''}`);

      // 顶部朱砂盖印「已点亮第 n 枚」：情绪自评卷与不落盘量表绝不盖印庆祝
      if (typeof resultLead === 'function' && !isWellbeing && !isEphemeral) {
        const leadSlot = el('div', 'xj-lit-slot');
        resultLead(leadSlot, r);
        if (leadSlot.childNodes.length) wrap.append(leadSlot);
      }

      // 危机关怀条（PHQ-9 第9题 > 0 或中高分段）
      if (bank.crisisNote && (r.crisisTriggered || r.seekHelp)) {
        const care = el('aside', `xj-care-box${r.crisisTriggered ? ' is-urgent' : ''}`);
        care.setAttribute('role', 'note');
        care.append(el('h3', 'xj-care-title', bank.crisisNote.title));
        care.append(el('p', 'xj-care-text', bank.crisisNote.text));
        const ul = el('ul', 'xj-care-lines');
        const lines = Array.isArray(bank.crisisNote.lines) ? [...bank.crisisNote.lines] : [];
        if (r.crisisTriggered && !lines.some((x) => /120|110/.test(String(x.tel || '')))) {
          lines.push({ name: '紧急医疗 / 公安救助', tel: '120 / 110', note: '如当下存在即刻安全风险，请立即拨打' });
        }
        lines.forEach((ln) => {
          const li = el('li');
          li.append(el('strong', null, `${ln.name}：${ln.tel}`), el('span', null, ln.note ? `（${ln.note}）` : ''));
          ul.append(li);
        });
        care.append(ul);
        wrap.append(care);
      }

      // 直线作答轻提示（绝不改动分数）
      if (r.straightLine) {
        const sl = el('aside', 'xj-straight-note');
        sl.setAttribute('role', 'note');
        sl.textContent = `轻提示：本次有 ${r.straightLine.ratio}% 的题目选择了同一档选项（未改动你的得分）。若刚才只是随手快点，改天按第一直觉重测会更贴近真实状态。`;
        wrap.append(sl);
      }

      // 补测升级前后温和对比
      if (r.prevResult && r.prevResult.count < r.count) {
        const diffCard = el('section', 'xj-diff-card');
        diffCard.append(el('h3', 'card-title', `本次与较短档的差异（${r.prevResult.count} 题 → ${r.count} 题）`));
        const prevHead = r.prevResult.headline || r.prevResult.code;
        const curHead = r.headline || r.code;
        diffCard.append(el(
          'p',
          'xj-diff-lead',
          prevHead === curHead
            ? `补测后核心结果保持为「${curHead}」，整体画像较为稳定。`
            : `由上次的「${prevHead}」调整为「${curHead}」——题量扩充后，原本靠近中线的维度会呈现出更细腻的侧重。`
        ));
        const chips = el('div', 'xj-diff-chips');
        if (Array.isArray(r.bipolar) && Array.isArray(r.prevResult.bipolar) && r.prevResult.bipolar.length) {
          r.bipolar.forEach((cb) => {
            const pb = r.prevResult.bipolar.find((x) => x.key === cb.key);
            if (!pb) return;
            const delta = cb.leftPct - pb.leftPct;
            const txt = `${cb.title}：${pb.leftPct}% → ${cb.leftPct}%（${delta === 0 ? '持平' : (delta > 0 ? `+${delta}%` : `${delta}%`)}）`;
            chips.append(el('span', `xj-diff-chip${Math.abs(delta) >= 8 ? ' is-flip' : ''}`, txt));
          });
        } else if (Array.isArray(r.dims) && Array.isArray(r.prevResult.dims) && r.prevResult.dims.length) {
          const shifts = r.dims.map((cd) => {
            const pd = r.prevResult.dims.find((x) => x.key === cd.key);
            return pd ? { name: cd.short || cd.name, from: pd.pct, to: cd.pct, delta: cd.pct - pd.pct } : null;
          }).filter(Boolean).sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));
          const notable = shifts.filter((x) => Math.abs(x.delta) >= 3).slice(0, 5);
          (notable.length ? notable : shifts.slice(0, 3)).forEach((s) => {
            const txt = `${s.name}：${s.from}% → ${s.to}%（${s.delta === 0 ? '持平' : (s.delta > 0 ? `+${s.delta}%` : `${s.delta}%`)}）`;
            chips.append(el('span', `xj-diff-chip${Math.abs(s.delta) >= 10 ? ' is-flip' : ''}`, txt));
          });
        }
        if (chips.childNodes.length) diffCard.append(chips);
        wrap.append(diffCard);
      }

      // 顶部结果英雄卡
      const hero = el('section', 'mbti-res-hero');
      if (r.swatchHex) {
        const bar = el('div', 'xj-swatch-banner');
        bar.style.backgroundColor = r.swatchHex;
        bar.append(el('span', 'xj-swatch-hex', `${r.headline}  ${r.swatchHex.toUpperCase()}`));
        if (r.colorPoem) bar.append(el('span', 'xj-swatch-poem', r.colorPoem));
        hero.append(bar);
      }
      const top = el('div', 'mbti-res-top');
      const idBox = el('div', 'mbti-res-id');
      idBox.append(el('span', 'mbti-res-meta', `${bank.title} · ${r.count} 题 · ${formatTime(r.at)}`));
      const codeEl = el('div', `mbti-res-code${String(r.headline || '').length > 5 ? ' is-cn' : ''}`, r.headline);
      idBox.append(codeEl);
      if (r.subtitle) {
        const nm = el('p', 'mbti-res-name', r.subtitle);
        if (r.accent) nm.style.color = r.accent;
        idBox.append(nm);
      }
      if (r.subMeta && !r.swatchHex) idBox.append(el('p', 'xj-res-submeta', r.subMeta));

      const seal = el('div', 'mbti-res-seal', r.seal || bank.stamp);
      seal.setAttribute('aria-hidden', 'true');
      if (r.swatchHex) {
        seal.style.background = r.swatchHex;
        seal.style.boxShadow = `inset 0 0 0 2px ${r.swatchHex}, inset 0 0 0 4px rgba(252,252,249,.55)`;
      } else if (isWellbeing) {
        const calmBg = r.accent || '#4f7479';
        seal.style.background = calmBg;
        seal.style.boxShadow = `inset 0 0 0 2px ${calmBg}, inset 0 0 0 4px rgba(252,252,249,.55)`;
      }
      top.append(idBox, seal);
      hero.append(top);

      if (r.motto) {
        const m = el('blockquote', 'mbti-res-motto', `「${r.motto}」`);
        if (r.accent) m.style.borderLeftColor = r.accent;
        hero.append(m);
      }
      if (r.summary) hero.append(el('p', 'mbti-res-summary', r.summary));
      if (r.match) {
        const mn = el('p', 'mbti-res-note');
        mn.append(el('b', null, '默契参考：'), r.match);
        hero.append(mn);
      }
      wrap.append(hero);

      // 拖延症主诱因小卡
      if (r.subProf) {
        const sp = el('section', 'mbti-section');
        sp.append(el('h3', 'card-title', '你的主导拖延诱因'));
        const card = el('div', 'xj-callout');
        card.append(
          el('strong', 'xj-callout-head', `${r.subProf.name}（${r.keyDim.pct}%）`),
          el('p', 'xj-callout-motto', `「${r.subProf.motto}」`),
          el('p', 'xj-callout-body', r.subProf.summary)
        );
        if (r.subProf.starterTip) {
          const tip = el('p', 'xj-callout-tip');
          tip.append(el('b', null, '立刻可用的起步动作：'), r.subProf.starterTip);
          card.append(tip);
        }
        sp.append(card);
        wrap.append(sp);
      }

      // 属性名刺条（如本命香调前中后调、ABO 信息素、哨向精神体、帝王朝代等）
      if (Array.isArray(r.attrs) && r.attrs.length) {
        const sec = el('section', 'mbti-section');
        sec.append(el('h3', 'card-title', bank.attrsTitle || '核心画像档案'));
        const aGrid = el('div', `xj-attrs-grid${r.attrs.length === 3 ? ' is-c3' : ''}`);
        r.attrs.forEach((at) => {
          const c = el('div', 'xj-attr-card');
          c.append(el('small', null, at.k), el('strong', null, at.v));
          aGrid.append(c);
        });
        sec.append(aGrid);
        if (Array.isArray(r.noteBar) && r.noteBar.length) {
          const nb = el('div', 'xj-notebar');
          r.noteBar.forEach((seg) => {
            const sp = el('span');
            sp.style.flex = String(seg.w || 1);
            sp.style.background = seg.color || r.accent;
            nb.append(sp);
          });
          sec.append(nb);
        }
        wrap.append(sec);
      }

      // 可视化图表区
      if (r.scoring === 'coord_map') {
        const sec = el('section', 'mbti-section');
        sec.append(el('h3', 'card-title', bank.mapTitle || '二维坐标分布图'));
        const mapBox = el('div', 'xj-map-box');
        mapBox.append(Charts.createCoordMapSvg(r.xPct, r.yPct, bank.points || [], {
          xLabels: bank.xLabels,
          yLabels: bank.yLabels,
          bestId: r.bestId,
          accent: r.accent,
        }));
        sec.append(mapBox);
        if (r.nearPoints && r.nearPoints.length > 1) {
          const nGrid = el('div', 'xj-top3-grid xj-viz-mt');
          r.nearPoints.forEach((pt, idx) => {
            const card = el('div', `xj-t3-card${idx === 0 ? ' is-best' : ''}`);
            card.append(
              el('div', 'xj-t3-head', `#${idx + 1} · 契合度 ${pt.fit}%`),
              el('strong', 'xj-t3-code is-sm', pt.name),
              el('span', 'xj-t3-name', pt.group || pt.badge || '')
            );
            nGrid.append(card);
          });
          sec.append(nGrid);
        }
        wrap.append(sec);
      } else if (r.scoring === 'dual_compare') {
        const sec = el('section', 'mbti-section');
        sec.append(el('h3', 'card-title', `${bank.leftLabel || '暗影'} VS ${bank.rightLabel || '光面'} 对照`));
        const dimMap = r.dimMap || Object.fromEntries((r.dims || []).map((d) => [d.key, d]));
        sec.append(Charts.createDualCompareSvg(bank.pairs || [], dimMap, {
          leftLabel: bank.leftLabel,
          rightLabel: bank.rightLabel,
        }));
        const lr = el('div', 'xj-meta-cards xj-viz-mt');
        if (r.leftProfile && r.leftProfile.name) {
          const c1 = el('div', 'xj-mcard');
          c1.append(el('small', null, `主${bank.leftShort || '暗影'} · ${r.leftProfile.name}`), el('p', null, r.leftProfile.summary || ''));
          lr.append(c1);
        }
        if (r.rightProfile && r.rightProfile.name) {
          const c2 = el('div', 'xj-mcard');
          c2.append(el('small', null, `主${bank.rightShort || '光面'} · ${r.rightProfile.name}`), el('p', null, r.rightProfile.summary || ''));
          lr.append(c2);
        }
        if (lr.childNodes.length) sec.append(lr);
        wrap.append(sec);
      } else if (r.scoring === 'level10') {
        const sec = el('section', 'mbti-section');
        sec.append(el('h3', 'card-title', `${bank.levelName || '等级'}阶梯（Lv.1 – Lv.10）`));
        sec.append(Charts.createLevel10Svg(r.level, { accent: r.accent }));
        if (r.dims && r.dims.length >= 3) {
          const lay = el('div', 'xj-viz-split xj-viz-mt');
          const chartWrap = el('div', 'xj-viz-box');
          chartWrap.append(Charts.createRadarSvg(r.dims, { accent: r.accent }));
          lay.append(chartWrap, buildRankedBars(r.dims, r.accent, true));
          sec.append(lay);
        }
        wrap.append(sec);
      } else if (r.scoring === 'archetype_match') {
        const sec = el('section', 'mbti-section');
        sec.append(el('h3', 'card-title', '维度雷达与原型轮廓（虚线为原型参考）'));
        if (r.dims && r.dims.length >= 3) {
          const lay = el('div', 'xj-viz-split');
          const chartWrap = el('div', 'xj-viz-box');
          chartWrap.append(Charts.createRadarSvg(r.dims, { accent: r.accent, refVec: r.refVec }));
          lay.append(chartWrap, buildRankedBars(r.dims, r.accent, false));
          sec.append(lay);
        }
        if (r.topArchetypes && r.topArchetypes.length > 1) {
          const nGrid = el('div', 'xj-top3-grid xj-viz-mt');
          r.topArchetypes.forEach((ar, idx) => {
            const card = el('div', `xj-t3-card${idx === 0 ? ' is-best' : ''}`);
            card.append(
              el('div', 'xj-t3-head', `#${idx + 1} · 契合度 ${ar.fit}%`),
              el('strong', 'xj-t3-code is-sm', ar.name),
              el('span', 'xj-t3-name', ar.badge || '')
            );
            nGrid.append(card);
          });
          sec.append(nGrid);
        }
        wrap.append(sec);
      } else if (r.scoring === 'quadrant2d') {
        const sec = el('section', 'mbti-section');
        sec.append(el('h3', 'card-title', '依恋双轴四象限坐标'));
        const lay = el('div', 'xj-viz-split');
        const chartWrap = el('div', 'xj-viz-box');
        chartWrap.append(Charts.createQuadrantSvg(r.xPct, r.yPct, {
          xLabels: bank.xLabels,
          yLabels: bank.yLabels,
          activeKey: r.quadKey,
        }));
        lay.append(chartWrap, buildRankedBars(r.dims, r.accent, true));
        sec.append(lay);
        wrap.append(sec);
      } else if (r.scoring === 'bipolar_16' || r.scoring === 'mental_age') {
        const sec = el('section', 'mbti-section');
        sec.append(el('h3', 'card-title', r.scoring === 'mental_age' ? '五维心龄倾向' : '四轴气质倾向'));
        const axesBox = el('div', 'mbti-axes');
        (r.bipolar || []).forEach((a) => {
          const item = el('div');
          const hd = el('div', 'mbti-axis-head');
          hd.append(
            el('span', a.leftPct >= 50 ? 'is-win' : '', `${a.leftName} ${a.leftPct}%`),
            el('span', 'mbti-axis-mid', `${a.title} · ${a.strength}`),
            el('span', a.rightPct > 50 ? 'is-win' : '', `${a.rightPct}% ${a.rightName}`)
          );
          const tr = el('div', 'mbti-axis-track');
          const fill = el('i', a.leftPct >= 50 ? 'is-left' : 'is-right');
          if (a.leftPct >= 50) { fill.style.left = '0'; fill.style.width = `${a.leftPct}%`; }
          else { fill.style.left = `${a.leftPct}%`; fill.style.width = `${a.rightPct}%`; }
          tr.append(fill, el('span', 'mbti-axis-zero'));
          item.append(hd, tr);
          axesBox.append(item);
        });
        sec.append(axesBox);
        wrap.append(sec);
      } else if (r.scoring === 'clinical_sum') {
        const sec = el('section', 'mbti-section');
        sec.append(el('h3', 'card-title', '得分分级标尺'));
        sec.append(Charts.createMeterSvg(r.rawScore, r.maxScore, bank.bands, { unit: '分', calm: true }));
        const leg = el('div', 'xj-band-legend');
        (bank.bands || []).forEach((b) => {
          const isCur = r.rawScore >= b.min && r.rawScore <= b.max;
          const chip = el('div', `xj-band-item${isCur ? ' is-cur' : ''}`);
          chip.append(el('strong', null, `${b.min}–${b.max} 分`), el('span', null, b.level));
          leg.append(chip);
        });
        sec.append(leg);
        wrap.append(sec);
      } else if (r.scoring === 'index_radar') {
        const sec = el('section', 'mbti-section');
        sec.append(el('h3', 'card-title', `${bank.indexName || '综合指数'} · 分段与维度雷达`));
        sec.append(Charts.createMeterSvg(r.indexPct, 100, bank.bands, { unit: '', calm: isWellbeing }));
        if (r.dims && r.dims.length >= 3) {
          const lay = el('div', 'xj-viz-split xj-viz-mt');
          const chartWrap = el('div', 'xj-viz-box');
          chartWrap.append(Charts.createRadarSvg(r.dims, { accent: r.accent }));
          lay.append(chartWrap, buildRankedBars(r.dims, r.accent, true, bank.higherIsBetter));
          sec.append(lay);
        } else if (r.dims && r.dims.length > 0) {
          const wrapBars = el('div', 'xj-viz-mt');
          wrapBars.append(buildRankedBars(r.dims, r.accent, true, bank.higherIsBetter));
          sec.append(wrapBars);
        }
        wrap.append(sec);
      } else if (r.dims && r.dims.length >= 3) {
        const sec = el('section', 'mbti-section');
        sec.append(el('h3', 'card-title', '维度雷达与排序'));
        const lay = el('div', 'xj-viz-split');
        const chartWrap = el('div', 'xj-viz-box');
        chartWrap.append(Charts.createRadarSvg(r.dims, { accent: r.accent }));
        lay.append(chartWrap, buildRankedBars(r.dims, r.accent, bank.resultMode === 'codes' || bank.resultMode === 'dark'));
        sec.append(lay);
        wrap.append(sec);
      } else if (r.dims && r.dims.length > 0) {
        const sec = el('section', 'mbti-section');
        sec.append(el('h3', 'card-title', '维度得分分布'));
        sec.append(buildRankedBars(r.dims, r.accent, true));
        wrap.append(sec);
      }

      // 传统色卡全色板展示
      if (bank.resultMode === 'swatch' && r.dims) {
        const sec = el('section', 'mbti-section');
        sec.append(el('h3', 'card-title', '六味传统色占比'));
        const swGrid = el('div', 'xj-swatch-grid');
        [...r.dims].sort((a, b) => b.pct - a.pct).forEach((d, idx) => {
          const item = el('div', `xj-swatch-card${idx === 0 ? ' is-top' : ''}`);
          const chip = el('div', 'xj-swatch-chip');
          chip.style.backgroundColor = d.color;
          item.append(chip);
          const meta = el('div', 'xj-swatch-meta');
          meta.append(el('strong', null, d.name), el('span', null, `${d.pct}%`), el('small', null, d.color.toUpperCase()));
          item.append(meta);
          swGrid.append(item);
        });
        sec.append(swGrid);
        wrap.append(sec);
      }

      // 子维度（dimensions[].facets）细看：题目带 facet 下标时自动出现
      if (Array.isArray(r.dims) && r.dims.some((d) => d.facets && d.facets.length)) {
        const sec = el('section', 'mbti-section');
        sec.append(el('h3', 'card-title', `${r.dims.length} 维深度解读与子维度`));
        const fGrid = el('div', 'mbti-facets-grid');
        r.dims.forEach((d) => {
          const grp = el('div', 'mbti-fgroup');
          grp.append(el('h4', null, `${d.code} · ${d.name}（${d.pct}% · ${levelWord(d.pct)}）`));
          grp.append(el('p', 'xj-fnote', d.pct >= 50 ? (d.highDesc || d.desc) : (d.lowDesc || d.desc)));
          (d.facets || []).forEach((fc) => {
            const row = el('div', 'mbti-frow');
            const lbs = el('div', 'mbti-flabels');
            lbs.append(el('span', 'is-win', fc.name), el('span', null, `${fc.pct}%`));
            const bar = el('div', 'xj-hbar');
            const fill = el('i');
            fill.style.width = `${fc.pct}%`;
            fill.style.background = d.color;
            bar.append(fill);
            row.append(lbs, bar);
            grp.append(row);
          });
          fGrid.append(grp);
        });
        sec.append(fGrid);
        wrap.append(sec);
      }

      // 九型人格专属：核心动机、侧翼与成长/压力箭头
      if (r.scoring === 'enneagram') {
        const sec = el('section', 'mbti-section');
        sec.append(el('h3', 'card-title', '核心动机 · 侧翼与动态箭头'));
        const grid = el('div', 'xj-meta-cards');
        const addMeta = (k, v) => {
          if (!v) return;
          const c = el('div', 'xj-mcard');
          c.append(el('small', null, k), el('p', null, v));
          grid.append(c);
        };
        addMeta('核心渴望', r.desire);
        addMeta('深层恐惧', r.fear);
        addMeta(`侧翼倾向（${r.wingCode}）`, r.wingNote);
        addMeta(`成长整合（→ ${r.growth} 号）`, r.growthNote);
        addMeta(`压力退行（→ ${r.stress} 号）`, r.stressNote);
        addMeta('三元组参考（Tritype）', `${r.tritype}（腹 / 心 / 脑各取最高一型）`);
        sec.append(grid);
        wrap.append(sec);
      }

      // 荣格八维专属：前三契合 MBTI 型号
      if (r.scoring === 'jung8' && r.topTypes && r.topTypes.length) {
        const sec = el('section', 'mbti-section');
        sec.append(el('h3', 'card-title', 'Grant 功能栈契合度 Top 3'));
        const tGrid = el('div', 'xj-top3-grid');
        r.topTypes.forEach((tp, idx) => {
          const card = el('div', `xj-t3-card${idx === 0 ? ' is-best' : ''}`);
          card.append(
            el('div', 'xj-t3-head', `#${idx + 1} · 契合指数 ${tp.fit}`),
            el('strong', 'xj-t3-code', tp.code),
            el('span', 'xj-t3-name', tp.name),
            el('small', 'xj-t3-stack', (tp.stack || []).join(' → '))
          );
          tGrid.append(card);
        });
        sec.append(tGrid);
        wrap.append(sec);
      }

      // 霍兰德专属：适合职业方向与工作环境
      if (r.scoring === 'holland' && r.careers && r.careers.length) {
        const sec = el('section', 'mbti-section');
        sec.append(el('h3', 'card-title', `契合职业方向与理想环境（${r.code}）`));
        if (r.env) sec.append(el('p', 'xj-env-note', `理想氛围：${r.env}`));
        const chips = el('div', 'xj-career-chips');
        r.careers.forEach((c) => chips.append(el('span', 'xj-career-chip', c)));
        sec.append(chips);
        wrap.append(sec);
      }

      // 动物塑专属：默契伙伴
      if (r.scoring === 'bipolar_16' && r.partners && r.partners.length) {
        const sec = el('section', 'mbti-section');
        sec.append(el('h3', 'card-title', '山林默契搭档'));
        const pGrid = el('div', 'mbti-detail-grid');
        r.partners.forEach((pt) => {
          const c = el('div', 'xj-mcard');
          c.append(el('small', null, pt.code), el('strong', 'xj-pt-name', pt.name), el('p', null, pt.reason));
          pGrid.append(c);
        });
        sec.append(pGrid);
        wrap.append(sec);
      }

      // ==================== v9 个性化深度解析（按真实得分组合 + 全维度高低分解读 + 作答画像） ====================
      function buildDeepAnalysis() {
        const out = [];
        // 统计本次作答的鲜明度 / 中立率
        const ansVals = r.answers ? Object.values(r.answers) : [];
        const totalAns = ansVals.length;
        let decCnt = 0;
        let neuCnt = 0;
        if (totalAns && bank.scaleType !== 'freq4') {
          ansVals.forEach((v) => {
            if (Math.abs(Number(v)) >= 2) decCnt += 1;
            else if (Number(v) === 0) neuCnt += 1;
          });
        }
        const decPct = totalAns ? Math.round((decCnt / totalAns) * 100) : 0;
        const neuPct = totalAns ? Math.round((neuCnt / totalAns) * 100) : 0;
        const mildPct = Math.max(0, 100 - decPct - neuPct);

        // 1. 固定题量频次自查（clinical_sum）：温和指出得分偏高的具体生活困扰项（从当前内存 st.answers 读取，不落盘）
        const clinAns = r.answers || st.answers;
        const period = bank.periodLabel || '近两周';
        if (r.scoring === 'clinical_sum' && clinAns && Array.isArray(bank.questions)) {
          const sec = el('section', 'mbti-section xj-deep-sec');
          sec.append(el('h3', 'card-title', '本次逐项观察与温和拆解'));
          const scored = bank.questions.map((q) => ({ q, v: Number(clinAns[q.id] || 0) }));
          const highQs = scored.filter((x) => x.v >= 2).sort((a, b) => b.v - a.v);
          const midQs = scored.filter((x) => x.v === 1);
          const zeroCnt = scored.filter((x) => x.v === 0).length;
          const leadTxt = highQs.length
            ? `在 ${scored.length} 项日常感受里，有 ${highQs.length} 项达到了「一半以上天数」或「几乎每天」，${midQs.length} 项偶尔出现，另有 ${zeroCnt} 项基本没有困扰。先把最消耗你的前两三件事照顾好，往往比强迫自己立刻全面好转更有效。`
            : midQs.length
              ? `${period}没有出现持续高频率困扰，只有 ${midQs.length} 项偶尔冒头（选了「好几天」），其余 ${zeroCnt} 项状态平稳。这说明你整体仍保有不错的自我调节弹性。`
              : `全部 ${scored.length} 项${period}都基本没有困扰，说明你这段时间的情绪底色和作息节律都比较安稳，继续保持让自己舒服的小习惯就好。`;
          sec.append(el('p', 'xj-deep-lead', leadTxt));

          if (highQs.length || midQs.length) {
            const grid = el('div', 'xj-deep-grid');
            const focusList = (highQs.length ? highQs : midQs).slice(0, 4);
            focusList.forEach(({ q, v }) => {
              const box = el('div', 'xj-deep-box');
              const freqTxt = v >= 3 ? '几乎每天' : v === 2 ? '一半以上天数' : '有几天';
              box.append(
                el('span', 'xj-deep-box-k', `需留意信号 · ${freqTxt}`),
                el('p', null, q.text || q.t || '')
              );
              grid.append(box);
            });
            sec.append(grid);
          }
          out.push(sec);
          return out;
        }

        // 2. 双轴十六型 / 心理年龄（bipolar_16 / mental_age）：逐轴详析卡
        if ((r.scoring === 'bipolar_16' || r.scoring === 'mental_age') && Array.isArray(r.bipolar) && r.bipolar.length) {
          const sec = el('section', 'mbti-section xj-deep-sec');
          sec.append(el('h3', 'card-title', '逐轴深度拆解'));
          const clearAxes = r.bipolar.filter((a) => Math.max(a.leftPct, a.rightPct) >= 66);
          const midAxes = r.bipolar.filter((a) => Math.abs(a.leftPct - 50) <= midlineMargin(a.count));
          const leadParts = [];
          if (clearAxes.length) {
            leadParts.push(`你最鲜明的标签落在${clearAxes.map((a) => `「${a.leftPct >= 50 ? a.leftName : a.rightName}」（${Math.max(a.leftPct, a.rightPct)}%）`).join('、')}上，这些习惯在生活里几乎是下意识的本能反应。`);
          }
          if (midAxes.length) {
            leadParts.push(`而在${midAxes.map((a) => `「${a.title}」`).join('、')}上你接近中间线，两种做法都能切换自如，不算死板的一边倒。`);
          }
          if (!leadParts.length) {
            leadParts.push('你的几条核心轴线倾向清晰又不走极端，既有自己舒服的节奏，也能照顾到身边人的步调。');
          }
          sec.append(el('p', 'xj-deep-lead', leadParts.join('')));

          const dGrid = el('div', 'xj-dim-grid');
          r.bipolar.forEach((a) => {
            const winLeft = a.leftPct >= 50;
            const winPct = winLeft ? a.leftPct : a.rightPct;
            const winName = winLeft ? a.leftName : a.rightName;
            const otherName = winLeft ? a.rightName : a.leftName;
            const dimMeta = (bank.dimensions || []).find((x) => x.key === a.key) || {};
            const card = el('article', 'xj-dim-card');
            card.style.setProperty('--dim-c', r.accent || '#3f5f57');
            const hd = el('div', 'xj-dim-head');
            hd.append(el('h4', 'xj-dim-name', a.title));
            const meta = el('div', 'xj-dim-meta');
            meta.append(el('span', 'xj-dim-pct', `${winPct}%`), el('span', 'xj-dim-badge', a.strength || strengthWord(winPct, a.count)));
            hd.append(meta);
            const bar = el('div', 'xj-dim-bar');
            const fill = el('i');
            fill.style.width = `${winPct}%`;
            bar.append(fill);
            const isNear = Math.abs(a.leftPct - 50) <= midlineMargin(a.count);
            const prose = isNear
              ? `你更靠近「${winName}」（${winPct}%），但和「${otherName}」差距很小。${dimMeta.desc || ''} 遇到不同场合，你两边都能顺手切换。`
              : `你在这一轴明显偏向「${winName}」（${winPct}%）。${dimMeta.desc || ''} 比起「${otherName}」，这种方式更贴合你平时的舒适区。`;
            card.append(hd, bar, el('p', 'xj-dim-desc', prose));
            dGrid.append(card);
          });
          sec.append(dGrid);
          if (totalAns && bank.scaleType !== 'freq4') {
            sec.append(el('p', 'xj-honest-note', `作答参考：本次共答 ${r.count} 题，鲜明表态占 ${decPct}%、温和倾向占 ${mildPct}%、中立「说不好」占 ${neuPct}%。`));
          }
          out.push(sec);
          return out;
        }

        // 3. 所有多维度模型（archetype_match / dimensions_radar / index_radar / level10 / coord_map / quadrant2d / dual_compare / enneagram / holland / jung8）
        if (Array.isArray(r.dims) && r.dims.length >= 2) {
          const sorted = [...r.dims].sort((a, b) => b.pct - a.pct);
          const top1 = sorted[0];
          const top2 = sorted[1];
          const low1 = sorted[sorted.length - 1];
          const gap = top1.pct - top2.pct;
          const spread = top1.pct - low1.pct;
          const runner = (Array.isArray(r.topArchetypes) && r.topArchetypes.length > 1)
            ? { a1: r.topArchetypes[0], a2: r.topArchetypes[1] }
            : (Array.isArray(r.nearPoints) && r.nearPoints.length > 1)
              ? { a1: r.nearPoints[0], a2: r.nearPoints[1] }
              : null;

          // 3a. 主次组合与复合气质总览
          const syn = el('section', 'mbti-section xj-deep-sec');
          syn.append(el('h3', 'card-title', isWellbeing ? '你的状态重点拆解' : '你的核心特征与组合解析'));

          const leadParts = [];
          if (spread < 16) {
            leadParts.push(`你的各项得分非常均衡（最高「${top1.name}」${top1.pct}%，最低「${low1.name}」${low1.pct}%，落差仅 ${spread}%），说明你不是单一套路的人，而是会根据身边人和当下处境灵活调整状态。`);
          } else if (gap >= 14) {
            leadParts.push(`你最鲜明的主轴是「${top1.name}」（${top1.pct}%），领先第二名「${top2.name}」（${top2.pct}%）达 ${gap}%——这是你身上最稳定、别人最容易第一时间察觉到的特质。`);
          } else {
            leadParts.push(`你呈现出典型的「双核组合」：「${top1.name}」（${top1.pct}%）与「${top2.name}」（${top2.pct}%）并驾齐驱，两者互相补充，让你既有前者的鲜明底色，也保留了后者的细腻平衡。`);
          }
          if (runner && runner.a1 && runner.a2 && runner.a2.name && runner.a2.name !== runner.a1.name) {
            const fitDiff = Math.abs((runner.a1.fit || 0) - (runner.a2.fit || 0));
            leadParts.push(`除了最契合的「${runner.a1.name}」（契合度 ${runner.a1.fit}%），你骨子里还藏着几分「${runner.a2.name}」（${runner.a2.fit}%）的影子——${fitDiff <= 8 ? '两者非常接近，你在不同场合经常自然切换' : '在熟人面前或放松下来时，这第二面就会悄悄露出来'}。`);
          }
          syn.append(el('p', 'xj-deep-lead', leadParts.join('')));

          const boxGrid = el('div', 'xj-deep-grid');
          const addBox = (k, txt) => {
            if (!txt) return;
            const b = el('div', 'xj-deep-box');
            b.append(el('span', 'xj-deep-box-k', k), el('p', null, txt));
            boxGrid.append(b);
          };
          addBox(
            isWellbeing ? `首要关注点 · ${top1.name}（${top1.pct}%）` : `第一驱动力 · ${top1.name}（${top1.pct}%）`,
            top1.pct >= 48 ? (top1.highDesc || top1.desc) : (top1.lowDesc || top1.desc)
          );
          addBox(
            isWellbeing ? `次要观察点 · ${top2.name}（${top2.pct}%）` : `第二底色 · ${top2.name}（${top2.pct}%）`,
            top2.pct >= 48 ? (top2.highDesc || top2.desc) : (top2.lowDesc || top2.desc)
          );
          if (low1.key !== top1.key && low1.key !== top2.key) {
            addBox(
              isWellbeing ? `相对平稳项 · ${low1.name}（${low1.pct}%）` : `留白与克制面 · ${low1.name}（${low1.pct}%）`,
              low1.pct <= 52 ? (low1.lowDesc || low1.desc) : `即便在得分最低的「${low1.name}」上你也达到 ${low1.pct}%，整体能量偏充沛。${low1.desc || ''}`
            );
          }
          const nearDims = sorted.filter((d) => Math.abs(d.pct - 50) <= midlineMargin(d.count));
          if (isWellbeing) {
            addBox(
              '温和落地起步',
              `不用一次把所有习惯全改掉：这周只要先针对「${top1.name}」做一个最小调整（每天 5 分钟就能完成的小事），状态就容易慢慢松快下来。`
            );
          } else if (nearDims.length) {
            addBox(
              '弹性与可塑区',
              `你在${nearDims.slice(0, 3).map((d) => `「${d.name}」（${d.pct}%）`).join('、')}上处于中间带，说明这些地方既不被规则锁死、也不易走偏，遇到不同人时最容易展现高情商弹性。`
            );
          } else {
            addBox(
              '高反差张力',
              `「${top1.name}」（${top1.pct}%）与「${low1.name}」（${low1.pct}%）拉开 ${spread}% 的差距，让你做事爱憎分明、辨识度很强；遇到和自己相反节奏的人时，先多留半拍缓冲会更顺畅。`
            );
          }
          syn.append(boxGrid);
          out.push(syn);

          // 3b. 全维度逐项详评卡（已有子维度卡片时不重复堆叠）
          if (!sorted.some((d) => d.facets && d.facets.length) && sorted.some((d) => d.highDesc || d.lowDesc || d.desc)) {
            const dimSec = el('section', 'mbti-section xj-deep-sec');
            dimSec.append(el('h3', 'card-title', `全部 ${sorted.length} 项维度逐项详评`));
            const dGrid = el('div', 'xj-dim-grid');
            sorted.forEach((d) => {
              const card = el('article', 'xj-dim-card');
              card.style.setProperty('--dim-c', d.color || r.accent || '#3f5f57');
              const hd = el('div', 'xj-dim-head');
              hd.append(el('h4', 'xj-dim-name', d.name));
              const meta = el('div', 'xj-dim-meta');
              meta.append(el('span', 'xj-dim-pct', `${d.pct}%`), el('span', 'xj-dim-badge', levelWord(d.pct)));
              hd.append(meta);
              const bar = el('div', 'xj-dim-bar');
              const fill = el('i');
              fill.style.width = `${d.pct}%`;
              bar.append(fill);
              let readTxt = '';
              if (d.pct >= 58) readTxt = d.highDesc || d.desc || '';
              else if (d.pct <= 42) readTxt = d.lowDesc || d.desc || '';
              else {
                const base = d.desc ? `${d.desc}` : '';
                const lean = d.pct >= 50 ? (d.highDesc || '') : (d.lowDesc || '');
                readTxt = `你在这一项处在中间平衡带（${d.pct}%），不会走极端。${lean || base}`;
              }
              card.append(hd, bar, el('p', 'xj-dim-desc', readTxt));
              if (d.desc && d.desc !== readTxt && (d.pct >= 58 || d.pct <= 42)) {
                card.append(el('p', 'xj-dim-sub', `维度说明：${d.desc}`));
              }
              dGrid.append(card);
            });
            dimSec.append(dGrid);
            if (totalAns && bank.scaleType !== 'freq4') {
              const borderTxt = nearDims.length
                ? ` 其中${nearDims.slice(0, 3).map((d) => `「${d.short || d.name}」`).join('、')}贴近中线，不同心境下会有轻微波幅。`
                : ' 各维度信号清晰，整体画像区分度较高。';
              dimSec.append(el('p', 'xj-honest-note', `作答参考：本次共答 ${r.count} 题，鲜明表态占 ${decPct}%、温和倾向占 ${mildPct}%、中立占 ${neuPct}%。${borderTxt}`));
            }
            out.push(dimSec);
          }
        }
        return out;
      }

      buildDeepAnalysis().forEach((sec) => wrap.append(sec));

      // 优势与盲点（非临床量表）
      if ((r.strengths && r.strengths.length) || (r.blindspots && r.blindspots.length)) {
        const sec = el('section', 'mbti-section');
        const dg = el('div', 'mbti-detail-grid');
        if (r.strengths && r.strengths.length) {
          const box = el('div');
          box.append(el('h3', 'card-title', r.scoring === 'index_radar' ? '积极信号与资源' : '典型亮点'));
          const ul = el('ul', 'mbti-bullets');
          r.strengths.forEach((s) => ul.append(el('li', null, s)));
          box.append(ul);
          dg.append(box);
        }
        if (r.blindspots && r.blindspots.length) {
          const box = el('div');
          box.append(el('h3', 'card-title', r.scoring === 'index_radar' ? '易被忽略的耗能点' : '留意之处'));
          const ul = el('ul', 'mbti-bullets is-warn');
          r.blindspots.forEach((s) => ul.append(el('li', null, s)));
          box.append(ul);
          dg.append(box);
        }
        sec.append(dg);
        wrap.append(sec);
      }

      // 临床量表实用舒缓建议
      if (r.advice && r.advice.length) {
        const sec = el('section', 'mbti-section');
        sec.append(el('h3', 'card-title', '温和照护建议'));
        const ul = el('ul', 'mbti-bullets');
        r.advice.forEach((a) => ul.append(el('li', null, a)));
        sec.append(ul);
        if (bank.crisisNote && !r.crisisTriggered && !r.seekHelp) {
          const footHelp = el('p', 'xj-help-quiet', bank.helpQuiet || '如需专业心理支持，随时可拨打全国统一公益心理援助热线 12356，或希望 24 热线 400-161-9995。');
          sec.append(footHelp);
        }
        wrap.append(sec);
      }

      // 生活/关系/行动锦囊
      if (r.tips && r.tips.length) {
        const sec = el('section', 'mbti-section');
        sec.append(el('h3', 'card-title', '延伸观察与建议'));
        const dl = el('dl', 'mbti-tips');
        r.tips.forEach((t) => {
          const d = el('div');
          d.append(el('dt', null, t.dt), el('dd', null, t.dd));
          dl.append(d);
        });
        sec.append(dl);
        wrap.append(sec);
      }

      // 保留已答题目，继续补测升级（S / A 级非满档时显示）
      const higherTiers = (!isEphemeral && r.answers && tiers.length > 1)
        ? tiers.filter((t) => t.count > r.count)
        : [];
      if (higherTiers.length) {
        const upBox = el('section', 'xj-upgrade-card');
        upBox.append(el('h3', 'card-title', `再答 ${higherTiers[0].count - r.count} 题，就能升级到「${higherTiers[0].name}」`));
        const nearNames = [];
        if (Array.isArray(r.bipolar)) {
          r.bipolar.forEach((b) => {
            if (Math.abs(b.leftPct - 50) <= midlineMargin(b.count)) nearNames.push(b.title);
          });
        } else if (Array.isArray(r.dims)) {
          r.dims.forEach((d) => {
            if (Math.abs(d.pct - 50) <= midlineMargin(d.count)) nearNames.push(d.short || d.name);
          });
        }
        const upDesc = nearNames.length
          ? `当前「${nearNames.slice(0, 3).join('、')}」接近中线（两种倾向都有）。已保留你刚答完的 ${r.count} 题答案，升级补答新增题目会让维度更清晰。`
          : `已保留你刚答完的 ${r.count} 题答案，升级到更深档位只需补答新增题目，无需重复作答。`;
        upBox.append(el('p', 'xj-upgrade-desc', upDesc));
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

      // 底部操作按钮：主按钮「生成心镜名片」（情绪自评卷与不落盘量表不出现），次按钮「保存本页长图」
      const acts = el('div', 'mbti-res-acts');
      const showCard = Boolean(cardHref) && !isEphemeral && !isWellbeing;
      if (showCard) {
        const cardBtn = el('a', 'btn btn-primary xj-namecard-go', '生成心镜名片 →');
        cardBtn.href = cardHref;
        acts.append(cardBtn);
      }
      const dlBtn = el('button', showCard ? 'btn btn-ghost' : 'btn btn-primary', showCard ? '保存本页长图' : '保存结果长图 (PNG)');
      dlBtn.type = 'button';
      dlBtn.addEventListener('click', () => {
        Charts.exportTestPosterPng(r, bank, brand);
        notify('高清长图已开始下载');
      });
      const cpBtn = el('button', 'btn btn-ghost', '复制文字结果');
      cpBtn.type = 'button';
      cpBtn.addEventListener('click', () => copy(buildCopyText(r), '结果文案已复制'));
      const shareBtn = el('button', 'btn btn-ghost', '复制测试链接发朋友');
      shareBtn.type = 'button';
      shareBtn.addEventListener('click', () => copy(`https://${brand.siteHost}/#/test/${bank.id}`, '测试链接已复制，快发给朋友一起测'));
      const againBtn = el('button', 'mbti-link-btn', '重新测试');
      againBtn.type = 'button';
      againBtn.addEventListener('click', () => {
        st.screen = 'landing';
        render();
        window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
      });
      acts.append(dlBtn, cpBtn, shareBtn, againBtn);
      wrap.append(acts);

      wrap.append(el('p', 'mbti-disclaimer', bank.disclaimer || '趣味自测，仅作自我观察参考，非临床心理诊断。'));

      // 极简隐私说明 + 一键清除
      const pLine = el('div', 'xj-privacy-line');
      if (isEphemeral) {
        pLine.append(el('span', null, '隐私说明：本次作答与结果未写入本机存储，离开或关闭页面即自动清除。'));
        const clr = el('button', 'mbti-link-btn', '立即清除当前页结果');
        clr.type = 'button';
        clr.addEventListener('click', () => {
          st.answers = {};
          st.flagged = new Set();
          st.result = null;
          st.screen = 'landing';
          render();
          notify('已清除当前页面结果');
        });
        pLine.append(clr);
      } else {
        pLine.append(el('span', null, '隐私说明：你的答案与结果仅保存在当前浏览器本地，不会自动上传。'));
        const clr = el('button', 'mbti-link-btn', '一键清除本题本机记录');
        clr.type = 'button';
        clr.addEventListener('click', () => {
          if (!confirm(`清除本机保存的「${bank.title}」全部草稿与历史记录？`)) return;
          tiers.forEach((t) => delLS(draftKey(t.count)));
          delLS(histKey);
          if (typeof onClearLocal === 'function') onClearLocal(bank.id);
          notify(`已清除「${bank.title}」本机记录`);
          st.result = null;
          st.screen = 'landing';
          render();
        });
        pLine.append(clr);
      }
      wrap.append(pLine);

      if (typeof renderAfterResult === 'function') {
        const slot = el('div', 'xj-after-slot');
        // 结果与反馈之间的轻柔文字链：点击平滑滚到反馈区
        const fbJump = el('button', 'xj-fb-jump', isWellbeing ? '题目措辞有建议？告诉我们 ↓' : '哪里不准？告诉我们 ↓');
        fbJump.type = 'button';
        fbJump.addEventListener('click', () => {
          const target = slot.querySelector('.xj-fb') || slot;
          target.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' });
        });
        wrap.append(fbJump, slot);
        const h = renderAfterResult(slot, r, bank);
        if (h && typeof h.destroy === 'function') afterDestroy = h.destroy;
      }

      if (typeof renderRelated === 'function') {
        const relNode = renderRelated(bank.id);
        if (relNode) wrap.append(relNode);
      }

      container.append(wrap);
    }

    function buildRankedBars(dims, accent, showDesc = false, ascConcern = false) {
      const box = el('div', 'xj-bars');
      const showCode = bank.showDimCode != null
        ? Boolean(bank.showDimCode)
        : (['holland', 'jung8', 'enneagram'].includes(bank.scoring) || bank.resultMode === 'codes');
      const sorted = [...dims].sort((a, b) => ascConcern ? (a.pct - b.pct) : (b.pct - a.pct));
      sorted.forEach((d, idx) => {
        const row = el('div', 'xj-bar-row');
        const head = el('div', 'xj-bar-head');
        const name = el('span', idx === 0 ? 'is-win' : '', `${d.name}${showCode && d.code && d.code !== d.name ? ` (${d.code})` : ''}`);
        const val = el('strong', 'xj-bar-pct', `${d.pct}%`);
        head.append(name, val);
        const track = el('div', 'xj-hbar');
        const fill = el('i');
        fill.style.width = `${d.pct}%`;
        fill.style.background = d.color || accent || '#3f5f57';
        track.append(fill);
        row.append(head, track);
        if (showDesc && (d.highDesc || d.desc)) {
          const descTxt = d.pct < 45 && d.lowDesc ? d.lowDesc : (d.highDesc || d.desc);
          row.append(el('p', 'xj-bar-desc', descTxt));
        }
        box.append(row);
      });
      return box;
    }

    function render() {
      if (typeof afterDestroy === 'function') {
        try { afterDestroy(); } catch { /* ignore */ }
        afterDestroy = null;
      }
      container.innerHTML = '';
      // 作答中给 body 加 is-answering：手机底栏下滑收起，封面与结果页照常显示
      document.body.classList.toggle('is-answering', st.screen === 'quiz');
      if (st.screen === 'landing') renderLanding();
      else if (st.screen === 'quiz') renderQuiz();
      else renderResult();
    }

    if (initialResult && typeof initialResult === 'object') {
      st.result = initialResult;
      st.screen = 'result';
      render();
    } else if (initialTier && tiers.some((t) => t.count === initialTier)) {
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
        document.removeEventListener('keydown', onKeyDown);
        document.body.classList.remove('is-answering');
      },
    };
  }

  window.XinjingEngine = {
    mount,
    computeResult,
    listAllDrafts,
    formatTime,
  };
})();
