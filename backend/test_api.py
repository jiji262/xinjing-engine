#!/usr/bin/env python3
"""Unit & concurrency tests for XinJing Engine game-api (pure stdlib).

Uses the four open-source demo banks registered in backend/tests-meta.json:
  demo-rhythm (qMax 16) · demo-tea (qMax 8) · demo-spark (qMax 8) · demo-calm (qMax 4, wellbeing / private-only)
"""
from __future__ import annotations

import concurrent.futures
import json
import os
import shutil
import socket
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
from pathlib import Path

APP_PY = Path(__file__).with_name("app.py")
META_JSON = Path(__file__).with_name("tests-meta.json")
ADMIN_TOK = "test-admin-secret-token-0123456789abcdef"


def free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return int(s.getsockname()[1])


def req(
    base: str,
    method: str,
    path: str,
    body: dict | None = None,
    headers: dict[str, str] | None = None,
) -> tuple[int, dict, dict]:
    h = {"Accept": "application/json"}
    if headers:
        h.update(headers)
    data = None
    if body is not None:
        data = json.dumps(body, ensure_ascii=False).encode("utf-8")
        h["Content-Type"] = "application/json"
    r = urllib.request.Request(base + path, data=data, headers=h, method=method)
    try:
        with urllib.request.urlopen(r, timeout=5) as resp:
            raw = resp.read()
            return resp.status, (json.loads(raw.decode("utf-8")) if raw else {}), dict(resp.headers)
    except urllib.error.HTTPError as e:
        raw = e.read()
        try:
            obj = json.loads(raw.decode("utf-8"))
        except ValueError:
            obj = {"raw": raw.decode("utf-8", errors="replace")}
        return e.code, obj, dict(e.headers)


def start_server(env_extra: dict[str, str]) -> tuple[subprocess.Popen, str]:
    port = free_port()
    env = os.environ.copy()
    env.update(
        {
            "PYTHONUNBUFFERED": "1",
            "GAME_API_BIND": "127.0.0.1",
            "GAME_API_PORT": str(port),
            "GAME_TESTS_META_PATH": str(META_JSON),
        }
    )
    env.update(env_extra)
    p = subprocess.Popen(
        [sys.executable, "-B", str(APP_PY)],
        env=env,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
    )
    base = f"http://127.0.0.1:{port}"
    deadline = time.monotonic() + 8.0
    while time.monotonic() < deadline:
        if p.poll() is not None:
            out, err = p.communicate(timeout=2)
            raise RuntimeError(f"Server exited early: {out!r} {err!r}")
        try:
            st, obj, _ = req(base, "GET", "/_api/health")
            if st == 200 and obj.get("ok"):
                return p, base
        except Exception:
            time.sleep(0.08)
    p.terminate()
    raise RuntimeError("Server failed to start within timeout")


def stop_server(p: subprocess.Popen) -> None:
    if p.poll() is None:
        p.terminate()
        try:
            p.wait(timeout=4)
        except subprocess.TimeoutExpired:
            p.kill()
            p.wait(timeout=2)


def test_prod_fail_closed(tmp: Path) -> None:
    data_dir = tmp / "prod"
    donate_dir = tmp / "prod-donate"
    data_dir.mkdir()
    donate_dir.mkdir()
    p, base = start_server(
        {
            "GAME_ENV": "prod",
            "DEV_ALLOW_NO_TURNSTILE": "1",  # must be IGNORED in prod!
            "GAME_DB_PATH": str(data_dir / "game.db"),
            "GAME_HMAC_SECRET_PATH": str(data_dir / ".hmac"),
            "GAME_DONATE_DIR": str(donate_dir),
            "TURNSTILE_SITE_KEY": "",
            "TURNSTILE_SECRET_KEY": "",
            "GAME_ADMIN_TOKEN": "too-short",
        }
    )
    try:
        st, cfg, _ = req(base, "GET", "/_api/config")
        assert st == 200
        assert cfg["feedbackOpen"] is False, cfg
        assert cfg["devBypass"] is False, cfg
        assert cfg["turnstileEnabled"] is False, cfg
        assert cfg["donate"]["enabled"] is False, cfg

        st, body, _ = req(
            base,
            "POST",
            "/_api/reviews",
            {"testId": "demo-rhythm", "tierCount": 8, "rating": 5, "comment": "很准的体验"},
        )
        assert st == 503, (st, body)

        # Short admin token => 503 admin_unconfigured
        st, body, _ = req(
            base,
            "GET",
            "/_game_admin/api/summary",
            headers={"X-Game-Admin-Token": "too-short"},
        )
        assert st == 503, (st, body)
        print("[PASS] prod fail-closed + ignore DEV_ALLOW_NO_TURNSTILE + short admin token 503")
    finally:
        stop_server(p)


