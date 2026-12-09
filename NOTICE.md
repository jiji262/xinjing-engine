# NOTICE · 第三方声明与内容边界

本文件说明 **心镜 · XinJing Engine** 仓库中各部分内容的来源与许可。

## 1. 许可总览

| 路径 / 资产 | 许可 |
| --- | --- |
| 全部源代码：`frontend/*.{html,css,js}`、`frontend/engine/`、`backend/`、`admin/`、`scripts/`、`nginx/`、`docker-compose.yml`、`.github/` | **MIT**（见 `LICENSE`） |
| 4 套开源示例题库：`frontend/data/demo-rhythm.js`、`demo-tea.js`、`demo-spark.js`、`demo-calm.js` | **MIT**（本项目原创，随代码一并开源） |
| 文档与截图：`README.md`、`docs/` | **MIT** |
| 字体：`frontend/fonts/` | **SIL Open Font License 1.1**（见下文第 3 节） |

仓库内**不包含**作者在线演示站使用的私有题库。私有题库的题目与结果文案不随本仓库分发，也不授予任何使用许可。

## 2. 示例题库说明

4 套示例题库的题目、维度、画像与建议文案全部为本项目原创，用于演示引擎能力：

- `demo-rhythm`：生活节律维度示例（`dimensions_radar`，8 / 16 双档，前缀嵌套）
- `demo-tea`：今日茶风味坐标示例（`coord_map`，二维象限图）
- `demo-spark`：灵感风格原型示例（`archetype_match`，Top 3 契合度）
- `demo-calm`：近期状态小憩自查（`clinical_sum`，隐私示例）

`demo-calm` 是原创的日常休息自查小题，**不是任何临床量表**，不能用于诊断，也不能代替医生或专业人士的判断。它用来演示「阅后即焚 + 强制私密反馈 + 禁用赞赏 + 求助热线槽位」这一套隐私架构。

所有示例结果仅供娱乐与自我觉察，不构成心理、医疗、饮食或职业建议。

## 3. 字体

以下字体文件按 SIL Open Font License 1.1 原样再分发（仅做了 Web 子集切分），许可全文随字体目录附带：

- **霞鹜文楷 屏幕阅读版（LXGW WenKai Screen）** — 作者 LXGW（落霞孤鹜）。项目：<https://github.com/lxgw/LxgwWenKai-Screen>。许可：`frontend/fonts/wenkai/OFL.txt`
- **马善政毛笔楷书（Ma Shan Zheng）** — 许可：`frontend/fonts/mashanzheng/OFL.txt`
- **缝合像素字体（Fusion Pixel Font）** — 作者 TakWolf。项目：<https://github.com/TakWolf/fusion-pixel-font>。许可：`frontend/fonts/OFL.txt`；其上游字体 Ark Pixel、Cubic 11、Galmuri 的许可位于 `frontend/fonts/LICENSES/`

按照 OFL 1.1 要求：字体不得单独售卖；修改后的字体不得使用保留字体名称。

## 4. 外部服务

- **Cloudflare Turnstile**：可选的人机验证服务，仅在部署者配置密钥后启用，由 Cloudflare 按其条款提供。
- 除 Turnstile 外，前端运行时不加载任何第三方 CDN、统计或广告脚本。

## 5. 商标

文中提及的第三方名称与商标归各自权利人所有，仅用于说明兼容性或来源，不代表任何关联或背书。
