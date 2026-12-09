# 参与贡献 · Contributing

感谢你愿意让心镜变得更好！无论是修一个错别字、补一套原创示例题库，还是加固安全，都非常欢迎。

## 开始之前

- 先搜一下 [Issues](../../issues)，避免重复劳动；较大的改动请先开 Issue 讨论方向。
- 本项目坚持 **零构建、零运行时依赖**：前端是原生 HTML / CSS / JavaScript，后端只用 Python 3.12 标准库。请不要引入 npm 包、打包器或 pip 依赖。

## 本地开发

```bash
# 1. 启动后端（开发模式，允许本地模拟人机验证）
GAME_ENV=dev DEV_ALLOW_NO_TURNSTILE=1 GAME_API_BIND=127.0.0.1 \
GAME_DB_PATH=./data/dev.db GAME_HMAC_SECRET_PATH=./data/.hmac_secret \
GAME_ADMIN_TOKEN=dev-only-change-me-0123456789abcdef python3 backend/app.py

# 2. 另开一个终端，启动零依赖开发服务器（静态托管 + 反代 /_api）
node scripts/dev-server.mjs
# 打开 http://127.0.0.1:8080/
```

只想改界面时，第 1 步可以跳过：后端不可用时前端会自动退化为纯本地模式。

## 提交前自检

```bash
node --check frontend/app.js            # 对改动过的 .js / .mjs 逐个检查语法
node scripts/check-css.mjs              # 样式括号成对
node scripts/validate-bank.mjs --strict # 题库注册、题量、维度均衡、计分字段、内容禁词
python3 -B -m py_compile backend/app.py
python3 -B backend/test_api.py          # 后端集成测试
python3 -B backend/test_retention.py    # 过期限流记录清理
node --test tests/scoring.cjs           # 13 种计分模型

# 浏览器回归需要已安装的 Google Chrome，测试依赖可放在临时目录
xj_test_deps=$(mktemp -d)
npm install --prefix "$xj_test_deps" --no-save --ignore-scripts playwright-core@1.56.1
NODE_PATH="$xj_test_deps/node_modules" node --test tests/browser.cjs
```

CI 会在每个 PR 上运行同样的检查。

## 贡献题库

请先阅读 [docs/AUTHORING.md](docs/AUTHORING.md)。要点：

1. **原创**：只接受 100% 原创的日常情境题目。不要复制、爬取或翻译任何受版权保护的商业测评题目。
2. **题目质量**：
   - 中文简洁口语化，单题约 14–26 字，读一遍就能作答；
   - 避免双重否定、一题问两件事；
   - 正向（`k: 1`）与反向（`k: -1`）题用自然的反向行为表达，而不是机械加「不」；
   - 相邻两题尽量不考同一维度。
3. **多档题库**：保持严格的前缀嵌套（短档题目是长档的前 N 题），每一档前缀内各维度题数相差不超过 1。
4. **内容红线**：不做性别、地域、体型、收入等刻板印象；不涉及命理迷信类内容；身心状态类题目避免羞辱或恐吓式表达，并保留求助热线入口。
5. **隐私类题库**：放进 `wellbeing` 分卷并在 `backend/tests-meta.json` 标记 `"wellbeing": true`，服务端会强制私密反馈。

## 代码规范

- **XSS 红线**：所有来自题库、接口或用户输入的文本一律通过 `textContent` / DOM API 渲染，禁止拼进 `innerHTML`。
- 前端运行时不引入第三方 CDN（可选的 Cloudflare Turnstile 除外）。
- 遵循仓库根目录的 `.editorconfig`（2 空格缩进，Python 4 空格，LF 换行）。
- 新增后端接口请同步补充 `backend/test_api.py`。

## 提交 PR

- 一个 PR 只做一件事，标题简洁说明改了什么；
- 按 PR 模板勾选自检项，界面改动请附截图；
- **切勿提交** `.env`、数据库、`donate/` 下的真实收款码或任何密钥。

## 许可

提交 PR 即表示你同意贡献内容以 [MIT](LICENSE) 协议发布。
