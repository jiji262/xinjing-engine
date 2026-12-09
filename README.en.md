<div align="center">

<img src="frontend/seal.svg" width="68" alt="XinJing Seal">

# XinJing Engine (心镜)

**A self-hosted, zero-build personality & fun quiz site engine**

Write a single JS question bank and get an editorial xuan-paper quiz site with 13 scoring models, multi-tier resume upgrades, instant SVG charts, 2× PNG poster exports, and production anti-spam / anti-scraping protection.

<p>
  <a href="README.md">简体中文</a> · <b>English</b>
</p>

<p>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-3f5f57?style=flat-square" alt="MIT License"></a>
  <a href="https://github.com/josephzgray/xinjing-engine/actions/workflows/ci.yml"><img src="https://github.com/josephzgray/xinjing-engine/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <img src="https://img.shields.io/badge/Frontend-Zero--Build%20Vanilla%20JS-1e2a24?style=flat-square&logo=javascript&logoColor=f7df1e" alt="Zero-Build Vanilla JS">
  <img src="https://img.shields.io/badge/Backend-Python%203.12%20Stdlib-466a78?style=flat-square&logo=python&logoColor=white" alt="Python 3.12 Stdlib">
  <a href="docker-compose.yml"><img src="https://img.shields.io/badge/Docker-Ready-2496ED?style=flat-square&logo=docker&logoColor=white" alt="Docker Ready"></a>
  <a href="https://linux.do"><img src="https://img.shields.io/badge/LINUX%20DO-Community-a8493b?style=flat-square" alt="LINUX DO Community"></a>
</p>

<p>
  <a href="#screenshots">Screenshots</a> ·
  <a href="#what-it-does">What It Does</a> ·
  <a href="#quick-start">Quick Start</a> ·
  <a href="#authoring-your-own-tests">Authoring Tests</a> ·
  <a href="#security--privacy">Security &amp; Privacy</a> ·
  <a href="#friendly-links">Friendly Links</a> ·
  <a href="#contributors--acknowledgments">Contributors &amp; Acknowledgments</a>
</p>

</div>

