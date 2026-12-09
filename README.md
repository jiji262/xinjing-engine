<div align="center">

<img src="frontend/seal.svg" width="68" alt="心镜印">

# 心镜 · XinJing Engine

**开箱即用的性格与趣味自测站开源引擎**

写一个题库文件就能搭好自己的测试站：好看的宣纸排版、自动算分画图、短版续答不重做、一键存长图，还自带防刷和防爬虫保护。

<p>
  <b>简体中文</b> · <a href="README.en.md">English</a>
</p>

<p>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-3f5f57?style=flat-square" alt="MIT License"></a>
  <a href="https://github.com/josephzgray/xinjing-engine/actions/workflows/ci.yml"><img src="https://github.com/josephzgray/xinjing-engine/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <img src="https://img.shields.io/badge/Frontend-Zero--Build%20Vanilla%20JS-1e2a24?style=flat-square&logo=javascript&logoColor=f7df1e" alt="Zero-Build Vanilla JS">
  <img src="https://img.shields.io/badge/Backend-Python%203.12%20Stdlib-466a78?style=flat-square&logo=python&logoColor=white" alt="Python 3.12 Stdlib">
  <a href="docker-compose.yml"><img src="https://img.shields.io/badge/Docker-Ready-2496ED?style=flat-square&logo=docker&logoColor=white" alt="Docker Ready"></a>
  <a href="https://linux.do"><img src="https://img.shields.io/badge/LINUX%20DO-%E7%A4%BE%E5%8C%BA%E8%87%B4%E8%B0%A2-a8493b?style=flat-square" alt="LINUX DO 社区致谢"></a>
</p>

<p>
  <a href="#效果预览">效果预览</a> ·
  <a href="#它能做什么">它能做什么</a> ·
  <a href="#5-分钟跑起来">5 分钟跑起来</a> ·
  <a href="#怎么写自己的题库">写自己的题库</a> ·
  <a href="#防刷防爬与隐私保护">安全与隐私</a> ·
  <a href="#友链">友链</a> ·
  <a href="#贡献者与致谢">贡献者与致谢</a>
</p>

</div>

