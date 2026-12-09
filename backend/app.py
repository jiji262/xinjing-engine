#!/usr/bin/env python3
"""
心镜 · XinJing Engine · 独立轻量评价与反馈后端服务（Python 3.12 纯标准库，零第三方依赖）

安全与并发设计要点（经三模型红队审查固化）：
1. 有界线程池（默认 16 线程）+ 显式连接队列上限（48），满载立即返回 503 Retry-After，杜绝线程膨胀。
2. 严格套接字读写超时（6s），抵御慢连接（Slowloris）。
3. Cloudflare Turnstile 校验：独立并发信号量（上限 6，超时 4s），严格在 SQLite 事务外调用；
   校验 success / hostname 白名单 / action；生产环境未配置 Secret 时默认 fail-closed 拒绝写入。
4. SQLite WAL + busy_timeout=3000 + 单写锁 + BEGIN IMMEDIATE 原子配额事务；
   50MB 磁盘熔断计入 .db + .db-wal + .db-shm；待审上限 5,000、总行上限 50,000。
5. 独立 rate_events 短期表（48h 自动清理）实现真正滚动 24h 限流（跨午夜不可绕过），
   reviews 表不存任何 IP 或 IP 哈希；共享出口友好（同 IP 同题 24h 限 3 条、全站 1h 限 12 条）。
6. 情绪自评卷（wellbeing）服务端强制 is_private=1 / rating=NULL / result_code=''，永不进入公开接口或均分统计。
7. 公开均分小样本抑制：已审通过满 30 条才对外返回数值均分（管理端始终可见全量实时统计）。
8. Unicode NFKC + 零宽/双向控制字符清洗后再做 SHA-256 去重、引流正则与可热更新敏感词过滤。
9. 管理接口仅认 X-Game-Admin-Token 请求头（恒定时间 hmac.compare_digest 校验，绝不从 URL 读取或写入日志）。
"""

from __future__ import annotations

from contextlib import contextmanager
import datetime
import hashlib
import hmac
import html
import ipaddress
import json
import os
import queue
import re
import secrets
import signal
import socket
import sqlite3
import sys
import threading
import time
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from typing import Any

# -------------------- 配置加载 --------------------
PORT = int(os.environ.get("GAME_API_PORT", "8096"))
BIND_HOST = os.environ.get("GAME_API_BIND", "0.0.0.0")
DB_PATH = Path(os.environ.get("GAME_DB_PATH", "/data/game.db"))
HMAC_SECRET_PATH = Path(os.environ.get("GAME_HMAC_SECRET_PATH", "/data/.hmac_secret"))
BLOCKED_WORDS_PATH = Path(os.environ.get("GAME_BLOCKED_WORDS_PATH", "/data/blocked-words.txt"))
DONATE_DIR = Path(os.environ.get("GAME_DONATE_DIR", "/donate"))
TESTS_META_PATH = Path(os.environ.get("GAME_TESTS_META_PATH", str(Path(__file__).with_name("tests-meta.json"))))

GAME_ENV = os.environ.get("GAME_ENV", "prod").strip().lower()
DEV_ALLOW_NO_TURNSTILE = os.environ.get("DEV_ALLOW_NO_TURNSTILE", "0") == "1" and GAME_ENV == "dev"

TURNSTILE_SITE_KEY = os.environ.get("TURNSTILE_SITE_KEY", "").strip()
TURNSTILE_SECRET_KEY = os.environ.get("TURNSTILE_SECRET_KEY", "").strip()
TURNSTILE_HOSTNAMES = frozenset(
    h.strip().lower()
    for h in os.environ.get("TURNSTILE_HOSTNAMES", "").split(",")
    if h.strip()
)
TURNSTILE_VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify"
TURNSTILE_ACTION = "submit_review"

# 进入前人机检测门（经 nginx auth_request 接入，验证通过后签发 12 小时子网绑定 HMAC Cookie）
GATE_ENABLED = os.environ.get("GATE_ENABLED", "0").strip() == "1"
GATE_TTL_SEC = max(300, min(86400, int(os.environ.get("GATE_TTL_SEC", "43200"))))
GATE_COOKIE_NAME = "xj_gate"
GATE_COOKIE_DOMAIN = os.environ.get("GATE_COOKIE_DOMAIN", "").strip().lower()
GATE_ACTION = "site_gate"
GATE_BRANDS_RAW = os.environ.get("GATE_BRANDS", "").strip()

def _parse_gate_brands(raw: str) -> dict[str, tuple[str, str, str]]:
    out: dict[str, tuple[str, str, str]] = {}
    for entry in raw.split(";"):
        entry = entry.strip()
        if "=" not in entry:
            continue
        host, spec = entry.split("=", 1)
        parts = [p.strip() for p in spec.split("|")]
        if host.strip() and len(parts) >= 2:
            out[host.strip().lower()] = (
                parts[0][:24] or "心镜",
                parts[1][:2] or "镜",
                (parts[2][:40] if len(parts) >= 3 else "安全访问确认"),
            )
    return out

GATE_BRANDS = _parse_gate_brands(GATE_BRANDS_RAW)

DONATE_ENABLED_ENV = os.environ.get("DONATE_ENABLED", "auto").strip().lower()  # 'auto' | 'true' | 'false'
DONATE_NOTE = os.environ.get(
    "DONATE_NOTE",
    "本站全部量表与结果长图永久免费、免登录。若这面镜子曾带给你一点启发或会心一笑，随喜即可，绝无任何额外特权。",
).strip()[:240]

def _load_secret(env_name: str, file_env: str) -> str:
    v = os.environ.get(env_name, "").strip()
    if v:
        return v
    p = os.environ.get(file_env, "").strip()
    if p and Path(p).is_file():
        return Path(p).read_text(encoding="utf-8").strip()
    return ""

ADMIN_TOKEN = _load_secret("GAME_ADMIN_TOKEN", "GAME_ADMIN_TOKEN_FILE")
ADMIN_TOKEN_MIN_LEN = 24

WORKERS = max(4, min(32, int(os.environ.get("GAME_WORKERS", "16"))))
QUEUE_MAX = max(16, min(128, int(os.environ.get("GAME_QUEUE_MAX", "48"))))
SOCKET_TIMEOUT = float(os.environ.get("GAME_SOCKET_TIMEOUT", "6.0"))
MAX_BODY_BYTES = 4096
MAX_ADMIN_BODY_BYTES = 16384

# 容量与防刷配额
MAX_DB_BYTES = int(os.environ.get("GAME_MAX_DB_BYTES", str(50 * 1024 * 1024)))
MAX_PENDING_ROWS = int(os.environ.get("GAME_MAX_PENDING_ROWS", "5000"))
MAX_TOTAL_ROWS = int(os.environ.get("GAME_MAX_TOTAL_ROWS", "50000"))

LIMIT_IP_TEST_24H = int(os.environ.get("GAME_LIMIT_IP_TEST_24H", "3"))
LIMIT_IP_GLOBAL_1H = int(os.environ.get("GAME_LIMIT_IP_GLOBAL_1H", "12"))
LIMIT_TEST_GLOBAL_10M = int(os.environ.get("GAME_LIMIT_TEST_GLOBAL_10M", "15"))
LIMIT_GLOBAL_1M = int(os.environ.get("GAME_LIMIT_GLOBAL_1M", "40"))
MIN_PUBLIC_RATING_COUNT = int(os.environ.get("GAME_MIN_PUBLIC_RATING_COUNT", "30"))
RATE_RETENTION_SEC = 48 * 3600

TURNSTILE_SEM = threading.BoundedSemaphore(6)
DB_WRITE_LOCK = threading.Lock()
_thread_local = threading.local()

# 允许的结构化体感标签白名单
ALLOWED_TAGS_PUBLIC = (
    "说中了",
    "细节贴切",
    "题干好懂",
    "图表直观",
    "愿意分享",
    "结果偏泛",
    "题意含糊",
    "选项不够",
    "题量偏长",
    "有些偏颇",
)
ALLOWED_TAGS_WELLBEING = (
    "题干清晰",
    "表述温和",
    "题意含糊",
    "选项不够",
    "排版建议",
)
ALLOWED_TAGS_SET = frozenset(ALLOWED_TAGS_PUBLIC) | frozenset(ALLOWED_TAGS_WELLBEING)

# -------------------- 量表白名单加载 --------------------
# 私密（wellbeing）量表完全由 tests-meta.json 中的 "wellbeing": true 动态驱动，不在代码里硬编码任何题库 ID。
DEFAULT_PRIVATE_TESTS: frozenset[str] = frozenset()