def test_dev_full_flow(tmp: Path) -> None:
    data_dir = tmp / "dev"
    donate_dir = tmp / "dev-donate"
    bw_file = data_dir / "blocked-words.txt"
    data_dir.mkdir()
    donate_dir.mkdir()
    bw_file.write_text("# comment\n测试屏蔽词\n", encoding="utf-8")

    p, base = start_server(
        {
            "GAME_ENV": "dev",
            "DEV_ALLOW_NO_TURNSTILE": "1",
            "GAME_DB_PATH": str(data_dir / "game.db"),
            "GAME_HMAC_SECRET_PATH": str(data_dir / ".hmac"),
            "GAME_BLOCKED_WORDS_PATH": str(bw_file),
            "GAME_DONATE_DIR": str(donate_dir),
            "GAME_ADMIN_TOKEN": ADMIN_TOK,
            "GAME_LIMIT_IP_TEST_24H": "3",
            "GAME_LIMIT_IP_GLOBAL_1H": "12",
            "GAME_LIMIT_TEST_GLOBAL_10M": "50",
            "GAME_LIMIT_GLOBAL_1M": "80",
            "GAME_MIN_PUBLIC_RATING_COUNT": "30",
        }
    )
    adm = {"X-Game-Admin-Token": ADMIN_TOK}
    try:
        # 1. Config & donate auto-detection
        st, cfg, _ = req(base, "GET", "/_api/config")
        assert st == 200 and cfg["feedbackOpen"] is True and cfg["donate"]["enabled"] is False
        (donate_dir / "wechat.png").write_bytes(b"\x89PNG\r\n\x1a\nfake")
        st, cfg, _ = req(base, "GET", "/_api/config")
        assert cfg["donate"]["enabled"] is True and cfg["donate"]["wechatUrl"] == "/donate/wechat.png"
        assert cfg["donate"]["alipayUrl"] == ""

        # 2. Admin auth rejection
        assert req(base, "GET", "/_game_admin/api/summary")[0] == 401
        assert req(base, "GET", "/_game_admin/api/summary", headers={"X-Game-Admin-Token": "wrong" * 8})[0] == 401
        assert req(base, "GET", "/_game_admin/api/summary", headers=adm)[0] == 200

        # 3. Honeypot silent drop (202, not written)
        st, body, _ = req(
            base,
            "POST",
            "/_api/reviews",
            {"testId": "demo-spark", "rating": 5, "comment": "bot msg", "website": "http://spam.example"},
            {"X-Real-IP": "198.51.100.1"},
        )
        assert st == 202 and body.get("queued") is True

        # 4. Spam & zero-width bypass & blocked-words hot-reload
        for bad in (
            "看我主页 https://evil.example.com",
            "加微 vx: abcdef123",
            "联系我 138 1234 5678",
            "测\u200b试\u200c屏\u200d蔽词来了",
            "刷\u200b单日结轻松赚",
        ):
            st, b, _ = req(
                base,
                "POST",
                "/_api/reviews",
                {"testId": "demo-spark", "rating": 4, "comment": bad},
                {"X-Real-IP": "198.51.100.2"},
            )
            assert st == 422, (bad, st, b)

        # Hot reload blocked-words.txt (ensure mtime advances)
        time.sleep(0.05)
        bw_file.write_text("测试屏蔽词\n新增禁词\n", encoding="utf-8")
        os.utime(bw_file, (time.time() + 2, time.time() + 2))
        st, _, _ = req(
            base,
            "POST",
            "/_api/reviews",
            {"testId": "demo-spark", "rating": 4, "comment": "这里有新 增 禁 词"},
            {"X-Real-IP": "198.51.100.2"},
        )
        assert st == 422

        # 5. Bool/invalid rating & flaggedQs bool rejection
        assert req(base, "POST", "/_api/reviews", {"testId": "demo-spark", "rating": True})[0] == 400
        assert req(base, "POST", "/_api/reviews", {"testId": "demo-spark", "rating": 6})[0] == 400
        assert req(base, "POST", "/_api/reviews", {"testId": "unknown", "rating": 5})[0] == 400

        # 6. Normal submission -> pending (NOT visible publicly until approved!)
        st, b, _ = req(
            base,
            "POST",
            "/_api/reviews",
            {
                "testId": "demo-rhythm",
                "tierCount": 16,
                "rating": 5,
                "tags": ["说中了", "细节贴切", "非法标签"],
                "flaggedQs": [True, 12, 3, 12, 999],
                "comment": "十六题完整版很细腻，第三题和第十二题稍微纠结。",
                "nickname": "<script>alert(1)</script>",
                "resultCode": "探路型",
            },
            {"X-Real-IP": "198.51.100.10"},
        )
        assert st == 201 and b["status"] == "pending" and b["isPrivate"] is False
        rid1 = b["id"]

        # Public listing still empty
        st, pub, _ = req(base, "GET", "/_api/reviews?test_id=demo-rhythm")
        assert st == 200 and pub["total"] == 0 and pub["items"] == []

        # 7. Same-IP cross-whitespace duplicate -> 409; different-IP -> NO cross-user oracle!
        st, _, _ = req(
            base,
            "POST",
            "/_api/reviews",
            {
                "testId": "demo-rhythm",
                "rating": 5,
                "comment": "十六题完整版很细腻，第三题和第十二题 稍微\u200b纠结。",
            },
            {"X-Real-IP": "198.51.100.10"},
        )
        assert st == 409
        st_diff, b_diff, _ = req(
            base,
            "POST",
            "/_api/reviews",
            {
                "testId": "demo-rhythm",
                "rating": 5,
                "comment": "十六题完整版很细腻，第三题和第十二题稍微纠结。",
            },
            {"X-Real-IP": "198.51.100.11"},
        )
        assert st_diff == 201, st_diff
        # Clean up extra diff-IP pending row so small-sample count below stays exact
        req(base, "POST", "/_game_admin/api/reviews/action", {"action": "delete", "ids": [b_diff["id"]]}, adm)

        # 8. Wellbeing safety enforcement (demo-calm, private-only via tests-meta "wellbeing": true)
        st, wb, _ = req(
            base,
            "POST",
            "/_api/reviews",
            {
                "testId": "demo-calm",
                "tierCount": 4,
                "rating": 5,
                "tags": ["表述温和", "说中了"],
                "flaggedQs": [4],
                "comment": "第 4 题的表述很温和。",
                "resultCode": "12",
                "isPrivate": False,
            },
            {"X-Real-IP": "198.51.100.12"},
        )
        assert st == 201 and wb["isPrivate"] is True
        wid = wb["id"]

        # Admin approves wellbeing item -> MUST still have isPrivate=True, rating=None, resultCode="", invisible publicly!
        st, _, _ = req(
            base,
            "POST",
            "/_game_admin/api/reviews/action",
            {"action": "approve", "ids": [wid]},
            adm,
        )
        assert st == 200
        st, wpub, _ = req(base, "GET", "/_api/reviews?test_id=demo-calm")
        assert st == 200 and wpub["privateOnly"] is True and wpub["items"] == []
        st, wstats, _ = req(base, "GET", "/_api/stats")
        assert "demo-calm" not in wstats["tests"]

        st, wadm, _ = req(base, "GET", "/_game_admin/api/reviews?status=private", headers=adm)
        assert wadm["total"] == 1
        wi = wadm["items"][0]
        assert wi["isPrivate"] is True and wi["rating"] is None and wi["resultCode"] == ""
        assert wi["tags"] == ["表述温和"]

        # Approved public tab must NOT include private items
        st, padm, _ = req(base, "GET", "/_game_admin/api/reviews?status=approved", headers=adm)
        assert padm["total"] == 0

        # 即使旧审核台发来空回复，也不能改变公开状态
        st, _, _ = req(
            base, "POST", "/_game_admin/api/reviews/reply",
            {"id": rid1, "reply": "  \u200b ", "approve": True}, adm,
        )
        assert st == 400, f"Empty reply unexpectedly approved: {st}"
        st, pub, _ = req(base, "GET", "/_api/reviews?test_id=demo-rhythm")
        assert st == 200 and pub["total"] == 0

        # 9. Admin reply + approve on rid1
        st, _, _ = req(
            base,
            "POST",
            "/_game_admin/api/reviews/reply",
            {"id": rid1, "reply": "收到，下一版会打磨第 3 和第 12 题的措辞。", "approve": True},
            adm,
        )
        assert st == 200
        st, pub, _ = req(base, "GET", "/_api/reviews?test_id=demo-rhythm")
        assert pub["total"] == 1 and pub["showAvg"] is False and pub["avg"] is None
        item = pub["items"][0]
        assert item["tags"] == ["说中了", "细节贴切"]
        assert item["authorReply"].startswith("收到")

        # 10. Concurrent race test on per-IP-per-test quota (limit=3, send 10 simultaneously!)
        def send_race(i: int) -> int:
            code, _, _ = req(
                base,
                "POST",
                "/_api/reviews",
                {"testId": "demo-tea", "rating": 4, "comment": f"并发测试第 {i} 条独特内容"},
                {"X-Real-IP": "203.0.113.77"},
            )
            return code

        with concurrent.futures.ThreadPoolExecutor(max_workers=10) as ex:
            codes = list(ex.map(send_race, range(10)))
        assert codes.count(201) == 3, f"Quota race leaked! {codes}"
        assert codes.count(429) == 7, f"Expected 7x 429, got {codes}"

        # 11. Small-sample suppression threshold on demo-rhythm (30 approved ratings -> showAvg turns True)
        ids_to_approve = []
        for i in range(29):
            c_st, c_b, _ = req(
                base,
                "POST",
                "/_api/reviews",
                {"testId": "demo-rhythm", "rating": 4 if i % 2 == 0 else 5, "comment": f"样本 {i} 体感不错"},
                {"X-Real-IP": f"198.51.200.{i + 1}"},
            )
            assert c_st == 201, (i, c_st, c_b)
            ids_to_approve.append(c_b["id"])
        # Approve 28 first => total 29 (<30)
        req(base, "POST", "/_game_admin/api/reviews/action", {"action": "approve", "ids": ids_to_approve[:28]}, adm)
        st, s29, _ = req(base, "GET", "/_api/stats")
        assert s29["tests"]["demo-rhythm"]["ratingCount"] == 29
        assert s29["tests"]["demo-rhythm"]["showAvg"] is False and s29["tests"]["demo-rhythm"]["avg"] is None
        # Approve 29th => total 30 (>=30)
        req(base, "POST", "/_game_admin/api/reviews/action", {"action": "approve", "ids": [ids_to_approve[28]]}, adm)
        st, s30, _ = req(base, "GET", "/_api/stats")
        assert s30["tests"]["demo-rhythm"]["ratingCount"] == 30
        assert s30["tests"]["demo-rhythm"]["showAvg"] is True and isinstance(s30["tests"]["demo-rhythm"]["avg"], float)

        # 12. Admin summary topAmbiguous + LIKE wildcard escaping + audit log
        st, summ, _ = req(base, "GET", "/_game_admin/api/summary", headers=adm)
        assert st == 200
        amb = {(x["testId"], x["qNo"]): x["count"] for x in summ["topAmbiguous"]}
        assert amb.get(("demo-rhythm", 3)) == 1 and amb.get(("demo-rhythm", 12)) == 1
        assert ("demo-rhythm", 1) not in amb  # True must NOT be coerced to 1!
        assert amb.get(("demo-calm", 4)) == 1

        # LIKE escape check ('%' should not match everything)
        st, esc, _ = req(base, "GET", "/_game_admin/api/reviews?status=all&q=%25", headers=adm)
        assert esc["total"] == 0

        st, aud, _ = req(base, "GET", "/_game_admin/api/audit", headers=adm)
        assert st == 200 and len(aud["items"]) >= 4

        print("[PASS] dev full flow, spam/ZW/hot-reload, wellbeing lock, atomic race 3/10, 30-sample threshold, admin summary/audit")
    finally:
        stop_server(p)


