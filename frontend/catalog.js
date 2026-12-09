/* 心镜 · XinJing Engine —— 测试目录（开源示例版：4 卷 4 套示例题库）
 *
 * 如何扩展成你自己的 20 / 100 套题库：
 *   1. 在 CATEGORIES 里增删分卷（id 用小写字母，no 为卷号徽记，name / desc 为卷名与一句话说明）；
 *   2. 在 TESTS 里用 def(...) 注册每套测试，并在 frontend/data/<id>.js 写好同名题库；
 *   3. 运行 `node scripts/validate-bank.mjs` 校验注册一致性、题量、维度与多档前缀均衡。
 * 详见 docs/AUTHORING.md。
 */
(() => {
  'use strict';

  const SITE = {
    name: '心镜',
    subtitle: '轻量自测站引擎',
    slogan: '不用登录，选一套喜欢的，一两分钟就能出结果。',
    host: (typeof location !== 'undefined' && location.host ? location.host : 'localhost'),
    version: '1.0.1',
  };

  const CATEGORIES = [
    { id: 'all',       no: '全', name: '全部',     desc: '不用登录，选一套喜欢的，一两分钟就能出结果。' },
    { id: 'dimension', no: '壹', name: '维度示例', desc: '多维雷达 · 双档补测：先做 8 题速测，再接着补到 16 题。' },
    { id: 'aesthetic', no: '贰', name: '坐标示例', desc: '二维坐标图：在两条轴上找到离你最近的那个画像。' },
    { id: 'style',     no: '叁', name: '灵感示例', desc: '原型匹配：雷达图叠加原型轮廓，给出契合度前三名。' },
    { id: 'wellbeing', no: '肆', name: '隐私示例', desc: '阅后即焚 · 私密反馈：不存记录、不打星、不打赏。' },
  ];

  /**
   * 注册一套测试。
   * @param {string} id        与 frontend/data/<id>.js 及题库内 id 完全一致（小写字母、数字、- 或 _）
   * @param {string} cat       所属分卷 id
   * @param {number} qMax      最大题量（= 题库 questions.length = 最高档题数）
   * @param {object} flags     可选：tiers（档位题数数组）、tierGrade（S/A/B/C）、hot、featured、wellbeing、
   *                           noDonate、ephemeralDefault、mode（'generic' | 'mbti'）、related、en
   */
  const def = (id, cat, name, shortName, qMax, badge, time, icon, accent, desc, tags, flags = {}) => {
    const tiers = Array.isArray(flags.tiers) && flags.tiers.length ? flags.tiers.map(Number) : [qMax];
    const wellbeing = Boolean(flags.wellbeing || cat === 'wellbeing');
    return {
      id, cat, name, shortName, qMax, badge, time, icon, accent, desc, tags,
      en: flags.en || '',
      hot: !!flags.hot,
      featured: !!flags.featured,
      mode: flags.mode || 'generic',
      related: flags.related || null,
      tiers,
      // 档位等级：S / A 显示「可补测」标记；C 为固定题量隐私自查；其余为 B（单档轻量）
      tierGrade: flags.tierGrade || (tiers.length >= 4 ? 'S' : (tiers.length >= 2 ? 'A' : 'B')),
      wellbeing,
      noDonate: flags.noDonate != null ? !!flags.noDonate : wellbeing,
      ephemeralDefault: !!flags.ephemeralDefault,
    };
  };

  const TESTS = [
    // ==================== 壹 · 维度示例 ====================
    def('demo-rhythm', 'dimension', '生活节律小测（示例）', '生活节律', 16, '8 / 16 题', '1–2 分钟', 'wave', '#466a78',
      '出门、做事、见朋友到睡前，看看你过日子的节奏偏向哪一边。',
      ['四维雷达', '双档补测', '示例'],
      { featured: true, hot: true, tiers: [8, 16], tierGrade: 'S', en: 'Daily Rhythm', related: ['demo-tea', 'demo-spark', 'demo-calm'] }),

    // ==================== 贰 · 坐标示例 ====================
    def('demo-tea', 'aesthetic', '今日茶风味测试（示例）', '茶风味', 8, '8 题', '1 分钟', 'cup', '#7c5b4b',
      '清爽还是醇厚？清冷还是温润？挑出最合你今天心情的一杯茶。',
      ['二维坐标', '四款画像', '示例'],
      { hot: true, en: 'Tea Flavor Map', related: ['demo-spark', 'demo-rhythm', 'demo-calm'] }),

    // ==================== 叁 · 灵感示例 ====================
    def('demo-spark', 'style', '灵感风格小测（示例）', '灵感风格', 8, '8 题', '1 分钟', 'spark', '#8c4a54',
      '点子是散步时冒出来的，还是反复打磨出来的？看看你的灵感风格。',
      ['原型匹配', 'Top 3 契合', '示例'],
      { en: 'Inspiration Style', related: ['demo-rhythm', 'demo-tea', 'demo-calm'] }),

    // ==================== 肆 · 隐私示例 ====================
    def('demo-calm', 'wellbeing', '近期状态小憩自查（隐私示例）', '小憩自查', 4, '4 题', '不到 1 分钟', 'breath', '#5c6d82',
      '最近一周休息得够不够？阅后即焚，不存记录，关掉网页就清空。',
      ['阅后即焚', '私密反馈', '示例'],
      { wellbeing: true, noDonate: true, ephemeralDefault: true, tierGrade: 'C', en: 'Rest Check', related: ['demo-rhythm', 'demo-tea', 'demo-spark'] }),
  ];

  // 自动补齐未显式指定 related 的测试：优先同卷，其次热门，再次其它非隐私卷（适配任意规模目录）
  TESTS.forEach((t, idx) => {
    if (Array.isArray(t.related) && t.related.length) {
      t.related = t.related.filter((id) => id !== t.id && TESTS.some((x) => x.id === id)).slice(0, 3);
      if (t.related.length) return;
    }
    const others = TESTS.filter((x) => x.id !== t.id);
    const sameCat = others.filter((x) => x.cat === t.cat);
    const hot = others.filter((x) => x.hot && x.cat !== t.cat && !x.wellbeing);
    const rest = others.filter((x) => x.cat !== t.cat && !x.wellbeing);
    const rot = (list) => (list.length ? [...list.slice(idx % list.length), ...list.slice(0, idx % list.length)] : []);
    t.related = [...new Set([...rot(sameCat), ...rot(hot), ...rot(rest)].map((x) => x.id))].slice(0, 3);
  });

  const byId = Object.fromEntries(TESTS.map((t) => [t.id, t]));
  const catById = Object.fromEntries(CATEGORIES.map((c) => [c.id, c]));
  const totalQuestions = TESTS.reduce((acc, t) => acc + t.qMax, 0);

  /** 今日一测：按日期稳定取样，随机池排除隐私 / 情绪自查卷 */
  function getDailyTest(offset = 0) {
    const d = new Date();
    const key = d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
    const pool = TESTS.filter((t) => !t.wellbeing);
    if (!pool.length) return TESTS[0] || null;
    const idx = Math.abs(((key * 2654435761) % pool.length) + offset) % pool.length;
    return pool[idx];
  }

  /** 极简宋刻细线徽记 SVG（36×36 视窗） */
  const ICONS = {
    compass: '<circle cx="18" cy="18" r="13"/><circle cx="18" cy="18" r="2.2"/><path d="M18 5v3.5M18 27.5V31M5 18h3.5M27.5 18H31M14.5 14.5l8-3-3 8-8 3z"/>',
    pentagon: '<polygon points="18,5 30,14 25.5,29 10.5,29 6,14"/><polygon points="18,11 24.5,16 22,24 14,24 11.5,16" opacity=".45"/><path d="M18 5v13M30 14l-12 4M25.5 29 18 18M10.5 29 18 18M6 14l12 4" opacity=".32"/>',
    enneagram: '<circle cx="18" cy="18" r="13"/><polygon points="18,5.5 29,24.5 7,24.5"/><path d="M26 8.5 11.5 28 24.5 28 10 8.5 29.5 15 6.5 15z" opacity=".45"/>',
    octagon: '<polygon points="13,5.5 23,5.5 30.5,13 30.5,23 23,30.5 13,30.5 5.5,23 5.5,13"/><circle cx="18" cy="18" r="5.5" opacity=".5"/><path d="M18 5.5v25M5.5 18h25" opacity=".3"/>',
    quadrant: '<rect x="6" y="6" width="24" height="24" rx="1"/><path d="M18 6v24M6 18h24" opacity=".45"/><circle cx="12.5" cy="12.5" r="2.6" fill="currentColor" stroke="none"/><circle cx="23.5" cy="23.5" r="1.8" opacity=".4"/>',
    petals: '<circle cx="18" cy="11.5" r="4.5"/><circle cx="24.2" cy="16" r="4.5"/><circle cx="21.8" cy="23.2" r="4.5"/><circle cx="14.2" cy="23.2" r="4.5"/><circle cx="11.8" cy="16" r="4.5"/><circle cx="18" cy="18" r="2" fill="currentColor" stroke="none"/>',
    rings: '<circle cx="14.5" cy="18" r="8"/><circle cx="21.5" cy="18" r="8"/><circle cx="18" cy="18" r="1.8" fill="currentColor" stroke="none"/>',
    hexagon: '<polygon points="18,5 29.2,11.5 29.2,24.5 18,31 6.8,24.5 6.8,11.5"/><polygon points="18,11 24,14.5 24,21.5 18,25 12,21.5 12,14.5" opacity=".45"/><circle cx="18" cy="18" r="1.8" fill="currentColor" stroke="none"/>',
    diamond: '<polygon points="18,5 31,18 18,31 5,18"/><path d="M18 5v26M5 18h26" opacity=".4"/><circle cx="18" cy="12" r="1.7" fill="currentColor" stroke="none"/>',
    paw: '<path d="M11.5 23.5c0-3.2 2.9-5.8 6.5-5.8s6.5 2.6 6.5 5.8c0 2.5-2.1 4-4 4-1.3 0-1.6-.6-2.5-.6s-1.2.6-2.5.6c-1.9 0-4-1.5-4-4z"/><circle cx="10" cy="16.5" r="2.2"/><circle cx="15" cy="12.2" r="2.2"/><circle cx="21" cy="12.2" r="2.2"/><circle cx="26" cy="16.5" r="2.2"/>',
    swatch: '<rect x="7" y="7" width="10" height="22" rx="1"/><rect x="19" y="7" width="10" height="10" rx="1" fill="currentColor" fill-opacity=".22"/><rect x="19" y="19" width="10" height="10" rx="1"/>',
    wave: '<path d="M5 14c3.2-4 6.5-4 9.7 0s6.5 4 9.7 0S28.5 10 31 14M5 20c3.2-4 6.5-4 9.7 0s6.5 4 9.7 0 4.1-4 6.6 0M5 26c3.2-3 6.5-3 9.7 0s6.5 3 9.7 0 4.1-3 6.6 0" opacity=".88"/>',
    hourglass: '<path d="M10 6h16M10 30h16M12 6c0 6.5 6 8.5 6 12s-6 5.5-6 12M24 6c0 6.5-6 8.5-6 12s6 5.5 6 12"/><path d="M14.5 26.5h7" opacity=".55"/>',
    moon: '<path d="M23.5 25.5A10.5 10.5 0 0 1 13.5 8a10.5 10.5 0 1 0 14.2 14.2 10.4 10.4 0 0 1-4.2 3.3z"/><circle cx="25" cy="11" r="1.4" fill="currentColor" stroke="none"/><path d="M22 15.5h3M23.5 14v3" opacity=".55"/>',
    triangle: '<polygon points="18,6 30,27.5 6,27.5"/><polygon points="18,13 24,24 12,24" opacity=".45"/><circle cx="18" cy="20.5" r="1.6" fill="currentColor" stroke="none"/>',
    sun: '<circle cx="18" cy="18" r="5.5"/><path d="M18 6v3.5M18 26.5V30M6 18h3.5M26.5 18H30M9.5 9.5l2.5 2.5M24 24l2.5 2.5M26.5 9.5 24 12M12 24l-2.5 2.5"/>',
    breath: '<circle cx="18" cy="18" r="4"/><circle cx="18" cy="18" r="8.5" opacity=".55" stroke-dasharray="3 2.5"/><circle cx="18" cy="18" r="13" opacity=".35"/>',
    cloud: '<path d="M11 25h14.5a4.5 4.5 0 0 0 .8-8.9A6.5 6.5 0 0 0 13.7 14 5.2 5.2 0 0 0 11 25z"/><path d="M21 10.5a4 4 0 0 1 6 3.2" opacity=".45"/>',
    feather: '<path d="M28 8C19 8 12 15 9 27c8-1 14-6 17-12 1.2-2.4 2-4.8 2-7z"/><path d="M7 29 24 12" opacity=".6"/><path d="M15 21h6M18 18v-5" opacity=".4"/>',
    shield: '<path d="M18 6 28 10v8c0 6.2-4.2 10.2-10 12.5C12.2 28.2 8 24.2 8 18v-8z"/><path d="M18 11v13M13 16h10" opacity=".42"/>',
    spark: '<path d="M18 5c.6 7 5.5 11.9 12.5 12.5-7 .6-11.9 5.5-12.5 12.5-.6-7-5.5-11.9-12.5-12.5C12.5 16.9 17.4 12 18 5z"/><circle cx="18" cy="18" r="2" fill="currentColor" stroke="none"/>',
    heart: '<path d="M18 28.5S7.5 22 7.5 14.5A5.5 5.5 0 0 1 18 12a5.5 5.5 0 0 1 10.5 2.5C28.5 22 18 28.5 18 28.5z"/><path d="M14 15c.4-1.5 1.8-2.3 3.2-2" opacity=".45"/>',
    home: '<path d="M6.5 17.5 18 8l11.5 9.5M10 15v13h16V15"/><rect x="15" y="20" width="6" height="8"/>',
    crown: '<path d="M7 25 9 12l6 5 3-7 3 7 6-5 2 13z"/><path d="M7 28h22" opacity=".55"/>',
    chat: '<path d="M8 10h20v13H15l-5 4v-4H8z"/><path d="M13 15h10M13 18.5h6" opacity=".5"/>',
    cup: '<path d="M8 14h15v8a6 6 0 0 1-6 6h-3a6 6 0 0 1-6-6z"/><path d="M23 16h3.5a2.5 2.5 0 0 1 0 5H23"/><path d="M12 10.5c0-1.5 1-2 1-3M16.5 10.5c0-1.5 1-2 1-3" opacity=".5"/>',
    book: '<path d="M7 9h8a3 3 0 0 1 3 3v16a3 3 0 0 0-3-2.5H7zM29 9h-8a3 3 0 0 0-3 3v16a3 3 0 0 1 3-2.5h8z"/>',
    leaf: '<path d="M28 8C16 8 9 14.5 9 26c11.5 0 19-6.5 19-18z"/><path d="M8 28c4-5 9-10 15-15" opacity=".55"/>',
    mountain: '<path d="M5 27 14.5 11l6 10 4-6 6.5 12z"/><path d="M11.5 16l3 2 2.5-1.8" opacity=".45"/>',
    drop: '<path d="M18 6.5C18 6.5 9.5 16 9.5 22a8.5 8.5 0 0 0 17 0C26.5 16 18 6.5 18 6.5z"/><path d="M14 22.5a4 4 0 0 0 4 4" opacity=".48"/>',
    bowl: '<path d="M7 18h22a11 11 0 0 1-22 0zM13 28.5h10"/><path d="M14 14c0-2 1.2-2.5 1.2-4.5M19.5 14c0-2 1.2-2.5 1.2-4.5" opacity=".5"/>',
    note: '<path d="M15 24V10l12-2.5V21"/><circle cx="12" cy="24.5" r="3"/><circle cx="24" cy="21.5" r="3"/>',
    film: '<rect x="7" y="9" width="22" height="18" rx="1"/><path d="M12 9v18M24 9v18M7 13.5h5M7 18h5M7 22.5h5M24 13.5h5M24 18h5M24 22.5h5" opacity=".55"/>',
    scroll: '<path d="M10 8h16a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H10a2 2 0 0 1-2-2V10a2 2 0 0 1 2-2z"/><path d="M6 11h4M26 11h4M6 25h4M26 25h4M13 14h10M13 18h10M13 22h6" opacity=".55"/>',
    sword: '<path d="M27 7 13 21M27 7l-1 6-10 10-4-4 10-10zM10 18l8 8M9 27l3.5-3.5"/>',
    eye: '<path d="M5.5 18C9 12 13.2 9.5 18 9.5S27 12 30.5 18C27 24 22.8 26.5 18 26.5S9 24 5.5 18z"/><circle cx="18" cy="18" r="4"/><circle cx="18" cy="18" r="1.4" fill="currentColor" stroke="none"/>',
    bolt: '<polygon points="20,5 9,19.5 17,19.5 15,31 27,16 19,16"/>',
    chip: '<rect x="11" y="11" width="14" height="14" rx="1"/><rect x="15" y="15" width="6" height="6" opacity=".45"/><path d="M14 6v5M18 6v5M22 6v5M14 25v5M18 25v5M22 25v5M6 14h5M6 18h5M6 22h5M25 14h5M25 18h5M25 22h5"/>',
    star: '<polygon points="18,5.5 21.6,13.5 30.2,14.4 23.7,20.2 25.6,28.8 18,24.4 10.4,28.8 12.3,20.2 5.8,14.4 14.4,13.5"/>',
    scale: '<path d="M18 7v22M11 29h14M8 12h20"/><path d="M8 12l-3 8h6zM28 12l-3 8h6z" opacity=".75"/>',
  };

  /** 返回内置图标的 SVG 字符串（仅含本文件内的静态路径，不拼接任何动态文本） */
  function iconSvg(name, size = 20) {
    const inner = ICONS[name] || ICONS.compass;
    const px = Math.max(8, Math.min(96, Number(size) || 20));
    return `<svg class="xj-ico-svg" viewBox="0 0 36 36" width="${px}" height="${px}" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;
  }

  window.XinjingCatalog = {
    SITE,
    CATEGORIES,
    TESTS,
    byId,
    catById,
    totalQuestions,
    getDailyTest,
    iconSvg,
  };
})();
