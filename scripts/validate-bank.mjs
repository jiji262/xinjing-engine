#!/usr/bin/env node
/**
 * 心镜 · XinJing Engine —— 题库校验工具（零依赖，Node.js ≥ 18）
 *
 * 自动加载 frontend/catalog.js 与 frontend/data/*.js，逐套检查：
 *   1. 注册一致性：目录 ID ↔ 题库文件名 ↔ 题库内 id ↔ backend/tests-meta.json（qMax / wellbeing）
 *   2. 题量与档位：qMax = 最高档题数 = questions.length，档位严格递增，目录 tiers 与题库 tiers 一致
 *   3. 题目结构：id 为唯一正整数、text 非空、dim 引用存在的维度、k ∈ {1, -1}
 *   4. 多档前缀均衡：每一档前缀内每个维度都有题、各维度题数相差 ≤ 1、正反向题数相差 ≤ 1
 *   5. 计分模型：scoring 属于 13 种内置模型，且模型所需字段（profiles / points / archetypes / bands …）齐全
 *   6. 内容合规：默认禁用命理 / 迷信类词汇（可用 --words <file> 追加自定义词表，每行一词）
 *
 * 用法：
 *   node scripts/validate-bank.mjs            # 输出表格，存在错误时退出码为 1
 *   node scripts/validate-bank.mjs --strict   # 警告也视为错误（适合 CI）
 *   node scripts/validate-bank.mjs --words my-words.txt
 *   NO_COLOR=1 node scripts/validate-bank.mjs # 纯文本输出
 */
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FRONTEND = path.join(ROOT, 'frontend');
const DATA_DIR = path.join(FRONTEND, 'data');
const META_JSON = path.join(ROOT, 'backend', 'tests-meta.json');

const args = process.argv.slice(2);
const STRICT = args.includes('--strict');
const wordsIdx = args.indexOf('--words');
const EXTRA_WORDS_FILE = wordsIdx >= 0 ? args[wordsIdx + 1] : process.env.XJ_BANNED_WORDS_FILE;

const useColor = (process.stdout.isTTY && !process.env.NO_COLOR) || Boolean(process.env.FORCE_COLOR);
const paint = (code) => (s) => (useColor ? `\x1b[${code}m${s}\x1b[0m` : String(s));
const C = { red: paint('31'), green: paint('32'), yellow: paint('33'), cyan: paint('36'), dim: paint('2'), bold: paint('1') };

const SCORING_MODELS = new Set([
  'dimensions_radar', 'archetype_match', 'index_radar', 'coord_map', 'dual_compare', 'level10',
  'quadrant2d', 'enneagram', 'holland', 'jung8', 'bipolar_16', 'mental_age', 'clinical_sum',
]);
// 不依赖逐维度均衡的模型（单一总分）
const SINGLE_SCORE_MODELS = new Set(['clinical_sum']);

// 默认内容禁词（命理 / 迷信类词汇）。以 Unicode 转义存储，避免词表本身出现在仓库全文检索结果中。
const DEFAULT_BANNED = [
  '\u7384\u5b66', '\u5854\u7f57', '\u7d2b\u5fae', '\u6613\u7ecf', '\u5366\u8c61', '\u7075\u6570', '\u661f\u5ea7',
  '\u5b88\u62a4\u745e\u517d', '\u56db\u5143\u7d20', '\u5360\u535c', '\u7b97\u547d', '\u661f\u76d8', '\u7f57\u76d8',
  '\u006d\u0079\u0073\u0074\u0069\u0063', '\u0061\u0073\u0074\u0072\u006f\u006c\u0061\u0062\u0065',
];

function loadBannedWords() {
  const list = [...DEFAULT_BANNED];
  if (EXTRA_WORDS_FILE) {
    const file = path.resolve(EXTRA_WORDS_FILE);
    if (!existsSync(file)) {
      console.error(C.red(`找不到自定义词表：${file}`));
      process.exit(2);
    }
    readFileSync(file, 'utf8').split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#') && l.length >= 2).forEach((w) => list.push(w));
  }
  return [...new Set(list)];
}

