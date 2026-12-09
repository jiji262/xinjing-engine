<div align="center">

<img src="frontend/seal.svg" width="68" alt="心镜印">

# 心镜 · XinJing Engine

**东方宋刻宣纸美学 · 零构建原生前端 + Python 3.12 纯标准库加固后端的轻量自测站引擎**

把一套题写成一个 JS 文件，就能得到分页作答、多档补测、SVG 图表结果页、PNG 长图导出和本地名片墙齐全的自测站。

<p>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-3f5f57?style=flat-square" alt="MIT License"></a>
  <img src="https://img.shields.io/badge/Frontend-Zero--Build%20Vanilla%20JS-1e2a24?style=flat-square&logo=javascript&logoColor=f7df1e" alt="Zero-Build Vanilla JS">
  <img src="https://img.shields.io/badge/Backend-Python%203.12%20Stdlib-466a78?style=flat-square&logo=python&logoColor=white" alt="Python 3.12 Stdlib">
  <a href="docker-compose.yml"><img src="https://img.shields.io/badge/Docker-Ready-2496ED?style=flat-square&logo=docker&logoColor=white" alt="Docker Ready"></a>
  <a href="https://github.com/josephzgray/xinjing-engine/actions/workflows/ci.yml"><img src="https://github.com/josephzgray/xinjing-engine/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="https://linux.do"><img src="https://img.shields.io/badge/LINUX%20DO-%E7%A4%BE%E5%8C%BA%E8%87%B4%E8%B0%A2-a8493b?style=flat-square" alt="LINUX DO 社区致谢"></a>
</p>

<p>
  <a href="#效果预览">效果预览</a> ·
  <a href="#核心特性">核心特性</a> ·
  <a href="#快速部署">快速部署</a> ·
  <a href="#编写题库">编写题库</a> ·
  <a href="#安全架构">安全架构</a> ·
  <a href="#致谢">致谢</a>
</p>

</div>

