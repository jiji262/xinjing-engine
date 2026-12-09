# 题库编写指南 · Authoring Guide

本文说明如何为心镜引擎编写、注册并校验一套新题库。仓库里的 4 套示例题库（`frontend/data/demo-*.js`）都可以直接复制当模板。

---

## 1. 三处注册

一套测试需要在三个地方保持一致：

| 位置 | 作用 | 必需 |
| --- | --- | --- |
| `frontend/data/<id>.js` | 题库本体：题目、维度、计分模型与结果文案 | ✅ |
| `frontend/catalog.js` → `TESTS` | 目录卡片：名称、分卷、题量、档位、图标、标签 | ✅ |
| `backend/tests-meta.json` | 后端白名单：允许提交评价的测试与最大题量、是否隐私分卷 | 使用评价后端时必需 |

`id` 只能使用小写字母、数字、`-` 或 `_`，三处必须完全一致，且与文件名相同。

### 1.1 目录注册（`frontend/catalog.js`）

```js
def('my-test', 'dimension', '我的测试（完整名）', '我的测试', 16, '8 / 16 题', '1–2 分钟', 'wave', '#466a78',
  '一句话简介，显示在卡片上。',
  ['标签一', '标签二'],
  { tiers: [8, 16], hot: true, en: 'My Test' }),
```

参数依次为：`id, cat, name, shortName, qMax, badge, time, icon, accent, desc, tags, flags`。

| flags 字段 | 说明 |
| --- | --- |
| `tiers` | 档位题数数组，严格递增，最后一项等于 `qMax`；省略时为单档 `[qMax]` |
| `tierGrade` | `S` / `A` 显示「可补测」；`B` 单档轻量；`C` 固定题量的隐私自查。省略时按档位数自动推断 |
| `hot` / `featured` | 热门标记 / 首页招牌位（只取第一个 `featured`） |
| `wellbeing` | 隐私分卷（`cat === 'wellbeing'` 时自动为 true） |
| `noDonate` | 结果页不显示赞赏软卡（隐私分卷默认 true） |
| `ephemeralDefault` | 阅后即焚：不写入草稿与历史 |
| `related` | 结果页「接着测」推荐的 3 个 id；省略时自动按同卷 → 热门 → 其它补齐 |
| `en` | 英文副名 |

可用图标：`compass pentagon enneagram octagon quadrant petals rings hexagon diamond paw swatch wave hourglass moon triangle sun breath cloud feather shield spark heart home crown chat cup book leaf mountain drop bowl note film scroll sword eye bolt chip star scale`。

分卷在同文件的 `CATEGORIES` 中增删，`id: 'all'` 必须保留在第一位。

### 1.2 后端白名单（`backend/tests-meta.json`）

```json
{ "id": "my-test", "name": "我的测试（完整名）", "shortName": "我的测试", "cat": "dimension", "qMax": 16, "wellbeing": false }
```

`qMax` 必须等于目录与题库的最大题量；`wellbeing: true` 时服务端强制私密反馈（见第 6 节）。

---

## 2. 最小题库模板

```js
(() => {
  'use strict';
  window.XinjingBanks = window.XinjingBanks || {};
  window.XinjingBanks['my-test'] = {
    id: 'my-test',
    title: '我的测试（完整名）',
    stamp: '印章',                    // 1–2 字，显示在封面与结果印章上
    lead: '封面导语，一两句话。',
    scoring: 'dimensions_radar',      // 见第 5 节
    scaleType: 'likert5',             // likert5（非常同意…非常不同意）| freq4（完全不会…几乎每天）
    pageSize: 8,                      // 每页题数
    secPerQ: 4,                       // 每题预估秒数，用于时长提示
    disclaimer: '结果页底部的免责说明。',
    tiers: [
      { count: 8,  name: '速测',   time: '约 1 分钟', tag: '先看个大概', desc: '档位卡片说明' },
      { count: 16, name: '完整版', time: '约 2 分钟', tag: '更稳',       desc: '档位卡片说明' },
    ],
    folios: [{ title: '分页标题', cue: '分页提示语' }],
    dimensions: [
      { key: 'A', code: 'A', name: '维度名', short: '简称', color: '#466a78',
        desc: '维度说明', highDesc: '得分高时的解读', lowDesc: '得分低时的解读' },
      // ……
    ],
    questions: [
      { id: 1, dim: 'A', k: 1,  text: '正向题：同意越多，A 维度越高。' },
      { id: 2, dim: 'B', k: -1, text: '反向题：同意越多，B 维度越低。' },
      // ……
    ],
    profiles: { /* 由计分模型决定，见第 5 节 */ },
  };
})();
```

