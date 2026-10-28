#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
BOT_list 元器件库存看板 — Flask 动态版

把"纯静态 index.html + 手动绑定 data.json"的看板改造成动态 Web 应用：
  - 数据统一保存在服务器端 data.json（原子写入，乐观锁防多设备互相覆盖）
  - 每次写入前自动备份：data.json.bak（紧邻上一版）+ backups/ 滚动保留最近 N 份
  - 前端通过 REST API 读写，改动防抖落盘，多设备访问同一份数据
  - 配合 git 提交 data.json，即获得完整的历史版本

运行：
    python3 app.py                    # 本机访问   http://127.0.0.1:8000
    python3 app.py --host 0.0.0.0     # 局域网访问（手机连同一 Wi-Fi 打开提示的地址）
    python3 app.py --data /path/to/data.json --port 8000
"""
import argparse
import json
import logging
import os
import re
import shutil
import subprocess
import tempfile
import threading
import time
from datetime import datetime
from logging.handlers import RotatingFileHandler
from pathlib import Path

from flask import Flask, jsonify, request, send_file

try:
    from waitress import serve as _waitress_serve
    _HAS_WAITRESS = True
except ImportError:
    _HAS_WAITRESS = False

BASE_DIR = Path(__file__).resolve().parent
DATA_FILE = Path(os.environ.get("BOTLIST_DATA", str(BASE_DIR / "data.json")))
BACKUP_DIR = DATA_FILE.parent / "backups"       # 滚动历史备份目录
MAX_BACKUPS = int(os.environ.get("BOTLIST_MAX_BACKUPS", "10"))
MAX_DAILY_BACKUPS = int(os.environ.get("BOTLIST_MAX_DAILY_BACKUPS", "30"))
# 两次时间点备份的最小间隔（秒）；频繁保存时只刷新 .bak，不刷时间点备份
BACKUP_MIN_INTERVAL = float(os.environ.get("BOTLIST_BACKUP_MIN_SECS", "60"))
# 白名单：时间点备份（带毫秒，兼容旧的秒级命名）+ 每日备份。防路径穿越。
BACKUP_NAME_RE = re.compile(r"^(?:data-\d{8}-\d{6}(?:-\d{3})?|daily-\d{8})\.json$")
# 从文件名里取备份创建时间（分组 1~7 为时间点备份，8~10 为每日快照）
BACKUP_STAMP_RE = re.compile(
    r"^(?:data-(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})(?:-(\d{3}))?"
    r"|daily-(\d{4})(\d{2})(\d{2}))\.json$")
MAX_INVENTORY_ITEMS = int(os.environ.get("BOTLIST_MAX_ITEMS", "50000"))  # 条数上限护栏
SCHEMA_VERSION = 1               # 当前数据结构版本，用于将来做数据迁移

app = Flask(__name__)
app.json.sort_keys = False  # 保持字段原始顺序，避免 data.json 每次保存都产生全文件 diff
app.config["MAX_CONTENT_LENGTH"] = 16 * 1024 * 1024  # 拒绝异常大的请求体

_lock = threading.Lock()      # data.json 读写锁（Flask 默认多线程处理请求）
_last_rotate = [0.0]          # 上次时间点备份的时间戳
_migration_logged = [False]   # 迁移提示只记一次，避免每次读取都刷日志
_GIT_ROOT_CACHE = None        # data.json 所在 git 仓库根目录；None = 未确认（可能是非仓库）
_logger = logging.getLogger("botlist")
TOKEN = os.environ.get("BOTLIST_TOKEN", "")  # 可选访问令牌；空 = 不启用鉴权


def log_file_path():
    return DATA_FILE.parent / "botlist.log"


def setup_logging():
    """文件日志（轮转，2MB × 3 份）。长期运行时用于追溯保存失败与异常请求。"""
    _logger.setLevel(logging.INFO)
    _logger.handlers.clear()
    try:
        handler = RotatingFileHandler(log_file_path(), maxBytes=2 * 1024 * 1024,
                                      backupCount=3, encoding="utf-8")
        handler.setFormatter(logging.Formatter("%(asctime)s %(levelname)s %(message)s"))
        _logger.addHandler(handler)
    except OSError:
        pass  # 日志不可写时不应拖垮服务，退化为仅控制台
    if not any(isinstance(h, logging.StreamHandler) for h in _logger.handlers):
        console = logging.StreamHandler()
        console.setLevel(logging.WARNING)
        console.setFormatter(logging.Formatter("%(levelname)s %(message)s"))
        _logger.addHandler(console)
    return _logger


def configure_data_file(path):
    """同步切换数据文件及其备份目录（供 --data 和测试隔离使用）。"""
    global DATA_FILE, BACKUP_DIR, _GIT_ROOT_CACHE
    DATA_FILE = Path(path)
    BACKUP_DIR = DATA_FILE.parent / "backups"
    _GIT_ROOT_CACHE = None  # 数据文件变了，git 仓库归属需要重新探测


def configure_token(token):
    """设置/清除访问令牌（供 --token 和测试使用；空字符串 = 关闭鉴权）。"""
    global TOKEN
    TOKEN = str(token or "")


# ---------------- 数据读写 ----------------

def _backup_file():
    return DATA_FILE.with_name(DATA_FILE.name + ".bak")


def _valid_state(data):
    return (isinstance(data, dict)
            and isinstance(data.get("inventory"), list)
            and isinstance(data.get("projects"), list))


def _clean_movements(data):
    """兼容旧数据，同时避免损坏的流水条目拖垮前端渲染。"""
    movements = data.get("movements")
    return [m for m in movements if isinstance(m, dict)] if isinstance(movements, list) else []


def _load_json_file(path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def _migrate(data):
    """按 schema_version 迁移数据结构，返回 (data, 是否发生迁移)。

    目前只有 v0 → v1（补上版本号字段本身）。以后调整结构时在这里追加分支，
    让旧数据能被识别并按需升级，而不是靠人工判断格式。
    """
    try:
        version = int(data.get("schema_version") or 0)
    except (TypeError, ValueError):
        version = 0
    changed = False
    if version < SCHEMA_VERSION:
        version = SCHEMA_VERSION
        changed = True
    if data.get("schema_version") != version:
        data["schema_version"] = version
        changed = True
    return data, changed


def _normalize(data):
    return {
        "revision": int(data.get("revision") or 1),
        "schema_version": int(data.get("schema_version") or SCHEMA_VERSION),
        "inventory": data["inventory"],
        "projects": data["projects"],
        "movements": _clean_movements(data),
    }


def read_data_with_source():
    """读取数据，同时返回来源，便于上层察觉「正在使用回退数据」。

    主文件损坏时旧实现会静默回退到备份，调用方无从知晓，用户可能在旧数据上
    继续编辑并把它写回去、覆盖掉真正的新数据。因此这里显式回报来源。

    返回 (data, source, corrupt)：
      source  — "main" / "bak" / 具体备份文件名 / "empty"
      corrupt — 读取失败的候选文件 [(名称, 原因), ...]
    """
    candidates = [(DATA_FILE, "main"), (_backup_file(), "bak")]
    if BACKUP_DIR.exists():
        candidates += [(p, p.name) for p in sorted(BACKUP_DIR.glob("*.json"), reverse=True)]

    corrupt = []
    for path, label in candidates:
        try:
            data = _load_json_file(path)
        except (json.JSONDecodeError, OSError) as exc:
            corrupt.append((label, type(exc).__name__))
            continue
        if not _valid_state(data):
            corrupt.append((label, "结构不完整"))
            continue
        data, migrated = _migrate(data)
        if label == "main" and migrated and not _migration_logged[0]:
            # 迁移只在内存生效，写回要等下一次保存；提示一次即可
            _logger.info("数据已迁移到 schema_version=%s（下次保存时写入文件）",
                         data.get("schema_version"))
            _migration_logged[0] = True
        return _normalize(data), label, corrupt

    if corrupt:
        _logger.error("所有数据源均不可用：%s", corrupt)
    return {"revision": 1, "schema_version": SCHEMA_VERSION,
            "inventory": [], "projects": [], "movements": []}, "empty", corrupt


def read_data():
    """兼容旧调用：只取数据本体。"""
    data, _source, _corrupt = read_data_with_source()
    return data


def check_consistency(data):
    """轻量一致性检查（只报告、不阻止写入）。用于让问题浮出水面。

    强校验会误伤批量盘点 / 导入 / 重置等合法场景，因此这里只做统计。
    """
    inv_ids = {i.get("id") for i in data.get("inventory", []) if isinstance(i, dict)}
    movements = data.get("movements", [])
    orphans = [m for m in movements
               if m.get("itemId") and m["itemId"] not in inv_ids and not m.get("orphaned")]
    no_name = [i for i in data.get("inventory", []) if not str(i.get("name") or "").strip()]
    return {
        "orphan_movements": len(orphans),
        "items_without_name": len(no_name),
    }


def _fsync_dir(path):
    """把目录项（rename 的结果）刷到磁盘。

    os.replace 只保证「改名」这一步是原子的，不保证新文件名已经写进目录。
    部分平台/文件系统不允许对目录 fsync（会抛 OSError），忽略即可——
    退化后仍是原来的行为，不会因为持久化加固把保存搞失败。
    """
    try:
        dfd = os.open(path, os.O_RDONLY)
    except OSError:
        return
    try:
        os.fsync(dfd)
    except OSError:
        pass
    finally:
        os.close(dfd)


def backup_created_at(name):
    """从文件名解析「备份动作发生的时刻」。

    文件的 mtime 是「这份数据最后写入的时间」——备份用 shutil.copy2 复制，
    会保留源文件的 mtime。时间点备份与当日快照经常指向同一份数据，
    两者 mtime 完全相同，只按 mtime 展示会得到两行一模一样、无法分辨的记录。
    """
    m = BACKUP_STAMP_RE.match(name)
    if not m:
        return None
    if m.group(1):
        stamp = (f"{m.group(1)}-{m.group(2)}-{m.group(3)} "
                 f"{m.group(4)}:{m.group(5)}:{m.group(6)}")
        return f"{stamp}.{m.group(7)}" if m.group(7) else stamp
    return f"{m.group(8)}-{m.group(9)}-{m.group(10)}"


def _atomic_write(payload: str):
    """先写同目录临时文件再 os.replace，避免写一半崩溃/断电损坏 data.json。

    光靠 rename 的原子性不够：rename 只保证「要么旧文件、要么新文件」，
    不保证新文件的内容已经落盘。缺 fsync 时断电可能留下一个长度正确、
    内容却是空块的 data.json（文件系统元数据先于数据落盘）。因此写入后
    先 fsync 文件本身，rename 之后再 fsync 目录，把目录项也钉到磁盘上。
    """
    DATA_FILE.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp_path = tempfile.mkstemp(dir=DATA_FILE.parent, prefix=".data_", suffix=".tmp")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            f.write(payload)
            f.flush()
            os.fsync(f.fileno())  # 内容落盘，再交给 rename
        os.chmod(tmp_path, 0o644)  # mkstemp 默认 600，恢复成普通数据文件权限
        os.replace(tmp_path, DATA_FILE)
        _fsync_dir(DATA_FILE.parent)  # 目录项落盘
    finally:
        if os.path.exists(tmp_path):
            os.unlink(tmp_path)


def _rotate_backup():
    """时间点备份：间隔足够久才做一次，保留最近 MAX_BACKUPS 份。"""
    now = time.time()
    if now - _last_rotate[0] < BACKUP_MIN_INTERVAL:
        return
    BACKUP_DIR.mkdir(parents=True, exist_ok=True)
    # 文件名带毫秒：原先精确到秒，同一秒内的多次轮转会互相覆盖（实测连续保存只剩 1 份）
    stamp = datetime.now().strftime("%Y%m%d-%H%M%S-%f")[:-3]
    shutil.copy2(DATA_FILE, BACKUP_DIR / f"data-{stamp}.json")
    _last_rotate[0] = now
    backups = sorted(BACKUP_DIR.glob("data-*.json"))
    for old in backups[:-MAX_BACKUPS] if MAX_BACKUPS > 0 else []:
        old.unlink(missing_ok=True)
    _rotate_daily()


def _rotate_daily():
    """每天固定保留一份。

    滚动保留的 N 份时间点备份在密集编辑时只覆盖最近几分钟，
    单独按天留存才能支撑「找回昨天 / 上周的版本」。
    """
    today = datetime.now().strftime("%Y%m%d")
    target = BACKUP_DIR / f"daily-{today}.json"
    if target.exists():
        return
    shutil.copy2(DATA_FILE, target)
    dailies = sorted(BACKUP_DIR.glob("daily-*.json"))
    for old in dailies[:-MAX_DAILY_BACKUPS] if MAX_DAILY_BACKUPS > 0 else []:
        old.unlink(missing_ok=True)


def write_data(inventory, projects, movements, new_revision):
    """写入 data.json（含 revision 与 schema_version）。

    写前依次：刷新 .bak → 时间点备份 → 每日备份。
    """
    if DATA_FILE.exists():
        shutil.copy2(DATA_FILE, _backup_file())
        if BACKUP_MIN_INTERVAL >= 0:
            _rotate_backup()
    payload = json.dumps(
        {"inventory": inventory, "projects": projects,
         "movements": movements, "revision": new_revision,
         "schema_version": SCHEMA_VERSION},
        ensure_ascii=False, indent=2) + "\n"
    _atomic_write(payload)


# ---------------- git 容灾（AUDIT P2-2）----------------
# data.json / .bak / backups/ 全在同一台机器上，磁盘损坏即全部丢失；
# 唯一可靠的异地副本是 git 仓库。这里把「提交到 git」做成一键接口，
# 降低容灾的操作成本（仍由用户手动触发，不做后台自动提交）。

def _git(root, *args):
    return subprocess.run(["git", *args], cwd=root, capture_output=True,
                          text=True, timeout=15)


def git_repo_root():
    """data.json 所在的 git 仓库根目录；不在仓库内（或没有 git）返回 None。

    解析成功后缓存（进程内）；失败不缓存——用户事后 git init 无需重启即可使用。
    """
    global _GIT_ROOT_CACHE
    if _GIT_ROOT_CACHE is not None:
        return _GIT_ROOT_CACHE
    try:
        proc = subprocess.run(["git", "rev-parse", "--show-toplevel"],
                              cwd=DATA_FILE.parent, capture_output=True,
                              text=True, timeout=10)
    except (OSError, subprocess.TimeoutExpired):
        return None  # 没有 git 命令 / 目录不可访问
    if proc.returncode != 0:
        return None
    root = Path(proc.stdout.strip()).resolve()
    try:
        DATA_FILE.resolve().relative_to(root)
    except ValueError:
        return None  # 数据文件不在该仓库内
    _GIT_ROOT_CACHE = root
    return root


def git_commit_data():
    """把 data.json 提交进 git。返回 (result_dict, http_status)。

    - 路径限定提交：只提交数据文件，用户暂存区里的其他内容不会被带走
    - 没有变更时返回 committed:false（幂等，不算错误）
    """
    root = git_repo_root()
    if root is None:
        return {"ok": False,
                "error": "data.json 不在 git 仓库内（或服务器没有 git 命令）。"
                         "可先在数据目录执行 git init 并配置 user.name / user.email"}, 503
    # 注意先 resolve：macOS 的 /var 是 /private/var 的符号链接，而 git 返回的
    # 仓库根是真实路径，两者不统一时 relpath 会算出越出仓库的 ../ 路径
    rel = os.path.relpath(DATA_FILE.resolve(), root)
    with _lock:
        data = read_data()
        revision = data["revision"]
        message = (f"data: 自动备份 r{revision}"
                   f"（库存 {len(data['inventory'])} 项 / 流水 {len(data['movements'])} 笔）")
    try:
        status = _git(root, "status", "--porcelain", "--", rel)
        if status.returncode == 0 and not status.stdout.strip():
            return {"ok": True, "committed": False, "revision": revision,
                    "message": "数据没有变更，无需提交"}, 200
        _git(root, "add", "--", rel)
        commit = _git(root, "commit", "-m", message, "--", rel)
        if commit.returncode != 0:
            out = (commit.stderr + commit.stdout)
            if "nothing to commit" in out:
                return {"ok": True, "committed": False, "revision": revision,
                        "message": "数据没有变更，无需提交"}, 200
            if "tell me who you are" in out or "empty ident" in out:
                return {"ok": False,
                        "error": "git 还没有配置提交者身份，请先执行 "
                                 "git config user.name 与 git config user.email"}, 503
            _logger.error("git 提交失败：%s", out.strip()[:300])
            return {"ok": False, "error": "git 提交失败：" + out.strip()[:200]}, 500
        head = _git(root, "rev-parse", "--short", "HEAD")
        short = head.stdout.strip() or "?"
        _logger.info("git 提交成功 %s %s", short, message)
        return {"ok": True, "committed": True, "revision": revision,
                "commit": short, "message": message}, 200
    except FileNotFoundError:
        return {"ok": False, "error": "服务器环境没有 git 命令"}, 503
    except subprocess.TimeoutExpired:
        return {"ok": False, "error": "git 操作超时（可能有另一个 git 进程占用仓库，请稍后重试）"}, 500


# ---------------- 页面 ----------------

@app.get("/")
def page_index():
    return send_file(BASE_DIR / "index.html", max_age=0)


# ---------------- REST API ----------------

@app.before_request
def _check_token():
    """可选令牌鉴权：仅当启动时提供了 --token 才生效（默认不启用，保持即开即用）。

    页面与静态资源不设防（不含数据），数据接口 /api/* 需带
    X-BOTList-Token 请求头或 ?token= 查询参数（后者供下载链接使用）。
    """
    if not TOKEN or request.path.startswith("/static/"):
        return None
    supplied = request.headers.get("X-BOTList-Token") or request.args.get("token")
    if supplied == TOKEN:
        return None
    if request.path.startswith("/api/"):
        _logger.warning("拒绝未授权请求 %s %s", request.remote_addr, request.path)
        return jsonify(ok=False, error="需要访问令牌"), 401
    return None  # 页面照常返回，由前端提示输入令牌


@app.after_request
def _cache_policy(resp):
    """页面与 API 实时变化，禁止缓存；静态资源允许协商缓存。

    JS/CSS 不含数据：带 ETag/Last-Modified 协商后，文件没变时返回 304，
    手机 / 多设备日常刷新不必每次重新下载全部前端资源（原先 no-store 全量重下）。
    """
    if request.path == "/" or request.path.startswith("/api/"):
        resp.headers["Cache-Control"] = "no-store"
    return resp


@app.get("/api/data")
def api_get_data():
    with _lock:
        data, source, corrupt = read_data_with_source()
    if source != "main":
        _logger.warning("读取数据发生回退：source=%s corrupt=%s", source, corrupt)
    # 附带来源信息，让前端能提示「当前显示的是回退数据」而非静默使用。
    return jsonify(dict(data, source=source, degraded=source != "main",
                        corrupt=[c[0] for c in corrupt]))


@app.post("/api/data")
def api_save_data():
    """
    保存数据。请求体：{inventory, projects, movements?, base_revision?, force?}
    - 带 base_revision 且与服务器当前 revision 不一致 → 409（乐观锁，防互相覆盖）
    - force=true 或不带 base_revision → 强制覆盖（重置/导入/旧客户端用）
    """
    payload = request.get_json(force=True, silent=True)
    if not _valid_state(payload):
        return jsonify(ok=False, error="数据格式不对：需要含 inventory / projects 两个数组的 JSON 对象"), 400
    inventory, projects = payload["inventory"], payload["projects"]

    # 条数护栏：MAX_CONTENT_LENGTH 只挡体积，这里防止异常请求把数据撑到不可用
    if len(inventory) > MAX_INVENTORY_ITEMS:
        _logger.warning("拒绝保存：inventory 条数 %s 超过上限 %s", len(inventory), MAX_INVENTORY_ITEMS)
        return jsonify(ok=False, error=f"库存条目过多（{len(inventory)} 条，上限 {MAX_INVENTORY_ITEMS}）"), 400

    with _lock:
        current = read_data()
        # 旧客户端没有 movements 字段时保留服务器现有流水，避免静默清空。
        movements = payload.get("movements", current["movements"])
        if not isinstance(movements, list) or any(not isinstance(m, dict) for m in movements):
            return jsonify(ok=False, error="数据格式不对：movements 必须是对象数组"), 400
        base = payload.get("base_revision")
        if not payload.get("force") and base is not None:
            try:
                base = int(base)
            except (TypeError, ValueError):
                return jsonify(ok=False, error="base_revision 必须是整数"), 400
            if base != current["revision"]:
                return jsonify(ok=False,
                               error=f"数据已被其他设备修改（服务器 r{current['revision']}，提交基于 r{base}）",
                               revision=current["revision"],
                               server={"inventory": current["inventory"],
                                       "projects": current["projects"],
                                       "movements": current["movements"]}), 409
        new_revision = current["revision"] + 1
        try:
            write_data(inventory, projects, movements, new_revision)
        except OSError as exc:
            # 磁盘满 / 权限不足等：把具体原因回给前端，而不是让它只显示「保存失败」
            reason = getattr(exc, "strerror", None) or str(exc)
            _logger.error("写入失败 revision=%s：%s", new_revision, reason)
            return jsonify(ok=False, error=f"写入服务器失败：{reason}"), 500

    return jsonify(ok=True,
                   revision=new_revision,
                   inventory=len(inventory),
                   projects=len(projects),
                   movements=len(movements),
                   saved_at=datetime.now().strftime("%Y-%m-%d %H:%M:%S"))


@app.get("/api/health")
def api_health():
    git_root = git_repo_root()  # 有缓存，通常只是一次子进程探测
    with _lock:
        data, source, corrupt = read_data_with_source()
        consistency = check_consistency(data)
    st = DATA_FILE.stat() if DATA_FILE.exists() else None
    n_backups = len(list(BACKUP_DIR.glob("*.json"))) if BACKUP_DIR.exists() else 0
    return jsonify(ok=True,
                   data_file=str(DATA_FILE),
                   # 数据来源：main 之外都意味着发生了回退，前端据此提示用户
                   data_source=source,
                   degraded=source != "main",
                   corrupt_files=[{"name": n, "reason": r} for n, r in corrupt],
                   schema_version=data.get("schema_version"),
                   consistency=consistency,
                   git_repo=git_root is not None,
                   git_root=str(git_root) if git_root else None,
                   log_file=str(log_file_path()),
                   backup_file=str(_backup_file()),
                   backup_exists=_backup_file().exists(),
                   backups_dir=str(BACKUP_DIR),
                   backup_count=n_backups,
                   revision=data["revision"],
                   inventory=len(data["inventory"]),
                   projects=len(data["projects"]),
                   movements=len(data["movements"]),
                   last_modified=datetime.fromtimestamp(st.st_mtime).strftime("%Y-%m-%d %H:%M:%S") if st else None,
                   server_time=datetime.now().strftime("%Y-%m-%d %H:%M:%S"))


@app.get("/api/export")
def api_export():
    if not DATA_FILE.exists():
        return jsonify(ok=False, error="数据文件不存在"), 404
    return send_file(DATA_FILE, as_attachment=True, download_name="data.json")


@app.post("/api/git/commit")
def api_git_commit():
    """一键把 data.json 提交进 git（异地容灾）。只动数据文件，无变更时幂等返回。"""
    result, status = git_commit_data()
    return jsonify(result), status


@app.get("/api/backups")
def api_backup_list():
    """列出全部备份（新→旧）：时间点备份 + 每日备份，含每份的修订号和条目数。

    created_at 来自文件名（备份时刻），saved_at 来自 mtime（数据最后写入时刻），
    两者语义不同，前端按 created_at 展示与排序才能分辨同一天的多份备份。
    """
    out = []
    if BACKUP_DIR.exists():
        entries = []
        for p in BACKUP_DIR.glob("*.json"):
            try:
                mtime = p.stat().st_mtime
            except OSError:
                continue
            created = backup_created_at(p.name) or datetime.fromtimestamp(mtime).strftime("%Y-%m-%d %H:%M:%S")
            entries.append((created, mtime, p))
        for created, mtime, p in sorted(entries, key=lambda e: (e[0], e[1]), reverse=True):
            try:
                st = p.stat()
                data = _load_json_file(p)
            except (json.JSONDecodeError, OSError):
                continue
            if not _valid_state(data):
                continue
            out.append({
                "name": p.name,
                "kind": "daily" if p.name.startswith("daily-") else "point",
                "created_at": created,
                "saved_at": datetime.fromtimestamp(mtime).strftime("%Y-%m-%d %H:%M:%S"),
                "size": st.st_size,
                "revision": int(data.get("revision") or 0),
                "inventory": len(data["inventory"]),
                "projects": len(data["projects"]),
                "movements": len(data.get("movements") or []),
            })
    return jsonify(out)


@app.get("/api/backups/<name>")
def api_backup_get(name):
    """读取某份备份的完整内容（文件名白名单校验，防路径穿越）。"""
    if not BACKUP_NAME_RE.match(name):
        return jsonify(ok=False, error="非法备份文件名"), 400
    path = BACKUP_DIR / name
    if not path.is_file():
        return jsonify(ok=False, error="备份不存在"), 404
    try:
        data = _load_json_file(path)
    except (json.JSONDecodeError, OSError):
        return jsonify(ok=False, error="备份文件损坏"), 500
    if not _valid_state(data):
        return jsonify(ok=False, error="备份内容不完整"), 500
    return jsonify({"name": name,
                    "revision": int(data.get("revision") or 0),
                    "inventory": data["inventory"],
                    "projects": data["projects"],
                    "movements": _clean_movements(data)})


@app.errorhandler(404)
def not_found(e):
    if request.path.startswith("/api/"):
        return jsonify(ok=False, error="not found"), 404
    return e


def main():
    parser = argparse.ArgumentParser(description="BOT_list 元器件看板服务器")
    parser.add_argument("--host", default="127.0.0.1",
                        help="监听地址，0.0.0.0 允许局域网访问（默认 127.0.0.1）")
    parser.add_argument("--port", type=int, default=8000, help="监听端口（默认 8000）")
    parser.add_argument("--data", default=None,
                        help="数据文件路径（默认 ./data.json，也可用环境变量 BOTLIST_DATA）")
    parser.add_argument("--dev", action="store_true",
                        help="强制使用 Flask 开发服务器（默认已装 waitress 时用生产服务器）")
    parser.add_argument("--token", default=os.environ.get("BOTLIST_TOKEN", ""),
                        help="可选访问令牌：设置后数据接口需要鉴权（也可用环境变量 BOTLIST_TOKEN）")
    args = parser.parse_args()
    if args.data:
        configure_data_file(args.data)
    configure_token(args.token)
    setup_logging()
    _logger.info("服务启动 host=%s port=%s data=%s token=%s",
                 args.host, args.port, DATA_FILE.resolve(), "on" if TOKEN else "off")
    print(f"📦 数据文件：{DATA_FILE.resolve()}")
    print(f"📝 运行日志：{log_file_path()}")
    if TOKEN:
        print("🔑 访问令牌：已启用（浏览器打开后按提示输入一次即可）")
    print(f"🚀 打开    ：http://{'127.0.0.1' if args.host == '0.0.0.0' else args.host}:{args.port}"
          + ("   （局域网内用本机 IP 访问）" if args.host == "0.0.0.0" else ""))
    if _HAS_WAITRESS and not args.dev:
        print("🛡  服务器：waitress（生产级）")
        _waitress_serve(app, host=args.host, port=args.port, threads=8)
    else:
        if not _HAS_WAITRESS:
            print("ℹ️ 未安装 waitress，使用 Flask 开发服务器（建议 pip install waitress）")
        app.run(host=args.host, port=args.port, debug=False)


if __name__ == "__main__":
    main()
