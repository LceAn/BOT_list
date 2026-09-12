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
import os
import re
import shutil
import tempfile
import threading
import time
from datetime import datetime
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
# 两次时间点备份的最小间隔（秒）；频繁保存时只刷新 .bak，不刷时间点备份
BACKUP_MIN_INTERVAL = float(os.environ.get("BOTLIST_BACKUP_MIN_SECS", "60"))
BACKUP_NAME_RE = re.compile(r"^data-\d{8}-\d{6}\.json$")  # 白名单，防路径穿越

app = Flask(__name__)
app.json.sort_keys = False  # 保持字段原始顺序，避免 data.json 每次保存都产生全文件 diff
app.config["MAX_CONTENT_LENGTH"] = 16 * 1024 * 1024  # 拒绝异常大的请求体

_lock = threading.Lock()      # data.json 读写锁（Flask 默认多线程处理请求）
_last_rotate = [0.0]          # 上次时间点备份的时间戳


def configure_data_file(path):
    """同步切换数据文件及其备份目录（供 --data 和测试隔离使用）。"""
    global DATA_FILE, BACKUP_DIR
    DATA_FILE = Path(path)
    BACKUP_DIR = DATA_FILE.parent / "backups"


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


def read_data():
    """读取数据文件；主文件损坏时依次回退到 .bak、backups/ 时间点备份。"""
    candidates = [DATA_FILE, _backup_file()]
    if BACKUP_DIR.exists():
        candidates += sorted(BACKUP_DIR.glob("data-*.json"), reverse=True)
    for path in candidates:
        try:
            data = _load_json_file(path)
            if _valid_state(data):
                return {
                    "revision": int(data.get("revision") or 1),
                    "inventory": data["inventory"],
                    "projects": data["projects"],
                    "movements": _clean_movements(data),
                }
        except (json.JSONDecodeError, OSError):
            continue
    return {"revision": 1, "inventory": [], "projects": [], "movements": []}


def _atomic_write(payload: str):
    """先写同目录临时文件再 os.replace，避免写一半崩溃/断电损坏 data.json。"""
    DATA_FILE.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp_path = tempfile.mkstemp(dir=DATA_FILE.parent, prefix=".data_", suffix=".tmp")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            f.write(payload)
        os.chmod(tmp_path, 0o644)  # mkstemp 默认 600，恢复成普通数据文件权限
        os.replace(tmp_path, DATA_FILE)
    finally:
        if os.path.exists(tmp_path):
            os.unlink(tmp_path)


def _rotate_backup():
    """时间点备份：间隔足够久才做一次，保留最近 MAX_BACKUPS 份。"""
    now = time.time()
    if now - _last_rotate[0] < BACKUP_MIN_INTERVAL:
        return
    BACKUP_DIR.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
    shutil.copy2(DATA_FILE, BACKUP_DIR / f"data-{stamp}.json")
    _last_rotate[0] = now
    backups = sorted(BACKUP_DIR.glob("data-*.json"))
    for old in backups[:-MAX_BACKUPS] if MAX_BACKUPS > 0 else []:
        old.unlink(missing_ok=True)


def write_data(inventory, projects, movements, new_revision):
    """写入 data.json（含 revision），写前做 .bak 备份 + 定期时间点备份。"""
    if DATA_FILE.exists():
        shutil.copy2(DATA_FILE, _backup_file())
        if BACKUP_MIN_INTERVAL >= 0:
            _rotate_backup()
    payload = json.dumps(
        {"inventory": inventory, "projects": projects,
         "movements": movements, "revision": new_revision},
        ensure_ascii=False, indent=2) + "\n"
    _atomic_write(payload)


# ---------------- 页面 ----------------

@app.get("/")
def page_index():
    return send_file(BASE_DIR / "index.html", max_age=0)


# ---------------- REST API ----------------

@app.after_request
def _no_store(resp):
    """看板数据实时变化，禁止缓存（页面与 API 都拿最新）。"""
    if request.path == "/" or request.path.startswith("/api/") or request.path.startswith("/static/"):
        resp.headers["Cache-Control"] = "no-store"
    return resp


@app.get("/api/data")
def api_get_data():
    with _lock:
        data = read_data()
    return jsonify(data)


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
        write_data(inventory, projects, movements, new_revision)

    return jsonify(ok=True,
                   revision=new_revision,
                   inventory=len(inventory),
                   projects=len(projects),
                   movements=len(movements),
                   saved_at=datetime.now().strftime("%Y-%m-%d %H:%M:%S"))


@app.get("/api/health")
def api_health():
    with _lock:
        data = read_data()
    st = DATA_FILE.stat() if DATA_FILE.exists() else None
    n_backups = len(list(BACKUP_DIR.glob("data-*.json"))) if BACKUP_DIR.exists() else 0
    return jsonify(ok=True,
                   data_file=str(DATA_FILE),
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


@app.get("/api/backups")
def api_backup_list():
    """列出时间点备份（新→旧），含每份的修订号和条目数。"""
    out = []
    if BACKUP_DIR.exists():
        for p in sorted(BACKUP_DIR.glob("data-*.json"), reverse=True):
            try:
                st = p.stat()
                data = _load_json_file(p)
            except (json.JSONDecodeError, OSError):
                continue
            if not _valid_state(data):
                continue
            out.append({
                "name": p.name,
                "saved_at": datetime.fromtimestamp(st.st_mtime).strftime("%Y-%m-%d %H:%M:%S"),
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
    args = parser.parse_args()
    if args.data:
        configure_data_file(args.data)
    print(f"📦 数据文件：{DATA_FILE.resolve()}")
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
