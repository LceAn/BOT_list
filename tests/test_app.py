#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
BOT_list Flask 后端自动化测试（仅用标准库 unittest + Flask test client）。

运行：
    cd BOT_list
    python3 -m unittest discover -s tests -v
"""
import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

# 在导入 app 之前设置环境变量，把数据文件指到临时目录
_TMP = tempfile.mkdtemp(prefix="botlist_unittest_")
os.environ["BOTLIST_DATA"] = str(Path(_TMP) / "data.json")
os.environ["BOTLIST_BACKUP_MIN_SECS"] = "0"   # 测试时关闭备份节流，每次保存都轮转
os.environ["BOTLIST_MAX_BACKUPS"] = "10"

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import app as app_module  # noqa: E402
from app import app, DATA_FILE, BACKUP_DIR  # noqa: E402

BAK = Path(str(DATA_FILE) + ".bak")


def _seed(revision=1, movements=None):
    """写入一份最小种子数据。"""
    state = {
        "revision": revision,
        "inventory": [{"id": "i1", "name": "10kΩ", "model": "10kΩ", "category": "电阻",
                       "package": "0603", "quantity": 25, "unit": "颗", "unitPrice": 0.01,
                       "note": "", "tags": ["在用"]}],
        "projects": [],
        "movements": movements or [],
    }
    DATA_FILE.parent.mkdir(parents=True, exist_ok=True)
    DATA_FILE.write_text(json.dumps(state, ensure_ascii=False), encoding="utf-8")
    return state


class AppTestCase(unittest.TestCase):
    def setUp(self):
        shutil.rmtree(BACKUP_DIR, ignore_errors=True)
        BAK.unlink(missing_ok=True)
        self.state = _seed(revision=1)
        app.config["TESTING"] = True
        self.client = app.test_client()

    # ---------- 页面 ----------

    def test_index_served(self):
        with self.client.get("/") as r:
            self.assertEqual(r.status_code, 200)
            self.assertIn("BOT_list".encode(), r.data)

    def test_cache_headers(self):
        """页面与 API 禁缓存；静态资源允许协商缓存（未变化时 304，不再全量重下）。"""
        with self.client.get("/") as r:
            self.assertEqual(r.headers.get("Cache-Control"), "no-store")
        with self.client.get("/api/data") as r:
            self.assertEqual(r.headers.get("Cache-Control"), "no-store")
        with self.client.get("/static/app.js") as r:
            self.assertNotEqual(r.headers.get("Cache-Control"), "no-store")
            self.assertTrue(r.headers.get("ETag") or r.headers.get("Last-Modified"),
                            "静态资源应带协商缓存校验头")

    # ---------- 读写与乐观锁 ----------

    def test_get_data(self):
        d = self.client.get("/api/data").get_json()
        self.assertEqual(d["revision"], 1)
        self.assertEqual(len(d["inventory"]), 1)
        self.assertEqual(d["inventory"][0]["name"], "10kΩ")
        self.assertEqual(d["movements"], [])

    def test_save_increments_revision_and_backs_up(self):
        r = self.client.post("/api/data", json={"inventory": self.state["inventory"],
                                                "projects": [], "base_revision": 1})
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.get_json()["revision"], 2)
        on_disk = json.loads(DATA_FILE.read_text(encoding="utf-8"))
        self.assertEqual(on_disk["revision"], 2)
        self.assertTrue(BAK.exists(), "保存前应生成 data.json.bak")

    def test_conflict_returns_409_with_server_copy(self):
        r = self.client.post("/api/data", json={"inventory": [], "projects": [],
                                                "base_revision": 99})
        self.assertEqual(r.status_code, 409)
        d = r.get_json()
        self.assertEqual(d["revision"], 1)
        self.assertIn("inventory", d["server"])
        self.assertIn("movements", d["server"])
        # 服务器文件未被破坏
        self.assertEqual(json.loads(DATA_FILE.read_text(encoding="utf-8"))["revision"], 1)

    def test_force_save_ignores_revision(self):
        r = self.client.post("/api/data", json={"inventory": self.state["inventory"],
                                                "projects": [], "base_revision": 99,
                                                "force": True})
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.get_json()["revision"], 2)

    def test_two_client_conflict_then_force_resolution(self):
        """多设备并发的完整序列：A 先保存，B 基于旧版本保存得 409 并拿到
        服务器副本，B 选择「用我的覆盖」后 force 提交成功。"""
        a = self.client.post("/api/data", json={"inventory": self.state["inventory"],
                                                "projects": [], "base_revision": 1})
        self.assertEqual(a.status_code, 200)
        self.assertEqual(a.get_json()["revision"], 2)
        b = self.client.post("/api/data", json={"inventory": [], "projects": [],
                                                "base_revision": 1})
        self.assertEqual(b.status_code, 409)
        d = b.get_json()
        self.assertEqual(d["revision"], 2)
        # 冲突响应带服务器当前数据，前端「加载服务器版」可直接用它恢复
        self.assertEqual(len(d["server"]["inventory"]), 1)
        self.assertIn("movements", d["server"])
        # B 选择覆盖：force 提交，revision 在服务器最新基础上继续递增
        c = self.client.post("/api/data", json={"inventory": [], "projects": [], "force": True})
        self.assertEqual(c.status_code, 200)
        self.assertEqual(c.get_json()["revision"], 3)

    def test_invalid_payload_400(self):
        self.assertEqual(self.client.post("/api/data", json={"foo": 1}).status_code, 400)
        self.assertEqual(self.client.post("/api/data", data="not json",
                                          content_type="application/json").status_code, 400)
        self.assertEqual(self.client.post("/api/data", json={"inventory": [], "projects": [],
                                                              "movements": {}}).status_code, 400)
        self.assertEqual(self.client.post("/api/data", json={"inventory": [], "projects": [],
                                                              "movements": [None]}).status_code, 400)
        self.assertEqual(self.client.post("/api/data", json={"inventory": [], "projects": [],
                                                              "base_revision": "wrong"}).status_code, 400)

    def test_movements_roundtrip(self):
        movements = [{"id": "m1", "itemId": "i1", "itemName": "10kΩ",
                      "type": "consume", "quantity": 2, "previousQty": 25,
                      "newQty": 23, "createdAt": "2026-08-30T12:00:00.000Z"}]
        r = self.client.post("/api/data", json={"inventory": self.state["inventory"],
                                                "projects": [], "movements": movements,
                                                "base_revision": 1})
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.get_json()["movements"], 1)
        self.assertEqual(self.client.get("/api/data").get_json()["movements"], movements)

    def test_legacy_save_preserves_existing_movements(self):
        movements = [{"id": "m1", "type": "restock", "quantity": 5}]
        _seed(revision=1, movements=movements)
        r = self.client.post("/api/data", json={"inventory": self.state["inventory"],
                                                "projects": [], "base_revision": 1})
        self.assertEqual(r.status_code, 200)
        self.assertEqual(json.loads(DATA_FILE.read_text(encoding="utf-8"))["movements"], movements)

    def test_key_order_preserved(self):
        ordered = {"id": "x", "name": "n", "model": "m", "category": "c", "package": "p",
                   "quantity": 1, "unit": "u", "unitPrice": 1, "note": "", "tags": []}
        self.client.post("/api/data", json={"inventory": [ordered], "projects": [], "force": True})
        text = DATA_FILE.read_text(encoding="utf-8")
        self.assertLess(text.index('"id"'), text.index('"name"'),
                        "写入不应重排 JSON 字段顺序")

    # ---------- 备份 ----------

    def test_backup_rotation_caps_at_max(self):
        for i in range(12):
            inv = [dict(self.state["inventory"][0], quantity=i)]
            r = self.client.post("/api/data", json={"inventory": inv, "projects": [],
                                                    "force": True})
            self.assertEqual(r.status_code, 200)
        backups = list(BACKUP_DIR.glob("data-*.json"))
        self.assertGreaterEqual(len(backups), 1)
        self.assertLessEqual(len(backups), 10, "备份应滚动保留最多 10 份")

    def test_backup_list_and_get(self):
        self.client.post("/api/data", json={"inventory": self.state["inventory"],
                                            "projects": [], "force": True})
        lst = self.client.get("/api/backups").get_json()
        # 一次保存产生两份：时间点备份（滚动保留）+ 当日备份（按天保留）
        self.assertEqual(len(lst), 2)
        self.assertEqual(sorted(x["kind"] for x in lst), ["daily", "point"])
        point = next(x for x in lst if x["kind"] == "point")
        d = self.client.get(f"/api/backups/{point['name']}").get_json()
        self.assertEqual(len(d["inventory"]), 1)
        self.assertIn("movements", d)
        daily = next(x for x in lst if x["kind"] == "daily")
        self.assertEqual(self.client.get(f"/api/backups/{daily['name']}").status_code, 200)
        # 白名单外的文件名一律拒绝
        self.assertEqual(self.client.get("/api/backups/evil.json").status_code, 400)
        self.assertEqual(self.client.get("/api/backups/data-99999999-000000.json").status_code, 404)
        self.assertEqual(self.client.get("/api/backups/daily-99999999.json").status_code, 404)

    def test_backup_created_at_comes_from_filename(self):
        """mtime 是数据时间，两份备份指向同一份数据时 mtime 相同、无法分辨。

        列表必须给出文件名里的备份时刻（created_at），并据此排序。
        """
        self.client.post("/api/data", json={"inventory": self.state["inventory"],
                                            "projects": [], "force": True})
        lst = self.client.get("/api/backups").get_json()
        for b in lst:
            self.assertIn("created_at", b)
            self.assertRegex(b["created_at"], r"^\d{4}-\d{2}-\d{2}( \d{2}:\d{2}:\d{2}(\.\d{3})?)?$")
        point = next(x for x in lst if x["kind"] == "point")
        # 文件名 data-YYYYMMDD-HHMMSS-mmm.json → created_at 应与之逐位对应
        stamp = point["name"][len("data-"):-len(".json")]
        self.assertTrue(point["created_at"].startswith(f"{stamp[:4]}-{stamp[4:6]}-{stamp[6:8]}"))
        self.assertIn(f"{stamp[9:11]}:{stamp[11:13]}:{stamp[13:15]}", point["created_at"])
        self.assertTrue(point["created_at"].endswith("." + stamp[16:]))  # -mmm → .mmm
        self.assertEqual(app_module.backup_created_at("data-20261016-204843-282.json"),
                         "2026-10-16 20:48:43.282")
        self.assertEqual(app_module.backup_created_at("daily-20261016.json"), "2026-10-16")
        self.assertIsNone(app_module.backup_created_at("nonsense.json"))

    def test_corrupt_file_falls_back_to_bak(self):
        self.client.post("/api/data", json={"inventory": self.state["inventory"],
                                            "projects": [], "force": True})
        DATA_FILE.write_text("{corrupt!!", encoding="utf-8")
        d = self.client.get("/api/data").get_json()
        self.assertEqual(len(d["inventory"]), 1, "主文件损坏时应回退到 .bak")

    # ---------- 其他 API ----------

    def test_export(self):
        with self.client.get("/api/export") as r:
            self.assertEqual(r.status_code, 200)
            self.assertIn(b"inventory", r.data)

    def test_health(self):
        h = self.client.get("/api/health").get_json()
        self.assertTrue(h["ok"])
        self.assertEqual(h["revision"], 1)
        self.assertEqual(h["inventory"], 1)
        self.assertEqual(h["movements"], 0)

    def test_custom_data_path_keeps_backups_isolated(self):
        original_data, original_backups = app_module.DATA_FILE, app_module.BACKUP_DIR
        custom = Path(_TMP) / "isolated" / "custom.json"
        try:
            app_module.configure_data_file(custom)
            self.assertEqual(app_module.DATA_FILE, custom)
            self.assertEqual(app_module.BACKUP_DIR, custom.parent / "backups")
        finally:
            app_module.DATA_FILE, app_module.BACKUP_DIR = original_data, original_backups


class LongRunTestCase(unittest.TestCase):
    """长期运行相关的行为：数据来源可追溯、schema 版本、一致性、护栏。"""

    def setUp(self):
        shutil.rmtree(BACKUP_DIR, ignore_errors=True)
        BAK.unlink(missing_ok=True)
        self.state = _seed(revision=1)
        app.config["TESTING"] = True
        self.client = app.test_client()

    # ---------- 数据来源可追溯 ----------

    def test_health_reports_normal_source(self):
        h = self.client.get("/api/health").get_json()
        self.assertEqual(h["data_source"], "main")
        self.assertFalse(h["degraded"])
        self.assertEqual(h["schema_version"], 1)
        self.assertIn("consistency", h)
        self.assertIn("log_file", h)

    def test_degraded_source_is_reported(self):
        """主文件损坏回退到 .bak 时必须能被察觉（原先静默回退，用户无从知晓）。"""
        self.client.post("/api/data", json={"inventory": self.state["inventory"],
                                            "projects": [], "force": True})
        DATA_FILE.write_text("{corrupt", encoding="utf-8")
        h = self.client.get("/api/health").get_json()
        self.assertTrue(h["degraded"])
        self.assertEqual(h["data_source"], "bak")
        self.assertIn("main", [c["name"] for c in h["corrupt_files"]])
        d = self.client.get("/api/data").get_json()
        self.assertTrue(d["degraded"])
        self.assertEqual(d["source"], "bak")

    # ---------- schema 版本 ----------

    def test_schema_version_is_written_and_migrated(self):
        self.client.post("/api/data", json={"inventory": self.state["inventory"],
                                            "projects": [], "force": True})
        on_disk = json.loads(DATA_FILE.read_text(encoding="utf-8"))
        self.assertEqual(on_disk["schema_version"], 1)
        # 旧数据（无 schema_version）读取时应被迁移并补上版本号
        legacy = {"revision": 3, "inventory": self.state["inventory"], "projects": [], "movements": []}
        DATA_FILE.write_text(json.dumps(legacy, ensure_ascii=False), encoding="utf-8")
        d = self.client.get("/api/data").get_json()
        self.assertEqual(d["schema_version"], 1)
        self.assertEqual(d["revision"], 3)

    # ---------- 一致性检查 ----------

    def test_orphan_movements_are_detected(self):
        movements = [{"id": "m1", "itemId": "ghost", "type": "consume", "quantity": 1}]
        self.client.post("/api/data", json={"inventory": self.state["inventory"], "projects": [],
                                            "movements": movements, "force": True})
        h = self.client.get("/api/health").get_json()
        self.assertEqual(h["consistency"]["orphan_movements"], 1)

    def test_no_false_orphan_when_item_exists(self):
        movements = [{"id": "m1", "itemId": "i1", "type": "consume", "quantity": 1}]
        self.client.post("/api/data", json={"inventory": self.state["inventory"], "projects": [],
                                            "movements": movements, "force": True})
        h = self.client.get("/api/health").get_json()
        self.assertEqual(h["consistency"]["orphan_movements"], 0)

    # ---------- 护栏 ----------

    def test_inventory_item_limit_guard(self):
        original = app_module.MAX_INVENTORY_ITEMS
        try:
            app_module.MAX_INVENTORY_ITEMS = 3
            big = [dict(self.state["inventory"][0], id=f"i{n}") for n in range(5)]
            r = self.client.post("/api/data", json={"inventory": big, "projects": [], "force": True})
            self.assertEqual(r.status_code, 400)
            self.assertIn("上限", r.get_json()["error"])
            r2 = self.client.post("/api/data", json={"inventory": big[:2], "projects": [], "force": True})
            self.assertEqual(r2.status_code, 200)
        finally:
            app_module.MAX_INVENTORY_ITEMS = original

    # ---------- 备份策略 ----------

    def test_daily_backup_created_once_per_day(self):
        for i in range(3):
            self.client.post("/api/data", json={"inventory": [dict(self.state["inventory"][0], quantity=i)],
                                                "projects": [], "force": True})
        dailies = list(BACKUP_DIR.glob("daily-*.json"))
        self.assertEqual(len(dailies), 1, "同一天只保留一份 daily 备份")
        self.assertGreaterEqual(len(list(BACKUP_DIR.glob("data-*.json"))), 1)

    def test_backup_names_do_not_overwrite_each_other(self):
        """文件名带毫秒：密集保存不再互相覆盖（原先秒级命名实测 3 次只剩 1 份）。"""
        for i in range(3):
            app_module._last_rotate[0] = 0.0
            self.client.post("/api/data", json={"inventory": [dict(self.state["inventory"][0], quantity=i)],
                                                "projects": [], "force": True})
        points = list(BACKUP_DIR.glob("data-*.json"))
        self.assertEqual(len(points), 3, "三次密集保存应留下三份备份")

    # ---------- 写入持久化 ----------

    def test_atomic_write_fsyncs_file_and_dir(self):
        """rename 的原子性 ≠ 内容已落盘：写入必须 fsync 文件本身，rename 后再 fsync 目录。"""
        real_fsync = os.fsync
        calls = []

        def spy(fd):
            calls.append(fd)
            return real_fsync(fd)

        # Windows refuses os.open(directory, O_RDONLY). Verify the directory
        # flush attempt on all hosts and the real directory fsync on POSIX.
        with mock.patch.object(app_module.os, "fsync", side_effect=spy), \
             mock.patch.object(app_module, "_fsync_dir", wraps=app_module._fsync_dir) as flush:
            app_module._atomic_write('{"probe": 1}')
        flush.assert_called_once_with(DATA_FILE.parent)
        self.assertGreaterEqual(len(calls), 1 if os.name == "nt" else 2)
        self.assertEqual(json.loads(DATA_FILE.read_text(encoding="utf-8")), {"probe": 1})

    def test_dir_fsync_failure_is_not_fatal(self):
        """部分平台 / 文件系统不允许对目录 fsync：失败要静默降级，不能把保存搞挂。"""
        with mock.patch.object(app_module.os, "fsync", side_effect=OSError("EINVAL")):
            app_module._fsync_dir(DATA_FILE.parent)      # 不抛异常即通过
        app_module._fsync_dir(DATA_FILE.parent / "no-such-dir")  # 打不开也静默返回


class TokenAuthTestCase(unittest.TestCase):
    """P2-1：可选令牌鉴权。默认关闭；启用后 /api/* 需带令牌，页面与静态资源放行。"""

    def setUp(self):
        shutil.rmtree(BACKUP_DIR, ignore_errors=True)
        BAK.unlink(missing_ok=True)
        self.state = _seed(revision=1)
        app.config["TESTING"] = True
        self.client = app.test_client()

    def tearDown(self):
        app_module.configure_token("")

    def test_disabled_by_default(self):
        self.assertEqual(self.client.get("/api/data").status_code, 200)

    def test_enabled_requires_token_for_api(self):
        app_module.configure_token("s3cret")
        self.assertEqual(self.client.get("/api/data").status_code, 401)
        self.assertEqual(self.client.post("/api/data", json={}).status_code, 401)
        self.assertEqual(self.client.get("/api/health").status_code, 401)

    def test_token_via_header_or_query(self):
        app_module.configure_token("s3cret")
        self.assertEqual(self.client.get("/api/data",
                                         headers={"X-BOTList-Token": "s3cret"}).status_code, 200)
        # ?token= 供下载链接（location.href 无法带请求头）
        self.assertEqual(self.client.get("/api/data?token=s3cret").status_code, 200)
        # 错误令牌同样拒绝
        self.assertEqual(self.client.get("/api/data?token=wrong").status_code, 401)

    def test_page_and_static_not_blocked(self):
        app_module.configure_token("s3cret")
        self.assertEqual(self.client.get("/").status_code, 200)
        r = self.client.get("/static/style.css")
        self.assertIn(r.status_code, (200, 404))  # 文件存在则 200；不存在也不是 401


class OrphanArchiveTestCase(unittest.TestCase):
    """P0-4：流水带 orphaned 标记应原样持久化，且不计入一致性孤儿统计。"""

    def setUp(self):
        shutil.rmtree(BACKUP_DIR, ignore_errors=True)
        BAK.unlink(missing_ok=True)
        self.state = _seed(revision=1)
        app.config["TESTING"] = True
        self.client = app.test_client()

    def test_orphaned_flag_roundtrip_and_not_counted(self):
        movements = [
            {"id": "m1", "itemId": "ghost", "type": "consume", "quantity": 1, "orphaned": True},
            {"id": "m2", "itemId": "ghost", "type": "restock", "quantity": 2},  # 未标记 → 计为孤儿
        ]
        r = self.client.post("/api/data", json={"inventory": self.state["inventory"], "projects": [],
                                                "movements": movements, "force": True})
        self.assertEqual(r.status_code, 200)
        d = self.client.get("/api/data").get_json()
        self.assertTrue(d["movements"][0]["orphaned"])
        self.assertFalse("orphaned" in d["movements"][1] and d["movements"][1]["orphaned"])
        h = self.client.get("/api/health").get_json()
        self.assertEqual(h["consistency"]["orphan_movements"], 1,
                         "已归档的不应重复计入孤儿统计")


class GitCommitTestCase(unittest.TestCase):
    """P2-2：一键提交 data.json 到 git（机器级容灾的第一步）。"""

    def setUp(self):
        self._original = (app_module.DATA_FILE, app_module.BACKUP_DIR)
        # 独立的临时 git 仓库，验证真实 git 行为；不碰本仓库工作区
        self.repo = Path(tempfile.mkdtemp(prefix="botlist_gitrepo_"))
        for args in (["git", "init", "-q"],
                     ["git", "config", "user.email", "test@example.com"],
                     ["git", "config", "user.name", "unittest"]):
            subprocess.run(args, cwd=self.repo, check=True, capture_output=True)
        app_module.configure_data_file(self.repo / "data.json")
        self.state = {
            "revision": 1,
            "inventory": [{"id": "i1", "name": "10kΩ", "quantity": 25,
                           "category": "电阻", "package": "0603", "tags": ["在用"]}],
            "projects": [], "movements": [],
        }
        app_module.DATA_FILE.write_text(json.dumps(self.state, ensure_ascii=False),
                                        encoding="utf-8")
        app.config["TESTING"] = True
        self.client = app.test_client()

    def tearDown(self):
        app_module.configure_data_file(self._original[0])
        shutil.rmtree(self.repo, ignore_errors=True)

    def test_health_reports_git_availability(self):
        h = self.client.get("/api/health").get_json()
        self.assertTrue(h["git_repo"])
        self.assertEqual(Path(h["git_root"]), self.repo.resolve())

    def test_commit_creates_commit_for_data_file(self):
        saved = self.client.post("/api/data", json={"inventory": self.state["inventory"],
                                                    "projects": [], "force": True})
        self.assertEqual(saved.status_code, 200)
        r = self.client.post("/api/git/commit")
        self.assertEqual(r.status_code, 200)
        d = r.get_json()
        self.assertTrue(d["ok"])
        self.assertTrue(d["committed"])
        self.assertTrue(d["commit"])
        self.assertIn("r2", d["message"])
        log = subprocess.run(["git", "log", "-1", "--name-only", "--pretty=format:"],
                             cwd=self.repo, capture_output=True, text=True)
        self.assertIn("data.json", log.stdout.split())

    def test_commit_skips_when_no_change(self):
        self.client.post("/api/data", json={"inventory": self.state["inventory"],
                                            "projects": [], "force": True})
        self.client.post("/api/git/commit")
        r = self.client.post("/api/git/commit")   # 幂等：没有变更不算错误
        self.assertEqual(r.status_code, 200)
        d = r.get_json()
        self.assertTrue(d["ok"])
        self.assertFalse(d["committed"])

    def test_commit_only_touches_data_file(self):
        """用户自己暂存的其他文件不能被一键提交带走。"""
        (self.repo / "other.txt").write_text("wip", encoding="utf-8")
        subprocess.run(["git", "add", "other.txt"], cwd=self.repo,
                       check=True, capture_output=True)
        self.client.post("/api/data", json={"inventory": self.state["inventory"],
                                            "projects": [], "force": True})
        self.client.post("/api/git/commit")
        show = subprocess.run(["git", "show", "--name-only", "--pretty=format:", "HEAD"],
                              cwd=self.repo, capture_output=True, text=True)
        files = show.stdout.split()
        self.assertIn("data.json", files)
        self.assertNotIn("other.txt", files)
        # 用户暂存的内容仍留在暂存区
        diff = subprocess.run(["git", "diff", "--cached", "--name-only"], cwd=self.repo,
                              capture_output=True, text=True)
        self.assertIn("other.txt", diff.stdout.split())

    def test_commit_rejected_outside_repo(self):
        plain = Path(tempfile.mkdtemp(prefix="botlist_nogit_"))
        try:
            app_module.configure_data_file(plain / "data.json")
            app_module.DATA_FILE.write_text(json.dumps(self.state, ensure_ascii=False),
                                            encoding="utf-8")
            r = self.client.post("/api/git/commit")
            self.assertEqual(r.status_code, 503)
            self.assertFalse(r.get_json()["ok"])
        finally:
            app_module.configure_data_file(self.repo / "data.json")
            shutil.rmtree(plain, ignore_errors=True)


if __name__ == "__main__":
    unittest.main()