### 2.1 通用字段

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` `title` `stamp` `lead` | string | 基本信息 |
| `scoring` | string | 13 种计分模型之一 |
| `scaleType` | `likert5` \| `freq4` | likert5 计分 −2…+2，按 `k` 正反向；freq4 计分 0…3，**不区分正反向** |
| `scale` | array | 可选，自定义选项 `[{ v, label, short, tone }]`，覆盖 `scaleType` 默认选项 |
| `pageSize` `secPerQ` | number | 分页与时长估算 |
| `tiers` `folios` | array | 档位卡片与分页标题 |
| `dimensions` | array | `key` 唯一；可选 `facets: ['子维度1', …]` 配合题目 `f` 下标显示子维度 |
| `questions` | array | `id` 唯一正整数，`dim` 引用维度 `key`，`k` 为 `1` 或 `-1`，`text` 题干；可选 `f` 子维度下标 |
| `labels` | object | 可选，`{ stamp, tierTags: { 8: '速测' } }` 覆盖封面印章与档位标签 |
| `disclaimer` | string | 结果页免责说明 |
| `wellbeing` `ephemeral` | boolean | 隐私行为开关（也可在目录 flags 中设置） |
| `preInput` | object | 可选，开始前的数字输入（如年龄）`{ key, label, min, max, unit, placeholder }` |

---

## 3. 多档题量与前缀嵌套

多档测试的短档 **就是长档的前 N 题**：用户答完 8 题后可以一键补到 16 题，已答的 8 题原样保留，结果页显示前后差异。因此题目顺序就是档位设计本身：

1. `tiers` 的 `count` 严格递增，最后一档等于 `questions.length`；
2. **每一档前缀内**，每个维度都至少有 1 题，且各维度题数相差不超过 1；
3. 每一档前缀内，各维度的正向题与反向题数量相差不超过 1；
4. 尽量避免相邻两题考同一维度。

以 `demo-rhythm`（4 维 × 4 题）为例，前 8 题每维 2 题（1 正 1 反），16 题每维 4 题（2 正 2 反）。

`node scripts/validate-bank.mjs` 会逐档检查以上规则。

---

## 4. 计分原理

- 每个维度先求平均分，再换算为 0–100 的百分比：likert5 为 `(均值 + 2) / 4 × 100`，freq4 为 `总分 / (题数 × 3) × 100`（`higherIsBetter: true` 时取反）。
- 计分 100% 在浏览器完成，不依赖后端。
- 「一路同一个选项」会被识别为直线作答，结果页给出温和提示。

---

## 5. 13 种计分模型

| 模型 | 适用场景 | 额外必需字段 | 示例 |
| --- | --- | --- | --- |
| `dimensions_radar` | 多维倾向，取最高维出画像 | `profiles`：以维度 `key` 为键，`{ code, name, seal, group, motto, summary, strengths[], blindspots[], match, tips[{dt,dd}] }`；可选 `resultMode`：`blend2`（双高合并）/ `swatch`（色卡）/ `codes`（显示前两维代码）/ `dark`（整体低分时用 `profiles.LOW`） | `demo-rhythm` |
| `archetype_match` | 多维向量 → 最近原型 + Top 3 | `archetypes[]`：`{ id, name, vec: { 维度key: 0–100 }, desc/summary, attrs, traits/strengths, tips }` | `demo-spark` |
| `coord_map` | 两条轴定位，取最近坐标画像 | `xKey` `yKey`、`xLabels` / `yLabels`（`{ name, low, high }`）、`points[]`：`{ id, name, x, y (0–100), color, seal, desc/summary, attrs/meta, traits }`；可选 `mapTitle` `attrsTitle` | `demo-tea` |
| `clinical_sum` | 固定题量总分分段（隐私自查） | `scaleType: 'freq4'`、`maxScore`（= 题数 × 3）、`bands[]`：`{ min, max, level, code, seal, tone, seekHelp, motto, summary, advice[] }`；可选 `crisisNote { title, text, lines[{ name, tel, note }] }`、`periodLabel` `periodNote` `privacyNote` `fixedNote` `helpQuiet` `questionPrompt` | `demo-calm` |
| `index_radar` | 多维平均成综合指数，按分段出结论 | `bands[]`（0–100）：`{ min, max, level, seal, tone, motto, summary, strengths, blindspots, tips }`；可选 `indexName` `higherIsBetter`，`profiles` 以维度 key 解释主诱因 | — |
| `level10` | 综合指数映射为 Lv.1–Lv.10 | `levels[10]`：`{ lv, name, tag, seal, color, motto, summary, … }`；可选 `levelName` | — |
| `dual_compare` | 左右两组维度对照（如压力信号 × 内在资源） | `pairs[]`：`{ leftKey, rightKey }` 或维度上标 `side: 'left' \| 'right'`；可选 `leftShort` `rightShort` `leftLabel` `rightLabel`；`profiles` 以维度 key 为键 | — |
| `quadrant2d` | 两轴高低切出四象限 | `xKey` `yKey`、可选 `threshold`（默认 50）；`profiles`：`secure`（双低）/ `anxious`（仅纵轴高）/ `dismissive`（仅横轴高）/ `fearful`（双高） | — |
| `enneagram` | 九点环形类型 + 侧翼 | 恰好 9 个维度，`key` 为 `'1'`…`'9'`；`profiles` 以 key 为键，可含 `wings`、`desire` `fear` `growth` `stress` | — |
| `holland` | 六维兴趣，取前三字母代码 | 恰好 6 个维度；`profiles` 以 key 为键，可含 `careers[]` `env` | — |
| `jung8` | 八种功能得分拟合 16 型功能栈 | 8 个维度；`types`：`{ 类型码: { name, stack: [主, 辅, 第三, 劣势], motto, summary, tips } }`；`profiles` 以维度 key 为键 | — |
| `bipolar_16` | 四条两极轴拼出 4 字母代码 | 每个维度含 `left` `right`（字母）与 `leftName` `rightName`；`profiles` 以 4 字母代码为键，可含 `badge` `partners[]` | — |
| `mental_age` | 两极轴总倾向映射为年龄 | 维度含 `leftName` `rightName`；`bands[]` 以年龄为区间；可选 `baseAge`（28）`minAge`（14）`maxAge`（56）与 `preInput` 实际年龄输入 | — |

所有画像文案字段都是可选的，缺省时引擎会自动降级为维度名称与百分比。

---

## 6. 隐私分卷（wellbeing）

身心状态类自查请放进隐私分卷，并同时设置：

- `catalog.js`：`cat: 'wellbeing'`（或 `flags.wellbeing: true`）、`ephemeralDefault: true`、`noDonate: true`；
- `tests-meta.json`：`"wellbeing": true`；
- 题库：`wellbeing: true`，并提供 `crisisNote` 求助热线（按部署地区替换为当地公益热线）。

效果：

| 层面 | 行为 |
| --- | --- |
| 前端存储 | 作答与结果只在页面内存中，不写 `localStorage`，刷新即清空 |
| 结果页 | 不显示赞赏软卡；进入 `seekHelp` 分段时置顶求助热线 |
| 反馈区 | 不打星、不公开、不附带结果码（`feedback.js` 默认私密名单 + `/_api/config` 下发的 `privateOnlyTests`） |
| 服务端 | 强制 `is_private=1`、`rating=NULL`、`result_code=''`，永不进入公开评价与均分统计 |
| 首页 | 不参与「今日推荐」与搜索占位推荐 |

请在题库文案中明确说明「不是医疗量表、不能用于诊断」。

---

## 7. 校验

```bash
node scripts/validate-bank.mjs            # 表格输出；有错误时退出码为 1
node scripts/validate-bank.mjs --strict   # 警告也算失败（CI 使用）
node scripts/validate-bank.mjs --words my-words.txt   # 追加自定义禁词表（每行一个词，# 开头为注释）
NO_COLOR=1 node scripts/validate-bank.mjs # 纯文本输出
```

检查项：

1. 注册一致性：目录 ↔ 题库文件 ↔ 题库 `id` ↔ `tests-meta.json`（`qMax`、`wellbeing`）
2. 题量与档位：`qMax` = 最高档 = 题目数，档位严格递增，目录与题库档位一致
3. 题目结构：`id` 唯一、`dim` 存在、`k ∈ {1, -1}`、题干非空
4. 多档前缀均衡（第 3 节规则）
5. 计分模型所需字段齐全（第 5 节）
6. 内容禁词：默认拦截命理迷信类词汇，可追加自定义词表

---

## 8. 写题建议

- 用日常情境说话：「周末过完了，好像也没真正歇过来」比「我经常感到疲劳」更容易代入。
- 单题约 14–26 字，一题只问一件事，避免双重否定。
- 反向题写自然的反向行为，不要机械地在正向题前加「不」。
- 结果文案先肯定、再提醒、最后给一两条能马上做的小建议。
- 不做性别、地域、体型、收入等刻板印象；不涉及命理迷信类内容。
- 只提交 100% 原创题目，不要复制、爬取或翻译受版权保护的商业测评。
