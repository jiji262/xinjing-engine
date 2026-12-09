/* 心镜 · 矢量图表与高清 PNG 长图绘制器（零依赖，纯 SVG / Canvas，支持雷达 / 四象限 / 二维星图 / 双面对照 / 十阶等级 / 分级标尺） */
(() => {
  'use strict';

  const SVG_NS = 'http://www.w3.org/2000/svg';
  const sEl = (tag, attrs = {}, text = null) => {
    const n = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v != null) n.setAttribute(k, String(v));
    }
    if (text != null) n.textContent = String(text);
    return n;
  };

  function clamp(v, lo, hi) {
    return Math.min(hi, Math.max(lo, v));
  }

  /** 多维雷达图（支持 3–14 轴） */
  function createRadarSvg(items, { size = 340, accent = '#3f5f57', maxVal = 100, refVec = null } = {}) {
    const n = items.length;
    const cx = size / 2;
    const cy = size / 2;
    const pad = n >= 10 ? 64 : (n >= 8 ? 58 : 52);
    const rMax = Math.max(56, size / 2 - pad);
    const svg = sEl('svg', {
      viewBox: `0 0 ${size} ${size}`,
      class: 'xj-chart-svg xj-radar-svg',
      role: 'img',
      'aria-label': '维度雷达图',
    });

    const angleOf = (i) => -Math.PI / 2 + (i * 2 * Math.PI) / n;

    [0.25, 0.5, 0.75, 1].forEach((ratio, ri) => {
      const pts = [];
      for (let i = 0; i < n; i++) {
        const a = angleOf(i);
        pts.push(`${(cx + rMax * ratio * Math.cos(a)).toFixed(1)},${(cy + rMax * ratio * Math.sin(a)).toFixed(1)}`);
      }
      svg.append(sEl('polygon', {
        points: pts.join(' '),
        fill: ri === 3 ? 'rgba(235, 229, 214, 0.36)' : 'none',
        stroke: ri === 3 ? 'rgba(40, 44, 36, 0.28)' : 'rgba(40, 44, 36, 0.12)',
        'stroke-width': ri === 3 ? 1.1 : 0.8,
        'stroke-dasharray': ri === 1 ? '3 2.5' : null,
      }));
    });

    for (let i = 0; i < n; i++) {
      const a = angleOf(i);
      svg.append(sEl('line', {
        x1: cx.toFixed(1), y1: cy.toFixed(1),
        x2: (cx + rMax * Math.cos(a)).toFixed(1),
        y2: (cy + rMax * Math.sin(a)).toFixed(1),
        stroke: 'rgba(40, 44, 36, 0.12)',
        'stroke-width': 0.8,
      }));
    }

    // 可选：原型理想参考轮廓（虚线）
    if (refVec && typeof refVec === 'object') {
      const rPts = items.map((it, i) => {
        const rv = clamp((Number(refVec[it.key]) || 50) / maxVal, 0.06, 1);
        const a = angleOf(i);
        return `${(cx + rMax * rv * Math.cos(a)).toFixed(1)},${(cy + rMax * rv * Math.sin(a)).toFixed(1)}`;
      });
      svg.append(sEl('polygon', {
        points: rPts.join(' '),
        fill: 'none',
        stroke: 'rgba(168, 73, 59, 0.52)',
        'stroke-width': 1.2,
        'stroke-dasharray': '3.5 2.5',
      }));
    }

    const dataPts = items.map((it, i) => {
      const ratio = clamp((Number(it.pct) || 0) / maxVal, 0.06, 1);
      const a = angleOf(i);
      return [cx + rMax * ratio * Math.cos(a), cy + rMax * ratio * Math.sin(a)];
    });
    svg.append(sEl('polygon', {
      points: dataPts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' '),
      fill: accent,
      'fill-opacity': '0.18',
      stroke: accent,
      'stroke-width': 2,
      'stroke-linejoin': 'round',
    }));

    dataPts.forEach(([x, y], i) => {
      const it = items[i];
      svg.append(sEl('circle', {
        cx: x.toFixed(1), cy: y.toFixed(1), r: n >= 10 ? 3 : 4,
        fill: it.color || accent, stroke: '#faf7ee', 'stroke-width': 1.5,
      }));

      const a = angleOf(i);
      const cos = Math.cos(a);
      const sin = Math.sin(a);
      const lr = rMax + (n >= 10 ? 18 : (n >= 8 ? 22 : 20));
      const lx = cx + lr * cos;
      const ly = cy + lr * sin;
      const anchor = Math.abs(cos) < 0.18 ? 'middle' : (cos > 0 ? 'start' : 'end');
      const dyBase = Math.abs(sin) < 0.2 ? 0 : (sin > 0 ? 7 : -5);

      svg.append(
        sEl('text', {
          x: lx.toFixed(1), y: (ly + dyBase).toFixed(1),
          'text-anchor': anchor, class: 'xj-radar-lbl',
        }, it.short || it.name),
        sEl('text', {
          x: lx.toFixed(1), y: (ly + dyBase + 12.5).toFixed(1),
          'text-anchor': anchor, class: 'xj-radar-val',
        }, `${Math.round(it.pct)}%`)
      );
    });

    return svg;
  }

  /** 依恋类型二维四象限散点图 */
  function createQuadrantSvg(xPct, yPct, { width = 360, height = 310, xLabels, yLabels, activeKey } = {}) {
    const svg = sEl('svg', {
      viewBox: `0 0 ${width} ${height}`,
      class: 'xj-chart-svg xj-quad-svg',
      role: 'img',
      'aria-label': `二维四象限图：横轴 ${xPct}%，纵轴 ${yPct}%`,
    });
    const padL = 44; const padR = 24; const padT = 32; const padB = 40;
    const pw = width - padL - padR;
    const ph = height - padT - padB;
    const mx = padL + pw / 2;
    const my = padT + ph / 2;

    const quads = [
      { key: 'anxious',    x: padL, y: padT, lx: padL + 10,      ly: padT + 20,      anc: 'start', title: '焦虑专注型', sub: '高焦虑 · 低回避', fill: 'rgba(154, 90, 100, 0.10)' },
      { key: 'fearful',    x: mx,   y: padT, lx: padL + pw - 10, ly: padT + 20,      anc: 'end',   title: '恐惧回避型', sub: '高焦虑 · 高回避', fill: 'rgba(109, 76, 93, 0.10)' },
      { key: 'secure',     x: padL, y: my,   lx: padL + 10,      ly: padT + ph - 22, anc: 'start', title: '安全型',     sub: '低焦虑 · 低回避', fill: 'rgba(63, 95, 87, 0.12)' },
      { key: 'dismissive', x: mx,   y: my,   lx: padL + pw - 10, ly: padT + ph - 22, anc: 'end',   title: '疏离回避型', sub: '低焦虑 · 高回避', fill: 'rgba(79, 116, 121, 0.10)' },
    ];
    quads.forEach((q) => {
      const isAct = q.key === activeKey;
      svg.append(
        sEl('rect', { x: q.x, y: q.y, width: pw / 2, height: ph / 2, fill: isAct ? q.fill : 'rgba(235, 229, 214, 0.25)' }),
        sEl('text', { x: q.lx, y: q.ly, 'text-anchor': q.anc, class: isAct ? 'xj-quad-name is-act' : 'xj-quad-name' }, q.title),
        sEl('text', { x: q.lx, y: q.ly + 13, 'text-anchor': q.anc, class: 'xj-quad-sub' }, q.sub)
      );
    });

    svg.append(
      sEl('rect', { x: padL, y: padT, width: pw, height: ph, fill: 'none', stroke: 'rgba(40,44,36,0.32)', 'stroke-width': 1.2 }),
      sEl('line', { x1: mx, y1: padT, x2: mx, y2: padT + ph, stroke: 'rgba(40,44,36,0.35)', 'stroke-dasharray': '4 3', 'stroke-width': 1 }),
      sEl('line', { x1: padL, y1: my, x2: padL + pw, y2: my, stroke: 'rgba(40,44,36,0.35)', 'stroke-dasharray': '4 3', 'stroke-width': 1 }),
      sEl('text', { x: mx, y: 18, 'text-anchor': 'middle', class: 'xj-quad-axis' }, (yLabels && yLabels.high) || '高焦虑 ↑'),
      sEl('text', { x: padL, y: height - 14, 'text-anchor': 'start', class: 'xj-quad-axis' }, (xLabels && xLabels.low) || '← 低回避'),
      sEl('text', { x: padL + pw, y: height - 14, 'text-anchor': 'end', class: 'xj-quad-axis' }, (xLabels && xLabels.high) || '高回避 →'),
      sEl('text', { x: 15, y: my, 'text-anchor': 'middle', transform: `rotate(-90 15 ${my})`, class: 'xj-quad-axis' }, '依恋焦虑')
    );

    const px = padL + (clamp(xPct, 0, 100) / 100) * pw;
    const py = padT + (1 - clamp(yPct, 0, 100) / 100) * ph;
    svg.append(
      sEl('line', { x1: px, y1: padT + ph, x2: px, y2: py, stroke: '#a8493b', 'stroke-opacity': '0.35', 'stroke-dasharray': '2 2' }),
      sEl('line', { x1: padL, y1: py, x2: px, y2: py, stroke: '#a8493b', 'stroke-opacity': '0.35', 'stroke-dasharray': '2 2' }),
      sEl('circle', { cx: px, cy: py, r: 13, fill: '#a8493b', 'fill-opacity': '0.16' }),
      sEl('circle', { cx: px, cy: py, r: 6.5, fill: '#a8493b', stroke: '#faf7ee', 'stroke-width': 2 })
    );
    const side = px > padL + pw * 0.65 ? 'end' : 'start';
    const off = side === 'end' ? -11 : 11;
    const ly = py < padT + 26 ? py + 17 : py - 10;
    svg.append(sEl('text', { x: px + off, y: ly, 'text-anchor': side, class: 'xj-quad-dotlbl' }, `你的位置 (${Math.round(xPct)}, ${Math.round(yPct)})`));
    return svg;
  }

  /** 二维多点命名坐标星图（用于本命香调、茶酒坐标、财富观、四季时令、反差萌等） */
  function createCoordMapSvg(xPct, yPct, points, { width = 460, height = 340, xLabels, yLabels, bestId, accent = '#3f5f57' } = {}) {
    const svg = sEl('svg', {
      viewBox: `0 0 ${width} ${height}`,
      class: 'xj-chart-svg xj-map-svg',
      role: 'img',
      'aria-label': `二维坐标分布图：横轴 ${Math.round(xPct)}，纵轴 ${Math.round(yPct)}`,
    });
    const padL = 36; const padR = 36; const padT = 30; const padB = 34;
    const pw = width - padL - padR;
    const ph = height - padT - padB;
    const toX = (x) => padL + (clamp(x, 0, 100) / 100) * pw;
    const toY = (y) => padT + (1 - clamp(y, 0, 100) / 100) * ph;

    // 淡绢背景 + 4×4 细网格
    svg.append(sEl('rect', { x: padL, y: padT, width: pw, height: ph, fill: 'rgba(235, 229, 214, 0.34)', stroke: 'rgba(40,44,36,0.32)', 'stroke-width': 1.1 }));
    [25, 50, 75].forEach((v) => {
      const gx = toX(v); const gy = toY(v);
      const isMid = v === 50;
      svg.append(
        sEl('line', { x1: gx, y1: padT, x2: gx, y2: padT + ph, stroke: isMid ? 'rgba(40,44,36,0.28)' : 'rgba(40,44,36,0.10)', 'stroke-dasharray': isMid ? '3 3' : null, 'stroke-width': isMid ? 1 : 0.75 }),
        sEl('line', { x1: padL, y1: gy, x2: padL + pw, y2: gy, stroke: isMid ? 'rgba(40,44,36,0.28)' : 'rgba(40,44,36,0.10)', 'stroke-dasharray': isMid ? '3 3' : null, 'stroke-width': isMid ? 1 : 0.75 })
      );
    });

    // 四端轴标
    svg.append(
      sEl('text', { x: padL + pw / 2, y: 17, 'text-anchor': 'middle', class: 'xj-quad-axis' }, (yLabels && yLabels.high) || '高 ↑'),
      sEl('text', { x: padL + pw / 2, y: height - 12, 'text-anchor': 'middle', class: 'xj-quad-axis' }, (yLabels && yLabels.low) || '低 ↓'),
      sEl('text', { x: padL, y: height - 12, 'text-anchor': 'start', class: 'xj-quad-axis' }, (xLabels && xLabels.low) || '← 左'),
      sEl('text', { x: padL + pw, y: height - 12, 'text-anchor': 'end', class: 'xj-quad-axis' }, (xLabels && xLabels.high) || '右 →')
    );

    const ux = toX(xPct);
    const uy = toY(yPct);
    const bestPt = (points || []).find((p) => p.id === bestId);
    if (bestPt) {
      svg.append(sEl('line', {
        x1: ux, y1: uy, x2: toX(bestPt.x), y2: toY(bestPt.y),
        stroke: accent, 'stroke-opacity': '0.55', 'stroke-width': 1.2, 'stroke-dasharray': '3 2.5',
      }));
    }

    // 所有候选原型点
    (points || []).forEach((pt, idx) => {
      const px = toX(pt.x);
      const py = toY(pt.y);
      const isBest = pt.id === bestId;
      if (isBest) {
        svg.append(sEl('circle', { cx: px, cy: py, r: 12, fill: pt.color || accent, 'fill-opacity': '0.18' }));
      }
      svg.append(sEl('circle', {
        cx: px, cy: py, r: isBest ? 5.2 : 3.2,
        fill: isBest ? (pt.color || accent) : 'rgba(68, 75, 67, 0.42)',
        stroke: '#faf7ee', 'stroke-width': isBest ? 1.6 : 1,
      }));
      const anc = pt.x > 72 ? 'end' : (pt.x < 28 ? 'start' : 'middle');
      const dx = anc === 'end' ? -7 : (anc === 'start' ? 7 : 0);
      const dy = pt.y > 84 ? 14 : (pt.y < 16 ? -8 : (idx % 2 === 0 ? -8 : 13));
      svg.append(sEl('text', {
        x: px + dx, y: py + dy, 'text-anchor': anc,
        class: isBest ? 'xj-map-lbl is-best' : 'xj-map-lbl',
      }, pt.short || pt.name));
    });

    // 用户坐标朱砂落点
    svg.append(
      sEl('circle', { cx: ux, cy: uy, r: 10, fill: '#a8493b', 'fill-opacity': '0.18' }),
      sEl('circle', { cx: ux, cy: uy, r: 4.8, fill: '#a8493b', stroke: '#faf7ee', 'stroke-width': 1.8 })
    );
    const uAnc = bestPt
      ? (xPct <= Number(bestPt.x) ? 'end' : 'start')
      : (xPct > 70 ? 'end' : 'start');
    const uDx = uAnc === 'end' ? -9 : 9;
    const uDy = bestPt && Math.abs(yPct - Number(bestPt.y)) < 10 ? 15 : (yPct > 82 ? 14 : -7);
    svg.append(sEl('text', { x: ux + uDx, y: uy + uDy, 'text-anchor': uAnc, class: 'xj-quad-dotlbl' }, '你'));
    return svg;
  }

  /** 双面对照发散条图（如七宗罪 VS 七美德 14 维对照） */
  function createDualCompareSvg(pairs, dimMap, { width = 560, leftLabel = '暗影侧', rightLabel = '光面侧', leftColor = '#8d5b68', rightColor = '#3f5f57' } = {}) {
    const rowH = 38;
    const topPad = 34;
    const H = topPad + pairs.length * rowH + 12;
    const svg = sEl('svg', {
      viewBox: `0 0 ${width} ${H}`,
      class: 'xj-chart-svg xj-dual-svg',
      role: 'img',
      'aria-label': `${leftLabel} 对照 ${rightLabel}`,
    });
    const centerW = 112;
    const sidePad = 42;
    const barMax = (width - centerW) / 2 - sidePad;
    const leftEdge = (width - centerW) / 2;
    const rightEdge = (width + centerW) / 2;

    svg.append(
      sEl('text', { x: leftEdge - 6, y: 18, 'text-anchor': 'end', class: 'xj-dual-head is-left' }, `← ${leftLabel}`),
      sEl('text', { x: width / 2, y: 18, 'text-anchor': 'middle', class: 'xj-quad-axis' }, '对照维度'),
      sEl('text', { x: rightEdge + 6, y: 18, 'text-anchor': 'start', class: 'xj-dual-head is-right' }, `${rightLabel} →`)
    );

    pairs.forEach((p, idx) => {
      const y = topPad + idx * rowH;
      const ld = dimMap[p.leftKey] || { short: p.leftKey, pct: 50 };
      const rd = dimMap[p.rightKey] || { short: p.rightKey, pct: 50 };
      const lw = Math.max(4, (clamp(ld.pct, 0, 100) / 100) * barMax);
      const rw = Math.max(4, (clamp(rd.pct, 0, 100) / 100) * barMax);
      const by = y + 9;
      const bh = 13;

      svg.append(
        sEl('rect', { x: leftEdge - barMax, y: by, width: barMax, height: bh, fill: 'rgba(235,229,214,0.85)', rx: 1 }),
        sEl('rect', { x: leftEdge - lw, y: by, width: lw, height: bh, fill: ld.color || leftColor, rx: 1 }),
        sEl('text', { x: leftEdge - barMax - 6, y: by + 10.5, 'text-anchor': 'end', class: 'xj-dual-num' }, `${ld.pct}%`),

        sEl('text', { x: width / 2, y: by + 10.5, 'text-anchor': 'middle', class: 'xj-dual-mid' }, `${ld.short} · ${rd.short}`),

        sEl('rect', { x: rightEdge, y: by, width: barMax, height: bh, fill: 'rgba(235,229,214,0.85)', rx: 1 }),
        sEl('rect', { x: rightEdge, y: by, width: rw, height: bh, fill: rd.color || rightColor, rx: 1 }),
        sEl('text', { x: rightEdge + barMax + 6, y: by + 10.5, 'text-anchor': 'start', class: 'xj-dual-num' }, `${rd.pct}%`)
      );
    });
    return svg;
  }

  /** Lv.1–10 阶梯等级标尺 SVG */
  function createLevel10Svg(lv, { width = 520, accent = '#3f5f57' } = {}) {
    const H = 82;
    const svg = sEl('svg', {
      viewBox: `0 0 ${width} ${H}`,
      class: 'xj-chart-svg xj-lv-svg',
      role: 'img',
      'aria-label': `等级 Lv.${lv} / Lv.10`,
    });
    const padX = 12;
    const gap = 8;
    const colW = (width - padX * 2 - gap * 9) / 10;
    const baseY = 58;
    for (let i = 1; i <= 10; i++) {
      const h = 14 + (i - 1) * 3.1;
      const x = padX + (i - 1) * (colW + gap);
      const y = baseY - h;
      const lit = i <= lv;
      const isCur = i === lv;
      svg.append(sEl('rect', {
        x: x.toFixed(1), y: y.toFixed(1), width: colW.toFixed(1), height: h.toFixed(1), rx: 1.5,
        fill: isCur ? '#a8493b' : (lit ? accent : 'rgba(229,222,205,0.95)'),
        'fill-opacity': isCur ? '1' : (lit ? String((0.46 + i * 0.052).toFixed(2)) : '1'),
        stroke: isCur ? '#1e2a24' : 'rgba(40,44,36,0.14)',
        'stroke-width': isCur ? 1.2 : 0.7,
      }));
      if (isCur) {
        svg.append(sEl('polygon', {
          points: `${(x + colW / 2).toFixed(1)},${(y - 3).toFixed(1)} ${(x + colW / 2 - 4.5).toFixed(1)},${(y - 10).toFixed(1)} ${(x + colW / 2 + 4.5).toFixed(1)},${(y - 10).toFixed(1)}`,
          fill: '#a8493b',
        }));
      }
      svg.append(sEl('text', {
        x: (x + colW / 2).toFixed(1), y: baseY + 15,
        'text-anchor': 'middle',
        class: isCur ? 'xj-lv-lbl is-cur' : 'xj-lv-lbl',
      }, `Lv.${i}`));
    }
    return svg;
  }

  /** 指数/量表分段标尺 SVG */
  function createMeterSvg(value, maxVal, bands, { unit = '', calm = false } = {}) {
    const W = 520; const H = 64; const padX = 14;
    const bw = W - padX * 2; const by = 24; const bh = 12;
    const svg = sEl('svg', {
      viewBox: `0 0 ${W} ${H}`,
      class: 'xj-chart-svg xj-meter-svg',
      role: 'img',
      'aria-label': `得分标尺 ${value}${unit} / ${maxVal}${unit}`,
    });
    const toneColor = calm
      ? { ok: '#5d8a6a', info: '#4f7479', warn: '#a4874c', alert: '#756880' }
      : { ok: '#5d8a6a', info: '#4f7479', warn: '#b08636', alert: '#a8493b' };
    const denom = Math.max(1, maxVal);
    (bands || []).forEach((b, idx) => {
      const start = (Math.max(0, b.min) / denom) * bw;
      const end = (Math.min(denom, b.max + (denom <= 36 && idx < bands.length - 1 ? 0.5 : 0)) / denom) * bw;
      const w = Math.max(2, idx === bands.length - 1 ? bw - start : end - start);
      svg.append(sEl('rect', {
        x: (padX + start).toFixed(1), y: by, width: w.toFixed(1), height: bh,
        fill: toneColor[b.tone] || '#3f5f57', 'fill-opacity': '0.78',
      }));
      if (w >= 46) {
        svg.append(sEl('text', {
          x: (padX + start + w / 2).toFixed(1), y: by + bh + 18,
          'text-anchor': 'middle', class: 'xj-meter-lbl',
        }, b.code || String(b.level || '').slice(0, 4)));
      }
    });
    svg.append(
      sEl('text', { x: padX, y: by - 8, 'text-anchor': 'start', class: 'xj-meter-num' }, `0${unit}`),
      sEl('text', { x: padX + bw, y: by - 8, 'text-anchor': 'end', class: 'xj-meter-num' }, `${maxVal}${unit}`)
    );
    const mx = padX + (clamp(value, 0, denom) / denom) * bw;
    svg.append(
      sEl('polygon', { points: `${mx.toFixed(1)},${by - 2} ${(mx - 6).toFixed(1)},${by - 11} ${(mx + 6).toFixed(1)},${by - 11}`, fill: '#1e2a24' }),
      sEl('rect', { x: (mx - 1.5).toFixed(1), y: by - 2, width: 3, height: bh + 4, fill: '#1e2a24', stroke: '#faf7ee', 'stroke-width': 0.8 })
    );
    return svg;
  }

  /** Canvas 自动换行 */
  function drawWrap(ctx, text, x, y, maxW, lineH, maxY) {
    if (!text) return y;
    let line = '';
    let cy = y;
    for (const ch of String(text)) {
      if (ch === '\n') {
        ctx.fillText(line, x, cy);
        line = ''; cy += lineH;
        if (cy > maxY) return cy;
        continue;
      }
      const test = line + ch;
      if (ctx.measureText(test).width > maxW && line) {
        if (cy + lineH > maxY) {
          ctx.fillText(line.slice(0, -1) + '…', x, cy);
          return cy + lineH;
        }
        ctx.fillText(line, x, cy);
        line = ch; cy += lineH;
      } else line = test;
    }
    if (line && cy <= maxY) ctx.fillText(line, x, cy);
    return cy + lineH;
  }

  function drawSeal(ctx, x, y, size, text, bg = '#a8493b') {
    ctx.save();
    ctx.translate(x + size / 2, y + size / 2);
    ctx.rotate(0.03);
    ctx.fillStyle = bg;
    ctx.fillRect(-size / 2, -size / 2, size, size);
    ctx.strokeStyle = 'rgba(250, 247, 238, 0.72)';
    ctx.lineWidth = 1.6;
    ctx.strokeRect(-size / 2 + 5, -size / 2 + 5, size - 10, size - 10);
    ctx.fillStyle = '#faf7ee';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const s = String(text || '心镜').slice(0, 4);
    if (s.length <= 2) {
      ctx.font = '21px "LXGW WenKai Screen", "KaiTi", "STKaiti", serif';
      ctx.fillText(s, 0, 1);
    } else {
      ctx.font = '18px "LXGW WenKai Screen", "KaiTi", "STKaiti", serif';
      ctx.fillText(s.slice(0, 2), 0, -11);
      ctx.fillText(s.slice(2), 0, 12);
    }
    ctx.restore();
  }

  function drawCanvasRadar(ctx, cx, cy, rMax, items, accent = '#3f5f57') {
    const n = items.length;
    if (n < 3) return;
    const angleOf = (i) => -Math.PI / 2 + (i * 2 * Math.PI) / n;
    [0.25, 0.5, 0.75, 1].forEach((ratio, ri) => {
      ctx.beginPath();
      for (let i = 0; i < n; i++) {
        const a = angleOf(i);
        const x = cx + rMax * ratio * Math.cos(a);
        const y = cy + rMax * ratio * Math.sin(a);
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.closePath();
      if (ri === 3) { ctx.fillStyle = 'rgba(235, 229, 214, 0.42)'; ctx.fill(); }
      ctx.strokeStyle = ri === 3 ? 'rgba(40,44,36,0.28)' : 'rgba(40,44,36,0.12)';
      ctx.lineWidth = ri === 3 ? 1.2 : 0.8;
      ctx.stroke();
    });
    for (let i = 0; i < n; i++) {
      const a = angleOf(i);
      ctx.beginPath(); ctx.moveTo(cx, cy);
      ctx.lineTo(cx + rMax * Math.cos(a), cy + rMax * Math.sin(a));
      ctx.strokeStyle = 'rgba(40,44,36,0.12)'; ctx.lineWidth = 0.8; ctx.stroke();
    }
    ctx.beginPath();
    const pts = items.map((it, i) => {
      const ratio = clamp((Number(it.pct) || 0) / 100, 0.06, 1);
      const a = angleOf(i);
      return [cx + rMax * ratio * Math.cos(a), cy + rMax * ratio * Math.sin(a)];
    });
    pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
    ctx.closePath();
    ctx.save(); ctx.globalAlpha = 0.2; ctx.fillStyle = accent; ctx.fill(); ctx.restore();
    ctx.strokeStyle = accent; ctx.lineWidth = 2.2; ctx.stroke();

    pts.forEach(([x, y], i) => {
      const it = items[i];
      ctx.beginPath(); ctx.arc(x, y, 3.8, 0, Math.PI * 2);
      ctx.fillStyle = it.color || accent; ctx.fill();
      ctx.strokeStyle = '#faf7ee'; ctx.lineWidth = 1.4; ctx.stroke();

      const a = angleOf(i);
      const cos = Math.cos(a); const sin = Math.sin(a);
      const lx = cx + (rMax + 18) * cos;
      const ly = cy + (rMax + 18) * sin;
      ctx.textAlign = Math.abs(cos) < 0.2 ? 'center' : (cos > 0 ? 'start' : 'end');
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#1e2a24';
      ctx.font = '12px "PingFang SC", "Microsoft YaHei", sans-serif';
      const yOff = sin > 0.35 ? 4 : (sin < -0.35 ? -6 : 0);
      ctx.fillText(`${it.short || it.name} ${Math.round(it.pct)}%`, lx, ly + yOff);
    });
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
  }

  /** 导出单次测试的高清 PNG 结果长图（2× DPR） */
  function exportTestPosterPng(res, bank, brand = {}) {
    const W = 760; const H = 1040; const DPR = 2;
    const c = document.createElement('canvas');
    c.width = W * DPR; c.height = H * DPR;
    const ctx = c.getContext('2d');
    ctx.scale(DPR, DPR);

    const accent = res.accent || '#3f5f57';
    const siteName = brand.siteName || '心镜';
    const siteHost = brand.siteHost || (typeof location !== 'undefined' && location.host ? location.host : 'localhost');

    ctx.fillStyle = '#f3efe4';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#faf7ee';
    ctx.fillRect(36, 36, W - 72, H - 72);
    ctx.strokeStyle = 'rgba(34,38,32,0.55)';
    ctx.lineWidth = 1.8;
    ctx.strokeRect(36, 36, W - 72, H - 72);
    ctx.strokeStyle = 'rgba(34,38,32,0.18)';
    ctx.lineWidth = 0.8;
    ctx.strokeRect(42, 42, W - 84, H - 84);

    ctx.fillStyle = '#646860';
    ctx.font = '13.5px -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText(`${siteName} · ${bank.title}（${res.count} 题）`, 74, 88);
    ctx.textAlign = 'right';
    ctx.fillText(String(res.at || '').slice(0, 10), W - 74, 88);
    ctx.textAlign = 'left';

    ctx.strokeStyle = 'rgba(40,44,36,0.16)';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(74, 106); ctx.lineTo(W - 74, 106); ctx.stroke();

    if (res.swatchHex) {
      ctx.fillStyle = res.swatchHex;
      ctx.fillRect(74, 126, W - 148, 18);
    }

    const heroTop = res.swatchHex ? 160 : 136;
    drawSeal(ctx, W - 144, heroTop + 6, 68, res.seal || bank.stamp || '心镜', res.swatchHex || '#a8493b');

    ctx.fillStyle = '#1e2a24';
    const headline = String(res.headline || res.code || '');
    ctx.font = headline.length > 6
      ? '600 40px "LXGW WenKai Screen", "KaiTi", "STKaiti", serif'
      : 'bold 58px Consolas, "JetBrains Mono", "PingFang SC", sans-serif';
    ctx.fillText(headline, 74, heroTop + 56, W - 240);

    ctx.fillStyle = accent;
    ctx.font = '23px "LXGW WenKai Screen", "KaiTi", "STKaiti", serif';
    ctx.fillText(res.subtitle || '', 74, heroTop + 96, W - 240);

    if (res.subMeta && !res.swatchHex) {
      ctx.fillStyle = '#646860';
      ctx.font = '13px "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.fillText(res.subMeta, 74, heroTop + 122, W - 240);
    }

    const mottoY = heroTop + (res.subMeta && !res.swatchHex ? 140 : 120);
    ctx.fillStyle = '#ebe5d6';
    ctx.fillRect(74, mottoY, W - 148, 48);
    ctx.fillStyle = accent;
    ctx.fillRect(74, mottoY, 4, 48);
    ctx.fillStyle = '#1e2a24';
    ctx.font = '17.5px "LXGW WenKai Screen", "KaiTi", "STKaiti", serif';
    ctx.fillText(`「${res.motto || ''}」`, 92, mottoY + 30, W - 180);

    const vizTop = mottoY + 70;
    const vizH = 312;

    if (res.scoring === 'coord_map') {
      const mx = 120; const my = vizTop + 20; const mw = W - 240; const mh = 248;
      ctx.fillStyle = 'rgba(235,229,214,0.42)';
      ctx.fillRect(mx, my, mw, mh);
      ctx.strokeStyle = 'rgba(40,44,36,0.34)';
      ctx.lineWidth = 1.2;
      ctx.strokeRect(mx, my, mw, mh);
      [25, 50, 75].forEach((v) => {
        const gx = mx + (v / 100) * mw; const gy = my + (1 - v / 100) * mh;
        ctx.strokeStyle = v === 50 ? 'rgba(40,44,36,0.28)' : 'rgba(40,44,36,0.1)';
        ctx.beginPath(); ctx.moveTo(gx, my); ctx.lineTo(gx, my + mh); ctx.moveTo(mx, gy); ctx.lineTo(mx + mw, gy); ctx.stroke();
      });
      const pts = bank.points || [];
      pts.forEach((p, idx) => {
        const px = mx + (clamp(p.x, 0, 100) / 100) * mw;
        const py = my + (1 - clamp(p.y, 0, 100) / 100) * mh;
        const isBest = p.id === res.bestId;
        ctx.beginPath(); ctx.arc(px, py, isBest ? 6 : 3.5, 0, Math.PI * 2);
        ctx.fillStyle = isBest ? accent : 'rgba(68,75,67,0.45)';
        ctx.fill();
        ctx.fillStyle = isBest ? '#1e2a24' : '#646860';
        ctx.font = isBest ? 'bold 12px sans-serif' : '11px sans-serif';
        ctx.textAlign = p.x > 72 ? 'right' : (p.x < 28 ? 'left' : 'center');
        ctx.fillText(p.short || p.name, px + (p.x > 72 ? -8 : (p.x < 28 ? 8 : 0)), py + (idx % 2 === 0 ? -9 : 15));
      });
      const ux = mx + (clamp(res.xPct, 0, 100) / 100) * mw;
      const uy = my + (1 - clamp(res.yPct, 0, 100) / 100) * mh;
      ctx.beginPath(); ctx.arc(ux, uy, 12, 0, Math.PI * 2); ctx.fillStyle = 'rgba(168,73,59,0.2)'; ctx.fill();
      ctx.beginPath(); ctx.arc(ux, uy, 6, 0, Math.PI * 2); ctx.fillStyle = '#a8493b'; ctx.fill();
      ctx.strokeStyle = '#faf7ee'; ctx.lineWidth = 2; ctx.stroke();
      ctx.textAlign = 'center';
      ctx.fillStyle = '#646860'; ctx.font = '12px sans-serif';
      ctx.fillText(`${(bank.xLabels && bank.xLabels.low) || ''} ← 横轴 ${res.xPct}% → ${(bank.xLabels && bank.xLabels.high) || ''}  |  纵轴 ${res.yPct}%`, W / 2, my + mh + 26);
      ctx.textAlign = 'left';
    } else if (res.scoring === 'dual_compare') {
      const pairs = bank.pairs || [];
      const dimMap = Object.fromEntries((res.dims || []).map((d) => [d.key, d]));
      const rowH = Math.min(38, Math.floor((vizH - 36) / Math.max(1, pairs.length)));
      const cw = 118; const lx = (W - cw) / 2; const rx = (W + cw) / 2; const bmax = lx - 118;
      ctx.font = 'bold 12.5px sans-serif';
      ctx.fillStyle = '#8d5b68'; ctx.textAlign = 'right'; ctx.fillText(`← ${bank.leftLabel || '暗影'}`, lx - 8, vizTop + 18);
      ctx.fillStyle = '#3f5f57'; ctx.textAlign = 'left'; ctx.fillText(`${bank.rightLabel || '光面'} →`, rx + 8, vizTop + 18);
      pairs.forEach((p, idx) => {
        const y = vizTop + 34 + idx * rowH;
        const ld = dimMap[p.leftKey] || { short: p.leftKey, pct: 0 };
        const rd = dimMap[p.rightKey] || { short: p.rightKey, pct: 0 };
        ctx.fillStyle = '#ebe5d6';
        ctx.fillRect(lx - bmax, y, bmax, 14);
        ctx.fillRect(rx, y, bmax, 14);
        ctx.fillStyle = '#8d5b68';
        ctx.fillRect(lx - (bmax * ld.pct) / 100, y, (bmax * ld.pct) / 100, 14);
        ctx.fillStyle = '#3f5f57';
        ctx.fillRect(rx, y, (bmax * rd.pct) / 100, 14);
        ctx.font = '12px Consolas, monospace'; ctx.fillStyle = '#444b43';
        ctx.textAlign = 'right'; ctx.fillText(`${ld.pct}%`, lx - bmax - 8, y + 11);
        ctx.textAlign = 'left'; ctx.fillText(`${rd.pct}%`, rx + bmax + 8, y + 11);
        ctx.textAlign = 'center'; ctx.font = '12.5px sans-serif'; ctx.fillStyle = '#1e2a24';
        ctx.fillText(`${ld.short} · ${rd.short}`, W / 2, y + 11);
      });
      ctx.textAlign = 'left';
    } else if (res.scoring === 'level10') {
      // 顶部 10 阶块状等级 + 下方条形维度
      const gap = 8; const padX = 74; const bw = (W - padX * 2 - gap * 9) / 10; const baseY = vizTop + 62;
      for (let i = 1; i <= 10; i++) {
        const bh = 16 + (i - 1) * 3.8;
        const x = padX + (i - 1) * (bw + gap);
        ctx.fillStyle = i === res.level ? '#a8493b' : (i < res.level ? accent : '#ebe5d6');
        ctx.fillRect(x, baseY - bh, bw, bh);
        ctx.textAlign = 'center';
        ctx.fillStyle = i === res.level ? '#a8493b' : '#646860';
        ctx.font = i === res.level ? 'bold 11px Consolas, monospace' : '10.5px Consolas, monospace';
        ctx.fillText(`Lv.${i}`, x + bw / 2, baseY + 16);
      }
      ctx.textAlign = 'left';
      const dims = [...(res.dims || [])].sort((a, b) => b.pct - a.pct).slice(0, 6);
      dims.forEach((d, idx) => {
        const y = baseY + 52 + idx * 32;
        ctx.fillStyle = '#1e2a24'; ctx.font = '13px sans-serif';
        ctx.fillText(d.name, 74, y);
        ctx.textAlign = 'right'; ctx.font = '600 13px Consolas, monospace';
        ctx.fillText(`${d.pct}%`, W - 74, y);
        ctx.textAlign = 'left';
        ctx.fillStyle = '#ebe5d6'; ctx.fillRect(74, y + 6, W - 148, 8);
        ctx.fillStyle = d.color || accent; ctx.fillRect(74, y + 6, Math.round(((W - 148) * d.pct) / 100), 8);
      });
    } else if (res.scoring === 'quadrant2d') {
      const qx = 190; const qy = vizTop + 18; const qw = 380; const qh = 250;
      ctx.fillStyle = 'rgba(235,229,214,0.4)'; ctx.fillRect(qx, qy, qw, qh);
      ctx.strokeStyle = 'rgba(40,44,36,0.35)'; ctx.lineWidth = 1.2; ctx.strokeRect(qx, qy, qw, qh);
      ctx.beginPath(); ctx.moveTo(qx + qw / 2, qy); ctx.lineTo(qx + qw / 2, qy + qh); ctx.moveTo(qx, qy + qh / 2); ctx.lineTo(qx + qw, qy + qh / 2); ctx.stroke();
      ctx.fillStyle = '#646860'; ctx.font = '12.5px "LXGW WenKai Screen", sans-serif';
      ctx.textAlign = 'left'; ctx.fillText('焦虑专注型', qx + 12, qy + 22); ctx.fillText('安全型', qx + 12, qy + qh - 14);
      ctx.textAlign = 'right'; ctx.fillText('恐惧回避型', qx + qw - 12, qy + 22); ctx.fillText('疏离回避型', qx + qw - 12, qy + qh - 14);
      const px = qx + (clamp(res.xPct, 0, 100) / 100) * qw;
      const py = qy + (1 - clamp(res.yPct, 0, 100) / 100) * qh;
      ctx.beginPath(); ctx.arc(px, py, 14, 0, Math.PI * 2); ctx.fillStyle = 'rgba(168,73,59,0.2)'; ctx.fill();
      ctx.beginPath(); ctx.arc(px, py, 7, 0, Math.PI * 2); ctx.fillStyle = '#a8493b'; ctx.fill();
      ctx.strokeStyle = '#faf7ee'; ctx.lineWidth = 2; ctx.stroke();
      ctx.textAlign = 'center'; ctx.fillStyle = '#444b43'; ctx.font = '12.5px sans-serif';
      ctx.fillText(`回避 ${res.xPct}%  ·  焦虑 ${res.yPct}%`, W / 2, qy + qh + 24);
      ctx.textAlign = 'left';
    } else if (res.scoring === 'bipolar_16' || res.scoring === 'mental_age') {
      const axes = res.bipolar || [];
      const rowH = Math.min(68, Math.floor((vizH - 20) / Math.max(1, axes.length)));
      axes.forEach((a, idx) => {
        const y = vizTop + 24 + idx * rowH;
        ctx.fillStyle = a.leftPct >= 50 ? '#1e2a24' : '#646860';
        ctx.font = a.leftPct >= 50 ? 'bold 14px sans-serif' : '13.5px sans-serif';
        ctx.textAlign = 'left'; ctx.fillText(`${a.leftName} ${a.leftPct}%`, 74, y);
        ctx.textAlign = 'center'; ctx.fillStyle = '#646860'; ctx.font = '12.5px sans-serif'; ctx.fillText(a.title || a.name || '', W / 2, y);
        ctx.textAlign = 'right'; ctx.fillStyle = a.rightPct > 50 ? '#1e2a24' : '#646860';
        ctx.font = a.rightPct > 50 ? 'bold 14px sans-serif' : '13.5px sans-serif'; ctx.fillText(`${a.rightPct}% ${a.rightName}`, W - 74, y);
        ctx.textAlign = 'left';
        const bx = 74; const bw = W - 148; const by = y + 10; const bh = 12;
        ctx.fillStyle = '#e5decd'; ctx.fillRect(bx, by, bw, bh);
        const lw = Math.round((bw * a.leftPct) / 100);
        ctx.fillStyle = a.leftPct >= 50 ? '#3f5f57' : '#527b80';
        if (a.leftPct >= 50) ctx.fillRect(bx, by, lw, bh); else ctx.fillRect(bx + lw, by, bw - lw, bh);
        ctx.fillStyle = '#faf7ee'; ctx.fillRect(bx + bw / 2 - 1, by - 2, 2, bh + 4);
      });
    } else if (res.scoring === 'clinical_sum') {
      ctx.fillStyle = '#444b43'; ctx.font = '15px "LXGW WenKai Screen", sans-serif';
      ctx.fillText(`自评总分：${res.rawScore} / ${res.maxScore} 分（${res.subtitle}）`, 74, vizTop + 44);
      const bx = 74; const bw = W - 148; const by = vizTop + 76; const bh = 22;
      const toneColor = { ok: '#5d8a6a', info: '#4f7479', warn: '#b08636', alert: '#a8493b' };
      (bank.bands || []).forEach((b, i) => {
        const s = (b.min / res.maxScore) * bw;
        const e = (Math.min(res.maxScore, b.max + 0.5) / res.maxScore) * bw;
        const w = i === bank.bands.length - 1 ? bw - s : e - s;
        ctx.fillStyle = toneColor[b.tone] || '#3f5f57';
        ctx.fillRect(bx + s, by, Math.max(2, w), bh);
        ctx.fillStyle = '#444b43'; ctx.font = '11.5px sans-serif'; ctx.textAlign = 'center';
        ctx.fillText(`${b.min}–${b.max}`, bx + s + w / 2, by + bh + 20);
        ctx.fillText(b.code || String(b.level || '').slice(0, 4), bx + s + w / 2, by + bh + 38);
      });
      ctx.textAlign = 'left';
      const mx = bx + (clamp(res.rawScore, 0, res.maxScore) / res.maxScore) * bw;
      ctx.fillStyle = '#1e2a24'; ctx.fillRect(mx - 2, by - 8, 4, bh + 16);
      ctx.fillStyle = '#646860'; ctx.font = '14px "LXGW WenKai Screen", sans-serif';
      drawWrap(ctx, (res.advice || []).slice(0, 3).map((s) => `· ${s}`).join('\n'), 74, vizTop + 162, W - 148, 28, vizTop + 290);
    } else if ((res.dims || []).length >= 3) {
      drawCanvasRadar(ctx, 240, vizTop + 148, 106, res.dims, accent);
      const ranked = [...res.dims].sort((a, b) => b.pct - a.pct).slice(0, 6);
      const rx = 430; const rw = W - 74 - rx;
      ctx.fillStyle = '#646860'; ctx.font = '12.5px sans-serif';
      ctx.fillText(res.dims.length > 6 ? '前六维度得分' : '各维度得分', rx, vizTop + 34);
      ranked.forEach((d, idx) => {
        const y = vizTop + 62 + idx * 38;
        ctx.fillStyle = idx === 0 ? '#1e2a24' : '#444b43';
        ctx.font = idx === 0 ? 'bold 13px sans-serif' : '12.5px sans-serif';
        ctx.fillText(d.short || d.name, rx, y);
        ctx.textAlign = 'right'; ctx.font = '600 13px Consolas, monospace';
        ctx.fillText(`${d.pct}%`, rx + rw, y);
        ctx.textAlign = 'left';
        ctx.fillStyle = '#ebe5d6'; ctx.fillRect(rx, y + 7, rw, 8);
        ctx.fillStyle = d.color || accent; ctx.fillRect(rx, y + 7, Math.round((rw * clamp(d.pct, 0, 100)) / 100), 8);
      });
    } else if ((res.dims || []).length > 0) {
      res.dims.forEach((d, idx) => {
        const y = vizTop + 56 + idx * 62;
        ctx.fillStyle = '#1e2a24'; ctx.font = 'bold 15px sans-serif'; ctx.fillText(d.name, 74, y);
        ctx.textAlign = 'right'; ctx.font = '600 15px Consolas, monospace'; ctx.fillText(`${d.pct}%`, W - 74, y);
        ctx.textAlign = 'left';
        ctx.fillStyle = '#ebe5d6'; ctx.fillRect(74, y + 10, W - 148, 12);
        ctx.fillStyle = d.color || accent; ctx.fillRect(74, y + 10, Math.round(((W - 148) * d.pct) / 100), 12);
      });
    }

    const sumY = vizTop + vizH + 14;
    ctx.strokeStyle = 'rgba(40,44,36,0.14)';
    ctx.beginPath(); ctx.moveTo(74, sumY - 18); ctx.lineTo(W - 74, sumY - 18); ctx.stroke();

    ctx.fillStyle = '#2d3730';
    ctx.font = '16px "LXGW WenKai Screen", "KaiTi", "PingFang SC", sans-serif';
    const nextY = drawWrap(ctx, res.summary || '', 74, sumY + 8, W - 148, 28, H - 154);

    if (res.strengths && res.strengths.length) {
      ctx.fillStyle = accent;
      ctx.font = '14px "LXGW WenKai Screen", "PingFang SC", sans-serif';
      drawWrap(ctx, res.strengths.slice(0, 4).map((s) => `· ${s}`).join('   '), 74, nextY + 12, W - 148, 25, H - 110);
    }

    ctx.strokeStyle = 'rgba(40,44,36,0.12)';
    ctx.beginPath(); ctx.moveTo(74, H - 94); ctx.lineTo(W - 74, H - 94); ctx.stroke();
    ctx.fillStyle = '#646860';
    ctx.font = '12.5px sans-serif';
    ctx.fillText(`趣味自测，答案仅存本地，非临床心理诊断 · ${siteHost}`, 74, H - 66);

    const a = document.createElement('a');
    const safeCode = String(res.code || bank.id).replace(/[^a-zA-Z0-9\u4e00-\u9fa5_-]+/g, '-');
    a.download = `心镜-${bank.id}-${safeCode}.png`;
    a.href = c.toDataURL('image/png');
    a.click();
  }

  /** 导出「我的心镜名片」汇总 PNG（自动适配 1–100 套，超过 12 项切紧凑三栏） */
  function exportCardPosterPng(entries, brand = {}) {
    const items = (entries || []).slice(0, 100);
    const totalCatalog = brand.totalTests || 100;
    const compact = items.length > 12;
    const cols = compact ? 3 : 2;
    const rows = Math.max(1, Math.ceil(items.length / cols));
    const W = compact ? 920 : 760;
    const cardH = compact ? 84 : 104;
    const gap = compact ? 10 : 14;
    const H = Math.max(540, 290 + rows * (cardH + gap) + 100);
    const DPR = H > 2400 ? 1.5 : 2;
    const c = document.createElement('canvas');
    c.width = Math.round(W * DPR);
    c.height = Math.round(H * DPR);
    const ctx = c.getContext('2d');
    ctx.scale(DPR, DPR);

    const siteHost = brand.siteHost || (typeof location !== 'undefined' && location.host ? location.host : 'localhost');

    ctx.fillStyle = '#f3efe4'; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#faf7ee'; ctx.fillRect(36, 36, W - 72, H - 72);
    ctx.strokeStyle = 'rgba(34,38,32,0.55)'; ctx.lineWidth = 1.8; ctx.strokeRect(36, 36, W - 72, H - 72);
    ctx.strokeStyle = 'rgba(34,38,32,0.18)'; ctx.lineWidth = 0.8; ctx.strokeRect(42, 42, W - 84, H - 84);

    drawSeal(ctx, W - 140, 82, 62, '心镜', '#a8493b');
    ctx.fillStyle = '#646860'; ctx.font = '13.5px sans-serif';
    ctx.fillText('心镜 · 百测个人档案名片', 74, 96);
    ctx.fillStyle = '#1e2a24'; ctx.font = '400 38px "LXGW WenKai Screen", "KaiTi", "STKaiti", serif';
    ctx.fillText('我的心镜名片', 74, 146);
    ctx.fillStyle = '#646860'; ctx.font = '14px "LXGW WenKai Screen", sans-serif';
    ctx.fillText(`已点亮 ${items.length} / ${totalCatalog} 套量表 · 生成于 ${new Date().toISOString().slice(0, 10)}`, 74, 178);

    ctx.strokeStyle = 'rgba(40,44,36,0.22)'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(74, 206); ctx.lineTo(W - 74, 206); ctx.stroke();

    const colW = (W - 148 - gap * (cols - 1)) / cols;
    items.forEach((it, idx) => {
      const r = Math.floor(idx / cols);
      const col = idx % cols;
      const x = 74 + col * (colW + gap);
      const y = 230 + r * (cardH + gap);

      ctx.fillStyle = '#f3efe4'; ctx.fillRect(x, y, colW, cardH);
      ctx.strokeStyle = 'rgba(40,44,36,0.14)'; ctx.lineWidth = 1; ctx.strokeRect(x, y, colW, cardH);
      ctx.fillStyle = it.accent || '#3f5f57'; ctx.fillRect(x, y, 4, cardH);

      ctx.fillStyle = '#646860'; ctx.font = compact ? '11.5px sans-serif' : '12.5px sans-serif';
      ctx.fillText(it.testShort || it.testName, x + 13, y + (compact ? 22 : 26), colW - 70);
      ctx.textAlign = 'right'; ctx.fillStyle = '#9c9d92'; ctx.font = '10px Consolas, monospace';
      ctx.fillText(String(it.at || '').slice(5, 10), x + colW - 10, y + (compact ? 21 : 25));
      ctx.textAlign = 'left';

      ctx.fillStyle = '#1e2a24';
      ctx.font = compact ? 'bold 18px Consolas, "LXGW WenKai Screen", sans-serif' : 'bold 23px Consolas, "LXGW WenKai Screen", sans-serif';
      ctx.fillText(String(it.code || it.headline || ''), x + 13, y + (compact ? 49 : 60), colW - 24);

      ctx.fillStyle = it.accent || '#3f5f57';
      ctx.font = compact ? '12px "LXGW WenKai Screen", sans-serif' : '13.5px "LXGW WenKai Screen", sans-serif';
      ctx.fillText(String(it.subtitle || ''), x + 13, y + (compact ? 70 : 86), colW - 24);
    });

    ctx.strokeStyle = 'rgba(40,44,36,0.12)';
    ctx.beginPath(); ctx.moveTo(74, H - 86); ctx.lineTo(W - 74, H - 86); ctx.stroke();
    ctx.fillStyle = '#646860'; ctx.font = '12.5px sans-serif';
    ctx.fillText(`所有结果仅存于本机浏览器，仅供娱乐与自我观察 · ${siteHost}`, 74, H - 58);

    const a = document.createElement('a');
    a.download = `我的心镜名片-${items.length}项.png`;
    a.href = c.toDataURL('image/png');
    a.click();
  }

  window.XinjingCharts = {
    createRadarSvg,
    createQuadrantSvg,
    createCoordMapSvg,
    createDualCompareSvg,
    createLevel10Svg,
    createMeterSvg,
    exportTestPosterPng,
    exportCardPosterPng,
  };
})();