> [!NOTE]
> **在线体验站：[game.jzgaoblog.com](https://game.jzgaoblog.com/)**
>
> 线上体验站挂载了作者个人维护的 **91 套私有题库**（这部分题目文案不随仓库公开）。
> **本仓库完整开源 100% 的前后端引擎代码、独立审核台、防刷/防爬虫配置和题库校验工具，并自带 4 套完整可跑的原创示例题库**——没有隐藏代码，下载就能直接运行。

---

## 一句话看懂它是什么

如果你想自己搭一个类似 **MBTI、性格测试、趣味人设测验** 的网站，往往要自己写分页答题、算分逻辑、雷达/坐标图表、手机端适配、保存分享长图，还要操心被人恶意刷评论或爬题库。

**心镜引擎（XinJing Engine）**把这些全都做好了：

- **不用学前端框架**：纯 HTML / CSS / JS，不需要装 `node_modules` 或打包编译，扔进任意静态空间或 GitHub Pages 就能直接打开。
- **写题就像填清单**：照着示例写一个 `.js` 题库文件，就能直接复用 13 套现成的计分和画图模板。
- **保护访客隐私**：不用登录，算分全在访客自己的浏览器里完成，答案不会传到你的服务器。
- **上线不怕被刷被爬**：可选开启轻量 Python 后端（零第三方 pip 包），自带评价审核台、限流防刷、Cloudflare Turnstile 进站人机验证门与题库防爬配置。

---

## 效果预览

> 以下全部页面均使用仓库自带的 4 套示例题库实测截取（桌面 `1440×900` / 手机 `375×812`），奉茶页展示的是程序生成的示例占位二维码。

### 首页与选档

<table>
  <tr>
    <td width="60%" valign="top"><img src="docs/screenshots/01-home-desktop.png" alt="桌面首页"><br><sub><b>桌面首页</b> · 首页图谱点亮进度 + 今日推荐 + 招牌横栏 + 分卷书目</sub></td>
    <td width="40%" valign="top"><img src="docs/screenshots/02-home-mobile.png" alt="手机首页"><br><sub><b>手机首页</b> · 无需翻汉堡菜单，底部五格常驻导航一触直达</sub></td>
  </tr>
  <tr>
    <td colspan="2" align="center"><img src="docs/screenshots/03-cover-desktop.png" width="78%" alt="多档封面与选档"><br><sub><b>多档题量选择</b> · 可先测短版快速看方向，有兴趣再接着补测更准的版本</sub></td>
  </tr>
</table>

### 沉浸答题与结果长图

<table>
  <tr>
    <td width="77%" valign="top"><img src="docs/screenshots/04-quiz-desktop.png" alt="桌面答题页"><br><sub><b>桌面答题</b> · 暖色宣纸米笺卡 + 五级柔和矿物色按钮，支持键盘 1–5 快选</sub></td>
    <td width="23%" valign="top"><img src="docs/screenshots/05-quiz-mobile.png" alt="手机答题页"><br><sub><b>手机答题</b> · 进入作答后自动收起底栏，单手点选更专注</sub></td>
  </tr>
</table>

<table>
  <tr>
    <td width="28%" valign="top"><img src="docs/screenshots/06-result-desktop.png" alt="雷达图结果页"><br><sub><b>雷达图结果页</b> · 自动画图 + 逐维深度解读 + 一键补测 + 访客评价区</sub></td>
    <td width="32%" valign="top"><img src="docs/screenshots/07-result-coord-desktop.png" alt="二维坐标结果页"><br><sub><b>二维坐标结果页</b> · 象限坐标定位 + 属性标签 + 近似画像对比</sub></td>
    <td width="40%" valign="top"><img src="docs/screenshots/08-result-mobile.png" alt="手机结果页"><br><sub><b>补测对比（手机端）</b> · 8 题补到 16 题后自动展示前后变化，底栏角标同步点亮</sub></td>
  </tr>
</table>

### 个人名片、说明页与安全审核台

<table>
  <tr>
    <td width="60%" valign="top"><img src="docs/screenshots/09-history-desktop.png" alt="我的名片"><br><sub><b>我的名片墙</b> · 自动汇总每套最新结果，一键生成分享名片图片</sub></td>
    <td width="40%" valign="top"><img src="docs/screenshots/10-about-desktop.png" alt="关于与隐私说明"><br><sub><b>说明与隐私页</b> · 透明说明数据去向、补测方式与求助热线</sub></td>
  </tr>
</table>

<table>
  <tr>
    <td width="19%" valign="top"><img src="docs/screenshots/11-support-mobile.png" alt="奉茶页（示例赞赏码）"><br><sub><b>可选奉茶页</b> · 放图即显</sub></td>
    <td width="19%" valign="top"><img src="docs/screenshots/12-gate-mobile.png" alt="进站人机验证门"><br><sub><b>进站人机门</b> · 防批量爬题</sub></td>
    <td width="62%" valign="top"><img src="docs/screenshots/13-admin-desktop.png" alt="独立审核台"><br><sub><b>独立反馈审核台</b> · 待审队列、私密留言隔离、难答题号排行榜</sub></td>
  </tr>
</table>

---

## 它能做什么

| | 核心能力 | 通俗说明 |
| :-: | --- | --- |
| 📜 | **零构建，直接托管** | 纯原生 HTML / CSS / JS，没有复杂构建流程；本地双开或扔进 Nginx / Caddy / Cloudflare Pages 就能跑 |
| 🎨 | **东方宣纸排版美学** | 暖象牙宣纸底纹、朱砂方印、霞鹜文楷阅读字体；电脑端与手机端配色统一，强制亮色防系统深色模式发灰 |
| 🧮 | **内置 13 种计分与画图引擎** | 雷达图、原型匹配、二维坐标、双面对照、十阶等级、四象限、九型、霍兰德、八维功能栈等开箱即用，支持一键导出 2× 高清 PNG 长图 |
| 🔁 | **先测短版，喜欢再续答** | 短版题目直接嵌套在长版前面；做完短版不满意精度，点「接着补答」会自动保留已选答案，交卷后还会告诉你前后变化 |
| 🔒 | **答案不上传，隐私分卷阅后即焚** | 全部算分在浏览器本地完成；心理/状态自查类测试默认不写本地存储，留言强制仅作者可见、不打星、不展示打赏 |
| 🛡️ | **防骗提醒 + 防刷 + 防爬虫** | 首页首次进入自带「免费声明 · 防骗提醒」弹窗（自适应是否放了赞赏码）；可选开启 Turnstile 进站门与题库限流防爬 |
| 🧑‍⚖️ | **自带轻量后端与单文件审核台** | 后端仅用 Python 3.12 标准库 + SQLite，零 pip 依赖；评价「先审后显」，还能统计访客标记最多的「难答题号」帮你改题 |
| ✅ | **写题自动质检** | 自带 `validate-bank.mjs`，写完新题库跑一条命令，自动检查题量、维度是否漏配、短长档是否均衡 |

### 系统怎么协同工作

```mermaid
flowchart LR
  subgraph Browser["访客浏览器（100% 本地算分）"]
    direction TB
    UI["首页 · 路由 · 名片墙"]
    ENG["通用答题与 13 种计分引擎"]
    CH["SVG 图表 · PNG 长图导出"]
    BANK["data/*.js 题库按需加载"]
    LS[("localStorage 本地草稿与记录")]
    UI --> ENG --> CH
    UI -. 按需加载 .-> BANK
    ENG <--> LS
  end

  subgraph Proxy["Nginx（静态托管 + 安全网关）"]
    direction TB
    GATE["/_gate 进站人机门（可选）"]
    API["/_api/* 限流与来源校验"]
  end

  subgraph Backend["backend/app.py（Python 3.12 标准库）"]
    direction TB
    POOL["并发保护 + 频率限流"]
    TS["Turnstile 人机校验"]
    DB[("SQLite 数据库（先审后显）")]
    POOL --> TS --> DB
  end

  CF["Cloudflare Turnstile（可选）"]
  ADMIN["admin/admin.html 独立审核台"]

  Browser -- "HTTPS" --> Proxy
  GATE --> POOL
  API --> POOL
  TS -.-> CF
  ADMIN -- "管理令牌（内网访问）" --> POOL
```

### 内置的 13 种计分与图表模板

| 模板标识 `scoring` | 结果页展示效果 | 适合做什么题 | 自带示例 |
| --- | --- | --- | --- |
| `dimensions_radar` | 多维雷达图 + 排行条 + 逐维深析 | 多维度性格/习惯测试，按最高维给画像 | `demo-rhythm` |
| `archetype_match` | 雷达图叠加标准轮廓 + Top 3 契合度 | 把用户维度匹配到最像的角色/风格 | `demo-spark` |
| `coord_map` | 二维坐标图 + 象限 + 次近画像 | 两条轴定位最像的饮品、香调、城市等 | `demo-tea` |
| `clinical_sum` | 温和分段标尺 + 逐题回顾 | 固定题量总分自查（支持阅后即焚） | `demo-calm` |
| `index_radar` | 综合指数条 + 多维雷达 | 综合打分类自测（如专注度、抗压度） | — |
| `level10` | Lv.1–Lv.10 十阶阶梯 | 趣味等级制测试 | — |
| `dual_compare` | 左右双面对照图 | 正反两组特质对比 | — |
| `quadrant2d` | 四象限分布图 | 两轴高低划出四种类型（如依恋类型） | — |
| `enneagram` | 九型环 + 侧翼 + 雷达 | 九点环形性格分类 | — |
| `holland` | RIASEC 三字母代码 | 职业兴趣六维测试 | — |
| `jung8` | 八维功能排序拟合 | 认知功能栈与十六型映射 | — |
| `bipolar_16` | 四轴双向倾向条 | 四组对立维度拼出 4 字母代码 | — |
| `mental_age` | 五维心龄双极图 | 倾向分映射为趣味心理年龄 | — |

每种模板怎么填字段，详见 **[题库编写指南 docs/AUTHORING.md](docs/AUTHORING.md)**。

---

## 5 分钟跑起来

三种部署方式任选，全程无需 `npm install` 或 `pip install`：

### 方式一：纯静态体验（最快，10 秒打开）

```bash
git clone https://github.com/josephzgray/xinjing-engine.git
cd xinjing-engine
python3 -m http.server 8080 -d frontend
# 浏览器打开 http://127.0.0.1:8080/
```

4 套示例题库、多档补测、长图保存与名片墙全部开箱可用；没启后端时，评论区会自动静默隐藏提交框，不报错。

### 方式二：本地完整联调（前端 + 评价后端 + 审核台）

```bash
# 终端 1：启动后端（dev 模式允许本地跳过 Turnstile 方便调试）
GAME_ENV=dev DEV_ALLOW_NO_TURNSTILE=1 GAME_API_BIND=127.0.0.1 \
GAME_DB_PATH=./data/dev.db GAME_HMAC_SECRET_PATH=./data/.hmac_secret \
GAME_ADMIN_TOKEN=local-dev-admin-token-change-me python3 backend/app.py

# 终端 2：启动零依赖本地开发服务器
node scripts/dev-server.mjs
# 访问站点：http://127.0.0.1:8080/
# 访问审核台：http://127.0.0.1:8080/admin/admin.html
```

### 方式三：Docker Compose 生产上线

```bash
cp .env.example .env
# 编辑 .env：填写 GAME_ADMIN_TOKEN（用 openssl rand -hex 32 生成）与 Turnstile 密钥
mkdir -p data donate
cp backend/blocked-words.example.txt data/blocked-words.txt
sudo chown -R 1001:1001 data
docker compose up -d
```

| 可选扩展 | 怎么开启 |
| --- | --- |
| **开放用户留言评价** | 在 `.env` 填入 Cloudflare Turnstile 密钥；没填时生产环境自动禁止写入，防刷屏 |
| **进站前人机验证门** | `.env` 设 `GATE_ENABLED=1`，并取消 `nginx/default.conf.example` 中 `auth_request` 注释 |
| **开启「奉茶」打赏页** | 把你自己的收款码命名为 `wechat.png` 或 `alipay.png` 放进服务器 `donate/` 即可自动显示（已被 `.gitignore` 忽略，不会被提交） |
| **登录审核台** | 公网域名会屏蔽 `/_game_admin/`；建议通过内网或 SSH 隧道打开 `admin/admin.html` 审核评论 |

---

## 怎么写自己的题库

添加一套新测试只需要两步：在 `frontend/data/` 新建一个 JS 文件，再在 `frontend/catalog.js` 加一行目录信息（开启评价后端时在 `backend/tests-meta.json` 加一行即可）。

```js
window.XinjingBanks['my-test'] = {
  id: 'my-test', title: '我的测试', stamp: '我的',
  scoring: 'dimensions_radar', scaleType: 'likert5', pageSize: 8,
  tiers: [{ count: 8, name: '速测' }, { count: 16, name: '完整版' }], // 短档 = 长档前 8 题
  dimensions: [{ key: 'A', name: '好奇探索', highDesc: '…', lowDesc: '…' } /* … */],
  questions: [
    { id: 1, dim: 'A', k: 1,  text: '路过一家没去过的小店，我会想进去看看。' },
    { id: 2, dim: 'B', k: -1, text: '我的桌面和背包常常有点乱。' },
  ],
};
```

写完后跑一行自带校验器，自动帮你查错：

```bash
node scripts/validate-bank.mjs --strict
```

详细教程与示例模板见 **[docs/AUTHORING.md](docs/AUTHORING.md)**，也可以直接复制 `frontend/data/demo-*.js` 改写。

---

## 目录结构

```text
xinjing-engine/
├── frontend/                  # 纯静态前端（零构建，直接托管）
│   ├── index.html · style.css · fonts.css · seal.svg
│   ├── catalog.js             # 分卷与测试目录（4 卷 4 套示例）
│   ├── engine.js              # 通用答题引擎：13 种计分 + 多档补测 + 差异对比
│   ├── charts.js              # SVG 实时绘图 + 2× PNG 长图 / 名片导出
│   ├── feedback.js            # 评价反馈、Turnstile 按需加载、奉茶软卡
│   ├── app.js                 # 路由、首页图谱、免费防骗声明弹窗、名片墙与说明页
│   ├── engine/mbti.js         # 可选的独立四轴引擎（需自备 mbti-data.js）
│   ├── data/demo-*.js         # 4 套原创开源示例题库（MIT）
│   └── fonts/                 # 霞鹜文楷等 Web 字体分片（SIL OFL 1.1）
├── backend/
│   ├── app.py                 # Python 3.12 纯标准库后端（评价 / 审核 / 进站门）
│   ├── tests-meta.json        # 允许提交评价的测试白名单
│   ├── test_api.py            # 自动化集成、并发与安全测试
│   └── blocked-words.example.txt
├── admin/admin.html           # 独立反馈审核台（单文件）
├── scripts/                   # 本地开发服 dev-server / 题库校验 / CSS 检查
├── nginx/default.conf.example # 限流、来源校验、CSP、恶意爬虫与防爬示例配置
├── docs/                      # 题库编写指南 AUTHORING.md 与全套页面截图
├── docker-compose.yml · .env.example
└── LICENSE · NOTICE.md · SECURITY.md · CONTRIBUTING.md · CHANGELOG.md
```

---

## 防刷、防爬与隐私保护

完整安全设计与漏洞私报方式见 **[SECURITY.md](SECURITY.md)**，核心防护包括：

- **答案不出浏览器**：算分和记录全部留在访客本地；隐私自查类测试阅后即焚，留言强制私密且永不公开。
- **防批量爬题库**：`nginx/default.conf.example` 提供恶意/AI 爬虫拦截、题库两级频率限流、`private, no-store` 禁止 CDN 边缘缓存与可选 `auth_request` 进站门禁。
- **防恶意刷评**：生产环境未配 Turnstile 自动关闭写入（fail-closed）；内置蜜罐、零宽字符清洗、引流正则、热更新禁词表、滚动限流与 50 MB 磁盘熔断；评论表不存访客 IP。
- **防 XSS 与容器加固**：前端与审核台杜绝动态 `innerHTML` 拼接；Docker 容器默认非 root、只读根文件系统并限制内存与进程数。

---

## 参与贡献

欢迎修错字、补充原创示例题库、改进交互或一起加固安全。提交 PR 前请先阅读 **[CONTRIBUTING.md](CONTRIBUTING.md)** 并本地跑通校验：

```bash
node scripts/check-css.mjs && node scripts/validate-bank.mjs --strict
python3 -B backend/test_api.py
```

本项目坚持**零构建、零运行时第三方依赖**，请不要引入 npm 依赖包、前端打包器或第三方 pip 库。

---

## 友链

| 社区 / 站点 | 简介 | 链接 |
| --- | --- | --- |
| **[LINUX DO](https://linux.do)** | 新的理想型社区 —— 真诚、友善、团结、专业，共建你我引以为荣之社区 | https://linux.do |

---

## 贡献者与致谢

### AI 协作贡献者

本项目由人类作者发起、定调与把关，并与以下 AI 伙伴深度协作打磨完成：

- **Gemini（Google / Antigravity）** —— 系统架构统筹、全流程代码与安全反爬评审、线上实弹验收、多语言文档打磨
- **Claude（Anthropic · Opus 5.5 & Fable 5.2）** —— 东方宋刻宣纸视觉与交互重构、前端通用化改造、安全加固落地与 E2E 自动化测试编写
- **GPT（OpenAI · GPT-6 Astra）** —— 题库与计分架构多模型评审、后端高并发与反滥用红队推演

### 社区与开源项目致谢

- **[LINUX DO](https://linux.do)** —— 真诚、友善、团结、专业的中文开发者社区。项目的部署方案、安全加固和许多体验细节，都离不开佬友们的讨论与启发，由衷感谢！
- **[霞鹜文楷 屏幕阅读版 · LXGW WenKai Screen](https://github.com/lxgw/LxgwWenKai-Screen)** —— 全站阅读正文字体，遵循 [SIL Open Font License 1.1](frontend/fonts/wenkai/OFL.txt) 分发；同时感谢马善政毛笔楷书与缝合像素字体，详见 [NOTICE.md](NOTICE.md)。
- **Cloudflare Turnstile** —— 可选的无感人机验证能力。

---

## License

全部引擎代码与 4 套示例题库均采用 **[MIT License](LICENSE)** 开源；内置 Web 字体遵循 SIL OFL 1.1；第三方声明见 [NOTICE.md](NOTICE.md)。

示例题库仅用于演示引擎能力与日常自我观察，不构成任何专业心理、医疗或职业建议。

<div align="center"><sub>心镜 · 照见自己，也照见日常。</sub></div>
