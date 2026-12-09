# 更新日志 · Changelog

本项目遵循 [语义化版本](https://semver.org/lang/zh-CN/)，格式参考 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)。

## [1.0.0] - 2026-12-09

首个开源版本：完整开放自测站引擎、后端、审核台与部署工具链，附带 4 套原创示例题库。

### 新增

- **零构建前端引擎**：原生 HTML / CSS / JavaScript 单页应用，哈希路由，宋刻宣纸视觉，霞鹜文楷排版，移动端与桌面端自适应。
- **13 种计分模型**：`dimensions_radar`、`archetype_match`、`index_radar`、`coord_map`、`dual_compare`、`level10`、`quadrant2d`、`enneagram`、`holland`、`jung8`、`bipolar_16`、`mental_age`、`clinical_sum`。
- **多档题量**：短档是长档的严格前缀，答完短档可一键补题升级，已答题目保留并显示前后差异。
- **结果页**：印章结论、雷达 / 坐标 / 条形图、逐维详评、近似画像对比、结果长图导出。
- **本地优先**：作答草稿、历史记录全部存于浏览器 `localStorage`；隐私分卷阅后即焚。
- **首页首次进入免费声明与防骗提醒弹窗**：本机确认后不再提示；「奉茶」文案与按钮随赞赏页开关自适应显隐。
- **4 套原创示例题库**：`demo-rhythm`（维度雷达 · 8/16 双档）、`demo-tea`（二维坐标）、`demo-spark`（原型匹配）、`demo-calm`（隐私示例）。
- **Python 3.12 纯标准库后端**：评价与反馈、SQLite WAL、滚动限流、Cloudflare Turnstile fail-closed、敏感词热更新、隐私分卷强制私密。
- **进入前人机检测门**：`/_gate` 宋刻风格验证页 + nginx `auth_request`，子网绑定 HMAC Cookie，默认关闭。
- **独立审核台** `admin/admin.html`：令牌连接、KPI 概览、待审 / 通过 / 私密 / 隐藏分栏、歧义题统计、回复与批量操作。
- **工具链**：`scripts/dev-server.mjs` 零依赖开发服务器、`scripts/validate-bank.mjs` 题库校验、`scripts/check-css.mjs` 样式自检。
- **部署**：Docker Compose（非 root、只读根文件系统、资源限额）+ nginx 示例配置（限流、来源校验、CSP、恶意爬虫拦截示例）。
- **题库双桶防爬限流 + `private, no-store` 防边缘缓存配置**：`/data/`、`/engine/` 仅放行小写 ID 白名单，`xj_bank`（秒级）+ `xj_bank_min`（分钟级）双桶限流，并禁止 CDN 边缘与浏览器缓存、拒绝搜索引擎与 AI 收录。
- **社区文件**：CI 工作流、Issue / PR 模板、贡献指南、安全策略、题库编写指南 `docs/AUTHORING.md`。

[1.0.0]: https://github.com/josephzgray/xinjing-engine/releases/tag/v1.0.0