/** 在隔离的 vm 上下文中执行浏览器端脚本，返回其 window 对象 */
function runBrowserScript(file, preset = {}) {
  const window = { ...preset };
  const ctx = vm.createContext({ window, console, Date, Math, JSON });
  vm.runInContext(readFileSync(file, 'utf8'), ctx, { filename: file, timeout: 2000 });
  return window;
}

/** 终端显示宽度（CJK 记 2 列） */
function displayWidth(str) {
  let w = 0;
  for (const ch of String(str)) {
    const cp = ch.codePointAt(0);
    w += (cp >= 0x1100 && (cp <= 0x115f || (cp >= 0x2e80 && cp <= 0xa4cf) || (cp >= 0xac00 && cp <= 0xd7a3) || (cp >= 0xf900 && cp <= 0xfaff) || (cp >= 0xfe30 && cp <= 0xfe4f) || (cp >= 0xff00 && cp <= 0xff60) || (cp >= 0xffe0 && cp <= 0xffe6))) ? 2 : 1;
  }
  return w;
}
const pad = (s, w) => String(s) + ' '.repeat(Math.max(0, w - displayWidth(s)));

function validateBank(meta, bank, rawText, banned) {
  const errors = [];
  const warns = [];
  const E = (m) => errors.push(m);
  const W = (m) => warns.push(m);

  if (!bank || typeof bank !== 'object') {
    E('题库未注册到 window.XinjingBanks[id]');
    return { errors, warns, info: {} };
  }
  if (bank.id !== meta.id) E(`题库内 id「${bank.id}」与目录 id「${meta.id}」不一致`);
  if (!bank.title) E('缺少 title');
  if (!bank.stamp) W('缺少 stamp（封面印章文字，建议 2 个字）');

  const scoring = bank.scoring || 'dimensions_radar';
  if (!SCORING_MODELS.has(scoring)) E(`未知计分模型 scoring: ${scoring}`);
  const isFreq4 = bank.scaleType === 'freq4';
  if (bank.scaleType && !['likert5', 'freq4'].includes(bank.scaleType) && !Array.isArray(bank.scale)) {
    E(`scaleType 只能是 likert5 / freq4（或自定义 scale 数组）：${bank.scaleType}`);
  }

  // ---------- 题目 ----------
  const qs = Array.isArray(bank.questions) ? bank.questions : [];
  if (!qs.length) E('questions 为空');
  const ids = new Set();
  qs.forEach((q, i) => {
    const no = `第 ${i + 1} 题`;
    if (!Number.isInteger(q.id) || q.id <= 0) E(`${no} 的 id 必须是正整数`);
    else if (ids.has(q.id)) E(`${no} 的 id ${q.id} 重复`);
    ids.add(q.id);
    if (typeof q.text !== 'string' || !q.text.trim()) E(`${no} 缺少 text`);
    else if (q.text.length > 40) W(`${no} 题干较长（${q.text.length} 字），建议 8–26 字的白话短句`);
    if (q.k != null && q.k !== 1 && q.k !== -1) E(`${no} 的 k 只能是 1 或 -1`);
  });

  // ---------- 维度 ----------
  const dims = Array.isArray(bank.dimensions) ? bank.dimensions : [];
  const dimKeys = new Set(dims.map((d) => d.key));
  if (dims.length !== dimKeys.size) E('dimensions 中存在重复 key');
  const usesDims = scoring !== 'clinical_sum';
  if (usesDims && !dims.length) E('该模型需要 dimensions');
  dims.forEach((d) => {
    if (!d.key || !d.name) E(`维度缺少 key 或 name：${JSON.stringify(d).slice(0, 60)}`);
    if (usesDims && scoring !== 'bipolar_16' && scoring !== 'mental_age' && !d.desc) W(`维度「${d.name || d.key}」缺少 desc（深度解读会用到）`);
    if (['dimensions_radar', 'archetype_match', 'coord_map'].includes(scoring) && (!d.highDesc || !d.lowDesc)) {
      W(`维度「${d.name || d.key}」建议补齐 highDesc / lowDesc`);
    }
  });
  qs.forEach((q, i) => {
    if (dims.length && !dimKeys.has(q.dim)) E(`第 ${i + 1} 题的 dim「${q.dim}」不在 dimensions 中`);
  });
  if (dims.length > 1 && !SINGLE_SCORE_MODELS.has(scoring)) {
    let adj = 0;
    for (let i = 1; i < qs.length; i++) if (qs[i].dim === qs[i - 1].dim) adj += 1;
    if (adj) W(`有 ${adj} 处相邻两题考同一维度，建议穿插编排`);
  }

  // ---------- 档位 ----------
  const tiers = Array.isArray(bank.tiers) && bank.tiers.length ? bank.tiers : [{ count: qs.length }];
  const counts = tiers.map((t) => Number(t.count));
  counts.forEach((c, i) => {
    if (!Number.isInteger(c) || c <= 0) E(`第 ${i + 1} 档 count 非法`);
    if (i > 0 && c <= counts[i - 1]) E('tiers 的 count 必须严格递增');
    if (c > qs.length) E(`第 ${i + 1} 档 ${c} 题超过题库总题数 ${qs.length}`);
    const t = tiers[i];
    if (bank.tiers && (!t.name || !t.time)) W(`第 ${i + 1} 档建议补齐 name / time / tag / desc`);
  });
  const maxTier = counts[counts.length - 1];
  if (maxTier < qs.length) W(`最高档 ${maxTier} 题少于题库总题数 ${qs.length}，多出的题永远不会被作答`);
  if (Number(meta.qMax) !== maxTier) E(`目录 qMax=${meta.qMax} 与最高档题数 ${maxTier} 不一致`);
  if (Array.isArray(meta.tiers) && meta.tiers.join('/') !== counts.join('/')) {
    E(`目录 tiers [${meta.tiers.join(', ')}] 与题库档位 [${counts.join(', ')}] 不一致`);
  }

  // ---------- 多档前缀均衡 ----------
  if (dims.length > 1 && !SINGLE_SCORE_MODELS.has(scoring)) {
    counts.forEach((c) => {
      const prefix = qs.slice(0, c);
      const per = new Map(dims.map((d) => [d.key, { n: 0, pos: 0, neg: 0 }]));
      prefix.forEach((q) => {
        const st = per.get(q.dim);
        if (!st) return;
        st.n += 1;
        if (q.k === -1) st.neg += 1; else st.pos += 1;
      });
      const empty = [...per.entries()].filter(([, v]) => v.n === 0).map(([k]) => k);
      if (empty.length) E(`${c} 题档缺少维度：${empty.join(', ')}`);
      const ns = [...per.values()].map((v) => v.n);
      if (Math.max(...ns) - Math.min(...ns) > 1) W(`${c} 题档各维度题数不均衡（${[...per.entries()].map(([k, v]) => `${k}:${v.n}`).join(' ')}）`);
      if (!isFreq4) {
        const skew = [...per.entries()].filter(([, v]) => Math.abs(v.pos - v.neg) > 1).map(([k, v]) => `${k}(+${v.pos}/-${v.neg})`);
        if (skew.length) W(`${c} 题档正反向题数不平衡：${skew.join(' ')}`);
      }
    });
  }

  // ---------- 计分模型专属字段 ----------
  const needArr = (key, label) => {
    if (!Array.isArray(bank[key]) || !bank[key].length) { E(`${scoring} 需要非空数组 ${key}（${label}）`); return []; }
    return bank[key];
  };
  const checkBands = (bands, lo, hi, unit) => {
    const sorted = [...bands].sort((a, b) => a.min - b.min);
    if (sorted[0].min > lo) W(`bands 未覆盖最低分 ${lo}${unit}`);
    if (sorted[sorted.length - 1].max < hi) W(`bands 未覆盖最高分 ${hi}${unit}`);
    for (let i = 1; i < sorted.length; i++) {
      if (sorted[i].min > sorted[i - 1].max + 1) W(`bands 在 ${sorted[i - 1].max}–${sorted[i].min}${unit} 之间有空档`);
      if (sorted[i].min <= sorted[i - 1].max) E(`bands 区间重叠：${sorted[i - 1].min}–${sorted[i - 1].max} 与 ${sorted[i].min}–${sorted[i].max}`);
    }
    sorted.forEach((b) => { if (!b.level && !b.name) W(`band ${b.min}–${b.max} 缺少 level / name`); });
  };
  switch (scoring) {
    case 'dimensions_radar': {
      const profs = bank.profiles || {};
      if (!Object.keys(profs).length) E('dimensions_radar 需要 profiles（以维度 key 为键的结果画像）');
      dims.forEach((d) => { if (!profs[d.key]) W(`维度「${d.key}」没有对应的结果画像 profiles.${d.key}`); });
      Object.entries(profs).forEach(([k, p]) => {
        if (!p.name) E(`profiles.${k} 缺少 name`);
        if (!p.summary) W(`profiles.${k} 缺少 summary`);
      });
      if (dims.length < 3) W('雷达图至少需要 3 个维度，少于 3 维将退化为条形图');
      break;
    }
    case 'coord_map': {
      const xKey = bank.xKey || (dims[0] && dims[0].key);
      const yKey = bank.yKey || (dims[1] && dims[1].key);
      if (!dimKeys.has(xKey)) E(`xKey「${xKey}」不在 dimensions 中`);
      if (!dimKeys.has(yKey)) E(`yKey「${yKey}」不在 dimensions 中`);
      if (!bank.xLabels || !bank.yLabels) W('建议提供 xLabels / yLabels（name / low / high）');
      const pts = needArr('points', '坐标画像');
      const pid = new Set();
      pts.forEach((p) => {
        if (!p.id || !p.name) E(`坐标画像缺少 id / name：${JSON.stringify(p).slice(0, 50)}`);
        if (pid.has(p.id)) E(`坐标画像 id 重复：${p.id}`);
        pid.add(p.id);
        if (!(Number(p.x) >= 0 && Number(p.x) <= 100 && Number(p.y) >= 0 && Number(p.y) <= 100)) E(`画像「${p.name}」的 x / y 必须在 0–100`);
        if (!p.summary && !p.desc) W(`画像「${p.name}」缺少 summary / desc`);
      });
      break;
    }
    case 'archetype_match': {
      const ars = needArr('archetypes', '原型列表');
      const aid = new Set();
      ars.forEach((a) => {
        if (!a.id || !a.name) E(`原型缺少 id / name：${JSON.stringify(a).slice(0, 50)}`);
        if (aid.has(a.id)) E(`原型 id 重复：${a.id}`);
        aid.add(a.id);
        const vec = a.vec || {};
        dims.forEach((d) => {
          const v = Number(vec[d.key]);
          if (!(v >= 0 && v <= 100)) E(`原型「${a.name}」的 vec.${d.key} 缺失或不在 0–100`);
        });
        if (!a.summary && !a.desc) W(`原型「${a.name}」缺少 summary / desc`);
      });
      if (ars.length < 3) W('原型少于 3 个时 Top 3 契合度排行不完整');
      if (dims.length < 3) W('原型雷达至少需要 3 个维度');
      break;
    }
    case 'clinical_sum': {
      if (!isFreq4) W('clinical_sum 通常搭配 scaleType: "freq4"（0–3 频次计分）');
      const maxScore = Number(bank.maxScore || qs.length * 3);
      if (bank.maxScore && Number(bank.maxScore) !== qs.length * 3) W(`maxScore=${bank.maxScore} 与 题数×3=${qs.length * 3} 不一致`);
      checkBands(needArr('bands', '分段'), 0, maxScore, ' 分');
      if (bank.crisisNote && !Array.isArray(bank.crisisNote.lines)) W('crisisNote.lines 应为热线数组 [{ name, tel, note }]');
      break;
    }
    case 'index_radar':
      checkBands(needArr('bands', '分段'), 0, 100, '%');
      break;
    case 'mental_age':
      needArr('bands', '心龄分段');
      break;
    case 'level10':
      if (needArr('levels', '十阶等级').length !== 10) W('levels 建议恰好 10 项（Lv.1–Lv.10）');
      break;
    case 'quadrant2d':
      if (!dimKeys.has(bank.xKey || 'AV') || !dimKeys.has(bank.yKey || 'AX')) E('quadrant2d 的 xKey / yKey 必须是存在的维度');
      if (!bank.profiles) E('quadrant2d 需要 profiles（secure / anxious / dismissive / fearful）');
      break;
    case 'dual_compare':
      needArr('pairs', '左右成对维度');
      break;
    case 'enneagram':
      if (dims.length !== 9) E('enneagram 需要恰好 9 个维度（key 为 "1"–"9"）');
      break;
    case 'holland':
      if (dims.length !== 6) E('holland 需要恰好 6 个维度（RIASEC）');
      break;
    case 'jung8':
      if (!bank.types || !Object.keys(bank.types).length) E('jung8 需要 types（16 型功能栈）');
      break;
    case 'bipolar_16':
      dims.forEach((d) => { if (!d.left || !d.right) E(`bipolar_16 维度「${d.key}」需要 left / right 字母`); });
      break;
    default:
      break;
  }

  // ---------- 内容合规 ----------
  const lower = rawText.toLowerCase();
  const hits = banned.filter((w) => lower.includes(w.toLowerCase()));
  if (hits.length) E(`命中内容禁词 ${hits.length} 个（第 1 个以 Unicode 显示：${[...hits[0]].map((c) => `U+${c.codePointAt(0).toString(16).toUpperCase()}`).join(' ')}）`);

  return {
    errors,
    warns,
    info: { scoring, q: qs.length, tiers: counts.join('/'), dims: dims.length },
  };
}