> [!NOTE]
> **在线演示站：[game.jzgaoblog.com](https://game.jzgaoblog.com/)**
>
> 演示站挂载的是作者个人维护的 **91 套私有题库**，这部分题目与文案不随本仓库分发。
> **本仓库 100% 开源全部前后端引擎代码、管理审核台、防刷 / 进站人机门架构与自动化校验工具，并内置 4 套完整可运行的原创示例题库**，没有任何闭源模块，克隆即可启动完整体验。

---

## 效果预览

> 以下截图均由仓库内置的 4 套示例题库在本地实测生成（Headless Edge，桌面 1440×900 @1.5x / 手机 375×812 @2x），赞赏页使用的是「示例赞赏码」占位图。

### 首页与选档

<table>
  <tr>
    <td width="60%" valign="top"><img src="docs/screenshots/01-home-desktop.png" alt="桌面首页"><br><sub><b>桌面首页</b> · 7:5 首屏 + 心镜图谱 + 今日一测 + 招牌横栏 + 分卷卡片</sub></td>
    <td width="40%" valign="top"><img src="docs/screenshots/02-home-mobile.png" alt="手机首页"><br><sub><b>手机首页</b> · 48px 书眉 + 紧凑图谱 + 五格朱砂底栏</sub></td>
  </tr>
  <tr>
    <td colspan="2" align="center"><img src="docs/screenshots/03-cover-desktop.png" width="78%" alt="多档封面与选档"><br><sub><b>多档封面</b> · 8 / 16 题双档选档，做完短档可直接接着补答</sub></td>
  </tr>
</table>

### 沉浸答题与结果可视化

<table>
  <tr>
    <td width="77%" valign="top"><img src="docs/screenshots/04-quiz-desktop.png" alt="桌面答题页"><br><sub><b>桌面答题</b> · 五级宋韵矿物色选项卡，键盘 1–5 直选</sub></td>
    <td width="23%" valign="top"><img src="docs/screenshots/05-quiz-mobile.png" alt="手机答题页"><br><sub><b>手机答题</b> · 作答时底栏自动收起</sub></td>
  </tr>
</table>

<table>
  <tr>
    <td width="28%" valign="top"><img src="docs/screenshots/06-result-desktop.png" alt="雷达图结果页"><br><sub><b>雷达图结果</b> · 印章、四维雷达、逐维深析、补测升级横幅、已公开评价</sub></td>
    <td width="32%" valign="top"><img src="docs/screenshots/07-result-coord-desktop.png" alt="二维坐标结果页"><br><sub><b>二维坐标结果</b> · 象限坐标图、属性卡、次近画像对比</sub></td>
    <td width="40%" valign="top"><img src="docs/screenshots/08-result-mobile.png" alt="手机结果页"><br><sub><b>手机结果</b> · 8 → 16 题补测后的前后差异对比，底栏名片角标已点亮</sub></td>
  </tr>
</table>

### 档案名片、说明与安全管理

<table>
  <tr>
    <td width="60%" valign="top"><img src="docs/screenshots/09-history-desktop.png" alt="我的名片"><br><sub><b>我的名片</b> · 已点亮 2 / 4，一键导出 PNG 名片</sub></td>
    <td width="40%" valign="top"><img src="docs/screenshots/10-about-desktop.png" alt="关于与隐私说明"><br><sub><b>关于与隐私</b> · 数据去向、补测规则、留言防刷说明</sub></td>
  </tr>
</table>

<table>
  <tr>
    <td width="19%" valign="top"><img src="docs/screenshots/11-support-mobile.png" alt="奉茶页（示例赞赏码）"><br><sub><b>奉茶页</b> · 示例占位码</sub></td>
    <td width="19%" valign="top"><img src="docs/screenshots/12-gate-mobile.png" alt="进站人机验证门"><br><sub><b>进站人机门</b> · 宋刻宣纸风</sub></td>
    <td width="62%" valign="top"><img src="docs/screenshots/13-admin-desktop.png" alt="独立审核台"><br><sub><b>独立审核台</b> · KPI、待审条目、私密反馈与高歧义题号排行</sub></td>
  </tr>
</table>

---

## 核心特性

| | 特性 | 说明 |
| :-: | --- | --- |
| 📜 | **零构建原生前端** | 纯 HTML / CSS / JavaScript，无 npm、无打包器；任意静态服务器（Nginx / Caddy / Pages）直接托管即可完整运行 |
| 🧮 | **13 种计分与图表模型** | 多维雷达、原型匹配、二维坐标、双面对照、十阶阶梯、四象限、九型、RIASEC、八维功能栈、四轴双极、心龄、分段标尺……结果页 SVG 实时绘制，Canvas 导出 2× 高清长图 |
| 🔁 | **多档续答与 Diff 对比** | 短档就是长档的前 N 题；做完 8 题可一键补到 16 题，已答自动保留，交卷后显示「本次与较短档的差异」 |
| 🔒 | **100% 本地算分 · 隐私隔离** | 作答与结果只存在浏览器；隐私分卷阅后即焚、不写 `localStorage`，服务端强制私密反馈、不打星、不展示赞赏引导 |
| 🗂️ | **名片墙与点亮图谱** | 每套测试取最新结果生成「心镜名片」，首页图谱按分卷点亮，支持导出 PNG |
| 🍵 | **免费声明与防骗提醒** | 首页首次进入弹出「免费声明 · 防骗提醒」，本机确认后不再打扰；奉茶文案与按钮随赞赏页开关自适应显隐，未开启赞赏时只保留免费与防骗说明 |
| 🛡️ | **生产级加固后端** | Python 3.12 标准库 + SQLite WAL；有界线程池 + 503 背压、Turnstile 事务外校验、原子滚动限流、50 MB 磁盘熔断、先审后显 |
| 🕸️ | **题库防爬加固** | nginx 对 `/data/`、`/engine/` 设秒级 + 分钟级双桶限流（真人作答无感，脚本批量遍历依次 429），并下发 `Cache-Control: private, no-store` 禁止 CDN 边缘与浏览器缓存、`X-Robots-Tag` 拒绝搜索引擎与 AI 收录 |
| 🚪 | **可选进站人机门** | nginx `auth_request` + Turnstile，通过后签发与 /24 子网绑定的 HMAC Cookie |
| 🧑‍⚖️ | **独立审核台** | 单文件 `admin/admin.html`：KPI、待审 / 已公开 / 私密筛选、作者回复、高歧义题号排行，零 `innerHTML` 渲染 |
| ✅ | **自动化校验** | `validate-bank.mjs` 校验注册一致性、档位前缀均衡与计分字段；`check-css.mjs`、`test_api.py` 与 GitHub CI 同步把关 |

### 架构一览

```mermaid
flowchart LR
  subgraph Browser["访客浏览器 · 100% 本地算分"]
    direction TB
    UI["index.html + app.js<br/>路由 · 首页图谱 · 名片墙"]
    ENG["engine.js<br/>13 种计分 · 多档补测"]
    CH["charts.js<br/>SVG 图表 · Canvas 长图"]
    BANK["data/*.js<br/>题库按需懒加载"]
    LS[("localStorage<br/>草稿 · 历史 · 名片")]
    UI --> ENG --> CH
    UI -. 按需加载 .-> BANK
    ENG <--> LS
  end

  subgraph Proxy["Nginx · 静态托管 + 反代"]
    direction TB
    GATE["/_gate 进站人机门<br/>auth_request（可选）"]
    API["/_api/* 限流 · Origin 校验"]
  end

  subgraph Backend["backend/app.py · Python 3.12 标准库"]
    direction TB
    POOL["有界线程池 · 503 背压"]
    TS["Turnstile 校验<br/>（事务外 · 信号量）"]
    DB[("SQLite WAL<br/>先审后显")]
    POOL --> TS --> DB
  end

  CF["Cloudflare Turnstile<br/>（可选）"]
  ADMIN["admin/admin.html<br/>内网 / SSH 隧道"]

  Browser -- "HTTPS" --> Proxy
  GATE --> POOL
  API --> POOL
  TS -.-> CF
  ADMIN -- "X-Game-Admin-Token" --> POOL
```

### 13 种内置计分与图表模型速查

| 模型 `scoring` | 结果图表 | 适合的题型 | 内置示例 |
| --- | --- | --- | --- |
| `dimensions_radar` | 多维雷达图 + 排序条 + 逐维深析 | 多维倾向，取最高维出画像 | `demo-rhythm` |
| `archetype_match` | 雷达 + 原型轮廓叠加 · Top 3 契合度 | 多维向量匹配最近原型 | `demo-spark` |
| `coord_map` | 二维坐标星图 · 象限 + 次近画像 | 两条轴定位最近画像 | `demo-tea` |
| `clinical_sum` | 标准分段标尺 · 逐项温和回顾 | 固定题量总分分段（隐私自查） | `demo-calm` |
| `index_radar` | 分段标尺 + 雷达 | 多维平均成综合指数 | — |
| `level10` | 十阶等级阶梯 | 综合指数映射 Lv.1–Lv.10 | — |
| `dual_compare` | 双面对照图 | 左右两组维度对照 | — |
| `quadrant2d` | 四象限坐标 | 两轴高低切出四象限 | — |
| `enneagram` | 九型环 + 侧翼 + 雷达 | 九点环形类型 | — |
| `holland` | RIASEC 职业码 | 六维兴趣取前三字母 | — |
| `jung8` | 八维功能栈拟合 | 八种功能拟合 16 型功能栈 | — |
| `bipolar_16` | 四轴双极倾向条 | 四条两极轴拼出 4 字母代码 | — |
| `mental_age` | 五维心龄双极 | 两极轴总倾向映射为年龄 | — |

每种模型需要的字段见 [docs/AUTHORING.md](docs/AUTHORING.md) 第 5 节。

---

## 快速部署

**5 分钟快速启动**：三种方式任选，全程无需 `npm install` 或 `pip install`。

### 方式一：纯静态零依赖体验

```bash
git clone https://github.com/josephzgray/xinjing-engine.git && cd xinjing-engine
python3 -m http.server 8080 -d frontend
# 打开 http://127.0.0.1:8080/
```

4 套示例题库、多档补测、结果长图与名片墙全部可用；没有后端时反馈区会自动安静退化为只读，不报错。

### 方式二：本地开发联调（前端 + 反馈后端）

```bash
# 终端 1：后端（dev 模式下可本地模拟人机验证）
GAME_ENV=dev DEV_ALLOW_NO_TURNSTILE=1 GAME_API_BIND=127.0.0.1 \
GAME_DB_PATH=./data/dev.db GAME_HMAC_SECRET_PATH=./data/.hmac_secret \
GAME_ADMIN_TOKEN=local-dev-admin-token-change-me python3 backend/app.py

# 终端 2：零依赖开发服务器（静态托管 + 反代 /_api、/_gate、/_game_admin）
node scripts/dev-server.mjs
# 站点：http://127.0.0.1:8080/    审核台：http://127.0.0.1:8080/admin/admin.html
```

可选环境变量：`DONATE_DIR=./donate` 托管本地赞赏码；`DEV_GATE=1`（配合后端 `GATE_ENABLED=1`）模拟进站人机门。

### 方式三：Docker Compose + Nginx 生产部署

```bash
cp .env.example .env
# 编辑 .env：GAME_ADMIN_TOKEN（openssl rand -hex 32）、TURNSTILE_SITE_KEY / SECRET_KEY / HOSTNAMES
mkdir -p data donate
cp backend/blocked-words.example.txt data/blocked-words.txt
sudo chown -R 1001:1001 data
docker compose up -d          # web 仅绑定 127.0.0.1:8080，建议再由外层 HTTPS 反代暴露
```

| 可选能力 | 开启方式 |
| --- | --- |
| **公开评价提交** | 在 `.env` 填写 Cloudflare Turnstile 密钥；未配置时写入接口 fail-closed，评论区只读 |
| **进站人机门** | `.env` 设 `GATE_ENABLED=1`，并在 `nginx/default.conf.example` 中取消 `location = /` 与 `/data/` 里 `auth_request` 两行注释 |
| **奉茶赞赏页** | `.env` 设 `DONATE_ENABLED=auto`，把**你自己的**收款码命名为 `wechat.png` / `alipay.png` 放进服务器 `donate/`（已被 `.gitignore` 忽略，切勿提交） |
| **独立审核台** | 公开域名对 `/_game_admin/` 一律 404；请经内网、SSH 隧道或受保护的管理域名访问 `admin/admin.html`，令牌只存当前标签页 |

---

## 编写题库

一套题 = 一个 `frontend/data/<id>.js` + 目录里一行注册（+ 使用评价后端时 `backend/tests-meta.json` 一行白名单）。

```js
window.XinjingBanks['my-test'] = {
  id: 'my-test', title: '我的测试', stamp: '我的',
  scoring: 'dimensions_radar', scaleType: 'likert5', pageSize: 8,
  tiers: [{ count: 8, name: '速测' }, { count: 16, name: '完整版' }],   // 短档 = 长档前 8 题
  dimensions: [{ key: 'A', name: '好奇探索', highDesc: '…', lowDesc: '…' } /* … */],
  questions: [
    { id: 1, dim: 'A', k: 1,  text: '路过一家没去过的小店，我会想进去看看。' },
    { id: 2, dim: 'B', k: -1, text: '我的桌面和背包常常有点乱。' },
    // …
  ],
};
```

```bash
node scripts/validate-bank.mjs --strict   # 注册一致性 · 档位前缀均衡 · 计分字段 · 内容禁词
```

完整字段、13 种模型的必填项、隐私分卷与写题建议见 **[docs/AUTHORING.md](docs/AUTHORING.md)**；4 套 `frontend/data/demo-*.js` 可以直接复制当模板。

---

## 目录结构

```text
xinjing-engine/
├── frontend/                  # 纯静态前端（零构建，直接托管）
│   ├── index.html · style.css · fonts.css · seal.svg
│   ├── catalog.js             # 分卷与测试目录（4 卷 4 套示例）
│   ├── engine.js              # 通用分叶引擎：13 种计分模型 + 多档补测 + 差异对比
│   ├── charts.js              # SVG 图表与 2× PNG 长图 / 名片导出
│   ├── feedback.js            # 体验反馈、Turnstile 懒加载、本机待审回显、奉茶软卡
│   ├── app.js                 # 路由、首页图谱、名片墙、说明与奉茶页
│   ├── engine/mbti.js         # 可选的独立四轴引擎（自备题库 engine/mbti-data.js）
│   ├── data/demo-*.js         # 4 套原创示例题库（MIT）
│   └── fonts/                 # 霞鹜文楷 / 马善政 / 缝合像素 woff2 分片（SIL OFL 1.1）
├── backend/
│   ├── app.py                 # Python 3.12 标准库反馈 / 审核 / 进站门后端
│   ├── tests-meta.json        # 可提交评价的测试白名单
│   ├── test_api.py            # 集成、并发与安全测试
│   └── blocked-words.example.txt
├── admin/admin.html           # 独立审核台（单文件）
├── scripts/
│   ├── dev-server.mjs         # 零依赖本地开发服务器（静态 + 反代）
│   ├── validate-bank.mjs      # 题库校验器
│   └── check-css.mjs          # 样式括号成对检查
├── nginx/default.conf.example # 限流、Origin 校验、CSP、auth_request 示例
├── docs/                      # AUTHORING.md 与截图
├── docker-compose.yml · .env.example
└── LICENSE · NOTICE.md · SECURITY.md · CONTRIBUTING.md · CHANGELOG.md
```

---

## 安全架构

**安全与隐私边界**一览（完整说明与漏洞报告方式见 **[SECURITY.md](SECURITY.md)**）：

- **数据不出浏览器**：计分在本地完成，作答与结果只存 `localStorage`；除非访客主动提交评价，否则不发送任何作答数据。
- **隐私分卷隔离**：`wellbeing` 测试阅后即焚；服务端强制 `is_private=1`、`rating=NULL`、`result_code=''`，审核通过后也永不出现在公开接口。
- **写入 fail-closed**：生产环境未配置 Turnstile 密钥时评价写入一律 `503`；`DEV_ALLOW_NO_TURNSTILE` 仅在 `GAME_ENV=dev` 生效。
- **有界并发与熔断**：16 线程 + 48 队列（满载 503）、Turnstile 信号量 6 且在 SQLite 事务外调用、`BEGIN IMMEDIATE` 原子配额、50 MB 磁盘熔断。
- **题库防爬**：题库与引擎文件只放行小写 ID 白名单路径，`xj_bank`（2 r/s）+ `xj_bank_min`（30 r/min）双桶限流，响应一律 `private, no-store`，不会被 CDN 边缘节点缓存后绕过限流。
- **反垃圾**：蜜罐字段、NFKC + 零宽清洗、引流正则、可热更新禁词表、24h 正文去重；公开均分需满 30 条已审评分。
- **不存 IP**：`reviews` 表不存 IP 或 IP 哈希；限流用 HMAC 桶 48 小时自动清理。
- **容器加固**：非 root（1001）、只读根文件系统、`cap_drop: ALL`、`no-new-privileges`、内存 / PID 上限。
- **XSS 红线**：所有题库与用户文本经 `textContent` / DOM API 渲染；进站门带 nonce CSP。

---

## 参与贡献

欢迎修错字、补原创示例题库、加固安全或改进交互。提交前请阅读 **[CONTRIBUTING.md](CONTRIBUTING.md)**，并在本地跑一遍：

```bash
node scripts/check-css.mjs && node scripts/validate-bank.mjs --strict
python3 -B backend/test_api.py
```

本项目坚持零构建、零运行时依赖，请不要引入 npm 包、打包器或 pip 依赖。

---

## 致谢

- **[LINUX DO](https://linux.do)** —— 真诚、友善、团结、专业的中文开发者社区。部署、安全加固和不少交互细节，都是在佬友们的讨论里学到、又在这里反复打磨的，谢谢大家。
- **[霞鹜文楷 屏幕阅读版 · LXGW WenKai Screen](https://github.com/lxgw/LxgwWenKai-Screen)** —— 全站正文字体，按 [SIL Open Font License 1.1](frontend/fonts/wenkai/OFL.txt) 再分发（仅做 Web 子集切分）。同样感谢马善政毛笔楷书与缝合像素字体，详见 [NOTICE.md](NOTICE.md)。
- **Cloudflare Turnstile** —— 可选的无感人机验证。

---

## License

代码与 4 套示例题库以 **[MIT License](LICENSE)** 开源；字体遵循 SIL OFL 1.1；第三方声明见 [NOTICE.md](NOTICE.md)。

示例题库仅供体验引擎功能与自我观察，不构成任何心理、医疗或职业建议。

<div align="center"><sub>心镜 · 照见自己，也照见日常。</sub></div>