def _load_tests_meta() -> tuple[dict[str, dict[str, Any]], frozenset[str]]:
    if not TESTS_META_PATH.is_file():
        raise RuntimeError(f"Missing tests metadata file: {TESTS_META_PATH}")
    raw = json.loads(TESTS_META_PATH.read_text(encoding="utf-8"))
    meta: dict[str, dict[str, Any]] = {}
    priv: set[str] = set(DEFAULT_PRIVATE_TESTS)
    for row in raw:
        tid = str(row["id"]).strip()
        meta[tid] = {
            "id": tid,
            "name": str(row.get("name", tid)),
            "shortName": str(row.get("shortName", tid)),
            "cat": str(row.get("cat", "")),
            "qMax": int(row.get("qMax", 200)),
            "wellbeing": bool(row.get("wellbeing", False)),
        }
        if meta[tid]["wellbeing"]:
            priv.add(tid)
    return meta, frozenset(priv)

TESTS_META, PRIVATE_ONLY_TESTS = _load_tests_meta()

# -------------------- 文本清洗与反垃圾 --------------------
_ZERO_WIDTH_RE = re.compile(r"[\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff\u00ad]")
_CTRL_RE = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")
_WS_RE = re.compile(r"\s+")

# 引流 / 广告 / 联系方式正则（在 NFKC + 去零宽文本上匹配）
_SPAM_PATTERNS = (
    re.compile(r"(?:https?://|www\.)\S+", re.I),
    re.compile(r"\b[a-z0-9-]{2,}\.(?:com|cn|net|org|top|xyz|vip|cc|me|io|app|shop|icu)\b", re.I),
    re.compile(r"(?:微信|vx|v信|威信|加v|加微|扣扣|qq|企鹅|电报|telegram|tg|公众号)\s*[:：号+]?\s*[a-z0-9_-]{4,}", re.I),
    re.compile(r"(?<!\d)1[3-9]\d[\s.-]?\d{4}[\s.-]?\d{4}(?!\d)"),
    re.compile(r"(?:刷单|兼职日结|代开发票|博彩|棋牌|色情|裸聊|网贷|包过|引流推广)", re.I),
)

_bw_lock = threading.Lock()
_bw_mtime: float = -1.0
_bw_words: tuple[str, ...] = ()

def _get_blocked_words() -> tuple[str, ...]:
    global _bw_mtime, _bw_words
    try:
        st = BLOCKED_WORDS_PATH.stat()
    except OSError:
        return ()
    if st.st_mtime == _bw_mtime:
        return _bw_words
    with _bw_lock:
        try:
            st = BLOCKED_WORDS_PATH.stat()
            if st.st_mtime == _bw_mtime:
                return _bw_words
            words = []
            for line in BLOCKED_WORDS_PATH.read_text(encoding="utf-8", errors="ignore").splitlines():
                w = _normalize_for_match(line)
                if len(w) >= 2 and not w.startswith("#"):
                    words.append(w)
            _bw_words = tuple(words[:5000])
            _bw_mtime = st.st_mtime
        except OSError:
            pass
    return _bw_words

def _clean_display(text: Any, max_len: int) -> str:
    if not isinstance(text, str):
        return ""
    s = _ZERO_WIDTH_RE.sub("", text)
    s = _CTRL_RE.sub("", s)
    s = s.replace("\r\n", " ").replace("\r", " ").replace("\n", " ")
    s = _WS_RE.sub(" ", s).strip()
    return s[:max_len]

def _normalize_for_match(text: str) -> str:
    s = _ZERO_WIDTH_RE.sub("", text)
    s = unicodedata.normalize("NFKC", s).lower()
    s = _WS_RE.sub("", s)
    return s

def _check_spam_or_blocked(text: str) -> str | None:
    if not text:
        return None
    nfkc = unicodedata.normalize("NFKC", _ZERO_WIDTH_RE.sub("", text))
    for pat in _SPAM_PATTERNS:
        if pat.search(nfkc):
            return "内容疑似包含网址、联系方式或推广信息，请修改后再提交"
    compact = _normalize_for_match(text)
    for w in _get_blocked_words():
        if w in compact:
            return "内容包含受限词汇，请调整措辞后再提交"
    return None

def _content_hash(text: str) -> str:
    compact = _normalize_for_match(text)
    if not compact:
        return ""
    return hashlib.sha256(compact.encode("utf-8")).hexdigest()[:32]