def test_pre_entry_gate(tmp: Path) -> None:
    """Verify Song-paper Turnstile pre-entry gate: 401 -> /_gate -> /_gate/verify -> 204, subnet bind, anti-redirect."""
    p, base = start_server(
        {
            "GAME_ENV": "dev",
            "DEV_ALLOW_NO_TURNSTILE": "1",
            "GATE_ENABLED": "1",
            "GATE_TTL_SEC": "3600",
            "GATE_BRANDS": "127.0.0.1=测试馆|测|安全验证",
            "GAME_DB_PATH": str(tmp / "gate.db"),
            "GAME_HMAC_SECRET_PATH": str(tmp / ".hmac_gate"),
            "GAME_ADMIN_TOKEN": "gate-admin-secret-token-1234567890",
        }
    )
    try:
        # 1. Unverified check returns 401
        st, _, _ = req(base, "GET", "/_gate/check", headers={"X-Real-IP": "203.0.113.10"})
        assert st == 401, f"Expected 401 unverified, got {st}"

        # 2. Gate page renders Song-paper HTML with nonce CSP & noindex
        r_page = urllib.request.urlopen(
            urllib.request.Request(f"{base}/_gate?next=/archives/post-1", headers={"X-Real-IP": "203.0.113.10"}),
            timeout=5,
        )
        body_html = r_page.read().decode("utf-8")
        assert r_page.status == 200
        assert "请先完成人机确认" in body_html and "测试馆" in body_html
        assert "challenges.cloudflare.com" in r_page.headers.get("Content-Security-Policy", "")
        assert "noindex" in r_page.headers.get("X-Robots-Tag", "")

        # 3. Foreign/missing Origin rejected on /_gate/verify
        st, _, _ = req(
            base, "POST", "/_gate/verify",
            {"token": "dev-ok", "next": "/"},
            {"X-Real-IP": "203.0.113.10", "Origin": "https://evil.example"},
        )
        assert st == 403, f"Foreign origin must be 403, got {st}"

        # 4. Valid Origin issues signed HttpOnly cookie & sanitizes open redirect
        st, data, hdrs = req(
            base, "POST", "/_gate/verify",
            {"token": "dev-ok", "next": "//evil.com/phish"},
            {"X-Real-IP": "203.0.113.10", "Origin": base},
        )
        assert st == 200 and data["ok"] is True and data["next"] == "/", (st, data)
        set_cookie = hdrs.get("Set-Cookie", "")
        assert "xj_gate=v1." in set_cookie and "HttpOnly" in set_cookie and "SameSite=Lax" in set_cookie, set_cookie
        cookie_pair = set_cookie.split(";", 1)[0]

        # 5. Same /24 subnet passes /_gate/check with 204
        st, _, _ = req(base, "GET", "/_gate/check", headers={"X-Real-IP": "203.0.113.88", "Cookie": cookie_pair})
        assert st == 204, f"Same /24 subnet should pass 204, got {st}"

        # 6. Different /24 subnet rejected (cookie theft defense)
        st, _, _ = req(base, "GET", "/_gate/check", headers={"X-Real-IP": "198.51.100.5", "Cookie": cookie_pair})
        assert st == 401, f"Different subnet must fail 401, got {st}"

        # 7. Tampered signature rejected
        bad_cookie = cookie_pair[:-2] + ("00" if not cookie_pair.endswith("00") else "ff")
        st, _, _ = req(base, "GET", "/_gate/check", headers={"X-Real-IP": "203.0.113.10", "Cookie": bad_cookie})
        assert st == 401, f"Tampered cookie must fail 401, got {st}"

        # 8. Already verified hitting /_gate redirects cleanly to safe next
        class NoRedirect(urllib.request.HTTPRedirectHandler):
            def redirect_request(self, req, fp, code, msg, headers, newurl):
                return None
        opener = urllib.request.build_opener(NoRedirect())
        try:
            opener.open(
                urllib.request.Request(
                    f"{base}/_gate?next=/archives/post-1",
                    headers={"X-Real-IP": "203.0.113.10", "Cookie": cookie_pair},
                ),
                timeout=5,
            )
            raise AssertionError("Expected 302 redirect for already-verified visitor")
        except urllib.error.HTTPError as e:
            assert e.code == 302 and e.headers.get("Location") == "/archives/post-1", (e.code, e.headers.get("Location"))

        print("[PASS] pre-entry gate: 401 -> HTML nonce CSP -> Origin/redirect defense -> 204 /24 bind -> tamper reject -> 302 bounce")
    finally:
        stop_server(p)


def main() -> None:
    tmp = Path(tempfile.mkdtemp(prefix="xinjing-api-test-"))
    try:
        test_prod_fail_closed(tmp)
        test_dev_full_flow(tmp)
        test_pre_entry_gate(tmp)
        print("ALL GAME-API TESTS PASSED")
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


if __name__ == "__main__":
    main()