> [!NOTE]
> **Live Demo: [game.jzgaoblog.com](https://game.jzgaoblog.com/)**
>
> The live demo serves the author's personal collection of **91 private test banks** (those question texts are not redistributed here).
> **This repository is 100% open-source** — containing the complete frontend engine, hardened backend, standalone moderation console, anti-scraping Nginx config, bank validator, and **4 original runnable demo banks** so you can clone and run the full experience immediately with zero closed-source parts.

---

## Why XinJing Engine?

Building a polished personality or fun quiz site (like MBTI, trait radars, or aesthetic archetype tests) usually means reinventing pagination, scoring math, SVG/Canvas result cards, mobile ergonomics, and abuse/scraping protection.

**XinJing Engine** gives you all of it out of the box:

- **Zero build, zero runtime dependencies**: Pure HTML / CSS / JavaScript on the frontend (no `npm install`, no bundler) and pure Python 3.12 standard library + SQLite on the optional backend (no `pip install`).
- **One JS file = one complete test**: Plug in your questions and reuse 13 built-in scoring and visualization models.
- **Local-first privacy**: No login required. All scoring runs in the visitor's browser; answers never leave their device unless they choose to submit an optional review.
- **Production-ready defense**: Optional Cloudflare Turnstile pre-entry gate, two-tier bank rate limiting, bot/scraper blocking, pre-moderated reviews, and a single-file admin console.

---

## Screenshots

> Captured directly from the 4 bundled open-source demo banks (Desktop `1440×900` / Mobile `375×812`). The optional donation page uses a generated sample placeholder QR code.

### Home & Multi-Tier Cover

<table>
  <tr>
    <td width="60%" valign="top"><img src="docs/screenshots/01-home-desktop.png" alt="Desktop Home"><br><sub><b>Desktop Home</b> · Interactive progress atlas, daily pick, featured banner &amp; volume shelf</sub></td>
    <td width="40%" valign="top"><img src="docs/screenshots/02-home-mobile.png" alt="Mobile Home"><br><sub><b>Mobile Home</b> · Zero-hamburger 5-slot bottom dock for one-thumb navigation</sub></td>
  </tr>
  <tr>
    <td colspan="2" align="center"><img src="docs/screenshots/03-cover-desktop.png" width="78%" alt="Multi-tier Cover"><br><sub><b>Multi-Tier Selector</b> · Start with a quick 8-question pass and upgrade later without redoing answered items</sub></td>
  </tr>
</table>

### Focused Quiz & Visual Results

<table>
  <tr>
    <td width="77%" valign="top"><img src="docs/screenshots/04-quiz-desktop.png" alt="Desktop Quiz"><br><sub><b>Desktop Quiz</b> · Warm xuan-paper cards with 5-tone mineral option chips and keyboard 1–5 shortcuts</sub></td>
    <td width="23%" valign="top"><img src="docs/screenshots/05-quiz-mobile.png" alt="Mobile Quiz"><br><sub><b>Mobile Quiz</b> · Bottom dock auto-hides while answering for distraction-free tapping</sub></td>
  </tr>
</table>

<table>
  <tr>
    <td width="28%" valign="top"><img src="docs/screenshots/06-result-desktop.png" alt="Radar Result"><br><sub><b>Radar Result</b> · Seal verdict, radar chart, per-dimension deep analysis, upgrade banner &amp; reviews</sub></td>
    <td width="32%" valign="top"><img src="docs/screenshots/07-result-coord-desktop.png" alt="2D Coord Result"><br><sub><b>2D Coordinate Result</b> · Two-axis map, trait cards &amp; runner-up comparison</sub></td>
    <td width="40%" valign="top"><img src="docs/screenshots/08-result-mobile.png" alt="Mobile Result Diff"><br><sub><b>Tier Upgrade Diff (Mobile)</b> · Shows exact score shifts after upgrading from 8 to 16 questions</sub></td>
  </tr>
</table>

### Profile Wall, Privacy & Security Admin

<table>
  <tr>
    <td width="60%" valign="top"><img src="docs/screenshots/09-history-desktop.png" alt="My Namecard"><br><sub><b>Local Namecard Wall</b> · Aggregates latest result per test with one-click PNG export</sub></td>
    <td width="40%" valign="top"><img src="docs/screenshots/10-about-desktop.png" alt="About & Privacy"><br><sub><b>About &amp; Privacy</b> · Transparent data storage policy, upgrade rules &amp; support hotlines</sub></td>
  </tr>
</table>

<table>
  <tr>
    <td width="19%" valign="top"><img src="docs/screenshots/11-support-mobile.png" alt="Support Page"><br><sub><b>Optional Support</b> · Sample QR</sub></td>
    <td width="19%" valign="top"><img src="docs/screenshots/12-gate-mobile.png" alt="Turnstile Gate"><br><sub><b>Pre-Entry Gate</b> · Anti-scrape</sub></td>
    <td width="62%" valign="top"><img src="docs/screenshots/13-admin-desktop.png" alt="Moderation Console"><br><sub><b>Standalone Admin Console</b> · KPIs, moderation queue, private feedback &amp; top ambiguous items</sub></td>
  </tr>
</table>

---

## What It Does

| | Feature | Highlights |
| :-: | --- | --- |
| 📜 | **Zero-Build Static Frontend** | Plain HTML / CSS / JS; host on Nginx, Caddy, GitHub Pages, or Cloudflare Pages with zero build step |
| 🎨 | **Song-Engraving Xuan-Paper UI** | Warm `#f3efe4` paper grain, cinnabar seal accents, LXGW WenKai typography, consistent desktop & mobile light-only palette |
| 🧮 | **13 Built-in Scoring & Chart Engines** | Radar, archetype matching, 2D coordinate map, dual comparison, 10-level ladder, quadrants, Enneagram, RIASEC, 8-function stack, bipolar 16-type, and more — plus 2× Canvas PNG export |
| 🔁 | **Prefix-Nested Tier Upgrades** | Short tiers are strict prefixes of longer tiers; upgrading preserves every answered question and displays a before/after score diff |
| 🔒 | **Local-First & Wellbeing Isolation** | Answers stay in the browser; `wellbeing` self-checks default to memory-only (ephemeral), enforce private-only feedback with no star ratings, and suppress donation prompts |
| 🛡️ | **Anti-Scam Notice & Anti-Scrape Defense** | First-visit free/anti-scam notice modal on Home (adapts automatically to donation status); optional Turnstile pre-entry gate + rate limits + `private, no-store` bank headers |
| 🧑‍⚖️ | **Zero-Dependency Python Backend** | Python 3.12 stdlib + SQLite WAL; pre-moderated reviews, bounded worker pool, atomic rate limits, disk circuit breaker, and a zero-`innerHTML` single-file admin console |
| ✅ | **Automated Bank Validator** | Run `node scripts/validate-bank.mjs --strict` to verify registration, dimension balance, tier prefix nesting, and required fields |

### Architecture Overview

```mermaid
flowchart LR
  subgraph Browser["Visitor Browser (100% Local Scoring)"]
    direction TB
    UI["Home · Router · Namecard Wall"]
    ENG["Quiz Engine · 13 Scoring Models"]
    CH["SVG Charts · 2× PNG Exporter"]
    BANK["data/*.js Lazy-Loaded Banks"]
    LS[("localStorage Drafts & History")]
    UI --> ENG --> CH
    UI -. lazy load .-> BANK
    ENG <--> LS
  end

  subgraph Proxy["Nginx (Static Host + Security Gateway)"]
    direction TB
    GATE["/_gate Pre-Entry Gate (optional)"]
    API["/_api/* Rate Limit & Origin Check"]
  end

  subgraph Backend["backend/app.py (Python 3.12 Stdlib)"]
    direction TB
    POOL["Bounded Pool + Rolling Quotas"]
    TS["Turnstile Verification"]
    DB[("SQLite WAL (Pre-Moderated)")]
    POOL --> TS --> DB
  end

  CF["Cloudflare Turnstile (optional)"]
  ADMIN["admin/admin.html (Private/Tunnel)"]

  Browser -- "HTTPS" --> Proxy
  GATE --> POOL
  API --> POOL
  TS -.-> CF
  ADMIN -- "X-Game-Admin-Token" --> POOL
```

### 13 Built-in Scoring & Visualization Models

| `scoring` Model | Visualization | Best Suited For | Bundled Demo |
| --- | --- | --- | --- |
| `dimensions_radar` | Radar + sorted bars + per-dimension breakdown | Multi-trait profiles picked by top dimension | `demo-rhythm` |
| `archetype_match` | Radar + reference outline + Top 3 fit cards | Matching user vectors to nearest archetype | `demo-spark` |
| `coord_map` | 2D coordinate plot + quadrant + runner-up | Two-axis mapping (drinks, scents, cities) | `demo-tea` |
| `clinical_sum` | Banded gauge + gentle item review | Fixed-length summed self-checks (ephemeral) | `demo-calm` |
| `index_radar` | Score band + multi-dimension radar | Composite index assessments | — |
| `level10` | Lv.1–Lv.10 stepped ladder | Fun tiered level tests | — |
| `dual_compare` | Left-vs-right comparison chart | Opposing trait set comparisons | — |
| `quadrant2d` | 4-quadrant scatter plot | Two-axis quadrant typologies (e.g., attachment) | — |
| `enneagram` | 9-point ring + wing + radar | Ring-topology personality systems | — |
| `holland` | 3-letter RIASEC code | 6-dimension vocational interest profiles | — |
| `jung8` | 8-function stack fit | Cognitive function to 16-type mapping | — |
| `bipolar_16` | 4 bipolar axis bars | 4-letter bipolar typologies | — |
| `mental_age` | 5-axis age spectrum | Polarity score mapped to playful age | — |

See **[docs/AUTHORING.md](docs/AUTHORING.md)** (Chinese) and `frontend/data/demo-*.js` for full field schemas.

---

## Quick Start

No `npm install` or `pip install` needed:

### Option 1: Pure Static Preview (10 seconds)

```bash
git clone https://github.com/josephzgray/xinjing-engine.git
cd xinjing-engine
python3 -m http.server 8080 -d frontend
# Open http://127.0.0.1:8080/
```

All 4 demo tests, multi-tier upgrades, PNG exports, and the local namecard wall work without any backend.

### Option 2: Local Full-Stack Dev (Frontend + Review API + Admin Console)

```bash
# Terminal 1: Backend (dev mode allows local testing without Turnstile keys)
GAME_ENV=dev DEV_ALLOW_NO_TURNSTILE=1 GAME_API_BIND=127.0.0.1 \
GAME_DB_PATH=./data/dev.db GAME_HMAC_SECRET_PATH=./data/.hmac_secret \
GAME_ADMIN_TOKEN=local-dev-admin-token-change-me python3 backend/app.py

# Terminal 2: Zero-dependency dev server (static files + API/gate proxy)
node scripts/dev-server.mjs
# Site:  http://127.0.0.1:8080/
# Admin: http://127.0.0.1:8080/admin/admin.html
```

### Option 3: Docker Compose + Nginx Production Deployment

```bash
cp .env.example .env
# Edit .env: set GAME_ADMIN_TOKEN (openssl rand -hex 32) and Cloudflare Turnstile keys
mkdir -p data donate
cp backend/blocked-words.example.txt data/blocked-words.txt
sudo chown -R 1001:1001 data
docker compose up -d
```

- **Enable reviews**: Add Turnstile keys in `.env` (production writes fail-closed `503` without them).
- **Enable pre-entry anti-scrape gate**: Set `GATE_ENABLED=1` in `.env` and uncomment `auth_request` in `nginx/default.conf.example`.
- **Enable optional support QR**: Drop your own `wechat.png` / `alipay.png` into `donate/` on the server (ignored by `.gitignore`).
- **Access admin console**: Keep `/_game_admin/` blocked on the public domain and reach `admin/admin.html` over LAN or an SSH tunnel.

---

## Authoring Your Own Tests

Create `frontend/data/<id>.js`, register one line in `frontend/catalog.js` (and `backend/tests-meta.json` if using the review backend), then validate:

```js
window.XinjingBanks['my-test'] = {
  id: 'my-test', title: 'My Quiz', stamp: 'QUIZ',
  scoring: 'dimensions_radar', scaleType: 'likert5', pageSize: 8,
  tiers: [{ count: 8, name: 'Quick' }, { count: 16, name: 'Full' }],
  dimensions: [{ key: 'A', name: 'Curiosity', highDesc: '...', lowDesc: '...' } /* ... */],
  questions: [
    { id: 1, dim: 'A', k: 1,  text: 'I enjoy stepping into unfamiliar little shops.' },
    { id: 2, dim: 'B', k: -1, text: 'My desk and bag tend to get messy.' },
  ],
};
```

```bash
node scripts/validate-bank.mjs --strict
```

---

## Repository Structure

```text
xinjing-engine/
├── frontend/                  # Zero-build static frontend
│   ├── index.html · style.css · fonts.css · seal.svg
│   ├── catalog.js             # Volume & test catalog (4 bundled demos)
│   ├── engine.js              # 13 scoring models + prefix-nested tier upgrades + diff
│   ├── charts.js              # SVG charts + 2× PNG poster & namecard export
│   ├── feedback.js            # Reviews, lazy Turnstile loader & soft support card
│   ├── app.js                 # Router, progress atlas, anti-scam notice & profile wall
│   ├── engine/mbti.js         # Optional standalone 4-axis bipolar engine
│   ├── data/demo-*.js         # 4 original MIT-licensed demo banks
│   └── fonts/                 # Webfont subsets (SIL OFL 1.1)
├── backend/                   # Python 3.12 stdlib API, tests & allowlist
├── admin/admin.html           # Single-file moderation console
├── scripts/                   # dev-server.mjs · validate-bank.mjs · check-css.mjs
├── nginx/default.conf.example # Rate limits, bot blocking, CSP & optional /_gate
├── docs/                      # AUTHORING.md & full UI screenshots
└── docker-compose.yml · .env.example · LICENSE · NOTICE.md · SECURITY.md
```

---

## Security & Privacy

See **[SECURITY.md](SECURITY.md)** for full details and private vulnerability reporting:

- **Client-side scoring**: Answers and results stay in the visitor's browser; `wellbeing` banks run ephemeral in-memory and lock feedback to private-only.
- **Anti-scraping**: Sample Nginx config includes bot/AI-crawler blocking, two-tier rate limiting on test banks, `private, no-store` cache headers, and an optional Turnstile pre-entry gate with `/24` subnet-bound HMAC cookies.
- **Anti-abuse backend**: Fail-closed writes in prod, bounded thread pool & queue (`503` backpressure), Turnstile verified outside SQLite transactions, atomic rolling quotas, 50 MB disk cap, zero IP stored in `reviews`.
- **Hardened runtime**: All dynamic text rendered via `textContent` / DOM APIs (zero dynamic `innerHTML`), non-root read-only Docker container with `cap_drop: ALL`.

---

## Contributing

PRs for fixes, original demo banks, UX refinements, or security hardening are welcome — see **[CONTRIBUTING.md](CONTRIBUTING.md)**. Please keep the project **zero-build and zero runtime dependencies**, and run local checks before submitting:

```bash
node scripts/check-css.mjs && node scripts/validate-bank.mjs --strict
python3 -B backend/test_api.py
```

---

## Friendly Links

| Community / Site | Description | URL |
| --- | --- | --- |
| **[LINUX DO](https://linux.do)** | Sincere, friendly, united, and professional Chinese developer community | https://linux.do |

---

## Contributors & Acknowledgments

### AI Co-Contributors

Initiated, directed, and curated by the human author in close collaboration with:

- **Gemini (Google / Antigravity)** — System architecture coordination, code & anti-scraping security reviews, live production verification, and multilingual documentation
- **Claude (Anthropic · Opus 5.5 & Fable 5.2)** — Song-engraving xuan-paper UI/UX design & implementation, engine generalization, security hardening, and E2E test automation
- **GPT (OpenAI · GPT-6 Astra)** — Multi-model scoring & psychometric design review, concurrency and anti-abuse red-team audits

### Community & Open-Source Credits

- **[LINUX DO](https://linux.do)** — A warm, sincere, and deeply technical Chinese developer community whose discussions inspired much of the deployment hardening and UX polish.
- **[LXGW WenKai Screen](https://github.com/lxgw/LxgwWenKai-Screen)** — Primary reading webfont, redistributed under [SIL Open Font License 1.1](frontend/fonts/wenkai/OFL.txt) (see [NOTICE.md](NOTICE.md) for all font licenses).
- **Cloudflare Turnstile** — Optional frictionless bot verification.

---

## License

All engine source code and the 4 bundled demo banks are licensed under the **[MIT License](LICENSE)**. Bundled webfont subsets are licensed under SIL OFL 1.1 (see [NOTICE.md](NOTICE.md)).

Demo banks are provided solely to showcase engine capabilities and everyday self-reflection, and do not constitute clinical, medical, or professional advice.

<div align="center"><sub>XinJing · Reflect yourself, reflect everyday life.</sub></div>
