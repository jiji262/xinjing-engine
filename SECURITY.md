# 安全策略 · Security Policy

## 报告漏洞

如果你发现了安全问题（XSS、注入、限流绕过、Turnstile 校验缺陷、`backend/app.py` 越权、隐私泄露等），**请不要在公开 Issue 中贴出利用细节**。

请通过仓库 **Security → Report a vulnerability**（GitHub Security Advisories）私下报告，并附上：

- 问题描述与受影响的文件 / 组件
- 复现步骤或最小 PoC
- 预期行为与实际行为

我们会尽快确认并修复，修复发布后会在 CHANGELOG 中致谢（如你愿意署名）。

## 支持版本

| 版本 | 是否接收安全修复 |
| --- | --- |
| 1.x | ✅ |

## 安全架构要点

- **计分 100% 在浏览器完成**：作答与结果不会离开访客的浏览器，除非访客主动提交可选的评价。
- **阅后即焚**：`wellbeing` 分卷或带 `ephemeralDefault` / `ephemeral` 标记的测试只在内存中作答，不写入 `localStorage`。
- **隐私分卷隔离**：`tests-meta.json` 中标记 `wellbeing: true` 的测试，服务端强制 `is_private=1`、`rating=NULL`、`result_code=''`，即使被审核通过也永远不会出现在公开评价或统计接口中。
- **写入 fail-closed**：`GAME_ENV=prod` 下未配置 Turnstile 密钥时，`POST /_api/reviews` 一律返回 `503`；`DEV_ALLOW_NO_TURNSTILE=1` 在生产环境无效。
- **进入前人机门（可选）**：`/_gate` 验证页带 nonce CSP；通过后签发 `HttpOnly; SameSite=Lax; Secure` Cookie，与访客 /24（IPv6 /48）子网 HMAC 绑定，默认 12 小时有效；`/_gate/check` 只允许 nginx 内部 `auth_request` 访问。
- **有界并发与磁盘熔断**：固定线程池（16）+ 连接队列上限（48，满载返回 `503`）；Turnstile 校验并发信号量（6，超时 4 秒，在 SQLite 事务之外执行）；SQLite WAL + `BEGIN IMMEDIATE` 原子配额；数据库总大小 50 MB 熔断，待审 5,000 / 总计 50,000 行上限。
- **评价不留 IP**：`reviews` 表不存 IP 或 IP 哈希；限流用的 HMAC 桶存于 `rate_events`，保留 48 小时，服务启动时清理过期记录，运行期间每分钟清理一次。
- **管理接口**：`/_game_admin/api/*` 只认 `X-Game-Admin-Token` 请求头（≥ 24 位，`hmac.compare_digest` 恒定时间比较）。示例 nginx 配置在公开域名上对 `/_game_admin/` 一律返回 404，请通过内网、SSH 隧道或受保护的独立管理域名访问。
- **容器加固**：非 root（`1001:1001`）、只读根文件系统、`cap_drop: ALL`、`no-new-privileges`、`mem_limit: 128m`、`pids_limit: 64`，零第三方 pip 依赖。
- **前端 XSS**：所有动态文本通过 `textContent` / DOM API 渲染；首页 CSP 仅允许同源脚本与 Turnstile。

## 部署者自查清单

- [ ] `.env` 未提交到任何仓库，`GAME_ADMIN_TOKEN` 为 ≥ 24 位强随机串
- [ ] 公开域名上 `/_game_admin/` 返回 404
- [ ] nginx `$xj_invalid_origin` 已换成你的 HTTPS 域名
- [ ] `donate/` 下的收款码只存在于服务器，未进入版本库
- [ ] 前置反代已正确设置真实 IP（`set_real_ip_from` / `real_ip_header`）