# -------------------- HMAC 密钥（不存明文 IP） --------------------
def _load_or_create_hmac_key() -> bytes:
    env_key = os.environ.get("GAME_HMAC_SECRET", "").strip()
    if len(env_key) >= 32:
        return env_key.encode("utf-8")
    HMAC_SECRET_PATH.parent.mkdir(parents=True, exist_ok=True)
    if HMAC_SECRET_PATH.is_file():
        data = HMAC_SECRET_PATH.read_bytes().strip()
        if len(data) >= 32:
            return data
    fresh = secrets.token_hex(32).encode("ascii")
    fd = os.open(str(HMAC_SECRET_PATH), os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    try:
        os.write(fd, fresh)
    finally:
        os.close(fd)
    return fresh

HMAC_KEY: bytes = b""

def _get_hmac_key() -> bytes:
    global HMAC_KEY
    if not HMAC_KEY:
        HMAC_KEY = _load_or_create_hmac_key()
    return HMAC_KEY

def _hash_ip(ip_str: str) -> str:
    clean = (ip_str or "unknown").strip()[:64]
    return hmac.new(_get_hmac_key(), clean.encode("utf-8"), hashlib.sha256).hexdigest()[:32]

# -------------------- SQLite 初始化与连接管理 --------------------
SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS reviews (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    test_id TEXT NOT NULL,
    tier_count INTEGER NOT NULL DEFAULT 0,
    rating INTEGER,
    tags_json TEXT NOT NULL DEFAULT '[]',
    flagged_qs TEXT NOT NULL DEFAULT '[]',
    comment TEXT NOT NULL DEFAULT '',
    nickname TEXT NOT NULL DEFAULT '',
    result_code TEXT NOT NULL DEFAULT '',
    is_private INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','hidden')),
    author_reply TEXT NOT NULL DEFAULT '',
    reply_at INTEGER,
    content_hash TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL,
    reviewed_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_reviews_public ON reviews(test_id, status, is_private, id DESC);
CREATE INDEX IF NOT EXISTS idx_reviews_status ON reviews(status, is_private, id DESC);
CREATE INDEX IF NOT EXISTS idx_reviews_created ON reviews(created_at DESC);

CREATE TABLE IF NOT EXISTS rate_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ip_hmac TEXT NOT NULL,
    test_id TEXT NOT NULL,
    content_hash TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_rate_ip_time ON rate_events(ip_hmac, created_at);
CREATE INDEX IF NOT EXISTS idx_rate_test_time ON rate_events(test_id, created_at);
CREATE INDEX IF NOT EXISTS idx_rate_time ON rate_events(created_at);

CREATE TABLE IF NOT EXISTS audit_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    action TEXT NOT NULL,
    target_ids TEXT NOT NULL,
    detail TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_audit_time ON audit_log(id DESC);
"""

def _open_conn(readonly: bool = False) -> sqlite3.Connection:
    conn = sqlite3.connect(str(DB_PATH), timeout=3.0, isolation_level=None, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA busy_timeout = 3000")
    conn.execute("PRAGMA foreign_keys = ON")
    conn.execute("PRAGMA temp_store = MEMORY")
    if readonly:
        conn.execute("PRAGMA query_only = ON")
    else:
        conn.execute("PRAGMA journal_mode = WAL")
        conn.execute("PRAGMA synchronous = NORMAL")
    return conn

def init_db() -> None:
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    with DB_WRITE_LOCK:
        c = _open_conn(readonly=False)
        try:
            c.executescript(SCHEMA_SQL)
            prune_rate_events(c)
        finally:
            c.close()

def prune_rate_events(conn: sqlite3.Connection) -> None:
    cutoff = int(time.time()) - RATE_RETENTION_SEC
    conn.execute("DELETE FROM rate_events WHERE created_at <= ?", (cutoff,))


@contextmanager
def rate_event_maintenance(interval: float = 60):
    stopped = threading.Event()

    def run() -> None:
        while not stopped.wait(interval):
            try:
                with DB_WRITE_LOCK:
                    prune_rate_events(get_write_conn())
            except sqlite3.Error as error:
                print(f"rate_events cleanup failed: {type(error).__name__}", file=sys.stderr)

    worker = threading.Thread(target=run, name="rate-retention", daemon=True)
    worker.start()
    try:
        yield
    finally:
        stopped.set()
        worker.join()


_write_conn: sqlite3.Connection | None = None

def get_write_conn() -> sqlite3.Connection:
    global _write_conn
    if _write_conn is None:
        _write_conn = _open_conn(readonly=False)
    return _write_conn

def get_read_conn() -> sqlite3.Connection:
    c = getattr(_thread_local, "ro_conn", None)
    if c is None:
        c = _open_conn(readonly=True)
        _thread_local.ro_conn = c
    return c

def db_total_bytes() -> int:
    total = 0
    for suffix in ("", "-wal", "-shm"):
        p = Path(str(DB_PATH) + suffix)
        try:
            total += p.stat().st_size
        except OSError:
            pass
    return total

# -------------------- 统计短缓存（15s） --------------------
_stats_lock = threading.Lock()
_stats_cache_at = 0.0
_stats_cache_body: bytes = b""

def invalidate_stats_cache() -> None:
    global _stats_cache_at
    with _stats_lock:
        _stats_cache_at = 0.0

def get_public_stats_bytes() -> bytes:
    global _stats_cache_at, _stats_cache_body
    now = time.monotonic()
    if _stats_cache_body and (now - _stats_cache_at) < 15.0:
        return _stats_cache_body
    with _stats_lock:
        if _stats_cache_body and (time.monotonic() - _stats_cache_at) < 15.0:
            return _stats_cache_body
        c = get_read_conn()
        rows = c.execute(
            """
            SELECT test_id,
                   COUNT(*) AS cnt,
                   COUNT(rating) AS r_cnt,
                   AVG(rating) AS r_avg
            FROM reviews
            WHERE status = 'approved' AND is_private = 0
            GROUP BY test_id
            """
        ).fetchall()
        out: dict[str, dict[str, Any]] = {}
        for r in rows:
            tid = r["test_id"]
            if tid in PRIVATE_ONLY_TESTS or tid not in TESTS_META:
                continue
            r_cnt = int(r["r_cnt"] or 0)
            show_avg = r_cnt >= MIN_PUBLIC_RATING_COUNT and r["r_avg"] is not None
            out[tid] = {
                "count": int(r["cnt"] or 0),
                "ratingCount": r_cnt,
                "avg": round(float(r["r_avg"]), 2) if show_avg else None,
                "showAvg": show_avg,
            }
        payload = {
            "tests": out,
            "minPublicRatingCount": MIN_PUBLIC_RATING_COUNT,
            "generatedAt": int(time.time()),
        }
        _stats_cache_body = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        _stats_cache_at = time.monotonic()
        return _stats_cache_body

# -------------------- 收款码自动检测（缺图自动隐藏） --------------------
def detect_donate_config() -> dict[str, Any]:
    if DONATE_ENABLED_ENV == "false":
        return {"enabled": False, "wechatUrl": "", "alipayUrl": "", "note": ""}
    wechat = ""
    alipay = ""
    for ext in ("webp", "png", "jpg", "jpeg"):
        if not wechat and (DONATE_DIR / f"wechat.{ext}").is_file():
            wechat = f"/donate/wechat.{ext}"
        if not alipay and (DONATE_DIR / f"alipay.{ext}").is_file():
            alipay = f"/donate/alipay.{ext}"
    has_any = bool(wechat or alipay)
    return {
        "enabled": has_any if DONATE_ENABLED_ENV in ("auto", "true") else False,
        "wechatUrl": wechat,
        "alipayUrl": alipay,
        "note": DONATE_NOTE if has_any else "",
    }

# -------------------- Turnstile 校验（严格事务外 + 并发信号量） --------------------
def verify_turnstile(
    token: str,
    remote_ip: str,
    expected_action: str = TURNSTILE_ACTION,
    expected_host: str = "",
) -> tuple[bool, int, str]:
    if DEV_ALLOW_NO_TURNSTILE:
        return True, 200, "ok"
    if not TURNSTILE_SECRET_KEY or not TURNSTILE_SITE_KEY:
        return False, 503, "人机验证暂未开启（站长尚未配置密钥）"
    if not token or len(token) > 2048:
        return False, 400, "请先完成人机验证后再继续"

    acquired = TURNSTILE_SEM.acquire(timeout=1.5)
    if not acquired:
        return False, 503, "人机验证请求繁忙，请稍后重试"
    try:
        form = urllib.parse.urlencode(
            {
                "secret": TURNSTILE_SECRET_KEY,
                "response": token,
                "remoteip": remote_ip,
            }
        ).encode("utf-8")
        req = urllib.request.Request(
            TURNSTILE_VERIFY_URL,
            data=form,
            headers={"Content-Type": "application/x-www-form-urlencoded", "User-Agent": "xinjing-game-api/1"},
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=4.0) as resp:
            raw = resp.read(8192)
        data = json.loads(raw.decode("utf-8", errors="replace"))
    except (urllib.error.URLError, TimeoutError, socket.timeout, ValueError, OSError):
        return False, 503, "人机验证服务暂时不可达，请稍后重试"
    finally:
        TURNSTILE_SEM.release()

    if not isinstance(data, dict) or data.get("success") is not True:
        return False, 403, "人机验证未通过，请刷新验证后重试"
    host = str(data.get("hostname", "")).strip().lower()
    if TURNSTILE_HOSTNAMES and host not in TURNSTILE_HOSTNAMES:
        return False, 403, "人机验证来源域名不匹配"
    if expected_host and host != expected_host.strip().lower():
        return False, 403, "人机验证主机不匹配"
    action = str(data.get("action", "")).strip()
    if action != expected_action:
        return False, 403, "人机验证动作不匹配"
    return True, 200, "ok"

# -------------------- 进入前人机检测门（签名子网 Cookie + 宋刻宣纸验证页） --------------------
def _gate_is_active() -> bool:
    if not GATE_ENABLED:
        return False
    return bool(TURNSTILE_SITE_KEY and TURNSTILE_SECRET_KEY) or DEV_ALLOW_NO_TURNSTILE

def _ip_subnet(ip_str: str) -> str:
    raw = (ip_str or "").strip()
    try:
        addr = ipaddress.ip_address(raw)
        if isinstance(addr, ipaddress.IPv4Address):
            return str(ipaddress.ip_network(f"{addr}/24", strict=False))
        return str(ipaddress.ip_network(f"{addr}/48", strict=False))
    except ValueError:
        return raw[:48] or "unknown"

def _mint_gate_cookie(ip_str: str, ttl: int = GATE_TTL_SEC) -> str:
    exp = int(time.time()) + max(60, int(ttl))
    key = _get_hmac_key()
    net_tag = hmac.new(key, f"gate_net:{_ip_subnet(ip_str)}".encode("utf-8"), hashlib.sha256).hexdigest()[:16]
    payload = f"v1.{exp}.{net_tag}"
    sig = hmac.new(key, f"gate_tok:{payload}".encode("utf-8"), hashlib.sha256).hexdigest()[:32]
    return f"{payload}.{sig}"

def _extract_cookie(cookie_header: str, name: str) -> str:
    if not cookie_header:
        return ""
    for part in cookie_header.split(";"):
        item = part.strip()
        if not item or "=" not in item:
            continue
        k, v = item.split("=", 1)
        if k.strip() == name:
            return v.strip()
    return ""

def _verify_gate_cookie(cookie_header: str, ip_str: str) -> bool:
    val = _extract_cookie(cookie_header, GATE_COOKIE_NAME)
    if not val or len(val) > 128:
        return False
    parts = val.split(".")
    if len(parts) != 4 or parts[0] != "v1":
        return False
    _, exp_s, net_tag, sig = parts
    try:
        exp = int(exp_s)
    except ValueError:
        return False
    if exp <= int(time.time()):
        return False
    key = _get_hmac_key()
    expected_net = hmac.new(key, f"gate_net:{_ip_subnet(ip_str)}".encode("utf-8"), hashlib.sha256).hexdigest()[:16]
    if not hmac.compare_digest(net_tag, expected_net):
        return False
    payload = f"v1.{exp_s}.{net_tag}"
    expected_sig = hmac.new(key, f"gate_tok:{payload}".encode("utf-8"), hashlib.sha256).hexdigest()[:32]
    return hmac.compare_digest(sig, expected_sig)

_NEXT_SAFE_CHARS = "/?#=&%+:@!$'()*,;~-._"
_BACKSLASH = chr(92)
# 写进 <script> 的 JSON 额外转义 < > &（json.dumps(ensure_ascii=True) 已把 U+2028/2029 等非 ASCII 全部转成 uXXXX 转义）
_INLINE_SCRIPT_ESC = {ord(c): _BACKSLASH + "u%04x" % ord(c) for c in "<>&"}

def _safe_next_url(raw: str) -> str:
    """站内相对路径白名单：拒绝协议相对 // 、反斜杠（浏览器会当 / 处理）、控制字符、行/段分隔符与 /_gate 自环；
    非 ASCII 字符重新百分号编码，保证可安全写入 Location 头与内联 JSON。"""
    s = (raw or "/").strip()
    if not s or len(s) > 512:
        return "/"
    if not s.startswith("/") or s.startswith("//") or s.startswith("/_gate"):
        return "/"
    if _BACKSLASH in s or any(ord(ch) < 32 or ord(ch) == 127 or ord(ch) in (0x2028, 0x2029) for ch in s):
        return "/"
    s = urllib.parse.quote(s, safe=_NEXT_SAFE_CHARS)
    if len(s) > 1024 or s.startswith("//"):
        return "/"
    return s

def _json_for_inline_script(obj: Any) -> str:
    """杜绝 </script> 与 <!-- 解析器状态逃逸：内联 JSON 中不出现任何 < > & 与非 ASCII 原字符。"""
    return json.dumps(obj, ensure_ascii=True).translate(_INLINE_SCRIPT_ESC)

def _req_host_clean(host_hdr: str) -> str:
    h = (host_hdr or "").strip().lower()
    if ":" in h:
        h = h.split(":", 1)[0]
    return h[:128]

def _render_gate_html(host: str, safe_next: str, nonce: str) -> bytes:
    brand_name, seal_ch, sub = GATE_BRANDS.get(host, ("心镜", "镜", "安全访问确认"))
    site_key = TURNSTILE_SITE_KEY if (TURNSTILE_SITE_KEY and TURNSTILE_SECRET_KEY) else ""
    dev_mode = DEV_ALLOW_NO_TURNSTILE and not site_key
    ttl_hours = max(1, round(GATE_TTL_SEC / 3600))
    cfg_json = _json_for_inline_script(
        {
            "siteKey": site_key,
            "action": GATE_ACTION,
            "next": safe_next,
            "dev": dev_mode,
        }
    )
    page = f"""<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="color-scheme" content="light only">
<meta name="theme-color" content="#f3efe4">
<meta name="robots" content="noindex, nofollow, noarchive">
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='4' fill='%23a8493b'/%3E%3Crect x='3' y='3' width='26' height='26' rx='2' fill='none' stroke='%23faf7ee' stroke-opacity='.55' stroke-width='1.5'/%3E%3C/svg%3E">
<title>访问确认 · {html.escape(brand_name)}</title>
<link rel="stylesheet" href="/fonts.css">
<style>
:root{{color-scheme:light only;--bg:#f3efe4;--surface:#faf7ee;--ink:#1e2a24;--ink2:#444b43;--muted:#646860;--dai:#3f5f57;--seal:#a8493b;--wu:rgba(34,38,32,.68);--wen:rgba(34,38,32,.26)}}
*{{box-sizing:border-box}}
body{{margin:0;min-height:100svh;display:grid;place-items:center;padding:24px 16px;background:var(--bg);color:var(--ink);font:400 15px/1.7 "LXGW WenKai Screen","KaiTi","STKaiti","PingFang SC","Microsoft YaHei",serif;-webkit-font-smoothing:antialiased;background-image:url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='160' height='160'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.85' numOctaves='2' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 0.44 0 0 0 0 0.36 0 0 0 0 0.24 0 0 0 .045 0'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>");background-size:128px 128px}}
.card{{position:relative;width:100%;max-width:440px;padding:30px 26px 26px;background:var(--surface);border:1px solid rgba(40,44,36,.14);border-top:2px solid var(--wu);border-bottom:2px solid var(--wu);border-radius:4px;text-align:center}}
.card::before,.card::after{{content:"";position:absolute;left:12px;right:12px;height:1px;background:var(--wen)}}
.card::before{{top:4px}}.card::after{{bottom:4px}}
.brand{{display:inline-flex;align-items:center;gap:10px;margin-bottom:14px}}
.seal{{display:grid;place-items:center;width:30px;height:30px;background:var(--seal);color:#faf7ee;font-size:16px;border-radius:3px;box-shadow:inset 0 0 0 2px var(--seal),inset 0 0 0 3px rgba(250,247,238,.5)}}
.bname{{font-size:20px;letter-spacing:.12em}}
h1{{margin:0 0 8px;font-size:21px;font-weight:400;letter-spacing:.05em}}
.lead{{margin:0 0 20px;font-size:14px;color:var(--ink2)}}
.widget{{min-height:68px;display:flex;align-items:center;justify-content:center;margin:0 auto 14px}}
.status{{min-height:22px;margin:0;font-size:13.5px;color:var(--dai)}}
.status.is-err{{color:var(--seal)}}
.btn{{display:inline-flex;align-items:center;justify-content:center;min-height:40px;padding:0 20px;margin-top:10px;font:inherit;font-size:14px;color:#faf7ee;background:var(--ink);border:0;border-radius:4px;cursor:pointer}}
.btn:hover{{background:var(--dai)}}
.btn[hidden]{{display:none}}
.foot{{margin:18px 0 0;padding-top:12px;border-top:1px solid rgba(40,44,36,.12);font-size:12px;color:var(--muted)}}
</style>
</head>
<body>
<main class="card">
  <div class="brand"><span class="seal" aria-hidden="true">{html.escape(seal_ch)}</span><span class="bname">{html.escape(brand_name)}</span></div>
  <h1>请先完成人机确认</h1>
  <p class="lead">为防止恶意刷接口与爬虫抓取，进入「{html.escape(brand_name)} · {html.escape(sub)}」前请稍候完成一次安全确认，通过后 {ttl_hours} 小时内免重复验证。</p>
  <div class="widget" id="ts-box"></div>
  <p class="status" id="st" role="status">正在加载安全验证…</p>
  <button class="btn" id="retry-btn" type="button" hidden>重新验证</button>
  <noscript><p class="status is-err">请开启浏览器 JavaScript 后刷新本页完成访问确认。</p></noscript>
  <p class="foot">仅用于安全防护 · 不收集个人隐私</p>
</main>
<script nonce="{html.escape(nonce)}">
(function(){{
  var cfg={cfg_json};
  var st=document.getElementById('st');
  var box=document.getElementById('ts-box');
  var retry=document.getElementById('retry-btn');
  var wid=null, busy=false;
  function setMsg(t,err){{ st.textContent=t; st.className='status'+(err?' is-err':''); }}
  function submitToken(tok){{
    if(busy) return;
    busy=true;
    retry.hidden=true;
    setMsg('确认中，即将进入…',false);
    fetch('/_gate/verify',{{
      method:'POST',
      credentials:'same-origin',
      headers:{{'Content-Type':'application/json','Accept':'application/json'}},
      body:JSON.stringify({{token:tok,next:cfg.next}})
    }}).then(function(r){{
      return r.json().catch(function(){{return {{}};}}).then(function(d){{return {{ok:r.ok,d:d}};}});
    }}).then(function(res){{
      if(res.ok && res.d && res.d.ok){{
        setMsg('已确认，正在进入…',false);
        var dest=(res.d.next||cfg.next||'/')+(window.location.hash||'');
        window.location.replace(dest);
      }}else{{
        busy=false;
        setMsg((res.d&&res.d.message)||'验证未通过，请重试',true);
        retry.hidden=false;
      }}
    }}).catch(function(){{
      busy=false;
      setMsg('网络连接波动，请点击重试',true);
      retry.hidden=false;
    }});
  }}
  retry.addEventListener('click',function(){{
    busy=false;
    retry.hidden=true;
    if(cfg.dev){{ submitToken('dev-ok'); return; }}
    if(window.turnstile && wid!=null){{ setMsg('请完成下方验证',false); window.turnstile.reset(wid); }}
    else{{ window.location.reload(); }}
  }});
  if(cfg.dev){{
    setMsg('开发模式：点击下方按钮模拟通过',false);
    retry.textContent='确认进入';
    retry.hidden=false;
    return;
  }}
  if(!cfg.siteKey){{
    setMsg('人机验证暂未配置，请稍后再试',true);
    return;
  }}
  window.__xjGateReady=function(){{
    if(!window.turnstile){{ setMsg('验证组件加载失败，请刷新重试',true); retry.hidden=false; return; }}
    var isPcWx=/(WindowsWechat|MacWechat)/i.test(navigator.userAgent||'');
    setMsg(isPcWx?'正在核验（电脑版微信内置浏览器偶发不兼容，失败请点右上角用默认浏览器打开）':'正在自动核验，如出现勾选框请轻点确认',false);
    wid=window.turnstile.render(box,{{
      sitekey:cfg.siteKey,
      action:cfg.action,
      theme:'light',
      retry:'auto',
      'retry-interval':4000,
      callback:function(tok){{ submitToken(tok); }},
      'expired-callback':function(){{ busy=false; setMsg('验证已过期，请重新确认',true); retry.hidden=false; }},
      'error-callback':function(code){{
        busy=false;
        var c=String(code||'');
        if(c==='110200'){{
          setMsg('错误码 110200：当前域名尚未加入 Cloudflare Turnstile 白名单。',true);
        }}else if(isPcWx){{
          setMsg('电脑版微信内置浏览器验证失败（错误码 '+(c||'未知')+'），请点右上角「在默认浏览器中打开」。',true);
        }}else{{
          setMsg('验证未通过（错误码 '+(c||'未知')+'），如开了代理或广告拦截可暂关后重试，或换默认浏览器打开。',true);
        }}
        retry.hidden=false;
      }}
    }});
  }};
  var s=document.createElement('script');
  s.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=__xjGateReady';
  s.async=true; s.defer=true;
  s.onerror=function(){{ setMsg('无法连接安全验证服务，请稍后刷新',true); retry.hidden=false; }};
  document.head.appendChild(s);
}})();
</script>
</body>
</html>"""
    return page.encode("utf-8")

def _iso(ts: int | None) -> str:
    if not ts:
        return ""
    return datetime.datetime.fromtimestamp(int(ts), tz=datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

def _serialize_public_review(r: sqlite3.Row) -> dict[str, Any]:
    return {
        "id": r["id"],
        "testId": r["test_id"],
        "tierCount": r["tier_count"],
        "rating": r["rating"],
        "tags": json.loads(r["tags_json"] or "[]"),
        "comment": r["comment"],
        "nickname": r["nickname"] or "匿名访客",
        "resultCode": r["result_code"],
        "authorReply": r["author_reply"],
        "replyAt": _iso(r["reply_at"]),
        "createdAt": _iso(r["created_at"]),
    }

def _serialize_admin_review(r: sqlite3.Row) -> dict[str, Any]:
    meta = TESTS_META.get(r["test_id"], {})
    return {
        "id": r["id"],
        "testId": r["test_id"],
        "testName": meta.get("shortName") or meta.get("name") or r["test_id"],
        "tierCount": r["tier_count"],
        "rating": r["rating"],
        "tags": json.loads(r["tags_json"] or "[]"),
        "flaggedQs": json.loads(r["flagged_qs"] or "[]"),
        "comment": r["comment"],
        "nickname": r["nickname"] or "匿名访客",
        "resultCode": r["result_code"],
        "isPrivate": bool(r["is_private"]),
        "status": r["status"],
        "authorReply": r["author_reply"],
        "replyAt": _iso(r["reply_at"]),
        "createdAt": _iso(r["created_at"]),
        "reviewedAt": _iso(r["reviewed_at"]),
    }

# -------------------- HTTP 处理器 --------------------
class GameApiHandler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    server_version = "xinjing"
    sys_version = ""

    def log_message(self, fmt: str, *args: Any) -> None:
        # 隐私保护：禁止打印客户端 IP、请求头、令牌或评论正文
        return

    def _client_ip(self) -> str:
        # 仅信任前置 nginx 覆写的 X-Real-IP（nginx 层已校验证实来自 Cloudflare 网段）
        xri = self.headers.get("X-Real-IP", "").strip()
        if xri:
            return xri.split(",")[0].strip()[:64]
        return str(self.client_address[0])[:64]

    def _send_bytes(self, status: int, body: bytes, ctype: str = "application/json; charset=utf-8", extra: dict[str, str] | None = None) -> None:
        self.send_response(status)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Connection", "close")
        if extra:
            for k, v in extra.items():
                self.send_header(k, v)
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)
        self.close_connection = True

    def _send_json(self, status: int, data: Any, extra: dict[str, str] | None = None) -> None:
        body = json.dumps(data, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        self._send_bytes(status, body, extra=extra)

    def _read_json(self, limit: int) -> tuple[dict[str, Any] | None, int, str]:
        ctype = (self.headers.get("Content-Type") or "").split(";")[0].strip().lower()
        if ctype != "application/json":
            return None, 415, "请使用 application/json 格式提交"
        try:
            clen = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            return None, 400, "无效的 Content-Length"
        if clen <= 0 or clen > limit:
            return None, 413 if clen > limit else 400, "请求体为空或超出长度限制"
        raw = self.rfile.read(clen)
        try:
            obj = json.loads(raw.decode("utf-8"))
        except (UnicodeDecodeError, ValueError):
            return None, 400, "JSON 格式解析失败"
        if not isinstance(obj, dict):
            return None, 400, "请求体必须是 JSON 对象"
        return obj, 200, "ok"

    def _check_admin(self) -> bool:
        if len(ADMIN_TOKEN) < ADMIN_TOKEN_MIN_LEN:
            self._send_json(503, {"error": "admin_unconfigured", "message": "管理令牌未配置或强度不足"})
            return False
        got = (self.headers.get("X-Game-Admin-Token") or "").strip()
        if not got or not hmac.compare_digest(got.encode("utf-8"), ADMIN_TOKEN.encode("utf-8")):
            self._send_json(401, {"error": "unauthorized", "message": "未授权的管理请求"})
            return False
        return True

    def do_HEAD(self) -> None:
        self.do_GET()

    def do_GET(self) -> None:
        try:
            parsed = urllib.parse.urlsplit(self.path)
            path = parsed.path
            qs = urllib.parse.parse_qs(parsed.query, keep_blank_values=False)

            if path == "/_api/health":
                self._send_json(200, {"ok": True})
                return

            # ---------- 进入前人机检测门（/_gate/check 仅限 nginx 内部 auth_request） ----------
            if path == "/_gate/check":
                if not _gate_is_active():
                    self._send_bytes(204, b"", ctype="text/plain; charset=utf-8")
                    return
                if _verify_gate_cookie(self.headers.get("Cookie", ""), self._client_ip()):
                    self._send_bytes(204, b"", ctype="text/plain; charset=utf-8")
                else:
                    self._send_bytes(401, b"", ctype="text/plain; charset=utf-8")
                return

            if path == "/_gate":
                safe_next = _safe_next_url(qs.get("next", ["/"])[0])
                if not _gate_is_active() or _verify_gate_cookie(self.headers.get("Cookie", ""), self._client_ip()):
                    self._send_bytes(
                        302,
                        b"",
                        ctype="text/plain; charset=utf-8",
                        extra={"Location": safe_next, "X-Robots-Tag": "noindex, nofollow, noarchive"},
                    )
                    return
                host = _req_host_clean(self.headers.get("Host", ""))
                nonce = secrets.token_urlsafe(16)
                html_bytes = _render_gate_html(host, safe_next, nonce)
                csp = (
                    f"default-src 'self'; script-src 'nonce-{nonce}' https://challenges.cloudflare.com; "
                    "style-src 'self' 'unsafe-inline'; font-src 'self'; frame-src https://challenges.cloudflare.com; "
                    "connect-src 'self' https://challenges.cloudflare.com; img-src 'self' data:; "
                    "base-uri 'self'; form-action 'self'; object-src 'none'; frame-ancestors 'none'"
                )
                self._send_bytes(
                    200,
                    html_bytes,
                    ctype="text/html; charset=utf-8",
                    extra={
                        "Content-Security-Policy": csp,
                        "X-Frame-Options": "DENY",
                        "X-Robots-Tag": "noindex, nofollow, noarchive",
                    },
                )
                return

            if path == "/_api/config":
                turnstile_ready = bool(TURNSTILE_SITE_KEY and TURNSTILE_SECRET_KEY) or DEV_ALLOW_NO_TURNSTILE
                self._send_json(
                    200,
                    {
                        "turnstileEnabled": bool(TURNSTILE_SITE_KEY and TURNSTILE_SECRET_KEY),
                        "turnstileSiteKey": TURNSTILE_SITE_KEY if (TURNSTILE_SITE_KEY and TURNSTILE_SECRET_KEY) else "",
                        "feedbackOpen": turnstile_ready,
                        "devBypass": DEV_ALLOW_NO_TURNSTILE,
                        "donate": detect_donate_config(),
                        "privateOnlyTests": sorted(PRIVATE_ONLY_TESTS),
                        "minPublicRatingCount": MIN_PUBLIC_RATING_COUNT,
                        "tagsPublic": list(ALLOWED_TAGS_PUBLIC),
                        "tagsWellbeing": list(ALLOWED_TAGS_WELLBEING),
                    },
                )
                return

            if path == "/_api/stats":
                self._send_bytes(200, get_public_stats_bytes())
                return

            if path == "/_gate/verify":
                self._handle_gate_verify()
                return
            if path == "/_api/reviews":
                tid = (qs.get("test_id", [""])[0] or "").strip()
                if tid not in TESTS_META:
                    self._send_json(400, {"error": "invalid_test", "message": "未知量表 ID"})
                    return
                if tid in PRIVATE_ONLY_TESTS:
                    self._send_json(200, {"items": [], "privateOnly": True, "hasMore": False, "total": 0})
                    return
                try:
                    limit = max(1, min(30, int(qs.get("limit", ["15"])[0])))
                    before = int(qs.get("before", ["0"])[0])
                except ValueError:
                    self._send_json(400, {"error": "invalid_param"})
                    return
                c = get_read_conn()
                if before > 0:
                    rows = c.execute(
                        """
                        SELECT * FROM reviews
                        WHERE test_id = ? AND status = 'approved' AND is_private = 0 AND id < ?
                        ORDER BY id DESC LIMIT ?
                        """,
                        (tid, before, limit + 1),
                    ).fetchall()
                else:
                    rows = c.execute(
                        """
                        SELECT * FROM reviews
                        WHERE test_id = ? AND status = 'approved' AND is_private = 0
                        ORDER BY id DESC LIMIT ?
                        """,
                        (tid, limit + 1),
                    ).fetchall()
                has_more = len(rows) > limit
                rows = rows[:limit]
                total_row = c.execute(
                    "SELECT COUNT(*) AS cnt, COUNT(rating) AS r_cnt, AVG(rating) AS r_avg FROM reviews WHERE test_id = ? AND status = 'approved' AND is_private = 0",
                    (tid,),
                ).fetchone()
                r_cnt = int(total_row["r_cnt"] or 0)
                show_avg = r_cnt >= MIN_PUBLIC_RATING_COUNT and total_row["r_avg"] is not None
                self._send_json(
                    200,
                    {
                        "items": [_serialize_public_review(r) for r in rows],
                        "privateOnly": False,
                        "hasMore": has_more,
                        "total": int(total_row["cnt"] or 0),
                        "ratingCount": r_cnt,
                        "avg": round(float(total_row["r_avg"]), 2) if show_avg else None,
                        "showAvg": show_avg,
                    },
                )
                return

            # ---------- 私有管理读接口 ----------
            if path.startswith("/_game_admin/api/"):
                if not self._check_admin():
                    return
                if path == "/_game_admin/api/summary":
                    self._handle_admin_summary()
                    return
                if path == "/_game_admin/api/reviews":
                    self._handle_admin_list(qs)
                    return
                if path == "/_game_admin/api/audit":
                    try:
                        lim = max(1, min(100, int(qs.get("limit", ["40"])[0])))
                    except ValueError:
                        lim = 40
                    rows = get_read_conn().execute(
                        "SELECT * FROM audit_log ORDER BY id DESC LIMIT ?", (lim,)
                    ).fetchall()
                    self._send_json(
                        200,
                        {
                            "items": [
                                {
                                    "id": r["id"],
                                    "action": r["action"],
                                    "targetIds": r["target_ids"],
                                    "detail": r["detail"],
                                    "createdAt": _iso(r["created_at"]),
                                }
                                for r in rows
                            ]
                        },
                    )
                    return

            self._send_json(404, {"error": "not_found"})
        except Exception:
            self._send_json(500, {"error": "internal_error", "message": "服务内部异常"})

    def do_POST(self) -> None:
        try:
            path = urllib.parse.urlsplit(self.path).path
            if path == "/_gate/verify":
                self._handle_gate_verify()
                return
            if path == "/_api/reviews":
                self._handle_submit_review()
                return
            if path.startswith("/_game_admin/api/"):
                if not self._check_admin():
                    return
                if path == "/_game_admin/api/reviews/action":
                    self._handle_admin_action()
                    return
                if path == "/_game_admin/api/reviews/reply":
                    self._handle_admin_reply()
                    return
            self._send_json(404, {"error": "not_found"})
        except Exception:
            self._send_json(500, {"error": "internal_error", "message": "服务内部异常"})

    def _handle_gate_verify(self) -> None:
        if not _gate_is_active():
            self._send_json(200, {"ok": True, "next": "/"})
            return
        body, st, msg = self._read_json(MAX_BODY_BYTES)
        if body is None:
            self._send_json(st, {"error": "bad_request", "message": msg})
            return
        req_host = _req_host_clean(self.headers.get("Host", ""))
        origin = (self.headers.get("Origin") or "").strip().lower()
        allowed_origins = {f"https://{req_host}"}
        if GAME_ENV == "dev":
            allowed_origins.add(f"http://{req_host}")
            raw_host = (self.headers.get("Host") or "").strip().lower()
            allowed_origins.add(f"http://{raw_host}")
            allowed_origins.add(f"https://{raw_host}")
        if not origin or origin not in allowed_origins:
            self._send_json(403, {"error": "bad_origin", "message": "来源校验失败，请刷新页面后重试"})
            return

        token = str(body.get("token", "") or "").strip()
        safe_next = _safe_next_url(str(body.get("next", "/") or "/"))
        ts_ok, ts_status, ts_msg = verify_turnstile(
            token,
            self._client_ip(),
            expected_action=GATE_ACTION,
            expected_host="" if DEV_ALLOW_NO_TURNSTILE else req_host,
        )
        if not ts_ok:
            self._send_json(ts_status, {"error": "turnstile_failed", "message": ts_msg})
            return

        cookie_val = _mint_gate_cookie(self._client_ip(), GATE_TTL_SEC)
        attrs = [
            f"{GATE_COOKIE_NAME}={cookie_val}",
            "Path=/",
            f"Max-Age={GATE_TTL_SEC}",
            "HttpOnly",
            "SameSite=Lax",
        ]
        if GAME_ENV != "dev":
            attrs.append("Secure")
        if GATE_COOKIE_DOMAIN:
            dom = GATE_COOKIE_DOMAIN.lstrip(".")
            if req_host == dom or req_host.endswith("." + dom):
                attrs.append(f"Domain=.{dom}")
        self._send_json(200, {"ok": True, "next": safe_next}, extra={"Set-Cookie": "; ".join(attrs)})

    def _handle_submit_review(self) -> None:
        body, st, msg = self._read_json(MAX_BODY_BYTES)
        if body is None:
            self._send_json(st, {"error": "bad_request", "message": msg})
            return

        # 1. 蜜罐字段：非空静默丢弃
        honeypot = str(body.get("website", "") or "").strip()
        if honeypot:
            self._send_json(202, {"ok": True, "status": "pending", "queued": True})
            return

        # 2. 量表白名单
        tid = str(body.get("testId", "") or "").strip()
        meta = TESTS_META.get(tid)
        if not meta:
            self._send_json(400, {"error": "invalid_test", "message": "未知的量表 ID"})
            return

        is_wellbeing = tid in PRIVATE_ONLY_TESTS
        is_private = 1 if (is_wellbeing or bool(body.get("isPrivate"))) else 0

        # 3. 档位题数
        raw_tc = body.get("tierCount")
        if isinstance(raw_tc, bool):
            tier_count = 0
        else:
            try:
                tier_count = int(raw_tc or 0)
            except (TypeError, ValueError):
                tier_count = 0
        if tier_count < 0 or tier_count > max(200, meta["qMax"]):
            tier_count = 0

        # 4. 贴合感评分（情绪卷服务端强制 NULL！）
        rating: int | None = None
        if not is_wellbeing:
            raw_r = body.get("rating")
            if not isinstance(raw_r, int) or isinstance(raw_r, bool) or raw_r < 1 or raw_r > 5:
                self._send_json(400, {"error": "invalid_rating", "message": "请先选择 1–5 星贴合感评分"})
                return
            rating = raw_r

        # 5. 结构化标签（最多 4 个，严格白名单）
        allowed_for_test = set(ALLOWED_TAGS_WELLBEING if is_wellbeing else ALLOWED_TAGS_PUBLIC)
        raw_tags = body.get("tags") or []
        if not isinstance(raw_tags, list):
            self._send_json(400, {"error": "invalid_tags", "message": "标签格式错误"})
            return
        tags: list[str] = []
        for tg in raw_tags:
            if isinstance(tg, str) and tg in allowed_for_test and tg not in tags:
                tags.append(tg)
            if len(tags) >= 4:
                break

        # 6. 纠结 / 歧义题号（最多 10 个整数，1..qMax）
        raw_fq = body.get("flaggedQs") or []
        flagged_qs: list[int] = []
        if isinstance(raw_fq, list):
            for x in raw_fq:
                if isinstance(x, bool):
                    continue
                try:
                    n = int(x)
                except (TypeError, ValueError):
                    continue
                if 1 <= n <= meta["qMax"] and n not in flagged_qs:
                    flagged_qs.append(n)
                if len(flagged_qs) >= 10:
                    break
            flagged_qs.sort()

        # 7. 正文 / 昵称 / 结果码（情绪卷强制清空 result_code！）
        comment = _clean_display(body.get("comment", ""), 300)
        nickname = _clean_display(body.get("nickname", ""), 16)
        result_code = "" if is_wellbeing else _clean_display(body.get("resultCode", ""), 24)

        if is_wellbeing and not comment and not tags and not flagged_qs:
            self._send_json(400, {"error": "empty_feedback", "message": "请至少选择一项标签、标记题号或填写改进建议"})
            return
        if comment and len(comment) < 2:
            self._send_json(400, {"error": "short_comment", "message": "留言太短啦，可留空或写 2 个字以上"})
            return

        # 8. 引流与敏感词过滤
        for field_val in (comment, nickname, result_code):
            bad_msg = _check_spam_or_blocked(field_val)
            if bad_msg:
                self._send_json(422, {"error": "content_rejected", "message": bad_msg})
                return

        # 9. 快速磁盘熔断预检（避免无意义打 Turnstile）
        if db_total_bytes() >= MAX_DB_BYTES:
            self._send_json(503, {"error": "storage_full", "message": "反馈队列暂满，请稍后再试"})
            return

        # 10. Turnstile 校验（严格在 SQLite 事务外执行！）
        client_ip = self._client_ip()
        token = str(body.get("turnstileToken", "") or "").strip()
        req_host = "" if DEV_ALLOW_NO_TURNSTILE else _req_host_clean(self.headers.get("Host", ""))
        ok, t_status, t_msg = verify_turnstile(token, client_ip, expected_action=TURNSTILE_ACTION, expected_host=req_host)
        if not ok:
            self._send_json(t_status, {"error": "turnstile_failed", "message": t_msg})
            return

        # 11. 原子配额检查 + 写入（单写锁 + BEGIN IMMEDIATE）
        now = int(time.time())
        ip_hmac = _hash_ip(client_ip)
        # 隐私加固：私密/情绪反馈绝不留存正文哈希，杜绝跨用户内容存在性侧信道
        chash = "" if is_private else _content_hash(comment)

        with DB_WRITE_LOCK:
            if db_total_bytes() >= MAX_DB_BYTES:
                self._send_json(503, {"error": "storage_full", "message": "反馈队列暂满，请稍后再试"})
                return
            c = get_write_conn()
            c.execute("BEGIN IMMEDIATE")
            try:
                # 总行数与待审上限保护
                total_cnt = c.execute("SELECT COUNT(*) FROM reviews").fetchone()[0]
                if total_cnt >= MAX_TOTAL_ROWS:
                    c.execute("ROLLBACK")
                    self._send_json(503, {"error": "capacity_reached", "message": "反馈库已达上限，请稍后再试"})
                    return
                pend_cnt = c.execute("SELECT COUNT(*) FROM reviews WHERE status = 'pending'").fetchone()[0]
                if pend_cnt >= MAX_PENDING_ROWS:
                    c.execute("ROLLBACK")
                    self._send_json(503, {"error": "queue_full", "message": "待审反馈较多，请稍后再试"})
                    return

                # 公平分桶限流：全局 1 分钟 / 单题 10 分钟 / 单 IP 1 小时 / 单 IP 单题 24 小时
                g1m = c.execute("SELECT COUNT(*) FROM rate_events WHERE created_at >= ?", (now - 60,)).fetchone()[0]
                if g1m >= LIMIT_GLOBAL_1M:
                    c.execute("ROLLBACK")
                    self._send_json(429, {"error": "global_busy", "message": "当前提交人数较多，请 1 分钟后再试"}, {"Retry-After": "60"})
                    return

                t10m = c.execute(
                    "SELECT COUNT(*) FROM rate_events WHERE test_id = ? AND created_at >= ?",
                    (tid, now - 600),
                ).fetchone()[0]
                if t10m >= LIMIT_TEST_GLOBAL_10M:
                    c.execute("ROLLBACK")
                    self._send_json(429, {"error": "test_busy", "message": "这套量表刚刚收到很多反馈，请稍后再试"}, {"Retry-After": "120"})
                    return

                ip1h = c.execute(
                    "SELECT COUNT(*) FROM rate_events WHERE ip_hmac = ? AND created_at >= ?",
                    (ip_hmac, now - 3600),
                ).fetchone()[0]
                if ip1h >= LIMIT_IP_GLOBAL_1H:
                    c.execute("ROLLBACK")
                    self._send_json(429, {"error": "rate_limit", "message": "当前网络近期提交较多，请稍后再试"}, {"Retry-After": "300"})
                    return

                ip_t_24h = c.execute(
                    "SELECT COUNT(*) FROM rate_events WHERE ip_hmac = ? AND test_id = ? AND created_at >= ?",
                    (ip_hmac, tid, now - 86400),
                ).fetchone()[0]
                if ip_t_24h >= LIMIT_IP_TEST_24H:
                    c.execute("ROLLBACK")
                    self._send_json(429, {"error": "rate_limit_test", "message": "这个网络今天对这套量表的反馈已达上限，明天再来吧"}, {"Retry-After": "600"})
                    return

                # 跨午夜滚动 24h 相同正文去重（仅限同 ip_hmac 且非私密，杜绝跨用户猜测侧信道）
                if chash and not is_private:
                    dup = c.execute(
                        "SELECT 1 FROM rate_events WHERE ip_hmac = ? AND test_id = ? AND content_hash = ? AND created_at >= ? LIMIT 1",
                        (ip_hmac, tid, chash, now - 86400),
                    ).fetchone()
                    if dup:
                        c.execute("ROLLBACK")
                        self._send_json(409, {"error": "duplicate", "message": "你近期已提交过相同留言，感谢反馈"})
                        return

                cur = c.execute(
                    """
                    INSERT INTO reviews
                        (test_id, tier_count, rating, tags_json, flagged_qs, comment, nickname, result_code, is_private, status, content_hash, created_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)
                    """,
                    (
                        tid,
                        tier_count,
                        rating,
                        json.dumps(tags, ensure_ascii=False),
                        json.dumps(flagged_qs),
                        comment,
                        nickname,
                        result_code,
                        is_private,
                        chash,
                        now,
                    ),
                )
                new_id = int(cur.lastrowid)
                c.execute(
                    "INSERT INTO rate_events (ip_hmac, test_id, content_hash, created_at) VALUES (?, ?, ?, ?)",
                    (ip_hmac, tid, chash, now),
                )
                c.execute("COMMIT")
            except Exception:
                c.execute("ROLLBACK")
                raise

        self._send_json(
            201,
            {
                "ok": True,
                "id": new_id,
                "status": "pending",
                "isPrivate": bool(is_private),
                "message": "已收到你的私密反馈（仅作者可见，不会公开展示）。"
                if is_private
                else "已收到反馈！作者读过后会公开展示（通常 1–3 天），目前仅你本机可见。",
            },
        )

    # ---------- 管理接口实现 ----------
    def _handle_admin_summary(self) -> None:
        c = get_read_conn()
        counts = c.execute(
            """
            SELECT
                COUNT(*) AS total,
                SUM(CASE WHEN status='pending' THEN 1 ELSE 0 END) AS pending,
                SUM(CASE WHEN status='approved' AND is_private=0 THEN 1 ELSE 0 END) AS approved_pub,
                SUM(CASE WHEN status='hidden' THEN 1 ELSE 0 END) AS hidden,
                SUM(CASE WHEN is_private=1 THEN 1 ELSE 0 END) AS priv_cnt,
                AVG(CASE WHEN is_private=0 AND rating IS NOT NULL THEN rating END) AS avg_all
            FROM reviews
            """
        ).fetchone()

        per_test_rows = c.execute(
            """
            SELECT test_id,
                   COUNT(*) AS total,
                   SUM(CASE WHEN status='pending' THEN 1 ELSE 0 END) AS pending,
                   SUM(CASE WHEN status='approved' AND is_private=0 THEN 1 ELSE 0 END) AS approved,
                   AVG(CASE WHEN rating IS NOT NULL THEN rating END) AS avg_r,
                   SUM(CASE WHEN rating IS NOT NULL AND rating <= 2 THEN 1 ELSE 0 END) AS low_cnt
            FROM reviews
            GROUP BY test_id
            ORDER BY pending DESC, total DESC
            """
        ).fetchall()

        per_test = []
        for r in per_test_rows:
            tid = r["test_id"]
            m = TESTS_META.get(tid, {})
            per_test.append(
                {
                    "testId": tid,
                    "name": m.get("shortName") or tid,
                    "wellbeing": bool(m.get("wellbeing")),
                    "total": int(r["total"] or 0),
                    "pending": int(r["pending"] or 0),
                    "approved": int(r["approved"] or 0),
                    "avg": round(float(r["avg_r"]), 2) if r["avg_r"] is not None else None,
                    "lowCount": int(r["low_cnt"] or 0),
                }
            )

        # 统计高歧义题号排行
        fq_rows = c.execute("SELECT test_id, flagged_qs FROM reviews WHERE flagged_qs != '[]'").fetchall()
        fq_counter: dict[tuple[str, int], int] = {}
        for r in fq_rows:
            try:
                nums = json.loads(r["flagged_qs"] or "[]")
            except ValueError:
                continue
            for n in nums:
                key = (r["test_id"], int(n))
                fq_counter[key] = fq_counter.get(key, 0) + 1
        top_ambig = [
            {
                "testId": k[0],
                "testName": (TESTS_META.get(k[0]) or {}).get("shortName", k[0]),
                "qNo": k[1],
                "count": v,
            }
            for k, v in sorted(fq_counter.items(), key=lambda kv: (-kv[1], kv[0]))[:30]
        ]

        donate = detect_donate_config()
        self._send_json(
            200,
            {
                "kpi": {
                    "total": int(counts["total"] or 0),
                    "pending": int(counts["pending"] or 0),
                    "approvedPublic": int(counts["approved_pub"] or 0),
                    "hidden": int(counts["hidden"] or 0),
                    "privateCount": int(counts["priv_cnt"] or 0),
                    "avgRating": round(float(counts["avg_all"]), 2) if counts["avg_all"] is not None else None,
                },
                "system": {
                    "dbBytes": db_total_bytes(),
                    "maxDbBytes": MAX_DB_BYTES,
                    "turnstileEnabled": bool(TURNSTILE_SITE_KEY and TURNSTILE_SECRET_KEY),
                    "donateEnabled": donate["enabled"],
                    "donateWechat": bool(donate["wechatUrl"]),
                    "donateAlipay": bool(donate["alipayUrl"]),
                    "blockedWordCount": len(_get_blocked_words()),
                },
                "perTest": per_test,
                "topAmbiguous": top_ambig,
            },
        )

    def _handle_admin_list(self, qs: dict[str, list[str]]) -> None:
        status = (qs.get("status", ["pending"])[0] or "pending").strip()
        tid = (qs.get("test_id", [""])[0] or "").strip()
        q = _clean_display((qs.get("q", [""])[0] or ""), 64)
        try:
            limit = max(1, min(100, int(qs.get("limit", ["40"])[0])))
            offset = max(0, int(qs.get("offset", ["0"])[0]))
        except ValueError:
            limit, offset = 40, 0

        where = []
        params: list[Any] = []
        if status == "pending":
            where.append("status = 'pending'")
        elif status == "approved":
            where.append("status = 'approved' AND is_private = 0")
        elif status == "hidden":
            where.append("status = 'hidden'")
        elif status == "private":
            where.append("is_private = 1")
        if tid and tid in TESTS_META:
            where.append("test_id = ?")
            params.append(tid)
        if q:
            q_esc = q.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
            where.append("(comment LIKE ? ESCAPE '\\' OR nickname LIKE ? ESCAPE '\\' OR result_code LIKE ? ESCAPE '\\')")
            like = f"%{q_esc}%"
            params.extend([like, like, like])

        wsql = ("WHERE " + " AND ".join(where)) if where else ""
        c = get_read_conn()
        total = c.execute(f"SELECT COUNT(*) FROM reviews {wsql}", params).fetchone()[0]
        rows = c.execute(
            f"SELECT * FROM reviews {wsql} ORDER BY id DESC LIMIT ? OFFSET ?",
            [*params, limit, offset],
        ).fetchall()
        self._send_json(
            200,
            {
                "total": int(total),
                "items": [_serialize_admin_review(r) for r in rows],
            },
        )

    def _handle_admin_action(self) -> None:
        body, st, msg = self._read_json(MAX_ADMIN_BODY_BYTES)
        if body is None:
            self._send_json(st, {"error": "bad_request", "message": msg})
            return
        action = str(body.get("action", "") or "").strip()
        if action not in ("approve", "hide", "pending", "delete"):
            self._send_json(400, {"error": "invalid_action"})
            return
        raw_ids = body.get("ids")
        if not isinstance(raw_ids, list) or not raw_ids or len(raw_ids) > 100:
            self._send_json(400, {"error": "invalid_ids"})
            return
        ids: list[int] = []
        for x in raw_ids:
            if isinstance(x, bool):
                continue
            try:
                n = int(x)
            except (TypeError, ValueError):
                continue
            if n > 0 and n not in ids:
                ids.append(n)
        if not ids:
            self._send_json(400, {"error": "invalid_ids"})
            return

        now = int(time.time())
        ph = ",".join("?" for _ in ids)
        with DB_WRITE_LOCK:
            c = get_write_conn()
            c.execute("BEGIN IMMEDIATE")
            try:
                if action == "delete":
                    cur = c.execute(f"DELETE FROM reviews WHERE id IN ({ph})", ids)
                else:
                    new_status = "approved" if action == "approve" else ("hidden" if action == "hide" else "pending")
                    # 注：即便对私密反馈点「已阅(approve)」，is_private=1 永不改写，公开接口绝不返回
                    cur = c.execute(
                        f"UPDATE reviews SET status = ?, reviewed_at = ? WHERE id IN ({ph})",
                        [new_status, now, *ids],
                    )
                affected = cur.rowcount
                c.execute(
                    "INSERT INTO audit_log (action, target_ids, detail, created_at) VALUES (?, ?, ?, ?)",
                    (action, ",".join(str(i) for i in ids[:20]), f"count={affected}", now),
                )
                c.execute("COMMIT")
            except Exception:
                c.execute("ROLLBACK")
                raise
        invalidate_stats_cache()
        self._send_json(200, {"ok": True, "affected": affected})

    def _handle_admin_reply(self) -> None:
        body, st, msg = self._read_json(MAX_ADMIN_BODY_BYTES)
        if body is None:
            self._send_json(st, {"error": "bad_request", "message": msg})
            return
        raw_rid = body.get("id")
        if isinstance(raw_rid, bool):
            rid = 0
        else:
            try:
                rid = int(raw_rid or 0)
            except (TypeError, ValueError):
                rid = 0
        if rid <= 0:
            self._send_json(400, {"error": "invalid_id"})
            return
        reply = _clean_display(body.get("reply", ""), 400)
        also_approve = bool(body.get("approve", False))
        if also_approve and not reply:
            self._send_json(400, {"error": "empty_reply", "message": "请填写回复，或使用单独的通过操作"})
            return
        now = int(time.time())

        with DB_WRITE_LOCK:
            c = get_write_conn()
            c.execute("BEGIN IMMEDIATE")
            try:
                if also_approve:
                    cur = c.execute(
                        "UPDATE reviews SET author_reply = ?, reply_at = ?, status = 'approved', reviewed_at = ? WHERE id = ?",
                        (reply, now if reply else None, now, rid),
                    )
                else:
                    cur = c.execute(
                        "UPDATE reviews SET author_reply = ?, reply_at = ? WHERE id = ?",
                        (reply, now if reply else None, rid),
                    )
                if cur.rowcount == 0:
                    c.execute("ROLLBACK")
                    self._send_json(404, {"error": "not_found"})
                    return
                c.execute(
                    "INSERT INTO audit_log (action, target_ids, detail, created_at) VALUES ('reply', ?, ?, ?)",
                    (str(rid), f"len={len(reply)},approve={also_approve}", now),
                )
                c.execute("COMMIT")
            except Exception:
                c.execute("ROLLBACK")
                raise
        invalidate_stats_cache()
        self._send_json(200, {"ok": True})


# -------------------- 有界线程池 HTTP 服务器（显式背压） --------------------
class BoundedHTTPServer(HTTPServer):
    allow_reuse_address = True
    request_queue_size = 64

    def __init__(self, server_address: tuple[str, int], handler_cls: type[BaseHTTPRequestHandler]):
        super().__init__(server_address, handler_cls)
        self._task_queue: queue.Queue[tuple[socket.socket, Any] | None] = queue.Queue(maxsize=QUEUE_MAX)
        self._workers: list[threading.Thread] = []
        for i in range(WORKERS):
            t = threading.Thread(target=self._worker_loop, name=f"w-{i}", daemon=True)
            t.start()
            self._workers.append(t)

    def _worker_loop(self) -> None:
        while True:
            item = self._task_queue.get()
            if item is None:
                self._task_queue.task_done()
                break
            req, client_addr = item
            try:
                req.settimeout(SOCKET_TIMEOUT)
                self.finish_request(req, client_addr)
            except Exception:
                self.handle_error(req, client_addr)
            finally:
                self.shutdown_request(req)
                self._task_queue.task_done()

    def process_request(self, request: socket.socket, client_address: Any) -> None:
        try:
            self._task_queue.put_nowait((request, client_address))
        except queue.Full:
            # 队列满载立即背压拒绝，绝不阻塞主 accept 线程或无限开线程
            try:
                request.settimeout(1.0)
                body = b'{"error":"busy","message":"\xe6\x9c\x8d\xe5\x8a\xa1\xe7\xb9\x81\xe5\xbf\x99\xef\xbc\x8c\xe8\xaf\xb7\xe7\xa8\x8d\xe5\x90\x8e\xe5\x86\x8d\xe8\xaf\x95"}'
                resp = (
                    b"HTTP/1.1 503 Service Unavailable\r\n"
                    b"Content-Type: application/json; charset=utf-8\r\n"
                    b"Retry-After: 5\r\n"
                    b"Cache-Control: no-store\r\n"
                    b"Connection: close\r\n"
                    + f"Content-Length: {len(body)}\r\n\r\n".encode("ascii")
                    + body
                )
                request.sendall(resp)
            except OSError:
                pass
            finally:
                self.shutdown_request(request)

    def handle_error(self, request: Any, client_address: Any) -> None:
        return

    def close_pool(self) -> None:
        for _ in self._workers:
            try:
                self._task_queue.put_nowait(None)
            except queue.Full:
                pass
        for t in self._workers:
            t.join(timeout=2.0)


def main() -> None:
    _get_hmac_key()
    init_db()
    srv = BoundedHTTPServer((BIND_HOST, PORT), GameApiHandler)

    def _stop(signum: int, _frame: Any) -> None:
        threading.Thread(target=srv.shutdown, daemon=True).start()

    signal.signal(signal.SIGTERM, _stop)
    signal.signal(signal.SIGINT, _stop)

    sys.stdout.write(
        f"xinjing game-api listening on {BIND_HOST}:{PORT} "
        f"(workers={WORKERS}, queue={QUEUE_MAX}, tests={len(TESTS_META)}, "
        f"turnstile={'on' if (TURNSTILE_SITE_KEY and TURNSTILE_SECRET_KEY) else 'fail-closed'})\n"
    )
    sys.stdout.flush()
    try:
        with rate_event_maintenance():
            srv.serve_forever(poll_interval=0.5)
    finally:
        srv.close_pool()
        srv.server_close()
        with DB_WRITE_LOCK:
            if _write_conn is not None:
                try:
                    _write_conn.execute("PRAGMA wal_checkpoint(TRUNCATE)")
                except sqlite3.Error:
                    pass
                _write_conn.close()


if __name__ == "__main__":
    main()