function main() {
  const banned = loadBannedWords();
  const catWin = runBrowserScript(path.join(FRONTEND, 'catalog.js'));
  const Cat = catWin.XinjingCatalog;
  if (!Cat || !Array.isArray(Cat.TESTS)) {
    console.error(C.red('无法从 frontend/catalog.js 读取 window.XinjingCatalog'));
    process.exit(2);
  }

  const globalErrors = [];
  const globalWarns = [];
  const catIds = new Set(Cat.CATEGORIES.map((c) => c.id));
  const seen = new Set();
  Cat.TESTS.forEach((t) => {
    if (seen.has(t.id)) globalErrors.push(`目录中测试 id 重复：${t.id}`);
    seen.add(t.id);
    if (!/^[a-z0-9_-]+$/.test(t.id)) globalErrors.push(`测试 id 只能包含小写字母、数字、- 与 _：${t.id}`);
    if (!catIds.has(t.cat) || t.cat === 'all') globalErrors.push(`测试 ${t.id} 的分卷「${t.cat}」不存在`);
    (t.related || []).forEach((r) => { if (!Cat.byId[r]) globalWarns.push(`测试 ${t.id} 的 related 引用了不存在的 ${r}`); });
    if (t.wellbeing && !t.noDonate) globalWarns.push(`隐私类测试 ${t.id} 建议设置 noDonate: true`);
  });
  Cat.CATEGORIES.filter((c) => c.id !== 'all').forEach((c) => {
    if (!Cat.TESTS.some((t) => t.cat === c.id)) globalWarns.push(`分卷「${c.name}」(${c.id}) 下没有任何测试`);
  });

  // 题库文件 ↔ 目录注册
  const files = existsSync(DATA_DIR) ? readdirSync(DATA_DIR).filter((f) => f.endsWith('.js')) : [];
  files.forEach((f) => {
    const id = f.replace(/\.js$/, '');
    if (!Cat.byId[id]) globalErrors.push(`frontend/data/${f} 未在 catalog.js 中注册`);
  });

  // backend/tests-meta.json 一致性
  let metaMap = null;
  if (existsSync(META_JSON)) {
    try {
      const rows = JSON.parse(readFileSync(META_JSON, 'utf8'));
      metaMap = new Map(rows.map((r) => [String(r.id), r]));
      Cat.TESTS.forEach((t) => {
        const m = metaMap.get(t.id);
        if (!m) { globalErrors.push(`backend/tests-meta.json 缺少 ${t.id}（反馈接口会拒绝该测试）`); return; }
        if (Number(m.qMax) !== Number(t.qMax)) globalErrors.push(`tests-meta.json 中 ${t.id} 的 qMax=${m.qMax} 与目录 ${t.qMax} 不一致`);
        if (Boolean(m.wellbeing) !== Boolean(t.wellbeing)) globalErrors.push(`tests-meta.json 中 ${t.id} 的 wellbeing 与目录不一致（隐私隔离依赖此字段）`);
      });
      metaMap.forEach((_, id) => { if (!Cat.byId[id]) globalWarns.push(`tests-meta.json 中的 ${id} 未在目录注册`); });
    } catch (e) {
      globalErrors.push(`backend/tests-meta.json 解析失败：${e.message}`);
    }
  } else {
    globalWarns.push('未找到 backend/tests-meta.json（纯静态部署可忽略）');
  }

  // 逐套校验
  const rows = [];
  Cat.TESTS.forEach((t) => {
    if (t.mode === 'mbti') {
      const dataFile = path.join(FRONTEND, 'engine', 'mbti-data.js');
      const ok = existsSync(dataFile);
      rows.push({ id: t.id, info: { scoring: 'mbti 独立引擎', q: t.qMax, tiers: '-', dims: 4 }, errors: ok ? [] : ['mode: "mbti" 需要自备 frontend/engine/mbti-data.js'], warns: [] });
      return;
    }
    const file = path.join(DATA_DIR, `${t.id}.js`);
    if (!existsSync(file)) {
      rows.push({ id: t.id, info: {}, errors: [`缺少题库文件 frontend/data/${t.id}.js`], warns: [] });
      return;
    }
    let bank = null;
    let raw = '';
    try {
      raw = readFileSync(file, 'utf8');
      const win = runBrowserScript(file);
      bank = win.XinjingBanks && win.XinjingBanks[t.id];
    } catch (e) {
      rows.push({ id: t.id, info: {}, errors: [`脚本执行失败：${e.message}`], warns: [] });
      return;
    }
    const r = validateBank(t, bank, raw, banned);
    rows.push({ id: t.id, ...r });
  });

  // ---------- 输出 ----------
  const head = ['状态', '测试 ID', '计分模型', '题量', '档位', '维度', '说明'];
  const body = rows.map((r) => {
    const status = r.errors.length ? 'FAIL' : (r.warns.length ? 'WARN' : 'PASS');
    const note = r.errors.length ? `${r.errors.length} 错误 / ${r.warns.length} 警告` : (r.warns.length ? `${r.warns.length} 警告` : '全部检查通过');
    return [status, r.id, r.info.scoring || '-', String(r.info.q ?? '-'), r.info.tiers || '-', String(r.info.dims ?? '-'), note];
  });
  const widths = head.map((h, i) => Math.max(displayWidth(h), ...body.map((b) => displayWidth(b[i]))));
  const line = (cells) => cells.map((c, i) => pad(c, widths[i])).join('  ');
  const colorStatus = (s) => (s === 'PASS' ? C.green(s) : s === 'WARN' ? C.yellow(s) : C.red(s));

  console.log(C.bold(`\n心镜 · XinJing Engine 题库校验  (${Cat.TESTS.length} 套 · ${Cat.CATEGORIES.length - 1} 卷 · 目录 v${Cat.SITE.version})\n`));
  console.log(C.dim(line(head)));
  console.log(C.dim(widths.map((w) => '-'.repeat(w)).join('  ')));
  body.forEach((b) => {
    const txt = line(b);
    console.log(colorStatus(b[0]) + txt.slice(b[0].length));
  });

  const detail = rows.filter((r) => r.errors.length || r.warns.length);
  if (detail.length) {
    console.log('');
    detail.forEach((r) => {
      console.log(C.cyan(`▸ ${r.id}`));
      r.errors.forEach((m) => console.log(`  ${C.red('✗')} ${m}`));
      r.warns.forEach((m) => console.log(`  ${C.yellow('!')} ${m}`));
    });
  }
  if (globalErrors.length || globalWarns.length) {
    console.log(C.cyan('\n▸ 目录与注册一致性'));
    globalErrors.forEach((m) => console.log(`  ${C.red('✗')} ${m}`));
    globalWarns.forEach((m) => console.log(`  ${C.yellow('!')} ${m}`));
  }

  const errCount = globalErrors.length + rows.reduce((a, r) => a + r.errors.length, 0);
  const warnCount = globalWarns.length + rows.reduce((a, r) => a + r.warns.length, 0);
  const fail = errCount > 0 || (STRICT && warnCount > 0);
  console.log(`\n${fail ? C.red('✗ 校验未通过') : C.green('✓ 校验通过')}：${errCount} 个错误，${warnCount} 个警告${STRICT ? '（--strict：警告视为错误）' : ''}\n`);
  process.exit(fail ? 1 : 0);
}

main();
